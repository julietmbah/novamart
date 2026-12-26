// Shared pure helpers; no secrets or provider credentials.
export const referencePattern=/^NMTEST-[a-f0-9]{32}$/;
export function hostedUrl(value:unknown):value is string {
  if(typeof value!=='string'||value.length>2048)return false;
  try{const u=new URL(value);return u.origin==='https://checkout.paystack.com'&&!u.username&&!u.password&&u.pathname.length>1;}catch{return false;}
}
export function initializedPayment(value:unknown,reference:string):string|null {
  if(!value||typeof value!=='object')return null;
  const v=value as {status?:unknown;data?:{reference?:unknown;authorization_url?:unknown}};
  return v.status===true&&v.data?.reference===reference&&hostedUrl(v.data.authorization_url)?v.data.authorization_url:null;
}
export type CheckedPayment={state:'success';transaction:string}|{state:'pending'|'failed'|'unknown'};
export function checkedPayment(value:unknown,reference:string,amount:number):CheckedPayment {
  if(!value||typeof value!=='object')return {state:'unknown'};
  const v=value as {status?:unknown;data?:{domain?:unknown;reference?:unknown;amount?:unknown;currency?:unknown;status?:unknown;id?:unknown}};
  const d=v.data;
  if(v.status!==true||!d||d.domain!=='test'||d.reference!==reference||d.amount!==amount||d.currency!=='NGN')return {state:'unknown'};
  if(d.status==='success'){
    if(typeof d.id==='number'&&Number.isSafeInteger(d.id)&&d.id>0)return {state:'success',transaction:String(d.id)};
    if(typeof d.id==='string'&&/^[0-9]{1,20}$/.test(d.id)&&!/^0+$/.test(d.id))return {state:'success',transaction:d.id};
    return {state:'unknown'};
  }
  if(d.status==='failed'||d.status==='abandoned')return {state:'failed'};
  if(d.status==='pending'||d.status==='ongoing'||d.status==='processing'||d.status==='queued')return {state:'pending'};
  // Reversals or unfamiliar provider statuses need investigation, not a retry.
  return {state:'unknown'};
}
export class PaymentRequestError extends Error {
  constructor(message:string,public readonly code:'STOCK_UNAVAILABLE'|'CART_CHANGED'|'RESERVATION_EXPIRED'|'PAYMENT_CHECK_REQUIRED'|'UNKNOWN',public readonly reference:string|null=null){super(message);this.name='PaymentRequestError';}
}
export async function paymentRequest(path:'start'|'verify',data:object):Promise<unknown>{
  const response=await fetch(`/api/checkout/payment/${path}`,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(25000)});
  const result:unknown=await response.json();
  if(!response.ok){
    const body=result as {message?:unknown;code?:unknown;reference?:unknown}|null;
    const reference=typeof body?.reference==='string'&&referencePattern.test(body.reference)?body.reference:null;
    const code=path==='start'&&reference&&(response.status===409||response.status===503)&&body?.code==='PAYMENT_CHECK_REQUIRED'?'PAYMENT_CHECK_REQUIRED':
      path==='start'&&response.status===409&&(body?.code==='STOCK_UNAVAILABLE'||body?.code==='CART_CHANGED'||body?.code==='RESERVATION_EXPIRED')?body.code:'UNKNOWN';
    throw new PaymentRequestError(typeof body?.message==='string'?body.message:'We couldn’t check your payment. Please try again.',code,reference);
  }
  return result;
}
export const paymentStorageKey=(reference:string)=>`novamart-test-payment:${reference}`;
export const guestPaymentCartKey=(reference:string)=>`novamart-test-payment-cart:${reference}`;
export function finalizedTestOrder(value:unknown):boolean {
  if(!value||typeof value!=='object')return false;
  const v=value as {state?:unknown;orderFinalized?:unknown};
  return v.state==='success'&&v.orderFinalized===true;
}

// A verified failed/abandoned card transaction may be restarted in TEST mode
// after its own reservations have expired. This is not cancellation of the
// hosted payment link; never use this decision to authorize live-mode retries.
export function expiredTestRestartAllowed(input:{
  enabled:boolean;
  providerState:CheckedPayment['state'];
  reference:string;
  order:{status:string;payment_status:string;inventory_managed:boolean;inventory_finalized_at:string|null};
  attempt:{provider_reference:string;status:string;environment:string};
  itemIds:string[];
  holds:{order_item_id:string;status:string;expires_at:string}[];
  now:number;
}):boolean {
  const {enabled,providerState,reference,order,attempt,itemIds,holds,now}=input;
  if(!enabled||providerState!=='failed'||!referencePattern.test(reference)||!Number.isFinite(now))return false;
  if(order.status!=='pending_payment'||order.payment_status!=='unpaid'||order.inventory_managed!==true||order.inventory_finalized_at!==null)return false;
  if(attempt.provider_reference!==reference||attempt.environment!=='test'||!['pending','initialized'].includes(attempt.status))return false;
  if(!itemIds.length||new Set(itemIds).size!==itemIds.length||holds.length!==itemIds.length)return false;
  return itemIds.every(id=>{
    const matching=holds.filter(hold=>hold.order_item_id===id);
    if(matching.length!==1)return false;
    const hold=matching[0],expires=Date.parse(hold.expires_at);
    return ['held','released','expired'].includes(hold.status)&&Number.isFinite(expires)&&expires<=now;
  });
}

export type ExpiredPaymentCheck={state:'success'|'failed'|'pending'|'unknown';orderFinalized?:boolean;restartAllowed?:boolean};
export function expiredPaymentCheck(value:unknown):ExpiredPaymentCheck {
  if(!value||typeof value!=='object')return {state:'unknown'};
  const v=value as Partial<ExpiredPaymentCheck>;
  if(v.state==='success')return {state:'success',orderFinalized:v.orderFinalized===true};
  if(v.state==='failed')return {state:'failed',restartAllowed:v.restartAllowed===true};
  if(v.state==='pending')return {state:'pending'};
  return {state:'unknown'};
}
