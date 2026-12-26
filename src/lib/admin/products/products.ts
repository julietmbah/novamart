export const productStatuses = ["active", "draft", "archived"] as const;
export const stockStates = ["in_stock", "low_stock", "out_of_stock"] as const;
export const productSorts = ["updated", "newest", "name", "price_asc", "price_desc", "stock_asc"] as const;
export const productPageSizes = [10, 20, 50] as const;
export type ProductStatus = typeof productStatuses[number];
export type ProductStockState = typeof stockStates[number];
export type ProductSort = typeof productSorts[number];
export type ProductPageSize = typeof productPageSizes[number];
export type ProductListQuery = {
  q: string; status: "all" | ProductStatus; category: string; stock: "all" | ProductStockState;
  sort: ProductSort; page: number; size: ProductPageSize;
};
export type ProductListParams = Record<string, string | string[] | undefined>;
export type AdminProductRow = {
  id: string; name: string; slug: string; sku: string; brand: string | null;
  category: string; subcategory: string | null; categoryId: string; status: ProductStatus;
  hasVariants: boolean; activeSkus: number; totalVariants: number; available: number;
  stockState: ProductStockState; minPrice: number | null; maxPrice: number | null;
  image: string | null; published: boolean; updatedAt: string;
};
export type ProductList = {
  currency: "NGN"; counts: {total: number; active: number; draft: number; archived: number};
  categories: {id: string; name: string; active: boolean}[];
  total: number; page: number; pages: number; pageSize: ProductPageSize; rows: AdminProductRow[];
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function choose<T extends string>(value: unknown, choices: readonly T[], fallback: T): T {
  return typeof value === "string" && choices.includes(value as T) ? value as T : fallback;
}
export function parseProductListQuery(params: ProductListParams): ProductListQuery {
  const raw = typeof params.q === "string" ? params.q.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
  const page = typeof params.page === "string" && /^[1-9][0-9]{0,6}$/.test(params.page) ? Number(params.page) : 1;
  const size = typeof params.size === "string" && ["10", "20", "50"].includes(params.size) ? Number(params.size) as ProductPageSize : 10;
  return {
    q: Array.from(raw).slice(0, 100).join(""),
    status: choose<ProductListQuery["status"]>(params.status, ["all", ...productStatuses], "all"),
    category: typeof params.category === "string" && uuidPattern.test(params.category) ? params.category.toLowerCase() : "",
    stock: choose<ProductListQuery["stock"]>(params.stock, ["all", ...stockStates], "all"),
    sort: choose(params.sort, productSorts, "updated"),
    page: page <= 1000000 ? page : 1,
    size,
  };
}

export function productListHref(query: ProductListQuery): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.status !== "all") params.set("status", query.status);
  if (query.category) params.set("category", query.category);
  if (query.stock !== "all") params.set("stock", query.stock);
  if (query.sort !== "updated") params.set("sort", query.sort);
  if (query.page !== 1) params.set("page", String(query.page));
  if (query.size !== 10) params.set("size", String(query.size));
  const suffix = params.toString();
  return "/admin/products" + (suffix ? "?" + suffix : "");
}

export function productListRpcArgs(query: ProductListQuery) {
  return {p_query: query.q, p_status: query.status, p_category: query.category || null,
    p_stock: query.stock, p_sort: query.sort, p_page: query.page, p_page_size: query.size};
}

const invalid = (): never => { throw new Error("Invalid administrator product response"); };
function object(value: unknown, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  const row = value as Record<string, unknown>;
  if (Object.keys(row).length !== keys.length || !keys.every(key => Object.hasOwn(row, key))) return invalid();
  return row;
}
function count(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) return invalid();
  return value;
}
function string(value: unknown): string {
  if (typeof value !== "string") return invalid();
  return value;
}
function nonempty(value: unknown): string {
  const result = string(value); if (!result.trim()) return invalid(); return result;
}
function nullableString(value: unknown): string | null { return value === null ? null : string(value); }
function uuid(value: unknown): string {
  const result = string(value); if (!uuidPattern.test(result)) return invalid(); return result;
}
function bool(value: unknown): boolean { if (typeof value !== "boolean") return invalid(); return value; }
function enumValue<T extends string>(value: unknown, values: readonly T[]): T {
  if (typeof value !== "string" || !values.includes(value as T)) return invalid();
  return value as T;
}
function price(value: unknown): number | null {
  if (value === null) return null;
  const result = count(value); if (result < 1 || result > 2147483647) return invalid(); return result;
}
function array(value: unknown): unknown[] { if (!Array.isArray(value)) return invalid(); return value; }

/** Reject incomplete or over-broad projections, including incorrect pagination and impossible stock/price combinations. */
export function parseProductList(value: unknown, query: ProductListQuery): ProductList {
  const v = object(value, ["currency", "counts", "categories", "total", "page", "pages", "pageSize", "rows"]);
  if (v.currency !== "NGN" || v.pageSize !== query.size) return invalid();
  const c = object(v.counts, ["total", "active", "draft", "archived"]);
  const counts = {total: count(c.total), active: count(c.active), draft: count(c.draft), archived: count(c.archived)};
  if (counts.active + counts.draft + counts.archived !== counts.total) return invalid();
  const total = count(v.total), page = count(v.page), pages = count(v.pages);
  if (total > counts.total || (query.status !== "all" && total > counts[query.status]) ||
      pages !== Math.max(1, Math.ceil(total / query.size)) || page !== Math.min(query.page, pages)) return invalid();
  const categories = array(v.categories).map(item => {
    const row = object(item, ["id", "name", "active"]);
    return {id: uuid(row.id), name: nonempty(row.name), active: bool(row.active)};
  });
  const categoryIds = new Set(categories.map(category => category.id));
  if (categoryIds.size !== categories.length) return invalid();
  const rows = array(v.rows).map(item => {
    const row = object(item, ["id", "name", "slug", "sku", "brand", "category", "subcategory", "categoryId",
      "status", "hasVariants", "activeSkus", "totalVariants", "available", "stockState",
      "minPrice", "maxPrice", "image", "published", "updatedAt"]);
    const slug = nonempty(row.slug), updatedAt = nonempty(row.updatedAt);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || !Number.isFinite(Date.parse(updatedAt))) return invalid();
    const product: AdminProductRow = {
      id: uuid(row.id), name: nonempty(row.name), slug, sku: string(row.sku), brand: nullableString(row.brand),
      category: nonempty(row.category), subcategory: nullableString(row.subcategory), categoryId: uuid(row.categoryId),
      status: enumValue(row.status, productStatuses), hasVariants: bool(row.hasVariants), activeSkus: count(row.activeSkus),
      totalVariants: count(row.totalVariants), available: count(row.available), stockState: enumValue(row.stockState, stockStates),
      minPrice: price(row.minPrice), maxPrice: price(row.maxPrice), image: nullableString(row.image),
      published: bool(row.published), updatedAt,
    };
    if (!categoryIds.has(product.categoryId) ||
      (query.category && product.categoryId !== query.category) ||
      (query.status !== "all" && product.status !== query.status) ||
      (query.stock !== "all" && product.stockState !== query.stock) ||
      (product.published && product.status !== "active") ||
      (product.hasVariants ? product.activeSkus > product.totalVariants : product.activeSkus !== 1 || product.totalVariants !== 0) ||
      (product.activeSkus === 0 && product.available !== 0) ||
      ((product.stockState === "out_of_stock") !== (product.available === 0)) ||
      ((product.minPrice === null) !== (product.maxPrice === null)) ||
      ((product.activeSkus === 0) !== (product.minPrice === null)) ||
      (product.minPrice !== null && product.maxPrice !== null && product.maxPrice < product.minPrice)) return invalid();
    return product;
  });
  if (rows.length !== Math.min(query.size, Math.max(0, total - (page - 1) * query.size)) ||
      new Set(rows.map(row => row.id)).size !== rows.length) return invalid();
  return {currency: "NGN", counts, categories, total, page, pages, pageSize: query.size, rows};
}

const currency = new Intl.NumberFormat("en-NG", {style: "currency", currency: "NGN"});
const countFormatter = new Intl.NumberFormat("en-NG");
const dateFormatter = new Intl.DateTimeFormat("en-NG", {timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric"});
export const formatProductMoney = (kobo: number) => currency.format(kobo / 100);
export const formatProductCount = (value: number) => countFormatter.format(value);
export const formatProductDate = (value: string) => dateFormatter.format(new Date(value));
