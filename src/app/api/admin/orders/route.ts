import { NextResponse } from "next/server";
import { getAdminAccess } from "@/lib/admin/auth/server";
import { canReadOrders,parseOrderListQuery,type OrderListQuery } from "@/lib/admin/orders/orders";
import { loadAdminOrders } from "@/lib/admin/orders/orders-server";

const respond=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store",Vary:"Cookie"}});

async function readJson(request:Request):Promise<unknown>{
  const limit=4096,length=request.headers.get("content-length");
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit))throw Error("Invalid request size");
  if(!request.body)throw Error("Missing body");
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

// POST prevents customer-name/email searches being placed in URLs or referrers.
// This endpoint is read-only and never accepts an arbitrary owner or SQL field.
export async function POST(request:Request){
  if(request.headers.get("origin")!==new URL(request.url).origin||request.headers.get("sec-fetch-site")==="cross-site")
    return respond({message:"Invalid request origin."},403);
  try{
    const access=await getAdminAccess();
    if(access.status==="anonymous")return respond({message:"Sign in again to view orders."},401);
    if(access.status!=="allowed"||!canReadOrders(access.access))return respond({message:"You do not have permission to view orders."},403);
    if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return respond({message:"Invalid request format."},400);
    let query:OrderListQuery;
    try{query=parseOrderListQuery(await readJson(request));}catch{return respond({message:"Invalid order filters."},400);}
    const result=await loadAdminOrders(access.access,query);
    if(result.status==="denied")return respond({message:"You do not have permission to view orders."},403);
    if(result.status!=="ready")return respond({message:"Unable to load orders. Try again."},503);
    return respond(result.data);
  }catch{return respond({message:"Unable to load orders. Try again."},503);}
}
