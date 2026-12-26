"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, ChevronLeft, ChevronRight, LayoutGrid, PackageOpen, Pause, Play, Search, SlidersHorizontal, Sparkles, X } from "lucide-react";
import Navbar, { type ShopCategory } from "@/components/shared/navbar";
import WishlistButton from "@/components/wishlist/wishlist-button";
import AddToCart from "@/components/cart/add-to-cart";
import CatalogueImage from "./catalogue-image";
import CatalogueFooter from "./catalogue-footer";
import { useReducedMotion } from "@/components/ui/use-reduced-motion";
import { money, type Catalogue, type Product } from "@/lib/catalogue/types";

import { useAvailableProducts } from "@/lib/catalogue/use-availability";
import { stockClass,stockLabel } from "@/lib/catalogue/availability";
import { filterCatalogueProducts } from "@/lib/catalogue/browse-products";

import { catalogueBrowseHref, cataloguePage, DEFAULT_CATALOGUE_BROWSE, readCatalogueBrowse, type CatalogueBrowse, type CatalogueSort } from "@/lib/catalogue/browse-url";
function ProductCard({ product, category, known, eager }: { product: Product; category: string; known:boolean; eager:boolean }) {
  const image = product.images[0];
  const discount = product.compare_at_price && product.compare_at_price > product.price ? Math.round((1-product.price/product.compare_at_price)*100) : 0;
  return <article className="nmc-card">
    <div className="nmw-media"><Link href={`/products/${product.slug}`} className="nmc-card-media">
      <CatalogueImage src={image?.image_url} alt={image?.alt_text || product.name} eager={eager}/>
      <span className="nmc-card-badges">{discount > 0 && <span className="nmc-discount">-{discount}%</span>}{product.is_new_arrival && <span className="nmc-new">New</span>}</span>
      <span className="nmc-hover-preview">{product.short_description || product.description}<span>View product <ArrowRight size={15}/></span></span>
    </Link><WishlistButton productId={product.id} name={product.name} compact/></div>
    <div className="nmc-card-body"><span className="nmc-muted nmc-overline">{category}</span><h3><Link href={`/products/${product.slug}`}>{product.name}</Link></h3>
      <div className="nmc-price"><strong>{money(product.price)}</strong>{product.compare_at_price && <del>{money(product.compare_at_price)}</del>}</div>
      <p className={stockClass(product.stock_quantity,known)}><span/>{stockLabel(product.stock_quantity,known)}</p>
      <div className="nmc-card-actions">
        {product.has_variants ? <Link href={`/products/${product.slug}`} className="nm-button nm-primary nmc-select-options">Select options <ArrowRight size={15}/></Link> : <AddToCart productId={product.id} variantId={null} stock={product.stock_quantity} stockKnown={known} ready compact/>}
        <Link href={`/products/${product.slug}`} className="nmc-card-link">View details <ArrowRight size={15}/></Link>
      </div>
    </div>
  </article>;
}
export default function Shop({catalogue, unavailable = false}: {catalogue: Catalogue; unavailable?: boolean}) {
  const { categories, subcategories } = catalogue;
  const {products,known}=useAvailableProducts(catalogue.products);
  const params = useSearchParams();
  const { search, category, sub, sort, stock, sale, page } = readCatalogueBrowse(params, categories, subcategories);
  // Only the unsubmitted search text is local. External URL navigation updates it.
  const [draft, setDraft] = useState({ search, value: search });
  if (draft.search !== search) setDraft({ search, value: search });
  const query = draft.search === search ? draft.value : search;
  function setQuery(value: string) { setDraft({ search, value }); }
  const [filters,setFilters] = useState(false);
  const [slide,setSlide] = useState(0);
  const [paused,setPaused] = useState(false);
  const [hovered,setHovered] = useState(false);
  const [focused,setFocused] = useState(false);
  const reduced = useReducedMotion();
  const motionPaused = paused || hovered || focused || reduced;
  const slides = useMemo(() => products.filter(p => p.is_featured && p.stock_quantity > 0 && known && p.images.length).slice(0,3), [products,known]);
  useEffect(() => { if (motionPaused || slides.length < 2) return; const timer = window.setInterval(() => setSlide(s => (s+1)%slides.length), 6500); return () => window.clearInterval(timer); }, [motionPaused,slides.length]);
  const featured = slides[slide % Math.max(slides.length,1)];
  const catName = (id: string) => categories.find(c => c.id === id)?.name ?? "NovaMart";
  // Derive the results directly from the URL filters and current availability.
  // Avoid a manual memo whose dependencies the React Compiler cannot preserve.
  const filtered = filterCatalogueProducts(products, categories, subcategories, { search, category, sub, sort, stock, sale }, known);
  const { pages, current, shown } = cataloguePage(filtered, page);
  const active = Boolean(search || category || sub || stock || sale || sort !== "featured");
  function scrollResults() { document.getElementById("catalogue-results")?.scrollIntoView({block:"start"}); }
  function updateBrowse(patch: Partial<CatalogueBrowse>, focusResults = false) {
    const url = new URL(window.location.href);
    const href = catalogueBrowseHref(url, patch, categories, subcategories, focusResults);
    // Native history keeps this already-loaded catalogue local while updating
    // Next's search parameters and supporting refresh and Back/Forward.
    if (href !== url.pathname + url.search + url.hash) window.history.pushState(null, "", href);
    if (focusResults) scrollResults();
  }
  function selectCategory(id: string) { updateBrowse({category:id,sub:""},true); }
  function clear() { setQuery(""); updateBrowse(DEFAULT_CATALOGUE_BROWSE); }
  function submitSearch(value: string, focusResults = false) { setQuery(value.trim().slice(0,200)); updateBrowse({search:value},focusResults); }
  const browse = {query,onQueryChange:setQuery,onSearch:(value:string)=>submitSearch(value,true),onCategory:(value:ShopCategory)=>selectCategory(categories.find(c=>c.name===value)?.id ?? ""),onClear:()=>submitSearch("")};
  return <div className="nm-store"><Navbar browse={browse}/><main id="main-content" tabIndex={-1} className="nm-shell nmc-shop">
    <nav className="nmc-breadcrumb" aria-label="Breadcrumb"><Link href="/">Home</Link><ChevronRight size={14}/><span>Shop</span></nav>
    {unavailable ? <section className="nmc-empty" role="alert"><PackageOpen size={38}/><h1>Our catalogue is temporarily unavailable</h1><p>We could not load products. Please try again.</p><Link className="nm-button nm-primary" href="/products" onClick={e=>{e.preventDefault();window.location.reload();}}>Try again</Link></section> : <>
    <section className="nmc-hero" aria-label="Featured collection" onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)} onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false);}}>
      <div className="nmc-hero-copy"><span className="nmc-eyebrow"><Sparkles size={15}/> THE NOVAMART COLLECTION</span><h1>Discover more.<br/>Shop better.</h1><p>Everyday essentials, standout finds and products you’ll love — all in one place.</p><div className="nmc-hero-actions"><button className="nm-button nm-primary" onClick={scrollResults}>Explore products <ArrowRight size={18}/></button>{featured && <Link href={`/products/${featured.slug}`} className="nmc-hero-link">View featured item <ArrowRight size={16}/></Link>}</div></div>
      {featured && (
        <div className="nmc-hero-visual">
          <div className="nmc-hero-stage">
            <div className="nmc-hero-orbit" data-paused={motionPaused} aria-hidden="true">
              <div className="nmc-hero-ring" />
              <svg className="nmc-orbit-text" viewBox="0 0 280 280" focusable="false">
                <defs>
                  <path id="nmc-hero-orbit-path" d="M140 19 A121 121 0 1 1 140 261 A121 121 0 1 1 140 19" />
                </defs>
                <text fill="currentColor">
                  <textPath href="#nmc-hero-orbit-path" textLength={748} lengthAdjust="spacing">
                    {"NOVAMART • DISCOVER MORE • SHOP BETTER • NOVAMART • DISCOVER MORE • SHOP BETTER •"}
                  </textPath>
                </text>
              </svg>
            </div>
            <div className="nmc-hero-photo">
              <CatalogueImage key={featured.id} src={featured.images[0]?.image_url} alt={featured.name} sizes="(max-width: 700px) 45vw, 220px" eager />
            </div>
          </div>
          <div className="nmc-hero-label">
            <span>Featured find</span>
            <strong>{featured.name}</strong>
            <span>{money(featured.price)}</span>
          </div>
        </div>
      )}
      {slides.length>0 && <div className="nmc-slide-controls">{slides.length>1 && <><button type="button" aria-label="Previous featured product" onClick={()=>setSlide(s=>(s-1+slides.length)%slides.length)}><ChevronLeft size={18}/></button><span>{slide%slides.length+1} / {slides.length}</span><button type="button" aria-label="Next featured product" onClick={()=>setSlide(s=>(s+1)%slides.length)}><ChevronRight size={18}/></button></>}{!reduced && <button type="button" aria-label={paused?"Play hero animations":"Pause hero animations"} onClick={()=>setPaused(v=>!v)}>{paused?<Play size={15}/>:<Pause size={15}/>}</button>}</div>}
    </section>
    <section id="catalogue-categories" className="nmc-section"><div className="nmc-section-heading"><div><span className="nmc-overline">FIND YOUR FAVOURITES</span><h2>Shop by category</h2></div><button className="nmc-text-button" onClick={()=>{clear();scrollResults();}}>Shop all <ArrowRight size={16}/></button></div><div className="nmc-categories">{categories.map(c=><button key={c.id} className={`nmc-category ${category===c.id?"is-selected":""}`} aria-pressed={category===c.id} onClick={()=>selectCategory(c.id)}><div><span>{c.name}</span><small>{products.filter(p=>p.category_id===c.id).length} products</small><ArrowRight size={17}/></div><div className="nmc-category-media"><CatalogueImage src={c.image_url} alt=""/></div></button>)}</div></section>
    <section className="nmc-section" id="catalogue-results"><div className="nmc-section-heading"><div><span className="nmc-overline">THE SHOP</span><h2>{category?catName(category):"Explore all products"}</h2><p className="nmc-muted" aria-live="polite">{filtered.length} {filtered.length===1?"product":"products"}{search?` for “${search}”`:""}</p></div><div className="nmc-toolbar"><button className="nmc-outline" aria-expanded={filters} aria-controls={filters ? "nmc-filters" : undefined} onClick={()=>setFilters(v=>!v)}><SlidersHorizontal size={17}/> Filters <ChevronDown size={15}/></button><label className="nmc-sort"><span>Sort:</span><select value={sort} onChange={e=>{updateBrowse({sort:e.target.value as CatalogueSort});}}><option value="featured">Featured</option><option value="newest">New arrivals</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option><option value="name">Name A–Z</option></select></label></div></div>
    <div className="nmc-chips" aria-label="Product categories"><button aria-pressed={!category} onClick={()=>selectCategory("")}><LayoutGrid size={15}/> All products</button>{categories.map(c=><button key={c.id} aria-pressed={category===c.id} onClick={()=>selectCategory(c.id)}>{c.name}</button>)}{active && <button className="nmc-clear" onClick={clear}><X size={15}/> Clear filters</button>}</div>
    {category && <div className="nmc-chips" aria-label="Subcategories"><button aria-pressed={!sub} onClick={()=>{updateBrowse({sub:""});}}>All {catName(category)}</button>{subcategories.filter(s=>s.category_id===category).map(s=><button key={s.id} aria-pressed={sub===s.id} onClick={()=>{updateBrowse({sub:s.id});}}>{s.name}</button>)}</div>}
    {filters && <div id="nmc-filters" className="nmc-filter-panel"><form onSubmit={e=>{e.preventDefault();submitSearch(query);}}><label htmlFor="nmc-filter-search">Search catalogue</label><div className="nmc-filter-input"><Search size={17}/><input id="nmc-filter-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Product or brand"/><button type="submit">Search</button></div></form><label><input type="checkbox" checked={stock} onChange={e=>{updateBrowse({stock:e.target.checked});}}/> In stock only</label><label><input type="checkbox" checked={sale} onChange={e=>{updateBrowse({sale:e.target.checked});}}/> On sale only</label></div>}
    {!known && <p className="nmc-muted" role="status">Stock availability temporarily unavailable. We’ll check again shortly.</p>}
    {shown.length ? <div className="nmc-grid">{shown.map((p,i)=><ProductCard key={p.id} product={p} category={catName(p.category_id)} known={known} eager={!featured && i===0}/>)}</div>:<div className="nmc-empty"><PackageOpen size={44}/><h3>No products found</h3><p>Try a different search or clear your filters.</p><button className="nm-button nm-primary" onClick={clear}>Clear filters</button></div>}
    {pages>1 && <nav className="nmc-pagination" aria-label="Product pages"><button disabled={current===1} onClick={()=>{updateBrowse({page:current-1},true);}} aria-label="Previous page"><ArrowLeft size={17}/></button>{Array.from({length:pages},(_,i)=><button key={i} aria-current={current===i+1?"page":undefined} onClick={()=>{updateBrowse({page:i+1},true);}}>{i+1}</button>)}<button disabled={current===pages} onClick={()=>{updateBrowse({page:current+1},true);}} aria-label="Next page"><ArrowRight size={17}/></button></nav>}
    </section></>}
  </main><CatalogueFooter/></div>;
}
