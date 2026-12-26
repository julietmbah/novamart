// Guard the exact route mix-ups previously encountered during incremental installation.
// Existing checkout/admin route mocks exercise their behavior separately.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL('../src/app/api/' + path + '/route.ts', import.meta.url), 'utf8');
const checkout = read('checkout/orders');
const admin = read('admin/orders');
const detailStatus = read('admin/orders/[orderId]/status');
assert.match(checkout, /rpc\(['"]create_checkout_order['"]/);
assert.doesNotMatch(checkout, /parseOrderListQuery|Invalid order filters|admin_change_order_status|loadAdminOrders/);
assert.match(admin, /parseOrderListQuery/);
assert.match(admin, /loadAdminOrders/);
assert.doesNotMatch(admin, /create_checkout_order|admin_change_order_status|adminChangeOrderStatus/);
assert.notEqual(admin, detailStatus);
assert.notEqual(checkout, admin);
console.log('PASS checkout order creation, administrator order listing and order status remain separate routes.');
