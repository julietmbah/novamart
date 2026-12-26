import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  initialProductDraft, readProductDraft, makeProductSlug, parseNairaToKobo, validateProductDraft,
  parseProductFormOptions, parseCreatedProduct, productDraftFailure,
} from "../src/lib/admin/products/product-create.ts";
import { can, parseAdminAccess } from "../src/lib/admin/auth/access.ts";

const category = "a0000000-0000-4000-8000-000000000001";
const subcategory = "a0000000-0000-4000-8000-000000000002";
const productId = "b0000000-0000-4000-8000-000000000001";

assert.equal(makeProductSlug("  Café Cotton T-Shirt & Shorts  "), "cafe-cotton-t-shirt-shorts");
assert.equal(makeProductSlug("✨"), "");
assert.ok(makeProductSlug("wide ".repeat(100)).length <= 180);
assert.ok(!makeProductSlug("wide ".repeat(100)).endsWith("-"));
for (const [input,expected] of [
  ["0.01",1],["8500",850000],["8500.1",850010],["8500.12",850012],["21474836.47",2147483647],[" 1.01 ",101],
]) assert.equal(parseNairaToKobo(input),expected);
for (const input of ["","0","0.00","-1","1.001","1e4","10,000","NaN","21474836.48","Infinity","99999999999999","1."]) {
  assert.equal(parseNairaToKobo(input),null,input);
}

const fields = {...initialProductDraft,name:" Café Cotton T-Shirt ",sku:"nm-draft-001",slug:"Cafe-Cotton-T-Shirt",
  category,subcategory,brand:" Nova ",shortDescription:" Cotton ",description:" A soft cotton shirt. ",
  price:"8500.05",compareAtPrice:"10000",stock:"12",lowStockThreshold:"5"};
const valid = validateProductDraft(fields);
assert.equal(valid.ok,true);
assert.deepEqual(valid.args,{p_name:"Café Cotton T-Shirt",p_sku:null,p_slug:"cafe-cotton-t-shirt",
  p_category:category,p_subcategory:subcategory,p_brand:"Nova",p_short_description:"Cotton",p_description:"A soft cotton shirt.",
  p_price:850005,p_compare_at_price:1000000,p_stock:12,p_low_stock_threshold:5});
const emptyOptional = validateProductDraft({...fields,subcategory:"",brand:" ",shortDescription:"",compareAtPrice:""});
assert.equal(emptyOptional.ok,true);
for (const key of ["p_subcategory","p_brand","p_short_description","p_compare_at_price"]) assert.equal(emptyOptional.args[key],null);
for (const [name,value] of [
  ["name"," "],["name","a"],["name","a".repeat(201)],
  ["slug","../admin"],["slug","x--y"],["category","invalid"],["subcategory","invalid"],
  ["brand","x".repeat(101)],["shortDescription","x".repeat(301)],["description"," "],
  ["description","x".repeat(5001)],["description","a\u0000b"],["price","0"],["price","1e3"],
  ["compareAtPrice","8500.05"],["compareAtPrice","1"],["stock","-1"],["stock","1.5"],
  ["stock","2147483648"],["lowStockThreshold",""],["lowStockThreshold","1e3"],
]) {
  const result = validateProductDraft({...fields,[name]:value});
  assert.equal(result.ok,false,name);
  assert.ok(result.errors[name],name);
}

const form = new FormData();
for (const [key,value] of Object.entries(fields)) form.set(key,value);
for (const [key,value] of Object.entries({status:"active",currency:"USD",is_featured:"true",user_id:"forged",has_variants:"true"})) form.set(key,value);
assert.deepEqual(readProductDraft(form),{...fields,sku:""});
assert.equal(validateProductDraft({...fields,sku:"forged code"}).args.p_sku,null);
assert.equal(validateProductDraft(readProductDraft(new FormData())).ok,false);
assert.ok(!Object.keys(valid.args).some(key=>/status|currency|user_id|featured|has_variants/.test(key)));

const options = {categories:[{id:category,name:"Clothing"}],subcategories:[{id:subcategory,categoryId:category,name:"T-shirts"}],brands:["Nova"]};
assert.deepEqual(parseProductFormOptions(options),options);
assert.deepEqual(parseProductFormOptions({categories:[],subcategories:[],brands:[]}),{categories:[],subcategories:[],brands:[]});
for (const value of [
  {...options,secret:"bad"}, {...options,categories:[{...options.categories[0],private:"bad"}]},
  {...options,categories:[...options.categories,...options.categories]},
  {...options,subcategories:[{id:subcategory,categoryId:productId,name:"Wrong"}]},
  {...options,brands:["a".repeat(101)]}, {...options,brands:Array(201).fill("X")},
]) assert.throws(()=>parseProductFormOptions(value));
const created={id:productId,name:valid.args.p_name,sku:"NM-000001",slug:valid.args.p_slug,status:"draft"};
assert.deepEqual(parseCreatedProduct(created,valid.args),created);
for (const change of [{status:"active"},{sku:"other"},{slug:"other"},{id:"bad"},{secret:"bad"}]) {
  assert.throws(()=>parseCreatedProduct({...created,...change},valid.args));
}
assert.ok(productDraftFailure({code:"23505",message:"ADMIN_PRODUCT_DUPLICATE_SKU"}).errors.sku);
assert.ok(productDraftFailure({code:"23505",message:"ADMIN_PRODUCT_DUPLICATE_SLUG"}).errors.slug);
assert.ok(productDraftFailure({code:"22023",message:"ADMIN_PRODUCT_INVALID_CATEGORY"}).errors.category);
assert.ok(productDraftFailure({code:"22023",message:"ADMIN_PRODUCT_INVALID_SUBCATEGORY"}).errors.subcategory);
assert.match(productDraftFailure({code:"42501"}).message,/permission/);
assert.ok(!productDraftFailure({code:"XX000",message:"private raw error"}).message.includes("private raw error"));

for (const [role,permissions,allowed] of [
  ["super_admin",["*"],true],["store_admin",["dashboard.read","products.manage"],true],
  ["product_manager",["dashboard.read","products.manage"],true],
  ["order_manager",["dashboard.read","orders.manage"],false],
  ["finance_manager",["dashboard.read","payments.manage"],false],
  ["customer_support",["dashboard.read","customers.read"],false],
  ["analyst",["dashboard.read","reports.read"],false],["customer",["*"],false],
]) {
  const access=parseAdminAccess({role,permissions});
  assert.equal(can(access,"dashboard.read")&&can(access,"products.manage"),allowed);
}

const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const root="../src/app/admin/(workspace)/products/new/";
const page=read(root+"page.tsx"), loading=read(root+"loading.tsx");
const formCode=read("../src/components/admin/products/admin-product-create-form.tsx");
const skeleton=read("../src/components/admin/products/admin-product-create-skeleton.tsx");
const action=read("../src/lib/admin/products/product-create-action.ts");
const server=read("../src/lib/admin/products/product-create-server.ts");
const list=read("../src/components/admin/products/admin-product-list.tsx");
const migration=read("../supabase/migrations/20261218000300_admin_create_product_draft.sql");
assert.match(page,/await getAdminAccess\(\)/);
assert.match(page,/!can\(result.access, "products.manage"\)/);
assert.match(page,/fallback=\{<AdminProductCreateSkeleton\/>\}/);
assert.match(loading,/<AdminProductCreateSkeleton\/>/);
assert.match(action,/await getAdminAccess\(\)/);
assert.match(action,/!can\(access.access, "products.manage"\)/);
assert.match(action,/validateProductDraft\(readProductDraft\(form\)\)/);
assert.match(action,/rpc\("admin_create_product_draft", validation.args\)/);
assert.match(action,/revalidatePath\("\/admin\/products"\)/);
assert.match(server,/rpc\("admin_product_form_options"\)/);
assert.ok(!action.includes("SUPABASE_SERVICE_ROLE_KEY")&&!server.includes("SUPABASE_SERVICE_ROLE_KEY"));
assert.match(formCode,/useActionState\(createProductDraft, initialProductDraftState\)/);
assert.match(formCode,/fieldset disabled=\{pending\}/);
assert.match(formCode,/previous, category: value, subcategory: ""/);
assert.match(formCode,/filter\(item => item.categoryId === fields.category\)/);
assert.match(formCode,/Save draft/);
assert.match(list,/href="\/admin\/products\/new"/);
assert.match(skeleton,/role="status".*Loading product form/);
for(const text of ["<aside","<header","AdminShell","nmad-sidebar","nmad-header","href="]) assert.ok(!skeleton.includes(text));
assert.equal((migration.match(/NOT public\.admin_has_permission\('products.manage'\)/g)||[]).length,2);
assert.match(migration,/VOLATILE SECURITY DEFINER SET search_path = ''/);
assert.match(migration,/s\.category_id=p_category AND s\.is_active FOR SHARE/);
assert.match(migration,/pg_advisory_xact_lock/);
assert.match(migration,/public\.product_variants v WHERE upper\(btrim\(v\.sku\)\)=v_sku/);
assert.match(migration,/'NGN',p_stock,p_low_stock_threshold,'draft',\s*false,false,false/);
assert.match(migration,/INSERT INTO novamart_admin\.audit_log/);
assert.equal((migration.match(/FROM PUBLIC,anon,authenticated,service_role;/g)||[]).length,2);
assert.ok(!/GRANT\s+(?:SELECT|INSERT|UPDATE|DELETE)|CREATE POLICY|ALTER POLICY|ALTER TABLE/i.test(migration));
console.log("PASS: draft form validation, exact naira/kobo conversion, safe RPC projection, options, duplicate feedback, role guards, draft-only writes, category relationship, audit event, and content-only skeleton.");
