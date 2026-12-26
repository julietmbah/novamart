"use client";

import { useState } from "react";
import { CalendarDays, Check, Circle, Clock, Copy, PackageCheck, Truck } from "lucide-react";
import type { OrderDetail } from "@/lib/checkout/orders/order-history";
import { deliveryDate,deliveryProviders,hasDeliveryProgress,parseCustomerTracking,trackingMessages,trackingSteps } from "@/lib/checkout/orders/order-tracking";
import { receiptDate } from "@/lib/checkout/orders/receipt";
import styles from "./customer-order-tracking.module.css";

export default function CustomerOrderTracking({order}:{order:OrderDetail}){
  const tracking=parseCustomerTracking(order.tracking,order.status,order.testMode);
  const shipment=tracking?.shipment;
  const [copyMessage,setCopyMessage]=useState("");
  async function copyReference(){
    if(!shipment)return;
    try{await navigator.clipboard.writeText(shipment.trackingReference);setCopyMessage("Tracking reference copied.");}
    catch{setCopyMessage("Couldn’t copy automatically. Select the reference to copy it.");}
  }
  const progress=hasDeliveryProgress(order.status);
  const steps=trackingSteps(order.status,order.createdAt,order.paidAt,tracking);
  return <section className={"nma-card "+styles.panel} aria-labelledby="customer-tracking-title">
    <div className={styles.heading}><span className={styles.headingIcon}><Truck size={23} aria-hidden="true"/></span><div><h2 id="customer-tracking-title">Delivery progress</h2><p>{trackingMessages[order.status]}</p></div></div>
    {shipment&&<div className={styles.shipment}>
      <div className={styles.estimate}><div className={styles.fieldLabel}><CalendarDays size={17} aria-hidden="true"/>{order.status==="delivered"?"Recorded delivery date":"Estimated delivery"}</div>
        <strong>{order.status==="delivered"?(tracking.events.deliveredAt?<time dateTime={tracking.events.deliveredAt}>{receiptDate(tracking.events.deliveredAt)} WAT</time>:"Date not recorded"):<time dateTime={shipment.estimatedDelivery}>{deliveryDate(shipment.estimatedDelivery)}</time>}</strong>
        <small>{order.status==="delivered"?<>Previous estimate: {deliveryDate(shipment.estimatedDelivery)}</>:"This date may change as your order progresses."}</small>
      </div>
      <div className={styles.reference}><span className={styles.fieldLabel}>Tracking reference</span><div className={styles.copyRow}><strong>{shipment.trackingReference}</strong><button type="button" className={styles.copyButton} onClick={copyReference} aria-label="Copy tracking reference" title="Copy tracking reference"><Copy size={17} aria-hidden="true"/></button></div>
        <small>{deliveryProviders[shipment.provider]}</small><span role="status" className={styles.copyFeedback}>{copyMessage}</span>
      </div>
    </div>}
    <ol className={styles.steps} data-flow={progress?"delivery":"outcome"} aria-label="Order timeline">
      {steps.map(step=><li key={step.id} data-state={step.state} aria-current={step.id===order.status?"step":undefined}>
        <span className={styles.dot}>{step.state==="done"?(step.id==="delivered"?<PackageCheck size={21} aria-hidden="true"/>:<Check size={20} aria-hidden="true"/>):step.state==="current"?<Clock size={20} aria-hidden="true"/>:<Circle size={19} aria-hidden="true"/>}</span>
        <div><strong>{step.label}</strong><small>{step.at?<time dateTime={step.at}>{receiptDate(step.at)} WAT</time>:step.state==="next"?"Upcoming":step.state==="done"||progress?"Date not recorded":"Current status"}</small>{step.state==="current"&&progress&&<span className={styles.current}>Current step</span>}</div>
      </li>)}
    </ol>
    {!tracking?<p className={styles.notice} role="status">We couldn’t load the delivery details. Select Refresh updates to try again.</p>:
      progress&&!shipment&&<p className={styles.notice}>{order.status==="delivered"?"No tracking reference or delivery estimate was saved for this order.":"Your tracking reference and estimated delivery date will appear here when delivery details are added."}</p>}
    {order.testMode&&<p className={styles.demo}>This is a test order. Delivery updates are for demonstration only; no parcel will be sent.</p>}
  </section>;
}
