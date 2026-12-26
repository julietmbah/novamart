// Pure customer tracking model: no real customer, network or payment data.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseCustomerTracking,trackingSteps,hasDeliveryProgress,deliveryDate,trackingMessages} from '../src/lib/checkout/orders/order-tracking.ts';

const placed='2026-12-22T09:30:00+00:00',paid='2026-12-22T09:32:00+00:00';
const processing='2026-12-23T10:00:00.123456+00:00',shipped='2026-12-23T11:00:00+00:00',delivered='2026-12-24T11:00:00+00:00';
const shipment={provider:'courier_demo',trackingReference:'NM-TRK-4AD8327B9C04F15E82D6',estimatedDelivery:'2026-12-27'};
const empty={processingAt:null,shippedAt:null,deliveredAt:null,cancelledAt:null};
const tracking={shipment,events:{...empty,processingAt:processing,shippedAt:shipped,deliveredAt:delivered}};
assert.deepEqual(parseCustomerTracking(tracking,'delivered',true),tracking);
assert.ok(parseCustomerTracking({shipment:{...shipment,trackingReference:'NM-DEMO-83001'},events:empty},'delivered',true));
assert.ok(parseCustomerTracking({shipment:null,events:empty},'confirmed',true));
assert.equal(parseCustomerTracking(undefined,'confirmed',true),null);
assert.equal(parseCustomerTracking({...tracking,actorId:'secret'},'delivered',true),null);
assert.equal(parseCustomerTracking({...tracking,events:{...tracking.events,reason:'internal'}},'delivered',true),null);
assert.equal(parseCustomerTracking({...tracking,shipment:{...shipment,updatedAt:placed}},'delivered',true),null);
for(const change of [{provider:'real_carrier'},{trackingReference:'<script>'},{trackingReference:'a'.repeat(41)},{estimatedDelivery:'2026-02-30'}]){
  assert.equal(parseCustomerTracking({...tracking,shipment:{...shipment,...change}},'delivered',true),null);
}
assert.equal(parseCustomerTracking(tracking,'delivered',false),null);
assert.equal(parseCustomerTracking(tracking,'shipped',true),null); // future delivered date cannot sneak in
assert.equal(parseCustomerTracking({...tracking,events:{...tracking.events,shippedAt:'not a date'}},'delivered',true),null);
assert.equal(parseCustomerTracking({...tracking,events:{...tracking.events,shippedAt:placed}},'delivered',true),null); // out of order
for(const status of ['unpaid','cancelled','expired','review_required','refunded','partially_refunded']){
  assert.equal(hasDeliveryProgress(status),false);
  assert.equal(parseCustomerTracking({shipment,events:empty},status,true),null);
  const steps=trackingSteps(status,placed,null,{shipment:null,events:empty});
  assert.deepEqual(steps.map(s=>s.id),['placed',status]);
  assert.ok(!steps.some(s=>s.id==='shipped'||s.id==='delivered'));
  assert.ok(trackingMessages[status].length);
}
const cancelled=parseCustomerTracking({shipment:null,events:{...empty,cancelledAt:processing}},'cancelled',false);
assert.equal(trackingSteps('cancelled',placed,null,cancelled).at(-1).at,processing);
assert.deepEqual(trackingSteps('confirmed',placed,paid,{shipment,events:empty}).map(s=>s.state),['done','current','next','next','next']);
const progress=trackingSteps('shipped',placed,paid,{shipment,events:{...empty,processingAt:processing,shippedAt:shipped}});
assert.equal(progress[2].at,processing);
assert.equal(progress[3].at,shipped);
assert.deepEqual(progress.map(s=>s.state),['done','done','done','current','next']);
assert.ok(trackingSteps('delivered',placed,paid,tracking).every(s=>s.state==='done'));
const legacy=trackingSteps('delivered',placed,paid,{shipment,events:empty});
assert.ok(legacy.slice(2).every(s=>s.at===null)); // not invented
assert.equal(deliveryDate('2026-12-27'),new Intl.DateTimeFormat('en-NG',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date('2026-12-27T00:00:00Z')));
console.log('PASS delivery stages, current vs upcoming, actual timestamps, missing legacy dates, non-delivery outcomes, safe projection and estimates');

const code=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const ui=code('../src/components/account/orders/customer-orders.tsx'),panel=code('../src/components/account/orders/customer-order-tracking.tsx');
assert.match(ui,/CustomerOrderTracking order=\{order\}/);
assert.match(ui,/waitingForSearch/);assert.match(ui,/setTimeout\(/);assert.doesNotMatch(ui,/>Search<\/button>/);
assert.match(ui,/Track order/);assert.match(ui,/Refresh updates/);assert.match(ui,/body\?\.userId!==userId/);
assert.match(ui,/Check your connection and try again/);
assert.match(panel,/aria-current/);assert.match(panel,/role="status"/);assert.match(panel,/Tracking reference copied/);
assert.match(panel,/Date not recorded/);assert.match(panel,/demonstration only/);
assert.doesNotMatch(panel,/Delivery tracking is not available for test orders/);
console.log('PASS order history integration, automatic search, account-scoped fetch, accessible tracking and plain-language feedback');

const actions=code('../src/components/admin/orders/admin-order-actions.tsx');
const orderActions=code('../src/components/admin/orders/admin-order-management.tsx');
const shipmentActions=code('../src/components/admin/fulfilment/admin-fulfilment-panel.tsx');
assert.match(actions,/useState/);assert.match(actions,/role="status"/);assert.match(actions,/onSaved=/);
assert.match(orderActions,/onSaved\(next==="cancelled"\?"Order cancelled successfully.":"Order status updated successfully."\)/);
assert.match(shipmentActions,/onSaved\("Delivery details saved successfully."\)/);
assert.doesNotMatch(orderActions,/stock-finalized|unfinalized|audit history/i);
assert.doesNotMatch(shipmentActions,/stock-finalized|check eligibility|allocate a tracking reference/i);
console.log('PASS simple admin success/error wording and persistent acknowledgement after refresh');
