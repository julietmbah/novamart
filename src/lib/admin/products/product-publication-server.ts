import "server-only";
import { createAdminClient as createClient } from "@/lib/supabase/server";
import { can,type AdminAccess } from "../auth/access";
import { parsePublication,type Publication } from "./product-publication";
export async function loadPublication(access:AdminAccess,id:string):Promise<{status:"ready";product:Publication}|{status:"missing"|"error"}>{
  if(!can(access,"dashboard.read")||!can(access,"products.manage"))return {status:"error"};
  try{
    const db=await createClient();
    const {data,error}=await db.rpc("admin_get_product_publication",{p_product_id:id});
    if(error)return {status:"error"};
    if(data===null)return {status:"missing"};
    return {status:"ready",product:parsePublication(data,id)};
  }catch{return {status:"error"};}
}
