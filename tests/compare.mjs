import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const source=readFileSync('supabase/functions/elio-chat/index.ts','utf8');
const models=['gemini-3.5-flash-lite','gemini-4-hydrogen','gemini-3.1-flash-lite','gemma-4-31b-it','gemma-4-26b-a4b-it','gemini-3.8-flash'];
let handler,inputs,quota,owned,limit,single,outputs,user=0;
const fetch=async(url,options)=>{
 if(url.endsWith('/auth/v1/user'))return Response.json({id:'owner'+user});
 if(url.includes('/conversations?'))return Response.json(owned?[{id:'one'}]:[]);
 if(url.endsWith('/rpc/elio_compare_quota')){quota++;return Response.json(limit)}
 if(url.endsWith('/rpc/elio_model_perf'))return Response.json({});
 if(url.includes(':generateContent')){
  inputs.push(JSON.parse(options.body));
  const result=outputs.shift();
  if(result===503)return new Response('private',{status:503});
  if(result==='blocked')return Response.json({promptFeedback:{blockReason:'SAFETY'}});
  if(result==='timeout')throw Error('timeout');
  return Response.json({candidates:[{finishReason:result==='partial'?'MAX_TOKENS':'STOP',content:{parts:[{thought:true,text:'hidden'},{text:result}]}}]});
 }
 throw Error('Unexpected request');
};
const ctx={Deno:{serve:f=>handler=f,env:{get:k=>k==='ELIO_SINGLE_MODEL'?String(single):k==='ELIO_GEMINI_MODEL'?undefined:'fake'}},fetch,
 console:{info(){},error(){},warn(){}},URL,URLSearchParams,Request,Response,Headers,TextDecoder,AbortController,setTimeout,clearTimeout};
runInNewContext(stripTypeScriptTypes(source,{mode:'transform'}),ctx);
let count=0;
for(let mask=0;mask<64;mask++){
 const stats=Object.fromEntries(models.map((m,i)=>[m,{paused:!!(mask&(1<<i))}]));
 for(const task of ['code','analysis','text','short']){
  const pair=ctx.comparisonPair('auto',task,stats);
  assert.equal(pair.length,Math.min(2,models.filter(m=>!stats[m].paused).length));
  assert.equal(new Set(pair).size,pair.length);
  assert.ok(pair.every(m=>models.includes(m)&&!stats[m].paused));
 }
 for(const a of models)for(const b of models)if(a!==b){
  for(const task of ['code','analysis','text','short']){
   const got=ctx.comparisonPair([a,b],task,stats);
   assert.deepEqual([...got],[a,b].filter(m=>!stats[m].paused));
  }
 }
}
for(const a of models)for(const b of models)if(a!==b){
 for(const elapsed of [5,600,1500,2400,3300,4800,6000,7500,9100,12000,19000,29000])for(const ok of [0,0.15,0.35,0.55,0.75,0.95,1])for(const task of ['code','analysis','text','short']){
  const stats=Object.fromEntries(models.map(m=>[m,{paused:m!==a&&m!==b,n:4,ms:m===a?elapsed:200,ok:m===a?ok:1}]));
  const got=ctx.comparisonPair('auto',task,stats);
  assert.deepEqual([...got].sort(),[a,b].sort());
  const preference={code:[3,1,0,5,2,4],analysis:[1,0,3,5,2,4],short:[0,2,1,4,3,5],text:[4,0,2,1,3,5]}[task].map(i=>models[i]);
  const cost=m=>9*preference.indexOf(m)+(1-stats[m].ok)*65+stats[m].ms/1000*(task==='short'?2:0.65);
  if(Math.abs(cost(a)-cost(b))>0.00001)assert.equal(got[0],cost(a)<cost(b)?a:b);
  count++;
 }
}
assert.equal(count,10080);
console.log('Model pair cases:',count);
const id='772aab7a-60f5-4db4-b353-52e25b900f0b';
async function request(extra={},answers=['A','B'],allowed=true,available=true,solo=false){
 user++;inputs=[];quota=0;owned=allowed;limit=available;single=solo;outputs=answers;
 const response=await handler(new Request('https://test',{method:'POST',headers:{Authorization:'Bearer fake'},body:JSON.stringify({action:'compare',message:'test',conversation_id:id,previous_request:'secret',workspace_tasks:[{title:'secret'}],...extra})}));
 return {data:await response.json(),status:response.status};
}
const r=await request();
assert.equal(r.status,200);assert.equal(quota,1);assert.equal(inputs.length,2);
assert.equal(JSON.stringify(inputs).includes('secret'),false);
assert.deepEqual(inputs[0],inputs[1]);assert.deepEqual(r.data.answers.map(a=>a.text),['A','B']);
for(const pair of [[],[models[0],models[0]],['unknown',models[0]],'bad']){
 assert.equal((await request({pair})).status,400);assert.equal(quota,0);
}
assert.equal((await request({},[],false)).status,403);assert.equal(quota,0);
assert.equal((await request({},[],true,false)).status,429);assert.equal(inputs.length,0);
assert.equal((await request({},[],true,true,true)).status,409);assert.equal(inputs.length,0);
assert.equal((await request({message:'/stav'})).status,400);assert.equal(quota,0);
assert.equal((await request({attachment:{mime_type:'image/png',data:'YQ=='}})).status,400);assert.equal(quota,0);
for(const first of [503,'timeout','']){
 const {data}=await request({pair:models.slice(1,3)},[first,'answer']);
 assert.equal(data.answers[0].text,undefined);assert.equal(data.answers[1].text,'answer');
 assert.equal(inputs.length,2);
}
assert.deepEqual((await request({},['A','blocked'])).data,{blocked:true,answers:[]});
assert.equal((await request({},['partial','B'])).data.answers[0].state,'partial');

for(let i=0;i<8;i++)assert.equal(ctx.allowRequest('limit-check'),true);
assert.equal(ctx.allowRequest('limit-check'),false);

// Exercise the actual comparison dialog against asynchronous responses.
const html=readFileSync('index.html','utf8');
class Field{
 constructor(){this.style={};this.files=[];this.value='';this.children=[];this.options=[]}
 replaceChildren(...items){this.children=items;this.options=items;this.value=items[0]?.value||''}
 add(item){this.options.push(item)}
 append(...items){this.children.push(...items)}
 setAttribute(){}
 showModal(){this.open=true}
 close(){this.open=false}
 scrollIntoView(){}
}
const fields={},field=id=>fields[id]??=new Field();
let resolve,requests=0;
const env={$:field,lang:{value:'cs'},currentUserId:'owner',currentConversationId:id,
 document:{createElement:()=>new Field()},Option:class{constructor(label,value){this.value=value}},
 db:{functions:{invoke:async(url,{body})=>{
  requests++;
  assert.equal(body.action,'compare');
  assert.equal(body.message,'Draft');
  return new Promise(done=>resolve=done);
 }}}};
runInNewContext(html.slice(html.indexOf('const comparison='),html.indexOf('// End comparison')),env);
env.configureComparison({single:true,models});assert.equal(field('compare-open').hidden,true);
env.configureComparison({models});assert.equal(field('compare-open').hidden,false);
field('chat-input').value='Draft';
const open=field('compare-open').onclick,run=field('compare-run').onclick,close=field('compare-close').onclick;
open();assert.equal(field('compare-right').disabled,true);
field('compare-left').value=models[0];field('compare-left').onchange();
assert.equal(field('compare-right').value,models[1]);
const response={data:{answers:[{model:models[0],text:'<img src=x>',ms:1500,state:'ok'},{model:models[1],ms:2000,state:'error'}]}};
const first=run();await run();assert.equal(requests,1);
close();open();resolve(response);await first;
assert.equal(field('compare-results').children.length,0);
const second=run();resolve(response);await second;
assert.equal(field('compare-results').children.length,2);
assert.equal(field('compare-results').children[0].children[2].textContent,'<img src=x>');
assert.equal(field('compare-status').textContent,'Přijaté odpovědi · 1/2');
close();assert.equal(field('chat-input').value,'Draft');
assert.equal(field('compare-results').children.length,0);

// Exercise every combination of six measured states for six models across four tasks.
const profiles=[
 {paused:true},{n:0},{n:5,ms:100,ok:1},{n:5,ms:19000,ok:1},
 {n:6,ms:4000,ok:0.1},{n:1,ms:1000,ok:0}
];
const priorities={code:[3,1,0,5,2,4],analysis:[1,0,3,5,2,4],short:[0,2,1,4,3,5],text:[4,0,2,1,3,5]};
let checks=0;
for(let n=0;n<6**6;n++){
 const stats={},votes={};
 let bits=n;
 for(let i=0;i<6;i++){
  stats[models[i]]=profiles[bits%6];bits=Math.floor(bits/6);
  votes[models[i]]=(n+i*3)%11-5;
 }
 for(const [task,priority] of Object.entries(priorities)){
  const expected=priority.map((i,position)=>{
   const m=models[i],s=stats[m];
   const cost=position*9+(s.n?Math.min(1,s.n/3)*((1-s.ok)*65+Math.min(s.ms,30000)/1000*(task==='short'?2:0.65)):0);
   return {m,cost:cost-6*Math.max(-3,Math.min(votes[m],3))};
  }).filter(x=>!stats[x.m].paused).sort((a,b)=>a.cost-b.cost);
  const got=ctx.rankModels(task,stats,false,{[task]:votes}).order;
  assert.equal(got.length,Math.min(3,expected.length));
  for(let i=0;i<got.length;i++)assert.equal(got[i],expected[i].m);
  checks++;
 }
}
assert.equal(checks,186624);
console.log('Rated routing cases:',checks);
const storage=new Map();
env.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
env.confirm=()=>true;
const rated={data:{task:'short',answers:[{model:models[0],text:'one',ms:200,state:'ok'},{model:models[2],text:'two',ms:300,state:'ok'}]}};
for(let i=0;i<21;i++){
 open();const pending=run();resolve(rated);await pending;
 const vote=field('compare-vote').children[2];
 vote.onclick();vote.onclick();close();
 assert.equal(env.ratingScores('owner').short[models[2]],Math.min(20,i+1));
}
assert.equal(env.ratingScores('other').short,undefined);
assert.equal([...storage.values()][0].includes('Draft'),false);
const scores=env.ratingScores('owner');
assert.equal(ctx.rankModels('short',{},false,scores).order[0],models[2]);
assert.equal(ctx.rankModels('short',{[models[2]]:{paused:true}},false,scores).order.includes(models[2]),false);
assert.equal(ctx.rankModels('context',{},false,scores).order[0],models[0]);
assert.equal(ctx.rankModels('analysis',{},false,scores).order[0],models[1]);
assert.equal(ctx.rankModels('short',{},false,{short:{[models[2]]:'50',bad:5}}).order[0],models[0]);
open();field('compare-reset').onclick();assert.equal(storage.size,0);close();
