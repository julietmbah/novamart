"use client";

import { useActionState, useState } from "react";
import { ArrowRight, LoaderCircle } from "lucide-react";
import PasswordInput from "./password-input";
import { resetCustomerPassword } from "@/lib/auth/session-actions";
import type { AuthResult } from "@/lib/auth/session-schema";

export default function ResetPasswordForm() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [result, formAction, pending] = useActionState<AuthResult | null, FormData>(
    resetCustomerPassword,
    null,
  );

  return (
    <form action={formAction} noValidate aria-busy={pending}>
      <fieldset disabled={pending} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        <PasswordInput
          id="password"
          label="New password"
          value={password}
          onChange={setPassword}
          hint="Use at least 8 characters and at most 72 bytes."
          autoComplete="new-password"
        />
        <PasswordInput
          id="confirmPassword"
          label="Confirm new password"
          value={confirmPassword}
          onChange={setConfirmPassword}
          autoComplete="new-password"
        />
        {!pending && result && !result.ok && (
          <p role="alert" className="nm-auth-error rounded-xl border border-border p-3 text-sm">
            {result.message}
          </p>
        )}
        <div className="nm-auth-action-gap">
          <button type="submit" className="nm-button nm-primary w-full disabled:opacity-70" disabled={pending}>
            {pending ? (
              <><LoaderCircle size={18} className="animate-spin" aria-hidden="true" /> Updating password</>
            ) : (
              <>Update password <ArrowRight size={17} aria-hidden="true" /></>
            )}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
