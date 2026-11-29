"use client";

import Link from "next/link";
import { useState } from "react";
import type { FormEvent } from "react";
import { ArrowRight, Info } from "lucide-react";
import PasswordInput from "./password-input";

type Fields = { email: string; password: string };
type Errors = Partial<Record<keyof Fields, string>>;

function validate({ email, password }: Fields): Errors {
  const errors: Errors = {};
  if (!email.trim()) {
    errors.email = "Please enter your email address.";
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    errors.email = "Please enter a valid email address.";
  }
  if (!password) errors.password = "Please enter your password.";
  return errors;
}

export default function LoginForm() {
  const [fields, setFields] = useState<Fields>({ email: "", password: "" });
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
    // Interface preview only. No authentication request or credential storage.
    setFields((previous) => ({ ...previous, password: "" }));
    setAttempted(false);
    setNotice(true);
  }

  return (
    <form method="post" onSubmit={submit} noValidate className="space-y-4">
      <p className="flex items-start gap-2 rounded-xl border border-border bg-background p-3 text-xs leading-relaxed text-muted">
        <Info size={16} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
        Sign-in preview. Please use sample details, not your real password.
      </p>

      <div className="space-y-1.5">
        <label htmlFor="email" className="block text-sm font-semibold text-foreground">
          Email address
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          maxLength={254}
          required
          value={fields.email}
          onChange={(event) => update("email", event.target.value)}
          placeholder="you@example.com"
          aria-invalid={Boolean(errors.email)}
          aria-describedby={errors.email ? "email-error" : undefined}
          className={`min-h-12 w-full min-w-0 rounded-xl border bg-background px-3 py-3 text-base text-foreground placeholder:text-muted sm:text-sm ${errors.email ? "border-red-500" : "border-border"}`}
        />
        {errors.email && <p id="email-error" className="nm-auth-error text-xs font-medium">{errors.email}</p>}
      </div>

      <PasswordInput
        id="password"
        label="Password"
        value={fields.password}
        onChange={(value) => update("password", value)}
        error={errors.password}
        autoComplete="current-password"
      />

      <div className="flex justify-end">
        <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">
          Forgot password?
        </Link>
      </div>

      <button type="submit" className="nm-button nm-primary w-full">
        Sign in <ArrowRight size={17} aria-hidden="true" />
      </button>

      {notice && (
        <p role="status" className="rounded-xl border border-border bg-seafoam p-3 text-sm text-foreground">
          Your sample details passed validation. Signing in is not available yet.
        </p>
      )}

      <p className="text-center text-sm text-muted">
        New to NovaMart?{" "}
        <Link href="/register" className="font-semibold text-primary hover:underline">Create an account</Link>
      </p>
    </form>
  );
}
