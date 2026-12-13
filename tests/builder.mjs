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
