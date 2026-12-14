import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {runInNewContext} from 'node:vm';
const source=readFileSync('supabase/functions/elio-builder/index.ts','utf8');
const code=stripTypeScriptTypes(source.slice(source.indexOf('const issuer')));
const repository='tomii2005/Atlas-ia',ref='refs/heads/main';
const payload={repository,repository_id:'1482754302',repository_owner_id:'364597849',ref,
 workflow_ref:repository+'/.github/workflows/elio-builder.yml@'+ref,event_name:'push',run_id:42,run_attempt:1};
const ok='{"report":"Test","changes":[]}';
async function test(answers,kind='code',quota=3,single=false,recent=[],snapshot='test'){
 let handler,finish,count=0;
 const calls=[],requests=[];
 runInNewContext(code,{crypto,TextEncoder,URL,Response,AbortSignal,createRemoteJWKSet:()=>({}),jwtVerify:async()=>({payload}),
 Deno:{serve:f=>handler=f,env:{get:k=>({GEMINI_API_KEY:'fake',ELIO_SINGLE_MODEL:String(single),SUPABASE_URL:'https://test'})[k]}},
 fetch:async(url,options)=>{
   const body=JSON.parse(options.body);
   if(url.endsWith('/elio_build')){
    if(body.op==='finish'){finish=body.payload;return Response.json({})}
    return Response.json({id:'job',kind,owner:'user',recent,project:kind==='code',resumed:true});
   }
   if(url.endsWith('/elio_reserve_quota'))return Response.json(++count<=quota);
   requests.push(body);
   calls.push(url.split('/models/')[1].split(':')[0]);
   const a=answers.shift();
   if(typeof a==='number')return new Response('private',{status:a});
   if(typeof a==='object')return Response.json(a);
   return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:a}]}}]});
 }});
 const response=await handler(new Request('https://test',{method:'POST',headers:{Authorization:'Bearer fake'},body:JSON.stringify({op:'claim',source:snapshot})}));
 assert.equal(response.status,finish?502:200);
 assert.equal(calls.length,Math.min(count,quota));
 assert.ok(!JSON.stringify(finish||{}).includes('private'));
 return {calls,requests,finish,count,result:await response.json()};
}
for(const first of [503,429,408,'bad','{}',{candidates:[{finishReason:'MAX_TOKENS'}]}]){
 const x=await test([first,'```json\n'+ok+'\n```']);
 assert.deepEqual(x.calls,['gemini-3.5-flash-lite','gemini-4-hydrogen']);
 assert.match(x.result.report,/Obnovený audit.*→.*OK/);
 assert.equal(x.count,2);
}
const analysis=await test([503,'{"report":"ok"}'],'analysis');
assert.equal(analysis.calls[1],'gemini-3.1-flash-lite');
assert.deepEqual(analysis.result.changes,[]);
for(const a of [401,403,{promptFeedback:{blockReason:'SAFETY'}},{candidates:[{finishReason:'SAFETY'}]}]){
 const x=await test([a,ok]);
 assert.equal(x.calls.length,1);
 assert.match(x.finish.diagnostic,/^generation:stopped/);
}
assert.match((await test([503,504,503])).finish.diagnostic,/^generation:temporary .*503.*504/);
assert.equal((await test([503,ok],'code',2,true)).calls.length,1);
assert.equal((await test([ok],'code',0)).calls.length,0);
assert.match((await test([503,ok],'code',1)).finish.diagnostic,/^generation:stopped .*limit/);
assert.equal((await test([ok])).calls.length,1);

import {runnerResult,GenerationClosed} from '../builder/checks.mjs';
for(const op of ['claim','retry']){
 await assert.rejects(runnerResult(Response.json({failed:true},{status:502}),op),GenerationClosed);
 await assert.rejects(runnerResult(new Response('Gateway',{status:502}),op),/Runner HTTP 502/);
}
await assert.rejects(runnerResult(Response.json({failed:true},{status:502}),'finish'),/Runner HTTP 502/);
assert.deepEqual(await runnerResult(Response.json({empty:true}),'claim'),{empty:true});

assert.deepEqual((await test([503,429,ok])).calls,['gemini-3.5-flash-lite','gemini-4-hydrogen','gemini-3.1-flash-lite']);
assert.equal((await test([503,429,ok],'analysis')).calls[2],'gemma-4-26b-a4b-it');
assert.equal((await test([503,403,ok])).calls.length,2);

const draft=JSON.stringify({report:'Nové nástroje',changes:[{file:'js/experience.json',before:'[]',after:'[1]'}],review:{decision:'approve'}});
const vote=JSON.stringify({report:'approve'});
const agreed=await test([draft,vote]);
assert.deepEqual(agreed.calls,['gemini-3.5-flash-lite','gemini-3.1-flash-lite']);
assert.deepEqual(agreed.result.review,{decision:'approve',author:agreed.calls[0],reviewer:agreed.calls[1]});
for(const report of ['no_gain','regression','risk','uncertain']){
 const rejected=await test([draft,JSON.stringify({report})]);
 assert.equal(rejected.result.review.decision,report);
}
for(const bad of [503,429,'bad','{"report":"approve","changes":[]}','{"report":"approve please"}']){
 const result=await test([draft,bad]);
 assert.equal(result.result.review.decision,'unavailable');
 assert.equal(result.result.changes.length,1);
}
assert.equal((await test([draft,vote],'code',1)).result.review.decision,'unavailable');
assert.equal((await test([draft,vote],'code',3,true)).result.review.decision,'unavailable');
assert.equal((await test([503,503,draft,vote])).result.review.decision,'unavailable');
assert.equal((await test([503,draft,vote])).result.review.author,'gemini-4-hydrogen');

const prior=[{status:'failed',diagnostic:'[patch '+agreed.result.fingerprint+' approve] tests'}];
const repeat=await test([draft],'code',3,false,prior);
assert.equal(repeat.result.stopped,'repeat');
assert.equal(repeat.calls.length,1);
assert.deepEqual(repeat.result.changes,[]);
const added='function existingHelper(){ return true; }';
const redundant=JSON.stringify({report:'add',changes:[{file:'index.html',before:'here',after:'here'+added}]});
const duplicate=await test([redundant],'code',3,false,[],JSON.stringify({source:{'index.html':added+' here'}}));
assert.equal(duplicate.result.stopped,'duplicate');
assert.deepEqual(duplicate.result.changes,[]);
assert.equal((await test([draft,vote],'code',3,false,[{status:'failed',diagnostic:'[patch '+'0'.repeat(20)+' risk]'}])).result.review.decision,'approve');

assert.deepEqual(agreed.requests[0].generationConfig.responseSchema.properties.changes.items.required,['file','before','after']);
assert.ok(!agreed.requests[1].generationConfig.responseSchema);
const patch={file:'index.html',before:'before',after:'const x = ",]"; /* ,} */'};
for(const answer of [
 JSON.stringify({report:'Test',changes:patch}),
 JSON.stringify({report:'Test',changes:JSON.stringify([patch])}),
 JSON.stringify(JSON.stringify({report:'Test',changes:[patch]})),
 '{"report":"Test","changes":['+JSON.stringify(patch)+',],}'
]){
 const repaired=await test([answer,vote]);
 assert.deepEqual(repaired.result.changes,[patch]);
 assert.equal(repaired.result.review.decision,'approve');
 assert.match(repaired.result.report,/opraven formát/);
}
for(const answer of ['{"report":"test"}','{"report":"test","changes":[{"file":"index.html"}]}',ok+ok,ok.slice(0,-1)]){
 const retry=await test([answer,ok]);
 assert.equal(retry.calls.length,2);
 assert.match(retry.requests[1].system_instruction.parts[0].text,/previous draft was invalid/);
}
const limited=await test([429,503,ok]);
assert.equal(limited.calls.length,3);
assert.equal(limited.calls[2],'gemini-3.1-flash-lite');
assert.equal((await test([400,ok])).calls.length,1);
console.log('Draft schema, non-destructive JSON repair, review and bounded fallback passed');
