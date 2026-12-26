import Link from "next/link";
import type { ReactNode } from "react";
import {
  ArrowRight, Banknote, ShoppingBag, Users, Package, ShieldCheck, AlertTriangle, CheckCircle2,
  CreditCard, ChartNoAxesCombined, Warehouse, Info,
} from "lucide-react";
import type { AdminAccess } from "@/lib/admin/auth/access";
import {
  formatAnalyticsCount as number, formatAnalyticsDay as day, formatAnalyticsMoney as money,
  formatAnalyticsTime as time, groupTrend, relativeAmount,
  type AdminAnalytics, type AnalyticsPeriod, type OrderSummary, type PaymentSummary,
  type RecentOrder, type RecentTransaction, type StockAlert,
} from "@/lib/admin/analytics/analytics";
import { adminHref, adminRoleLabels, type AdminSection } from "@/lib/admin/navigation";
import AdminSectionIcon from "../layout/admin-icons";
import AnalyticsControls from "./analytics-controls";

const STATE_LABELS: Record<string,string> = {
  pending_payment:"Pending payment", confirmed:"Confirmed", processing:"Processing", shipped:"Shipped",
  delivered:"Delivered", cancelled:"Cancelled", expired:"Expired", unpaid:"Unpaid", paid:"Paid",
  refunded:"Refunded", partially_refunded:"Partially refunded", review_required:"Review required",
  pending:"Pending", initialized:"Initialized", success:"Verified", failed:"Failed", abandoned:"Abandoned",
};
const SUCCESS = new Set(["paid","success","confirmed","delivered"]);
const DANGER = new Set(["review_required","cancelled","expired","failed","abandoned","refunded"]);
function Status({value}: {value:string}) {
  return <span className={`nmad-analytics-state ${SUCCESS.has(value)?"is-success":DANGER.has(value)?"is-warning":""}`}>{STATE_LABELS[value] ?? "Unknown"}</span>;
}
function Metric({title,value,note,icon,color}: {title:string;value:string;note:string;icon:ReactNode;color:string}) {
  return <div className="nmad-metric nmad-live-metric"><div className="nmad-metric-head"><span>{title}</span><span className={`nmad-metric-icon nmad-metric-${color}`}>{icon}</span></div><strong>{value}</strong><span className="nmad-metric-note">{note}</span></div>;
}
function PanelHeading({title,description,icon}: {title:string;description?:string;icon?:ReactNode}) {
  return <div className="nmad-panel-header"><div><h2>{title}</h2>{description&&<p>{description}</p>}</div>{icon&&<span className="nmad-analytics-panel-icon">{icon}</span>}</div>;
}
function Empty({children}: {children:ReactNode}) {
  return <p className="nmad-analytics-empty">{children}</p>;
}
function TestSalesChart({payments}: {payments:PaymentSummary}) {
  const groups = groupTrend(payments.daily);
  const max = groups.reduce((current,group)=>BigInt(group.amountKobo)>BigInt(current)?group.amountKobo:current,"0");
  return <section className="nmad-panel nmad-trend-panel">
    <PanelHeading title="Confirmed test sales" description={groups.some(group=>group.start!==group.end)?"Grouped into seven-day periods":"Daily confirmed test order value"} icon={<ChartNoAxesCombined size={22} aria-hidden="true"/>}/>
    <div className="nmad-chart-total"><strong>{money(payments.confirmedSalesKobo)}</strong><span>{number(payments.confirmedOrders)} confirmed test orders</span></div>
    {max==="0"?<Empty>No eligible confirmed test sales during this period.</Empty>:
      <div className="nmad-trend-bars" aria-label="Test sales trend">{groups.map(group=>{
        const label=group.start===group.end?day(group.start):`${day(group.start)} – ${day(group.end)}`;
        return <div className="nmad-trend-row" key={group.start}>
          <span>{label}</span><meter min={0} max={10000} value={relativeAmount(group.amountKobo,max)} aria-label={`${label}: ${money(group.amountKobo)}`}/><strong>{money(group.amountKobo)}</strong>
        </div>;
      })}</div>}
    <details className="nmad-daily-details"><summary>View daily figures</summary><div className="nmad-daily-rows">{payments.daily.map(point=><div key={point.date}><span>{day(point.date)}</span><strong>{money(point.amountKobo)}</strong></div>)}</div></details>
    <p className="nmad-analytics-footnote">Includes only currently paid, inventory-finalized orders with matching verified successful Paystack test payments. Excludes refunded and review-required orders.</p>
  </section>;
}
function OrderBreakdown({orders}: {orders:OrderSummary}) {
  const rows:[string,number][]=[["Pending payment",orders.pendingPayment],["Confirmed",orders.confirmed],["Processing",orders.processing],["Shipped",orders.shipped],["Delivered",orders.delivered],["Cancelled",orders.cancelled],["Expired",orders.expired]];
  return <section className="nmad-panel">
    <PanelHeading title="Order status" description="Current status of orders created in the selected period" icon={<ShoppingBag size={22} aria-hidden="true"/>}/>
    {orders.total===0?<Empty>No orders created in this period.</Empty>:<div className="nmad-status-breakdown">{rows.map(([label,value])=><div className="nmad-breakdown-row" key={label}><div><span>{label}</span><strong>{number(value)}</strong></div><meter min={0} max={orders.total} value={value} aria-label={`${label}: ${value} of ${orders.total}`}/></div>)}</div>}
  </section>;
}
function InventoryPanel({data,alerts}: {data:NonNullable<AdminAnalytics["inventory"]>;alerts:StockAlert[]|null}) {
  return <section className="nmad-panel">
    <PanelHeading title="Inventory alerts" description="Current availability after unexpired reservations" icon={<Warehouse size={22} aria-hidden="true"/>}/>
    <div className="nmad-inventory-stats">
      <div><span>Active SKUs</span><strong>{number(data.activeSkus)}</strong></div>
      <div><span>Low stock</span><strong className="nmad-stock-warning">{number(data.lowStock)}</strong></div>
      <div><span>Out of stock</span><strong className="nmad-stock-danger">{number(data.outOfStock)}</strong></div>
    </div>
    {alerts!==null&&(alerts.length===0?<Empty>No low-stock or out-of-stock SKUs.</Empty>:<div className="nmad-stock-alert-list">{alerts.map(item=><div className="nmad-stock-alert" key={item.sku}><span className={`nmad-stock-symbol ${item.available===0?"is-out":""}`}><AlertTriangle size={18} aria-hidden="true"/></span><div><strong>{item.name}</strong><small>{item.sku}{item.variant?" · Variant":""} · Threshold {number(item.threshold)}</small></div><span className={`nmad-analytics-state ${item.available===0?"is-warning":""}`}>{item.available===0?"Out of stock":`${number(item.available)} left`}</span></div>)}</div>)}
    {alerts!==null&&data.lowStock+data.outOfStock>alerts.length&&<p className="nmad-analytics-footnote">Showing {alerts.length} of {number(data.lowStock+data.outOfStock)} affected SKUs.</p>}

  </section>;<p className="nmad-analytics-footnote">Active variants use their parent product&apos;s low-stock threshold. Stock counts are current, not date-filtered.</p>
}
function RecentOrders({rows}: {rows:RecentOrder[]}) {
  return <section className="nmad-panel nmad-analytics-table-panel">
    <PanelHeading title="Recent orders" description="Latest eight orders in the selected period" icon={<Link href="/admin/orders" prefetch={false} className="nmad-product-secondary">View orders <ArrowRight size={15} aria-hidden="true"/></Link>}/>
    {rows.length===0?<Empty>No orders in this period.</Empty>:<div className="nmad-analytics-table-wrap" tabIndex={0} role="region" aria-label="Recent orders table"><table className="nmad-analytics-table"><thead><tr><th scope="col">Order</th><th scope="col">Status</th><th scope="col">Payment</th><th scope="col">Total</th></tr></thead><tbody>{rows.map(row=><tr key={row.reference}><td><strong className="nmad-reference">{row.reference}</strong><small>{time(row.createdAt)}</small></td><td><Status value={row.status}/></td><td><Status value={row.paymentStatus}/></td><td className="nmad-table-money">{money(row.amountKobo)}</td></tr>)}</tbody></table></div>}
  </section>;
}
function RecentTransactions({rows}: {rows:RecentTransaction[]}) {
  return <section className="nmad-panel nmad-analytics-table-panel">
    <PanelHeading title="Recent test transactions" description="Latest eight Paystack test payment attempts in the selected period" icon={<CreditCard size={22} aria-hidden="true"/>}/>
    {rows.length===0?<Empty>No test payment attempts in this period.</Empty>:<div className="nmad-analytics-table-wrap" tabIndex={0} role="region" aria-label="Recent test transactions table"><table className="nmad-analytics-table"><thead><tr><th scope="col">Transaction / order</th><th scope="col">Status</th><th scope="col">Amount</th></tr></thead><tbody>{rows.map(row=><tr key={row.reference}><td><strong className="nmad-reference">{row.reference}</strong><small className="nmad-reference">{row.orderReference}</small><small>{time(row.createdAt)}</small></td><td><Status value={row.status}/></td><td className="nmad-table-money">{money(row.amountKobo)}</td></tr>)}</tbody></table></div>}
  </section>;
}
export default function AdminOverview({ access, email, sections, days, analytics }: {access:AdminAccess;email:string;sections:AdminSection[];days:AnalyticsPeriod;analytics:AdminAnalytics|null}) {
  const modules=sections.filter(section=>section.slug);
  const allPermissions=access.role==="super_admin"&&access.permissions.includes("*");
  const payment=analytics?.payments, orders=analytics?.orders, customers=analytics?.customers, products=analytics?.products, inventory=analytics?.inventory;
  const hasMetrics=Boolean(payment||orders||customers||products);
  return <>
    <div className="nmad-page-heading nmad-analytics-heading"><div><h1>Dashboard</h1><p>Monitor your NovaMart store performance.</p></div><span className="nmad-status"><CheckCircle2 size={16} aria-hidden="true"/> Access verified</span></div>
    <div className="nmad-analytics-toolbar"><div><h2>Store performance</h2><p>{analytics?`${analytics.startDate} to ${analytics.endDate} · Lagos time · Updated ${time(analytics.asOf)}`:`Last ${days} calendar days · Lagos time`}</p></div><AnalyticsControls days={days}/></div>
    {payment&&<div className="nmad-analytics-test-note" role="note"><Info size={20} aria-hidden="true"/><div><strong>Paystack test mode</strong><p>Payment analytics use simulated test transactions, not actual revenue. Sales reflect confirmed paid test orders only.</p></div></div>}
    {!analytics?<section className="nmad-panel nmad-analytics-error" role="alert"><AlertTriangle size={24} aria-hidden="true"/><h2>Analytics unavailable</h2><p>The dashboard could not retrieve verified store data. Use Refresh to try again. If the issue persists, check that the Phase 7.3 database migration has been applied.</p></section>:
      <>
        {hasMetrics&&<div className="nmad-metrics nmad-live-metrics">
          {payment&&<Metric title="Confirmed test sales" value={money(payment.confirmedSalesKobo)} note={`${number(payment.confirmedOrders)} confirmed test orders`} icon={<Banknote size={22} aria-hidden="true"/>} color="revenue"/>}
          {orders&&<Metric title="Total orders" value={number(orders.total)} note={`${number(orders.paid)} currently paid · Last ${days} days`} icon={<ShoppingBag size={22} aria-hidden="true"/>} color="orders"/>}
          {customers&&<Metric title="Verified customers" value={number(customers.total)} note={`${number(customers.newInPeriod)} registered in period`} icon={<Users size={22} aria-hidden="true"/>} color="customers"/>}
          {products&&<Metric title="Active products" value={number(products.active)} note="Current catalogue" icon={<Package size={22} aria-hidden="true"/>} color="products"/>}
        </div>}
        {!hasMetrics&&!inventory&&<section className="nmad-panel"><Empty>Your role has dashboard access but no store analytics permissions.</Empty></section>}
        {payment&&payment.reviewRequired>0&&<div className="nmad-review-alert"><AlertTriangle size={20} aria-hidden="true"/><span><strong>{number(payment.reviewRequired)} test order{payment.reviewRequired===1?"":"s"} require payment review</strong> in the selected period. These are not included in confirmed test sales.</span></div>}
        {(payment||orders)&&<div className="nmad-analytics-grid">{payment&&<TestSalesChart payments={payment}/>} {orders&&<OrderBreakdown orders={orders}/>}</div>}
        {inventory&&<InventoryPanel data={inventory} alerts={analytics.stockAlerts}/>}
        {analytics.recentOrders!==null&&<RecentOrders rows={analytics.recentOrders}/>}
        {analytics.recentTransactions!==null&&<RecentTransactions rows={analytics.recentTransactions}/>}
      </>}
    <div className="nmad-panels nmad-dashboard-bottom">
      <section className="nmad-panel" aria-labelledby="modules-title">
        <div className="nmad-panel-header"><div><h2 id="modules-title">Store management</h2><p>Modules available to your role.</p></div><span className="nmad-count">{modules.length}</span></div>
        {modules.length?<div className="nmad-module-grid">{modules.map(section=><Link href={adminHref(section.slug)} key={section.slug} className="nmad-module"><span className="nmad-module-icon"><AdminSectionIcon name={section.icon}/></span><span className="nmad-module-copy"><strong>{section.title}</strong><small>{section.phase ? "Planned module" : section.slug==="orders" ? "Order management" : "Product catalogue"}</small></span><ArrowRight size={16} className="nmad-module-arrow" aria-hidden="true"/></Link>)}</div>:<Empty>Your account has dashboard access only.</Empty>}
      </section>
      <section id="your-access" className="nmad-panel nmad-access-panel" aria-labelledby="access-title">
        <div className="nmad-panel-header"><div><h2 id="access-title">Your access</h2><p>Current administrator identity.</p></div><ShieldCheck size={22} className="nmad-access-icon" aria-hidden="true"/></div>
        <dl className="nmad-access-details"><div><dt>Email address</dt><dd>{email}</dd></div><div><dt>Role</dt><dd>{adminRoleLabels[access.role]}</dd></div><div><dt>Permissions</dt><dd>{allPermissions?"All permissions":`${access.permissions.length} assigned`}</dd></div></dl>
        {!allPermissions&&<ul className="nmad-permission-list">{access.permissions.map(permission=><li key={permission}>{permission}</li>)}</ul>}
      </section>
    </div>
  </>;
}
