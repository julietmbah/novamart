import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient as createClient } from "@/lib/supabase/server";
import { getAdminAccess } from "@/lib/admin/auth/server";
import { can } from "@/lib/admin/auth/access";
import { isInventoryId,parseInventoryCommand,parseInventory,inventoryFailure } from "@/lib/admin/products/product-variants";
const respond=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store",Vary:"Cookie"}});
async function readJson(request:Request){
  const limit=16384, length=request.headers.get("content-length");
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit))throw Error("Request is too large.");
  if(!request.body)throw Error("Missing request.");
  const reader=request.body.getReader(),decoder=new TextDecoder();
  let total=0,body="";
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.byteLength;
      if(total>limit){await reader.cancel();throw Error("Request is too large.");}
      body+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(body+decoder.decode()) as unknown;
  }finally{reader.releaseLock();}
}
export async function POST(request:Request,{params}:{params:Promise<{productId:string}>}){
  if(request.headers.get("origin")!==new URL(request.url).origin||request.headers.get("sec-fetch-site")==="cross-site")
    return respond({message:"Invalid request origin."},403);
  const {productId}=await params;
  if(!isInventoryId(productId))return respond({message:"Product not found."},404);
  try{
    const access=await getAdminAccess();
    if(access.status==="anonymous")return respond({message:"Sign in again to continue."},401);
    if(access.status!=="allowed"||!can(access.access,"products.manage"))return respond({message:"You do not have permission to change pricing or options."},403);
    if(!request.headers.get("content-type")?.startsWith("application/json"))return respond({message:"Invalid request format."},400);
    let command:ReturnType<typeof parseInventoryCommand>;
    try{command=parseInventoryCommand(await readJson(request),productId);}
    catch(error){return respond({message:error instanceof SyntaxError?"Invalid request.":error instanceof Error?error.message:"Check your entries."},400);}
    const db=await createClient();
    const result=command.action==="pricing"?await db.rpc("admin_save_product_pricing",command.args):await db.rpc("admin_save_product_variant",command.args);
    if(result.error){const failure=inventoryFailure(result.error);return respond({message:failure.message},failure.status);}
    if(result.data!==true)throw Error("Unexpected save response");
    revalidatePath("/admin/products");revalidatePath("/admin");revalidatePath("/admin/products/[productId]/variants","page");
    revalidatePath("/products/[slug]","page");revalidatePath("/products");revalidatePath("/");
    const {data,error}=await db.rpc("admin_get_product_inventory",{p_product_id:productId});
    if(error)return respond({message:"Changes were saved, but the list could not reload. Reload this page."},503);
    parseInventory(data,productId);
    return respond({inventory:data,message:"Changes saved successfully."});
  }catch{return respond({message:"Unable to complete the request. Reload this page to check the latest values before trying again."},503);}
}
