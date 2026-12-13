import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const h=readFileSync('index.html','utf8');
const env={};
runInNewContext(h.slice(h.indexOf('function healthPlan('),h.indexOf('function naturalInput(')),env);
for(const [input,action] of [['Oprav hlasový režim','kod'],['Zkontroluj tlačítka v archivu','analyza'],['Změň motiv na zelený','navrh'],['Přidej tlačítko pro smazání konverzace','analyza'],['Jaký je dnes den?',''],['Stav vývoje','kodstav'],['Diagnostika','diag']])assert.equal(env.intent(input),action);
let deleted=0,approved=false,filters={};
const query={delete(){deleted++;return this},eq(k,v){filters[k]=v;return this},select(){return this},single(){return {data:{id:'chat'}}}};
Object.assign(env,{currentUserId:'owner',currentConversationId:'other',isSending:false,editBusy:false,lang:{value:'cs'},confirm:()=>approved,db:{from:()=>query},loadArchive(){},setStatus(){}});
runInNewContext(h.slice(h.indexOf('let deletingConversation='),h.indexOf('let archiveRequest=')),env);
const btn={dataset:{deleteConversation:'chat'},parentElement:{querySelector(){return {textContent:'Test'}}}};
await env.removeArchived(btn);assert.equal(deleted,0);
approved=true;await env.removeArchived(btn);assert.equal(deleted,1);assert.deepEqual(filters,{user_id:'owner',id:'chat'});
assert.ok(h.includes('data-delete-conversation='));
console.log('V20 intent and archive checks passed');

assert.match(env.healthPlan({checked:new Date().toISOString(),ok:true,requests:10,errors:3}),/chybovost/);
assert.equal(env.intent('Schvaluji návrh'),'nasad');
import {verifyExperience} from '../js/studio-tools.mjs';
const config=JSON.parse(readFileSync('js/experience.json'));
verifyExperience({...config,buttons:[{cs:'Archiv',en:'Archive',view:'archive'}]});
assert.throws(()=>verifyExperience({...config,buttons:[{cs:'Smazat',en:'Delete',view:'delete'}]}));

for(const s of ['jaky je stav aplikace','Řekni mi, jaký je stav aplikace jakožto Elia','Jak je na tom teď E.L.IO.?','Jaký je aktuální stav aplikace?'])assert.equal(env.intent(s),'diag');
for(const s of ['Vylepší hlasový režim','Vylepši hlasový režim'])assert.equal(env.intent(s),'hlas');
assert.equal(env.intent('Jaký je stav objednávky?'),'');

assert.equal(env.developmentPlan({}),'');
assert.match(env.developmentPlan({plan:[]}),/čekají/);
const priorities=env.developmentPlan({plan:[null,...['Chat','Hlas','Studio','Offline'].map(label=>({label,reason:'Kontrola.'}))]});
assert.match(priorities,/1\. Chat · Kontrola\./);
assert.match(priorities,/3\. Studio/);
assert.ok(!priorities.includes('Offline'));
