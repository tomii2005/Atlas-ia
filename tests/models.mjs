import {stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import {Script} from 'node:vm';
import assert from 'node:assert/strict';
const script=new Script(stripTypeScriptTypes(readFileSync('supabase/functions/elio-chat/index.ts','utf8'),{mode:'transform'}));
const fast='gemma-4-26b-a4b-it',deep='gemma-4-31b-it',base='gemini-existing';
const id='772aab7a-60f5-4db4-b353-52e25b900f0b';
async function exercise(message,results=['yes'],stats={},extras={},editor=false){
 let handle;
 const called=[],saved=[],metrics=[];
 const fetch=async(url,options)=>{
  if(url.endsWith('/auth/v1/user'))return Response.json({id:'owner'});
  if(url.endsWith('/rpc/elio_revision'))return Response.json({settings:{},editor});
  if(url.endsWith('/rpc/elio_measure'))return Response.json({});
  if(url.endsWith('/rpc/elio_reserve_quota'))return Response.json(true);
  if(url.endsWith('/rpc/elio_model_perf')){
   const body=JSON.parse(options.body);
   if(body.observation)metrics.push(body.observation);
   return Response.json(stats);
  }
  if(url.includes('/conversations?'))return Response.json([{id,title:'Test'}]);
  if(url.includes('/messages?'))return Response.json([]);
  if(url.endsWith('/messages')){
   saved.push(JSON.parse(options.body).role);return Response.json([{id}]);
  }
  if(url.includes(':generateContent')){
   const model=url.split('/models/')[1].split(':')[0];called.push(model);
   const item=results.shift();
   if(typeof item==='number')return Response.json({},{status:item});
   if(item==='timeout')throw Error('timeout');
   if(item==='blocked')return Response.json({promptFeedback:{blockReason:'SAFETY'}});
   return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'hidden'},{text:item}]}}]});
  }
  throw Error('unexpected URL');
 };
 const Deno={serve:fn=>handle=fn,env:{get:k=>k==='SUPABASE_URL'?'https://example.test':k==='ELIO_GEMINI_MODEL'?base:'fake'}};
 script.runInNewContext({Deno,fetch,URL,URLSearchParams,Request,Headers,Response,AbortController,atob,TextDecoder,setTimeout,clearTimeout,console:{info(){},error(){},warn(){}}});
 const response=await handle(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer fake'},body:JSON.stringify({message,conversation_id:id,use_memory:false,use_history:false,use_web:false,...extras})}));
 return {data:await response.json(),called,saved,metrics,status:response.status};
}
for(const [q,expected] of [['Ahoj',base],['Přelož zprávu',fast],['Napiš SQL dotaz',deep],['Porovnej možnosti',deep],['API klíč',base],['Summarize this document',fast],['Write Python code',deep]]){
 const r=await exercise(q,undefined,{}, {model:'untrusted'});
 assert.equal(r.data.answer,'yes',JSON.stringify(r));
 assert.equal(r.data.routing.model,expected,q);
 assert.deepEqual(r.called,[expected]);
 assert.deepEqual(r.saved,['user','assistant']);
 assert.deepEqual(Object.keys(r.metrics[0]).sort(),['model','ms','outcome']);
}
for(const code of [429,503,404,'timeout']){
 const r=await exercise('Přelož text',[code,'yes']);
 assert.deepEqual(r.called,[fast,base]);assert.equal(r.data.routing.fallback,true);
 assert.deepEqual(r.saved,['user','assistant']);
}
for(const signal of [{paused:true},{ok:0.1,ms:450,n:8},{ok:1,ms:29000,n:4}]){
 const r=await exercise('Přelož text',['yes'],{[fast]:signal});
 assert.deepEqual(r.called,[base]);assert.equal(r.data.routing.adapted,true);
}
assert.deepEqual((await exercise('Napiš SQL',['yes'],{},{attachment:{mime_type:'image/png',data:'YQ=='}})).called,[base]);
for(const status of ['blocked',401,403,400])assert.equal((await exercise('Přelož text',[status])).called.length,1);
const down=await exercise('Napiš SQL',[503,503]);
assert.equal(down.status,503);assert.equal(down.called.length,2);
console.log('Model routing, metrics, attachment, refusal and failover checks passed');
const paused=await exercise('Přelož zprávu',[],Object.fromEntries([base,fast,deep].map(model=>[model,{paused:true}])));
assert.equal(paused.status,429);
assert.equal(paused.called.length,0);

for(const message of ['E.L.IO., prosím, řekni mi, jaký je tvůj aktuální stav?', 'Jaky je stav aplikace?', 'Jak je na tom teď E.L.IO.?','Jaký je stav aplikace jakožto Elia?','What is your status?']){
 const r=await exercise(message,[],{},{semantic:true},true);
 assert.equal(r.data.intent,'diag',JSON.stringify(r));
 assert.deepEqual(r.called,[]);
 const guest=await exercise(message,[],{},{semantic:true});
 assert.equal(guest.data.intent,undefined);
 assert.match(guest.data.answer,/správci|owner/);
}
for(const message of ['Přelož jaký je tvůj stav','Jaký je stav objednávky?', 'Stav aplikace WhatsApp', 'Stav vývoje']){
 const r=await exercise(message,['{"intent":"chat"}','ok'],{},{semantic:true},true);
 assert.ok(r.called.length>0,message);
 assert.notEqual(r.data.intent,'diag');
}
for(const message of ['Jaký je stav aplikace Spotify?','Stav aplikace WhatsApp']){
 const r=await exercise(message,[503,'ok'],{},{semantic:true},true);
 assert.notEqual(r.data.intent,'diag');
 assert.ok(r.called.length>0);
}
const unrelated=await exercise('Jaký je stav aplikace Spotify?',['{"intent":"diag"}','ok'],{},{semantic:true},true);
assert.equal(unrelated.data.answer,'ok');
