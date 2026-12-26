import styles from "./admin-orders.module.css";
export function OrderRowsSkeleton(){
  return <div className={"nmad-skeleton "+styles.skeletonRows} aria-hidden="true">
    {Array.from({length:4},(_,i)=><div className={styles.skeletonRow} key={i}>
      <div className={styles.skeletonIdentity}><div className="nmc-skeleton"/><div className="nmc-skeleton"/></div>
      {Array.from({length:4},(_,j)=><div key={j} className="nmc-skeleton"/>)}
    </div>)}
  </div>;
}
/** Page-content placeholders only: administrator sidebar/header stay mounted. */
export default function AdminOrdersSkeleton({detail=false}:{detail?:boolean}){
  return <div className={styles.workspace}>
    <p className="nm-sr-only" role="status">{detail?"Loading order details":"Loading orders"}</p>
    <div className="nmad-skeleton" aria-hidden="true">
      <div className="nmad-skeleton-heading"><div className="nmc-skeleton nmad-skeleton-title"/><div className="nmc-skeleton nmad-skeleton-subtitle"/></div>
      {detail?<div className={styles.detailGrid}>
        <div className="nmad-panel"><div className="nmc-skeleton nmad-skeleton-section-title"/><OrderRowsSkeleton/></div>
        <div className="nmad-panel"><div className="nmc-skeleton nmad-skeleton-section-title"/><OrderRowsSkeleton/></div>
      </div>:<>
        <div className="nmad-metrics nmad-product-metrics">{Array.from({length:4},(_,i)=><div className="nmad-metric" key={i}><div className="nmad-metric-head"><div className="nmc-skeleton nmad-skeleton-line"/><div className="nmc-skeleton nmad-skeleton-icon"/></div><div className="nmc-skeleton nmad-skeleton-value"/></div>)}</div>
        <div className="nmad-panel"><div className="nmc-skeleton nmad-skeleton-section-title"/><div className={styles.skeletonFilters}>{Array.from({length:6},(_,i)=><div key={i} className="nmc-skeleton"/>)}</div><OrderRowsSkeleton/></div>
      </>}
    </div>
  </div>;
}
