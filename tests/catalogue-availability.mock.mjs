// Pure availability and mocked polling contracts; browser and real Supabase require local integration tests.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function load(path,requires={}) {
 const exports={};const result=ts.transpileModule(fs.readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
 vm.runInNewContext(result.outputText,{exports,require:id=>{if(!(id in requires))throw Error(`Unexpected module ${id}`);return requires[id];},Set,Map,Number,Array,Error,AbortController,AbortSignal,console,window:win,document:doc,fetch:(...args)=>request(...args)});return exports;
}
const win=new EventTarget(),doc=new EventTarget();doc.visibilityState='visible';let interval,cleared=false;
win.setInterval=(fn,ms)=>{assert.equal(ms,15000);interval=fn;return 1;};win.clearInterval=()=>{cleared=true;};
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',v1='33333333-3333-4333-8333-333333333333',v2='44444444-4444-4444-8444-444444444444';
const base={id:a,has_variants:false,stock_quantity:30,variants:[],name:'Red Lipstick'};
const variant={id:b,has_variants:true,stock_quantity:10,variants:[{id:v1,stock_quantity:6},{id:v2,stock_quantity:4}]};
const row=(product_id,variant_id,available)=>({product_id,variant_id,available});
let request=async()=>{throw Error('not initialized');};
const f=load('src/lib/catalogue/availability.ts');
function test(name,fn){fn();console.log('PASS '+name);}
test('normal, low and empty stock wording',()=>{assert.equal(f.stockLabel(29),'29 pieces available in stock');assert.equal(f.stockLabel(5),'Only 5 left in stock');assert.equal(f.stockLabel(1),'Only 1 left in stock');assert.equal(f.stockLabel(0),'Out of stock');});
test('unknown stock not presented as sold out',()=>{assert.match(f.stockLabel(0,false),/temporarily unavailable/);assert.doesNotMatch(f.stockClass(0,false),/stock-out/);});
test('available count replaces physical stock without mutating catalogue',()=>{assert.equal(f.applyAvailableStock([base],[row(a,null,29)])[0].stock_quantity,29);assert.equal(base.stock_quantity,30);});
test('reservation expiry and restock can increase availability',()=>{const held=f.applyAvailableStock([base],[row(a,null,29)]);assert.equal(f.applyAvailableStock(held,[row(a,null,31)])[0].stock_quantity,31);});
test('variant quantities remain independent and aggregate correctly',()=>{const [p]=f.applyAvailableStock([variant],[row(b,v1,2),row(b,v2,4)]);assert.equal(p.stock_quantity,6);assert.equal(p.variants[0].stock_quantity,2);assert.equal(p.variants[1].stock_quantity,4);});
test('missing or deactivated product and variant availability is zero',()=>{assert.equal(f.applyAvailableStock([base],[])[0].stock_quantity,0);assert.equal(f.applyAvailableStock([variant],[row(b,v2,1)])[0].variants[0].stock_quantity,0);});
test('reject malformed, unexpected and duplicate stock rows',()=>{for(const rows of [[row(a,null,-1)],[row(a,null,1.5)],[row(a,null,'2')],[row(b,null,1)],[row(a,'bad',1)],[row(a,null,1),row(a,null,2)],null])assert.throws(()=>f.parseStockRows(rows,[a]));assert.equal(f.parseStockRows([row(a,null,29)],[a])[0].available,29);});
test('batch size capped at 50 and product IDs deduplicated',()=>{const ids=Array.from({length:101},(_,i)=>String(i));assert.equal(JSON.stringify(f.stockBatches([...ids,'0']).map(x=>x.length)),JSON.stringify([50,50,1]));});
test('quantity limit includes existing cart and maximum 99',()=>{assert.equal(f.additionalCartQuantity(29,1),28);assert.equal(f.additionalCartQuantity(2,3),0);assert.equal(f.additionalCartQuantity(150,1),98);assert.equal(f.additionalCartQuantity(29,1,false),0);});
// A small hook harness to exercise network polling without installing a browser.
let snapshot=null,cleanup,hasEffect=false,calls=0,fail=false,available=29;
request=async(url,options)=>{calls++;assert.equal(url,'/api/catalogue/availability');assert.equal(options.cache,'no-store');assert.deepEqual(JSON.parse(options.body),{productIds:[a]});return {ok:!fail,json:async()=>({rows:[row(a,null,available)]})};};
const react={useState:()=>[snapshot,next=>{snapshot=next;}],useMemo:fn=>fn(),useEffect:fn=>{if(!hasEffect){hasEffect=true;cleanup=fn();}}};
const hook=load('src/lib/catalogue/use-availability.ts',{'react':react,'./availability':f});
const render=()=>hook.useAvailableProducts([base]);const wait=()=>new Promise(r=>setImmediate(r));
assert.equal(render().products[0].stock_quantity,30);await wait();assert.equal(render().products[0].stock_quantity,29);console.log('PASS initial fetch replaces initial stock');
available=28;interval();await wait();assert.equal(render().products[0].stock_quantity,28);console.log('PASS polling refreshes stock without reload');
doc.visibilityState='hidden';const before=calls;interval();await wait();assert.equal(calls,before);doc.visibilityState='visible';available=30;doc.dispatchEvent(new Event('visibilitychange'));await wait();assert.equal(render().products[0].stock_quantity,30);console.log('PASS hidden tab pauses and visible tab refreshes');
fail=true;win.dispatchEvent(new Event('focus'));await wait();assert.equal(render().known,false);fail=false;win.dispatchEvent(new Event('online'));await wait();assert.equal(render().known,true);console.log('PASS request failure fails closed and recovers');
cleanup();assert.equal(cleared,true);const ended=calls;win.dispatchEvent(new Event('focus'));interval();await wait();assert.equal(calls,ended);console.log('PASS unmount removes polling and listeners');
