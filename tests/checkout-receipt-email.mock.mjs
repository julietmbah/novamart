import assert from 'node:assert/strict';
import {emailConfig,confirmationMessage,processReceiptEmail} from '../scripts/send-test-order-confirmation-emails.mjs';
const orderId='16ff6f8a-a36f-4c1d-9f9f-a932363dffc0';
const claimToken='81dac269-cc36-4988-b9c9-c82b85dfe05e';
const orderNumber='NM-'+'A'.repeat(32);
const receipt={receiptNumber:'NMR-'+orderNumber.slice(3),orderNumber,paymentReference:'NMTEST-'+'a'.repeat(32),paidAt:'2026-12-17T00:00:00Z',currency:'NGN',testMode:true,recipientName:'Example',deliveryAddress:'Lagos, Nigeria',shippingMethod:'Lagos standard',subtotalKobo:7700000,shippingKobo:150000,totalKobo:7850000,items:[{id:'34e2d188-c8cc-448a-845c-c22fdefa68f1',name:'Table Lamp',options:{},quantity:2,unitPriceKobo:3850000,lineTotalKobo:7700000}]};
const env={NOVAMART_ENABLE_TEST_RECEIPT_EMAILS:'true',NOVAMART_ENABLE_TEST_PAYMENTS:'true',NOVAMART_ENABLE_TEST_INVENTORY:'true',PAYSTACK_SECRET_KEY:'sk_test_fixture',NOVAMART_TEST_RECEIPT_EMAIL_ALLOWLIST:'test@example.com, test@example.com',NOVAMART_RECEIPT_EMAIL_FROM:'NovaMart <test@example.com>',RESEND_API_KEY:'re_fixture',NEXT_PUBLIC_SUPABASE_URL:'https://example.invalid',SUPABASE_SERVICE_ROLE_KEY:'fixture'};
const config=emailConfig(env);
assert.deepEqual(config.allowlist,['test@example.com']);
assert.equal(emailConfig({...env,NOVAMART_ENABLE_TEST_RECEIPT_EMAILS:'false'}),null);
assert.equal(emailConfig({...env,PAYSTACK_SECRET_KEY:'sk_live_fixture'}),null);
assert.throws(()=>emailConfig({...env,NOVAMART_TEST_RECEIPT_EMAIL_ALLOWLIST:''}));
assert.ok(confirmationMessage(receipt,'test@example.com',config.from).subject.startsWith('[TEST]'));
let status='pending',recipient='test@example.com',requests=[],finished=[],failFinish=false;
const db={rpc:async(name,args)=>{
  if(name==='claim_checkout_test_receipt_email'){
    assert.deepEqual(args.p_allowlist,config.allowlist);
    if(status==='sent')return {data:null,error:null};
    return {data:{orderId,claimToken,recipient,receipt},error:null};
  }
  assert.equal(name,'finish_checkout_test_receipt_email');assert.equal(args.p_order,orderId);assert.equal(args.p_claim,claimToken);
  finished.push(args);
  if(failFinish)return {data:false,error:new Error('lost commit')};
  status=args.p_result;return {data:true,error:null};
}};
const send=async(url,opt)=>{assert.equal(url,'https://api.resend.com/emails');requests.push({id:opt.headers['Idempotency-Key'],body:opt.body});return Response.json({id:'message-id'});};
assert.equal(await processReceiptEmail(db,config,async()=>{throw Error('timeout');}),'retry');
status='pending';failFinish=true;await assert.rejects(processReceiptEmail(db,config,send));
failFinish=false;assert.equal(await processReceiptEmail(db,config,send),'sent');
assert.equal(requests.length,2);assert.deepEqual(requests[0],requests[1]);assert.equal(requests[0].id,`novamart-test-receipt/${orderId}`);
assert.equal(await processReceiptEmail(db,config,send),'empty');assert.equal(requests.length,2);
status='pending';recipient='not-allowed@example.com';assert.equal(await processReceiptEmail(db,config,send),'review_required');assert.equal(requests.length,2);
console.log('PASS: email test-mode allowlist, retry idempotency, no repeat after sent, and uncertain delivery handling.');
