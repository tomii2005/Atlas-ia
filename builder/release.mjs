// A failed build and a delayed Pages build are different outcomes.
export async function inspect(sha,io){
  // Track each asset separately so alternating CDN misses cannot cause a rollback.
  const streaks=new Map();
  const deadline=Date.now()+125000;
  try{
    // A build may already be running even when Pages rejects a duplicate request.
    try{await io.request()}catch{}
    for(let i=0;i<16&&Date.now()<deadline;i++){
      await io.wait();
      let page;
      try{page=await io.latest()}catch{streaks.clear();continue}
      if(page?.commit!==sha){streaks.clear();continue}
      if(page.status==='errored')return 'broken';
      if(page.status!=='built'){streaks.clear();continue}
      let result;
      try{result=await io.probe(sha)}catch{streaks.clear();continue}
      if(result===true)return 'ok';
      const mismatches=result===false?['release']:Array.isArray(result)?result:[];
      const current=new Set(mismatches);
      for(const path of streaks.keys())if(!current.has(path))streaks.delete(path);
      for(const path of current){
        const count=(streaks.get(path)||0)+1;
        if(count>=3)return 'broken';
        streaks.set(path,count);
      }
    }
  }catch{}
  return 'unknown';
}
export async function finalize(sha,io){
  const outcome=await inspect(sha,io);
  if(outcome==='ok'){
    try{
      if(await io.head()===sha)return {status:'published',commit:sha};
      return {status:'committed',commit:sha,diagnostic:'Hlavní větev už obsahuje další verzi.'};
    }catch{return {status:'committed',commit:sha,diagnostic:'Aktuální verzi nelze ověřit.'}}
  }
  if(outcome==='unknown')return {status:'committed',commit:sha,diagnostic:'Ověření webu nebylo dostupné.'};
  const diagnostic='Kontrola nasazené verze selhala.';
  let commit=sha;
  try{
    if(await io.head()!==sha)return {status:'blocked',commit,diagnostic};
    commit=await io.restore(sha);
    if(!commit)return {status:'blocked',commit:sha,diagnostic};
    if(commit===sha)return {status:'revert_pending',commit,diagnostic};
    const checked=await inspect(commit,io);
    if(checked==='ok'){
      try{if(await io.head()===commit)return {status:'reverted',commit,diagnostic}}catch{}
    }
    return {status:'revert_pending',commit,diagnostic};
  }catch{return {status:'blocked',commit,diagnostic}}
}

// A timeout, rate limit or redirect cannot establish that the release is broken.
export async function probeFiles(paths,read,fetchFile,changed){
 if(!paths.length)return null;
 const checks=await Promise.all(paths.map(async path=>{
  try{
   const response=await fetchFile(path);
   if(response.redirected)return null;
   if(response.status===404)return false;
   if(response.status!==200)return null;
   const body=await response.text();
   return body===read(path);
  }catch{return null}
 }));
 if(checks.includes(null))return null;
 const mismatch=paths.filter((_,index)=>checks[index]===false);
 if(!mismatch.length)return true;
 if(!changed)return false;
 const relevant=mismatch.filter(path=>changed.includes(path));
 // Rolling back a configuration change cannot fix unrelated static assets.
 return relevant.length?relevant:null;
}

// Observe an already deployed revision. Never trigger a deployment or rollback here.
export async function confirmDelayed(sha,subject,io){
 if(!/^[a-f0-9]{40}$/.test(sha))return;
 const build=subject.match(/^ELIO auto ([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/);
 const restored=/^ELIO restore [a-f0-9]{40}$/.test(subject);
 if(!build&&!restored)return;
 try{
  const page=await io.latest();
  if(page?.commit!==sha||page.status!=='built')return;
  if(await io.probe(sha)!==true||await io.head()!==sha)return;
  return build?{sha,kind:'publish',id:build[1]}:{sha,kind:'restore'};
 }catch{return}
}

// A scheduled check may ask Pages to rebuild the same branch. It never writes
// source or rolls back. Only a later clean probe can certify the result.
export const monitoredFiles=Object.freeze(['js/gmail.mjs','js/mail.mjs','index.html','css/style.css','css/owner.css',
 'js/metrics.mjs','js/studio-tools.mjs','js/experience.json','js/pwa.js','js/living-avatar.js',
 'manifest.json','service-worker.js']);

export async function auditDelivery(sha,io,scheduled=false){
 const fail=detail=>({ok:false,detail});
 let repeated,latest;
 for(let attempt=0;attempt<3;attempt++){
  if(attempt)await io.wait();
  try{latest=await io.liveProbe(sha,attempt)}catch{latest=null}
  if(latest===true){
   try{
    if(await io.head()===sha)return {ok:true,detail:'Web · shoda '+monitoredFiles.length+'/'+monitoredFiles.length+' souborů.'};
    return fail('Hlavní větev už obsahuje další verzi.');
   }catch{return fail('Nelze ověřit aktuální verzi hlavní větve.')}
  }
  const bad=monitoredFiles.filter(path=>Array.isArray(latest)&&latest.includes(path));
  repeated=attempt?repeated.filter(path=>bad.includes(path)):bad;
 }
 if(!repeated.length)return fail('Soubory webu se nepodařilo spolehlivě ověřit.');
 const detail='Opakovaná neshoda · '+repeated.join(', ')+'.';
 if(scheduled&&/^[a-f0-9]{40}$/.test(sha)){
  try{
   const build=await io.latest();
   const age=Date.now()-Date.parse(build?.updated_at);
   if(build?.commit===sha&&build.status==='built'&&age>=6*3600000&&await io.head()===sha){
    const accepted=await io.request();
    return fail(detail+(accepted?' Obnova webu vyžádána, čeká na ověření.':' Požadavek na obnovu nebyl přijat.'));
   }
  }catch{return fail(detail+' Obnovu nelze potvrdit.')}
 }
 return fail(detail);
}
