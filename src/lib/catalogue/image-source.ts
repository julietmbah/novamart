/** Shared, deliberately narrow allowlist. Uploaded photos use a same-origin route,
 * never user-provided hosts or raw public Storage URLs. */
export const productImageBucket = "novamart-product-images";
export const productImagePrefix = "/api/catalogue/images/";
export const maxImageBytes = 3 * 1024 * 1024;
export const maxProductImages = 8;
const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const pathPattern = new RegExp("^("+uuid+")/("+uuid+")\\.(jpg|png|webp)$");
export const imageFormats = {"image/jpeg":"jpg","image/png":"png","image/webp":"webp"} as const;
export type ImageMime = keyof typeof imageFormats;

export function parseManagedImagePath(value: unknown, productId?:string): {path:string; mime:ImageMime} | null {
  if (typeof value !== "string") return null;
  const match = pathPattern.exec(value);
  if (!match || match[0]!==value || (productId !== undefined && match[1] !== productId)) return null;
  return {path:value,mime:match[3] === "jpg" ? "image/jpeg" : match[3] === "png" ? "image/png" : "image/webp"};
}
export function isCatalogueImageSource(value:unknown): value is string {
  if (typeof value !== "string") return false;
  if (value.startsWith(productImagePrefix)) return parseManagedImagePath(value.slice(productImagePrefix.length)) !== null;
  try {
    const url=new URL(value);
    return url.protocol==="https:" && url.hostname==="cdn.dummyjson.com" && !url.port && !url.username && !url.password &&
      url.pathname.startsWith("/product-images/");
  } catch { return false; }
}
export function imageFileError(file:{size:number;type:string}):string|null {
  if (!Number.isSafeInteger(file.size) || file.size<1 || file.size>maxImageBytes) return "Choose an image no larger than 3 MB.";
  if (!Object.hasOwn(imageFormats,file.type)) return "Choose a JPG, PNG or WebP image.";
  return null;
}
/** Basic file-signature validation, not a complete decoder or malware scan. */
export function matchesImageSignature(bytes:Uint8Array,mime:ImageMime):boolean {
  if (bytes.length<12 || bytes.length>maxImageBytes) return false;
  if (mime==="image/jpeg") return bytes[0]===0xff && bytes[1]===0xd8 && bytes[2]===0xff;
  if (mime==="image/png") return [137,80,78,71,13,10,26,10].every((value,index)=>bytes[index]===value);
  return [82,73,70,70].every((value,index)=>bytes[index]===value) && [87,69,66,80].every((value,index)=>bytes[index+8]===value);
}
