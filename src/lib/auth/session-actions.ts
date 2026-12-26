"use server";

import { redirect, RedirectType } from "next/navigation";
import { createClient, createRecoveryClient } from "@/lib/supabase/server";
import { customerSessionAllowed } from "./customer-identity";
import { emailSchema, loginSchema, resetSchema, type AuthResult } from "./session-schema";

const retry = "Something went wrong. Please try again later.";

export async function loginCustomer(input: unknown): Promise<AuthResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
    if (error || !data.session) {
      if (error?.status === 429) return { ok: false, message: "Too many attempts. Please try again later." };
      if (error?.code === "email_not_confirmed") return { ok: false, message: "Please confirm your email before signing in." };
      return { ok: false, message: "Unable to sign in. Check your email and password and try again." };
    }
    try {
      if (!await customerSessionAllowed(supabase)) {
        await supabase.auth.signOut({ scope: "local" });
        return { ok: false, message: "This account cannot sign in here. Staff should use the administrator portal." };
      }
    } catch {
      await supabase.auth.signOut({ scope: "local" });
      return { ok: false, message: retry };
    }
    return { ok: true, message: "Signed in successfully." };
  } catch { return { ok: false, message: retry }; }
}

export async function requestPasswordReset(input: unknown): Promise<AuthResult> {
  const parsed = emailSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Enter a valid email address." };
  try {
    const supabase = await createRecoveryClient();
    // The recovery template uses the configured Supabase Site URL.
    const { error } = await supabase.auth.resetPasswordForEmail(parsed.data);
    if (error) {
      if (error.status === 429) return { ok: false, message: "Too many requests. Please try again later." };
      return { ok: false, message: retry };
    }
    return { ok: true, message: "If an account exists for this email, check your inbox and spam folder for a password reset link." };
  } catch { return { ok: false, message: retry }; }
}

export async function resetCustomerPassword(
  previous: AuthResult | null,
  formData: FormData,
): Promise<AuthResult> {
  void previous;
  const parsed = resetSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0].message };
  }

  let signOutFailed = false;
  let staff = false;
  try {
    const supabase = await createRecoveryClient();
    const { data, error: identityError } = await supabase.auth.getUser();
    if (identityError || !data.user?.email_confirmed_at) {
      return { ok: false, message: "Your session is unavailable. Request a new reset link." };
    }

    staff = !await customerSessionAllowed(supabase);
    const { error } = await supabase.auth.updateUser({
      password: parsed.data.password,
    });
    if (error) {
      if (error.code === "same_password") return { ok: false, message: "Choose a password different from your previous password." };
      if (error.code === "weak_password") return { ok: false, message: "Choose a stronger password." };
      if (error.code === "reauthentication_needed" || error.code === "reauthentication_not_valid") return { ok: false, message: "Request a fresh password reset link and try again." };
      if (error.status === 429) return { ok: false, message: "Too many attempts. Please try again later." };
      return { ok: false, message: retry };
    }

    // Password recovery revokes previously audited staff sessions as well.
    if (staff) {
      try { const {data: revoked,error: revokeError} = await supabase.rpc("admin_revoke_my_sessions"); signOutFailed = Boolean(revokeError || revoked !== true); }
      catch { signOutFailed = true; }
    }
    // Password update succeeded; a sign-out failure must not be
    // reported as a failed password update.
    try {
      const { error: signOutError } = await supabase.auth.signOut({ scope: "global" });
      signOutFailed = signOutFailed || Boolean(signOutError);
    } catch {
      signOutFailed = true;
    }
  } catch {
    return { ok: false, message: retry };
  }

  // Redirect outside try/catch: Next.js implements redirect by throwing.
  redirect(
    (staff ? "/admin/login" : "/login") + (signOutFailed ? "?passwordReset=signout-failed" : "?passwordReset=success"),
    RedirectType.replace,
  );
}

export async function logoutCustomer(): Promise<AuthResult> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    return error ? { ok: false, message: retry } : { ok: true, message: "Signed out." };
  } catch { return { ok: false, message: retry }; }
}
