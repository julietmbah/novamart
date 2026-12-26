import { createClient } from "@/lib/supabase/server";
import { applyAvailableStock } from "./availability";
import { readAvailableStock } from "./availability-server";
import type { Category, Subcategory, Product, ProductImage, ProductVariant, Catalogue } from "./types";

export async function getCatalogue(): Promise<Catalogue> {
  const db = await createClient();
  const [categories, subcategories, products, variants, images] = await Promise.all([
    db.from("categories").select("id,name,slug,description,image_url,sort_order").order("sort_order"),
    db.from("subcategories").select("id,category_id,name,slug,sort_order").order("sort_order"),
    db.from("products").select("id,category_id,subcategory_id,name,slug,brand,short_description,description,price,compare_at_price,currency,stock_quantity,is_featured,is_new_arrival,specifications,created_at,has_variants").eq("status", "active").order("created_at", { ascending: false }).order("id"),
    db.from("product_variants").select("id,product_id,sku,options,colour_hex,size_system,price,compare_at_price,stock_quantity,sort_order").eq("is_active",true).order("sort_order").order("id"),
    db.from("product_images").select("product_id,image_url,alt_text,is_primary,sort_order").order("sort_order"),
  ]);
  if (categories.error || subcategories.error || products.error || images.error || variants.error) throw new Error("Catalogue unavailable");
  const gallery = new Map<string, ProductImage[]>();
  for (const image of (images.data ?? []) as ProductImage[]) {
    const list = gallery.get(image.product_id) ?? [];
    list.push(image); gallery.set(image.product_id, list);
  }
  const variantMap = new Map<string, ProductVariant[]>();
  for (const variant of (variants.data ?? []) as ProductVariant[]) {
    const list = variantMap.get(variant.product_id) ?? [];
    list.push(variant); variantMap.set(variant.product_id, list);
  }
  const catalogue: Catalogue = {
    categories: (categories.data ?? []) as Category[],
    subcategories: (subcategories.data ?? []) as Subcategory[],
    products: ((products.data ?? []) as Omit<Product, "images" | "variants">[]).map(p => {
      const rows = variantMap.get(p.id) ?? [];
      const cheapest = [...rows].sort((a,b) => a.price-b.price)[0];
      return {...p, variants: rows, ...(p.has_variants ? { stock_quantity: rows.reduce((sum,v) => sum+v.stock_quantity,0), price: cheapest?.price ?? p.price, compare_at_price: cheapest ? cheapest.compare_at_price : p.compare_at_price } : {}), images: (gallery.get(p.id) ?? []).sort((a,b) => Number(b.is_primary)-Number(a.is_primary) || a.sort_order-b.sort_order)};
    }),
  };
  const stock = await readAvailableStock(db,catalogue.products.map(p=>p.id));
  return {...catalogue,products:applyAvailableStock(catalogue.products,stock)};
}
