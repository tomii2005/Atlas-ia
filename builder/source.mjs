import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync, lstatSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function eligible(path){
 return /(?:\.(?:[cm]?[jt]sx?|html?|css|scss|sql|ya?ml|py|sh|vue|svelte|rs|go|java|swift|kt|php|toml|jsonc?|webmanifest)|Dockerfile|Makefile)$/i.test(path)
  && !/(?:^|\/)(?:\.env|\.git\/|node_modules\/|vendor\/|dist\/|coverage\/|secrets?[./_-]|credentials?[./_-]|service[-_]?account|private[-_]?key|.*\.lock\.|package-lock\.|.*\.min\.)/i.test(path)
  && !/[\x00-\x1f]/.test(path);
}
export function scrub(src){
 return src.replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g,m=>m.replace(/[^\n]+/g,'[redacted]'))
  .split('\n').map(l=>/(?:eyJ[\w-]{10,}\.[\w-]{8,}\.|(?:github_pat_|gh[pousr]_|sk-|sb_secret_|sbp_|AIza|AKIA|xox[baprs]-)[\w-]{12,}|:\/\/[^/\s:]+:[^/\s]+@|bearer\s+[a-z0-9._-]{12,}|(?:secret|password|token|api[_-]?key|authorization|private[_-]?key)["']?\s*[:=]\s*["'](?!\$\{\{)[^"']{6,}["']|(?:secret|password|token|api[_-]?key)["']?\s*[:=]\s*[\w-]{12,})/i.test(l)?'[redacted]':l).join('\n');
}

import {protectedSource} from './context.mjs';
import {posix} from 'node:path';
// Resolve against the checkout once per deployment. Store line addresses, not duplicate code.
export function catalog(files){
 const chat='supabase/functions/elio-chat/index.ts',run='builder/run.mjs';
 const topics={
  architecture:[['index.html',/^\s*const \{data,error\} = await db.functions.invoke\('elio-chat'/],[chat,/^Deno\.serve/],[chat,/const systemInstruction =/],['.github/workflows/deploy.yml',/functions deploy elio-chat/]],
  models:[[chat,/const generateRouted =/],[chat,/^const configuredModel/],[chat,/^const externalModels/],[chat,/^function connection\(/],[chat,/const independent=body/]],
  memory:[[chat,/let memoryBudget =/],[chat,/const memoryParams =/],[chat,/const memoryContext =/],[chat,/let recallStatus=/],['index.html',/^async function loadMemories/]],
  automation:[['.github/workflows/elio-builder.yml',/cron:/],[run,/const allowed=canRelease/],['.github/workflows/elio-audit.yml',/cron:/],[run,/commitChanges\('ELIO auto/],['builder/project.mjs',/^export function canRelease/],[run,/autonomous=true/],['builder/audit.mjs',/^export function audit/]],
  limits:[[chat,/message.length > 8000/],[chat,/let historyBudget=/],[chat,/const reserved=await/],[chat,/let recallStatus=/],[chat,/^function allowRequest/]],
  mail:[['js/gmail.mjs',/^export async function readInbox/],['js/gmail.mjs',/^export function authorize/],['js/mail.mjs',/function classify\(/]],
  voice:[['index.html',/new SpeechSynthesisUtterance/],['index.html',/SpeechRecognition/]],
  source:[[chat,/^function sourceLookup/],['builder/source.mjs',/^export function catalog/],['.github/workflows/deploy.yml',/node builder\/source/]],
  identity:[[chat,/const identityInstruction =/],[chat,/^function answerPolicy/],[chat,/const realityCore =/]],
  deploy:[['.github/workflows/deploy.yml',/functions deploy/],['builder/release.mjs',/function finalize/]]
 };
 const anchors={},links={};
 for(const [name,targets] of Object.entries(topics)){
  anchors[name]=[];
  for(const [path,re] of targets){
   const line=files[path]?.split('\n').findIndex(l=>re.test(l))??-1;
   if(line>=0)anchors[name].push({path,line:line+1});
  }
 }
 for(const [path,src] of Object.entries(files)){
  const deps=new Set();
  for(const m of src.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\b(?:src|href)=)["'](\.{0,2}\/?[\w./-]+\.\w+)(?:\?[^"']*)?["']/g))
   deps.add(posix.join(posix.dirname(path),m[1]));
  if(path.startsWith('.github/workflows/')){
   for(const m of src.matchAll(/\bnode (?:--check )?([\w./-]+\.mjs)\b/g))deps.add(m[1]);
   for(const m of src.matchAll(/functions deploy ([\w-]+)/g))deps.add('supabase/functions/'+m[1]+'/index.ts');
  }
  for(const m of src.matchAll(/\.functions\.invoke\(['"]([\w-]+)['"]/g))deps.add('supabase/functions/'+m[1]+'/index.ts');
  const list=[...deps].filter(p=>p!==path&&Object.hasOwn(files,p));
  if(list.length)links[path]=list;
 }
 return {anchors,links};
}
export function history(raw,files){
 return raw.split('\x1e').slice(1).map(block=>{
  const [head,...paths]=block.trim().split('\n');
  const [sha,date]=head.split(' ');
  return {sha,date,paths:paths.filter(p=>Object.hasOwn(files,p))};
 }).filter(x=>x.paths.length).slice(0,20);
}

export function embed(ts, snapshot){
 const marker='/* ELIO_SOURCE */ null';
 if(ts.split(marker).length!==2)throw Error('Missing or duplicate source marker');
 // Use a replacement function so dollar signs in the source remain literal.
 if(!/^[a-f0-9]{40}$/.test(snapshot.sha))throw Error('Invalid revision');
 return ts.replace('/* ELIO_REVISION */ ""',JSON.stringify(snapshot.sha)).replace(marker,()=> 'JSON.parse('+JSON.stringify(JSON.stringify(snapshot))+')');
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
 const git=(...args)=>execFileSync('git',args,{encoding:'utf8'});
 const sha=git('rev-parse','HEAD').trim();
 const target='supabase/functions/elio-chat/index.ts';
 const files=Object.create(null);
 for(const p of git('ls-files','-z').split('\0').filter(eligible)){
  if(!lstatSync(p).isFile())continue;
  const src=readFileSync(p,'utf8');
  if(!src.includes('\0'))files[p]=scrub(src);
 }
 if(!files[target]||!files['index.html'])throw Error('Incomplete source snapshot');
 const changes=history(git('log','--first-parent','-20','--format=%x1e%h %cs','--name-only','--no-renames'),files);
 const code=embed(readFileSync(target,'utf8'),{sha,files,...catalog(files),changes});
 console.log('E.L.IO. source snapshot',sha,Object.keys(files).length,'files',Buffer.byteLength(code),'bytes');
 writeFileSync(target,code);
}

// Resolve missing collaborators without granting write access to new files.
export function relatedEvidence(context,read){
 const primary=Object.keys(context.source)[0];
 if(!primary)return [];
 const files=Object.create(null);
 for(const p of context.inventory){
  if(!eligible(p)||p.startsWith('tests/')||p==='builder/source.mjs')continue;
  const raw=protectedSource(read(p));
  if(raw!==null&&raw.length<500000)files[p]=scrub(raw);
 }
 const {links,anchors}=catalog(files);
 const topic=['architecture','models','voice','memory','deploy','architecture','identity','architecture','deploy','automation'][context.audit?.area];
 const targets=[...(anchors[topic]||[])];
 const deps=new Set([...(links[primary]||[]),...Object.keys(links).filter(p=>links[p].includes(primary))]);
 const names=new Set([...context.source[primary].matchAll(/\b([A-Za-z_$][\w$]{5,})\s*\(/g)].map(m=>m[1]));
 for(const p of deps){
  const lines=files[p].split('\n');
  const i=lines.findIndex(l=>names.has(l.match(/\b(?:function|const)\s+([\w$]+)/)?.[1]));
  targets.push({path:p,line:i<0?1:i+1});
 }
 return targets.slice(0,12).map(({path,line})=>({path,line,
  text:files[path].split('\n').slice(line-1,line+5).join('\n').slice(0,700)}));
}
