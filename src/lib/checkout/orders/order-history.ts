// Shared order-history types and stock-aware reordering helpers.
import type { CartItem, CartQuote } from "../../cart/types";
import type { TestReceipt } from "./receipt";
import type { CustomerTracking } from "./order-tracking";

export const orderStatuses = ["unpaid","confirmed","processing","shipped","delivered","cancelled","expired","refunded","partially_refunded","review_required"] as const;
export type OrderStatus = typeof orderStatuses[number];
export const statusLabels:Record<OrderStatus,string> = {
  unpaid:"Payment incomplete",confirmed:"Confirmed",processing:"Processing",shipped:"Shipped",delivered:"Delivered",
  cancelled:"Cancelled",expired:"Expired",refunded:"Refunded",partially_refunded:"Partially refunded",review_required:"Under review",
};
export const orderNumberPattern = /^NM-[A-F0-9]{32}$/;
export const orderPageSize = 8;
export type OrderCard = {orderNumber:string;createdAt:string;status:OrderStatus;totalKobo:number;testMode:boolean;itemCount:number;preview:{name:string;quantity:number}[]};
export type OrderItem = CartItem & {id:string;name:string;options:Record<string,string>;unitPriceKobo:number;lineTotalKobo:number};
export type OrderDetail = Omit<OrderCard,"itemCount"|"preview"> & {paidAt:string|null;recipientName:string;deliveryAddress:string;shippingMethod:string;subtotalKobo:number;shippingKobo:number;items:OrderItem[];receipt:TestReceipt|null;tracking?:CustomerTracking};
export type OrderList = {orders:OrderCard[];total:number};
export type ReorderRow = {item:OrderItem;requested:CartItem;reason:string|null;price:number|null};
const key=(i:Pick<CartItem,"productId"|"variantId">)=>i.productId+":"+(i.variantId??"base");

// Never request an invalid quote. Compare the saved cart plus the ordered quantity.
export function reorderRequests(items:OrderItem[],cart:CartItem[]):ReorderRow[]{
  return items.map(item=>{
    const previous=cart.find(i=>key(i)===key(item));
    const quantity=(previous?.quantity??0)+item.quantity;
    let reason:string|null=null;
    if(quantity>99)reason="This quantity would exceed your cart limit.";
    else if(!previous&&cart.length>=50)reason="Your cart is full.";
    return {item,requested:{productId:item.productId,variantId:item.variantId,quantity},reason,price:null};
  });
}
export function applyReorderQuotes(rows:ReorderRow[],quotes:CartQuote[],cart:CartItem[]):ReorderRow[]{
  let capacity=50-cart.length;
  const existing=new Set(cart.map(key));
  return rows.map(row=>{
    if(row.reason)return row;
    const quote=quotes.find(q=>key(q)===key(row.requested)&&q.quantity===row.requested.quantity);
    if(!quote||!quote.available||!Number.isSafeInteger(quote.stock)||quote.stock<row.requested.quantity||
       typeof quote.price!=="number"||!Number.isSafeInteger(quote.price)||quote.price<=0)
      return {...row,reason:quote?.message||"This quantity is not available right now."};
    if(!existing.has(key(row.item))){
      if(capacity<=0)return {...row,reason:"Your cart is full."};
      capacity--;
      existing.add(key(row.item));
    }
    return {...row,price:quote.price};
  });
}
export function sameReorderPlan(a:ReorderRow[],b:ReorderRow[]):boolean{
  return a.length===b.length&&a.every((r,i)=>key(r.item)===key(b[i].item)&&r.requested.quantity===b[i].requested.quantity&&r.reason===b[i].reason&&r.price===b[i].price);
}
