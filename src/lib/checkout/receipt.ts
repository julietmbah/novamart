// Receipt values come from finalized, server-verified order snapshots only.
export type ReceiptItem={
  id:string;name:string;options:Record<string,string>;quantity:number;unitPriceKobo:number;lineTotalKobo:number;
};
export type TestReceipt={
  receiptNumber:string;orderNumber:string;paymentReference:string;paidAt:string;currency:'NGN';testMode:true;
  recipientName:string;deliveryAddress:string;shippingMethod:string;
  subtotalKobo:number;shippingKobo:number;totalKobo:number;items:ReceiptItem[];
};
export type ReceiptResponse={receipt:TestReceipt;userId:string|null;attemptMatches:boolean};
const orderPattern=/^NM-[A-F0-9]{32}$/;
const paymentPattern=/^NMTEST-[a-f0-9]{32}$/;
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const safeAmount=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const nonempty=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0;
export function parseReceipt(value:unknown):TestReceipt|null{
  if(!value||typeof value!=='object')return null;
  const r=value as Partial<TestReceipt>;
  if(!nonempty(r.orderNumber)||!orderPattern.test(r.orderNumber)||r.receiptNumber!==`NMR-${r.orderNumber.slice(3)}`||
    !nonempty(r.paymentReference)||!paymentPattern.test(r.paymentReference)||!nonempty(r.paidAt)||!Number.isFinite(Date.parse(r.paidAt))||
    r.currency!=='NGN'||r.testMode!==true||!nonempty(r.recipientName)||!nonempty(r.deliveryAddress)||!nonempty(r.shippingMethod)||
    !safeAmount(r.subtotalKobo)||r.subtotalKobo<=0||!safeAmount(r.shippingKobo)||!safeAmount(r.totalKobo)||
    r.subtotalKobo+r.shippingKobo!==r.totalKobo||!Array.isArray(r.items)||r.items.length<1||r.items.length>50)return null;
  let sum=0;const ids=new Set<string>();
  for(const i of r.items){
    if(!i||!nonempty(i.id)||!uuidPattern.test(i.id)||ids.has(i.id)||!nonempty(i.name)||
      !i.options||typeof i.options!=='object'||Array.isArray(i.options)||Object.values(i.options).some(v=>typeof v!=='string')||
      !Number.isInteger(i.quantity)||i.quantity<1||i.quantity>99||!safeAmount(i.unitPriceKobo)||i.unitPriceKobo<=0||
      !safeAmount(i.lineTotalKobo)||i.quantity*i.unitPriceKobo!==i.lineTotalKobo)return null;
    ids.add(i.id);sum+=i.lineTotalKobo;
    if(!Number.isSafeInteger(sum))return null;
  }
  return sum===r.subtotalKobo?r as TestReceipt:null;
}
export function parseReceiptResponse(value:unknown,reference:string):ReceiptResponse|null{
  if(!value||typeof value!=='object')return null;
  const v=value as {receipt?:unknown;userId?:unknown;attemptMatches?:unknown};
  const receipt=parseReceipt(v.receipt);
  if(!receipt||receipt.paymentReference!==reference||typeof v.attemptMatches!=='boolean'||(v.userId!==null&&!(typeof v.userId==='string'&&uuidPattern.test(v.userId))))return null;
  return {receipt,userId:v.userId as string|null,attemptMatches:v.attemptMatches};
}
export async function loadTestReceipt(reference:string,key:string|null,signal?:AbortSignal):Promise<ReceiptResponse|null>{
  const timeout=AbortSignal.timeout(15000);
  const response=await fetch('/api/checkout/receipt',{method:'POST',credentials:'same-origin',cache:'no-store',
    headers:{'Content-Type':'application/json'},body:JSON.stringify({reference,key}),signal:signal?AbortSignal.any([signal,timeout]):timeout});
  if(response.status===404)return null;
  if(!response.ok)throw Error('We couldn’t load your receipt. Please try again.');
  const parsed=parseReceiptResponse(await response.json(),reference);
  if(!parsed)throw Error('We couldn’t load your receipt. Please try again.');
  return parsed;
}
export const receiptMoney=(kobo:number)=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN',minimumFractionDigits:2,maximumFractionDigits:2}).format(kobo/100);
export const receiptDate=(date:string)=>new Intl.DateTimeFormat('en-NG',{dateStyle:'medium',timeStyle:'short',timeZone:'Africa/Lagos'}).format(new Date(date));
export const escapeReceiptHtml=(value:string)=>value.replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]??ch));
// A stand-alone, escaped HTML document: downloadable and printable to PDF with
// the browser. No external URLs, trackers, tokens or scripts.
export function receiptHtml(r:TestReceipt):string{
  const e=escapeReceiptHtml,m=receiptMoney;
  const rows=r.items.map(i=>`<tr><td>${e(i.name)}${Object.values(i.options).length?`<small>${e(Object.values(i.options).join(' / '))}</small>`:''}</td><td>${i.quantity}</td><td>${e(m(i.unitPriceKobo))}</td><td>${e(m(i.lineTotalKobo))}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(r.receiptNumber)} - NovaMart</title><style>body{font:15px/1.55 system-ui,sans-serif;color:#18322e;background:#f3f7f5;margin:0;padding:28px}main{max-width:820px;margin:auto;background:white;border:1px solid #d8e5df;border-radius:16px;padding:32px}h1{font-size:26px;margin:0;color:#087f83}h2{font-size:18px}p{margin:8px 0;overflow-wrap:anywhere}small{display:block;color:#526662}table{width:100%;border-collapse:collapse;table-layout:auto}th,td{text-align:left;padding:10px 8px;border-bottom:1px solid #dde7e3;overflow-wrap:anywhere}th:last-child,td:last-child{text-align:right}.totals{margin:20px 0 0 auto;max-width:320px}.totals p{display:flex;justify-content:space-between;gap:12px}.notice{background:#edf7f3;padding:12px;border-radius:8px}@media(max-width:500px){body{padding:8px}main{padding:14px}th,td{padding:6px 4px;font-size:12px}}@media print{body{background:white;padding:0}main{border:0;padding:0}tr{break-inside:avoid}}</style><main><h1>NovaMart</h1><h2>Test order receipt</h2><p class="notice">Test payment only. No real money was charged and no items will be shipped.</p><p><strong>Receipt:</strong> ${e(r.receiptNumber)}</p><p><strong>Order:</strong> ${e(r.orderNumber)}</p><p><strong>Payment:</strong> ${e(r.paymentReference)}</p><p><strong>Paid:</strong> ${e(receiptDate(r.paidAt))} (WAT)</p><h2>Delivery details</h2><p>${e(r.recipientName)}<br>${e(r.deliveryAddress)}<br>${e(r.shippingMethod)}</p><h2>Items</h2><table><thead><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table><div class="totals"><p><span>Subtotal</span><strong>${e(m(r.subtotalKobo))}</strong></p><p><span>Delivery</span><strong>${e(m(r.shippingKobo))}</strong></p><p><strong>Total (test)</strong><strong>${e(m(r.totalKobo))}</strong></p></div><p>Thank you for shopping with NovaMart.</p></main></html>`;
}
export function downloadReceipt(r:TestReceipt){
  const url=URL.createObjectURL(new Blob([receiptHtml(r)],{type:'text/html;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=`${r.receiptNumber}.html`;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
