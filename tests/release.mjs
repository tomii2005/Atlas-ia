import {inspect,finalize} from '../builder/release.mjs';
import {verifyExperience,transform} from '../js/studio-tools.mjs';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const config=verifyExperience(JSON.parse(readFileSync('js/experience.json','utf8')));
assert.equal(transform('  B\nA\nA\n',['trim','nonempty','unique','sort','checklist'],'cs'),'- [ ] A\n- [ ] B');
for(const t of config.tools)assert.equal(typeof transform('B\n A \nA',t.steps,'cs'),'string');
assert.throws(()=>verifyExperience({...config,tools:[{cs:'test',en:'test',steps:['upload']}]}));
assert.throws(()=>verifyExperience({...config,voice:{...config.voice,resumeMs:0}}));
let head='new',reverts=0;
const io={request:async()=>true,wait:async()=>{},latest:async()=>({commit:head,status:'built'}),head:async()=>head,
  probe:async sha=>sha==='restored',restore:async()=>{reverts++;head='restored';return head}};
assert.equal((await finalize('new',{...io,probe:async()=>true})).status,'published');
assert.equal((await finalize('new',{...io,probe:async()=>null})).status,'committed');
assert.equal((await finalize('new',{...io,latest:async()=>{throw Error()}})).status,'committed');
assert.equal((await finalize('new',{...io,head:async()=>'other'})).status,'blocked');
assert.equal(reverts,0);
assert.equal((await finalize('new',io)).status,'reverted');
assert.equal(reverts,1);
assert.equal(await inspect('new',io),'unknown');
assert.equal((await finalize('restored',{...io,probe:async()=>false})).status,'revert_pending');
console.log('V19 studio tools, voice settings and guarded automatic rollback passed');

import {probeFiles} from '../builder/release.mjs';
const assets=['a','b'];
const probe=(second,first=new Response('a'))=>probeFiles(assets,p=>p,p=>p==='a'?first:second);
assert.equal(await probe(new Response('b')),true);
assert.equal(await probe(new Response('stale')),false);
assert.equal(await probe(new Response('',{status:404})),false);
assert.equal(await probe(new Response('',{status:503}),new Response('bad')),null);
assert.equal(await probe({redirected:true,status:200}),null);
assert.equal(await probe(new Response('',{status:429})),null);
assert.equal(await probeFiles([],()=>'',()=>null),null);
assert.equal(await probeFiles(assets,p=>p,()=>{throw Error('offline')}),null);

const revised=['a'];
const mismatch=()=>new Response('stale');
assert.equal(await probeFiles(assets,p=>p,p=>p==='b'?mismatch():new Response(p),revised),null);
assert.deepEqual(await probeFiles(assets,p=>p,mismatch,revised),['a']);
assert.equal(await probeFiles(assets,p=>p,p=>new Response(p),revised),true);
assert.equal(await probeFiles(assets,p=>p,p=>p==='a'?mismatch():new Response('',{status:503}),revised),null);
let ref='original',restores=0;
const deployment={
 request:()=>true,wait:()=>{},latest:()=>({commit:ref,status:'built'}),
 head:()=>ref,restore:()=>{restores++;return ref='prior'},
 probe:()=>ref==='prior'?true:['a']
};
assert.equal((await finalize(ref,deployment)).status,'reverted');
assert.equal(restores,1);
ref='original';
assert.equal((await finalize(ref,{...deployment,head:()=>{if(ref==='prior')throw Error('offline');return ref}})).status,'revert_pending');
assert.equal(restores,2);
ref='original';
let step=0;
assert.equal((await finalize(ref,{...deployment,probe:()=>step++%2?['a']:['b']})).status,'committed');
assert.equal(restores,2);

import {confirmDelayed} from '../builder/release.mjs';
const sha='a'.repeat(40),id='12345678-0000-4000-8000-0123456789ab';
const subject='ELIO auto '+id,restoreSubject='ELIO restore '+'b'.repeat(40);
const live={latest:()=>({commit:sha,status:'built'}),head:()=>sha,probe:()=>true};
assert.deepEqual(await confirmDelayed(sha,subject,live),{sha,kind:'publish',id});
assert.deepEqual(await confirmDelayed(sha,restoreSubject,live),{sha,kind:'restore'});
for(const title of [subject,restoreSubject]){
 for(const fault of [{latest:()=>null},{latest:()=>({commit:'wrong',status:'built'})},
   {latest:()=>({commit:sha,status:'building'})},{probe:()=>null},{probe:()=>false},
   {probe:()=>['css/owner.css']},{head:()=>sha+'0'},{head:()=>{throw Error('offline')}}]){
  assert.equal(await confirmDelayed(sha,title,{...live,...fault}),undefined);
 }
}
for(const title of ['manual','ELIO auto 123','ELIO review '+id,'ELIO restore x'])
 assert.equal(await confirmDelayed(sha,title,live),undefined);
