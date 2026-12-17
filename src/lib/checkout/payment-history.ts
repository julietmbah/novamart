// Test-mode, customer-facing payment attempt history. Never initiates a payment.
export const paymentHistoryStatuses=["incomplete","success","failed","abandoned","review_required","refunded","partially_refunded"] as const;
export type PaymentHistoryStatus=typeof paymentHistoryStatuses[number];
export const paymentHistoryLabels:Record<PaymentHistoryStatus,string>={
  incomplete:"Payment not completed",success:"Confirmed",failed:"Failed",abandoned:"Abandoned",
  review_required:"Under review",refunded:"Refunded",partially_refunded:"Partially refunded",
};
export const paymentHistoryPageSize=8;
export const orderReferencePattern=/^NM-[A-F0-9]{32}$/;
const testReferencePattern=/^NMTEST-[a-f0-9]{32}$/;
export type PaymentHistoryQuery={search:string;status:PaymentHistoryStatus|"all";page:number};
export type PaymentHistoryRow={
  orderNumber:string;reference:string;attemptedAt:string;verifiedAt:string|null;amountKobo:number;currency:"NGN";testMode:true;
  status:PaymentHistoryStatus;receiptAvailable:boolean;
};
export type PaymentHistory={total:number;summary:{attempts:number;confirmed:number;review:number};payments:PaymentHistoryRow[]};
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const nonnegative=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
const date=(v:unknown):v is string=>typeof v==="string"&&Number.isFinite(Date.parse(v));
const status=(v:unknown):v is PaymentHistoryStatus=>typeof v==="string"&&(paymentHistoryStatuses as readonly string[]).includes(v);
export function parsePaymentHistoryQuery(v:unknown):PaymentHistoryQuery|null{
  if(!object(v)||Object.keys(v).length!==3||typeof v.search!=="string"||v.search.length>150||
    !(v.status==="all"||status(v.status))||!nonnegative(v.page)||v.page<1||v.page>10000)return null;
  return {search:v.search.trim(),status:v.status,page:v.page};
}
export function parsePaymentHistory(v:unknown):PaymentHistory|null{
  if(!object(v)||!nonnegative(v.total)||!object(v.summary)||!Array.isArray(v.payments)||v.payments.length>paymentHistoryPageSize)return null;
  const {attempts,confirmed,review}=v.summary;
  if(!nonnegative(attempts)||!nonnegative(confirmed)||!nonnegative(review)||confirmed+review>attempts||v.total>attempts||v.payments.length>v.total)return null;
  const payments:PaymentHistoryRow[]=[];
  const seen=new Set<string>();
  for(const p of v.payments){
    if(!object(p)||typeof p.orderNumber!=="string"||!orderReferencePattern.test(p.orderNumber)||
      typeof p.reference!=="string"||!p.reference.trim()||p.reference.length>150||seen.has(p.reference)||
      !date(p.attemptedAt)||(p.verifiedAt!==null&&!date(p.verifiedAt))||!nonnegative(p.amountKobo)||p.amountKobo===0||
      p.currency!=="NGN"||p.testMode!==true||!status(p.status)||typeof p.receiptAvailable!=="boolean"||
      (p.status==="success"&&p.verifiedAt===null)||
      (p.receiptAvailable&&(p.status!=="success"||!testReferencePattern.test(p.reference)||!p.verifiedAt)))return null;
    seen.add(p.reference);
    // Explicit field allowlist, even if a future RPC accidentally adds columns.
    payments.push({orderNumber:p.orderNumber,reference:p.reference,attemptedAt:p.attemptedAt,verifiedAt:p.verifiedAt,
      amountKobo:p.amountKobo,currency:p.currency,testMode:p.testMode,status:p.status,receiptAvailable:p.receiptAvailable});
  }
  return {total:v.total,summary:{attempts,confirmed,review},payments};
}
