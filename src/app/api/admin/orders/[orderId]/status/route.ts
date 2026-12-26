import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/admin/auth/server";
import { createAdminClient } from "@/lib/supabase/server";
import { isAdminOrderId } from "@/lib/admin/orders/orders";
import { canManageOrders, parseStatusCommand, statusRpcArgs, statusFailure, type StatusCommand } from "@/lib/admin/orders/order-management";

const respond=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store",Vary:"Cookie"}});
async function readJson(request:Request):Promise<unknown>{
  const limit=2048,length=request.headers.get("content-length");
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit))throw Error("Invalid request size");
  if(!request.body)throw Error("Missing request");
  const reader=request.body.getReader(),decoder=new TextDecoder();
  let bytes=0,body="";
  try{
    while(true){
      const {done,value}=await reader.read();if(done)break;
      bytes+=value.byteLength;
      if(bytes>limit){await reader.cancel();throw Error("Invalid request size");}
      body+=decoder.decode(value,{stream:true});
    }
    return JSON.parse(body+decoder.decode()) as unknown;
  }finally{reader.releaseLock();}
}

export async function POST(request:Request,{params}:{params:Promise<{orderId:string}>}){
  if(request.headers.get("origin")!==new URL(request.url).origin||request.headers.get("sec-fetch-site")==="cross-site")
    return respond({message:"Please refresh this page and try again."},403);
  try {
    const access=await getAdminAccess();
    if(access.status==="anonymous")return respond({message:"Sign in again to continue."},401);
    if(access.status!=="allowed"||!canManageOrders(access.access))return respond({message:"You do not have permission to change order status."},403);
    const {orderId}=await params;
    if(!isAdminOrderId(orderId))return respond({message:"Order not found."},404);
    if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")
      return respond({message:"Please refresh the order and try again."},400);
    let command:StatusCommand;
    try {command=parseStatusCommand(await readJson(request));} catch {return respond({message:"Choose an available status and, if cancelling, select a reason."},400);}
    const db=await createAdminClient();
    const {data,error}=await db.rpc("admin_change_order_status",statusRpcArgs(orderId,command));
    if(error){const failure=statusFailure(error);return respond({message:failure.message},failure.status);}
    if(data!==true)throw Error("Unexpected status result");
    // Existing detail/list, dashboard and customer history reads are request-time.
    return respond({saved:true});
  } catch {return respond({message:"We couldn’t check whether the status was saved. Refresh the order before trying again."},503);}
}
