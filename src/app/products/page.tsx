import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import Navbar from "@/components/shared/navbar";
import Shop from "@/components/catalogue/shop";
import { getCatalogue } from "@/lib/catalogue/data";
import type { Catalogue } from "@/lib/catalogue/types";
export const metadata: Metadata = { title: "Shop products", description: "Explore electronics, fashion, beauty and home essentials at NovaMart." };
async function ShoppingContent() {
  await connection();
  let catalogue: Catalogue;
  try { catalogue = await getCatalogue(); }
  catch { return <Shop catalogue={{categories:[],subcategories:[],products:[]}} unavailable/>; }
  return <Shop catalogue={catalogue}/>;
}
export default function ProductsPage() {
  return <Suspense fallback={<><Navbar/><main id="main-content" tabIndex={-1} className="nm-shell nmc-shop" aria-busy="true" aria-label="Loading catalogue"><div className="nmc-skeleton nmc-skeleton-hero"/><div className="nmc-grid">{Array.from({length:5},(_,i)=><div key={i} className="nmc-skeleton nmc-skeleton-card"/>)}</div></main></>}><ShoppingContent/></Suspense>;
}
