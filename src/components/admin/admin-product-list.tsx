import Link from "next/link";
import { Archive, ArrowUpRight, ChevronLeft, ChevronRight, CircleAlert, ClipboardList, Images, Package, PackageCheck, Pencil, Plus, SearchX } from "lucide-react";
import CatalogueImage from "@/components/catalogue/catalogue-image";
import {
  formatProductCount as number, formatProductDate, formatProductMoney as money, productListHref,
  type AdminProductRow, type ProductList, type ProductListQuery,
} from "@/lib/admin/products";
import ProductListControls from "./product-list-controls";

const statusLabels = {active: "Active", draft: "Draft", archived: "Archived"};
const stockLabels = {in_stock: "In stock", low_stock: "Low stock", out_of_stock: "Out of stock"};

function ProductPrice({product}: {product: AdminProductRow}) {
  if (product.minPrice === null || product.maxPrice === null) return <span className="nmad-product-muted">No active options</span>;
  return <div className="nmad-product-price">
    <strong>{money(product.minPrice)}</strong>
    {product.maxPrice !== product.minPrice && <small>to {money(product.maxPrice)}</small>}
  </div>;
}

function ProductRow({product}: {product: AdminProductRow}) {
  return <tr>
    <td>
      <div className="nmad-product-identity">
        <div className="nmad-product-thumbnail"><CatalogueImage src={product.image} alt={product.name} sizes="52px"/></div>
        <div className="nmad-product-name">
          <strong>{product.name}</strong>
          <span>{product.sku || "No SKU"}{product.brand ? " · " + product.brand : ""}</span>
          {product.hasVariants && <small>{number(product.activeSkus)} of {number(product.totalVariants)} options active</small>}
          <div className="nmad-product-row-actions"><Link href={"/admin/products/" + product.id + "/edit"} className="nmad-product-view nmad-product-edit" prefetch={false} aria-label={"Edit " + product.name}><Pencil size={13} aria-hidden="true"/> Edit product</Link>
          <Link href={"/admin/products/" + product.id + "/images"} className="nmad-product-view nmad-product-edit" prefetch={false} aria-label={"Manage images for " + product.name}><Images size={13} aria-hidden="true"/> Images</Link></div>
          {product.published && <Link href={"/products/" + product.slug} className="nmad-product-view" prefetch={false}>View in store <ArrowUpRight size={12} aria-hidden="true"/></Link>}
        </div>
      </div>
    </td>
    <td><div className="nmad-product-cell"><strong>{product.category}</strong>{product.subcategory && <small>{product.subcategory}</small>}</div></td>
    <td><ProductPrice product={product}/></td>
    <td><div className="nmad-product-cell"><strong>{number(product.available)} available</strong><span className={"nmad-product-state stock-" + product.stockState}>{product.hasVariants && product.activeSkus === 0 ? "No active options" : stockLabels[product.stockState]}</span></div></td>
    <td><div className="nmad-product-cell"><span className={"nmad-product-state state-" + product.status}>{statusLabels[product.status]}</span>{product.status === "active" && !product.published && <small>Category is hidden</small>}</div></td>
    <td><time dateTime={product.updatedAt}>{formatProductDate(product.updatedAt)}</time></td>
  </tr>;
}

function Pagination({data, query}: {data: ProductList; query: ProductListQuery}) {
  const start = data.total ? (data.page - 1) * data.pageSize + 1 : 0;
  const end = Math.min(data.total, data.page * data.pageSize);
  return <div className="nmad-product-pagination">
    <span>Showing {number(start)}–{number(end)} of {number(data.total)} products</span>
    <nav aria-label="Product pagination" className="nmad-product-pages">
      {data.page > 1 ? <Link href={productListHref({...query, page: data.page - 1})} prefetch={false} className="nmad-product-secondary"><ChevronLeft size={16} aria-hidden="true"/> Previous</Link> : <button className="nmad-product-secondary" disabled><ChevronLeft size={16} aria-hidden="true"/> Previous</button>}
      <span>Page {number(data.page)} of {number(data.pages)}</span>
      {data.page < data.pages ? <Link href={productListHref({...query, page: data.page + 1})} prefetch={false} className="nmad-product-secondary">Next <ChevronRight size={16} aria-hidden="true"/></Link> : <button className="nmad-product-secondary" disabled>Next <ChevronRight size={16} aria-hidden="true"/></button>}
    </nav>
  </div>;
}

export default function AdminProductList({data, query}: {data: ProductList | null; query: ProductListQuery}) {
  return <>
    <div className="nmad-page-heading">
      <div><h1>Products</h1><p>View your products, prices and stock.</p></div>
      <Link href="/admin/products/new" prefetch={false} className="nmad-primary-btn"><Plus size={18} aria-hidden="true"/> Add product</Link>
    </div>
    {!data ? <section className="nmad-panel nmad-product-error" role="alert">
      <CircleAlert size={26} aria-hidden="true"/>
      <h2>Unable to load products</h2>
      <p>Check your connection and try refreshing the list. If the issue continues, contact your store administrator.</p>
      <ProductListControls query={query} categories={[]}/>
    </section> : <>
      <div className="nmad-metrics nmad-product-metrics" aria-label="Product totals">
        {[
          {title: "Total products", value: data.counts.total, Icon: Package, color: "products"},
          {title: "Active", value: data.counts.active, Icon: PackageCheck, color: ""},
          {title: "Draft", value: data.counts.draft, Icon: ClipboardList, color: "orders"},
          {title: "Archived", value: data.counts.archived, Icon: Archive, color: "customers"},
        ].map(({title, value, Icon, color}) => <div key={title} className="nmad-metric">
          <div className="nmad-metric-head"><span>{title}</span><span className={"nmad-metric-icon nmad-metric-" + color}><Icon size={21} aria-hidden="true"/></span></div>
          <strong>{number(value)}</strong>
        </div>)}
      </div>
      <section className="nmad-panel nmad-products-panel" aria-labelledby="product-list-heading">
        <div className="nmad-panel-header"><div><h2 id="product-list-heading">Product list</h2><p>{number(data.total)} {data.total === 1 ? "product" : "products"} found</p></div></div>
        <ProductListControls query={query} categories={data.categories}/>
        {data.rows.length ? <div className="nmad-product-table-scroll" tabIndex={0} role="region" aria-label="Product catalogue table">
          <table className="nmad-product-table">
            <caption className="nm-sr-only">Product prices, status and available stock</caption>
            <thead><tr>{["Product", "Category", "Price (NGN)", "Available stock", "Status", "Last updated"].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{data.rows.map(product => <ProductRow key={product.id} product={product}/>)}</tbody>
          </table>
        </div> : <div className="nmad-product-empty">
          <SearchX size={30} aria-hidden="true"/>
          <h3>{data.counts.total ? "No matching products" : "No products yet"}</h3>
          <p>{data.counts.total ? "Try a different search or clear your filters." : "There are no products in your store yet."}</p>
        </div>}
        <Pagination data={data} query={query}/>
        <p className="nmad-product-footnote">Available stock excludes items held for checkout. Low stock means a product or one of its active options is running low, but some units are still available. Draft and archived products are also included.</p>
      </section>
    </>}
  </>;
}
