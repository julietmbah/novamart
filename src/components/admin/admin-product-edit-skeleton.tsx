/** Only the product form is pending; the authorized workspace remains mounted. */
export default function AdminProductEditSkeleton() {
  return <>
    <p role="status" className="nm-sr-only">Loading product details</p>
    <div className="nmad-skeleton nmad-create-skeleton" aria-hidden="true">
      <div className="nmad-skeleton-heading">
        <div className="nmc-skeleton nmad-skeleton-title"/>
        <div className="nmc-skeleton nmad-skeleton-subtitle"/>
      </div>
      {[4,3].map((count,index) => <div key={index} className="nmad-panel nmad-create-panel">
        <div className="nmc-skeleton nmad-skeleton-section-title"/>
        <div className="nmad-create-skeleton-fields">
          {Array.from({length:count},(_,i)=><div className="nmc-skeleton" key={i}/>)}
        </div>
      </div>)}
    </div>
  </>;
}
