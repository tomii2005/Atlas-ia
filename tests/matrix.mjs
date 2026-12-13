import {voiceScenarios,playbackScenarios} from './support/voice.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {inspect,probeFiles} from '../builder/release.mjs';
import {publishable} from '../builder/project.mjs';
import {transform,verifyExperience} from '../js/studio-tools.mjs';

const counts=new Map();
async function scenario(group,name,fn){
 try{await fn();counts.set(group,(counts.get(group)||0)+1)}
 catch(error){throw new Error(group+' / '+name,{cause:error})}
}

// Exhaust distinct histories up to four polls. Stop growing a history as
// soon as any single asset has three uninterrupted mismatches.
const paths=['css/owner.css','js/experience.json','index.html'];
const outcomes={css:1,json:2,both:3,unrelated:0,timeout:0,pending:0,other:0};
async function explore(history=[]){
 const persistent=history.length>=3&&history.slice(-3).reduce((mask,key)=>mask & outcomes[key],3);
 if(!persistent&&history.length<4){
  for(const key of Object.keys(outcomes))await explore([...history,key]);
  return;
 }
 await scenario('release',history.join(' '),async()=>{
  let poll=-1;
  const result=await inspect('current',{
   request:()=>true,wait:()=>{poll++},
   latest:()=>({commit:history[poll]==='other'?'old':'current',status:history[poll]==='pending'?'building':'built'}),
   probe:()=>{
    const key=history[poll];
    if(!key)return true;
    return probeFiles(paths,p=>p,async path=>{
     if(key==='timeout'&&path===paths[0])throw Error('timeout');
     const mismatch=key==='unrelated'?path===paths[2]:Boolean(outcomes[key] & (1<<paths.indexOf(path)));
     return {status:200,text:async()=>mismatch?'old':path};
    },paths.slice(0,2));
   }
  });
  assert.equal(result,persistent?'broken':'ok');
  assert.equal(poll,persistent?history.length-1:history.length);
 });
}
await explore();

const file='js/experience.json',css={file:'css/owner.css',code:'#app .chat-message{line-height:1.6;}'};
const config=verifyExperience(JSON.parse(readFileSync(file,'utf8')));
for(const base of [250,350,399,400,450,500,700,799,800,801,900,3000]){
 for(const delay of new Set([250,350,399,400,401,500,600,700,799,800,801,900,3000,base-101,base-100,base-99,base,base+99,base+100,base+101])){
  if(delay<250||delay>3000)continue;
  for(const pair of [false,true])await scenario('voice release',[base,delay,pair],()=>{
   const candidate=resumeMs=>JSON.stringify({...config,voice:{...config.voice,resumeMs}});
   const edits=[{file,code:candidate(delay)}];
   if(pair)edits.push(css);
   const expected=delay>=Math.max(400,base-100)&&delay<=Math.min(800,base+100)&&delay!==base;
   assert.equal(publishable(edits,p=>p===file?candidate(base):''),expected);
  });
 }
}

const html=readFileSync('index.html','utf8');
const handler=html.slice(html.indexOf("$('studio-ai').onclick="),html.indexOf('\n};',html.indexOf("$('studio-ai').onclick="))+3);
for(const language of ['cs','en'])for(const length of [0,1,6999,7000,7001,9999]){
 for(const selected of [true,false])for(const draft of ['','draft'])for(const choice of draft?[false,true]:[false]){
  await scenario('studio handoff',[language,length,selected,draft,choice],()=>{
   const fragment='a'.repeat(length);
   const fields={'studio-ai':{},'studio-status':{},'studio-text':{
    value:selected?'PRIVATE'+fragment+'PRIVATE':fragment,selectionStart:selected?7:0,selectionEnd:selected?7+length:0
   },'chat-input':{value:draft,focus(){},dispatchEvent(){}}};
   let opened=false,confirmed=false;
   runInNewContext(handler,{$:id=>fields[id],currentUserId:'user',lang:{value:language},Event,
    showView:view=>{assert.equal(view,'chat');opened=true},confirm:()=>{confirmed=true;return choice}});
   fields['studio-ai'].onclick();
   const content=selected&&length===0?fields['studio-text'].value:fragment;
   const valid=content.length>0&&content.length<=7000;
   assert.equal(confirmed,valid&&!!draft);
   assert.equal(opened,valid&&(!draft||choice));
   if(opened)assert.equal(fields['chat-input'].value.split('\n\n')[1],content);
   else assert.equal(fields['chat-input'].value,draft);
  });
 }
}
for(const locale of ['cs','en'])for(const newline of ['\r','\n','\r\n']){
 for(const prefix of ['','• ','- ','* ','- [x] ','- [X] ','- [ ] ','[x] ']){
  await scenario('checklist',[locale,JSON.stringify(newline),prefix],()=>{
   const steps=config.tools.find(t=>t.en==='Checklist')?.steps??['trim','nonempty','checklist'];
   const value=transform(prefix+'Mléko'+newline+'Čaj',steps,locale);
   assert.equal(transform(value,steps,locale),value);
   assert.ok(value.endsWith('\n- [ ] Čaj'));
   if(prefix.includes('[x]'))assert.ok(value.includes('[x] Mléko'));
   if(prefix.includes('[X]'))assert.ok(value.includes('[X] Mléko'));
  });
 }
}
await voiceScenarios(html,scenario);
await playbackScenarios(html,scenario);
const total=[...counts.values()].reduce((a,b)=>a+b,0);
assert.ok(total>=5219);
assert.ok(counts.get('microphone')>=1188);
assert.ok(counts.get('playback')>=1200);
console.log('Scenarios passed:',total,Object.fromEntries(counts));
console.log('Voice scenarios:',counts.get('microphone')+counts.get('playback'));
