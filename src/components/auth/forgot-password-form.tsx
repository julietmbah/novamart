"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { ArrowLeft, ArrowRight, Info } from "lucide-react";
import "./auth-form.css";

function validateEmail(value: string): string {
  const email = value.trim();

  if (!email) {
    return "Please enter your email address.";
  }

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return "Please enter a valid email address.";
  }

  return "";
}

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [notice, setNotice] = useState(false);

  const emailInput = useRef<HTMLInputElement>(null);

  const error = attempted ? validateEmail(email) : "";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setAttempted(true);
    setNotice(false);

    if (validateEmail(email)) {
      emailInput.current?.focus();
      return;
    }

    // UI preview only: no request is sent and no email is stored.
    setEmail("");
    setAttempted(false);
    setNotice(true);
  }

  return (
    <form
      method="post"
      onSubmit={submit}
      noValidate
      className="w-full"
    >
      {/* Development notice */}
      <p
        className="flex items-start gap-2 rounded-xl border border-border bg-background p-3 text-xs leading-relaxed text-muted"
        style={{ marginBottom: "24px" }}
      >
        <Info
          size={16}
          className="mt-0.5 shrink-0 text-primary"
          aria-hidden="true"
        />

        Password recovery is not available yet. Please use a
        sample email address to try this form.
      </p>

      {/* Email address */}
      <div>
        <label
          htmlFor="recovery-email"
          className="block text-sm font-semibold text-foreground"
          style={{ marginBottom: "8px" }}
        >
          Email address
        </label>

        <input
          ref={emailInput}
          id="recovery-email"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            setNotice(false);
          }}
          placeholder="you@example.com"
          aria-invalid={Boolean(error)}
          aria-describedby={
            error ? "recovery-email-error" : undefined
          }
          className={`min-h-12 w-full min-w-0 rounded-xl border bg-background px-3 py-3 text-base text-foreground placeholder:text-muted sm:text-sm ${
            error ? "border-red-500" : "border-border"
          }`}
        />

        {error && (
          <p
            id="recovery-email-error"
            className="nm-auth-error text-xs font-medium"
            style={{ marginTop: "8px" }}
          >
            {error}
          </p>
        )}
      </div>

      {/* Send reset link button */}
      <div style={{ paddingTop: "24px" }}>
        <button
          type="submit"
          className="nm-button nm-primary w-full"
        >
          Send reset link
          <ArrowRight size={17} aria-hidden="true" />
        </button>
      </div>

      {/* Validation confirmation */}
      <div role="status" aria-live="polite">
        {notice && (
          <p
            className="rounded-xl border border-border bg-seafoam p-3 text-sm leading-relaxed text-foreground"
            style={{ marginTop: "16px" }}
          >
            Your sample email passed validation. Password
            recovery is not connected yet, so no email has
            been sent.
          </p>
        )}
      </div>

      {/* Back to sign in */}
      <div style={{ paddingTop: "24px" }}>
        <Link
          href="/login"
          className="flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-primary hover:underline"
        >
          <ArrowLeft size={17} aria-hidden="true" />
          Back to sign in
        </Link>
      </div>
    </form>
  );
}