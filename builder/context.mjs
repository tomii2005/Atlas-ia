// Exclude files containing provider keys. Mask complete JWTs before excerpting.
export function protectedSource(input){
 if(/-{5}BEGIN .*PRIVATE KEY|sb_secret[_]|sbp_[\w-]{20}|gh[pousr]_[\w]{20}|github_pat_[\w]{20}|AIza[\w-]{30}|sk-(?:proj-)?[\w-]{24}/.test(input))return null;
 return input.replace(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g,token=>'*'.repeat(token.length));
}

export function section(text,start,end){
 const a=text.indexOf(start);
 if(a<0)return '';
 const b=text.indexOf(end,a+start.length);
 return b<0?'':text.slice(a,b).slice(0,32000);
}

// Measure serialized characters, including JSON escaping, against the API limit.
export function fitContext(context,limit=199000){
 const result={...context,source:{}};
 const size=()=>JSON.stringify(result).length;
 if(size()>limit)throw Error('Oversized metadata');
 for(const [key,value] of Object.entries(context.source)){
  const remaining=limit-size()-JSON.stringify(key).length-4;
  if(remaining<=0)break;
  let excerpt=value;
  while(JSON.stringify(excerpt).length>remaining+2&&excerpt.length){
   excerpt=excerpt.slice(0,Math.floor(excerpt.length*0.8));
  }
  if(excerpt||!value)result.source[key]=excerpt;
 }
 return result;
}
