import type { CartQuote } from '@/lib/cart/types';
import type { DeliveryDetails, ShippingMethod } from '../shipping/delivery';
export type OrderReceipt={orderNumber:string;totalKobo:number;status:'pending_payment';paymentStatus:'unpaid'};
export function orderLines(lines:CartQuote[]){return lines.map(line=>({productId:line.productId,variantId:line.variantId,quantity:line.quantity,expectedPrice:line.price})).sort((a,b)=>`${a.productId}:${a.variantId??''}`.localeCompare(`${b.productId}:${b.variantId??''}`));}
export function isOrderReceipt(value:unknown):value is OrderReceipt {if(!value||typeof value!=='object')return false;const r=value as Partial<OrderReceipt>;return typeof r.orderNumber==='string'&&/^NM-[A-F0-9]{32}$/.test(r.orderNumber)&&typeof r.totalKobo==='number'&&Number.isSafeInteger(r.totalKobo)&&r.totalKobo>0&&r.status==='pending_payment'&&r.paymentStatus==='unpaid';}
export class OrderError extends Error{constructor(message:string,public readonly code:string){super(message);}}
export async function submitOrder(userId:string|null,key:string,details:DeliveryDetails,shipping:ShippingMethod,lines:CartQuote[]):Promise<OrderReceipt>{
  const res=await fetch('/api/checkout/orders',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',body:JSON.stringify({userId,key,details,shipping,lines:orderLines(lines)}),signal:AbortSignal.timeout(25000)});
  const body:unknown=await res.json();
  if(!res.ok){const error=body as {message?:unknown;code?:unknown}|null;throw new OrderError(typeof error?.message==='string'?error.message:'We couldn’t prepare your order. Please try again.',typeof error?.code==='string'?error.code:'UNKNOWN');}
  if(!isOrderReceipt(body))throw new OrderError('We couldn’t confirm your order. Please try again.','UNKNOWN');
  return body;
}
// Only an opaque retry key is stored, never contact or delivery details.
export function orderAttemptKey(scope:string,storage:Pick<Storage,'getItem'|'setItem'>,fresh:()=>string){const name=`novamart-checkout-attempt-v1:${scope}`;const old=storage.getItem(name);if(old&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(old))return old;const key=fresh();storage.setItem(name,key);return key;}
export function resetOrderAttempt(scope:string,storage:Pick<Storage,'removeItem'>){storage.removeItem(`novamart-checkout-attempt-v1:${scope}`);}

// A late callback must not clear a newer checkout attempt.
export function resetMatchingOrderAttempt(scope:string,key:string,storage:Pick<Storage,'getItem'|'removeItem'>){
  const name=`novamart-checkout-attempt-v1:${scope}`;
  if(storage.getItem(name)===key)storage.removeItem(name);
}

// Read the exact retry key without creating a new one. A receipt must always
// use the key submitted to the order API, not whatever key exists later.
export function storedOrderAttempt(scope:string,storage:Pick<Storage,'getItem'>):string|null {
  return storage.getItem(`novamart-checkout-attempt-v1:${scope}`);
}

// Called only following a definite stock rejection or a verified eligible
// expired TEST checkout. Retain any newer attempt (including its idempotency
// protection); rotate the matching retired attempt or an already-cleared one.
export function rotateRejectedOrderAttempt(
  scope:string,
  retiredKey:string,
  storage:Pick<Storage,'getItem'|'setItem'>,
  fresh:()=>string
):string {
  const name=`novamart-checkout-attempt-v1:${scope}`;
  const uuidV4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if(!uuidV4.test(retiredKey))throw Error('Invalid checkout attempt');
  const current=storage.getItem(name);
  if(current!==null&&current!==retiredKey){
    if(!uuidV4.test(current))throw Error('Invalid current checkout attempt');
    return current;
  }
  const next=fresh();
  if(!uuidV4.test(next)||next===retiredKey)throw Error('Could not create a new checkout attempt');
  storage.setItem(name,next);
  if(storage.getItem(name)!==next)throw Error('Could not save the new checkout attempt');
  return next;
}
