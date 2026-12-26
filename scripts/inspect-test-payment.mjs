// Explicit, read-only owner diagnostic. Never initializes, updates, refunds or fulfills.
import {pathToFileURL} from 'node:url';
const referencePattern=/^NMTEST-[a-f0-9]{32}$/;
const safeStatuses=new Set(['success','failed','abandoned','ongoing','pending','processing','queued','reversed']);
function reason(value){
  // Never print the raw provider message: it may include personal/payment details.
  if(typeof value!=='string')return 'No recognized reason';
  if(/insufficient funds|insufficient balance/i.test(value))return 'Insufficient funds (provider response)';
  if(/declin|not approved|not authorized/i.test(value))return 'Declined (provider response)';
  if(/authenticat|\botp\b|\bpin\b/i.test(value))return 'Authentication-related (provider response)';
  if(/success|approved/i.test(value))return 'Success (provider response)';
  return 'No recognized reason; inspect the transaction in Paystack Test Mode';
}
export async function inspectTestPayment(env,reference,request=fetch){
  if(env.NOVAMART_ENABLE_TEST_PAYMENTS!=='true'||!env.PAYSTACK_SECRET_KEY?.startsWith('sk_test_'))throw Error('Enable test payments with a Paystack test secret before checking a reference.');
  if(typeof reference!=='string'||!referencePattern.test(reference))throw Error('Enter the exact NMTEST payment reference from the order or Paystack Test Mode dashboard.');
  let response,body;
  try{
    response=await request('https://api.paystack.co/transaction/verify/'+encodeURIComponent(reference),{
      method:'GET',headers:{Authorization:'Bearer '+env.PAYSTACK_SECRET_KEY,Accept:'application/json'},
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)
    });
    if(!response.ok)return {reference,check:'Provider did not confirm this reference',httpStatus:response.status,action:'No conclusion about payment; do not pay again on this basis.'};
    body=await response.json();
  }catch{return {reference,check:'Provider could not be reached or read',action:'Check again later; do not pay again on this basis.'};}
  const data=body?.data;
  if(body?.status!==true||data?.domain!=='test'||data?.reference!==reference||data?.currency!=='NGN'||!Number.isSafeInteger(data?.amount)||data.amount<=0)
    return {reference,check:'Provider response could not be matched to a valid test payment',action:'Review in Paystack Test Mode; do not confirm or restart.'};
  return {reference,check:'Matching test reference returned',providerStatus:safeStatuses.has(data.status)?data.status:'unrecognized',
    amountKobo:data.amount,currency:'NGN',reason:reason(data.gateway_response),
    action:'Compare the amount with NovaMart and check the existing order. This diagnostic does not change an order or authorize a new payment.'};
}
async function main(){
  const result=await inspectTestPayment(process.env,process.argv[2]);
  console.log(JSON.stringify(result,null,2));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(error=>{
  console.error(error.message);process.exitCode=1;
});
