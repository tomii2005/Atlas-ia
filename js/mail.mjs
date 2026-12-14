// Treat mail as inert text. No network, DOM parsing of mail, or persistent storage.
const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const groups={
 important:['Důležité','Important'],business:['Obchodní sdělení','Business'],marketing:['Marketing','Marketing'],
 suspect:['Možný spam','Possible spam'],other:['Ostatní','Other']
};
const reasons={
 credentials:['Žádost o heslo, kód nebo údaje karty','Request for a password, code or card details'],
 bait:['Výhra, podezřelá odměna nebo hrozba blokace','Prize, suspicious reward or account threat'],
 urgent:['Termín, splatnost nebo žádost o reakci','Deadline, payment due or action requested'],
 promotion:['Sleva, akce nebo hromadný zpravodaj','Discount, promotion or newsletter'],
 order:['Zakázka, doklad nebo obchodní nabídka','Project, document or business offer'],
 unknown:['Bez jednoznačných znaků','No clear signals'],manual:['Vlastní zařazení','Manual category']
};
export function classify(subject,body){
 const heading=fold(subject),text=heading+' '+fold(body.slice(0,12000));
 const match=(group,reason)=>({group,reason});
 if(/\b(?:zaslete|poslete|sdelte|zadejte|vyplnte|potvrdte|odeslete|enter|provide|send|verify)\b.{0,45}\b(?:heslo|pin|cvv|cislo karty|overovaci kod|password|card number|verification code)\b/.test(text))
  return match('suspect','credentials');
 if(/\b(?:vyhrali jste|vyzvednete si vyhru|you won|claim your prize|garantovany zisk|guaranteed profit|ucet bude zablokovan|account will be suspended)\b/.test(text))
  return match('suspect','bait');
 const promo=/\b(?:sleva|slevy|slevovy|vyprodej|newsletter|akce konci|doprava zdarma|discount|sale|off your|black friday|special offer)\b|\d+\s*%\s*(?:off|sleva)/;
 const urgent=/\b(?:splatnost\w*|po splatnosti|upominka|termin|schuzka|porada|potvrzeni terminu|prosim o (?:odpoved|reakci|potvrzeni)|odpovezte do|deadline|due date|payment due|overdue|action required|meeting|please confirm)\b/;
 const order=/\b(?:faktura|faktury|objednavk\w*|poptavk\w*|cenov\w* nabidk\w*|zakazk\w*|nabidka|obchodni sdeleni|smlouv\w*|invoice|order|receipt|quotation|business proposal)\b/;
 if(urgent.test(heading))return match('important','urgent');
 if(promo.test(heading))return match('marketing','promotion');
 if(urgent.test(text))return match('important','urgent');
 if(order.test(heading))return match('business','order');
 if(promo.test(text)||/\b(?:unsubscribe|odhlasit odber)\b/.test(text))return match('marketing','promotion');
 return order.test(text)?match('business','order'):match('other','unknown');
}

function bytes(s){return Uint8Array.from(s,c=>c.charCodeAt(0))}
function unpack(raw,encoding,charset='utf-8'){
 if(encoding==='base64')raw=atob(raw.replace(/\s/g,''));
 if(encoding==='quoted-printable')raw=raw.replace(/=\r?\n/g,'').replace(/=([0-9a-f]{2})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)));
 return new TextDecoder(charset).decode(bytes(raw));
}
function title(raw){
 return raw.replace(/(\?=)\s+(?==\?)/g,'$1').replace(/=\?([^?\s]{1,40})\?([bq])\?([^?]*)\?=|[^=]+|=/gi,(all,charset,enc,data)=>
  !charset?unpack(all):enc.toLowerCase()==='b'?unpack(data,'base64',charset):unpack(data.replace(/_/g,' '),'quoted-printable',charset));
}
export function parseMail(buffer){
 if(!buffer.byteLength||buffer.byteLength>2097152)throw Error('size');
 const input=new Uint8Array(buffer);
 let raw='',parts=0;
 for(let i=0;i<input.length;i+=8192)raw+=String.fromCharCode(...input.subarray(i,i+8192));
 function parse(part,depth){
  if(depth>6||++parts>80)throw Error('complex');
  const end=part.search(/\r?\n\r?\n/);
  if(end<0||end>65536)throw Error('headers');
  const headers=new Map();
  for(const line of part.slice(0,end).replace(/\r?\n[ \t]+/g,' ').split(/\r?\n/)){
   const i=line.indexOf(':');
   if(i>0)headers.set(line.slice(0,i).toLowerCase(),line.slice(i+1).trim());
  }
  if(!depth&&!['from','subject','date','message-id'].some(k=>headers.has(k)))throw Error('mail');
  const type=headers.get('content-type')||'text/plain';
  if(/^attachment/i.test(headers.get('content-disposition')||'')||/;\s*name\s*=/i.test(type))return null;
  const body=part.slice(end).replace(/^\r?\n\r?\n/,'');
  const meta=depth?{}:{subject:title((headers.get('subject')||'').slice(0,4096)).slice(0,240),sender:title((headers.get('from')||'').slice(0,4096)).slice(0,180)};
  if(/^multipart\//i.test(type)){
   const boundary=type.match(/;\s*boundary\s*=\s*(?:"([^"]+)"|([^;\s]+))/i);
   if(!boundary)throw Error('boundary');
   const marker='--'+(boundary[1]||boundary[2]);
   if(marker.length>202)throw Error('boundary');
   let start=-1,html=null;
   for(const line of body.matchAll(/^--[^\n]*$/gm)){
    const value=line[0].trimEnd();
    if(value!==marker&&value!==marker+'--')continue;
    if(start>=0){
     const result=parse(body.slice(start,line.index),depth+1);
     if(result?.body&&!result.html)return {...meta,...result};
     if(result?.body)html??=result;
    }
    if(value!==marker)break;
    start=line.index+line[0].length;
    if(body[start]==='\r')start++;
    if(body[start]==='\n')start++;
   }
   return html?{...meta,...html}:null;
  }
  if(!/^text\/(plain|html)(?:\s*;|$)/i.test(type))return null;
  const charset=type.match(/;\s*charset\s*=\s*"?([^";\s]+)/i)?.[1];
  const html=/^text\/html/i.test(type);
  let text=unpack(body,(headers.get('content-transfer-encoding')||'').toLowerCase(),charset).slice(0,50000);
  if(html)text=text.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^<>]{0,4000}>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&');
  return {...meta,html,body:text.trim()};
 }
 const mail=parse(raw,0);
 if(!mail?.body)throw Error('empty');
 return mail;
}

export function mountMail(root,isEnglish){
 let rows=[],generation=0,busy=false,filter='all',notice='';
 const el=(tag,text,parent=root)=>{
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  parent.append(node);return node;
 };
 const t=(cs,en)=>isEnglish()?en:cs;
 const label=pair=>pair[Number(isEnglish())];
 const button=(parent,fn,primary=false)=>{
  const b=el('button','',parent);b.type='button';b.className=primary?'primary':'secondary';b.onclick=fn;return b;
 };
 const intro=el('p');intro.className='muted';
 const subject=el('input'),body=el('textarea');
 subject.maxLength=240;body.maxLength=50000;body.rows=4;
 for(const node of [subject,body]){
  node.autocomplete='off';node.spellcheck=false;node.setAttribute('autocorrect','off');
 }
 const controls=el('div');controls.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin:10px 0';
 const file=el('input');file.type='file';file.multiple=true;file.accept='.eml,message/rfc822';file.style.display='none';
 function add(mail){
  const {subject,sender,body}=mail;
  rows.push({subject,sender,preview:body.replace(/\\s+/g,' ').slice(0,300),...classify(subject,body)});
 }
 const submit=button(controls,()=>{
  if(!body.value.trim()&&!subject.value.trim()){notice='empty';render();return}
  add({subject:subject.value.trim(),sender:'',body:body.value});
  body.value=subject.value='';filter='all';notice='';render();list.scrollTop=0;
 },true);
 const load=button(controls,()=>file.click());
 const demo=button(controls,()=>{
  const examples=isEnglish()?['Meeting tomorrow','Invoice 182','Weekend sale','Claim your prize','Weekend photos']:['Termín schůzky zítra','Faktura 182','Víkendová sleva','Vyhráli jste poukaz','Fotky z víkendu'];
  for(const subject of examples)add({subject,sender:t('Ukázka','Example'),body:''});
  filter='all';notice='';render();
 });
 function clear(){
  generation++;busy=false;rows=[];notice='';filter='all';subject.value=body.value=file.value='';render();
 }
 const reset=button(controls,clear);
 const status=el('p');status.setAttribute('role','status');
 const select=el('select'),list=el('div');
 list.style.cssText='max-height:58vh;overflow-y:auto;overscroll-behavior:contain';
 select.onchange=()=>{filter=select.value;render();list.scrollTop=0};
 file.onchange=async()=>{
  const files=Array.from(file.files);file.value='';
  if(!files.length||busy)return;
  if(files.length>Math.min(20,50-rows.length)){notice='limit';render();return}
  const token=++generation;
  busy=true;notice='';render();
  let errors=0;
  for(const f of files){
   try{
    if(f.size>2097152||!f.name.toLowerCase().endsWith('.eml'))throw Error();
    const data=await f.arrayBuffer();
    if(token!==generation)return;
    add(parseMail(data));
   }catch{errors++}
   if(token!==generation)return;
  }
  busy=false;filter='all';notice=errors;render();
 };
 function render(){
  intro.textContent=t('Gmail, Seznam, iCloud · Vlož text nebo vyber až 20 souborů .eml po 2 MB. Bez připojení ke schránce. Třídění podle pravidel probíhá jen zde. Po zavření panelu se zprávy vymažou.','Gmail, Seznam, iCloud · Paste text or select up to 20 .eml files, 2 MB each. No inbox connection. Local rules only. Closing this panel clears messages.');
  subject.placeholder=t('Předmět','Subject');body.placeholder=t('Text e-mailu','Message text');
  for(const n of [subject,body])n.setAttribute('aria-label',n.placeholder);
  submit.textContent=t('Roztřídit','Classify');load.textContent=t('Načíst .eml','Import .eml');
  demo.textContent=t('Zkusit ukázku','Try demo');reset.textContent=t('Vymazat panel','Clear panel');
  submit.disabled=load.disabled=busy||rows.length>=50;demo.disabled=busy||rows.length>45;
  status.textContent=busy?t('Načítám…','Loading…'):notice==='empty'?t('Vlož předmět nebo text.','Enter a subject or text.'):
   notice==='limit'?t('Nejvýše 20 souborů naráz a 50 zpráv v panelu.','Limit of 20 files at once and 50 messages in the panel.'):
   (notice?t('Přeskočeno kvůli formátu nebo velikosti: ','Skipped due to format or size: ')+notice+'. ':'')+
   (rows.length?t('Zařazení je orientační. Podezřelé odkazy neotvírej.','Labels are estimates. Avoid suspicious links.'):'');
  list.replaceChildren();select.replaceChildren();select.style.display=rows.length?'block':'none';
  select.setAttribute('aria-label',t('Filtr pošty','Mail filter'));
  select.add(new Option(t('Vše','All')+' ('+rows.length+')','all'));
  for(const [key,pair] of Object.entries(groups)){
   const items=rows.filter(r=>r.group===key);
   select.add(new Option(label(pair)+' ('+items.length+')',key));
   if(filter!=='all'&&filter!==key)continue;
   for(const row of items){
    const card=el('article','',list);
    card.style.cssText='overflow-wrap:anywhere;border-top:1px solid #8095b955;padding:14px 0';
    el('strong',row.subject||t('Bez předmětu','No subject'),card);
    if(row.sender)el('div',row.sender,card).className='muted';
    if(row.preview)el('p',row.preview,card);
    const reason=el('p',label(reasons[row.reason]),card);
    reason.style.color=key==='suspect'?'#ffb3af':'#92dfff';
    const category=el('select','',card);
    category.setAttribute('aria-label',t('Kategorie zprávy','Message category'));
    for(const [value,title] of Object.entries(groups))category.add(new Option(label(title),value));
    category.value=key;
    category.onchange=()=>{row.group=category.value;row.reason='manual';render()};
   }
  }
  select.value=filter;
 }
 render();
 return {clear,render};
}
