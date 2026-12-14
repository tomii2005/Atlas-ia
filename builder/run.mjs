import {relatedEvidence} from './source.mjs';
import {cases,needsIntentCheck,impactFailures} from './impact.mjs';
import {assess,lesson,summary,batchFor,dailyProbe,fitPolicy} from './learning.mjs';
import {section as excerpt,protectedSource,fitContext} from './context.mjs';
import {runnerResult,GenerationClosed,healthDetail,suites,checkScript,explainFailure,repairable,repair} from './checks.mjs';
import {chmodSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {stripTypeScriptTypes} from 'node:module';
import {snapshot,prepare,checkToolGain,canRelease,reviewDecision,requireTestedTree} from './project.mjs';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,lstatSync} from 'node:fs';
import {finalize,inspect,probeFiles,confirmDelayed,auditDelivery,monitoredFiles} from './release.mjs';
import {validate,files,targets} from './guard.mjs';
const read=p=>readFileSync(p,'utf8');
const run=(bin,...args)=>execFileSync(bin,args,{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:45000});
const git=(...args)=>run('git',...args).trim();
const api='https://lucnbhknfonebrawwwrq.supabase.co/functions/v1/elio-builder';
const repo='tomii2005/Atlas-ia';
const url='https://api.github.com/repos/'+repo+'/pages/builds';
const headers={Authorization:'Bearer '+process.env.GH_TOKEN,Accept:'application/vnd.github+json'};
async function invoke(data){
  const res=await fetch(process.env.ACTIONS_ID_TOKEN_REQUEST_URL+'&audience=elio-builder-lucnbhknfonebrawwwrq',{headers:{Authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},signal:AbortSignal.timeout(10000)});
  if(!res.ok)throw Error('OIDC');
  const {value}=await res.json();
  const response=await fetch(api,{method:'POST',headers:{Authorization:'Bearer '+value,'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(115000)});
  return runnerResult(response,data.op);
}
function verify(){
  let scenarios,microphone,pairs,ratings,replacements;
  for(const name of suites){
    const output=run(process.execPath,'tests/'+name+'.mjs');
    if(name==='compare'){
      pairs=Number(output.match(/^Model pair cases: (\d+)\b/m)?.[1]);
      replacements=Number(output.match(/^Replacement cases: (\d+)\b/m)?.[1]);
      if(!Number.isSafeInteger(replacements)||replacements<155520)throw Error('Missing replacement coverage');
      ratings=Number(output.match(/^Rated routing cases: (\d+)\b/m)?.[1]);
      if(!Number.isSafeInteger(ratings)||ratings<186624)throw Error('Missing rating coverage');
      if(!Number.isSafeInteger(pairs)||pairs<10080)throw Error('Missing tests/compare.mjs coverage');
    }
    if(name==='matrix'){
      scenarios=Number(output.match(/^Scenarios passed: (\d+)\b/m)?.[1]);
      microphone=Number(output.match(/^Voice scenarios: (\d+)\b/m)?.[1]);
      if(!(microphone>=2388&&scenarios>=microphone))throw Error('Missing tests/matrix.mjs voice coverage');
    }
  }
  return {scenarios,microphone,pairs,ratings,replacements};
}
function rollback(){
  const commit=git('log','-1','--format=%H','--grep=^ELIO auto ','--',...files);
  if(!commit||!/^ELIO auto [0-9a-f-]{36}$/.test(git('log','-1','--format=%s',commit)))throw Error();
  const affected=git('diff','--name-only',commit+'^',commit).split('\n');
  if(affected.some(p=>!files.includes(p))||git('diff','--name-only',commit,'HEAD','--',...affected))throw Error();
  return affected.map(file=>({file,code:run('git','show',commit+'^:'+file)}));
}
const root='https://tomii2005.github.io/Atlas-ia/';
function commitChanges(subject,testedTree){
  git('add','--',...files);
  if(testedTree!==undefined)requireTestedTree(testedTree,git('write-tree'));
  git('-c','user.name=github-actions[bot]','-c','user.email=41898282+github-actions[bot]@users.noreply.github.com','commit','-m',subject);
  const sha=git('rev-parse','HEAD');
  if(testedTree!==undefined)requireTestedTree(testedTree,git('rev-parse','HEAD^{tree}'));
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
  probe:sha=>probeFiles([...files,'index.html','js/studio-tools.mjs','service-worker.js','css/style.css'],
    read,path=>fetch(root+path+'?verify='+sha,{cache:'no-store',signal:AbortSignal.timeout(9000)}),
    git('diff','--name-only',sha+'^',sha,'--',...files).split('\n')),
  liveProbe:(sha,attempt)=>probeFiles(monitoredFiles,read,
    path=>fetch(root+path+'?audit='+sha+'-'+process.env.GITHUB_RUN_ID+'-'+attempt,
      {cache:'no-store',signal:AbortSignal.timeout(9000)}),monitoredFiles),
  head:()=>git('ls-remote','origin','refs/heads/main').split(/\s/)[0],
  restore:sha=>{
    git('restore','--source='+sha+'^','--',...files);
    verify();
    return commitChanges('ELIO restore '+sha);
  }
};
function sourceContext(){
  const clean=p=>protectedSource(read(p))??'';
  const h=clean('index.html');
  const section=(a,b)=>excerpt(h,a,b);
  const source={...Object.fromEntries([...files,'css/style.css','js/studio-tools.mjs','service-worker.js','tests/voice-pwa.mjs'].map(p=>[p,clean(p)])),
    voiceChecks:section("function asksHealth(","async function sendComposer("),
    voice:section('let voiceRules=', 'function calculateTool(')+section('const SpeechRecognition =','// ODESLÁNÍ Z HLASOVÉHO REŽIMU'),
    chat:section('async function sendChatMessage','const SpeechRecognition ='),
    ui:section('<section id="app"','<section class="view" id="view-settings"'),
    studio:section('function updateStudioCount','const promptGroups=')
  };
  return JSON.stringify(fitContext({source}).source);
}
const day=Math.floor(Date.parse(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Prague'}).format(new Date()))/86400000);
const exercises=batchFor(day);
const probeScript=dailyProbe(exercises);
const evaluationSize=exercises.length+cases.length;
async function monitor(){
  let web=false,matching=false,ms=0;
  const revision=git('rev-parse','HEAD');
  for(let n=0;n<5&&!(web&&matching);n++){
  if(n)await new Promise(resolve=>setTimeout(resolve,10000));
  const start=Date.now();
  try{
    web=matching=false;
    const response=await fetch(root+'?status='+process.env.GITHUB_RUN_ID+'-'+n,{signal:AbortSignal.timeout(10000)});
    const html=await response.text();
    matching=html===read('index.html');
    web=response.ok&&!response.redirected&&['id="login"','data-delete-conversation=','function naturalInput(','semantic:true','function dispatchIntent(','id="view-buttons"'].every(marker=>html.includes(marker));
  }catch{}
  ms=Date.now()-start;
  }
  let ok=web&&matching,detail,coverage;
  try{coverage=verify()}catch{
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
  let sandbox='';
  if(['push','workflow_dispatch'].includes(process.env.GITHUB_EVENT_NAME)){
    sandbox=isolatedChecks(args=>git(...args));
    console.log('Sandbox: '+sandbox);
    if(sandbox!==passedChecks)ok=false;
  }
  detail=healthDetail({web,matching,revision,sandbox,...coverage});
  if(web&&(!sandbox||sandbox===passedChecks)){
    const delivery=await auditDelivery(revision,io,process.env.GITHUB_EVENT_NAME==='schedule');
    detail+='\n'+delivery.detail;
    ok=ok&&delivery.ok;
  }
  const confirmed=ok?
    await confirmDelayed(revision,git('log','-1','--format=%s'),io):undefined;
  const checkModels=process.env.GITHUB_EVENT_NAME==='push'&&process.env.GITHUB_RUN_ATTEMPT==='1'&&
    git('diff','--name-only','HEAD^','HEAD').split('\n').some(path=>['supabase/functions/elio-builder/index.ts','supabase/functions/elio-chat/index.ts'].includes(path));
  const training=assess(read('index.html'),exercises);
  const score=summary(training);
  detail+='\nLokální záměry · cvičení '+score.practice+'/'+(score.total/2)+' · kontrola '+score.exam+'/'+(score.total/2)+'.';
  const stats=await invoke({op:'monitor',sample:{ok,detail,ms,confirmed},checkModels});
  return {training,healthy:ok&&matching,plan:stats?.plan,recovery:stats?.recovery};
}
const fullCoverage='testy prošly, všech '+evaluationSize+' vět bylo správně už před změnou, další přínos neověřen';
const passedChecks='testy v izolovaném prostředí prošly';
function isolatedChecks(stage,probe=false){
  const mount=probe?['-v',process.cwd()+'/index.html:/baseline.html:ro']:[];
  const script=probe?probeScript+'\n'+checkScript+'\nexit "$impact"':checkScript;
  const dir=mkdtempSync(tmpdir()+'/elio-check-');
  let checks='neověřeno',started=false;
  try{
    stage(['checkout-index','--all','--prefix='+dir+'/']);
    chmodSync(dir,0o755);
    started=true;
    execFileSync('docker',['run','--rm','--network=none','--read-only','--cap-drop=ALL','--security-opt=no-new-privileges','--user=65534:65534','--memory=768m','--pids-limit=64','--cpus=1','--tmpfs','/tmp:rw,nosuid,nodev,size=64m',...mount,'-v',dir+':/app:ro','-w','/app','node:24-bookworm-slim','sh','-ec',script],{stdio:'ignore',timeout:90000,env:{PATH:process.env.PATH,HOME:process.env.HOME}});
    checks=passedChecks;
  }catch(e){checks=probe&&started&&e.status===72?fullCoverage:explainFailure(e,started)}
  finally{rmSync(dir,{recursive:true,force:true})}
  return checks;
}
async function checkProposal(id,edits,first,allowed,probe){
  // Build a separate tree. Never import or execute a generated program in the privileged job.
  const index=git('rev-parse','--absolute-git-dir')+'/review-'+id+(first?'-initial':'-retry');
  try{
    const env={PATH:process.env.PATH,GIT_INDEX_FILE:index,HOME:process.env.HOME};
    const stage=(args,input)=>execFileSync('git',args,{env,input,encoding:'utf8'}).trim();
    stage(['read-tree','HEAD']);
    for(const {file,code} of edits){
      if(/\.(?:mjs|js|ts)$/.test(file)){
        const mode='module';
        const source=file.endsWith('.ts')?stripTypeScriptTypes(code,{mode:'transform'}):code;
        execFileSync(process.execPath,['--input-type='+mode,'--check'],{input:source,stdio:['pipe','ignore','pipe'],env,timeout:10000});
      }
      const blob=stage(['hash-object','-w','--stdin'],code);
      stage(['update-index','--add','--cacheinfo','100644',blob,file]);
    }
    const tree=stage(['write-tree']);
    const checks=isolatedChecks(stage,probe);
    if(impactFailures.includes(checks)||probe&&checks!==passedChecks&&checks!==fullCoverage&&!repairable(checks))throw Error(checks);
    if(first&&repairable(checks))throw Error(checks);
    if(git('rev-parse','HEAD')!==await io.head())throw Error('Stale');
    if(allowed&&checks===passedChecks){
      return {testedTree:tree,checks};
    }
    const sha=git('-c','user.name=github-actions[bot]','-c','user.email=41898282+github-actions[bot]@users.noreply.github.com','commit-tree',tree,'-p','HEAD','-m','E.L.IO. review '+id);
    git('push','origin',sha+':refs/heads/elio-review/'+id);
    return {commit:sha,checks};
  }finally{rmSync(index,{force:true})}
}
async function main(){
  if(process.env.GITHUB_REPOSITORY!==repo||process.env.GITHUB_REF!=='refs/heads/main')throw Error('Wrong origin');
  for(const p of files)if(!lstatSync(p).isFile())throw Error('Invalid target');
  const {healthy,plan,recovery,training}=await monitor();
  if(!healthy){console.log('Queue paused: web, revision or test environment not ready');return}
  const source=sourceContext();
  let job=await invoke({op:'claim',source,selectors:targets});
  let autonomous=false,context;
  if(job.empty){

    const resume=/^[a-f0-9-]{36}$/.test(recovery?.id)&&Number.isInteger(recovery.area)&&recovery.area>=0&&recovery.area<10;
    if(!resume&&Array.isArray(plan)&&!plan.length){console.log('All audit areas are cooling down');return}
    context=snapshot(git('ls-files').split('\n').filter(p=>lstatSync(p).isFile()&&lstatSync(p).size<500000),read,day,resume?recovery:plan?.[0]);
    if(context.focus==='chat and Czech intent'){
      const baseline=JSON.parse(read('builder/learning-baseline.json'));
      const feedback=lesson(training,baseline.errors.concat(baseline.challenges[day%3].errors),day);
      if(feedback){
        const policy=fitPolicy(read('index.html'),training);
        context=fitContext({...context,feedback,policy});
        console.log('Intent practice:',feedback.area,'errors',feedback.errors,'validated gain',policy?.examGain??0);
      }
    }
    context=fitContext({...context,relatedEvidence:relatedEvidence(context,read)});
    autonomous=true;
    const diagnostic=resume?'audit:resume:'+recovery.id:context.audit?'audit:project-v2:'+context.audit.area:'audit:project-v1';
    console.log('Audit focus: '+context.focus);
    job=await invoke({op:'claim',source:JSON.stringify(context),diagnostic});
    if(job.empty){console.log('No eligible finding');return}
  }
  if(!/^[a-f0-9-]{36}$/.test(job.id))throw Error('Invalid job');
  const id=job.id,original=job.changes,initialClaim=job.report;
  let priorFingerprint='',testedTree;
  let result={status:'failed'},diagnostic='',phase='validace návrhu';
  try{
    if(job.kind==='analysis')result.status='analyzed';
    else{
      for(let attempt=0;attempt<2;attempt++){
        try{
          if(autonomous&&['repeat','duplicate'].includes(job.stopped)){
            result.status='blocked';diagnostic=job.report;break;
          }
          let edits=job.kind==='undo'?rollback():job.changes;
          if(autonomous){
            if(!job.project||job.kind!=='code')throw Error('Unexpected job');
            const proposal=prepare(edits,context,read);
            if(!proposal.length){
              if(attempt)job.report='Oprava nevytvořila použitelnou změnu. '+job.report;
              result.status='unchanged';break;
            }
            {
              checkToolGain(proposal,read);
              const probe=needsIntentCheck(initialClaim+' '+job.report,proposal,read);
              const decision=reviewDecision(job.review);
              const allowed=canRelease(original,proposal,read,attempt,job.review);
              job.report=decision.note+' '+job.report;
              phase='větev pro kontrolu';
              const checked=await checkProposal(id,proposal,!attempt,allowed,probe);
              const evidence=probe&&checked.checks===passedChecks
                ?'Lokální rozpoznávání: zlepšení alespoň u jedné z '+evaluationSize+' vět, bez zhoršení ostatních. '
                :'Přínos změny vyžaduje kontrolu. ';
              if(checked.testedTree===undefined){
                const {commit,checks}=checked;
                result={status:'proposed',commit};
                if(checks!==passedChecks)diagnostic=checks;
                else diagnostic=decision.approved?'Mimo rozsah automatického vydání.':decision.note;
                job.report=(attempt?'Po opravě. ':'')+'Návrh elio-review/'+id+' (bez nasazení, '+checks+'). '+evidence+'Popis modelu: '+job.report;
                break;
              }
              testedTree=checked.testedTree;
              diagnostic='Izolované testy prošly. Počet souborů ke zveřejnění: '+proposal.length+'.';
              if(attempt)job.report='Automatická oprava po izolované kontrole. '+job.report;
            }
            edits=proposal;
          }
          validate(edits);
          phase='zápis souborů';
          for(const {file,code} of edits)writeFileSync(file,code);
          if(!git('diff','--name-only','--',...files)){result.status='unchanged';break}
          phase='testy';verify();result.status='ready';break;
        }catch(e){
          if(autonomous){
            diagnostic=repairable(e.message)?e.message:
              phase==='validace návrhu'?'Neplatný formát návrhu':
              phase==='testy'?('selhal test '+String(e.message).match(/tests\/[\w-]+\.mjs/)?.[0]):
              e instanceof SyntaxError||String(e.stderr||'').includes('SyntaxError:')?'Chyba syntaxe návrhu':'Selhala příprava nebo zápis kontrolní větve';
            if(attempt||!repairable(diagnostic)||git('rev-parse','HEAD')!==await io.head())throw e;
            if(phase==='testy')git('restore','--',...files);
            priorFingerprint=job.fingerprint||"";
            job=await repair(job,context,diagnostic,invoke);
            if(priorFingerprint&&job.fingerprint===priorFingerprint){
              result.status='blocked';diagnostic='Oprava opakuje neúspěšný pokus.';
              job.stopped='repeat';job.report=diagnostic;break;
            }
            job.report='Původní návrh: '+diagnostic+'. '+job.report;
            phase='validace návrhu';
            diagnostic='';
            continue;
          }
          diagnostic=(phase==='testy'?'Selhal test '+String(e.message).match(/tests\/[\w-]+\.mjs/)?.[0]:'Neplatný formát změny '+(Array.isArray(job.changes)?job.changes.map(c=>files.includes(c?.file)?c.file:'nepovolený soubor').join(', '):'' )).slice(0,220);
          if(attempt||job.kind!=='code')throw e;
          git('restore','--',...files);
          const invalid=JSON.stringify(job.changes||[]).slice(0,10000);
          job=await invoke({op:'retry',id,source,selectors:targets,invalid,diagnostic});
          if(job.id!==id||job.kind!=='code')throw Error();
          phase='validace návrhu';
        }
      }
      if(result.status==='ready'){
        result.status='failed';phase='zápis do GitHubu';
        if(testedTree!==undefined&&git('rev-parse','HEAD')!==await io.head())throw Error('Stale');
        const sha=commitChanges('ELIO auto '+id,testedTree);
        result=await finalize(sha,io);
      }
    }
  }catch(error){
    if(error instanceof GenerationClosed)throw error;
    if(autonomous&&impactFailures.includes(error.message)){
      result.status='blocked';
      diagnostic=error.message;
      job.report='Změna zastavena bez nasazení. '+diagnostic+'.';
    }else result.status='failed';
    if(result.status==='failed')diagnostic=([diagnostic,'Nedokončený krok – '+phase].filter(Boolean).join('. ')).slice(0,240)}
  if(autonomous&&/^[a-f0-9]{20}$/.test(job.fingerprint||'')){
    const reason=job.stopped||job.review?.decision||'unchecked';
    const prior=/^[a-f0-9]{20}$/.test(priorFingerprint)?' [failed '+priorFingerprint+']':'';
    diagnostic=('[patch '+job.fingerprint+' '+reason+']'+prior+' '+diagnostic).slice(0,240);
  }
  await invoke({op:'finish',id,report:job.report||'',diagnostic,...result});
  console.log('Build status: '+result.status);
  if(!['proposed','analyzed','unchanged','published','committed','revert_pending','blocked'].includes(result.status))process.exitCode=1;
}
main().catch(e=>{console.error(e instanceof GenerationClosed?'Generation failed, diagnostic saved':/^Runner HTTP \d+$/.test(e.message)?e.message:'Builder unavailable');process.exitCode=1});
