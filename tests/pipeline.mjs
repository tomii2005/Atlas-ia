import assert from 'node:assert/strict';
import {fitContext,protectedSource,section} from '../builder/context.mjs';
import {snapshot,prepare} from '../builder/project.mjs';
import {repair,explainFailure} from '../builder/checks.mjs';
import {inspect,finalize} from '../builder/release.mjs';

let count=0;
async function check(name,run){
 try{await run();console.log(++count,name)}
 catch(e){throw Error(name,{cause:e})}
}
const eq=assert.strictEqual;
const fake=(prefix)=>prefix+'x'.repeat(36);
const jwt=['eyJabc','payload','signature'].join('.');
const redacted=protectedSource(jwt);
const pick=(a,b)=>section('first middle last',a,b);
await check('Find both section bounds',()=>eq(pick('first','last'),'first middle '));
await check('Missing start yields no excerpt',()=>eq(pick('missing','last'),''));
await check('Missing end yields no excerpt',()=>eq(pick('first','missing'),''));
await check('Reject reversed bounds',()=>eq(pick('middle','first'),''));
await check('Limit long HTML sections',()=>eq(section('a'.repeat(40000)+'b','a','b').length,32000));
await check('Mask tokens without changing offsets',()=>eq(redacted,'*'.repeat(jwt.length)));
await check('Exclude management credentials',()=>eq(protectedSource(fake('sbp_')),null));
await check('Exclude fine-grained credentials',()=>eq(protectedSource(fake('github_pat_')),null));
await check('Exclude provider credentials',()=>eq(protectedSource(fake('sk-proj-')),null));
await check('Preserve ordinary identifiers',()=>eq(protectedSource('const tokenCount=3'),'const tokenCount=3'));

const pack=source=>fitContext({focus:'chat',source},150);
await check('Account for JSON escapes',()=>assert.ok(JSON.stringify(pack({a:'\u0001'.repeat(500)})).length<=150));
await check('Retain empty stylesheets',()=>eq(pack({a:''}).source.a,''));
await check('Prioritize first file',()=>eq(pack({a:'original',b:'x'.repeat(500)}).source.a,'original'));
await check('Reject excess metadata',()=>assert.throws(()=>fitContext({focus:'x'.repeat(500),source:{}},100)));
await check('Keep full snapshot within endpoint limit',()=>assert.ok(JSON.stringify(snapshot(Array.from({length:15},(_,i)=>'js/m'+i+'.js'),()=> '\u0001'.repeat(50000),1)).length<200000));
const file='js/a.js',other='js/b.js',test='tests/a.mjs';
const context={source:{[file]:'aaa',[other]:'bbb',[test]:'abc'}};
const patch={file,before:'aaa',after:'new'};
const apply=(change)=>prepare([change],context,p=>context.source[p]);
await check('Reject overlapping matches',()=>assert.throws(()=>apply({...patch,before:'aa'})));
await check('Keep replacement symbols literal',()=>eq(apply({...patch,after:'$&'})[0].code,'$&'));
await check('Prevent token insertion',()=>assert.throws(()=>apply({...patch,after:jwt})));
await check('Reject provider credential in patch',()=>assert.throws(()=>apply({...patch,after:fake('sbp_')})));
await check('Reject colliding workflow review paths',()=>{
 const paths=['.github/workflows/a_b.yml','.github/workflows/a/b.yml'];
 assert.throws(()=>prepare(paths.map(file=>({...patch,file})),{source:Object.fromEntries(paths.map(p=>[p,'aaa']))},()=> 'aaa'),/duplicate output/);
});

const job={id:'a',kind:'code',project:true,changes:[patch]};
const reason='Chyba syntaxe návrhu';
const retry=(response,original=job)=>repair(original,context,reason,async()=>response);
const rejectChange=changes=>assert.rejects(retry({...job,changes}));
await check('Accept original repair target',async()=>eq((await retry(job)).id,job.id));
await check('Allow model to decline unsafe repair',async()=>eq((await retry({...job,changes:[]})).changes.length,0));
await check('Block unrelated source edits',()=>rejectChange([{...patch,file:other}]));
await check('Block introducing SQL',()=>rejectChange([{...patch,file:'proposal.sql'}]));
await check('Prevent modifying failing tests',()=>assert.rejects(retry(job,{...job,changes:[{...patch,file:test}]})));
await check('Reject missing patch objects',()=>rejectChange([null]));
await check('Reject oversized change list',()=>rejectChange(Array(4).fill(patch)));
await check('Drop unrelated metadata',()=>repair({...job,changes:[{...patch,extra:'discard'}]},context,reason,async b=>{eq(b.invalid,JSON.stringify([patch]));return job}));
await check('Avoid truncated draft JSON',()=>repair({...job,changes:[{...patch,after:'x'.repeat(11000)}]},context,reason,async b=>{eq(b.invalid,'[]');return job}));
await check('Do not resend credentials',()=>repair({...job,changes:[{...patch,after:fake('sbp_')}]},context,reason,async b=>{eq(b.invalid,'[]');return job}));

const fail=()=>{throw Error('offline')};
const built={commit:'a',status:'built'};
const io={request:()=>true,latest:()=>built,wait:()=>{},probe:()=>true,head:()=> 'a'};
const result=opts=>inspect('a',{...io,...opts});
const sequence=(...values)=>()=>{const v=values.shift();return typeof v==='function'?v():v};
const gap=middle=>result({latest:sequence(built,built,middle,built,built),probe:()=>false});
await check('Other commit breaks failure streak',async()=>eq(await gap({...built,commit:'b'}),'unknown'));
await check('Pending build breaks failure streak',async()=>eq(await gap({...built,status:'building'}),'unknown'));
await check('Missing response breaks failure streak',async()=>eq(await gap(null),'unknown'));
await check('API exception breaks failure streak',async()=>eq(await gap(fail),'unknown'));
await check('Probe exception breaks failure streak',async()=>eq(await result({probe:sequence(false,false,fail,false,false)}),'unknown'));
await check('Recover after transient probe error',async()=>eq(await result({probe:sequence(fail,true)}),'ok'));
await check('Recover after transient API error',async()=>eq(await result({latest:sequence(fail,built)}),'ok'));
await check('Verify active build after duplicate request',async()=>eq(await result({request:()=>false}),'ok'));
await check('Verify existing build after lost response',async()=>eq(await result({request:fail}),'ok'));
await check('Fail on three consecutive mismatches',async()=>eq(await result({probe:()=>false}),'broken'));

const status=async opts=>(await finalize('a',{...io,...opts})).status;
const broken={probe:()=>false};
await check('Avoid stale publication claim',async()=>eq(await status({head:()=> 'b'}),'committed'));
await check('Unavailable head keeps verification pending',async()=>eq(await status({head:fail}),'committed'));
await check('Ignore errors for other releases',async()=>eq(await result({latest:()=>({commit:'b',status:'errored'})}),'unknown'));
await check('Recognize explicit build error',async()=>eq(await result({latest:()=>({...built,status:'errored'})}),'broken'));
await check('Reject empty restore identifier',async()=>eq(await status({...broken,restore:()=>null}),'blocked'));
await check('Unchanged restore stays pending',async()=>eq(await status({...broken,restore:()=> 'a'}),'revert_pending'));
await check('Failed restore stays blocked',async()=>eq(await status({...broken,restore:fail}),'blocked'));
await check('Never restore on timeout',async()=>{let calls=0;await status({probe:()=>null,restore:()=>calls++});eq(calls,0)});
await check('Avoid claiming a superseded rollback',async()=>{
 let commit='a';
 eq(await status({latest:()=>({...built,commit}),probe:s=>s==='b',head:sequence('a','c'),restore:()=>commit='b'}),'revert_pending');
});
await check('Bound polling attempts',async()=>{let calls=0;await result({latest:()=>{calls++;return null}});eq(calls,16)});
eq(count,50);
