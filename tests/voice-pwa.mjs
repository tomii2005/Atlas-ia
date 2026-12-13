import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync('index.html','utf8');
const parts=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
const fields={},mics=[],sent=[];
let timer;
const field=id=>fields[id]??={classList:{add(){},remove(){},contains(){return true}},addEventListener(k,f){this[k]=f}};
const document={hidden:false,addEventListener(k,f){this[k]=f}};
class Mic{start(){mics.push(this)}abort(){this.aborted=true}}
const env={voiceRules:{resumeMs:500,silenceRetries:1,networkRetries:1},window:{webkitSpeechRecognition:Mic},document,navigator:{onLine:true},$:field,
  currentUserId:'first',isListening:false,recognition:null,lang:{value:'cs'},isSending:false,
  setTimeout:f=>timer=f,clearTimeout:()=>timer=null,naturalInput:x=>sent.push(x)};
runInNewContext(parts('let voiceLoop=', 'function speakText(')+parts('const SpeechRecognition =','// ODESLÁNÍ Z HLASOVÉHO REŽIMU'),env);
field('voice-handsfree').checked=true;
const start=field('voice-start').click;
const result={results:[[{transcript:'Ahoj'}]]};
start();field('voice-stop').click();
mics[0].onstart();mics[0].onresult(result);
assert.ok(mics[0].aborted);assert.deepEqual(sent,[]);
start();mics[1].onerror({error:'no-speech'});timer();
assert.equal(mics[2].lang,'cs-CZ');
mics[1].onresult(result);assert.deepEqual(sent,[]);
mics[2].onresult({results:[Object.assign([{transcript:'draft'}],{isFinal:false})]});
assert.deepEqual(sent,[]);
mics[2].onresult(result);mics[2].onresult(result);
mics[2].onerror({error:'network'});
assert.ok(!mics[2].aborted);
assert.deepEqual(sent,['Ahoj']);
mics[2].onend();timer();
document.hidden=true;document.visibilitychange();mics[3].onresult(result);
assert.ok(mics[3].aborted);assert.equal(sent.length,1);
document.hidden=false;env.lang.value='en';start();
assert.equal(mics[4].lang,'en-GB');
mics[4].onerror({error:'not-allowed'});assert.equal(timer,null);
assert.match(field('voice-status').textContent,/Allow microphone/);
start();mics.at(-1).onerror({error:'network'});timer();
mics.at(-1).onerror({error:'network'});assert.equal(timer,null);
start();mics.at(-1).onend();timer();mics.at(-1).onend();assert.equal(timer,null);
assert.ok(!html.includes('usage-limit'));
const events={},writes=[];
let offline=false;
const cache={put:async r=>{writes.push(r.url);throw Error('full')},match:async r=>r==='/Atlas-ia/index.html'?'shell':undefined};
runInNewContext(readFileSync('service-worker.js','utf8'),{
 self:{location:{origin:'https://example.org'},addEventListener:(k,f)=>events[k]=f},
 URL,Response,caches:{open:async()=>cache},fetch:async()=>{if(offline)throw Error();return new Response('fresh')}
});
function visit(path,mode='navigate'){
 let response;
 events.fetch({request:{method:'GET',mode,url:'https://example.org/Atlas-ia/'+path},respondWith(p){response=p}});
 return response;
}
assert.equal(await (await visit('?code=dummy')).text(),'fresh');
assert.equal(writes.length,0);
assert.equal(await (await visit('')).text(),'fresh');
assert.equal(writes.length,1);
offline=true;
assert.equal(await visit(''),'shell');
assert.equal(visit('private.json','cors'),undefined);
console.log('Voice and offline mocks passed');

async function requestWith(open,response,path=''){
 const e={};
 runInNewContext(readFileSync('service-worker.js','utf8'),{
  self:{location:{origin:'https://example.org'},addEventListener:(k,f)=>e[k]=f},
  URL,Response,caches:{open},fetch:async()=>response
 });
 let result;
 e.fetch({request:{method:'GET',mode:'navigate',url:'https://example.org/Atlas-ia/'+path},respondWith(p){result=p}});
 return result;
}
const unavailable=async()=>{throw Error('Storage disabled')};
assert.equal(await (await requestWith(unavailable,new Response('live'))).text(),'live');
for(const status of [502,503,504])assert.equal(await requestWith(async()=>cache,new Response('',{status})),'shell');
for(const status of [401,403,404])assert.equal((await requestWith(async()=>cache,new Response('',{status}))).status,status);
assert.equal((await requestWith(async()=>cache,new Response('',{status:503}),'?code=test')).status,503);
assert.equal((await requestWith(async()=>({match:unavailable}),new Response('',{status:503}))).status,503);

const speechEnv={...env,voiceEnabled:true,voiceRate:1,voiceSpeaking:false,voiceEpoch:0,recognition:null,
 SpeechSynthesisUtterance:class {},window:{speechSynthesis:{cancel(){},getVoices(){return []},speak(){throw Error('Playback unavailable')}}},
 stopVoiceLoop(){speechEnv.voiceSpeaking=false; speechEnv.stopped=true}};
runInNewContext(parts('function speakText(','function updateVoiceButtons('),speechEnv);
speechEnv.speakText('Test');
assert.equal(speechEnv.voiceSpeaking,false);
assert.ok(speechEnv.stopped);
assert.match(field('voice-status').textContent,/Playback unavailable/);
