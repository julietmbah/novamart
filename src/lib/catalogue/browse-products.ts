import type { CatalogueBrowse } from "./browse-url";
import type { Category, Product, Subcategory } from "./types";

// A pure derivation of the current catalogue. Only the newly filtered array is sorted.
export function filterCatalogueProducts(
  products: readonly Product[],
  categories: readonly Category[],
  subcategories: readonly Subcategory[],
  { search, category, sub, sort, stock, sale }: Readonly<Pick<CatalogueBrowse, "search" | "category" | "sub" | "sort" | "stock" | "sale">>,
  known: boolean,
): Product[] {
  const term = search.trim().toLowerCase();
  const rows = products.filter(p =>
    (!category || p.category_id === category)
    && (!sub || p.subcategory_id === sub)
    && (!stock || (known && p.stock_quantity > 0))
    && (!sale || (p.compare_at_price ?? 0) > p.price)
    && (!term || [
      p.name, p.brand, p.short_description, p.description,
      categories.find(c => c.id === p.category_id)?.name,
      subcategories.find(s => s.id === p.subcategory_id)?.name,
    ].filter(Boolean).join(" ").toLowerCase().includes(term)),
  );
  return rows.sort((a, b) => {
    switch (sort) {
      case "price-low": return a.price - b.price;
      case "price-high": return b.price - a.price;
      case "name": return a.name.localeCompare(b.name);
      case "newest": return Number(b.is_new_arrival) - Number(a.is_new_arrival) || b.created_at.localeCompare(a.created_at);
      default: return Number(b.is_featured) - Number(a.is_featured) || a.name.localeCompare(b.name);
    }
  });
}
