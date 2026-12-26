import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
registerHooks({resolve(specifier,context,nextResolve){
  if(["../auth/access","../analytics/analytics","./orders","./order-management"].includes(specifier)&&context.parentURL?.includes("/src/lib/admin/"))
    return nextResolve(specifier+".ts",context);
  return nextResolve(specifier,context);
}});
const {canManageOrders,nextForStatus,reasonsForStatus,parseStatusCommand,statusRpcArgs,parseOrderManagement,statusFailure}=await import("../src/lib/admin/orders/order-management.ts");
const {canReadOrders,isAdminOrderId}=await import("../src/lib/admin/orders/orders.ts");
const {parseAdminAccess}=await import("../src/lib/admin/auth/access.ts");
const role=(name,permissions)=>parseAdminAccess({role:name,permissions});
const manager=role("order_manager",["dashboard.read","orders.manage"]);
const support=role("customer_support",["dashboard.read","orders.read"]);
for(const a of [manager,role("super_admin",["*"]),role("store_admin",["dashboard.read","orders.manage"])])assert.ok(canManageOrders(a));
for(const a of [support,null,role("finance_manager",["dashboard.read","payments.manage"]),role("analyst",["dashboard.read","reports.read"]),role("product_manager",["dashboard.read","products.manage"]),role("order_manager",["orders.manage"]),role("analyst",["*"])])assert.equal(canManageOrders(a),false);
assert.deepEqual(["pending_payment","confirmed","processing","shipped","delivered","cancelled","expired"].map(nextForStatus),["cancelled","processing","shipped","delivered",null,null,null]);

const id="a0000000-0000-4000-8000-000000000001",version="2026-12-23T09:00:00.123456+00:00";
const valid={expectedStatus:"confirmed",expectedUpdatedAt:version,nextStatus:"processing",reason:"preparing_order"};
assert.deepEqual(parseStatusCommand(valid),valid);
assert.deepEqual(statusRpcArgs(id,valid),{p_order_id:id,p_expected_status:"confirmed",p_expected_updated_at:version,p_next_status:"processing",p_reason:"preparing_order"});
assert.deepEqual(reasonsForStatus("cancelled"),["customer_requested","duplicate_order","checkout_abandoned"]);
for(const bad of [null,[],{}, {...valid,userId:id},{...valid,paymentStatus:"paid"},{...valid,stock:10},{...valid,nextStatus:"shipped"},{...valid,nextStatus:"confirmed"},{...valid,nextStatus:"cancelled",reason:"duplicate_order"},{...valid,reason:"some private text"},{...valid,reason:"delivery_confirmed"},{...valid,expectedUpdatedAt:"infinity"},{...valid,expectedUpdatedAt:"2026-12-23"},{...valid,expectedUpdatedAt:0},{...valid,expectedUpdatedAt:"2026-12-23T09:00:00.1234567+00:00"},{...valid,expectedStatus:"delivered"}])assert.throws(()=>parseStatusCommand(bad));
assert.throws(()=>statusRpcArgs("not-a-uuid",valid));
assert.equal(parseStatusCommand({...valid,expectedStatus:"pending_payment",nextStatus:"cancelled",reason:"duplicate_order"}).reason,"duplicate_order");

const detail={id,reference:"NM-STATUS-FIXTURE",recipientName:"Test Customer",customerType:"guest",createdAt:version,status:"processing",paymentStatus:"paid",totalKobo:"11200",units:2,
  currency:"NGN",contactEmail:"test@example.invalid",phone:"08000000000",delivery:{address1:"Fixture address",address2:null,city:"Ikeja",state:"Lagos",postalCode:null,countryCode:"NG",shippingMethod:"Test delivery"},
  updatedAt:version,paidAt:version,subtotalKobo:"10200",shippingKobo:"1000",lineCount:1,items:[{id:"a0000000-0000-4000-8000-000000000002",name:"Saved item",sku:"NM-FIXTURE",options:{},quantity:2,unitPriceKobo:"5100",lineTotalKobo:"10200"}],
  snapshotMatchesSubtotal:true,payment:{attemptCount:1,mode:"test"},inventory:{managed:true,finalizedAt:version,heldUnits:0}};
const event={from:"confirmed",to:"processing",reason:"preparing_order",actorRole:"order_manager",at:version};
const management={detail,control:{nextStatus:"shipped",blocker:null},history:[event]};
assert.deepEqual(parseOrderManagement(management,id,manager),management);
const supportPayload={...management,control:{nextStatus:null,blocker:"read_only"}};
assert.deepEqual(parseOrderManagement(supportPayload,id,support),supportPayload);
assert.throws(()=>parseOrderManagement(management,id,support));
for(const bad of [{...management,control:{nextStatus:"delivered",blocker:null}},{...management,control:{nextStatus:"shipped",blocker:"payment_review"}},{...management,control:{nextStatus:null,blocker:"unvalidated"}},{...management,history:[{...event,actorId:id}]},{...management,history:[{...event,to:"delivered"}]},{...management,history:[{...event,reason:"customer_requested"}]},{...management,history:[{...event,at:"invalid"}]},{...management,history:Array(101).fill(event)}])assert.throws(()=>parseOrderManagement(bad,id,manager));

const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const strip=path=>stripTypeScriptTypes(read(path),{mode:"transform"}).replace(/^import .*;\s*$/gm,"").replace(/export async function/g,"async function");
let calls=[],rpcValue=management,rpcError=null;
const createAdminClient=async()=>({rpc:async(name,args)=>{calls.push([name,args]);return {data:rpcValue,error:rpcError};}});
const loader=new Function("createAdminClient","canReadOrders","isAdminOrderId","parseOrderManagement",strip("src/lib/admin/orders/order-management-server.ts")+"\nreturn loadOrderManagement;")(createAdminClient,canReadOrders,isAdminOrderId,parseOrderManagement);
assert.deepEqual(await loader(role("finance_manager",["dashboard.read","payments.manage"]),id),{status:"denied"});
assert.equal(calls.length,0);
assert.deepEqual(await loader(manager,id),{status:"ready",data:management});
assert.deepEqual(calls.at(-1),["admin_get_order_management",{p_order_id:id}]);
rpcValue=null;assert.deepEqual(await loader(manager,id),{status:"missing"});
rpcValue=management;rpcError={code:"42501"};assert.deepEqual(await loader(manager,id),{status:"denied"});
rpcError=null;assert.deepEqual(await loader(support,id),{status:"unavailable"});

let access={status:"allowed",access:manager};
const getAdminAccess=async()=>access;
const route=new Function("NextResponse","getAdminAccess","createAdminClient","isAdminOrderId","canManageOrders","parseStatusCommand","statusRpcArgs","statusFailure",
  strip("src/app/api/admin/orders/[orderId]/status/route.ts")+"\nreturn POST;")({json:(body,init)=>Response.json(body,init)},getAdminAccess,createAdminClient,isAdminOrderId,canManageOrders,parseStatusCommand,statusRpcArgs,statusFailure);
const request=(body=valid,origin="http://localhost:3001",type="application/json",extra={})=>new Request("http://localhost:3001/api/admin/orders/"+id+"/status",{method:"POST",headers:{origin,"content-type":type,...extra},body:JSON.stringify(body)});
const params={params:Promise.resolve({orderId:id})};
rpcValue=true;calls=[];
let response=await route(request(),params);
assert.equal(response.status,200);assert.equal(response.headers.get("cache-control"),"private, no-store");assert.deepEqual(await response.json(),{saved:true});
assert.deepEqual(calls,[["admin_change_order_status",statusRpcArgs(id,valid)]]);
assert.equal((await route(request(valid,"https://evil.invalid"),params)).status,403);
assert.equal((await route(request(valid,"http://localhost:3001","application/json",{"sec-fetch-site":"cross-site"}),params)).status,403);
access={status:"anonymous"};assert.equal((await route(request(),params)).status,401);
access={status:"allowed",access:support};assert.equal((await route(request(),params)).status,403);
access={status:"allowed",access:manager};
assert.equal((await route(request({...valid,orderId:id}),params)).status,400);
assert.equal((await route(request({...valid,reason:"x".repeat(2100)}),params)).status,400);
assert.equal((await route(request(valid,"http://localhost:3001","text/plain"),params)).status,400);
assert.equal((await route(request(),{params:Promise.resolve({orderId:"bad"})})).status,404);
assert.equal(calls.length,1);
for(const [code,want] of [["42501",403],["P0002",404],["40001",409],["55P03",409],["22023",409],["XX000",503]]){
  rpcError={code,message:"private database details"};response=await route(request(),params);
  assert.equal(response.status,want);assert.doesNotMatch(JSON.stringify(await response.json()),/private database details/);
}
rpcError=null;rpcValue=false;assert.equal((await route(request(),params)).status,503);

const component=read("src/components/admin/orders/admin-order-management.tsx"),page=read("src/app/admin/(workspace)/orders/[orderId]/page.tsx");
assert.match(component,/expectedUpdatedAt:order\.updatedAt/);
assert.match(component,/started\.current/);
assert.match(component,/Confirm cancellation/);
assert.match(component,/router\.refresh\(\)/);
assert.match(component,/Reload order/);
assert.doesNotMatch(component,/service.role|localStorage|sessionStorage/i);
assert.match(page,/loadOrderFulfilment/);
console.log("PASS: order status permission scope, forward transitions, microsecond compare-and-set, structured history, private POST, duplicate submission guard and safe error mapping.");
