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
