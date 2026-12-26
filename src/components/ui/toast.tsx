"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { CheckCircle2, AlertCircle, X } from "lucide-react";

type Notice = { id: number; kind: "success" | "error"; message: string; viewCart?: boolean };
const EMPTY: Notice[] = [];
let notices: Notice[] = EMPTY;
let nextId = 0;
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function emit() { listeners.forEach(listener => listener()); }
function snapshot() { return notices; }
function serverSnapshot() { return EMPTY; }
function dismiss(id: number) {
  clearTimeout(timers.get(id)); timers.delete(id);
  notices = notices.filter(notice => notice.id !== id); emit();
}
function pause(id: number) { clearTimeout(timers.get(id)); timers.delete(id); }
function resume(id: number) {
  pause(id);
  timers.set(id, setTimeout(() => dismiss(id), 6500));
}
export function notify(kind: Notice["kind"], message: string, viewCart = false) {
  if (typeof window === "undefined") return;
  const id = ++nextId;
  if (notices.length >= 3) dismiss(notices[0].id);
  notices = [...notices, { id, kind, message, viewCart }]; emit();
  resume(id);
}
export default function ToastViewport() {
  const list = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  return <div className="nm-toast-viewport" role="region" aria-label="Notifications">
    {list.map(notice => <div key={notice.id} className={`nm-toast nm-toast-${notice.kind}`} onMouseEnter={() => pause(notice.id)} onMouseLeave={() => resume(notice.id)} onFocusCapture={() => pause(notice.id)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) resume(notice.id); }}>
      <div className="nm-toast-icon" aria-hidden="true">{notice.kind === "success" ? <CheckCircle2 size={22}/> : <AlertCircle size={22}/>}</div>
      <div className="nm-toast-copy"><div role={notice.kind === "error" ? "alert" : "status"}><strong>{notice.kind === "success" ? "Shopping updated" : "Something went wrong"}</strong><p>{notice.message}</p></div>{notice.viewCart && <Link href="/cart" onClick={() => dismiss(notice.id)}>View cart</Link>}</div>
      <button type="button" className="nm-toast-close" aria-label="Dismiss notification" onClick={() => dismiss(notice.id)}><X size={17}/></button>
    </div>)}
  </div>;
}
