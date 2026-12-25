/* Kodak film roll-out: the canister is the only thing on screen at first. Scrolling pulls one long
   film strip out of it; the strip is the thread through the page and ends by curving in to the contact frame. */
(function(){
const $=s=>document.querySelector(s);
const reelC=$('#reel'),glC=$('#gl'),hint=$('.scrollhint'),intro=$('.intro'),hero=$('.hero'),endStrip=$('#contact'),land=$('.land'),header=$('header.top'),rollEl=$('#roll');
if(!reelC||!intro)return;
const ctx=reelC.getContext('2d');
const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches;
const STEP=4;
let vw=0,vh=0,dpr=1,stripH=76,PIN=0,narrow=false;
let px,py,rel,filmAt,kk,hk,n=0,pageH=0;
/* the side-scroll stage: the band of page the film runs across instead of down */
let rollTop=0,rollRun=0,rollOn=false,bandY=0,rollXR=0,rollXL=0,rollX1=0;
// ---------- film texture ----------
/* Frames live in a bounded pool of small per-frame canvases instead of one strip canvas of
   PITCH*N px. The old strip hit the iOS Safari canvas cap at ~15 frames (7,680px wide at 8
   frames already) and cost ~100 MB at 63; each frame canvas here is PITCH x TH, well inside
   every cap, and only the frames on screen are ever held. */
const TH=384,PITCH=Math.round(TH*1.5),CAP_MIN=12,CAP_MAX=64;
let texW=PITCH,pitchT=PITCH,pitchW=1,N=0,cap=CAP_MIN;
/* ---------- what is on the strip ----------
   His photos, with the title cards between blocks of them. PHOTO_SLOTS is the full set he promised
   (56); FILM_PHOTOS is what has arrived so far, in his order, and only that list drives the strip.
   To add the rest: drop 33.webp ... 56.webp into assets/film/ and append their names here. Frame
   count, card placement and the texture pool all follow from the list.
   Behind 01-32, in order: IMG_6486 IMG_6491 IMG_6558 IMG_6562 IMG_6568 IMG_6560 IMG_6575 IMG_6576
   IMG_6577 IMG_6581 IMG_6590 IMG_6626 IMG_6629 IMG_6634 IMG_6635 IMG_6661 IMG_6662 IMG_6664
   IMG_6665 IMG_6668 IMG_6671 IMG_6572 IMG_6675 IMG_6681 IMG_6684 IMG_6685 IMG_6687 IMG_6711
   IMG_6712 IMG_6747 IMG_6719 IMG_6749
   Behind 33-55, in order: IMG_6750 IMG_6758 IMG_6759 IMG_6760 IMG_6766 IMG_6786 IMG_6787 IMG_6793
   IMG_6795 IMG_6798 IMG_6799 IMG_6800 IMG_6823 IMG_6828 IMG_6832 IMG_6834 IMG_6880 IMG_6889
   IMG_6757 IMG_6891 IMG_6894 IMG_6895 IMG_6893 (he re-sent IMG_6749 first; that one was already 32) */
const PHOTO_SLOTS=56,CARD_EVERY=8;
const FILM_PHOTOS=['01','02','03','04','05','06','07','08','09','10','11','12','13','14','15','16',
 '17','18','19','20','21','22','23','24','25','26','27','28','29','30','31','32','33','34','35','36',
 '37','38','39','40','41','42','43','44','45','46','47','48','49','50','51','52','53','54','55'].map(id=>'assets/film/'+id+'.webp');
const CARDS=[{t:'c',bg:'#d97757',k:'H2O.AI',b:'Senior Engineer, QA',fg:'#101010'},{t:'c',bg:'#101010',k:'SINCE 2020',b:'7 years',fg:'#f6d9c8'},
 {t:'c',bg:'#f6d9c8',k:'BANKS',b:'TD Bank, CBA',fg:'#101010'},{t:'c',bg:'#d97757',k:'AGENTS',b:'Tested before they ship',fg:'#101010'},{t:'c',bg:'#101010',k:'CLOUDS',b:'AWS Azure GCP',fg:'#f6d9c8'},
 {t:'c',bg:'#f6d9c8',k:'BECOMING',b:'A life planner',fg:'#101010'},{t:'c',bg:'#d97757',k:'CLAUDE',b:'Certified Architect',fg:'#101010'}];
const FR=[];
/* The strip lands on one frame at full size above the contact box, cropped to a slice of itself.
   A photo slice can be a blank bit of wall, so a title card goes in that frame instead: colour and
   a line at the moment the film arrives. Which frame that is depends on the layout, so it is
   passed in here once the path is known. */
function buildFrames(landAt){
  FR.length=0;FR.push({t:'photo',src:'assets/munish-portrait.jpg'});
  let ci=0,pc=0;for(const src of FILM_PHOTOS){FR.push({t:'photo',src});if(++pc%CARD_EVERY===0&&ci<CARDS.length)FR.push(CARDS[ci++])}
  if(landAt>=0&&FR[landAt]&&FR[landAt].t!=='c'){
    let best=FR.findIndex(f=>f.t==='c'&&f.k==='AGENTS');
    if(best<0)best=FR.map(f=>f.t).lastIndexOf('c');
    if(best>=0){const t=FR[best];FR[best]=FR[landAt];FR[landAt]=t}
  }
  N=FR.length;
}
buildFrames(-1);
const cache=new Map();let stamp=0;
/* Photos load on demand: only the frames around the run on screen are held decoded, so the strip can
   carry 56 of them without keeping 56 bitmaps in memory. */
const IMG_KEEP=36,PRE=10,imgs=new Map(),loading=new Set();let istamp=0;
function photo(src){
  const e=imgs.get(src);if(e){e.t=++istamp;return e.ok?e.img:null}
  if(!loading.has(src)){loading.add(src);const im=new Image();im.decoding='async';
    im.onload=()=>{loading.delete(src);imgs.set(src,{img:im,ok:true,t:++istamp});invalidate(src);draw()};
    im.onerror=()=>{loading.delete(src);imgs.set(src,{img:null,ok:false,t:++istamp})};
    im.src=src}
  return null;
}
function invalidate(src){for(const k of [...cache.keys()])if(FR[k]&&FR[k].src===src)cache.delete(k)}
function trimImgs(){while(imgs.size>IMG_KEEP){let victim=null,ot=Infinity;for(const [s,v] of imgs)if(v.t<ot){ot=v.t;victim=s}if(victim===null)break;imgs.delete(victim)}}
function paintFrame(i){
  const pitch=PITCH,c=document.createElement('canvas');c.width=pitch;c.height=TH;const g=c.getContext('2d');
  const f=FR[i];
  const b=g.createLinearGradient(0,0,0,TH);b.addColorStop(0,'#1d1712');b.addColorStop(.5,'#120e0b');b.addColorStop(1,'#1d1712');
  g.fillStyle=b;g.fillRect(0,0,pitch,TH);
  // sprocket holes, both edges
  const hp=pitch/8,hw=hp*.45,hh=TH*.047;g.fillStyle='#e9e2d6';
  for(let x=hp*.25;x<pitch;x+=hp){[TH*.016,TH-TH*.016-hh].forEach(y=>{g.beginPath();g.roundRect?g.roundRect(x,y,hw,hh,hh*.28):g.rect(x,y,hw,hh);g.fill()})}
  // edge print
  g.fillStyle='rgba(217,137,63,.8)';g.font='600 '+TH*.036+'px Inter,sans-serif';g.textBaseline='middle';
  g.fillText('MUNISH 400  \u25B8 '+(i+11)+'A',pitch*.08,TH*.058);g.fillText('SAFETY FILM',pitch*.08,TH*.942);
  // 16:9 frame window at the full strip width, centred; no second crop of his own 16:9 crop
  const x=8,w=pitch-16,fh=Math.round(w*9/16),y=Math.round((TH-fh)/2);
  g.save();g.beginPath();g.roundRect?g.roundRect(x,y,w,fh,10):g.rect(x,y,w,fh);g.clip();
  if(f.t==='photo'){g.fillStyle='#2a1d17';g.fillRect(x,y,w,fh);
    const im=photo(f.src);
    if(im&&im.naturalWidth){const ar=im.naturalWidth/im.naturalHeight;let sw=w,sh=w/ar;if(sh<fh){sh=fh;sw=fh*ar}g.drawImage(im,x+(w-sw)/2,y+(fh-sh)*.5,sw,sh)}}
  else{g.fillStyle=f.bg;g.fillRect(x,y,w,fh);g.fillStyle=f.fg;
    g.globalAlpha=.7;g.font='600 '+fh*.1+'px Inter,sans-serif';g.textBaseline='alphabetic';g.fillText(f.k,x+w*.07,y+fh*.26);g.globalAlpha=1;
    let sz=fh*.24;g.font='italic 400 '+sz+'px "Instrument Serif",serif';
    const words=f.b.split(' ');let lines=[],cur='';
    for(const wd of words){const t=cur?cur+' '+wd:wd;if(g.measureText(t).width>w*.86&&cur){lines.push(cur);cur=wd}else cur=t}lines.push(cur);
    lines.forEach((l,j)=>g.fillText(l,x+w*.07,y+fh*.52+j*sz*.95))}
  // frame edge shade
  g.restore();g.strokeStyle='rgba(0,0,0,.5)';g.lineWidth=2;g.beginPath();g.roundRect?g.roundRect(x,y,w,fh,10):g.rect(x,y,w,fh);g.stroke();
  return c;
}
function frameTex(i){
  const hit=cache.get(i);if(hit){hit.t=++stamp;return hit.c}
  const c=paintFrame(i);cache.set(i,{c,t:++stamp});
  while(cache.size>cap){let oi=-1,ot=Infinity;for(const [k,v] of cache)if(v.t<ot){ot=v.t;oi=k}if(oi<0)break;cache.delete(oi)}
  return c;
}
// draw a run of strip texture px [u0,u0+run) into a local rect, hopping frame canvases at each boundary
function blit(u0,run,dx,dy,len,h){
  const k=len/run;let done=0;
  while(done<run-.001){
    const u=((u0+done)%texW+texW)%texW,fi=Math.floor(u/PITCH),local=u-fi*PITCH;
    const sw=Math.min(run-done,PITCH-local),c=frameTex(fi%N);
    ctx.drawImage(c,local,0,sw,TH,dx+done*k,dy,sw*k,h);
    done+=sw;
  }
}
function paintFilm(){
  N=FR.length;texW=PITCH*N;pitchW=PITCH*stripH/TH;
  cap=Math.min(Math.max(CAP_MIN,cap),Math.max(1,Math.min(CAP_MAX,N)));
  cache.clear();
}
// how many frames the strip can show at once, over the whole scroll, so the pool is big enough to never thrash
function frameBudget(){
  const scale=TH/stripH;let best=0;const pad=stripH*2;
  for(let s=0;s<=pageH;s+=Math.max(1,vh*.5)){
    const pin=Math.min(s,PIN),roll=rollRun?Math.max(0,Math.min(s-rollTop,rollRun)):0;let lo=1e9,hi=-1e9;
    for(let i=0;i<n;i++){
      const y=py[i]-s+kk[i]*pin+hk[i]*roll;
      if(y>-pad&&y<vh+pad){const t=filmAt[i];if(t<lo)lo=t;if(t>hi)hi=t}
    }
    if(hi>lo){const span=(hi-lo)*scale/PITCH+2;if(span>best)best=span}
  }
  return best;
}
// ---------- path ----------
const sm=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
function docRect(el){const r=el.getBoundingClientRect();return{x:r.left+scrollX,y:r.top+scrollY,w:r.width,h:r.height}}
function build(){
  vw=document.documentElement.clientWidth;vh=innerHeight;narrow=vw<=760;
  dpr=Math.min(devicePixelRatio||1,2);
  reelC.width=vw*dpr;reelC.height=vh*dpr;reelC.style.height=vh+'px';
  const mo=window.__mouth;const sH=mo?Math.round(Math.max(40,mo.h)):(narrow?48:76);stripH=sH;if(!N)paintFilm();else pitchW=PITCH*stripH/TH;
  intro.style.height=(vh*1.45)+'px';
  PIN=vh*.9;
  const W=vw,hr=docRect(hero),sec=id=>{const e=document.getElementById(id);return e?docRect(e):null};
  const cases=sec('cases'),work=sec('work'),about=sec('about'),lr=docRect(land),er=docRect(endStrip);
  pageH=document.documentElement.scrollHeight;
  const e=narrow?-8:-18,E=W-e; // edge anchors: the film runs half off the page edge
  const m=window.__mouth||{x:W*.56,y:vh*.5},mx=m.x,my=m.y;
  const P=narrow?[[mx-14,my],[mx,my],[mx+W*.17,my+6],[W*.9,my+vh*.14],[W*.9,vh*1.0],[W*.94,vh*1.7]]:[[mx-14,my],[mx,my],[mx+W*.1,my+4],[W*.82,my+vh*.12],[W*.88,vh*1.05]];
  // swing through the empty right of the first screen, then across to the left in the gap above Case studies
  const hy=hr.y,hh=hr.h;
  if(!narrow)P.push([W*.9,hy+hh*.4],[W*.8,hy+hh*.8]);else P.push([E,hy+hh*.3],[E,hy+hh*.65],[W*.85,hy+hh*.95]);
  /* ---------- the side-scroll stage ----------
     A band of empty page gives the scroll room. The film turns off the right edge, runs across the screen
     at full size, and leaves past the left one. While it is held there the frames travel sideways past the
     viewer instead of the strip moving down. The band is drawn much wider than the viewport and the hold is
     eased away on the parts that sit outside it, so the stretch you can see stays straight and unsquashed. */
  const rr=rollEl?docRect(rollEl):null;
  rollTop=rr?rr.y:0;
  const rollH=rr?rr.h:0;
  rollRun=rollH?Math.max(0,Math.min(rollH-vh*.9,narrow?vh*.85:vh*1.35)):0;
  rollOn=rollRun>vh*.25;
  bandY=rollTop+vh*(narrow?.44:.46);
  rollXR=W*2.2;rollXL=-W*1.2;rollX1=W*2.3;
  if(rollOn){
    const tilt=narrow?vh*.07:vh*.2;
    const arc=t=>[rollXR+(rollXL-rollXR)*t,bandY+vh*.03*Math.sin(Math.PI*t)+(t-.5)*tilt];
    P.push([rollX1,hy+hh*.95]);
    for(let k=0;k<=12;k++)P.push(arc(k/12));
    P.push([rollXL-W*.05,bandY+vh*.35],[rollXL-W*.05,bandY+vh*1.1]);
    P.push([W*.45,cases.y+vh*.45],[W*.1,cases.y+vh*.75],[e,cases.y+vh*1.1]);
  }else P.push([W*.4,cases.y+40],[W*.1,cases.y+70],[e,cases.y+240]);
  // the strip crosses the open bands between rows and sections, edge to edge
  let atRight=false;
  const cross=(y)=>{const a=atRight?E:e,b=atRight?e:E;P.push([a,y-45],[W*.5,y],[b,y+45]);atRight=!atRight};
  const rects=sel=>[...document.querySelectorAll(sel)].map(docRect);
  const gapsOf=list=>{const g=[];let rowB=-1;const rows=[];list.sort((p,q)=>p.y-q.y).forEach(c=>{const last=rows[rows.length-1];if(last&&Math.abs(last.y-c.y)<30){last.b=Math.max(last.b,c.y+c.h)}else rows.push({y:c.y,b:c.y+c.h})});for(let k=1;k<rows.length;k++)g.push((rows[k-1].b+rows[k].y)/2);return g};
  const cs=rects('.cs .case');
  if(cs.length){cross(cs.reduce((a,c)=>Math.min(a,c.y),1e9)-70);gapsOf(cs.slice()).forEach(cross)}
  cross(work.y+45);
  gapsOf(rects('.tl .job')).forEach(cross);
  cross(about.y+45);
  const sk=rects('.skills')[0];if(sk)cross(sk.y-60);
  const ar=docRect($('.end-after'));
  cross(ar.y-40);
  const side=atRight?1:-1;
  // the turn: in from the side, curling toward the viewer, landing in the contact frame
  const fromL=!atRight;
  P.push([fromL?W*.2:W*.8,lr.y+lr.h*.1],[W*.5+(fromL?-W*.12:W*.12),lr.y+lr.h*.28],[W*.5,lr.y+lr.h*.46],[W*.5,lr.y+lr.h*.7],[W*.5,er.y+120]);
  const iLandAnchor=P.length-3;
  // Catmull-Rom, resample at even steps
  const xs=[P[0][0]],ys=[P[0][1]];let run=0,qx=P[0][0],qy=P[0][1];const anchorAt=[0];
  for(let i=0;i<P.length-1;i++){
    const p0=P[Math.max(0,i-1)],p1=P[i],p2=P[i+1],p3=P[Math.min(P.length-1,i+2)];
    const st=Math.max(2,Math.ceil(Math.hypot(p2[0]-p1[0],p2[1]-p1[1])));
    for(let k=1;k<=st;k++){const t=k/st,t2=t*t,t3=t2*t;
      const cx=.5*(2*p1[0]+(p2[0]-p0[0])*t+(2*p0[0]-5*p1[0]+4*p2[0]-p3[0])*t2+(3*p1[0]-p0[0]-3*p2[0]+p3[0])*t3);
      const cy=.5*(2*p1[1]+(p2[1]-p0[1])*t+(2*p0[1]-5*p1[1]+4*p2[1]-p3[1])*t2+(3*p1[1]-p0[1]-3*p2[1]+p3[1])*t3);
      run+=Math.hypot(cx-qx,cy-qy);qx=cx;qy=cy;if(run>=STEP){xs.push(cx);ys.push(cy);run=0;if(k===st&&i+1===iLandAnchor)anchorAt.push(xs.length-1)}}
  }
  n=xs.length;px=Float32Array.from(xs);py=Float32Array.from(ys);
  const iLand=anchorAt[1]||Math.floor(n*.97);
  /* how much of the scroll the film is held still for, per point: nothing in the hero, everything across the
     side-scroll run, eased in and out over the parts of the band that sit outside the viewport */
  hk=new Float32Array(n);
  if(rollOn){
    const near=(x,y)=>{let bi=0,bd=1e18;for(let i=0;i<n;i++){const d=(px[i]-x)*(px[i]-x)+(py[i]-y)*(py[i]-y);if(d<bd){bd=d;bi=i}}return bi};
    const iIn=near(rollX1,hy+hh*.95),iA=near(rollXR,bandY-vh*.1),iB=near(rollXL,bandY+vh*.1);
    const ramp=Math.max(1,Math.round(W/STEP));
    for(let i=0;i<n;i++){
      let w;
      if(i<=iIn||i>=iB)w=0;
      else if(i<iA)w=0;
      else if(i<iA+ramp)w=sm((i-iA)/ramp);
      else if(i<=iB-ramp)w=1;
      else w=1-sm((i-(iB-ramp))/ramp);
      hk[i]=w;
    }
  }
  // opening out near the can, and growing toward the viewer at the landing
  const openRun=(narrow?170:560)/STEP;
  const Gend=Math.min(vw*.78,1000)/(stripH*.58);
  rel=new Float32Array(n);filmAt=new Float32Array(n);kk=new Float32Array(n);
  const pullRun=(vh*1.5)/STEP;
  for(let i=0;i<n;i++){
    let o=1-.42*sm(i/openRun);
    const L=sm((i-iLand)/Math.max(1,(n-1-iLand)));o*=1+(Gend-1)*L*L;
    o=Math.max(o,.58+(narrow?.04:.42)*hk[i]); // full height across the run on a desktop; a phone keeps the
    // frames small enough that three of them still fit across the screen
    rel[i]=o;kk[i]=i<pullRun?1-sm(i/pullRun):0;
    if(i)filmAt[i]=filmAt[i-1]+STEP/o;
  }
  // put a title card in the frame the strip lands on, then size the pool off the final frames
  const landAt=((Math.floor(filmAt[n-1]*(TH/stripH)/PITCH)%N)+N)%N;
  buildFrames(landAt);paintFilm();window.__land=landAt;
  const need=frameBudget();
  cap=Math.min(N,CAP_MAX,Math.max(CAP_MIN,Math.ceil(need)+2));
  window.__film={get rollOn(){return rollOn},get rollTop(){return rollTop},get rollRun(){return rollRun},get bandY(){return bandY},get n(){return N},get cap(){return cap},get held(){return cache.size},get imgs(){return imgs.size},get slots(){return PHOTO_SLOTS},get room(){return PHOTO_SLOTS-FILM_PHOTOS.length},get bytes(){return cap*PITCH*TH*4},get texW(){return texW},get travel(){return filmAt[n-1]*(TH/stripH)/PITCH},get span(){return window.__span||0},get fh(){return Math.round((PITCH-16)*9/16)},get fw(){return PITCH-16}};
  draw();
}
// ---------- draw ----------
let sx=new Float32Array(0),sy=new Float32Array(0);
let displayScrollY=scrollY, targetScrollY=scrollY, scrollVelocity=0;
function draw(s=displayScrollY){
  if(!n||!N)return;
  const raw=scrollY;window.__scrollY=s;
  const pin=Math.min(s,PIN);window.__pinS=pin;
  // the side-scroll: while the film is held, the scroll feeds it sideways instead of down
  const roll=rollRun?Math.max(0,Math.min(s-rollTop,rollRun)):0;window.__roll=roll;
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,vw,vh);
  if(sx.length<n){sx=new Float32Array(n);sy=new Float32Array(n)}
  // leader length fed out of the canister during the pinned stretch
  const feed=reduce||s>=PIN?1e9:(.16*vh+(s/PIN)*vh*.82)/STEP;
  let limit=0;
  for(let i=0;i<n;i++){
    sx[i]=px[i];sy[i]=py[i]-s+kk[i]*pin+hk[i]*roll;
    if(i>feed||sy[i]>vh+stripH*4){limit=i;break}limit=i;
  }
  const scale=TH/stripH;
  const creep=pin*1.0*(1);let flip=false;let uLo=1e9,uHi=-1e9;
  for(let i=0;i<limit;){
    const x=sx[i],y=sy[i];
    if(x<-vw*.5||x>vw*1.5||y<-stripH*14||y>vh+stripH*14){i++;continue}
    const j=Math.min(limit,i+(rel[i]>2?1:2)),u=Math.max(0,i-2),v=Math.min(limit,j+1);
    let tx=sx[v]-sx[u],ty=sy[v]-sy[u];const tl=Math.hypot(tx,ty)||1;tx/=tl;ty/=tl;
    const len0=Math.hypot(sx[j]-x,sy[j]-y);
    if(tx<-.35)flip=true;else if(tx>.35)flip=false;
    const slide=kk[i]*creep+hk[i]*roll;
    const f=((filmAt[i]-slide)%1e9),f2=((filmAt[j]-(kk[j]*creep+hk[j]*roll))%1e9);
    const hA=stripH*rel[i],hB=stripH*rel[j];
    const sub=Math.abs(hB-hA)>2?4:1;
    // The strip is drawn as straight slices, so on a bend each slice turns away from the next and a
    // wedge of nothing opens on the outside of the curve. Overlap the last slice of a segment by the
    // wedge width, h*tan(d/2), so the run reads as one strip. Straight runs keep the 1.4px overlap.
    const k2=Math.min(limit,j+(rel[j]>2?1:2)),u2=Math.max(0,j-2),v2=Math.min(limit,k2+1);
    let nx=sx[v2]-sx[u2],ny=sy[v2]-sy[u2];const nl=Math.hypot(nx,ny)||1;nx/=nl;ny/=nl;
    const turn=Math.min(1.1,Math.abs(Math.atan2(tx*ny-ty*nx,tx*nx+ty*ny)));
    const miter=Math.min(stripH*1.4,Math.max(hA,hB)*Math.tan(turn/2)+1);
    for(let q=0;q<sub;q++){
      const a0=q/sub,a1=(q+1)/sub;
      const x0=x+(sx[j]-x)*a0,y0=y+(sy[j]-y)*a0;
      const h=hA+(hB-hA)*(a0+a1)/2,len=len0/sub+(q===sub-1?Math.max(1.4,miter):1.4);
      const fa=(f+(f2-f)*a0)*scale,run=Math.max(1,(f2-f)*scale/sub+1.4*scale/Math.max(.13,rel[i]));
      if(y0>-h&&y0<vh+h&&x0>-vw*.25&&x0<vw*1.25){if(fa<uLo)uLo=fa;if(fa+run>uHi)uHi=fa+run;
        if(h>(window.__bigH||0)){window.__bigH=h;window.__bigIdx=((Math.floor(fa/PITCH)%N)+N)%N}}
      if(!flip){const uTex=((fa%texW)+texW)%texW;
        ctx.setTransform(dpr*tx,dpr*ty,-dpr*ty,dpr*tx,dpr*x0,dpr*y0);blit(uTex,run,-.7,-h/2,len,h)}
      else{const uTex=(((-fa-run)%texW)+texW)%texW;
        const ox=x0+(len-.7)*tx,oy=y0+(len-.7)*ty;
        ctx.setTransform(-dpr*tx,-dpr*ty,dpr*ty,-dpr*tx,dpr*ox,dpr*oy);blit(uTex,run,0,-h/2,len,h)}
    }
    i=j;
  }
  // keep the photos for the frames just ahead loaded, and let the ones far behind go
  if(uHi>uLo){const fLo=Math.floor(uLo/PITCH),fHi=Math.floor(uHi/PITCH);
    for(let k=fLo-PRE;k<=fHi+PRE;k++){const e=FR[((k%N)+N)%N];if(e&&e.t==='photo')photo(e.src)}
    trimImgs()}
  // widen the pool if this view ever needs more frames at once than it holds
  if(uHi>uLo){const span=(uHi-uLo)/PITCH+2;window.__span=Math.max(window.__span||0,span);if(span>cap&&cap<N)cap=Math.min(N,CAP_MAX,Math.ceil(span*1.2))}
  // soft shadow is skipped; now let the film slip behind the page content
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.globalCompositeOperation='destination-out';ctx.fillStyle='#000';ctx.shadowColor='#000';ctx.shadowBlur=14;
  for(const el of masks){const r=el.getBoundingClientRect(),maskTop=r.top+raw-s;if(r.bottom+raw-s<-20||maskTop>vh+20||r.width<4)continue;
    ctx.shadowOffsetX=0;ctx.beginPath();const p=2;ctx.roundRect?ctx.roundRect(r.left-p,maskTop-p,r.width+2*p,r.height+2*p,14):ctx.rect(r.left-p,maskTop-p,r.width+2*p,r.height+2*p);ctx.fill()}
  ctx.globalCompositeOperation='source-over';ctx.shadowBlur=0;
  // canister: spins with the scroll, then leaves
  const gone=s>PIN+vh*.9;
  if(gone!==window.__glOff){window.__glOff=gone;glC.style.visibility=gone?'hidden':'visible'}
  const lift=Math.max(0,s-PIN);glC.style.transform=`translate3d(0,${-lift}px,0)`;
  hint.style.opacity=Math.max(0,1-s/(vh*.12));
  document.body.classList.toggle('atstart',s<vh*.14);
  // landing: the contact strip tilts up to face the viewer
  const r=endStrip.getBoundingClientRect(),smoothTop=r.top+raw-s;const p=Math.max(0,Math.min(1,(vh*.98-smoothTop)/(vh*.8)));
  endStrip.style.transform=`perspective(1400px) rotateX(${((1-sm(p))*38).toFixed(2)}deg)`;
}
let masks=[];
function collect(){masks=[...document.querySelectorAll('.hero h1,.hero .eyebrow,.hero .lede,.hero .cta,.hero .facts,#cases .kick,#cases h2,#cases .sub,#cases .dom,#cases .cred,#cases .case,#work .kick,#work h2,#work .sub,#work .tl,#about .about,#about .skills,.end-after')]}
// Smooth only the rendered film layer. A critically damped spring follows native scroll
// position, matching the reference's camera motion without taking over page scrolling.
// Two semi-implicit substeps keep the spring stable on both 60 Hz and high-refresh displays.
let raf=0, lastFrame=0;
function tick(now){
  raf=0;const dt=lastFrame?Math.min(.05,Math.max(.004,(now-lastFrame)/1000)):1/60;lastFrame=now;
  targetScrollY=scrollY;const prev=displayScrollY;
  if(reduce){displayScrollY=targetScrollY;scrollVelocity=0}
  else {const W=12,sub=2,h=dt/sub;for(let i=0;i<sub;i++){scrollVelocity+=(W*W*(targetScrollY-displayScrollY)-2*W*scrollVelocity)*h;displayScrollY+=scrollVelocity*h}}
  draw(displayScrollY);
  if(Math.abs(targetScrollY-displayScrollY)>.1||Math.abs(scrollVelocity)>.5)raf=requestAnimationFrame(tick);else{displayScrollY=targetScrollY;scrollVelocity=0;draw(displayScrollY);lastFrame=0}
}
const wake=()=>{targetScrollY=scrollY;if(!raf)raf=requestAnimationFrame(tick)};
addEventListener('scroll',wake,{passive:true});
let rt;const rebuild=()=>{clearTimeout(rt);rt=setTimeout(()=>{collect();build();displayScrollY=scrollY;targetScrollY=scrollY;scrollVelocity=0;draw(displayScrollY)},120)};
addEventListener('resize',rebuild);addEventListener('load',rebuild);
if(window.ResizeObserver)new ResizeObserver(rebuild).observe(document.body);
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{cache.clear();draw(displayScrollY)});
addEventListener('mouthready',rebuild);
collect();build();
})();
