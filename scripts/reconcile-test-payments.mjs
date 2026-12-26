// Run only on trusted development machines: node --env-file=.env.local scripts/reconcile-test-payments.mjs
import {createClient} from '@supabase/supabase-js';
import {checkedPayment,referencePattern} from '../src/lib/checkout/payments/payment.ts';
const {PAYSTACK_SECRET_KEY:secret,NEXT_PUBLIC_SUPABASE_URL:url,SUPABASE_SERVICE_ROLE_KEY:key,NOVAMART_ENABLE_TEST_PAYMENTS:enabled}=process.env;
if(enabled!=='true'||!secret?.startsWith('sk_test_')||!url||!key){console.error('Test payment configuration is missing.');process.exit(1);}
const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
const ref=process.argv[2];if(ref&&!referencePattern.test(ref)){console.error('Invalid test reference.');process.exit(1);}
let q=db.from('payments').select('provider_reference,order_id,amount_kobo,currency').eq('environment','test').eq('provider','paystack').in('status',['pending','initialized']);
if(ref)q=q.eq('provider_reference',ref);
const {data,error}=await q.order('created_at',{ascending:true}).limit(50);
if(error){console.error('Could not load test payments.');process.exit(1);}
let uncertain=0;
for(const p of data??[]){
  try{
    if(!referencePattern.test(p.provider_reference)||p.currency!=='NGN'||!Number.isSafeInteger(p.amount_kobo)||p.amount_kobo<=0)throw Error('invalid');
    const response=await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(p.provider_reference)}`,{headers:{Authorization:`Bearer ${secret}`},redirect:'error',signal:AbortSignal.timeout(12000)});
    if(!response.ok)throw Error('verify');
    const body=await response.json();const result=checkedPayment(body,p.provider_reference,p.amount_kobo);
    if(result.state!=='success'){
      console.log(`${p.provider_reference}: ${result.state} (unchanged; no new charge)`);uncertain++;continue;
    }
    const {data:o,error:orderError}=await db.from('orders').select('user_id,checkout_key,total_kobo').eq('id',p.order_id).single();
    if(orderError||!o||o.total_kobo!==p.amount_kobo)throw Error('order');
    const {data:ok,error:writeError}=await db.rpc('record_verified_test_payment',{p_user:o.user_id,p_key:o.checkout_key,p_reference:p.provider_reference,p_amount:p.amount_kobo,p_transaction:result.transaction});
    if(writeError||ok!==true)throw Error('write');
    console.log(`${p.provider_reference}: success recorded (test only)`);
  }catch{uncertain++;console.log(`${p.provider_reference}: could not verify (unchanged)`);}
}
console.log(`Checked ${data?.length??0} test attempts; ${uncertain} remain unconfirmed or unsuccessful. No payment was initialized.`);
