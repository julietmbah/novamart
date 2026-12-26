import { readBoundedText, RequestBodyLimitError } from "@/lib/security/request-body";
import { z } from 'zod';
import { currentUser,fail,paymentConfig,provider,reply,validRequest } from '@/lib/checkout/payments/payment-server';
import { hostedUrl,initializedPayment,referencePattern } from '@/lib/checkout/payments/payment';
// A saved reference lets the same owner check an uncertain attempt without
// initializing a second payment. Never expose a reference from another order.
const checkRequired=(reference:string,status=409)=>reply({code:'PAYMENT_CHECK_REQUIRED',reference,message:'We couldn’t confirm the payment link. Check your payment status before trying again.'},status);
const schema=z.object({key:z.uuid(),orderNumber:z.string().regex(/^NM-[A-F0-9]{32}$/),userId:z.uuid().nullable()});
export async function POST(request:Request){
  if(!validRequest(request))return fail('Please refresh the page and try again.',403);
  const config=paymentConfig();if(!config||process.env.NOVAMART_ENABLE_TEST_INVENTORY!=='true')return fail('Test payments are not available right now.',503);
  let knownReference:string|null=null;
  try{
    let input:unknown;
    try {input=JSON.parse(await readBoundedText(request,2000));}
    catch(error){return fail('Check your order and try again.',error instanceof RequestBodyLimitError?413:400);}
    const parsed=schema.safeParse(input);if(!parsed.success)return fail('Check your order and try again.');
    const user=await currentUser();if(user!==parsed.data.userId)return fail('Your sign-in has changed. Please refresh the page.',409);
    const {data,error}=await config.service.rpc('begin_checkout_test_payment',{p_user:user,p_key:parsed.data.key,p_order:parsed.data.orderNumber});
    if(error){
      if(error.message==='STOCK_UNAVAILABLE')return reply({code:'STOCK_UNAVAILABLE',message:'Some items are no longer available in the quantity you selected. Please update your cart to continue.'},409);
      if(error.message==='RESERVATION_EXPIRED'||error.message==='ORDER_NOT_PAYABLE'){
        const query=config.service.from('orders').select('id').eq('checkout_key',parsed.data.key).eq('order_reference',parsed.data.orderNumber);
        const {data:order,error:orderError}=await (user===null?query.is('user_id',null):query.eq('user_id',user)).maybeSingle();
        if(orderError)throw orderError;
        if(!order)return fail('We could not find your order.',404);
        const {data:payment,error:paymentError}=await config.service.from('payments').select('provider_reference').eq('order_id',order.id).eq('environment','test').eq('provider','paystack').order('created_at',{ascending:false}).order('id',{ascending:true}).limit(1).maybeSingle();
        if(paymentError)throw paymentError;
        const reference=typeof payment?.provider_reference==='string'&&referencePattern.test(payment.provider_reference)?payment.provider_reference:null;
        if(error.message==='RESERVATION_EXPIRED')return reply({code:'RESERVATION_EXPIRED',reference,message:'Your reservation has expired. Check your payment status before starting another order.'},409);
        if(reference)return checkRequired(reference);
        return fail('This order is not available for payment.',409);
      }
      if(error.message==='CART_CHANGED')return reply({code:'CART_CHANGED',message:'Your cart, prices or stock availability have changed. Please check your cart to continue.'},409);
      if(error.message==='DELIVERY_CHANGED')return fail('Your delivery option has changed. Check your cart before starting a new order.',409);
      if(error.message==='ORDER_NOT_FOUND')return fail('This order is not available for payment.',409);
      throw error;
    }
    if(!data||typeof data.reference!=='string'||!referencePattern.test(data.reference))throw Error('reference');
    const reference:string=data.reference;
    knownReference=reference;
    if(data.created===false){
      if(data.status==='initialized'&&hostedUrl(data.url))return reply({reference,url:data.url});
      return checkRequired(reference);
    }
    if(data.created!==true||!Number.isSafeInteger(data.amount)||data.amount<=0||data.currency!=='NGN'||typeof data.email!=='string')throw Error('order');
    const result=await provider(config.secret,'/transaction/initialize',{email:data.email,amount:String(data.amount),currency:'NGN',reference,callback_url:config.callback,channels:['card']});
    const url=initializedPayment(result,reference);if(!url)throw Error('provider response');
    const saved=await config.service.from('payments').update({authorization_url:url,status:'initialized'}).eq('provider_reference',reference).eq('environment','test').eq('status','pending').select('id').single();
    if(saved.error||!saved.data)throw Error('save');
    return reply({reference,url});
  }catch{return knownReference?checkRequired(knownReference,503):fail('We couldn’t confirm your payment link. Please try again using the same order. Do not create another payment while this one is uncertain.',503);}
}
