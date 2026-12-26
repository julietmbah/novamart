"use client";
import Image from "next/image";
import { useActionState, useState } from "react";
import { AlertCircle, ArrowRight, Check, LoaderCircle, Smartphone } from "lucide-react";
import { finishAdminMfa, startAdminMfa, verifyAdminMfa } from "@/lib/admin/auth/mfa-actions";
import type { EnrollmentResult, MfaFactor } from "@/lib/admin/auth/mfa";
import styles from "./mfa.module.css";

function ErrorNotice({message}:{message:string}) {
  return message ? <p className="nmad-auth-alert" role="alert"><AlertCircle size={18} aria-hidden="true"/><span>{message}</span></p> : null;
}
function Busy({pending,label}:{pending:boolean;label:string}) {
  return pending ? <><LoaderCircle size={18} className="nmad-spin" aria-hidden="true"/> Please wait</> : <>{label}<ArrowRight size={18} aria-hidden="true"/></>;
}
function CodeForm({factors}:{factors:MfaFactor[]}) {
  const [message,action,pending] = useActionState(verifyAdminMfa,"");
  return <form action={action} className={"nmad-login-form "+styles.codeForm} aria-busy={pending}>
    {factors.length > 1 ? <>
      <label htmlFor="mfa-device">Authenticator</label>
      <select id="mfa-device" name="factorId" className={styles.field} required>
        {factors.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
    </> : <input type="hidden" name="factorId" value={factors[0]?.id ?? ""}/>}
    <label htmlFor="mfa-code">Six-digit security code</label>
    <input id="mfa-code" name="code" className={styles.code} type="text" inputMode="numeric"
      autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" required/>
    <ErrorNotice message={message}/>
    <button className="nmad-login-submit" type="submit" disabled={pending}><Busy pending={pending} label="Verify and continue"/></button>
  </form>;
}
export default function AdminMfaForm({mode,factors}:{mode:"setup"|"verify"|"finish";factors:MfaFactor[]}) {
  const [setup,begin,starting] = useActionState<EnrollmentResult,FormData>(startAdminMfa,{error:""});
  const [finish,complete,finishing] = useActionState(finishAdminMfa,"");
  const [copied,setCopied] = useState(false);
  const [copyFailed,setCopyFailed] = useState(false);
  if (mode === "finish") return <>
    <h1>Finish signing in.</h1>
    <p>Your security verification is complete. Continue to your administrator workspace.</p>
    <form action={complete} className="nmad-login-form" aria-busy={finishing}>
      <ErrorNotice message={finish}/>
      <button type="submit" className="nmad-login-submit" disabled={finishing}><Busy pending={finishing} label="Continue to dashboard"/></button>
    </form>
  </>;
  if (mode === "verify") return <>
    <h1>Verify your sign-in.</h1>
    <p>Open your authenticator app and enter the six-digit code for NovaMart.</p>
    <CodeForm factors={factors}/>
  </>;
  const enrollment = setup.enrollment;
  return <>
    <h1>Set up two-step verification.</h1>
    <p>Use an authenticator app, such as Google Authenticator or Microsoft Authenticator, to protect your administrator account.</p>
    {!enrollment ? <>
      <div className={styles.deviceHint}><Smartphone size={22} aria-hidden="true"/><p>Have your phone ready. You only need to set up the authenticator once.</p></div>
      <form action={begin} className="nmad-login-form" aria-busy={starting}>
        <ErrorNotice message={setup.error}/>
        <button type="submit" className="nmad-login-submit" disabled={starting}><Busy pending={starting} label="Set up authenticator"/></button>
      </form>
    </> : <>
      <section className={styles.qrPanel} aria-label="Authenticator setup">
        {enrollment.qrCode ? <>
          <p className={styles.step}>Scan this code in your authenticator app</p>
          <div className={styles.qrImage}><Image unoptimized width={196} height={196} src={enrollment.qrCode} alt="Private authenticator enrollment QR code"/></div>
        </> : <p className={styles.step}>Set up your authenticator using the private key below.</p>}
        <details className={styles.manual} open={enrollment.qrCode ? undefined : true}>
          <summary>{enrollment.qrCode ? "Cannot scan? Enter the setup key manually" : "Your private setup key"}</summary>
          <p>In your authenticator app, choose Enter a setup key. Name the account NovaMart and choose Time-based.</p>
          <code>{enrollment.secret}</code>
          <button type="button" className={styles.cancel} onClick={async()=>{
            try {await navigator.clipboard.writeText(enrollment.secret);setCopied(true);setCopyFailed(false);}
            catch {setCopied(false);setCopyFailed(true);}
          }}>{copied ? <><Check size={15} aria-hidden="true"/> Key copied</> : "Copy setup key"}</button>
          {copyFailed && <p role="status">Select and copy the key manually.</p>}
          <p>Keep this setup key private. Never send it in a message or screenshot.</p>
        </details>
      </section>
      <CodeForm key={enrollment.factorId} factors={[{id:enrollment.factorId,name:"NovaMart administrator",status:"unverified"}]}/>
    </>}
  </>;
}
