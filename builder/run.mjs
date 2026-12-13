import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,lstatSync} from 'node:fs';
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
  for(const name of ['check-ui','account','voice-pwa','editor','builder'])run(process.execPath,'tests/'+name+'.mjs');
}
function rollback(){
  const commit=git('log','-1','--format=%H','--',...files);
  if(!commit||!/^ELIO auto [0-9a-f-]{36}$/.test(git('log','-1','--format=%s',commit)))throw Error();
  if(git('diff','--name-only',commit,'HEAD','--',...files))throw Error();
  return files.map(file=>({file,code:run('git','show',commit+'^:'+file)}));
}
async function publish(sha){
  const push=await fetch(url,{method:'POST',headers,signal:AbortSignal.timeout(10000)});
  if(!push.ok)return false;
  for(let i=0;i<15;i++){
    await new Promise(resolve=>setTimeout(resolve,5000));
    const page=await fetch(url+'/latest',{headers,signal:AbortSignal.timeout(10000)});
    if(!page.ok)return false;
    const state=await page.json();
    if(state.commit===sha&&state.status==='built'){
      for(const path of files){
        const served=await fetch('https://tomii2005.github.io/Atlas-ia/'+path+'?verify='+sha,{signal:AbortSignal.timeout(10000)});
        if(!served.ok||await served.text()!==read(path))return false;
      }
      return true;
    }
  }
  return false;
}
async function main(){
  if(process.env.GITHUB_REPOSITORY!==repo||process.env.GITHUB_REF!=='refs/heads/main')throw Error('Wrong origin');
  for(const p of files)if(!lstatSync(p).isFile())throw Error('Invalid target');
  const source=JSON.stringify(Object.fromEntries([...files,'css/style.css'].map(p=>[p,read(p)])));
  const job=await invoke({op:'claim',source,selectors:targets});
  if(job.empty){console.log('Queue empty');return}
  if(!/^[a-f0-9-]{36}$/.test(job.id))throw Error('Invalid job');
  let status='failed',commit=null,report=job.report||'',phase='kontrola návrhu';
  try{
    if(job.kind==='analysis')status='analyzed';
    else{
      const edits=job.kind==='undo'?rollback():job.changes;
      validate(edits);
      for(const {file,code} of edits)writeFileSync(file,code);
      if(!git('diff','--name-only','--',...files))status='unchanged';
      else{
        phase='testy';verify();
        phase='zápis do GitHubu';
        git('add','--',...files);
        git('-c','user.name=github-actions[bot]','-c','user.email=41898282+github-actions[bot]@users.noreply.github.com','commit','-m','ELIO auto '+job.id);
        const sha=git('rev-parse','HEAD');
        git('push','origin','HEAD:refs/heads/main');
        commit=sha;status='committed';phase='ověření GitHub Pages';
        if(await publish(sha))status='published';
      }
    }
  }catch{report+='\nNedokončený krok – '+phase+'.'}
  await invoke({op:'finish',id:job.id,report,status,commit});
  console.log('Build status: '+status);
  if(status==='failed'||status==='committed')process.exitCode=1;
}
main().catch(e=>{console.error(/^Runner HTTP \d+$/.test(e.message)?e.message:'Builder unavailable');process.exitCode=1});
