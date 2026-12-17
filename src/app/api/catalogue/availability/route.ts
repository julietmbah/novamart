import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { readAvailableStock } from '@/lib/catalogue/availability-server';
import { STOCK_BATCH_SIZE } from '@/lib/catalogue/availability';

const headers = {'Cache-Control':'private, no-store, max-age=0'};
const inputSchema = z.object({productIds:z.array(z.uuid()).min(1).max(STOCK_BATCH_SIZE)});
export async function POST(request: Request) {
  let body: unknown;
  try {
    const raw=await request.text();
    if(raw.length>4096) return NextResponse.json({message:'Request too large.'},{status:413,headers});
    body=JSON.parse(raw);
  } catch { return NextResponse.json({message:'Invalid request.'},{status:400,headers}); }
  const parsed=inputSchema.safeParse(body);
  if(!parsed.success) return NextResponse.json({message:'Invalid product selection.'},{status:400,headers});
  try {
    const db=await createClient();
    return NextResponse.json({rows:await readAvailableStock(db,parsed.data.productIds)},{headers});
  } catch { return NextResponse.json({message:'Stock availability temporarily unavailable.'},{status:503,headers}); }
}
