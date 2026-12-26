import Link from "next/link";
import { ArrowLeft,Clock3,MapPin,Package,Info,CreditCard,UserRound,Truck,AlertTriangle } from "lucide-react";
import { customerTypeLabels,formatOrderCount as number,formatOrderDate as date,formatOrderMoney as money } from "@/lib/admin/orders/orders";
import AdminOrderStatus from "./admin-order-status";
import { OrderStatusHistory } from "./admin-order-management";
import type { OrderFulfilment } from "@/lib/admin/fulfilment/fulfilment";
import AdminOrderActions from "./admin-order-actions";
import styles from "./admin-orders.module.css";

const modes={none:"No payment attempts",test:"Paystack test mode",live:"Live payment record (outside this demo)",mixed:"Mixed test and live records (review required)"} as const;
const DateValue=({value}:{value:string|null})=>value?<time dateTime={value}>{date(value)}</time>:<>Not recorded</>;

export default function AdminOrderDetail({data}: {data:OrderFulfilment}){
  const {detail:order,history}=data.management;
  const {delivery,payment,inventory}=order;
  return <div className={styles.workspace}>
    <nav className={styles.breadcrumb} aria-label="Order navigation"><Link href="/admin/orders" prefetch={false}><ArrowLeft size={16} aria-hidden="true"/> Back to orders</Link></nav>
    <div className={styles.detailHeading}>
      <div><h1>Order details</h1><p className={styles.orderRef}>{order.reference}</p><p className={styles.subtle}><Clock3 size={15} aria-hidden="true"/> Placed <DateValue value={order.createdAt}/> · Lagos time</p></div>
      <div className={styles.headingBadges}><AdminOrderStatus value={order.status}/><AdminOrderStatus value={order.paymentStatus}/></div>
    </div>
    <div className={styles.notice}><Info size={19} aria-hidden="true"/><div><strong>Test order</strong><p>Delivery updates are for demonstration only. No real goods or money will be sent.</p></div></div>
    <div className={styles.detailGrid}>
      <div className={styles.detailMain}>
        <AdminOrderActions key={order.id} data={data}/>
        <section className="nmad-panel" aria-labelledby="items-title">
          <div className="nmad-panel-header"><div><h2 id="items-title">Ordered items</h2><p>{number(order.lineCount)} {order.lineCount===1?"line item":"line items"} · {number(order.units)} {order.units===1?"unit":"units"}</p></div><Package size={23} className={styles.panelIcon} aria-hidden="true"/></div>
          {order.items.length>0?<div className={styles.tableFrame}>
            <table role="table" className={styles.itemTable}>
              <caption className="nm-sr-only">Saved product and pricing snapshots</caption>
              <thead role="rowgroup"><tr role="row">{["Item","Unit price","Quantity","Line total"].map(s=><th scope="col" role="columnheader" key={s}>{s}</th>)}</tr></thead>
              <tbody role="rowgroup">{order.items.map(i=><tr key={i.id} role="row">
                <td role="cell" className={styles.itemIdentity}><strong>{i.name}</strong><small>SKU: {i.sku}</small>{Object.entries(i.options).length>0&&<ul className={styles.optionList}>{Object.entries(i.options).map(([k,v])=><li key={k}>{k}: {v}</li>)}</ul>}</td>
                <td role="cell"><span className={styles.mobileLabel}>Unit price</span><strong className={styles.money}>{money(i.unitPriceKobo)}</strong></td>
                <td role="cell"><span className={styles.mobileLabel}>Quantity</span>{number(i.quantity)}</td>
                <td role="cell"><span className={styles.mobileLabel}>Line total</span><strong className={styles.money}>{money(i.lineTotalKobo)}</strong></td>
              </tr>)}</tbody>
            </table>
          </div>:<p className={styles.subtle}>No saved line items are available for this order.</p>}
          {order.lineCount>order.items.length&&<p className={styles.subtle}>Showing the first {number(order.items.length)} of {number(order.lineCount)} line items.</p>}
          {!order.snapshotMatchesSubtotal&&<div className={styles.caution} role="note"><AlertTriangle size={18} aria-hidden="true"/> The item prices do not add up to the order subtotal. Check the order before preparing it for delivery.</div>}
        </section>
        <section className="nmad-panel" aria-labelledby="delivery-title">
          <div className="nmad-panel-header"><div><h2 id="delivery-title">Delivery information</h2><p>Address recorded at checkout</p></div><MapPin size={23} className={styles.panelIcon} aria-hidden="true"/></div>
          <div className={styles.deliveryGrid}>
            <div><h3>Delivery address</h3><address className={styles.address}>{delivery.address1}<br/>{delivery.address2&&<>{delivery.address2}<br/></>}{delivery.city}, {delivery.state}{delivery.postalCode?" "+delivery.postalCode:""}<br/>Nigeria</address></div>
            <div><h3>Shipping method</h3><p className={styles.shipping}><Truck size={18} aria-hidden="true"/> {delivery.shippingMethod}</p><p className={styles.subtle}>Delivery fee: {money(order.shippingKobo)}</p></div>
          </div>
        </section>
        <section className="nmad-panel" aria-labelledby="stock-title">
          <div className="nmad-panel-header"><div><h2 id="stock-title">Inventory record</h2><p>Stock used for this order</p></div><Package size={23} className={styles.panelIcon} aria-hidden="true"/></div>
          <dl className={styles.dataGrid}><div><dt>Stock tracked</dt><dd>{inventory.managed?"Yes":"No / older order"}</dd></div>
            <div><dt>Items currently reserved</dt><dd>{number(inventory.heldUnits)}</dd></div><div><dt>Stock confirmed</dt><dd><DateValue value={inventory.finalizedAt}/></dd></div>
            <div><dt>Order last updated</dt><dd><DateValue value={order.updatedAt}/></dd></div></dl>
          <p className={styles.subtle}>Only current reservations are shown. Viewing this page does not change stock.</p>
        </section>
      </div>
      <div className={styles.detailSide}>
        <section className="nmad-panel" aria-labelledby="summary-title">
          <div className="nmad-panel-header"><div><h2 id="summary-title">Order summary</h2><p>Recorded amounts in NGN</p></div></div>
          <dl className={styles.totals}><div><dt>Subtotal</dt><dd>{money(order.subtotalKobo)}</dd></div><div><dt>Delivery fee</dt><dd>{money(order.shippingKobo)}</dd></div><div className={styles.total}><dt>Order total</dt><dd>{money(order.totalKobo)}</dd></div></dl>
        </section>
        <section className="nmad-panel" aria-labelledby="customer-title">
          <div className="nmad-panel-header"><div><h2 id="customer-title">Customer &amp; recipient</h2><p>Contact details saved for this order</p></div><UserRound size={23} className={styles.panelIcon} aria-hidden="true"/></div>
          <dl className={styles.dataStack}><div><dt>Recipient</dt><dd>{order.recipientName}</dd></div><div><dt>Customer type</dt><dd>{customerTypeLabels[order.customerType]}</dd></div><div><dt>Email address</dt><dd>{order.contactEmail}</dd></div><div><dt>Phone number</dt><dd>{order.phone}</dd></div></dl>
        </section>
        <section className="nmad-panel" aria-labelledby="payment-title">
          <div className="nmad-panel-header"><div><h2 id="payment-title">Payment summary</h2><p>Order-level payment information</p></div><CreditCard size={23} className={styles.panelIcon} aria-hidden="true"/></div>
          <dl className={styles.dataStack}><div><dt>Payment status</dt><dd><AdminOrderStatus value={order.paymentStatus}/></dd></div>
            <div><dt>Payment mode</dt><dd>{modes[payment.mode]}</dd></div><div><dt>Payment attempts</dt><dd>{number(payment.attemptCount)}</dd></div><div><dt>Paid at</dt><dd><DateValue value={order.paidAt}/></dd></div></dl>
          {(payment.mode==="test"||payment.mode==="mixed")&&<p className={styles.subtle}>Test payments do not represent real funds.</p>}
        </section>
        <OrderStatusHistory history={history}/>
      </div>
    </div>
  </div>;
}
