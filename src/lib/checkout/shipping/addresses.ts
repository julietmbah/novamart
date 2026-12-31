import { blankDelivery, deliveryError, normalizeNigerianDeliveryPhone, type DeliveryDetails } from './delivery';
export type SavedAddress={id:string;label:string;recipient_name:string;phone:string;address_line1:string;address_line2:string|null;city:string;state:string;postal_code:string|null;is_default:boolean};
export type CustomerDetails={userId:string;email:string;name:string;phone:string;addresses:SavedAddress[]};
export type AddressAction={kind:'add';label:string;details:DeliveryDetails}|{kind:'edit';id:string;label:string;details:DeliveryDetails}|{kind:'delete'|'default';id:string};
export type CheckoutHandoff={userId:string;details:DeliveryDetails};
export function addressDetails(address:SavedAddress,email:string):DeliveryDetails{return {email,name:address.recipient_name,phone:normalizeNigerianDeliveryPhone(address.phone),address1:address.address_line1,address2:address.address_line2??'',city:address.city,state:address.state,postal:address.postal_code??''};}
export function initialDetails(customer:CustomerDetails|null,handoff:CheckoutHandoff|null):DeliveryDetails{
  if(!customer)return {...blankDelivery};
  if(handoff?.userId===customer.userId&&handoff.details.email.trim().toLowerCase()===customer.email.toLowerCase())return {...handoff.details,phone:normalizeNigerianDeliveryPhone(handoff.details.phone)};
  const preferred=customer.addresses.find(a=>a.is_default);
  return preferred?addressDetails(preferred,customer.email):{...blankDelivery,email:customer.email,name:customer.name,phone:normalizeNigerianDeliveryPhone(customer.phone)};
}
export function addressError(label:string,details:DeliveryDetails){return !label.trim()||label.trim().length>50?'Enter a name for this address (up to 50 characters).':deliveryError({...details,email:'address@example.com'});}
export async function loadCustomer(userId:string,signal?:AbortSignal):Promise<CustomerDetails>{
  const response=await fetch('/api/checkout/customer?userId='+encodeURIComponent(userId),{cache:'no-store',signal});
  if(!response.ok)throw new Error('We couldn’t load your saved details. Please try again.');
  const data=await response.json() as CustomerDetails;
  if(data.userId!==userId||!Array.isArray(data.addresses))throw new Error('Please sign in again.');
  return data;
}
export async function changeAddress(userId:string,action:AddressAction){
  const response=await fetch('/api/checkout/customer',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({userId,action}),cache:'no-store'});
  if(!response.ok){const data=await response.json().catch(()=>null);throw new Error(typeof data?.message==='string'?data.message:'We couldn’t update your address. Please try again.');}
}
