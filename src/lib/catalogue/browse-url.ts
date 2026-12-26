import type { Category, Subcategory } from "./types";

const sorts = ["featured", "newest", "price-low", "price-high", "name"] as const;
export type CatalogueSort = (typeof sorts)[number];
export type CatalogueBrowse = {
  search: string;
  category: string;
  sub: string;
  sort: CatalogueSort;
  stock: boolean;
  sale: boolean;
  page: number;
};

export const DEFAULT_CATALOGUE_BROWSE: CatalogueBrowse = {
  search: "", category: "", sub: "", sort: "featured", stock: false, sale: false, page: 1,
};
export const CATALOGUE_PAGE_SIZE = 10;

type QueryParams = Pick<URLSearchParams, "getAll">;
function single(params: QueryParams, name: string): string {
  const values = params.getAll(name);
  return values.length === 1 ? values[0] : "";
}
function validPage(value: string): number {
  if (!/^[1-9][0-9]*$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) ? page : 1;
}

export function readCatalogueBrowse(
  params: QueryParams, categories: readonly Category[], subcategories: readonly Subcategory[],
): CatalogueBrowse {
  const categoryKey = single(params, "category").slice(0, 100);
  const category = categories.find(c => c.id === categoryKey || c.slug === categoryKey || c.name === categoryKey)?.id ?? "";
  const subKey = single(params, "sub").slice(0, 100);
  const sub = category ? subcategories.find(s => s.category_id === category && (s.id === subKey || s.slug === subKey))?.id ?? "" : "";
  const sort = single(params, "sort");
  return {
    search: single(params, "q").trim().slice(0, 200),
    category, sub,
    sort: sorts.includes(sort as CatalogueSort) ? sort as CatalogueSort : "featured",
    stock: single(params, "stock") === "1",
    sale: single(params, "sale") === "1",
    page: validPage(single(params, "page")),
  };
}

// Keep unrelated parameters and use readable category slugs in shareable links.
// Filter and sort changes start a new result set at page one.
export function catalogueBrowseHref(
  currentUrl: URL, patch: Partial<CatalogueBrowse>,
  categories: readonly Category[], subcategories: readonly Subcategory[],
  focusResults = false,
): string {
  const url = new URL(currentUrl.href);
  const previous = readCatalogueBrowse(url.searchParams, categories, subcategories);
  const next = { ...previous, ...patch, page: patch.page ?? 1 };
  if (patch.category !== undefined && patch.category !== previous.category && patch.sub === undefined) next.sub = "";
  const category = categories.find(c => c.id === next.category);
  const sub = subcategories.find(s => s.category_id === category?.id && s.id === next.sub);
  const values: Record<string, string> = {
    q: next.search.trim().slice(0, 200),
    category: category?.slug ?? "",
    sub: sub?.slug ?? "",
    sort: next.sort === "featured" ? "" : next.sort,
    stock: next.stock ? "1" : "",
    sale: next.sale ? "1" : "",
    page: Number.isSafeInteger(next.page) && next.page > 1 ? String(next.page) : "",
  };
  for (const [name, value] of Object.entries(values)) {
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  }
  if (focusResults) url.hash = "catalogue-results";
  return url.pathname + url.search + url.hash;
}

// If stock or catalogue contents change, display the last existing page instead
// of an empty page; do not overwrite the requested URL during a stock refresh.
export function cataloguePage<T>(rows: readonly T[], requestedPage: number) {
  const pages = Math.max(1, Math.ceil(rows.length / CATALOGUE_PAGE_SIZE));
  const current = Math.min(pages, Math.max(1, Number.isSafeInteger(requestedPage) ? requestedPage : 1));
  return { pages, current, shown: rows.slice((current - 1) * CATALOGUE_PAGE_SIZE, current * CATALOGUE_PAGE_SIZE) };
}
