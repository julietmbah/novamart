import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parsePublication, parsePublicationCommand, nextProductStatus, publicationBlock, publicationFailure, publicationPricingIssues, publicationPricingIssueMessages } from "../src/lib/admin/products/product-publication.ts";
import { variantPage,variantPageSizes } from "../src/lib/admin/products/variant-pagination.ts";
const id="5477e741-9ed9-4c9b-aca1-3c08369417f1", version="a".repeat(32);
const record={id,name:"Test shoes",sku:"NM-000001",slug:"test-shoes",status:"draft",version,
  checks:{details:true,category:true,image:true,pricing:true},available:0,held:0,hasVariants:true,activeVariants:2};
assert.deepEqual(parsePublication(record,id),record);
assert.deepEqual(parsePublication({...record,pricingIssues:[]},id),{...record,pricingIssues:[]});
const notReady={...record,checks:{...record.checks,pricing:false}};
for(const issue of publicationPricingIssues){
  const response={...notReady,pricingIssues:[issue]};
  assert.deepEqual(parsePublication(response,id),response);
  assert.ok(publicationPricingIssueMessages[issue].length>10);
  assert.ok(publicationBlock(response,"publish"));
}
for(const bad of [
  {...record,pricingIssues:["no_enabled_variants"]},
  {...notReady,pricingIssues:[]},
  {...notReady,pricingIssues:["raw_database_error"]},
  {...notReady,pricingIssues:["no_enabled_variants","no_enabled_variants"]},
  {...notReady,pricingIssues:null}
])assert.throws(()=>parsePublication(bad,id));
for(const bad of [{...record,held:-1},{...record,available:NaN},{...record,activeVariants:1.5},{...record,status:"published"},{...record,version:"bad"},{...record,checks:{...record.checks,image:"true"}},{...record,extra:1},{...record,id:"other"}]){
  assert.throws(()=>parsePublication(bad,id));
}
assert.throws(()=>parsePublication(record,"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"));
for(const action of ["publish","unpublish","archive","restore"]){
  const form=new FormData();form.set("productId",id);form.set("version",version);form.set("action",action);
  assert.deepEqual(parsePublicationCommand(form),{p_product_id:id,p_expected_version:version,p_action:action});
}
for(const action of ["delete","active","",null]){
  const form=new FormData();form.set("productId",id);form.set("version",version);
  if(action!==null)form.set("action",action);
  assert.throws(()=>parsePublicationCommand(form));
}
const allowed={draft:{publish:"active",unpublish:null,archive:"archived",restore:null},active:{publish:null,unpublish:"draft",archive:"archived",restore:null},archived:{publish:null,unpublish:null,archive:null,restore:"draft"}};
for(const [status,actions] of Object.entries(allowed))for(const [action,target] of Object.entries(actions))assert.equal(nextProductStatus(status,action),target);
assert.equal(publicationBlock(record,"publish"),null,"Zero stock does not prevent publish");
for(const key of Object.keys(record.checks))assert.ok(publicationBlock({...record,checks:{...record.checks,[key]:false}},"publish"));
for(const action of ["archive","unpublish"])assert.match(publicationBlock({...record,status:"active",held:1},action),/reservations/);
assert.equal(publicationBlock({...record,status:"archived",checks:{...record.checks,image:false}},"restore"),null);
assert.ok(publicationFailure({code:"40001"}).reload);
assert.match(publicationFailure({message:"ADMIN_PUBLICATION_HELD"}).message,/reserved/);
assert.match(publicationFailure({code:"42501"}).message,/permission/);
assert.ok(!publicationFailure({message:"RAW_PG_ERROR"}).message.includes("RAW_PG_ERROR"));
assert.deepEqual(variantPageSizes,[5,10,20,50]);
const list=Array.from({length:25},(_,i)=>i+1);
assert.deepEqual(variantPage(25,1,10),{page:1,pages:3,size:10,offset:0,start:1,end:10,total:25});
const last=variantPage(25,99,10);assert.deepEqual(list.slice(last.offset,last.end),[21,22,23,24,25]);
assert.equal(variantPage(0,3,10).start,0);
assert.equal(variantPage(0,3,10).page,1);
assert.equal(variantPage(12,-1,5).page,1);
assert.equal(variantPage(12,NaN,999).size,10);
assert.equal(variantPage(200,20,10).end,200);
for(const size of variantPageSizes){
  const combined=[];
  for(let page=1;page<=variantPage(list.length,1,size).pages;page++){
    const info=variantPage(list.length,page,size);combined.push(...list.slice(info.offset,info.end));
  }
  assert.deepEqual(combined,list);
}
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const sql=read("supabase/migrations/20261218000800_admin_product_publication.sql");
assert.equal((sql.match(/public.admin_has_permission\('products.manage'\)/g)||[]).length,2);
assert.match(sql,/SECURITY DEFINER SET search_path = ''/);
assert.match(sql,/FOR UPDATE[\s\S]+product_variants[\s\S]+FOR UPDATE[\s\S]+v_state:=/);
assert.match(sql,/r.status='held' AND r.expires_at>p_now/);
assert.match(sql,/p_action IN \('unpublish','archive'\).*held/);
assert.match(sql,/o.state='attached'/);
assert.match(sql,/JOIN storage.objects/);
assert.match(sql,/WHEN p_action='restore' AND p.status='archived' THEN 'draft'/);
assert.match(sql,/UPDATE public.products SET status=v_next WHERE id=p.id/);
assert.match(sql,/INSERT INTO novamart_admin.audit_log/);
assert.doesNotMatch(sql,/DELETE FROM|UPDATE public.product_variants|GRANT (?:INSERT|UPDATE|DELETE|ALL) ON TABLE|CREATE POLICY/);
const patch=read("supabase/migrations/20261218000900_admin_publication_readiness_fix.sql");
assert.match(sql,/v_active>0 AND p.stock_quantity=0/,"Original migration reproduced the defect");
assert.doesNotMatch(patch,/p.stock_quantity\s*=\s*0/,"No unused parent-stock gate");
assert.match(patch,/IF p.has_variants THEN[\s\S]+v.stock_quantity-novamart_admin.product_held_units/);
assert.match(patch,/v_pricing:=cardinality\(v_pricing_issues\)=0/);
for(const issue of publicationPricingIssues)assert.ok(patch.includes("'"+issue+"'"));
assert.match(patch,/REVOKE ALL ON FUNCTION novamart_admin.product_publication_snapshot/);
assert.doesNotMatch(patch,/\b(?:UPDATE|DELETE FROM|INSERT INTO) public\.|CREATE POLICY|GRANT EXECUTE/);
assert.match(read("supabase/seeds/20261204000400_seed_demo_variants.sql"),/UPDATE public.products SET has_variants=true WHERE id=product_row.id/);
const action=read("src/lib/admin/products/product-publication-action.ts");
assert.match(action,/await getAdminAccess\(\)/);
assert.match(action,/can\(access.access,"products.manage"\)/);
assert.match(action,/db.rpc\("admin_change_product_status",args\)/);
for(const route of ["/products/[slug]","/products","/wishlist","/admin/products","/"])assert.ok(action.includes('revalidatePath("'+route+'"'));
const page=read("src/app/admin/(workspace)/products/[productId]/publication/page.tsx");
assert.match(page,/await getAdminAccess\(\)/);
assert.match(page,/redirect\("\/admin\/access-denied"\)/);
assert.match(page,/Suspense fallback=\{<AdminProductPublicationSkeleton\/>\}/);
const ui=read("src/components/admin/products/admin-product-publication.tsx");
assert.match(ui,/<dialog ref=\{dialog\}/);
assert.match(ui,/showModal\(\)/);
assert.match(ui,/saving.current/);
assert.match(ui,/setProduct\(result.product\)/);
assert.match(ui,/product.pricingIssues.map\(issue=>/);
const variants=read("src/components/admin/products/admin-product-variants.tsx");
assert.match(variants,/inventory.variants.slice\(pageInfo.offset,pageInfo.end\)/);
assert.match(variants,/inventory.variants.filter\(v=>v.active\)/);
assert.match(variants,/active.reduce/);
assert.match(variants,/disabled=\{busy\|\|editing!==null\|\|pageInfo.page<=1\}/);
assert.match(variants,/updated.variants.findIndex/);
assert.match(read("src/components/admin/products/admin-product-list.tsx"),/Manage visibility/);
console.log("PASS: publication transitions, strict RPC projection, readiness, holds, guards, audit, cache refresh, confirmation, variant pagination boundaries, legacy stock readiness and specific blocker projections.");
