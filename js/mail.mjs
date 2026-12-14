// All parsing and classification stays local. The optional connector only reads on request.
import {gmailEnabled,loadIdentity,authorize,readInbox} from './gmail.mjs';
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
  const meta=depth?{}:{messageId:(headers.get('message-id')||'').trim().slice(0,512),date:Date.parse(headers.get('date')||''),subject:title((headers.get('subject')||'').slice(0,4096)).slice(0,240),sender:title((headers.get('from')||'').slice(0,4096)).slice(0,180)};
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

// Split at envelope lines, not quoted ">From" lines or ordinary prose.
// Keep original bytes so individual messages can use different charsets.
export function* mailbox(buffer){
 if(!buffer.byteLength||buffer.byteLength>16777216)throw Error('size');
 const data=new Uint8Array(buffer);
 let start=-1;
 for(let i=0;i<data.length;){
  const lf=data.indexOf(10,i);
  if(lf<0)break;
  if(data[i]===70&&lf-i<512&&/^From \S+\s+.*\d\d:\d\d.*\b\d{4}\b/.test(String.fromCharCode(...data.subarray(i,lf)))){
   if(start>=0)yield data.subarray(start,i);
   start=lf+1;
  }
  i=lf+1;
 }
 if(start<0)throw Error('format');
 yield data.subarray(start);
}

export function digest(rows,now=Date.now()){
 const priority=rows.filter(row=>row.group==='important')
  .sort((a,b)=>(b.date||0)-(a.date||0));
 return {total:rows.length,important:priority.length,top:priority.slice(0,3),
  recent:rows.filter(r=>Number.isFinite(r.date)&&r.date<=now&&now-r.date<86400000).length,
  suspect:rows.filter(r=>r.group==='suspect').length};
}

export function mountMail(root,isEnglish,gmail={enabled:gmailEnabled,loadIdentity,authorize,readInbox}){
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
 const accounts=el('details');accounts.className='studio-menu';
 const heading=el('summary','',accounts),content=el('div','',accounts);
 const provider=el('select','',content);
 for(const name of ['Gmail','Seznam','iCloud','Outlook'])provider.add(new Option(name,name));
 provider.value='Gmail';
 const info=el('p','',content),state=el('p','',content);state.setAttribute('role','status');
 const intro=el('p');intro.className='muted';
 const subject=el('input'),body=el('textarea');
 subject.maxLength=240;body.maxLength=50000;body.rows=4;
 for(const node of [subject,body]){
  node.autocomplete='off';node.spellcheck=false;node.setAttribute('autocorrect','off');
 }
 const controls=el('div');controls.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin:10px 0';
 const file=el('input');file.type='file';file.multiple=true;file.accept='.eml,.mbox,message/rfc822,application/mbox';file.style.display='none';
 function add(mail,fromInbox=null){
  if(fromInbox&&rows.some(row=>row.fromInbox===fromInbox))return false;
  const {subject,sender,body,messageId}=mail;
  if(messageId&&Number.isFinite(mail.date)&&rows.some(r=>r.messageId===messageId&&r.sender===sender&&r.subject===subject&&r.date===mail.date))return false;
  rows.push({fromInbox,subject,sender,messageId,date:mail.date,preview:body.replace(/\s+/g,' ').slice(0,300),...classify(subject,body)});
  return true;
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
  generation++;forget();provider.value="Gmail";accounts.open=false;controller?.abort();controller=null;busy=false;rows=[];notice='';filter='all';subject.value=body.value=file.value='';render();
 }
 const reset=button(controls,clear);
 const status=el('p');status.setAttribute('role','status');
 const summary=el('div'),select=el('select'),list=el('div');
 list.style.cssText='max-height:58vh;overflow-y:auto;overscroll-behavior:contain';
 select.onchange=()=>{filter=select.value;render();list.scrollTop=0};
 summary.style.cssText='margin:12px 0;overflow-wrap:anywhere';
 let authReady=false,controller=null,session=null,expiry=null,issue='';
 function expire(){
  forget();issue='expired';filter='all';rows=rows.filter(row=>!row.fromInbox);
 }
 function forget(){
  clearTimeout(expiry);session=null;issue='';
 }
 provider.onchange=()=>{issue='';render()};
 const disconnect=button(content,clear);
 const manage=el('a','',content);
 manage.href='https://myaccount.google.com/connections';
 manage.target='_blank';manage.rel='noopener noreferrer';
 manage.style.color='#9deaff';
 const google=button(content,async()=>{
  if(provider.value!=='Gmail'||!gmail.enabled||busy||rows.length>=50)return;
  const token=++generation;
  const task=controller=new AbortController();
  busy=true;notice=issue='';render();
  const timeout=setTimeout(()=>task.abort(),90000);
  try{
   if(!authReady){
    await gmail.loadIdentity(task.signal);
    if(token===generation&&!task.signal.aborted)authReady=true;
    return;
   }
   if(session&&session.expires<=Date.now()){expire();return}
   if(!session){
    const grant=await gmail.authorize(task.signal);
    if(token!==generation||task.signal.aborted)return;
    session=grant;
    expiry=setTimeout(()=>{
     if(session!==grant)return;
     expire();render();
    },Math.max(0,grant.expires-Date.now()));
   }
   const before=rows.length;
   const skipped=await gmail.readInbox(session.token,task.signal,Math.min(20,50-before),(data,id)=>{
    if(token===generation&&session&&!task.signal.aborted)add(parseMail(data),id);
   });
   if(token===generation){
    notice=skipped||(before===rows.length?'none':'');
    filter='all';
   }
  }catch(error){
   if(token===generation){
    if(error.message==='expired')expire();
    issue=error.message||'google';
   }
  }finally{
   clearTimeout(timeout);
   if(token===generation){
    if(task.signal.aborted)issue='timeout';
    controller=null;busy=false;render();
   }
  }
 },true);
 file.onchange=async()=>{
  const files=Array.from(file.files);file.value='';
  if(!files.length||busy)return;
  if(files.length>20){notice='limit';render();return}
  const token=++generation;
  busy=true;notice='';render();
  let errors=0,scanned=0,limited=false,totalBytes=0;
  outer:for(const f of files){
   if(rows.length>=50||totalBytes+f.size>41943040){limited=true;break}
   try{
    const archive=/\.mbox$/i.test(f.name)||f.name.toLowerCase()==='mbox';
    if(archive?f.size>16777216:f.size>2097152||!f.name.toLowerCase().endsWith('.eml'))throw Error();
    totalBytes+=f.size;
    const data=await f.arrayBuffer();
    if(token!==generation)return;
    for(const entry of archive?mailbox(data):[data]){
     if(rows.length>=50||++scanned>150){limited=true;break outer}
     try{if(!add(parseMail(entry)))errors++}catch{errors++}
     if(scanned%5===0){
      await new Promise(resolve=>setTimeout(resolve,0));
      if(token!==generation)return;
     }
    }
   }catch{errors++}
   if(token!==generation)return;
  }
  busy=false;filter='all';notice=limited?'partial':errors;render();
 };
 function render(){
  const available=provider.value==='Gmail'&&gmail.enabled;
  heading.textContent=t('Poštovní účty','Mail accounts')+(session?' · Gmail':'');
  provider.setAttribute('aria-label',t('Poskytovatel e-mailu','Email provider'));
  provider.disabled=busy||!!session;
  info.textContent=available?
   t('Google povolí čtení celé schránky. E.L.IO. načte na vyžádání až 20 doručených zpráv za poslední den. Nic neodesílá ani nemaže. Zavření panelu ukončí připojení v aplikaci.','Google grants read access to the entire mailbox. E.L.IO. reads up to 20 inbox messages from the last day on request. No sending or deleting. Closing the panel ends the local connection.'):
   provider.value+t(' · Přímé připojení zatím není dostupné. Níže můžeš vložit text nebo načíst soubor.',' · Direct connection is not available yet. Paste text or import a file below.');
  const problems={
   popup_closed:t('Přihlášení bylo zavřeno.','Sign-in closed.'),
   popup_failed_to_open:t('Povol vyskakovací okna pro E.L.IO. a zkus to znovu.','Allow pop-ups for E.L.IO. and retry.'),
   denied:t('Přístup nebyl povolen.','Access was denied.'),
   expired:t('Připojení vypršelo. Přihlas se znovu.','Connection expired. Sign in again.'),
   timeout:t('Čas vypršel. Zkus to znovu.','Timed out. Try again.')
  };
  state.textContent=!available?'':busy?t('Načítám…','Loading…'):
   issue?(Object.hasOwn(problems,issue)?problems[issue]:t('Gmail se nepodařilo načíst. Zkus to znovu.','Could not load Gmail. Retry.')):
   rows.length>=50?t('Panel je plný. Vymaž ho pro další načtení.','Panel full. Clear it to load more.'):
   session?t('Gmail připojen pro tento panel.','Gmail connected for this panel.'):'';
  google.textContent=session?t('Obnovit poštu','Refresh inbox'):authReady?t('Připojit přes Google','Connect with Google'):t('Pokračovat ke Googlu','Continue to Google');
  google.style.display=available?'block':'none';
  google.disabled=!available||busy||rows.length>=50;
  disconnect.style.display=session||controller?'block':'none';
  disconnect.textContent=t('Odpojit a vymazat panel','Disconnect and clear panel');
  manage.style.display=available?'block':'none';
  manage.textContent=t('Spravovat oprávnění u Googlu ↗','Manage Google permissions ↗');
  intro.textContent=t('Vlož text nebo načti až 20 souborů EML (2 MB) či MBOX (16 MB). Nejvýše 50 zpráv. Třídění probíhá v zařízení. Zavřením panelu se místní kopie zpráv vymažou.','Paste text or import up to 20 EML (2 MB) or MBOX (16 MB) files. Up to 50 messages. Sorting stays on this device. Closing this panel clears local copies.');
  subject.placeholder=t('Předmět','Subject');body.placeholder=t('Text e-mailu','Message text');
  for(const n of [subject,body])n.setAttribute('aria-label',n.placeholder);
  submit.textContent=t('Roztřídit','Classify');load.textContent=t('Načíst EML / MBOX','Import EML / MBOX');
  demo.textContent=t('Zkusit ukázku','Try demo');reset.textContent=t('Vymazat panel','Clear panel');
  submit.disabled=load.disabled=busy||rows.length>=50;demo.disabled=busy||rows.length>45;
  status.textContent=busy?t('Načítám…','Loading…'):notice==='empty'?t('Vlož předmět nebo text.','Enter a subject or text.'):
   notice==='partial'?t('Načtena jen část výběru. Limit je 50 zpráv po 2 MB nebo 150 pokusů a 40 MB na výběr.','Partial import. Limit of 50 messages of 2 MB each or 150 attempts and 40 MB per selection.'):
   notice==='none'?t('Žádné další zprávy za poslední den.','No additional messages in the last day.'):
   notice==='limit'?t('Nejvýše 20 souborů naráz a 50 zpráv v panelu.','Limit of 20 files at once and 50 messages in the panel.'):
   (notice?t('Přeskočeno kvůli formátu, velikosti nebo duplicitě: ','Skipped due to format, size or duplication: ')+notice+'. ':'')+
   (rows.length?t('Zařazení je orientační. Podezřelé odkazy neotvírej.','Labels are estimates. Avoid suspicious links.'):'');
  summary.replaceChildren();
  if(rows.length){
   const d=digest(rows);
   el('strong',t('Přehled načtené pošty','Imported mail summary')+' · '+d.total,summary);
   el('p',t('S datem v posledních 24 h','Dated within 24 hours')+' '+d.recent+' · '+label(groups.important)+' '+d.important+' · '+label(groups.suspect)+' '+d.suspect,summary);
   if(d.top.length){
    const focus=el('ol','',summary);
    for(const row of d.top)el('li',row.subject||row.preview.slice(0,80)||t('Bez předmětu','No subject'),focus);
    const jump=button(summary,()=>{filter='important';render();list.scrollTop=0;select.focus?.()});
    jump.textContent=t('Zobrazit důležité','Show important');
   }
  }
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
