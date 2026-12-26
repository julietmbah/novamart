// Safe customer projection. No staff attribution, private history or write controls.
import type { OrderStatus } from "./order-history";

export const deliveryStages=["confirmed","processing","shipped","delivered"] as const;
export type DeliveryStage=typeof deliveryStages[number];
export const deliveryProviders={novamart_demo:"NovaMart delivery (test)",courier_demo:"Demo courier",collection_demo:"Collection (test)"} as const;
export type CustomerShipment={provider:keyof typeof deliveryProviders;trackingReference:string;estimatedDelivery:string};
export type CustomerTracking={shipment:CustomerShipment|null;events:{processingAt:string|null;shippedAt:string|null;deliveredAt:string|null;cancelledAt:string|null}};
export const hasDeliveryProgress=(status:OrderStatus):status is DeliveryStage=>deliveryStages.some(s=>s===status);

function record(value:unknown,keys:readonly string[]):Record<string,unknown>|null{
  if(!value||typeof value!=="object"||Array.isArray(value))return null;
  const r=value as Record<string,unknown>;
  return Object.keys(r).length===keys.length&&keys.every(k=>Object.hasOwn(r,k))?r:null;
}
function validDate(value:unknown):value is string{
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const d=new Date(value+"T00:00:00Z");
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;
}
function timestamp(value:unknown):value is string{
  return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)&&Number.isFinite(Date.parse(value));
}
export function parseCustomerTracking(value:unknown,status:OrderStatus,testMode:boolean):CustomerTracking|null{
  const r=record(value,["shipment","events"]);
  if(!r)return null;
  const e=record(r.events,["processingAt","shippedAt","deliveredAt","cancelledAt"]);
  if(!e)return null;
  const {processingAt,shippedAt,deliveredAt,cancelledAt}=e;
  if(!(processingAt===null||timestamp(processingAt))||!(shippedAt===null||timestamp(shippedAt))||
    !(deliveredAt===null||timestamp(deliveredAt))||!(cancelledAt===null||timestamp(cancelledAt)))return null;
  if(processingAt!==null&&!["processing","shipped","delivered"].includes(status)||
    shippedAt!==null&&!["shipped","delivered"].includes(status)||
    deliveredAt!==null&&status!=="delivered"||cancelledAt!==null&&status!=="cancelled")return null;
  if(processingAt&&shippedAt&&Date.parse(processingAt)>Date.parse(shippedAt)||
     shippedAt&&deliveredAt&&Date.parse(shippedAt)>Date.parse(deliveredAt)||
     processingAt&&deliveredAt&&Date.parse(processingAt)>Date.parse(deliveredAt))return null;
  let shipment:CustomerShipment|null=null;
  if(r.shipment!==null){
    const s=record(r.shipment,["provider","trackingReference","estimatedDelivery"]);
    if(!s||!testMode||!hasDeliveryProgress(status)||typeof s.provider!=="string"||
      !Object.hasOwn(deliveryProviders,s.provider)||typeof s.trackingReference!=="string"||
      !/^[A-Z0-9][A-Z0-9-]{2,39}$/.test(s.trackingReference)||!validDate(s.estimatedDelivery))return null;
    shipment={provider:s.provider as CustomerShipment["provider"],trackingReference:s.trackingReference,estimatedDelivery:s.estimatedDelivery};
  }
  return {shipment,events:{processingAt,shippedAt,deliveredAt,cancelledAt}};
}
export type TrackingStep={id:string;label:string;at:string|null;state:"done"|"current"|"next"};
const stageLabels=["Order confirmed","Preparing your order","Shipped","Delivered"] as const;
const specialLabels:Record<Exclude<OrderStatus,DeliveryStage>,string>={
  unpaid:"Payment incomplete",cancelled:"Order cancelled",expired:"Order expired",
  refunded:"Refunded",partially_refunded:"Partially refunded",review_required:"Order under review",
};
export const trackingMessages:Record<OrderStatus,string>={
  confirmed:"Your order has been confirmed. Preparation is next.",
  processing:"Your order is being prepared for delivery.",
  shipped:"Your order has been marked as shipped.",
  delivered:"Your order has been marked as delivered.",
  unpaid:"Payment is incomplete. Delivery has not started.",
  cancelled:"This order was cancelled. No delivery is planned.",
  expired:"This order expired before completion. No delivery is planned.",
  refunded:"A refund is recorded for this order. Delivery updates are not shown.",
  partially_refunded:"A partial refund is recorded for this order. Delivery updates are not shown.",
  review_required:"This order needs a review. Delivery updates are paused.",
};
export function trackingSteps(status:OrderStatus,createdAt:string,paidAt:string|null,tracking:CustomerTracking|null):TrackingStep[]{
  const steps:TrackingStep[]=[{id:"placed",label:"Order placed",at:timestamp(createdAt)?createdAt:null,state:"done"}];
  if(hasDeliveryProgress(status)){
    const idx=deliveryStages.indexOf(status);
    const dates=[timestamp(paidAt)?paidAt:null,tracking?.events.processingAt??null,tracking?.events.shippedAt??null,tracking?.events.deliveredAt??null];
    deliveryStages.forEach((id,i)=>steps.push({id,label:stageLabels[i],at:i<=idx?dates[i]:null,state:i<idx||status==="delivered"?"done":i===idx?"current":"next"}));
  }else{
    // Keep non-delivery outcomes separate; do not imply a parcel is on its way.
    if(timestamp(paidAt))steps.push({id:"payment",label:"Payment recorded",at:paidAt,state:"done"});
    steps.push({id:status,label:specialLabels[status],at:status==="cancelled"?tracking?.events.cancelledAt??null:null,state:"current"});
  }
  return steps;
}
export function deliveryDate(value:string):string{
  // The estimate is a calendar date, not a midnight instant in the user's timezone.
  return new Intl.DateTimeFormat("en-NG",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(value+"T00:00:00Z"));
}
