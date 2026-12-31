export const NIGERIAN_STATES = ["Abia","Adamawa","Akwa Ibom","Anambra","Bauchi","Bayelsa","Benue","Borno","Cross River","Delta","Ebonyi","Edo","Ekiti","Enugu","FCT","Gombe","Imo","Jigawa","Kaduna","Kano","Katsina","Kebbi","Kogi","Kwara","Lagos","Nasarawa","Niger","Ogun","Ondo","Osun","Oyo","Plateau","Rivers","Sokoto","Taraba","Yobe","Zamfara"] as const;
export type ShippingMethod = { id:string; code:string; name:string; description:string|null; fee_kobo:number; currency:"NGN"; destination_state:string|null; min_delivery_days:number; max_delivery_days:number };
export type DeliveryDetails = {email:string; name:string; phone:string; address1:string; address2:string; city:string; state:string; postal:string};
export const blankDelivery:DeliveryDetails = {email:"",name:"",phone:"",address1:"",address2:"",city:"",state:"",postal:""};
export function normalizeState(value:string) { const normalized=value.trim().toLowerCase(); return ["abuja","federal capital territory","fct abuja","abuja fct"].includes(normalized)?"fct":normalized; }
export function canonicalDeliveryState(value:string) {
  return NIGERIAN_STATES.find(state=>normalizeState(state)===normalizeState(value))??null;
}
export function eligibleShipping(methods:ShippingMethod[],state:string) {
  const destination=canonicalDeliveryState(state);
  if(!destination)return [];
  return methods.filter(m=>m.destination_state===null||normalizeState(m.destination_state)===normalizeState(destination));
}
export function validShippingMethod(value:unknown):value is ShippingMethod {
  if(!value||typeof value!=="object")return false;
  const m=value as Partial<ShippingMethod>;
  return typeof m.id==="string"&&m.id.length>0&&typeof m.code==="string"&&typeof m.name==="string"&&m.name.trim().length>0&&
    (m.description===null||typeof m.description==="string")&&m.currency==="NGN"&&
    (m.destination_state===null||(typeof m.destination_state==="string"&&canonicalDeliveryState(m.destination_state)!==null))&&
    typeof m.fee_kobo==="number"&&Number.isSafeInteger(m.fee_kobo)&&m.fee_kobo>=0&&
    typeof m.min_delivery_days==="number"&&Number.isSafeInteger(m.min_delivery_days)&&m.min_delivery_days>=0&&
    typeof m.max_delivery_days==="number"&&Number.isSafeInteger(m.max_delivery_days)&&m.max_delivery_days>=m.min_delivery_days;
}
export function sameDeliveryOption(previous:ShippingMethod,current:ShippingMethod|undefined) {
  return Boolean(current&&previous.id===current.id&&previous.code===current.code&&previous.name===current.name&&
    previous.description===current.description&&previous.fee_kobo===current.fee_kobo&&previous.currency===current.currency&&
    previous.destination_state===current.destination_state&&previous.min_delivery_days===current.min_delivery_days&&previous.max_delivery_days===current.max_delivery_days);
}
export function deliveryEstimate(method:ShippingMethod) {
  const {min_delivery_days:min,max_delivery_days:max}=method;
  if(min===0&&max===0)return "Same-day delivery";
  if(min===max)return `Estimated delivery: ${min} ${min===1?"day":"days"}`;
  return min===0?`Estimated delivery: today to ${max} ${max===1?"day":"days"}`:`Estimated delivery: ${min}–${max} days`;
}
export async function loadDeliveryOptions(state:string,signal?:AbortSignal):Promise<ShippingMethod[]> {
  const destination=canonicalDeliveryState(state);
  if(!destination)throw new Error("Choose your delivery state.");
  const response=await fetch(`/api/checkout/shipping?state=${encodeURIComponent(destination)}`,{cache:"no-store",signal});
  if(!response.ok)throw new Error("We couldn’t load delivery options. Please try again.");
  const data:unknown=await response.json();
  if(!data||typeof data!=="object"||!("methods" in data)||!Array.isArray(data.methods)||!data.methods.every(validShippingMethod))throw new Error("We couldn’t load delivery options. Please try again.");
  return eligibleShipping(data.methods,destination);
}
// Delivery is exclusively within Nigeria. Accept local and international paste/autofill,
// but never truncate an invalid number or silently convert another country code.
export const NIGERIAN_PHONE_PREFIX = "+234";
export function nigerianNationalDigits(value:string):string|null {
  const text=value.trim();
  if(!text)return "";
  if(text.length>32||!/^\+?[0-9\s()-]+$/.test(text))return null;
  let digits=text.replace(/\D/g,"");
  if(text.startsWith("+")){
    if(!digits.startsWith("234"))return null;
    digits=digits.slice(3);
  }else if(digits.startsWith("00234")){
    digits=digits.slice(5);
  }else if(digits.length>=13&&digits.startsWith("234")){
    digits=digits.slice(3);
  }
  // The domestic trunk zero is not part of an international Nigerian number.
  if(digits.startsWith("0"))digits=digits.slice(1);
  return digits.length<=10&&!digits.startsWith("0")?digits:null;
}
export function normalizeNigerianDeliveryPhone(value:string):string {
  const digits=nigerianNationalDigits(value);
  return digits?NIGERIAN_PHONE_PREFIX+digits:"";
}
export function validNigerianDeliveryPhone(value:string):boolean {
  const digits=nigerianNationalDigits(value);
  return digits!==null&&/^[1-9][0-9]{9}$/.test(digits);
}
export function deliveryError(details:DeliveryDetails):string|null {
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email.trim())||details.email.trim().length>254)return "Enter a valid email address.";
  if(!details.name.trim()||details.name.trim().length>120)return "Enter the full name of the person receiving the order.";
  if(!validNigerianDeliveryPhone(details.phone))return "Enter a Nigerian phone number with 10 digits after +234, without the leading zero.";
  if(!details.address1.trim()||details.address1.trim().length>250||details.address2.length>250)return "Enter your house number and street name, and check your address details.";
  if(!details.city.trim()||details.city.trim().length>100)return "Enter your city or town.";
  if(!NIGERIAN_STATES.some(s=>s===details.state))return "Choose the state where your order should be delivered.";
  if(details.postal.length>20)return "Enter a valid postal code.";
  return null;
}
