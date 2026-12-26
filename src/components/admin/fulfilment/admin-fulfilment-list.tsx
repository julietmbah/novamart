"use client";
import Link from "next/link";
import { useEffect,useRef,useState } from "react";
import { ArrowRight,ChevronLeft,ChevronRight,PackageCheck,Truck,Package,Clock3,RefreshCw,Search,CircleAlert,SearchX,Info } from "lucide-react";
import { defaultFulfilmentQuery,fulfilmentStatuses,formatDeliveryDate,parseFulfilmentList,providerLabels,type FulfilmentList,type FulfilmentQuery } from "@/lib/admin/fulfilment/fulfilment";
import { formatOrderDate,formatOrderCount as number,normalizeOrderSearch,orderPageSizes,orderStatusLabels } from "@/lib/admin/orders/orders";
import AdminOrderStatus from "../orders/admin-order-status";
import { OrderRowsSkeleton } from "../orders/admin-orders-skeleton";
import styles from "../orders/admin-orders.module.css";
import shipping from "./admin-fulfilment.module.css";
const metrics=[{key:"confirmed",label:"Awaiting preparation",icon:Clock3,color:"customers"},{key:"processing",label:"Preparing orders",icon:Package,color:"orders"},
  {key:"shipped",label:"In transit",icon:Truck,color:"products"},{key:"delivered",label:"Delivered",icon:PackageCheck,color:"revenue"}] as const;
type State={status:"ready";data:FulfilmentList}|{status:"loading";counts:FulfilmentList["counts"]|null}|{status:"unavailable"|"anonymous"|"denied"};
export default function AdminFulfilmentList({initialData}:{initialData:FulfilmentList|null}){
  const [state,setState]=useState<State>(initialData?{status:"ready",data:initialData}:{status:"unavailable"});
  const [query,setQuery]=useState(defaultFulfilmentQuery),[search,setSearch]=useState("");
  const nextQuery=useRef(defaultFulfilmentQuery),timer=useRef<ReturnType<typeof setTimeout>|null>(null),controller=useRef<AbortController|null>(null),sequence=useRef(0);
  useEffect(()=>()=>{sequence.current++;if(timer.current!==null)clearTimeout(timer.current);controller.current?.abort();},[]);
  function request(next:FulfilmentQuery,delay=0){
    const id=++sequence.current;if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}controller.current?.abort();
    nextQuery.current=next;setQuery(next);
    setState(current=>({status:"loading",counts:current.status==="ready"?current.data.counts:current.status==="loading"?current.counts:null}));
    async function run(){
      const abort=new AbortController();controller.current=abort;const timeout=setTimeout(()=>abort.abort(),25000);
      try{
        const r=await fetch("/api/admin/shipping",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify(next),signal:abort.signal});
        if(sequence.current!==id)return;
        if(r.status===401){setState({status:"anonymous"});return;}
        if(r.status===403){setState({status:"denied"});return;}
        if(!r.ok)throw Error("Unable to load shipments");
        const data=parseFulfilmentList(await r.json(),next);if(sequence.current!==id)return;
        nextQuery.current={...next,page:data.page};setQuery({...next,page:data.page});setState({status:"ready",data});
      }catch{if(sequence.current===id)setState({status:"unavailable"});}finally{clearTimeout(timeout);}
    }
    if(delay)timer.current=setTimeout(()=>{timer.current=null;void run();},delay);else void run();
  }
  const filter=(changes:Partial<FulfilmentQuery>)=>request({...nextQuery.current,...changes,page:1});
  function clear(){setSearch("");request(defaultFulfilmentQuery);}
  const data=state.status==="ready"?state.data:null,loading=state.status==="loading",counts=data?.counts??(state.status==="loading"?state.counts:null);
  const blocked=state.status==="anonymous"||state.status==="denied";
  return <div className={styles.workspace}>
    <div className="nmad-page-heading"><div><h1>Shipping &amp; delivery</h1><p>Prepare orders, record shipment details and monitor delivery progress.</p></div></div>
    <div className={styles.notice}><Info size={19} aria-hidden="true"/><div><strong>Test deliveries</strong><p>Paid orders appear here. Check payment and stock before moving an order to the next delivery step. No real parcel will be sent.</p></div></div>
    {counts&&<section className={styles.metricsSection} aria-label="All-time paid order stages"><div className={styles.metricHeading}><h2>Fulfilment overview</h2><span>All time</span></div>
      <div className="nmad-metrics nmad-product-metrics">{metrics.map(m=><div className="nmad-metric" key={m.key}><div className="nmad-metric-head"><span>{m.label}</span><span className={"nmad-metric-icon nmad-metric-"+m.color}><m.icon size={21} aria-hidden="true"/></span></div><strong>{number(counts[m.key])}</strong></div>)}</div></section>}
    <section className="nmad-panel" aria-labelledby="shipping-list-heading">
      <div className="nmad-panel-header"><div><h2 id="shipping-list-heading">Delivery orders</h2><p>{data?number(data.total)+" "+(data.total===1?"order":"orders")+" found":"Search and filter paid orders."}</p></div></div>
      {!blocked&&<div className="nmad-product-controls"><div className={styles.controls} role="search" aria-label="Filter shipments">
        <div className="nmad-product-search"><label htmlFor="shipping-search">Search shipments</label><div className="nmad-product-search-field"><Search size={18} aria-hidden="true"/><input id="shipping-search" type="search" maxLength={100} placeholder="Order or tracking reference, destination state" value={search} autoComplete="off" onChange={e=>{setSearch(e.target.value);request({...nextQuery.current,q:normalizeOrderSearch(e.target.value),page:1},300);}}/></div></div>
        <div className={styles.filterGrid}><label>Order status<select value={query.status} onChange={e=>filter({status:e.target.value as FulfilmentQuery["status"]})}><option value="all">All stages</option>{fulfilmentStatuses.map(s=><option key={s} value={s}>{orderStatusLabels[s]}</option>)}</select></label>
          <label>Tracking details<select value={query.tracking} onChange={e=>filter({tracking:e.target.value as FulfilmentQuery["tracking"]})}><option value="all">All orders</option><option value="recorded">Recorded</option><option value="missing">Not recorded</option></select></label>
          <label>Orders per page<select value={query.size} onChange={e=>filter({size:Number(e.target.value) as FulfilmentQuery["size"]})}>{orderPageSizes.map(s=><option key={s} value={s}>{s}</option>)}</select></label></div>
        <div className="nmad-product-filter-actions"><button className="nmad-product-secondary" type="button" onClick={clear}>Clear filters</button><span role="status" className="nmad-product-update-status">{loading?"Updating shipments":""}</span>
          <button type="button" className="nmad-product-secondary nmad-product-refresh" onClick={()=>request(nextQuery.current)}><RefreshCw size={16} aria-hidden="true"/> Refresh list</button></div>
      </div></div>}
      <div aria-busy={loading}>
        {loading?<OrderRowsSkeleton/>:blocked?<div className="nmad-product-empty" role="alert"><CircleAlert size={30} aria-hidden="true"/><h3>{state.status==="anonymous"?"Your session has ended":"Access denied"}</h3><Link className="nmad-product-secondary" href={state.status==="anonymous"?"/admin/login":"/admin/access-denied"} prefetch={false}>Continue</Link></div>:
        !data?<div className="nmad-product-empty" role="alert"><CircleAlert size={30} aria-hidden="true"/><h3>Unable to load shipments</h3><p>Check your connection and try again.</p><button type="button" className="nmad-product-secondary" onClick={()=>request(nextQuery.current)}>Try again</button></div>:
        <>{data.rows.length?<div className={shipping.cards}>{data.rows.map(row=><article className={shipping.card} key={row.id}>
          <div className={shipping.cardHead}><div><Link className={styles.reference} href={"/admin/orders/"+row.id+"#fulfilment"} prefetch={false}>{row.reference}</Link><p className={styles.subtle}>Placed {formatOrderDate(row.createdAt)}</p></div><AdminOrderStatus value={row.status}/></div>
          <dl><div><dt>Destination</dt><dd>{row.state}</dd></div><div><dt>Delivery provider</dt><dd>{row.provider?providerLabels[row.provider]:"Not recorded"}</dd></div>
            <div><dt>Tracking reference</dt><dd>{row.trackingReference??"Not recorded"}</dd></div><div><dt>Estimated delivery</dt><dd>{row.estimatedDelivery?formatDeliveryDate(row.estimatedDelivery):"Not recorded"}</dd></div></dl>
          <div className={shipping.cardFooter}><Link href={"/admin/orders/"+row.id+"#fulfilment"} prefetch={false} className={styles.detailsLink}>View fulfilment <ArrowRight size={15} aria-hidden="true"/></Link></div>
          </article>)}</div>:<div className="nmad-product-empty"><SearchX size={30} aria-hidden="true"/><h3>No matching shipments</h3><p>Paid orders appear here after confirmation. Try adjusting your filters.</p><button className="nmad-product-secondary" type="button" onClick={clear}>Clear filters</button></div>}
          <div className="nmad-product-pagination"><span>Showing {number(data.total?(data.page-1)*data.pageSize+1:0)}–{number(Math.min(data.total,data.page*data.pageSize))} of {number(data.total)} orders</span>
            <nav aria-label="Shipment pagination" className="nmad-product-pages"><button className="nmad-product-secondary" type="button" disabled={data.page===1} onClick={()=>request({...nextQuery.current,page:data.page-1})}><ChevronLeft size={16} aria-hidden="true"/> Previous</button><span>Page {number(data.page)} of {number(data.pages)}</span><button className="nmad-product-secondary" type="button" disabled={data.page>=data.pages||data.page>=1000000} onClick={()=>request({...nextQuery.current,page:data.page+1})}>Next <ChevronRight size={16} aria-hidden="true"/></button></nav></div></>}
      </div>
    </section>
  </div>;
}
