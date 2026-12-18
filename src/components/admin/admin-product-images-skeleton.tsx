export default function AdminProductImagesSkeleton(){
  return <>
    <p className="nm-sr-only" role="status">Loading product images</p>
    <div className="nmad-skeleton nmad-create-skeleton" aria-hidden="true">
      <div className="nmad-skeleton-heading"><div className="nmc-skeleton nmad-skeleton-title"/><div className="nmc-skeleton nmad-skeleton-subtitle"/></div>
      <div className="nmad-panel nmad-media-panel"><div className="nmc-skeleton nmad-skeleton-section-title"/>
        <div className="nmc-skeleton nmad-media-upload-placeholder"/>
        <div className="nmad-media-grid">{[1,2,3].map(i=><div className="nmc-skeleton nmad-media-image-placeholder" key={i}/>)}</div>
      </div>
    </div>
  </>;
}
