"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import type { OrderFulfilment } from "@/lib/admin/fulfilment/fulfilment";
import { OrderStatusControls } from "./admin-order-management";
import AdminFulfilmentPanel from "../fulfilment/admin-fulfilment-panel";
import styles from "./admin-orders.module.css";

// The forms still reset when a saved order or shipment changes. This parent
// keeps an acknowledged success message visible across that data refresh.
export default function AdminOrderActions({data}:{data:OrderFulfilment}){
  const {management:{detail:order,control}}=data;
  const [notice,setNotice]=useState<{area:"status"|"delivery";message:string}|null>(null);
  const clear=()=>setNotice(null);
  return <>
    <OrderStatusControls key={order.id+":"+order.status+":"+order.updatedAt+":"+control.nextStatus+":"+control.blocker}
      order={{id:order.id,status:order.status,updatedAt:order.updatedAt}} control={control}
      onBegin={clear} onSaved={message=>setNotice({area:"status",message})}/>
    {notice?.area==="status"&&<SuccessNotice message={notice.message} dismiss={clear}/>}
    <AdminFulfilmentPanel key={order.id+":"+order.status+":"+order.updatedAt+":"+(data.shipment?.revision??0)+":"+data.canEdit}
      data={data} onBegin={clear} onSaved={message=>setNotice({area:"delivery",message})}/>
    {notice?.area==="delivery"&&<SuccessNotice message={notice.message} dismiss={clear}/>}
  </>;
}
function SuccessNotice({message,dismiss}:{message:string;dismiss:()=>void}){
  return <div className={styles.statusFeedback} role="status"><CheckCircle2 size={19} aria-hidden="true"/><div>
    <strong>{message}</strong><p>Refresh the order if the latest details are not visible.</p>
    <div className={styles.statusActions}><button type="button" className="nmad-product-secondary" onClick={()=>window.location.reload()}>Refresh order</button>
    <button type="button" className="nmad-product-secondary" onClick={dismiss}>Dismiss</button></div>
  </div></div>;
}
