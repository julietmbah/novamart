// Real Supabase SSR SDK using an entirely in-memory transport and cookie jar.
// All HTTP requests are intercepted; no credentials or network access are used.
import assert from 'node:assert/strict';
import { createServerClient } from '@supabase/ssr';
import { sessionCookieOptions } from '../src/lib/supabase/session-context.ts';
const identities={
  staff:{id:'11111111-1111-4111-8111-111111111111',email:'staff@example.invalid'},
  customer:{id:'22222222-2222-4222-8222-222222222222',email:'customer@example.invalid'}
};
const user=key=>({...identities[key],aud:'authenticated',role:'authenticated',email_confirmed_at:'2026-01-01T00:00:00Z',created_at:'2026-01-01T00:00:00Z',app_metadata:{provider:'email'},user_metadata:{}});
const b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const session=key=>{const now=Math.floor(Date.now()/1000);return {access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:identities[key].id,aud:'authenticated',role:'authenticated',exp:now+3600,iat:now})+'.ZmFrZQ',refresh_token:'local-refresh-'+key,expires_in:3600,expires_at:now+3600,token_type:'bearer',user:user(key)};};
const cookies=new Map();
const mockFetch=async(input,init)=>{
 const req=new Request(input,init),url=new URL(req.url);
 assert.equal(url.hostname,'local-fixture.invalid');
 const match=Object.keys(identities).find(key=>{try{return JSON.parse(Buffer.from(req.headers.get('authorization').split('.')[1],'base64url')).sub===identities[key].id}catch{return false}});
 if(url.pathname==='/auth/v1/token'){const body=await req.json();const key=Object.keys(identities).find(k=>identities[k].email===body.email);return Response.json(session(key));}
 if(url.pathname==='/auth/v1/user')return match?Response.json(user(match)):Response.json({message:'Unauthenticated'},{status:401});
 if(url.pathname==='/auth/v1/logout')return new Response(null,{status:204});
 throw new Error('Unexpected mock endpoint '+url.pathname);
};
const client=context=>createServerClient('https://local-fixture.invalid','local-fake-key',{
 cookieOptions:sessionCookieOptions(context),global:{fetch:mockFetch},cookies:{
 getAll:()=>[...cookies].map(([name,v])=>({name,value:v.value})),
 setAll:values=>{for(const v of values){if(v.options.maxAge===0)cookies.delete(v.name);else cookies.set(v.name,v);}}
 }});
const login=async(context,key)=>{const r=await client(context).auth.signInWithPassword({email:identities[key].email,password:'synthetic-only'});assert.equal(r.error,null);};
const identity=async context=>(await client(context).auth.getUser()).data.user?.id??null;
await login('admin','staff');
assert.equal(await identity('admin'),identities.staff.id);
assert.equal(await identity('customer'),null);assert.equal(await identity('recovery'),null);
assert.ok([...cookies.values()].some(v=>v.name.startsWith('novamart-admin-auth-token')&&v.options.httpOnly));
await login('customer','customer');assert.ok([...cookies.values()].some(v=>v.name.startsWith('sb-local-fixture-auth-token')&&v.options.httpOnly&&v.options.sameSite==='lax'));assert.equal(await identity('customer'),identities.customer.id);assert.equal(await identity('admin'),identities.staff.id);
await login('recovery','staff');assert.equal(await identity('recovery'),identities.staff.id);
assert.equal(await identity('customer'),identities.customer.id);
assert.equal((await client('recovery').auth.signOut({scope:'local'})).error,null);
assert.equal(await identity('recovery'),null);assert.equal(await identity('admin'),identities.staff.id);
assert.equal((await client('admin').auth.signOut({scope:'local'})).error,null);
assert.equal(await identity('admin'),null);assert.equal(await identity('customer'),identities.customer.id);
assert.equal((await client('customer').auth.signOut({scope:'local'})).error,null);
assert.equal(await identity('customer'),null);
console.log('PASS: actual Supabase SSR SDK with isolated staff/customer/recovery cookies and independent local sign-out; all transport mocked.');
