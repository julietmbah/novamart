"use client";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Mail, LoaderCircle } from "lucide-react";
import { resendConfirmation } from "@/lib/auth/account-actions";
import { emailSchema, type AuthResult } from "@/lib/auth/session-schema";

export default function ResendConfirmationForm() {
  const [email, setEmail] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<AuthResult | null>(null);
  const [lastSent, setLastSent] = useState(0);
  const busy = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy.current) return;
    const parsed = emailSchema.safeParse(email);
    if (!parsed.success) { setResult({ ok: false, message: "Enter a valid email address." }); return; }
    if (Date.now() - lastSent < 60_000) { setResult({ ok: false, message: "Please wait at least 60 seconds before trying again." }); return; }
    busy.current = true; setPending(true); setResult(null);
    try { const response = await resendConfirmation(parsed.data); setResult(response); if (response.ok) setLastSent(Date.now()); }
    catch { setResult({ ok: false, message: "Unable to connect. Please try again." }); }
    finally { busy.current = false; setPending(false); }
  }
  return <form method="post" onSubmit={submit} noValidate aria-busy={pending} className="flex flex-col gap-5">
    <fieldset disabled={pending} className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0">
      <div className="space-y-2"><label htmlFor="resend-email" className="block text-sm font-semibold text-foreground">Email address</label><input id="resend-email" type="email" name="email" required autoComplete="email" maxLength={254} value={email} onChange={e => { setEmail(e.target.value); setResult(null); }} placeholder="you@example.com" className="min-h-12 w-full rounded-xl border border-border bg-background px-3 py-3 text-sm text-foreground placeholder:text-muted" /></div>
      {result && <p role={result.ok ? "status" : "alert"} className={`rounded-xl border border-border p-3 text-sm ${result.ok ? "bg-seafoam text-foreground" : "bg-background text-red-600"}`}>{result.message}</p>}
      <button type="submit" disabled={pending} className="nm-button nm-primary w-full disabled:opacity-70">{pending ? <LoaderCircle size={18} className="animate-spin" aria-hidden="true" /> : <Mail size={18} aria-hidden="true" />} {pending ? "Sending email" : "Send verification email"}</button>
    </fieldset>
    <Link href="/login" className="flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-primary hover:underline"><ArrowLeft size={17} aria-hidden="true" /> Back to sign in</Link>
  </form>;
}
