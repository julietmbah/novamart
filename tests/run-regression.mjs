// Runs every checked-in mock in a separate process. No Supabase, Paystack or network.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const names = readdirSync(join(root, 'tests')).filter(name => name.endsWith('.mock.mjs')).sort();
if (!names.length) throw new Error('No regression tests found.');
const failed = [];
for (const name of names) {
  console.log('\n=== '+name+' ===');
  const run = spawnSync(process.execPath, ['--experimental-transform-types', join(root, 'tests', name)], {
    cwd: root, stdio: 'inherit', timeout: 120000,
  });
  if (run.status !== 0 || run.error) {
    failed.push(name);
    if (run.error) console.error(run.error.message);
  }
}
console.log('\nRegression scripts: '+(names.length-failed.length)+'/'+names.length+' passed');
if (failed.length) {
  console.error('Failed: '+failed.join(', '));
  process.exitCode = 1;
}
