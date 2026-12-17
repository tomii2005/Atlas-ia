import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const html=readFileSync('index.html','utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'Duplicate HTML IDs');
for(const m of html.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),'Missing ID: '+m[1]);
const dir=mkdtempSync(join(tmpdir(),'elio-check-'));
try {
 let i=0;
 for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
  if(/\bsrc\s*=/.test(m[1]))continue;
  const file=join(dir,'script-'+(++i)+(/\btype\s*=\s*["']module["']/i.test(m[1])?'.mjs':'.cjs'));
  writeFileSync(file,m[2]);
  execFileSync(process.execPath,['--check',file],{stdio:'inherit'});
 }
 console.log('UI static checks passed');
} finally {rmSync(dir,{recursive:true,force:true});}

const requiredIds=["chat-messages","chat-input","prompt-library","prompt-search","prompt-category","prompt-results","chat-count","chat-clear-draft","chat-send","chat-mic","voice-toggle","chat-attachment","chat-status","task-title","task-project","task-due","task-add","task-import","task-summary","task-search","task-refresh","task-export-ics","project-filter","project-overview","calendar-prev","calendar-month","calendar-next","calendar-today","calendar-grid","calendar-detail","task-filter","task-list","studio-title","studio-text","studio-count","studio-copy","studio-clear","studio-file","studio-save","studio-export","studio-print","studio-ai","studio-status","note-title","note-content","note-search","note-refresh","notes-list","brain-summary","brain-refresh","brain-export","brain-filter","brain-sort","voice-orb","voice-status","voice-handsfree","voice-interrupt","voice-start","voice-stop","voice-input","voice-send","response-mode","voice-rate","privacy-memory","privacy-history","privacy-web","privacy-workspace","voice-choice","voice-pitch","export-chat","export-data"];
for(const id of requiredIds)assert.ok(ids.includes(id),'Required UI control missing: '+id);
const requiredFunctions=["function renderProjects","function renderCalendar","function renderBrain","function renderPromptLibrary","function renderAnswer","function showTaskProposal","function showMemoryProposal","function loadLocalPreferences","function loadPersonality","function refreshTasks","function writeTasks","function exportRows","function loadNotes","function loadMemories","function loadArchive","function showLoggedOut","function showSession","function stopVoiceLoop","function resumeVoice","function speakText","function filterNotes","function updateChatCount","function updateStudioCount","function loadStudio","function loadUsage","function populateVoices","function escapeHTML","function formatDate","function localizeApp","function showView"];
for(const signature of requiredFunctions)assert.ok(html.includes(signature),'Required function missing: '+signature);
const library=JSON.parse(html.match(/const promptGroups=(\[[^\n]+\]);/)[1]);
assert.equal(library.length,10,'Prompt categories');
assert.equal(library.flatMap(g=>g[2]).length,100,'Prompt count');
for(const group of library){assert.equal(group[2].length,10);for(const p of group[2])assert.ok(p.length===4&&p.every(v=>typeof v==='string'&&v.trim()),'Incomplete bilingual prompt');}
console.log('Feature contract checks passed: '+(requiredIds.length+requiredFunctions.length+2)+' primary assertions, plus template validation');


import {runInNewContext} from 'node:vm';
import {resolveObjectURL} from 'node:buffer';
assert.doesNotMatch(html,/\b(?:const|let|var)\s+URL\s*=/,'Keep browser URL available for exports');
const controls={}, downloads={};
const control=id=>controls[id]??={value:'Test'};
const handlers=html.split('\n').filter(line=>/^(function exportFile\(|\$\('(studio-export|task-export-ics|export-chat|export-data)'\)\.onclick=)/.test(line));
runInNewContext(handlers.join('\n'),{
  URL,Blob,$:control,currentUserId:'user',currentConversationId:'chat',
  exportRows:async table=>[table],readTasks:()=>[{id:'1',due:'2026-12-13',title:'A,B'}],
  document:{createElement:()=>({click(){downloads[this.download]=resolveObjectURL(this.href)}})},
  setTimeout:fn=>fn()
});
for(const id of ['studio-export','task-export-ics','export-chat','export-data'])await control(id).onclick();
assert.equal(await downloads['Test.txt'].text(),'Test');
assert.match(await downloads['elio-tasks.ics'].text(),/SUMMARY:A\\,B\r\n/);
assert.deepEqual(JSON.parse(await downloads['elio-conversation.json'].text()),['messages']);
assert.deepEqual(JSON.parse(await downloads['elio-personal-data.json'].text()).tasks,['tasks']);
console.log('Export handlers passed');

// Resolve database calls out of order against the real notes editor.
function noteHarness(){
 const fields={},pending=[],writes=[],queries=[];
 const get=id=>fields[id]??={value:'',classList:{add(){},remove(){}},addEventListener(k,f){this[k]=f}};
 const ctx={$:get,currentUserId:'owner',editingNoteId:null,lang:{value:'cs'},
  window:{scrollTo(){}},tr:s=>s,setStatus(){},confirm:()=>true,
  db:{from:()=>({
   select(){return this},eq(k,v){this[k]=v;return this},
   insert(){writes.push('insert');return this},update(){writes.push('update');return this},
   delete(){writes.push('delete');return this},order(){return {data:[]}},
   single(){queries.push(this);return new Promise(done=>pending.push(done))},
   then(done){pending.push(done)}
  })}};
 runInNewContext(html.slice(html.indexOf('// POZNÁMKY'),html.indexOf('// Independent comparisons')),ctx);
 return {ctx,get,pending,writes,queries,save:get('save-note').click,
  open:id=>get('notes-list').click({target:{dataset:{editNote:id}}}),
  remove:id=>get('notes-list').click({target:{dataset:{deleteNote:id}}})};
}
const row=id=>({data:{id,content:id,title:id,updated_at:'2026-12-14T12:00:00Z'}});
{
 const {get,save,pending,writes,ctx}=noteHarness();
 get('note-content').value='first';
 const first=save();
 get('note-content').value='second';
 await Promise.resolve();
 pending.shift()(row('new'));await first;
 assert.equal(get('note-content').value,'second');
 assert.equal(ctx.editingNoteId,'new');
 const second=save();await save();
 assert.deepEqual(writes,['insert','update']);
 pending.shift()(row('new'));await second;
 assert.equal(get('note-content').value,'');
}
for(const mode of ['switch','typing','cancel','account','decline']){
 const {get,open,pending,ctx}=noteHarness();
 if(mode==='decline'){
  get('note-title').value='draft';ctx.confirm=()=>false;
  await open('A');assert.equal(pending.length,0);continue;
 }
 const a=open('A');
 if(mode==='switch'){const b=open('B');pending.pop()(row('B'));await b}
 if(mode==='typing')get('note-content').value='draft';
 if(mode==='cancel')get('cancel-note').click();
 if(mode==='account')ctx.currentUserId='other';
 pending.shift()(row('A'));await a;
 assert.equal(get('note-content').value,mode==='switch'?'B':mode==='typing'?'draft':'',mode);
}
for(const mode of ['error','missing','cancel','logout','switch']){
 const {get,save,pending,ctx,open}=noteHarness();
 const edit=open('A');pending.shift()(row('A'));await edit;
 get('note-title').value='edited';
 const saving=save();
 if(mode==='cancel'){get('cancel-note').click();get('note-title').value='new'}
 if(mode==='logout'){ctx.currentUserId='other';get('note-title').value='new'}
 if(mode==='switch'){const b=open('B');pending.pop()(row('B'));await b}
 pending.shift()(mode==='error'?{error:Error('offline')}:mode==='missing'?{data:null}:row('A'));
 await saving;
 assert.equal(get('note-title').value,['error','missing'].includes(mode)?'edited':mode==='switch'?'B':'new',mode);
}
{
 const {get,save,pending,queries,open}=noteHarness();
 const edit=open('A');pending.shift()(row('A'));await edit;
 get('note-content').value='local';
 const saving=save();
 assert.equal(queries[1].updated_at,row('A').data.updated_at);
 assert.equal(queries[1].user_id,'owner');assert.equal(queries[1].id,'A');
 pending.shift()({error:{code:'PGRST116'}});await saving;
 assert.match(get('note-status').textContent,/změnila/);
 assert.equal(get('note-content').value,'local');
}
for(const mode of ['edit','failure','success','switch']){
 const {get,remove,pending,ctx,open,save,writes}=noteHarness();
 const edit=open('A');pending.shift()(row('A'));await edit;
 const deleting=remove('A');await save();await remove('A');
 assert.deepEqual(writes,['delete']);
 if(mode==='edit')get('note-content').value='latest';
 if(mode==='switch'){const b=open('B');pending.pop()(row('B'));await b}
 pending.shift()(mode==='failure'?{error:Error()}:row('A'));await deleting;
 assert.equal(get('note-content').value,{edit:'latest',failure:'A',success:'',switch:'B'}[mode]);
 assert.equal(ctx.editingNoteId,mode==='failure'?'A':mode==='switch'?'B':null);
}
{
 const {ctx,get}=noteHarness();
 ctx.db.from=()=>{throw Error('offline')};
 await ctx.loadNotes();
 assert.match(get('notes-list').textContent,/obnovit/);
}
for(const [language,label] of [['en','Loading...'],['cs','Načítám...']]){
 const {ctx,get}=noteHarness();
 ctx.lang.value=language;
 const loading=ctx.loadNotes();
 assert.equal(get('notes-list').textContent,label);
 await loading;
 assert.notEqual(get('notes-list').textContent,label);
}
console.log('Notes editor regression checks passed');

// Exercise the actual browser handlers with synthetic rows only.
function memoryHarness(rows=[]){
 class Field{
  constructor(){this.value='';this.children=[];this.isConnected=true;this.dataset={}}
  setAttribute(name,value){this[name]=value}
  getAttribute(name){return this[name]}
  addEventListener(name,fn){this[name]=fn}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.children=nodes}
  remove(){this.isConnected=false}
 }
 const fields={},get=id=>fields[id]??=new Field();
 const writes=[],reads=[];
 let gate,fail=false;
 get('privacy-memory').checked=true;get('category').value='work';
 const ctx={currentUserId:'owner',currentConversationId:'thread',lang:{value:'cs'},
  document:{createElement:()=>new Field(),createTextNode:text=>({textContent:text})},
  $:get,tr:s=>s,escapeHTML:s=>s,formatDate:s=>s,renderKnowledge(){},confirm:()=>true,
  db:{async rpc(name,args){
    assert.equal(name,'elio_memory_write');
    assert.equal('user_id' in args,false);
    if(gate)await gate;
    if(fail)throw Error('offline');
    const {p_action:op,p_id:id,p_before:before,p_category_before:cat,p_content:content,p_category:category}=args;
    const i=rows.findIndex(r=>r.id===id);
    if(op!=='insert'&&(i<0||rows[i].content!==before||rows[i].category!==cat))return {data:'conflict'};
    if(op!=='delete'&&rows.some(r=>r.id!==id&&r.content===content))return {data:'duplicate'};
    writes.push(op);
    if(op==='delete')rows.splice(i,1);
    else if(op==='update')Object.assign(rows[i],{content,category});
    else rows.push({id:'added',content,category,created_at:'2026'});
    return {data:op==='delete'?'deleted':'saved'};
  },from:()=>({
    where:{},select(){return this},order(){return this},eq(k,v){this.where[k]=v;return this},
    limit(n){return {data:rows.slice(0,n)}},
    async range(a,b){
      assert.equal(this.where.user_id,'owner');reads.push(a);
      if(gate)await gate;
      if(fail)throw Error('offline');
      return {data:rows.slice(a,b+1).map(r=>({...r}))};
    }
  })}};
 const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
 runInNewContext(section('let brainRows=', '// POZNÁMKY')+section('function showMemoryProposal(', 'function renderAnswer(')+
   section('function filterNotes()', "$('note-search').oninput")+html.match(/function foldSearch[^\n]+/)[0],ctx);
 return {get,ctx,rows,writes,reads,save:get('saveBtn').click,
  pause(){let release;gate=new Promise(done=>release=done);return release},
  offline(){fail=true},proposal(text){ctx.showMemoryProposal(text);return get('chat-messages').children.at(-1)}};
}
const memoryRow=i=>({id:String(i),content:'Úkol '+i,category:'work',created_at:'2026'});
{
 const {ctx,get}=memoryHarness();
 for(const q of ['kolin rozpocet','ROZPOČET   Kolín','KoLÍN\nrozpocet','kolin kolin rozpocet']){
  assert.ok(ctx.searchMatcher(q)('Rozpočet stavby v Kolíně'));
  assert.ok(!ctx.searchMatcher(q)('Rozpočet stavby'));
 }
 const note={querySelector:s=>({textContent:s==='strong'?'Kolín':'Rozpočet projektu'})};
 get('notes-list').querySelectorAll=()=>[note];
 get('note-search').value='rozpocet kolin';ctx.filterNotes();assert.equal(note.hidden,false);
 get('note-search').value='smazat';ctx.filterNotes();assert.equal(note.hidden,true);
 assert.equal(get('note-match-count').textContent,'0 / 1');
}
{
 const h=memoryHarness(Array.from({length:501},(_,i)=>memoryRow(i)));
 await h.ctx.loadMemories();
 h.get('memoryText').value='  Úkol   500 '.normalize('NFD');
 await h.save();assert.deepEqual(h.writes,[]);assert.deepEqual(h.reads.slice(0,3),[0,250,500]);
 assert.match(h.get('memory-status').textContent,/Kopie/);
}
for(const mode of ['edit','account','offline','normal','category']){
 const h=memoryHarness(),release=h.pause(),input=h.get('memoryText');
 input.value='První obsah';const saving=h.save();await h.save();
 if(mode==='edit')input.value='Nový obsah';
 if(mode==='account')h.ctx.currentUserId='other';
 if(mode==='offline')h.offline();
 if(mode==='category')h.get('category').value='plans';
 release();await saving;
 assert.equal(input.value,mode==='normal'?'':mode==='edit'?'Nový obsah':'První obsah');
 assert.equal(h.writes.length,mode==='offline'?0:1);
}
for(const mode of ['privacy','thread','remove','duplicate','double','parallel']){
 const h=memoryHarness(mode==='duplicate'?[memoryRow(1)]:[]);
 const panel=h.proposal('Úkol 1'),yes=panel.children[5],release=h.pause();
 const pending=yes.onclick();await yes.onclick();
 if(mode==='privacy')h.get('privacy-memory').checked=false;
 if(mode==='thread')h.ctx.currentConversationId='another';
 if(mode==='remove')panel.remove();
 if(mode==='parallel'){h.get('memoryText').value='Úkol 1';await h.save();assert.match(h.get('memory-status').textContent,/Probíhá/)}
 release();await pending;
 assert.equal(h.writes.length,mode==='duplicate'?0:1,mode);
 assert.equal(yes.disabled,false);
}
for(const action of ['deleteMemory','editMemory','categoryMemory']){
 for(const stale of [false,true]){
  const h=memoryHarness([memoryRow(2)]);
  await h.ctx.loadMemories();
  h.ctx.prompt=()=>action==='categoryMemory'?'plans':'Změněná vzpomínka';
  if(stale)h.rows[0].category='personal';
  await h.get('memories').click({target:{dataset:{[action]:'2'}}});
  if(stale){
   assert.equal(h.rows[0].category,'personal');assert.equal(h.rows[0].content,'Úkol 2');
   assert.match(h.get('memory-status').textContent,/změnila/);
  }else if(action==='deleteMemory')assert.equal(h.rows.length,0);
  else if(action==='editMemory')assert.equal(h.rows[0].content,'Změněná vzpomínka');
  else assert.equal(h.rows[0].category,'plans');
 }
}
console.log('Memory, proposals and search regression checks passed');
{
 const rows=[memoryRow(0),{...memoryRow(1),content:'Úkol   0',category:'plans'},
   {...memoryRow(2),content:'Ukol 0'},memoryRow(3)];
 const {get,ctx,writes}=memoryHarness(rows);
 await ctx.loadMemories();
 const toggle=get('brain-duplicates');
 toggle.onclick();
 assert.equal(toggle.getAttribute('aria-pressed'),'true');
 assert.match(get('brain-summary').textContent,/2 \/ 4/);
 assert.match(get('memories').innerHTML,/2× v paměti/);
 assert.doesNotMatch(get('memories').innerHTML,/Ukol 0/);
 get('brain-filter').value='plans';ctx.renderBrain();
 assert.match(get('brain-summary').textContent,/1 \/ 4/);
 get('brain-filter').value='';get('memory-search').value='0 ukol';toggle.onclick();
 assert.match(get('brain-summary').textContent,/3 \/ 4/);
 assert.deepEqual(writes,[]);
}
console.log('Duplicate filter checks passed');
for(const mode of ['privacy','thread','remove']){
 const h=memoryHarness(),panel=h.proposal('Testovací návrh');
 if(mode==='privacy')h.get('privacy-memory').checked=false;
 if(mode==='thread')h.ctx.currentConversationId='another';
 if(mode==='remove')panel.remove();
 await panel.children[5].onclick();
 assert.deepEqual(h.writes,[]);
}

// Keep independent, initially closed sections. A nested action must never
// become a sibling of its menu when workspace controls are rearranged.
{
 const start=html.indexOf('id="view-notes"');
 const workspace=html.slice(start,html.indexOf('</section>',start));
 const parents=new Map(),stack=[],headings=[];
 for(const m of workspace.matchAll(/<\/?[a-z][^>]*>/gi)){
  const tag=m[0],id=tag.match(/\bid="([^"]+)"/)?.[1];
  if(tag==='</details>'){assert.ok(stack.pop());continue}
  if(id)parents.set(id,stack.join('/'));
  if(!tag.startsWith('<details '))continue;
  assert.ok(id);
  assert.doesNotMatch(tag,/\sopen\b/);
  const title=workspace.slice(m.index+tag.length).match(/^\s*<summary>([\s\S]*?)<\/summary>/);
  assert.ok(title,id);
  if(!stack.length)headings.push(title[1].replace(/<[^>]+>/g,''));
  stack.push(id);
 }
 assert.equal(stack.length,0);
 assert.deepEqual(headings,['E-mail','Úkoly a projekty','Kalendář','Moje poznámky','Uložené poznámky']);
 for(const [parent,ids] of Object.entries({
  'mail-box':['mail-root'],
  'tasks-box':['task-due','task-add','project-overview','task-list'],
  'calendar-box':['calendar-grid','calendar-task','calendar-detail','task-export-ics'],
  'saved-box':['notes-list','note-search'],
  'editor-box':['note-title','note-content','save-note','studio-text'],
  'editor-box/studio-transform-menu':['studio-tools'],
  'editor-box/studio-action-menu':['studio-select-all','studio-copy-selection','studio-copy','studio-trim','studio-normalize','studio-clear'],
  'editor-box/studio-file-menu':['studio-file','studio-save','studio-export','studio-print','studio-ai']
 }))for(const id of ids)assert.equal(parents.get(id),parent,id);
 const {get,open,pending}=noteHarness();
 const edit=open('A');pending.shift()(row('A'));await edit;
 assert.equal(get('editor-box').open,true);
 assert.equal(get('note-content').value,'A');
 const startAction=html.indexOf("$('calendar-task').onclick");
 const ctx={$:get,calendarSelected:'2026-12-15'};
 get('task-title').focus=()=>{};
 get('task-title').scrollIntoView=()=>{};
 runInNewContext(html.slice(startAction,html.indexOf('function shiftCalendar',startAction)),ctx);
 get('calendar-task').onclick();
 assert.equal(get('tasks-box').open,true);
 assert.equal(get('task-due').value,'2026-12-15');
}

// Exercise the real feature finder against the sections declared in the page.
{
 const elements={},views={},navigation=[];
 const get=id=>elements[id]??={value:'',children:[],setAttribute(k,v){this[k]=v},
  focus(){this.focused=true},scrollIntoView(){this.visible=true},
  replaceChildren(){this.children=[]},append(el){this.children.push(el)},
  get childElementCount(){return this.children.length}};
 for(const match of html.matchAll(/<section class="view[^"]*" id="view-([a-z]+)">([\s\S]*?)<\/section>/g)){
  const view=views[match[1]]={id:'view-'+match[1],classList:{contains:()=>false}};
  const stack=[view];
  for(const entry of match[2].matchAll(/<details\b([^>]*)>\s*<summary[^>]*>([\s\S]*?)<\/summary>|<\/details>/g)){
   if(!entry[1]){stack.pop();continue}
   const id=entry[1].match(/id="([^"]+)"/)?.[1];
   const heading={...get('summary-'+id),textContent:entry[2].replace(/<[^>]+>/g,'')};
   const node=Object.assign(get(id),{tagName:'DETAILS',parentElement:stack.at(-1),closest:selector=>selector==='details'?node:view,querySelector:()=>heading});
   stack.push(node);
  }
  assert.equal(stack.length,1);
 }
 const ctx={$:get,currentUserId:'test',lang:{value:'cs'},tr:s=>s,document:{createElement:()=>({})},
  showView:(...args)=>navigation.push(args)};
 get('find-panel').hidden=true;
 const code=html.slice(html.indexOf('const pageTitles ='),html.indexOf('// End feature finder'));
 runInNewContext(html.match(/function foldSearch[^\n]+/)[0]+'\n'+code+'\nthis.hints=featureHints',ctx);
 for(const id of Object.keys(ctx.hints))assert.equal(get(id).tagName,'DETAILS',id);
 function find(query){
  if(get('find-panel').hidden)get('find-toggle').onclick();
  get('find-input').value=query;get('find-input').oninput();
  return get('find-results').children;
 }
 for(const [query,target,view] of [
  ['tmavy motiv','appearance-box','settings'],['dark theme','appearance-box','settings'],
  ['hlasu rychlost','settings-voice-box','settings'],['odstranit duplicity','studio-transform-menu','notes'],
  ['kalendář','calendar-box','notes'],['gmail','mail-box','notes'],['archiv historie','archive-box','archive'],
  ['duplicity pamet','memory-filters','memory'],['napsat zpravu','voice-manual','voice'],
  ['attachment','chat-files','chat'],['odhlasit','account-box','settings']
 ]){
  const found=find(query);
  assert.ok(found.length,query);found[0].onclick();
  assert.equal(get(target).open,true,target);
  assert.deepEqual(navigation.at(-1),[view,true]);
  assert.equal(get('find-panel').hidden,true);
  assert.equal(get('find-input').value,'');
 }
 assert.ok(get('editor-box').open&&get('memory-saved').open);
 assert.equal(find('xyz123missing').length,0);
 get('find-panel').onkeydown({key:'Escape',preventDefault(){}});
 assert.equal(get('find-panel').hidden,true);
 assert.match(html,/if\(!fromFinder && name==='voice'/);
 for(const id of ['chat-send','chat-input','chat-mic','voice-start','voice-stop','voice-interrupt','voice-replay','attachment-info']){
  const before=html.slice(0,html.indexOf('id="'+id+'"'));
  assert.equal((before.match(/<details\b/g)||[]).length,(before.match(/<\/details>/g)||[]).length,id);
 }
}

{
 const viewport={height:441.6,scale:1};
 let height,compact,active=true;
 const app={classList:{toggle:(k,v)=>compact=v},style:{setProperty:(k,v)=>height=v,removeProperty:()=>height=null}};
 const chat={classList:{contains:()=>active},contains:()=>true};
 const ctx={window:{innerHeight:800,visualViewport:viewport},document:{activeElement:{matches:()=>true}},$:id=>id==='app'?app:chat};
 runInNewContext(html.slice(html.indexOf('function fitChatViewport()'),html.indexOf("window.visualViewport?.addEventListener('resize',fitChatViewport)")),ctx);
 ctx.fitChatViewport();assert.ok(compact);assert.equal(height,'441px');
 viewport.scale=2;ctx.fitChatViewport();assert.equal(height,null);
 viewport.scale=1;active=false;ctx.fitChatViewport();assert.equal(compact,false);
 active=true;viewport.height=800;ctx.fitChatViewport();assert.equal(height,null);
}

{
 const script=html.match(/<script id="theme-init">([\s\S]*?)<\/script>/)[1];
 let saved='invalid',blocked=false;
 const localStorage={
  getItem(key){assert.equal(key,'elio-theme');if(blocked)throw Error();return saved},
  setItem(key,value){assert.equal(key,'elio-theme');if(blocked)throw Error();saved=value}
 };
 function launch(){
  const root={dataset:{}},meta={},warning={hidden:true};
  const choices=['default','dark'].map(themeChoice=>({
   dataset:{themeChoice},setAttribute(key,v){this[key]=v},addEventListener(key,fn){this[key]=fn}
  }));
  const document={documentElement:root,querySelector:()=>meta,querySelectorAll:()=>choices,
   getElementById:()=>warning,addEventListener(key,fn){this[key]=fn}};
  runInNewContext(script,{localStorage,document});
  assert.equal(root.dataset.theme,!blocked&&saved==='dark'?'dark':'default');
  document.DOMContentLoaded();
  return {root,meta,choices,warning};
 }
 let page=launch();
 page.choices[1].click();assert.equal(saved,'dark');assert.equal(page.meta.content,'#050506');
 page=launch();assert.deepEqual(page.choices.map(b=>b['aria-pressed']),['false','true']);
 page.choices[0].click();assert.equal(saved,'default');assert.equal(page.meta.content,'#09090b');
 blocked=true;page=launch();page.choices[1].click();
 assert.equal(page.root.dataset.theme,'dark');assert.equal(page.warning.hidden,false);
}

const previewSource=html.slice(html.indexOf('function previewPrompt('),html.indexOf('function renderPromptLibrary('));
{
 const menu={open:true,querySelector:()=>({focus:()=>{}})};
 const dialog={showModal(){this.open=true},close(){this.open=false}};
 const field={value:'Koncept',maxLength:8000};
 const nodes={'prompt-preview':dialog,'prompt-library':menu,'chat-input':field};
 const get=id=>nodes[id]??={};
 const ctx={$:get,lang:{value:'cs'},updateChatCount(){},document:{activeElement:null}};
 runInNewContext(previewSource,ctx);
 for(const [, ,rows] of library)for(const [title,,body] of rows){
  ctx.previewPrompt(title,body);
  assert.equal(get('prompt-body').textContent,body);
  get('prompt-back').onclick();
  assert.ok(menu.open&&!dialog.open);assert.equal(field.value,'Koncept');
 }
 const mail=library.flatMap(g=>g[2]).find(p=>p[0]==='E-mail');
 ctx.previewPrompt(mail[0],mail[2]);get('prompt-insert').onclick();
 assert.equal(field.value,'Koncept\n\n'+mail[2]);assert.ok(!menu.open&&!dialog.open);
 field.value='x'.repeat(8000);menu.open=true;
 ctx.previewPrompt(mail[0],mail[2]);get('prompt-insert').onclick();
 assert.ok(menu.open&&dialog.open&&!get('prompt-error').hidden);assert.equal(field.value.length,8000);
}

// Use the actual voice and chat markup and stylesheet, without loading the signed-in app.
{
 const voice=html.slice(html.indexOf('<section class="view" id="view-voice"'),html.indexOf('<!-- NASTAVENÍ -->'));
 const sheet=readFileSync('css/style.css','utf8');
 assert.match(voice,/class="voice-visual"[\s\S]*id="voice-orb"/);
 assert.equal(voice.match(/class="voice-actions">([\s\S]*?)<\/div>/)[1].match(/<button/g).length,4);
 assert.match(sheet,/#app:has\(#view-voice\.active\) #mobile-nav\{\s*position:static/);
 assert.ok(readFileSync('service-worker.js','utf8').includes(html.match(/href="([^"]+style\.css\?[^"]+)"/)[1]));
 // Hosted Linux checks have Chrome. The isolated Node-only build runs the
 // structural checks above and does not need a browser or external resources.
 if(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_EVENT_NAME==='pull_request'){
  const temp=mkdtempSync(join(tmpdir(),'voice-layout-'));
  try{
   const section=html.slice(html.indexOf('<section id="app"'),html.indexOf('<dialog id="compare-dialog"'))
    .replace('id="app" class="hidden"','id="app"')
    .replace('class="view active" id="view-chat"','class="view" id="view-chat"')
    .replace('class="view" id="view-voice"','class="view active" id="view-voice"')
    .replace('id="page-title">Konverzace','id="page-title">Hlasový režim')
    .replace('id="app-status"></div>','id="app-status">E.L.IO. je připraveno.</div>');
   const fixture='<!doctype html><meta charset="utf-8"><style>'+sheet.replaceAll('env(safe-area-inset-bottom)','34px')+'*{animation:none!important;transition:none!important}</style>'+section;
   function checkLayout(){
    const errors=[];
    for(const [w,h] of [[320,568],[355,725],[375,667],[390,760],[393,852],[430,932]]){
     const frame=document.createElement('iframe');
     frame.width=w;frame.height=h;document.body.append(frame);
     const d=frame.contentDocument;
     d.open();d.write(fixture);d.close();
     const get=id=>d.getElementById(id);
     const rect=id=>get(id).getBoundingClientRect();
     for(const mode of ['ready','manual','retry']){
      get('voice-manual').open=mode==='manual';
      if(mode==='retry'){
       const retry=get('voice-replay');
       retry.hidden=false;retry.style.display='inline-block';retry.textContent='Přehrát odpověď';
       get('voice-status').textContent='Přehrávání není dostupné. Zkus to znovu.';
      }
      const root=d.documentElement,nav=rect('mobile-nav');
      const controls=['voice-start','voice-stop','voice-interrupt','voice-preferences','voice-manual'];
      if(mode==='manual')controls.push('voice-send');
      if(mode==='retry')controls.push('voice-replay');
      if(root.scrollHeight>h+1||root.scrollWidth>w+1||nav.bottom>h||nav.height<44)
       errors.push([w,h,mode,root.scrollWidth,root.scrollHeight,nav.bottom]);
      for(const id of controls){
       const box=rect(id);
       if(box.bottom>nav.top||box.height<43||box.left<0||box.right>w)errors.push([w,h,mode,id,box.bottom,nav.top]);
      }
      if(mode==='ready'&&rect('voice-orb').height<80)errors.push([w,h,'orb']);
     }
     get('view-voice').classList.remove('active');
     get('view-chat').classList.add('active');
     get('page-title').textContent='Konverzace';
     const panel=d.querySelector('.chat-panel'),log=get('chat-messages'),app=get('app');
     get('compare-open').hidden=false;get('compare-open').style.display='';
     for(const mode of ['home','thread','prompt','keyboard']){
      if(mode==='thread'){
       panel.classList.remove('command-home');
       get('conversation-title').textContent='Dlouhý rozhovor '.repeat(8);
       get('chat-input').value='Dotaz';get('chat-count').textContent='5 / 8000';
       log.innerHTML='<p>Zpráva v dlouhém rozhovoru</p>'.repeat(30);
      }
      get('prompt-library').open=mode==='prompt';
      get('prompt-results').textContent='Dlouhá šablona '.repeat(100);
      const typing=mode==='keyboard',available=Math.max(300,h-340);
      if(typing){app.classList.add('chat-keyboard');app.style.setProperty('--chat-height',available+'px')}
      const root=d.documentElement,nav=rect('mobile-nav'),limit=typing?available:nav.top;
      if(root.scrollHeight>h+1||root.scrollWidth>w+1||(!typing&&(nav.bottom>h||nav.height<44)))
       errors.push([w,h,mode,root.scrollWidth,root.scrollHeight,nav.bottom]);
      for(const id of ['chat-input','chat-send','chat-mic','voice-toggle','compare-open','prompt-library']){
       const box=rect(id);
       if(box.top<0||box.bottom>limit+1||box.height<40||box.left<0||box.right>w)
        errors.push([w,mode,id,box.height,box.bottom,limit]);
      }
      if(['thread','keyboard'].includes(mode)&&(log.clientHeight<50||log.scrollHeight<=log.clientHeight))
       errors.push([w,mode,'log',log.clientHeight,log.scrollHeight]);
     }
     app.classList.remove('chat-keyboard');app.style.removeProperty('--chat-height');
     {
      const $=get,document=d,lang={value:'cs'},updateChatCount=()=>{};
      /* previewSource */
      const menu=get('prompt-library'),field=get('chat-input');
      menu.open=true;get('prompt-search').focus();
      previewPrompt('Psaní · E-mail','Napiš profesionální e-mail podle mého zadání.');
      const box=rect('prompt-preview');
      if(!box.height||box.bottom>h||box.top<0||box.left<0||box.right>w||field.value!=='Dotaz')
       errors.push([w,'preview']);
      get('prompt-insert').click();
      if(menu.open||get('prompt-preview').open||d.activeElement.matches('textarea,input')||
         !field.value.startsWith('Dotaz\n\nNapiš')||rect('chat-input').top<0||d.scrollingElement.scrollTop>1)
       errors.push([w,'insert',d.scrollingElement.scrollTop]);
     }
     get('view-chat').classList.remove('active');
     app.classList.remove('chat-keyboard');app.style.removeProperty('--chat-height');
     get('view-settings').classList.add('active');get('appearance-box').open=true;
     const choices=d.querySelectorAll('[data-theme-choice]');
     if(choices.length!==2)errors.push([w,'theme count']);
     const active=d.querySelector('#mobile-nav button.active');
     for(const theme of ['default','dark','default']){
      const before=active.getBoundingClientRect();
      d.documentElement.dataset.theme=theme;
      const style=frame.contentWindow.getComputedStyle(app);
      const marker=frame.contentWindow.getComputedStyle(active,'::before');
      const after=active.getBoundingClientRect();
      if((marker.height==='2px'&&marker.position==='absolute')!==(theme==='default'))
       errors.push([w,theme,'active indicator']);
      if(before.width!==after.width||before.height!==after.height)
       errors.push([w,theme,'navigation shifted']);
      if(frame.contentWindow.getComputedStyle(get('appearance-box'),'::before').display==='none'&&theme==='default')
       errors.push([w,theme,'panel rim']);
      if((style.backgroundImage==='none')!==(theme==='dark'))errors.push([w,theme,'background']);
      for(const choice of choices){
       const box=choice.getBoundingClientRect();
       if(box.left<0||box.right>w||box.height<44||choice.scrollWidth>choice.clientWidth+1)
        errors.push([w,theme,'choice',box.width,choice.scrollWidth]);
      }
     }
     frame.remove();
    }
    document.body.textContent=errors.length?JSON.stringify(errors):'LAYOUT_OK';
   }
   const path=join(temp,'test.html');
   writeFileSync(path,'<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'nonce-test\'; frame-src about:"><body><script nonce="test">const fixture='+JSON.stringify(fixture).replaceAll('<','\\u003c')+';('+checkLayout.toString().replace('/* previewSource */',()=>previewSource)+')()</script>');
   const result=execFileSync('google-chrome',['--headless','--disable-gpu','--disable-background-networking','--no-first-run','--user-data-dir='+temp,'--dump-dom','file://'+path],
    {encoding:'utf8',timeout:20000,env:{PATH:process.env.PATH,HOME:temp},stdio:['ignore','pipe','pipe']});
   assert.ok(result.includes('<body>LAYOUT_OK</body>'),result.slice(-600));
   console.log('Chrome template preview and insert passed for six viewport sizes');
   console.log('Chrome theme layout passed for six viewport sizes and both themes');
   console.log('Chrome chat layout passed for six viewport sizes and four states');
   console.log('Chrome voice layout passed for six viewport sizes and three states');
  }finally{rmSync(temp,{recursive:true,force:true})}
 }
}
