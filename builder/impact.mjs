// Fixed probes belong to the trusted runner, not to the generated patch.
export const cases=[
 ['Jaký je tvůj stav?','diag'],['Jaký je stav aplikace?','diag'],
 ['Jak je na tom teď E.L.IO.?','diag'],['E.L.IO., prosím, jaký je tvůj stav?','diag'],
 ['Jak jsi na tom technicky?','diag'],['V jakém stavu je aplikace?','diag'],
 ['Zkontroluj stav aplikace','diag'],['What is your status?','diag'],
 ['App status','diag'],['System health','diag'],['Stav vývoje','kodstav'],
 ['Jak je na tom vývoj?','kodstav'],['Historie úprav','kodhistorie'],
 ['Ukaž historii vývoje','kodhistorie'],['Build history','kodhistorie'],
 ['Vylepši hlasový režim','hlas'],['Oprav hlasový režim','kod'],
 ['Přelož jaký je tvůj stav',''],['Stav objednávky',''],['Jaký je stav účtu?',''],
 ['Jaký je stav aplikace WhatsApp?',''],['Jak je na tom baterie?',''],
 ['Jaký je stav aplikace Spotify?',''],['Co znamená stav aplikace?',''],
 ['Jaký je dnes den?',''],['Co je historie umění?','']
];
export const noGain='Test záměrů neprokázal zlepšení';
export const regression='Regrese rozpoznávání záměrů';
export const duplicate='Nástroj nemá na vzorcích nový účinek';
export const impactFailures=[noGain,regression,duplicate];
export function intentSource(html){
 const start=html.indexOf('function asksHealth(');
 const end=html.indexOf('function naturalInput(',start);
 if(start<0||end<=start)throw Error('Missing intent module');
 return html.slice(start,end);
}
export function needsIntentCheck(report,edits,read){
 const page=edits.find(e=>e.file==='index.html');
 if(!page)return false;
 const claim=report.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const changed=intentSource(page.code)!==intentSource(read('index.html'));
 if(!changed&&/zamer|intent|rozpozn\w* (?:dotaz|prikaz|pozadav)|detek\w* (?:stav|dotaz|prikaz)/.test(claim)
   &&!edits.some(e=>e.file==='supabase/functions/elio-chat/index.ts'))throw Error(noGain);
 return changed;
}
// Candidate source is evaluated only inside the networkless, read-only container.
// Codes are fixed. No generated output is passed back to the host.
export function compare(before,after,probes,vm){
 function evaluate(html){
  const box=vm.createContext({}, {codeGeneration:{strings:false,wasm:false}});
  const body=intentSource(html);
  vm.runInContext(body,box,{timeout:1000});
  return probes.map(([input,expected])=>
   vm.runInContext('intent('+JSON.stringify(input)+')',box,{timeout:150})===expected);
 }
 const old=evaluate(before),next=evaluate(after);
 if(old.some((good,i)=>good&&!next[i]))return 71;
 if(old.every(Boolean))return 72;
 return old.some((good,i)=>!good&&next[i]&&probes[i][2]!=='practice')?0:70;
}
export function makeProbe(probes){return [
  "impact=0",
 "node --input-type=module <<'ELIO_IMPACT' || impact=$?",
 "import vm from 'node:vm'; import {readFileSync as read} from 'node:fs';",
 intentSource.toString(),compare.toString(),
 "process.exit(compare(read('/baseline.html','utf8'),read('index.html','utf8'),"+JSON.stringify(probes)+",vm));",
 'ELIO_IMPACT',
 'case "$impact" in 0|72) ;; *) exit "$impact" ;; esac'
].join('\n');}
export const probeScript=makeProbe(cases);
