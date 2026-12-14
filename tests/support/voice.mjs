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

export async function playbackScenarios(html,scenario){
 const code=new Script(html.slice(html.indexOf('function speakText('),html.indexOf('function updateVoiceButtons(')));
 const shapes=['Věta končí. Další začíná! ','Text bez interpunkce ','🎙','a','\nDlouhý odstavec\n','Příliš žluťoučký kůň… '];
 const events=['complete','double end','late error','stop','switch user','hidden','replace','error','throw','manual'];
 for(const language of ['cs','en'])for(const length of [239,240,241,242,479,480,481,719,720,1500]){
  for(const [index,unit] of shapes.entries())for(const event of events){
   await scenario('playback',[language,length,index,event],()=>{
    const input=Array.from(unit.repeat(length)).slice(0,length).join('').trim();
    const spoken=[];
    let resumed=0,stopped=0;
    const voice={lang:language==='cs'?'cs-CZ':'en-GB',voiceURI:'local'};
    const synth={cancel(){},getVoices:()=>[voice],speak(item){
     if(event==='throw')throw Error('Unavailable');
     spoken.push(item);
    }};
    const env={currentConversationId:'thread',clearPlayback(){},setTimeout(){},clearTimeout(){},window:{speechSynthesis:synth},SpeechSynthesisUtterance:class{constructor(text){this.text=text}},
     currentUserId:'first',voiceEpoch:0,document:{hidden:false},recognition:null,voiceEnabled:true,voiceRate:1.1,
     voiceSpeaking:false,lang:{value:language},voiceLoop:event!=='manual',resumeVoice(){resumed++},
     stopVoiceLoop(){env.voiceEpoch++;env.voiceLoop=false;env.voiceSpeaking=false;stopped++},
     $:id=>({style:{},value:id==='voice-volume'?0.8:id==='voice-pitch'?1.1:''})};
    code.runInNewContext(env);
    env.speakText(input);
    if(event==='throw'){assert.equal(stopped,1);assert.equal(spoken.length,0);return}
    assert.equal(spoken.length,1);
    const first=spoken[0];
    assert.equal(first.lang,voice.lang);
    assert.equal(first.voice,voice);
    if(event==='replace'){
     env.speakText('New');first.onend();first.onerror();
     assert.equal(spoken.length,2);assert.equal(spoken[1].text,'New');
     assert.equal(resumed,0);spoken[1].onend();assert.equal(resumed,1);return;
    }
    if(['stop','switch user','hidden','error'].includes(event)){
     if(event==='stop')env.stopVoiceLoop();
     if(event==='switch user')env.currentUserId='second';
     if(event==='hidden')env.document.hidden=true;
     if(event==='error')first.onerror();
     first.onend();first.onerror();
     assert.equal(spoken.length,1);assert.equal(resumed,0);assert.equal(stopped,1);return;
    }
    for(let i=0;i<spoken.length;i++){
     const item=spoken[i];
     assert.ok(i<100&&item.text.length>0&&item.text.length<=240);
     assert.equal(item.text.isWellFormed(),true);
     assert.equal(item.rate,1.1);assert.equal(item.pitch,1.1);assert.equal(item.volume,0.8);
     assert.equal(resumed,0);assert.equal(env.voiceSpeaking,true);
     item.onend();
     if(event==='double end')item.onend();
     if(event==='late error')item.onerror();
    }
    assert.equal(spoken.map(s=>s.text).join(''),input);
    assert.equal(env.voiceSpeaking,false);
    assert.equal(stopped,0);
    assert.equal(resumed,event==='manual'?0:1);
   });
  }
 }
}
