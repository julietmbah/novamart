"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, CircleAlert, LoaderCircle, Save } from "lucide-react";
import { updateCustomerProfile } from "@/lib/auth/account-actions";
import { profileSchema } from "@/lib/auth/profile-schema";
import type { AuthResult } from "@/lib/auth/session-schema";

export default function ProfileForm({ fullName, phone }: { fullName: string; phone: string }) {
  const router = useRouter();
  const [name, setName] = useState(fullName);
  const [number, setNumber] = useState(phone);
  const [saved, setSaved] = useState({ fullName, phone });
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<AuthResult | null>(null);
  const busy = useRef(false);
  const dirty = name !== saved.fullName || number !== saved.phone;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !dirty) return;
    const parsed = profileSchema.safeParse({ fullName: name, phone: number });
    if (!parsed.success) {
      setResult({ ok: false, message: parsed.error.issues[0].message });
      return;
    }
    busy.current = true;
    setPending(true);
    setResult(null);
    try {
      const response = await updateCustomerProfile(parsed.data);
      setResult(response);
      if (response.ok) {
        setName(parsed.data.fullName);
        setNumber(parsed.data.phone);
        setSaved(parsed.data);
        router.refresh();
      }
    } catch {
      setResult({ ok: false, message: "Unable to save. Please try again." });
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  function discard() {
    setName(saved.fullName);
    setNumber(saved.phone);
    setResult(null);
  }

  return (
    <form className="nma-profile-form" onSubmit={submit} method="post" noValidate aria-busy={pending}>
      <fieldset disabled={pending}>
        <div className="nma-field">
          <label htmlFor="profile-name">Full name <span aria-hidden="true">*</span></label>
          <input id="profile-name" name="fullName" required autoComplete="name" maxLength={120} value={name} onChange={(event) => { setName(event.target.value); setResult(null); }} placeholder="Enter your full name" />
        </div>
        <div className="nma-field">
          <label htmlFor="profile-phone">Phone number <small>Optional</small></label>
          <input id="profile-phone" name="phone" type="tel" autoComplete="tel" maxLength={32} value={number} onChange={(event) => { setNumber(event.target.value); setResult(null); }} placeholder="Enter phone number" aria-describedby="profile-phone-hint" />
          <p id="profile-phone-hint">Include your country code where applicable.</p>
        </div>
        {result && <p role={result.ok ? "status" : "alert"} className={`nma-notice ${result.ok ? "nma-notice-success" : "nma-notice-error"}`}>{result.ok ? <CircleCheck size={19} aria-hidden="true" /> : <CircleAlert size={19} aria-hidden="true" />}{result.message}</p>}
        <div className="nma-form-actions">
          <button type="button" className="nma-outline" disabled={!dirty || pending} onClick={discard}>Discard changes</button>
          <button type="submit" disabled={pending || !dirty} className="nma-primary">{pending ? <LoaderCircle size={17} className="nma-spin" aria-hidden="true" /> : <Save size={17} aria-hidden="true" />}{pending ? "Saving changes" : "Save changes"}</button>
        </div>
      </fieldset>
    </form>
  );
}
