import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
function compiled(path){return ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;}
const url=code=>`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`;
const deliveryUrl=url(compiled('../src/lib/checkout/shipping/delivery.ts'));
const {blankDelivery}=await import(deliveryUrl);
const {initialDetails,addressDetails,addressError}=await import(url(compiled('../src/lib/checkout/shipping/addresses.ts').replace("'./delivery'",JSON.stringify(deliveryUrl))));
const address={id:'address1',label:'Home',recipient_name:'Customer A',phone:'08012345678',address_line1:'1 Test Street',address_line2:null,city:'Ikeja',state:'Lagos',postal_code:null,is_default:true};
const a={userId:'a',email:'a@example.com',name:'Profile A',phone:'08012345678',addresses:[address]};
const b={userId:'b',email:'b@example.com',name:'Profile B',phone:'08099999999',addresses:[]};
const draft={userId:'a',details:{...addressDetails(address,a.email),address1:'Another Street'}};
const cases=[['guest starts blank even if a handoff exists',()=>assert.deepEqual(initialDetails(null,draft),blankDelivery)],['default address loads',()=>assert.deepEqual(initialDetails(a,null),addressDetails(address,a.email))],['profile prefill without addresses',()=>assert.deepEqual(initialDetails(b,null),{...blankDelivery,email:b.email,name:b.name,phone:"+2348099999999"})],['same account and email retains checkout draft',()=>assert.deepEqual(initialDetails(a,draft),draft.details)],['different account cannot receive guest draft',()=>assert.equal(initialDetails(b,draft).address1,'')],['different email cannot receive draft',()=>assert.equal(initialDetails(a,{...draft,details:{...draft.details,email:'other@example.com'}}).address1,address.address_line1)],['valid address',()=>assert.equal(addressError('Home',draft.details),null)],['missing label rejected',()=>assert.ok(addressError('',draft.details))],['invalid state rejected',()=>assert.ok(addressError('Home',{...draft.details,state:'London'}))],['invalid phone rejected',()=>assert.ok(addressError('Home',{...draft.details,phone:'1'}))]];
for(const [name,fn] of cases){fn();console.log('PASS '+name);}
