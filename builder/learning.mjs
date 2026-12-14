// Synthetic teacher examples only. Never read or persist conversations.
import vm from 'node:vm';
import {intentSource,cases,makeProbe} from './impact.mjs';

export function exercises(){
 const samples=[];
 function add(area,expected,train,exam,prefixes,ends){
  for(const [split,roots] of [['practice',train],['exam',exam]]){
   for(const root of roots)for(const prefix of prefixes)for(const end of ends)
    samples.push({area,split,input:prefix+root+end,expected});
  }
 }
 const cs=['','Prosím, ','E.L.IO., '],en=['','Please, ','E.L.IO., '],marks=['','?'];
 add('health-cs','diag',['Jaký je stav Elia','Jak se daří aplikaci E.L.IO.','Je E.L.IO. v provozu'],
  ['Je E.L.IO. funkční','Je aplikace v provozu','Jak je na tom E.L.IO.'],cs,marks);
 add('health-en','diag',['Is E.L.IO. online','Show app status','How is the app doing'],
  ['Is the app online','Check system health','Is E.L.IO. working'],en,marks);
 add('foreign-app','',['Jak funguje aplikace WhatsApp','Jaký je stav aplikace Spotify','Jak funguje E.L.IO. ve srovnání s ChatGPT'],
  ['Jak funguje aplikace Mapy','Jaký je stav aplikace Signal','Jak funguje E.L.IO. oproti Siri'],cs,marks);
 add('quoted-request','',['Vysvětli větu „stav aplikace“','Přelož „stav aplikace“','Napiš příklad na téma stav systému'],
  ['Přepiš text „stav aplikace“','Co znamená stav systému','Jak se anglicky řekne stav aplikace'],cs,marks);
 add('development','kodstav',['Stav vývoje','Jak pokračuje vývoj Elia'],['Stav úpravy','Jak je na tom vývoj'],cs,marks);
 add('history','kodhistorie',['Historie úprav','Ukaž historii vývoje'],['Zobraz historii úprav','Historie vývoje Elia'],cs,marks);
 add('ordinary-chat','',['Jak je na tom baterie','Stav účtu','Kdy bude hotová objednávka'],
  ['Jak je na tom auto','Stav reklamace','Kde je moje zásilka'],cs,marks);
 add('do-not-act','',['Nenasazuj návrh','Co znamená nasadit návrh','Přelož „oprav hlasový režim“'],
  ['Neopravuj hlasový režim','Jak se řekne zveřejni návrh','Proč měnit nastavení hlasu'],cs,marks);
 return samples;
}

// Run only the reviewed checkout. Unreviewed patch evaluation stays in Docker.
export function assess(html,samples=exercises()){
 const box=vm.createContext({}, {codeGeneration:{strings:false,wasm:false}});
 vm.runInContext(intentSource(html),box,{timeout:1000});
 const inputs=samples.map(s=>s.input);
 const actual=vm.runInContext(JSON.stringify(inputs)+'.map(q=>intent(q))',box,{timeout:1000});
 return samples.map((s,i)=>({...s,pass:actual[i]===s.expected}));
}

// Estimate recurring errors by family. A family that now passes needs no lesson.
export function lesson(rows,previous=[],day=0){
 const practice=rows.filter(s=>s.split==='practice');
 const old=new Set(previous);
 const groups=[...new Set(practice.map(s=>s.area))].map(area=>{
  const all=practice.filter(s=>s.area===area),failed=all.filter(s=>!s.pass);
  const repeated=failed.filter(s=>old.has(s.input)).length;
  const missed=rows.filter(s=>s.area===area&&s.split==='exam'&&!s.pass).length;
  return {area,failed,repeated,missed,score:(failed.length+repeated+missed)/(3*all.length)};
 }).filter(g=>g.failed.length||g.missed).sort((a,b)=>b.score-a.score||a.area.localeCompare(b.area));
 if(!groups.length)return null;
 const best=groups[0],choices=groups.filter(g=>g.score===best.score);
 const group=choices[day%choices.length];
 const offset=day%Math.max(1,group.failed.length);
 const examples=group.failed.slice(offset).concat(group.failed.slice(0,offset)).slice(0,3)
  .map(({input,expected})=>({input,expected:expected||'ordinary chat'}));
 return {area:group.area,errors:group.failed.length,repeated:group.repeated,unseenMisses:group.missed,examples,
  goal:'Generalize to new wording. Preserve correct cases. Do not trigger actions for quotes or unrelated questions.'};
}
export function summary(rows){
 const count=split=>rows.filter(r=>r.split===split&&r.pass).length;
 return {practice:count('practice'),exam:count('exam'),total:rows.length,
   errors:rows.filter(r=>r.split==='practice'&&!r.pass).map(r=>r.input)};
}

// A generated improvement must fix a held-out example or an original benchmark,
// while preserving every previously correct practice and exam answer.
// Extra forms rotate independently of the fixed regression suite. Freeze the day
// in the runner so the baseline, the audit and the proposed change see the same set.
export function dailyExercises(day){
 const all=exercises();
 const more=all.filter(s=>!s.input.endsWith('?')&&!/^(Prosím, |Please, |E\.L\.IO\., )/.test(s.input))
  .map(s=>{
   const en=s.area==='health-en';
   const greetings=en?['Hi, ','Please, ','E.L.IO., please, ','Hello, ']:
     ['Ahoj, ','Prosím, ','E.L.IO., prosím, ','Dobrý den, '];
   const ending=['?!','…','  ?',' !','...'][day%5];
   const body=day%3===0?s.input.toUpperCase():day%3===1?s.input.replaceAll(' ','  '):
     s.input.normalize('NFD').replace(/\p{Diacritic}/gu,'');
   return {...s,input:greetings[day%4]+body+ending};
  });
 return all.concat(more);
}
export function dailyProbe(items){
 return makeProbe([...cases,...items.map(s=>[s.input,s.expected,s.split])]);
}

// Learn a small normalization policy from labeled practice requests. Only advise
// the reviewer. Candidate policy changes never dispatch user commands.
const rules=[
 ['strip-czech-courtesy',s=>s.replace(/^(?:Mohl bys mi říct|Prosím tě, řekni mi|Můžeš mi povědět)[, ]+/iu,'')],
 ['strip-english-courtesy',s=>s.replace(/^(?:Could you tell me|Can you tell me|Please tell me)[, ]+/i,'')],
 ['strip-polite-ending',s=>s.replace(/, (?:prosím|please|díky|thanks)[?!.]*$/iu,'')],
 ['strip-navigation-request',s=>s.replace(/^(?:Tak prosím,|Teď prosím,|Ještě prosím,|Would you please|Could you please|Can you please) +/iu,'')],
 ['navigation-synonyms',s=>s.replace(/^(?:Take me to|Bring me to|Switch me to|Navigate to) /i,'Open ')
    .replace(/^(?:Přejdi do|Přepni mě do|Vezmi mě do|Jdi do) (poznámek|archivu|paměti|nastavení|chatu)$/iu,
     (_,noun)=>'Otevři '+({'poznámek':'poznámky',archivu:'archiv','paměti':'paměť','nastavení':'nastavení',chatu:'chat'})[noun.toLowerCase()])],
 ['collapse-spaces',s=>s.replace(/\s+/gu,' ').trim()]
];
export function challenges(day){
 const cs=['Mohl bys mi říct, ','Prosím tě, řekni mi, ','Můžeš mi povědět, '];
 const en=['Could you tell me, ','Can you tell me, ','Please tell me, '];
 const result=[];
 for(const s of exercises()){
  if(s.input.endsWith('?')||/^(Prosím, |Please, |E\.L\.IO\., )/.test(s.input))continue;
  const english=s.area==='health-en';
  const i=(day+Number(s.split==='exam'))%3;
  const prefix=(english?en:cs)[i];
  const suffix=english?(s.split==='exam'?', thanks?':', please?'):(s.split==='exam'?', díky?':', prosím?');
  for(const input of [prefix+s.input+'?',s.input+suffix,prefix+s.input+suffix])
    result.push({...s,input});
 }
 return result;
}
export function fitPolicy(html,rows){
 const practice=rows.filter(s=>s.split==='practice'),exam=rows.filter(s=>s.split==='exam');
 const apply=(samples,mask)=>assess(html,samples.map(s=>({...s,input:rules.reduce((q,[,fn],i)=>mask&(1<<i)?fn(q):q,s.input)})));
 const score=(old,next)=>old.some((s,i)=>s.pass&&!next[i].pass)?-1:next.filter((s,i)=>s.pass&&!old[i].pass).length;
 let best=0,gain=0;
 for(let mask=1;mask<2**rules.length;mask++){
  const n=score(practice,apply(practice,mask));
  if(n>gain){best=mask;gain=n}
 }
 if(!best||!exam.length)return null;
 const validation=score(exam,apply(exam,best));
 if(validation<=0)return null;
 return {rules:rules.filter((_,i)=>best&(1<<i)).map(([name])=>name),practiceGain:gain,examGain:validation,
  status:'offline candidate only, verify independently before any use'};
}

// Additional contrast pairs cover real navigation controls. Opening voice mode
// can start a microphone, so it is intentionally outside this shortcut list.
export function navigationExercises(day){
 const result=[];
 const views=[
  ['openNotes','poznámky','notes'],['openArchive','archiv','archive'],
  ['openMemory','paměť','memory'],['openSettings','nastavení','settings'],['openChat','chat','chat']
 ];
 for(const [action,cs,en] of views){
  for(const split of ['practice','exam']){
   const exam=split==='exam';
   for(const english of [false,true]){
    const target=english?en:cs;
    const verbs=english?(exam?['Show','Switch to']:['Open','Go to']):(exam?['Zobraz','Přepni na']:['Otevři','Ukaž']);
    const prefix=english?(exam?'Could you ':'Please, '):(exam?'Mohl bys mi ':'Prosím, ');
    const suffix=english?(exam?', thanks.':', please.'):(exam?', díky.':', prosím.');
    const area='navigation-'+action+(english?'-en':'-cs');
    for(const verb of verbs){
     const root=verb+' '+target;
     const spoken=day%3===0?root.toUpperCase():day%3===1?root.normalize('NFD').replace(/\p{Diacritic}/gu,''):root.replace(' ','   ');
     for(const input of [root,prefix+spoken+'?',root+suffix,prefix+spoken+suffix])
       result.push({area,split,input,expected:action});
     const negatives=english?['Translate "'+root+'"','Do not '+root,root+' in WhatsApp','What does '+root+' mean?']:
       ['Přelož „'+root+'“','Nechci '+root,root+' v aplikaci Signal','Co znamená '+root+'?'];
     for(const input of negatives)result.push({area:'not-navigation',split,input,expected:''});
    }
   }
  }
 }
 return result;
}
// Keep harder, previously unseen wrappers separate from the fixed regression set.
export function transferExercises(day){
 const cs=['Tak prosím,','Teď prosím,','Ještě prosím,'];
 const en=['Would you please','Could you please','Can you please'];
 const out=[];
 for(const sample of navigationExercises(day)){
  if(!sample.expected||!/^(?:Open|Go to|Show|Switch to|Otevři|Ukaž|Zobraz|Přepni na) /.test(sample.input)||/[?.,]/.test(sample.input))continue;
  const prefixes=sample.area.endsWith('-en')?en:cs;
  const prefix=prefixes[(day+Number(sample.split==='exam'))%3];
  const base=sample.input.toLowerCase();
  const translated=sample.area.endsWith('-en')?'Translate':'Přelož';
  out.push({...sample,input:prefix+' '+base+'?'});
  out.push({...sample,area:'quoted-navigation',input:translated+' „'+prefix+' '+base+'?“',expected:''});
 }
 return out;
}
export function batchFor(day){
 return dailyExercises(day).concat(challenges(day),navigationExercises(day),transferExercises(day),conversationalExercises(day));
}

// Vary the grammar, not just punctuation. Contrast a direct request with
// a quotation, a different application and a request not to navigate.
export function conversationalExercises(day){
 const result=[];
 for(const [action,cs,en] of [
  ['openNotes','poznámek','notes'],['openArchive','archivu','archive'],
  ['openMemory','paměti','memory'],['openSettings','nastavení','settings'],['openChat','chatu','chat']
 ]){
  for(const split of ['practice','exam']){
   const i=(day+Number(split==='exam'))%4;
   for(const english of [false,true]){
    const target=english?en:cs;
    const prefix=english?['Take me to','Bring me to','Switch me to','Navigate to'][i]:
     ['Přejdi do','Přepni mě do','Vezmi mě do','Jdi do'][i];
    const request=prefix+' '+target;
    const negatives=english?['Do not '+request,'Explain “'+request+'”',request+' in another app']:
     ['Nechci říct '+request,'Jak přeložit „'+request+'“',request+' v jiné aplikaci'];
    result.push({input:request,expected:action,area:english?'spoken-en':'spoken-cs',split});
    for(const input of negatives)result.push({input,expected:'',area:'spoken-negative',split});
   }
  }
 }
 return result;
}
