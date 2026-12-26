import { readBoundedText, RequestBodyLimitError } from "@/lib/security/request-body";
import { getCustomerUser } from "@/lib/auth/customer-identity";
import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { createClient as createServiceClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { cartItemSchema,cartSchema } from '@/lib/cart/types';
import { deliveryError,validShippingMethod,eligibleShipping } from '@/lib/checkout/shipping/delivery';
import { isOrderReceipt } from '@/lib/checkout/orders/order';
const headers={'Cache-Control':'private, no-store, max-age=0',Vary:'Cookie'};
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers});
const fail=(message:string,code:string,status:number)=>reply({message,code},status);
const details=z.object({email:z.string().max(254),name:z.string().max(120),phone:z.string().max(32),address1:z.string().max(250),address2:z.string().max(250),city:z.string().max(100),state:z.string().max(100),postal:z.string().max(20)});
const shipping=z.object({id:z.uuid(),code:z.string().max(80),name:z.string().max(100),description:z.string().max(500).nullable(),fee_kobo:z.number().int().min(0).max(2147483647),currency:z.literal('NGN'),destination_state:z.string().max(100).nullable(),min_delivery_days:z.number().int().min(0).max(365),max_delivery_days:z.number().int().min(0).max(365)});
const schema=z.object({userId:z.uuid().nullable(),key:z.uuid().refine(v=>v[14]==='4'&&/[89ab]/i.test(v[19])),details,shipping,lines:z.array(cartItemSchema.extend({expectedPrice:z.number().int().positive().max(2147483647)})).min(1).max(50)});
export async function POST(request:Request){
  if(request.headers.get('origin')!==new URL(request.url).origin||request.headers.get('sec-fetch-site')==='cross-site'||!request.headers.get('content-type')?.startsWith('application/json'))return fail('Please refresh the page and try again.','ORIGIN',403);
  if((process.env.VERCEL==='1'||process.env.NOVAMART_PUBLIC_RELEASE_APPROVED==='true')&&process.env.NOVAMART_HOSTED_TEST_CHECKOUT!=='true')return fail('Test ordering is not available yet.','DISABLED',503);
  if(process.env.NOVAMART_ENABLE_ORDER_PREPARATION!=='true')return fail('Ordering is not available yet.','DISABLED',503);
  let input:unknown;try{input=JSON.parse(await readBoundedText(request,24000));}catch(error){return error instanceof RequestBodyLimitError?fail('Your cart is too large.','INVALID',413):fail('Check your order details and try again.','INVALID',400);}
  const parsed=schema.safeParse(input);if(!parsed.success)return fail('Check your order details and try again.','INVALID',400);
  const data=parsed.data;const message=deliveryError(data.details);if(message)return fail(message,'INVALID',400);
  if(!cartSchema.safeParse(data.lines).success||!validShippingMethod(data.shipping)||!eligibleShipping([data.shipping],data.details.state).length)return fail('Check your cart and delivery option.','INVALID',400);
  try{
    const db=await createClient();const {data:auth,error}=await getCustomerUser(db);
    if(error&&error.name!=='AuthSessionMissingError')return fail('We couldn’t confirm your sign-in. Please try again.','SESSION',503);
    if(auth.user&&!auth.user.email_confirmed_at)return fail('Please verify your email before continuing.','SESSION',401);
    const userId=auth.user?.id??null;if(userId!==data.userId)return fail('Your sign-in has changed. Please refresh the page.','SESSION',409);
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
    if(!url||!secret)return fail('Ordering is not available right now. Please try again later.','DISABLED',503);
    const service=createServiceClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
    const lines=[...data.lines].sort((a,b)=>`${a.productId}:${a.variantId??''}`.localeCompare(`${b.productId}:${b.variantId??''}`));
    const fingerprint=createHash('sha256').update(JSON.stringify({userId,details:data.details,shipping:data.shipping,lines})).digest('hex');
    const {data:result,error:writeError}=await service.rpc('create_checkout_order',{p_user:userId,p_key:data.key,p_fingerprint:fingerprint,p_details:data.details,p_shipping:data.shipping,p_lines:lines});
    if(writeError){const m=writeError.message;if(m==='CART_CHANGED')return fail('Your cart has changed. Please check the latest prices and availability.','CART_CHANGED',409);if(m==='DELIVERY_CHANGED')return fail('Your delivery option has changed. Please choose again.','DELIVERY_CHANGED',409);if(m==='CHECKOUT_KEY_USED')return fail('This checkout was already used for a different order. Start a new order only if you want another order.','KEY_USED',409);if(writeError.code==='42501')return fail('Please sign in again.','SESSION',401);if(writeError.code==='22023'||writeError.code==='23514'||writeError.code==='23502')return fail('Check your order details and try again.','INVALID',400);throw writeError;}
    if(!isOrderReceipt(result))return fail('We couldn’t confirm your order. Please try again.','UNKNOWN',503);
    return reply(result);
  }catch{return fail('We couldn’t prepare your order. Please try again.','UNKNOWN',503);}
}
