// Start the new database against an isolated local Next cache, not .env.local.
// No environment values or provider credentials are printed.
import { readFileSync, existsSync, realpathSync } from 'node:fs';
import { resolve, relative, isAbsolute, join, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { validateDemoConfiguration } from './check-deployment.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const supported = Object.keys(parseEnv(readFileSync(join(root,'config/demo.env.example'),'utf8')));
export function isolatedEnvironment(values, inherited = {}) {
  const problems = validateDemoConfiguration(values,'local');
  if (problems.length) throw new Error(problems.join('\n'));
  if (values.NOVAMART_DEMO_SITE_URL !== 'http://localhost:3001' ||
      values.NOVAMART_PAYMENT_CALLBACK_URL !== 'http://localhost:3001/checkout/payment') throw new Error('Use localhost:3001 for this isolated test.');
  for (const name of supported) {
    if (!Object.hasOwn(values,name)) throw new Error('Missing configuration: '+name);
    if (name.startsWith('NOVAMART_ENABLE_') || name==='NOVAMART_ALLOW_LEGACY_TEST_WEBHOOK_SIGNATURE') {
      if (values[name] !== 'false') throw new Error('Keep all transactional features disabled for this test.');
    }
  }
  for (const name of ['SUPABASE_SERVICE_ROLE_KEY','PAYSTACK_SECRET_KEY','PAYSTACK_WEBHOOK_SIGNING_SECRET',
    'RESEND_API_KEY','NOVAMART_TEST_RECEIPT_EMAIL_ALLOWLIST','NOVAMART_RECEIPT_EMAIL_FROM']) {
    if (values[name]) throw new Error('Keep privileged credentials blank for this test.');
  }
  if (values.NOVAMART_HOSTED_TEST_CHECKOUT === 'true' || values.NOVAMART_ENABLE_ADMIN_EMAIL_OTP === 'true' ||
      values.BREVO_API_KEY || values.NOVAMART_ADMIN_EMAIL_FROM) {
    throw new Error('Use a separately configured development database for Phase 10 testing. The isolated browse-only launcher remains non-transactional.');
  }
  const env = {...inherited};
  for (const key of Object.keys(env)) if (key.startsWith('NEXT_PUBLIC_') || key.startsWith('NOVAMART_') || key.startsWith('VERCEL')) delete env[key];
  for (const key of supported) env[key] = values[key]; // Empty strings block .env.local fallback.
  env.NOVAMART_HOSTED_TEST_CHECKOUT = 'false';
  env.NOVAMART_ENABLE_ADMIN_EMAIL_OTP = 'false';
  env.BREVO_API_KEY = '';
  env.NOVAMART_ADMIN_EMAIL_FROM = '';
  env.NOVAMART_ISOLATED_LOCAL = '1';
  env.NODE_ENV = 'development';
  return env;
}

async function main(){
  if (process.argv.length !== 3) throw new Error('Usage: node scripts/start-isolated-local.mjs <private demo.env path>');
  const file = realpathSync(resolve(process.argv[2]));
  const rel = relative(realpathSync(root),file);
  if (!(rel === '..' || rel.startsWith('..'+sep) || isAbsolute(rel))) throw new Error('Use the private configuration outside the repository.');
  // The isolated child environment overrides inherited variables and .env.local.
  const env = isolatedEnvironment(parseEnv(readFileSync(file,'utf8')),process.env);
  const next = join(root,'node_modules','next','dist','bin','next');
  if (!existsSync(next)) throw new Error('Next.js dependencies are missing. Install the project dependencies first.');
  await new Promise((done,reject) => {
    const probe = createServer();
    probe.once('error',()=>reject(new Error('Port 3001 is occupied. Stop your existing NovaMart development server first.')));
    probe.listen(3001,'127.0.0.1',()=>probe.close(error=>error ? reject(new Error('Unable to check port 3001.')) : done()));
  });
  console.log('PASS: isolated local test configuration. Starting NovaMart on localhost:3001.');
  console.log('Stop the previous development server before running this command. Checkout and privileged credentials remain disabled.');
  const run = spawnSync(process.execPath,[next,'dev','--hostname','127.0.0.1','--port','3001'],{cwd:root,env,stdio:'inherit'});
  if (run.error) throw new Error('Unable to start Next.js.');
  process.exitCode = run.status ?? 1;
}
if(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href){
  main().catch(error=>{console.error(error.message);process.exitCode=1;});
}
