"use server";

import { createClient } from "@/lib/supabase/server";
import { customerSessionAllowed } from "./customer-identity";
import { fieldErrors, registerSchema, type RegisterResult } from "./register-schema";

const confirmationMessage =
  "If this email address is eligible for registration, check your inbox and spam folder for a confirmation link. If you already have an account, you can sign in.";

export async function registerCustomer(input: unknown): Promise<RegisterResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) {
    return { status: "error", message: "Please check your details and try again.", errors: fieldErrors(parsed.error) };
  }

  const { fullName, email, password } = parsed.data;

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });

    if (error) {
      if (error.code === "user_already_exists" || error.code === "email_exists") {
        return { status: "submitted", message: confirmationMessage };
      }
      if (error.code === "weak_password") {
        return { status: "error", message: "Please choose a stronger password.", errors: { password: "Choose a stronger password." } };
      }
      if (error.status === 429 || error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit") {
        return { status: "error", message: "Too many requests. Please try again later." };
      }
      if (error.code === "email_address_not_authorized") {
        return { status: "error", message: "Email delivery is currently restricted in this development environment. Please use an authorized test email address." };
      }
      return { status: "error", message: "We could not complete your registration right now. Please try again later." };
    }

    if (data.session) {
      try {
        if (!await customerSessionAllowed(supabase)) {
          await supabase.auth.signOut({scope:"local"});
          return {status:"submitted",message:confirmationMessage};
        }
      } catch {
        await supabase.auth.signOut({scope:"local"});
        return {status:"error",message:"We could not complete your registration right now. Please try again later."};
      }
      return { status: "active", message: "Your account is active. Email confirmation was not required by the current project settings." };
    }
    if (!data.user) {
      return { status: "error", message: "We could not complete your registration. Please try again later." };
    }
    return { status: "submitted", message: confirmationMessage };
  } catch {
    return { status: "error", message: "We could not connect right now. Please try again later." };
  }
}
