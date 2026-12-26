import { type AdminAccess } from "../auth/access";
import { isAdminOrderId,normalizeOrderSearch,orderPageSizes } from "../orders/orders";
import { canManageOrders,parseOrderManagement,type OrderManagement } from "../orders/order-management";

export const fulfilmentStatuses=["confirmed","processing","shipped","delivered"] as const;
export const editableStatuses=["confirmed","processing","shipped"] as const;
export const providers=["novamart_demo","courier_demo","collection_demo"] as const;
export const providerLabels={novamart_demo:"NovaMart demo delivery",courier_demo:"Simulated courier",collection_demo:"Simulated collection"} as const;
export type Provider=typeof providers[number];
export type FulfilmentStatus=typeof fulfilmentStatuses[number];
export type FulfilmentQuery={q:string;status:"all"|FulfilmentStatus;tracking:"all"|"recorded"|"missing";page:number;size:typeof orderPageSizes[number]};
export const defaultFulfilmentQuery:FulfilmentQuery={q:"",status:"all",tracking:"all",page:1,size:10};
export type ShipmentDetails={provider:Provider;trackingReference:string;estimatedDelivery:string};
export type Shipment=ShipmentDetails&{revision:number;updatedAt:string};
export type ShipmentHistory=ShipmentDetails&{revision:number;actorRole:"super_admin"|"store_admin"|"order_manager";at:string};
export type OrderFulfilment={management:OrderManagement;shipment:Shipment|null;history:ShipmentHistory[];canEdit:boolean;today:string};
export type ShipmentCommand=Pick<ShipmentDetails,"provider"|"estimatedDelivery">&{expectedStatus:typeof editableStatuses[number];expectedUpdatedAt:string;expectedRevision:number};
export type FulfilmentRow={id:string;reference:string;status:FulfilmentStatus;state:string;createdAt:string}&(ShipmentDetails|{provider:null;trackingReference:null;estimatedDelivery:null});
export type FulfilmentList={counts:Record<FulfilmentStatus,number>;total:number;page:number;pages:number;pageSize:FulfilmentQuery["size"];rows:FulfilmentRow[]};
const invalid=():never=>{throw Error("Invalid fulfilment information.");};
function record(value:unknown,keys:readonly string[]):Record<string,unknown>{
  if(!value||typeof value!=="object"||Array.isArray(value))return invalid();
  const v=value as Record<string,unknown>;
  if(Object.keys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k)))return invalid();
  return v;
}
function choice<T extends string|number>(value:unknown,values:readonly T[]):T{
  if(!values.includes(value as T))return invalid();return value as T;
}
function number(value:unknown,min=0,max=Number.MAX_SAFE_INTEGER):number{
  if(typeof value!=="number"||!Number.isSafeInteger(value)||value<min||value>max)return invalid();return value;
}
function text(value:unknown,max:number):string{
  if(typeof value!=="string"||!value.trim()||Array.from(value).length>max)return invalid();return value;
}
function timestamp(value:unknown):string{
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value)))return invalid();
  return value;
}
export function validDate(value:unknown):value is string{
  return typeof value==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+"T00:00:00Z"))&&new Date(value+"T00:00:00Z").toISOString().slice(0,10)===value;
}
function date(value:unknown):string{if(!validDate(value))return invalid();return value;}
export const trackingPattern=/^[A-Z0-9][A-Z0-9-]{2,39}$/;
function details(v:Record<string,unknown>):ShipmentDetails{
  const trackingReference=text(v.trackingReference,40);
  if(!trackingPattern.test(trackingReference)||trackingReference!==trackingReference.trim())return invalid();
  return {provider:choice(v.provider,providers),trackingReference,estimatedDelivery:date(v.estimatedDelivery)};
}
export function plusDays(value:string,days:number):string{
  const d=new Date(date(value)+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);
}
export const formatDeliveryDate=(value:string)=>new Intl.DateTimeFormat("en-NG",{dateStyle:"medium",timeZone:"UTC"}).format(new Date(date(value)+"T00:00:00Z"));
export function parseShipmentCommand(value:unknown):ShipmentCommand{
  const v=record(value,["provider","estimatedDelivery","expectedStatus","expectedUpdatedAt","expectedRevision"]);
  return {provider:choice(v.provider,providers),estimatedDelivery:date(v.estimatedDelivery),expectedStatus:choice(v.expectedStatus,editableStatuses),expectedUpdatedAt:timestamp(v.expectedUpdatedAt),expectedRevision:number(v.expectedRevision,0,999999)};
}
export function shipmentRpcArgs(id:string,v:ShipmentCommand){
  if(!isAdminOrderId(id))return invalid();
  return {p_order_id:id,p_expected_status:v.expectedStatus,p_expected_updated_at:v.expectedUpdatedAt,p_expected_revision:v.expectedRevision,
    p_provider:v.provider,p_estimated_delivery:v.estimatedDelivery};
}
export function parseOrderFulfilment(value:unknown,id:string,access:AdminAccess):OrderFulfilment{
  const v=record(value,["management","shipment","history","canEdit","today"]),management=parseOrderManagement(v.management,id,access);
  const canEdit=canManageOrders(access)&&management.control.nextStatus!==null&&management.control.nextStatus!=="cancelled";
  if(v.canEdit!==canEdit)return invalid();
  const s=v.shipment===null?null:record(v.shipment,["provider","trackingReference","estimatedDelivery","revision","updatedAt"]);
  const shipment=s?{...details(s),revision:number(s.revision,1,1000000),updatedAt:timestamp(s.updatedAt)}:null;
  if(!Array.isArray(v.history)||v.history.length>25)return invalid();
  const history=v.history.map((entry):ShipmentHistory=>{
    const h=record(entry,["provider","trackingReference","estimatedDelivery","revision","actorRole","at"]);
    return {...details(h),revision:number(h.revision,1,1000000),actorRole:choice(h.actorRole,["super_admin","store_admin","order_manager"]),at:timestamp(h.at)};
  });
  if(history.length!==Math.min(shipment?.revision??0,25)||history.some((h,i)=>h.revision!==(shipment?.revision??0)-i)
    ||shipment&&(history[0]?.provider!==shipment.provider||history[0]?.trackingReference!==shipment.trackingReference||
      history[0]?.estimatedDelivery!==shipment.estimatedDelivery||history[0]?.at!==shipment.updatedAt))return invalid();
  return {management,shipment,history,canEdit,today:date(v.today)};
}
export function parseFulfilmentQuery(value:unknown):FulfilmentQuery{
  const v=record(value,["q","status","tracking","page","size"]);
  if(typeof v.q!=="string"||v.q!==normalizeOrderSearch(v.q))return invalid();
  return {q:v.q,status:choice(v.status,["all",...fulfilmentStatuses]),tracking:choice(v.tracking,["all","recorded","missing"]),page:number(v.page,1,1000000),size:choice(v.size,orderPageSizes)};
}
export function fulfilmentRpcArgs(v:FulfilmentQuery){return {p_query:v.q,p_status:v.status,p_tracking:v.tracking,p_page:v.page,p_page_size:v.size};}
export function parseFulfilmentList(value:unknown,query:FulfilmentQuery):FulfilmentList{
  const v=record(value,["counts","total","page","pages","pageSize","rows"]),c=record(v.counts,fulfilmentStatuses);
  const counts={confirmed:number(c.confirmed),processing:number(c.processing),shipped:number(c.shipped),delivered:number(c.delivered)};
  const total=number(v.total),page=number(v.page,1),pages=number(v.pages,1);
  if(v.pageSize!==query.size||total>Object.values(counts).reduce((a,b)=>a+b,0)||pages!==Math.max(1,Math.ceil(total/query.size))||page!==Math.min(query.page,pages)
    ||!Array.isArray(v.rows)||v.rows.length!==Math.min(query.size,Math.max(0,total-(page-1)*query.size)))return invalid();
  const rows=v.rows.map((entry):FulfilmentRow=>{
    const r=record(entry,["id","reference","status","state","createdAt","provider","trackingReference","estimatedDelivery"]);
    if(!isAdminOrderId(r.id))return invalid();
    const shipment=r.provider===null&&r.trackingReference===null&&r.estimatedDelivery===null?null:details(r);
    const status=choice(r.status,fulfilmentStatuses);
    if(query.status!=="all"&&query.status!==status||query.tracking==="recorded"&&!shipment||query.tracking==="missing"&&shipment)return invalid();
    return {id:r.id,reference:text(r.reference,150),status,state:text(r.state,100),createdAt:timestamp(r.createdAt),...(shipment??{provider:null,trackingReference:null,estimatedDelivery:null})};
  });
  if(new Set(rows.map(r=>r.id)).size!==rows.length)return invalid();
  return {counts,total,page,pages,pageSize:query.size,rows};
}
export function fulfilmentFailure(error:{code?:string;message?:string}){
  if(error.code==="42501")return {status:403,message:"You do not have permission to edit delivery details."};
  if(error.code==="P0002")return {status:404,message:"This order could not be found."};
  if(error.code==="23505")return {status:409,message:"We couldn’t create a tracking reference. Refresh the order and try again."};
  if(["40001","40P01","55P03"].includes(error.code??""))return {status:409,message:"This order or its delivery details have changed. Refresh the order to see the latest information before editing."};
  if(error.code==="22023"){
    const message=error.message==="ADMIN_FULFILMENT_INVALID_DATE"?"Choose an estimated delivery date between today and 90 days from now.":
      error.message==="ADMIN_FULFILMENT_NO_CHANGE"?"Nothing has changed. Choose a new delivery provider or date.":
      "Delivery details can only be changed before delivery is complete, after payment and stock have been checked. Refresh the order before trying again.";
    return {status:409,message};
  }
  return {status:503,message:"We couldn’t check whether the delivery details were saved. Refresh the order before trying again."};
}
