"use client";

import Link from "next/link";
import { useEffect,useRef,useState } from "react";
import { ArrowRight,ChevronLeft,ChevronRight,ShoppingBag,Clock3,CreditCard,PackageCheck,Search,RefreshCw,SearchX,CircleAlert,Info } from "lucide-react";
import { customerTypeLabels,defaultOrderQuery,formatOrderCount as number,formatOrderDate as date,formatOrderMoney as money,
  normalizeOrderSearch,orderStatusLabels,paymentStatusLabels,orderStatuses,paymentStatuses,orderCustomerTypes,orderPeriods,orderPageSizes,parseAdminOrderList,
  type AdminOrderList,type OrderListQuery } from "@/lib/admin/orders/orders";
import AdminOrderStatus from "./admin-order-status";
import { OrderRowsSkeleton } from "./admin-orders-skeleton";
import styles from "./admin-orders.module.css";

type State={status:"ready";data:AdminOrderList}|{status:"loading";counts:AdminOrderList["counts"]|null}|{status:"unavailable"|"anonymous"|"denied"};
const periodLabels={0:"All time",7:"Last 7 days",30:"Last 30 days",90:"Last 90 days"} as const;
const sortLabels={newest:"Newest first",oldest:"Oldest first",total_desc:"Highest total first",total_asc:"Lowest total first"} as const;
const metrics=[
  {key:"total",label:"Total orders",icon:ShoppingBag,color:"orders"},
  {key:"pendingPayment",label:"Pending payment",icon:Clock3,color:"customers"},
  {key:"paid",label:"Paid orders",icon:CreditCard,color:"revenue"},
  {key:"delivered",label:"Delivered",icon:PackageCheck,color:"products"},
] as const;

function OrderTable({data}:{data:AdminOrderList}){
  return <div className={styles.tableFrame}>
    <table role="table" className={styles.table}>
      <caption className="nm-sr-only">Order listing, status, payment and total</caption>
      <thead role="rowgroup"><tr role="row">{["Order","Recipient","Order status","Payment","Total (NGN)","Details"].map(label=><th key={label} scope="col" role="columnheader">{label}</th>)}</tr></thead>
      <tbody role="rowgroup">{data.rows.map(row=><tr role="row" key={row.id}>
        <td role="cell" className={styles.identityCell}><Link href={"/admin/orders/"+row.id} prefetch={false} className={styles.reference}>{row.reference}</Link><small><time dateTime={row.createdAt}>{date(row.createdAt)}</time></small></td>
        <td role="cell" className={styles.recipientCell}><span className={styles.mobileLabel}>Recipient</span><strong>{row.recipientName}</strong><small>{customerTypeLabels[row.customerType]}</small></td>
        <td role="cell"><span className={styles.mobileLabel}>Order status</span><AdminOrderStatus value={row.status}/></td>
        <td role="cell"><span className={styles.mobileLabel}>Payment</span><AdminOrderStatus value={row.paymentStatus}/></td>
        <td role="cell"><span className={styles.mobileLabel}>Order total</span><strong className={styles.money}>{money(row.totalKobo)}</strong><small>{number(row.units)} {row.units===1?"unit":"units"}</small></td>
        <td role="cell" className={styles.actionCell}><Link href={"/admin/orders/"+row.id} prefetch={false} className={styles.detailsLink} aria-label={"View details for "+row.reference}>View details <ArrowRight size={15} aria-hidden="true"/></Link></td>
      </tr>)}</tbody>
    </table>
  </div>;
}
function Pagination({data,onPage}:{data:AdminOrderList;onPage:(page:number)=>void}){
  const start=data.total?(data.page-1)*data.pageSize+1:0,end=Math.min(data.page*data.pageSize,data.total);
  return <div className="nmad-product-pagination">
    <span>Showing {number(start)}–{number(end)} of {number(data.total)} orders</span>
    <nav aria-label="Order pagination" className="nmad-product-pages">
      <button type="button" className="nmad-product-secondary" disabled={data.page<=1} onClick={()=>onPage(data.page-1)}><ChevronLeft size={16} aria-hidden="true"/> Previous</button>
      <span>Page {number(data.page)} of {number(data.pages)}</span>
      <button type="button" className="nmad-product-secondary" disabled={data.page>=data.pages||data.page>=1000000} onClick={()=>onPage(data.page+1)}>Next <ChevronRight size={16} aria-hidden="true"/></button>
    </nav>
  </div>;
}

export default function AdminOrderList({initialData}:{initialData:AdminOrderList|null}){
  const [state,setState]=useState<State>(initialData?{status:"ready",data:initialData}:{status:"unavailable"});
  const [query,setQuery]=useState<OrderListQuery>(defaultOrderQuery);
  const [search,setSearch]=useState("");
  const nextQuery=useRef<OrderListQuery>(defaultOrderQuery);
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const controller=useRef<AbortController|null>(null);
  const sequence=useRef(0);

  useEffect(()=>()=>{
    sequence.current++;
    if(timer.current!==null)clearTimeout(timer.current);
    controller.current?.abort();
  },[]);

  function request(next:OrderListQuery,delay=0){
    const requestId=++sequence.current;
    if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}
    controller.current?.abort();
    nextQuery.current=next;
    setQuery(next);
    setState(current=>({status:"loading",counts:current.status==="ready"?current.data.counts:current.status==="loading"?current.counts:null}));
    async function run(){
      const abort=new AbortController();controller.current=abort;
      const timeout=setTimeout(()=>abort.abort(),25000);
      try{
        const response=await fetch("/api/admin/orders",{method:"POST",credentials:"same-origin",cache:"no-store",
          headers:{"Content-Type":"application/json"},body:JSON.stringify(next),signal:abort.signal});
        if(sequence.current!==requestId)return;
        if(response.status===401){setState({status:"anonymous"});return;}
        if(response.status===403){setState({status:"denied"});return;}
        if(!response.ok)throw Error("Unable to load orders.");
        const data=parseAdminOrderList(await response.json(),next);
        if(sequence.current!==requestId)return;
        nextQuery.current={...next,page:data.page};
        setQuery({...next,page:data.page});
        setState({status:"ready",data});
      }catch{
        if(sequence.current===requestId)setState({status:"unavailable"});
      }finally{clearTimeout(timeout);}
    }
    if(delay)timer.current=setTimeout(()=>{timer.current=null;void run();},delay);
    else void run();
  }
  const filter=(changes:Partial<OrderListQuery>)=>request({...nextQuery.current,...changes,page:1});
  function typeSearch(value:string){
    setSearch(value);
    request({...nextQuery.current,q:normalizeOrderSearch(value),page:1},300);
  }
  function clear(){
    setSearch("");request(defaultOrderQuery);
  }
  const data=state.status==="ready"?state.data:null;
  const loading=state.status==="loading";
  const counts=data?.counts??(state.status==="loading"?state.counts:null);
  const blocked=state.status==="anonymous"||state.status==="denied";
  return <div className={styles.workspace}>
    <div className="nmad-page-heading"><div><h1>Orders</h1><p>Review customer and guest orders, payments and delivery information.</p></div></div>
    <div className={styles.notice}><Info size={19} aria-hidden="true"/><div><strong>Test-mode store</strong><p>Payments are simulated. Order amounts are not actual revenue.</p></div></div>
    {counts&&<section aria-label="All-time order totals" className={styles.metricsSection}>
      <div className={styles.metricHeading}><h2>Order overview</h2><span>All time</span></div>
      <div className="nmad-metrics nmad-product-metrics">{metrics.map(m=><div className="nmad-metric" key={m.key}>
        <div className="nmad-metric-head"><span>{m.label}</span><span className={"nmad-metric-icon nmad-metric-"+m.color}><m.icon size={21} aria-hidden="true"/></span></div>
        <strong>{number(counts[m.key])}</strong>
      </div>)}</div>
    </section>}
    <section className={"nmad-panel "+styles.listPanel} aria-labelledby="order-list-heading">
      <div className="nmad-panel-header"><div><h2 id="order-list-heading">Order list</h2><p>{data?number(data.total)+" "+(data.total===1?"order":"orders")+" found":"Search and filter your orders."}</p></div></div>
      {!blocked&&<div className="nmad-product-controls">
        <div className={styles.controls} role="search" aria-label="Filter orders">
          <div className="nmad-product-search"><label htmlFor="order-search">Search orders</label><div className="nmad-product-search-field">
            <Search size={18} aria-hidden="true"/><input id="order-search" type="search" maxLength={100} value={search}
              placeholder="Order number, customer, email, product or SKU" autoComplete="off"
              onChange={e=>typeSearch(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();request({...nextQuery.current,page:1});}}}/>
          </div></div>
          <div className={styles.filterGrid}>
            <label>Order status<select value={query.status} onChange={e=>filter({status:e.target.value as OrderListQuery["status"]})}>
              <option value="all">All statuses</option>{orderStatuses.map(s=><option key={s} value={s}>{orderStatusLabels[s]}</option>)}
            </select></label>
            <label>Payment status<select value={query.payment} onChange={e=>filter({payment:e.target.value as OrderListQuery["payment"]})}>
              <option value="all">All payments</option>{paymentStatuses.map(s=><option key={s} value={s}>{paymentStatusLabels[s]}</option>)}
            </select></label>
            <label>Customer type<select value={query.customer} onChange={e=>filter({customer:e.target.value as OrderListQuery["customer"]})}>
              <option value="all">All customers</option>{orderCustomerTypes.map(s=><option key={s} value={s}>{customerTypeLabels[s]}</option>)}
            </select></label>
            <label>Order date<select value={query.days} onChange={e=>filter({days:Number(e.target.value) as OrderListQuery["days"]})}>
              {orderPeriods.map(s=><option key={s} value={s}>{periodLabels[s]}</option>)}
            </select></label>
            <label>Sort by<select value={query.sort} onChange={e=>filter({sort:e.target.value as OrderListQuery["sort"]})}>
              {Object.entries(sortLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
            </select></label>
            <label>Orders per page<select value={query.size} onChange={e=>filter({size:Number(e.target.value) as OrderListQuery["size"]})}>
              {orderPageSizes.map(s=><option key={s} value={s}>{s}</option>)}
            </select></label>
          </div>
          <div className="nmad-product-filter-actions">
            <button type="button" className="nmad-product-secondary" onClick={clear}>Clear filters</button>
            <span className="nmad-product-update-status" role="status" aria-live="polite">{loading?"Updating orders":""}</span>
            <button type="button" className="nmad-product-secondary nmad-product-refresh" onClick={()=>request(nextQuery.current)}><RefreshCw size={16} aria-hidden="true"/> Refresh list</button>
          </div>
        </div>
      </div>}
      <div aria-busy={loading}>
        {loading?<OrderRowsSkeleton/>:blocked?<div className="nmad-product-empty" role="alert"><CircleAlert size={30} aria-hidden="true"/><h3>{state.status==="anonymous"?"Your session has ended":"Access denied"}</h3><p>{state.status==="anonymous"?"Sign in again to continue.":"You do not have permission to view orders."}</p><Link href={state.status==="anonymous"?"/admin/login":"/admin/access-denied"} className="nmad-product-secondary" prefetch={false}>{state.status==="anonymous"?"Administrator sign in":"Access information"}</Link></div>:
          !data?<div className="nmad-product-empty" role="alert"><CircleAlert size={30} aria-hidden="true"/><h3>Unable to load orders</h3><p>Check your connection and refresh the list to try again.</p><button type="button" className="nmad-product-secondary" onClick={()=>request(nextQuery.current)}>Try again</button></div>:
          <>{data.rows.length?<OrderTable data={data}/>:<div className="nmad-product-empty"><SearchX size={30} aria-hidden="true"/><h3>{data.counts.total?"No matching orders":"No orders yet"}</h3><p>{data.counts.total?"Try another search or clear your filters.":"Orders will appear here when customers place an order."}</p>{data.counts.total>0&&<button type="button" className="nmad-product-secondary" onClick={clear}>Clear filters</button>}</div>}
          <Pagination data={data} onPage={page=>request({...nextQuery.current,page})}/></>}
      </div>
    </section>
  </div>;
}
