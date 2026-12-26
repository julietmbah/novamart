import { readBoundedText, RequestBodyLimitError } from "@/lib/security/request-body";
import { getCustomerUser } from "@/lib/auth/customer-identity";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { parsePaymentHistory,parsePaymentHistoryQuery,paymentHistoryPageSize } from "@/lib/checkout/payments/payment-history";
const headers={"Cache-Control":"private, no-store, max-age=0",Vary:"Cookie"};
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});

export async function POST(request:Request){
  if(request.headers.get("origin")!==new URL(request.url).origin||request.headers.get("sec-fetch-site")==="cross-site"||
    !request.headers.get("content-type")?.startsWith("application/json"))
    return reply({message:"Please refresh the page and try again."},403);
  let raw:unknown;
  try{raw=JSON.parse(await readBoundedText(request,2000));}
  catch(error){return reply({message:"Check your payment search and try again."},error instanceof RequestBodyLimitError?413:400);}
  const input=parsePaymentHistoryQuery(raw);
  if(!input)return reply({message:"Check your payment search and try again."},400);
  try{
    const db=await createClient();
    const {data:auth,error:authError}=await getCustomerUser(db);
    if(authError||!auth.user?.email_confirmed_at)return reply({message:"Please sign in to view your payments."},401);
    const {data,error}=await db.rpc("list_customer_test_payments",{p_search:input.search,p_status:input.status,p_page:input.page,p_page_size:paymentHistoryPageSize});
    if(error){if(error.code==="42501")return reply({message:"Please sign in to view your payments."},401);throw error;}
    const parsed=parsePaymentHistory(data);
    if(!parsed)throw Error("Invalid payment history response");
    return reply({userId:auth.user.id,data:parsed});
  }catch{return reply({message:"We couldn’t load your payment history. Please try again."},503);}
}
