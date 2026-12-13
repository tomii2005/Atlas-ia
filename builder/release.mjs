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
