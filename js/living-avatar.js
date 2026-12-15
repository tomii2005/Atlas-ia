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
window.ElioAvatar={start(text,rate){speech={text:String(text),rate:rate||1,at:performance.now(),index:0}},boundary(index){if(speech){speech.index=index||0;speech.at=performance.now()}},stop(){speech=null}};
const portrait=new Image();
portrait.src='/Atlas-ia/elio-avatar.PNG?v=d6fb0a36';
portrait.onload=()=>wake();
const outline=new Path2D('M160 22 C87 22 48 69 47 145 L52 212 Q58 258 91 302 L135 350 Q160 369 185 350 L229 302 Q262 258 268 212 L273 145 C272 69 233 22 160 22 Z');
const traces=[];let seed=21;function rnd(){seed=(seed*16807)%2147483647;return seed/2147483647}
for(let i=0;i<1100;i++){const x=40+rnd()*240,y=20+rnd()*345,d=rnd()>.5?1:-1;traces.push([x,y,x+d*(5+rnd()*25),y+5+rnd()*20,rnd()])}
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
function draw(t){frame=0;if(document.hidden||host.hidden||!(host.offsetWidth&&host.offsetHeight))return;if(t-last<33){frame=requestAnimationFrame(draw);return}last=t;
const listening=orb.classList.contains('active'), talking=!!speech;const thinking=/přemýš|thinking|zpracov|processing/i.test(document.getElementById('voice-status').textContent);const color=listening?'#48dfcf':thinking&&!talking?'#a78bfa':'#38baff';
ctx.clearRect(0,0,320,400);
if(portrait.complete&&portrait.naturalWidth){
 const w=portrait.naturalWidth,h=portrait.naturalHeight,scale=Math.min(320/w,400/h),dw=w*scale,dh=h*scale;
 const motion=!reduced.matches;
 const phase=t/1000;
 const sway=motion?Math.sin(phase*.72)*.7:0;
 const nod=motion?(talking?Math.sin(phase*3.1)*.65:listening?Math.sin(phase*1.1)*.35:0):0;
 const breath=motion?1.008+Math.sin(phase*1.25)*.004:1;
 ctx.save();ctx.translate(160+sway,200+nod);ctx.rotate(motion?Math.sin(phase*.58)*.003:0);ctx.scale(breath,breath);
 ctx.drawImage(portrait,-dw/2,-dh/2,dw,dh);ctx.restore();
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
let open=2,width=33;if(talking&&!reduced.matches){const i=Math.min(speech.text.length-1,speech.index+Math.max(0,Math.floor((t-speech.at)*speech.rate/85)));const c=speech.text[i]||' ';open=/[aáeéěoóuúů]/i.test(c)?9:/[iíyý]/i.test(c)?5:/[bmp\s]/i.test(c)?1:4;width=/[ouóúů]/i.test(c)?19:33}
ctx.fillStyle='#020913';ctx.beginPath();ctx.ellipse(160,270,width,open,0,0,Math.PI*2);ctx.fill();ctx.stroke();
ctx.globalAlpha=reduced.matches ? .8 : .65+.25*Math.sin(t/900);ctx.strokeRect(145,65,30,30);ctx.strokeRect(151,71,18,18);ctx.globalAlpha=1;frame=requestAnimationFrame(draw)}
function wake(){if(!frame&&!document.hidden&&!host.hidden&&host.getClientRects().length)frame=requestAnimationFrame(draw)}
new MutationObserver(wake).observe(document.getElementById('view-voice'),{attributes:true,attributeFilter:['class']});document.addEventListener('visibilitychange',wake);toggle.addEventListener('click',wake);wake();
})();