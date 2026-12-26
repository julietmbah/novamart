import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import Navbar from "@/components/shared/navbar";
import CatalogueFooter from "@/components/catalogue/catalogue-footer";
import WishlistContent from "@/components/wishlist/wishlist-content";
import { getCatalogue } from "@/lib/catalogue/data";
export const metadata:Metadata={title:"My wishlist",robots:{index:false,follow:false}};
async function Content() {
  await connection();

  const catalogue = await getCatalogue().catch(() => null);

  return (
    <WishlistContent
      products={catalogue?.products ?? []}
      catalogueUnavailable={catalogue === null}
    />
  );
}
export default function WishlistPage(){return <><Suspense fallback={null}><Navbar/></Suspense><main id="main-content" tabIndex={-1} className="nm-shell nmc-shop"><Suspense fallback={<div className="nmc-grid" aria-busy="true" aria-label="Loading wishlist">{[1,2,3].map(n=><div className="nmc-skeleton nmw-skeleton" key={n}/>)}</div>}><Content/></Suspense></main><CatalogueFooter/></>;}
