"use client";

import { useEffect, useState } from "react";

type Status = "loading" | "guest" | "customer" | "unavailable";
export const NAV_AUTH_CHANGED = "novamart-auth-changed";

export function useNavbarAuth(pathname: string) {
  const [state, setState] = useState<{ path: string; status: Status } | null>(null);
  useEffect(() => {
    let disposed = false;
    let controller: AbortController | undefined;
    async function check() {
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const response = await fetch("/api/auth/status", { cache: "no-store", credentials: "same-origin", signal: current.signal });
        if (!response.ok) throw new Error("Unavailable");
        const data: { authenticated?: boolean } = await response.json();
        if (!disposed && !current.signal.aborted) setState({ path: pathname, status: data.authenticated === true ? "customer" : "guest" });
      } catch {
        if (!disposed && !current.signal.aborted) setState({ path: pathname, status: "unavailable" });
      }
    }
    const refresh = () => { void check(); };
    const visible = () => { if (document.visibilityState === "visible") refresh(); };
    const storage = (event: StorageEvent) => { if (event.key === "novamart-auth-revision") refresh(); };
    refresh();
    window.addEventListener("storage", storage);
    window.addEventListener("focus", refresh);
    window.addEventListener(NAV_AUTH_CHANGED, refresh);
    document.addEventListener("visibilitychange", visible);
    return () => {
      disposed = true;
      controller?.abort();
      window.removeEventListener("storage", storage);
      window.removeEventListener("focus", refresh);
      window.removeEventListener(NAV_AUTH_CHANGED, refresh);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [pathname]);
  return state?.path === pathname ? state.status : "loading";
}
