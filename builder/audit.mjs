import {readFileSync,statSync} from 'node:fs';
export function audit(read, size){
 const findings=[];
 for(const file of ['index.html','supabase/functions/elio-chat/index.ts']){
  if(size(file)>100000)findings.push({id:'modularity-'+file.replace(/[^a-z]/g,'-'),title:'Review module size: '+file,body:'Source exceeds 100 kB. Review separation of responsibilities and regression coverage before refactoring.'});
 }
 const deploy=read('.github/workflows/deploy.yml');
 const checks=read('.github/workflows/check.yml');
 for(const match of checks.matchAll(/node (tests\/[\w-]+\.mjs)/g)){
  if(!deploy.includes('node '+match[1]))findings.push({id:'release-'+match[1],title:'Release test parity: '+match[1],body:'A CI test is not listed in the backend deployment workflow. Review whether it should be a release gate.'});
 }
 return findings;
}
if(process.argv[1]&&process.argv[1].endsWith('/audit.mjs')){
 console.log(JSON.stringify(audit(p=>readFileSync(p,'utf8'),p=>statSync(p).size)));
}
