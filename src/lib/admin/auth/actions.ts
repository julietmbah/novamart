'use server';
import { createAdminClient as createClient } from '@/lib/supabase/server';
import { loginSchema } from '@/lib/auth/session-schema';
import { redirect } from 'next/navigation';
import { issueAdminEmailOtp } from './email-otp-server';
export async function adminLogin(previous: string, form: FormData): Promise<string> {
  void previous;
  const parsed = loginSchema.safeParse({email: form.get('email'), password: form.get('password')});
  if (!parsed.success) return 'Enter a valid email address and password.';
  let destination = '/admin/mfa';
  try {
    const db = await createClient();
    const {data,error} = await db.auth.signInWithPassword(parsed.data);
    if (error || !data.session) return 'Unable to sign in. Check your details and try again.';
    try {
      // A password authenticates the identity, not the administrator grant.
      const eligible = await db.rpc('admin_mfa_eligible');
      if (eligible.error || eligible.data !== true) {
        await db.auth.signOut({scope:'local'});
        return 'Unable to sign in to the administrator portal.';
      }
      const step = await db.rpc('admin_email_otp_status');
      if (step.error) throw new Error('Administrator verification unavailable');
      if (step.data === 'email_required') {
        // Automatic delivery after a successful staff password sign-in.
        // The send action independently rechecks identity and authorization.
        const sent = await issueAdminEmailOtp({message:'',sent:false}, db);
        destination = '/admin/mfa?delivery=' + (sent.sent ? 'sent' : 'retry');
      }
    } catch {
      await db.auth.signOut({scope:'local'});
      return 'Unable to sign in. Please try again.';
    }
  } catch { return 'Unable to sign in. Please try again.'; }
  redirect(destination);
}
export async function adminLogout() {
  const db = await createClient();
  const {data:auth,error:identityError} = await db.auth.getUser();
  if (auth.user && !identityError) {
    const revoked = await db.rpc('admin_end_session');
    if (revoked.error || revoked.data !== true) throw new Error('Unable to sign out securely. Please try again.');
  } else if (identityError && identityError.name !== 'AuthSessionMissingError') {
    throw new Error('Unable to sign out. Please try again.');
  }
  const {error} = await db.auth.signOut({scope:'local'});
  if (error && error.name !== 'AuthSessionMissingError') throw new Error('Unable to sign out. Please try again.');
  redirect('/admin/login');
}
