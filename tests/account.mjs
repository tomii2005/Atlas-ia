import {stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const html=readFileSync('index.html','utf8');
const source=readFileSync('supabase/functions/elio-chat/index.ts','utf8');
let handler,deleted=[];
const Deno={serve:fn=>handler=fn,env:{get:key=>key==='SUPABASE_URL'?'https://example.test':'fake'}};
async function fetch(url,options){
  if(url.endsWith('/auth/v1/user'))return Response.json({id:'one'});
  assert.equal(options.method,'DELETE');
  deleted.push(url);return Response.json({});
}
runInNewContext(stripTypeScriptTypes(source,{mode:'transform'}),{Deno,fetch,URL,Request,Headers,Response,AbortController,atob,TextDecoder,setTimeout,clearTimeout,console});
async function check(owner,method,age,confirm='DELETE'){
  const claims={sub:'one',amr:[{method,timestamp:Math.floor(Date.now()/1000)-age}]};
  const token='test.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.test';
  return (await handler(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify({action:'delete-own-account',owner,confirm})}))).status;
}
assert.equal(await check('two','password',0),403);
assert.equal(await check('one','password',300),403);
assert.equal(await check('one','recovery',0),403);
assert.equal(await check('one','password',0,'no'),403);
assert.deepEqual(deleted,[]);
assert.equal(await check('one','password',0),200);
assert.deepEqual(deleted,['https://example.test/auth/v1/admin/users/one']);
const localStorage={'elio-pref:one:lang':'cs','elio-studio:two':'keep','elio-usage:one:day':'1',removeItem(k){delete this[k]}};
runInNewContext(html.slice(html.indexOf('function purgeLocal('),html.indexOf("$('account-form').onsubmit"))+"purgeLocal('one')",{localStorage});
assert.deepEqual(Object.keys(localStorage),['elio-studio:two','removeItem']);
console.log('Account guard and cleanup tests passed');

const fields={}, field=id=>fields[id]??={value:'',classList:{add(){},remove(){},toggle(){}},setAttribute(){},focus(){},reset(){}};
let sent,updated;
const db={auth:{
  resetPasswordForEmail:async(email,options)=>{sent={email,...options};return {}},
  getUser:async()=>({data:{user:{id:'one'}}}),
  updateUser:async({password})=>{updated=password;return {}},
  signOut:async()=>({})
}};
const client=html.slice(html.indexOf("let accountMode="),html.indexOf("db.auth.onAuthStateChange("));
runInNewContext(client+"\nopenAccount('recover','one')",{
  $:field,db,authBusy:false,currentUserId:null,lang:{value:'cs'},setStatus(){},URL,
  location:{href:'https://example.test/Atlas-ia/?foo=1#test',reload(){}},alert(){}
});
await field('forgotPasswordBtn').onclick();
assert.equal(sent,undefined);
field('email').value='example@example.test';
await field('forgotPasswordBtn').onclick();
assert.equal(sent.redirectTo,'https://example.test/Atlas-ia/');
const submit=()=>field('account-form').onsubmit({preventDefault(){}});
field('account-secret').value='test-only-password';
await submit();
assert.equal(updated,undefined);
field('account-repeat').value='test-only-password';
await submit();
assert.equal(updated,'test-only-password');
console.log('Password recovery mock passed');
