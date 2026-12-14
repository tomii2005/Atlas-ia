import {impactFailures,noGain,regression} from './impact.mjs';
import {protectedSource} from './context.mjs';
// Only trusted names and exit codes cross the isolation boundary.
export const suites=['check-ui','account','voice-pwa','editor','builder','release','autonomy','provider-cost','project','pipeline','matrix','models','generation','impact','compare','learning'];
const paths=suites.map(name=>'tests/'+name+'.mjs');
export const checkScript=[
 'command -v node >/dev/null || exit 127',
 ...paths.map((path,i)=>'node '+path+' || exit '+(40+i)),
 'for t in tests/*.mjs; do',
 '  case "$t" in '+paths.join('|')+') continue ;; esac',
 '  node "$t" || exit 60',
 'done'
].join('\n');

export function explainFailure(error,started){
 if(!started)return 'nepodařilo se připravit soubory pro testy';
 if(error.code==='ETIMEDOUT')return 'izolované testy překročily časový limit';
 if(error.code==='ENOENT')return 'Docker není dostupný';
 const status=error.status;
 if(Number.isInteger(status)&&paths[status-40])return 'selhal test '+paths[status-40];
 if(status===70)return noGain;
 if(status===71)return regression;
 if(status===60)return 'selhal doplňkový test';
 if([125,126,127].includes(status))return 'testovací prostředí se nespustilo (kód '+status+')';
 return 'izolované testy byly přerušeny'+(Number.isInteger(status)?' (kód '+status+')':'');
}

export function repairable(reason){
 return impactFailures.includes(reason)||reason==='Chyba syntaxe návrhu'||reason==='Neplatný formát návrhu'||
   reason==='selhal doplňkový test'||paths.some(path=>reason==='selhal test '+path);
}

export async function repair(job,context,reason,invoke){
 if(!job.project||job.kind!=='code'||!repairable(reason))throw Error('Invalid repair');
 const patches=Array.isArray(job.changes)?job.changes.slice(0,3):[];
 const allowed=new Set(patches.map(p=>p?.file).filter(p=>typeof p==='string'&&
   (Object.hasOwn(context.source,p)||p==='proposal.sql')&&!p.startsWith('tests/')));
 if(!allowed.size)throw Error('Missing repair target');
 const draft=patches.filter(p=>allowed.has(p?.file)).map(({file,before,after})=>({file,before,after}));
 const encoded=JSON.stringify(draft);
 const invalid=encoded.length<=10000?protectedSource(encoded)??'[]':'[]';
 const next=await invoke({op:'retry',id:job.id,source:JSON.stringify(context),
   invalid,diagnostic:'project-repair: '+reason});
 if(next.id!==job.id||next.project!==true||next.kind!=='code'||!Array.isArray(next.changes)||
    next.changes.length>3||next.changes.some(p=>!allowed.has(p?.file)))throw Error('Invalid response');
 return next;
}

export function healthDetail({web,matching,revision,sandbox,scenarios,microphone,pairs,ratings,replacements}){
 const page=!web?'Web nebo jeho rozhraní není dostupné.':
  matching?'Úvodní stránka odpovídá kontrolované verzi.':
  'Web je dostupný, ale úvodní stránka se liší. Může probíhat nasazení.';
 const ref=/^[a-f0-9]{40}$/.test(revision)?revision.slice(0,10):'neznámá';
 return [page,'Kontrolovaný kód '+ref+' · prošlo sad testů: '+suites.length+'.',
  Number.isSafeInteger(scenarios)&&scenarios>0?'Kombinační testy · ověřeno scénářů: '+scenarios+'.':'',
  Number.isSafeInteger(microphone)&&microphone>0?'Z toho hlasový režim: '+microphone+'.':'',
  Number.isSafeInteger(pairs)&&pairs>0?'Výběr modelů · dalších scénářů: '+pairs+'.':'',
  Number.isSafeInteger(ratings)&&ratings>0?'Výběr podle hodnocení: '+ratings+'.':'',
  Number.isSafeInteger(replacements)&&replacements>0?'Náhradní model: '+replacements+'.':'',
  sandbox?'Docker · '+sandbox+'.':''].filter(Boolean).join('\n').slice(0,320);
}

// A confirmed generation failure was already closed by the edge function.
// A gateway error without that receipt still needs the normal failure path.
export class GenerationClosed extends Error {}
export async function runnerResult(response,op){
 if(response.ok)return response.json();
 if(response.status===502&&(op==='claim'||op==='retry')){
  const receipt=await response.json().catch(()=>null);
  if(receipt?.failed===true)throw new GenerationClosed('Generation failed');
 }
 throw Error('Runner HTTP '+response.status);
}
