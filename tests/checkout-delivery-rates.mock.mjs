import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const source=readFileSync(new URL("../src/lib/checkout/shipping/delivery.ts",import.meta.url),"utf8");
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {canonicalDeliveryState,eligibleShipping,validShippingMethod,sameDeliveryOption,deliveryEstimate,loadDeliveryOptions}=await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
const rate=(id,state,fee,min=1,max=3)=>({id,code:id,name:id,description:null,fee_kobo:fee,currency:"NGN",destination_state:state,min_delivery_days:min,max_delivery_days:max});
const lagos=rate("lagos","Lagos",150000),oyo=rate("oyo","Oyo",200000),national=rate("national",null,0,0,0);
const originalFetch=globalThis.fetch;
const cases=[
 ["canonical state and FCT aliases",()=>{assert.equal(canonicalDeliveryState(" lagos "),"Lagos");assert.equal(canonicalDeliveryState("Abuja"),"FCT");}],
 ["unsupported state cannot select a nationwide rate",()=>assert.deepEqual(eligibleShipping([national],"London"),[])],
 ["state and nationwide options only",()=>assert.deepEqual(eligibleShipping([lagos,oyo,national],"Oyo"),[oyo,national])],
 ["reject malformed fees and delivery dates",()=>{for(const value of [{...lagos,fee_kobo:-1},{...lagos,fee_kobo:1.5},{...lagos,min_delivery_days:5},{...lagos,currency:"USD"},{...lagos,destination_state:"London"}])assert.equal(validShippingMethod(value),false);assert.equal(validShippingMethod(national),true);}],
 ["unchanged option passes review",()=>assert.equal(sameDeliveryOption(lagos,{...lagos}),true)],
 ["changed fee blocks review",()=>assert.equal(sameDeliveryOption(lagos,{...lagos,fee_kobo:300000}),false)],
 ["removed option blocks review",()=>assert.equal(sameDeliveryOption(lagos,undefined),false)],
 ["changed estimate blocks review",()=>assert.equal(sameDeliveryOption(lagos,{...lagos,max_delivery_days:5}),false)],
 ["free and same-day options supported",()=>{assert.equal(national.fee_kobo,0);assert.equal(deliveryEstimate(national),"Same-day delivery");assert.equal(deliveryEstimate(lagos),"Estimated delivery: 1–3 days");assert.equal(deliveryEstimate(rate("today","Lagos",0,0,1)),"Estimated delivery: today to 1 day");}],
 ["destination-scoped no-cache fetch",async()=>{globalThis.fetch=async(url,options)=>{assert.equal(url,"/api/checkout/shipping?state=Lagos");assert.equal(options.cache,"no-store");return Response.json({methods:[lagos,oyo,national]});};assert.deepEqual(await loadDeliveryOptions("Lagos"),[lagos,national]);}],
 ["no network call for invalid destination",async()=>{globalThis.fetch=async()=>{throw new Error("unexpected fetch");};await assert.rejects(loadDeliveryOptions("London"),/Choose your delivery state/);}],
 ["network or API failure blocks rate loading",async()=>{globalThis.fetch=async()=>new Response(null,{status:503});await assert.rejects(loadDeliveryOptions("Lagos"));globalThis.fetch=async()=>{throw new Error("offline");};await assert.rejects(loadDeliveryOptions("Lagos"));}],
 ["malformed response blocks rate loading",async()=>{globalThis.fetch=async()=>Response.json({methods:[{...lagos,fee_kobo:-1}]});await assert.rejects(loadDeliveryOptions("Lagos"));}],
 ["no delivery options returns empty list",async()=>{globalThis.fetch=async()=>Response.json({methods:[]});assert.deepEqual(await loadDeliveryOptions("Oyo"),[]);}],
];
try {for(const [name,fn] of cases){await fn();console.log(`PASS ${name}`);}}finally{globalThis.fetch=originalFetch;}
