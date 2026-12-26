/** Keep the default Supabase cookie for existing customer accounts.
 * Staff and recovery tokens never use the browser customer's storage key. */
export type SessionContext = "customer" | "admin" | "recovery";
export const adminCookieName = "novamart-admin-auth-token";
export const recoveryCookieName = "novamart-recovery-auth-token";
export function sessionCookieOptions(context: SessionContext) {
  // The app performs customer Auth on the server; preserve the SDK's default
  // customer cookie name, but protect it just like staff and recovery cookies.
  return { ...(context === "customer" ? {} : { name: context === "admin" ? adminCookieName : recoveryCookieName }),
    httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/" };
}
export function routeSessionContext(path: string): SessionContext {
  if (path === "/admin" || path.startsWith("/admin/") || path === "/api/admin" || path.startsWith("/api/admin/")) return "admin";
  if (path === "/auth/recovery" || path === "/reset-password" || path === "/auth/reset-password") return "recovery";
  return "customer";
}
