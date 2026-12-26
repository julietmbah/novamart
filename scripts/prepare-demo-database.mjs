// Offline generator. Never connects to Supabase, never writes to an existing DB.
// Compose the original ordered migrations and development seeds into one
// transaction for a NEW, empty Supabase project only.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const seedNames = [
  '20261204000200_seed_demo_catalogue.sql',
  '20261204000400_seed_demo_variants.sql',
  '20261204000500_seed_demo_colours.sql',
];
const demoShipping = 'tests/checkout-delivery-rates.demo.sql';
export function databasePlan(base = root) {
  const migrations = readdirSync(join(base,'supabase','migrations')).filter(name => name.endsWith('.sql')).sort();
  if (!migrations.length || migrations.some(name => !/^\d{14}_[a-z0-9_]+\.sql$/.test(name))) throw new Error('Invalid migration filenames.');
  const files = [...migrations.map(name => 'supabase/migrations/' + name),
    ...seedNames.map(name => 'supabase/seeds/' + name)].sort((a,b) => {
    const x = a.split('/').at(-1), y = b.split('/').at(-1);
    return x < y ? -1 : x > y ? 1 : 0;
  });
  const stamps = files.map(name => name.split('/').at(-1).slice(0,14));
  if (new Set(stamps).size !== stamps.length) throw new Error('Duplicate migration/seed timestamps.');
  // Keep the legacy example SKUs and variants intact by running seeds before
  // the later registry/backfill and publication migrations.
  return [...files, demoShipping];
}
function sqlBody(source, wrapped) {
  const text = source.replace(/\r\n/g,'\n');
  const tx = [...text.matchAll(/^[ \t]*(BEGIN|COMMIT|ROLLBACK|START TRANSACTION|ABORT);[ \t]*$/gim)];
  if (wrapped) {
    if (tx.length !== 2 || tx[0][1].toUpperCase() !== 'BEGIN' || tx[1][1].toUpperCase() !== 'COMMIT') throw new Error('Unexpected transaction wrapper; review the migration manually.');
    return text.replace(/^[ \t]*(BEGIN|COMMIT);[ \t]*$/gim,'');
  }
  if (tx.length) throw new Error('Unexpected transaction statement in a seed.');
  return text;
}
export function buildDemoBootstrap(base = root) {
  const plan = databasePlan(base);
  const guard = `-- NovaMart: fresh isolated TEST project ONLY.
-- Verify the new project's name/reference in Supabase before running.
-- Never use on a populated or development database.
BEGIN;
DO $novamart_fresh_demo$
BEGIN
  IF EXISTS (SELECT 1 FROM auth.users)
     OR EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
                WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f','S'))
     OR to_regnamespace('novamart_admin') IS NOT NULL
     OR EXISTS (SELECT 1 FROM storage.buckets WHERE id='novamart-product-images')
  THEN
    RAISE EXCEPTION 'STOP: NovaMart demo bootstrap requires a new, empty Supabase project.';
  END IF;
END;
$novamart_fresh_demo$;
`;
  const pieces = plan.map(name => {
    const body = sqlBody(readFileSync(join(base,...name.split('/')),'utf8'),name.startsWith('supabase/migrations/') || name === demoShipping);
    return '\n-- Source: ' + name + '\n' + body.trim() + '\n';
  });
  // A failing statement aborts the entire transaction. No existing rows are deleted.
  return guard + pieces.join('') + `
-- Verify seeded entities before committing. No accounts or historical orders are copied.
DO $novamart_seed_check$
BEGIN
  IF (SELECT count(*) FROM public.products) <> 21
     OR NOT EXISTS (SELECT 1 FROM public.product_variants WHERE is_active)
     OR NOT EXISTS (SELECT 1 FROM public.shipping_methods WHERE is_active)
     OR EXISTS (SELECT 1 FROM public.orders)
     OR EXISTS (SELECT 1 FROM public.payments)
     OR EXISTS (SELECT 1 FROM auth.users)
  THEN RAISE EXCEPTION 'STOP: unexpected demo bootstrap contents.';
  END IF;
END;
$novamart_seed_check$;
COMMIT;
`;
}
function main() {
  const args = process.argv.slice(2);
  if (args.length === 0 || (args.length === 1 && args[0] === '--plan')) {
    databasePlan().forEach((name,i) => console.log(String(i+1).padStart(2,'0') + '. ' + name));
    return;
  }
  if (args.length !== 2 || args[0] !== '--output') throw new Error('Usage: node scripts/prepare-demo-database.mjs --plan | --output <new SQL file>');
  const dest = resolve(args[1]);
  if (!dest.toLowerCase().endsWith('.sql')) throw new Error('Output filename must end in .sql.');
  writeFileSync(dest,buildDemoBootstrap(),{encoding:'utf8',flag:'wx'});
  console.log('Prepared fresh-demo SQL at: ' + dest);
  console.log('No remote database was contacted. Run only in the new empty demo project, then run the read-only readiness report.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
