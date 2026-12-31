import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readCatalogueBrowse } from '../src/lib/catalogue/browse-url.ts';
const source=readFileSync(new URL('../src/components/storefront/storefront.tsx',import.meta.url),'utf8');
const shop=readFileSync(new URL('../src/components/catalogue/shop.tsx',import.meta.url),'utf8');
const preview=source.slice(source.indexOf('{selected && <Dialog title={selected.name}'));
assert.ok(preview.startsWith('{selected && <Dialog'));
assert.doesNotMatch(preview,/Ordering and checkout are not available yet/);
assert.match(preview,/Explore similar products, add your favourites to your cart and check out in test mode/);
assert.match(preview,/<Link className="nm-button nm-primary" href=\{`\/products\?category=\$\{encodeURIComponent\(selected.category\)\}#catalogue-results`\}/);
assert.match(preview,/Shop similar products/);
assert.match(preview,/onClose=\{\(\) => setSelected\(null\)\}/);
assert.match(shop,/id="catalogue-results"/);
assert.match(shop,/AddToCart/);
const categories=['Electronics','Fashion','Beauty','Home & Lifestyle'].map((name,i)=>({id:String(i),slug:name.toLowerCase().replace(/[^a-z]+/g,'-'),name}));
for(const category of categories){
  const href=`https://novamart.example.invalid/products?category=${encodeURIComponent(category.name)}#catalogue-results`;
  const url=new URL(href);
  assert.equal(url.pathname,'/products');
  assert.equal(url.hash,'#catalogue-results');
  assert.equal(readCatalogueBrowse(url.searchParams,categories,[]).category,category.id);
}
console.log('PASS: all homepage previews use friendly test-checkout copy and link to the actual category catalogue; modal close and catalogue cart entry preserved.');
