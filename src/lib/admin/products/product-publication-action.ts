"use server";
import { revalidatePath } from "next/cache";
import { createAdminClient as createClient } from "@/lib/supabase/server";
import { getAdminAccess } from "../auth/server";
import { can } from "../auth/access";
import { parsePublication,parsePublicationCommand,publicationFailure,type PublicationResult } from "./product-publication";

export async function changeProductStatus(form:FormData):Promise<PublicationResult>{
  try{
    const access=await getAdminAccess();
    if(access.status==="anonymous")return {ok:false,message:"Your session has expired. Sign in again."};
    if(access.status!=="allowed"||!can(access.access,"dashboard.read")||!can(access.access,"products.manage"))return {ok:false,message:"You do not have permission to change product visibility."};
    let args:ReturnType<typeof parsePublicationCommand>;
    try{args=parsePublicationCommand(form);}
    catch{return {ok:false,message:"Invalid request. Reload the page and try again.",reload:true};}
    const db=await createClient();
    const result=await db.rpc("admin_change_product_status",args);
    if(result.error)return publicationFailure(result.error);
    // Revalidate even if the returned projection subsequently fails validation:
    // the database may have already committed the status change.
    revalidatePath("/admin");
    revalidatePath("/admin/products");
    revalidatePath("/admin/products/"+args.p_product_id+"/publication");
    revalidatePath("/admin/products/"+args.p_product_id+"/edit");
    revalidatePath("/admin/products/"+args.p_product_id+"/images");
    revalidatePath("/admin/products/"+args.p_product_id+"/variants");
    revalidatePath("/products/[slug]","page");
    revalidatePath("/products");
    revalidatePath("/wishlist");
    revalidatePath("/");
    const product=parsePublication(result.data,args.p_product_id);
    const target=args.p_action==="publish"?"active":args.p_action==="archive"?"archived":"draft";
    if(product.status!==target)throw Error("Unexpected status");
    return {ok:true,product};
  }catch{return {ok:false,reload:true,message:"We could not confirm the change. Reload to check the current product status before trying again."};}
}
