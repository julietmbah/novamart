import type { ProductStatus } from "./products";
export const publicationActions = ["publish","unpublish","archive","restore"] as const;
export type PublicationAction = typeof publicationActions[number];
export const publicationChecks = ["details","category","image","pricing"] as const;
export type PublicationCheck = typeof publicationChecks[number];
export const publicationPricingIssues = ["invalid_product_price","no_enabled_variants","invalid_variant_values","incompatible_variant_attributes","duplicate_variant_options","unexpected_variants"] as const;
export type PublicationPricingIssue = typeof publicationPricingIssues[number];
export const publicationPricingIssueMessages:Record<PublicationPricingIssue,string>={
  invalid_product_price:"Set a valid selling price in NGN.",
  no_enabled_variants:"Enable at least one variant.",
  invalid_variant_values:"Check enabled variants for invalid prices or blank attribute values.",
  incompatible_variant_attributes:"Enabled variants must share the same attributes and size system.",
  duplicate_variant_options:"Enabled variants have duplicate attribute combinations. Disable or correct the duplicate.",
  unexpected_variants:"This simple product has inconsistent variant records. Ask an administrator to review its stock mode.",
};
export type Publication = {
  id:string; name:string; sku:string; slug:string; status:ProductStatus; version:string;
  checks:Record<PublicationCheck,boolean>; pricingIssues?:PublicationPricingIssue[]; available:number; held:number; hasVariants:boolean; activeVariants:number;
};
export type PublicationArgs = {p_product_id:string; p_expected_version:string; p_action:PublicationAction};
export type PublicationResult = {ok:true; product:Publication} | {ok:false; message:string; reload?:boolean};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const version=/^[a-f0-9]{32}$/;
export const isPublicationId=(value:unknown):value is string=>typeof value==="string"&&uuid.test(value);
function isAction(value:unknown):value is PublicationAction {
  return publicationActions.some(action=>action===value);
}
function isStatus(value:unknown):value is ProductStatus {
  return value==="draft"||value==="active"||value==="archived";
}
function exact(value:unknown,keys:readonly string[]):Record<string,unknown> {
  if (!value||typeof value!=="object"||Array.isArray(value)
      ||Object.keys(value).length!==keys.length||!keys.every(key=>Object.hasOwn(value,key))) throw Error("Invalid publication response");
  return value as Record<string,unknown>;
}
function count(value:unknown):number {
  if(typeof value!=="number"||!Number.isSafeInteger(value)||value<0)throw Error("Invalid publication count");
  return value;
}
export function parsePublication(value:unknown,id:string):Publication {
  const hasIssues=Boolean(value&&typeof value==="object"&&Object.hasOwn(value,"pricingIssues"));
  const keys=["id","name","sku","slug","status","version","checks","available","held","hasVariants","activeVariants"];
  // Permit the previous exact response while the additive migration is pending.
  const row=exact(value,hasIssues?[...keys,"pricingIssues"]:keys);
  if(!isPublicationId(row.id)||row.id!==id.toLowerCase()||!isStatus(row.status)
    ||typeof row.name!=="string"||!row.name.trim()||row.name.includes("\u0000")
    ||typeof row.sku!=="string"||!row.sku.trim()||row.sku.includes("\u0000")
    ||typeof row.slug!=="string"||!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(row.slug)
    ||typeof row.version!=="string"||!version.test(row.version)||typeof row.hasVariants!=="boolean")throw Error("Invalid publication response");
  const checks=exact(row.checks,publicationChecks);
  if(typeof checks.details!=="boolean"||typeof checks.category!=="boolean"||typeof checks.image!=="boolean"||typeof checks.pricing!=="boolean")throw Error("Invalid publication checks");
  let pricingIssues:PublicationPricingIssue[]|undefined;
  if(hasIssues){
    const items=row.pricingIssues;
    if(!Array.isArray(items)||items.length>publicationPricingIssues.length
      ||!items.every((item):item is PublicationPricingIssue=>publicationPricingIssues.some(issue=>issue===item))
      ||new Set(items).size!==items.length||checks.pricing!==(items.length===0))throw Error("Invalid publication pricing issues");
    pricingIssues=items;
  }
  return {id:row.id,name:row.name,sku:row.sku,slug:row.slug,status:row.status,version:row.version,
    ...(pricingIssues!==undefined?{pricingIssues}:{}),
    checks:{details:checks.details,category:checks.category,image:checks.image,pricing:checks.pricing},
    available:count(row.available),held:count(row.held),hasVariants:row.hasVariants,activeVariants:count(row.activeVariants)};
}
export function parsePublicationCommand(form:Pick<FormData,"get">):PublicationArgs {
  const id=form.get("productId"), token=form.get("version"), action=form.get("action");
  if(!isPublicationId(id)||typeof token!=="string"||!version.test(token)||!isAction(action))throw Error("Invalid publication request");
  return {p_product_id:id.toLowerCase(),p_expected_version:token,p_action:action};
}
export function nextProductStatus(status:ProductStatus,action:PublicationAction):ProductStatus|null {
  if(action==="publish"&&status==="draft")return "active";
  if(action==="unpublish"&&status==="active")return "draft";
  if(action==="archive"&&(status==="active"||status==="draft"))return "archived";
  if(action==="restore"&&status==="archived")return "draft";
  return null;
}
export function publicationBlock(product:Publication,action:PublicationAction):string|null {
  if(!nextProductStatus(product.status,action))return "This action is not available for the current status.";
  if(action==="publish"&&!publicationChecks.every(check=>product.checks[check]))return "Complete the readiness checklist before publishing.";
  if((action==="archive"||action==="unpublish")&&product.held>0)return "Wait for the current checkout reservations to finish or expire, then reload this page.";
  return null;
}
export function publicationFailure(error:{code?:string;message?:string}):PublicationResult {
  if(error.code==="42501")return {ok:false,message:"You do not have permission to change product visibility."};
  if(error.message==="ADMIN_PUBLICATION_NOT_READY")return {ok:false,reload:true,message:"The product no longer meets the publishing checklist. Reload and review the missing requirements."};
  if(error.message==="ADMIN_PUBLICATION_HELD")return {ok:false,reload:true,message:"Units are currently reserved for checkout. Wait for the reservations to finish or expire, then reload."};
  if(error.code==="40001"||error.message==="ADMIN_PUBLICATION_TRANSITION")return {ok:false,reload:true,message:"The product has changed since you opened this page. Reload to review the latest information."};
  if(error.code==="P0002")return {ok:false,reload:true,message:"This product is no longer available. Return to the product list."};
  return {ok:false,reload:true,message:"We could not confirm the change. Reload to check the current product status before trying again."};
}
