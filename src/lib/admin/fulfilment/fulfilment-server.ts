import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import type { AdminAccess } from "../auth/access";
import { canReadOrders,isAdminOrderId } from "../orders/orders";
import { fulfilmentRpcArgs,parseFulfilmentList,parseOrderFulfilment,type FulfilmentQuery,type FulfilmentList,type OrderFulfilment } from "./fulfilment";

export async function loadOrderFulfilment(access:AdminAccess,id:string):Promise<{status:"ready";data:OrderFulfilment}|{status:"denied"|"missing"|"unavailable"}>{
  if(!canReadOrders(access))return {status:"denied"};
  if(!isAdminOrderId(id))return {status:"missing"};
  try{
    const db=await createAdminClient();
    const {data,error}=await db.rpc("admin_get_order_fulfilment",{p_order_id:id});
    if(error)return {status:error.code==="42501"?"denied":"unavailable"};
    if(data===null)return {status:"missing"};
    return {status:"ready",data:parseOrderFulfilment(data,id,access)};
  }catch{return {status:"unavailable"};}
}
export async function loadFulfilmentList(access:AdminAccess,query:FulfilmentQuery):Promise<{status:"ready";data:FulfilmentList}|{status:"denied"|"unavailable"}>{
  if(!canReadOrders(access))return {status:"denied"};
  try{
    const db=await createAdminClient();
    const {data,error}=await db.rpc("admin_list_order_fulfilment",fulfilmentRpcArgs(query));
    if(error)return {status:error.code==="42501"?"denied":"unavailable"};
    return {status:"ready",data:parseFulfilmentList(data,query)};
  }catch{return {status:"unavailable"};}
}
