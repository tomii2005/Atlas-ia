// Only trusted names and exit codes cross the isolation boundary.
export const suites=['check-ui','account','voice-pwa','editor','builder','release','autonomy','provider-cost','project'];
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
 if(status===60)return 'selhal doplňkový test';
 if([125,126,127].includes(status))return 'testovací prostředí se nespustilo (kód '+status+')';
 return 'izolované testy byly přerušeny'+(Number.isInteger(status)?' (kód '+status+')':'');
}
