import "server-only";
import { randomInt } from "node:crypto";
import { createClient as createServiceClient } from "@supabase/supabase-js";
import { getAdminMfaContext, type AdminDb } from "./mfa-server";
import { isFactorId } from "./mfa";

export type EmailOtpState = { message: string; sent: boolean };
const unavailable = "Unable to send or verify your security code right now. Please try again.";
const emailPattern = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export async function issueAdminEmailOtp(previous: EmailOtpState, db?: AdminDb): Promise<EmailOtpState> {
  const error = (message: string): EmailOtpState => ({ message, sent: previous.sent });
  try {
    const context = await getAdminMfaContext(db);
    if (context.status !== "eligible" ||
        !isFactorId(context.userId) || !isFactorId(context.sessionId)) return error(unavailable);
    const status = await context.db.rpc("admin_email_otp_status");
    if (status.error || !(status.data === "email_required" || (status.data === "required" && context.aal === "aal2"))) return error("Your sign-in has changed. Refresh this page or sign in again.");
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const brevo = process.env.BREVO_API_KEY;
    const from = process.env.NOVAMART_ADMIN_EMAIL_FROM;
    if (process.env.NOVAMART_ENABLE_ADMIN_EMAIL_OTP !== "true" || !key || !url || !brevo ||
        !from || !emailPattern.test(from)) return error(unavailable);
    const service = createServiceClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const result = await service.rpc("admin_email_otp_issue", { p_actor: context.userId, p_session: context.sessionId, p_code: code });
    if (result.error) {
      console.warn("[Admin email] issuance failed");
      return error(unavailable);
    }
    if (result.data?.status === "cooldown") return error("Please wait 60 seconds before requesting another code.");
    if (result.data?.status === "limited") return error("Too many code requests. Please wait before trying again.");
    if (result.data?.status !== "issued" || typeof result.data.email !== "string" || !emailPattern.test(result.data.email)) return error(unavailable);
    // Destination is the verified address returned by the trusted database,
    // never a browser-supplied email. Do not log provider errors or OTP values.
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
      headers: {"api-key": brevo, "Content-Type": "application/json", Accept: "application/json"},
      body: JSON.stringify({
        sender: { name: "NovaMart", email: from },
        to: [{ email: result.data.email }],
        subject: "Your NovaMart administrator security code",
        tags: ["novamart-admin-otp"],
        htmlContent: "<p>Verify your NovaMart administrator sign-in.</p><p style='font-size:28px;font-weight:bold'>" + code + "</p><p>This code expires in 10 minutes and can be used once. Never share it. If you did not request this code, contact the store owner.</p>",
        textContent: "Your NovaMart administrator security code is " + code + ". It expires in 10 minutes and can be used once. Do not share it. If you did not request this code, contact the store owner.",
      }),
    });
    if (!response.ok) {
      console.warn("[Admin email] provider rejected request", response.status);
      return error("We couldn't send the email. Please wait 60 seconds and try again.");
    }
    return { message: "Your code was sent to your registered email. Check your inbox and spam folder.", sent: true };
  } catch { return error(unavailable); }
}
