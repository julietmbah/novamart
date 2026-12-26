"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { AlertCircle, ArrowRight, Eye, EyeOff, LoaderCircle, Mail } from "lucide-react";
import { adminLogin } from "@/lib/admin/auth/actions";

export default function AdminLoginForm() {
  const [message, action, pending] = useActionState(adminLogin, "");
  const [visible, setVisible] = useState(false);
  return (
    <form action={action} onSubmit={() => setVisible(false)} className="nmad-login-form" aria-busy={pending}>
      <label htmlFor="admin-email">Email address</label>
      <div className="nmad-input-wrap"><Mail size={19} aria-hidden="true" />
        <input id="admin-email" name="email" type="email" autoComplete="username" required maxLength={254} placeholder="admin@example.com" />
      </div>
      <div className="nmad-password-label"><label htmlFor="admin-password">Password</label><Link href="/forgot-password">Forgot password?</Link></div>
      <div className="nmad-input-wrap">
        <input id="admin-password" name="password" type={visible && !pending ? "text" : "password"} autoComplete="current-password" required maxLength={128} placeholder="Enter your password" />
        <button type="button" className="nmad-password-toggle" onClick={() => setVisible(previous => !previous)} aria-label={visible ? "Hide password" : "Show password"} disabled={pending}>
          {visible && !pending ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      </div>
      {message && <p role="alert" className="nmad-auth-alert"><AlertCircle size={19} aria-hidden="true" /><span>{message}</span></p>}
      <button type="submit" className="nmad-login-submit" disabled={pending}>{pending ? <><LoaderCircle size={19} className="nmad-spin" aria-hidden="true" /> Signing in</> : <>Sign in <ArrowRight size={19} aria-hidden="true" /></>}</button>
    </form>
  );
}
