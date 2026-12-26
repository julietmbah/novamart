import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "../auth/access" && context.parentURL?.endsWith("/analytics.ts")) return nextResolve("../auth/access.ts", context);
    return nextResolve(specifier, context);
  },
});
const {
  parseAdminAnalytics, parseAnalyticsPeriod, analyticsScopes, formatAnalyticsMoney, groupTrend, relativeAmount,
} = await import("../src/lib/admin/analytics/analytics.ts");
const {parseAdminAccess} = await import("../src/lib/admin/auth/access.ts");
const permissions = {
  super_admin:["*"],store_admin:["dashboard.read","products.manage","orders.manage","inventory.manage","customers.read","reports.read"],
  product_manager:["dashboard.read","products.manage","inventory.manage"],order_manager:["dashboard.read","orders.manage"],
  finance_manager:["dashboard.read","payments.manage","reports.read"],customer_support:["dashboard.read","customers.read","orders.read"],
  analyst:["dashboard.read","reports.read"],
};
const roles=Object.fromEntries(Object.entries(permissions).map(([role,permissions])=>[role,parseAdminAccess({role,permissions})]));
const startDate="2026-12-12",endDate="2026-12-18",asOf="2026-12-18T11:00:00+00:00";
const points=Array.from({length:7},(_,i)=>({date:new Date(Date.parse(startDate+"T00:00:00Z")+i*86400000).toISOString().slice(0,10),amountKobo:i===6?"125050":"0"}));
const sample={
 days:7,startDate,endDate,asOf,timezone:"Africa/Lagos",currency:"NGN",paymentMode:"test",
 payments:{confirmedSalesKobo:"125050",confirmedOrders:1,reviewRequired:1,daily:points},
 orders:{total:3,paid:1,pendingPayment:1,confirmed:1,processing:0,shipped:0,delivered:0,cancelled:0,expired:1},
 customers:{total:2,newInPeriod:1},products:{active:2},
 inventory:{activeSkus:3,lowStock:1,outOfStock:1},
 recentOrders:[{reference:"NM-TEST",createdAt:asOf,status:"confirmed",paymentStatus:"paid",amountKobo:"125050"}],
 recentTransactions:[{reference:"NMTEST-EXAMPLE",orderReference:"NM-TEST",createdAt:asOf,status:"success",amountKobo:"125050"}],
 stockAlerts:[{name:"Test fixture",sku:"SKU-TEST",variant:true,available:1,threshold:5}],
};
function dataFor(access) {
 const data=structuredClone(sample);
 for(const [key,allowed] of Object.entries(analyticsScopes(access)))if(!allowed)data[key]=null;
 return data;
}
for (const [role,access] of Object.entries(roles)) {
 const payload=dataFor(access);
 assert.deepEqual(parseAdminAnalytics(payload,7,access),payload,role);
}
assert.deepEqual(Object.keys(analyticsScopes(roles.analyst)).filter(k=>analyticsScopes(roles.analyst)[k]),["payments","orders","customers","products","inventory"]);
assert.deepEqual(Object.keys(analyticsScopes(roles.product_manager)).filter(k=>analyticsScopes(roles.product_manager)[k]),["products","inventory","stockAlerts"]);
assert.throws(()=>parseAdminAnalytics(sample,7,roles.analyst),"Over-broad details rejected");
assert.throws(()=>parseAdminAnalytics(sample,7,{role:"analyst",permissions:[]}),"No dashboard permission rejected");
assert.equal(parseAnalyticsPeriod("7"),7);
assert.equal(parseAnalyticsPeriod("30"),30);
assert.equal(parseAnalyticsPeriod("90"),90);
for (const value of [undefined,["7","90"],"Infinity","0","8","7;drop table","-1"]) assert.equal(parseAnalyticsPeriod(value),30);
for(const mutation of [
 data=>data.paymentMode="live",
 data=>data.currency="USD",
 data=>data.payments.confirmedSalesKobo="125051",
 data=>data.payments.daily[6].date="2026-12-17",
 data=>data.orders.total=-1,
 data=>data.orders.paid=4,
 data=>data.customers.newInPeriod=3,
 data=>data.inventory.lowStock=4,
 data=>data.recentOrders[0].contactEmail="private@example.invalid",
 data=>data.recentTransactions[0].authorizationUrl="private",
 data=>data.stockAlerts[0].available=10,
 data=>data.payments.confirmedSalesKobo="1e9",
 data=>data.days=90,
 data=>data.asOf="not-a-time",
]){
 const payload=structuredClone(sample);mutation(payload);assert.throws(()=>parseAdminAnalytics(payload,7,roles.super_admin));
}
const empty=structuredClone(sample);
empty.payments={confirmedSalesKobo:"0",confirmedOrders:0,reviewRequired:0,daily:points.map(p=>({...p,amountKobo:"0"}))};
empty.orders={...Object.fromEntries(Object.keys(sample.orders).map(k=>[k,0]))};
empty.customers={total:0,newInPeriod:0};empty.products={active:0};empty.inventory={activeSkus:0,lowStock:0,outOfStock:0};empty.recentOrders=[];empty.recentTransactions=[];empty.stockAlerts=[];
assert.deepEqual(parseAdminAnalytics(empty,7,roles.super_admin),empty);
assert.equal(formatAnalyticsMoney("125050"),"₦1,250.50");
assert.equal(formatAnalyticsMoney("0"),"₦0.00");
assert.equal(formatAnalyticsMoney("900719925474099301"),"₦9,007,199,254,740,993.01");
assert.equal(relativeAmount("50","100"),5000);
assert.equal(relativeAmount("0","0"),0);
const long=Array.from({length:90},(_,i)=>({date:new Date(Date.UTC(2026,0,1+i)).toISOString().slice(0,10),amountKobo:"100"}));
assert.equal(groupTrend(long).length,13);
assert.equal(groupTrend(long).at(-1).amountKobo,"600");
assert.equal(groupTrend(long).reduce((n,g)=>n+BigInt(g.amountKobo),0n),9000n);

const sql=readFileSync(new URL("../supabase/migrations/20261218000100_admin_dashboard_analytics.sql",import.meta.url),"utf8");
assert.match(sql,/STABLE SECURITY DEFINER SET search_path = ''/);
assert.match(sql,/IF NOT public\.admin_has_permission\('dashboard\.read'\)/);
assert.match(sql,/p_days NOT IN \(7,30,90\)/);
assert.match(sql,/p\.environment = 'test'/);
assert.match(sql,/o\.inventory_finalized_at IS NOT NULL/);
assert.match(sql,/r\.status='held' AND r\.expires_at > v_now/);
assert.match(sql,/REVOKE ALL ON FUNCTION public\.admin_dashboard_analytics\(integer\) FROM PUBLIC, anon, authenticated, service_role/);
assert.match(sql,/GRANT EXECUTE ON FUNCTION public\.admin_dashboard_analytics\(integer\) TO authenticated/);
const server=readFileSync(new URL("../src/lib/admin/analytics/analytics-server.ts",import.meta.url),"utf8");
assert.match(server,/createClient\(\)/);
assert.match(server,/\.rpc\("admin_dashboard_analytics", \{p_days: days\}\)/);
console.log("PASS: seven role projections, denied/over-broad responses, range validation, safe exact money, zero-state, chart grouping and RPC guard presence.");
