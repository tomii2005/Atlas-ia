(()=> {
'use strict';
const orb=document.getElementById('voice-orb');
if(!orb||document.getElementById('living-avatar'))return;
const host=document.createElement('div');host.id='living-avatar';host.style.cssText='position:relative;width:min(72vw,330px,38vh);height:auto;aspect-ratio:4/5;flex:none;background:transparent;border-radius:0;overflow:hidden';
const canvas=document.createElement('canvas');canvas.width=320;canvas.height=400;canvas.style.cssText='width:100%;height:100%;display:block';host.append(canvas);
const ctx=canvas.getContext('2d');if(!ctx||typeof Path2D!=='function')return;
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
  let open=.26,round=0,ms=60;
  if(/[bmp]/.test(c)){open=0;ms=86}
  else if(/[aá]/.test(c)){open=1;ms=103}
  else if(/[eéě]/.test(c)){open=.68;round=-.14;ms=94}
  else if(/[iíyý]/.test(c)){open=.38;round=-.23;ms=90}
  else if(/[oó]/.test(c)){open=.85;round=.68;ms=108}
  else if(/[uúůw]/.test(c)){open=.49;round=1;ms=100}
  else if(/[fvsz]/.test(c)){open=.14;ms=71}
  else if(/[šžčř]/.test(c)){round=.35;ms=76}
  else if(/[.!?…]/.test(c)){open=0;ms=235}
  else if(/[,;:–—]/.test(c)){open=0;ms=145}
  else if(/\s/.test(c)){open=0;ms=42}
  if(/[áéíóúůý]/.test(c))ms*=1.53;
  cues.push({time,open,round});
  time+=ms/rate;
 }
 cues.push({time,open:0,round:0});
 return cues;
}
function articulation(t){
 if(!speech||speech.paused||reduced.matches)return [0,0];
 const {cues,index,at}=speech;
 const elapsed=cues[index].time+Math.max(0,t-at);
 let i=index;
 while(i+1<cues.length&&cues[i+1].time<=elapsed)i++;
 const a=cues[i],b=cues[i+1];
 if(!b)return [0,0];
 const blend=Math.min(62,(b.time-a.time)*(a.open===0 ? .42 : .7));
 const f=Math.max(0,1-(b.time-elapsed)/blend),k=f*f*(3-2*f);
 return [a.open+(b.open-a.open)*k,a.round+(b.round-a.round)*k];
}
window.ElioAvatar={
 start(text,rate){
  speech={cues:speechTrack(String(text),rate||1),index:0,at:performance.now()};
  wake();
 },
 boundary(index){
  if(!speech||!Number.isInteger(index)||index<speech.index||index>=speech.cues.length-1)return;
  speech.index=index;speech.at=performance.now();
 },
 pause(){if(speech)speech.paused=performance.now()||.001},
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
  return {dx,u,seam,depth:Math.max(0,1-dx*dx/155000)};
 });
 return (amount,round)=>{
  const angle=.13*amount,sin=Math.sin(angle),cos=Math.cos(angle);
  const hinge=700;
  for(let x=0;x<width;x++){
   const {dx,u,seam,depth}=edges[x];
   const lip=Math.max(0,1-u*u);
   const shape=lip**(1.12+round*.55+2.7*Math.max(0,round)**2);
   const upper=seam-11*amount*shape;
   const lower=seam+amount*(53*shape+7*lip);
   const gap=lower-upper;
   const chin=1130;
   // Orthographic projection around the ear-to-ear axis, with soft cheeks.
   const jawShift=depth*((chin-hinge)*(cos-1)+325*sin);
   const stretch=1+round*.72*lip;
   const pivot=top/scale;
   for(let y=top;y<height;y++){
    const py=(y+.5)/scale;
    const dest=((y-top)*width+x)*4;
    if(py>=upper&&py<lower){
     // Curved dental arch and a dim tongue inside the mouth.
     const v=(py-upper)/gap;
     const tooth=Math.max(0,Math.min(1,(10-12*u*u-(py-upper))*.55))*Math.min(1,gap/22);
     const tongue=Math.max(0,1-18*(v-.86)**2-2*u*u);
     pixels[dest]=2+62*tooth+8*tongue;
     pixels[dest+1]=6+140*tooth+27*tongue;
     pixels[dest+2]=18+196*tooth+52*tongue;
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
function talkingPortrait([amount,round]){
 if(jawDisabled||(!amount&&!round))return portrait;
 try{
  jaw??=createJaw(portrait);
  return jaw(amount,round);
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
function draw(t){frame=0;if(document.hidden||host.hidden||!(host.offsetWidth&&host.offsetHeight))return;if(t-last<33){frame=requestAnimationFrame(draw);return}last=t;
const listening=orb.classList.contains('active'), talking=!!speech&&!speech.paused;const thinking=!!document.querySelector('.elio-thinking');const color=listening?'#48dfcf':thinking&&!talking?'#a78bfa':'#38baff';
ctx.clearRect(0,0,320,400);
if(portrait.complete&&portrait.naturalWidth){
 const w=portrait.naturalWidth,h=portrait.naturalHeight,scale=Math.min(320/w,400/h),dw=w*scale,dh=h*scale;
 const motion=!reduced.matches;
 const phase=t/1000;
 const sway=motion?Math.sin(phase*.72)*.7:0;
 const nod=motion?(talking?Math.sin(phase*3.1)*.65:listening?Math.sin(phase*1.1)*.35:0):0;
 const breath=motion?1.008+Math.sin(phase*1.25)*.004:1;
 ctx.save();ctx.translate(160+sway,200+nod);ctx.rotate(motion?Math.sin(phase*.58)*.003:0);ctx.scale(breath,breath);
 const shape=articulation(t);
 ctx.drawImage(talkingPortrait(shape),-dw/2,-dh/2,dw,dh);
 const kind=talking?'speak':listening?'listen':thinking?'think':null;
 if(motion&&kind)circuits(kind,phase,shape[0]);
 ctx.restore();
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
new MutationObserver(wake).observe(document.getElementById('view-voice'),{attributes:true,attributeFilter:['class']});document.addEventListener('visibilitychange',wake);toggle.addEventListener('click',wake);wake();
})();