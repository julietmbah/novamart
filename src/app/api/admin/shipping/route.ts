import { getAdminAccess } from "@/lib/admin/auth/server";
import { canReadOrders } from "@/lib/admin/orders/orders";
import { parseFulfilmentQuery,type FulfilmentQuery } from "@/lib/admin/fulfilment/fulfilment";
import { loadFulfilmentList } from "@/lib/admin/fulfilment/fulfilment-server";
import { fulfilmentReply as reply,validFulfilmentOrigin,readFulfilmentBody } from "@/lib/admin/fulfilment/fulfilment-http";

export async function POST(request:Request){
  if(!validFulfilmentOrigin(request))return reply({message:"Invalid request origin."},403);
  try{
    const access=await getAdminAccess();
    if(access.status==="anonymous")return reply({message:"Sign in again to view shipments."},401);
    if(access.status!=="allowed"||!canReadOrders(access.access))return reply({message:"You do not have permission to view shipments."},403);
    let query:FulfilmentQuery;
    try{query=parseFulfilmentQuery(await readFulfilmentBody(request));}catch{return reply({message:"Invalid shipping filters."},400);}
    const result=await loadFulfilmentList(access.access,query);
    if(result.status==="denied")return reply({message:"You do not have permission to view shipments."},403);
    if(result.status!=="ready")return reply({message:"Unable to load shipments."},503);
    return reply(result.data);
  }catch{return reply({message:"Unable to load shipments."},503);}
}
