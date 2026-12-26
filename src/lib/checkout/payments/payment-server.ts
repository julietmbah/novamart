import { getCustomerUser } from "@/lib/auth/customer-identity";
import 'server-only';
import { createClient as createServiceClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
export const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store, max-age=0',Vary:'Cookie'}});
export const fail=(message:string,status=400)=>reply({message},status);
export function validRequest(request:Request){return request.headers.get('origin')===new URL(request.url).origin&&request.headers.get('sec-fetch-site')!=='cross-site'&&Boolean(request.headers.get('content-type')?.startsWith('application/json'));}
export function paymentConfig(){
  if((process.env.VERCEL==='1'||process.env.NOVAMART_PUBLIC_RELEASE_APPROVED==='true')&&process.env.NOVAMART_HOSTED_TEST_CHECKOUT!=='true')return null;
  const secret=process.env.PAYSTACK_SECRET_KEY,url=process.env.NEXT_PUBLIC_SUPABASE_URL,serviceKey=process.env.SUPABASE_SERVICE_ROLE_KEY,callback=process.env.NOVAMART_PAYMENT_CALLBACK_URL;
  if(process.env.NOVAMART_ENABLE_TEST_PAYMENTS!=='true'||!secret?.startsWith('sk_test_')||!url||!serviceKey||!callback)return null;
  try{const c=new URL(callback);if(c.username||c.password||c.search||c.hash||c.pathname!=='/checkout/payment'||!(c.protocol==='https:'||(c.protocol==='http:'&&['localhost','127.0.0.1'].includes(c.hostname))))return null;}catch{return null;}
  return {secret,callback,service:createServiceClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})};
}
export async function currentUser(){const client=await createClient();const {data,error}=await getCustomerUser(client);if(error&&error.name!=='AuthSessionMissingError')throw Error('session');if(data.user&&!data.user.email_confirmed_at)throw Error('session');return data.user?.id??null;}
export async function provider(secret:string,path:string,body?:object):Promise<unknown>{
  // Defense in depth: never send live credentials or call unrelated provider endpoints.
  if(!secret.startsWith('sk_test_')||process.env.NOVAMART_ENABLE_TEST_PAYMENTS!=='true'||
    (body?path!=='/transaction/initialize':!/^\/transaction\/verify\/NMTEST-[a-f0-9]{32}$/.test(path)))throw Error('test provider configuration');
  const res=await fetch(`https://api.paystack.co${path}`,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${secret}`,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw Error('provider');return res.json();
}
