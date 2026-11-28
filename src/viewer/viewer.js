/* The map viewer, moved as it is from the selection prototype (artifact v45).
   It is plain DOM and canvas code that fills the shell rendered by src/app/page.tsx.
   Data comes from the prebuilt files in public/data and public/maps. */
const DAYN=['10/02 Tue','11/02 Wed','12/02 Thu','13/02 Fri','14/02 Sat'];
const DAYS=['10/02','11/02','12/02','13/02','14/02'];
const DAYW=['Tue','Wed','Thu','Fri','Sat'];
const NMAX=20;
const S={map:'AmbroseValley',days:[1,1,1,1,1],hum:[0,NMAX],bot:[0,NMAX],dur:[0,900],excl:new Set(),L:{h:1,b:1,kill:1,death:1,storm:1,loot:0,first_h:0,first_b:0,last_h:0,last_b:0,sh:0,sb:0},LH:{h:0,b:0,kill:0,death:0,storm:0,loot:0,first_h:0,first_b:0,last_h:0,last_b:0},view:'routes',heat:'traffic',hd:{death:1,storm:1},hj:null,lj:null,mh:null,sort:{k:'date',dir:1},hover:null,hl:null,calAnchor:null};
const M={}; let MAPS=[];
/* spawn points per map, from all 5 days; they do not follow the match filters */
let SP=null;
const $=s=>document.querySelector(s);
const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

/* ---------- formatting ---------- */
const mmss=t=>{t=Math.round(t);return`${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`};
const fmtLen=mmss;
const mm=mmss;
function durText(lo,hi){lo=lo??S.dur[0];hi=hi??S.dur[1];if(lo<=0&&hi>=900)return'Any';if(hi>=900)return`${mm(lo)}+`;return`${mm(lo)}–${mm(hi)}`}
function selDays(){return S.days.map((v,i)=>v?i:-1).filter(i=>i>=0)}
function contiguous(a){return a.length&&a[a.length-1]-a[0]===a.length-1}
function daysText(anyWord){const a=selDays();if(a.length===5)return anyWord||'All days';if(!a.length)return'No days';if(a.length===1)return DAYN[a[0]];if(contiguous(a))return`${DAYS[a[0]]} to ${DAYS[a[a.length-1]]}`;return a.map(i=>DAYS[i]).join(', ')}
function numText(r){const [lo,hi]=r;if(lo<=0&&hi>=NMAX)return'Any';if(lo===hi)return`${lo}`;if(hi>=NMAX)return`${lo}+`;return`${lo}–${hi}`}
const inR=(v,r)=>v>=r[0]&&(r[1]>=NMAX||v<=r[1]);

/* ---------- filtering ---------- */
function pass(m,skip){
  if(skip!=='days'&&!S.days[m.day])return false;
  if(skip!=='hum'&&!inR(m.h,S.hum))return false;
  if(skip!=='bot'&&!inR(m.b,S.bot))return false;
  if(skip!=='dur'&&(m.dur<S.dur[0]||(S.dur[1]<900&&m.dur>S.dur[1])))return false;
  return true}
function cnt(mapId,skip,pred){let n=0;for(const m of M[mapId].matches)if(pass(m,skip)&&(!pred||pred(m)))n++;return n}
function matching(){return M[S.map].matches.filter(m=>pass(m))}
const ticked=m=>!S.excl.has(m.id);
function filtersDefault(){return S.days.every(Boolean)&&S.hum[0]===0&&S.hum[1]===NMAX&&S.bot[0]===0&&S.bot[1]===NMAX&&S.dur[0]===0&&S.dur[1]===900}

/* ---------- state changes ---------- */
let rq=0;
function update(patch){Object.assign(S,patch||{});if(!rq)rq=requestAnimationFrame(()=>{rq=0;refresh()})}
let PK='';function syncPick(){const mp=M[S.map];const k=S.hl&&mp&&mp.paths?S.map+S.hl+':'+S.lj:'';if(k===PK)return;PK=k;S.pe=null;if(!k)return;
  const m=mp.matches.find(x=>x.id===S.hl);if(!m)return;const inS=(mk,j)=>mk===m.k&&(S.lj==null||j===S.lj);
  const c={h:0,b:0,kill:0,death:0,storm:0,loot:0,first_h:0,first_b:0,last_h:0,last_b:0};
  for(const p of mp.paths)if(inS(p.m,p.j)){const x=p.bot?'_b':'_h';p.bot?c.b++:c.h++;c['first'+x]++;if(!p.died)c['last'+x]++}
  for(const e of mp.ev)if(inS(e[0],e[7]))c[GK[e[2]]]++;
  S.pe={};for(const q in c)S.pe[q]=1}
const PON=k=>S.pe&&k in S.pe?!!S.pe[k]:!!LY()[k];
function refresh(){syncPick();VIEW.refresh();refreshPop();updateKey();draw()}
function resetFilters(){S.days=[1,1,1,1,1];S.hum=[0,NMAX];S.bot=[0,NMAX];S.dur=[0,900];S.excl=new Set();S.calAnchor=null;update()}
async function setMap(id){
  if(id===S.map)return;S.map=id;S.hl=null;S.lj=null;S.hover=null;S.mh=null;update();await loadMap(id);fit();draw()}

/* ---------- data ---------- */
async function loadMeta(){
  const meta=await (await fetch('/data/meta.json')).json();
  for(const mp of meta.maps){
    const matches=mp.matches.map((r,k)=>{const t=Date.parse(r[1])+8*3600e3;const d=new Date(t);
      return{k,id:r[0],day:d.getUTCDate()-10,hour:d.getUTCHours()+d.getUTCMinutes()/60,
        time:String(d.getUTCHours()).padStart(2,'0')+':'+String(d.getUTCMinutes()).padStart(2,'0'),
        ts:t,dur:r[2],h:r[3],b:r[4]}});
    M[mp.id]={id:mp.id,name:mp.name,scale:mp.scale||900,matches,paths:null,img:null};
    MAPS.push(mp.id)}
}
const loading={};
function loadMap(id){
  if(loading[id])return loading[id];
  const mp=M[id];
  const img=new Image();const imgP=new Promise(r=>{img.onload=r;img.onerror=r});img.src=`/maps/${id}.webp`;mp.img=img;
  if(id!=='GrandRift'){const hi=new Image();hi.onload=()=>{mp.img=hi;if(S.map===id)draw()};hi.src=`/maps/${id}_4k.webp`}
  showState('Loading paths');
  loading[id]=Promise.all([fetch(`/data/m_${id}.json`).then(r=>r.json()),imgP]).then(([js])=>{
    mp.paths=js.p.map(([m,bot,segs,died,ft,fu,fv,lt,lu,lv,j])=>{const p=new Path2D();for(const s of segs){p.moveTo(s[0],s[1]);for(let i=2;i<s.length;i+=2)p.lineTo(s[i],s[i+1])}
      return{m,bot,j,p,segs,died,f:[ft,fu,fv],l:[lt,lu,lv]}});
    mp.paths.sort((a,b)=>b.bot-a.bot);mp.ev=js.e;
    const byJ=new Map();for(const e of mp.ev){const k=e[0]*1000+e[7];if(!byJ.has(k))byJ.set(k,[]);byJ.get(k).push(e)}
    for(const p of mp.paths){const ev=(byJ.get(p.m*1000+p.j)||[]).slice().sort((a,b)=>a[1]-b[1]);
      const dv=p.died?ev.find(e=>e[2]===(p.died===2?2:1)):null;let e0=[p.l[0],p.l[1],p.l[2]];const lst=ev[ev.length-1];
      if(dv)e0=[Math.max(dv[1],p.l[0]),dv[5],dv[6]];else if(lst&&lst[1]>p.l[0])e0=[lst[1],lst[5],lst[6]];
      p.e=e0;p.dv=dv;p.gap=e0[0]-p.l[0]>10;
      const tail=ev.filter(e=>e[1]>p.l[0]&&(!dv||e[1]<=dv[1]));
      if(p.gap&&tail.length){const cp=new Path2D();cp.moveTo(p.l[1],p.l[2]);for(const e of tail)cp.lineTo(e[5],e[6]);p.cp=cp}}
    if(S.map===id)updateKey();
    if(S.map===id)showState(null);draw()}).catch(()=>{showState('Could not load this map. Reload the page to try again.')});
  return loading[id]}
function showState(t){const e=$('#mstate');e.hidden=!t;e.textContent=t||''}

/* ---------- map ---------- */
const cv=$('#map'),ctx=cv.getContext('2d');const V={k:.05,x:0,y:0,fk:.05};
function size(){const r=cv.getBoundingClientRect(),d=devicePixelRatio||1;const w=Math.round(r.width*d),h=Math.round(r.height*d);if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;return true}return false}
function fit(){const r=cv.getBoundingClientRect();const s=Math.min(r.width,r.height)*0.96;V.fk=V.k=s/10000;V.x=(r.width-10000*V.k)/2;V.y=(r.height-10000*V.k)/2}
function zoomAt(px,py,f){const k2=Math.min(V.fk*14,Math.max(V.fk*.7,V.k*f));V.x=px-(px-V.x)*(k2/V.k);V.y=py-(py-V.y)*(k2/V.k);V.k=k2;draw()}
let dq=0;function draw(){if(!dq)dq=requestAnimationFrame(()=>{dq=0;paint()})}
function paint(){
  size();const d=devicePixelRatio||1;
  ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#040608';ctx.fillRect(0,0,cv.width,cv.height);
  const mp=M[S.map];if(!mp||!mp.img||!mp.img.complete)return;
  ctx.setTransform(d*V.k,0,0,d*V.k,d*V.x,d*V.y);
  ctx.drawImage(mp.img,0,0,10000,10000);
  ctx.fillStyle=S.view==='heat'?'rgba(0,0,0,.4)':'rgba(0,0,0,.28)';ctx.fillRect(0,0,10000,10000);
  if(!mp.paths)return;
  if(S.view==='heat'){const H=heatData(mp);if(H.none)paintNone(H.none,d);if(H.max){ctx.imageSmoothingEnabled=true;ctx.globalAlpha=H.dim*HOP.v;ctx.drawImage(H.cv,0,0,10000,10000);ctx.globalAlpha=1}}
  const on=new Uint8Array(mp.matches.length);let n=0;
  for(const m of mp.matches)if(pass(m)&&ticked(m))on[m.k]=1;
  const vis=p=>p.bot?LY().b:LY().h;
  for(const p of mp.paths)if(on[p.m]&&vis(p))n++;
  const byId=id=>id?mp.matches.find(m=>m.id===id):null;
  const pm=byId(S.hl),pf=pm?{k:pm.k,j:S.lj}:null;
  const hm=S.hover?byId(S.hover):pm,hf=S.hover?(hm?{k:hm.k,j:S.hj}:null):pf;
  const inF=(f,p)=>f&&p.m===f.k&&(f.j==null||p.j===f.j);
  const isF=p=>inF(hf,p)||inF(pf,p);
  let a=Math.min(.85,Math.max(.035,1.7/Math.sqrt(Math.max(1,n))*Math.min(1,10000*V.k/800)));if(pf)a*=.3;else if(hf)a*=.8;
  ctx.lineJoin='round';ctx.lineCap='round';
  const lw=1.25/V.k;
  if(S.view==='routes')paintSpawns(mp);
  for(const p of mp.paths){if(!on[p.m]||!vis(p)||isF(p))continue;
    if(p.bot){ctx.setLineDash([4/V.k,3/V.k]);ctx.strokeStyle=`rgba(169,165,243,${a})`;ctx.lineWidth=lw}
    else{ctx.setLineDash([]);ctx.strokeStyle=`rgba(253,255,59,${a})`;ctx.lineWidth=lw*1.15}
    ctx.stroke(p.p);if(p.cp){ctx.setLineDash([.01,5/V.k]);ctx.lineWidth=lw*1.9;ctx.stroke(p.cp)}}
  for(const p of mp.paths){if(!inF(hf,p)||inF(pf,p)||!vis(p))continue;
    if(p.bot){ctx.setLineDash([4/V.k,3/V.k]);ctx.strokeStyle='rgba(169,165,243,.9)'}else{ctx.setLineDash([]);ctx.strokeStyle='rgba(253,255,59,.9)'}
    ctx.lineWidth=lw*1.7;ctx.stroke(p.p);if(p.cp){ctx.setLineDash([.01,5/V.k]);ctx.lineWidth=lw*2.2;ctx.stroke(p.cp)}}
  ctx.setLineDash([]);
  const top=paintMarks(mp,on,hf,pf,inF,d);
  ctx.setTransform(d*V.k,0,0,d*V.k,d*V.x,d*V.y);ctx.lineJoin='round';ctx.lineCap='round';
  if(pf){for(const p of mp.paths){if(!inF(pf,p)||(!PON(p.bot?'b':'h')&&S.view!=='heat'))continue;
    ctx.setLineDash([]);ctx.strokeStyle='rgba(0,0,0,.75)';ctx.lineWidth=5/V.k;ctx.stroke(p.p);
    if(p.bot){ctx.setLineDash([6/V.k,4/V.k]);ctx.strokeStyle='#a9a5f3'}else{ctx.setLineDash([]);ctx.strokeStyle='#fdff3b'}
    ctx.lineWidth=2.6/V.k;ctx.stroke(p.p);if(p.cp){ctx.setLineDash([.01,7/V.k]);ctx.lineWidth=3.4/V.k;ctx.stroke(p.cp)}}}
  ctx.setLineDash([]);
  if(top)top();renderCard(mp,hf)}

/* ---------- heat ---------- */
let HC={key:''};
/* teal (few) to green-yellow, yellow, orange, red (many) */
const RAMP=[[0,[20,170,165]],[.3,[120,195,90]],[.52,[240,205,45]],[.76,[245,135,40]],[1,[232,55,60]]];
function ramp(t){for(let i=1;i<RAMP.length;i++)if(t<=RAMP[i][0]){const [a,ca]=RAMP[i-1],[b,cb]=RAMP[i];const f=(t-a)/(b-a);return ca.map((v,j)=>Math.round(v+(cb[j]-v)*f))}return RAMP[RAMP.length-1][1]}
/* Heat = kernel density estimate. Every kill or death adds a Gaussian bump with peak 1; every human route adds a
   Gaussian ridge of height 1 along its line (each route counted once per cell before smoothing). So a value reads as
   "how many kills (or routes) are within about one bandwidth of this spot". */
/* one spread distance for all three heats, so the key can explain it once */
const HGRID=256,BW={traffic:15,kill:15,death:15};
function blur(a,G,sig){const r=Math.ceil(sig*3),k=new Float32Array(2*r+1);let sum=0;for(let i=-r;i<=r;i++){k[i+r]=Math.exp(-i*i/(2*sig*sig));sum+=k[i+r]}for(let i=0;i<k.length;i++)k[i]/=sum;
  const t=new Float32Array(G*G),o=new Float32Array(G*G);
  for(let y=0;y<G;y++)for(let x=0;x<G;x++){let v=0;for(let i=-r;i<=r;i++){const xx=x+i;if(xx>=0&&xx<G)v+=a[y*G+xx]*k[i+r]}t[y*G+x]=v}
  for(let y=0;y<G;y++)for(let x=0;x<G;x++){let v=0;for(let i=-r;i<=r;i++){const yy=y+i;if(yy>=0&&yy<G)v+=t[yy*G+x]*k[i+r]}o[y*G+x]=v}
  return o}
/* Ground no human route touched in this selection, out of the ground that any route (any match, bots too) ever
   reached on this map. "Reached by anyone" stands in for "walkable", since the data has no walkable mask. */
let NONE_CV=null,NONE_L=null,HATCH=null;
function noneMask(mp,c,disk,G,cs){
  if(!mp.reach||mp.reachD!==disk.length){const r=new Uint8Array(G*G),ctr=new Uint8Array(G*G);
    for(const p of mp.paths)for(const sg of p.segs)for(let i=0;i<sg.length;i+=2){const x0=sg[i]/cs,y0=sg[i+1]/cs,x1=i+2<sg.length?sg[i+2]/cs:x0,y1=i+2<sg.length?sg[i+3]/cs:y0;
      const steps=Math.max(1,Math.ceil(Math.max(Math.abs(x1-x0),Math.abs(y1-y0))*2));
      for(let k=0;k<=steps;k++){const x=Math.min(G-1,Math.max(0,Math.floor(x0+(x1-x0)*k/steps))),y=Math.min(G-1,Math.max(0,Math.floor(y0+(y1-y0)*k/steps)));const q=y*G+x;if(ctr[q])continue;ctr[q]=1;
        for(const [dx,dy] of disk){const xx=x+dx,yy=y+dy;if(xx>=0&&yy>=0&&xx<G&&yy<G)r[yy*G+xx]=1}}}
    mp.reach=r;mp.reachD=disk.length}
  const r=mp.reach,o=NONE_CV||(NONE_CV=document.createElement('canvas'));o.width=o.height=G;const x=o.getContext('2d'),im=x.createImageData(G,G);let any=0;
  for(let q=0;q<G*G;q++)if(r[q]&&!c[q]){im.data[q*4+3]=255;any=1}
  x.putImageData(im,0,0);return any?o:null}
function hatchTile(){if(HATCH)return HATCH;const c=document.createElement('canvas');c.width=c.height=8;const x=c.getContext('2d');
  x.fillStyle='rgba(0,0,0,.35)';x.fillRect(0,0,8,8);x.strokeStyle='rgba(235,238,245,.55)';x.lineWidth=1.4;x.beginPath();
  x.moveTo(-2,10);x.lineTo(10,-2);x.moveTo(-2,2);x.lineTo(2,-2);x.moveTo(6,10);x.lineTo(10,6);x.stroke();return HATCH=c}
function paintNone(m,d){const o=NONE_L||(NONE_L=document.createElement('canvas'));o.width=cv.width;o.height=cv.height;const x=o.getContext('2d');
  x.setTransform(d*V.k,0,0,d*V.k,d*V.x,d*V.y);x.imageSmoothingEnabled=true;x.drawImage(m,0,0,10000,10000);
  x.setTransform(1,0,0,1,0,0);x.globalCompositeOperation='source-in';x.fillStyle=x.createPattern(hatchTile(),'repeat');x.fillRect(0,0,o.width,o.height);x.globalCompositeOperation='source-over';
  ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=HOP.v;ctx.drawImage(o,0,0);ctx.restore()}
/* heat opacity: 100% the first time, then whatever the viewer last set (kept in this browser only) */
const HOP={v:1,min:.1};try{const s=parseFloat(localStorage.getItem('lilaHeatOpacity'));if(s>=HOP.min&&s<=1)HOP.v=s}catch(e){}
function setHop(v){HOP.v=Math.round(Math.min(1,Math.max(HOP.min,v))*20)/20;try{localStorage.setItem('lilaHeatOpacity',HOP.v)}catch(e){}paintHop();draw()}
function paintHop(){const s=$('#hop');if(!s)return;const p=(HOP.v-HOP.min)/(1-HOP.min)*100;s.querySelector('.of').style.width=p+'%';const h=s.querySelector('.oh');h.style.left=p+'%';h.setAttribute('aria-valuenow',Math.round(HOP.v*100));h.setAttribute('aria-valuetext',Math.round(HOP.v*100)+'%');$('#hopv').textContent=Math.round(HOP.v*100)+'%'}
function bindHop(){const s=$('#hop');if(!s)return;const h=s.querySelector('.oh');let on=false;
  const at=e=>{const r=s.getBoundingClientRect();return HOP.min+(1-HOP.min)*Math.min(1,Math.max(0,(e.clientX-r.left)/r.width))};
  s.addEventListener('pointerdown',e=>{on=true;s.setPointerCapture(e.pointerId);h.focus();setHop(at(e));e.preventDefault()});
  s.addEventListener('pointermove',e=>{if(on)setHop(at(e))});
  const end=()=>{on=false};s.addEventListener('pointerup',end);s.addEventListener('pointercancel',end);
  h.addEventListener('keydown',e=>{const d=e.key==='ArrowRight'||e.key==='ArrowUp'?1:e.key==='ArrowLeft'||e.key==='ArrowDown'?-1:0;if(!d)return;e.preventDefault();setHop(HOP.v+d*.05)});
  paintHop()}
/* Few events make a thin picture, so the heat fades below 50 routes or events instead of glowing at full strength. */
const HFULL=50;
function heatData(mp){const on=onMask(mp);let sig=S.map+S.heat+(S.heat==='death'?`${S.hd.death}${S.hd.storm}`:'');let h=0;for(let i=0;i<on.length;i++)if(on[i])h=(h*31+i)|0;sig+=h;
  if(HC.key===sig)return HC;
  const G=HGRID,cs=10000/G,cm=mp.scale/G,sc=BW[S.heat]/cm;
  const c=new Float32Array(G*G);let n=0,samples=0,none=null;const ci=v=>Math.min(G-1,Math.max(0,Math.floor(v/cs)));
  if(S.heat==='traffic'){const st=new Int32Array(G*G).fill(-1);let id=0;const R=Math.round(sc),disk=[];for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++)if(dx*dx+dy*dy<=R*R)disk.push([dx,dy]);
    const stamp=(x,y)=>{for(const [dx,dy] of disk){const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=G||yy>=G)continue;const q=yy*G+xx;if(st[q]!==id){st[q]=id;c[q]++}}};const seen=new Int32Array(G*G).fill(-1);
    for(const p of mp.paths){if(!on[p.m]||p.bot)continue;id++;n++;
      for(const sg of p.segs){samples+=sg.length/2;
        for(let i=0;i<sg.length;i+=2){const x0=sg[i]/cs,y0=sg[i+1]/cs,x1=i+2<sg.length?sg[i+2]/cs:x0,y1=i+2<sg.length?sg[i+3]/cs:y0;
          const steps=Math.max(1,Math.ceil(Math.max(Math.abs(x1-x0),Math.abs(y1-y0))*2));
          for(let k=0;k<=steps;k++){const x=Math.min(G-1,Math.max(0,Math.floor(x0+(x1-x0)*k/steps))),y=Math.min(G-1,Math.max(0,Math.floor(y0+(y1-y0)*k/steps)));const q=y*G+x;if(seen[q]!==id){seen[q]=id;stamp(x,y)}}}}}
    none=noneMask(mp,c,disk,G,cs)}
  else{const want=S.heat==='kill'?[1,0,0,0]:[0,S.hd.death,S.hd.storm,0];for(const e of mp.ev)if(on[e[0]]&&!e[4]&&want[e[2]]){c[ci(e[6])*G+ci(e[5])]++;n++}}
  const d=S.heat==='traffic'?blur(c,G,Math.max(1,sc*.35)):blur(c,G,sc);const f=S.heat==='traffic'?1:2*Math.PI*sc*sc;
  let max=0;for(let i=0;i<d.length;i++){d[i]*=f;if(d[i]>max)max=d[i]}
  const cv=HC.cv||document.createElement('canvas');cv.width=G;cv.height=G;const x=cv.getContext('2d');const im=x.createImageData(G,G);
  const floor=max*.015;
  /* low values stay clearly visible as teal; only the outer edge of each blob fades out */
  for(let i=0;i<d.length;i++){const v=d[i];if(v<=floor)continue;const t=Math.pow(v/max,.6);const [r,g,b]=ramp(t);
    const edge=Math.min(1,(v-floor)/(floor*3));
    im.data.set([r,g,b,Math.round(255*edge*(.5+.35*t))],i*4)}
  x.putImageData(im,0,0);
  HC={key:sig,cv,max,n,samples,bw:BW[S.heat],none,dim:Math.min(1,Math.max(.3,Math.sqrt(n/HFULL)))};updateHeatKey(mp);return HC}
const fmtH=v=>v>=10?String(Math.round(v)):v>=1?v.toFixed(1):v.toFixed(2);
function updateHeatKey(mp){if(!$('#hnums'))return;const H=HC,m=H.max;
  $('.hscale .bar').style.opacity=H.dim;$('#hnone').hidden=S.heat!=='traffic';
  /* colour position on the bar is (value / max)^0.6, so each number is placed where its colour is */
  const pos=v=>Math.pow(v/m,.6)*100,nice=x=>{const e=Math.pow(10,Math.floor(Math.log10(x))),f=x/e;return(f<1.5?1:f<3.5?2:f<7.5?5:10)*e};
  const lab=v=>v===0?'0':v>=10?String(Math.round(v)):String(+v.toPrecision(2));
  const tk=[0];if(m){for(const fr of [.1,.4]){const v=nice(m*fr);if(v<m&&pos(v)-pos(tk[tk.length-1])>=18&&100-pos(v)>=18)tk.push(v)}tk.push(m)}
  $('#hnums').innerHTML=tk.map((v,i)=>`<span${i&&i===tk.length-1?' class="end"':''} style="left:${m?pos(v):0}%">${lab(v)}</span>`).join('');
  const what={traffic:'Human routes',kill:'Human kills',death:'Human deaths'}[S.heat],one={traffic:'route',kill:'kill',death:'death'}[S.heat];
  const u=$('#hunit');u.textContent=`${what} within ${H.bw} m of a spot`;
  u.dataset.tip=`Each ${one} is spread over about ${H.bw} m, so ${one}s close together merge into one hot area. The number is how many ${one}s are within about ${H.bw} m of that spot.`;
  const nm=onMask(mp).reduce((a,v)=>a+v,0);
  $('#hdata').textContent=S.heat==='traffic'?`${nm} matches, ${H.n.toLocaleString('en-US')} routes, ${H.samples.toLocaleString('en-US')} positions`:`${nm} matches, ${H.n.toLocaleString('en-US')} ${S.heat==='kill'?'kills':'deaths'}`}

/* ---------- markers ---------- */
const GK=['kill','death','storm','loot'];
const LY=()=>S.view==='heat'?S.LH:S.L;
let HIT=[];
function paintMarks(mp,on,hf,pf,inF,d){
  HIT=[];if(!mp.paths)return;
  ctx.setTransform(d,0,0,d,0,0);
  const W=cv.width/d,H=cv.height/d,X=u=>V.x+u*V.k,Y=v=>V.y+v*V.k;
  const r=Math.min(8,Math.max(2.6,2.6*Math.sqrt(V.k/V.fk)));
  /* first and last seen are kept apart for humans (first, last) and bots (first_b, last_b), so each keeps its colour */
  const KS=['kill','death','storm','loot','first','last','first_b','last_b'];
  const K=()=>Object.fromEntries(KS.map(k=>[k,[]]));const L=K(),B=K();
  const inView=(x,y)=>x>-8&&y>-8&&x<W+8&&y<H+8;
  MK_DOTS=V.k/V.fk<1.3;LABS=[];const NOMERGE=V.k/V.fk>=4;const cell=MK_DOTS?7:Math.max(8,r*2.6),seen=Object.fromEntries(KS.map(k=>[k,new Map()]));
  /* merge a marker into the nearest group within one cell (searching the 9 grid buckets around it), so a tight
     cluster is not split in two just because it sits on a grid line. A group sits at the average of its markers. */
  const add=(k,x,y,h,bg,dk)=>{dk=dk||k;if(!inView(x,y))return;if(bg){B[dk].push([x,y]);return}
    const gx=Math.floor((x-V.x)/cell),gy=Math.floor((y-V.y)/cell),sk=seen[dk];let o=null,od=cell*cell;
    if(!NOMERGE)for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){const a=sk.get((gx+i)*100000+gy+j);if(a)for(const g of a){const dd=(g.x-x)**2+(g.y-y)**2;if(dd<=od){od=dd;o=g}}}
    if(o){o.n++;o.sx+=x;o.sy+=y;o.x=o.a[0]=o.sx/o.n;o.y=o.a[1]=o.sy/o.n;o.a[3]=o.n;o.a[2]=1+Math.min(.6,Math.log2(o.n)*.15);return}
    h.x=h.sx=x;h.y=h.sy=y;h.k=k;h.n=1;h.a=[x,y,1,1];const key=gx*100000+gy;if(!sk.has(key))sk.set(key,[]);sk.get(key).push(h);L[dk].push(h.a);HIT.push(h)};
  if(S.view==='routes')spawnLabels();
  const mine=(m,j)=>!pf||(m===pf.k&&(pf.j==null||j===pf.j));
  if(mp.ev)for(const e of mp.ev){if(!on[e[0]])continue;const k=GK[e[2]],bg=!mine(e[0],e[7]);if(bg||!pf?LY()[k]:PON(k))add(k,X(e[5]),Y(e[6]),{e},bg)}
  for(const p of mp.paths){if(!on[p.m])continue;const bg=!mine(p.m,p.j),sfx=p.bot?'_b':'',hb=p.bot?'_b':'_h';
    if(LY()['first'+hb]&&(bg||!pf))add('first',X(p.f[1]),Y(p.f[2]),{p},bg,'first'+sfx);
    if(LY()['last'+hb]&&!p.died&&(bg||!pf))add('last',X(p.e[1]),Y(p.e[2]),{p},bg,'last'+sfx);}
  const draw6=(G,al,big,c)=>{const f=big||1;
    fillMarks('loot',G.loot,r*.75*f,al,c);
    for(const k of ['first','first_b','last','last_b'])fillMarks(k,G[k],r*.85*f,al,c);
    fillMarks('kill',G.kill,r*f,al,c);fillMarks('death',G.death,r*f,al,c);fillMarks('storm',G.storm,r*1.1*f,al,c)};
  if(pf){const lay=LAYER||(LAYER=document.createElement('canvas'));lay.width=cv.width;lay.height=cv.height;const lc=lay.getContext('2d');
    lc.setTransform(d,0,0,d,0,0);draw6(B,1,1,lc);
    ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=.12;ctx.drawImage(lay,0,0);ctx.restore()}
  else draw6(L,1,1);
  return()=>{ctx.setTransform(d,0,0,d,0,0);MK_DOTS=false;if(pf)draw6(L,1,1.15);
  const ends=pf?[pf]:[];
  if(ends.length){const F={first:[],last:[],first_b:[],last_b:[],death:[],storm:[]};
    for(const p of mp.paths){if(!ends.some(f=>inF(f,p)))continue;if(S.view!=='heat'&&!PON(p.bot?'b':'h'))continue;const sfx=p.bot?'_b':'',hb=p.bot?'_b':'_h';
      const fx=X(p.f[1]),fy=Y(p.f[2]),lx=X(p.e[1]),ly=Y(p.e[2]);if(PON('first'+hb)){F['first'+sfx].push([fx,fy]);HIT.unshift({x:fx,y:fy,k:'first',p,n:1})}
      const ek=p.died===2?'storm':p.died?'death':'last';if(ek!=='last'||PON('last'+hb)){F[ek==='last'?'last'+sfx:ek].push([lx,ly]);HIT.unshift({x:lx,y:ly,k:ek==='last'?'last':'end',p,n:1})}}
    for(const k of ['first','first_b','last','last_b','death','storm'])fillMarks(k,F[k],r*1.3)}
  /* a spawn point under the mouse: a white ring around it */
  if(S.mh&&S.mh.k==='spawn'){const h=S.mh;ctx.beginPath();ctx.arc(h.x,h.y,h.rad+2,0,Math.PI*2);ctx.lineWidth=1.5;ctx.strokeStyle='rgba(255,255,255,.95)';ctx.stroke()}
  /* the marker under the mouse: a ring and a slightly bigger icon, drawn last */
  if(S.mh&&S.mh.k&&S.mh.k!=='route'&&S.mh.k!=='spawn'){const h=S.mh;const q=h.e?[h.e[5],h.e[6]]:h.k==='first'?[h.p.f[1],h.p.f[2]]:[h.p.e[1],h.p.e[2]];const x=X(q[0]),y=Y(q[1]);
    const k=h.k==='end'?(h.p.died===2?'storm':'death'):(h.k==='first'||h.k==='last')&&h.p.bot?h.k+'_b':h.k,sz=r*(k==='loot'?.75:1)*(h.k==='end'||(pf&&h.k!=='kill'&&h.k!=='loot')?1.3:1.08),rr=sz*1.62;
    fillMarks(k,[[x,y,1,1]],sz);ctx.beginPath();ctx.arc(x,y,rr,0,Math.PI*2);ctx.lineWidth=1.5;ctx.strokeStyle='rgba(255,255,255,.95)';ctx.stroke()}}}
let LAYER=null;
/* spawn points: a soft translucent area laid on the ground, under the routes. The radius is in world units
   (20 to 25, growing a little with the number of starts), so it scales with zoom like the map does. */
function spawnList(mp){const sp=SP&&SP[S.map];if(!sp||(!S.L.sh&&!S.L.sb))return[];
  const mx=Math.max(1,...sp.spawns.map(s=>s.starts)),u=10000/(mp.scale||900),out=[];
  /* humans first, bots on top: the brighter yellow would swamp a purple area drawn under it */
  for(const t of ['human','bot'])for(const s of sp.spawns){if(s.type!==t)continue;const k=t==='human'?'sh':'sb';if(!S.L[k])continue;
    out.push({s,k,u:s.px*10000/1024,v:s.py*10000/1024,wr:(20+5*Math.sqrt(s.starts/mx))*u})}
  return out}
const SPFILL={sh:'rgba(253,255,59,.2)',sb:'rgba(169,165,243,.3)'},SPEDGE={sh:'rgba(253,255,59,.85)',sb:'rgba(169,165,243,.95)'};
/* drawn in map units (the map transform is active) */
function paintSpawns(mp){const L=spawnList(mp);if(!L.length)return;
  for(const {k,u,v,wr} of L){ctx.beginPath();ctx.arc(u,v,wr,0,Math.PI*2);ctx.fillStyle=SPFILL[k];ctx.fill()}
  /* edges after all fills, so an edge is never hidden under the neighbouring area. Bot edges are dashed, like bot routes. */
  for(const {k,u,v,wr} of L){ctx.beginPath();ctx.arc(u,v,wr,0,Math.PI*2);ctx.setLineDash(k==='sb'?[5/V.k,3/V.k]:[]);
    ctx.lineWidth=2.6/V.k;ctx.strokeStyle='rgba(0,0,0,.35)';ctx.stroke();ctx.lineWidth=(k==='sb'?1.5:1.2)/V.k;ctx.strokeStyle=SPEDGE[k];ctx.stroke()}
  ctx.setLineDash([])}
/* hover targets and, when zoomed in, the small id label (H1, B1); called from paintMarks in screen units */
function spawnLabels(){const mp=M[S.map];const L=spawnList(mp);const named=V.k/V.fk>=2;
  for(const {s,k,u,v,wr} of L){const x=V.x+u*V.k,y=V.y+v*V.k,rad=wr*V.k;HIT.push({x,y,k:'spawn',s,n:1,rad});
    if(!named)continue;ctx.font='500 10px Barlow,sans-serif';ctx.textBaseline='middle';ctx.lineJoin='round';const w=ctx.measureText(s.id).width;
    for(const [tx,ty] of [[x-w/2,y-rad-7],[x-w/2,y+rad+7],[x+rad+4,y]]){const q=[tx-1,ty-6,w+2,12];if(LABS.some(b=>q[0]<b[0]+b[2]&&b[0]<q[0]+q[2]&&q[1]<b[1]+b[3]&&b[1]<q[1]+q[3]))continue;
      LABS.push(q);ctx.lineWidth=2.5;ctx.strokeStyle='rgba(0,0,0,.8)';ctx.fillStyle=LCOL[k];ctx.strokeText(s.id,tx,ty);ctx.fillText(s.id,tx,ty);break}}}
function fitSel(){const mp=M[S.map];if(!mp||!mp.paths||!S.hl)return;const m=mp.matches.find(x=>x.id===S.hl);if(!m)return;
  let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;const add=(u,v)=>{if(u<x0)x0=u;if(v<y0)y0=v;if(u>x1)x1=u;if(v>y1)y1=v};
  for(const p of mp.paths){if(p.m!==m.k||(S.lj!=null&&p.j!==S.lj))continue;for(const sg of p.segs)for(let i=0;i<sg.length;i+=2)add(sg[i],sg[i+1]);add(p.e[1],p.e[2])}
  if(x0>x1)return;const R=cv.getBoundingClientRect();
  /* leave room for the key on the left and the card at the top */
  const L=Math.min(230,R.width*.25),Rt=40,T=Math.min(200,R.height*.25),B=40,aw=R.width-L-Rt,ah=R.height-T-B;
  const bw=Math.max(500,x1-x0),bh=Math.max(500,y1-y0);
  const k=Math.min(V.fk*6,Math.max(V.fk,Math.min(aw/bw,ah/bh)));
  V.k=k;V.x=L+aw/2-(x0+x1)/2*k;V.y=T+ah/2-(y0+y1)/2*k;draw()}
function onMask(mp){const on=new Uint8Array(mp.matches.length);for(const m of mp.matches)if(pass(m)&&ticked(m))on[m.k]=1;return on}
function updateKey(){const mp=M[S.map];const c={h:0,b:0,kill:0,death:0,storm:0,loot:0,first_h:0,first_b:0,last_h:0,last_b:0};
  if(mp&&mp.paths){const on=onMask(mp);for(const p of mp.paths)if(on[p.m]){const x=p.bot?'_b':'_h';p.bot?c.b++:c.h++;c['first'+x]++;if(!p.died)c['last'+x]++}
    for(const e of mp.ev)if(on[e[0]])c[GK[e[2]]]++}
  let sc=null;const pm=mp&&mp.paths&&S.hl?mp.matches.find(x=>x.id===S.hl):null;
  if(pm){sc={h:0,b:0,kill:0,death:0,storm:0,loot:0,first_h:0,first_b:0,last_h:0,last_b:0};const inS=(k,j)=>k===pm.k&&(S.lj==null||j===S.lj);
    for(const p of mp.paths)if(inS(p.m,p.j)){const x=p.bot?'_b':'_h';p.bot?sc.b++:sc.h++;sc['first'+x]++;if(!p.died)sc['last'+x]++}
    for(const e of mp.ev)if(inS(e[0],e[7]))sc[GK[e[2]]]++}
  for(const i of document.querySelectorAll('#keybody [data-l]'))i.checked=PON(i.dataset.l);
  for(const k in c){const n=document.getElementById('c_'+k);if(!n)continue;const t=mp&&mp.paths?c[k].toLocaleString('en-US'):'';
    n.innerHTML=sc?`<b class="sel">${sc[k].toLocaleString('en-US')}</b><span class="tot"> / ${t}</span>`:t}
  /* spawn points ignore the match filters and the picked match, so their count is always the plain total */
  const sp=SP&&mp&&SP[mp.id];for(const k of ['sh','sb']){const n=document.getElementById('c_'+k);if(n)n.textContent=sp?String(sp.spawns.filter(s=>s.type===(k==='sh'?'human':'bot')).length):''}
  if(S.view==='heat'&&mp&&mp.paths){const on=onMask(mp);const hc={traffic:0,kill:0,death:0};for(const p of mp.paths)if(on[p.m]&&!p.bot)hc.traffic++;
    const hd={death:0,storm:0};for(const e of mp.ev)if(on[e[0]]&&!e[4]){if(e[2]===0)hc.kill++;else if(e[2]===1)hd.death++;else if(e[2]===2)hd.storm++}
    hc.death=(S.hd.death?hd.death:0)+(S.hd.storm?hd.storm:0);
    for(const k in hc){const n=document.getElementById('hc_'+k);if(n)n.textContent=hc[k].toLocaleString('en-US')}
    for(const k in hd){const n=document.getElementById('hd_'+k);if(n)n.textContent=hd[k].toLocaleString('en-US')}}}
const KEYTIP={h:'Route of a human player',b:'Route of a bot',kill:'Where the killer stood',death:'Where the player died',storm:'Where the storm killed the player',loot:'Where loot was picked up',first_h:'First recorded position of a human route',first_b:'First recorded position of a bot route',last_h:'Last recorded position of a human route with no death. Routes that end in a death show the death or storm marker there instead.',last_b:'Last recorded position of a bot route with no death. Routes that end in a death show the death or storm marker there instead.',
  sh:'Where human journeys began. All 5 days, not filtered.',sb:'Where bot journeys began. All 5 days, not filtered.'};
function spawnIcon(c,dash){return`<circle cx="12" cy="6" r="5.4" fill="${c}" fill-opacity=".3" stroke="${c}" stroke-width="1.1"${dash?' stroke-dasharray="2.4 1.6"':''}/>`}
const KEYROWS=[['Paths'],['h','Humans','<line x1="1" y1="6" x2="23" y2="6" stroke="#fdff3b" stroke-width="2.5" stroke-linecap="round"/>'],
  ['b','Bots','<line x1="1" y1="6" x2="23" y2="6" stroke="#a9a5f3" stroke-width="2" stroke-dasharray="4 3"/>'],
  ['Events'],['kill','Kills','<path d="M12 1.5L16.5 6L12 10.5L7.5 6Z" fill="#ff5c5c" stroke="#000" stroke-width=".8"/>'],
  ['death','Deaths','<path d="M8.5 2.5l7 7M15.5 2.5l-7 7" stroke="#000" stroke-width="3.2"/><path d="M8.5 2.5l7 7M15.5 2.5l-7 7" stroke="#fff" stroke-width="1.5"/>'],
  ['storm','Storm deaths','<path d="M12 1.5L16.5 10H7.5Z" fill="#5cc8ff" stroke="#000" stroke-width=".8"/>'],
  ['loot','Loot','<rect x="9.5" y="3.5" width="5" height="5" fill="#7ee08f" stroke="#000" stroke-width=".6"/>'],
  ['Route ends'],['~First seen'],['first_h','Humans',''],['first_b','Bots',''],['~Last seen'],['last_h','Humans',''],['last_b','Bots',''],
  ['Spawn points'],['sh','Humans',spawnIcon('#fdff3b')],['sb','Bots',spawnIcon('#a9a5f3',1)]];
const HEATS=[['traffic','Traffic'],['kill','Kill zones'],['death','Death zones']];
const HTIP={traffic:'Where human players went. Each route counts once. Hatched ground: some route in some match reached it (bots included), but no human route in this selection did.',kill:'Where human players stood when they got a kill',death:'Where human players died. Pick normal deaths, storm deaths or both.'};
const HDTIP={death:'Human killed by a player or a bot',storm:'Human killed by the storm'};
/* a heading starting with ~ is a small sub-heading (First seen, Last seen) above its Humans and Bots rows */
const keyHead=t=>t[0]==='~'?`<p class="kh2">${t.slice(1)}</p>`:`<p class="kh">${t}</p>`;
function buildKey(){const b=$('#keybody');
  if(S.view==='heat'){b.innerHTML=`<p class="kh">Heat</p>`+HEATS.map(([k,n])=>`<label data-tip="${HTIP[k]}"><input type="radio" name="heat" data-heat="${k}"${S.heat===k?' checked':''}><span></span>${n}<small id="hc_${k}"></small></label>`+
      (k==='death'&&S.heat==='death'?[['death','Normal deaths'],['storm','Storm deaths']].map(([t,tn])=>`<label class="hsub" data-tip="${HDTIP[t]}"><input type="checkbox" data-hd="${t}"${S.hd[t]?' checked':''}>${ICON[t]}${tn}<small id="hd_${t}"></small></label>`).join(''):'')).join('')+
    `<div class="hscale"><div class="bar"></div><div class="nums" id="hnums"></div><div class="unit" id="hunit"></div><div class="hnone" id="hnone"${S.heat==='traffic'?'':' hidden'}><i></i>No human visits</div></div><div class="hdata" id="hdata"></div><div class="hop"><span>Opacity</span><div class="os" id="hop"><div class="ot"><div class="of"></div></div><button class="oh" role="slider" aria-label="Heat opacity" aria-valuemin="10" aria-valuemax="100"></button></div><span id="hopv"></span></div><p class="kh">Markers</p>`+
    KEYROWS.filter(r=>r[0][0]==='~'||r.length>1&&!['h','b','sh','sb'].includes(r[0])).map(r=>r.length===1?keyHead(r[0]):`<label data-tip="${KEYTIP[r[0]]}"><input type="checkbox" data-l="${r[0]}"${S.LH[r[0]]?' checked':''}><svg width="24" height="12" aria-hidden="true">${r[2]}</svg>${r[1]}<small id="c_${r[0]}"></small></label>`).join('');
    bindHop();updateKey();return}
  b.innerHTML=KEYROWS.map(r=>r.length===1?keyHead(r[0]):
    `<label data-tip="${KEYTIP[r[0]]}"><input type="checkbox" data-l="${r[0]}"${S.L[r[0]]?' checked':''}><svg width="24" height="12" aria-hidden="true">${r[2]}</svg>${r[1]}<small id="c_${r[0]}"></small></label>`).join('');
  updateKey()}
function bindKey(){const b=$('#keybody');
  b.addEventListener('change',e=>{const k=e.target.dataset.l,h=e.target.dataset.heat,hd=e.target.dataset.hd;if(k){if(S.pe&&k in S.pe)S.pe[k]=e.target.checked?1:0;else LY()[k]=e.target.checked?1:0;S.mh=null;draw()}if(h){S.heat=h;buildKey();draw()}
    if(hd){S.hd[hd]=e.target.checked?1:0;if(!S.hd.death&&!S.hd.storm){S.hd[hd]=1;e.target.checked=true}updateKey();draw()}});
  $('#keytog').onclick=()=>{const k=$('#key');const o=k.classList.toggle('open');$('#keytog').setAttribute('aria-expanded',o)}}

/* ---------- hover and tap on the map ---------- */
const clock=mmss;
const who=b=>b?'Bot':'Human';
function matchLine(k){const m=M[S.map].matches[k];return`${DAYN[m.day]} ${m.time}, ${fmtLen(m.dur)} match`}
function tipText(h){const e=h.e,p=h.p;
  if(h.k==='kill')return['Kill',`${who(e[4])} killed a ${e[3]?'human':'bot'}`,`${clock(e[1])} into the match`];
  if(h.k==='death')return['Death',e[4]?'Bot was killed':`Human killed by a ${e[3]?'human':'bot'}`,`${clock(e[1])} into the match`];
  if(h.k==='storm')return['Storm death',`${who(e[4])} died in the storm`,`${clock(e[1])} into the match`];
  if(h.k==='loot')return['Loot',`${who(e[4])} picked up loot`,`${clock(e[1])} into the match`];
  if(h.k==='first')return['First seen',`${who(p.bot)} route starts`,`${clock(p.f[0])} into the match`];
  if(h.k==='last')return['Last seen',`${who(p.bot)}, no death recorded`,`${clock(p.e[0])} into the match`];
  if(h.k==='end')return[p.died===2?'Storm death':'Death',`${who(p.bot)} route ends`,`${clock(p.e[0])} into the match`];
  return[`${who(p.bot)} route`,matchLine(p.m)]}
function hitTest(x,y){let best=null,bd=81;for(const h of HIT){if(h.rad)continue;const dd=(h.x-x)**2+(h.y-y)**2;if(dd<bd){bd=dd;best=h}}if(best)return best;
  /* a spawn area counts when the mouse is inside it; where areas overlap, the one whose centre is relatively closest wins */
  bd=1;for(const h of HIT){if(!h.rad)continue;const dd=((h.x-x)**2+(h.y-y)**2)/(h.rad+2)**2;if(dd<bd){bd=dd;best=h}}if(best)return best;
  const mp=M[S.map];if(!mp||!mp.paths)return null;const on=onMask(mp);let bp=null;bd=36;
  for(const p of mp.paths){if(!on[p.m]||!(p.bot?LY().b:LY().h))continue;
    for(const sg of p.segs)for(let i=0;i<sg.length;i+=2){const dx=V.x+sg[i]*V.k-x,dy=V.y+sg[i+1]*V.k-y,dd=dx*dx+dy*dy;if(dd<bd){bd=dd;bp=p}}}
  return bp?{k:'route',p:bp,x,y}:null}
const ICON=Object.fromEntries(KEYROWS.filter(r=>r.length>1&&r[2]).map(r=>[r[0],`<svg width="24" height="12" aria-hidden="true">${r[2]}</svg>`]));
const PSW={h:'<svg width="22" height="10" aria-hidden="true"><line x1="1" y1="5" x2="21" y2="5" stroke="#fdff3b" stroke-width="2.5" stroke-linecap="round"/></svg>',
  b:'<svg width="22" height="10" aria-hidden="true"><line x1="1" y1="5" x2="21" y2="5" stroke="#a9a5f3" stroke-width="2" stroke-dasharray="4 3"/></svg>'};
function mkRow(h){const e=h.e,p=h.p;let k=h.k,name,w,t;
  if(k==='spawn'){const s=h.s,hu=s.type==='human';
    return{k,t:null,html:`<div class="mk">${ICON[hu?'sh':'sb']}<b>Spawn ${esc(s.id)}</b><span class="w">${hu?'Human':'Bot'}</span><span class="t">${s.starts} journeys started here</span></div>`+
      (hu?`<div class="mks">Died ${s.died}, reached a likely exit ${s.reached_exit}, disappeared ${s.disappeared}, died in first 3 min ${s.died_first_3_min}</div>`:'')}}
  if(e){t=e[1];name={kill:'Kill',death:'Death',storm:'Storm death',loot:'Loot'}[k];
    w=k==='kill'?`${who(e[4])} → ${e[3]?'Human':'Bot'}`:k==='death'&&!e[4]?`${e[3]?'Human':'Bot'} → Human`:who(e[4])}
  else{w=who(p.bot);if(k==='first'){name='First seen';t=p.f[0]}else{t=p.e[0];if(k==='end'){k=p.died===2?'storm':'death';name=p.died===2?'Storm death':'Death'}else name='Last seen'}}
  const ik=(k==='first'||k==='last')?k+(p.bot?'_b':'_h'):k;
  return{k,t,html:`<div class="mk">${ICON[ik]}<b>${name}</b><span class="w">${esc(w)}</span>${h.n>1?`<span class="more">+${h.n-1}</span>`:''}<span class="t">${clock(t)}</span></div>`}}
function renderCard(mp,hf){const c=$('#card');let h='';
  if(hf&&mp.paths){const m=mp.matches[hf.k];const ps=mp.paths.filter(p=>p.m===hf.k&&(hf.j==null||p.j===hf.j));const one=hf.j!=null&&ps.length===1?ps[0]:null;
    const evs=mp.ev.filter(e=>e[0]===hf.k&&(hf.j==null||e[7]===hf.j));const cn=[0,0,0,0];for(const e of evs)cn[e[2]]++;
    const pinned=S.hl===m.id;const all=mp.paths.filter(p=>p.m===hf.k).sort((a,b)=>a.bot-b.bot||a.j-b.j);
    const head=one?`${PSW[one.bot?'b':'h']}<b>${one.bot?'Bot':'Human'}</b>`:`${PSW.h}<b>${m.h}</b>${PSW.b}<b>${m.b}</b>`;
    h+=`<div class="ch">${head}<span class="t">${DAYS[m.day]} ${m.time}</span>${pinned?'<button class="x" id="cardx" aria-label="Clear selection"><svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true"><path fill="#ff4fa3" d="M4.2 2L12 9.8L19.8 2L22 4.2L14.2 12L22 19.8L19.8 22L12 14.2L4.2 22L2 19.8L9.8 12L2 4.2z"/></svg></button>':''}</div>`;
    const T=one?Math.max(1,one.e[0]):Math.max(1,m.dur);
    const mk=S.mh?mkRow(S.mh):null;
    h+=one?rtl(evs,one,T,mk?mk.t:null):timeline(evs,T,null,mk?mk.t:null);
    const st=GK.map((k,i)=>cn[i]?`<span>${ICON[k]}${cn[i]}</span>`:'').join('');if(st)h+=`<div class="stats">${st}</div>`;
    if(one&&all.length>1)h+=`<button class="clnk" data-back>Whole match</button>`;
    if(!one&&all.length>1){h+=`<button class="phead" data-ptog aria-expanded="${!!S.cardOpen}"><span>Each player's timeline</span><span class="pc">${all.length}</span><svg width="10" height="10" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="${S.cardOpen?'M3 16l9-9l9 9z':'M3 8l9 9l9-9z'}"/></svg></button>`;
      if(S.cardOpen){const nh=all.filter(p=>!p.bot).length;let bi=0,hi=0;
        h+=`<div class="plist"><div class="prow pax"><span></span><span></span><span class="ax"><span>00:00</span><span>${clock(m.dur)}</span></span><span></span></div>`+all.map(p=>{
          const nm=p.bot?`Bot ${++bi}`:(nh>1?`Human ${++hi}`:'Human');const how=p.died===2?`died in the storm at ${clock(p.e[0])}`:p.died?`killed at ${clock(p.e[0])}`:`last seen at ${clock(p.e[0])}`;
          return`<button class="prow" data-pj="${p.j}" title="${nm}: first seen ${clock(p.f[0])}, ${how}">${PSW[p.bot?'b':'h']}<span class="pn">${nm}</span>${ptl(mp.ev.filter(e=>e[0]===hf.k&&e[7]===p.j),Math.max(1,m.dur),p)}<span class="pt">${clock(p.e[0])}</span></button>`}).join('')+`</div>`}}
    if(mk)h+=mk.html}
  else if(S.mh)h+=mkRow(S.mh).html.replace('class="mk"','class="mk" style="border:0;padding:0"');
  c.hidden=!h;if(c.innerHTML!==h)c.innerHTML=h;
  const x=$('#cardx');if(x)x.onclick=()=>{S.mh=null;update({hl:null,lj:null})}}
function matchIdOf(h){const k=h&&h.p?h.p.m:h&&h.e?h.e[0]:null;return k==null?null:M[S.map].matches[k].id}
const journeyOf=h=>h&&h.p?h.p.j:h&&h.e?h.e[7]:null;
(function mapInput(){
  const pts=new Map();let last=null;
  let down=null,hq=0,hx=0,hy=0;
  const hover=()=>{hq=0;const h=hitTest(hx,hy);S.mh=h&&h.k!=='route'?h:null;S.hover=matchIdOf(h);S.hj=journeyOf(h);draw()};
  cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);pts.set(e.pointerId,{x:e.offsetX,y:e.offsetY});cv.classList.add('drag');last=null;down={x:e.offsetX,y:e.offsetY,moved:false}});
  cv.addEventListener('pointerleave',()=>{if(!pts.size){S.mh=null;S.hover=null;S.hj=null;draw()}});
  cv.addEventListener('pointermove',e=>{if(!pts.has(e.pointerId)){if(e.pointerType==='mouse'){hx=e.offsetX;hy=e.offsetY;if(!hq)hq=requestAnimationFrame(hover)}return}
    if(down&&Math.hypot(e.offsetX-down.x,e.offsetY-down.y)>5){down.moved=true}
    if(down&&!down.moved)return;const prev=pts.get(e.pointerId);const cur={x:e.offsetX,y:e.offsetY};
    if(pts.size===1){V.x+=cur.x-prev.x;V.y+=cur.y-prev.y;pts.set(e.pointerId,cur);draw();return}
    pts.set(e.pointerId,cur);const [p1,p2]=[...pts.values()];const dist=Math.hypot(p1.x-p2.x,p1.y-p2.y),mx=(p1.x+p2.x)/2,my=(p1.y+p2.y)/2;
    if(last){V.x+=mx-last.mx;V.y+=my-last.my;zoomAt(mx,my,dist/last.dist)}last={dist,mx,my}});
  const up=e=>{pts.delete(e.pointerId);last=null;if(!pts.size)cv.classList.remove('drag');
    if(e.type==='pointerup'&&down&&!down.moved&&!pts.size){const h=hitTest(e.offsetX,e.offsetY);
      if(h){S.mh=h.k!=='route'?h:null;update({hl:matchIdOf(h),lj:journeyOf(h),hover:null,hj:null})}
      else{S.mh=null;S.hover=null;S.hj=null;update({hl:null,lj:null})}}
    down=null};
  cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
  cv.addEventListener('wheel',e=>{e.preventDefault();zoomAt(e.offsetX,e.offsetY,Math.exp(-e.deltaY*.0015))},{passive:false});
  const mid=()=>{const r=cv.getBoundingClientRect();return[r.width/2,r.height/2]};
  $('#zin').onclick=()=>zoomAt(...mid(),1.4);$('#zout').onclick=()=>zoomAt(...mid(),1/1.4);$('#zfit').onclick=()=>{fit();draw()};
  let lw=0,lh=0;new ResizeObserver(()=>{const r=cv.getBoundingClientRect();if(Math.abs(r.width-lw)>2||Math.abs(r.height-lh)>2){lw=r.width;lh=r.height;fit();draw()}}).observe(cv);
})();

/* ---------- popover ---------- */
const pop=$('#pop');let popB=null,popA=null;
function openPop(anchor,build){if(popA===anchor&&!pop.hidden){closePop();return}popA=anchor;popB=build;pop.hidden=false;pop.innerHTML='';build(pop);placePop()}
function closePop(){pop.hidden=true;popB=null;popA=null}
function placePop(){if(!popA||!document.body.contains(popA))return;const r=popA.getBoundingClientRect(),w=pop.offsetWidth,h=pop.offsetHeight;
  let x=Math.min(Math.max(12,r.left),innerWidth-w-12),y=r.bottom+6;if(y+h>innerHeight-12)y=Math.max(12,r.top-h-6);pop.style.left=x+'px';pop.style.top=y+'px'}
function refreshPop(){if(!popB)return;const a=document.activeElement;if(pop.contains(a)&&a.type==='range')return;
  if(!document.body.contains(popA)){const id=popA.id;const n=id&&document.getElementById(id);if(n)popA=n;else{closePop();return}}
  const st=pop.scrollTop;pop.innerHTML='';popB(pop);pop.scrollTop=st;placePop()}
document.addEventListener('pointerdown',e=>{if(!pop.hidden&&!pop.contains(e.target)&&!(popA&&popA.contains(e.target)))closePop()});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closePop();S.mh=null;if(S.hl){S.hl=null;S.lj=null;refresh()}else draw()}});
addEventListener('resize',placePop);

/* ---------- shared pieces ---------- */
const ICAL='<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M6 1h2.6v2.5h6.8V1H18v2.5h2.5a1 1 0 0 1 1 1V21a1 1 0 0 1-1 1h-17a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1H6z M5 9v10.500h14V9z"/></svg>';
function el(html){const t=document.createElement('template');t.innerHTML=html.trim();return t.content.firstElementChild}
function mapTabs(){const t=el('<div class="tabs" role="group" aria-label="Map"></div>');
  for(const id of MAPS){const b=el(`<button aria-pressed="${S.map===id}"><img src="/maps/thumb_${id}.webp" alt="" width="240" height="240"><b>${esc(M[id].name)}</b></button>`);b.onclick=()=>setMap(id);t.append(b)}return t}

/* list: head + rows */
function listShell(head){return el(`<div><div class="selbar"><div class="lh" id="lh">${head||defaultHead()}</div></div><div class="rows" id="rows"></div></div>`)}
const SORTS={date:m=>m.ts,time:m=>m.hour,dur:m=>m.dur,h:m=>m.h,b:m=>m.b,p:m=>m.h+m.b};
function defaultHead(){const TIPS={date:'DD/MM Day',time:'HH:MM, Philippine time (UTC+8)',dur:'MM:SS',h:'Human players',b:'Bots',p:'Humans + bots'};
  const b=(k,t,n)=>{const ar=S.sort.k===k?(S.sort.dir>0?'↑':'↓'):'';return`<button class="${n?'n':''}" data-sort="${k}" data-tip="${TIPS[k]}" aria-pressed="${S.sort.k===k}">${t}<span class="ar">${ar}</span></button>`};
  return'<span><input type="checkbox" id="selall" aria-label="Select all"></span>'+b('date','Date')+b('time','Start')+b('dur','Duration')+b('h','Humans',1)+b('b','Bots',1)+b('p','Players',1)}
function sortedMatching(){const a=matching();const key=SORTS[S.sort.k],d=S.sort.dir;
  a.sort((x,y)=>(key(x)-key(y))*d||x.ts-y.ts);return a}
function renderList(){
  const rows=$('#rows');if(!rows)return;const list=sortedMatching();const all=M[S.map].matches.length;
  const nt=list.filter(ticked).length;
  $('#lh').innerHTML=defaultHead();
  const sa=$('#selall');sa.checked=list.length>0&&nt===list.length;sa.indeterminate=nt>0&&nt<list.length;sa.disabled=!list.length;
  $('#count').innerHTML=`<b>${nt}</b> of ${list.length}`;
  if(!list.length){rows.innerHTML='<div class="empty">No matches fit these filters.<button class="linkbtn" data-reset>Reset filters</button></div>';return}
  const focus=S.hover??S.hl;
  rows.innerHTML=list.map(m=>{const t=ticked(m);
    return`<div class="row${t?'':' off'}${S.hl===m.id?' hl':''}" data-id="${m.id}"><input type="checkbox" aria-label="Show match on ${DAYN[m.day]} at ${m.time}"${t?' checked':''}><span class="d">${DAYN[m.day]}</span><span>${m.time}</span><span>${fmtLen(m.dur)}</span><span class="n${m.h?'':' zero'}">${m.h}</span><span class="n${m.b?'':' zero'}">${m.b}</span><span class="n">${m.h+m.b}</span></div>`}).join('')}
function bindList(root){
  root.querySelector('#lh').addEventListener('click',e=>{const b=e.target.closest('[data-sort]');if(!b)return;const k=b.dataset.sort;
    update({sort:{k,dir:S.sort.k===k?-S.sort.dir:(k==='date'||k==='time'?1:-1)}})});
  root.querySelector('#lh').addEventListener('change',e=>{if(e.target.id!=='selall')return;const list=matching();const allOn=list.every(ticked);const ex=new Set(S.excl);for(const m of list)allOn?ex.add(m.id):ex.delete(m.id);update({excl:ex})});
  const rows=root.querySelector('#rows');
  rows.addEventListener('click',e=>{if(e.target.closest('[data-reset]')){resetFilters();return}
    const r=e.target.closest('.row');if(!r)return;const id=r.dataset.id;
    if(e.target.type==='checkbox'){const ex=new Set(S.excl);ex.has(id)?ex.delete(id):ex.add(id);update({excl:ex})}
    else{S.mh=null;update({hl:S.hl===id&&S.lj==null?null:id,lj:null});fitSel()}});
  rows.addEventListener('pointerover',e=>{if(e.pointerType!=='mouse')return;const r=e.target.closest('.row');const id=r?r.dataset.id:null;if(id!==S.hover){S.hover=id;S.hj=null;draw()}});
  rows.addEventListener('pointerleave',()=>{if(S.hover){S.hover=null;draw()}})}

/* calendar (classic month picker) */
function calendar(box){
  const counts=[0,1,2,3,4].map(d=>cnt(S.map,'days',m=>m.day===d));
  box.append(el('<h3>February 2026</h3>'));
  const g=el('<div class="cal"></div>');['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].forEach(w=>g.append(el(`<span class="wd">${w}</span>`)));
  const a=selDays();const lo=a[0],hi=a[a.length-1];const allOn=a.length===5;
  for(let day=1;day<=28;day++){const d=day-10;
    if(d<0||d>4){g.append(el(`<span class="x">${day}<small>&nbsp;</small></span>`));continue}
    const on=S.days[d]&&!allOn,end=on&&(d===lo||d===hi);
    const b=el(`<button class="${end?'end':on?'in':''}" aria-pressed="${on}">${day}<small>${counts[d]}</small></button>`);
    b.onclick=()=>{if(S.calAnchor===null){S.calAnchor=d;update({days:[0,1,2,3,4].map(i=>i===d?1:0)})}
      else{const x=Math.min(S.calAnchor,d),y=Math.max(S.calAnchor,d);S.calAnchor=null;update({days:[0,1,2,3,4].map(i=>i>=x&&i<=y?1:0)})}};
    g.append(b)}
  box.append(g);
  box.append(el(`<p class="pophint">${S.calAnchor!==null?'Pick an end day, or the same day again for one day.':'Pick one day, or a first and last day. The small number is matches.'}</p>`));
  const all=el('<button class="linkbtn" style="justify-self:start">All 5 days</button>');all.onclick=()=>{S.calAnchor=null;update({days:[1,1,1,1,1]})};box.append(all)}

/* ---------- the selection panel ---------- */
const EF={dur:{label:'Duration',min:0,max:900,step:30,cont:1,n:30,one:mmss},
  hum:{label:'Humans',min:0,max:NMAX,step:1,n:NMAX+1,one:String,sqrt:1},bot:{label:'Bots',min:0,max:NMAX,step:1,n:NMAX+1,one:String,sqrt:1}};
function eBins(k){const f=EF[k],b=new Array(f.n).fill(0);for(const m of M[S.map].matches)if(pass(m,k)){const v=k==='dur'?Math.min(f.n-1,Math.floor(m.dur/30)):Math.min(NMAX,k==='hum'?m.h:m.b);b[v]++}return b}
function eRow(k){const f=EF[k],clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const pLo=v=>f.cont?(v-f.min)/(f.max-f.min):v/f.n,pHi=v=>f.cont?(v-f.min)/(f.max-f.min):(v+1)/f.n;
  const vLo=p=>f.cont?Math.round(p*(f.max-f.min)/f.step)*f.step:Math.floor(p*f.n),vHi=p=>f.cont?Math.round(p*(f.max-f.min)/f.step)*f.step:Math.ceil(p*f.n)-1;
  const setLo=v=>{S[k]=[clamp(v,f.min,S[k][1]-(f.cont?f.step:0)),S[k][1]];paint();update()};
  const setHi=v=>{S[k]=[S[k][0],clamp(v,S[k][0]+(f.cont?f.step:0),f.max)];paint();update()};
  const row=el(`<div class="frow erow"><span class="lab">${f.label}</span><div class="nums"><button class="num lo" aria-label="${f.label}, lowest"></button><span>to</span><button class="num hi" aria-label="${f.label}, highest"></button></div><div class="estrip"><div class="ehist">${'<i></i>'.repeat(f.n)}</div><div class="etrack"><div class="efill"></div></div><button class="hd lo" role="slider" aria-label="${f.label}, lowest"></button><button class="hd hi" role="slider" aria-label="${f.label}, highest"></button></div></div>`);
  const w=row.querySelector('.estrip'),bars=[...w.querySelectorAll('.ehist i')],fill=w.querySelector('.efill'),hl=w.querySelector('.hd.lo'),hh=w.querySelector('.hd.hi'),nl=row.querySelector('.num.lo'),nh=row.querySelector('.num.hi');
  function paint(){const [lo,hi]=S[k];const a=pLo(lo)*100,b=pHi(hi)*100;hl.style.left=a+'%';hh.style.left=b+'%';fill.style.left=a+'%';fill.style.right=(100-b)+'%';
    bars.forEach((e,i)=>e.classList.toggle('in',f.cont?i*f.step>=lo&&(i+1)*f.step<=hi:i>=lo&&i<=hi));
    nl.textContent=f.one(lo);nh.textContent=f.one(hi);hl.setAttribute('aria-valuetext',f.one(lo));hh.setAttribute('aria-valuetext',f.one(hi))}
  let which=null;const at=e=>{const r=w.getBoundingClientRect();return clamp((e.clientX-r.left)/r.width,0,1)};
  const move=e=>{const p=at(e);which==='lo'?setLo(vLo(p)):setHi(vHi(p))};
  w.addEventListener('pointerdown',e=>{const p=at(e);which=e.target===hl?'lo':e.target===hh?'hi':Math.abs(p-pLo(S[k][0]))<=Math.abs(p-pHi(S[k][1]))?'lo':'hi';
    w.setPointerCapture(e.pointerId);(which==='lo'?hl:hh).focus();if(e.target!==hl&&e.target!==hh)move(e);e.preventDefault()});
  w.addEventListener('pointermove',e=>{if(which&&w.hasPointerCapture(e.pointerId))move(e)});
  const end=()=>{which=null};w.addEventListener('pointerup',end);w.addEventListener('pointercancel',end);
  const keys=(h,set,i)=>h.addEventListener('keydown',e=>{const d=e.key==='ArrowRight'||e.key==='ArrowUp'?1:e.key==='ArrowLeft'||e.key==='ArrowDown'?-1:0;if(!d)return;e.preventDefault();set(S[k][i]+d*f.step)});
  keys(hl,setLo,0);keys(hh,setHi,1);keys(nl,setLo,0);keys(nh,setHi,1);
  /* drag a number sideways to change it, 7px per step */
  const scrub=(b,set,i)=>{let x0=null,v0=0;b.addEventListener('pointerdown',e=>{x0=e.clientX;v0=S[k][i];b.setPointerCapture(e.pointerId);e.preventDefault();b.focus()});
    b.addEventListener('pointermove',e=>{if(x0===null)return;const v=v0+Math.round((e.clientX-x0)/7)*f.step;if(v!==S[k][i])set(v)});
    const fin=()=>{x0=null};b.addEventListener('pointerup',fin);b.addEventListener('pointercancel',fin)};
  scrub(nl,setLo,0);scrub(nh,setHi,1);
  function refresh(){const b=eBins(k),val=v=>f.sqrt?Math.sqrt(v):v,mx=Math.max(1,...b.map(val));bars.forEach((e,i)=>e.style.height=b[i]?Math.max(8,val(b[i])/mx*100)+'%':'0');paint()}
  return{row,refresh}}
const VIEW={build(p){
  const top=el('<div class="pin ptop"></div>');top.append(el('<div id="aTabs"></div>'));p.append(top);
  /* one heading over everything that picks matches; the count lives only here */
  p.append(el('<div class="shead"><h2>Matches on the map</h2><p class="count" id="count"></p></div>'));
  const box=el('<div class="pin pfil"></div>');
  const dr=el(`<div class="frow drow"><span class="lab">Date</span><button class="field" id="aDate"><span id="aDateT"></span>${ICAL}</button><button class="linkbtn" id="aReset">Reset filters</button></div>`);dr.querySelector('#aReset').onclick=resetFilters;
  dr.querySelector('#aDate').onclick=e=>openPop(e.currentTarget,calendar);box.append(dr);
  this.er=['dur','hum','bot'].map(k=>eRow(k));for(const r of this.er)box.append(r.row);
  p.append(box);const ls=listShell();p.append(ls);bindList(ls)},
 refresh(){$('#aTabs').replaceChildren(mapTabs());$('#aDateT').textContent=daysText();
  for(const r of this.er)r.refresh();
  $('#aReset').disabled=filtersDefault()&&!S.excl.size;renderList()}};

(async function init(){
  try{await loadMeta()}catch(e){showState('Could not load the match list. Reload the page to try again.');return}
  const VIEWS=[['routes','Routes and events'],['heat','Heatmap'],['time','Timeline']];
  /* tab icons: solid shapes on a 24 grid, same style as the map icons. The Timeline tab is a placeholder until that view exists. */
  const VICON={routes:'<path d="M6 18.5C6 10.5 18 13.5 18 7" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3"/><circle cx="6" cy="19" r="3.4"/><path d="M18 .5l4.5 4.5-4.5 4.5-4.5-4.5z"/>',heat:'<rect x="2" y="2" width="6" height="6" opacity="0.3"/><rect x="9" y="2" width="6" height="6" opacity="0.6"/><rect x="16" y="2" width="6" height="6" opacity="0.3"/><rect x="2" y="9" width="6" height="6" opacity="0.6"/><rect x="9" y="9" width="6" height="6" opacity="1"/><rect x="16" y="9" width="6" height="6" opacity="1"/><rect x="2" y="16" width="6" height="6" opacity="0.3"/><rect x="9" y="16" width="6" height="6" opacity="1"/><rect x="16" y="16" width="6" height="6" opacity="0.6"/>',time:'<path d="M7.5 2l11.5 6.8-11.5 6.8z"/><rect x="2" y="18.8" width="20" height="2.4"/><circle cx="9" cy="20" r="3.2"/>'};
  const vb=$('#viewbar');const paintVB=()=>{vb.innerHTML=VIEWS.map(([k,n])=>`<button data-v="${k}" aria-pressed="${S.view===k}"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${VICON[k]}</svg>${n}</button>`).join('')};paintVB();
  vb.addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b||b.dataset.v===S.view||b.dataset.v==='time')return;S.view=b.dataset.v;S.mh=null;HC.key='';paintVB();buildKey();draw()});
  bindKey();buildKey();if(innerWidth>760)$('#key').classList.add('open');
  VIEW.build($('#panel'));refresh();
  loadMap(S.map).then(()=>{fit();draw()});
  fetch('/data/spawn_points.json').then(r=>r.json()).then(j=>{SP=j;updateKey();draw()}).catch(()=>{});
})();
/* LILA-style icons. Solid shapes on a 24 grid, detail cut out as holes (evenodd),
   drawn bare in the event's colour with a thin black edge. Replaces the plain shapes
   on the map, in the legend, in the match card and on the buttons. */
const LG={
  kill:'M12 2.5a9.5 9.5 0 1 0 0 19a9.5 9.5 0 0 0 0-19zm0 3.4a6.1 6.1 0 1 1 0 12.2a6.1 6.1 0 0 1 0-12.2z M10.6 0h2.8v7h-2.8z M10.6 17h2.8v7h-2.8z M0 10.6h7v2.8H0z M17 10.6h7v2.8h-7z M12 10a2 2 0 1 0 0 4a2 2 0 0 0 0-4z',
  death:'M12 2a8.5 8.5 0 0 0-8.5 8.5c0 2.8 1.3 4.9 3.2 6.3V20a1.5 1.5 0 0 0 1.5 1.5h1.3v-2.3h1.6v2.3h1.8v-2.3h1.6v2.3h1.3a1.5 1.5 0 0 0 1.5-1.5v-3.2c1.9-1.4 3.2-3.5 3.2-6.3A8.5 8.5 0 0 0 12 2z M8.6 8.3a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z M15.4 8.3a2.5 2.5 0 1 0 0 5a2.5 2.5 0 0 0 0-5z M12 13.6l1.3 2.4h-2.6z',
  storm:'M14 1L4.5 13.5h5.8L8.5 23l11-13.5h-6z',
  loot:'M2.5 9l2.3-4.5h14.400L21.5 9v2.200h-19z M3.5 12.800h17V20a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z M10 12.800h4V17h-4z',
  first:'M12 1.5a7.5 7.5 0 0 0-7.5 7.5c0 5.400 7.5 13.5 7.5 13.5s7.5-8.100 7.5-13.5A7.5 7.5 0 0 0 12 1.5z M12 6a3 3 0 1 0 0 6a3 3 0 0 0 0-6z',
  last:'M12 1.5a7.5 7.5 0 0 0-7.5 7.5c0 5.400 7.5 13.5 7.5 13.5s7.5-8.100 7.5-13.5A7.5 7.5 0 0 0 12 1.5z M12 4.300a4.700 4.700 0 0 0-4.700 4.700c0 2.900 3 7.200 4.700 9.300c1.700-2.100 4.700-6.400 4.700-9.300A4.700 4.700 0 0 0 12 4.300z',
  h:'M12 2a4.300 4.300 0 1 0 0 8.600A4.300 4.300 0 0 0 12 2z M3.5 22c0-5.200 3.700-9 8.500-9s8.500 3.800 8.500 9z',
  b:'M10.800 1h2.400v3.500h-2.400z M5.500 5.500h13a2.500 2.500 0 0 1 2.500 2.500v10a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 18V8a2.500 2.500 0 0 1 2.500-2.500z M7 9.500h3.500V13H7z M13.500 9.500H17V13h-3.500z M8 15.500h8v1.800H8z M0.500 10.500h1.800v5H0.500z M21.700 10.500h1.800v5h-1.800z',
  plus:'M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z',
  minus:'M3 10h18v4H3z',
  fit:'M10.500 0h3v4.500h2.500L12 9.500L8 4.500h2.500z M10.500 24h3v-4.500h2.500L12 14.500L8 19.500h2.500z M0 10.500v3h4.500v2.500L9.500 12L4.500 8v2.500z M24 10.500v3h-4.500v2.500L14.500 12L19.500 8v2.500z'
};
const LCOL={kill:'#ff5c5c',death:'#eceef5',storm:'#5cc8ff',loot:'#7ee08f',first:'#fdff3b',last:'#fdff3b',first_b:'#a9a5f3',last_b:'#a9a5f3',first_h:'#fdff3b',last_h:'#fdff3b',first_w:'#eceef5',h:'#fdff3b',b:'#a9a5f3',sh:'#fdff3b',sb:'#a9a5f3'};
/* bot and neutral versions of the first and last seen pins: same shape, other colour */
LG.first_b=LG.first_w=LG.first_h=LG.first;LG.last_b=LG.last_h=LG.last;
/* one glyph as SVG markup, centred on (cx,cy) at the given size */
const lgPath=(k,cx,cy,s)=>`<path d="${LG[k]}" transform="translate(${cx-s/2} ${cy-s/2}) scale(${s/24})" fill="${LCOL[k]}" fill-rule="evenodd" stroke="#000" stroke-width="1.6" paint-order="stroke"/>`;

/* legend rows and the match card reuse KEYROWS, ICON and PSW from the page */
for(const r of KEYROWS)if(r.length>1&&LG[r[0]]){r[2]=lgPath(r[0],12,6,18);ICON[r[0]]=`<svg width="24" height="12" aria-hidden="true">${r[2]}</svg>`}
for(const k of ['h','b'])PSW[k]=`<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">${lgPath(k,12,12,24)}</svg>`;

/* map markers: each glyph is painted once to a small canvas, then stamped */
const SPR={};
function sprite(k){if(SPR[k])return SPR[k];const S=72,c=document.createElement('canvas');c.width=c.height=S;const x=c.getContext('2d');
  x.setTransform(S/28,0,0,S/28,S/14,S/14);const P=new Path2D(LG[k]);x.lineJoin='round';x.strokeStyle='rgba(0,0,0,.9)';x.lineWidth=2.4;x.stroke(P);x.fillStyle=LCOL[k];x.fill(P,'evenodd');
  return SPR[k]=c}
/* LABS holds the box of every count label drawn this frame, so labels never sit on top of each other */
let MK_DOTS=false,LABS=[];
function fillMarks(k,list,r,al,c){if(!list.length)return;c=c||ctx;c.globalAlpha=al||1;
  const lab=[];
  if(MK_DOTS){const rad=Math.max(1.6,r*.85);c.fillStyle=LCOL[k];c.strokeStyle='rgba(0,0,0,.85)';c.lineWidth=1;
    const P=new Path2D();for(const [x,y,g,n] of list){const q=rad*(g||1);P.moveTo(x+q,y);P.arc(x,y,q,0,Math.PI*2);if(n>=8)lab.push([x,y,n,q])}
    c.stroke(P);c.fill(P)}
  else{const sp=sprite(k),base=r*2.6*28/24;
    for(const [x,y,g,n] of list){const s=base*(g||1);c.drawImage(sp,x-s/2,y-s/2,s,s);if(n>=3)lab.push([x,y,n,s*.38])}}
  if(lab.length){c.font='600 10px Barlow,sans-serif';c.textBaseline='middle';c.lineJoin='round';c.lineWidth=3;c.strokeStyle='rgba(0,0,0,.9)';c.fillStyle='#fff';
    /* biggest groups first; each label tries the four corners of its marker and takes the first free one */
    lab.sort((a,b)=>b[2]-a[2]);const hit=(q,o)=>q[0]<o[0]+o[2]&&o[0]<q[0]+q[2]&&q[1]<o[1]+o[3]&&o[1]<q[1]+q[3];
    for(const [x,y,n,o] of lab){const t=n>99?'99+':String(n),w=c.measureText(t).width;
      for(const [tx,ty] of [[x+o,y+o],[x+o,y-o],[x-o-w,y+o],[x-o-w,y-o],[x+o+2,y]]){const q=[tx-1,ty-6,w+2,12];if(LABS.some(b=>hit(q,b)))continue;
        LABS.push(q);c.strokeText(t,tx,ty);c.fillText(t,tx,ty);break}}}
  c.globalAlpha=1}

/* the small timeline in the match card */
function timeline(evs,T,endK,mark){const W=356,x=t=>6+Math.min(1,Math.max(0,t/T))*(W-12),y=9;
  let g=`<line x1="6" y1="${y}" x2="${W-6}" y2="${y}" stroke="rgba(255,255,255,.28)" stroke-width="2" stroke-linecap="round"/>`;
  if(mark!=null)g+=`<line x1="${x(mark)}" y1="0" x2="${x(mark)}" y2="20" stroke="#eef0f4" stroke-width="1"/>`;
  for(const e of evs)if(e[2]===3)g+=lgPath('loot',x(e[1]),y+7,7);
  for(const e of evs)if(e[2]!==3)g+=lgPath(GK[e[2]],x(e[1]),y,11);
  g+=lgPath('first_w',6,y,11);
  if(endK)g+=lgPath(endK,x(T),y,11);
  return`<svg class="tl" viewBox="0 0 ${W} 20" preserveAspectRatio="none" aria-hidden="true">${g}</svg><div class="tlx"><span>00:00</span><span>${clock(T)}</span></div>`}

/* a route on a time line: solid while positions were recorded, dotted after that until the last known moment */
function routeSvg(evs,p,T,W,H,y,sz,mark){const x=t=>5+Math.min(1,Math.max(0,t/T))*(W-10);const ek=p.died===2?'storm':p.died?'death':'last';
  const col=p.bot?'rgba(169,165,243,.7)':'rgba(253,255,59,.75)';
  let g=`<line x1="${x(p.f[0])}" y1="${y}" x2="${x(p.l[0])}" y2="${y}" stroke="${col}" stroke-width="2"/>`;
  if(p.gap)g+=`<line x1="${x(p.l[0])}" y1="${y}" x2="${x(p.e[0])}" y2="${y}" stroke="${col}" stroke-width="2.2" stroke-dasharray=".1 4" stroke-linecap="round"/>`;
  if(mark!=null)g+=`<line x1="${x(mark)}" y1="0" x2="${x(mark)}" y2="${H}" stroke="#eef0f4" stroke-width="1"/>`;
  for(const e of evs)if(e[2]===3)g+=lgPath('loot',x(e[1]),y+sz*.55,sz*.6);
  for(const e of evs)if(e[2]!==3&&e!==p.dv)g+=lgPath(GK[e[2]],x(e[1]),y,sz);
  const sfx=p.bot?'_b':'';g+=lgPath('first'+sfx,x(p.f[0]),y,sz)+lgPath(ek==='last'?'last'+sfx:ek,x(p.e[0]),y,sz);
  return`<svg class="${H>17?'tl':'ptl'}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${g}</svg>`}
function rtl(evs,p,T,mark){return routeSvg(evs,p,T,356,20,9,11,mark)+`<div class="tlx"><span>00:00</span><span>${clock(T)}</span></div>`}
function ptl(evs,T,p){return routeSvg(evs,p,T,240,16,8,10,null)}
document.getElementById('card').addEventListener('click',e=>{const t=e.target.closest('button');if(!t)return;
  if(t.dataset.ptog!=null){S.cardOpen=!S.cardOpen;draw();return}
  if(t.dataset.pj!=null){S.mh=null;update({lj:+t.dataset.pj,hover:null,hj:null});fitSel();return}
  if(t.dataset.back!=null){S.mh=null;update({lj:null,hover:null,hj:null});fitSel();return}});

/* map buttons */
const lgBtn=k=>`<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true"><path d="${LG[k]}" fill="currentColor"/></svg>`;
document.getElementById('zin').innerHTML=lgBtn('plus');
document.getElementById('zout').innerHTML=lgBtn('minus');
document.getElementById('zfit').innerHTML=lgBtn('fit');

// nothing is exported: importing this file starts the viewer
export {};
