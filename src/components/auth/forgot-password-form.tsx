"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowLeft, ArrowRight, LoaderCircle } from "lucide-react";
import { requestPasswordReset } from "@/lib/auth/session-actions";
import { emailSchema, type AuthResult } from "@/lib/auth/session-schema";

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<AuthResult | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    setResult(null);
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) { setError("Please enter a valid email address."); input.current?.focus(); return; }
    setError(""); busy.current = true; setPending(true);
    try { setResult(await requestPasswordReset(parsed.data)); }
    catch { setResult({ ok: false, message: "Unable to connect. Please try again." }); }
    finally { busy.current = false; setPending(false); }
  }
  return (
    <form method="post" onSubmit={submit} noValidate aria-busy={pending}>
      <label htmlFor="recovery-email" className="mb-2 block text-sm font-semibold text-foreground">Email address</label>
      <input ref={input} id="recovery-email" name="email" type="email" autoComplete="email" required maxLength={254} disabled={pending} value={email} onChange={e => { setEmail(e.target.value); setError(""); setResult(null); }} placeholder="you@example.com" aria-invalid={Boolean(error)} aria-describedby={error ? "recovery-email-error" : undefined} className={`min-h-12 w-full rounded-xl border bg-background px-3 py-3 text-base text-foreground placeholder:text-muted sm:text-sm ${error ? "border-red-500" : "border-border"}`} />
      {error && <p id="recovery-email-error" className="nm-auth-error mt-2 text-xs font-medium">{error}</p>}
      <div className="nm-auth-secondary-gap"><button type="submit" disabled={pending} className="nm-button nm-primary w-full disabled:opacity-70">{pending ? <><LoaderCircle size={18} className="animate-spin" aria-hidden="true" /> Sending reset link</> : <>Send reset link <ArrowRight size={17} aria-hidden="true" /></>}</button></div>
      {result && <p role={result.ok ? "status" : "alert"} className={`mt-4 rounded-xl border border-border p-3 text-sm leading-relaxed ${result.ok ? "bg-seafoam text-foreground" : "nm-auth-error bg-background"}`}>{result.message}</p>}
      <div className="nm-auth-secondary-gap"><Link href="/login" className="flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-primary hover:underline"><ArrowLeft size={17} aria-hidden="true" /> Back to sign in</Link></div>
    </form>
  );
}
