import { readBoundedText, RequestBodyLimitError } from "@/lib/security/request-body";
import { getCustomerUser } from "@/lib/auth/customer-identity";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { orderNumberPattern, orderStatuses, orderPageSize } from "@/lib/checkout/orders/order-history";

const headers={"Cache-Control":"private, no-store, max-age=0",Vary:"Cookie"};
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
const schema=z.discriminatedUnion("action",[
  z.object({action:z.literal("list"),search:z.string().max(100),status:z.enum(["all",...orderStatuses]),page:z.number().int().min(1).max(10000)}).strict(),
  z.object({action:z.literal("detail"),orderNumber:z.string().regex(orderNumberPattern)}).strict(),
]);
export async function POST(request:Request){
  if(request.headers.get("origin")!==new URL(request.url).origin||request.headers.get("sec-fetch-site")==="cross-site"||!request.headers.get("content-type")?.startsWith("application/json"))
    return reply({message:"Please refresh the page and try again."},403);
  let input:unknown;
  try{input=JSON.parse(await readBoundedText(request,2000));}catch(error){return reply({message:"Check your order information and try again."},error instanceof RequestBodyLimitError?413:400);}
  const parsed=schema.safeParse(input);
  if(!parsed.success)return reply({message:"Check your search and try again."},400);
  try{
    const db=await createClient();
    const {data:auth,error:authError}=await getCustomerUser(db);
    if(authError||!auth.user?.email_confirmed_at)return reply({message:"Please sign in to view your orders."},401);
    const input=parsed.data;
    const {data,error}=input.action==="list"?
      await db.rpc("list_customer_orders",{p_search:input.search,p_status:input.status,p_page:input.page,p_page_size:orderPageSize}):
      await db.rpc("get_customer_order_detail",{p_reference:input.orderNumber});
    if(error){if(error.code==="42501")return reply({message:"Please sign in to view your orders."},401);throw error;}
    if(input.action==="detail"&&!data)return reply({message:"We couldn’t find that order in your account."},404);
    if(!data)throw Error("Missing order response");
    return reply({userId:auth.user.id,data});
  }catch{return reply({message:"We couldn’t load your orders. Please try again."},503);}
}
