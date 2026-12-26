import { readBoundedText, RequestBodyLimitError } from "@/lib/security/request-body";
import { getCustomerUser } from "@/lib/auth/customer-identity";
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { shoppingActionSchema, shoppingStateSchema } from "@/lib/shopping/types";
const headers = {"Cache-Control":"private, no-store, max-age=0",Vary:"Cookie"};
const empty = {items:[],wishlist:[],revision:0};
const respond = (body:unknown,status=200) => NextResponse.json(body,{status,headers});
async function identity() {
  const db=await createClient();
  const {data,error}=await getCustomerUser(db);
  if(error && error.name!=="AuthSessionMissingError" && error.status!==401 && error.status!==403) throw new Error("Identity unavailable");
  return {db,userId:!error&&data.user?.email_confirmed_at?data.user.id:null};
}
export async function GET() {
  await connection();
  try {
    const {db,userId}=await identity();
    if(!userId)return respond({userId:null,state:empty});
    const {data,error}=await db.from("customer_shopping").select("items,wishlist,revision").eq("user_id",userId).maybeSingle();
    if(error)throw error;
    return respond({userId,state:shoppingStateSchema.parse(data??empty)});
  } catch {return respond({message:"Unable to load your shopping account. Please retry."},503);}
}
export async function POST(request:Request) {
  // Browser mutations must be same-origin JSON; identity is always resolved server-side.
  const origin=request.headers.get("origin");
  if(origin!==new URL(request.url).origin || request.headers.get("sec-fetch-site")==="cross-site" || !request.headers.get("content-type")?.startsWith("application/json")) return respond({message:"Invalid request origin."},403);
  let input:unknown;
  try {input=JSON.parse(await readBoundedText(request,20000));} catch(error) {return respond({message:error instanceof RequestBodyLimitError?"Your shopping request is too large.":"Invalid shopping request."},error instanceof RequestBodyLimitError?413:400);}
  const parsed=z.object({userId:z.uuid(),action:shoppingActionSchema}).safeParse(input);
  if(!parsed.success)return respond({message:"Invalid shopping action."},400);
  try {
    const {db,userId}=await identity();
    if(!userId||userId!==parsed.data.userId)return respond({message:"Your session changed. Please retry."},401);
    const {data,error}=await db.rpc("mutate_customer_shopping",{p_user:userId,p_action:parsed.data.action});
    if(error){if(error.code==="P0001")return respond({message:error.message},409);if(error.code==="42501")return respond({message:"Your session changed. Please retry."},401);throw error;}
    return respond({userId,state:shoppingStateSchema.parse(data)});
  } catch {return respond({message:"Unable to save your shopping account. Please refresh and try again."},503);}
}
