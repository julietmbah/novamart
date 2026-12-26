import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import type { AdminAccess } from "../auth/access";
import { canReadOrders, isAdminOrderId } from "./orders";
import { parseOrderManagement, type OrderManagement } from "./order-management";

type Result={status:"ready";data:OrderManagement}|{status:"denied"|"missing"|"unavailable"};
export async function loadOrderManagement(access:AdminAccess,id:string):Promise<Result>{
  if(!canReadOrders(access))return {status:"denied"};
  if(!isAdminOrderId(id))return {status:"missing"};
  try {
    const db=await createAdminClient();
    const {data,error}=await db.rpc("admin_get_order_management",{p_order_id:id});
    if(error)return {status:error.code==="42501"?"denied":"unavailable"};
    if(data===null)return {status:"missing"};
    return {status:"ready",data:parseOrderManagement(data,id,access)};
  } catch {return {status:"unavailable"};}
}
