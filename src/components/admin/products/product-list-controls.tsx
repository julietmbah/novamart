"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { RefreshCw, Search } from "lucide-react";
import { parseProductListQuery, productListHref, type ProductList, type ProductListQuery } from "@/lib/admin/products/products";
import { createProductSearchDebouncer, productFiltersFromForm, productFilterFields } from "@/lib/admin/products/product-filter-controls";

function setFormFilters(form: HTMLFormElement, query: ProductListQuery) {
  for (const [name, value] of Object.entries(productFilterFields(query))) {
    const field = form.elements.namedItem(name);
    if ((field instanceof HTMLInputElement || field instanceof HTMLSelectElement) && field.value !== value) {
      field.value = value;
    }
  }
}

export default function ProductListControls({query, categories}: {query: ProductListQuery; categories: ProductList["categories"]}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const requestedHref = useRef<string | null>(null);
  const [debouncer] = useState(() => createProductSearchDebouncer());
  const [waiting, setWaiting] = useState(false);
  const [pending, startTransition] = useTransition();
  const currentHref = productListHref(query);
  const unknownCategory = query.category && !categories.some(item => item.id === query.category);

  // Keep the form mounted. Only synchronize it with a settled URL (including browser
  // back/forward), never overwrite a newer search while an earlier request is pending.
  useEffect(() => {
    const form = formRef.current;
    if (!form || pending || debouncer.isWaiting()) return;
    requestedHref.current = null;
    if (productListHref(productFiltersFromForm(new FormData(form))) !== productListHref({...query, page: 1})) {
      setFormFilters(form, query);
    }
  }, [query, pending, debouncer]);

  useEffect(() => {
    function cancelOnHistoryChange() {
      debouncer.cancel();
      requestedHref.current = null;
      setWaiting(false);
    }
    window.addEventListener("popstate", cancelOnHistoryChange);
    return () => {
      debouncer.cancel();
      window.removeEventListener("popstate", cancelOnHistoryChange);
    };
  }, [debouncer]);

  function apply(next: ProductListQuery, refresh = false) {
    debouncer.cancel();
    setWaiting(false);
    const href = productListHref(next);
    const lastHref = requestedHref.current ?? currentHref;
    if (href === lastHref && !refresh) return;
    requestedHref.current = href;
    startTransition(() => {
      if (refresh && href === currentHref && !pending) router.refresh();
      else router.replace(href, {scroll: false});
    });
  }

  function change(event: FormEvent<HTMLFormElement>) {
    const next = productFiltersFromForm(new FormData(event.currentTarget));
    if (event.target instanceof HTMLInputElement && event.target.name === "q") {
      setWaiting(true);
      debouncer.schedule(() => apply(next));
    } else {
      // A dropdown selection also applies the most recent typed search immediately.
      apply(next);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    apply(productFiltersFromForm(new FormData(event.currentTarget)));
  }

  function clear() {
    const form = formRef.current;
    if (!form) return;
    const defaults = parseProductListQuery({});
    setFormFilters(form, defaults);
    apply(defaults);
  }

  function refresh() {
    const form = formRef.current;
    if (!form) return;
    const next = productFiltersFromForm(new FormData(form));
    // A normal refresh keeps the current page. Unapplied changes start on page one.
    apply(productListHref(next) === productListHref({...query, page: 1}) ? {...next, page: query.page} : next, true);
  }

  return (
    <div className="nmad-product-controls">
      <form ref={formRef} action="/admin/products" method="get" onSubmit={submit} onChange={change} aria-label="Filter products" aria-busy={pending || waiting}>
        <div className="nmad-product-search">
          <label htmlFor="product-search">Search products</label>
          <div className="nmad-product-search-field">
            <Search size={18} aria-hidden="true" />
            <input id="product-search" name="q" type="search" maxLength={100} defaultValue={query.q}
              placeholder="Search by name, SKU or brand" />
          </div>
        </div>
        <div className="nmad-product-filters">
          <label>Product status<select name="status" defaultValue={query.status}>
            <option value="all">All statuses</option><option value="active">Active</option>
            <option value="draft">Draft</option><option value="archived">Archived</option>
          </select></label>
          <label>Category<select name="category" defaultValue={query.category}>
            <option value="">All categories</option>
            {unknownCategory && <option value={query.category}>Category not found</option>}
            {categories.map(category => <option key={category.id} value={category.id}>{category.name}{category.active ? "" : " (hidden)"}</option>)}
          </select></label>
          <label>Stock availability<select name="stock" defaultValue={query.stock}>
            <option value="all">All stock levels</option><option value="in_stock">In stock</option>
            <option value="low_stock">Low product or variant stock</option><option value="out_of_stock">Out of stock</option>
          </select></label>
          <label>Sort by<select name="sort" defaultValue={query.sort}>
            <option value="updated">Last updated</option><option value="newest">Newest products</option>
            <option value="name">Name: A to Z</option><option value="price_asc">Lowest price first</option>
            <option value="price_desc">Highest price first</option><option value="stock_asc">Lowest stock first</option>
          </select></label>
          <label>Products per page<select name="size" defaultValue={query.size}>
            <option value="10">10</option><option value="20">20</option><option value="50">50</option>
          </select></label>
        </div>
        <div className="nmad-product-filter-actions">
          <button type="button" className="nmad-product-secondary" onClick={clear}>Clear filters</button>
          <span className="nmad-product-update-status" role="status" aria-live="polite">{pending ? "Updating products" : ""}</span>
          <button type="button" className="nmad-product-secondary nmad-product-refresh" disabled={pending}
            onClick={refresh}>
            <RefreshCw size={16} className={pending ? "nmad-spin" : undefined} aria-hidden="true"/> Refresh list
          </button>
        </div>
      </form>
    </div>
  );
}
