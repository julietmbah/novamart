import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {createHmac} from 'node:crypto';
import {z} from 'zod';
import {readBoundedText,RequestBodyLimitError} from '../src/lib/security/request-body.ts';
import {hostedUrl,initializedPayment,referencePattern,checkedPayment,expiredTestRestartAllowed,paymentRequest,PaymentRequestError} from '../src/lib/checkout/payments/payment.ts';
import {readWebhookBody,validWebhookSignature,webhookEvent,MAX_WEBHOOK_BYTES} from '../src/lib/checkout/payments/webhook.ts';
import {inspectTestPayment} from '../scripts/inspect-test-payment.mjs';

// Run the actual route code, real schemas, helpers and signed bytes; only the
// Supabase / Paystack boundaries are simulated. No remote network requests.
const ref='NMTEST-'+'a'.repeat(32),orderNumber='NM-'+'A'.repeat(32),key='fa582001-0000-4000-8000-000000000001';
const user='a0000000-0000-4000-8000-000000000006',other='a0000000-0000-4000-8000-000000000007';
const amount=110000,url='https://checkout.paystack.com/fixture',secret='sk_test_fixture';
const base='http://localhost:3001';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'cache-control':'private, no-store, max-age=0'}});
const fail=(message,status=400)=>reply({message},status);
const serverSource=stripTypeScriptTypes(readFileSync(new URL('../src/lib/checkout/payments/payment-server.ts',import.meta.url),'utf8'),{mode:'transform'})
  .replace(/^import .*;\s*$/gm,'').replace(/\bexport /g,'');
const serverHelpers=new Function('createServiceClient','NextResponse',serverSource+'\nreturn {paymentConfig,provider,validRequest};')(
  (url,key,options)=>({url,key,options}),{json:(body,options)=>Response.json(body,options)});
const {validRequest}=serverHelpers;
const input={key,orderNumber,userId:user};
let fixture,queries,providerCalls,writes;
const paid={status:'confirmed',payment_status:'paid',inventory_finalized_at:'2026-12-01T00:00:00Z'};
const verified={status:true,data:{domain:'test',reference:ref,amount,currency:'NGN',status:'success',id:41}};
const order={id:'order-1',user_id:user,total_kobo:amount,status:'pending_payment',payment_status:'unpaid',inventory_managed:true,inventory_finalized_at:null};
const payment={provider_reference:ref,provider:'paystack',amount_kobo:amount,currency:'NGN',environment:'test',status:'pending'};
function reset(overrides={}){
  fixture={enabled:true,user,order,payment,begin:{created:true,reference:ref,amount,currency:'NGN',email:'fixture@example.invalid'},init:{status:true,data:{reference:ref,authorization_url:url}},verified,finalOrder:paid,...overrides};
  queries=[];providerCalls=[];writes=[];
}
function from(table){
  const req={table,filters:{},columns:null,update:null};
  const chain={
    select(columns){req.columns=columns;return chain;},eq(k,v){req.filters[k]=v;return chain;},is(k,v){req.filters[k]=v;return chain;},
    order(){return chain;},limit(){return chain;},update(v){req.update=v;return chain;},
    in(k,v){req.filters[k]=v;return chain;},single(){return result();},maybeSingle(){return result();},
    then(resolve,reject){return Promise.resolve(result()).then(resolve,reject);}
  };
  function result(){
    queries.push(req);
    if(req.update){writes.push(req);return fixture.saveError?{data:null,error:Error('save')}:{data:{id:'payment-1'},error:null};}
    if(table==='orders'){
      if(req.columns==='status,payment_status,inventory_finalized_at')return {data:fixture.finalOrder,error:null};
      if(req.filters.user_id!==undefined&&req.filters.user_id!==fixture.order?.user_id)return {data:null,error:null};
      return {data:fixture.order,error:null};
    }
    if(table==='payments')return {data:fixture.payment,error:null};
    if(table==='order_items')return {data:[{id:'item-1'}],error:null};
    if(table==='inventory_reservations')return {data:[{order_item_id:'item-1',status:'held',expires_at:'2000-01-01T00:00:00Z'}],error:null};
    throw Error('unexpected table '+table);
  }
  return chain;
}
const service={from,rpc:async(name,args)=>{
  writes.push({name,args});
  if(name==='begin_checkout_test_payment')return fixture.beginError?{data:null,error:{message:fixture.beginError}}:{data:fixture.begin,error:null};
  return fixture.writeError?{data:null,error:Error('db')}:{data:fixture.writeResult??true,error:null};
}};
const currentUser=async()=>fixture.user;
const paymentConfig=()=>fixture.enabled?{secret,service,callback:base+'/checkout/payment'}:null;
const provider=async(key,path,body)=>{
  assert.equal(key,secret);providerCalls.push({path,body});
  if(fixture.providerError)throw Error('provider');
  if(path==='/transaction/initialize')return fixture.init;
  assert.equal(path,'/transaction/verify/'+ref);return fixture.verified;
};
const deps={readBoundedText,RequestBodyLimitError,z,currentUser,fail,paymentConfig,provider,reply,validRequest,hostedUrl,initializedPayment,referencePattern,checkedPayment,expiredTestRestartAllowed,readWebhookBody,validWebhookSignature,webhookEvent};
function load(path){
  const source=readFileSync(new URL('../src/app/api/'+path+'/route.ts',import.meta.url),'utf8');
  const route=stripTypeScriptTypes(source,{mode:'transform'}).replace(/^import .*;\s*$/gm,'').replace('export async function POST','async function POST');
  return new Function(...Object.keys(deps),route+'\nreturn POST;')(...Object.values(deps));
}
const start=load('checkout/payment/start'),verify=load('checkout/payment/verify'),webhook=load('webhooks/paystack');
async function call(handler,path,body,headers={}){
  const response=await handler(new Request(base+'/api/'+path,{method:'POST',headers:{origin:base,'content-type':'application/json',...headers},body:typeof body==='string'?body:JSON.stringify(body)}));
  assert.match(response.headers.get('cache-control'),/no-store/);
  return {status:response.status,body:await response.json()};
}
const startCall=(body=input,headers={})=>call(start,'checkout/payment/start',body,headers);
const verifyCall=(body={key,reference:ref},headers={})=>call(verify,'checkout/payment/verify',body,headers);
const raw=JSON.stringify({event:'charge.success',data:{reference:ref,domain:'test',status:'success',amount:1}});
const sign=(body=raw)=>createHmac('sha512',secret).update(body).digest('hex');
const send=(body=raw,signature=sign(body),headers={})=>call(webhook,'webhooks/paystack',body,{'x-paystack-signature':signature,...headers});
const oldEnv={...process.env},oldFetch=globalThis.fetch;
try{
  process.env.NOVAMART_ENABLE_TEST_INVENTORY='true';
  process.env.NOVAMART_ENABLE_TEST_WEBHOOKS='true';
  delete process.env.PAYSTACK_WEBHOOK_SIGNING_SECRET;
  delete process.env.NOVAMART_ALLOW_LEGACY_TEST_WEBHOOK_SIGNATURE;
  reset();assert.deepEqual(await startCall(),{status:200,body:{reference:ref,url}});
  assert.deepEqual(writes[0].args,{p_user:user,p_key:key,p_order:orderNumber});
  assert.deepEqual(providerCalls[0].body,{email:'fixture@example.invalid',amount:'110000',currency:'NGN',reference:ref,callback_url:base+'/checkout/payment',channels:['card']});
  assert.deepEqual(writes[1].filters,{provider_reference:ref,environment:'test',status:'pending'});
  reset({begin:{created:false,reference:ref,status:'initialized',url}});assert.equal((await startCall()).status,200);assert.equal(providerCalls.length,0);
  reset({begin:{created:false,reference:ref,status:'pending',url:null}});let r=await startCall();assert.equal(r.status,409);assert.equal(r.body.code,'PAYMENT_CHECK_REQUIRED');assert.equal(r.body.reference,ref);assert.equal(providerCalls.length,0);
  for(const overrides of [{providerError:true},{init:{status:true,data:{reference:ref,authorization_url:'https://bad.invalid/fixture'}}},{saveError:true}]){
    reset(overrides);r=await startCall();assert.equal(r.status,503);assert.equal(r.body.code,'PAYMENT_CHECK_REQUIRED');assert.equal(r.body.reference,ref);assert.equal(providerCalls.length,1);assert.equal(writes.filter(x=>x.name==='begin_checkout_test_payment').length,1);
  }
  reset({beginError:'ORDER_NOT_PAYABLE'});r=await startCall();assert.equal(r.body.code,'PAYMENT_CHECK_REQUIRED');assert.deepEqual(queries[0].filters,{checkout_key:key,order_reference:orderNumber,user_id:user});assert.equal(providerCalls.length,0);
  reset({beginError:'RESERVATION_EXPIRED'});r=await startCall();assert.equal(r.body.code,'RESERVATION_EXPIRED');assert.equal(r.body.reference,ref);assert.equal(providerCalls.length,0);
  reset({beginError:'ORDER_NOT_PAYABLE',order:{...order,user_id:other}});r=await startCall();assert.equal(r.status,404);assert.ok(!r.body.reference);
  reset({beginError:'ORDER_NOT_PAYABLE',payment:null});r=await startCall();assert.equal(r.status,409);assert.ok(!r.body.reference);
  reset({user:null,order:{...order,user_id:null},beginError:'RESERVATION_EXPIRED'});r=await startCall({...input,userId:null});assert.equal(r.body.reference,ref);assert.equal(queries[0].filters.user_id,null);
  reset({beginError:'STOCK_UNAVAILABLE'});assert.equal((await startCall()).body.code,'STOCK_UNAVAILABLE');assert.equal(providerCalls.length,0);
  reset({user:other});assert.equal((await startCall()).status,409);assert.equal(writes.length,0);
  reset();assert.equal((await startCall({...input,key:'invalid'})).status,400);assert.equal((await startCall(input,{origin:'https://evil.invalid'})).status,403);assert.equal((await startCall('{')).status,400);assert.equal((await startCall({...input,extra:'x'.repeat(3000)})).status,413);assert.equal(writes.length,0);
  reset({enabled:false});assert.equal((await startCall()).status,503);assert.equal(writes.length,0);
  console.log('PASS actual payment-start handler: exact server amount, one initialization, same-link reuse, interrupted/stale/expired recovery, ownership and validation');

  for(const [status,state] of [['failed','failed'],['abandoned','failed'],['pending','pending'],['ongoing','pending'],['processing','pending'],['queued','pending'],['reversed','unknown'],['unexpected','unknown']]){
    reset({verified:{...verified,data:{...verified.data,status}}});assert.deepEqual((await verifyCall()).body,{state});assert.equal(writes.length,0);
  }
  for(const data of [{amount:amount+1},{currency:'USD'},{domain:'live'},{reference:'wrong'},{id:0},{id:Number.MAX_SAFE_INTEGER+1}]){
    reset({verified:{...verified,data:{...verified.data,...data}}});assert.equal((await verifyCall()).body.state,'unknown');assert.equal(writes.length,0);
  }
  reset();assert.deepEqual((await verifyCall()).body,{state:'success',orderFinalized:true,userId:user});assert.deepEqual(writes[0],{name:'record_verified_test_payment',args:{p_user:user,p_key:key,p_reference:ref,p_amount:amount,p_transaction:'41'}});
  reset({finalOrder:{status:'pending_payment',payment_status:'review_required',inventory_finalized_at:null}});assert.equal((await verifyCall()).body.orderFinalized,false);
  reset({order:{...order,user_id:other}});assert.equal((await verifyCall()).status,404);assert.equal(providerCalls.length,0);
  reset({providerError:true});assert.equal((await verifyCall()).status,503);assert.equal(writes.length,0);
  reset({writeError:true});assert.equal((await verifyCall()).status,503);
  console.log('PASS actual callback handler: matching test amount/reference/currency, known statuses, unknown/reversed, review-required, account isolation and temporary errors');

  reset();assert.equal((await send()).status,200);
  assert.deepEqual(writes[0],{name:'process_checkout_test_webhook',args:{p_reference:ref,p_amount:amount,p_transaction:'41',p_hash:webhookEvent(Buffer.from(raw)).hash}});
  assert.equal(providerCalls.length,1); // signed event amount is intentionally wrong; independent provider verification supplies truth.
  reset();assert.equal((await send(raw,'0'.repeat(128))).status,401);assert.equal((await send(raw+' ',sign(raw))).status,401);assert.equal(writes.length,0);assert.equal(providerCalls.length,0);
  reset();assert.equal((await send('{')).status,400);assert.equal((await send('x'.repeat(MAX_WEBHOOK_BYTES+1))).status,413);assert.equal(writes.length,0);
  reset();assert.equal((await send(JSON.stringify({event:'refund.processed'}))).status,200);assert.equal(providerCalls.length,0);
  reset({payment:null});assert.equal((await send()).status,200);assert.equal(providerCalls.length,0);
  reset({payment:{...payment,environment:'live'}});assert.equal((await send()).status,200);assert.equal(providerCalls.length,0);
  reset({verified:{...verified,data:{...verified.data,amount:1}}});assert.equal((await send()).status,503);assert.equal(writes.length,0);
  reset({providerError:true});assert.equal((await send()).status,503);assert.equal(writes.length,0);
  reset({writeResult:false});assert.equal((await send()).status,503);
  reset({writeError:true});assert.equal((await send()).status,503);
  // Retry with same event after a temporary error -- the database verifier tests idempotent writes.
  reset();assert.equal((await send()).status,200);assert.equal((await send()).status,200);
  process.env.PAYSTACK_WEBHOOK_SIGNING_SECRET='whsec_fixture';
  reset();assert.equal((await send()).status,401);
  const now=Math.floor(Date.now()/1000),sig=t=>'t='+t+',v1=whk_fixture:'+createHmac('sha512','whsec_fixture').update(t+'.').update(raw).digest('hex');
  assert.equal((await send(raw,sign(raw),{'paystack-signature':sig(now-301)})).status,401);
  assert.equal((await send(raw,sign(raw),{'paystack-signature':sig(now)})).status,200);
  process.env.NOVAMART_ENABLE_TEST_WEBHOOKS='false';reset();assert.equal((await send()).status,503);assert.equal(writes.length,0);
  console.log('PASS actual webhook handler: signed raw bytes, timestamp, no downgrade, ignored events, provider recheck, retry and failure acknowledgement');

  for(const status of [409,503]){
    globalThis.fetch=async()=>Response.json({code:'PAYMENT_CHECK_REQUIRED',reference:ref,message:'Check payment'},{status});
    await assert.rejects(paymentRequest('start',input),e=>e instanceof PaymentRequestError&&e.code==='PAYMENT_CHECK_REQUIRED'&&e.reference===ref);
    await assert.rejects(paymentRequest('verify',{}),e=>e instanceof PaymentRequestError&&e.code==='UNKNOWN');
  }
  globalThis.fetch=async()=>Response.json({code:'PAYMENT_CHECK_REQUIRED',reference:'invalid'},{status:503});
  await assert.rejects(paymentRequest('start',input),e=>e instanceof PaymentRequestError&&e.code==='UNKNOWN');
  const ui=readFileSync(new URL('../src/components/checkout/checkout-content.tsx',import.meta.url),'utf8');
  assert.match(ui,/rememberPayment\(error.reference,key\)/);assert.match(ui,/Check payment status<\/Link>/);assert.match(ui,/!paymentStarted&&/);
  console.log('PASS client recovery: only matching start conflicts expose status link; existing order retained');

  // Exercise real server configuration and fetch boundary, including direct caller misuse.
  Object.assign(process.env,{NOVAMART_ENABLE_TEST_PAYMENTS:'true',PAYSTACK_SECRET_KEY:secret,
    NEXT_PUBLIC_SUPABASE_URL:'https://db.fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture-service-key',
    NOVAMART_PAYMENT_CALLBACK_URL:base+'/checkout/payment'});
  assert.equal(serverHelpers.paymentConfig().callback,base+'/checkout/payment');
  for(const callback of ['https://user:pass@fixture.invalid/checkout/payment','https://fixture.invalid/checkout/payment?x=1','https://fixture.invalid/checkout/payment#x','http://fixture.invalid/checkout/payment','https://fixture.invalid/other']){
    process.env.NOVAMART_PAYMENT_CALLBACK_URL=callback;assert.equal(serverHelpers.paymentConfig(),null);
  }
  process.env.NOVAMART_PAYMENT_CALLBACK_URL=base+'/checkout/payment';
  process.env.PAYSTACK_SECRET_KEY='sk_live_fixture';assert.equal(serverHelpers.paymentConfig(),null);
  process.env.PAYSTACK_SECRET_KEY=secret;
  let requests=0;
  globalThis.fetch=async(path,options)=>{requests++;assert.match(path,/^https:\/\/api.paystack.co\/transaction\/(initialize|verify\/NMTEST-)/);assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');assert.equal(options.headers.Authorization,'Bearer '+secret);assert.ok(options.signal);return Response.json(verified);};
  await serverHelpers.provider(secret,'/transaction/verify/'+ref);
  await serverHelpers.provider(secret,'/transaction/initialize',{amount:'110000'});
  await assert.rejects(serverHelpers.provider('sk_live_fixture','/transaction/verify/'+ref));
  await assert.rejects(serverHelpers.provider(secret,'/refund',{}));
  await assert.rejects(serverHelpers.provider(secret,'/transaction/verify/other'));
  process.env.NOVAMART_ENABLE_TEST_PAYMENTS='false';assert.equal(serverHelpers.paymentConfig(),null);
  await assert.rejects(serverHelpers.provider(secret,'/transaction/verify/'+ref));assert.equal(requests,2);
  console.log('PASS actual provider configuration and fetch boundary: test-only keys, valid callback, only initialize/verify, no redirects');
  const env={NOVAMART_ENABLE_TEST_PAYMENTS:'true',PAYSTACK_SECRET_KEY:secret},mockRequest=async(path,options)=>{
    assert.equal(path,'https://api.paystack.co/transaction/verify/'+ref);assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.equal(options.headers.Authorization,'Bearer '+secret);
    return Response.json({...verified,data:{...verified.data,status:'failed',gateway_response:'Insufficient funds: fixture-private'}});};
  const diagnostic=await inspectTestPayment(env,ref,mockRequest);assert.equal(diagnostic.providerStatus,'failed');assert.equal(diagnostic.reason,'Insufficient funds (provider response)');assert.equal(diagnostic.amountKobo,amount);assert.ok(!JSON.stringify(diagnostic).includes('fixture-private'));
  await assert.rejects(inspectTestPayment({...env,PAYSTACK_SECRET_KEY:'sk_live_fixture'},ref,mockRequest));
  await assert.rejects(inspectTestPayment(env,'invalid',mockRequest));
  assert.match((await inspectTestPayment(env,ref,async()=>Response.json({}, {status:404}))).check,/did not confirm/);
  assert.match((await inspectTestPayment(env,ref,async()=>Response.json({...verified,data:{...verified.data,domain:'live'}}))).check,/could not be matched/);
  console.log('PASS read-only test payment diagnostic: no live key, no secret/raw output, failed and ambiguous statuses');
}finally{
  globalThis.fetch=oldFetch;
  for(const name of ['NOVAMART_ENABLE_TEST_INVENTORY','NOVAMART_ENABLE_TEST_WEBHOOKS','PAYSTACK_WEBHOOK_SIGNING_SECRET','NOVAMART_ALLOW_LEGACY_TEST_WEBHOOK_SIGNATURE','NOVAMART_ENABLE_TEST_PAYMENTS','PAYSTACK_SECRET_KEY','NEXT_PUBLIC_SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','NOVAMART_PAYMENT_CALLBACK_URL']){if(oldEnv[name]===undefined)delete process.env[name];else process.env[name]=oldEnv[name];}
}
