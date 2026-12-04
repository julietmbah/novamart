import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import Navbar from "@/components/navbar";
import Shop from "@/components/catalogue/shop";
import { getCatalogue } from "@/lib/catalogue/data";
import type { Catalogue } from "@/lib/catalogue/types";
export const metadata: Metadata = { title: "Shop products", description: "Explore electronics, fashion, beauty and home essentials at NovaMart." };
type Params = Promise<{q?: string | string[]; category?: string | string[]}>;
async function ShoppingContent({searchParams}: {searchParams: Params}) {
  await connection();
  const params = await searchParams;
  const query = typeof params.q === "string" ? params.q.slice(0,200) : "";
  const category = typeof params.category === "string" ? params.category.slice(0,100) : "";
  let catalogue: Catalogue;
  try { catalogue = await getCatalogue(); }
  catch { return <Shop catalogue={{categories:[],subcategories:[],products:[]}} initialQuery={query} initialCategory={category} unavailable/>; }
  return <Shop key={JSON.stringify([query,category])} catalogue={catalogue} initialQuery={query} initialCategory={category}/>;
}
export default function ProductsPage({searchParams}: {searchParams: Params}) {
  return <Suspense fallback={<><Navbar/><main id="main-content" className="nm-shell nmc-shop" aria-busy="true" aria-label="Loading catalogue"><div className="nmc-skeleton nmc-skeleton-hero"/><div className="nmc-grid">{Array.from({length:5},(_,i)=><div key={i} className="nmc-skeleton nmc-skeleton-card"/>)}</div></main></>}><ShoppingContent searchParams={searchParams}/></Suspense>;
}
