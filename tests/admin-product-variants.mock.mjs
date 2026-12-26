import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {readFileSync} from "node:fs";
registerHooks({resolve(specifier,context,nextResolve){
  if(specifier==="./product-create"&&context.parentURL?.endsWith("/product-variants.ts"))return nextResolve("./product-create.ts",context);
  return nextResolve(specifier,context);
}});
const {parseInventory,parseInventoryCommand,nairaInput,quantity,inventoryFailure}=await import("../src/lib/admin/products/product-variants.ts");
const id="a0000000-0000-4000-8000-000000000001",vid="a0000000-0000-4000-8000-000000000002",version="aa".repeat(16);
const sample={id,name:"Headphones",sku:"NM-TEST-001",status:"draft",hasVariants:true,price:2500000,compareAtPrice:null,
  stock:0,threshold:5,canConvert:false,version,baseHeld:0,
  variants:[{id:vid,sku:"NM-TEST-001-RED",options:{colour:"Red"},colourHex:"#ff0000",sizeSystem:null,price:2500000,
    compareAtPrice:3000000,stock:20,active:true,identityLocked:false}],variantHolds:[{id:vid,held:3}]};
assert.equal(parseInventory(sample,id).variants[0].held,3);
for(const bad of [{version:"bad"},{id:vid},{secret:"unexpected"},{stock:-1},{variantHolds:[]},{variantHolds:[{id:vid,held:-2}]},
  {variants:[{...sample.variants[0],price:0}]},{variants:[{...sample.variants[0],options:{colour:12}}]}])assert.throws(()=>parseInventory({...sample,...bad},id));
assert.equal(nairaInput(125001),"1250.01");assert.equal(nairaInput(null),"");
assert.equal(quantity("0"),0);assert.equal(quantity("2147483648"),null);assert.equal(quantity("1.5"),null);
const base={action:"pricing",version,price:"25000.01",compareAtPrice:"30000",stock:"20",threshold:"5"};
assert.deepEqual(parseInventoryCommand(base,id).args,{p_product_id:id,p_expected_version:version,p_price:2500001,p_compare_at_price:3000000,p_stock:20,p_threshold:5});
assert.equal(parseInventoryCommand({...base,price:null,stock:null,compareAtPrice:null},id).args.p_price,null);
for(const bad of [{status:"active"},{price:"0"},{price:"0.001"},{compareAtPrice:"20"},{stock:"-1"},{threshold:"3.5"},{version:"bad"},{price:null}])assert.throws(()=>parseInventoryCommand({...base,...bad},id));
const variant={action:"variant",version,variantId:null,options:{colour:"Red"},colourHex:"#ff0000",sizeSystem:null,
  price:"25000",compareAtPrice:"",stock:"20",active:true,convert:true};
assert.deepEqual(parseInventoryCommand(variant,id).args,{p_product_id:id,p_expected_version:version,p_variant_id:null,p_sku:null,p_options:{colour:"Red"},p_colour_hex:"#ff0000",p_size_system:null,p_price:2500000,p_compare_at_price:null,p_stock:20,p_active:true,p_convert:true});
for(const bad of [{options:{}},{options:{colour:""}},{options:{Colour:"Red"}},{options:{colour:" Red"}},{colourHex:"red"},{sizeSystem:"EU"},{sku:"MANUAL-SKU"},{stock:"-1"},{active:"true"},{variantId:"bad"},{product_id:vid}])assert.throws(()=>parseInventoryCommand({...variant,...bad},id));
// Dropdown values and custom values use the existing, unchanged RPC payload.
for(const [system,size] of [["EU","42⅓"],["UK","7.5"],["US","8"],["INT","XXL"],["BAG","One size"],[null,"Custom fit"]]){
  const request={...variant,options:{size,colour:"Forest green"},colourHex:"#527C61",sizeSystem:system};
  const parsed=parseInventoryCommand(request,id).args;
  assert.deepEqual(parsed.p_options,{size,colour:"Forest green"});
  assert.equal(parsed.p_size_system,system);
  assert.equal(parsed.p_colour_hex,"#527C61");
  assert.equal(parsed.p_sku,null);
}
assert.throws(()=>parseInventoryCommand({...variant,options:{size:"42"},colourHex:null,sizeSystem:"INVALID"},id));
assert.equal(inventoryFailure({code:"40001",message:"ADMIN_INVENTORY_STALE"}).status,409);
assert.match(inventoryFailure({code:"22023",message:"ADMIN_INVENTORY_HELD"}).message,/reserved/);
const sql=readFileSync("supabase/migrations/20261218000600_admin_product_variants_pricing.sql","utf8");
assert.equal((sql.match(/SECURITY DEFINER SET search_path = ''/g)||[]).length,3);
assert.equal((sql.match(/admin_has_permission\('products.manage'\)/g)||[]).length,3);
assert.match(sql,/inventory_reservations r JOIN public.order_items/);
assert.match(sql,/r.status='held' AND r.expires_at>p_now/);
assert.match(sql,/FOR UPDATE;[\s\S]*product_variants WHERE product_id=p_product_id ORDER BY id FOR UPDATE/);
assert.match(sql,/p_stock<v_held OR \(NOT p_active AND v_held>0\)/);
assert.match(sql,/has_variants=true,stock_quantity=0/);
assert.match(sql,/ADMIN_VARIANT_LAST_ACTIVE/);
assert.match(sql,/ADMIN_VARIANT_IDENTITY_LOCKED/);
assert.match(sql,/ADMIN_VARIANT_DIMENSIONS/);
assert.match(sql,/ADMIN_VARIANT_DUPLICATE_OPTIONS/);
assert.match(sql,/novamart-product-sku:/);
assert.match(sql,/REVOKE ALL ON FUNCTION public.admin_get_product_inventory/);
assert.doesNotMatch(sql,/DELETE FROM public\.|GRANT (?:INSERT|UPDATE|DELETE)|ALTER POLICY|CREATE POLICY/i);
const route=readFileSync("src/app/api/admin/products/[productId]/variants/route.ts","utf8");
assert.match(route,/getAdminAccess\(\)/);assert.match(route,/products.manage/);assert.match(route,/get\("origin"\)/);assert.match(route,/admin_save_product_variant/);
const page=readFileSync("src/app/admin/(workspace)/products/[productId]/variants/page.tsx","utf8");
assert.match(page,/products.manage/);assert.match(page,/Suspense fallback/);
const skeleton=readFileSync("src/components/admin/products/admin-product-variants-skeleton.tsx","utf8");
assert.match(skeleton,/nmc-skeleton/);assert.doesNotMatch(skeleton,/Sidebar|AdminShell|AdminWorkspace/);
const list=readFileSync("src/components/admin/products/admin-product-list.tsx","utf8");
assert.match(list,/\/variants/);
console.log("PASS: pricing, exact naira/kobo, size/colour payloads, input bounds, variant data projection, stale tokens, role guards, hold protection, draft conversion, unique option combinations, and content-only skeleton.");
