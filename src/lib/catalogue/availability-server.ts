import type { createClient } from '@/lib/supabase/server';
import { parseStockRows, stockBatches, type StockRow } from './availability';

export async function readAvailableStock(db: Awaited<ReturnType<typeof createClient>>, ids: readonly string[]): Promise<StockRow[]> {
  const batches = stockBatches(ids);
  const results = await Promise.all(batches.map(async batch => {
    const {data,error} = await db.rpc('checkout_available_stock',{p_products:batch});
    if (error || !Array.isArray(data)) throw new Error('Availability unavailable');
    return parseStockRows(data,batch);
  }));
  return results.flat();
}
