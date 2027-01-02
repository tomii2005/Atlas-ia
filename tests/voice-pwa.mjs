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
  currentUserId:'first',currentConversationId:'thread',editBusy:false,isListening:false,recognition:null,lang:{value:'cs'},isSending:false,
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

const speechEnv={...env,voiceLoop:false,clearPlayback(){},voiceEnabled:true,voiceRate:1,voiceSpeaking:false,voiceEpoch:0,recognition:null,
 SpeechSynthesisUtterance:class {},window:{speechSynthesis:{cancel(){},getVoices(){return []},speak(){throw Error('Playback unavailable')}}},
 stopVoiceLoop(){speechEnv.voiceSpeaking=false; speechEnv.stopped=true}};
runInNewContext(parts('function speakText(','function updateVoiceButtons('),speechEnv);
field('voice-replay').style={};
speechEnv.speakText('Test');
assert.equal(speechEnv.voiceSpeaking,false);
assert.ok(speechEnv.stopped);
assert.match(field('voice-status').textContent,/Playback unavailable/);

// Exercise the actual request builder, including the attachment and draft lifecycle.
const requestFields={'chat-attachment':{files:[{type:'image/png',size:10}],value:'draft.png'},
 'chat-clear-draft':new EventTarget(), 'chat-input':Object.assign(new EventTarget(),{value:'Unsent message'})};
const requests=[];
const requestEnv={setTimeout,clearTimeout,AbortController,conversationGeneration:0,currentUserId:'owner',currentConversationId:'thread',editBusy:false,
 isSending:false,voiceEpoch:1,lang:{value:'cs'},navigator:{onLine:true},document:{hidden:false},
 $:id=>requestFields[id]??={},personalityProfile:{},recentIntent:null,
 recordUsage(){},addChatMessage(){},showThinking:()=>({remove(){}}),updateChatCount(){},
 dispatchActionProposals(){},speakText(){},updateAttachmentInfo(){},loadConversation(){},
 db:{functions:{invoke:async(_,payload)=>{requests.push(payload.body);return {data:{answer:'ok'}}}},
 from:()=>({select(){return this},eq(){return this},maybeSingle(){return {data:null}}})}};
runInNewContext(parts('async function sendChatMessage(', "$('chat-send').addEventListener"),requestEnv);
await requestEnv.sendChatMessage('Hlasová zpráva',true);
assert.equal(requests.length,1);
assert.equal(requests[0].attachment,null);
assert.equal(requests[0].message,'Hlasová zpráva');
assert.equal(requests[0].voice_input,true);
assert.equal(requestFields['chat-input'].value,'Unsent message');
assert.equal(requestFields['chat-attachment'].value,'draft.png');
assert.equal(requestFields['chat-status'].textContent,'');
assert.equal(requestEnv.isSending,false);
requestEnv.FileReader=class{readAsDataURL(){this.result='data:image/png;base64,QQ==';this.onload()}};
await requestEnv.sendChatMessage('Unsent message');
assert.equal(requests[1].attachment.data,'QQ==');
assert.equal(requests[1].voice_input,false);
assert.equal(requestFields['chat-input'].value,'');
assert.equal(requestFields['chat-attachment'].value,'');

// Simulate an engine accepting speak() but never signalling start or failure.
function playback(){
 const queue=new Map(),items=[],fields={};
 const field=id=>fields[id]??={style:{},classList:{remove(){}},value:'1'};
 let id=0;
 const synth={paused:true,speaking:false,pending:false,cancel(){this.speaking=this.pending=false},
  resume(){this.paused=false},getVoices:()=>[{voiceURI:'local',lang:'cs-CZ'}],
  speak(item){assert.equal(this.paused,false);items.push(item)}};
 const ctx={window:{speechSynthesis:synth},SpeechSynthesisUtterance:class{constructor(text){this.text=text}},
  voiceEnabled:true,voiceRate:1,lang:{value:'cs'},currentUserId:'user',currentConversationId:'thread',
  document:{hidden:false},recognition:null,isListening:false,$:field,
  setTimeout(fn,delay){queue.set(++id,{fn,delay});return id},clearTimeout(key){queue.delete(key)}};
 runInNewContext(parts('let voiceLoop=','function updateVoiceButtons('),ctx);
 const advance=delay=>{
  const [key,job]=[...queue].find(([,task])=>task.delay===delay)??[];assert.ok(job);
  assert.equal(job.delay,delay);queue.delete(key);job.fn();
 };
 ctx.speakText('Ahoj');
 return {advance,ctx,items,synth,queue,field};
}
{
 const {ctx,items,queue}=playback();
 const events=[];
 ctx.window.ElioAvatar={start:(text,rate)=>events.push(['start',text,rate]),boundary:index=>events.push(['boundary',index]),stop:()=>events.push(['stop'])};
 items[0].onstart();
 items[0].onboundary({charIndex:2});
 items[0].onend();
 assert.deepEqual(events.filter(e=>e[0]!=='stop'),[['start','Ahoj',1],['boundary',2]]);
 assert.equal(events.at(-1)[0],'stop');
 assert.equal(queue.size,0);
}
{
 const {ctx,items}=playback();
 let stopped=false;
 ctx.window.ElioAvatar={start(){},stop(){stopped=true}};
 items[0].onstart();ctx.stopVoiceLoop();
 assert.ok(stopped);
}
{
 const {advance,items,queue,field}=playback();
 advance(3000);advance(180);
 assert.equal(items.length,2);
 assert.equal(items[0].text,items[1].text);
 assert.ok(items[0].voice);assert.equal(items[1].voice,undefined);
 items[0].onend();items[0].onerror({error:'canceled'});
 advance(3000);
 assert.equal(queue.size,0);
 assert.equal(field('voice-replay').hidden,false);
 field('voice-replay').onclick();
 assert.equal(field('voice-replay').hidden,true);
 assert.equal(items.length,3);items[2].onstart();items[2].onend();
 assert.equal(queue.size,0);
}
for(const action of ['stop','hide','owner','thread','replace']){
 const {ctx,items,advance,queue}=playback();
 advance(3000);
 if(action==='stop')ctx.stopVoiceLoop();
 if(action==='hide')ctx.document.hidden=true;
 if(action==='owner')ctx.currentUserId='new';
 if(action==='thread')ctx.currentConversationId='new';
 if(action==='replace')ctx.speakText('Nová');
 if(['hide','owner','thread'].includes(action))advance(180);
 if(action==='replace'){assert.equal(items[1].text,'Nová');items[1].onend()}
 assert.equal(items.length,action==='replace'?2:1);
 assert.equal(queue.size,0);
}
{
 const {advance,synth,items,queue}=playback();
 synth.speaking=true;advance(3000);
 assert.equal(items.length,1);
 synth.speaking=false;advance(30000);
 assert.equal(queue.size,0);
}
{
 const {items,advance,field,queue}=playback();
 items[0].onerror({error:'voice-unavailable'});advance(180);
 items[1].onerror({error:'not-allowed'});
 assert.equal(queue.size,0);assert.equal(field('voice-replay').hidden,false);
}
{
 const {items,advance,queue,ctx}=playback();
 ctx.speakText('A'.repeat(310));
 items[1].onstart();items[1].onend();
 advance(3000);advance(180);
 assert.equal(items[3].text,'A'.repeat(70));
 items[3].onstart();items[3].onerror({error:'network'});
 assert.equal(queue.size,0);
}

// A working fallback must survive chunk boundaries, but only within this answer.
for(const reason of ['voice-unavailable','language-unavailable','silent']){
 const {items,advance,ctx,queue}=playback();
 const text='A'.repeat(540);
 ctx.speakText(text);
 assert.equal(items[1].voice.voiceURI,'local');
 if(reason==='silent')advance(3000);
 else items[1].onerror({error:reason});
 advance(180);
 for(let i=2;i<=4;i++){
  assert.equal(items[i].voice,undefined);
  assert.equal(items[i].lang,'cs-CZ');
  items[i].onstart();items[i].onend();
 }
 assert.equal(items.slice(2).map(item=>item.text).join(''),text);
 assert.equal(queue.size,0);
 ctx.speakText('Nová odpověď');
 assert.equal(items[5].voice.voiceURI,'local');
 items[5].onstart();items[5].onend();
 assert.equal(queue.size,0);
}

// A failed send must not overwrite edits, re-send, or reload a different thread.
for(const mode of ['failure','edited','cleared','account','thread','voice','attachment','title','reopened','english']){
 const draft='  První řádek\nDruhý řádek  ';
 const input=requestFields['chat-input'],status=requestFields['chat-status'];
 const file=requestFields['chat-attachment'];
 const hooks=new Map();
 for(const el of [input,requestEnv.$('chat-clear-draft')]){
  el.addEventListener=(type,fn)=>hooks.set(type,fn);
  el.removeEventListener=(type,fn)=>{if(hooks.get(type)===fn)hooks.delete(type)};
 }
 input.value=draft;file.files=[];status.textContent='';
 let finish,calls=0,reloads=0;
 Object.assign(requestEnv,{currentConversationId:'thread',currentUserId:'owner',conversationGeneration:1,
  lang:{value:mode==='english'?'en':'cs'},loadConversation(){reloads++}});
 requestEnv.db.functions.invoke=()=>{calls++;return new Promise(done=>finish=done)};
 requestEnv.db.from=()=>{throw Error('title unavailable')};
 const pending=requestEnv.sendChatMessage(mode==='voice'?'Hlas':draft.trim(),mode==='voice');
 assert.equal(calls,1);
 if(mode==='edited'){input.value='Nový koncept';hooks.get('input')?.()}
 if(mode==='cleared')hooks.get('click')?.();
 if(mode==='attachment')file.files=[{type:'image/png'}];
 if(mode==='thread')requestEnv.currentConversationId='another';
 if(mode==='account')requestEnv.currentUserId='another';
 if(mode==='reopened')requestEnv.conversationGeneration++;
 const stale=['thread','account','reopened'].includes(mode);
 if(stale)status.textContent='Other session';
 finish(mode==='title'?{data:{answer:'ok'}}:{error:Error('connection failed')});
 await pending;
 assert.equal(input.value,mode==='edited'?'Nový koncept':['failure','voice','english'].includes(mode)?draft:'',mode);
 if(stale)assert.equal(status.textContent,'Other session');
 if(mode==='title')assert.equal(status.textContent,'');
 if(mode==='english')assert.match(status.textContent,/draft/i);
 if(stale||mode==='title')assert.equal(reloads,0);
 assert.equal(hooks.size,0);assert.equal(calls,1);assert.equal(requestEnv.isSending,false);
}

// Background reconciliation must not switch from hands-free mode to chat.
{
 const views=[],rendered=[];
 const query={select(){return this},eq(){return this},single:()=>({data:{id:'thread'}}),
  order:()=>({data:[{role:'assistant',content:'Reply'}]})};
 const ctx={conversationGeneration:0,currentUserId:'owner',db:{from:()=>query},
  $:()=>({}),clearChat(){},addChatMessage:(_,text)=>rendered.push(text),showView:v=>views.push(v)};
 runInNewContext(parts('async function loadConversation(', 'async function loadLatestConversation('),ctx);
 await ctx.loadConversation('thread',true);
 assert.deepEqual(rendered,['Reply']);assert.deepEqual(views,[]);
 await ctx.loadConversation('thread');
 assert.deepEqual(views,['chat']);
}

// Exercise the actual utterances, including punctuation heard by system TTS.
{
 const {ctx,items,synth,field}=playback();
 const basic={voiceURI:'basic',lang:'cs-CZ'},better={voiceURI:'better',lang:'cs-CZ',name:'Zuzana (Enhanced)',localService:true};
 synth.getVoices=()=>[basic,{...better,localService:false,voiceURI:'remote'},better];
 function check(input,expected){
  ctx.speakText(input);
  const item=items.at(-1);
  assert.equal(item.text,expected);
  item.onstart();item.onend();
  return item;
 }
 assert.equal(check('Ahoj, tady E.L.IO. Jak se máš?','Ahoj, tady Elio. Jak se máš?').voice,better);
 field('voice-choice').value='basic';
 assert.equal(check('E.L.IO. umí např. číst.','Elio umí například číst.').voice,basic);
 check('1 Kč, 2 Kč, 4 Kč a 1 500 Kč.','jedna koruna, dvě koruny, 4 koruny a 1500 korun.');
 check('1 %, 3 %, 25 %, 2,5 kg, 18 °C a 2 km.','jedno procento, 3 procenta, 25 procent, 2,5 kilogramu, 18 stupňů Celsia a dva kilometry.');
 check('-2 °C','minus dva stupně Celsia');
 check('- 2 kg','dva kilogramy.');
 check('Teplota −5 °C, 5-10 km','Teplota minus 5 stupňů Celsia, 5-10 km');
 check('90 km/h, 3 km², 2.5 kg','90 km/h, 3 km², 2.5 kg');
 check('## Nákup\n- **Chléb**\n- [Mléko](https://example.org/a)','Nákup.\nChléb.\nMléko.');
 ctx.lang.value='en';
 check('5 kg and 3%.','5 kg and 3%.');
}
{
 const {ctx,items}=playback();
 const start='slovo '.repeat(24)+'dál, ';
 const long=start+'další '.repeat(28)+'konec.';
 ctx.speakText(long);
 assert.equal(items[1].text,start);
 items[1].onend();
 assert.equal(items[1].text+items[2].text,long);
 items[2].onend();
}

// A chat retry uses speakText directly, unlike the voice screen replay button.
for(const retry of ['chat','voice','stop']){
 const {ctx,items,field}=playback();
 items[0].onerror({error:'not-allowed'});
 const chat=field('chat-status'),voice=field('voice-status');
 assert.match(chat.textContent,/Přečíst/);
 assert.match(voice.textContent,/Přehrát/);
 if(retry==='chat'){
  ctx.speakText('Ahoj',true);
  items[1].onstart();items[1].onend();
  assert.equal(chat.textContent,'');
  assert.equal(voice.textContent,'');
 }else{
  chat.textContent='Koncept je příliš dlouhý.';
  if(retry==='voice')field('voice-replay').onclick();
  else ctx.stopVoiceLoop();
  assert.equal(chat.textContent,'Koncept je příliš dlouhý.');
  assert.equal(voice.textContent,'');
 }
 assert.ok(field('voice-replay').hidden);
}

// Resolve the actual versioned avatar URLs so an asset rename cannot silently
// disable offline recovery. Use an isolated cache with synthetic responses.
{
 const script=html.match(/src="([^"]+\/living-avatar\.js\?[^"]+)"/)[1];
 const portrait=readFileSync('js/living-avatar.js','utf8').match(/portrait\.src='([^']+)'/)[1];
 const assets=[script,portrait];
 const origin='https://example.org';
 const stored=new Map(),handlers={};
 let online=true,activated=false,broken=true,override=null;
 const cache={
  addAll:async paths=>{assert.ok(paths.includes('/Atlas-ia/index.html'));assert.ok(!paths.some(p=>assets.includes(p)))},
  put:async(req,res)=>stored.set(typeof req==='string'?req:new URL(req.url).pathname+new URL(req.url).search,res),
  match:async req=>stored.get(new URL(req.url).pathname+new URL(req.url).search)?.clone()
 };
 runInNewContext(readFileSync('service-worker.js','utf8'),{
  self:{location:{origin},addEventListener:(k,f)=>handlers[k]=f,skipWaiting(){activated=true}},
  URL,Response,AbortController,setTimeout,clearTimeout,caches:{open:async()=>cache},
  fetch:async req=>{
   if(!online)throw Error('offline');
   const url=new URL(req.url||req,origin);
   const path=url.pathname+url.search;
   assert.ok(assets.includes(path));
   if(override)return override;
   if(broken&&path===portrait)return new Response('unavailable',{status:503});
   return new Response(path,{headers:{'Content-Type':path===portrait?'image/png':'application/javascript'}});
  }
 });
 async function install(){
  const pending=[];handlers.install({waitUntil:p=>pending.push(p)});await Promise.all(pending);
 }
 function asset(path){
  let answer;
  handlers.fetch({request:{method:'GET',mode:'no-cors',url:origin+path},respondWith:p=>answer=p});
  return answer;
 }
 await install();
 assert.ok(activated);
 assert.ok(!stored.has(portrait));
 assert.ok(stored.has(script),'Avatar script missing after optional image failed');
 broken=false;
 assert.equal(await (await asset(portrait)).text(),portrait);
 online=false;
 for(const path of assets){
  assert.equal(await (await asset(path)).text(),path);
  assert.equal(asset(path+'&code=dummy'),undefined);
 }
 online=true;broken=true;
 assert.equal(await (await asset(portrait)).text(),portrait);
 broken=false;
 for(const headers of [{'Content-Type':'text/html'},{'Content-Type':'image/png','Cache-Control':'no-store'}]){
  override=new Response('unexpected',{headers});
  await asset(portrait);
  assert.equal(await stored.get(portrait).clone().text(),portrait);
 }
 override=null;
 stored.clear();
 await install();assert.equal(stored.size,2);
 console.log('Offline avatar, partial install and recovery passed');
}

// Exercise portrait playback with the real speech callbacks and synthetic pixels.
{
 const {ctx,items,field}=playback();
 let now=100,frame,painted,patch,portrait,eyeDraws=0;
 const lids=[],brows=[];
 const motion={matches:false};
 const paint={
  drawImage(){},
  getImageData(x,y,w,h){
   const data=new Uint8ClampedArray(w*h*4);
   if(w===543)for(let i=0;i<w*h;i++){
    const row=Math.floor(i/w);
    data[4*i]=row>=303&&row<=320?255:0;
    data[4*i+1]=row%256;
    data[4*i+2]=i%w%256;
   }
   return {data};
  },
  createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
  putImageData(data,left,top){
   if(top===288)patch=data.data;
   if(top===230&&left===116){
    lids.push(data.data[(82*143+71)*4]);
    brows.push(data.data[(44*143+71)*4+1]);
   }
  }
 };
 let waiting=false,hearing=false;
 const strokes=[];
 const screen={beginPath(){},arc(){},lineTo(){},moveTo(){},fill(){},
  stroke(){strokes.push(this.strokeStyle)},save(){},restore(){},translate(){},rotate(){},scale(){},clearRect(){},
  drawImage(image,x,y){
   if(y===230)eyeDraws++;
   else painted=image;
  }};
 let canvases=0;
 function element(){
  return {style:{},append(){},before(){},getClientRects:()=>[1],offsetWidth:300,offsetHeight:400,
   addEventListener(){},classList:{contains:()=>hearing},getContext:()=>canvases++?paint:screen};
 }
 const nodes={};
 const env={window:ctx.window,document:{querySelector:q=>waiting&&q==='.elio-thinking',hidden:false,createElement:element,addEventListener(){},
  getElementById:id=>id==='living-avatar'?null:(nodes[id]??=element())},
  Image:class{constructor(){portrait=this;this.complete=true;this.naturalWidth=1086;this.naturalHeight=1448}},
  Path2D:class{},MutationObserver:class{observe(){}},matchMedia:()=>motion,
  performance:{now:()=>now},requestAnimationFrame:fn=>{frame=fn;return 1}};
 runInNewContext(readFileSync('js/living-avatar.js','utf8'),env);
 const tick=()=>{now+=36;frame(now);return painted};
 assert.equal(tick(),portrait);
 assert.equal(strokes.length,0);
 assert.equal(lids[0],255);
 hearing=true;tick();assert.equal(strokes.pop(),'#36ffd3');
 assert.ok(brows.at(-1)>brows[0],'Listening lifts the brow');
 hearing=false;waiting=true;tick();assert.equal(strokes.pop(),'#c28aff');
 assert.ok(brows.at(-1)<brows[1],'Thinking relaxes the raised brow');
 items[0].onstart();
 assert.notEqual(tick(),portrait);
 assert.equal(strokes.pop(),'#43dcff');
 waiting=false;strokes.length=0;
 assert.ok(patch.some(v=>v>0));
 items[0].onpause();assert.equal(tick(),portrait);assert.equal(strokes.length,0);
 items[0].onresume();assert.notEqual(tick(),portrait);
 items[0].onend();assert.equal(tick(),portrait);
 ctx.speakText('Má ústa.');
 const next=items.at(-1);
 next.onstart();assert.equal(tick(),portrait);
 next.onboundary({charIndex:1});assert.notEqual(tick(),portrait);
 const wide=patch.filter(v=>v===255).length;
 next.onboundary({charIndex:3});tick();
 assert.ok(patch.filter(v=>v===255).length<wide);
 const beforeReduced=eyeDraws;
 strokes.length=0;motion.matches=true;assert.equal(tick(),portrait);assert.equal(strokes.length,0);
 assert.equal(eyeDraws,beforeReduced);
 motion.matches=false;ctx.stopVoiceLoop();next.onboundary({charIndex:1});
 assert.equal(tick(),portrait);
 for(let i=0;i<110&&lids.at(-1)>0;i++)tick();
 assert.equal(lids.at(-1),0,'Eyelid covers the iris');
 for(let i=0;i<7;i++)tick();
 assert.equal(lids.at(-1),255,'Eyelid opens after the blink');
 console.log('Portrait speech, mouth shapes, pause, stop and reduced motion passed');
}

// A missing end event must not stall the next sentence or duplicate it.
{
 const {ctx,items,synth,advance,queue}=playback();
 const first='První věta je připravená. ';
 const rest='Ještě jedna věta. '+'Další slova '.repeat(22);
 ctx.speakText(first+rest);
 assert.equal(items[1].text,first);
 synth.speaking=true;items[1].onstart();
 advance(400);synth.speaking=false;
 synth.paused=true;advance(400);advance(400);
 assert.equal(items.length,2);
 synth.paused=false;advance(400);synth.pending=true;advance(400);
 assert.equal(items.length,2);
 synth.pending=false;advance(400);advance(400);
 assert.equal(items.length,3);
 items[1].onend();assert.equal(items.length,3);
 items[2].onstart();ctx.stopVoiceLoop();items[2].onend();
 assert.equal(items.length,3);assert.equal(queue.size,0);
}
{
 const {ctx,items}=playback();
 ctx.speakText('Tento termín je 15. 12. 2026. Potom následuje schůzka. '+'Text '.repeat(60));
 assert.equal(items[1].text,'Tento termín je 15. 12. 2026. ');
 ctx.stopVoiceLoop();
}
{
 const title=requestEnv.$('conversation-title');
 title.textContent='Original';
 let finish,reads=0;
 requestEnv.currentUserId='owner';requestEnv.currentConversationId='thread';
 requestEnv.db.from=()=>({select(){return this},eq(){return this},maybeSingle(){
  reads++;return new Promise(done=>finish=done);
 }});
 requestEnv.db.functions.invoke=async()=>({data:{answer:'ok',conversation_title:'Current'}});
 await requestEnv.sendChatMessage('First',true);
 assert.equal(reads,0);assert.equal(title.textContent,'Current');
 requestEnv.db.functions.invoke=async()=>({data:{answer:'ok'}});
 const sent=requestEnv.sendChatMessage('Second',true);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(reads,1);assert.equal(requestEnv.isSending,false);
 requestEnv.currentConversationId='another';
 finish({data:{title:'Late'}});await sent;
 assert.equal(title.textContent,'Current');
}

// A system pause must not consume the speech watchdog or advance the next chunk.
for(const notified of [true,false,"missing-resume"]){
 const {ctx,synth,items,queue,advance,field}=playback();
 synth.speaking=true;
 items[0].onstart();
 synth.paused=true;
 if(notified)items[0].onpause();
 advance(30000);
 assert.equal(field('voice-replay').hidden,true,'Pause reported as playback failure');
 assert.equal(items.length,1);
 synth.paused=false;
 if(notified===true)items[0].onresume();
 advance(400);
 synth.speaking=false;
 advance(400);advance(400);
 assert.equal(queue.size,0);
 assert.equal(items.length,1);
}
{
 const {ctx,items,synth,queue}=playback();
 synth.speaking=true;items[0].onstart();items[0].onpause();
 ctx.stopVoiceLoop();items[0].onresume();
 assert.equal(queue.size,0);
}
{
 const {items,synth,advance,field}=playback();
 synth.speaking=true;items[0].onstart();
 advance(30000);
 assert.equal(field('voice-replay').hidden,false,'A real stall must still offer retry');
}
console.log('Long pause, missing resume, cancellation and stalled playback passed');

{
 const calls=[];
 let unlocked=false,gesture=true;
 const ui={};
 const field=id=>ui[id]??={style:{},value:'1',classList:{add(){},remove(){}},addEventListener(k,f){this[k]=f}};
 const synth={getVoices:()=>[],speak(item){
   if(gesture){assert.equal(item.volume,0);assert.equal(item.text.trim(),'');unlocked=true;calls.push('silent')}
   else if(!unlocked)item.onerror({error:'not-allowed'});
   else {calls.push(item.text);item.onstart();item.onend()}
 },cancel(){calls.push('cancel')}};
 class Recognition{start(){calls.push('mic')}abort(){}}
 const ctx={window:{speechSynthesis:synth,webkitSpeechRecognition:Recognition},
 SpeechSynthesisUtterance:class{constructor(text){this.text=text}},
 document:{hidden:false,addEventListener(){}},navigator:{onLine:true},voiceEnabled:true,voiceRate:1,
 lang:{value:'cs'},currentUserId:'user',currentConversationId:'thread',recognition:null,isListening:false,
 isSending:false,editBusy:false,$:field,setTimeout(){},clearTimeout(){}};
 runInNewContext(parts('let voiceLoop=','function updateVoiceButtons(')+parts('const SpeechRecognition =','// ODESLÁNÍ Z HLASOVÉHO REŽIMU'),ctx);
 gesture=false;
 ctx.speakText('Bez aktivace');
 assert.equal(field('voice-replay').hidden,false);
 const staleReplay=field('voice-replay').onclick;
 calls.length=0;
 gesture=true;
 field('voice-start').click();
 assert.deepEqual(calls,['silent','cancel','mic']);
 assert.equal(field('voice-replay').hidden,true,'An old retry must disappear when listening again');
 gesture=false;
 staleReplay();
 assert.deepEqual(calls,['silent','cancel','mic']);
 ctx.speakText('Ahoj');
 assert.equal(calls.at(-1),'Ahoj');
 assert.equal(field('voice-replay').hidden,true);
 ctx.prepareVoiceOutput('cs-CZ');
 assert.equal(calls.filter(x=>x==='silent').length,1);
 ctx.startListening(false);
 assert.equal(calls.at(-1),'mic');
}
console.log('First tap and automatic speech passed');

// A synthesis failure must never prevent starting recognition. Automatic
// restarts must not touch the output queue even before the first answer.
for(const mode of ['auto','busy','disabled','throw','unavailable']){
 const calls=[];
 const synth={get speaking(){if(mode==='throw')throw Error('audio not ready');return mode==='busy'},
   speak(){calls.push('speech')},cancel(){calls.push('cancel')}};
 class Recognition{start(){calls.push('mic')}}
 const ctx={window:{speechSynthesis:mode==='unavailable'?null:synth,webkitSpeechRecognition:Recognition},
  SpeechSynthesisUtterance:class{},document:{hidden:false,addEventListener(){}},navigator:{onLine:true},
  voiceEnabled:mode!=='disabled',lang:{value:'cs'},currentUserId:'user',currentConversationId:'thread',
  recognition:null,isListening:false,isSending:false,$:()=>({addEventListener(){}}),clearTimeout(){}};
 runInNewContext(parts('let voiceLoop=','function updateVoiceButtons(')+parts('const SpeechRecognition =','// ODESLÁNÍ Z HLASOVÉHO REŽIMU'),ctx);
 ctx.startListening(mode!=='auto');
 assert.deepEqual(calls,['mic'],mode);
}
console.log('First tap isolation and stale replay cancellation passed');

// A blocked first answer must suspend hands-free until the user retries.
// A chat replay, a stopped session or a changed view must never open the mic.
for(const mode of ['retry','off','chat','stop','leave','again','hidden','other','single','stopDuring','leaveDuring']){
 const {ctx,items,field,queue,advance}=playback();
 let starts=0,active=true;
 ctx.voiceRules={resumeMs:500};ctx.isSending=false;
 ctx.startListening=manual=>{assert.equal(manual,false);starts++};
 field('voice-handsfree').checked=true;
 field('view-voice').classList.contains=name=>active&&name==='active';
 if(mode!=='single')runInNewContext('voiceLoop=true',ctx);
 items[0].onerror({error:'not-allowed'});
 const button=field('voice-replay'),retry=button.onclick;
 assert.equal(queue.size,0);
 if(mode==='off')field('voice-handsfree').checked=false;
 if(mode==='leave')active=false;
 if(mode==='hidden')ctx.document.hidden=true;
 if(mode==='other')ctx.currentConversationId='another';
 if(mode==='stop')ctx.stopVoiceLoop();
 if(mode==='chat')ctx.speakText('Ahoj',true);
 else retry();
 if(['stop','hidden','other'].includes(mode)){
  assert.equal(items.length,1);assert.equal(queue.size,0);continue;
 }
 if(mode==='again'){
  items[1].onerror({error:'not-allowed'});
  assert.equal(queue.size,0);assert.equal(button.hidden,false);continue;
 }
 items[1].onstart();
 if(mode==='stopDuring')ctx.stopVoiceLoop();
 if(mode==='leaveDuring')active=false;
 assert.equal(starts,0);
 items[1].onend();items[1].onend();
 if(mode==='retry'||mode==='leaveDuring')advance(500);
 assert.equal(starts,mode==='retry'?1:0,mode);
 assert.equal(queue.size,0,mode);
}
console.log('Hands-free replay and microphone consent checks passed');

// Simulate a recognizer that reports speech end but never delivers a result.
for(const mode of ['timeout','late','resume','stop','empty','thread','sync','auto','error']){
 const tasks=new Map(),output=[],devices=[],controls={};
 let seq=0,stops=0;
 const get=id=>controls[id]??={checked:false,classList:{add(){},remove(){},contains(){return true}},addEventListener(k,f){this[k]=f}};
 class Device{
  start(){devices.push(this)}
  abort(){this.aborted=true}
  stop(){stops++;if(mode==='sync'){this.onresult(result);this.onend()}}
 }
 const ctx={...env,window:{webkitSpeechRecognition:Device},document:{hidden:false,addEventListener(){}},
  recognition:null,isListening:false,lang:{value:'cs'},$:get,naturalInput:text=>output.push(text),
  setTimeout(fn,delay){tasks.set(++seq,{fn,delay});return seq},clearTimeout(key){tasks.delete(key)}};
 const tick=delay=>{
  const task=[...tasks].find(([,t])=>t.delay===delay);
  assert.ok(task,'Missing '+delay+' ms timer in '+mode);
  tasks.delete(task[0]);task[1].fn();
 };
 runInNewContext(parts('let voiceLoop=','function speakText(')+parts('const SpeechRecognition =','// ODESLÁNÍ Z HLASOVÉHO REŽIMU'),ctx);
 get('voice-handsfree').checked=mode==='auto';
 get('voice-start').click();
 const mic=devices[0];
 mic.onstart();mic.onspeechend();mic.onspeechend();
 assert.equal(tasks.size,1,mode);
 if(mode==='resume'){mic.onspeechstart();mic.onresult(result)}
 else if(mode==='stop'){get('voice-stop').click();mic.onresult(result)}
 else if(mode==='empty'){mic.onend();assert.match(get('voice-status').textContent,/Neslyšel/)}
 else if(mode==='error'){mic.onerror({error:'not-allowed'});assert.match(get('voice-status').textContent,/Povol/)}
 else{
  if(mode==='thread')ctx.currentConversationId='changed';
  tick(2000);
  assert.equal(stops,mode==='thread'?0:1);
  if(mode==='late'){mic.onresult(result);mic.onresult(result)}
  if(mode==='timeout'||mode==='auto'){
   tick(8000);
   assert.ok(mic.aborted);assert.equal(ctx.isListening,false);
   assert.match(get('voice-status').textContent,/Přepis/);
   mic.onresult(result);mic.onend();
   if(mode==='auto'){tick(500);assert.equal(devices.length,2);get('voice-stop').click()}
  }
 }
 assert.equal(tasks.size,0,mode);
 assert.deepEqual(output,['resume','late','sync'].includes(mode)?['Ahoj']:[],mode);
}
console.log('Speech-end deadline, late results, pauses and cancellation passed');

{
 const first='Mlha vzniká ochlazením vzduchu.',answer=first+' Poté se sráží voda.';
 for(const when of ['before','after','stop']){
  const {ctx,items}=playback(),stream={};
  ctx.speakText(first,false,null,stream);
  const opening=items.at(-1);
  assert.equal(opening.text,first);
  if(when==='before')stream.finish(answer);
  opening.onend();
  if(when==='stop'){ctx.stopVoiceLoop();assert.equal(stream.finish,null);assert.equal(items.length,2);continue}
  if(when==='after'){assert.equal(items.length,2);stream.finish(answer)}
  assert.equal(items.length,3);assert.equal(items.at(-1).text.trim(),'Poté se sráží voda.');
  items.at(-1).onend();assert.equal(stream.finish,null);
 }
 const ctx={TextDecoder,setTimeout,clearTimeout,lang:{value:'cs'}};
 runInNewContext(parts('async function readChatStream(', "$('chat-send').addEventListener"),ctx);
 const seen=[];
 const bytes=new TextEncoder().encode('data: '+JSON.stringify({preview:first})+'\n\ndata: '+JSON.stringify({final:{answer}})+'\n\n');
 const result=await ctx.readChatStream(new Response(new ReadableStream({start(c){
  for(const byte of bytes)c.enqueue(Uint8Array.of(byte));c.close();
 }})),value=>seen.push(value));
 assert.deepEqual(seen,[first]);assert.equal(result.answer,answer);
 await assert.rejects(ctx.readChatStream(new Response(''),()=>{}),/přerušila/);
}
console.log('Streaming speech continuation, cancellation and split UTF-8 frames passed');
{
 const first='Mlha vzniká ochlazením vzduchu.',answer=first+' Poté se sráží voda.';
 const second=answer,full=second+' Vznikají kapičky.';
 const bubble={remove(){}},spoken=[],shown=[];
 const env={...requestEnv,TextDecoder,ReadableStream,setTimeout,clearTimeout,showThinking:()=>bubble,
  addChatMessage:(_,text)=>shown.push(text),
  speakText(text,force,timing,stream){
   spoken.push(text);env.voiceEpoch++;
   stream.append=value=>spoken.push(value.slice(text.length));
   stream.finish=value=>{spoken.push(value.slice(second.length));stream.done=true};
  },
  db:{functions:{async invoke(_,request){
   assert.equal(request.body.stream,true);
   const events=[{preview:first},{preview:second},{preview:second},{preview:first},
     {final:{answer:full,conversation_title:'Test'}}];
   return {data:new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''))};
  }}}
 };
 runInNewContext(parts('async function sendChatMessage(', "$('chat-send').addEventListener"),env);
 await env.sendChatMessage('Jak vzniká mlha?',true);
 assert.equal(bubble.textContent,second+' …');assert.deepEqual(shown,['Jak vzniká mlha?',full]);
 assert.equal(spoken.join(''),full);assert.equal(spoken.length,3);assert.equal(env.isSending,false);
}
{
 const {ctx,items}=playback(),stream={};
 const first='První celá věta.',second=first+' Druhá celá věta.',third=second+' Třetí celá věta.';
 ctx.speakText(first,false,null,stream);
 items.at(-1).onend();
 stream.append(second);
 assert.equal(items.at(-1).text.trim(),'Druhá celá věta.');
 stream.append(third);
 assert.equal(items.length,3); // Never start another utterance over an active one.
 items.at(-1).onend();
 assert.equal(items.at(-1).text.trim(),'Třetí celá věta.');
 items.at(-1).onend();
 stream.finish(third);
 assert.equal(items.length,4);assert.equal(stream.append,null);
}
console.log('Multiple streamed sentences and queue draining passed');

{
 const first='**Motor** (4 takty)',answer=first+' spaluje palivo.';
 const frames=[],spoken=[],shown=[];
 const bubble={set textContent(text){frames.push(text)},remove(){}};
 const env={...requestEnv,TextDecoder,ReadableStream,setTimeout,clearTimeout,showThinking:()=>bubble,
  addChatMessage:(_,text)=>shown.push(text),speakText:text=>spoken.push(text),
  db:{functions:{async invoke(_,request){
   assert.equal(request.body.stream_text,true);
   const events=[{delta:first},{delta:answer.slice(first.length)},{final:{answer,conversation_title:'Test'}}];
   return {data:new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''))};
  }}}
 };
 runInNewContext(parts('async function sendChatMessage(', "$('chat-send').addEventListener"),env);
 await env.sendChatMessage('Jeste jednou',false);
 assert.deepEqual(frames,[first+' …',answer+' …']);
 assert.deepEqual(spoken,[answer]);assert.deepEqual(shown,['Jeste jednou',answer]);
}

// Equal incremental chunks can be real speech, e.g. laughter.
{
 let deadlines=0;
 const ctx={TextDecoder,setTimeout:()=>++deadlines,clearTimeout(){},lang:{value:'cs'}};
 runInNewContext(parts('async function readChatStream(', "$('chat-send').addEventListener"),ctx);
 const frames=[{delta:'ha'},{delta:'ha'},{final:{answer:'haha'}}],seen=[];
 const response=new Response(frames.map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''));
 await ctx.readChatStream(response,()=>{},value=>seen.push(value));
 assert.deepEqual(seen,['ha','haha']);
 assert.equal(deadlines,3);
}

// An open response can stop delivering bytes without EOF. Even cancellation
// can stay pending when the underlying transport is unresponsive.
for(const mode of ['idle','edited','success']){
 const timers=new Map(),shown=[];
 let id=0,controller,cancels=0,sends=0,removed=false,aborted=false;
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 const draft='Jak funguje motor?';
 const input=requestFields['chat-input'];
 input.value=draft;
 requestFields['chat-attachment'].files=[];
 const response=new Response(new ReadableStream({
  start(c){controller=c},
  cancel(){cancels++;return new Promise(()=>{})}
 }));
 const push=event=>controller.enqueue(new TextEncoder().encode('data: '+JSON.stringify(event)+'\n\n'));
 const env={...requestEnv,TextDecoder,ReadableStream,lang:{value:'cs'},
  setTimeout(fn,ms){timers.set(++id,{fn,ms});return id},clearTimeout(key){timers.delete(key)},
  showThinking:()=>({remove(){removed=true}}),addChatMessage:(role,text)=>shown.push(text),
  speakText(text,force,timing,stream){stream.abort=()=>{aborted=true};stream.finish=()=>{stream.done=true}},
  loadConversation(){return new Promise(()=>{})},
  db:{functions:{async invoke(){sends++;return {data:response}}}}
 };
 runInNewContext(parts('async function sendChatMessage(', "$('chat-send').addEventListener"),env);
 const pending=env.sendChatMessage(draft);
 await tick();
 assert.equal(timers.size,1,'waiting for first stream frame needs a deadline');
 const initial=id;
 push({preview:'Motor spaluje palivo.'});await tick();
 assert.ok(!timers.has(initial));assert.equal(timers.size,1);
 // Cumulative speech previews are sometimes repeated or arrive out of order.
 const deadline=id;
 for(const preview of ['Motor spaluje palivo.','Motor','Jiná a mnohem delší odpověď.',true]){
  push({preview});await tick();
  assert.equal(id,deadline,'Ignored preview must not extend the idle deadline');
 }
 push({delta:true});await tick();
 assert.equal(id,deadline,'Invalid delta must not extend the idle deadline');
 if(mode==='success'){
  const answer='Motor spaluje palivo. Vzniká teplo.';
  push({preview:answer});await tick();
  assert.ok(id>deadline&&!timers.has(deadline),'New preview must renew the deadline');
  push({final:{answer,conversation_title:'Test'}});
 }
 else{
  if(mode==='edited')input.value='Nová zpráva';
  const timer=timers.get(id);
  assert.equal(timer.ms,75000);timer.fn();
 }
 await tick();
 assert.equal(env.isSending,false);
 await pending;
 assert.equal(timers.size,0);assert.equal(cancels,1);assert.equal(sends,1);
 assert.ok(removed);assert.equal(aborted,mode!=='success');
 for(const key of ['chat-send','chat-mic','new-chat'])assert.equal(requestFields[key].disabled,false);
 assert.equal(input.value,mode==='edited'?'Nová zpráva':mode==='idle'?draft:'');
 assert.deepEqual(shown,mode==='success'?[draft,'Motor spaluje palivo. Vzniká teplo.']:[draft]);
 if(mode!=='success')assert.match(requestFields['chat-status'].textContent,/75/);
}
console.log('Stream idle timeout, pending cancellation, draft safety and normal completion passed');

// A failed preview must never be offered as a replay of the whole answer.
for(const mode of ['complete','interrupted','replaced','stopped','reopened','hidden']){
 const {ctx,items,field}=playback();
 const preview='Motor spaluje palivo.',answer=preview+' Tím vzniká teplo.';
 let controller;
 const response=new Response(new ReadableStream({start(c){controller=c}}));
 const send=event=>controller.enqueue(new TextEncoder().encode('data: '+JSON.stringify(event)+'\n\n'));
 Object.assign(ctx,{
  TextDecoder,ReadableStream,navigator:{onLine:true},editBusy:false,isSending:false,
  conversationGeneration:1,personalityProfile:{},recentIntent:null,
  recordUsage(){},addChatMessage(){},showThinking:()=>({remove(){}}),
  dispatchActionProposals(){},loadConversation(){},db:{functions:{async invoke(){return {data:response}}}}
 });
 field('voice-handsfree').checked=true;
 field('view-voice').classList.contains=()=>true;
 runInNewContext('voiceLoop=true',ctx);
 runInNewContext(parts('async function sendChatMessage(', "$('chat-send').addEventListener"),ctx);
 const pending=ctx.sendChatMessage('Jak funguje motor?',true);
 send({preview});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(items.at(-1).text,preview);
 items.at(-1).onerror({error:'not-allowed'});
 const replay=field('voice-replay');
 assert.equal(replay.hidden,true,'Do not replay provisional speech');
 assert.equal(replay.onclick,null);
 if(mode==='stopped')ctx.stopVoiceLoop();
 if(mode==='reopened')ctx.conversationGeneration++;
 if(mode==='hidden')ctx.document.hidden=true;
 if(mode!=='interrupted')send({final:{answer:mode==='replaced'?'Odpověď není dostupná.':answer,conversation_title:'Test'}});
 controller.close();
 await pending;
 assert.equal(items.length,2);
 if(mode==='complete'){
  assert.equal(replay.hidden,false);
  assert.match(replay.textContent,/pokračovat/);
  replay.onclick();
  assert.equal(items.at(-1).text,answer);
 }else{
  assert.equal(replay.hidden,true,mode);
  assert.equal(replay.onclick,null);
 }
}
console.log('Stream replay waits for a matching final answer and respects cancellation');

// Exercise the software renderer on a synthetic texture with a narrow vertical
// stripe. At an angle the nose must travel farther than the forehead.
{
 let pixels;
 const w=320,h=400,source=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=158;x<=161;x++)source[(y*w+x)*4]=source[(y*w+x)*4+3]=255;
 const paint={clearRect(){},getImageData(){return {data:source}}};
 const screen={createImageData:()=>({data:new Uint8ClampedArray(source.length)}),
  putImageData(image){pixels=image.data}};
 const events={},host={addEventListener(k,f){events[k]=f},
  getBoundingClientRect:()=>({left:0,top:0,width:w,height:h})};
 const ctx={host,screen,performance:{now:()=>100},reduced:{matches:false},
  document:{createElement:()=>({getContext:()=>paint})}};
 const script=readFileSync('js/living-avatar.js','utf8');
 runInNewContext(script.slice(script.indexOf('const ease='),script.indexOf('let focus='))+
  script.slice(script.indexOf('function faceDepth('),script.indexOf('let relief,'))+
  'this.model=reliefRenderer();this.pose=turn;',ctx);
 assert.ok(ctx.faceDepth(0,26)>ctx.faceDepth(50,26)+20);
 assert.ok(ctx.faceDepth(50,0)>ctx.faceDepth(120,0));
 const centre=y=>{
  let sum=0,mass=0;
  for(let x=0;x<w;x++){
   const red=pixels[(y*w+x)*4];
   if(red>100){sum+=red*x;mass+=red}
  }
  assert.ok(mass>550);return sum/mass;
 };
 for(const sign of [0,1,-1]){
  ctx.model.render({yaw:sign*.2,pitch:0},0);
  if(!sign)assert.ok(Math.abs(centre(226)-159.5)<.2);
  else assert.ok(sign*(centre(226)-centre(80))>3);
 }
 // Rear contour must stay rounded below the ears. Check the actual lower
 // silhouette during speech at both tilt limits, including the chin pole.
 assert.ok(ctx.skullPoint(Math.PI,298).z < -75);
 assert.ok(ctx.skullPoint(Math.PI,344).z < -30);
 for(const yaw of [-Math.PI/2,0,Math.PI/2,3*Math.PI/4,Math.PI]){
  for(const pitch of [-.115,.115]){
   ctx.model.render({yaw,pitch},1);
   let bottom=0;
   for(let y=275;y<h;y++){
    const row=pixels.subarray(y*w*4,(y+1)*w*4).filter((n,i)=>i%4===3);
    const left=row.indexOf(255);
    if(left<0)continue;
    bottom=y;
    assert.ok(row.slice(left,row.lastIndexOf(255)+1).every(n=>n===255),'Gap below jaw '+[yaw,pitch,y]);
   }
   assert.ok(bottom>350&&bottom<h-4,'Cropped chin '+[yaw,pitch,bottom]);
  }
 }
 events.pointerdown({clientX:w,clientY:0});
 assert.equal(ctx.pose.x,1);assert.equal(ctx.pose.y,-1);
 const aim=ctx.headAngles(180,{x:0,nod:0},null);
 assert.ok(aim.yaw>0&&aim.pitch<0);
 events.pointermove({clientX:w/2,clientY:h/2});
 assert.equal(ctx.pose.inspect,-Math.PI);
 events.pointerup({});
 ctx.headAngles(3000,{x:0,nod:0},null);
 assert.equal(ctx.pose.inspect,null);
 for(const yaw of [-Math.PI/2,Math.PI/2,Math.PI]){
  ctx.model.render({yaw,pitch:0},0,1,'think');
  for(let y=70;y<345;y+=8){
   const row=pixels.subarray(y*w*4,(y+1)*w*4).filter((n,i)=>i%4===3);
   const left=row.indexOf(255),right=row.lastIndexOf(255);
   assert.ok(right-left>45);
   assert.ok(row.slice(left,right).every(n=>n===255),'Open seam in skull '+[yaw,y]);
  }
  if(yaw===Math.PI){
   const rear=pixels.slice();
   source.fill(0);ctx.model.render({yaw,pitch:0},0,1,'think');
   assert.ok(pixels.every((n,i)=>n===rear[i]),'Front stripe visible from rear');
  }
 }
 ctx.reduced.matches=true;
 events.pointerdown({clientX:0,clientY:h});
 assert.equal(ctx.pose.x,0);
 paint.getImageData=null;
 assert.equal(ctx.reliefRenderer(),null);
}
console.log('Portrait depth, bidirectional projection, touch and fallback passed');
{
 const script=readFileSync('js/living-avatar.js','utf8');
 const ctx={window:{},performance:{now:()=>ctx.t||0},wake(){},reduced:{matches:false},rnd:()=>.5};
 runInNewContext(script.slice(script.indexOf('let speech='),script.indexOf('// Project a hinged jaw'))+
  script.slice(script.indexOf('const ease='),script.indexOf('// Original portrait coordinates.')),ctx);
 for(const [text,emotion] of [['Ahoj Tomáši!','smile'],['Možná ano.','doubt'],['Páni!','surprise'],['To je motor.',''],['Je mi líto, že to nevyšlo.','care']]){
  assert.equal(ctx.expressionCue(text),emotion);
  ctx.window.ElioAvatar.start(text,1);
  let pose;
  for(let i=0;i<10;i++)pose=ctx.expression((ctx.t=(ctx.t||0)+60),'speak',.5);
  for(const key of ['smile','doubt','surprise','care'])assert.equal(pose[key]>.8,emotion===key);
 }
 const [f,s,m]=ctx.speechTrack('fsm',1);
 assert.ok(f.teeth>s.teeth&&s.teeth>m.teeth);
 assert.equal(m.open,0);

 const api=ctx.window.ElioAvatar;
 const text='Ahoj! Je mi líto, že to nevyšlo. Možná zítra. Chceš to zkusit?';
 api.start(text,1);
 assert.equal(ctx.phraseAt(ctx.t).cue,'smile');
 const frames=ctx.speechTrack(text,1);
 for(const [word,cue] of [['Je mi','care'],['Možná','doubt'],['Chceš','']]){
  const i=text.indexOf(word);
  ctx.t+=250;
  api.boundary(i);
  assert.equal(ctx.phraseAt(ctx.t).cue,cue);
  assert.equal(ctx.voiceTime(ctx.t),frames[i].time);
 }
 assert.equal(ctx.phraseAt(ctx.t).question,0);
 api.boundary(text.indexOf('?'));
 assert.equal(ctx.phraseAt(ctx.t).question,1);
 // A word that took longer than expected slows subsequent mouth cues.
 api.start('Má máma má',1);
 const word=ctx.speechTrack('Má máma má',1)[3].time;
 ctx.t+=word*1.6;api.boundary(3);
 const speed=ctx.voiceTime(ctx.t+100)-word;
 assert.ok(speed<100&&speed>=68);
 ctx.t+=100;api.boundary(3);api.boundary(0);
 assert.equal(ctx.voiceTime(ctx.t),word+speed);
 api.pause();ctx.t+=500;api.pause();api.boundary(8);
 assert.equal(ctx.articulation(ctx.t)[0],0);
 api.resume();assert.equal(ctx.voiceTime(ctx.t),word+speed);
 api.stop();
 api.start('Má máma má',1);
 ctx.t+=word*.75;api.boundary(3);
 assert.ok(ctx.voiceTime(ctx.t+100)>word+100);
 api.stop();
 const look=(ms,kind)=>ctx.expression(ctx.t+=ms,kind,0).x;
 look(1000,'think');
 assert.ok(Math.abs(look(200,'think'))>6);
 look(60,'listen');
 assert.ok(Math.abs(look(80,'listen'))<1);
 assert.equal(ctx.expressionCue('Ahoj, to mě mrzí.'),'care');
 for(const text of ['To je super!', 'Paráda!', 'To se ti povedlo.'])assert.equal(ctx.expressionCue(text),'smile');
 for(const text of ['Nemám radost.', 'To se nepovedlo.', 'Supermarket je otevřený.', 'Ahoj, bohužel to nevyšlo.'])assert.equal(ctx.expressionCue(text),'');
 assert.equal(ctx.expressionCue('Ahoj, to mě moc mrzí.'),'care');
 assert.equal(ctx.expressionCue('Tak to jsem nečekal!'),'surprise');
 const settle=text=>{
  api.start(text,1);
  let p;
  for(let i=0;i<12;i++)p=ctx.expression(ctx.t+=60,'speak',0);
  return {...p};
 };
 const happy=settle('Paráda, to se ti opravdu skvěle povedlo!');
 assert.ok(happy.inner>22&&happy.squint>.18&&ctx.lipExpression(happy)>.9);
 assert.ok(ctx.phraseAt(ctx.t+1600).strength>.55);
 const sad=settle('To mě moc mrzí.');
 assert.ok(sad.inner>happy.inner&&ctx.lipExpression(sad)<-.6);
 api.start('Má ústa.',1);
 assert.equal(ctx.lipExpression(ctx.expression(ctx.t+=40,'speak',0)),0);
 console.log('Sentence expressions, gaze return and adaptive word timing passed');
}
{
 const script=readFileSync('js/living-avatar.js','utf8');
 const ctx={window:{},performance:{now:()=>1},wake(){},reduced:{matches:false}};
 runInNewContext(script.slice(script.indexOf('let speech='),script.indexOf('// Project a hinged jaw'))+
  script.slice(script.indexOf('const ease='),script.indexOf('// Original portrait coordinates.')),ctx);
 const api=ctx.window.ElioAvatar;
 const cue=(text,tone,opening)=>{api.start(text,1,tone,opening);return ctx.phraseAt(1).cue};
 assert.equal(api.replyTone('A co ted?','Je mi smutno.'),'care');
 assert.equal(api.replyTone('Jak funguje motor?','Je mi smutno.'),'');
 assert.equal(api.replyTone('Přelož „Mám strach“.'),'');
 assert.equal(api.replyTone('Nemám radost.'),'');
 assert.equal(cue('Díky za důvěru.',api.replyTone('Mám strach.')),'care');
 assert.equal(cue('Díky za důvěru.'),'smile');
 assert.equal(cue('Rozumím.',api.replyTone('Vyhrál jsem!')),'smile');
 assert.equal(cue('Rozumím, bohužel to nejde.','smile'),'');
 assert.equal(cue('To mě mrzí.','smile'),'care');
 assert.equal(cue('Pokračujeme.','care',false),'');
 for(const [history,thread,owner,age,expected] of [
  [true,'thread','owner',0,'care'],[false,'thread','owner',0,''],
  [true,'other','owner',0,''],[true,'thread','other',0,''],[true,'thread','owner',301000,'']]){
  requestFields['privacy-history'].checked=history;
  let tone;
  const env={...requestEnv,currentConversationId:'thread',db:{functions:{async invoke(_,payload){requests.push(payload.body);return {data:{answer:'Rozumím.',conversation_title:'Test'}}}}},window:{ElioAvatar:api},speakText(...args){tone=args[4]},
   recentIntent:{owner,thread,time:Date.now()-age,message:'Mám strach.'}};
  runInNewContext(parts('async function sendChatMessage(', "$('chat-send').addEventListener"),env);
  await env.sendChatMessage('A co teď?',true);
  assert.equal(tone,expected);
  assert.ok(!JSON.stringify(requests.at(-1)).includes('"care"'));
 }
 const {ctx:player,items}=playback(),stream={},starts=[];
 player.window.ElioAvatar={start:(text,rate,tone,first)=>starts.push([tone,first]),stop(){}};
 player.speakText('Díky za důvěru.',false,null,stream,'care');
 items.at(-1).onstart();
 stream.finish('Díky za důvěru. Jsem tady.');
 items.at(-1).onend();items.at(-1).onstart();
 assert.deepEqual(starts,[['care',true],['care',false]]);
 console.log('Reply tone, privacy, topic changes and streamed chunks passed');
}

// A long editor report used to leave ~233px for a 351px portrait on iPhone.
{
 const script=readFileSync('js/living-avatar.js','utf8');
 const stage={querySelector:()=>wave},host={parentElement:stage,style:{}},wave={offsetHeight:28};
 let callback,wakes=0;
 const env={host,wake(){wakes++},ResizeObserver:class{
  constructor(fn){callback=fn}
  observe(node){assert.equal(node,stage)}
 }};
 runInNewContext(script.slice(script.indexOf('function fitPortrait('),script.indexOf('new MutationObserver(wake)')),env);
 for(const [width,height,bar] of [[0,0,0],[348,233,28],[348,320,28],[310,155,0],[280,90,0],[280,180,28],[340,450,28]]){
  wave.offsetHeight=bar;
  callback([{contentRect:{width,height}}]);
  const limit=parseFloat(host.style.maxWidth);
  assert.ok(limit<=width&&limit*1.25+bar<=height);
  assert.equal(limit,Math.floor(Math.min(width,(height-bar)*.8)));
 }
 assert.equal(wakes,6);
 const target={replaceChildren(node){this.child=node}};
 const doc={createElement(tag){return {tag,style:{},append(...nodes){this.children=nodes}}}};
 const ui={document:doc,$:id=>{assert.equal(id,'app-status');return target},lang:{value:'cs'}};
 runInNewContext(parts('function showHealthReport(', 'async function syncRelease('),ui);
 const report='Kontrola <test> '.repeat(60);
 ui.showHealthReport(report);
 const details=target.child;
 assert.equal(details.tag,'details');assert.ok(!details.open);
 assert.equal(details.children[0].tag,'summary');
 assert.match(details.children[0].textContent,/Podrobnosti/);
 assert.equal(details.children[1].textContent,report);
 assert.match(details.children[1].style.cssText,/overflow:auto/);
 console.log('Collapsible system check and responsive voice portrait passed');
}

// OS interruptions can arrive via events, the synth flag, or only part of both.
for(const mode of ['event-only','flag-only','missing-resume','brief','both']){
 const {ctx,items,synth,advance,queue}=playback(),events=[];
 ctx.window.ElioAvatar={start(){},stop(){},pause(){events.push('pause')},resume(){events.push('resume')}};
 ctx.speakText('První věta je připravená. '+'Další slova '.repeat(25));
 const first=items.at(-1);
 synth.speaking=true;first.onstart();
 synth.speaking=false;synth.paused=mode!=='event-only';
 if(mode!=='flag-only'){first.onpause();first.onpause()}
 if(mode!=='brief'){
  advance(400);advance(400);
  assert.equal(items.length,2,mode+' advanced during pause');
  advance(30000);
  assert.equal(items.length,2);
 }
 assert.deepEqual(events,['pause'],mode);
 synth.paused=false;synth.speaking=true;
 if(mode==='event-only'||mode==='both'){first.onresume();first.onresume()}
 advance(400);
 assert.deepEqual(events,['pause','resume'],mode);
 synth.speaking=false;advance(400);advance(400);
 assert.equal(items.length,3,mode);
 first.onpause();first.onresume();
 assert.equal(events.length,2);
 ctx.stopVoiceLoop();assert.equal(queue.size,0);
}
console.log('Speech and avatar recover together after system pauses');
{
 const {items,synth,advance,field,queue}=playback();
 synth.speaking=true;items[0].onstart();
 synth.speaking=false;items[0].onpause();
 advance(30000);
 assert.equal(field('voice-replay').hidden,true);
 advance(30000);
 assert.equal(field('voice-replay').hidden,false);
 assert.equal(queue.size,0);
 assert.equal(items.length,1);
}

// An account can reopen the same thread while a previous session is pending.
// Matching IDs alone must not authorize old replies, commands or file uploads.
for(const mode of ['answer','intent','preview','late-stream','attachment','current']){
 const effects=[],input=requestFields['chat-input'],attachment=requestFields['chat-attachment'];
 input.value='Test';
 attachment.files=mode==='attachment'?[{type:'image/png',size:1}]:[];
 let finish,controller,uploads=0;
 const env={...requestEnv,currentConversationId:'thread',currentUserId:'owner',
  isSending:false,conversationGeneration:7,recentIntent:null,TextDecoder,ReadableStream,setTimeout,clearTimeout,
  addChatMessage(role,text){if(role==='assistant')effects.push(text)},
  dispatchActionProposals(){effects.push('proposal')},dispatchIntent(){effects.push('command')},
  speakText(text,force,timing,stream){
   effects.push('speech');
   if(stream){stream.abort=()=>effects.push('abort');stream.finish=()=>{stream.done=true;effects.push('finish')}}
  },
  FileReader:class{readAsDataURL(){finish=()=>{this.result='data:image/png;base64,QQ==';this.onload()}}},
  db:{functions:{invoke(){uploads++;return new Promise(resolve=>finish=resolve)}}}
 };
 runInNewContext(parts('async function sendChatMessage(', "$('chat-send').addEventListener"),env);
 const pending=env.sendChatMessage('Test');
 const answer={answer:'Test.',conversation_title:'Old',memory_proposal:'Test'};
 if(mode==='preview'){
  finish({data:new Response(new ReadableStream({start(c){controller=c}}))});
  controller.enqueue(new TextEncoder().encode('data: {"preview":"Test."}\n\n'));
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(effects,['speech']);
 }
 if(mode!=='current'){
  env.conversationGeneration++;
  requestFields['chat-status'].textContent='New session';
 }
 if(mode==='preview'){
  controller.enqueue(new TextEncoder().encode('data: '+JSON.stringify({final:answer})+'\n\n'));
  controller.close();
 }else if(mode==='attachment'){
  finish();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(uploads,0,'Old file must not be sent after reopening');
 }else if(mode==='late-stream'){
  let cancelled=false;
  finish({data:new Response(new ReadableStream({cancel(){cancelled=true;return new Promise(()=>{})}}))});
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(cancelled);
  assert.equal(env.isSending,false);
 }else finish({data:mode==='intent'?{intent:'chat'}:answer});
 await pending;
 assert.equal(env.isSending,false);
 assert.deepEqual(effects,mode==='current'?['Test.','proposal','speech']:mode==='preview'?['speech','abort']:[],mode);
 if(mode!=='current'){
  assert.equal(env.recentIntent,null);
  assert.equal(requestFields['chat-status'].textContent,'New session');
 }
}
console.log('Reopened conversations reject late answers, actions and attachments');

// Exercise the actual chat proposal with an isolated task store. A response
// can be lost even after the database has committed the first request.
for(const mode of ['privacy','account','thread','detached','lost','error','refresh','refresh-error','success']){
 const rows=new Map(),calls=[],status=[],workspace={checked:true};
 let panel,refreshes=0;
 const env={currentUserId:'owner',currentConversationId:'thread',lang:{value:'cs'},
  crypto:{randomUUID:()=>'task-'+calls.length},tr:x=>x,setStatus:x=>status.push(x),
  $:id=>id==='privacy-workspace'?workspace:{append(node){panel=node;node.isConnected=true}},
  document:{createElement(){return {append(...nodes){this.children=nodes},remove(){this.isConnected=false}}}},
  async refreshTasks(){refreshes++;if(mode==='refresh')throw Error('offline');if(mode==='refresh-error')return false},
  db:{from(table){
   assert.equal(table,'tasks');
   const write=async(row,options)=>{
    calls.push({row,options});
    if(mode==='error'&&calls.length===1)return {error:Error('rejected')};
    if(!rows.has(row.id))rows.set(row.id,row.title);
    if(mode==='lost'&&calls.length===1)throw Error('response lost');
    return {error:null};
   };
   return {insert:write,upsert:write};
  }}
 };
 runInNewContext(parts('function showTaskProposal(', 'function showMemoryProposal('),env);
 env.showTaskProposal('Testovací úkol');
 const [label,yes,no]=panel.children;
 assert.equal(calls.length,0);
 if(mode==='privacy')workspace.checked=false;
 if(mode==='account')env.currentUserId='other';
 if(mode==='thread')env.currentConversationId='other';
 if(mode==='detached')no.onclick();
 if(['privacy','account','thread','detached'].includes(mode)){
  await yes.onclick();assert.equal(calls.length,0,mode);continue;
 }
 const pending=yes.onclick();
 assert.ok(yes.disabled&&no.disabled);
 await yes.onclick();
 await pending;
 assert.equal(calls.length,1);
 if(mode==='lost'||mode==='error'){
  assert.ok(panel.isConnected&&!yes.disabled&&!no.disabled);
  assert.match(label.textContent,/Testovací úkol/);
  await yes.onclick();
  assert.equal(calls.length,2);
  assert.equal(calls[0].row.id,calls[1].row.id);
 }
 assert.equal(calls[0].row.user_id,'owner');
 assert.ok(calls[0].row.id&&calls[0].options.ignoreDuplicates);
 assert.equal(calls[0].options.onConflict,'id');
 assert.equal(rows.size,1);
 assert.equal(refreshes,1);
 assert.ok(!panel.isConnected);
 if(mode.startsWith('refresh'))assert.match(status.at(-1),/Úkol uložen/);
}
console.log('Task proposal privacy, retry and duplicate prevention passed');

// A voice preview can lag behind visible text, but must never contradict it.
for(const mode of ['first','continuation','lagging','ahead']){
 const first='Motor běží.',answer=first+' Je tichý.';
 const spoken=[],bubble={remove(){}};
 const frames=mode==='continuation'
  ?[{delta:first},{preview:first},{delta:' Je tichý.'},{preview:first+' Je hlučný.'},{preview:answer}]
  :mode==='first'?[{delta:answer},{preview:'Motor stojí.'},{preview:answer}]
  :[{delta:mode==='ahead'?'Motor':answer},{preview:first}];
 frames.push({final:{answer,conversation_title:'Test'}});
 const env={...requestEnv,TextDecoder,ReadableStream,setTimeout,clearTimeout,showThinking:()=>bubble,
  addChatMessage(){},speakText(text,force,timing,stream){
   spoken.push(text);env.voiceEpoch++;
   stream.append=t=>spoken.push(t);
   stream.finish=()=>{stream.done=true};
  },
  db:{functions:{async invoke(){
   return {data:new Response(frames.map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''))};
  }}}
 };
 runInNewContext(parts('async function sendChatMessage(', "$('chat-send').addEventListener"),env);
 await env.sendChatMessage('Jak běží motor?',true);
 assert.deepEqual(spoken,mode==='first'?[answer]:mode==='continuation'?[first,answer]:[first],mode);
 assert.equal(bubble.textContent,(mode==='ahead'?first:answer)+' …');
 assert.equal(env.isSending,false);
}
console.log('Streamed speech agrees with visible text even when previews lag or lead');

// A failed send must release the composer even when history never arrives.
// A late history result must not replace messages from a newer send.
for(const mode of ['recover','retry','early-retry','logout','reload-error']){
 const tick=()=>new Promise(resolve=>setImmediate(resolve));
 const shown=[],logs=[];
 let resume,requests=0,reads=0;
 const stalled=new Promise(resolve=>resume=resolve);
 const conversation={data:{id:'thread',title:'History'}};
 const history={data:[{role:'assistant',content:'Prior reply'}]};
 const query={select(){return this},eq(){return this},
  single(){return mode==='early-retry'?stalled:conversation},
  order(){reads++;return stalled}};
 const env={...requestEnv,conversationGeneration:0,currentUserId:'owner',currentConversationId:'thread',
  isSending:false,lang:{value:'cs'},console:{error(){logs.push('error')}},
  clearChat(){shown.length=0},addChatMessage:(_,text)=>shown.push(text),
  db:{from:()=>query,functions:{async invoke(){
   return ++requests===1?{error:Error('offline')}:{data:{answer:'New answer',conversation_title:'New'}};
  }}}};
 requestFields['chat-attachment'].files=[];
 const input=requestFields['chat-input'];
 input.value='  Draft  ';
 runInNewContext(parts('async function loadConversation(', 'async function loadLatestConversation(')+
  parts('async function sendChatMessage(', "$('chat-send').addEventListener"),env);
 const first=env.sendChatMessage('Draft');
 await tick();
 assert.equal(input.value,'  Draft  ');
 assert.equal(env.isSending,false,'History recovery blocked chat');
 for(const key of ['chat-send','chat-mic','new-chat'])assert.equal(requestFields[key].disabled,false);
 await first;
 assert.equal(requests,1);
 if(mode.endsWith('retry')){
  input.value='Next';
  await env.sendChatMessage('Next');
 }
 if(mode==='logout')env.currentUserId=null;
 resume(mode==='early-retry'?conversation:mode==='reload-error'?{error:Error('offline')}:history);
 await tick();
 assert.equal(reads,mode==='early-retry'?0:1);
 assert.deepEqual(shown,mode==='recover'?['Prior reply']:mode.endsWith('retry')?['Draft','Next','New answer']:['Draft'],mode);
 assert.equal(logs.length,mode==='reload-error'?1:0);
}
console.log('Background history recovery unlocks chat and rejects stale results');

// No response headers yet: the stream reader's idle timer cannot help here.
for(const mode of ['stalled','edited','logout','voice','late-stream','success','reject']){
 const timers=new Map(),effects=[];
 let settle,signal,calls=0,cancels=0;
 const input=requestFields['chat-input'],status=requestFields['chat-status'];
 input.value='  Draft  ';
 requestFields['chat-attachment'].files=[];
 const env={...requestEnv,currentUserId:'owner',currentConversationId:'thread',conversationGeneration:2,
  isSending:false,lang:{value:'cs'},setTimeout(fn,ms){timers.set(1,{fn,ms});return 1},
  clearTimeout(key){timers.delete(key)},loadConversation(){effects.push('reload')},
  addChatMessage(role,text){if(role==='assistant')effects.push(text)},
  speakText(){effects.push('speech')},dispatchActionProposals(){effects.push('proposal')},
  db:{functions:{invoke(_,options){
   calls++;signal=options.signal;
   return new Promise((resolve,reject)=>{settle=mode==='reject'?reject:resolve});
  }}}};
 runInNewContext(parts('async function sendChatMessage(', "$('chat-send').addEventListener"),env);
 const pending=env.sendChatMessage('Draft',mode==='voice');
 assert.equal(timers.size,1,'Missing deadline before response headers');
 assert.equal(timers.get(1).ms,75000);
 const response={data:{answer:'Reply',conversation_title:'Title'}};
 if(mode==='edited')input.value='New draft';
 if(mode==='logout'){env.currentUserId=null;status.textContent='Other session'}
 if(mode==='success')settle(response);
 else if(mode==='reject')settle(Error('offline'));
 else timers.get(1).fn();
 await pending;
 assert.equal(timers.size,0);
 assert.equal(env.isSending,false);
 for(const key of ['chat-send','chat-mic','new-chat'])assert.equal(requestFields[key].disabled,false);
 assert.equal(signal.aborted,!['success','reject'].includes(mode));
 if(mode==='success'){assert.deepEqual(effects,['Reply','proposal','speech']);continue}
 if(mode==='reject'){assert.deepEqual(effects,['reload']);continue}
 assert.equal(input.value,mode==='edited'?'New draft':mode==='logout'?'':'  Draft  ');
 if(mode==='logout')assert.equal(status.textContent,'Other session');
 else assert.match(status.textContent,/75/);
 settle(mode==='late-stream'?{data:new Response(new ReadableStream({cancel(){cancels++}}))}:response);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(cancels,mode==='late-stream'?1:0);
 assert.deepEqual(effects,[]);assert.equal(calls,1);
}
console.log('Chat request deadline, late responses and draft recovery passed');

// A file removed or replaced while the device is reading it must stay local.
for(const mode of ['removed','replaced','edited','text-only','abort','error','timeout','empty','ok']){
 const input=requestFields['chat-input'],picker=requestFields['chat-attachment'];
 const file={type:'image/png',size:1},replacement={...file};
 input.value='  Popis  ';picker.files=[file];
 let reader,alarm,aborted=false;
 const sent=[],shown=[];
 const env={...requestEnv,lang:{value:'cs'},currentUserId:'owner',currentConversationId:'thread',
  isSending:false,conversationGeneration:2,setTimeout(fn){alarm=fn;return 1},clearTimeout(){alarm=null},
  FileReader:class{readAsDataURL(){reader=this}abort(){aborted=true;this.onabort?.()}},
  addChatMessage(role){shown.push(role)},loadConversation(){shown.push('reload')},
  db:{functions:{async invoke(_,options){sent.push(options.body.attachment.data);return {data:{answer:'OK',conversation_title:'Test'}}}}}};
 runInNewContext(parts('async function sendChatMessage(', "$('chat-send').addEventListener"),env);
 const pending=env.sendChatMessage('Popis');
 if(mode==='removed')picker.files=[];
 if(mode==='replaced'||mode==='edited')picker.files=[replacement];
 if(mode==='edited'||mode==='text-only')input.value='Nový text';
 const complete=()=>{reader.result='data:image/png;base64,'+(mode==='empty'?'':'QQ==');reader.onload()};
 if(mode==='abort')reader.onabort();
 else if(mode==='error')reader.onerror();
 else if(mode==='timeout'){alarm();complete()}
 else complete();
 await pending;
 assert.deepEqual(sent,mode==='ok'?['QQ==']:[],mode);
 assert.deepEqual(shown,mode==='ok'?['user','assistant']:[],mode);
 assert.equal(input.value,mode==='edited'||mode==='text-only'?'Nový text':mode==='ok'?'':'  Popis  ',mode);
 if(mode==='replaced')assert.equal(picker.files[0],replacement);
 if(mode!=='ok')assert.match(requestFields['chat-status'].textContent,/neodeslána/i);
 assert.equal(aborted,mode==='timeout');
 assert.equal(alarm,null);assert.equal(env.isSending,false);
}
console.log('Attachment selection, read failure and late file callbacks passed');

// A batch may have committed even if the client never received confirmation.
for(const mode of ['lost','rejected','double','privacy','owner','thread','detached','refresh','refresh-error','success']){
 const node=()=>({children:[],style:{},isConnected:true,append(...items){this.children.push(...items)},
  replaceChildren(...items){this.children=items},remove(){this.isConnected=false}});
 const parent=node(),workspace={checked:true},saved=new Map(),calls=[];
 parent.querySelector=()=>parent.children.find(n=>n.isConnected);
 let seq=0,refreshes=0;
 const env={currentUserId:'owner',currentConversationId:'thread',lang:{value:'cs'},
  document:{createElement:node,createTextNode:s=>s},$:()=>workspace,crypto:{randomUUID:()=>String(++seq)},
  async refreshTasks(){refreshes++;if(mode==='refresh')throw Error('offline');return mode!=='refresh-error'},
  db:{from(table){
   assert.equal(table,'tasks');
   const write=async(rows,opts)=>{
    calls.push({rows,opts});
    if(mode==='rejected'&&calls.length===1)return {error:Error('offline')};
    for(const row of rows)saved.set(row.id??String(++seq),row);
    if(mode==='lost'&&calls.length===1)throw Error('lost');
    return {error:null};
   };
   return {insert:write,upsert:write};
  }}
 };
 runInNewContext(parts('function showPlanTasks(', 'function showTaskProposal('),env);
 const plan='- První\n- Druhý\n- První\n- Třetí';
 env.showPlanTasks(plan,parent);
 const [panel]=parent.children;
 const [,a,b,,project,save,cancel]=panel.children;
 a.children[0].checked=b.children[0].checked=true;project.value='  Test  ';
 if(mode==='privacy')workspace.checked=false;
 if(mode==='owner')env.currentUserId='other';
 if(mode==='thread')env.currentConversationId='other';
 if(mode==='detached')cancel.onclick();
 const pending=save.onclick();
 if(mode==='double')await save.onclick();
 await pending;
 if(['privacy','owner','thread','detached'].includes(mode)){assert.equal(calls.length,0,mode);continue}
 if(mode==='lost'||mode==='rejected'){
  assert.equal(save.disabled,false);
  assert.equal(cancel.disabled,false);
  assert.ok(project.disabled&&a.children[0].disabled);
  env.showPlanTasks(plan,parent);
  assert.equal(parent.children.length,1,'Retain pending batch on reopen');
  await save.onclick();
  assert.equal(saved.size,2,'Retry duplicated tasks');
  assert.equal(calls[0].rows,calls[1].rows);
 }else assert.equal(calls.length,1);
 assert.equal(refreshes,1);
 assert.equal(calls[0].opts.ignoreDuplicates,true);
 assert.equal(calls[0].opts.onConflict,'id');
 assert.deepEqual([...saved.values()].map(x=>[x.title,x.project,x.user_id]),[['První','Test','owner'],['Druhý','Test','owner']]);
 assert.match(panel.children[0],/2/);
 if(mode.startsWith('refresh'))assert.match(panel.children[0],/obnov/i);
}
console.log('Batch task retry, privacy and refresh recovery passed');
