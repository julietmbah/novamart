"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import type { FormEvent } from "react";
import { ArrowRight, CircleAlert, MailCheck, LoaderCircle } from "lucide-react";
import PasswordInput from "./password-input";
import { registerCustomer } from "@/lib/auth/register-action";
import { registerSchema, fieldErrors, type RegisterFields, type RegisterResult } from "@/lib/auth/register-schema";

const initial: RegisterFields = { fullName: "", email: "", password: "", confirmPassword: "" };

export default function RegisterForm() {
  const [fields, setFields] = useState<RegisterFields>(initial);
  const [attempted, setAttempted] = useState(false);
  const [result, setResult] = useState<RegisterResult | null>(null);
  const [pending, startTransition] = useTransition();
  const submitting = useRef(false);
  const validation = attempted ? registerSchema.safeParse(fields) : null;
  const errors = {
    ...(validation && !validation.success ? fieldErrors(validation.error) : {}),
    ...(result?.status === "error" ? result.errors : {}),
  };

  function update(field: keyof RegisterFields, value: string) {
    setFields((previous) => ({ ...previous, [field]: value }));
    setResult(null);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setAttempted(true);
    setResult(null);
    const parsed = registerSchema.safeParse(fields);
    if (!parsed.success) {
      const first = Object.keys(fieldErrors(parsed.error))[0];
      if (first) document.getElementById(first)?.focus();
      return;
    }
    submitting.current = true;
    startTransition(async () => {
      try {
        const response = await registerCustomer(parsed.data);
        setResult(response);
        if (response.status !== "error") {
          setFields(initial);
          setAttempted(false);
        }
      } catch {
        setResult({ status: "error", message: "Something went wrong. Please try again." });
      } finally {
        submitting.current = false;
      }
    });
  }

  if (result && result.status !== "error") {
    return (
      <div className="flex flex-col gap-5" role="status">
        <div className="rounded-xl border border-border bg-seafoam p-5 text-foreground">
          <MailCheck size={32} className="mb-3 text-primary" aria-hidden="true" />
          <h2 className="font-heading text-xl font-bold">{result.status === "active" ? "Account active" : "Check your email"}</h2>
          <p className="mt-2 text-sm leading-relaxed">{result.message}</p>
        </div>
        <Link href="/login" className="nm-button nm-primary w-full">Go to sign in <ArrowRight size={17} aria-hidden="true" /></Link>
        {result.status !== "active" && <Link href="/resend-verification" className="text-center text-sm font-semibold text-primary hover:underline">Resend verification email</Link>}
        <button type="button" className="text-sm font-semibold text-primary hover:underline" onClick={() => setResult(null)}>Use a different email address</button>
      </div>
    );
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="w-full" aria-busy={pending}>
      <fieldset disabled={pending} className="m-0 min-w-0 border-0 p-0" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
        {([{ id: "fullName", label: "Full name", type: "text", autoComplete: "name", placeholder: "Enter your full name" }, { id: "email", label: "Email address", type: "email", autoComplete: "email", placeholder: "you@example.com" }] as const).map((field) => (
          <div key={field.id} className="space-y-1.5">
            <label htmlFor={field.id} className="block text-sm font-semibold text-foreground">{field.label}</label>
            <input id={field.id} name={field.id} type={field.type} autoComplete={field.autoComplete} maxLength={field.id === "email" ? 254 : 120} required value={fields[field.id]} onChange={(event) => update(field.id, event.target.value)} placeholder={field.placeholder} aria-invalid={Boolean(errors[field.id])} aria-describedby={errors[field.id] ? `${field.id}-error` : undefined} className={`min-h-12 w-full min-w-0 rounded-xl border bg-background px-3 py-3 text-base text-foreground placeholder:text-muted sm:text-sm ${errors[field.id] ? "border-red-500" : "border-border"}`} />
            {errors[field.id] && <p id={`${field.id}-error`} className="nm-auth-error text-xs font-medium">{errors[field.id]}</p>}
          </div>
        ))}
        <PasswordInput id="password" label="Password" value={fields.password} onChange={(value) => update("password", value)} error={errors.password} hint="Use at least 8 characters (maximum 72 bytes)." />
        <PasswordInput id="confirmPassword" label="Confirm password" value={fields.confirmPassword} onChange={(value) => update("confirmPassword", value)} error={errors.confirmPassword} />
        {result?.status === "error" && (
          <div role="alert" className="nm-auth-error flex items-start gap-2 rounded-xl border border-border bg-background p-3 text-sm leading-relaxed">
            <CircleAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />{result.message}
          </div>
        )}
        <div style={{ paddingTop: "8px" }}>
          <button type="submit" disabled={pending} className="nm-button nm-primary w-full disabled:cursor-not-allowed disabled:opacity-70">
            {pending ? <><LoaderCircle size={18} className="animate-spin" aria-hidden="true" /> Creating account</> : <>Create account <ArrowRight size={17} aria-hidden="true" /></>}
          </button>
        </div>
      </fieldset>
      <p className="text-center text-sm text-muted" style={{ marginTop: "24px" }}>Already have an account? <Link href="/login" className="font-semibold text-primary hover:underline">Sign in</Link></p>
    </form>
  );
}
