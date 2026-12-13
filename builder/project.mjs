import {isDeepStrictEqual as same} from 'node:util';
import {validate} from './guard.mjs';
import {transform} from '../js/studio-tools.mjs';

const areas=[
 ['chat and Czech intent','index.html','function sendChatMessage'],
 ['backend and search','supabase/functions/elio-chat/index.ts','GEMINI_URL'],
 ['voice','index.html','const SpeechRecognition'],
 ['memory, tasks, notes and database','index.html','function loadMemories'],
 ['offline and installation','service-worker.js','fetch'],
 ['Studio, tools and navigation','js/experience.json','tools'],
 ['account and privacy','index.html','function showSession'],
 ['layout and accessibility','css/style.css','@media'],
 ['tests and deployment','.github/workflows/deploy.yml','checks'],
 ['development automation','builder/run.mjs','main()']
];
export function snapshot(paths,read,day){
 const safe=paths.filter(p=>/^[\w./-]+\.(?:html|css|m?js|ts|sql|ya?ml|json)$/.test(p)&&!/(^|\/)\.|secret|credential|vendor|node_modules|\.min\.|lock\.json|backup|dump|fixture|seed/i.test(p.replace(/^\.github\//,'github/'))&&
  (/^(?:js|css|builder|tests|supabase\/(?:functions|migrations)|\.github\/workflows)\//.test(p)||['index.html','service-worker.js','manifest.json'].includes(p)));
 const [focus,primary,anchor]=areas[day%areas.length];
 const source={};
 const cycle=Math.floor(day/areas.length);
 const other=safe.length?safe[cycle%safe.length]:primary;
 let budget=108000;
 for(const p of new Set([primary,other,'js/experience.json','css/owner.css','js/studio-tools.mjs','tests/autonomy.mjs','index.html','supabase/functions/elio-chat/index.ts',...safe])){
  if(!safe.includes(p)||budget<500)continue;
  const raw=read(p);
  if(/-----BEGIN .*PRIVATE KEY|sb_secret_|ghp_[\w]{20}|AIza[\w-]{30}/.test(raw))continue;
  const n=Math.min(budget,p===primary?41000:p===other?18000:11000);
  const start=p===primary&&raw.includes(anchor)?Math.max(0,raw.indexOf(anchor)-7000):(cycle*n)%Math.max(1,raw.length);
  source[p]=raw.slice(Math.min(start,Math.max(0,raw.length-n)),Math.min(start,Math.max(0,raw.length-n))+n)
    .replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g,'[redacted]');
  budget-=source[p].length;
 }
 return {focus,inventory:safe.slice(0,300),source};
}
export function prepare(changes,context,read){
 if(!Array.isArray(changes)||changes.length>3)throw Error('size');
 const seen=new Set();
 return changes.map(({file,before,after})=>{
  const sql=file==='proposal.sql';
  if(typeof file!=='string'||seen.has(file)||typeof before!=='string'||typeof after!=='string'||!after.trim()||
     before.length>2500||after.length>2500||before===after||/[\0\r]|PRIVATE KEY|sb_secret_|ghp_|https?:\/\/|<script\b/i.test(after))throw Error('invalid patch');
  seen.add(file);
  if(sql){
   if(before||/\b(drop|delete|truncate|update|revoke|grant|disable|alter|execute|insert|copy)\b/i.test(after))throw Error('SQL');
   return {file:'review/proposal.sql.txt',code:after};
  }
  if(file==='css/owner.css'&&before===''&&context.source[file]===read(file)&&!read(file).trim())return {file,code:read(file)+after};
  if(!Object.hasOwn(context.source,file)||!before.trim()||!context.source[file].includes(before))throw Error('context');
  const raw=read(file);
  if(raw.split(before).length!==2)throw Error('ambiguous');
  const code=raw.replace(before,()=>after);
  if(file.endsWith('.json'))JSON.parse(code);
  if(file.startsWith('.github/')||file.endsWith('.sql'))return {file:'review/'+file.replaceAll('/','_')+'.txt',code};
  return {file,code};
 });
}
export function publishable(edits,read){
 if(edits.length!==1)return false;
 if(edits[0].file==='css/owner.css'){
  const base=read('css/owner.css'),css=edits[0].code;
  if(!css.startsWith(base)||!/^#app (?:\.chat-message|\.chat-user|\.chat-assistant|\.command-welcome p)\s*\{\s*line-height:\s*1\.[4567];?\s*\}$/.test(css.slice(base.length).trim()))return false;
  validate(edits);
  return !base.includes(css.slice(base.length).split('{')[0].trim());
 }
 if(edits[0].file!=='js/experience.json')return false;
 validate(edits);
 const old=JSON.parse(read(edits[0].file)),next=JSON.parse(edits[0].code);
 const delay=next.voice.resumeMs;
 if(delay>=400&&delay<=800&&Math.abs(delay-old.voice.resumeMs)<=100&&delay!==old.voice.resumeMs&&
    same(next,{...old,voice:{...old.voice,resumeMs:delay}}))return true;
 for(const key of ['tools','buttons']){
  const prev=old[key]||[],entry=next[key]?.at(-1);
  if(!entry||!same(next,{...old,[key]:[...prev,entry]}))continue;
  if(![entry.cs,entry.en].every(s=>/^[\p{L}0-9 ,–-]+$/u.test(s)))return false;
  if(prev.some(t=>t.cs===entry.cs||t.en===entry.en))return false;
  if(key==='buttons')return !prev.some(t=>t.view===entry.view);
  if(prev.some(t=>same(t.steps,entry.steps)))return false;
  for(const input of ['','A\nB\nA',' čau \n\n A  B ','1. abc\n- def']){
   for(const lang of ['cs','en']){
    const out=transform(input,entry.steps,lang);
    if(input.trim()&&!out.trim())return false;
   }
  }
  return true;
 }
 return false;
}
