// A failed build and a delayed Pages build are different outcomes.
export async function inspect(sha,io){
  let consecutive=0;
  const deadline=Date.now()+125000;
  try{
    if(!await io.request())return 'unknown';
    for(let i=0;i<16&&Date.now()<deadline;i++){
      await io.wait();
      const page=await io.latest();
      if(page?.commit!==sha)continue;
      if(page.status==='errored')return 'broken';
      if(page.status!=='built')continue;
      const result=await io.probe(sha);
      if(result===true)return 'ok';
      consecutive=result===false?consecutive+1:0;
      if(consecutive>=3)return 'broken';
    }
  }catch{}
  return 'unknown';
}
export async function finalize(sha,io){
  const outcome=await inspect(sha,io);
  if(outcome==='ok')return {status:'published',commit:sha};
  if(outcome==='unknown')return {status:'committed',commit:sha,diagnostic:'Ověření webu nebylo dostupné.'};
  const diagnostic='Kontrola nasazené verze selhala.';
  let commit=sha;
  try{
    if(await io.head()!==sha)return {status:'blocked',commit,diagnostic};
    commit=await io.restore(sha);
    const checked=await inspect(commit,io);
    return {status:checked==='ok'?'reverted':'revert_pending',commit,diagnostic};
  }catch{return {status:'blocked',commit,diagnostic}}
}
