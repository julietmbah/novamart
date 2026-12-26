"use server";
import { redirect } from "next/navigation";
import { getAdminMfaContext } from "./mfa-server";
import { isTotp } from "./mfa";
import { issueAdminEmailOtp, type EmailOtpState } from "./email-otp-server";

const unavailable = "Unable to send or verify your security code right now. Please try again.";

export async function sendAdminEmailOtp(previous: EmailOtpState, form: FormData): Promise<EmailOtpState> {
  void form;
  return issueAdminEmailOtp(previous);
}

export async function verifyAdminEmailOtp(previous: string, form: FormData): Promise<string> {
  void previous;
  const code = form.get("code");
  if (!isTotp(code)) return "Enter the six-digit code from your email.";
  try {
    const context = await getAdminMfaContext();
    if (context.status !== "eligible") return unavailable;
    const status = await context.db.rpc("admin_email_otp_status");
    if (status.error || !(status.data === "email_required" || (status.data === "required" && context.aal === "aal2"))) return unavailable;
    const result = await context.db.rpc("admin_email_otp_verify", { p_code: code });
    if (result.error) return unavailable;
    if (result.data === "invalid") return "That code is incorrect. Check your latest email and try again.";
    if (result.data === "expired") return "Your code is no longer valid. Request a new code.";
    if (result.data === "limited") return "Too many incorrect attempts. Request a new code when available.";
    if (result.data === "restart") return "Your sign-in is no longer available. Sign out and sign in again.";
    if (result.data !== "verified") return unavailable;
    // The RPC creates the audit and staff grant atomically; recheck access.
    const access = await context.db.rpc("admin_has_permission", { p_permission: "dashboard.read" });
    if (access.error || access.data !== true) return "Unable to complete your sign-in. Sign out and try again.";
  } catch { return unavailable; }
  redirect("/admin");
}
