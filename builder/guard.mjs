import {verifyExperience} from '../js/studio-tools.mjs';
export const targets=['#app #studio-tools button','#app #voice-status','#app #voice-start','#app #voice-stop','#app #voice-orb','#app #studio-text','#app #chat-mic','#app #task-list','#app #calendar-grid','#app #chat-input','#app #chat-send','#app #chat-count','#app #studio-count','#app .chat-user','#app .chat-assistant','#app .chat-message','#app .panel','#app .chat-input-area','#app .command-welcome h2','#app .command-welcome p','#app .sidebar','#app .chat-header','#app button.secondary','#app .quick-actions button','#app #mobile-nav','#app .item','#app .section-hero'];
export const files=['css/owner.css','js/metrics.mjs','js/experience.json'];
function check(ok){if(!ok)throw Error('Rejected source')}
export function validateCSS(source){
  check(source.length<10000);
  let rest=source.trim();
  while(rest){
    const rule=/^([^{}]+)\{([^{}]+)\}/.exec(rest);
    check(rule&&targets.includes(rule[1].trim()));
    const declarations=rule[2].split(';').map(s=>s.trim()).filter(Boolean);
    check(declarations.length);
    for(const entry of declarations){
      const m=/^([a-z-]+)\s*:\s*([#a-zA-Z0-9.]+)(?:\s*!important)?$/.exec(entry);
      check(m);
      const [,k,v]=m;
      if(['color','background-color','border-color'].includes(k))check(/^#[a-fA-F0-9]{6}$/.test(v));
      else if(k==='font-weight')check(/^[4567]00$/.test(v));
      else if(k==='text-align')check(['left','center','right'].includes(v));
      else if(k==='line-height')check(/^1\.[2-9]$/.test(v));
      else{
        check(['padding','gap','margin-bottom','border-radius','font-size'].includes(k)&&/^\d{1,2}px$/.test(v));
        const n=parseInt(v,10);
        check(k==='font-size'?n>=12&&n<=32:n<=36);
      }
    }
    rest=rest.slice(rule[0].length).trim();
  }
}
// Accept only scalar display expressions. No names except the five primitive arguments.
function expression(s){
  const tokens=[];
  while(s.trim()){
    const m=/^(?:[a-z]+|\d{1,7}|"[\p{L}\p{N} %·,:.()+/–—-]{0,60}"|'[\p{L}\p{N} %·,:.()+/–—-]{0,60}'|[-+*/()?:])/u.exec(s.trimStart());
    check(m&&tokens.length<140);
    tokens.push(m[0]);s=s.trimStart().slice(m[0].length);
  }
  let i=0;
  function atom(){
    const t=tokens[i++];
    if(t==='('){expr();check(tokens[i++]===')');return}
    check(t&&(['chars','limit','words','lines','en'].includes(t)||/^["'0-9]/.test(t)));
  }
  function expr(){
    atom();
    while(['+','-','*','/'].includes(tokens[i])){i++;atom()}
    if(tokens[i]==='?'){i++;expr();check(tokens[i++]===':');expr()}
  }
  expr();check(i===tokens.length&&tokens.includes('chars')&&tokens.includes('limit'));
}
export function validateJS(source){
  check(source.length<3000&&!/[\\`]/.test(source)&&!source.includes('/*')&&!source.includes('//'));
  let rest=source.trim();
  for(const name of ['chatCount','studioCount']){
    const m=/^export\s+function\s+(\w+)\s*\(([^()]*)\)\s*\{\s*return[ \t]+([^;{}]+);?\s*\}/.exec(rest);
    check(m&&m[1]===name&&m[2].replace(/\s/g,'')==='chars,words,lines,limit,en');
    expression(m[3]);rest=rest.slice(m[0].length).trim();
  }
  check(!rest);
}
export function validate(list){
  check(Array.isArray(list)&&list.length<=files.length);
  const seen=new Set();
  for(const item of list){
    check(item&&files.includes(item.file)&&!seen.has(item.file)&&typeof item.code==='string');
    seen.add(item.file);
    if(item.file===files[0])validateCSS(item.code);else if(item.file===files[1])validateJS(item.code);
    else{check(item.code.length<6000);verifyExperience(JSON.parse(item.code))}
  }
}
