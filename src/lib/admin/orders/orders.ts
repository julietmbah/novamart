import { can, type AdminAccess } from "../auth/access";
import { orderStatuses, paymentStatuses, formatAnalyticsMoney } from "../analytics/analytics";

export {orderStatuses,paymentStatuses};
export const orderCustomerTypes = ["account","guest"] as const;
export const orderSorts = ["newest","oldest","total_desc","total_asc"] as const;
export const orderPeriods = [0,7,30,90] as const;
export const orderPageSizes = [10,20,50] as const;
export type AdminOrderStatus = typeof orderStatuses[number];
export type AdminPaymentStatus = typeof paymentStatuses[number];
export type OrderCustomerType = typeof orderCustomerTypes[number];
export type OrderListQuery = {
  q:string; status:"all"|AdminOrderStatus; payment:"all"|AdminPaymentStatus;
  customer:"all"|OrderCustomerType; days:typeof orderPeriods[number]; sort:typeof orderSorts[number];
  page:number; size:typeof orderPageSizes[number];
};
export const defaultOrderQuery:OrderListQuery = {q:"",status:"all",payment:"all",customer:"all",days:0,sort:"newest",page:1,size:10};
export const orderStatusLabels:Record<AdminOrderStatus,string> = {pending_payment:"Pending payment",confirmed:"Confirmed",processing:"Processing",shipped:"Shipped",delivered:"Delivered",cancelled:"Cancelled",expired:"Expired"};
export const paymentStatusLabels:Record<AdminPaymentStatus,string> = {unpaid:"Unpaid",paid:"Paid",refunded:"Refunded",partially_refunded:"Partially refunded",review_required:"Review required"};
export const customerTypeLabels:Record<OrderCustomerType,string> = {account:"Customer account",guest:"Guest / no linked account"};

export function canReadOrders(access:AdminAccess|null):boolean {
  return can(access,"dashboard.read") && (can(access,"orders.read") || can(access,"orders.manage"));
}

const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isAdminOrderId = (value:unknown):value is string => typeof value==="string" && uuidPattern.test(value);
export function normalizeOrderSearch(value:string) {return Array.from(value.replace(/[\u0000-\u001f\u007f-\u009f]/g,"").trim()).slice(0,100).join("");}
const invalid = ():never => {throw new Error("Invalid administrator order data");};
function record(value:unknown, keys:readonly string[]):Record<string,unknown> {
  if(!value || typeof value!=="object" || Array.isArray(value)) return invalid();
  const row=value as Record<string,unknown>;
  if(Object.keys(row).length!==keys.length || !keys.every(k=>Object.hasOwn(row,k))) return invalid();
  return row;
}
function choice<T extends string|number>(value:unknown, choices:readonly T[]):T{
  if(!choices.includes(value as T)) return invalid();return value as T;
}
function count(value:unknown):number {
  if(typeof value!=="number" || !Number.isSafeInteger(value) || value<0)return invalid();
  return value;
}
function text(value:unknown,max:number,empty=false):string {
  if(typeof value!=="string" || Array.from(value).length>max || (!empty&&!value.trim()))return invalid();return value;
}
function nullableText(value:unknown,max:number):string|null {return value===null?null:text(value,max,true);}
function date(value:unknown):string {
  const s=text(value,50);
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(s)||!Number.isFinite(Date.parse(s)))return invalid();return s;
}
function money(value:unknown):string {
  if(typeof value!=="string" || !/^(0|[1-9][0-9]{0,18})$/.test(value) || BigInt(value)>BigInt("9223372036854775807"))return invalid();return value;
}
function uuid(value:unknown):string {if(!isAdminOrderId(value))return invalid();return value.toLowerCase();}
function bool(value:unknown):boolean{if(typeof value!=="boolean")return invalid();return value;}
function array(value:unknown,max:number):unknown[]{if(!Array.isArray(value)||value.length>max)return invalid();return value;}

// The POST endpoint accepts only the exact typed request, never caller-selected fields or owners.
export function parseOrderListQuery(value:unknown):OrderListQuery {
  const v=record(value,["q","status","payment","customer","days","sort","page","size"]);
  const q=text(v.q,100,true);
  if(q!==normalizeOrderSearch(q))return invalid();
  const page=count(v.page);if(page<1||page>1000000)return invalid();
  return {q,status:choice(v.status,["all",...orderStatuses]),payment:choice(v.payment,["all",...paymentStatuses]),
    customer:choice(v.customer,["all",...orderCustomerTypes]),days:choice(v.days,orderPeriods),
    sort:choice(v.sort,orderSorts),page,size:choice(v.size,orderPageSizes)};
}
export function orderListRpcArgs(query:OrderListQuery) {
  return {p_query:query.q,p_status:query.status,p_payment:query.payment,p_customer:query.customer,
    p_days:query.days,p_sort:query.sort,p_page:query.page,p_page_size:query.size};
}

export type AdminOrderRow = {id:string;reference:string;recipientName:string;customerType:OrderCustomerType;
  createdAt:string;status:AdminOrderStatus;paymentStatus:AdminPaymentStatus;totalKobo:string;units:number};
export type AdminOrderList = {currency:"NGN";counts:{total:number;pendingPayment:number;paid:number;delivered:number};total:number;page:number;pages:number;pageSize:OrderListQuery["size"];rows:AdminOrderRow[]};
const rowKeys=["id","reference","recipientName","customerType","createdAt","status","paymentStatus","totalKobo","units"];
function parseRow(v:Record<string,unknown>):AdminOrderRow{
  const totalKobo=money(v.totalKobo);if(totalKobo==="0")return invalid();
  return {id:uuid(v.id),reference:text(v.reference,150),recipientName:text(v.recipientName,120),
    customerType:choice(v.customerType,orderCustomerTypes),createdAt:date(v.createdAt),
    status:choice(v.status,orderStatuses),paymentStatus:choice(v.paymentStatus,paymentStatuses),totalKobo,units:count(v.units)};
}
export function parseAdminOrderList(value:unknown,query:OrderListQuery):AdminOrderList{
  const v=record(value,["currency","counts","total","page","pages","pageSize","rows"]);
  if(v.currency!=="NGN"||v.pageSize!==query.size)return invalid();
  const c=record(v.counts,["total","pendingPayment","paid","delivered"]);
  const counts={total:count(c.total),pendingPayment:count(c.pendingPayment),paid:count(c.paid),delivered:count(c.delivered)};
  const total=count(v.total),page=count(v.page),pages=count(v.pages);
  if(total>counts.total||counts.pendingPayment>counts.total||counts.paid>counts.total||counts.delivered>counts.total||
    pages!==Math.max(1,Math.ceil(total/query.size))||page!==Math.min(query.page,pages)||
    (query.status==="pending_payment"&&total>counts.pendingPayment)||(query.status==="delivered"&&total>counts.delivered)||
    (query.payment==="paid"&&total>counts.paid))return invalid();
  const rows=array(v.rows,query.size).map(value=>{
    const row=parseRow(record(value,rowKeys));
    if((query.status!=="all"&&row.status!==query.status)||(query.payment!=="all"&&row.paymentStatus!==query.payment)||
      (query.customer!=="all"&&row.customerType!==query.customer))return invalid();
    return row;
  });
  if(rows.length!==Math.min(query.size,Math.max(0,total-(page-1)*query.size))||new Set(rows.map(r=>r.id)).size!==rows.length||
    new Set(rows.map(r=>r.reference)).size!==rows.length)return invalid();
  // Milliseconds are sufficient for the primary comparison; PostgreSQL may
  // distinguish finer timestamp precision, so don't compare tie-break IDs here.
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i];
    if(query.sort==="oldest"&&Date.parse(a.createdAt)>Date.parse(b.createdAt)||
      query.sort==="newest"&&Date.parse(a.createdAt)<Date.parse(b.createdAt)||
      query.sort==="total_desc"&&BigInt(a.totalKobo)<BigInt(b.totalKobo)||
      query.sort==="total_asc"&&BigInt(a.totalKobo)>BigInt(b.totalKobo))return invalid();
  }
  return {currency:"NGN",counts,total,page,pages,pageSize:query.size,rows};
}

export type AdminOrderItem={id:string;name:string;sku:string;options:Record<string,string>;quantity:number;unitPriceKobo:string;lineTotalKobo:string};
export type AdminOrderDetail=AdminOrderRow&{currency:"NGN";contactEmail:string;phone:string;
  delivery:{address1:string;address2:string|null;city:string;state:string;postalCode:string|null;countryCode:"NG";shippingMethod:string};
  updatedAt:string;paidAt:string|null;subtotalKobo:string;shippingKobo:string;lineCount:number;items:AdminOrderItem[];
  snapshotMatchesSubtotal:boolean;payment:{attemptCount:number;mode:"none"|"test"|"live"|"mixed"};
  inventory:{managed:boolean;finalizedAt:string|null;heldUnits:number}};
function options(value:unknown):Record<string,string>{
  if(!value||typeof value!=="object"||Array.isArray(value))return invalid();
  return Object.fromEntries(Object.entries(value).map(([k,v])=>[text(k,100,true),text(v,200,true)]));
}
export function parseAdminOrderDetail(value:unknown,id:string):AdminOrderDetail{
  const v=record(value,[...rowKeys,"currency","contactEmail","phone","delivery","updatedAt","paidAt","subtotalKobo","shippingKobo",
    "lineCount","items","snapshotMatchesSubtotal","payment","inventory"]);
  const row=parseRow(v);
  if(row.id!==id.toLowerCase()||v.currency!=="NGN")return invalid();
  const subtotalKobo=money(v.subtotalKobo),shippingKobo=money(v.shippingKobo);
  if(subtotalKobo==="0"||BigInt(subtotalKobo)+BigInt(shippingKobo)!==BigInt(row.totalKobo))return invalid();
  const d=record(v.delivery,["address1","address2","city","state","postalCode","countryCode","shippingMethod"]);
  if(d.countryCode!=="NG")return invalid();
  const delivery={address1:text(d.address1,250),address2:nullableText(d.address2,250),city:text(d.city,100),state:text(d.state,100),
    postalCode:nullableText(d.postalCode,20),countryCode:"NG" as const,shippingMethod:text(d.shippingMethod,100)};
  const p=record(v.payment,["attemptCount","mode"]),attemptCount=count(p.attemptCount);
  const mode=choice(p.mode,["none","test","live","mixed"] as const);
  if((attemptCount===0)!==(mode==="none")||(mode==="mixed"&&attemptCount<2))return invalid();
  const r=record(v.inventory,["managed","finalizedAt","heldUnits"]);
  const inventory={managed:bool(r.managed),finalizedAt:r.finalizedAt===null?null:date(r.finalizedAt),heldUnits:count(r.heldUnits)};
  const lineCount=count(v.lineCount),snapshotMatchesSubtotal=bool(v.snapshotMatchesSubtotal);
  const items=array(v.items,100).map(value=>{
    const i=record(value,["id","name","sku","options","quantity","unitPriceKobo","lineTotalKobo"]);
    const quantity=count(i.quantity),unitPriceKobo=money(i.unitPriceKobo),lineTotalKobo=money(i.lineTotalKobo);
    if(quantity<1||quantity>99||unitPriceKobo==="0"||BigInt(unitPriceKobo)*BigInt(quantity)!==BigInt(lineTotalKobo))return invalid();
    return {id:uuid(i.id),name:text(i.name,200),sku:text(i.sku,500),options:options(i.options),quantity,unitPriceKobo,lineTotalKobo};
  });
  const shownUnits=items.reduce((sum,i)=>sum+i.quantity,0);
  if(items.length!==Math.min(lineCount,100)||new Set(items.map(i=>i.id)).size!==items.length||shownUnits>row.units||
    (items.length===lineCount&&(shownUnits!==row.units||(items.reduce((sum,i)=>sum+BigInt(i.lineTotalKobo),BigInt(0))===BigInt(subtotalKobo))!==snapshotMatchesSubtotal)))return invalid();
  return {...row,currency:"NGN",contactEmail:text(v.contactEmail,254),phone:text(v.phone,32),delivery,updatedAt:date(v.updatedAt),
    paidAt:v.paidAt===null?null:date(v.paidAt),subtotalKobo,shippingKobo,lineCount,items,snapshotMatchesSubtotal,payment:{attemptCount,mode},inventory};
}

export const formatOrderMoney=formatAnalyticsMoney;
export const formatOrderCount=(value:number)=>new Intl.NumberFormat("en-NG").format(value);
const orderDateFmt=new Intl.DateTimeFormat("en-NG",{timeZone:"Africa/Lagos",day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hour12:false});
export const formatOrderDate=(value:string)=>orderDateFmt.format(new Date(value));
