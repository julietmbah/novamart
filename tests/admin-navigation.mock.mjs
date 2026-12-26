// Runs without dependencies on Node 22.15+ / 24+.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "./auth/access" && context.parentURL?.endsWith("/navigation.ts")) {
      return nextResolve("./auth/access.ts", context);
    }
    return nextResolve(specifier, context);
  },
});
const { adminSections, adminHref, canVisitSection, visibleAdminSections } = await import("../src/lib/admin/navigation.ts");
const { parseAdminAccess } = await import("../src/lib/admin/auth/access.ts");

const role = (name, permissions) => parseAdminAccess({ role: name, permissions });
const slugs = value => visibleAdminSections(value).map(item => item.slug);
assert.equal(new Set(adminSections.map(item => item.slug)).size, adminSections.length);
assert.deepEqual(adminSections.filter(item => item.phase === "8").map(item => item.slug), ["inventory"]);
assert.ok(adminSections.filter(item => !["", "products", "inventory", "orders", "shipping"].includes(item.slug)).every(item => item.phase === "future"));
assert.equal(adminHref(""), "/admin");
assert.equal(adminHref("orders"), "/admin/orders");
assert.equal(adminSections.find(item=>item.slug==="orders").phase, undefined);
assert.deepEqual(slugs(null), []);
assert.deepEqual(slugs(role("customer", ["dashboard.read"])), []);
assert.deepEqual(slugs(role("super_admin", ["*"])), adminSections.map(item => item.slug));
assert.deepEqual(slugs(role("analyst", ["dashboard.read", "reports.read"])), ["", "reports"]);
assert.deepEqual(slugs(role("product_manager", ["dashboard.read", "products.manage", "inventory.manage"])), ["", "products", "categories", "inventory"]);
assert.deepEqual(slugs(role("order_manager", ["dashboard.read", "orders.manage"])), ["", "orders", "shipping"]);
assert.deepEqual(slugs(role("customer_support", ["dashboard.read", "customers.read", "orders.read"])), ["", "orders", "customers", "shipping"]);
assert.deepEqual(slugs(role("finance_manager", ["dashboard.read", "payments.manage", "reports.read"])), ["", "payments", "reports"]);
assert.deepEqual(slugs(role("store_admin", ["dashboard.read", "products.manage", "orders.manage", "inventory.manage", "customers.read", "reports.read"])), ["", "products", "categories", "inventory", "orders", "customers", "shipping", "reports"]);
assert.deepEqual(slugs(role("analyst", ["*"])), []);
assert.deepEqual(slugs(role("analyst", ["reports.read"])), []);
assert.equal(canVisitSection(role("analyst", ["dashboard.read", "reports.read"]), adminSections.find(item => item.slug === "payments")), false);

const overview = readFileSync(new URL("../src/app/admin/(workspace)/page.tsx", import.meta.url), "utf8");
const modulePage = readFileSync(new URL("../src/app/admin/(workspace)/[section]/page.tsx", import.meta.url), "utf8");
assert.match(overview, /await getAdminAccess\(\)/);
assert.match(modulePage, /await getAdminAccess\(\)/);
assert.match(modulePage, /if \(!canVisitSection\(result\.access, section\)\) redirect\("\/admin\/access-denied"\)/);
console.log("PASS: seven administrator roles, denied customers, wildcard isolation, navigation, and server route guard presence.");
