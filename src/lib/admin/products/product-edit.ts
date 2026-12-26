import { productInfoFields, validateProductInfo, productDraftFailure,
  type ProductInfoFields, type ProductInfoRpcArgs, type ProductDraftErrors } from "./product-create";
import type { ProductStatus } from "./products";

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const versionPattern = /^[0-9a-f]{32}$/;
const slugPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export function isProductId(value: unknown): value is string {
  return typeof value === "string" && uuidPattern.test(value);
}
function isStatus(value: unknown): value is ProductStatus {
  return value === "active" || value === "draft" || value === "archived";
}
function exactObject(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid product edit response");
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || !keys.every(key => Object.hasOwn(row, key))) throw new Error("Invalid product edit response");
  return row;
}
function string(value: unknown): string {
  if (typeof value !== "string" || value.includes("\u0000")) throw new Error("Invalid product edit response");
  return value;
}
function nullable(value: unknown): string { return value === null ? "" : string(value); }
function uuid(value: unknown): string {
  if (!isProductId(value)) throw new Error("Invalid product edit response");
  return value;
}
export type EditableProduct = {
  id: string; status: ProductStatus; version: string; fields: ProductInfoFields;
};
export function parseEditableProduct(value: unknown, requestedId: string): EditableProduct {
  const row = exactObject(value, ["id","status","version","name","sku","slug","category","subcategory","brand","shortDescription","description"]);
  const id = uuid(row.id);
  if (id !== requestedId.toLowerCase() || !isStatus(row.status) || typeof row.version !== "string" || !versionPattern.test(row.version)) {
    throw new Error("Invalid product edit response");
  }
  const fields: ProductInfoFields = {name:string(row.name), sku:string(row.sku), slug:string(row.slug),
    category:uuid(row.category), subcategory:row.subcategory === null ? "" : uuid(row.subcategory),
    brand:nullable(row.brand), shortDescription:nullable(row.shortDescription), description:string(row.description)};
  // Permit legacy text to load so an administrator can correct it on save.
  if (!slugPattern.test(fields.slug) || !fields.name.trim() || !fields.sku.trim()) throw new Error("Invalid product edit response");
  return {id,status:row.status,version:row.version,fields};
}
export type EditProductArgs = ProductInfoRpcArgs & {p_product_id: string; p_expected_version: string};
export type EditedProduct = {id: string; name: string; sku: string; slug: string; status: ProductStatus};
export type ProductEditState =
  | {status:"idle"}
  | {status:"error"; message:string; errors:ProductDraftErrors; conflict?:boolean}
  | {status:"success"; product:EditedProduct};
export const initialProductEditState: ProductEditState = {status:"idle"};

export function validateProductEdit(form: Pick<FormData,"get">):
  {ok:true; args:EditProductArgs} | {ok:false; errors:ProductDraftErrors; message:string} {
  const target = form.get("productId"), version = form.get("version");
  if (!isProductId(target) || typeof version !== "string" || !versionPattern.test(version)) {
    return {ok:false, errors:{}, message:"This product form is no longer valid. Return to the product list and reopen it."};
  }
  const fields = {} as ProductInfoFields;
  for (const field of productInfoFields) {
    const value = field === "sku" ? null : form.get(field);
    if (value !== null && typeof value !== "string") return {ok:false, errors:{}, message:"Check your product details and try again."};
    fields[field] = value ?? "";
  }
  const validation = validateProductInfo(fields);
  if (!validation.ok) return {...validation, message:"Check the highlighted fields and try again."};
  return {ok:true,args:{...validation.args,p_product_id:target.toLowerCase(),p_expected_version:version}};
}
export function parseEditedProduct(value:unknown,args:EditProductArgs):EditedProduct {
  const row = exactObject(value,["id","name","sku","slug","status"]);
  if (uuid(row.id) !== args.p_product_id || row.name !== args.p_name || typeof row.sku !== "string" || !row.sku.trim() ||
    row.slug !== args.p_slug || !isStatus(row.status)) throw new Error("Invalid product edit response");
  return {id:args.p_product_id,name:args.p_name,sku:row.sku,slug:args.p_slug,status:row.status};
}
export function productEditFailure(error:{code?:string;message?:string}):ProductEditState {
  if (error.code === "P0001" && error.message === "ADMIN_PRODUCT_EDIT_CONFLICT") return {status:"error",conflict:true,errors:{},
    message:"This product was changed after you opened it. Return to the list and reopen it to review the latest details before saving."};
  if (error.code === "P0002" && error.message === "ADMIN_PRODUCT_NOT_FOUND") return {status:"error",conflict:true,errors:{},
    message:"This product is no longer available. Return to the product list."};
  if (error.code === "42501") return {status:"error",errors:{},message:"You do not have permission to edit products."};
  const result = productDraftFailure(error);
  return result.status === "error" ? result : {status:"error",errors:{},message:"We could not save the changes."};
}
