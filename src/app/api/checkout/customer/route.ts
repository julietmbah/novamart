import { readBoundedText, RequestBodyLimitError } from "@/lib/security/request-body";
import { getCustomerUser } from "@/lib/auth/customer-identity";
import { connection, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { addressError } from '@/lib/checkout/shipping/addresses';
const headers={'Cache-Control':'private, no-store, max-age=0',Vary:'Cookie'};
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
const details=z.object({email:z.string().max(254),name:z.string().max(120),phone:z.string().max(32),address1:z.string().max(250),address2:z.string().max(250),city:z.string().max(100),state:z.string().max(100),postal:z.string().max(20)});
const fields={label:z.string().max(50),details};
const schema=z.object({userId:z.uuid(),action:z.discriminatedUnion('kind',[z.object({kind:z.literal('add'),...fields}),z.object({kind:z.literal('edit'),id:z.uuid(),...fields}),z.object({kind:z.literal('delete'),id:z.uuid()}),z.object({kind:z.literal('default'),id:z.uuid()})])});
async function identity(){const db=await createClient();const {data,error}=await getCustomerUser(db);return {db,user:!error&&data.user?.email_confirmed_at?data.user:null};}
export async function GET(request:Request){
  await connection();
  try{const {db,user}=await identity();if(!user||user.id!==new URL(request.url).searchParams.get('userId'))return reply({message:'Please sign in again.'},401);
    const [profile,addresses]=await Promise.all([db.from('profiles').select('full_name,phone').eq('id',user.id).maybeSingle(),db.from('customer_addresses').select('id,label,recipient_name,phone,address_line1,address_line2,city,state,postal_code,is_default').eq('user_id',user.id).order('is_default',{ascending:false}).order('created_at')]);
    if(profile.error||addresses.error)throw new Error('Read failed');
    return reply({userId:user.id,email:user.email??'',name:profile.data?.full_name??'',phone:profile.data?.phone??'',addresses:addresses.data??[]});
  }catch{return reply({message:'We couldn’t load your saved details. Please try again.'},503);}
}
export async function POST(request:Request){
  if(request.headers.get('origin')!==new URL(request.url).origin||request.headers.get('sec-fetch-site')==='cross-site'||!request.headers.get('content-type')?.startsWith('application/json'))return reply({message:'Please refresh the page and try again.'},403);
  let input:unknown;try{input=JSON.parse(await readBoundedText(request,8000));}catch(error){return reply({message:'Check your address details.'},error instanceof RequestBodyLimitError?413:400);}
  const parsed=schema.safeParse(input);if(!parsed.success)return reply({message:'Check your address details.'},400);
  try{const {db,user}=await identity();if(!user||user.id!==parsed.data.userId)return reply({message:'Please sign in again.'},401);
    const action=parsed.data.action;let payload:Record<string,unknown>={...action};
    if(action.kind==='add'||action.kind==='edit'){const message=addressError(action.label,action.details);if(message)return reply({message},400);const {name,phone,address1,address2,city,state,postal}=action.details;payload={kind:action.kind,...(action.kind==='edit'?{id:action.id}:{}),label:action.label,name,phone,address1,address2,city,state,postal};}
    const {error}=await db.rpc('mutate_customer_address',{p_user:user.id,p_action:payload});
    if(error){if(error.code==='42501')return reply({message:'Please sign in again.'},401);if(error.code==='P0001')return reply({message:['You can save up to 20 addresses.','This address is no longer available.','Check your address details.'].includes(error.message)?error.message:'We couldn’t update your address. Please try again.'},409);throw error;}
    return reply({ok:true});
  }catch{return reply({message:'We couldn’t update your address. Please try again.'},503);}
}
