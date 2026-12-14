import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validate,validateJS,validateCSS,files} from '../builder/guard.mjs';
const read=p=>readFileSync(p,'utf8');
const source=read(files[1]);
validate(files.map(file=>({file,code:read(file)})));
assert.throws(()=>validate([{file:'index.html',code:''}]));
assert.throws(()=>validate([{file:files[0],code:''},{file:files[0],code:''}]));
for(const bad of ['body{color:#ffffff}', '#app .panel{display:none}', '#app .panel{padding:500px}', '#app .panel{background:url(x)}'])assert.throws(()=>validateCSS(bad));
validateCSS('#app .chat-assistant {font-size: 19px !important; color: #aabbcc;}');
for(const bad of ['window.location','fetch("x")','chars.constructor','0;while(true){}','this','chars/*'])assert.throws(()=>validateJS(source.replace('return ','return '+bad+'+')));
const example='export function chatCount(chars,words,lines,limit,en){return chars+" / "+limit+" · "+words+(en?" words":" slov");}\nexport function studioCount(chars,words,lines,limit,en){return chars+" / "+limit;}';
validateJS(example);
const mod=await import('../js/metrics.mjs');
for(const fn of [mod.studioCount,mod.chatCount]){
  for(const [chars,words,lines,limit] of [[0,0,0,8000],[123,27,6,8000],[100000,1000,100,100000]]){
    for(const en of [true,false]){
      const v=fn(chars,words,lines,limit,en);
      assert.ok(typeof v==='string'&&v.includes(String(chars))&&v.includes(String(limit))&&v.length<180&&!/undefined|Infinity|NaN/.test(v));
    }
  }
}
console.log('Builder targets, source grammar and counter tests passed');

import {suites,checkScript,explainFailure} from '../builder/checks.mjs';
for(const [i,name] of suites.entries()){
 const path='tests/'+name+'.mjs';
 assert.ok(checkScript.includes('node '+path+' || exit '+(40+i)));
 assert.equal(explainFailure({status:40+i},true),'selhal test '+path);
}
assert.match(explainFailure({status:40},false),/připravit/);
assert.match(explainFailure({status:125},true),/nespustilo/);
assert.match(explainFailure({code:'ETIMEDOUT'},true),/časový limit/);
assert.match(explainFailure({code:'ENOENT'},true),/Docker/);
assert.match(explainFailure({status:60},true),/doplňkový/);
assert.doesNotMatch(explainFailure({status:1,message:'untrusted'},true),/untrusted/);

import {repair,repairable} from '../builder/checks.mjs';
const draft={id:'123',kind:'code',project:true,changes:[{file:'index.html'}]};
const context={source:{'index.html':'original'}};
let calls=0;
const mockRetry=async body=>{
 calls++;
 assert.equal(body.op,'retry');
 assert.equal(body.id,draft.id);
 assert.deepEqual(JSON.parse(body.source),context);
 assert.deepEqual(JSON.parse(body.invalid),draft.changes);
 assert.match(body.diagnostic,/^project-repair: /);
 return {...draft,changes:[]};
};
for(const error of [{status:125},{code:'ENOENT'},{code:'ETIMEDOUT'},{status:137}]){
 await assert.rejects(repair(draft,context,explainFailure(error,true),mockRetry));
}
assert.equal(calls,0);
const reason=explainFailure({status:40},true);
assert.ok(repairable(reason));
assert.deepEqual((await repair(draft,context,reason,mockRetry)).changes,[]);
assert.equal(calls,1);
for(const change of [{id:'other'},{kind:'undo'},{project:false},{changes:null}]){
 await assert.rejects(repair(draft,context,reason,async()=>({...draft,...change})));
}

import {healthDetail} from '../builder/checks.mjs';
const sample={web:true,matching:true,revision:'a'.repeat(40)};
const summary=healthDetail(sample);
assert.ok(summary.includes('a'.repeat(10))&&!summary.includes('a'.repeat(11)));
assert.match(summary,/odpovídá/);
assert.ok(!summary.includes('Docker'));
assert.ok(summary.includes(String(suites.length)));
assert.match(healthDetail({...sample,matching:false}),/liší/);
assert.match(healthDetail({...sample,web:false}),/není dostupné/);
assert.match(healthDetail({...sample,sandbox:'selhal test'}),/Docker · selhal test/);
assert.equal(healthDetail({...sample,sandbox:'x'.repeat(600)}).length,320);
assert.ok(!healthDetail({...sample,revision:'bad data'}).includes('bad data'));
const withModels=healthDetail({...sample,scenarios:5219,microphone:2388,pairs:10080,ratings:186624,replacements:155520,sandbox:'testy v izolovaném prostředí prošly'});
assert.match(withModels,/scénářů: 5219/);
assert.match(withModels,/dalších scénářů: 10080/);
assert.match(withModels,/Docker · testy v izolovaném prostředí prošly/);
assert.match(withModels,/podle hodnocení: 186624/);
assert.match(withModels,/Náhradní model: 155520/);
