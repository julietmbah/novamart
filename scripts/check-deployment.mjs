// Hosted release gate — offline environment checks and optional read-only probe.
// Never display values of environment settings, HTTP bodies, or provider errors.
import { pathToFileURL } from 'node:url';

const REF = /^[a-z0-9]{20}$/;
const FLAGS = [
  'NOVAMART_ENABLE_ORDER_PREPARATION',
  'NOVAMART_ENABLE_TEST_PAYMENTS',
  'NOVAMART_ENABLE_TEST_INVENTORY',
  'NOVAMART_ENABLE_TEST_WEBHOOKS',
  'NOVAMART_ALLOW_LEGACY_TEST_WEBHOOK_SIGNATURE',
  'NOVAMART_ENABLE_TEST_RECEIPT_EMAILS',
];
const SECRETS = [
  'SUPABASE_SERVICE_ROLE_KEY', 'PAYSTACK_SECRET_KEY', 'PAYSTACK_WEBHOOK_SIGNING_SECRET',
  'RESEND_API_KEY', 'NOVAMART_TEST_RECEIPT_EMAIL_ALLOWLIST', 'NOVAMART_RECEIPT_EMAIL_FROM',
];
function cleanUrl(value) {
  try {
    const u = new URL(value);
    if (u.username || u.password || u.search || u.hash) return null;
    return u;
  } catch { return null; }
}
function publicHttps(u) {
  if (!u || u.protocol !== 'https:' || u.port || !u.hostname.includes('.') ||
    /(?:^|\.)(?:localhost|local|test|example|invalid)$/.test(u.hostname) ||
    /^(?:\d+\.){3}\d+$/.test(u.hostname) || u.hostname.includes(':')) return false;
  return true;
}
function legacyRole(key, ref) {
  try {
    const parts = key.split('.');
    if (parts.length !== 3 || !parts.every(part => /^[A-Za-z0-9_-]+$/.test(part))) return false;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    // This is a claim/shape check only; the API must authenticate the actual key.
    return payload.role === 'service_role' && payload.ref === ref &&
      Number.isFinite(payload.exp) && payload.exp > Date.now() / 1000;
  } catch { return false; }
}
export function validateDemoConfiguration(env, target) {
  const errors = [];
  const add = (name, explanation) => errors.push(name + ': ' + explanation);
  if (!['local', 'preview', 'production'].includes(target)) return ['Invalid configuration target.'];
  const enabled = name => env[name] === 'true';
  const hosted = target === 'preview' || target === 'production';
  const hostedCheckout = enabled('NOVAMART_HOSTED_TEST_CHECKOUT');
  const emailOtp = enabled('NOVAMART_ENABLE_ADMIN_EMAIL_OTP');
  for (const name of ['NOVAMART_HOSTED_TEST_CHECKOUT','NOVAMART_ENABLE_ADMIN_EMAIL_OTP']) {
    if (env[name] !== undefined && !['true','false'].includes(env[name])) add(name,'set explicitly to true or false.');
  }
  if (hosted && target === 'preview' && env.VERCEL === '1' && (hostedCheckout || emailOtp) &&
      env.VERCEL_GIT_COMMIT_REF !== 'staging') add('VERCEL_GIT_COMMIT_REF','hosted test credentials are restricted to staging Preview.');
  if (emailOtp) {
    if (!env.BREVO_API_KEY || !/^xkeysib-[A-Za-z0-9_-]{15,}$/.test(env.BREVO_API_KEY)) add('BREVO_API_KEY','use a private Brevo transactional email API key.');
    if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(env.NOVAMART_ADMIN_EMAIL_FROM ?? '')) add('NOVAMART_ADMIN_EMAIL_FROM','use your verified sender address.');
  } else {
    for (const name of ['BREVO_API_KEY','NOVAMART_ADMIN_EMAIL_FROM']) if (env[name]) add(name,'leave unset until administrator email verification is configured.');
  }
  if (target === 'production' && !enabled('NOVAMART_PUBLIC_RELEASE_APPROVED')) {
    add('NOVAMART_PUBLIC_RELEASE_APPROVED', 'explicit approval is required for the test-only public release.');
  }
  if (target === 'preview' && enabled('NOVAMART_PUBLIC_RELEASE_APPROVED')) {
    add('NOVAMART_PUBLIC_RELEASE_APPROVED', 'must not be enabled in Preview.');
  }
  if (env.NOVAMART_DEPLOYMENT_PROFILE !== 'demo') add('NOVAMART_DEPLOYMENT_PROFILE', 'must be demo.');
  const devRef = env.NOVAMART_DEVELOPMENT_SUPABASE_PROJECT_REF;
  const demoRef = env.NOVAMART_DEMO_SUPABASE_PROJECT_REF;
  if (!REF.test(devRef ?? '')) add('NOVAMART_DEVELOPMENT_SUPABASE_PROJECT_REF', 'enter the existing development project reference.');
  if (!REF.test(demoRef ?? '')) add('NOVAMART_DEMO_SUPABASE_PROJECT_REF', 'enter the new demo project reference.');
  if (devRef && demoRef && devRef === demoRef) add('NOVAMART_DEMO_SUPABASE_PROJECT_REF', 'must differ from the development project.');
  const db = cleanUrl(env.NEXT_PUBLIC_SUPABASE_URL);
  if (!db || db.protocol !== 'https:' || db.hostname !== demoRef + '.supabase.co' || db.port || db.pathname !== '/') {
    add('NEXT_PUBLIC_SUPABASE_URL', 'must match the new demo project HTTPS URL exactly.');
  }
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
  if (!/^sb_publishable_[A-Za-z0-9_-]{15,}$/.test(key)) add('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'use a publishable key from the new demo project, never a secret.');
  for (const [name, value] of Object.entries(env)) {
    if (name.startsWith('NEXT_PUBLIC_') && value &&
      (/SECRET|SERVICE_ROLE|PASSWORD|PRIVATE_KEY|TOKEN|WEBHOOK_SIGNING|RESEND_API_KEY|BREVO_API_KEY/.test(name) ||
       /^(sb_secret_|sk_(?:live|test)_|whsec_|re_|xkeysib-)/.test(value) ||
       (name !== 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY' && /^eyJ[A-Za-z0-9_-]+\./.test(value)))) {
      // Name only; never echo a value.
      add('Public environment variable', 'remove a potential credential from ' + name + '.');
    }
  }
  const site = cleanUrl(env.NOVAMART_DEMO_SITE_URL);
  const loopback = site && site.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(site.hostname) && ['3001', '3002'].includes(site.port);
  const siteValid = site && site.pathname === '/' && (target === 'local' ? loopback : publicHttps(site));
  if (!siteValid) add('NOVAMART_DEMO_SITE_URL', target === 'local' ? 'use localhost or 127.0.0.1 with port 3001 or 3002.' : 'use the intended HTTPS deployment origin, without paths or credentials.');
  if (target === 'production' && env.VERCEL === '1') {
    const configuredDomain = env.VERCEL_PROJECT_PRODUCTION_URL;
    if (!configuredDomain || !siteValid || site.origin !== 'https://' + configuredDomain) {
      add('NOVAMART_DEMO_SITE_URL', 'must match the Vercel project production domain.');
    }
  }
  const callback = cleanUrl(env.NOVAMART_PAYMENT_CALLBACK_URL);
  if (!siteValid || !callback || callback.origin !== site.origin || callback.pathname !== '/checkout/payment') {
    add('NOVAMART_PAYMENT_CALLBACK_URL', 'must be the demo site origin followed by /checkout/payment.');
  }

  for (const name of FLAGS) if (!['true', 'false'].includes(env[name])) add(name, 'set explicitly to true or false.');
  const order = enabled('NOVAMART_ENABLE_ORDER_PREPARATION');
  const payment = enabled('NOVAMART_ENABLE_TEST_PAYMENTS');
  const inventory = enabled('NOVAMART_ENABLE_TEST_INVENTORY');
  const webhook = enabled('NOVAMART_ENABLE_TEST_WEBHOOKS');
  const receipt = enabled('NOVAMART_ENABLE_TEST_RECEIPT_EMAILS');
  if ([order, payment, inventory].some(Boolean) && ![order, payment, inventory].every(Boolean)) {
    add('Checkout flags', 'enable order preparation, test payments and test inventory together or leave all disabled.');
  }
  const service = env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if ((order || payment || emailOtp || service) && !(/^sb_secret_[A-Za-z0-9_-]{15,}$/.test(service) || legacyRole(service, demoRef))) {
    add('SUPABASE_SERVICE_ROLE_KEY', 'use the new demo project secret key (or its valid legacy service-role key), server-side only.');
  }
  const secret = env.PAYSTACK_SECRET_KEY ?? '';
  if ((payment || secret) && !/^sk_test_[A-Za-z0-9_-]{15,}$/.test(secret)) add('PAYSTACK_SECRET_KEY', 'only a Paystack test secret is allowed.');
  if (enabled('NOVAMART_ALLOW_LEGACY_TEST_WEBHOOK_SIGNATURE')) add('NOVAMART_ALLOW_LEGACY_TEST_WEBHOOK_SIGNATURE', 'leave legacy compatibility disabled for the new demo.');
  const signing = env.PAYSTACK_WEBHOOK_SIGNING_SECRET ?? '';
  if ((webhook || signing) && !/^whsec_[A-Za-z0-9_-]{15,}$/.test(signing)) add('PAYSTACK_WEBHOOK_SIGNING_SECRET', 'use the dedicated test-mode signing secret.');
  if (webhook && !payment) add('NOVAMART_ENABLE_TEST_WEBHOOKS', 'requires test payments.');
  if (receipt) {
    if (!payment || !inventory) add('NOVAMART_ENABLE_TEST_RECEIPT_EMAILS', 'requires test payment and inventory.');
    const recipients = (env.NOVAMART_TEST_RECEIPT_EMAIL_ALLOWLIST ?? '').split(',').map(v => v.trim()).filter(Boolean);
    if (!recipients.length || recipients.length > 50 || recipients.some(v => !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(v))) add('NOVAMART_TEST_RECEIPT_EMAIL_ALLOWLIST', 'enter only specific controlled test addresses.');
    if (!env.NOVAMART_RECEIPT_EMAIL_FROM?.trim() || /[\r\n]/.test(env.NOVAMART_RECEIPT_EMAIL_FROM) || !/^re_[A-Za-z0-9_-]{10,}$/.test(env.RESEND_API_KEY ?? '')) add('Receipt email settings', 'set a verified sender and private Resend key.');
  }

  // Hosted checkout is an explicit test-only opt-in. Dedicated test secrets are
  // server-only. Preview webhooks remain disabled: no protection bypass.
  if (hosted) {
    if (hostedCheckout) {
      for (const name of FLAGS.slice(0,3)) if (!enabled(name)) add(name,'must be true together for approved hosted test checkout.');
    } else {
      for (const name of FLAGS.slice(0,5)) if (enabled(name)) add(name,'must be false without hosted test checkout approval.');
    }
    if (webhook && target === 'preview') add('NOVAMART_ENABLE_TEST_WEBHOOKS','must be false for protected Preview.');
    if (receipt) add('NOVAMART_ENABLE_TEST_RECEIPT_EMAILS','must be false for hosted test checkout.');
    if (!hostedCheckout && !emailOtp && service) add('SUPABASE_SERVICE_ROLE_KEY','leave unset without an approved server-side feature.');
    if (!hostedCheckout && secret) add('PAYSTACK_SECRET_KEY','leave unset without hosted test checkout approval.');
    if ((!hostedCheckout || !webhook || target==='preview') && signing) add('PAYSTACK_WEBHOOK_SIGNING_SECRET','leave unset until a production test webhook is approved.');
    for (const name of SECRETS.slice(3)) if (env[name]) add(name,'leave unset for the hosted test release.');
  }
  return errors;
}
export function automaticTarget(env) {
  // Vercel system variables must be available; see README.
  if (env.VERCEL === '1' || env.VERCEL_ENV || env.VERCEL_TARGET_ENV) {
    if (env.VERCEL_ENV === 'preview' && (!env.VERCEL_TARGET_ENV || env.VERCEL_TARGET_ENV === 'preview')) return 'preview';
    if (env.VERCEL === '1' && env.VERCEL_ENV === 'production' &&
        (!env.VERCEL_TARGET_ENV || env.VERCEL_TARGET_ENV === 'production') &&
        env.VERCEL_GIT_COMMIT_REF === 'main' &&
        env.VERCEL_GIT_PROVIDER === 'github' &&
        env.NOVAMART_PUBLIC_RELEASE_APPROVED === 'true') return 'production';
    return 'blocked';
  }
  return null; // Ordinary local builds remain unchanged.
}
export async function probeDemo(env, fetcher = fetch) {
  // Only the public key is sent to the validated demo project. No redirects.
  const errors = validateDemoConfiguration(env, 'local');
  if (errors.length) return ['Configuration invalid; no requests made.'];
  const origin = new URL(env.NEXT_PUBLIC_SUPABASE_URL).origin;
  const options = () => ({method:'GET', headers:{apikey:env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,Accept:'application/json'}, redirect:'error', cache:'no-store', signal:AbortSignal.timeout(10000)});
  try {
    const catalogue = await fetcher(origin + '/rest/v1/products?select=id&limit=1', options());
    if (!catalogue.ok) return ['Demo catalogue is not readable. Check the project key and bootstrap.'];
    const rows = await catalogue.json();
    if (!Array.isArray(rows) || !rows.length) return ['Demo catalogue is empty or not published. Run the fresh-project setup first.'];
    const privateData = await fetcher(origin + '/rest/v1/payments?select=id&limit=0', options());
    if (![401,403].includes(privateData.status)) return ['Anonymous direct payment access was not rejected as expected. Stop and review grants.'];
    return [];
  } catch { return ['Demo API could not be checked. Verify the demo URL, network and project status.']; }
}
async function main() {
  const args = process.argv.slice(2);
  const mode = args[0];
  const probe = args.length === 2 && args[1] === '--probe';
  if (!['--auto','--local','--preview','--production'].includes(mode) || (args.length !== 1 && !(mode === '--local' && probe))) throw new Error('Usage: node scripts/check-deployment.mjs --auto|--local [--probe]|--preview|--production');
  const target = mode === '--auto' ? automaticTarget(process.env) : mode.slice(2);
  if (target === null) { console.log('NovaMart: local build; hosted deployment gate not applicable.'); return; }
  if (target === 'blocked') throw new Error('Hosted deployment blocked. Production requires the approved GitHub main branch and test-only configuration; unclassified deployments are not allowed.');
  const errors = validateDemoConfiguration(process.env, target);
  if (errors.length) { errors.forEach(e => console.error('- ' + e)); throw new Error('Deployment configuration check failed. No credentials were printed.'); }
  console.log('PASS: isolated demo configuration, callback, and test-only settings (' + target + ').');
  if (probe) {
    const problems = await probeDemo(process.env);
    if (problems.length) throw new Error(problems.join('\n'));
    console.log('PASS: demo catalogue readable; anonymous payment table access denied.');
  }
  console.log('Dashboard protection, key ownership, MFA, provider delivery and hosted security still require manual verification.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
