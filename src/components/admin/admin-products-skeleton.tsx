/** Matches the content of the product listing without remounting the authorized workspace. */
export default function AdminProductsSkeleton() {
  return <>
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
        {Array.from({length: 7}, (_, i) => <div className="nmad-skeleton-product-row" key={i}>
          <div className="nmc-skeleton nmad-skeleton-product-image"/>
          <div className="nmad-skeleton-product-name"><div className="nmc-skeleton"/><div className="nmc-skeleton"/></div>
          <div className="nmc-skeleton nmad-skeleton-product-cell"/>
          <div className="nmc-skeleton nmad-skeleton-product-cell"/>
          <div className="nmc-skeleton nmad-skeleton-product-cell"/>
        </div>)}
      </div>
    </div>
  </>;
}
