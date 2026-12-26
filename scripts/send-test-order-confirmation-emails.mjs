// Run explicitly in development with Node 24:
// node --env-file=.env.local --experimental-transform-types scripts/send-test-order-confirmation-emails.mjs
// No automatic live delivery. Only exact, allowlisted test checkout addresses.
import { pathToFileURL } from 'node:url';
import { parseReceipt,receiptMoney,receiptDate } from '../src/lib/checkout/orders/receipt.ts';

export function emailConfig(env){
  if(env.NOVAMART_ENABLE_TEST_RECEIPT_EMAILS!=='true'||env.NOVAMART_ENABLE_TEST_PAYMENTS!=='true'||env.NOVAMART_ENABLE_TEST_INVENTORY!=='true'||!env.PAYSTACK_SECRET_KEY?.startsWith('sk_test_'))return null;
  const allowlist=[...new Set((env.NOVAMART_TEST_RECEIPT_EMAIL_ALLOWLIST??'').split(',').map(v=>v.trim().toLowerCase()).filter(Boolean))];
  if(!allowlist.length||allowlist.length>50||allowlist.some(v=>!/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(v)))throw Error('Configure explicit test email recipients.');
  const from=env.NOVAMART_RECEIPT_EMAIL_FROM?.trim(),secret=env.RESEND_API_KEY?.trim();
  if(!from||/[\r\n]/.test(from)||!secret?.startsWith('re_')||!env.NEXT_PUBLIC_SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY)throw Error('Receipt email configuration is incomplete.');
  return {allowlist,from,secret,url:env.NEXT_PUBLIC_SUPABASE_URL,serviceKey:env.SUPABASE_SERVICE_ROLE_KEY};
}

export function confirmationMessage(receipt,to,from){
  const r=parseReceipt(receipt);
  if(!r)throw Error('Invalid receipt snapshot.');
  const items=r.items.map(i=>`- ${i.name}${Object.values(i.options).length?` (${Object.values(i.options).join(' / ')})`:''} × ${i.quantity}: ${receiptMoney(i.lineTotalKobo)}`).join('\n');
  return {from,to:[to],subject:`[TEST] NovaMart order confirmed — ${r.orderNumber}`,text:[
    'Thank you for shopping with NovaMart!',
    'Your test order is confirmed. No real money was charged and no items will be shipped.',
    `Order: ${r.orderNumber}`,`Receipt: ${r.receiptNumber}`,`Date: ${receiptDate(r.paidAt)} (WAT)`,
    '',items,'',`Subtotal: ${receiptMoney(r.subtotalKobo)}`,`Delivery: ${receiptMoney(r.shippingKobo)}`,`Total (test): ${receiptMoney(r.totalKobo)}`,
    '',`To view or download your receipt, return to the confirmation page in the account or browser tab used for checkout.`
  ].join('\n')};
}

// Resend retries use the same request body and idempotency key. Send errors
// never affect the already committed order. Only IDs/status are logged.
export async function processReceiptEmail(db,config,send=fetch){
  const {data:job,error}=await db.rpc('claim_checkout_test_receipt_email',{p_allowlist:config.allowlist});
  if(error)throw Error('Could not claim receipt email.');
  if(!job)return 'empty';
  const validId=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/i.test(v);
  if(!validId(job.orderId)||!validId(job.claimToken))throw Error('Invalid email job.');
  let outcome='review_required',providerId=null;
  if(typeof job.recipient==='string'&&config.allowlist.includes(job.recipient.trim().toLowerCase())){
    let payload;
    try{payload=confirmationMessage(job.receipt,job.recipient.trim(),config.from);}catch{/* Invalid snapshot requires review. */}
    if(payload){
      try{
        const response=await send('https://api.resend.com/emails',{
          method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
          headers:{Authorization:`Bearer ${config.secret}`,'Content-Type':'application/json','Idempotency-Key':`novamart-test-receipt/${job.orderId}`},
          body:JSON.stringify(payload)
        });
        let body;try{body=await response.json();}catch{body=null;}
        if(response.ok&&typeof body?.id==='string'&&body.id.length<=150&&body.id.length>0){outcome='sent';providerId=body.id;}
        else if(response.ok||response.status===429||response.status>=500||(response.status===409&&body?.name==='concurrent_idempotent_requests'))outcome='retry';
        else outcome='review_required';
      }catch{outcome='retry';}
    }
  }
  const {data:finished,error:finishError}=await db.rpc('finish_checkout_test_receipt_email',{p_order:job.orderId,p_claim:job.claimToken,p_result:outcome,p_provider_id:providerId});
  if(finishError||finished!==true)throw Error('Email outcome could not be saved. A later retry uses the same idempotency key.');
  return outcome;
}

async function main(){
  const config=emailConfig(process.env);
  if(!config){console.log('Test receipt email delivery is disabled.');return;}
  const {createClient}=await import('@supabase/supabase-js');
  const db=createClient(config.url,config.serviceKey,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  let sent=0,retry=0,review=0;
  for(let i=0;i<25;i++){
    const result=await processReceiptEmail(db,config);
    if(result==='empty')break;
    if(result==='sent')sent++;
    else if(result==='retry')retry++;
    else review++;
  }
  console.log(`Receipt email results: ${sent} sent, ${retry} scheduled for retry, ${review} need review.`);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  main().catch(()=>{console.error('Receipt email worker could not complete. Check the configuration and queue status.');process.exitCode=1;});
}
