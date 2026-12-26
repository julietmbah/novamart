import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient as createClient } from "@/lib/supabase/server";
import { getAdminAccess } from "@/lib/admin/auth/server";
import { can } from "@/lib/admin/auth/access";
import { imageMutationFailure,isImageId,isGalleryVersion,parseImageCommand,parseProductImageGallery,validAlt } from "@/lib/admin/products/product-images";
import { imageFileError,imageFormats,maxImageBytes,matchesImageSignature,parseManagedImagePath,productImageBucket,type ImageMime } from "@/lib/catalogue/image-source";

const headers={"Cache-Control":"private, no-store, max-age=0",Vary:"Cookie"};
const respond=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
const fail=(error:{code?:string;message?:string})=>{
  const result=imageMutationFailure(error);return respond({message:result.message},result.status);
};
type Db=Awaited<ReturnType<typeof createClient>>;
class LargeRequest extends Error {}
async function boundedBody(request:Request,limit:number):Promise<ArrayBuffer> {
  const length=request.headers.get("content-length");
  if (length!==null&&(!/^\d+$/.test(length)||Number(length)>limit)) throw new LargeRequest();
  if (!request.body) throw new Error("Missing body");
  const reader=request.body.getReader();
  const chunks:Uint8Array[]=[];
  let total=0;
  try {
    while(true) {
      const {done,value}=await reader.read();
      if(done) break;
      total+=value.byteLength;
      if(total>limit) {await reader.cancel();throw new LargeRequest();}
      chunks.push(value);
    }
  } finally {reader.releaseLock();}
  const output=new ArrayBuffer(total),bytes=new Uint8Array(output);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return output;
}
async function removeRetired(db:Db,productId:string,path:unknown) {
  if (path===null) return;
  const object=parseManagedImagePath(path,productId);
  if (!object) throw new Error("Invalid cleanup response");
  // Metadata was committed first; the Storage policy denies deletion of any
  // still-referenced path. A temporary cleanup failure is retried separately.
  try {await db.storage.from(productImageBucket).remove([object.path]);} catch { /* Retired path stays inaccessible. */ }
}
async function cancelUpload(db:Db,productId:string,path:string) {
  try {
    const {data,error}=await db.rpc("admin_cancel_product_image",{p_path:path});
    if (!error&&data===true) await removeRetired(db,productId,path);
  } catch { /* An expired reservation can be retired by later cleanup. */ }
}
async function refreshed(db:Db,productId:string,message:string) {
  revalidatePath("/admin/products");
  revalidatePath("/admin/products/[productId]/images","page");
  revalidatePath("/products/[slug]","page");
  revalidatePath("/products");
  revalidatePath("/");
  const {data,error}=await db.rpc("admin_get_product_images",{p_product_id:productId});
  if(error) throw new Error("Unable to refresh");
  return respond({gallery:parseProductImageGallery(data,productId),message});
}
export async function POST(request:Request,{params}:{params:Promise<{productId:string}>}) {
  const origin=request.headers.get("origin");
  if(origin!==new URL(request.url).origin||request.headers.get("sec-fetch-site")==="cross-site") return respond({message:"Invalid request origin."},403);
  const {productId}=await params;
  if(!isImageId(productId)) return respond({message:"Product not found."},404);
  try {
    const access=await getAdminAccess();
    if(access.status==="anonymous") return respond({message:"Sign in again to manage product images."},401);
    if(access.status!=="allowed"||!can(access.access,"products.manage")) return respond({message:"You do not have permission to manage product images."},403);
    const db=await createClient();
    const contentType=request.headers.get("content-type")??"";
    if(contentType.startsWith("multipart/form-data;")) {
      let form:FormData;
      try {
        const body=await boundedBody(request,maxImageBytes+65536);
        form=await new Response(body,{headers:{"Content-Type":contentType}}).formData();
      } catch(error) {return respond({message:error instanceof LargeRequest?"Choose an image no larger than 3 MB.":"Invalid upload request."},error instanceof LargeRequest?413:400);}
      const file=form.get("file"),version=form.get("version"),alt=form.get("alt"),replaceId=form.get("replaceId");
      if(!(file instanceof File)||!isGalleryVersion(version)||!validAlt(alt)||
        !(replaceId===null||replaceId===""||isImageId(replaceId))) return respond({message:"Check your image and try again."},400);
      const validation=imageFileError(file);
      if(validation) return respond({message:validation},400);
      const mime=file.type as ImageMime;
      const buffer=await file.arrayBuffer();
      if(!matchesImageSignature(new Uint8Array(buffer),mime)) return respond({message:"This file does not match its image format."},400);
      const reservation=await db.rpc("admin_reserve_product_image",{p_product_id:productId,p_expected_version:version,
        p_extension:imageFormats[mime],p_replace_id:replaceId||null});
      if(reservation.error) return fail(reservation.error);
      const reserved=parseManagedImagePath(reservation.data,productId);
      if(!reserved||reserved.mime!==mime) throw new Error("Invalid upload reservation");
      try {
        const upload=await db.storage.from(productImageBucket).upload(reserved.path,buffer,{contentType:mime,cacheControl:"0",upsert:false});
        if(upload.error) {
          await cancelUpload(db,productId,reserved.path);
          return respond({message:"Unable to upload the image. Check your connection and Storage setup."},503);
        }
        const attached=await db.rpc("admin_attach_product_image",{p_product_id:productId,p_path:reserved.path,p_alt:alt.trim()});
        if(attached.error) {
          await cancelUpload(db,productId,reserved.path);
          return fail(attached.error);
        }
        await removeRetired(db,productId,attached.data);
      } catch {
        await cancelUpload(db,productId,reserved.path);
        throw new Error("Unable to confirm upload");
      }
      return await refreshed(db,productId,replaceId?"Image replaced.":"Image uploaded.");
    }
    if(!contentType.startsWith("application/json")) return respond({message:"Invalid image request."},415);
    let input:unknown;
    try {input=JSON.parse(new TextDecoder().decode(await boundedBody(request,8192)));}
    catch(error) {return respond({message:"Invalid image request."},error instanceof LargeRequest?413:400);}
    const command=parseImageCommand(input);
    if(!command) return respond({message:"Invalid image action."},400);
    if(command.action==="cleanup") {
      const result=await db.rpc("admin_retired_product_images",{p_product_id:productId});
      if(result.error) return fail(result.error);
      if(!Array.isArray(result.data)||result.data.length>50) throw new Error("Invalid cleanup response");
      for(const path of result.data) await removeRetired(db,productId,path);
      return await refreshed(db,productId,"Storage cleanup checked.");
    }
    const result=await db.rpc("admin_change_product_image",{p_product_id:productId,p_expected_version:command.version,
      p_image_id:command.imageId,p_action:command.action,p_alt:command.alt});
    if(result.error) return fail(result.error);
    await removeRetired(db,productId,result.data);
    return await refreshed(db,productId,command.action==="remove"?"Image removed.":command.action==="primary"?"Primary image updated.":"Gallery updated.");
  } catch {return respond({message:"We could not confirm the change. Refresh the gallery before trying again."},503);}
}
