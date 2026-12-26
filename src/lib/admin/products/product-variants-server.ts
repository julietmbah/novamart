import "server-only";
import { createAdminClient as createClient } from "@/lib/supabase/server";
import { can,type AdminAccess } from "../auth/access";
import { parseInventory,type Inventory } from "./product-variants";
export async function loadInventory(access:AdminAccess,id:string):Promise<{status:"ready";inventory:Inventory}|{status:"missing"|"error"}>{
  if(!can(access,"dashboard.read")||!can(access,"products.manage"))return {status:"error"};
  try{
    const db=await createClient();
    const {data,error}=await db.rpc("admin_get_product_inventory",{p_product_id:id});
    if(error)return {status:"error"};
    if(data===null)return {status:"missing"};
    return {status:"ready",inventory:parseInventory(data,id)};
  }catch{return {status:"error"};}
}
