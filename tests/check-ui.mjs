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
