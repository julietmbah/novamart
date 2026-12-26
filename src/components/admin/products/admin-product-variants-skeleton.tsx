import styles from "./admin-product-variants.module.css";

export default function AdminProductVariantsSkeleton(){
  return <>
    <p className="nm-sr-only" role="status">Loading pricing and product options</p>
    <div className={styles.workspace} aria-hidden="true">
      <div className={"nmc-skeleton "+styles.skeletonLine}/>
      <div className={"nmc-skeleton "+styles.skeletonHeading}/>
      <div className={styles.summary}>{[1,2,3,4].map(i=><div className={styles.metric} key={i}><div className={"nmc-skeleton "+styles.skeletonLine}/><div className={"nmc-skeleton "+styles.skeletonValue}/><div className={"nmc-skeleton "+styles.skeletonLine}/></div>)}</div>
      <div className={styles.panel}><div className={"nmc-skeleton "+styles.skeletonLine}/><div className={styles.fields}>{[1,2,3].map(i=><div key={i} className={"nmc-skeleton "+styles.skeletonField}/>)}</div></div>
      <div className={styles.panel}><div className={"nmc-skeleton "+styles.skeletonLine}/>{[1,2].map(i=><div key={i} className={"nmc-skeleton "+styles.skeletonCard}/>)}</div>
    </div>
  </>;
}
