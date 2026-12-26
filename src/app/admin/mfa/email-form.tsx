"use client";
import { useActionState } from "react";
import { ArrowRight, LoaderCircle, Mail } from "lucide-react";
import { sendAdminEmailOtp, verifyAdminEmailOtp } from "@/lib/admin/auth/email-otp-actions";
import styles from "./mfa.module.css";
export default function AdminEmailOtpForm({address,initialDelivery}:{address:string;initialDelivery?:"sent"|"retry"}) {
  const [send, sendAction, sending] = useActionState(sendAdminEmailOtp, {
    message: initialDelivery === "sent" ? "Check your inbox and spam folder for your security code."
      : initialDelivery === "retry" ? "We couldn't confirm delivery. You can request another code after 60 seconds." : "",
    sent: initialDelivery === "sent"
  });
  const [error, verifyAction, verifying] = useActionState(verifyAdminEmailOtp, "");
  return <>
    <h1>Verify your email.</h1>
    <p>Enter the six-digit security code sent to your registered email: <strong>{address}</strong>.</p>
    <div className={styles.deviceHint}><Mail size={22} aria-hidden="true"/><p>Your security code expires in 10 minutes. Only your latest code can be used.</p></div>
    <form action={sendAction} className="nmad-login-form" aria-busy={sending}>
      {send.message && <p role="status">{send.message}</p>}
      <button type="submit" className={styles.cancel} disabled={sending || verifying}>
        {sending ? <><LoaderCircle className="nmad-spin" size={15} aria-hidden="true"/> Sending…</> : send.sent ? "Resend security code" : "Send security code"}
      </button>
    </form>
    <form action={verifyAction} className={"nmad-login-form "+styles.codeForm} aria-busy={verifying}>
      <label htmlFor="admin-email-code">Six-digit email code</label>
      <input autoComplete="one-time-code" id="admin-email-code" name="code" type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required className={styles.code} placeholder="000000"/>
      {error && <p role="alert" className="nmad-auth-alert">{error}</p>}
      <button type="submit" className="nmad-login-submit" disabled={sending || verifying}>{verifying ? <><LoaderCircle size={18} className="nmad-spin" aria-hidden="true"/> Verifying…</> : <>Verify and sign in <ArrowRight size={18} aria-hidden="true"/></>}</button>
    </form>
  </>;
}
