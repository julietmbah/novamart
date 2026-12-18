import { parseProductListQuery, type ProductListQuery } from "./products";

export const PRODUCT_SEARCH_DELAY_MS = 300;

/** Use the same validation and defaults as requests entered directly in the URL. */
export function productFiltersFromForm(values: Pick<FormData, "get">): ProductListQuery {
  const field = (name: string) => {
    const value = values.get(name);
    return typeof value === "string" ? value : undefined;
  };
  return parseProductListQuery({
    q: field("q"), status: field("status"), category: field("category"),
    stock: field("stock"), sort: field("sort"), size: field("size"),
  });
}

export function productFilterFields(query: ProductListQuery) {
  return {q: query.q, status: query.status, category: query.category, stock: query.stock, sort: query.sort, size: String(query.size)};
}

/** One replaceable search timer; selections and clearing filters cancel pending typing. */
export function createProductSearchDebouncer(delay = PRODUCT_SEARCH_DELAY_MS) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  function cancel() {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }
  return {
    cancel,
    isWaiting: () => timer !== null,
    schedule(callback: () => void) {
      cancel();
      timer = setTimeout(() => {
        timer = null;
        callback();
      }, delay);
    },
  };
}
