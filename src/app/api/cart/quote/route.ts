import { readBoundedText, RequestBodyLimitError } from "@/lib/security/request-body";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cartSchema, type CartQuote } from "@/lib/cart/types";
import type { ProductVariant } from "@/lib/catalogue/types";

const headers = { "Cache-Control": "private, no-store" };
type Base = { id: string; name: string; slug: string; price: number; compare_at_price: number | null; stock_quantity: number; has_variants: boolean };
type ImageRow = { product_id: string; image_url: string };

export async function POST(request: Request) {
  let body: unknown;
  try { body = JSON.parse(await readBoundedText(request,16000)); }
  catch(error) { return NextResponse.json({ message: error instanceof RequestBodyLimitError?"Cart request too large.":"Invalid cart request." }, { status: error instanceof RequestBodyLimitError?413:400, headers }); }
  const parsed = cartSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ message: "Invalid cart items." }, { status: 400, headers });
  const items = parsed.data;
  if (!items.length) return NextResponse.json({ lines: [] }, { headers });
  try {
    const db = await createClient();
    const productIds = [...new Set(items.map(i => i.productId))];
    const variantIds = [...new Set(items.flatMap(i => i.variantId ? [i.variantId] : []))];
    const [products, variants, images, availability] = await Promise.all([
      db.from("products").select("id,name,slug,price,compare_at_price,stock_quantity,has_variants").in("id",productIds).eq("status","active"),
      variantIds.length ? db.from("product_variants").select("id,product_id,options,price,compare_at_price,stock_quantity").in("id",variantIds).eq("is_active",true) : Promise.resolve({data:[],error:null}),
      db.from("product_images").select("product_id,image_url").in("product_id",productIds).order("is_primary",{ascending:false}).order("sort_order"),
      db.rpc("checkout_available_stock",{p_products:productIds}),
    ]);
    if (products.error || variants.error || images.error || availability.error) throw new Error("Catalogue unavailable");
    const productMap = new Map(((products.data ?? []) as Base[]).map(p => [p.id,p]));
    const variantMap = new Map(((variants.data ?? []) as ProductVariant[]).map(v => [v.id,v]));
    const imageMap = new Map<string,string>();
    for (const row of (images.data ?? []) as ImageRow[]) if (!imageMap.has(row.product_id)) imageMap.set(row.product_id,row.image_url);
    const stockMap = new Map<string,number>();
    for (const row of (availability.data ?? []) as {product_id:string;variant_id:string|null;available:number}[]) {
      if (!Number.isSafeInteger(row.available)||row.available<0) throw new Error("Availability unavailable");
      stockMap.set(`${row.product_id}:${row.variant_id??"base"}`,row.available);
    }
    const lines: CartQuote[] = items.map(item => {
      const p = productMap.get(item.productId);
      const v = item.variantId ? variantMap.get(item.variantId) : undefined;
      const valid = Boolean(p && (p.has_variants ? v?.product_id === p.id : item.variantId === null));
      const stock = valid ? Math.min(v?.stock_quantity ?? p!.stock_quantity,stockMap.get(`${item.productId}:${item.variantId??"base"}`)??0) : 0;
      return { ...item, name:p?.name ?? null, slug:p?.slug ?? null, image:imageMap.get(item.productId) ?? null, options:valid ? v?.options ?? {} : {}, price:valid ? v?.price ?? p!.price : null, compareAtPrice:valid ? (v ? v.compare_at_price : p!.compare_at_price) : null, stock, available:valid && stock >= item.quantity, message:!valid ? "This selection is no longer available." : stock===0 ? "Out of stock." : stock<item.quantity ? `Only ${stock} available. Reduce the quantity.` : null };
    });
    return NextResponse.json({ lines }, { headers });
  } catch { return NextResponse.json({ message:"Unable to check your cart. Please try again." }, {status:503,headers}); }
}
