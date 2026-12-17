import { z } from 'zod';
import { currentUser,fail,paymentConfig,reply,validRequest } from '@/lib/checkout/payment-server';
import { referencePattern } from '@/lib/checkout/payment';
import { parseReceiptResponse } from '@/lib/checkout/receipt';
const schema=z.object({reference:z.string().regex(referencePattern),key:z.uuid().nullable()});
export async function POST(request:Request){
  if(!validRequest(request))return fail('Please refresh the page and try again.',403);
  const config=paymentConfig();
  if(!config||process.env.NOVAMART_ENABLE_TEST_INVENTORY!=='true')return fail('Receipts are not available right now.',503);
  try{
    const raw=await request.text();if(raw.length>2000)return fail('Check your order details.');
    const parsed=schema.safeParse(JSON.parse(raw));if(!parsed.success)return fail('Check your order details.');
    const user=await currentUser();
    if(user===null&&parsed.data.key===null)return fail('We couldn’t find your confirmed receipt.',404);
    const {data,error}=await config.service.rpc('get_checkout_test_receipt',{p_user:user,p_key:parsed.data.key,p_reference:parsed.data.reference});
    if(error)throw error;
    if(data===null)return fail('We couldn’t find your confirmed receipt.',404);
    const receipt=parseReceiptResponse(data,parsed.data.reference);
    if(!receipt||receipt.userId!==user)throw Error('receipt');
    return reply(receipt);
  }catch{return fail('We couldn’t load your receipt. Please try again.',503);}
}
