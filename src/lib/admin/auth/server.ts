import { createAdminClient as createClient } from '@/lib/supabase/server';
import { can, parseAdminAccess } from './access';
import { verifiedAdminClaims } from './mfa';
export async function getAdminAccess(permission = 'dashboard.read') {
  const db = await createClient();
  const {data, error} = await db.auth.getUser();
  if (error || !data.user?.email_confirmed_at) return {status: 'anonymous' as const};
  // getClaims verifies the token signature; the database independently enforces the configured verification policy.
  const claims = await db.auth.getClaims();
  const token = claims.data?.claims;
  if (claims.error || !token || token.sub !== data.user.id) return {status:'anonymous' as const};
  if (!verifiedAdminClaims(token)) {
    const eligibility = await db.rpc('admin_mfa_eligible');
    if (eligibility.error) throw new Error('Administrator access unavailable');
    if (eligibility.data !== true) return {status:'denied' as const};
    const email = await db.rpc('admin_email_otp_status');
    if (email.error) throw new Error('Administrator access unavailable');
    // AAL1 is accepted only after the database has independently verified and
    // granted the email-only session. Never trust UI or query-string state.
    if (email.data !== 'verified') return {status:'mfa_required' as const};
  }
  const result = await db.rpc('admin_session');
  if (result.error) throw new Error('Administrator access unavailable');
  const access = parseAdminAccess(result.data);
  if (!access) {
    const email = await db.rpc('admin_email_otp_status');
    if (email.error) throw new Error('Administrator access unavailable');
    if (email.data === 'required' || email.data === 'email_required' || email.data === 'email_restart') return {status:'mfa_required' as const};
    return {status:'denied' as const};
  }
  if (!can(access, permission)) return {status:'denied' as const};
  return {status: 'allowed' as const, access, email: data.user.email ?? ''};
}
