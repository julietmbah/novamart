"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CircleAlert, History, ShieldCheck } from "lucide-react";
import { formatOrderDate, orderStatusLabels, type AdminOrderDetail } from "@/lib/admin/orders/orders";
import { reasonLabels, reasonsForStatus, type StatusControl, type StatusHistoryEntry, type StatusReason } from "@/lib/admin/orders/order-management";
import AdminOrderStatus from "./admin-order-status";
import styles from "./admin-orders.module.css";

const blockedMessages={
  read_only:"Your role can view the order and its history, but cannot change its status.",
  terminal:"This order is complete or closed. Its status cannot be changed.",
  payment_review:"Check this order’s payment first. Delivery can only begin once the test payment is confirmed.",
  payment_attempt:"A payment has already been started and may still be completed. Check its status before cancelling.",
  inventory_review:"Check the stock for this order before moving to the next delivery step.",
} as const;
const roleLabels={super_admin:"Super Administrator",store_admin:"Store Administrator",product_manager:"Product Manager",
  order_manager:"Order Manager",finance_manager:"Finance Manager",customer_support:"Customer Support",analyst:"Analyst"} as const;
const actionLabels={processing:"Start processing",shipped:"Mark as shipped",delivered:"Mark as delivered",cancelled:"Cancel unpaid order"} as const;

export function OrderStatusControls({order,control,onBegin,onSaved}:{order:Pick<AdminOrderDetail,"id"|"status"|"updatedAt">;control:StatusControl;onBegin:()=>void;onSaved:(message:string)=>void}){
  const router=useRouter();
  const next=control.nextStatus;
  const [reason,setReason]=useState<StatusReason|"">(next&&next!=="cancelled"?reasonsForStatus(next)[0]:"");
  const [review,setReview]=useState(false);
  const [result,setResult]=useState<{kind:"idle"|"saving"|"saved"|"error";message?:string}>({kind:"idle"});
  const started=useRef(false);
  const busy=result.kind==="saving",locked=result.kind!=="idle";
  async function submit(){
    if(!next||!reason||!review||started.current)return;
    started.current=true;onBegin();setResult({kind:"saving"});
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),25000);
    try {
      const response=await fetch("/api/admin/orders/"+order.id+"/status",{
        method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({expectedStatus:order.status,expectedUpdatedAt:order.updatedAt,nextStatus:next,reason}),signal:controller.signal});
      const payload:unknown=await response.json();
      if(!response.ok){
        const message=response.status===401?"Please sign in again to continue.":response.status===403?
          "You no longer have permission to change this order.":[400,404,409,503].includes(response.status)&&payload&&typeof payload==="object"&&"message" in payload&&typeof payload.message==="string"?payload.message:
          "We couldn’t check whether the status was saved. Refresh the order before trying again.";
        setResult({kind:"error",message});return;
      }
      if(!payload||typeof payload!=="object"||!("saved" in payload)||payload.saved!==true)throw Error("Unexpected save response");
      setResult({kind:"saved"});
      onSaved(next==="cancelled"?"Order cancelled successfully.":"Order status updated successfully.");
      router.refresh();
    }catch{
      setResult({kind:"error",message:"We couldn’t check whether the status was saved. Refresh the order before trying again."});
    }finally{clearTimeout(timeout);}
  }
  return <section className={"nmad-panel "+styles.statusPanel} aria-labelledby="order-status-title">
    <div className="nmad-panel-header"><div><h2 id="order-status-title">Manage order status</h2><p>Update the order’s delivery progress</p></div><ShieldCheck size={23} className={styles.panelIcon} aria-hidden="true"/></div>
    {next===null?<div className={styles.statusBlocked}><CircleAlert size={19} aria-hidden="true"/><p>{blockedMessages[control.blocker]}</p></div>:
      <div className={styles.statusForm}>
        <div className={styles.transitionPreview}><div><span>Current status</span><AdminOrderStatus value={order.status}/></div>
          <ArrowRight size={18} aria-hidden="true"/><div><span>Next status</span><AdminOrderStatus value={next}/></div></div>
        <p className={styles.subtle}>{next==="cancelled"?"Cancel this unpaid order only if payment has not started. You cannot reopen it.":
          "Update the delivery progress for this test order. Payment and stock will stay the same."}</p>
        {next==="cancelled"&&<div className={styles.reasonField}><label htmlFor="order-cancel-reason">Cancellation reason <span aria-hidden="true">*</span></label>
          <select id="order-cancel-reason" value={reason} disabled={locked||review} onChange={e=>setReason(e.target.value as StatusReason|"")} required>
            <option value="">Select a reason</option>{reasonsForStatus(next).map(r=><option key={r} value={r}>{reasonLabels[r]}</option>)}
          </select></div>}
        {!review?<button type="button" className={"nmad-primary-btn "+styles.statusPrimary} disabled={!reason||locked} onClick={()=>{onBegin();setReview(true);}}>{actionLabels[next]} <ArrowRight size={16} aria-hidden="true"/></button>:
          <div className={styles.confirmBox}>
            <strong>Confirm status change</strong>
            <p>Change {orderStatusLabels[order.status]} to {orderStatusLabels[next]}? This change will appear in the order history and cannot be undone here.</p>
            {reason&&<p className={styles.subtle}>Reason: {reasonLabels[reason]}</p>}
            <div className={styles.statusActions}>
              <button type="button" className="nmad-product-secondary" disabled={locked} onClick={()=>setReview(false)}>Back</button>
              <button type="button" className={"nmad-primary-btn "+styles.statusPrimary+(next==="cancelled"?" "+styles.cancelAction:"")} disabled={locked} onClick={submit}>{busy?"Saving…":next==="cancelled"?"Confirm cancellation":"Confirm update"}</button>
            </div>
          </div>}
        {result.kind==="error"&&<div className={styles.statusFeedback} role="alert"><CircleAlert size={18} aria-hidden="true"/><div><p>{result.message}</p><button type="button" className="nmad-product-secondary" onClick={()=>window.location.reload()}>Reload order</button></div></div>}

      </div>}
  </section>;
}

export function OrderStatusHistory({history}:{history:StatusHistoryEntry[]}){
  return <section className="nmad-panel" aria-labelledby="order-history-title">
    <div className="nmad-panel-header"><div><h2 id="order-history-title">Status history</h2><p>Recorded administrator changes</p></div><History size={23} className={styles.panelIcon} aria-hidden="true"/></div>
    {history.length===0?<p className={styles.subtle}>No administrator status changes have been recorded yet. Earlier checkout activity is shown in the order and payment information.</p>:
      <ol className={styles.historyList}>{history.map((event,i)=><li key={event.at+":"+i}>
        <div className={styles.historyMark}><span/></div><div className={styles.historyText}>
          <div className={styles.historyTitle}><AdminOrderStatus value={event.to}/><time dateTime={event.at}>{formatOrderDate(event.at)}</time></div>
          <p>{orderStatusLabels[event.from]} → {orderStatusLabels[event.to]}</p>
          <p className={styles.subtle}>{reasonLabels[event.reason]} · {roleLabels[event.actorRole]}</p>
        </div>
      </li>)}</ol>}
  </section>;
}
