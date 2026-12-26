"use client";

import { useState, useRef } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle, LogOut } from "lucide-react";
import { NAV_AUTH_CHANGED } from "./use-navbar-auth";
import { logoutCustomer } from "@/lib/auth/session-actions";
export default function SignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const busy = useRef(false);
  async function signOut() {
    if (busy.current) return;
    busy.current = true; setPending(true); setMessage("");
    try {
      const result = await logoutCustomer();
      if (result.ok) { window.dispatchEvent(new Event(NAV_AUTH_CHANGED)); router.replace("/login"); router.refresh(); }
      else setMessage(result.message);
    } catch { setMessage("Unable to sign out. Please try again."); }
    finally { busy.current = false; setPending(false); }
  }
  return <div className="flex flex-col gap-2"><button type="button" onClick={signOut} disabled={pending} className="nm-button nm-primary w-full disabled:opacity-70">{pending ? <><LoaderCircle size={18} className="animate-spin" aria-hidden="true" /> Signing out</> : <><LogOut size={18} aria-hidden="true" /> Sign out</>}</button>{message && <p role="alert" className="text-sm text-muted">{message}</p>}</div>;
}
