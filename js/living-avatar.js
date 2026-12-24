(()=> {
'use strict';
const orb=document.getElementById('voice-orb');
if(!orb||document.getElementById('living-avatar'))return;
const host=document.createElement('div');host.id='living-avatar';host.style.cssText='position:relative;width:min(72vw,330px,38vh);height:auto;aspect-ratio:4/5;min-height:0;max-width:100%;flex:0 1 auto;background:transparent;border-radius:0;overflow:hidden';
const canvas=document.createElement('canvas');canvas.width=320;canvas.height=400;canvas.style.cssText='width:100%;height:100%;object-fit:contain;display:block';host.append(canvas);
const screen=canvas.getContext('2d');let ctx=screen;if(!ctx||typeof Path2D!=='function')return;
orb.before(host);
const toggle=document.createElement('button');toggle.type='button';toggle.className='secondary';toggle.style.cssText='width:auto;align-self:center';document.getElementById('voice-status').before(toggle);
let mode='face';try{mode=localStorage.getItem('elio-avatar')||'face'}catch{}
function apply(){host.hidden=mode==='orb';host.style.display=host.hidden?'none':'';orb.style.display=host.hidden?'':'none';toggle.textContent=mode==='orb'?'Digitální tvář / Digital face':'Koule / Orb'}
toggle.onclick=()=>{mode=mode==='orb'?'face':'orb';try{localStorage.setItem('elio-avatar',mode)}catch{}apply()};apply();
let speech=null,frame=0,last=0;
// Timings are local to the current utterance. Word events correct the estimate
// on voices that provide them, and punctuation leaves a gap for breathing.
function speechTrack(text,rate){
 const cues=[];
 let time=0;
 for(let i=0;i<text.length;i++){
  const c=text[i].toLowerCase();
  let open=.26,round=0,ms=60,teeth=0;
  if(/[bmp]/.test(c)){open=0;ms=86}
  else if(/[aá]/.test(c)){open=1;ms=103}
  else if(/[eéě]/.test(c)){open=.68;round=-.14;ms=94}
  else if(/[iíyý]/.test(c)){open=.38;round=-.23;ms=90}
  else if(/[oó]/.test(c)){open=.85;round=.68;ms=108}
  else if(/[uúůw]/.test(c)){open=.49;round=1;ms=100}
  else if(/[fv]/.test(c)){open=.16;teeth=1;ms=77}
  else if(/[szc]/.test(c)){open=.19;round=-.14;teeth=.58;ms=74}
  else if(c==='h'&&/[cC]/.test(text[i-1])){open=.36;ms=53}
  else if(/[šžčř]/.test(c)){round=.35;ms=76}
  else if(/[.!?…]/.test(c)){open=0;ms=235}
  else if(/[,;:–—]/.test(c)){open=0;ms=145}
  else if(/\s/.test(c)){open=0;ms=42}
  if(/[áéíóúůý]/.test(c))ms*=1.53;
  cues.push({time,open,round,teeth});
  time+=ms/rate;
 }
 cues.push({time,open:0,round:0,teeth:0});
 return cues;
}
function articulation(t){
 if(!speech||speech.paused||reduced.matches)return [0,0];
 const {cues,index,at}=speech;
 const elapsed=voiceTime(t);
 let i=index;
 while(i+1<cues.length&&cues[i+1].time<=elapsed)i++;
 const a=cues[i],b=cues[i+1];
 if(!b)return [0,0];
 const blend=Math.min(62,(b.time-a.time)*(a.open===0 ? .42 : .7));
 const f=Math.max(0,1-(b.time-elapsed)/blend),k=f*f*(3-2*f);
 // Lip rounding starts before the jaw reaches the next vowel.
 const lead=b.round>a.round?ease(1-(b.time-elapsed)/Math.min(96,b.time-a.time)):k;
 return [a.open+(b.open-a.open)*k,a.round+(b.round-a.round)*lead,a.teeth+(b.teeth-a.teeth)*k];
}
// Keep positions in UTF-16, matching SpeechSynthesisEvent.charIndex.
function voiceTime(t){
 return speech.cues[speech.index].time+Math.max(0,t-speech.at)*speech.pace;
}
function expressionCue(text){
 const line=String(text).trim().toLowerCase();
 if(/(?:mrzí mě|je mi líto|to mě mrzí|chápu,? že|to musí být těžké|to je mi líto|to je smutné|upřímnou soustrast|drž se(?=[!., ]|$)|to mě moc mrzí|chápu, jak|i.m sorry|sorry to hear|that sounds hard)/.test(line))return 'care';
 if(/(?:nejsem si jist|možná|těžko říct|nejspíš|nejsem si úplně jist|tím si nejsem jist|perhaps|maybe|i.m not sure)/.test(line))return 'doubt';
 if(/^(?:ty jo[!,]|no teda[!,]|tak to jsem nečekal|páni|vážně\?|opravdu\?|wow|really\?|to je překvapení)/.test(line))return 'surprise';
 if(/(?:nepovedlo|nezdařilo|nemám radost|nepodařilo|není to (?:super|skvěl)|špatnou zprávu|bohužel|nevyšlo)/.test(line))return '';
 if(/^(?:ahoj|čau|děkuji|díky|výborně|skvělé|paráda|hurá|super(?=[ !,.]|$)|gratuluju|gratuluji|hello|hi\b|thanks|great job)|(?:mám (?:velkou )?radost|to je (?:super(?=[ !,.]|$)|skvěl[áéý]|paráda)|to se (?:ti |nám )?povedlo|podařilo se nám|well done)/.test(line))return 'smile';
 return '';
}
// Only inspect the current request and, for a short follow-up, the already
// scoped previous request. Keep no conversation state on the avatar.
function replyTone(message,previous=''){
 const clean=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
 let line=clean(message);
 if(/^(?:ano|jo|prosim|a co ted|co mam delat|pokracuj|rekni mi vic|yes|please|go on|what now)[.!?… ]*$/.test(line))line=clean(previous);
 if(/^(?:preloz|napis|vysvetli|translate|write|explain)\b/.test(line))return '';
 if(/\b(?:je mi smutno|jsem smutn[ay]|mam strach|bojim se|je mi hrozne|jsem zoufal[ay]|umrel[ao]? mi|zemrel[ao]? mi|pris(?:el|la) jsem o|i feel (?:sad|awful)|i'm scared|i lost my)\b/.test(line))return 'care';
 if(/[?？]|\b(?:nepovedlo|nepodarilo|nemam|nevyhral[ai]?|bohuzel|nevyslo|nebyl[ao]?|not|didn't)\b/.test(line))return '';
 return /\b(?:mam (?:velkou )?radost|jsem stastn[ay]|vyhral[ai]? jsem|povedlo se mi|podarilo se mi|i won|i am happy|i'm happy)\b/.test(line)?'smile':'';
}
function phrases(text,cues,tone,opening){
 const parts=[];
 let from=0;
 for(const match of text.matchAll(/[.!?…？]+(?:[”"»)]*)(?=\s|$)|$/gu)){
  const end=match.index+match[0].length;
  const line=text.slice(from,end).trim();
  if(line){
   let cue=expressionCue(line),gain=1;
   const first=opening&&!parts.length;
   // A polite greeting should not produce a grin after bad news.
   if(tone==='care'&&(cue==='smile'||cue==='surprise'||(!cue&&first))){
    cue='care';gain=first ? .78 : .48;
   }else if(first&&tone==='smile'&&!cue&&/^(?:rozumím|to zní dobře|jasně|i see|sounds good)[.!…]*$/iu.test(line)){
    cue='smile';gain=.58;
   }
   parts.push({start:cues[from].time,end:cues[match.index].time,
    cue,gain,question:/[?？]/.test(match[0])});
  }
  from=end;
 }
 return parts;
}
function phraseAt(t){
 const time=voiceTime(t);
 // Lead a phrase by a few frames so the gaze settles before the first sound.
 let part=speech.parts[0];
 for(const next of speech.parts){
  if(next.start>time+70)break;
  part=next;
 }
 if(!part)return {cue:'',strength:0,question:0,beat:0};
 const age=Math.max(0,time-part.start);
 return {cue:part.cue,strength:part.gain*(1-.42*ease((age-900)/1150)),
  question:part.question?ease(1-(part.end-time)/830):0,
  beat:ease((age-55)/120)*(1-ease((age-175)/240))};
}
window.ElioAvatar={
 replyTone,
 start(text,rate,tone='',opening=true){
  pose.smile=pose.care=pose.doubt=pose.surprise=0;
  const line=String(text),cues=speechTrack(line,rate||1);
  speech={parts:phrases(line,cues,tone,opening),cues,index:0,at:performance.now(),pace:1};
  wake();
 },
 boundary(index){
  if(!speech||speech.paused||!Number.isInteger(index)||index<=speech.index||index>=speech.cues.length-1)return;
  const now=performance.now(),actual=now-speech.at;
  const expected=speech.cues[index].time-speech.cues[speech.index].time;
  // Ease toward the observed word duration. Ignore very short or stalled events.
  if(actual>=110&&actual<=2000&&expected>=110){
   const ratio=Math.max(.68,Math.min(1.48,expected/actual));
   speech.pace+=.4*(ratio-speech.pace);
  }
  speech.index=index;speech.at=now;
 },
 pause(){if(speech&&!speech.paused)speech.paused=performance.now()||.001},
 resume(){if(speech?.paused){speech.at+=performance.now()-speech.paused;speech.paused=0}},
 stop(){speech=null}
};

// Project a hinged jaw and two independently shaped lip edges. Measurements
// are in the original portrait's 1086 x 1448 coordinates. Sample the texture
// once, then redraw only the lower face, without touching the source image.
function createJaw(image){
 const width=360,height=480,scale=width/1086,top=288;
 const surface=document.createElement('canvas');
 surface.width=width;surface.height=height;
 const paint=surface.getContext('2d');
 paint.drawImage(image,0,0,width,height);
 const source=paint.getImageData(0,0,width,height).data;
 const patch=paint.createImageData(width,height-top),pixels=patch.data;
 const edges=Array.from({length:width},(_,x)=>{
  const dx=(x+.5)/scale-545;
  const u=Math.min(1,Math.abs(dx)/147);
  const seam=980+7*Math.exp(-dx*dx/1350)+14*Math.pow(u,9);
  // Carry the corners into the cheeks, tapering outside the lip seam.
  const cheek=ease(Math.abs(dx)/152)*(1-ease((Math.abs(dx)-145)/107));
  return {dx,u,seam,cheek,depth:Math.max(0,1-dx*dx/155000)};
 });
 return (amount,round,teeth,smile)=>{
  const angle=.13*amount,sin=Math.sin(angle),cos=Math.cos(angle);
  const hinge=700;
  for(let x=0;x<width;x++){
   const {dx,u,seam,cheek,depth}=edges[x];
   const lip=Math.max(0,1-u*u);
   const shape=lip**(1.12+round*.55+2.7*Math.max(0,round)**2);
   const corner=smile*(46+dx*.016)*cheek+amount*(1-round)*u*u*lip*(9+dx*.022);
   const upper=seam-amount*(14*shape+5*lip)-corner;
   const lower=seam+amount*(42*shape+12*lip)-corner;
   const gap=lower-upper;
   const chin=1130;
   // Orthographic projection around the ear-to-ear axis, with soft cheeks.
   const jawShift=depth*((chin-hinge)*(cos-1)+325*sin);
   const stretch=1+round*.72*lip-.1*Math.max(0,smile)*cheek;
   const pivot=top/scale;
   for(let y=top;y<height;y++){
    const py=(y+.5)/scale;
    const dest=((y-top)*width+x)*4;
    if(py>=upper&&py<lower){
     // Curved dental arch and a dim tongue inside the mouth.
     const v=(py-upper)/gap;
     const arch=10+teeth*6-11*u*u+2*Math.cos(dx*.15);
     const tooth=ease((arch-(py-upper)+3)/6)*ease(gap/(22-15*teeth))*(1-.55*round);
     const tongue=Math.max(0,1-15*(v-.78)**2-2*u*u);
     const light=ease(gap/16)*(.5+.5*lip);
     pixels[dest]=2+light*(83*tooth+8*tongue);
     pixels[dest+1]=6+light*(165*tooth+29*tongue);
     pixels[dest+2]=18+light*(203*tooth+52*tongue);
     pixels[dest+3]=255;
     continue;
    }
    const sy=py<upper?pivot+(py-pivot)*(seam-pivot)/(upper-pivot):
     py<chin+jawShift?seam+(py-lower)*(chin-seam)/(chin+jawShift-lower):
     chin+(py-chin-jawShift)*(1448-chin)/(1448-chin-jawShift);
    const weight=Math.max(0,1-Math.abs(sy-seam)/94);
    const sx=545+dx*(1+(stretch-1)*weight*weight);
    const fx=Math.max(0,Math.min(width-1.001,sx*scale-.5));
    const fy=Math.max(0,Math.min(height-1.001,sy*scale-.5));
    const ix=fx|0,iy=fy|0,ax=fx-ix,ay=fy-iy;
    const a=(iy*width+ix)*4,b=a+width*4;
    for(let k=0;k<4;k++){
     pixels[dest+k]=(1-ay)*(source[a+k]*(1-ax)+source[a+4+k]*ax)+
      ay*(source[b+k]*(1-ax)+source[b+4+k]*ax);
    }
   }
  }
  paint.putImageData(patch,0,top);
  return surface;
 };
}
let jaw=null,jawDisabled=false;
function talkingPortrait([amount,round,teeth=0],smile=0){
 if(jawDisabled||(!amount&&!round&&!smile))return portrait;
 try{
  jaw??=createJaw(portrait);
  return jaw(amount,round,teeth,smile);
 }catch{
  jawDisabled=true;
  return portrait;
 }
}
const portrait=new Image();
portrait.src='/Atlas-ia/elio-avatar.PNG?v=d6fb0a36';
portrait.onload=()=>wake();
const outline=new Path2D('M160 22 C87 22 48 69 47 145 L52 212 Q58 258 91 302 L135 350 Q160 369 185 350 L229 302 Q262 258 268 212 L273 145 C272 69 233 22 160 22 Z');
const traces=[];let seed=21;function rnd(){seed=(seed*16807)%2147483647;return seed/2147483647}
for(let i=0;i<1100;i++){const x=40+rnd()*240,y=20+rnd()*345,d=rnd()>.5?1:-1;traces.push([x,y,x+d*(5+rnd()*25),y+5+rnd()*20,rnd()])}
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
// Portrait landmarks, measured from the centre of the 320 × 400 canvas.
const routes={
 listen:[[[125,-36],[119,-4],[101,-20],[95,-62],[80,-79],[37,-79],[24,-92]],
         [[119,12],[103,-4],[88,-4],[76,8],[54,8],[40,-6]]],
 think:[[[99,-92],[80,-92],[64,-107],[33,-107],[24,-107]],
        [[0,-191],[0,-151],[17,-142],[31,-126],[35,-106],[31,-88],[15,-76],[0,-70]],
        [[73,-65],[55,-65],[40,-80],[25,-80],[14,-91]]],
 speak:[[[52,65],[52,37],[68,21],[68,9],[84,9],[98,-5]],
        [[12,-67],[12,-80],[27,-95],[64,-95],[80,-111],[80,-141]]]
};
function circuits(kind,time,opening){
 const color={listen:'#36ffd3',think:'#c28aff',speak:'#43dcff'}[kind];
 ctx.save();
 ctx.globalCompositeOperation='screen';
 ctx.lineCap=ctx.lineJoin='round';
 ctx.strokeStyle=ctx.shadowColor=color;
 ctx.fillStyle='#edffff';
 for(const side of [-1,1]){
  ctx.save();ctx.scale(side,1);
  routes[kind].forEach((points,i)=>{
   const phase=(time*(kind==='think'?.84:.68)+i*.37)%1;
   const fade=Math.sin(Math.PI*phase);
   const pos=phase*(points.length-1),k=Math.floor(pos),f=pos-k;
   const [x,y]=points[k],[u,v]=points[k+1];
   const px=x+(u-x)*f,py=y+(v-y)*f;
   ctx.shadowBlur=0;ctx.globalAlpha=.32;ctx.lineWidth=1;
   ctx.beginPath();ctx.moveTo(...points[0]);
   for(const p of points.slice(1))ctx.lineTo(...p);
   ctx.stroke();
   ctx.globalAlpha=fade;ctx.shadowBlur=8;ctx.lineWidth=2;
   ctx.beginPath();ctx.moveTo(...points[Math.max(0,k-1)]);
   ctx.lineTo(x,y);ctx.lineTo(px,py);ctx.stroke();
   ctx.beginPath();ctx.arc(px,py,2.1,0,Math.PI*2);ctx.fill();
  });
  if(kind==='listen'){
   ctx.globalAlpha=.65*(1-time%1);ctx.lineWidth=1.6;
   ctx.beginPath();ctx.arc(103,-13,23+23*(1-time%1),-.87,.87);ctx.stroke();
  }
  ctx.restore();
 }
 if(kind!=='listen'){
  ctx.shadowBlur=10;ctx.lineWidth=1.6;
  ctx.globalAlpha=kind==='think'?.75:.35+opening*.55;
  ctx.beginPath();
  const a=kind==='think'?time*2.7:0;
  ctx.arc(0,-107,27+opening*6,a,a+(kind==='think'?4.7:2*Math.PI));ctx.stroke();
 }
 ctx.restore();
}
// Both eyes share a fixation. The lids close quickly and reopen more slowly.
// Small gaze shifts lead a change in attention, then settle back on the listener.
const ease=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)};
let focus=null,focusedAt=0,blinkAt=0,lookAt=0,lookX=0,lookY=0,lastPose=0;
const pose={x:0,y:0,brow:0,inner:0,squint:0,nod:0,smile:0,doubt:0,surprise:0,care:0,tilt:0};
function lipExpression(p){
 // Blend the outgoing pose into the next sentence, even on a closed consonant.
 return p.smile-.70*p.care-.16*p.doubt;
}
function expression(t,kind,opening){
 const dt=Math.min(80,Math.max(0,t-lastPose));
 if(!lastPose||t-lastPose>800){blinkAt=t+1200+rnd()*2200;lookAt=t}
 lastPose=t;
 const thinking=kind==='think',listening=kind==='listen',speaking=kind==='speak';
 if(focus!==kind){
  focus=kind;focusedAt=t;
  lookX=lookY=0;
  lookAt=t+(thinking?160:540);
 }
 if(t>=lookAt){
  // Briefly look away, then recover eye contact. No camera or face tracking.
  if(lookX||lookY){
   lookX=lookY=0;
   lookAt=t+(thinking?480:1550)+rnd()*1200;
  }else{
   const side=rnd()<.5?-1:1;
   lookX=side*(thinking?9+rnd()*3:listening?1.5:3.5);
   lookY=thinking?-5:(rnd()-.5)*3;
   lookAt=t+(thinking?650:150)+rnd()*200;
  }
 }
 if(t>blinkAt+220)blinkAt=t+(listening?3200:2200)+rnd()*3300;
 const age=t-blinkAt;
 pose.blink=ease(age/68)*(1-ease((age-84)/136));
 const follow=(key,target,ms)=>{pose[key]+=(target-pose[key])*(1-Math.exp(-dt/ms))};
 follow('x',lookX,40);follow('y',lookY,52);
 const phrase=speaking?phraseAt(t):null;
 const asking=phrase?.question||0;
 const beat=phrase?.beat||0;
 for(const key of ['smile','doubt','surprise','care'])
  follow(key,phrase?.cue===key?phrase.strength:0,key==='surprise'?85:115);
 const ack=listening?ease((t-focusedAt-350)/190)*(1-ease((t-focusedAt-540)/300)):0;
 follow('brow',listening?8:thinking?-3:asking*10+opening*2+beat*4,120);
 follow('inner',thinking?-7:listening?3:asking*4+pose.care*46+pose.smile*32,155);
 follow('squint',thinking?.19:listening?0:.05*opening+.25*pose.smile+.12*pose.care,105);
 follow('nod',listening?.5+ack*3:opening*.55+beat*1.65+pose.care*1.2-asking,95);
 follow('tilt',pose.doubt*.079-pose.care*.052+(listening?.012:0),195);
 return pose;
}

// Original portrait coordinates. Project the iris on a curved eyeball, then
// occlude it with two independent lids. Keep the brow and temple texture.
function createEyes(image){
 const surface=document.createElement('canvas');
 surface.width=543;surface.height=724;
 const paint=surface.getContext('2d');
 paint.drawImage(image,0,0,543,724);
 const source=paint.getImageData(0,0,543,724).data;
 const w=143,h=128,top=230;
 const patch=paint.createImageData(w,h),pixels=patch.data;
 const eyes=[-1,1].map(side=>{
  const cx=545+side*170,left=(cx-143)/2;
  const columns=Array.from({length:w},(_,x)=>{
   const dx=(left+x)*2+1-cx,u=dx*side/81;
   const arch=Math.max(0,1-u*u),falloff=1-ease((Math.abs(dx)-44)/99);
   const upper=603+42*u*u-6*u,lower=648-10*u*u-5*u;
   return {dx,u,arch,falloff,upper,lower};
  });
  return {side,left,columns};
 });
 // Reuse the eye layer during fixation instead of resampling every frame.
 let previous='';
 return p=>{
  const key=[p.x,p.y,p.brow,p.inner,p.doubt*11,p.surprise*12,p.smile*16,p.squint*40,p.blink*40].map(n=>Math.round(n*4)).join(',');
  if(key===previous)return surface;
  previous=key;
  for(const {side,left,columns} of eyes){
   const closed=Math.min(1,p.blink+(1-p.blink)*(p.squint+(side<0 ? .29*p.doubt : 0)));
   for(let x=0;x<w;x++){
    const {dx,u,arch,falloff,upper,lower}=columns[x];
    const lift=(p.surprise*32+p.doubt*side*27+p.brow*(1+side*.09)+p.inner*ease(.55-u)*(1-ease((-u-1.1)/.6)))*falloff;
    const aperture=Math.max(0,lower-upper);
    // Open the upper lid for surprise, lift the lower lid in a smile.
    const extra=p.surprise*14*arch*(1-closed);
    const lowerShare=.19+.42*p.smile;
    const lid=upper+closed*(1-lowerShare)*aperture-extra,base=lower-closed*lowerShare*aperture;
    for(let y=0;y<h;y++){
     const py=(y+top)*2+1;
     let sx=left+x,sy=top+y,shade=1;
     const brow=ease((py-460)/83)*(1-ease((py-562)/42));
     sy+=lift*brow*.5;
     if(arch>0&&aperture>0){
      if(py>=lid&&py<=base){
       const radius=Math.sqrt(Math.max(0,1-(dx*dx+(py-625)**2)/6400));
       if(extra>0)sy+=.5*extra*(base-py)/Math.max(1,base-lid);
       const rim=ease(Math.min(py-lid,base-py)/9);
       sx-=.5*p.x*radius*rim;sy-=.5*p.y*radius*rim;
       shade=1-.32*ease(1-(py-lid)/7);
      }else if(py<lid&&py>574){
       sy-=.5*(lid-upper)*ease((py-574)/(lid-574));
       shade=1-.62*closed*ease(1-(lid-py)/6);
      }else if(py>base&&py<688){
       sy+=.5*(lower-base)*ease((688-py)/(688-base));
      }
     }
     const ix=sx|0,iy=sy|0,ax=sx-ix,ay=sy-iy;
     const a=(iy*543+ix)*4,b=a+543*4,d=(y*w+x)*4;
     for(let k=0;k<4;k++){
      pixels[d+k]=(k===3?1:shade)*((1-ay)*(source[a+k]*(1-ax)+source[a+4+k]*ax)+
       ay*(source[b+k]*(1-ax)+source[b+4+k]*ax));
     }
    }
   }
   paint.putImageData(patch,left,top);
  }
  return surface;
 };
}
let eyes=null,eyesDisabled=false;
function drawEyes(p,dw,dh){
 if(eyesDisabled)return;
 try{
  eyes??=createEyes(portrait);
  const surface=eyes(p);
  ctx.drawImage(surface,116,230,313,128,dw*(116/543-.5),dh*(230/724-.5),dw*313/543,dh*128/724);
 }catch{eyesDisabled=true}
}

function faceDepth(x,y){
 const u=Math.abs(x);
 const bump=(a,b,w,h)=>Math.exp(-(((u-a)/w)**2+((y-b)/h)**2));
 const radius=(x/132)**2+((y+26)/190)**2;
 const skull=93*Math.sqrt(Math.max(.04,1-radius));
 const chin=54*bump(0,121,68,58);
 return skull+chin+17*bump(0,68,65,41)+13*bump(57,9,38,34)
  +32*bump(0,26,17,18)+17*bump(0,0,13,39)
  -12*bump(46,-26,29,17)+8*bump(46,-52,38,15);
}
// Closed cross sections in portrait coordinates. Each row gives the image
// height, half-width, front plane and occipital contour. The lower rings
// converge towards the chin instead of mirroring the face on the back.
const sections=[
 [2,0,-12,-12],[9,39,30,-55],[25,71,59,-89],[52,96,79,-117],
 [90,113,91,-135],[130,119,99,-142],[160,116,100,-139],
 [185,114,97,-139],[215,114,99,-133],[245,108,104,-123],
 [275,102,104,-108],[298,92,102,-91],[322,81,103,-69],
 [344,69,101,-45],[366,56,98,-16],[380,42,94,8],
 [389,29,89,27],[395,15,80,46],[397,0,65,65]
];
// Monotone cubic contours keep the occiput and underside tangent at each ring.
function sectionValue(i,k,t){
 const slope=j=>(sections[j][k]-sections[j-1][k])/(sections[j][0]-sections[j-1][0]);
 const tangent=j=>{
  if(j===0)return slope(1);
  if(j===sections.length-1)return slope(j);
  const a=slope(j),b=slope(j+1);
  return a*b<=0?0:2*a*b/(a+b);
 };
 const a=sections[i-1],b=sections[i],span=b[0]-a[0];
 return a[k]+(b[k]-a[k])*ease(t)+span*t*(1-t)*((1-t)*tangent(i-1)-t*tangent(i));
}
function skullPoint(angle,v){
 let i=1;
 while(i<sections.length-1&&v>sections[i][0])i++;
 const a=sections[i-1],b=sections[i],t=(v-a[0])/(b[0]-a[0]);
 const radius=sectionValue(i,1,t),front=sectionValue(i,2,t),back=sectionValue(i,3,t);
 const ca=Math.cos(angle),sa=Math.sin(angle),x=sa*radius,y=v-200;
 const side=Math.abs(angle);
 const ear=ease((32-Math.hypot((side-1.6)*119,(y+8)*.8))/13);
 const slope=.5*(front-back);
 let z=back+slope*(1+ca);
 if(ca>0){
  const detail=faceDepth(x,y)-faceDepth(0,y);
  const nose=24*Math.exp(-((y-26)**2)/324)+12*Math.exp(-(y*y)/1340);
  const lips=11*Math.exp(-((y-70)**2)/410)+9*Math.exp(-((y-108)**2)/550);
  z+=ease(radius/65)*ease(ca/.86)*(nose+lips+detail*.69+18*(1-ca));
 }
 // Compress the beard tip vertically, retaining the original texture.
 return {x:x+sa*ear*13,y:y-17*ease((v-312)/85),z,u:160+x,v,ear};
}

// Unwrapped copper paths, illuminated vias, acoustic rings and the rear core.
// Store a second channel for the buried luminous traces.
function circuitBoard(){
 const w=768,h=400,board=new Uint8ClampedArray(w*h),layer=new Uint8ClampedArray(w*h);
 let seed=365;
 const random=()=>((seed=seed*16807%2147483647)/2147483647);
 function dot(x,y,power,target){
  const k=y*w+(x+w)%w;
  target[k]=Math.max(target[k],power);
 }
 for(let n=0;n<640;n++){
  let x=Math.floor(random()*384),y=Math.floor(random()*350)+20;
  const target=n%3?board:layer,power=35+random()*190;
  for(let j=0;j<4;j++){
   const dx=j===1?1:j===3?-1:0,dy=j===3?0:1;
   const length=3+Math.floor(random()*22);
   for(let k=0;k<length&&y<399;k++,x+=dx,y+=dy){
    for(const sign of [-1,1]){
     dot(x*sign,y,power,target);
     dot(x*sign+1,y,power*.3,target);
    }
   }
  }
  for(const sign of [-1,1])for(let k=-2;k<=2;k++){
   dot(x*sign+k,y,245-65*Math.abs(k),target);
   dot(x*sign,y+k,245-65*Math.abs(k),target);
  }
 }
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=Math.min(x,w-x),k=y*w+x;
  const ear=Math.hypot(u-188,(y-192)*.82);
  const core=Math.hypot(u,(y-141)*.93);
  const r=Math.min(ear,core*.64);
  if(r<37){
   board[k]*=.18;
   layer[k]*=.25;
   for(const ring of (ear<core*.64?[7,15,19,29,34]:[23,29,34])){
    board[k]+=160*Math.exp(-((r-ring)**2)/.8)+25*Math.exp(-((r-ring)**2)/9);
   }
   if(ear<37)layer[k]+=250*Math.exp(-r*r/26);
   else if(core<32){
    const infinity=Math.abs(Math.hypot(u-11,y-141)-11);
    board[k]+=245*Math.exp(-infinity*infinity/2);
    layer[k]+=200*Math.exp(-infinity*infinity/20);
   }
  }
  if(u<5)layer[k]+=165/(1+u);
 }
 return {board,layer};
}

const turn={yaw:0,pitch:0,x:0,y:0,until:0,last:0};
function pointAt(event){
 if(reduced.matches||host.hidden)return;
 const box=host.getBoundingClientRect();
 if(!box.width||!box.height)return;
 turn.x=Math.max(-1,Math.min(1,2*(event.clientX-box.left)/box.width-1));
 turn.y=Math.max(-1,Math.min(1,2*(event.clientY-box.top)/box.height-1));
 turn.until=performance.now()+1550;
}
// Horizontal drags inspect the profile and rear. Keep vertical page scrolling.
let drag=null;
if(host.style)host.style.touchAction='pan-y pinch-zoom';
host.addEventListener('pointerdown',e=>{
 if(reduced.matches||host.hidden)return;
 pointAt(e);
 turn.inspect=null;
 drag={id:e.pointerId,x:e.clientX,angle:turn.yaw};
 host.setPointerCapture?.(e.pointerId);
});
host.addEventListener('pointermove',e=>{
 if(reduced.matches)return;
 if(drag&&drag.id===e.pointerId){
  pointAt(e);
  const distance=(e.clientX-drag.x)/Math.max(1,host.getBoundingClientRect().width);
  turn.inspect=Math.max(-Math.PI,Math.min(Math.PI,drag.angle+distance*7.2));
  turn.until=performance.now()+2400;
 }else if(e.pointerType==='mouse'&&turn.inspect==null)pointAt(e);
});
for(const event of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(event,e=>{
 if(drag&&drag.id===e.pointerId){drag=null;turn.until=performance.now()+1900}
});
function headAngles(t,face,kind){
 const dt=t-turn.last;
 turn.last=t;
 if(dt>600){turn.yaw=turn.pitch=0}
 const touch=drag?1:ease((turn.until-t)/850);
 if(!touch)turn.inspect=null;
 const drift=(kind==='listen'?.23:kind==='speak'?.46:1);
 const yaw=face.x*.006+drift*(Math.sin(t*.00124)*.049+Math.sin(t*.00065)*.025);
 const pitch=(kind==='listen'?.027:kind==='think'?-.03:0)+face.nod*.018+Math.sin(t*.0017)*.016;
 const k=1-Math.exp(-Math.min(dt,80)/210);
 turn.yaw+=((1-touch)*yaw+touch*(turn.inspect??turn.x*.225)-turn.yaw)*k;
 turn.pitch+=((1-touch)*pitch+touch*turn.y*.115-turn.pitch)*k;
 turn.roll=(face.tilt||0)*(1-touch);
 return turn;
}

// Small software mesh, no GPU context or network dependency. Project the
// animated texture and circuitry together. Reuse vertex and depth buffers.
function reliefRenderer(){
 const texture=document.createElement('canvas');
 const width=texture.width=320,height=texture.height=400;
 const paint=texture.getContext('2d',{willReadFrequently:true});
 if(!paint?.getImageData||!paint.clearRect||!screen.putImageData)return null;
 const output=screen.createImageData(width,height),dst=output.data;
 const depth=new Float32Array(width*height);
 const cols=81,rows=65,vertices=[];
 const {board,layer}=circuitBoard();
 for(let row=0;row<rows;row++)for(let col=0;col<cols;col++){
  const angle=(col/(cols-1)-.5)*Math.PI*2;
  // Extra rings at the two poles prevent a pointed silhouette.
  const v=2+395*(1-Math.cos(Math.PI*row/(rows-1)))/2;
  const p=skullPoint(angle,v);
  const l=skullPoint(angle-.01,v),r=skullPoint(angle+.01,v);
  const top=skullPoint(angle,Math.max(2,v-2)),bottom=skullPoint(angle,Math.min(397,v+2));
  const ax=r.x-l.x,az=r.z-l.z,bx=bottom.x-top.x,by=bottom.y-top.y,bz=bottom.z-top.z;
  const nx=-az*by,ny=az*bx-ax*bz,nz=ax*by,n=Math.hypot(nx,ny,nz)||1;
  vertices.push({...p,nx:nx/n,ny:ny/n,nz:nz/n,
   trace:768*col/(cols-1),mix:ease((Math.abs(angle)-.91)/.57),
   jaw:ease((p.y-53)/70)*ease(Math.cos(angle))*ease((397-v)/40),px:0,py:0,pz:0,light:1,rim:0});
 }
 const waves=new Float32Array(512);
 let thinking=false;
 let src;
 function triangle(a,b,c){
  const bx=b.px-a.px,by=b.py-a.py,cx=c.px-a.px,cy=c.py-a.py;
  const det=bx*cy-cx*by;
  if(det<.001)return;
  const left=Math.max(0,Math.floor(Math.min(a.px,b.px,c.px)));
  const right=Math.min(width,Math.ceil(Math.max(a.px,b.px,c.px)));
  const top=Math.max(0,Math.floor(Math.min(a.py,b.py,c.py)));
  const bottom=Math.min(height,Math.ceil(Math.max(a.py,b.py,c.py)));
  for(let y=top;y<bottom;y++){
   const dy=y+.5-a.py;
   for(let x=left;x<right;x++){
    const dx=x+.5-a.px;
    const j=(dx*cy-dy*cx)/det,k=(dy*bx-dx*by)/det,i=1-j-k;
    if(i< -1e-6||j< -1e-6||k< -1e-6)continue;
    const z=i*a.pz+j*b.pz+k*c.pz,p=y*width+x;
    if(z<depth[p])continue;
    const u=Math.min(width-1.001,Math.max(0,i*a.u+j*b.u+k*c.u-.5));
    const v=Math.min(height-1.001,Math.max(0,i*a.v+j*b.v+k*c.v-.5));
    const ix=u|0,iy=v|0,fx=u-ix,fy=v-iy;
    const q=(iy*width+ix)*4,r=q+width*4;
    const tl=(1-fx)*(1-fy),tr=fx*(1-fy),bl=(1-fx)*fy,br=fx*fy;
    const alpha=tl*src[q+3]+tr*src[q+7]+bl*src[r+3]+br*src[r+7];
    const mix=i*a.mix+j*b.mix+k*c.mix;
    const mask=mix+(1-mix)*(1-alpha/255);
    depth[p]=z;
    const light=i*a.light+j*b.light+k*c.light,rim=i*a.rim+j*b.rim+k*c.rim;
    const trace=i*a.trace+j*b.trace+k*c.trace;
    const line=board[iy*768+(trace%768|0)]||0;
    const shift=i*a.shift+j*b.shift+k*c.shift;
    const deep=layer[iy*768+((trace+shift+768)%768|0)]||0;
    const pulse=waves[(iy*4.482+Math.abs(trace-384)*3.096)&511];
    const glow=deep*(.24+pulse*pulse*(thinking?1.12:.59));
    const energy=line+glow;
    const inner=thinking&&v>30&&v<144?glow*.46*ease((144-v)/38)*ease((v-30)/30):0;
    for(let d=0;d<3;d++){
     const face=tl*src[q+d]+tr*src[q+4+d]+bl*src[r+d]+br*src[r+4+d];
     const shell=d===0?3+energy*.14+(thinking?glow*.52:0):
      d===1?15+energy*.65:39+energy*1.12;
     dst[p*4+d]=((face+inner*(d===2?1:d===1?.37:.64))*(1-mask)+shell*mask)*light+rim*(d===2?98:d===1?61:8);
    }
    dst[p*4+3]=255;
   }
  }
 }
 function render({yaw,pitch,roll=0},opening,time=0,kind=null){
  thinking=kind==='think';
  for(let i=0;i<512;i++)waves[i]=.5+.5*Math.sin(time*3.4+i*Math.PI/256);
  src=paint.getImageData(0,0,width,height).data;
  const cr=Math.cos(roll),sr=Math.sin(roll);
  const s=Math.sin(yaw),c=Math.cos(yaw),sn=Math.sin(pitch),cs=Math.cos(pitch);
  for(const a of vertices){
   const z=a.z-a.jaw*opening*5;
   const rz=c*z-s*a.x;
   a.pz=cs*rz-sn*a.y;
   const scale=(1-.057*s*s)/(1-a.pz/5600);
   const rx=c*a.x+s*z,ry=cs*a.y+sn*rz;
   a.px=160+(cr*rx-sr*ry)*scale;
   a.py=200+(sr*rx+cr*ry)*scale;
   const nx=c*a.nx+s*a.nz,ny=cs*a.ny+sn*(c*a.nz-s*a.nx);
   const nz=cs*(c*a.nz-s*a.nx)-sn*a.ny;
   a.shift=nx*5;
   a.light=.81+.24*nz-.24*nx-.13*ny;
   a.rim=(1-Math.max(0,nz))**3;
  }
  dst.fill(0);depth.fill(-Infinity);
  for(let y=0;y<rows-1;y++)for(let x=0;x<cols-1;x++){
   const n=y*cols+x;
   triangle(vertices[n],vertices[n+1],vertices[n+cols]);
   triangle(vertices[n+1],vertices[n+cols+1],vertices[n+cols]);
  }
  screen.putImageData(output,0,0);
 }
 return {paint,texture,render};
}
let relief,slowFrames=0;

function draw(t){frame=0;ctx=screen;if(document.hidden||host.hidden||!(host.offsetWidth&&host.offsetHeight))return;if(t-last<33){frame=requestAnimationFrame(draw);return}last=t;
const listening=orb.classList.contains('active'), talking=!!speech&&!speech.paused;const thinking=!!document.querySelector('.elio-thinking');const color=listening?'#48dfcf':thinking&&!talking?'#a78bfa':'#38baff';
ctx.clearRect(0,0,320,400);
if(portrait.complete&&portrait.naturalWidth){
 const w=portrait.naturalWidth,h=portrait.naturalHeight,scale=Math.min(320/w,400/h),dw=w*scale,dh=h*scale;
 const motion=!reduced.matches;
 const phase=t/1000;
 const sway=motion?Math.sin(phase*.72)*.7:0;
 const kind=talking?'speak':listening?'listen':thinking?'think':null;
 const shape=articulation(t);
 const face=motion&&!speech?.paused?expression(t,kind,shape[0]):null;
 const spatial=motion&&portrait.naturalWidth===1086&&portrait.naturalHeight===1448;
 if(spatial&&relief===undefined){
  try{relief=reliefRenderer()}catch{relief=null}
 }
 if(spatial&&relief){ctx=relief.paint;ctx.clearRect(0,0,320,400)}
 const breath=motion?1.008+Math.sin(phase*1.25)*.004:1;
 ctx.save();ctx.translate(160+sway,200+(face?.nod||0));ctx.rotate(motion?Math.sin(phase*.58)*.003:0);ctx.scale(breath,breath);
 ctx.drawImage(portrait,-dw/2,-dh/2,dw,dh);
 if(face)drawEyes(face,dw,dh);
 const lower=talkingPortrait(shape,talking&&face?lipExpression(face):0);
 if(lower!==portrait)ctx.drawImage(lower,0,288,360,192,-dw/2,dh*.1,dw,dh*.4);
 if(motion&&kind)circuits(kind,phase,shape[0]);
 ctx.restore();
 if(spatial&&relief){
  ctx=screen;
  try{
   const started=performance.now();
   relief.render(face?headAngles(t,face,kind):turn,shape[0],phase,kind);
   // Leave time for speech and controls on slower phones.
   slowFrames=performance.now()-started>25?slowFrames+1:Math.max(0,slowFrames-1);
   if(slowFrames>=8)relief=null;
  }
  catch{screen.drawImage(relief.texture,0,0);relief=null}
 }
 // Subtle status aura, never paint over the portrait.
 const hue=talking?'56,186,255':listening?'72,223,207':thinking?'167,139,250':'56,186,255';
 const rhythm=!motion?0:talking?Math.sin(phase*4.2)*.04+Math.sin(phase*2.1)*.025:Math.sin(phase*1.6)*.035;
 const strength=(talking ? .26 : listening ? .23 : thinking ? .24 : .08)+rhythm;
 const radius=talking?14:listening?12:thinking?17:8;
 host.style.filter='drop-shadow(0 0 '+radius+'px rgba('+hue+','+Math.max(0,strength).toFixed(3)+'))';
 host.style.boxShadow='0 12px 30px -20px rgba('+hue+','+Math.max(0,strength*1.8).toFixed(3)+')';
 frame=requestAnimationFrame(draw);return;
}
ctx.save();ctx.clip(outline);ctx.fillStyle='#030a15';ctx.fillRect(0,0,320,400);
for(const [x,y,a,b,p] of traces){ctx.strokeStyle=color;ctx.globalAlpha=.12+p*.42;ctx.lineWidth=p>.85?1.5:.65;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(a,y);ctx.lineTo(a,b);ctx.stroke();if(p>.65){ctx.fillStyle=color;ctx.fillRect(a-1,b-1,2,2)}}ctx.restore();
ctx.strokeStyle=color;ctx.lineWidth=1.5;ctx.stroke(outline);
ctx.save();ctx.clip(outline);ctx.globalAlpha=.5;
for(let side of [-1,1]){for(let j=0;j<12;j++){const x=160+side*(18+j*6),y=35+j*4;line([[x,y],[x,y+40],[x+side*15,y+55],[x+side*15,115]],.8);line([[160+side*35,180+j*4],[160+side*(65+j*3),200+j*4],[160+side*(65+j*3),245+j*3]],.8)}}
ctx.restore();
function line(points,w=2){ctx.beginPath();points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.lineWidth=w;ctx.stroke()}
ctx.strokeStyle=color;ctx.fillStyle=color;ctx.globalAlpha=.9;
const blink=!reduced.matches&&t%4800>4660;
for(const x of [105,215]){ctx.fillStyle='#03101e';ctx.beginPath();ctx.ellipse(x,151,28,blink?2:11,0,0,Math.PI*2);ctx.fill();ctx.stroke();if(!blink){ctx.fillStyle='#a5edff';ctx.beginPath();ctx.ellipse(x,151,12,4,0,0,Math.PI*2);ctx.fill()}}
line([[72,130],[98,119],[132,132]]);line([[188,132],[222,119],[248,130]]);line([[160,142],[145,218],[160,225],[175,218]]);
const [amount,round]=articulation(t),open=2+8*amount,width=33-14*round;
ctx.fillStyle='#020913';ctx.beginPath();ctx.ellipse(160,270,width,open,0,0,Math.PI*2);ctx.fill();ctx.stroke();
ctx.globalAlpha=reduced.matches ? .8 : .65+.25*Math.sin(t/900);ctx.strokeRect(145,65,30,30);ctx.strokeRect(151,71,18,18);ctx.globalAlpha=1;frame=requestAnimationFrame(draw)}
function wake(){if(!frame&&!document.hidden&&!host.hidden&&host.getClientRects().length)frame=requestAnimationFrame(draw)}
// The stage shrinks when status, replay or manual input takes space.
// Keep the full 320×400 canvas, including its touch target, inside it.
function fitPortrait(width,height,waveHeight){
 return Math.max(0,Math.floor(Math.min(width,(height-waveHeight)*.8)));
}
if(typeof ResizeObserver==='function'){
 const stage=host.parentElement,wave=stage.querySelector('.voice-wave');
 const resize=new ResizeObserver(([entry])=>{
  const {width,height}=entry.contentRect;
  const limit=fitPortrait(width,height,wave?.offsetHeight||0);
  host.style.maxWidth=limit+'px';
  if(limit)wake();
 });
 resize.observe(stage);
}
new MutationObserver(wake).observe(document.getElementById('view-voice'),{attributes:true,attributeFilter:['class']});document.addEventListener('visibilitychange',wake);toggle.addEventListener('click',wake);wake();
})();