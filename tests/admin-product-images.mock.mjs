import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {readFileSync} from "node:fs";
registerHooks({resolve(specifier,context,nextResolve){
  if(specifier==="../../catalogue/image-source"&&context.parentURL?.endsWith("/product-images.ts")) return nextResolve("../../catalogue/image-source.ts",context);
  return nextResolve(specifier,context);
}});
const {parseManagedImagePath,isCatalogueImageSource,imageFileError,matchesImageSignature,maxImageBytes,productImagePrefix}=await import("../src/lib/catalogue/image-source.ts");
const {parseProductImageGallery,parseImageCommand,isGalleryVersion,isImageId,validAlt,imageMutationFailure}=await import("../src/lib/admin/products/product-images.ts");
const {can,parseAdminAccess}=await import("../src/lib/admin/auth/access.ts");
const product="a0000000-0000-4000-8000-000000000001", other="a0000000-0000-4000-8000-000000000002", photo="a0000000-0000-4000-8000-000000000003";
const version="0123456789abcdef0123456789abcdef", path=product+"/"+photo+".webp", url=productImagePrefix+path;
assert.deepEqual(parseManagedImagePath(path,product),{path,mime:"image/webp"});
assert.equal(parseManagedImagePath(path,other),null);
for(const value of [path+"\n",path+"?a=b",path.replace(".webp",".svg"),"../"+path,path.toUpperCase(),"/"+path,path.replace("/","%2F")]) assert.equal(parseManagedImagePath(value),null,value);
assert.equal(isCatalogueImageSource(url),true);
assert.equal(isCatalogueImageSource("https://cdn.dummyjson.com/product-images/example/1.webp"),true);
for(const bad of ["https://cdn.dummyjson.com.evil.test/product-images/a","https://evil.test/product-images/a","javascript:alert(1)",
  "//cdn.dummyjson.com/product-images/a","https://cdn.dummyjson.com:444/product-images/a","/api/catalogue/images/../../secret",url+"?token=x",url+"\n","data:image/svg+xml,abc"]) assert.equal(isCatalogueImageSource(bad),false,bad);
assert.equal(imageFileError({type:"image/png",size:maxImageBytes}),null);
for(const file of [{type:"image/svg+xml",size:20},{type:"image/png",size:0},{type:"image/jpeg",size:maxImageBytes+1},{type:"image/webp",size:NaN}]) assert.ok(imageFileError(file));
const png=new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]);
const jpeg=new Uint8Array([255,216,255,224,0,0,0,0,0,0,0,0]);
const webp=new Uint8Array([82,73,70,70,1,0,0,0,87,69,66,80]);
assert.equal(matchesImageSignature(png,"image/png"),true);
assert.equal(matchesImageSignature(jpeg,"image/jpeg"),true);
assert.equal(matchesImageSignature(webp,"image/webp"),true);
assert.equal(matchesImageSignature(png,"image/jpeg"),false);
assert.equal(matchesImageSignature(new Uint8Array(2),"image/png"),false);
assert.equal(matchesImageSignature(new Uint8Array(maxImageBytes+1),"image/webp"),false);
assert.ok(isImageId(product)&&!isImageId(product+"\n"));
assert.ok(isGalleryVersion(version)&&!isGalleryVersion(version+"\n"));
assert.equal(validAlt("  Headphones  "),true);assert.equal(validAlt(" "),false);assert.equal(validAlt("x".repeat(201)),false);assert.equal(validAlt("a\0b"),false);
const image={id:photo,url,alt:"Headphones",primary:true,sortOrder:2};
const snapshot={id:product,name:"Headphones",status:"draft",version,images:[image],cleanupCount:0};
assert.deepEqual(parseProductImageGallery(snapshot,product),snapshot);
assert.deepEqual(parseProductImageGallery({...snapshot,images:[]},product).images,[]);
for(const change of [{id:other},{status:"published"},{version:"bad"},{cleanupCount:-1},{secret:"bad"},
  {images:[{...image,url:productImagePrefix+other+"/"+photo+".webp"}]},
  {images:[image,image]},{images:[image,{...image,id:other,sortOrder:1}]},{images:[{...image,sortOrder:-1}]},
  {images:[{...image,secret:"bad"}]}]) assert.throws(()=>parseProductImageGallery({...snapshot,...change},product));
const command={action:"primary",imageId:photo,version,alt:null};
assert.deepEqual(parseImageCommand(command),command);
assert.deepEqual(parseImageCommand({action:"alt",imageId:photo,version,alt:" photo "}),{action:"alt",imageId:photo,version,alt:"photo"});
assert.deepEqual(parseImageCommand({action:"cleanup"}),{action:"cleanup"});
for(const bad of [{...command,url:"http://evil.test"},{...command,action:"publish"},{...command,version:"bad"},{...command,alt:"x"},
  {...command,action:"alt",alt:null},{action:"cleanup",path},null,[]]) assert.equal(parseImageCommand(bad),null);
assert.equal(imageMutationFailure({message:"ADMIN_IMAGE_CONFLICT"}).status,409);
assert.equal(imageMutationFailure({code:"42501"}).status,403);
assert.doesNotMatch(imageMutationFailure({message:"raw secret"}).message,/secret/);
for(const [role,permissions,allowed] of [["super_admin",["*"],true],["store_admin",["dashboard.read","products.manage"],true],
  ["product_manager",["dashboard.read","products.manage"],true],["order_manager",["dashboard.read","orders.manage"],false],
  ["finance_manager",["dashboard.read","payments.manage"],false],["customer_support",["dashboard.read","customers.read"],false],
  ["analyst",["dashboard.read","reports.read"],false],["customer",["*"],false],["product_manager",["products.manage"],false]]){
  const access=parseAdminAccess({role,permissions});assert.equal(can(access,"dashboard.read")&&can(access,"products.manage"),allowed);
}

const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const root="../src/app/admin/(workspace)/products/[productId]/images/";
const page=read(root+"page.tsx"),loading=read(root+"loading.tsx"),form=read("../src/components/admin/products/admin-product-images.tsx");
const list=read("../src/components/admin/products/admin-product-list.tsx"),component=read("../src/components/catalogue/catalogue-image.tsx");
const api=read("../src/app/api/admin/products/[productId]/images/route.ts"),delivery=read("../src/app/api/catalogue/images/[productId]/[fileName]/route.ts");
const sql=read("../supabase/migrations/20261218000500_admin_product_images.sql");
const skeleton=read("../src/components/admin/products/admin-product-images-skeleton.tsx");
assert.match(page,/await getAdminAccess\(\)/);assert.match(page,/!can\(result.access,"products.manage"\)/);
assert.match(page,/fallback=\{<AdminProductImagesSkeleton\/>\}/);assert.match(loading,/<AdminProductImagesSkeleton\/>/);
assert.match(list,/href=\{"\/admin\/products\/" \+ product.id \+ "\/images"\}/);
assert.match(component,/isCatalogueImageSource\(src\)/);
assert.match(component,/src.startsWith\(productImagePrefix\)/);
const thumbCss=read("../src/components/catalogue/catalogue-image.module.css");
assert.match(thumbCss,/:global\(\.nmc-card-media\) \.managedPhoto\s*\{\s*transform: scale\(\.76\)/);
assert.match(thumbCss,/prefers-reduced-motion/);
assert.doesNotMatch(thumbCss,/nmc-gallery-main|nmad-media-photo|object-fit:\s*cover/);
assert.match(form,/onDrop=\{drop\}/);assert.match(form,/URL.createObjectURL/);assert.match(form,/URL.revokeObjectURL/);
assert.match(form,/progress max=\{progress.total\} value=\{progress.done\}/);assert.match(form,/Remove this image\?/);
assert.match(api,/origin!==new URL\(request.url\).origin/);assert.match(api,/await getAdminAccess\(\)/);assert.match(api,/!can\(access.access,"products.manage"\)/);
assert.match(api,/boundedBody\(request,maxImageBytes\+65536\)/);
assert.match(api,/matchesImageSignature/);assert.match(api,/upsert:false/);
assert.match(api,/admin_reserve_product_image[\s\S]+\.upload\([\s\S]+admin_attach_product_image/);
assert.match(api,/if \(!error&&data===true\) await removeRetired/);
assert.match(api,/revalidatePath\("\/products\/\[slug\]","page"\)/);
assert.match(delivery,/parseManagedImagePath/);assert.match(delivery,/\.download\(image.path\)/);
assert.match(delivery,/private, no-store/);assert.match(delivery,/nosniff/);
assert.ok(!api.includes("SUPABASE_SERVICE_ROLE_KEY")&&!delivery.includes("SUPABASE_SERVICE_ROLE_KEY"));
assert.match(sql,/'novamart-product-images','novamart-product-images',false,3145728/);
assert.match(sql,/o.state='pending' AND o.actor_id=auth.uid\(\)/);
assert.match(sql,/o.state='retired' AND NOT EXISTS/);
assert.match(sql,/AS RESTRICTIVE FOR UPDATE/);
assert.match(sql,/storage.objects[\s\S]*public.product_images/);
assert.match(sql,/md5\(v_rows::text\) IS DISTINCT FROM/);
assert.match(sql,/jsonb_array_length\(v_rows\)>=8/);
assert.match(sql,/UPDATE novamart_admin.product_image_objects SET state='attached'/);
assert.match(sql,/WHERE path=p_path AND actor_id=auth.uid\(\) AND state='pending'/);
assert.doesNotMatch(sql,/\b(?:INSERT INTO|UPDATE|DELETE FROM) storage.objects\b/i);
assert.doesNotMatch(sql,/UPDATE public.products SET (?:price|stock_quantity|status)/i);
for(const forbidden of ["<aside","<header","<main","AdminShell","nmad-sidebar","nmad-header","href="]) assert.ok(!skeleton.includes(forbidden));
console.log("PASS: safe image URLs and signatures, limits, strict gallery projections, admin role guards, private Storage policies, immutable reservations, safe cleanup, upload verification and content-only skeleton.");
