import assert from 'node:assert/strict';
import {snapshot,prepare,publishable} from '../builder/project.mjs';
const file='js/experience.json';
const cfg={voice:{resumeMs:500,silenceRetries:3,networkRetries:1},tools:[]};
const data={[file]:JSON.stringify(cfg),'index.html':'<p>Chat</p>','.github/workflows/check.yml':'name: Test','supabase/functions/elio-chat/index.ts':'const secret="sb_secret' + '_fake"','.env':'secret'};
const read=p=>data[p];
const ctx=snapshot(Object.keys(data),read,0);
assert.equal(ctx.source['.env'],undefined);
assert.equal(ctx.source['supabase/functions/elio-chat/index.ts'],undefined);
assert.equal(new Set(Array.from({length:10},(_,i)=>snapshot(Object.keys(data),read,i).focus)).size,10);
const patch={file,before:'[]',after:'[{"cs":"Očíslovat","en":"Number","steps":["number"]}]'};
assert.ok(publishable(prepare([patch],ctx,read),read));
assert.equal(publishable(prepare([{file,before:'500',after:'750'}],ctx,read),read),false);
assert.equal(publishable(prepare([{file:'index.html',before:'Chat',after:'Chat CZ'}],ctx,read),read),false);
for(const edits of [[patch,patch],[{...patch,file:'../bad'}],[{...patch,before:'missing'}],[{file:'proposal.sql',before:'',after:'DROP TABLE t'}]])assert.throws(()=>prepare(edits,ctx,read));
assert.ok(prepare([{file:'.github/workflows/check.yml',before:'Test',after:'Check'}],ctx,read)[0].file.endsWith('.txt'));
console.log('Project scope and publication boundaries passed');
assert.ok(publishable(prepare([{file,before:'500',after:'550'}],ctx,read),read));
assert.ok(publishable([{file:'css/owner.css',code:'#app .chat-message{line-height:1.5;}'}],()=>''));
const extra=Array.from({length:10},(_,i)=>'js/module-'+i+'.mjs');
const long='x'.repeat(15500)+'Y'.repeat(2500)+'Z'.repeat(2500)+'x'.repeat(41000)+'END';
const sample=()=>long;
for(let i=0;i<extra.length;i++){
 const daily=snapshot(extra,sample,i);
 assert.equal(daily.source[extra[i]].length,18000);
 assert.ok(JSON.stringify(daily).length<200000);
}
const slices=Array.from({length:5},(_,i)=>snapshot(extra,sample,i*10).source[extra[0]]);
assert.ok(slices.some(s=>s.includes(long.slice(17000,19500))));
assert.ok(slices.some(s=>s.endsWith('END')));
const voiceFiles=['index.html',...extra,'tests/voice-pwa.mjs'];
const voice=snapshot(voiceFiles,p=>p==='index.html'?long+'const SpeechRecognition':long,2);
assert.ok(voice.source['index.html'].includes('const SpeechRecognition'));
assert.ok(voice.source['tests/voice-pwa.mjs']);

import {readFileSync} from 'node:fs';
for(const path of ['builder/project.mjs','tests/project.mjs']){
 const actual=readFileSync(path,'utf8');
 assert.equal(snapshot([path],()=>actual,9).source[path],actual);
}
for(const marker of ['-'.repeat(5)+'BEGIN RSA PRIVATE KEY','ghp_'+'a'.repeat(25),'AIza'+'b'.repeat(35)]){
 assert.equal(snapshot([file],()=>marker,0).source[file],undefined);
}
const token='eyJabc.'+'x'.repeat(3000)+'.signature';
const input=' '.repeat(17995)+token;
for(const day of [0,1]){
 const excerpt=snapshot([file],()=>input,day).source[file];
 assert.ok(excerpt.includes('*'));
 assert.doesNotMatch(excerpt,/eyJ|signature|xxx/);
}

import {eligibleRepair,requireTestedTree} from '../builder/project.mjs';
const approved=prepare([patch],ctx,read);
assert.ok(eligibleRepair([patch],approved,read));
assert.ok(eligibleRepair([patch],prepare([{file,before:'500',after:'600'}],ctx,read),read));
assert.ok(!eligibleRepair([patch],prepare([{file,before:'500',after:'601'}],ctx,read),read));
assert.ok(!eligibleRepair([patch,patch],approved,read));
assert.ok(!eligibleRepair([{file:'index.html'}],approved,read));
assert.ok(!eligibleRepair([patch],[...approved,...approved],read));
assert.ok(!eligibleRepair([patch],[{file,code:'invalid'}],read));
assert.ok(!eligibleRepair([{file:'index.html'}],[{file:'index.html',code:'<p>Edit</p>'}],read));
const cssFile='css/owner.css';
assert.ok(eligibleRepair([{file:cssFile}],[{file:cssFile,code:'#app .chat-message{line-height:1.6;}'}],()=>''));
assert.ok(!eligibleRepair([{file:cssFile}],[{file:cssFile,code:'#app .chat-message{display:none;}'}],()=>''));
const tree='a'.repeat(40);
requireTestedTree(tree,tree);
assert.throws(()=>requireTestedTree(tree,'b'.repeat(40)));
assert.throws(()=>requireTestedTree('',''));

const styles={file:cssFile,code:'#app .chat-message{line-height:1.6;}'};
const both=p=>p===cssFile?'':read(p);
const pair=[styles,...approved];
assert.ok(publishable(pair,both));
assert.ok(publishable(pair.toReversed(),both));
assert.ok(eligibleRepair([patch,{file:cssFile}],pair,both));
assert.ok(!eligibleRepair([patch,{file:'index.html'}],pair,both));
assert.ok(!eligibleRepair([patch,{file:cssFile}],approved,both));
assert.ok(!publishable([styles,styles],both));
assert.ok(!publishable([...pair,styles],both));
assert.ok(!publishable([styles,{file:'index.html',code:'new'}],both));
assert.ok(!publishable([styles,...prepare([{file,before:'500',after:'700'}],ctx,read)],both));
assert.ok(!publishable([{...styles,code:'#app .chat-message{padding:1px;}'},...approved],both));

const capabilities=ctx.releaseOptions[file];
assert.deepEqual(capabilities.resumeMs,[400,600]);
assert.ok(capabilities.appendUniqueTool.steps.includes('number'));
const full={...cfg,voice:{...cfg.voice,resumeMs:1000},tools:Array(8).fill({}),buttons:[{view:'voice'}]};
const plan=snapshot([file,cssFile],p=>p===file?JSON.stringify(full):styles.code,5).releaseOptions;
assert.equal(plan[file].resumeMs,null);
assert.equal(plan[file].appendUniqueTool,null);
assert.ok(!plan[file].unusedButtonViews.includes('voice'));
assert.ok(!plan[cssFile].appendOneRule.includes('#app .chat-message'));
assert.equal(plan.otherChanges,'review');
assert.equal(snapshot([file],()=>'{',1).releaseOptions[file],undefined);

const planned={area:2,reason:'test',last:'2026-12-10',outcome:'failed'};
const plannedFiles=['index.html','tests/voice-pwa.mjs','tests/editor.mjs'];
const selectArea=p=>snapshot(plannedFiles,name=>name==='index.html'?long+'const SpeechRecognition':long,1,p);
const selected=selectArea(planned);
assert.equal(selected.focus,'voice');
assert.deepEqual(selected.audit,planned);
assert.ok(selected.source['index.html'].includes('const SpeechRecognition'));
assert.ok(selected.source['tests/voice-pwa.mjs']);
for(const area of [undefined,null,-1,10,2.1,'2']){
 const fallback=selectArea({area});
 assert.equal(fallback.focus,'backend and search');
 assert.equal(fallback.audit,undefined);
}
for(let area=0;area<10;area++){
 assert.equal(selectArea({area}).focus,snapshot([],()=>'',area).focus);
}

import {featureBundle,canRelease,reviewDecision} from '../builder/project.mjs';
const yes={author:'gemini-3.5-flash-lite',reviewer:'gemini-3.1-flash-lite',decision:'approve'};
const items=[{cs:'Očíslovat',en:'Number',steps:['number']},{cs:'Odrážky',en:'Bullets',steps:['bullets']}];
const nav={cs:'Poznámky',en:'Notes',view:'notes'};
const batch=(options={})=>[{file,code:JSON.stringify({...cfg,tools:items,buttons:[nav],...options})}];
assert.ok(featureBundle(batch(),read));
assert.ok(canRelease(batch(),batch(),read,false,yes));
assert.ok(canRelease(batch(),batch(),read,true,yes));
assert.ok(canRelease(batch(),[...batch(),styles],both,false,yes));
assert.ok(!canRelease([{file:'index.html'}],batch(),read,true,yes));
assert.ok(!canRelease([], [{file:'index.html',code:'x'}],read,false,yes));
for(const review of [undefined,{}, {...yes,reviewer:yes.author},{...yes,decision:'risk'},{...yes,decision:'uncertain'},{...yes,decision:'approve!'}]){
 assert.ok(!canRelease([],batch(),read,false,review));
 assert.ok(!canRelease([],prepare([patch],ctx,read),read,false,review));
 assert.ok(!reviewDecision(review).approved);
}
for(const change of [{voice:{...cfg.voice,resumeMs:550}},{buttons:[nav,{...nav,cs:'Paměť',en:'Memory',view:'memory'}]},
 {tools:[items[0],{...items[1],steps:['number']}]},{tools:[items[0],{...items[1],en:'NUMBER'}]},
 {tools:[items[0],{...items[1],steps:['eval']}]}])assert.ok(!featureBundle(batch(change),read));
assert.ok(!featureBundle(batch(),()=>JSON.stringify({...cfg,tools:[items[1]]})));

const objective=snapshot(plannedFiles,name=>name==='index.html'?long+'const SpeechRecognition':long,1,{...planned,goal:'Ověřit',impact:{versions:[]}});
assert.equal(objective.audit.goal,'Ověřit');
assert.equal(objective.audit.impact,undefined);
const service=snapshot(plannedFiles,()=>long,1,{area:1,goal:'Měřit',impact:{signal:'slower',versions:[]}});
assert.equal(service.audit.impact.signal,'slower');

const resumedPaths=['supabase/functions/elio-chat/index.ts','tests/editor.mjs','index.html','js/metrics.mjs'];
const resumed=snapshot(resumedPaths,()=> 'x'.repeat(120000),1,{area:1,id:'a'.repeat(36),outcome:'failed'});
assert.deepEqual(Object.keys(resumed.source).slice(0,2),resumedPaths.slice(0,2));
assert.ok(Object.values(resumed.source).reduce((n,s)=>n+s.length,0)<=64000);
assert.equal(resumed.source[resumedPaths[0]].length,41000);
assert.match(resumed.audit.recovery,/Previous generation/);
