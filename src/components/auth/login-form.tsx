"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import PasswordInput from "./password-input";
import { loginCustomer } from "@/lib/auth/session-actions";
import { loginSchema } from "@/lib/auth/session-schema";

function PasswordResetNotice() {
  const status = useSearchParams().get("passwordReset");
  if (status === "success") {
    return <p role="status" className="rounded-xl border border-border bg-seafoam p-4 text-sm text-foreground">Password updated successfully. Sign in with your new password.</p>;
  }
  if (status === "signout-failed") {
    return <p role="status" className="rounded-xl border border-border bg-background p-4 text-sm text-foreground">Password updated, but automatic sign-out could not be confirmed. If you are still signed in, visit <Link href="/account" className="font-semibold text-primary underline">your account</Link> and sign out before signing in again.</p>;
  }
  return null;
}

export default function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    setMessage("");
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === "email" || issue.path[0] === "password") next[issue.path[0]] ??= issue.message;
      }
      setErrors(next);
      document.getElementById(next.email ? "email" : "password")?.focus();
      return;
    }
    setErrors({});
    busy.current = true;
    setPending(true);
    try {
      const result = await loginCustomer(parsed.data);
      if (result.ok) {
        setPassword("");
        window.dispatchEvent(new Event("novamart-auth-changed"));
        router.replace("/products");
        router.refresh();
        return;
      }
      setMessage(result.message);
    } catch { setMessage("Unable to connect. Please try again."); }
    finally { busy.current = false; setPending(false); }
  }

  return (
    <form method="post" onSubmit={submit} noValidate aria-busy={pending}>
      <fieldset disabled={pending} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        <Suspense fallback={null}><PasswordResetNotice /></Suspense>
        <div className="space-y-1.5">
          <label htmlFor="email" className="block text-sm font-semibold text-foreground">Email address</label>
          <input id="email" name="email" type="email" autoComplete="username" required maxLength={254} value={email} onChange={e => { setEmail(e.target.value); setMessage(""); setErrors(v => ({ ...v, email: undefined })); }} placeholder="you@example.com" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "email-error" : undefined} className={`min-h-12 w-full rounded-xl border bg-background px-3 py-3 text-base text-foreground placeholder:text-muted sm:text-sm ${errors.email ? "border-red-500" : "border-border"}`} />
          {errors.email && <p id="email-error" className="nm-auth-error text-xs font-medium">{errors.email}</p>}
        </div>
        <PasswordInput id="password" label="Password" value={password} onChange={v => { setPassword(v); setMessage(""); setErrors(e => ({ ...e, password: undefined })); }} error={errors.password} autoComplete="current-password" />
        <div className="flex justify-end"><Link href="/forgot-password" className="text-sm font-semibold text-primary hover:underline">Forgot password?</Link></div>
        {message && <p role="alert" className="nm-auth-error rounded-xl border border-border bg-background p-3 text-sm">{message}</p>}
        <div className="nm-auth-action-gap"><button type="submit" disabled={pending} className="nm-button nm-primary w-full disabled:opacity-70">{pending ? <><LoaderCircle size={18} className="animate-spin" aria-hidden="true" /> Signing in</> : <>Sign in <ArrowRight size={17} aria-hidden="true" /></>}</button></div>
      </fieldset>
      <p className="mt-4 text-center text-sm text-muted">Not verified yet? <Link href="/resend-verification" className="font-semibold text-primary hover:underline">Resend verification email</Link></p>
      <p className="mt-6 text-center text-sm text-muted">New to NovaMart? <Link href="/register" className="font-semibold text-primary hover:underline">Create an account</Link></p>
    </form>
  );
}
