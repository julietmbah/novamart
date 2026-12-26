import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks,stripTypeScriptTypes } from "node:module";
registerHooks({resolve(specifier,context,nextResolve){
  if(["../auth/access","../analytics/analytics","./orders","./order-management","../orders/orders","../orders/order-management","./fulfilment"].includes(specifier)&&context.parentURL?.includes("/src/lib/admin/"))
    return nextResolve(specifier+".ts",context);
  return nextResolve(specifier,context);
}});
const {parseOrderFulfilment,parseShipmentCommand,parseFulfilmentList,parseFulfilmentQuery,defaultFulfilmentQuery,fulfilmentFailure,shipmentRpcArgs,fulfilmentRpcArgs,validDate,plusDays}=await import("../src/lib/admin/fulfilment/fulfilment.ts");
const {canReadOrders,isAdminOrderId}=await import("../src/lib/admin/orders/orders.ts");
const {canManageOrders}=await import("../src/lib/admin/orders/order-management.ts");
const id="a0000000-0000-4000-8000-000000000001",version="2026-12-23T09:00:00.123456+00:00",today="2026-12-23";
const manager={role:"order_manager",permissions:["dashboard.read","orders.manage"]},support={role:"customer_support",permissions:["dashboard.read","orders.read"]},analyst={role:"analyst",permissions:["dashboard.read","reports.read"]};
const fields={provider:"courier_demo",trackingReference:"NM-DEMO-001",estimatedDelivery:"2026-12-26"};
const command={provider:fields.provider,estimatedDelivery:fields.estimatedDelivery,expectedStatus:"processing",expectedUpdatedAt:version,expectedRevision:0};
assert.deepEqual(parseShipmentCommand(command),command);
assert.equal(shipmentRpcArgs(id,command).p_expected_updated_at,version);
assert.ok(!Object.hasOwn(shipmentRpcArgs(id,command),"p_tracking_reference"));
for(const bad of [null,[],{}, {...command,orderId:id},{...command,stock:1},{...command,expectedStatus:"delivered"},{...command,expectedRevision:-1},{...command,expectedRevision:0.2},{...command,expectedUpdatedAt:"infinity"},{...command,provider:"real"},{...command,trackingReference:"NM-TRK-4AD8327B9C04F15E82D6"},{...command,trackingReference:"<script>"},{...command,trackingReference:"a".repeat(41)},{...command,estimatedDelivery:"2026-02-30"}])assert.throws(()=>parseShipmentCommand(bad));
assert.equal(validDate("2028-02-29"),true);assert.equal(validDate("2026-02-29"),false);assert.equal(plusDays(today,90),"2027-03-23");
assert.deepEqual(parseFulfilmentQuery(defaultFulfilmentQuery),defaultFulfilmentQuery);
for(const bad of [{...defaultFulfilmentQuery,status:"pending_payment"},{...defaultFulfilmentQuery,tracking:"other"},{...defaultFulfilmentQuery,q:" a "},{...defaultFulfilmentQuery,q:"x".repeat(101)},{...defaultFulfilmentQuery,page:0},{...defaultFulfilmentQuery,size:100},{...defaultFulfilmentQuery,owner:id}])assert.throws(()=>parseFulfilmentQuery(bad));
const row={id,reference:"NM-FIXTURE",status:"processing",state:"Lagos",createdAt:version,...fields};
const listing={counts:{confirmed:0,processing:1,shipped:0,delivered:0},total:1,page:1,pages:1,pageSize:10,rows:[row]};
assert.deepEqual(parseFulfilmentList(listing,defaultFulfilmentQuery),listing);
assert.equal(parseFulfilmentList({...listing,rows:[{...row,provider:null,trackingReference:null,estimatedDelivery:null}]},defaultFulfilmentQuery).rows[0].provider,null);
for(const bad of [{...listing,rows:[{...row,phone:"private"}]},{...listing,rows:[{...row,provider:null}]},{...listing,pages:2},{...listing,total:2}])assert.throws(()=>parseFulfilmentList(bad,defaultFulfilmentQuery));
assert.throws(()=>parseFulfilmentList(listing,{...defaultFulfilmentQuery,tracking:"missing"}));
const detail={id,reference:"NM-FIXTURE",recipientName:"Test Customer",customerType:"guest",createdAt:version,status:"processing",paymentStatus:"paid",totalKobo:"11200",units:2,
  currency:"NGN",contactEmail:"test@example.invalid",phone:"08000000000",delivery:{address1:"Fixture address",address2:null,city:"Ikeja",state:"Lagos",postalCode:null,countryCode:"NG",shippingMethod:"Test delivery"},
  updatedAt:version,paidAt:version,subtotalKobo:"10200",shippingKobo:"1000",lineCount:1,items:[{id:"a0000000-0000-4000-8000-000000000002",name:"Saved item",sku:"NM-FIXTURE",options:{},quantity:2,unitPriceKobo:"5100",lineTotalKobo:"10200"}],
  snapshotMatchesSubtotal:true,payment:{attemptCount:1,mode:"test"},inventory:{managed:true,finalizedAt:version,heldUnits:0}};
const management={detail,control:{nextStatus:"shipped",blocker:null},history:[]};
const result={management,shipment:{...fields,revision:1,updatedAt:version},history:[{...fields,revision:1,actorRole:"order_manager",at:version}],canEdit:true,today};
assert.deepEqual(parseOrderFulfilment(result,id,manager),result);
const autoFields={...fields,trackingReference:"NM-TRK-4AD8327B9C04F15E82D6"};
assert.equal(parseOrderFulfilment({...result,shipment:{...result.shipment,...autoFields},history:[{...result.history[0],...autoFields}]},id,manager).shipment.trackingReference,autoFields.trackingReference);
const readOnly={...result,management:{...management,control:{nextStatus:null,blocker:"read_only"}},canEdit:false};
assert.deepEqual(parseOrderFulfilment(readOnly,id,support),readOnly);
for(const bad of [{...result,canEdit:false},{...result,shipment:null},{...result,history:[]},{...result,history:[{...result.history[0],actorId:id}]},{...result,history:[{...result.history[0],revision:2}]}])assert.throws(()=>parseOrderFulfilment(bad,id,manager));
assert.throws(()=>parseOrderFulfilment(result,id,support));
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const strip=path=>stripTypeScriptTypes(read(path),{mode:"transform"}).replace(/^import .*;\s*$/gm,"").replace(/export (async function|const)/g,"$1");
let calls=[],rpcValue=result,rpcError=null;
const createAdminClient=async()=>({rpc:async(name,args)=>{calls.push([name,args]);return {data:rpcValue,error:rpcError};}});
const loaders=new Function("createAdminClient","canReadOrders","isAdminOrderId","fulfilmentRpcArgs","parseFulfilmentList","parseOrderFulfilment",
 strip("src/lib/admin/fulfilment/fulfilment-server.ts")+"\nreturn {loadOrderFulfilment,loadFulfilmentList};")(createAdminClient,canReadOrders,isAdminOrderId,fulfilmentRpcArgs,parseFulfilmentList,parseOrderFulfilment);
assert.equal((await loaders.loadOrderFulfilment(analyst,id)).status,"denied");assert.equal(calls.length,0);
assert.deepEqual(await loaders.loadOrderFulfilment(manager,id),{status:"ready",data:result});
assert.deepEqual(calls.at(-1),["admin_get_order_fulfilment",{p_order_id:id}]);
rpcValue=listing;assert.equal((await loaders.loadFulfilmentList(support,defaultFulfilmentQuery)).status,"ready");
assert.deepEqual(calls.at(-1),["admin_list_order_fulfilment",fulfilmentRpcArgs(defaultFulfilmentQuery)]);
const {fulfilmentReply,validFulfilmentOrigin,readFulfilmentBody}=new Function("NextResponse",strip("src/lib/admin/fulfilment/fulfilment-http.ts")+"\nreturn {fulfilmentReply,validFulfilmentOrigin,readFulfilmentBody};")({json:(body,init)=>Response.json(body,init)});
let access={status:"allowed",access:manager};
const getAdminAccess=async()=>access;
const save=new Function("getAdminAccess","createAdminClient","isAdminOrderId","canManageOrders","fulfilmentFailure","parseShipmentCommand","shipmentRpcArgs","reply","validFulfilmentOrigin","readFulfilmentBody",strip("src/app/api/admin/orders/[orderId]/fulfilment/route.ts")+"\nreturn POST;")
(getAdminAccess,createAdminClient,isAdminOrderId,canManageOrders,fulfilmentFailure,parseShipmentCommand,shipmentRpcArgs,fulfilmentReply,validFulfilmentOrigin,readFulfilmentBody);
const listRoute=new Function("getAdminAccess","canReadOrders","parseFulfilmentQuery","loadFulfilmentList","reply","validFulfilmentOrigin","readFulfilmentBody",strip("src/app/api/admin/shipping/route.ts")+"\nreturn POST;")
(getAdminAccess,canReadOrders,parseFulfilmentQuery,loaders.loadFulfilmentList,fulfilmentReply,validFulfilmentOrigin,readFulfilmentBody);
const params={params:Promise.resolve({orderId:id})},request=(body=command,origin="http://localhost:3001",type="application/json")=>new Request("http://localhost:3001/api/admin/orders/"+id+"/fulfilment",{method:"POST",headers:{origin,"content-type":type},body:JSON.stringify(body)});
rpcValue=true;calls=[];
let response=await save(request(),params);assert.equal(response.status,200);assert.deepEqual(await response.json(),{saved:true});assert.equal(response.headers.get("cache-control"),"private, no-store");
assert.deepEqual(calls,[["admin_save_order_fulfilment",shipmentRpcArgs(id,command)]]);
assert.equal((await save(request(command,"https://evil.invalid"),params)).status,403);
access={status:"anonymous"};assert.equal((await save(request(),params)).status,401);
access={status:"allowed",access:support};assert.equal((await save(request(),params)).status,403);
access={status:"allowed",access:manager};assert.equal((await save(request({...command,stock:5}),params)).status,400);
assert.equal((await save(request({...command,trackingReference:"NM-TRK-4AD8327B9C04F15E82D6"}),params)).status,400);
assert.equal((await save(request({...command,trackingReference:"X".repeat(5000)}),params)).status,400);
assert.equal((await save(request(command,"http://localhost:3001","text/plain"),params)).status,400);
assert.equal(calls.length,1);
for(const [code,status] of [["42501",403],["23505",409],["40001",409],["22023",409],["P0002",404],["XX000",503]]){
 rpcError={code,message:"private error"};response=await save(request(),params);assert.equal(response.status,status);assert.doesNotMatch(JSON.stringify(await response.json()),/private error/);
}
rpcError=null;rpcValue=listing;access={status:"allowed",access:support};
response=await listRoute(request(defaultFulfilmentQuery));assert.equal(response.status,200);assert.deepEqual(parseFulfilmentList(await response.json(),defaultFulfilmentQuery),listing);assert.equal((await listRoute(request({...defaultFulfilmentQuery,owner:id}))).status,400);
access={status:"allowed",access:analyst};assert.equal((await listRoute(request(defaultFulfilmentQuery))).status,403);
const page=read("src/app/admin/(workspace)/shipping/page.tsx"),panel=read("src/components/admin/fulfilment/admin-fulfilment-panel.tsx"),queue=read("src/components/admin/fulfilment/admin-fulfilment-list.tsx");
assert.match(page,/getAdminAccess\(\)/);assert.match(page,/canReadOrders\(result.access\)/);
assert.match(panel,/expectedRevision:shipment\?\.revision\?\?0/);assert.match(panel,/started\.current/);assert.match(panel,/router\.refresh/);assert.match(panel,/Generated automatically on confirmation/);assert.doesNotMatch(panel,/setTracking|trackingReference:|trackingPattern/);
assert.match(queue,/controller\.current\?\.abort/);assert.doesNotMatch(queue,/Apply filters|localStorage|sessionStorage/);
console.log("PASS: fulfilment RBAC, automatic tracking input rejection, legacy/generated read projection, strict filters, private POST, stale rejection, ISO dates and content refresh.");
