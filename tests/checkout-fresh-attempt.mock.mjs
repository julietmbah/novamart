import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {orderAttemptKey,storedOrderAttempt,rotateRejectedOrderAttempt,resetMatchingOrderAttempt} from '../src/lib/checkout/orders/order.ts';

const old='81dac269-cc36-4988-b9c9-c82b85dfe05e';
const fresh='162ae6be-a608-48ee-9c2d-33d86a04162b';
const newer='e8f98cc6-7eee-4d56-9999-02f0eef53bf0';
const account='account-A',other='account-B';
function makeStorage(){
  const data=new Map();
  return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
}
let storage=makeStorage();
assert.equal(orderAttemptKey(account,storage,()=>old),old);
assert.equal(orderAttemptKey(other,storage,()=>newer),newer);
assert.equal(rotateRejectedOrderAttempt(account,old,storage,()=>fresh),fresh);
assert.equal(storedOrderAttempt(account,storage),fresh);
assert.equal(storedOrderAttempt(other,storage),newer);
// A replay/late callback must not remove the newly generated key.
resetMatchingOrderAttempt(account,old,storage);
assert.equal(storedOrderAttempt(account,storage),fresh);
assert.equal(rotateRejectedOrderAttempt(account,old,storage,()=>{throw Error('Must not generate');}),fresh);
assert.equal(orderAttemptKey(account,storage,()=>{throw Error('Must reuse persisted fresh key');}),fresh);

storage=makeStorage();
assert.equal(rotateRejectedOrderAttempt(account,old,storage,()=>fresh),fresh); // v2 already cleared key
storage=makeStorage();
orderAttemptKey(account,storage,()=>old);
assert.throws(()=>rotateRejectedOrderAttempt(account,old,storage,()=>old));
assert.equal(storedOrderAttempt(account,storage),old);
assert.throws(()=>rotateRejectedOrderAttempt(account,old,storage,()=> 'not-a-uuid'));
assert.equal(storedOrderAttempt(account,storage),old);
const broken={getItem:()=>old,setItem:()=>{}};
assert.throws(()=>rotateRejectedOrderAttempt(account,old,broken,()=>fresh));

// Exercise the actual checkout recovery functions in isolation. Mock React's
// setters and window navigation; do not contact Supabase or Paystack.
const code=readFileSync(new URL('../src/components/checkout/checkout-content.tsx',import.meta.url),'utf8');
const begin=code.indexOf('  function clearCheckoutView(){');
const end=code.indexOf('  async function startPayment(){',begin);
assert.ok(begin>=0&&end>begin);
const functions=stripTypeScriptTypes(code.slice(begin,end),{mode:'transform'});
const setters=['setPreparedOrder','setKeyUsed','setPaymentStarted','setCheckReference','setRejectedCheckout','setExpiredCheckout','setRestartAllowed','setVerificationMessage','setError','setSelectedId','setRates','setRatesRevision','go'];
let state={},nav=[],guest={current:'guest-cart'};
storage=makeStorage();
orderAttemptKey(account,storage,()=>old);
const fn=new Function('scope','sessionStorage','crypto','window','preparedGuestCart','rotateRejectedOrderAttempt','resetOrderAttempt','savingRef','rejectedCheckout',...setters,functions+'\nreturn {leaveRejectedCheckout,clearCheckoutView};');
const recovery=fn(account,storage,{randomUUID:()=>fresh},{location:{replace:path=>nav.push(path)}},guest,rotateRejectedOrderAttempt,()=>{throw Error('No unconditional reset');},{current:false},{key:old},...setters.map(name=>value=>{state[name]=value;}));
recovery.leaveRejectedCheckout(old,'/cart');
assert.deepEqual(nav,['/cart']);
assert.equal(state.setPreparedOrder,null);
assert.equal(state.setExpiredCheckout,null);
assert.equal(state.setRejectedCheckout,null);
assert.equal(state.setPaymentStarted,false);
assert.equal(state.setCheckReference,null);
assert.equal(state.setKeyUsed,false);
assert.equal(state.setRestartAllowed,false);
assert.equal(state.go,0);
assert.equal(guest.current,null);
assert.equal(storedOrderAttempt(account,storage),fresh);
assert.equal(orderAttemptKey(account,storage,()=>{throw Error('Fresh key should already exist');}),fresh);

// Statically guard the key/receipt binding at the only payment call site.
assert.ok(code.includes('setPreparedOrder({key,receipt:result})'));
assert.ok(code.includes('const {key,receipt:readyOrder}=preparedOrder'));
assert.ok(code.includes('storedOrderAttempt(scope,sessionStorage)!==key'));
assert.ok(code.includes('orderNumber:readyOrder.orderNumber'));
console.log('PASS: key rotation, newer-key protection, stale view reset, one document navigation, and receipt-key binding.');
