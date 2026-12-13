import assert from 'node:assert/strict';
import {Script} from 'node:vm';

// Run the actual browser handlers with a deterministic microphone and clock.
export async function voiceScenarios(html,scenario){
 const section=(a,b)=>html.slice(html.indexOf(a),html.indexOf(b,html.indexOf(a)));
 const program=new Script(section('let voiceLoop=', 'function speakText(')+
   section('const SpeechRecognition =','// ODESLÁNÍ Z HLASOVÉHO REŽIMU'));
 const cases=['stop','hidden','uncheck','logout','account','conversation','offline',
  'not-allowed','service-not-allowed','language-not-supported','audio-capture','network','no-speech','end',
  'double','interim','empty','indexed','too long','busy','editing','malformed'];
 for(const language of ['cs','en'])for(let silenceRetries=0;silenceRetries<=8;silenceRetries++){
  for(let networkRetries=0;networkRetries<=2;networkRetries++)for(const action of cases){
   await scenario('microphone',[language,silenceRetries,networkRetries,action],()=>{
    const fields={},mics=[],sent=[];
    let clock=null;
    const field=id=>fields[id]??={classList:{add(){},remove(){},contains:()=>true},
     addEventListener(key,fn){this[key]=fn}};
    const document={hidden:false,addEventListener(key,fn){this[key]=fn}};
    class Mic{start(){mics.push(this);this.onstart()}abort(){this.aborted=true;this.onend()}}
    const env={window:{SpeechRecognition:Mic},document,navigator:{onLine:true},$:field,
     currentUserId:'owner',currentConversationId:'thread',lang:{value:language},
     voiceRules:{silenceRetries,networkRetries,resumeMs:450},
     isListening:false,recognition:null,isSending:false,editBusy:false,
     naturalInput:(text,voice)=>sent.push([text,voice]),
     clearTimeout:id=>{if(id===clock)clock=null},setTimeout:(fn,delay)=>clock={fn,delay}};
    program.runInNewContext(env);
    field('voice-handsfree').checked=true;
    field('chat-input').value='draft';
    field('voice-input').value='typed';
    field('voice-start').click();
    const word=language==='cs'?'Čau':'Hello';
    const result={results:[[{transcript:' '+word+' '}]]};
    const retry=(error,delay)=>{
     const previous=mics.at(-1),n=mics.length;
     previous.onerror({error});
     assert.equal(clock?.delay,delay);
     assert.equal(previous.aborted,true);
     const fired=clock.fn;clock=null;fired();
     assert.equal(mics.length,n+1);
     previous.onresult(result);previous.onend();
     assert.equal(sent.length,0);
    };
    for(let i=0;i<silenceRetries;i++)retry('no-speech',450);
    for(let i=1;i<=networkRetries;i++)retry('network',1500*i);
    const mic=mics.at(-1);
    assert.equal(mic.lang,language==='cs'?'cs-CZ':'en-GB');
    let accepted=false;
    switch(action){
     case 'stop':field('voice-stop').click();break;
     case 'hidden':document.hidden=true;document.visibilitychange();break;
     case 'uncheck':field('voice-handsfree').checked=false;field('voice-handsfree').onchange();break;
     case 'logout':env.currentUserId=null;break;
     case 'account':env.currentUserId='other';break;
     case 'conversation':env.currentConversationId='other';break;
     case 'offline':env.navigator.onLine=false;break;
     case 'end':mic.onend();break;
     case 'double':mic.onresult(result);accepted=true;break;
     case 'interim':mic.onresult({results:[Object.assign([{transcript:'interim'}],{isFinal:false})]});accepted=true;break;
     case 'empty':mic.onresult({results:[[{transcript:'  '}]]});accepted=true;break;
     case 'indexed':mic.onresult({resultIndex:1,results:[[{transcript:'stale'}],...result.results]});accepted=true;break;
     case 'too long':mic.onresult({results:[[{transcript:'x'.repeat(8001)}]]});break;
     case 'busy':env.isSending=true;break;
     case 'editing':env.editBusy=true;break;
     case 'malformed':mic.onresult({results:[[{transcript:123}]]});accepted=true;break;
     default:mic.onerror({error:action});
    }
    mic.onresult(result);mic.onresult(result);mic.onend();
    assert.deepEqual(sent,accepted?[[word,true]]:[]);
    assert.equal(field('chat-input').value,'draft');
    assert.equal(field('voice-input').value,'typed');
    assert.equal(env.recognition,null);
    if(!['busy','editing'].includes(action))assert.equal(Boolean(clock),accepted);
    assert.equal(mics.length,1+silenceRetries+networkRetries);
   });
  }
 }
}
