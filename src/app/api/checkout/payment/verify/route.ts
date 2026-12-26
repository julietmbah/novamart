import { readBoundedText, RequestBodyLimitError } from "@/lib/security/request-body";
import { z } from 'zod';
import { currentUser,fail,paymentConfig,provider,reply,validRequest } from '@/lib/checkout/payments/payment-server';
import { checkedPayment,referencePattern,expiredTestRestartAllowed } from '@/lib/checkout/payments/payment';

const schema=z.object({key:z.uuid(),reference:z.string().regex(referencePattern),recovery:z.boolean().optional()});

export async function POST(request:Request){
  if(!validRequest(request))return fail('Please refresh the page and try again.',403);
  const config=paymentConfig();if(!config)return fail('Test payments are not available right now.',503);
  try{
    let input:unknown;
    try {input=JSON.parse(await readBoundedText(request,2000));}
    catch(error){return fail('We couldn’t find this payment.',error instanceof RequestBodyLimitError?413:400);}
    const parsed=schema.safeParse(input);if(!parsed.success)return fail('We couldn’t find this payment.');
    const user=await currentUser();const {key,reference,recovery}=parsed.data;
    const {data:order,error:orderError}=await config.service.from('orders').select('id,total_kobo,user_id').eq('checkout_key',key).maybeSingle();
    if(orderError)throw orderError;
    if(!order||order.user_id!==user)return fail('Return to the same account and browser tab to check this payment.',404);
    const {data:payment,error}=await config.service.from('payments').select('amount_kobo,currency,environment').eq('order_id',order.id).eq('provider_reference',reference).maybeSingle();
    if(error)throw error;
    if(!payment||payment.environment!=='test'||payment.currency!=='NGN'||payment.amount_kobo!==order.total_kobo||!Number.isSafeInteger(payment.amount_kobo))return fail('We couldn’t confirm this payment.',404);
    const result=checkedPayment(await provider(config.secret,`/transaction/verify/${encodeURIComponent(reference)}`),reference,payment.amount_kobo);
    if(result.state==='success'){
      const {data,error:writeError}=await config.service.rpc('record_verified_test_payment',{p_user:user,p_key:key,p_reference:reference,p_amount:payment.amount_kobo,p_transaction:result.transaction});
      if(writeError||data!==true)throw Error('record');
      const {data:final,error:finalError}=await config.service.from('orders').select('status,payment_status,inventory_finalized_at').eq('id',order.id).single();
      if(finalError||!final)throw Error('order status');
      return reply({state:'success',orderFinalized:final.payment_status==='paid'&&Boolean(final.inventory_finalized_at)&&['confirmed','processing','shipped','delivered'].includes(final.status),userId:user});
    }

    // Existing callback/status clients retain their previous response shape.
    // Only the expired-checkout UI requests this additional test-mode decision.
    if(!recovery||result.state!=='failed'||process.env.NOVAMART_ENABLE_TEST_INVENTORY!=='true'||!config.secret.startsWith('sk_test_'))return reply(recovery?{state:result.state,restartAllowed:false}:{state:result.state});

    // Re-read the current database state after provider verification. No order,
    // payment or reservation is modified; late payments still reach reconciliation.
    const {data:latestOrder,error:latestOrderError}=await config.service.from('orders').select('status,payment_status,inventory_managed,inventory_finalized_at,user_id,total_kobo').eq('id',order.id).single();
    if(latestOrderError)throw latestOrderError;
    if(!latestOrder||latestOrder.user_id!==user||latestOrder.total_kobo!==payment.amount_kobo)return reply({state:result.state,restartAllowed:false});
    const {data:attempt,error:attemptError}=await config.service.from('payments').select('provider_reference,status,environment,amount_kobo,currency').eq('order_id',order.id).order('created_at',{ascending:false}).order('id',{ascending:true}).limit(1).maybeSingle();
    if(attemptError)throw attemptError;
    const {data:items,error:itemsError}=await config.service.from('order_items').select('id').eq('order_id',order.id);
    if(itemsError)throw itemsError;
    if(!items?.length)return reply({state:result.state,restartAllowed:false});
    const {data:holds,error:holdsError}=await config.service.from('inventory_reservations').select('order_item_id,status,expires_at').in('order_item_id',items.map(item=>item.id));
    if(holdsError)throw holdsError;

    const restartAllowed=Boolean(attempt&&attempt.amount_kobo===payment.amount_kobo&&attempt.currency==='NGN'&&expiredTestRestartAllowed({
      enabled:true,
      providerState:result.state,
      reference,
      order:latestOrder,
      attempt,
      itemIds:items.map(item=>item.id),
      holds:holds??[],
      now:Date.now()
    }));
    return reply({state:result.state,restartAllowed});
  }catch{return fail('We couldn’t check your payment right now. Please check again before trying another payment.',503);}
}
