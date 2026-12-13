// Estimate costs from structured provider logs; rates must come from actual billing.
export function estimateCost(events,rates){
  const valid=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0;
  let total=0,unpriced=0,priced=0;
  const byProvider={gemini:0,tavily:0};
  for(const e of events){
    let cost,provider;
    if(e.event==='elio_model_usage'){
      provider='gemini';
      const r=Object.hasOwn(rates.models??{},e.model)?rates.models[e.model]:null;
      if(e.available===true&&r&&[e.input,e.output,e.cached,e.thoughts,r.input,r.output,r.cached].every(valid)&&e.cached<=e.input)
        cost=((e.input-e.cached)*r.input+e.cached*r.cached+(e.output+e.thoughts)*r.output)/1e6;
    }else if(e.event==='elio_search_usage'){
      provider='tavily';
      const r=Object.hasOwn(rates.search??{},e.depth)?rates.search[e.depth]:undefined;
      if(e.ok===true&&valid(r))cost=r;
    }else continue;
    if(!valid(cost)){unpriced++;continue;}
    total+=cost;byProvider[provider]+=cost;priced++;
  }
  return {total,byProvider,priced,unpriced,currency:rates.currency??null};
}
