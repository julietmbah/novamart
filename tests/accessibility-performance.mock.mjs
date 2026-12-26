import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const root = new URL("../", import.meta.url);
const read = name => readFileSync(new URL(name, root), "utf8");

// Guard the existing skip links, including the catalogue's loading fallback.
const targets = [
  "src/components/storefront/storefront.tsx", "src/components/catalogue/shop.tsx",
  "src/components/auth/auth-layout.tsx", "src/app/products/page.tsx",
  "src/app/products/[slug]/page.tsx", "src/app/cart/page.tsx",
  "src/app/checkout/page.tsx", "src/app/checkout/payment/page.tsx",
  "src/app/wishlist/page.tsx", "src/app/account/page.tsx",
  "src/app/account/orders/page.tsx", "src/app/account/payments/page.tsx",
];
for (const file of targets) {
  const mains = [...read(file).matchAll(/<main\b[^>]*id="main-content"[^>]*>/g)];
  assert.ok(mains.length, file);
  for (const [tag] of mains) assert.match(tag,/tabIndex=\{-1\}/,file);
}
const navbar = read("src/components/shared/navbar.tsx");
assert.match(navbar,/href="#main-content"/);
assert.match(navbar,/event.key === "Escape"\) \{ setMenu\(false\); menuButton.current\?\.focus\(\);/);
assert.match(navbar,/aria-expanded=\{menu\}/);
const shell=read("src/components/admin/layout/admin-shell.tsx");
assert.match(shell,/href="#admin-main"/);
assert.match(shell,/<main id="admin-main"[^>]+tabIndex=\{-1\}/);
assert.match(shell,/<summary>\s*<span className="nm-sr-only">Account menu<\/span>/);

const home=read("src/components/storefront/storefront.tsx");
const catalogue=read("src/components/catalogue/shop.tsx");
const image=read("src/components/catalogue/catalogue-image.tsx");
const gallery=read("src/components/catalogue/product-gallery.tsx");
const wishlist=read("src/components/wishlist/wishlist-content.tsx");
for(const source of [home,image]){
  assert.match(source,/loading=\{eager \? "eager" : "lazy"\}/);
  assert.match(source,/fetchPriority=\{eager \? "high" : "auto"\}/);
  assert.doesNotMatch(source,/\bpreload\b|\bpriority=\{/);
}
assert.match(home,/<ProductImage name=\{slide.photo\}[^>]*wide eager\//);
assert.doesNotMatch(home,/slides\.map\(\(item, i\) => <div/);
assert.match(catalogue,/eager=\{!featured && i===0\}/);
assert.match(gallery,/nmc-gallery-main.*?eager\//s);
assert.match(gallery,/sizes="90px"\//);
assert.match(wishlist,/eager=\{id===firstPhoto\}/);
assert.match(image,/isCatalogueImageSource\(src\)/);
assert.match(image,/aria-hidden=\{alt \? undefined : true\}/);
const motion=read("src/components/ui/use-reduced-motion.ts");
assert.match(motion,/prefers-reduced-motion: reduce/);
assert.match(motion,/addEventListener\("change", callback\)/);
assert.match(motion,/removeEventListener\("change", callback\)/);
assert.match(home,/!paused && !hovered && !focused && !reduced/);
assert.match(catalogue,/paused \|\| hovered \|\| focused \|\| reduced/);
assert.match(read("src/app/globals.css"),/@media \(prefers-reduced-motion: reduce\)/);
console.log("PASS - focus targets, navigation dismissal, primary/lazy images, allowlist, decorative fallback and reduced-motion contracts");

// Auth fields use one scoped, accessible focus treatment instead of
// combining the global focus outline with a nested password input ring.
const authLayout = read("src/components/auth/auth-layout.tsx");
const password = read("src/components/auth/password-input.tsx");
const authFields = read("src/components/auth/auth-fields.module.css");
assert.match(authLayout,/styles\.formContent/);
assert.match(password,/styles\.passwordField/);
assert.match(password,/styles\.passwordControl/);
assert.match(password,/styles\.visibilityButton/);
assert.doesNotMatch(password,/focus-within:ring/);
assert.match(authFields,/\.passwordField:focus-within\s*\{[^}]*outline:\s*2px solid var\(--primary\)/s);
assert.match(authFields,/\.passwordField \.passwordControl:focus-visible\s*\{[^}]*outline:\s*none/s);
assert.match(authFields,/outline-offset:\s*-2px/);
assert.match(authFields,/\.visibilityButton:focus-visible/);
assert.match(authFields,/@media \(forced-colors: active\)/);
assert.match(password,/autoComplete=\{autoComplete\}/);
assert.match(password,/type=\{visible \? "text" : "password"\}/);
console.log("PASS - shared auth fields use one visible, rounded focus indicator and preserve password visibility and autocomplete.");
