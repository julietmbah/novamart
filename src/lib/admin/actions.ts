'use server';
import { createClient } from '@/lib/supabase/server';
import { loginSchema } from '@/lib/auth/session-schema';
import { can, parseAdminAccess } from './access';
import { redirect } from 'next/navigation';
export async function adminLogin(previous: string, form: FormData): Promise<string> {
  void previous;
  const parsed = loginSchema.safeParse({email: form.get('email'), password: form.get('password')});
  if (!parsed.success) return 'Enter a valid email address and password.';
  try {
    const db = await createClient();
    const {data,error} = await db.auth.signInWithPassword(parsed.data);
    if (error || !data.session) return 'Unable to sign in. Check your details and try again.';
    const access = await db.rpc('admin_session');
    if (access.error || !can(parseAdminAccess(access.data),'dashboard.read')) {
      await db.auth.signOut({scope:'local'});
      return 'Unable to sign in to the administrator portal.';
    }
    const audit = await db.rpc('admin_record_signin');
    if (audit.error || audit.data !== true) { await db.auth.signOut({scope:'local'}); return 'Unable to sign in. Please try again.'; }
  } catch { return 'Unable to sign in. Please try again.'; }
  redirect('/admin');
}
export async function adminLogout() {
  const db = await createClient();
  const {error} = await db.auth.signOut({scope:'local'});
  if (error) throw new Error('Unable to sign out. Please try again.');
  redirect('/admin/login');
}
