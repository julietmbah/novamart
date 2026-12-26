"use client";
import { useRef,useState } from "react";
import { useRouter } from "next/navigation";
import { Truck,History,CircleAlert } from "lucide-react";
import { editableStatuses,formatDeliveryDate,plusDays,providerLabels,providers,validDate,type OrderFulfilment,type Provider } from "@/lib/admin/fulfilment/fulfilment";
import { formatOrderDate } from "@/lib/admin/orders/orders";
import { adminRoleLabels } from "@/lib/admin/navigation";
import styles from "../orders/admin-orders.module.css";
import shipping from "./admin-fulfilment.module.css";

export default function AdminFulfilmentPanel({data,onBegin,onSaved}:{data:OrderFulfilment;onBegin:()=>void;onSaved:(message:string)=>void}){
  const {management:{detail:order,control,history:statusHistory},shipment,history,canEdit,today}=data;
  const router=useRouter();
  const [provider,setProvider]=useState<Provider>(shipment?.provider??"novamart_demo");
  const [eta,setEta]=useState(shipment?.estimatedDelivery??plusDays(today,2));
  const [editing,setEditing]=useState(false);
  const [review,setReview]=useState(false);
  const [result,setResult]=useState<{kind:"idle"|"saving"|"saved"|"error";message?:string}>({kind:"idle"});
  const started=useRef(false);
  const maxDate=plusDays(today,90);
  const unchanged=shipment?.provider===provider&&shipment.estimatedDelivery===eta;
  const valid=validDate(eta)&&eta>=today&&eta<=maxDate&&!unchanged;
  const locked=result.kind!=="idle";
  const shipped=statusHistory.find(h=>h.to==="shipped"),delivered=statusHistory.find(h=>h.to==="delivered");
  async function save(){
    if(!canEdit||!valid||!review||started.current||!editableStatuses.some(s=>s===order.status))return;
    started.current=true;onBegin();setResult({kind:"saving"});
    const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),25000);
    try{
      const response=await fetch("/api/admin/orders/"+order.id+"/fulfilment",{method:"POST",credentials:"same-origin",cache:"no-store",
        headers:{"Content-Type":"application/json"},signal:abort.signal,body:JSON.stringify({expectedStatus:order.status,expectedUpdatedAt:order.updatedAt,
          expectedRevision:shipment?.revision??0,provider,estimatedDelivery:eta})});
      const payload:unknown=await response.json();
      if(!response.ok){
        const message=response.status===401?"Please sign in again to continue.":response.status===403?"You do not have permission to edit delivery details.":
          [400,404,409,503].includes(response.status)&&payload&&typeof payload==="object"&&"message" in payload&&typeof payload.message==="string"?payload.message:
          "We couldn’t check whether the delivery details were saved. Refresh the order before trying again.";
        setResult({kind:"error",message});return;
      }
      if(!payload||typeof payload!=="object"||!("saved" in payload)||payload.saved!==true)throw Error("Unknown save result");
      setResult({kind:"saved"});onSaved("Delivery details saved successfully.");router.refresh();
    }catch{setResult({kind:"error",message:"We couldn’t check whether the delivery details were saved. Refresh the order before trying again."});}
    finally{clearTimeout(timeout);}
  }
  return <section id="fulfilment" className={"nmad-panel "+shipping.panel} aria-labelledby="fulfilment-title">
    <div className="nmad-panel-header"><div><h2 id="fulfilment-title">Fulfilment &amp; delivery</h2><p>Delivery details for test orders</p></div><Truck size={23} className={styles.panelIcon} aria-hidden="true"/></div>
    {shipment?<dl className={styles.dataGrid}>
      <div><dt>Delivery provider</dt><dd>{providerLabels[shipment.provider]}</dd></div>
      <div><dt>Tracking reference</dt><dd className={shipping.tracking}>{shipment.trackingReference}</dd></div>
      <div><dt>Estimated delivery</dt><dd><time dateTime={shipment.estimatedDelivery}>{formatDeliveryDate(shipment.estimatedDelivery)}</time></dd></div>
      <div><dt>Details updated</dt><dd><time dateTime={shipment.updatedAt}>{formatOrderDate(shipment.updatedAt)}</time></dd></div>
    </dl>:<p className={styles.subtle}>No tracking details have been recorded for this order.</p>}
    <div className={shipping.timeline}>
      <div><span>Shipped on</span><strong>{shipped?<time dateTime={shipped.at}>{formatOrderDate(shipped.at)}</time>:"Not recorded"}</strong></div>
      <div><span>Delivered on</span><strong>{delivered?<time dateTime={delivered.at}>{formatOrderDate(delivered.at)}</time>:"Not recorded"}</strong></div>
    </div>
    {canEdit?<>
      <p className={styles.subtle}>Add delivery details here. Use Manage order status when the order is shipped or delivered. No real items will be sent.</p>
      {!editing?<button className={"nmad-product-secondary "+shipping.editButton} type="button" onClick={()=>{onBegin();setEditing(true);}}>{shipment?"Edit shipment details":"Add shipment details"}</button>:
      <form className={shipping.form} onSubmit={e=>{e.preventDefault();if(valid&&!locked)setReview(true);}}>
        <div className={shipping.fields}>
          <label>Delivery provider<select value={provider} disabled={review||locked} onChange={e=>setProvider(e.target.value as Provider)}>{providers.map(p=><option key={p} value={p}>{providerLabels[p]}</option>)}</select></label>
          <div className={shipping.generatedReference}><span>Tracking reference</span><p className={shipping.tracking}>{shipment?.trackingReference??"Generated automatically on confirmation"}</p></div>
          <label>Estimated delivery date<input type="date" value={eta} min={today} max={maxDate} disabled={review||locked} onChange={e=>setEta(e.target.value)} required/></label>
        </div>
        <p className={styles.subtle}>Choose a date between today and 90 days from now (Lagos time). The tracking reference stays the same after saving.</p>
        {!review?<div className={styles.statusActions}><button type="button" className="nmad-product-secondary" onClick={()=>{setEditing(false);setProvider(shipment?.provider??"novamart_demo");setEta(shipment?.estimatedDelivery??plusDays(today,2));}}>Cancel</button>
          <button type="submit" className={"nmad-primary-btn "+styles.statusPrimary} disabled={!valid}>Review details</button></div>:
          <div className={styles.confirmBox}><strong>Confirm shipment details</strong><p>{providerLabels[provider]} · {formatDeliveryDate(eta)}</p><p>{shipment?"The existing tracking reference will remain unchanged.":"A unique tracking reference will be generated when you confirm."} Changes are saved in the shipment history. Customers can see their own current delivery details in My orders.</p>
            <div className={styles.statusActions}><button type="button" className="nmad-product-secondary" disabled={locked} onClick={()=>setReview(false)}>Back</button>
              <button type="button" className={"nmad-primary-btn "+styles.statusPrimary} disabled={locked} onClick={save}>{result.kind==="saving"?"Saving…":"Confirm shipment details"}</button></div></div>}
        {result.kind==="error"?<div className={styles.statusFeedback} role="alert">
          <CircleAlert size={18} aria-hidden="true"/><div><p>{result.message}</p><button type="button" className="nmad-product-secondary" onClick={()=>window.location.reload()}>Reload order</button></div></div>:null}
      </form>}
    </>:<p className={styles.subtle}>{control.blocker==="read_only"?"Your role can view delivery information but cannot edit it.":order.status==="delivered"?"This order has been delivered. Delivery details can no longer be changed.":"Delivery details can be edited after payment and stock have been checked, and before the order is delivered."}</p>}
    {history.length>0&&<div className={shipping.history}><h3><History size={16} aria-hidden="true"/> Shipment detail history</h3>
      <ol className={styles.historyList}>{history.map(h=><li key={h.revision}><div className={styles.historyMark}><span/></div><div className={styles.historyText}>
        <strong>{h.revision===1?"Details added":"Details updated"}</strong><p>{providerLabels[h.provider]} · {h.trackingReference}</p>
        <p>Estimated delivery: {formatDeliveryDate(h.estimatedDelivery)}</p><p className={styles.subtle}>{formatOrderDate(h.at)} · {adminRoleLabels[h.actorRole]}</p></div></li>)}</ol>
      {shipment&&shipment.revision>history.length&&<p className={styles.subtle}>Showing the latest {history.length} edits.</p>}</div>}
  </section>;
}
