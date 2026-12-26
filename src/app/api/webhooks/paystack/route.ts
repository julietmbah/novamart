import { paymentConfig,provider,reply } from '@/lib/checkout/payments/payment-server';
import { checkedPayment } from '@/lib/checkout/payments/payment';
import { readWebhookBody,validWebhookSignature,webhookEvent } from '@/lib/checkout/payments/webhook';
export async function POST(request:Request){
  const config=paymentConfig();if(!config||process.env.NOVAMART_ENABLE_TEST_WEBHOOKS!=='true')return reply({ok:false},503);
  try{
    const raw=await readWebhookBody(request);if(!raw)return reply({ok:false},413);
    if(!validWebhookSignature(raw,request.headers.get('x-paystack-signature'),request.headers.get('paystack-signature'),config.secret,process.env.PAYSTACK_WEBHOOK_SIGNING_SECRET,undefined,process.env.NOVAMART_ALLOW_LEGACY_TEST_WEBHOOK_SIGNATURE==='true'))return reply({ok:false},401);
    const event=webhookEvent(raw);if(event.kind==='invalid')return reply({ok:false},400);if(event.kind==='ignore')return reply({ok:true});
    const {data:payment,error}=await config.service.from('payments').select('amount_kobo,currency,environment,provider').eq('provider_reference',event.reference).maybeSingle();
    if(error)throw error;
    if(!payment||payment.environment!=='test'||payment.provider!=='paystack')return reply({ok:true});
    if(payment.currency!=='NGN'||!Number.isSafeInteger(payment.amount_kobo)||payment.amount_kobo<=0)throw Error('amount');
    const checked=checkedPayment(await provider(config.secret,`/transaction/verify/${encodeURIComponent(event.reference)}`),event.reference,payment.amount_kobo);
    if(checked.state!=='success')return reply({ok:false},503);
    const {data,error:writeError}=await config.service.rpc('process_checkout_test_webhook',{p_reference:event.reference,p_amount:payment.amount_kobo,p_transaction:checked.transaction,p_hash:event.hash});
    if(writeError||data!==true)throw Error('write');
    return reply({ok:true});
  }catch{return reply({ok:false},503);}
}
