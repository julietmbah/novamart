export type Category = { id: string; name: string; slug: string; description: string | null; image_url: string | null; sort_order: number };
export type Subcategory = { id: string; category_id: string; name: string; slug: string; sort_order: number };
export type ProductImage = { product_id: string; image_url: string; alt_text: string; is_primary: boolean; sort_order: number };
export type ProductVariant = { id: string; product_id: string; sku: string; options: Record<string, string>; colour_hex: string | null; size_system: string | null; price: number; compare_at_price: number | null; stock_quantity: number; sort_order: number };
export type Product = { id: string; category_id: string; subcategory_id: string | null; name: string; slug: string; brand: string | null; short_description: string | null; description: string; price: number; compare_at_price: number | null; currency: string; stock_quantity: number; is_featured: boolean; is_new_arrival: boolean; specifications: Record<string, unknown>; created_at: string; images: ProductImage[]; has_variants: boolean; variants: ProductVariant[] };
export type Catalogue = { categories: Category[]; subcategories: Subcategory[]; products: Product[] };
export const money = (value: number) => new Intl.NumberFormat("en-NG", {style:"currency", currency:"NGN", maximumFractionDigits:2, minimumFractionDigits:0}).format(value / 100);
