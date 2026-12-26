import { readBoundedText, RequestBodyLimitError } from '../src/lib/security/request-body.ts';
// Isolated route test for Node 24. No Supabase or Paystack access.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {checkedPayment,referencePattern,expiredTestRestartAllowed} from '../src/lib/checkout/payments/payment.ts';

const ref='NMTEST-'+'a'.repeat(32);
const key='81dac269-cc36-4988-b9c9-c82b85dfe05e';
const user='d8f549ff-c2a9-4643-a6a8-ec1835e392b5';
const amount=7850000;

const source=readFileSync(new URL('../src/app/api/checkout/payment/verify/route.ts',import.meta.url),'utf8');
const route=stripTypeScriptTypes(source,{mode:'transform'}).replace(/^import .*;\s*$/gm,'').replace('export async function POST','async function POST');
// The schema stub accepts the valid fixture only; real Zod validation remains in the route.
const z={object:()=>({safeParse:data=>({success:true,data})}),uuid:()=>({}),string:()=>({regex:()=>({})}),boolean:()=>({optional:()=>({})})};
const reply=(body,status=200)=>Response.json(body,{status});
const fail=(message,status=400)=>reply({message},status);
const validRequest=()=>true;
const common={id:'order-1',user_id:user,total_kobo:amount,status:'pending_payment',payment_status:'unpaid',inventory_managed:true,inventory_finalized_at:null};
const existingPayment={amount_kobo:amount,currency:'NGN',environment:'test',provider_reference:ref,status:'initialized'};
const savedHold={order_item_id:'item-1',status:'held',expires_at:'2000-01-01T00:00:00Z'};
let fixture,queries,writes;
function reset(overrides={}){
  fixture={owner:user,providerStatus:'abandoned',order:{...common},attempt:{...existingPayment},hold:{...savedHold},secret:'sk_test_fixture',...overrides};
  queries=[];writes=[];
}
function from(table){
  const calls={table,columns:'',filters:{}};
  const chain={
    select(columns){calls.columns=columns;return chain;},
    eq(field,value){calls.filters[field]=value;return chain;},
    in(field,value){calls.filters[field]=value;return chain;},
    order(){return chain;},limit(){return chain;},
    maybeSingle(){return Promise.resolve(result());},
    single(){return Promise.resolve(result());},
    then(resolve,reject){return Promise.resolve(result()).then(resolve,reject);}
  };
  function result(){
    queries.push(calls);
    if(table==='orders'){
      if(calls.columns==='id,total_kobo,user_id')return {data:{...common,user_id:fixture.owner},error:null};
      if(calls.columns==='status,payment_status,inventory_finalized_at')return {data:{status:'confirmed',payment_status:'paid',inventory_finalized_at:'2000-01-01T00:00:00Z'},error:null};
      return {data:fixture.order,error:null};
    }
    if(table==='payments')return {data:calls.filters.provider_reference?existingPayment:fixture.attempt,error:null};
    if(table==='order_items')return {data:[{id:'item-1'}],error:null};
    if(table==='inventory_reservations')return fixture.holdError?{data:null,error:new Error('database unavailable')}:{data:[fixture.hold],error:null};
    throw new Error('Unexpected table '+table);
  }
  return chain;
}
const service={from,rpc:async(name,args)=>{writes.push({name,args});return {data:true,error:null};}};
const paymentConfig=()=>({secret:fixture.secret,service});
const provider=async()=>({status:true,data:{domain:'test',reference:ref,amount,currency:'NGN',status:fixture.providerStatus,id:42}});
const currentUser=async()=>user;
const POST=new Function('readBoundedText','RequestBodyLimitError','z','currentUser','fail','paymentConfig','provider','reply','validRequest','checkedPayment','referencePattern','expiredTestRestartAllowed',route+'\nreturn POST;')(readBoundedText,RequestBodyLimitError,z,currentUser,fail,paymentConfig,provider,reply,validRequest,checkedPayment,referencePattern,expiredTestRestartAllowed);
async function verify(recovery=true){
  const response=await POST(new Request('http://localhost:3001/api/checkout/payment/verify',{method:'POST',body:JSON.stringify({key,reference:ref,recovery})}));
  return {status:response.status,body:await response.json()};
}
const old=process.env.NOVAMART_ENABLE_TEST_INVENTORY;
try{
  process.env.NOVAMART_ENABLE_TEST_INVENTORY='true';
  reset();assert.deepEqual(await verify(),{status:200,body:{state:'failed',restartAllowed:true}});assert.equal(writes.length,0);
  reset({providerStatus:'failed'});assert.deepEqual((await verify()).body,{state:'failed',restartAllowed:true});
  reset();assert.deepEqual((await verify(false)).body,{state:'failed'});assert.equal(queries.length,2);
  reset({providerStatus:'ongoing'});assert.deepEqual((await verify()).body,{state:'pending',restartAllowed:false});
  reset({providerStatus:'success'});assert.deepEqual((await verify()).body,{state:'success',orderFinalized:true,userId:user});assert.equal(writes[0].name,'record_verified_test_payment');
  reset({owner:'someone-else'});assert.equal((await verify()).status,404);assert.equal(writes.length,0);
  reset({order:{...common,payment_status:'paid'}});assert.equal((await verify()).body.restartAllowed,false);
  reset({attempt:{...existingPayment,provider_reference:'NMTEST-'+'b'.repeat(32)}});assert.equal((await verify()).body.restartAllowed,false);
  reset({hold:{...savedHold,expires_at:'2099-01-01T00:00:00Z'}});assert.equal((await verify()).body.restartAllowed,false);
  reset({holdError:true});assert.equal((await verify()).status,503);
  reset({secret:'sk_live_fixture'});assert.equal((await verify()).body.restartAllowed,false);
  process.env.NOVAMART_ENABLE_TEST_INVENTORY='false';reset();assert.equal((await verify()).body.restartAllowed,false);
}finally{
  if(old===undefined)delete process.env.NOVAMART_ENABLE_TEST_INVENTORY;else process.env.NOVAMART_ENABLE_TEST_INVENTORY=old;
}
console.log('PASS: test-only verification route, ownership, paid/pending guards, expiry, provider failure and existing success handling.');
