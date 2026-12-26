"use server";
import { getCustomerUser } from "@/lib/auth/customer-identity";
import { createClient } from "@/lib/supabase/server";
import { emailSchema, type AuthResult } from "./session-schema";
import { profileSchema } from "./profile-schema";

export async function updateCustomerProfile(input: unknown): Promise<AuthResult> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0].message };
  try {
    const supabase = await createClient();
    const { data, error } = await getCustomerUser(supabase);
    if (error || !data.user?.email_confirmed_at) return { ok: false, message: "Your session has ended. Please sign in again." };
    const { data: profile, error: updateError } = await supabase.from("profiles")
      .update({ full_name: parsed.data.fullName, phone: parsed.data.phone || null })
      .eq("id", data.user.id).select("id").maybeSingle();
    if (updateError || !profile) return { ok: false, message: "Unable to save your profile. Please try again." };
    return { ok: true, message: "Your profile has been updated successfully." };
  } catch { return { ok: false, message: "Unable to connect. Please try again." }; }
}

export async function resendConfirmation(input: unknown): Promise<AuthResult> {
  const parsed = emailSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Enter a valid email address." };
  const generic = { ok: true, message: "If your account needs verification, check your inbox and spam folder for a new confirmation email." };
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.resend({ type: "signup", email: parsed.data });
    if (error?.status === 429 || error?.code === "over_email_send_rate_limit" || error?.code === "over_request_rate_limit") return { ok: false, message: "Please wait before requesting another email." };
    if (error && (!error.status || error.status >= 500)) return { ok: false, message: "Unable to process your request right now. Please try again later." };
    // Avoid disclosing whether an email is registered or already confirmed.
    return generic;
  } catch { return { ok: false, message: "Unable to connect. Please try again." }; }
}
