import { readBoundedText, RequestBodyLimitError } from '../src/lib/security/request-body.ts';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {parseReceipt,parseReceiptResponse,receiptHtml,loadTestReceipt} from '../src/lib/checkout/orders/receipt.ts';
const owner='d8f549ff-c2a9-4643-a6a8-ec1835e392b5';
const key='81dac269-cc36-4988-b9c9-c82b85dfe05e';
const ref='NMTEST-'+'a'.repeat(32),orderNumber='NM-'+'B'.repeat(32);
const receipt={
  receiptNumber:'NMR-'+orderNumber.slice(3),orderNumber,paymentReference:ref,paidAt:'2026-12-17T00:00:00Z',currency:'NGN',testMode:true,
  recipientName:'Test <script>alert(1)</script>',deliveryAddress:'31 Road, Lagos, Nigeria',shippingMethod:'Lagos standard',
  subtotalKobo:7700000,shippingKobo:150000,totalKobo:7850000,
  items:[{id:'34e2d188-c8cc-448a-845c-c22fdefa68f1',name:'Table Lamp <img src=x onerror=alert(1)>',options:{},quantity:2,unitPriceKobo:3850000,lineTotalKobo:7700000}]
};
assert.equal(parseReceipt(receipt),receipt);
assert.equal(parseReceiptResponse({receipt,userId:owner,attemptMatches:true},ref).userId,owner);
assert.equal(parseReceiptResponse({receipt,userId:null,attemptMatches:true},ref).userId,null);
assert.equal(parseReceiptResponse({receipt,userId:owner,attemptMatches:false},ref).attemptMatches,false);
assert.equal(parseReceiptResponse({receipt,userId:owner},ref),null);
assert.equal(parseReceiptResponse({receipt,userId:owner,attemptMatches:true},'NMTEST-'+'b'.repeat(32)),null);
for(const patch of [{testMode:false},{currency:'USD'},{totalKobo:1},{subtotalKobo:1},{receiptNumber:'other'},{paidAt:'invalid'},{items:[]},{items:[{...receipt.items[0],lineTotalKobo:1}]},{items:[receipt.items[0],receipt.items[0]]}]){
  assert.equal(parseReceipt({...receipt,...patch}),null);
}
const html=receiptHtml(receipt);
assert.ok(html.includes('&lt;script&gt;')&&html.includes('&lt;img'));
assert.ok(!html.includes('<script>')&&!html.includes('<img src=x'));
assert.ok(html.includes(receipt.receiptNumber)&&html.includes('No real money was charged'));
const originalFetch=globalThis.fetch;
try {
  globalThis.fetch=async(path,opts)=>{assert.equal(path,'/api/checkout/receipt');assert.equal(opts.cache,'no-store');assert.deepEqual(JSON.parse(opts.body),{reference:ref,key});return Response.json({receipt,userId:owner,attemptMatches:true});};
  assert.deepEqual(await loadTestReceipt(ref,key),{receipt,userId:owner,attemptMatches:true});
  globalThis.fetch=async()=>Response.json({}, {status:404});assert.equal(await loadTestReceipt(ref,key),null);
  globalThis.fetch=async()=>Response.json({}, {status:503});await assert.rejects(loadTestReceipt(ref,key));
}finally{globalThis.fetch=originalFetch;}
// Isolated route contract testing: no network or real customer data.
const route=stripTypeScriptTypes(readFileSync(new URL('../src/app/api/checkout/receipt/route.ts',import.meta.url),'utf8'),{mode:'transform'}).replace(/^import .*;\s*$/gm,'').replace('export async function POST','async function POST');
let user=owner,allowed=true,config=true,dbResult={receipt,userId:owner,attemptMatches:true},dbError=null,calls=[];
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const fail=(message,status=400)=>reply({message},status);
const z={object:()=>({safeParse:data=>({success:true,data})}),uuid:()=>({nullable:()=>({})}),string:()=>({regex:()=>({})})};
const service={rpc:async(name,args)=>{calls.push({name,args});return {data:dbResult,error:dbError};}};
const POST=new Function('readBoundedText','RequestBodyLimitError','z','currentUser','fail','paymentConfig','reply','validRequest','referencePattern','parseReceiptResponse',route+'\nreturn POST;')(readBoundedText,RequestBodyLimitError,z,async()=>user,fail,()=>config?{service}:null,reply,()=>allowed,/^NMTEST-[a-f0-9]{32}$/,parseReceiptResponse);
const originalFlag=process.env.NOVAMART_ENABLE_TEST_INVENTORY;
try{
  process.env.NOVAMART_ENABLE_TEST_INVENTORY='true';
  const request=(k=key)=>POST(new Request('http://localhost:3001/api/checkout/receipt',{method:'POST',body:JSON.stringify({reference:ref,key:k})}));
  assert.equal((await request(null)).status,200);
  assert.deepEqual(calls.at(-1).args,{p_user:owner,p_key:null,p_reference:ref});
  user=null;dbResult={receipt,userId:null,attemptMatches:true};
  assert.equal((await request()).status,200);
  const before=calls.length;assert.equal((await request(null)).status,404);assert.equal(calls.length,before);
  dbResult=null;assert.equal((await request()).status,404);
  dbResult={receipt,userId:owner,attemptMatches:true};assert.equal((await request()).status,503); // another account's result never returned
  dbError=new Error('db');assert.equal((await request()).status,503);dbError=null;
  allowed=false;assert.equal((await request()).status,403);allowed=true;
  config=false;assert.equal((await request()).status,503);config=true;
  process.env.NOVAMART_ENABLE_TEST_INVENTORY='false';assert.equal((await request()).status,503);
}finally{if(originalFlag===undefined)delete process.env.NOVAMART_ENABLE_TEST_INVENTORY;else process.env.NOVAMART_ENABLE_TEST_INVENTORY=originalFlag;}
console.log('PASS: receipt totals, test-only status, HTML escaping, secure lookup and API guards.');
