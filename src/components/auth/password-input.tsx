"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import styles from "./auth-fields.module.css";


type PasswordInputProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  autoComplete?: "new-password" | "current-password";
};

export default function PasswordInput({ id, label, value, onChange, error, hint, autoComplete = "new-password" }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;

  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-foreground">{label}</label>
      <div className={`flex min-h-12 min-w-0 items-center rounded-xl border bg-background ${styles.passwordField} ${error ? "border-red-500" : "border-border"}`}>
        <input
          id={id}
          name={id}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          required
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          placeholder={autoComplete === "current-password" ? "Enter your password" : "Enter password"}
          className={`w-full min-w-0 flex-1 bg-transparent px-3 py-3 text-base text-foreground placeholder:text-muted sm:text-sm ${styles.passwordControl}`}
        />
        <button type="button" onClick={() => setVisible((previous) => !previous)} aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`} className={`grid size-11 shrink-0 place-items-center rounded-lg text-muted hover:text-primary ${styles.visibilityButton}`}>
          {visible ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p>}
      {error && <p id={`${id}-error`} className="nm-auth-error text-xs font-medium">{error}</p>}
    </div>
  );
}
