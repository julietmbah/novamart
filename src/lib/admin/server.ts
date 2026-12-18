import { createClient } from '@/lib/supabase/server';
import { can, parseAdminAccess } from './access';
export async function getAdminAccess(permission = 'dashboard.read') {
  const db = await createClient();
  const {data, error} = await db.auth.getUser();
  if (error || !data.user?.email_confirmed_at) return {status: 'anonymous' as const};
  const result = await db.rpc('admin_session');
  if (result.error) throw new Error('Administrator access unavailable');
  const access = parseAdminAccess(result.data);
  if (!access || !can(access, permission)) return {status: 'denied' as const};
  return {status: 'allowed' as const, access, email: data.user.email ?? ''};
}
