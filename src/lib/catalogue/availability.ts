import type { Product } from './types';

export const STOCK_BATCH_SIZE = 50;
export const STOCK_REFRESH_MS = 15000;
export type StockRow = { product_id: string; variant_id: string | null; available: number };
const key = (productId: string, variantId: string | null) => `${productId}:${variantId ?? 'base'}`;

export function stockBatches(ids: readonly string[]): string[][] {
  const unique = [...new Set(ids)];
  return Array.from({length: Math.ceil(unique.length / STOCK_BATCH_SIZE)}, (_,i) => unique.slice(i * STOCK_BATCH_SIZE,(i+1)*STOCK_BATCH_SIZE));
}

// Reject malformed or unexpected rows instead of presenting them as reliable inventory.
export function parseStockRows(value: unknown, ids: readonly string[]): StockRow[] {
  if (!Array.isArray(value)) throw new Error('Availability unavailable');
  const allowed = new Set(ids), seen = new Set<string>();
  return value.map((row: unknown) => {
    if (!row || typeof row !== 'object') throw new Error('Availability unavailable');
    const r = row as Partial<StockRow>;
    if (typeof r.product_id !== 'string' || !allowed.has(r.product_id) ||
      (r.variant_id !== null && (typeof r.variant_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(r.variant_id))) ||
      typeof r.available !== 'number' || !Number.isSafeInteger(r.available) || r.available < 0) throw new Error('Availability unavailable');
    const k = key(r.product_id,r.variant_id);
    if (seen.has(k)) throw new Error('Availability unavailable');
    seen.add(k);
    return {product_id:r.product_id,variant_id:r.variant_id,available:r.available};
  });
}

// stock_quantity in these presentation models means sellable stock, not physical stock.
export function applyAvailableStock(products: readonly Product[], rows: readonly StockRow[]): Product[] {
  const stocks = new Map(rows.map(r => [key(r.product_id,r.variant_id),r.available]));
  return products.map(p => {
    const variants = p.variants.map(v => ({...v,stock_quantity:stocks.get(key(p.id,v.id)) ?? 0}));
    return {...p,variants,stock_quantity:p.has_variants ? variants.reduce((sum,v)=>sum+v.stock_quantity,0) : stocks.get(key(p.id,null)) ?? 0};
  });
}
export function stockLabel(stock: number, known = true): string {
  if (!known) return 'Stock availability temporarily unavailable';
  if (stock <= 0) return 'Out of stock';
  return stock <= 5 ? `Only ${stock} left in stock` : `${stock} pieces available in stock`;
}
export function stockClass(stock: number, known = true): string {
  return `nmc-stock${!known ? ' nmc-muted' : stock<=0 ? ' nmc-stock-out' : stock<=5 ? ' nmc-stock-low' : ''}`;
}
export function additionalCartQuantity(stock: number, alreadyInCart: number, known = true): number {
  return known ? Math.max(0,Math.min(99,stock)-alreadyInCart) : 0;
}
