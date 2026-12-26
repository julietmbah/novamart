// Verify internal module links and the feature layout without external services.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const src = join(root, 'src');
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]);
}
const groups = {
  'components/admin': ['layout', 'dashboard', 'products', 'orders', 'fulfilment'],
  'components/account': ['orders', 'payments'],
  'lib/admin': ['auth', 'analytics', 'products', 'orders', 'fulfilment'],
  'lib/checkout': ['shipping', 'orders', 'payments'],
};
for (const [parent, names] of Object.entries(groups)) {
  for (const name of names) {
    const feature = join(src, parent, name);
    assert.ok(statSync(feature).isDirectory(), 'Missing feature folder: ' + feature);
    for (const entry of readdirSync(feature, { withFileTypes: true })) {
      if (entry.isFile()) assert.ok(!existsSync(join(src, parent, entry.name)), 'Duplicate obsolete source: ' + entry.name);
    }
  }
}
for (const name of ['shared/navbar.tsx', 'shared/theme-toggle.tsx', 'storefront/storefront.tsx']) {
  assert.ok(existsSync(join(src, 'components', name)), 'Missing shared/storefront component: ' + name);
  assert.ok(!existsSync(join(src, 'components', name.split('/').at(-1))), 'Obsolete flat component: ' + name);
}
for (const route of [
  'page.tsx', 'products/page.tsx', 'account/orders/page.tsx',
  'admin/(workspace)/layout.tsx', 'admin/(workspace)/products/page.tsx',
  'admin/(workspace)/orders/page.tsx', 'admin/(workspace)/shipping/page.tsx',
  'admin/login/page.tsx', 'api/checkout/orders/route.ts', 'api/webhooks/paystack/route.ts',
]) assert.ok(existsSync(join(src, 'app', route)), 'Missing route: ' + route);
const importPattern = /\b(?:from\s*|import\s*\(\s*|import\s+|require\s*\(\s*)(["'])([^"'\n]+)\1/g;
let links = 0;
for (const file of walk(src).filter(file => /\.(?:ts|tsx|js|mjs)$/.test(file))) {
  for (const [, , name] of readFileSync(file, 'utf8').matchAll(importPattern)) {
    let target;
    if (name.startsWith('@/')) target = join(src, name.slice(2));
    else if (/^\.\.?\//.test(name)) target = resolve(dirname(file), name);
    else continue;
    assert.ok(['', '.ts', '.tsx', '.js', '.mjs', '.css', '/index.ts', '/index.tsx'].some(ext => {
      const candidate = target + ext;
      return existsSync(candidate) && statSync(candidate).isFile();
    }), 'Unresolved local import ' + name + ' in ' + file);
    links++;
  }
}
console.log('PASS: feature folders, no obsolete duplicate sources, unchanged core route locations and ' + links + ' resolved local import references.');
