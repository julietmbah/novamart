import { readBoundedText, RequestBodyLimitError } from "@/lib/security/request-body";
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
    body=JSON.parse(await readBoundedText(request,4096));
  } catch(error) { return NextResponse.json({message:error instanceof RequestBodyLimitError?'Request too large.':'Invalid request.'},{status:error instanceof RequestBodyLimitError?413:400,headers}); }
  const parsed=inputSchema.safeParse(body);
  if(!parsed.success) return NextResponse.json({message:'Invalid product selection.'},{status:400,headers});
  try {
    const db=await createClient();
    return NextResponse.json({rows:await readAvailableStock(db,parsed.data.productIds)},{headers});
  } catch { return NextResponse.json({message:'Stock availability temporarily unavailable.'},{status:503,headers}); }
}
