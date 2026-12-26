import { getAdminAccess } from "@/lib/admin/auth/server";
import { createAdminClient } from "@/lib/supabase/server";
import { isAdminOrderId } from "@/lib/admin/orders/orders";
import { canManageOrders } from "@/lib/admin/orders/order-management";
import { fulfilmentFailure,parseShipmentCommand,shipmentRpcArgs,type ShipmentCommand } from "@/lib/admin/fulfilment/fulfilment";
import { fulfilmentReply as reply,validFulfilmentOrigin,readFulfilmentBody } from "@/lib/admin/fulfilment/fulfilment-http";

export async function POST(request:Request,{params}:{params:Promise<{orderId:string}>}){
  if(!validFulfilmentOrigin(request))return reply({message:"Please refresh this page and try again."},403);
  try{
    const access=await getAdminAccess();
    if(access.status==="anonymous")return reply({message:"Sign in again to continue."},401);
    if(access.status!=="allowed"||!canManageOrders(access.access))return reply({message:"You do not have permission to edit delivery details."},403);
    const {orderId}=await params;
    if(!isAdminOrderId(orderId))return reply({message:"Order not found."},404);
    let command:ShipmentCommand;
    try{command=parseShipmentCommand(await readFulfilmentBody(request));}catch{return reply({message:"Check the delivery provider and estimated date, then try again."},400);}
    const db=await createAdminClient();
    const {data,error}=await db.rpc("admin_save_order_fulfilment",shipmentRpcArgs(orderId,command));
    if(error){const failure=fulfilmentFailure(error);return reply({message:failure.message},failure.status);}
    if(data!==true)throw Error("Unexpected save result");
    return reply({saved:true});
  }catch{return reply({message:"We couldn’t check whether the delivery details were saved. Refresh the order before trying again."},503);}
}
