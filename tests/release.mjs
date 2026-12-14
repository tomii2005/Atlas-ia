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

import {auditDelivery,monitoredFiles} from '../builder/release.mjs';
const worker=readFileSync('service-worker.js','utf8');
for(const [,path] of worker.matchAll(/"\/Atlas-ia\/([^"?]+\.(?:css|m?js|json|html))(?=[?"])/g))
 assert.ok(monitoredFiles.includes(path),path);
assert.ok(monitoredFiles.includes('service-worker.js'));
const oldBuild={commit:sha,status:'built',updated_at:new Date(Date.now()-7*3600000).toISOString()};
const missing=['js/pwa.js'],otherMissing=['css/style.css'];
async function simulate(results,override={},scheduled=true){
 let requests=0,probes=0;
 const result=await auditDelivery(sha,{
  head:()=>sha,latest:()=>oldBuild,wait:async()=>{},
  liveProbe:(_,i)=>{probes++;return results[i]},
  request:()=>{requests++;return true},...override
 },scheduled);
 return {...result,requests,probes};
}
const outage=[missing,missing,missing];
const recovered=await simulate([null,missing,true]);
assert.ok(recovered.ok&&recovered.probes===3&&recovered.requests===0);
const requested=await simulate([missing,[...missing,...otherMissing],missing]);
assert.equal(requested.requests,1);
assert.equal(requested.ok,false);
assert.match(requested.detail,/js\/pwa.js.*čeká/);
assert.doesNotMatch(requested.detail,/style.css/);
for(const sequence of [[null,null,null],[missing,null,missing],[missing,otherMissing,missing]])
 assert.equal((await simulate(sequence)).requests,0);
for(const build of [null,{...oldBuild,status:'building'},{...oldBuild,commit:'other'},
 {...oldBuild,updated_at:'invalid'},{...oldBuild,updated_at:new Date().toISOString()}])
 assert.equal((await simulate(outage,{latest:()=>build})).requests,0);
assert.equal((await simulate(outage,{},false)).requests,0);
assert.equal((await simulate(outage,{head:()=>'other'})).requests,0);
assert.equal((await simulate([true],{head:()=>'other'})).ok,false);
assert.equal((await simulate([true],{head:()=>{throw Error()}})).ok,false);
assert.match((await simulate(outage,{request:()=>false})).detail,/nebyl přijat/);
assert.match((await simulate(outage,{request:()=>{throw Error()}})).detail,/nelze potvrdit/);

// Mail fixtures are synthetic and never access an inbox.
import {classify,parseMail} from '../js/mail.mjs';
for(const [subject,body,expected] of [
 ['Termín schůzky','', 'important'],['Faktura','Splatnost zítra','important'],
 ['Poptávka na elektroinstalaci','', 'business'],['Invoice','Unsubscribe','business'],
 ['Víkendová sleva','', 'marketing'],['Newsletter','', 'marketing'],
 ['Schůzka','Zadejte heslo pro přístup','suspect'],['Bonus','Claim your prize','suspect'],
 ['Fotky z víkendu','', 'other'],['Payment due','Enter your card number','suspect']
])assert.equal(classify(subject,body).group,expected);
const eml=s=>parseMail(new TextEncoder().encode(s));
const mime=['From: Demo <demo@example.invalid>','Subject: =?UTF-8?Q?Term=C3=ADn?=',
 ' =?UTF-8?Q?_sch=C5=AFzky?=','Content-Type: multipart/mixed; boundary="demo"','',
 '--demo','Content-Type: text/plain','Content-Disposition: attachment','','Claim your prize',
 '--demo','Content-Type: multipart/alternative; boundary=alt','','--alt','Content-Type: text/html','','<b>Ignored</b>',
 '--alt','Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: quoted-printable','','Z=C3=AD=','tra','--alt--','--demo--'];
for(const eol of ['\n','\r\n']){
 const result=eml(mime.join(eol));
 assert.equal(result.subject,'Termín schůzky');
 assert.equal(result.body,'Zítra');
 assert.equal(result.sender,'Demo <demo@example.invalid>');
}
assert.equal(eml('Subject: Example\nContent-Transfer-Encoding: base64\n\nQWhvag==').body,'Ahoj');
assert.equal(eml('Subject: Example\nContent-Type: text/html\n\n<img src="x"><b>Test</b>').body,'Test');
assert.throws(()=>eml('Subject: Attached\nContent-Type: application/pdf\n\nData'));
assert.throws(()=>eml('no headers'));
assert.throws(()=>parseMail(new Uint8Array(2097153)));
assert.doesNotMatch(readFileSync('js/mail.mjs','utf8'),/innerHTML|localStorage|sessionStorage|fetch\(|sendBeacon|XMLHttpRequest/);

import {mountMail} from '../js/mail.mjs';
{
 class Element{
  constructor(tag,text=''){this.tag=tag;this.textContent=text;this.style={};this.children=[]}
  append(n){this.children.push(n)}
  add(n){this.append(n)}
  setAttribute(){}
  replaceChildren(){this.children=[]}
 }
 globalThis.document={createElement:tag=>new Element(tag)};
 globalThis.Option=class extends Element{constructor(text,value){super('option',text);this.value=value}};
 try{
  const root=new Element('div');
  let english=false;
  const panel=mountMail(root,()=>english);
  const [,subject,input,controls,file,status,filter,list]=root.children;
  const [submit,,demo,reset]=controls.children;
  demo.onclick();
  assert.equal(list.children.length,5);
  filter.value='suspect';filter.onchange();
  assert.equal(list.children.length,1);
  const choice=list.children[0].children.at(-1);
  choice.value='other';choice.onchange();
  assert.equal(list.children.length,0);
  reset.onclick();
  subject.value='Faktura';input.value='Splatnost 15. 12.';submit.onclick();
  assert.equal(list.children[0].children.at(-1).value,'important');
  assert.equal(input.value,'');
  english=true;panel.render();assert.equal(submit.textContent,'Classify');
  let finish;
  file.files=[{name:'test.eml',size:45,arrayBuffer:()=>new Promise(resolve=>{finish=resolve})}];
  const pending=file.onchange();
  panel.clear();
  finish(new TextEncoder().encode('Subject: Late\n\nBody'));
  await pending;
  assert.equal(list.children.length,0);
  file.files=[{name:'big.eml',size:2100000},{name:'ok.eml',size:36,arrayBuffer:async()=>new TextEncoder().encode('Subject: <img src=x>\n\nDemo')}];
  await file.onchange();
  assert.equal(list.children[0].children[0].textContent,'<img src=x>');
  assert.match(status.textContent,/Skipped.*1/);
 }finally{delete globalThis.document;delete globalThis.Option}
}
