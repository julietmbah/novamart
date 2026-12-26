"use server";
import { redirect } from "next/navigation";
import { getAdminMfaContext, grantVerifiedAdminSession, loadMfaFactors } from "./mfa-server";
import { isFactorId, isTotp, parseEnrollment, type EnrollmentResult } from "./mfa";

const unavailable = "Unable to complete security verification right now. Please try again or sign in again.";

export async function startAdminMfa(previous:EnrollmentResult, form:FormData):Promise<EnrollmentResult> {
  void previous; void form;
  try {
    const context = await getAdminMfaContext();
    if (context.status !== "eligible" || context.aal !== "aal1") return {error:unavailable};
    const policy = await context.db.rpc("admin_email_otp_status");
    if (policy.error || policy.data === "email_required" || policy.data === "email_restart") return {error:"Refresh this page to verify your email."};
    const factors = await loadMfaFactors(context.db);
    if (!factors) return {error:unavailable};
    // Never reset or remove a verified device via a password-only session.
    if (factors.otherVerified || factors.totp.some(f=>f.status === "verified")) {
      return {error:"An authentication method already exists. Refresh this page to continue or contact the store owner."};
    }
    // Only incomplete setup factors may be removed to allow a deliberate restart.
    for (const factor of factors.totp) {
      const removed = await context.db.auth.mfa.unenroll({factorId:factor.id});
      if (removed.error) return {error:unavailable};
    }
    const created = await context.db.auth.mfa.enroll({factorType:"totp",friendlyName:"NovaMart administrator",issuer:"NovaMart"});
    if (created.error) {
      if (process.env.NOVAMART_ISOLATED_LOCAL === "1") {
        console.warn("[MFA Setup]", {stage:"enrollment",code:created.error.code,status:created.error.status});
      }
      return {error:unavailable};
    }
    const enrollment = parseEnrollment(created.data);
    if (!enrollment) {
      // Report only shape flags, never QR content, setup key, URI or tokens.
      if (process.env.NOVAMART_ISOLATED_LOCAL === "1") {
        const payload = created.data;
        console.warn("[MFA Setup]", {
          stage:"response validation",
          validFactorId:isFactorId(payload?.id),
          hasTotp: Boolean(payload?.totp),
          typeIsTotp:payload?.type === "totp",
          typeMissing:payload?.type === undefined,
          hasSecret:typeof payload?.totp?.secret === "string",
          secretLength:typeof payload?.totp?.secret === "string" ? payload.totp.secret.length : 0,
          hasUri:typeof payload?.totp?.uri === "string",
        });
      }
      return {error:"The authenticator setup could not be read. Sign out and try again or contact the store owner."};
    }
    // Confirm the factor is a new unverified TOTP factor owned by this user
    // before exposing its private setup details. Never replace a verified factor.
    const currentFactors = await loadMfaFactors(context.db);
    if (!currentFactors || currentFactors.otherVerified ||
        currentFactors.totp.some(f=>f.status === "verified") ||
        !currentFactors.totp.some(f=>f.id === enrollment.factorId && f.status === "unverified")) {
      return {error:"The authenticator setup changed. Refresh this page and try again."};
    }
    return {error:"",enrollment};
  } catch { return {error:unavailable}; }
}

export async function verifyAdminMfa(previous:string, form:FormData):Promise<string> {
  void previous;
  const factorId = form.get("factorId");
  const code = form.get("code");
  if (!isFactorId(factorId) || !isTotp(code)) return "Enter the six-digit code from your authenticator app.";
  let destination = "/admin";
  try {
    const context = await getAdminMfaContext();
    if (context.status !== "eligible" || context.aal !== "aal1") return unavailable;
    const policy = await context.db.rpc("admin_email_otp_status");
    if (policy.error || policy.data === "email_required" || policy.data === "email_restart") return "Refresh this page to verify your email.";
    const factors = await loadMfaFactors(context.db);
    if (!factors) return unavailable;
    const selected = factors.totp.find(f=>f.id === factorId);
    // When a verified device exists, do not verify a newly enrolled unverified device.
    const hasVerified = factors.otherVerified || factors.totp.some(f=>f.status === "verified");
    if (!selected || (hasVerified && selected.status !== "verified")) return "This authenticator is not available. Refresh this page.";
    const result = await context.db.auth.mfa.challengeAndVerify({factorId,code});
    if (result.error) return result.error.status === 429
      ? "Too many attempts. Please wait before trying again."
      : "That code could not be verified. Use the latest code from your authenticator app and try again.";
    const next = await context.db.rpc("admin_email_otp_status");
    if (next.error) return unavailable;
    if (next.data === "required" || next.data === "email_required") destination = "/admin/mfa?step=email";
    else if (!await grantVerifiedAdminSession(context.db)) {
      return "Your security code was accepted, but access could not be completed. Refresh this page or sign in again.";
    }
  } catch { return unavailable; }
  redirect(destination);
}

// Allows a refresh following successful provider verification to complete the
// audit grant, but only while the verified, eligible session is still AAL2.
export async function finishAdminMfa(previous:string, form:FormData):Promise<string> {
  void previous; void form;
  let destination = "/admin";
  try {
    const context = await getAdminMfaContext();
    if (context.status !== "eligible" || context.aal !== "aal2") return unavailable;
    const next = await context.db.rpc("admin_email_otp_status");
    if (next.error) return unavailable;
    if (next.data === "required" || next.data === "email_required") destination = "/admin/mfa?step=email";
    else if (!await grantVerifiedAdminSession(context.db)) return "Your administrator session is no longer available. Sign out and sign in again.";
  } catch { return unavailable; }
  redirect(destination);
}
