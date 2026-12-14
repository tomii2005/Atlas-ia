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
export function embed(ts, snapshot){
 const marker='/* ELIO_SOURCE */ null';
 if(ts.split(marker).length!==2)throw Error('Missing or duplicate source marker');
 // Use a replacement function so dollar signs in the source remain literal.
 return ts.replace(marker,()=> 'JSON.parse('+JSON.stringify(JSON.stringify(snapshot))+')');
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
 const code=embed(readFileSync(target,'utf8'),{sha,files});
 console.log('E.L.IO. source snapshot',sha,Object.keys(files).length,'files',Buffer.byteLength(code),'bytes');
 writeFileSync(target,code);
}
