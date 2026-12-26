import { adminRoles, can, type AdminAccess, type AdminRole } from "../auth/access";
import { parseAdminOrderDetail, isAdminOrderId, orderStatuses, type AdminOrderDetail, type AdminOrderStatus } from "./orders";

export const nextStatuses = ["processing", "shipped", "delivered", "cancelled"] as const;
export type NextOrderStatus = typeof nextStatuses[number];
export const reasonLabels = {
  preparing_order: "Preparing the order",
  dispatch_recorded: "Dispatch recorded",
  delivery_confirmed: "Delivery confirmed",
  customer_requested: "Requested by the customer",
  duplicate_order: "Duplicate order",
  checkout_abandoned: "Checkout abandoned",
} as const;
export type StatusReason = keyof typeof reasonLabels;
export const reasons = Object.keys(reasonLabels) as StatusReason[];
export const cancellationReasons = ["customer_requested", "duplicate_order", "checkout_abandoned"] as const;
export const statusBlockers = ["read_only", "terminal", "payment_review", "payment_attempt", "inventory_review"] as const;
export type StatusBlocker = typeof statusBlockers[number];

export function canManageOrders(access:AdminAccess|null):boolean {
  return can(access,"dashboard.read") && can(access,"orders.manage");
}
export function nextForStatus(status:AdminOrderStatus):NextOrderStatus|null {
  switch(status) {
    case "pending_payment": return "cancelled";
    case "confirmed": return "processing";
    case "processing": return "shipped";
    case "shipped": return "delivered";
    default: return null;
  }
}
export function reasonsForStatus(status:NextOrderStatus):readonly StatusReason[] {
  switch(status) {
    case "processing": return ["preparing_order"];
    case "shipped": return ["dispatch_recorded"];
    case "delivered": return ["delivery_confirmed"];
    case "cancelled": return cancellationReasons;
  }
}
export type StatusCommand = {
  expectedStatus:AdminOrderStatus; expectedUpdatedAt:string; nextStatus:NextOrderStatus; reason:StatusReason;
};
export type StatusControl = {nextStatus:NextOrderStatus; blocker:null}|{nextStatus:null; blocker:StatusBlocker};
export type StatusHistoryEntry = {
  from:AdminOrderStatus; to:NextOrderStatus; reason:StatusReason; actorRole:AdminRole; at:string;
};
export type OrderManagement = {detail:AdminOrderDetail;control:StatusControl;history:StatusHistoryEntry[]};
const invalid=():never=>{throw Error("Invalid order status information.");};
function record(value:unknown,keys:readonly string[]):Record<string,unknown>{
  if(!value||typeof value!=="object"||Array.isArray(value))return invalid();
  const r=value as Record<string,unknown>;
  if(Object.keys(r).length!==keys.length||!keys.every(k=>Object.hasOwn(r,k)))return invalid();
  return r;
}
function choice<T extends string>(value:unknown,values:readonly T[]):T{
  if(!values.includes(value as T))return invalid();return value as T;
}
function timestamp(value:unknown):string{
  if(typeof value!=="string"||value.length>50||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||
    !Number.isFinite(Date.parse(value)))return invalid();
  // Do not convert to Date: retain PostgreSQL's microsecond precision for CAS.
  return value;
}
export function parseStatusCommand(value:unknown):StatusCommand {
  const v=record(value,["expectedStatus","expectedUpdatedAt","nextStatus","reason"]);
  const expectedStatus=choice(v.expectedStatus,orderStatuses),nextStatus=choice(v.nextStatus,nextStatuses);
  const reason=choice(v.reason,reasons);
  if(nextForStatus(expectedStatus)!==nextStatus||!reasonsForStatus(nextStatus).includes(reason))return invalid();
  return {expectedStatus,expectedUpdatedAt:timestamp(v.expectedUpdatedAt),nextStatus,reason};
}
export function statusRpcArgs(id:string,command:StatusCommand){
  if(!isAdminOrderId(id))return invalid();
  return {p_order_id:id,p_expected_status:command.expectedStatus,p_expected_updated_at:command.expectedUpdatedAt,
    p_next_status:command.nextStatus,p_reason:command.reason};
}
export function parseOrderManagement(value:unknown,id:string,access:AdminAccess):OrderManagement {
  const v=record(value,["detail","control","history"]),detail=parseAdminOrderDetail(v.detail,id);
  const c=record(v.control,["nextStatus","blocker"]);
  let control:StatusControl;
  if(c.nextStatus===null)control={nextStatus:null,blocker:choice(c.blocker,statusBlockers)};
  else {
    const nextStatus=choice(c.nextStatus,nextStatuses);
    if(!canManageOrders(access)||nextForStatus(detail.status)!==nextStatus||c.blocker!==null)return invalid();
    control={nextStatus,blocker:null};
  }
  if(!canManageOrders(access)&&control.blocker!=="read_only")return invalid();
  if(!Array.isArray(v.history)||v.history.length>100)return invalid();
  const history=v.history.map((entry):StatusHistoryEntry=>{
    const h=record(entry,["from","to","reason","actorRole","at"]);
    const from=choice(h.from,orderStatuses),to=choice(h.to,nextStatuses),reason=choice(h.reason,reasons);
    if(nextForStatus(from)!==to||!reasonsForStatus(to).includes(reason))return invalid();
    return {from,to,reason,actorRole:choice(h.actorRole,adminRoles),at:timestamp(h.at)};
  });
  return {detail,control,history};
}
export function statusFailure(error:{code?:string;message?:string}):{status:number;message:string}{
  if(error.code==="42501")return {status:403,message:"You do not have permission to change order status."};
  if(error.code==="P0002")return {status:404,message:"This order could not be found."};
  if(error.code==="40001"||error.code==="40P01"||error.code==="55P03")return {status:409,message:"This order has changed. Refresh the order to see the latest status before making changes."};
  if(error.code==="22023")return {status:409,message:"You can’t make this change right now. Refresh the order and check its payment, stock and delivery status."};
  return {status:503,message:"We couldn’t check whether the status was saved. Refresh the order before trying again."};
}
