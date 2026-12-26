import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {parseEnv} from 'node:util';
import {isolatedEnvironment} from '../scripts/start-isolated-local.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const load=p=>import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(read(p),{mode:'transform'})).toString('base64'));
const helpers=await load('src/lib/admin/auth/mfa.ts');
const {isTotp,isFactorId,parseFactors,parseEnrollment,hasAuthMethod,verifiedAdminClaims}=helpers;
const {can,parseAdminAccess}=await load('src/lib/admin/auth/access.ts');
const id='25bcc478-d877-4f29-9bb0-6cd642d2778d';
const other='13ced89a-1a9e-41cc-ae75-52a3a4ede0a1';
const amr=[{method:'password',timestamp:1},{method:'totp',timestamp:2}];
const strong={sub:'owner',aal:'aal2',amr};
const weak={sub:'owner',aal:'aal1',amr:[amr[0]]};
assert.ok(verifiedAdminClaims(strong));
for(const v of [null,{},weak,{aal:'aal2'},{aal:'aal2',amr:[amr[0]]},{aal:'aal2',amr:[amr[1]]},{aal:'aal2',amr:['password','totp']},{aal:'aal2',amr:[amr[0],{method:'otp'}]}])assert.equal(verifiedAdminClaims(v),false);
assert.ok(hasAuthMethod(weak,'password'));assert.ok(isFactorId(id));assert.ok(!isFactorId('bad'));
for(const bad of ['12345','1234567',' 123456','abcdefgh',123456,null])assert.equal(isTotp(bad),false);
assert.ok(isTotp('001234'));
const factor=(status='verified',factorId=id,factor_type='totp')=>({id:factorId,status,factor_type,friendly_name:'Authenticator'});
assert.deepEqual(parseFactors([factor(),factor('unverified',other)]),{totp:[{id,name:'Authenticator',status:'verified'},{id:other,name:'Authenticator',status:'unverified'}],otherVerified:false});
assert.equal(parseFactors([factor(),factor()]),null);assert.equal(parseFactors([{id}]),null);
assert.equal(parseFactors([factor('verified',other,'phone')]).otherVerified,true);
const enrolled={type:'totp',id,totp:{qr_code:'data:image/svg+xml;utf8,<svg/>',secret:'ABCDEFGHIJKLMNOPQRSTUVWX234567AB'}};
assert.ok(parseEnrollment(enrolled));
// Provider SVGs can be raw or percent-encoded, and real QR drawings may
// be larger than the original 64 KB limit. Never fetch remote QR images.
const sampleSvg='<svg xmlns="http://www.w3.org/2000/svg"><rect fill="#fff"/></svg>';
const largeSvg='<svg xmlns="http://www.w3.org/2000/svg">'+ '<path d="M0 0h1v1z"/>'.repeat(5000)+'</svg>';
for(const qr_code of [sampleSvg,'<?xml version="1.0"?>'+sampleSvg,
 'data:image/svg+xml;utf-8,'+sampleSvg,
 'data:image/svg+xml,'+encodeURIComponent(sampleSvg),largeSvg]) {
  const result=parseEnrollment({...enrolled,totp:{...enrolled.totp,qr_code}});
  assert.ok(result && result.qrCode.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.equal(decodeURIComponent(result.qrCode.split(',')[1]).includes('<svg'),true);
}
assert.equal(parseEnrollment({...enrolled,totp:{...enrolled.totp,qr_code:'<svg>'+'x'.repeat(513*1024)+'</svg>'}}).qrCode,null);
assert.equal(parseEnrollment({...enrolled,totp:{...enrolled.totp,qr_code:'data:text/html,<svg/>'}}).qrCode,null);

assert.equal(parseEnrollment({...enrolled,totp:{...enrolled.totp,qr_code:'https://example.com/qr'}}).qrCode,null);
assert.equal(parseEnrollment({...enrolled,totp:{...enrolled.totp,secret:'not a key'}}),null);
assert.equal(parseEnrollment({id,totp:{secret:enrolled.totp.secret}}).qrCode,null);
assert.equal(parseEnrollment({id,type:'phone',totp:enrolled.totp}),null);
assert.equal(parseEnrollment({id,factor_type:'phone',totp:enrolled.totp}),null);
assert.equal(parseEnrollment({id,totp:{uri:'otpauth://totp/NovaMart?secret='+enrolled.totp.secret}}).secret,enrolled.totp.secret);
assert.equal(parseEnrollment({id,totp:{uri:'https://example.com/?secret='+enrolled.totp.secret}}),null);
assert.equal(parseEnrollment({id,totp:{uri:'otpauth://totp/NovaMart?secret='+enrolled.totp.secret+'&digits=8'}}),null);
assert.equal(parseEnrollment({id,totp:{secret:enrolled.totp.secret,uri:'otpauth://totp/NovaMart?secret='+'A'.repeat(32)}}),null);
assert.equal(parseEnrollment({id,totp:{secret:' '+enrolled.totp.secret.toLowerCase()+' '}}).secret,enrolled.totp.secret);
assert.ok(parseEnrollment({id,totp:{...enrolled.totp,qr_code:'<!-- provider -->'+sampleSvg}}).qrCode);


const stripped=p=>stripTypeScriptTypes(read(p),{mode:'transform'}).replace(/^import .*;\s*$/gm,'').replace(/export async function/g,'async function');
let claims=weak,eligible=true,identity={id:'owner',email_confirmed_at:'confirmed',email:'test@example.invalid'},
  claimError=null,emailStatus='disabled',factors=[factor()],enrolledFactorId=id,challengeError=null,upgrade=true,auditAllowed=true,access={role:'super_admin',permissions:['*']},events=[];
const db={
 auth:{
  getUser:async()=>({data:{user:identity},error:null}),
  getClaims:async()=>({data:claims ? {claims} : null,error:claimError}),
  mfa:{
   listFactors:async()=>({data:{all:factors},error:null}),
   enroll:async opts=>{events.push('enroll');assert.equal(opts.factorType,'totp');factors=[factor('unverified',enrolledFactorId)];return {data:enrolled,error:null}},
   unenroll:async({factorId})=>{events.push('unenroll:'+factorId);factors=factors.filter(f=>f.id!==factorId);return {error:null}},
   challengeAndVerify:async({factorId,code})=>{events.push('challenge');assert.equal(factorId,id);assert.equal(code,'001234');if(!challengeError && upgrade){claims=strong;factors=[factor()]}return {error:challengeError}},
  }
 },
 rpc:async name=>{events.push(name);return {error:null,data:name==='admin_mfa_eligible'?eligible:name==='admin_email_otp_status'?emailStatus:name==='admin_record_signin'?auditAllowed:name==='admin_session'?access:true}}
};
const server=new Function('createClient','can','parseAdminAccess','verifiedAdminClaims',stripped('src/lib/admin/auth/server.ts')+'\nreturn getAdminAccess;')(()=>db,can,parseAdminAccess,verifiedAdminClaims);
const mfaServer=new Function('createAdminClient','can','parseAdminAccess','hasAuthMethod','parseFactors','verifiedAdminClaims',stripped('src/lib/admin/auth/mfa-server.ts')+'\nreturn {getAdminMfaContext,loadMfaFactors,grantVerifiedAdminSession};')(()=>db,can,parseAdminAccess,hasAuthMethod,parseFactors,verifiedAdminClaims);
const redirect=p=>{throw new Error('redirect:'+p)};
const actions=new Function('redirect','getAdminMfaContext','grantVerifiedAdminSession','loadMfaFactors','isFactorId','isTotp','parseEnrollment',stripped('src/lib/admin/auth/mfa-actions.ts')+'\nreturn {startAdminMfa,verifyAdminMfa,finishAdminMfa};')(redirect,mfaServer.getAdminMfaContext,mfaServer.grantVerifiedAdminSession,mfaServer.loadMfaFactors,isFactorId,isTotp,parseEnrollment);

assert.equal((await server()).status,'mfa_required');
assert.deepEqual(events,['admin_mfa_eligible','admin_email_otp_status']);
events=[];eligible=false;assert.equal((await server()).status,'denied');
assert.equal((await mfaServer.getAdminMfaContext()).status,'denied');
eligible=true;claims={...strong,sub:'another'};assert.equal((await server()).status,'anonymous');
claims=strong;assert.equal((await server()).status,'allowed');
access=null;assert.equal((await server()).status,'denied');access={role:'super_admin',permissions:['*']};
claimError={message:'failed'};assert.equal((await server()).status,'anonymous');claimError=null;
claims=weak;events=[];
assert.equal(await mfaServer.grantVerifiedAdminSession(db),false);assert.deepEqual(events,[]);
const form=new FormData();form.set('factorId',id);form.set('code','001234');
const badForm=new FormData();badForm.set('factorId',other);badForm.set('code','abc');
assert.match(await actions.verifyAdminMfa('',badForm),/six-digit/);
assert.match((await actions.startAdminMfa({error:''},new FormData())).error,/already exists/);
assert.ok(!events.some(x=>x.startsWith('unenroll')||x==='enroll'));
factors=[factor('unverified',other)];events=[];
const setup=await actions.startAdminMfa({error:''},new FormData());
assert.ok(setup.enrollment);assert.deepEqual(events,['admin_mfa_eligible','admin_email_otp_status','unenroll:'+other,'enroll']);
enrolledFactorId=other;
assert.match((await actions.startAdminMfa({error:''},new FormData())).error,/setup changed/);
enrolledFactorId=id;factors=[factor('unverified')];
events=[];challengeError={status:400};assert.match(await actions.verifyAdminMfa('',form),/could not be verified/);
assert.ok(!events.includes('admin_record_signin'));
challengeError={status:429};assert.match(await actions.verifyAdminMfa('',form),/Too many attempts/);
challengeError=null;upgrade=false;events=[];assert.match(await actions.verifyAdminMfa('',form),/access could not be completed/);
assert.ok(!events.includes('admin_record_signin'));
upgrade=true;claims=weak;factors=[factor('unverified'),factor('verified',other)];events=[];
assert.match(await actions.verifyAdminMfa('',form),/not available/);assert.ok(!events.includes('challenge'));
factors=[factor()];events=[];
await assert.rejects(actions.verifyAdminMfa('',form),/redirect:\/admin$/);
assert.deepEqual(events,['admin_mfa_eligible','admin_email_otp_status','challenge','admin_email_otp_status','admin_record_signin','admin_session']);
claims=strong;events=[];auditAllowed=false;assert.match(await actions.finishAdminMfa('',new FormData()),/no longer available/);
assert.deepEqual(events,['admin_mfa_eligible','admin_email_otp_status','admin_record_signin']);
auditAllowed=true;access=null;events=[];assert.equal(await mfaServer.grantVerifiedAdminSession(db),false);assert.deepEqual(events,['admin_record_signin','admin_session','admin_end_session']);
access={role:'super_admin',permissions:['*']};events=[];await assert.rejects(actions.finishAdminMfa('',new FormData()),/redirect:\/admin$/);
assert.deepEqual(events,['admin_mfa_eligible','admin_email_otp_status','admin_record_signin','admin_session']);
claims=weak;events=[];eligible=false;assert.match(await actions.verifyAdminMfa('',form),/Unable/);assert.ok(!events.includes('challenge'));
eligible=true;claims=weak;emailStatus='required';events=[];factors=[factor()];
await assert.rejects(actions.verifyAdminMfa('',form),/redirect:\/admin\/mfa\?step=email$/);
assert.ok(!events.includes('admin_record_signin'));
claims=strong;access=null;assert.equal((await server()).status,'mfa_required');
events=[];await assert.rejects(actions.finishAdminMfa('',new FormData()),/redirect:\/admin\/mfa\?step=email$/);
assert.ok(!events.includes('admin_record_signin'));
emailStatus='email_required';claims=weak;access=null;events=[];
assert.equal((await server()).status,'mfa_required');
assert.equal((await actions.startAdminMfa({error:''},new FormData())).error,'Refresh this page to verify your email.');
assert.match(await actions.verifyAdminMfa('',form),/verify your email/);
assert.ok(!events.some(e=>e==='enroll'||e==='challenge'||e.startsWith('unenroll')));
emailStatus='verified';access={role:'super_admin',permissions:['*']};
assert.equal((await server()).status,'allowed');
emailStatus='email_restart';access=null;
assert.equal((await server()).status,'mfa_required');
emailStatus='disabled';
console.log('PASS: OTP validation; factor ownership, enrollment and safe restart; customer denial; wrong or rate-limited codes; verified password/TOTP claims; audit-before-access and interrupted completion.');

const migration=read('supabase/migrations/20261225000100_admin_mfa.sql');
assert.match(migration,/auth\.jwt\(\)->>'aal',''\)='aal2'/);
assert.match(migration,/\[\{"method":"password"\},\{"method":"totp"\}\]/);
assert.match(migration,/SELECT novamart_admin\.mfa_verified\(\)\s+AND novamart_admin\.session_active/);
assert.match(migration,/IF k IS NULL OR auth.uid\(\) IS NULL OR NOT novamart_admin\.mfa_verified\(\) THEN RETURN false/);
assert.match(migration,/FOR SHARE/);assert.match(migration,/ON CONFLICT DO NOTHING/);
assert.match(migration,/UPDATE novamart_admin\.staff_sessions SET revoked_at=/);
assert.match(migration,/REVOKE ALL ON FUNCTION novamart_admin\.mfa_verified\(\) FROM PUBLIC,anon,authenticated,service_role/);
for(const file of readdirSync(new URL('../src/app/admin/(workspace)',import.meta.url),{recursive:true}).filter(p=>p.endsWith('.tsx'))){
 const code=read('src/app/admin/(workspace)/'+file);
 if(code.includes('await getAdminAccess')) assert.match(code,/mfa_required"\) redirect\("\/admin\/mfa"\)/,file);
}
assert.match(read('src/app/api/admin/session/route.ts'),/mfa_required[\s\S]*?status:403/);
assert.match(read('src/app/admin/mfa/page.tsx'),/await connection\(\)/);
assert.match(read('src/app/admin/mfa/form.tsx'),/inputMode="numeric"/);
assert.match(read('src/app/admin/mfa/form.tsx'),/autoComplete="one-time-code"/);
assert.match(read('src/app/admin/mfa/mfa.module.css'),/@media \(max-width:380px\)/);
const template=parseEnv(read('config/demo.env.example'));
const values={...template,NOVAMART_DEVELOPMENT_SUPABASE_PROJECT_REF:'a'.repeat(20),
 NOVAMART_DEMO_SUPABASE_PROJECT_REF:'b'.repeat(20),NEXT_PUBLIC_SUPABASE_URL:'https://'+'b'.repeat(20)+'.supabase.co',
 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_'+'x'.repeat(20)};
const clean=isolatedEnvironment(values,{NEXT_PUBLIC_SUPABASE_URL:'https://old.invalid',SUPABASE_SERVICE_ROLE_KEY:'oldSecret',PAYSTACK_SECRET_KEY:'oldKey',NOVAMART_ENABLE_TEST_PAYMENTS:'true',PATH:'path'});
assert.equal(clean.NEXT_PUBLIC_SUPABASE_URL,values.NEXT_PUBLIC_SUPABASE_URL);
assert.equal(clean.SUPABASE_SERVICE_ROLE_KEY,'');assert.equal(clean.PAYSTACK_SECRET_KEY,'');assert.equal(clean.NOVAMART_ENABLE_TEST_PAYMENTS,'false');
assert.equal(clean.NOVAMART_ISOLATED_LOCAL,'1');
assert.throws(()=>isolatedEnvironment({...values,NOVAMART_ENABLE_TEST_PAYMENTS:'true'}));
assert.throws(()=>isolatedEnvironment({...values,SUPABASE_SERVICE_ROLE_KEY:'sb_secret_'+'z'.repeat(20)}));
assert.throws(()=>isolatedEnvironment({...values,NOVAMART_ENABLE_ORDER_PREPARATION:undefined}));
console.log('PASS: database AAL2 and method gates, private grants, page/API wiring, responsive verification UI and isolated launch with no old credentials.');
