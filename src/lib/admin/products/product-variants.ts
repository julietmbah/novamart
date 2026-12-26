import { parseNairaToKobo } from "./product-create";

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const token=/^[0-9a-f]{32}$/;
const keyPattern=/^[a-z][a-z0-9_]{0,29}$/;
const hex=/^#[a-f0-9]{6}$/i;
export const sizeSystems=["EU","UK","US","INT","BAG"] as const;
export const isInventoryId=(v:unknown):v is string=>typeof v==="string"&&uuid.test(v);
const str=(v:unknown):v is string=>typeof v==="string";
const num=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const int=(v:unknown):v is number=>num(v)&&v<=2147483647;
const positive=(v:unknown):v is number=>int(v)&&v>0;
const bool=(v:unknown):v is boolean=>typeof v==="boolean";
function object(v:unknown):Record<string,unknown> {
  if(!v||typeof v!=="object"||Array.isArray(v)) throw Error("Invalid inventory data");
  return v as Record<string,unknown>;
}
function exact(v:Record<string,unknown>,keys:string[]) {
  if(Object.keys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k))) throw Error("Invalid inventory fields");
}
function options(v:unknown,strict:boolean):Record<string,string> {
  const r=object(v), entries=Object.entries(r);
  if(!entries.length||(strict&&entries.length>6)||entries.some(([k,val])=>!str(val)||!val.trim()||
    (strict&&(!keyPattern.test(k)||val!==val.trim()||Array.from(val).length>80||val.includes("\0"))))) throw Error("Invalid product options");
  return Object.fromEntries(entries) as Record<string,string>;
}
export type Variant={id:string;sku:string;options:Record<string,string>;colourHex:string|null;sizeSystem:string|null;
  price:number;compareAtPrice:number|null;stock:number;active:boolean;identityLocked:boolean;held:number};
export type Inventory={id:string;name:string;sku:string;status:"draft"|"active"|"archived";hasVariants:boolean;
  price:number;compareAtPrice:number|null;stock:number;threshold:number;canConvert:boolean;version:string;baseHeld:number;variants:Variant[]};
export function parseInventory(data:unknown,id:string):Inventory {
  const r=object(data);
  exact(r,["id","name","sku","status","hasVariants","price","compareAtPrice","stock","threshold","canConvert","version","baseHeld","variants","variantHolds"]);
  if(r.id!==id||!isInventoryId(r.id)||!str(r.name)||!str(r.sku)||!(r.status==="draft"||r.status==="active"||r.status==="archived")||
    !bool(r.hasVariants)||!positive(r.price)||!(r.compareAtPrice===null||(positive(r.compareAtPrice)&&r.compareAtPrice>r.price))||
    !int(r.stock)||!int(r.threshold)||!bool(r.canConvert)||!str(r.version)||!token.test(r.version)||!num(r.baseHeld)||
    !Array.isArray(r.variants)||!Array.isArray(r.variantHolds)) throw Error("Invalid inventory response");
  const holds=new Map<string,number>();
  for(const value of r.variantHolds) {
    const h=object(value);exact(h,["id","held"]);
    if(!isInventoryId(h.id)||!num(h.held)||holds.has(h.id))throw Error("Invalid stock reservations");
    holds.set(h.id,h.held);
  }
  const variants:Variant[]=r.variants.map((value:unknown)=>{
    const v=object(value);exact(v,["id","sku","options","colourHex","sizeSystem","price","compareAtPrice","stock","active","identityLocked"]);
    if(!isInventoryId(v.id)||!holds.has(v.id)||!str(v.sku)||!positive(v.price)||
      !(v.compareAtPrice===null||(positive(v.compareAtPrice)&&v.compareAtPrice>v.price))||!int(v.stock)||!bool(v.active)||!bool(v.identityLocked)||
      !(v.colourHex===null||(str(v.colourHex)&&hex.test(v.colourHex)))||
      !(v.sizeSystem===null||(str(v.sizeSystem)&&sizeSystems.some(s=>s===v.sizeSystem))))throw Error("Invalid product option");
    const held=holds.get(v.id)!;holds.delete(v.id);
    return {id:v.id,sku:v.sku,options:options(v.options,false),colourHex:v.colourHex,sizeSystem:v.sizeSystem,
      price:v.price,compareAtPrice:v.compareAtPrice,stock:v.stock,active:v.active,identityLocked:v.identityLocked,held};
  });
  if(holds.size)throw Error("Invalid stock reservations");
  return {id:r.id,name:r.name,sku:r.sku,status:r.status,hasVariants:r.hasVariants,price:r.price,compareAtPrice:r.compareAtPrice,
    stock:r.stock,threshold:r.threshold,canConvert:r.canConvert,version:r.version,baseHeld:r.baseHeld,variants};
}
export const nairaInput=(n:number|null)=>n===null?"":(n/100).toFixed(2);
export const quantity=(v:unknown)=>str(v)&&/^\d{1,10}$/.test(v.trim())&&int(Number(v))?Number(v):null;
function priceFields(r:Record<string,unknown>) {
  const price=str(r.price)?parseNairaToKobo(r.price):null;
  const compare=str(r.compareAtPrice)&&r.compareAtPrice.trim()?parseNairaToKobo(r.compareAtPrice):null;
  const stock=quantity(r.stock);
  if(price===null||!str(r.compareAtPrice)||(r.compareAtPrice.trim()&&(compare===null||compare<=price)))
    throw Error("Enter a selling price and, optionally, a higher original price (up to two decimal places).");
  if(stock===null)throw Error("Enter stock as a non-negative whole number.");
  return {p_price:price,p_compare_at_price:compare,p_stock:stock};
}
export function parseInventoryCommand(data:unknown,id:string) {
  const r=object(data);
  if(!isInventoryId(id)||!str(r.version)||!token.test(r.version))throw Error("Reload this page and try again.");
  const base={p_product_id:id,p_expected_version:r.version};
  if(r.action==="pricing") {
    exact(r,["action","version","threshold","price","compareAtPrice","stock"]);
    const threshold=quantity(r.threshold);
    if(threshold===null)throw Error("Enter a non-negative whole number for the low-stock alert.");
    const fields=r.price===null&&r.compareAtPrice===null&&r.stock===null?{p_price:null,p_compare_at_price:null,p_stock:null}:priceFields(r);
    return {action:"pricing" as const,args:{...base,...fields,p_threshold:threshold}};
  }
  if(r.action!=="variant")throw Error("Invalid inventory request.");
  exact(r,["action","version","variantId","options","colourHex","sizeSystem","price","compareAtPrice","stock","active","convert"]);
  if(!(r.variantId===null||isInventoryId(r.variantId))||
    !bool(r.active)||!bool(r.convert)||!(r.colourHex===null||(str(r.colourHex)&&hex.test(r.colourHex)))||
    !(r.sizeSystem===null||sizeSystems.some(s=>s===r.sizeSystem)))throw Error("Check the colour and size system.");
  // The database independently checks option syntax for new/changed identities; preserve existing identity bytes.
  const opts=options(r.options,false);
  if(Object.keys(opts).length>6||Object.entries(opts).some(([k,v])=>!keyPattern.test(k)||v!==v.trim()||Array.from(v).length>80||v.includes("\0")))throw Error("Use up to six options with names such as colour or size, and values of up to 80 characters.");
  if((r.colourHex!==null&&!Object.hasOwn(opts,"colour"))||(r.sizeSystem!==null&&!Object.hasOwn(opts,"size")))throw Error("Add the corresponding colour or size option first.");
  return {action:"variant" as const,args:{...base,...priceFields(r),p_variant_id:r.variantId,p_sku:null,p_options:opts,
    p_colour_hex:r.colourHex,p_size_system:r.sizeSystem as string|null,p_active:r.active,p_convert:r.convert}};
}
export function inventoryFailure(error:{code?:string;message?:string}) {
  const messages:Record<string,string>={
    ADMIN_INVENTORY_DENIED:"You do not have permission to manage product pricing and options.",
    ADMIN_INVENTORY_MISSING:"This product or option could not be found.",
    ADMIN_INVENTORY_STALE:"The product or stock changed. Reload this page before saving.",
    ADMIN_INVENTORY_HELD:"Some units are reserved for checkout. Keep enough stock to cover them and do not disable this option yet.",
    ADMIN_INVENTORY_MODE:"This product uses a different pricing mode. Reload and try again.",
    ADMIN_INVENTORY_CONVERSION:"Only a new draft without order history can switch to product options. The first option must retain all existing stock.",
    ADMIN_VARIANT_IDENTITY_LOCKED:"This option has been published or used in an order. Add a new option instead of changing its identity.",
    ADMIN_VARIANT_LAST_ACTIVE:"Keep at least one option available for an active product.",
    ADMIN_VARIANT_LIMIT:"This product already has 200 options.",
    ADMIN_PRODUCT_DUPLICATE_SKU:"A product code conflict occurred. Try again.",
    ADMIN_SKU_AUTOMATIC:"A product code is generated automatically. Reload this page.",
    ADMIN_SKU_IMMUTABLE:"Existing product codes cannot be changed.",
    ADMIN_VARIANT_COLOUR_NAME:"Enter a colour name (for example Red) separately from the optional colour code.",
    ADMIN_VARIANT_DUPLICATE_OPTIONS:"An option with the same combination already exists.",
    ADMIN_VARIANT_DIMENSIONS:"Use the same option names and size system as the other active options.",
    ADMIN_INVENTORY_INVALID:"Check the values and try again.",
  };
  return {message:messages[error.message??""]??(error.code==="23505"?"An option or product code already exists.":"Unable to save the changes. Reload the page and try again."),
    status:error.code==="42501"?403:error.code==="P0002"?404:error.code==="40001"||error.code==="23505"?409:error.code==="22023"?400:503};
}
