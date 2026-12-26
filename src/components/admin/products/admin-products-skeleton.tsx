import styles from "./admin-product-list.module.css";

/** Matches the content of the responsive catalogue, not the persistent workspace. */
export default function AdminProductsSkeleton() {
  return <div className={styles.catalogue}>
    <p role="status" className="nm-sr-only">Loading products</p>
    <div className="nmad-skeleton nmad-products-skeleton" aria-hidden="true">
      <div className="nmad-skeleton-heading">
        <div className="nmc-skeleton nmad-skeleton-title"/>
        <div className="nmc-skeleton nmad-skeleton-subtitle"/>
      </div>
      <div className="nmad-metrics nmad-product-metrics">
        {Array.from({length: 4}, (_, i) => <div key={i} className="nmad-metric">
          <div className="nmad-metric-head"><div className="nmc-skeleton nmad-skeleton-line"/><div className="nmc-skeleton nmad-skeleton-icon"/></div>
          <div className="nmc-skeleton nmad-skeleton-value"/>
        </div>)}
      </div>
      <div className="nmad-panel nmad-products-panel">
        <div className="nmc-skeleton nmad-skeleton-section-title"/>
        <div className="nmad-skeleton-product-filters">
          {Array.from({length: 4}, (_, i) => <div className="nmc-skeleton" key={i}/>)}
        </div>
        <div className={styles.skeletonCards}>
          {Array.from({length: 5}, (_, i) => <div className={styles.skeletonCard} key={i}>
            <div className={"nmc-skeleton " + styles.skeletonThumb}/>
            <div className={styles.skeletonInfo}><div className="nmc-skeleton"/><div className="nmc-skeleton"/></div>
            {Array.from({length: 4}, (_, j) => <div className={"nmc-skeleton " + styles.skeletonDetail} key={j}/>)}
            <div className={"nmc-skeleton " + styles.skeletonButtons}/>
          </div>)}
        </div>
      </div>
    </div>
  </div>;
}
