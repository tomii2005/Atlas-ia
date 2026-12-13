// A failed build and a delayed Pages build are different outcomes.
export async function inspect(sha,io){
  let consecutive=0;
  const deadline=Date.now()+125000;
  try{
    // A build may already be running even when Pages rejects a duplicate request.
    try{await io.request()}catch{}
    for(let i=0;i<16&&Date.now()<deadline;i++){
      await io.wait();
      let page;
      try{page=await io.latest()}catch{consecutive=0;continue}
      if(page?.commit!==sha){consecutive=0;continue}
      if(page.status==='errored')return 'broken';
      if(page.status!=='built'){consecutive=0;continue}
      let result;
      try{result=await io.probe(sha)}catch{consecutive=0;continue}
      if(result===true)return 'ok';
      consecutive=result===false?consecutive+1:0;
      if(consecutive>=3)return 'broken';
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
    return {status:checked==='ok'&&await io.head()===commit?'reverted':'revert_pending',commit,diagnostic};
  }catch{return {status:'blocked',commit,diagnostic}}
}

// A timeout, rate limit or redirect cannot establish that the release is broken.
export async function probeFiles(paths,read,fetchFile){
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
 return !checks.includes(false);
}
