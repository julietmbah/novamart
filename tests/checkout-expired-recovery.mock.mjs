import assert from 'node:assert/strict';
import {checkedPayment,expiredTestRestartAllowed,expiredPaymentCheck,paymentRequest,PaymentRequestError} from '../src/lib/checkout/payments/payment.ts';

const reference='NMTEST-'+'a'.repeat(32);
const now=Date.parse('2026-12-16T20:00:00Z');
const valid={
  enabled:true,providerState:'failed',reference,now,
  order:{status:'pending_payment',payment_status:'unpaid',inventory_managed:true,inventory_finalized_at:null},
  attempt:{provider_reference:reference,status:'initialized',environment:'test'},
  itemIds:['item-1','item-2'],
  holds:['item-1','item-2'].map(order_item_id=>({order_item_id,status:'held',expires_at:'2026-12-16T19:59:59Z'}))
};
assert.equal(expiredTestRestartAllowed(valid),true);
for(const state of ['pending','unknown','success']) assert.equal(expiredTestRestartAllowed({...valid,providerState:state}),false);
assert.equal(expiredTestRestartAllowed({...valid,enabled:false}),false);
assert.equal(expiredTestRestartAllowed({...valid,order:{...valid.order,payment_status:'paid'}}),false);
assert.equal(expiredTestRestartAllowed({...valid,order:{...valid.order,inventory_finalized_at:'2026-12-16T19:50:00Z'}}),false);
assert.equal(expiredTestRestartAllowed({...valid,attempt:{...valid.attempt,environment:'live'}}),false);
assert.equal(expiredTestRestartAllowed({...valid,attempt:{...valid.attempt,provider_reference:'NMTEST-'+'b'.repeat(32)}}),false);
assert.equal(expiredTestRestartAllowed({...valid,holds:valid.holds.slice(0,1)}),false);
assert.equal(expiredTestRestartAllowed({...valid,holds:[valid.holds[0],valid.holds[0]]}),false);
for(const change of [{expires_at:'2026-12-16T20:01:00Z'},{status:'consumed'},{expires_at:'invalid'}]) assert.equal(expiredTestRestartAllowed({...valid,holds:[valid.holds[0],{...valid.holds[1],...change}]}),false);
const providerData={domain:'test',reference,amount:7850000,currency:'NGN',status:'abandoned'};
assert.deepEqual(checkedPayment({status:true,data:providerData},reference,7850000),{state:'failed'});
assert.deepEqual(checkedPayment({status:true,data:{...providerData,status:'failed'}},reference,7850000),{state:'failed'});
assert.deepEqual(checkedPayment({status:true,data:{...providerData,status:'ongoing'}},reference,7850000),{state:'pending'});
assert.deepEqual(checkedPayment({status:true,data:{...providerData,amount:1}},reference,7850000),{state:'unknown'});
assert.deepEqual(expiredPaymentCheck({state:'failed',restartAllowed:true}),{state:'failed',restartAllowed:true});
assert.deepEqual(expiredPaymentCheck({state:'failed',restartAllowed:'true'}),{state:'failed',restartAllowed:false});
assert.deepEqual(expiredPaymentCheck({state:'success',restartAllowed:true,orderFinalized:true}),{state:'success',orderFinalized:true});
assert.deepEqual(expiredPaymentCheck({state:'pending',restartAllowed:true}),{state:'pending'});
assert.deepEqual(expiredPaymentCheck(null),{state:'unknown'});
const oldFetch=globalThis.fetch;
try {
  for(const code of ['STOCK_UNAVAILABLE','CART_CHANGED','RESERVATION_EXPIRED']){
    globalThis.fetch=async()=>new Response(JSON.stringify({code,message:'Conflict',reference}),{status:409});
    await assert.rejects(paymentRequest('start',{}),error=>error instanceof PaymentRequestError&&error.code===code);
  }
  globalThis.fetch=async()=>new Response(JSON.stringify({code:'RESERVATION_EXPIRED',message:'Conflict'}),{status:503});
  await assert.rejects(paymentRequest('start',{}),error=>error instanceof PaymentRequestError&&error.code==='UNKNOWN');
}finally{globalThis.fetch=oldFetch;}
console.log('PASS: expired test restart eligibility, verification guards, and stock conflict mapping.');
