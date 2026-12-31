import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { NIGERIAN_PHONE_PREFIX, blankDelivery, nigerianNationalDigits, normalizeNigerianDeliveryPhone, validNigerianDeliveryPhone, deliveryError, eligibleShipping, loadDeliveryOptions } from '../src/lib/checkout/shipping/delivery.ts';

assert.equal(NIGERIAN_PHONE_PREFIX, '+234');
for (const form of ['8012345678', '08012345678', '+2348012345678', '2348012345678', '002348012345678', '+234 (0) 801-234-5678']) {
  assert.equal(nigerianNationalDigits(form), '8012345678', form);
  assert.equal(normalizeNigerianDeliveryPhone(form), '+2348012345678', form);
  assert.equal(validNigerianDeliveryPhone(form), true, form);
}
for (const form of ['', '0', '+234', '0801', '123456789', '+23480123456789', '+440123456789', 'abcdefghij', '008012345678', '+234+8012345678', '8012345678 ext 12']) {
  assert.equal(validNigerianDeliveryPhone(form), false, form);
}
assert.equal(normalizeNigerianDeliveryPhone(''), '');
assert.equal(normalizeNigerianDeliveryPhone('+234'), '');
assert.equal(normalizeNigerianDeliveryPhone('+441234567890'), '');
assert.equal(normalizeNigerianDeliveryPhone('8'), '+2348');
assert.equal(nigerianNationalDigits('080'), '80');
assert.equal(nigerianNationalDigits('801234567890'), null);
assert.equal(nigerianNationalDigits('+2348012345678'), '8012345678');
const fixture = {...blankDelivery, email:'test@example.invalid', name:'Test customer', address1:'Test street', city:'Ikeja', state:'Lagos'};
assert.equal(deliveryError({...fixture, phone:'+2348012345678'}), null);
assert.equal(deliveryError({...fixture, phone:'08012345678'}), null); // older supported domestic format
assert.match(deliveryError({...fixture, phone:'+2348012345'}), /10 digits/);
assert.match(deliveryError({...fixture, phone:'+441234567890'}), /Nigerian phone number/);
console.log('PASS: Nigerian prefix, typing, local and international paste, legacy domestic input, invalid and incomplete numbers.');

// Use Node's built-in TypeScript stripper so the isolated regression runs without npm packages.
const src = path => readFileSync(new URL('../'+path, import.meta.url),'utf8');
const dataUrl = code => 'data:text/javascript;base64,'+Buffer.from(code).toString('base64');
const deliveryUrl = dataUrl(stripTypeScriptTypes(src('src/lib/checkout/shipping/delivery.ts')));
const addressesCode = stripTypeScriptTypes(src('src/lib/checkout/shipping/addresses.ts')).replace(/['"]\.\/delivery['"]/, JSON.stringify(deliveryUrl));
const {initialDetails,addressDetails,addressError} = await import(dataUrl(addressesCode));
const saved = {id:'address',label:'Home',recipient_name:'Test customer',phone:'08012345678',address_line1:'Test street',address_line2:null,city:'Ikeja',state:'Lagos',postal_code:null,is_default:true};
const customer = {userId:'customer',email:fixture.email,name:fixture.name,phone:'08012345678',addresses:[saved]};
assert.equal(addressDetails(saved, customer.email).phone, '+2348012345678');
assert.equal(initialDetails(customer, null).phone, '+2348012345678');
assert.equal(initialDetails({...customer,addresses:[]},null).phone,'+2348012345678');
assert.equal(initialDetails(customer,{userId:customer.userId,details:{...fixture,phone:'08012345678'}}).phone,'+2348012345678');
assert.equal(initialDetails(null,null).phone,'');
assert.equal(addressDetails({...saved,phone:'+441234567890'},customer.email).phone,'');
assert.equal(addressError('Home', addressDetails(saved,customer.email)), null);
console.log('PASS: saved address, profile prefill, guest handoff, invalid legacy value and guest state.');

const rate=(id,state,fee)=>({id,code:id,name:id,description:null,fee_kobo:fee,currency:'NGN',destination_state:state,min_delivery_days:1,max_delivery_days:3});
const lagos=rate('standard-lagos','Lagos',150000), express=rate('express-lagos','Lagos',250000), oyo=rate('standard-oyo','Oyo',200000), national=rate('national',null,150000);
assert.deepEqual(eligibleShipping([lagos,express,oyo],'Lagos'),[lagos,express]);
assert.deepEqual(eligibleShipping([lagos,express,oyo],'Oyo'),[oyo]);
assert.deepEqual(eligibleShipping([lagos,express,oyo,national],'Oyo'),[oyo,national]);
assert.deepEqual(eligibleShipping([national],'Unknown'),[]);
const originalFetch=globalThis.fetch;
try {
  globalThis.fetch=async()=>Response.json({methods:[lagos,express,oyo]});
  assert.deepEqual(await loadDeliveryOptions('Oyo'),[oyo]);
} finally { globalThis.fetch=originalFetch; }
console.log('PASS: preserve destination-specific delivery pricing and eligible nationwide options.');

const ui=src('src/components/checkout/delivery-phone-field.tsx');
assert.match(ui, /className="nmco-phone-prefix"[^>]*>\{NIGERIAN_PHONE_PREFIX\}/);
assert.equal((ui.match(/<input\b/g)||[]).length,1);
assert.match(ui,/inputMode="numeric"/);
assert.match(ui,/autoComplete="tel-national"/);
assert.match(ui,/pattern="\[1-9\]\[0-9\]\{9\}"/);
assert.match(ui,/onChange\(digits \? NIGERIAN_PHONE_PREFIX \+ digits : ""\)/);
assert.match(src('src/components/checkout/checkout-content.tsx'), /<DeliveryPhoneField id="nmco-phone"/);
assert.match(src('src/components/checkout/checkout-content.tsx'), /<legend>Delivery options for \{details.state\}<\/legend>/);
assert.match(src('src/components/checkout/address-manager.tsx'), /<DeliveryPhoneField id="nmaddr-phone"/);
const css=src('src/app/globals.css');
assert.match(css,/\.nmco-phone\{display:flex;align-items:stretch;min-width:0;width:100%/);
assert.match(css,/\.nmco-field \.nmco-phone input\{[^}]*min-width:0[^}]*border:0/);
assert.match(css,/\.nmco-phone:focus-within\{/);
console.log('PASS: checkout and address editor share a fixed non-editable prefix, one editable input and responsive focus styling.');
