import {readFileSync as read} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {assess,lesson,summary,exercises,dailyExercises,dailyProbe} from '../builder/learning.mjs';
import {compare,cases} from '../builder/impact.mjs';
import {snapshot} from '../builder/project.mjs';
const main=read('index.html','utf8');
const baseline=JSON.parse(read('builder/learning-baseline.json','utf8'));
const items=exercises(),rows=assess(main),now=summary(rows);
assert.equal(items.length,264);
assert.equal(new Set(items.map(x=>x.input)).size,items.length);

assert.equal(baseline.errors.length,132-baseline.practice);
assert.ok(baseline.errors.every(q=>items.some(i=>i.split==='practice'&&i.input===q)));
const exam=rows.filter(r=>r.split==='exam');
assert.equal(exam.length,132);
assert.equal(now.practice,132);
assert.equal(now.exam,132);
assert.equal(lesson(rows),null);
const unseen=rows.map(s=>s===exam[0]?{...s,pass:false}:s);
const gap=lesson(unseen);
assert.equal(gap.area,exam[0].area);
assert.equal(gap.unseenMisses,1);
assert.deepEqual(gap.examples,[]);
const failures=rows.map(s=>({...s,pass:!baseline.errors.includes(s.input)}));
const focus=lesson(failures,baseline.errors,0);
assert.ok(focus.repeated>0&&focus.examples.length>0);
assert.ok(focus.examples.every(e=>baseline.errors.includes(e.input)));
assert.notDeepEqual(focus,lesson(failures,baseline.errors,1));
const files=['index.html','builder/learning.mjs','builder/learning-baseline.json','tests/learning.mjs'];
const ctx=snapshot(files,p=>read(p,'utf8'),0);
assert.deepEqual(Object.keys(ctx.source),['index.html']);
const fake=body=>'function asksHealth(){}function intent(q){'+body+'} function naturalInput(){}';
const before=fake("return ''");
const probes=[['train','diag','practice'],['new','diag','exam'],['other','','exam']];
assert.equal(compare(before,fake("return q==='train'?'diag':''"),probes,vm),70);
assert.equal(compare(before,fake("return q==='other'?'':'diag'"),probes,vm),0);
assert.equal(compare(before,fake("return 'diag'"),probes,vm),71);
assert.ok(dailyProbe(items).includes('ELIO_IMPACT'));
assert.equal(compare(main,main,[...cases,...items.map(i=>[i.input,i.expected])],vm),72);
console.log('Synthetic intent exercises',baseline.practice+baseline.exam,'->',now.practice+now.exam,'/',now.total);
const forms=new Set();
for(let day=0;day<60;day++){
 const batch=dailyExercises(day);
 assert.equal(batch.length,308);
 assert.equal(new Set(batch.map(x=>x.input)).size,308);
 assert.equal(batch.filter(x=>x.split==='exam').length,154);
 assert.deepEqual(batch,dailyExercises(day));
 forms.add(batch.at(-1).input);
}
assert.equal(forms.size,60);
const today=assess(main,dailyExercises(0));
const advice=lesson(today,baseline.errors);
if(advice)assert.ok(advice.examples.every(e=>today.some(r=>r.input===e.input&&r.split==='practice'&&!r.pass)));
// The greeting normalizer must never expand authority to publish or edit.
for(const text of ['Ahoj, nasaď návrh','Hello, publish proposal','E.L.IO., nasaď návrh',
  'Dobrý den, oprav hlasový režim','Hi, fix the app']){
 assert.equal(assess(main,[{input:text,expected:''}])[0].pass,true);
}
const variants=Array.from({length:60},(_,day)=>dailyExercises(day).slice(items.length)).flat();
assert.equal(variants.length,2640);
assert.equal(new Set(variants.map(r=>r.input)).size,2640);
const checked=assess(main,variants);
assert.equal(checked.filter(r=>!r.pass).length,0);
console.log('Rotating phrase variants:',checked.length);
import {challenges,fitPolicy} from '../builder/learning.mjs';
for(let day=0;day<3;day++){
 const all=dailyExercises(day).concat(challenges(day));
 assert.equal(new Set(all.map(s=>s.input)).size,440);
 const assessed=assess(main,all);
 const trained=fitPolicy(main,assessed);
 const previous=baseline.challenges[day];
 const hint=lesson(assessed,previous.errors,day);
 if(hint){
  assert.ok(hint.examples.every(e=>assessed.some(s=>s.split==='practice'&&!s.pass&&s.input===e.input)));
  assert.ok(!JSON.stringify(hint.examples).includes('thanks?'));
 }
 if(trained)assert.ok(trained.practiceGain>0&&trained.examGain>0);
 console.log('Daily verification',day,summary(assessed).exam,'/ 220, offline candidate gain',trained?.examGain??0);
}
const fixture=[
 {input:'Could you tell me, System health?',expected:'diag',split:'practice'},
 {input:'Can you tell me, App status?',expected:'diag',split:'exam'}
];
// Keep testing policy selection independently after adopting a successful rule.
const learner=fake("return /^(System health|App status)[?]$/.test(q)?'diag':''");
assert.deepEqual(fitPolicy(learner,assess(learner,fixture)).rules,['strip-english-courtesy']);
assert.equal(fitPolicy(learner,assess(learner,[fixture[0],{...fixture[1],expected:''}])),null);
assert.equal(fitPolicy(learner,assess(learner,[fixture[0]])),null);
assert.equal(fitPolicy(main,rows),null);

import {batchFor,navigationExercises,transferExercises,conversationalExercises} from '../builder/learning.mjs';
for(let day=0;day<3;day++){
 const all=batchFor(day);
 assert.equal(all.length,920);
 assert.equal(new Set(all.map(x=>x.input)).size,all.length);
 assert.equal(transferExercises(day).length,80);
 const extra=assess(main,transferExercises(day));
 assert.ok(extra.filter(r=>!r.expected).every(r=>r.pass));
 const measured=assess(main,all),policy=fitPolicy(main,measured);
 const total=summary(measured);
 console.log('Expanded exam',day,total.exam,'/ 460. Proposed improvement',policy?.examGain??0);
 assert.equal(total.exam,460);
 assert.equal(conversationalExercises(day).length,80);
 assert.equal(summary(measured.slice(0,840)).exam,420);
 assert.ok(measured.filter(r=>r.area==='spoken-negative').every(r=>r.pass));

 const score=summary(measured.slice(0,760));
 assert.equal(score.practice,380);assert.equal(score.exam,380);
}
// Exercise the actual early routing path, separately from the fallback classifier.
const entry=main.slice(main.indexOf('function asksHealth('),main.indexOf('function dispatchIntent('));
const calls=[],fields={'chat-input':{value:''},'chat-attachment':{files:[]}};
const env={currentUserId:'test',editBusy:false,isSending:false,document:{hidden:false},
 navigator:{onLine:true},$:id=>fields[id],updateChatCount(){},updateConnection(){calls.push('offline')},
 dispatchIntent:(kind,raw,voice)=>calls.push([kind,raw,voice]),sendChatMessage:()=>calls.push('normal')};
vm.runInNewContext(entry,env);
for(let day=0;day<3;day++)for(const {input,expected} of navigationExercises(day).concat(transferExercises(day),conversationalExercises(day))){
 for(const voice of [true,false]){
  fields['chat-input'].value=voice?'draft':input;
  env.naturalInput(input,voice);
  assert.deepEqual(calls.pop(),expected?[expected,input,voice]:'normal');
  assert.equal(fields['chat-input'].value,voice?'draft':expected?'':input);
  assert.equal(calls.length,0);
 }
}
for(const input of ['Mohl bys mi říct, nasaď návrh?','Please tell me, publish proposal',
 'Otevři hlasový režim','Otevři poznámky a smaž je','Otevři poznámky\nSmaž účet',
 'Řekni mi, jak otevřít paměť','Zobraz nastavení iPhonu','Nespouštěj diagnostiku',
 '“Open settings”','/nasad','Show my private notes about work','Switch to chat with Ella']){
 assert.equal(env.localRequest(input),'',input);
}
for(const [input,action] of [['Mohl bys mi říct, jaký je tvůj stav, prosím?','diag'],
 ['Prosím tě, řekni mi, stav vývoje','kodstav'],['Could you tell me, build history, thanks?','kodhistorie']]){
 env.naturalInput(input,true);assert.deepEqual(calls.pop(),[action,input,true]);
}
fields['chat-attachment'].files=[{}];
env.naturalInput('Open notes');assert.equal(calls.pop(),'normal');
env.naturalInput('Open notes',true);assert.equal(calls.pop()[0],'openNotes');
assert.equal(fields['chat-attachment'].files.length,1);
fields['chat-attachment'].files=[];
env.navigator.onLine=false;env.naturalInput('Stav vývoje');assert.equal(calls.pop(),'offline');
env.document.hidden=true;env.naturalInput('Open archive');env.document.hidden=false;
env.currentUserId=null;env.naturalInput('Open notes');assert.equal(calls.length,0);
console.log('Navigation and read-only routing checks passed');

// No network, microphone or session is used by the teaching UI.
class Control{
 constructor(){this.value='';this.children=[]}
 addEventListener(){}
 add(o){this.children.push(o)}
 append(o){this.children.push(o)}
 replaceChildren(){this.children=[]}
}
const prefs=new Map(),key='elio-pref:owner:phrases-v1';
Object.assign(env,{currentUserId:'owner',lang:{value:'cs'},navigator:{onLine:true},
 document:{hidden:false,createElement:()=>new Control()},
 Option:class{constructor(label,id){this.label=label;this.value=id}},
 localStorage:{getItem:k=>prefs.get(k),setItem:(k,v)=>prefs.set(k,v),removeItem:k=>prefs.delete(k)},
 $:id=>fields[id]??=new Control()
});
vm.runInNewContext(main.slice(main.indexOf('function renderPhrases('),main.indexOf('// End shortcut editor')),env);
env.renderPhrases(true);
const input=fields['phrase-input'],dest=fields['phrase-target'],list=fields['phrase-list'];
function teach(text,id='openNotes'){
 input.value=text;dest.value=id;fields['phrase-save'].onclick();
}
for(const text of ['','/nasad','Otevři poznámky','Nasaď návrh','Smaž účet','System health','not settings','a'.repeat(81),'a\nb','<script>']){
 teach(text);assert.equal(prefs.size,0,text);
}
teach('Složka plánů','openVoice');assert.equal(prefs.size,0);
teach('Můj zápisník');
assert.equal(list.children.length,1);
teach('muj   zapisnik!','openArchive');assert.equal(list.children.length,1);
input.value='muj zapisnik';fields['phrase-try'].onclick();
assert.match(fields['phrase-status'].textContent,/Poznámky/);
assert.equal(calls.length,0);
fields['chat-input'].value='draft';
env.naturalInput('MŮJ ZÁPISNÍK.',true);assert.equal(calls.pop()[0],'openNotes');
assert.equal(fields['chat-input'].value,'draft');
for(const raw of ['ne můj zápisník','můj zápisník a nastavení','Přelož můj zápisník','„můj zápisník“']){
 env.naturalInput(raw);assert.equal(calls.pop(),'normal');
}
const stale=list.children[0].children[0].onclick;
env.currentUserId=null;env.renderPhrases(true);
assert.equal(list.children.length,0);assert.equal(input.value,'');
env.currentUserId='other';env.renderPhrases(true);stale();
assert.equal(env.personalRequest('muj zapisnik'),'');assert.ok(prefs.has(key));
env.currentUserId='owner';env.renderPhrases(true);
list.children[0].children[0].onclick();assert.equal(prefs.has(key),false);
for(const id of ['openNotes','openArchive','openMemory','openSettings','openChat']){
 teach('Moje zkratka '+id,id);assert.equal(env.personalRequest('moje zkratka '+id),id);
}
for(let n=5;n<32;n++)teach('Položka '+n);
assert.equal(list.children.length,30);
prefs.set(key,JSON.stringify([{text:'Testování',action:'nasad'},{text:'Zkouška',action:'openVoice'}]));
assert.equal(env.personalRequest('Testování'),'');assert.equal(env.personalRequest('Zkouška'),'');
prefs.set(key,'{broken');env.renderPhrases(true);
assert.equal(env.personalRequest('Testování'),'');
assert.match(fields['phrase-status'].textContent,/Úložiště/);
assert.equal(prefs.get(key),'{broken');
console.log('Personal shortcut tests passed');
