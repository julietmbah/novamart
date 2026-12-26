// NovaMart: remove old app stylesheets after installing the pre-merged globals.css.
// Run from the project root. No dependencies or database changes.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const root = process.cwd();
const abs = name => path.join(root, name);
const read = name => fs.readFileSync(abs(name), 'utf8');
const exists = name => fs.existsSync(abs(name));
const globalPath = 'src/app/globals.css';
if (!exists(globalPath) || !exists('package.json')) {
  throw new Error('Run this script from the NovaMart project root.');
}

const global = read(globalPath);
const updates = new Map();
const deletions = new Set();
function get(file) { return updates.get(file) ?? read(file); }
function change(file, fn) {
  if (!exists(file)) throw Error('Expected file not found: ' + file);
  const original = get(file);
  const next = fn(original);
  if (original !== next) updates.set(file, next);
}
// Verify the precise old rules have already been transferred to globals.css.
// Stop before deleting anything if local files have been edited.
function addBlock(marker, css) {
  const normalize = value => value.replace(/\r\n/g, '\n');
  const expected = '/* ' + marker + ' */\n' + normalize(css).trim();
  if (!normalize(global).includes(expected)) {
    throw Error('The delivered global stylesheet does not contain the exact local section: '+marker+'. No files were changed. Install the ZIP first or check for local CSS edits.');
  }
}
const orderCss = 'src/app/account/orders/orders.css';
const orderPage = 'src/app/account/orders/page.tsx';
const orderMarker = 'NovaMart — Phase 5.10 customer order history';
if (exists(orderCss)) {
  if (!/import\s+["']\.\/orders\.css["']\s*;?/.test(get(orderPage))) {
    throw Error('Unexpected orders CSS import. No files were changed.');
  }
  addBlock(orderMarker, read(orderCss));
  change(orderPage, text => text.replace(/^\s*import\s+["']\.\/orders\.css["']\s*;?[^\S\r\n]*(?:\r?\n|$)/m, '\n'));
  deletions.add(orderCss);
} else if (get(orderPage).includes('./orders.css') || !global.includes(orderMarker)) {
  throw Error('Missing order stylesheet or migrated global section. No files were changed.');
}

const receiptCss = 'src/components/checkout/receipt.module.css';
const receiptComponent = 'src/components/checkout/payment-return.tsx';
const receiptMarker = 'NovaMart — Phase 5.9 order confirmation and receipt';
if (exists(receiptCss)) {
  const raw = read(receiptCss);
  // Prefix local CSS module names before moving them into the global scope.
  const classes = new Set([...raw.matchAll(/\.([A-Za-z][\w-]*)/g)].map(match => match[1]));
  const globalClass = name => 'nmr-' + name.replace(/[A-Z]/g, char => '-' + char.toLowerCase());
  if (!/import\s+styles\s+from\s+["']\.\/receipt\.module\.css["']/.test(get(receiptComponent))) {
    throw Error('Unexpected receipt CSS module import. No files were changed.');
  }
  addBlock(receiptMarker, raw.replace(/\.([A-Za-z][\w-]*)/g, (_, name) => '.' + globalClass(name)));
  change(receiptComponent, text => {
    let next = text.replace(/^\s*import\s+styles\s+from\s+["']\.\/receipt\.module\.css["']\s*;?[^\S\r\n]*(?:\r?\n|$)/m, '\n');
    const checked = name => {
      if (!classes.has(name)) throw Error('Unknown receipt style: ' + name);
      return globalClass(name);
    };
    next = next.replace(/className=\{styles\.([A-Za-z][\w]*)\}/g, (_, name) => 'className="' + checked(name) + '"');
    next = next.replace(/\$\{styles\.([A-Za-z][\w]*)\}/g, (_, name) => checked(name));
    if (/\bstyles\s*[.\[]/.test(next) || next.includes('receipt.module.css')) {
      throw Error('Unexpected remaining receipt styles. No files were changed.');
    }
    return next;
  });
  deletions.add(receiptCss);
} else if (get(receiptComponent).includes('receipt.module.css') || !global.includes(receiptMarker)) {
  throw Error('Missing receipt stylesheet or migrated global section. No files were changed.');
}

// Move existing fixed inline presentation rules into reusable global classes.
const inlineMarker = 'NovaMart — shared presentation helpers';
{
  change('src/app/account/page.tsx', text => text.replace(
    /className="nma-outline"\s+style=\{\{\s*marginTop:\s*12,\s*marginRight:\s*12\s*\}\}/g,
    'className="nma-outline nma-orders-link"'
  ));
  change('src/components/checkout/checkout-content.tsx', text => text.replace(
    /style=\{\{\s*color:\s*["']var\(--commerce-low\)["']\s*\}\}/g,
    'className="nmco-stock-warning-icon"'
  ));
  for (const file of ['login-form.tsx','register-form.tsx','forgot-password-form.tsx','reset-password-form.tsx']) {
    change('src/components/auth/'+file, text => text
      .replace(/<div\s+style=\{\{\s*paddingTop:\s*["']8px["']\s*\}\}/g,'<div className="nm-auth-action-gap"')
      .replace(/<div\s+style=\{\{\s*paddingTop:\s*["']24px["']\s*\}\}/g,'<div className="nm-auth-secondary-gap"')
      .replace(/className="m-0 min-w-0 border-0 p-0"\s+style=\{\{\s*display:\s*["']flex["'],\s*flexDirection:\s*["']column["'],\s*gap:\s*["']16px["']\s*\}\}/g,'className="m-0 min-w-0 border-0 p-0 nm-auth-register-fields"')
      .replace(/className="text-center text-sm text-muted"\s+style=\{\{\s*marginTop:\s*["']24px["']\s*\}\}/g,'className="text-center text-sm text-muted nm-auth-register-footer"'));
  }
  // Dynamic swatch data stays a CSS custom property; the actual rule is global.
  change('src/components/catalogue/variant-selector.tsx', text => {
    const next = text.replace(
      /style=\{\{\s*backgroundColor:\s*colourHex\s*\}\}/g,
      'style={{"--nmv-swatch-color":colourHex} as CSSProperties}'
    );
    return next === text ? text : next.replace(
      /^(import .* from ["']react["'];?)$/m,
      '$1\nimport type { CSSProperties } from "react";'
    );
  });
  addBlock(inlineMarker, `
.nmv-select-swatch { background-color: var(--nmv-swatch-color, transparent); }
.nma-page .nma-orders-link { margin-top: 12px; margin-right: 12px; }
.nmco-empty > svg.nmco-stock-warning-icon { color: var(--commerce-low); }
.nm-auth-action-gap { padding-top: 8px; }
.nm-auth-secondary-gap { padding-top: 24px; }
.nm-auth-register-fields { display: flex; flex-direction: column; gap: 16px; }
.nm-auth-register-footer { margin-top: 24px; }
`);
}

// Restore the accessible, screen-reader-only search label using the existing
// global utility; it was displaying visibly in the order-history screenshot.
change('src/components/account/orders/customer-orders.tsx', text => text.replace(
  'htmlFor="nmo-search" className="sr-only"',
  'htmlFor="nmo-search" className="nm-sr-only"'
));

// The merged globals.css is delivered in the ZIP; do not rewrite it.

// Refuse to delete CSS still referenced by another source file.
function walk(dir) {
  return fs.readdirSync(abs(dir), {withFileTypes:true}).flatMap(entry => {
    const file = path.posix.join(dir,entry.name);
    return entry.isDirectory() ? walk(file) : [file];
  });
}
for (const file of walk('src')) {
  if (!/\.[cm]?[jt]sx?$/.test(file)) continue;
  const body = get(file);
  for (const deleted of deletions) {
    if (body.includes(path.basename(deleted))) throw Error('Remaining stylesheet reference: '+file+'. No files were changed.');
  }
}
const remainingCss = walk('src').filter(file => file.endsWith('.css') && !deletions.has(file));
if (remainingCss.some(file => file !== globalPath)) {
  throw Error('Unexpected additional CSS found: '+remainingCss.filter(file => file !== globalPath).join(', ')+'. No files were changed.');
}
if (!updates.size && !deletions.size) {
  console.log('Already consolidated: src/app/globals.css is the only app stylesheet.');
  process.exit(0);
}
if (process.argv.includes('--dry-run')) {
  console.log('Dry run — files to update:', [...updates.keys()]);
  console.log('Dry run — files to remove:', [...deletions]);
  process.exit(0);
}

// Preserve the exact original local files outside the project before writing.
const affected = new Set([...updates.keys(), ...deletions]);
const backup = fs.mkdtempSync(path.join(os.tmpdir(),'novamart-styles-'));
for (const file of affected) {
  const copy = path.join(backup,file);
  fs.mkdirSync(path.dirname(copy), {recursive:true});
  fs.copyFileSync(abs(file), copy);
}
console.log('Backup:',backup);
try {
  for (const [file,body] of updates) fs.writeFileSync(abs(file),body,'utf8');
  for (const file of deletions) fs.unlinkSync(abs(file));
} catch (error) {
  for (const file of affected) fs.copyFileSync(path.join(backup,file),abs(file));
  throw error;
}
console.log('PASS: merged globals.css verified and old application stylesheets removed.');
console.log('PASS: page-level CSS imports removed and fixed inline styles centralized.');
console.log('PASS: order search accessibility label corrected.');
console.log('No database, payment, stock or order logic was changed.');
