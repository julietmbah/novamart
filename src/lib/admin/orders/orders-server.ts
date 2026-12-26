import "server-only";
import { createAdminClient } from "@/lib/supabase/server";
import type { AdminAccess } from "../auth/access";
import { canReadOrders,isAdminOrderId,orderListRpcArgs,parseAdminOrderList,parseAdminOrderDetail,type OrderListQuery,type AdminOrderList,type AdminOrderDetail } from "./orders";

type Failure={status:"denied"|"unavailable"};
export type OrdersResult={status:"ready";data:AdminOrderList}|Failure;
export type OrderDetailResult={status:"ready";data:AdminOrderDetail}|{status:"missing"}|Failure;

export async function loadAdminOrders(access:AdminAccess,query:OrderListQuery):Promise<OrdersResult>{
  if(!canReadOrders(access))return {status:"denied"};
  try{
    const client=await createAdminClient();
    const {data,error}=await client.rpc("admin_list_orders",orderListRpcArgs(query));
    if(error)return {status:error.code==="42501"?"denied":"unavailable"};
    return {status:"ready",data:parseAdminOrderList(data,query)};
  }catch{return {status:"unavailable"};}
}

export async function loadAdminOrderDetail(access:AdminAccess,id:string):Promise<OrderDetailResult>{
  if(!canReadOrders(access))return {status:"denied"};
  if(!isAdminOrderId(id))return {status:"missing"};
  try{
    const client=await createAdminClient();
    const {data,error}=await client.rpc("admin_get_order_detail",{p_order_id:id});
    if(error)return {status:error.code==="42501"?"denied":"unavailable"};
    if(data===null)return {status:"missing"};
    return {status:"ready",data:parseAdminOrderDetail(data,id)};
  }catch{return {status:"unavailable"};}
}
