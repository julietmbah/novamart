import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
registerHooks({
  resolve(specifier,context,nextResolve) {
    if (specifier === "./product-create" && context.parentURL?.endsWith("/product-edit.ts")) return nextResolve("./product-create.ts",context);
    return nextResolve(specifier,context);
  },
});
const {isProductId,parseEditableProduct,validateProductEdit,parseEditedProduct,productEditFailure}=await import("../src/lib/admin/products/product-edit.ts");
const {can,parseAdminAccess}=await import("../src/lib/admin/auth/access.ts");
const id="a0000000-0000-4000-8000-000000000001", category="a0000000-0000-4000-8000-000000000002";
const version="0123456789abcdef0123456789abcdef";
const snapshot={id,status:"draft",version,name:"Classic headphones",sku:"NM-TEST-001",slug:"classic-headphones",
  category,subcategory:null,brand:"NovaSound",shortDescription:null,description:"Wireless headphones."};
assert.ok(isProductId(id));
assert.ok(!isProductId("../admin"));
assert.deepEqual(parseEditableProduct(snapshot,id),{id,status:"draft",version,fields:{
  name:snapshot.name,sku:snapshot.sku,slug:snapshot.slug,category,subcategory:"",brand:"NovaSound",
  shortDescription:"",description:snapshot.description,
}});
for (const bad of [{id:category},{version:"x"},{status:"deleted"},{category:"bad"},{subcategory:"bad"},
  {slug:"../admin"},{description:null},{price:100},{secret:"unexpected"}]) assert.throws(()=>parseEditableProduct({...snapshot,...bad},id));
for (const status of ["active","archived"]) assert.equal(parseEditableProduct({...snapshot,status},id).status,status);
const form=new FormData();
for (const [key,value] of Object.entries(parseEditableProduct(snapshot,id).fields)) form.set(key,value);
form.set("productId",id);
form.set("version",version);
form.set("name"," Updated headphones ");
form.set("sku"," nm-test-001 ");
form.set("price","1");
form.set("stock","99999");
form.set("status","active");
form.set("has_variants","true");
const valid=validateProductEdit(form);
assert.equal(valid.ok,true);
assert.deepEqual(valid.args,{p_name:"Updated headphones",p_sku:null,p_slug:"classic-headphones",
  p_category:category,p_subcategory:null,p_brand:"NovaSound",p_short_description:null,p_description:snapshot.description,
  p_product_id:id,p_expected_version:version});
for (const [key,invalid] of [["productId","bad"],["version","bad"],["name"," "],["slug","bad--slug"],
  ["category","bad"],["subcategory","bad"],["brand","x".repeat(101)],["shortDescription","x".repeat(301)],["description",""]]) {
  const old=form.get(key); form.set(key,invalid); assert.equal(validateProductEdit(form).ok,false,key); form.set(key,old);
}
form.set("brand",new Blob(["file"]),"brand.txt"); assert.equal(validateProductEdit(form).ok,false);
const result={id,name:valid.args.p_name,sku:snapshot.sku,slug:valid.args.p_slug,status:"draft"};
assert.deepEqual(parseEditedProduct(result,valid.args),result);
for(const bad of [{id:category},{name:"unrelated"},{sku:""},{slug:"different"},{status:"deleted"},{price:1}]) assert.throws(()=>parseEditedProduct({...result,...bad},valid.args));
assert.equal(productEditFailure({code:"P0001",message:"ADMIN_PRODUCT_EDIT_CONFLICT"}).conflict,true);
assert.equal(productEditFailure({code:"P0002",message:"ADMIN_PRODUCT_NOT_FOUND"}).conflict,true);
for (const [code,message,field] of [["23505","ADMIN_PRODUCT_DUPLICATE_SKU","sku"],["23505","ADMIN_PRODUCT_DUPLICATE_SLUG","slug"],
  ["22023","ADMIN_PRODUCT_INVALID_CATEGORY","category"],["22023","ADMIN_PRODUCT_INVALID_SUBCATEGORY","subcategory"]]) {
  assert.ok(productEditFailure({code,message}).errors[field]);
}
assert.match(productEditFailure({code:"42501"}).message,/permission/);
assert.doesNotMatch(productEditFailure({code:"XX000",message:"secret"}).message,/secret/);
for (const [role,permissions,allowed] of [
  ["super_admin",["*"],true],["store_admin",["dashboard.read","products.manage"],true],
  ["product_manager",["dashboard.read","products.manage"],true],["order_manager",["dashboard.read","orders.manage"],false],
  ["finance_manager",["dashboard.read","payments.manage"],false],["customer_support",["dashboard.read","customers.read"],false],
  ["analyst",["dashboard.read","reports.read"],false],["customer",["*"],false],["product_manager",["products.manage"],false],
]) {const access=parseAdminAccess({role,permissions}); assert.equal(can(access,"dashboard.read")&&can(access,"products.manage"),allowed);}

const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const root="../src/app/admin/(workspace)/products/[productId]/edit/";
const page=read(root+"page.tsx"),loading=read(root+"loading.tsx");
const action=read("../src/lib/admin/products/product-edit-action.ts"),server=read("../src/lib/admin/products/product-edit-server.ts");
const component=read("../src/components/admin/products/admin-product-edit-form.tsx");
const skeleton=read("../src/components/admin/products/admin-product-edit-skeleton.tsx");
const list=read("../src/components/admin/products/admin-product-list.tsx");
const sql=read("../supabase/migrations/20261218000400_admin_edit_product_info.sql");
assert.match(page,/await getAdminAccess\(\)/);
assert.match(page,/!can\(result.access, "products.manage"\)/);
assert.match(page,/fallback=\{<AdminProductEditSkeleton\/>\}/);
assert.match(loading,/<AdminProductEditSkeleton\/>/);
assert.match(list,/href=\{"\/admin\/products\/" \+ product.id \+ "\/edit"\}/);
assert.match(action,/await getAdminAccess\(\)/);
assert.match(action,/!can\(access.access, "products.manage"\)/);
assert.match(action,/rpc\("admin_update_product_info", validation.args\)/);
assert.match(action,/revalidatePath\("\/products\/\[slug\]", "page"\)/);
assert.match(server,/rpc\("admin_get_product_for_edit"/);
assert.ok(!action.includes("SUPABASE_SERVICE_ROLE_KEY")&&!server.includes("SUPABASE_SERVICE_ROLE_KEY"));
assert.match(component,/useActionState\(editProduct,initialProductEditState\)/);
assert.match(component,/useState\(loadedProduct\)/);
assert.match(component,/previous,category:value,subcategory:""/);
assert.match(component,/filter\(item => item.categoryId === fields.category\)/);
assert.match(component,/Changing the web address/);
assert.match(component,/Save changes/);
assert.doesNotMatch(component,/name="(?:price|stock|status|has_variants)"/);
for(const forbidden of ["<aside","<header","<main","AdminShell","nmad-sidebar","nmad-header","href="]) assert.ok(!skeleton.includes(forbidden));
assert.match(skeleton,/role="status".*Loading product details/);
assert.equal((sql.match(/NOT public\.admin_has_permission\('products.manage'\)/g)||[]).length,2);
assert.equal((sql.match(/FROM PUBLIC,anon,authenticated,service_role;/g)||[]).length,2);
assert.match(sql,/FOR UPDATE/);
assert.match(sql,/v_version IS DISTINCT FROM p_expected_version/);
assert.match(sql,/pg_advisory_xact_lock/);
assert.match(sql,/p.id<>p_product_id AND upper\(btrim\(p.sku\)\)=v_sku/);
assert.match(sql,/public.product_variants v WHERE upper\(btrim\(v.sku\)\)=v_sku/);
assert.match(sql,/s.id=p_subcategory AND s.category_id=p_category AND s.is_active FOR SHARE/);
assert.match(sql,/INSERT INTO novamart_admin.audit_log/);
const updates=sql.match(/UPDATE public\.products p SET([\s\S]+?)WHERE p.id=p_product_id;/g);
assert.equal(updates?.length,1);
assert.doesNotMatch(updates[0],/\b(?:price|stock_quantity|status|has_variants|currency|is_featured|compare_at_price)\s*=/i);
assert.ok(!/GRANT\s+(?:SELECT|INSERT|UPDATE|DELETE)|CREATE POLICY|ALTER POLICY|ALTER TABLE/i.test(sql));
console.log("PASS: metadata validation and projection, role guards, stale-edit protection, duplicate SKU/slug, restricted mutation columns, storefront invalidation and content-only skeleton.");
