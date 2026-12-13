export const operations=['trim','compact','unique','nonempty','sort','reverse','number','bullets','upper','lower','checklist','stripBullets'];
export function verifyExperience(config){
  const valid=(ok)=>{if(!ok)throw Error('Invalid experience')};
  valid(config&&['tools,voice','buttons,tools,voice'].includes(Object.keys(config).sort().join(',')));
  const {voice,tools,buttons=[]}=config;
  valid(Array.isArray(buttons)&&buttons.length<=5);
  for(const button of buttons){
    valid(button&&Object.keys(button).sort().join(',')==='cs,en,view');
    valid(['archive','voice','notes','memory','settings'].includes(button.view));
    for(const text of [button.cs,button.en])valid(typeof text==='string'&&text.trim()&&text.length<=30&&!/[<>\u0000-\u001f]/.test(text));
  }
  valid(voice&&Object.keys(voice).sort().join(',')==='networkRetries,resumeMs,silenceRetries');
  for(const [key,min,max] of [['resumeMs',250,3000],['silenceRetries',0,8],['networkRetries',0,2]]){
    valid(Number.isInteger(voice[key])&&voice[key]>=min&&voice[key]<=max);
  }
  valid(Array.isArray(tools)&&tools.length<=8);
  const names=new Set();
  for(const t of tools){
    valid(t&&Object.keys(t).sort().join(',')==='cs,en,steps');
    for(const text of [t.cs,t.en])valid(typeof text==='string'&&text.trim()&&text.length<=42&&!/[<>\u0000-\u001f]/.test(text));
    valid(!names.has(t.cs));names.add(t.cs);
    valid(Array.isArray(t.steps)&&t.steps.length>0&&t.steps.length<=8&&t.steps.every(s=>operations.includes(s)));
  }
  return config;
}
export function transform(value,steps,locale){
  if(value.length>100000)throw Error('Too long');
  let rows=value.split(/\r\n?|\n/);
  const collator=new Intl.Collator(locale,{numeric:true});
  for(const step of steps){
    switch(step){
      case 'trim':rows=rows.map(x=>x.trim());break;
      case 'compact':rows=rows.map(x=>x.replace(/\s+/g,' '));break;
      case 'unique':rows=[...new Set(rows)];break;
      case 'nonempty':rows=rows.filter(x=>x.trim());break;
      case 'sort':rows.sort(collator.compare);break;
      case 'reverse':rows.reverse();break;
      case 'number':rows=rows.map((x,i)=>(i+1)+'. '+x);break;
      case 'bullets':rows=rows.map(x=>'• '+x);break;
      case 'upper':rows=rows.map(x=>x.toLocaleUpperCase(locale));break;
      case 'lower':rows=rows.map(x=>x.toLocaleLowerCase(locale));break;
      case 'checklist':rows=rows.map(x=>{
        if(!x.trim()||/^\s*[-*•]\s+\[[ xX]\](?:\s|$)/.test(x))return x;
        if(/^\s*\[[ xX]\](?:\s|$)/.test(x))return '- '+x.trimStart();
        return '- [ ] '+x.replace(/^\s*[-*•]\s+/,'');
      });break;
      case 'stripBullets':rows=rows.map(x=>x.replace(/^\s*(?:[-*•](?: \[[ xX]\])?|\d+[.)])\s+/,''));break;
      default:throw Error('Unknown step');
    }
    if(rows.join('\n').length>100000)throw Error('Too long');
  }
  return rows.join('\n');
}
