import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";
import {
  parseProductListQuery, productListHref, productListRpcArgs, parseProductList,
  formatProductMoney,
} from "../src/lib/admin/products/products.ts";
import { can, parseAdminAccess } from "../src/lib/admin/auth/access.ts";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "./products" && context.parentURL?.endsWith("/product-filter-controls.ts")) {
      return nextResolve("./products.ts", context);
    }
    return nextResolve(specifier, context);
  },
});
const {productFiltersFromForm, productFilterFields, createProductSearchDebouncer, PRODUCT_SEARCH_DELAY_MS} =
  await import("../src/lib/admin/products/product-filter-controls.ts");

const category = "a0000000-0000-4000-8000-000000000001";
const id = "b0000000-0000-4000-8000-000000000001";
const defaults = parseProductListQuery({});
assert.deepEqual(defaults, {q:"",status:"all",category:"",stock:"all",sort:"updated",page:1,size:10});
assert.equal(productListHref(defaults), "/admin/products");
assert.deepEqual(parseProductListQuery({q:["shoe","other"],status:"unknown",category:"bad",stock:"bad",sort:"bad",page:"-2",size:"1000"}), defaults);
const query = parseProductListQuery({q:"  Red & Blue_%  ",status:"draft",category:category.toUpperCase(),stock:"low_stock",sort:"price_asc",page:"2",size:"20"});
assert.deepEqual(query, {q:"Red & Blue_%",status:"draft",category,stock:"low_stock",sort:"price_asc",page:2,size:20});
assert.equal(productListHref(query), "/admin/products?q=Red+%26+Blue_%25&status=draft&category="+category+"&stock=low_stock&sort=price_asc&page=2&size=20");
assert.deepEqual(productListRpcArgs(query), {p_query:"Red & Blue_%",p_status:"draft",p_category:category,p_stock:"low_stock",p_sort:"price_asc",p_page:2,p_page_size:20});
assert.equal(Array.from(parseProductListQuery({q:"🚀".repeat(101)}).q).length,100);
assert.equal(parseProductListQuery({q:"a\u0000b"}).q,"ab");
for(const value of ["0","-1","1000001","1e3","1.5","NaN","Infinity","0001"]) assert.equal(parseProductListQuery({page:value}).page,1);
assert.equal(productListRpcArgs(defaults).p_category, null);
assert.ok(formatProductMoney(6550000).includes("65,500.00"));
// Automatic filters always use the latest form values and start on page one.
const form = new FormData();
for (const [name,value] of Object.entries({...productFilterFields(query),page:"9"})) form.set(name,value);
assert.deepEqual(productFiltersFromForm(form), {...query,page:1});
form.set("category", "");
form.set("size", "50");
assert.deepEqual(productFiltersFromForm(form), {...query,category:"",size:50,page:1});
assert.deepEqual(productFiltersFromForm(new FormData()),defaults);
assert.equal(PRODUCT_SEARCH_DELAY_MS,300);

const debouncer=createProductSearchDebouncer(15), calls=[];
debouncer.schedule(()=>calls.push("r"));
debouncer.schedule(()=>calls.push("red"));
assert.equal(debouncer.isWaiting(),true);
await sleep(40);
assert.deepEqual(calls,["red"]);
assert.equal(debouncer.isWaiting(),false);
debouncer.schedule(()=>calls.push("stale search"));
debouncer.cancel(); // Selecting a category, clearing filters or leaving the page.
calls.push("category selected");
await sleep(40);
assert.deepEqual(calls,["red","category selected"]);


const row = {id,name:"Red Sneaker",slug:"red-sneaker",sku:"DEMO-01",brand:"Nova",
  category:"Shoes",subcategory:null,categoryId:category,status:"active",hasVariants:true,activeSkus:2,totalVariants:3,
  available:4,stockState:"low_stock",minPrice:1500000,maxPrice:1800000,image:null,published:true,updatedAt:"2026-12-18T00:00:00Z"};
const result = {currency:"NGN",counts:{total:1,active:1,draft:0,archived:0},categories:[{id:category,name:"Shoes",active:true}],
  total:1,page:1,pages:1,pageSize:10,rows:[row]};
assert.deepEqual(parseProductList(result,defaults),result);
assert.deepEqual(parseProductList(result,{...defaults,page:99}),result);
const zero = {...result,counts:{total:0,active:0,draft:0,archived:0},total:0,rows:[]};
assert.deepEqual(parseProductList(zero,defaults),zero);
const noVariants = {...row,activeSkus:0,available:0,stockState:"out_of_stock",minPrice:null,maxPrice:null};
assert.deepEqual(parseProductList({...result,rows:[noVariants]},defaults).rows[0],noVariants);
const base = {...row,hasVariants:false,activeSkus:1,totalVariants:0,minPrice:1500000,maxPrice:1500000,available:10,stockState:"in_stock"};
assert.deepEqual(parseProductList({...result,rows:[base]},defaults).rows[0],base);
for (const changed of [
  {...result,currency:"USD"}, {...result,unexpected:"secret"}, {...result,page:2}, {...result,pages:2},
  {...result,total:2}, {...result,pageSize:20}, {...result,rows:[]},
  {...result,counts:{total:1,active:1,draft:1,archived:0}},
  {...result,categories:[...result.categories,...result.categories]},
  ...[
    {status:"deleted"}, {available:-1}, {available:0}, {activeSkus:4}, {minPrice:0},
    {minPrice:1900000}, {maxPrice:null}, {stockState:"out_of_stock"}, {categoryId:id},
    {slug:"../admin"}, {updatedAt:"invalid"}, {status:"draft",published:true}, {private:"unexpected"},
    {hasVariants:false}, {id:"bad"}, {available:Number.MAX_SAFE_INTEGER+1},
  ].map(change=>({...result,rows:[{...row,...change}]})),
]) assert.throws(()=>parseProductList(changed,defaults),/Invalid administrator product response/);
assert.throws(()=>parseProductList(result,{...defaults,status:"draft"}));
assert.throws(()=>parseProductList(result,{...defaults,stock:"in_stock"}));

const roles = [
  ["super_admin",["*"],true],["store_admin",["dashboard.read","products.manage"],true],
  ["product_manager",["dashboard.read","products.manage"],true],
  ["order_manager",["dashboard.read","orders.manage"],false],
  ["finance_manager",["dashboard.read","payments.manage"],false],
  ["customer_support",["dashboard.read","customers.read"],false],
  ["analyst",["dashboard.read","reports.read"],false],
  ["customer",["dashboard.read","products.manage"],false],
  ["product_manager",["products.manage"],false],
];
for (const [role, permissions, allowed] of roles) {
  const access = parseAdminAccess({role,permissions});
  assert.equal(can(access,"dashboard.read") && can(access,"products.manage"),allowed);
}

const read = path=>readFileSync(new URL(path,import.meta.url),"utf8");
const root="../src/app/admin/(workspace)/products/";
const route=read(root+"page.tsx"), loading=read(root+"loading.tsx");
const server=read("../src/lib/admin/products/products-server.ts");
const skeleton=read("../src/components/admin/products/admin-products-skeleton.tsx");
const list=read("../src/components/admin/products/admin-product-list.tsx");
const controls=read("../src/components/admin/products/product-list-controls.tsx");
const sql=read("../supabase/migrations/20261218000200_admin_product_listing.sql");
const overview=read("../src/components/admin/dashboard/admin-overview.tsx");
assert.match(route,/await getAdminAccess\(\)/);
assert.match(route,/if \(!can\(result\.access, "products\.manage"\)\) redirect\("\/admin\/access-denied"\)/);
assert.match(route,/<Suspense fallback=\{<AdminProductsSkeleton\/>\}/);
assert.doesNotMatch(route,/<Suspense key=/);
assert.doesNotMatch(list,/<ProductListControls key=/);
assert.match(controls,/onChange=\{change\}/);
assert.match(controls,/debouncer.schedule\(\(\) => apply\(next\)\)/);
assert.match(controls,/else \{[\s\S]+apply\(next\);/);
assert.match(controls,/router.replace\(href, \{scroll: false\}\)/);
assert.match(controls,/debouncer.cancel\(\)/);
assert.doesNotMatch(controls,/Apply filters/);
assert.match(loading,/<AdminProductsSkeleton\/>/);
assert.match(server,/db\.rpc\("admin_list_products", productListRpcArgs\(query\)\)/);
assert.ok(!server.includes("SUPABASE_SERVICE_ROLE_KEY"));
assert.match(sql,/NOT public\.admin_has_permission\('dashboard\.read'\) OR NOT public\.admin_has_permission\('products\.manage'\)/);
assert.match(sql,/STABLE SECURITY DEFINER SET search_path = ''/);
assert.match(sql,/REVOKE ALL ON FUNCTION[\s\S]+FROM PUBLIC,anon,authenticated,service_role/);
assert.match(sql,/GRANT EXECUTE ON FUNCTION[\s\S]+TO authenticated/);
assert.match(sql,/r\.status='held' AND r\.expires_at>v_now/);
assert.match(sql,/v\.is_active/);
assert.match(sql,/strpos\(lower\(p\.name\),v_query\)/);
assert.match(sql,/f\.id ASC\) AS row_rank/);
assert.ok(!/\b(?:INSERT INTO|UPDATE public\.|DELETE FROM|GRANT SELECT|CREATE POLICY)\b/i.test(sql));
for (const forbidden of ["<aside","<header","<main","AdminShell","nmad-sidebar","nmad-header","href="]) assert.ok(!skeleton.includes(forbidden));
assert.match(skeleton,/role="status"[^>]*>Loading products/);
assert.match(list,/Unable to load products/);
assert.match(list,/No matching products/);
assert.match(overview,/section\.phase \? "Planned module" : section\.slug==="orders" \? "Order management" : "Product catalogue"/);
console.log("PASS: product query bounds, URL encoding, pagination, strict data projection, base/variant stock, role guards, SQL grant and reservation semantics, content-only skeleton, automatic filters, and debounced search cancellation.");
