import {stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const html=readFileSync('index.html','utf8');
const source=readFileSync('supabase/functions/elio-chat/index.ts','utf8');
const id='772aab7a-60f5-4db4-b353-52e25b900f0b';
let handler,editor=true,current={},previous=null,rev=1,ai={theme:'forest',textSize:'large'};
const Deno={serve:fn=>handler=fn,env:{get:k=>k==='SUPABASE_URL'?'https://example.test':'fake'}};
async function fetch(url,options){
  if(url.endsWith('/auth/v1/user'))return Response.json({id:editor?'owner':'other'});
  if(url.endsWith('/rpc/elio_health'))return Response.json({checked:new Date().toISOString(),detail:'real status',ms:200,failures:0});
  if(url.endsWith('/rpc/elio_revision')){
    const {actor,expected,replacement}=JSON.parse(options.body);
    assert.equal(actor,editor?'owner':'other');
    if(replacement){
      assert.ok(editor);assert.equal(expected,rev);previous=current;current=replacement;rev++;
    }
    return Response.json({revision:rev,settings:current,previous:editor?previous:null,editor,founder:editor});
  }
  if(url.endsWith('/rpc/elio_build')){
    const req=JSON.parse(options.body);assert.equal(req.actor,'owner');
    if(req.op==='history')return Response.json({items:[{created:'2026-01-02T03:04:05Z',task:'Zkušební úprava',status:'reverted',retried:true}]});
    return Response.json({status:req.op==='code'?'queued':'analyzed'});
  }
  if(url.includes('/conversations?'))return Response.json([{id}]);
  if(url.endsWith('/rpc/elio_reserve_quota'))return Response.json(true);
  if(url.includes('generateContent'))return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(ai)}]}}]});
  throw Error('Unexpected request');
}
let time=Date.now();
class Clock extends Date{static now(){return time}}
runInNewContext(stripTypeScriptTypes(source,{mode:'transform'}),{Date:Clock,Deno,fetch,URL,URLSearchParams,Request,Headers,Response,AbortController,atob,TextDecoder,setTimeout,clearTimeout,console});
async function call(body){
  return handler(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer fake'},body:JSON.stringify(body)}));
}
const publish=settings=>call({action:'publish',confirm:'PUBLISH',expected:rev,settings});
editor=false;
assert.equal((await publish({})).status,403);
assert.equal((await call({action:'draft'})).status,403);
editor=true;
for(const bad of [{theme:'bad'},{script:'abc'},{heading:'<b>'},{shortcuts:[{label:'x',prompt:'/vrat'}]},null])
  assert.equal((await publish(bad)).status,409);
assert.equal((await call({action:'publish',confirm:'PUBLISH',expected:0,settings:{}})).status,409);
const fields={},items=[];
function element(){return {textContent:'',classList:{remove(){},contains(){return true}},style:{},files:[],append(x){items.push(x.textContent)},replaceChildren(){}}}
const $=key=>fields[key]??=element();
const env={$,fastVoice:false,refreshVoice(){},tr:v=>v,document:{querySelector:$,createElement:element,addEventListener(){}},window:{addEventListener(){}},
  db:{functions:{invoke:async(_,opts)=>{const r=await call(opts.body);return {data:await r.json(),error:!r.ok}}}},
  isSending:false,currentUserId:'owner',currentConversationId:id,stopVoiceLoop(){},updateChatCount(){}};
runInNewContext(html.slice(html.indexOf('// Owner commands'),html.indexOf('async function sendChatMessage(')),env);
async function send(input){$('chat-input').value=input;await env.sendComposer()}
await send('/navrh zelený motiv');assert.equal(rev,1);assert.match(items.at(-1),/Návrh/);
await send('/nasad');assert.equal(rev,2);assert.deepEqual(current,ai);
await send('/vrat');assert.equal(rev,3);assert.deepEqual(current,{});
await send('/uprav zelený motiv');assert.equal(rev,4);assert.deepEqual(current,ai);
ai={theme:'invalid'};await send('/uprav neplatný motiv');assert.equal(rev,4);
await send('/stav');assert.match(items.at(-1),/verze 4/);
console.log('Owner edit, preview, publication, rollback and error handling passed (mock services)');

const tool={title:'Rozpočet',unit:'Kč',inputs:['Hodiny','Sazba','Materiál'],program:['x0','x1','*','x2','+'],tests:[{values:[2,300,50],result:650},{values:[3,100,10],result:310}]};
assert.equal(env.calculateTool(tool,[8,650,800]),6000);
assert.throws(()=>env.calculateTool({program:['x0',0,'/']},[10]));
assert.equal((await publish({tools:[{...tool,program:['x0','x1','+','x2','+']}]})).status,409);
assert.equal((await publish({tools:[{...tool,tests:[tool.tests[0],tool.tests[0]]}]})).status,409);
ai={tools:[tool]};
await send('/uprav přidej kalkulačku rozpočtu');
assert.equal(rev,5);assert.deepEqual(current,ai);
assert.match(items.at(-1),/Zveřejněno/);
console.log('Calculator creation, arithmetic, malformed tests and division by zero passed');

assert.match((await (await call({message:'/stav'})).json()).answer,/Správce ověřen[\s\S]*nastavení 5/);
assert.match((await (await call({message:'/uprav motiv'})).json()).answer,/Změna neproběhla/);
editor=false;
assert.match((await (await call({message:'/stav'})).json()).answer,/pouze správci/);
assert.equal(rev,5);
console.log('Legacy status and write prevention passed');

assert.equal((await call({action:'builder',op:'code',request:'test'})).status,403);
editor=true;
assert.equal((await call({action:'builder',op:'claim'})).status,400);
assert.equal((await call({action:'builder',op:'code',request:''})).status,400);
await send('/kod nastav větší písmo');assert.match(items.at(-1),/Čeká na GitHub/);
await send('/kodstav');assert.match(items.at(-1),/Analýza dokončena/);
console.log('V18 queue and permissions passed');

await send('/kodhistorie');assert.match(items.at(-1),/Zkušební úprava.*obnoven.*opravný/);
editor=false;assert.equal((await call({action:'builder',op:'history'})).status,403);
console.log('V19 owner history passed');

editor=true;
for(const message of ['jaky je stav aplikace','řekni mi jaký je stav aplikace jakožto Elia'])assert.match((await (await call({message})).json()).answer,/real status/);
env.confirm=()=>true;
await send('/hlas');assert.equal(current.voiceProfile,'responsive');

const semantic=async(message,extra={})=>(time+=61000,await (await call({message,semantic:true,conversation_id:id,...extra})).json());
editor=true;
for(const kind of ['diag','kodstav','kodhistorie','stav','openNotes','openArchive','navrh','analyza','hlas','kod']){
 ai={intent:kind};
 assert.equal((await semantic('Testovací věta')).intent,kind);
}
ai={intent:'diag'};editor=false;
assert.match((await semantic('Jaký je tvůj stav?')).answer,/správci/);
ai={intent:'openNotes'};assert.equal((await semantic('ukaž poznámky')).intent,'openNotes');
editor=true;
ai={intent:'NOT_VALID'};
for(const m of ['Jaký je tvůj stav','jaky je stav elia','řekni mi stav aplikace jakožto Elia'])assert.equal((await semantic(m)).intent,'diag');
ai={intent:'clarify'};assert.match((await semantic('Jak to jde?')).answer,/upřesnit/);
console.log('Semantic dispatch, permission and fallback tests passed');
