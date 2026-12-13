import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const html=readFileSync('index.html','utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'Duplicate HTML IDs');
for(const m of html.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1]),'Missing ID: '+m[1]);
for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){if(/\bsrc=/.test(m[1]))continue;const code=m[2].replace(/^\s*import\s+.*?;\s*$/gm,'');new vm.Script('(async()=>{\n'+code+'\n})');}
console.log('UI static checks passed');
