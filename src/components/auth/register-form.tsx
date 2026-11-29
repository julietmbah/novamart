"use client";

import Link from "next/link";
import { useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, Info } from "lucide-react";
import PasswordInput from "./password-input";

type Fields = { fullName: string; email: string; password: string; confirmPassword: string };
type Errors = Partial<Record<keyof Fields, string>>;
const initial: Fields = { fullName: "", email: "", password: "", confirmPassword: "" };

function validate(fields: Fields): Errors {
  const errors: Errors = {};
  if (fields.fullName.trim().length < 2) errors.fullName = "Please enter your full name.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email.trim())) errors.email = "Please enter a valid email address.";
  if (fields.password.length < 8) errors.password = "Please use at least 8 characters.";
  else if (fields.password.length > 128) errors.password = "Please use no more than 128 characters.";
  if (!fields.confirmPassword) errors.confirmPassword = "Please confirm your password.";
  else if (fields.confirmPassword !== fields.password) errors.confirmPassword = "Your passwords do not match.";
  return errors;
}

export default function RegisterForm() {
  const [fields, setFields] = useState<Fields>(initial);
  const [attempted, setAttempted] = useState(false);
  const [notice, setNotice] = useState(false);
  const errors = attempted ? validate(fields) : {};

  function update(field: keyof Fields, value: string) {
    setFields((previous) => ({ ...previous, [field]: value }));
    setNotice(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAttempted(true);
    const invalid = validate(fields);
    const first = (Object.keys(invalid) as (keyof Fields)[])[0];
    if (first) {
      setNotice(false);
      document.getElementById(first)?.focus();
      return;
    }
    // UI-only milestone: never send, persist or log credentials here.
    setFields((previous) => ({ ...previous, password: "", confirmPassword: "" }));
    setAttempted(false);
    setNotice(true);
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <p className="flex items-start gap-2 rounded-xl border border-border bg-background p-3 text-xs leading-relaxed text-muted">
        <Info size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
        Registration preview. Please use sample details, not a real password.
      </p>
      {([{ id: "fullName", label: "Full name", type: "text", autoComplete: "name", placeholder: "Enter your full name" }, { id: "email", label: "Email address", type: "email", autoComplete: "email", placeholder: "you@example.com" }] as const).map((field) => (
        <div key={field.id} className="space-y-1.5">
          <label htmlFor={field.id} className="block text-sm font-semibold text-foreground">{field.label}</label>
          <input id={field.id} name={field.id} type={field.type} autoComplete={field.autoComplete} maxLength={field.id === "email" ? 254 : 120} required value={fields[field.id]} onChange={(event) => update(field.id, event.target.value)} placeholder={field.placeholder} aria-invalid={Boolean(errors[field.id])} aria-describedby={errors[field.id] ? `${field.id}-error` : undefined} className={`min-h-12 w-full min-w-0 rounded-xl border bg-background px-3 py-3 text-base text-foreground placeholder:text-muted sm:text-sm ${errors[field.id] ? "border-red-500" : "border-border"}`} />
          {errors[field.id] && <p id={`${field.id}-error`} className="nm-auth-error text-xs font-medium">{errors[field.id]}</p>}
        </div>
      ))}
      <PasswordInput id="password" label="Password" value={fields.password} onChange={(value) => update("password", value)} error={errors.password} hint="Use at least 8 characters." />
      <PasswordInput id="confirmPassword" label="Confirm password" value={fields.confirmPassword} onChange={(value) => update("confirmPassword", value)} error={errors.confirmPassword} />
      <button type="submit" className="nm-button nm-primary w-full">Create account <ArrowRight size={17} aria-hidden="true" /></button>
      {notice && <p role="status" className="rounded-xl border border-border bg-seafoam p-3 text-sm text-foreground">Your sample details passed validation. Account creation is not available yet.</p>}
      <p className="text-center text-sm text-muted">Already have an account? <Link href="/login" className="font-semibold text-primary hover:underline">Sign in</Link></p>
    </form>
  );
}
