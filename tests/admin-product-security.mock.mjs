import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({
  resolve(specifier,context,nextResolve) {
    if (specifier==='./product-create' && context.parentURL?.endsWith('/product-variants.ts')) {
      return nextResolve('./product-create.ts',context);
    }
    return nextResolve(specifier,context);
  },
});
const { inventoryFailure } = await import('../src/lib/admin/products/product-variants.ts');
const read = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8');
const sql = read('supabase/migrations/20261221000100_admin_product_security.sql');
for (const name of ['admin_save_product_pricing', 'admin_save_product_variant']) {
  const body = sql.split('CREATE OR REPLACE FUNCTION public.'+name+'(')[1].split('$fn$;')[0];
  const permission = body.indexOf("NOT public.admin_has_permission('products.manage')");
  const isolation = body.indexOf("current_setting('transaction_isolation') <> 'read committed'");
  const lock = body.indexOf('FOR UPDATE');
  const token = body.indexOf('p_expected_version IS DISTINCT FROM');
  const hold = body.indexOf('novamart_admin.product_held_units');
  assert.ok(permission >= 0 && permission < isolation && isolation < lock && lock < token && token < hold, name);
  assert.match(body, /RAISE EXCEPTION 'ADMIN_INVENTORY_STALE' USING ERRCODE='40001'/);
}
assert.deepEqual(inventoryFailure({code:'40001',message:'ADMIN_INVENTORY_STALE'}), {
  message:'The product or stock changed. Reload this page before saving.', status:409,
});
assert.match(sql,/m\.role='super_admin' AND p\.permission='\*'/);
assert.match(sql,/bad\.role=m\.role AND bad\.permission='\*'/);
const stock=sql.split('CREATE OR REPLACE FUNCTION public.checkout_available_stock(')[1].split('$fn$;')[0];
assert.match(stock,/p\.status='active' AND p\.currency='NGN'/);
assert.match(stock,/c\.id=p\.category_id AND c\.is_active/);
assert.match(stock,/s\.id=p\.subcategory_id AND s\.category_id=p\.category_id AND s\.is_active/);
assert.equal((stock.match(/FROM visible_products p/g)||[]).length,2);
assert.match(stock,/r\.status='held' AND r\.expires_at>statement_timestamp\(\)/);
assert.match(stock,/cardinality\(p_products\) BETWEEN 1 AND 50/);
const edit=read('src/app/admin/(workspace)/products/[productId]/edit/page.tsx');
assert.match(edit,/getAdminAccess\(\)/);
assert.match(edit,/!can\(result\.access, "products.manage"\)/);
assert.match(edit,/redirect\("\/admin\/access-denied"\)/);
assert.match(edit,/loadEditableProduct\(access,id\)/);
assert.match(edit,/loadProductFormOptions\(access\)/);
assert.match(edit,/<AdminProductEditForm product=\{result.product\} options=\{options\} key=\{id\}/);
assert.doesNotMatch(edit,/components\/catalogue\/shop|<AdminShell|<Navbar/);
assert.match(edit,/fallback=\{<AdminProductEditSkeleton\/>\}/);
console.log('PASS: effective migration checks, conflict feedback, public availability scope and restored edit route contract.');
