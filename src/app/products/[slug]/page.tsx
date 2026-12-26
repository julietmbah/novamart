import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronRight, PackageOpen } from "lucide-react";
import Navbar from "@/components/shared/navbar";
import CatalogueFooter from "@/components/catalogue/catalogue-footer";
import WishlistButton from "@/components/wishlist/wishlist-button";
import VariantSelector from "@/components/catalogue/variant-selector";
import ProductGallery from "@/components/catalogue/product-gallery";
import { getCatalogue } from "@/lib/catalogue/data";
import { type Catalogue } from "@/lib/catalogue/types";
async function Details({params}: {params:Promise<{slug:string}>}) {
 await connection();
 const {slug} = await params;
 let catalogue: Catalogue;
 try { catalogue = await getCatalogue(); } catch { return <div className="nmc-empty" role="alert"><PackageOpen size={36}/><h1>Product temporarily unavailable</h1><Link className="nm-button nm-primary" href="/products">Return to shop</Link></div>; }
 const product = catalogue.products.find(p=>p.slug===slug);
 if (!product) notFound();
 const category = catalogue.categories.find(c=>c.id===product.category_id);
 return <><nav className="nmc-breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={14}/><Link href="/products">Shop</Link><ChevronRight size={14}/><span>{product.name}</span></nav><div className="nmc-details"><ProductGallery key={product.id} images={product.images} name={product.name}/><section className="nmc-detail-info"><span className="nmc-overline">{category?.name ?? "NovaMart"} {product.brand && ` / ${product.brand}`}</span><h1>{product.name}</h1><VariantSelector key={product.id} product={product}/><WishlistButton productId={product.id} name={product.name}/><div className="nmc-description"><h2>About this product</h2><p>{product.description}</p></div><div className="nmc-specs"><h2>Product specifications</h2>{Object.keys(product.specifications).length ? <dl>{Object.entries(product.specifications).map(([key,value])=><div key={key}><dt>{key}</dt><dd>{typeof value==="string"||typeof value==="number"?String(value):JSON.stringify(value)}</dd></div>)}</dl>:<p>No additional specifications available.</p>}</div><Link className="nmb-back" href="/products"><ArrowLeft size={18}/> Continue shopping</Link><p className="nmc-muted">Payments are in test mode. No real money will be charged.</p></section></div></>;
}
export default function ProductDetailsPage({params}: {params:Promise<{slug:string}>}) {return <><Suspense fallback={null}><Navbar/></Suspense><main id="main-content" tabIndex={-1} className="nm-shell nmc-shop"><Suspense fallback={<div className="nmc-details nmc-details-loading" aria-label="Loading product" aria-busy="true"><div className="nmc-skeleton nmc-gallery-main"/><div className="nmc-detail-info"><div className="nmc-skeleton nmb-skeleton-title"/><div className="nmc-skeleton nmb-skeleton-summary"/><div className="nmc-skeleton nmb-skeleton-summary"/><div className="nmc-skeleton nmb-skeleton-summary"/></div></div>}><Details params={params}/></Suspense></main><CatalogueFooter/></>;}
