import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  catalogueBrowseHref, cataloguePage, readCatalogueBrowse, DEFAULT_CATALOGUE_BROWSE,
} from "../src/lib/catalogue/browse-url.ts";

import { filterCatalogueProducts } from "../src/lib/catalogue/browse-products.ts";

const categories = [
  {id:"cat-fashion",slug:"fashion",name:"Fashion"},
  {id:"cat-home",slug:"home",name:"Home & Lifestyle"},
];
const subcategories = [
  {id:"sub-shoes",category_id:"cat-fashion",slug:"footwear",name:"Footwear"},
  {id:"sub-decor",category_id:"cat-home",slug:"decor",name:"Décor"},
];
const base = "https://novamart.example/products";
const read = href => readCatalogueBrowse(new URL(href, base).searchParams, categories, subcategories);
const update = (href, patch, focusResults = false) =>
  catalogueBrowseHref(new URL(href, base), patch, categories, subcategories, focusResults);
const products = Array.from({length:25},(_,i)=>i+1);

// Page selection, reload, share/open URL, navigation backwards/forwards.
const history = ["/products"];
history.push(update(history.at(-1),{page:2},true));
history.push(update(history.at(-1),{page:3},true));
assert.deepEqual(history, ["/products","/products?page=2#catalogue-results","/products?page=3#catalogue-results"]);
assert.deepEqual(history.map(href=>cataloguePage(products,read(href).page).current),[1,2,3]);
assert.deepEqual(cataloguePage(products,read(history[1]).page).shown,[11,12,13,14,15,16,17,18,19,20]);
assert.deepEqual(cataloguePage(products,read(history[2]).page).shown,[21,22,23,24,25]);
assert.equal(update(history[1],{page:1},true),"/products#catalogue-results");

// All current filters and sort survive page changes, reload and copied URLs.
const filtered = update("/products?campaign=spring#catalogue-categories",{
  search:"A & B",category:"cat-fashion",sub:"sub-shoes",sort:"price-low",stock:true,sale:true,
},true);
const filteredPage = update(filtered,{page:3},true);
assert.deepEqual(read(filteredPage), {
  search:"A & B",category:"cat-fashion",sub:"sub-shoes",sort:"price-low",stock:true,sale:true,page:3,
});
assert.equal(new URL(filteredPage,base).searchParams.get("campaign"),"spring");
assert.equal(new URL(filteredPage,base).hash,"#catalogue-results");
assert.equal(new URL(filteredPage,base).searchParams.get("category"),"fashion");
assert.equal(new URL(filteredPage,base).searchParams.get("sub"),"footwear");
for(const patch of [{search:"different"},{sort:"name"},{stock:false},{sale:false},{sub:""},{category:"cat-home"}]) {
  assert.equal(read(update(filteredPage,patch)).page,1);
}
assert.equal(read(update(filteredPage,{category:"cat-home"})).sub,"");
assert.deepEqual(read(update(filteredPage,DEFAULT_CATALOGUE_BROWSE)),DEFAULT_CATALOGUE_BROWSE);
assert.equal(read("/products?category=Home+%26+Lifestyle").category,"cat-home");
assert.equal(read("/products?category=cat-fashion&sub=footwear").sub,"sub-shoes");
assert.equal(read("/products?category=fashion&sub=decor").sub,"");

// Invalid URLs and changes in available stock/catalogue size remain safe.
for(const page of ["0","-1","1.5","NaN","Infinity","1e2","9999999999999999999999","2&page=3","abc",""]) {
  assert.equal(read("/products?page="+page).page,1);
}
assert.equal(read("/products?sort=unknown&stock=yes&sale=true").sort,"featured");
assert.equal(read("/products?sort=unknown&stock=yes&sale=true").stock,false);
assert.equal(read("/products?sort=unknown&stock=yes&sale=true").sale,false);
assert.equal(read("/products?q="+"x".repeat(500)).search.length,200);
assert.deepEqual(cataloguePage(products,999),{pages:3,current:3,shown:[21,22,23,24,25]});
assert.deepEqual(cataloguePage([],3),{pages:1,current:1,shown:[]});
assert.equal(cataloguePage(products.slice(0,12),3).current,2);
assert.equal(cataloguePage(products,3).current,3);
assert.equal(cataloguePage(products,-1).current,1);

// Product filtering and sorting are pure derivations, independent of manual React memoization.
const fixtureProducts = Object.freeze([
  {id:"a",name:"Alpha Sneakers",brand:"RunCo",category_id:"cat-fashion",subcategory_id:"sub-shoes",price:12000,compare_at_price:15000,stock_quantity:5,is_featured:false,is_new_arrival:false,created_at:"2026-12-12"},
  {id:"b",name:"Bravo Trainers",brand:"RunCo",category_id:"cat-fashion",subcategory_id:"sub-shoes",price:16000,compare_at_price:null,stock_quantity:0,is_featured:true,is_new_arrival:true,created_at:"2026-12-13"},
  {id:"c",name:"Charlie Lamp",brand:"HomeCo",category_id:"cat-home",subcategory_id:"sub-decor",price:8000,compare_at_price:9000,stock_quantity:2,is_featured:false,is_new_arrival:true,created_at:"2026-12-14",description:"Soft bedside lighting"},
].map(Object.freeze));
const fixtureSnapshot = JSON.stringify(fixtureProducts);
const ids = (patch={}, known=true) => filterCatalogueProducts(fixtureProducts,categories,subcategories,{...DEFAULT_CATALOGUE_BROWSE,...patch},known).map(p=>p.id);
assert.deepEqual(ids(),["b","a","c"]);
assert.deepEqual(ids({sort:"price-low"}),["c","a","b"]);
assert.deepEqual(ids({sort:"price-high"}),["b","a","c"]);
assert.deepEqual(ids({sort:"name"}),["a","b","c"]);
assert.deepEqual(ids({sort:"newest"}),["c","b","a"]);
assert.deepEqual(ids({category:"cat-fashion",sub:"sub-shoes"}),["b","a"]);
assert.deepEqual(ids({search:"RUNCO",stock:true,sale:true}),["a"]);
assert.deepEqual(ids({search:"  bedside "}),["c"]);
assert.deepEqual(ids({search:"Footwear"}),["b","a"]);
assert.deepEqual(ids({search:"Home & Lifestyle"}),["c"]);
assert.deepEqual(ids({stock:true},false),[]);
assert.deepEqual(ids({},false),["b","a","c"]);
assert.deepEqual(ids({sale:true}),["a","c"]);
assert.deepEqual(ids({search:"not found"}),[]);
assert.equal(JSON.stringify(fixtureProducts),fixtureSnapshot); // Source array and rows remain unchanged.
const manyProducts = Array.from({length:25},(_,i)=>({...fixtureProducts[0],id:String(i),price:100+i}));
const pageTwo = read("/products?category=fashion&sort=price-low&page=2");
assert.deepEqual(cataloguePage(filterCatalogueProducts(manyProducts,categories,subcategories,pageTwo,true),pageTwo.page).shown.map(p=>p.id),Array.from({length:10},(_,i)=>String(i+10)));

// Check the component uses the URL contract instead of a resetting page state.
const shop = readFileSync("src/components/catalogue/shop.tsx","utf8");
assert.match(shop,/useSearchParams\(\)/);
assert.match(shop,/readCatalogueBrowse\(params, categories, subcategories\)/);
assert.match(shop,/cataloguePage\(filtered, page\)/);
assert.match(shop,/const filtered = filterCatalogueProducts\(/);
assert.doesNotMatch(shop,/const filtered = useMemo/);
assert.match(shop,/window\.history\.pushState\(null, "", href\)/);
assert.match(shop,/updateBrowse\(\{page:current-1\},true\)/);
assert.match(shop,/updateBrowse\(\{page:i\+1\},true\)/);
assert.match(shop,/updateBrowse\(\{page:current\+1\},true\)/);
assert.doesNotMatch(shop,/\[page,\s*setPage\]/);
assert.match(readFileSync("src/app/products/page.tsx","utf8"),/<Suspense fallback=/);

const footer = readFileSync("src/components/catalogue/catalogue-footer.tsx","utf8");
assert.match(footer,/© 2026 NovaMart\. All rights reserved\./);
assert.match(footer,/Designed for a better everyday shopping experience\./);
const unwanted = new RegExp("port"+"folio","i");
function scan(dir) {
  for (const entry of readdirSync(dir,{withFileTypes:true})) {
    const path = dir+"/"+entry.name;
    if (entry.isDirectory()) scan(path);
    else if (/\.(tsx?|jsx?|mjs|css|md|json|sql|txt|svg)$/i.test(entry.name)) {
      assert.doesNotMatch(readFileSync(path,"utf8"),unwanted,path);
    }
  }
}
scan("src");
scan("supabase");
scan("tests");
assert.doesNotMatch(readFileSync("README.md","utf8"),unwanted);
console.log("PASS: URL-backed catalogue pages, refresh and history round trips, retained filters, reset rules, bounds, pure filtering and sorting, component integration and professional wording.");
