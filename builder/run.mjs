import {audit} from './audit.mjs';
import {deepStrictEqual} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,lstatSync} from 'node:fs';
import {finalize,inspect} from './release.mjs';
import {validate,files,targets} from './guard.mjs';
const read=p=>readFileSync(p,'utf8');
const run=(bin,...args)=>execFileSync(bin,args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:45000});
const git=(...args)=>run('git',...args).trim();
const api='https://lucnbhknfonebrawwwrq.supabase.co/functions/v1/elio-builder';
const repo='tomii2005/Atlas-ia';
const url='https://api.github.com/repos/'+repo+'/pages/builds';
const headers={Authorization:'Bearer '+process.env.GH_TOKEN,Accept:'application/vnd.github+json'};
async function invoke(data){
  const res=await fetch(process.env.ACTIONS_ID_TOKEN_REQUEST_URL+'&audience=elio-builder-lucnbhknfonebrawwwrq',{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}});
  if(!res.ok)throw Error('OIDC');
  const {value}=await res.json();
  const response=await fetch(api,{method:'POST',headers:{Authorization:'Bearer '+value,'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(75000)});
  if(!response.ok)throw Error('Runner HTTP '+response.status);
  return response.json();
}
function verify(){
  for(const name of ['check-ui','account','voice-pwa','editor','builder','release','autonomy','provider-cost'])run(process.execPath,'tests/'+name+'.mjs');
}
function rollback(){
  const commit=git('log','-1','--format=%H','--grep=^ELIO auto ','--',...files);
  if(!commit||!/^ELIO auto [0-9a-f-]{36}$/.test(git('log','-1','--format=%s',commit)))throw Error();
  const affected=git('diff','--name-only',commit+'^',commit).split('\n');
  if(affected.some(p=>!files.includes(p))||git('diff','--name-only',commit,'HEAD','--',...affected))throw Error();
  return affected.map(file=>({file,code:run('git','show',commit+'^:'+file)}));
}
const root='https://tomii2005.github.io/Atlas-ia/';
function commitChanges(subject){
  git('add','--',...files);
  git('-c','user.name=github-actions[bot]','-c','user.email=41898282+github-actions[bot]@users.noreply.github.com','commit','-m',subject);
  const sha=git('rev-parse','HEAD');
  git('push','origin','HEAD:refs/heads/main');
  return sha;
}
const io={
  request:async()=> (await fetch(url,{method:'POST',headers,signal:AbortSignal.timeout(10000)})).ok,
  wait:()=>new Promise(resolve=>setTimeout(resolve,5000)),
  latest:async()=>{
    const r=await fetch(url+'/latest',{headers,signal:AbortSignal.timeout(8000)});
    return r.ok?await r.json():null;
  },
  probe:async sha=>{
    const checks=await Promise.all([...files,'index.html','js/studio-tools.mjs'].map(async path=>{
      const r=await fetch(root+path+'?verify='+sha,{cache:'no-store',signal:AbortSignal.timeout(9000)});
      if(!r.ok)return r.status===404?false:null;
      const data=await r.text();
      if(path==='index.html')return data.includes('id="login"')&&data.includes('id="studio-tools"')&&data.includes('kodhistorie')&&data.includes('./js/metrics.mjs');
      return data===read(path);
    }));
    return checks.includes(false)?false:checks.includes(null)?null:true;
  },
  head:()=>git('ls-remote','origin','refs/heads/main').split(/\s/)[0],
  restore:sha=>{
    git('restore','--source='+sha+'^','--',...files);
    verify();
    return commitChanges('ELIO restore '+sha);
  }
};
function sourceContext(){
  const h=read('index.html');
  const section=(a,b)=>h.slice(h.indexOf(a),h.indexOf(b,h.indexOf(a))).slice(0,32000);
  return JSON.stringify({...Object.fromEntries([...files,'css/style.css','js/studio-tools.mjs','service-worker.js','tests/voice-pwa.mjs'].map(p=>[p,read(p)])),
    voiceChecks:section("function asksHealth(","async function sendComposer("),
    voice:section('let voiceRules=', 'function calculateTool(')+section('const SpeechRecognition =','// ODESLÁNÍ Z HLASOVÉHO REŽIMU'),
    chat:section('async function sendChatMessage','const SpeechRecognition ='),
    ui:section('<section id="app"','<section class="view" id="view-settings"'),
    studio:section('function updateStudioCount','const promptGroups=')
  });
}
async function monitor(){
  let web=false,ms=0;
  for(let n=0;n<5&&!web;n++){
  if(n)await new Promise(resolve=>setTimeout(resolve,10000));
  const start=Date.now();
  try{
    const response=await fetch(root+'?status='+process.env.GITHUB_RUN_ID+'-'+n,{signal:AbortSignal.timeout(10000)});
    const html=await response.text();
    web=response.ok&&['id="login"','data-delete-conversation=','function naturalInput(','semantic:true','function dispatchIntent(','id="view-buttons"','E.L.IO. V20'].every(marker=>html.includes(marker));
  }catch{}
  ms=Date.now()-start;
  }
  let ok=web,detail=web?'Web V20.2 včetně rozpoznávání záměru je dostupný, testy prošly.':'Web není dostupný nebo neobsahuje aktuální rozhraní. Prověř GitHub Pages.';
  try{verify()}catch{
    ok=false;detail='Testy neprošly. Zkontroluj poslední změnu v historii.';
    try{
      const latest=git('rev-parse','HEAD');
      if(/^ELIO auto [0-9a-f-]{36}$/.test(git('log','-1','--format=%s'))&&await io.head()===latest){
        const edits=rollback();validate(edits);
        for(const e of edits)writeFileSync(e.file,e.code);
        verify();
        const restored=commitChanges('ELIO restore '+latest);
        detail=(await inspect(restored,io))==='ok'?'Testy selhaly. Obnovena ověřená verze.':'Návrat zapsán, ověř web.';
      }
    }catch{detail='Testy selhaly. Automatická oprava se nepotvrdila.'}
    await invoke({op:'monitor',sample:{ok,detail,ms}});
    throw Error('Verification failed');
  }
  await invoke({op:'monitor',sample:{ok,detail,ms}});
  return ok;
}
async function main(){
  if(process.env.GITHUB_REPOSITORY!==repo||process.env.GITHUB_REF!=='refs/heads/main')throw Error('Wrong origin');
  for(const p of files)if(!lstatSync(p).isFile())throw Error('Invalid target');
  const healthy=await monitor();
  const source=sourceContext();
  let job=await invoke({op:'claim',source,selectors:targets});
  let autonomous=false;
  if(job.empty){
    if(!healthy)return;
    const ids=audit(read,p=>lstatSync(p).size).map(f=>f.id).filter(id=>id==='studio-unique'||id.startsWith('modularity-'));
    if(!ids.length)return;
    autonomous=true;
    job=await invoke({op:'claim',source,selectors:targets,diagnostic:'audit:'+ids.join(',')});
    if(job.empty){console.log('No eligible finding');return}
  }
  if(!/^[a-f0-9-]{36}$/.test(job.id))throw Error('Invalid job');
  const id=job.id;
  let result={status:'failed'},diagnostic='',phase='validace návrhu';
  try{
    if(job.kind==='analysis')result.status='analyzed';
    else{
      for(let attempt=0;attempt<2;attempt++){
        try{
          const edits=job.kind==='undo'?rollback():job.changes;
          validate(edits);
          if(autonomous){
            if(job.kind!=='code'||edits.length!==1||edits[0].file!=='js/experience.json')throw Error('Unexpected audit edit');
            const expected=JSON.parse(read('js/experience.json'));
            expected.tools.push({cs:'Odstranit duplicity',en:'Remove duplicates',steps:['trim','nonempty','unique']});
            deepStrictEqual(JSON.parse(edits[0].code),expected);
          }
          for(const {file,code} of edits)writeFileSync(file,code);
          if(!git('diff','--name-only','--',...files)){result.status='unchanged';break}
          phase='testy';verify();result.status='ready';break;
        }catch(e){
          diagnostic=(phase==='testy'?'Selhal test '+String(e.message).match(/tests\/[\w-]+\.mjs/)?.[0]:'Neplatný formát změny '+(Array.isArray(job.changes)?job.changes.map(c=>files.includes(c?.file)?c.file:'nepovolený soubor').join(', '):'' )).slice(0,220);
          if(autonomous||attempt||job.kind!=='code')throw e;
          git('restore','--',...files);
          const invalid=JSON.stringify(job.changes||[]).slice(0,10000);
          job=await invoke({op:'retry',id,source,selectors:targets,invalid,diagnostic});
          if(job.id!==id||job.kind!=='code')throw Error();
          phase='validace návrhu';
        }
      }
      if(result.status==='ready'){
        result.status='failed';phase='zápis do GitHubu';
        const sha=commitChanges('ELIO auto '+id);
        result=await finalize(sha,io);
      }
    }
  }catch{result.status='failed';diagnostic=diagnostic||'Nedokončený krok – '+phase}
  await invoke({op:'finish',id,report:job.report||'',diagnostic,...result});
  console.log('Build status: '+result.status);
  if(!['analyzed','unchanged','published'].includes(result.status))process.exitCode=1;
}
main().catch(e=>{console.error(/^Runner HTTP \d+$/.test(e.message)?e.message:'Builder unavailable');process.exitCode=1});
