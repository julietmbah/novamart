import { createAdminClient as createClient } from '@/lib/supabase/server';
import { can, parseAdminAccess } from './access';
import { verifiedAdminClaims } from './mfa';
export async function getAdminAccess(permission = 'dashboard.read') {
  const db = await createClient();
  const {data, error} = await db.auth.getUser();
  if (error || !data.user?.email_confirmed_at) return {status: 'anonymous' as const};
  // getClaims verifies the token signature; the database independently requires AAL2.
  const claims = await db.auth.getClaims();
  const token = claims.data?.claims;
  if (claims.error || !token || token.sub !== data.user.id) return {status:'anonymous' as const};
  if (!verifiedAdminClaims(token)) {
    const eligibility = await db.rpc('admin_mfa_eligible');
    if (eligibility.error) throw new Error('Administrator access unavailable');
    return eligibility.data === true ? {status:'mfa_required' as const} : {status:'denied' as const};
  }
  const result = await db.rpc('admin_session');
  if (result.error) throw new Error('Administrator access unavailable');
  const access = parseAdminAccess(result.data);
  if (!access || !can(access, permission)) return {status: 'denied' as const};
  return {status: 'allowed' as const, access, email: data.user.email ?? ''};
}
