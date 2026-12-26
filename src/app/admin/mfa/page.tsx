import { Suspense } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { ShieldCheck, Mail } from "lucide-react";
import AdminBrand from "@/components/admin/layout/admin-brand";
import ThemeToggle from "@/components/shared/theme-toggle";
import { adminLogout } from "@/lib/admin/auth/actions";
import { getAdminMfaContext, loadMfaFactors } from "@/lib/admin/auth/mfa-server";
import { can, parseAdminAccess } from "@/lib/admin/auth/access";
import AdminMfaForm from "./form";
import AdminEmailOtpForm from "./email-form";
import styles from "./mfa.module.css";

export const metadata:Metadata = {title:"Administrator security verification",robots:{index:false,follow:false}};

function maskEmail(address:string) {
  const at = address.lastIndexOf("@");
  return at > 0 ? address.slice(0,Math.min(2,at)) + "•••" + address.slice(at) : "your registered address";
}
type SecurityParams = Promise<{delivery?:string}>;
async function SecurityContent({searchParams}:{searchParams:SecurityParams}) {
  await connection();
  const context = await getAdminMfaContext();
  if (context.status === "anonymous") redirect("/admin/login");
  if (context.status === "denied") redirect("/admin/access-denied");
  if (context.status === "unavailable") return <p role="alert">Unable to check administrator access. Sign out and try again.</p>;
  const email = await context.db.rpc("admin_email_otp_status");
  if (email.error) return <p role="alert">Unable to check email verification. Sign out and try again.</p>;
  if (email.data === "verified") redirect("/admin");
  if (email.data === "email_restart") return <p role="alert">Your sign-in is no longer available. Sign out and sign in again.</p>;
  if (email.data === "email_required") {
    const {delivery} = await searchParams;
    return <AdminEmailOtpForm address={maskEmail(context.email)} initialDelivery={delivery === "sent" ? "sent" : delivery === "retry" ? "retry" : undefined}/>;
  }
  if (context.aal === "aal2") {
    const access = await context.db.rpc("admin_session");
    if (!access.error && can(parseAdminAccess(access.data),"dashboard.read")) redirect("/admin");
    if (email.data === "required") return <AdminEmailOtpForm address={maskEmail(context.email)} />;
    if (email.data === "restart" || email.data === "denied") return <p role="alert">Your sign-in is no longer available. Sign out and sign in again.</p>;
    return <AdminMfaForm mode="finish" factors={[]} />;
  }
  const factors = await loadMfaFactors(context.db);
  if (!factors) return <p role="alert">Unable to check your authenticator. Sign out and try again.</p>;
  const verified = factors.totp.filter(f=>f.status === "verified");
  if (verified.length) return <AdminMfaForm mode="verify" factors={verified} />;
  if (factors.otherVerified) return <p role="alert">No compatible authenticator is available. Contact the store owner for secure account recovery.</p>;
  return <AdminMfaForm mode="setup" factors={[]} />;
}

export default function Page({searchParams}:{searchParams:SecurityParams}) {
  return <main className={"nmad-login "+styles.page}>
    <aside className="nmad-login-visual">
      <AdminBrand href="/admin/login" />
      <div className="nmad-login-hero">
        <p className="nmad-login-eyebrow"><ShieldCheck size={19} aria-hidden="true"/> Administrator security</p>
        <h2>Protect your store.</h2>
        <p>Keep your store, customer information and orders safe with an extra verification step.</p>
        <div className={styles.deviceIcon}><Mail size={64} strokeWidth={1.2} aria-hidden="true"/></div>
      </div>
      <p className="nmad-login-caption">Only approved administrators can access this workspace.</p>
    </aside>
    <section className="nmad-login-main">
      <header className="nmad-login-top"><div className="nmad-mobile-brand"><AdminBrand href="/admin/login"/></div><ThemeToggle /></header>
      <div className={"nmad-login-content "+styles.content}>
        <div className="nmad-login-lock"><ShieldCheck size={27} aria-hidden="true"/></div>
        <Suspense fallback={<div className={styles.loading} role="status">Checking your security settings…</div>}>
          <SecurityContent searchParams={searchParams}/>
        </Suspense>
        <div className={styles.footerActions}>
          <form action={adminLogout}><button className={styles.cancel} type="submit">Sign out</button></form>
          <p>Having trouble verifying? Contact the store owner. Do not share your security codes.</p>
        </div>
      </div>
      <footer className="nmad-login-footer">NovaMart Administration</footer>
    </section>
  </main>;
}
