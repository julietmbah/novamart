import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const source=readFileSync(new URL("../src/lib/checkout/shipping/delivery.ts",import.meta.url),"utf8");
const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {NIGERIAN_STATES,blankDelivery,deliveryError,eligibleShipping}=await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);
const valid={...blankDelivery,email:"test@example.com",name:"Test Customer",phone:"+2348012345678",address1:"10 Test Street",city:"Ikeja",state:"Lagos"};
const rate=(id,state,fee)=>({id,code:id,name:id,description:null,fee_kobo:fee,currency:"NGN",destination_state:state,min_delivery_days:1,max_delivery_days:3});
const rates=[rate("national",null,200000),rate("lagos","Lagos",150000),rate("abuja","Federal Capital Territory",100000),rate("oyo","Oyo",100000)];
const cases=[
  ["valid delivery details",()=>assert.equal(deliveryError(valid),null)],
  ["required contact details",()=>assert.ok(deliveryError({...valid,email:"not-email"}))],
  ["invalid phone",()=>assert.ok(deliveryError({...valid,phone:"123"}))],
  ["required address",()=>assert.ok(deliveryError({...valid,address1:"   "}))],
  ["Nigeria state restriction",()=>assert.ok(deliveryError({...valid,state:"London"}))],
  ["36 states and FCT",()=>assert.equal(NIGERIAN_STATES.length,37)],
  ["state-specific and nationwide rates",()=>assert.deepEqual(eligibleShipping(rates,"Lagos").map(x=>x.id),["national","lagos"])],
  ["FCT alias",()=>assert.deepEqual(eligibleShipping(rates,"FCT").map(x=>x.id),["national","abuja"])],
  ["no selection before destination",()=>assert.deepEqual(eligibleShipping(rates,""),[])],
  ["no matching delivery",()=>assert.deepEqual(eligibleShipping([rates[1]],"Oyo"),[])],
];
for(const [name,fn] of cases){fn();console.log(`PASS ${name}`);}
