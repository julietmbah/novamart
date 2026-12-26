import styles from "./admin-product-publication.module.css";
export default function AdminProductPublicationSkeleton(){
  return <><p className="nm-sr-only" role="status">Loading product visibility</p>
    <div className={styles.workspace} aria-hidden="true">
      <div className={"nmc-skeleton "+styles.skeletonLine}/><div className={"nmc-skeleton "+styles.skeletonHeading}/>
      <div className={styles.statusPanel}><div className={"nmc-skeleton "+styles.skeletonHeading}/><div className={styles.metrics}>{[1,2,3].map(n=><div key={n} className={"nmc-skeleton "+styles.skeletonCard}/>)}</div></div>
      <div className={styles.columns}><div className={styles.panel}>{[1,2,3,4].map(n=><div key={n} className={"nmc-skeleton "+styles.skeletonCard}/>)}</div><div className={styles.panel}>{[1,2].map(n=><div key={n} className={"nmc-skeleton "+styles.skeletonCard}/>)}</div></div>
    </div></>;
}
