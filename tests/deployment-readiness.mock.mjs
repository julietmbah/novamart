import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateDemoConfiguration, automaticTarget, probeDemo } from '../scripts/check-deployment.mjs';
import { databasePlan, buildDemoBootstrap } from '../scripts/prepare-demo-database.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const template = readFileSync(join(root,'config/demo.env.example'),'utf8');
const blank = Object.fromEntries(template.split(/\r?\n/).filter(s=>/^[A-Z_]+=/.test(s)).map(s=>[s.slice(0,s.indexOf('=')),s.slice(s.indexOf('=')+1)]));
const demoRef = 'd'.repeat(20);
const sample = {
  ...blank,
  NOVAMART_DEVELOPMENT_SUPABASE_PROJECT_REF:'a'.repeat(20),
  NOVAMART_DEMO_SUPABASE_PROJECT_REF:demoRef,
  NEXT_PUBLIC_SUPABASE_URL:'https://'+demoRef+'.supabase.co',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'fixture'.repeat(4),
};
assert.deepEqual(validateDemoConfiguration(sample,'local'),[]);
const reject = (overrides, name, target='local') => {
  const errors = validateDemoConfiguration({...sample,...overrides},target);
  assert.ok(errors.some(error=>error.includes(name)), errors.join('\n'));
  return errors;
};
reject({NOVAMART_DEMO_SUPABASE_PROJECT_REF:sample.NOVAMART_DEVELOPMENT_SUPABASE_PROJECT_REF},'must differ');
reject({NEXT_PUBLIC_SUPABASE_URL:'https://'+sample.NOVAMART_DEVELOPMENT_SUPABASE_PROJECT_REF+'.supabase.co'},'NEXT_PUBLIC_SUPABASE_URL');
reject({NEXT_PUBLIC_SUPABASE_URL:sample.NEXT_PUBLIC_SUPABASE_URL+'.evil.invalid'},'NEXT_PUBLIC_SUPABASE_URL');
reject({NEXT_PUBLIC_SUPABASE_URL:sample.NEXT_PUBLIC_SUPABASE_URL+'/rest/v1'},'NEXT_PUBLIC_SUPABASE_URL');
reject({NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_secret_'+'not-real'.repeat(3)},'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
reject({NEXT_PUBLIC_PAYSTACK_SECRET_KEY:'sk_test_'+'fixture'.repeat(4)},'Public environment variable');
const liveKey = 'sk_live_'+'fixture'.repeat(4);
const errors = reject({PAYSTACK_SECRET_KEY:liveKey},'PAYSTACK_SECRET_KEY');
assert.ok(!JSON.stringify(errors).includes(liveKey));
reject({NOVAMART_ENABLE_TEST_PAYMENTS:'true'},'Checkout flags');
reject({NOVAMART_ENABLE_TEST_PAYMENTS:'TRUE'},'set explicitly');
reject({NOVAMART_ALLOW_LEGACY_TEST_WEBHOOK_SIGNATURE:'true'},'legacy compatibility');
reject({NOVAMART_PAYMENT_CALLBACK_URL:'http://localhost:3001/checkout/payment?extra=1'},'NOVAMART_PAYMENT_CALLBACK_URL');
reject({NOVAMART_PAYMENT_CALLBACK_URL:'https://example.invalid/checkout/payment'},'NOVAMART_PAYMENT_CALLBACK_URL');
const preview = {...sample,NOVAMART_DEMO_SITE_URL:'https://novamart-private-preview.vercel.app',NOVAMART_PAYMENT_CALLBACK_URL:'https://novamart-private-preview.vercel.app/checkout/payment'};
assert.deepEqual(validateDemoConfiguration(preview,'preview'),[]);
assert.ok(validateDemoConfiguration({...preview,NOVAMART_ENABLE_ORDER_PREPARATION:'true'},'preview').length);
assert.ok(validateDemoConfiguration({...preview,SUPABASE_SERVICE_ROLE_KEY:'sb_secret_'+'fixture'.repeat(4)},'preview').some(v=>v.includes('leave unset')));
assert.ok(validateDemoConfiguration(sample,'preview').length);
assert.equal(automaticTarget({}),null);
assert.equal(automaticTarget({VERCEL:'1',VERCEL_ENV:'preview'}),'preview');
assert.equal(automaticTarget({VERCEL:'1',VERCEL_ENV:'production'}),'blocked');
assert.equal(automaticTarget({VERCEL:'1'}),'blocked');
const production = {...sample,
  NOVAMART_PUBLIC_RELEASE_APPROVED:'true',
  NOVAMART_DEMO_SITE_URL:'https://novamart-release.vercel.app',
  NOVAMART_PAYMENT_CALLBACK_URL:'https://novamart-release.vercel.app/checkout/payment',
};
const gitProduction = {...production,VERCEL:'1',VERCEL_ENV:'production',VERCEL_TARGET_ENV:'production',
  VERCEL_GIT_PROVIDER:'github',VERCEL_GIT_COMMIT_REF:'main',
  VERCEL_PROJECT_PRODUCTION_URL:'novamart-release.vercel.app'};
assert.deepEqual(validateDemoConfiguration(production,'production'),[]);
assert.deepEqual(validateDemoConfiguration(gitProduction,'production'),[]);
assert.equal(automaticTarget(gitProduction),'production');
for (const overrides of [
  {NOVAMART_PUBLIC_RELEASE_APPROVED:undefined}, {VERCEL_GIT_COMMIT_REF:'staging'},
  {VERCEL_GIT_COMMIT_REF:undefined}, {VERCEL_GIT_PROVIDER:'gitlab'},
  {VERCEL_GIT_PROVIDER:undefined}, {VERCEL_TARGET_ENV:'custom'}, {VERCEL:undefined},
]) assert.equal(automaticTarget({...gitProduction,...overrides}),'blocked');
assert.ok(validateDemoConfiguration({...production,NOVAMART_PUBLIC_RELEASE_APPROVED:'false'},'production').length);
assert.ok(validateDemoConfiguration({...preview,NOVAMART_PUBLIC_RELEASE_APPROVED:'true'},'preview').length);
assert.ok(validateDemoConfiguration({...gitProduction,VERCEL_PROJECT_PRODUCTION_URL:'other.vercel.app'},'production').length);
assert.ok(validateDemoConfiguration({...gitProduction,VERCEL_PROJECT_PRODUCTION_URL:undefined},'production').length);
for (const name of Object.keys(blank).filter(n=>n.startsWith('NOVAMART_ENABLE_') || n==='NOVAMART_ALLOW_LEGACY_TEST_WEBHOOK_SIGNATURE')) {
  assert.ok(validateDemoConfiguration({...production,[name]:'true'},'production').some(e=>e.includes(name)));
}
for (const name of ['SUPABASE_SERVICE_ROLE_KEY','PAYSTACK_SECRET_KEY','PAYSTACK_WEBHOOK_SIGNING_SECRET','RESEND_API_KEY','NOVAMART_TEST_RECEIPT_EMAIL_ALLOWLIST','NOVAMART_RECEIPT_EMAIL_FROM']) {
  assert.ok(validateDemoConfiguration({...production,[name]:'not-a-real-value'},'production').some(e=>e.includes('leave unset')));
}
assert.ok(validateDemoConfiguration({...production,NEXT_PUBLIC_SUPABASE_URL:'https://'+sample.NOVAMART_DEVELOPMENT_SUPABASE_PROJECT_REF+'.supabase.co'},'production').length);
assert.ok(validateDemoConfiguration({...production,NOVAMART_PAYMENT_CALLBACK_URL:'https://other.vercel.app/checkout/payment'},'production').length);
assert.match(readFileSync(join(root,'src/app/layout.tsx'),'utf8'),/NOVAMART_PUBLIC_RELEASE_APPROVED === "true"/);
assert.match(readFileSync(join(root,'src/app/checkout/page.tsx'),'utf8'),/NOVAMART_PUBLIC_RELEASE_APPROVED === "true"/);
const hostedCheckout = {...production,NOVAMART_HOSTED_TEST_CHECKOUT:'true',NOVAMART_ENABLE_ORDER_PREPARATION:'true',NOVAMART_ENABLE_TEST_PAYMENTS:'true',NOVAMART_ENABLE_TEST_INVENTORY:'true',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_'+'fixture'.repeat(4),PAYSTACK_SECRET_KEY:'sk_test_'+'fixture'.repeat(4)};
assert.deepEqual(validateDemoConfiguration(hostedCheckout,'production'),[]);
assert.ok(validateDemoConfiguration({...hostedCheckout,PAYSTACK_SECRET_KEY:'sk_live_'+'fixture'.repeat(4)},'production').length);
assert.ok(validateDemoConfiguration({...hostedCheckout,NOVAMART_ENABLE_TEST_INVENTORY:'false'},'production').length);
const both={...hostedCheckout,NOVAMART_ENABLE_ADMIN_EMAIL_OTP:'true',BREVO_API_KEY:'xkeysib-'+'fixture'.repeat(4),NOVAMART_ADMIN_EMAIL_FROM:'test@example.invalid'};
assert.deepEqual(validateDemoConfiguration(both,'production'),[]);
assert.ok(validateDemoConfiguration({...both,BREVO_API_KEY:undefined},'production').length);
assert.ok(validateDemoConfiguration({...both,NEXT_PUBLIC_BREVO_API_KEY:both.BREVO_API_KEY},'production').length);
assert.ok(validateDemoConfiguration({...preview,...Object.fromEntries(Object.entries(both).filter(([k])=>!['NOVAMART_PUBLIC_RELEASE_APPROVED','NOVAMART_DEMO_SITE_URL','NOVAMART_PAYMENT_CALLBACK_URL'].includes(k))),VERCEL:'1',VERCEL_GIT_COMMIT_REF:'feature'},'preview').length);
console.log('PASS: main-only production, exact domain, default disabled checkout, explicit test-only checkout and administrator email settings.');
const paid = {...sample,NOVAMART_ENABLE_ORDER_PREPARATION:'true',NOVAMART_ENABLE_TEST_PAYMENTS:'true',NOVAMART_ENABLE_TEST_INVENTORY:'true',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_'+'fixture'.repeat(4),PAYSTACK_SECRET_KEY:'sk_test_'+'fixture'.repeat(4)};
assert.deepEqual(validateDemoConfiguration(paid,'local'),[]);
assert.ok(validateDemoConfiguration({...paid,NOVAMART_ENABLE_TEST_WEBHOOKS:'true'},'local').length);
assert.deepEqual(validateDemoConfiguration({...paid,NOVAMART_ENABLE_TEST_WEBHOOKS:'true',PAYSTACK_WEBHOOK_SIGNING_SECRET:'whsec_'+'fixture'.repeat(4)},'local'),[]);
const legacy = 'abc.'+Buffer.from(JSON.stringify({role:'service_role',ref:demoRef,exp:Date.now()/1000+3600})).toString('base64url')+'.def';
assert.deepEqual(validateDemoConfiguration({...paid,SUPABASE_SERVICE_ROLE_KEY:legacy},'local'),[]);
const wrong = 'abc.'+Buffer.from(JSON.stringify({role:'service_role',ref:sample.NOVAMART_DEVELOPMENT_SUPABASE_PROJECT_REF,exp:Date.now()/1000+3600})).toString('base64url')+'.def';
assert.ok(validateDemoConfiguration({...paid,SUPABASE_SERVICE_ROLE_KEY:wrong},'local').some(e=>e.includes('SUPABASE_SERVICE_ROLE_KEY')));
const calls = [];
const fetcher = async (url,options) => {
  calls.push([url,options]);
  return url.includes('/products?') ? Response.json([{id:'synthetic'}]) : new Response(null,{status:403});
};
assert.deepEqual(await probeDemo(sample,fetcher),[]);
assert.equal(calls.length,2);
for (const [url,options] of calls) {
  assert.ok(url.startsWith(sample.NEXT_PUBLIC_SUPABASE_URL+'/rest/v1/'));
  assert.equal(options.method,'GET'); assert.equal(options.redirect,'error');
  assert.deepEqual(Object.keys(options.headers).sort(),['Accept','apikey']);
}
assert.ok((await probeDemo(sample,async()=>Response.json([]))).length);
assert.ok((await probeDemo(sample, async()=>Response.json([{id:'synthetic'}]))).length);
assert.ok((await probeDemo({...sample,NOVAMART_DEMO_SUPABASE_PROJECT_REF:sample.NOVAMART_DEVELOPMENT_SUPABASE_PROJECT_REF},()=>assert.fail('unsafe network request'))).length);
console.log('PASS: isolated references, test-only flags and keys, redacted diagnostics, HTTPS preview gate, and read-only probe.');

const plan = databasePlan();
assert.equal(plan.length,39); // Includes both staged email OTP migrations.
assert.ok(plan[2].includes('seed_demo_catalogue'));
assert.ok(plan[3].includes('create_product_variants'));
assert.ok(plan[4].includes('seed_demo_variants'));
assert.ok(plan[5].includes('seed_demo_colours'));
assert.ok(plan.at(-5).includes('application_security'));
assert.ok(plan.at(-4).includes('admin_mfa'));
assert.ok(plan.at(-3).includes('admin_email_otp'));
assert.ok(plan.at(-2).includes('admin_email_only'));
assert.equal(plan.at(-1),'tests/checkout-delivery-rates.demo.sql');
const sql = buildDemoBootstrap();
assert.equal((sql.match(/^BEGIN;$/gm)||[]).length,1);
assert.equal((sql.match(/^COMMIT;$/gm)||[]).length,1);
assert.match(sql,/STOP: NovaMart demo bootstrap requires a new, empty Supabase project/);
assert.match(sql,/EXISTS \(SELECT 1 FROM auth\.users\)/);
assert.match(sql,/SELECT count\(\*\) FROM public\.products\) <> 21/);
assert.deepEqual([...sql.matchAll(/^-- Source: (.+)$/gm)].map(m=>m[1]),plan);
const report = readFileSync(join(root,'tests/deployment-demo-readiness.inspect.sql'),'utf8');
assert.match(report,/BEGIN READ ONLY;/); assert.match(report,/ROLLBACK;/);
const pkg = JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
assert.equal(pkg.scripts.prebuild,'node scripts/check-deployment.mjs --auto');
const temp = mkdtempSync(join(tmpdir(),'novamart-demo-test-'));
try {
  const stagingFile = join(temp,'staging.env');
  const productionFile = join(temp,'production.env');
  writeFileSync(stagingFile,Object.entries(preview).map(([k,v])=>k+'='+v).join('\n'));
  const generate = (url='https://novamart-release.vercel.app') => spawnSync(process.execPath,[join(root,'scripts','prepare-production-env.mjs'),stagingFile,productionFile,url], {encoding:'utf8'});
  assert.notEqual(generate(preview.NOVAMART_DEMO_SITE_URL).status,0);
  assert.equal(existsSync(productionFile),false);
  assert.equal(generate().status,0);
  const produced = readFileSync(productionFile,'utf8');
  assert.match(produced,/NOVAMART_PUBLIC_RELEASE_APPROVED=true/);
  assert.ok(!produced.includes('PAYSTACK_SECRET_KEY='));
  assert.ok(!produced.includes('SUPABASE_SERVICE_ROLE_KEY='));
  assert.notEqual(generate().status,0);
  assert.equal(readFileSync(productionFile,'utf8'),produced);
  const resultFile = join(temp,'bootstrap.sql');
  const run = () => spawnSync(process.execPath,[join(root,'scripts','prepare-demo-database.mjs'),'--output',resultFile],{encoding:'utf8'});
  assert.equal(run().status,0);
  assert.equal(existsSync(resultFile),true);
  assert.equal(readFileSync(resultFile,'utf8'),sql);
  assert.notEqual(run().status,0);
  assert.equal(readFileSync(resultFile,'utf8'),sql);
} finally { rmSync(temp,{recursive:true,force:true}); }
console.log('PASS: chronological seed/migration plan, fresh database guard, single transaction, read-only report and non-overwriting SQL generation.');
