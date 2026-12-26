import { parseManagedImagePath, productImagePrefix } from "../../catalogue/image-source";
import type { ProductStatus } from "./products";

const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const versionPattern=/^[a-f0-9]{32}$/;
export const isImageId=(value:unknown):value is string=>typeof value==="string"&&value.length===36&&uuidPattern.test(value);
export const isGalleryVersion=(value:unknown):value is string=>typeof value==="string"&&value.length===32&&versionPattern.test(value);
export const imageActions=["primary","up","down","remove","alt"] as const;
export type ImageAction=typeof imageActions[number];
export type ImageCommand={action:ImageAction;imageId:string;version:string;alt:string|null}|{action:"cleanup"};
export type ProductPhoto={id:string;url:string;alt:string;primary:boolean;sortOrder:number};
export type ProductImageGallery={id:string;name:string;status:ProductStatus;version:string;images:ProductPhoto[];cleanupCount:number};
function invalid():never {throw new Error("Invalid product image response");}
function record(value:unknown,keys:readonly string[]):Record<string,unknown> {
  if (!value||typeof value!=="object"||Array.isArray(value)) return invalid();
  const row=value as Record<string,unknown>;
  if (Object.keys(row).length!==keys.length||!keys.every(key=>Object.hasOwn(row,key))) return invalid();
  return row;
}
function count(value:unknown):number {
  if (typeof value!=="number"||!Number.isSafeInteger(value)||value<0) return invalid();
  return value;
}
function text(value:unknown):string {
  if (typeof value!=="string"||!value.trim()||value.includes("\u0000")) return invalid();
  return value;
}
export function parseProductImageGallery(value:unknown,productId:string):ProductImageGallery {
  const row=record(value,["id","name","status","version","images","cleanupCount"]);
  if (row.id!==productId||!isImageId(row.id)||!isGalleryVersion(row.version)||
    (row.status!=="draft"&&row.status!=="active"&&row.status!=="archived")||!Array.isArray(row.images)) return invalid();
  const images=row.images.map(value=>{
    const entry=record(value,["id","url","alt","primary","sortOrder"]);
    const url=text(entry.url);
    if (!isImageId(entry.id)||typeof entry.primary!=="boolean"||
      (url.startsWith(productImagePrefix)&&!parseManagedImagePath(url.slice(productImagePrefix.length),productId))) return invalid();
    return {id:entry.id,url,alt:text(entry.alt),primary:entry.primary,sortOrder:count(entry.sortOrder)};
  });
  if (new Set(images.map(i=>i.id)).size!==images.length||new Set(images.map(i=>i.sortOrder)).size!==images.length||
    images.filter(i=>i.primary).length>1||images.some((i,index)=>i.primary&&index!==0)||
    images.some((i,index)=>index>0&&!images[index-1].primary&&images[index-1].sortOrder>=i.sortOrder)) return invalid();
  return {id:row.id,name:text(row.name),status:row.status,version:row.version,images,cleanupCount:count(row.cleanupCount)};
}
export function validAlt(value:unknown):value is string {
  return typeof value==="string"&&Boolean(value.trim())&&Array.from(value.trim()).length<=200&&!value.includes("\u0000");
}
export function parseImageCommand(value:unknown):ImageCommand|null {
  if (!value||typeof value!=="object"||Array.isArray(value)) return null;
  const row=value as Record<string,unknown>;
  if (row.action==="cleanup" && Object.keys(row).length===1) return {action:"cleanup"};
  if (Object.keys(row).length!==4||!["action","imageId","version","alt"].every(key=>Object.hasOwn(row,key))||
    !imageActions.some(action=>action===row.action)||!isImageId(row.imageId)||!isGalleryVersion(row.version)) return null;
  if (row.action==="alt"? !validAlt(row.alt):row.alt!==null) return null;
  return {action:row.action as ImageAction,imageId:row.imageId,version:row.version,alt:typeof row.alt==="string"?row.alt.trim():null};
}
export function imageMutationFailure(error:{code?:string;message?:string}):{status:number;message:string} {
  if (error.code==="42501") return {status:403,message:"You do not have permission to manage product images."};
  if (error.code==="P0002") return {status:404,message:"This product or image is no longer available. Refresh the page."};
  if (error.message==="ADMIN_IMAGE_CONFLICT") return {status:409,message:"The gallery changed while you were editing. Refresh it before trying again."};
  if (error.message==="ADMIN_IMAGE_UPLOAD_BUSY") return {status:409,message:"Other uploads are still pending. Wait a few minutes and try again."};
  if (error.message==="ADMIN_IMAGE_LIMIT") return {status:400,message:"A product can have up to 8 images. Remove or replace an image first."};
  if (error.code==="22023") return {status:400,message:"Check your image details and try again."};
  return {status:503,message:"We could not confirm the change. Refresh the gallery before trying again."};
}
