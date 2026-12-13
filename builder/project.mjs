import {protectedSource,fitContext} from './context.mjs';
import {isDeepStrictEqual as same} from 'node:util';
import {validate} from './guard.mjs';
import {operations,transform} from '../js/studio-tools.mjs';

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
const checks=['autonomy','editor','voice-pwa','check-ui','voice-pwa','release','account','check-ui','release','project'];
// Overlap adjacent excerpts so a valid 2500-character edit can cross a boundary.
function windowStart(length,size,round){
 const last=Math.max(0,length-size);
 const stride=Math.max(1,size-2500);
 return Math.min(last,(round%(Math.ceil(last/stride)+1))*stride);
}
// Capability metadata for the planner. Publication still validates the actual patch.
function releaseOptions(source){
 const options={otherChanges:'review',requires:'isolated tests and exact tree verification'};
 const css=source['css/owner.css'];
 if(typeof css==='string'){
  options['css/owner.css']={
   appendOneRule:['.chat-message','.chat-user','.chat-assistant','.command-welcome p']
    .map(s=>'#app '+s).filter(s=>!css.includes(s)),
   lineHeight:[1.4,1.5,1.6,1.7],emptyBeforeAllowed:!css.trim()
  };
 }
 try{
  const {voice,tools,buttons=[]}=JSON.parse(source['js/experience.json']);
  const low=Math.max(400,voice.resumeMs-100),high=Math.min(800,voice.resumeMs+100);
  options['js/experience.json']={
   oneChangeOnly:true,
   resumeMs:low<=high?[low,high]:null,
   appendUniqueTool:tools.length<8?{steps:operations,maxSteps:8,maxLabel:42}:null,
   unusedButtonViews:['archive','voice','notes','memory','settings'].filter(view=>!buttons.some(b=>b.view===view)),
   labels:'Unique Czech and English labels, letters, digits, spaces, commas and dashes. Button limit 30.'
  };
 }catch{} // A partial excerpt cannot establish the remaining capacity.
 return options;
}
export function snapshot(paths,read,day,priority){
 const planned=Number.isInteger(priority?.area)&&priority.area>=0&&priority.area<areas.length;
 const index=planned?priority.area:day%areas.length;
 const safe=paths.filter(p=>/^[\w./-]+\.(?:html|css|m?js|ts|sql|ya?ml|json)$/.test(p)&&!/(^|\/)\.|secret|credential|vendor|node_modules|\.min\.|lock\.json|backup|dump|fixture|seed/i.test(p.replace(/^\.github\//,'github/'))&&
  (/^(?:js|css|builder|tests|supabase\/(?:functions|migrations)|\.github\/workflows)\//.test(p)||['index.html','service-worker.js','manifest.json'].includes(p)));
 const [focus,primary,anchor]=areas[index];
 const source={};
 const cycle=Math.floor(day/areas.length);
 const test='tests/'+checks[index]+'.mjs';
 // Visit one additional file per day, independently of the focus rotation.
 const rotation=planned?safe.filter(p=>p!==primary):safe;
 const other=rotation.length?rotation[day%rotation.length]:undefined;
 const round=Math.floor(day/Math.max(1,rotation.length));
 let budget=108000;
 for(const p of new Set([primary,other,test,'js/experience.json','css/owner.css','js/studio-tools.mjs','tests/autonomy.mjs','index.html','supabase/functions/elio-chat/index.ts',...safe])){
  if(!safe.includes(p)||budget<500)continue;
  const raw=protectedSource(read(p));
  if(raw===null)continue;
  const n=Math.min(budget,p===other?18000:p===primary?41000:11000);
  const pos=p===primary?raw.indexOf(anchor):-1;
  const start=pos>=0&&p!==other?Math.min(Math.max(0,pos-7000),Math.max(0,raw.length-n)):
   windowStart(raw.length,p===other?18000:n,p===other?round:cycle);
  source[p]=raw.slice(start,start+n);
  budget-=source[p].length;
 }
 const audit=planned?{area:index,reason:priority.reason,last:priority.last,outcome:priority.outcome}:undefined;
 return fitContext({focus,audit,releaseOptions:releaseOptions(source),inventory:safe.slice(0,300),source});
}
export function prepare(changes,context,read){
 if(!Array.isArray(changes)||changes.length>3)throw Error('size');
 const seen=new Set();
 const edits=changes.map(({file,before,after})=>{
  const sql=file==='proposal.sql';
  if(typeof file!=='string'||seen.has(file)||typeof before!=='string'||typeof after!=='string'||!after.trim()||
     before.length>2500||after.length>2500||before===after||/[\0\r]|PRIVATE KEY|sb_secret[_]|ghp_|https?:\/\/|<script\b/i.test(after))throw Error('invalid patch');
  seen.add(file);
  if(protectedSource(after)!==after)throw Error('sensitive replacement');
  if(sql){
   if(before||/\b(drop|delete|truncate|update|revoke|grant|disable|alter|execute|insert|copy)\b/i.test(after))throw Error('SQL');
   return {file:'review/proposal.sql.txt',code:after};
  }
  if(file==='css/owner.css'&&before===''&&context.source[file]===read(file)&&!read(file).trim())return {file,code:read(file)+after};
  if(!Object.hasOwn(context.source,file)||!before.trim()||!context.source[file].includes(before))throw Error('context');
  const raw=read(file);
  if(raw.indexOf(before)<0||raw.indexOf(before)!==raw.lastIndexOf(before))throw Error('ambiguous');
  const code=raw.replace(before,()=>after);
  if(protectedSource(code)===null)throw Error('sensitive result');
  if(file.endsWith('.json'))JSON.parse(code);
  if(file.startsWith('.github/')||file.endsWith('.sql'))return {file:'review/'+file.replaceAll('/','_')+'.txt',code};
  return {file,code};
 });
 if(new Set(edits.map(e=>e.file)).size!==edits.length)throw Error('duplicate output');
 return edits;
}
export function publishable(edits,read){
 if(edits.length===2){
  const paths=new Set(edits.map(e=>e.file));
  if(!paths.has('css/owner.css')||!paths.has('js/experience.json'))return false;
  return edits.every(edit=>publishable([edit],read));
 }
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
  const label=value=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  if([entry.cs,entry.en].some(v=>!/[\p{L}]/u.test(v)||v!==v.trim()))return false;
  if(prev.some(t=>label(t.cs)===label(entry.cs)||label(t.en)===label(entry.en)))return false;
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

// A retry must not turn a wider project proposal into an automatic release.
export function eligibleRepair(original,edits,read){
 if(!Array.isArray(original)||original.length!==edits.length||edits.length<1||edits.length>2)return false;
 const targets=new Set(original.map(change=>change?.file));
 if(targets.size!==edits.length||!edits.every(edit=>targets.has(edit.file)))return false;
 try{return publishable(edits,read)}catch{return false}
}

export function requireTestedTree(tested,staged){
 if(!/^[a-f0-9]{40}$/.test(tested)||tested!==staged)throw Error('Different tree after checks');
}
