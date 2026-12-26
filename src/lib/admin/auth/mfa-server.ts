import { createAdminClient } from "@/lib/supabase/server";
import { can, parseAdminAccess } from "./access";
import { hasAuthMethod, parseFactors, verifiedAdminClaims } from "./mfa";

export type AdminDb = Awaited<ReturnType<typeof createAdminClient>>;

// Every setup/challenge action independently verifies the identity and staff eligibility.
// Nothing in this context creates an administrative grant.
export async function getAdminMfaContext(existing?:AdminDb) {
  const db = existing ?? await createAdminClient();
  const identity = await db.auth.getUser();
  if (identity.error || !identity.data.user?.email_confirmed_at) return {status:"anonymous" as const};
  const claims = await db.auth.getClaims();
  const token = claims.data?.claims;
  const aal = token?.aal;
  if (claims.error || !token || token.sub !== identity.data.user.id || !hasAuthMethod(token,"password") || (aal !== "aal1" && aal !== "aal2")) {
    return {status:"anonymous" as const};
  }
  if (aal === "aal2" && !verifiedAdminClaims(token)) return {status:"denied" as const};
  const eligible = await db.rpc("admin_mfa_eligible");
  if (eligible.error) return {status:"unavailable" as const};
  if (eligible.data !== true) return {status:"denied" as const};
  return {status:"eligible" as const,db,aal,userId:identity.data.user.id,sessionId:token.session_id,email:identity.data.user.email ?? ""};
}

export async function loadMfaFactors(db:AdminDb) {
  const result = await db.auth.mfa.listFactors();
  return result.error ? null : parseFactors(result.data?.all);
}

// The provider has to issue an AAL2 token. A successful challenge response or
// browser-supplied flag is not sufficient. The RPC rechecks AAL2 independently.
export async function grantVerifiedAdminSession(db:AdminDb):Promise<boolean> {
  const verified = await db.auth.getClaims();
  if (verified.error || !verifiedAdminClaims(verified.data?.claims)) return false;
  const audit = await db.rpc("admin_record_signin");
  if (audit.error || audit.data !== true) return false;
  const access = await db.rpc("admin_session");
  if (access.error || !can(parseAdminAccess(access.data),"dashboard.read")) {
    await db.rpc("admin_end_session");
    return false;
  }
  return true;
}
