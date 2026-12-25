/* Film strip: one long 35mm strip that leaves the canister and runs through the whole page.

   One clock. Native scroll is eased once, and that single value moves the page, the case-study rail,
   the canister and the film in the same frame, so nothing slides against anything else.

   The loose end of the film leads. Scrolling pulls film out of the canister and its end travels down the
   page in view; each screen holds still while the end crosses it, and only then does the page move on. It
   is all a function of scroll position, so scrolling up plays it backwards and winds the film into the can.

   The strip is a ribbon in 3D, drawn with WebGL2. Where the page scrolls down it falls in long, slow sweeps
   behind the text, and sinks back into the paper (pale and out of focus) wherever words sit over it.
   It hangs on a guide path, held firmly where it turns and loosely in between. Each point on it is a
   small mass, simulated as a tensioned beam:

     a = c^2 d''  -  B d''''  -  k d  -  g v  +  drag
         tension     bending     guide   damping   air pushed past it by the scroll

   plus the same equation for twist. That is where the sway, ripple and settle come from; none of it is
   keyframed. When everything has come to rest the loop stops and the page costs nothing. */
(function(){
'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const page=$('#page'),works=$('#works'),rail=$('#rail'),canvas=$('#reel'),canEl=$('#gl'),hint=$('.scrollhint'),
      intro=$('.intro'),land=$('.land'),contact=$('#contact');
if(!page||!works||!rail||!canvas)return;
const reduce=matchMedia('(prefers-reduced-motion:reduce)').matches,coarse=matchMedia('(pointer:coarse)').matches;
const clamp=(v,a,b)=>v<a?a:v>b?b:v,sm=t=>t<=0?0:t>=1?1:t*t*(3-2*t),lerp=(a,b,t)=>a+(b-a)*t;

// ---------- what is on the strip ----------
/* Photo 01 leads the strip and is the last picture before the contact frame. ORDER is what follows behind it, nearest
   first. Only the first eight or so are on screen at a time, so each row has one of each kind: with the cat, white
   shirt, laughing, black and grey, close up, all black. A title card comes after every CARD_EVERY photos. To add a
   photo, drop 56.webp into assets/film/ and put 56 in the list. */
const ORDER=[14,46,35,11,54,28,21,38,
 12,48,30,22,50,31,18,43,
 15,45,51,5,49,37,25,32,
 13,47,36,7,53,39,16,41,
 34,9,55,20,2,3,52,23,
 42,8,19,10,26,33,4,44,
 17,6,24,29,27,40];
const CARD_EVERY=8;
const CARDS=[{bg:'#d97757',k:'H2O.AI',b:'Senior Engineer, QA',fg:'#101010'},{bg:'#101010',k:'SINCE 2020',b:'7 years',fg:'#f6d9c8'},
 {bg:'#f6d9c8',k:'BANKS',b:'TD Bank, CBA',fg:'#101010'},{bg:'#d97757',k:'AGENTS',b:'Tested before they ship',fg:'#101010'},{bg:'#101010',k:'CLOUDS',b:'AWS Azure GCP',fg:'#f6d9c8'},
 {bg:'#f6d9c8',k:'BECOMING',b:'A life planner',fg:'#101010'},{bg:'#d97757',k:'CLAUDE',b:'Certified Architect',fg:'#101010'}];
const photo=i=>({src:'assets/film/'+String(i).padStart(2,'0')+'.webp'}),BASE=[];
ORDER.forEach((p,i)=>{BASE.push(photo(p));if((i+1)%CARD_EVERY===0)BASE.push(CARDS[CARDS.length-1-(i+1)/CARD_EVERY])});
BASE.reverse().unshift(photo(1)); // the film runs lead first, so frame 0 is photo 01 and frame -1 is ORDER[0]
const N=BASE.length,ASPECT=1.5; // one frame is 1.5 strip-widths long
const FR=BASE;

// ---------- layout ----------
let vw=0,vh=0,dpr=1,narrow=false,worksTop=0,railRun=0,maxS=0,contactTop=0,stacked=false;
// offsets inside #page; unlike getBoundingClientRect these ignore transforms and reveal animations
function box(el){let x=0,y=0,e=el;while(e&&e!==page){x+=e.offsetLeft;y+=e.offsetTop;e=e.offsetParent}return{x,t:y,b:y+el.offsetHeight,h:el.offsetHeight}}

// ---------- guide path, in page space (x carries on by railRun after the rail) ----------
const DS=12;
let n=0,H0=76;
let rx,ry,rz,rt,hw,uu,kk,fl,vl;         // rest position, twist, half width, film coordinate in frames, stiffness, flip, veil
let d,v,a;                              // displacement, velocity, acceleration: [x,y,z,twist] per node
let tipMat=1,trav0=0;                   // film coordinate of the loose end; travel at the top of the page
let track=[];                          // the score: [scroll, page top, rail x, path node the loose end has reached]
function buildPath(){
  const W=vw,m=window.__mouth||{x:W*.56,y:vh*.5,h:narrow?80:160};
  const Hm=m.h*1.0;H0=narrow?clamp(W*.15,50,72):clamp(vh*.118,72,116);
  const P=[],keys=[];const add=(x,y,h=H0,grip=0,f=0)=>P.push([x,y,h,grip,f]);
  const key=(top,x=0,floor=0)=>keys.push({p:P.length-1,top,x,floor});
  const topMax=page.offsetHeight-vh,AT=.84; // how far down the screen the loose end leads
  // between crossings the film runs down the margin beside the text, tucked partly off the edge when the margin is thin
  const cr=W/2+Math.min(1180,W)/2-28,xr=Math.max(Math.min(cr+H0*.5+8,W-H0*.2),W-H0*.62),xl=W-xr,R=H0*(narrow?.8:1);
  // out of the slit, across, and down the open right side of the first screen
  const xh=W<=960?xr:W*.872;
  add(m.x-16,m.y,Hm,1);add(m.x+8,m.y,Hm,1);
  if(narrow){add(lerp(m.x,W,.5),m.y+4,Hm*.94);add(W*.9,m.y+vh*.13,Hm*.8);add(W-H0*.2,m.y+vh*.3,H0*1.05)}
  else{add(m.x+(W*.88-m.x)*.45,m.y+2,Hm*.96);add(W*.845,m.y+vh*.13,Hm*.82)}
  add(xh,vh*.88,H0*1.1);key(0,0,vh*.6);
  let X=0,last=vh*.88;
  const corner=(x,y,s,f,g)=>{ // from running down the margin to running across, or back
    const q=clamp((y-last)/2,24,R),leg=y-q-last,m=Math.floor(leg/160);for(let i=1;i<m;i++)add(x,last+leg*i/m,H0,.7,g); // keep long runs straight
    add(x,y-q,H0,.7,g);const k=P.length-1;add(x-s*q*.29,y-q*.29,H0,.7,f);add(x-s*q,y,H0,.5,f);return k};
  // falling behind the page: x follows a slow curve, the loose end stays low on the screen and the page keeps pace with it
  const fall=(y0,y1,x,a0,a1,flip)=>{const m=Math.max(4,Math.round((y1-y0)/140));
    for(let i=1;i<=m;i++){const t=i/m,y=lerp(y0,y1,t);add(X+x(t),y,H0,.4,flip&&t>.2&&t<.85?1:0);key(y-vh*lerp(a0,a1,sm(t*3-2)),X)}last=y1};
  // the case-study rail: the cards hang under one long level run, and the loose end pulls them along
  const ry0=worksTop+railY();
  fall(last,ry0-R*2.4,t=>lerp(xh,xl,sm(t)),AT,.45,true);
  keys.push({p:corner(xl,ry0,-1,0,0)+2,top:worksTop,x:0,floor:0});
  add(W*.5,ry0+4);key(worksTop,0,0);
  const run0=railRun+W*.36,k=Math.max(1,Math.round(run0/420));
  for(let i=1;i<k;i++)add(W*.5+run0*i/k,ry0+(i%2?-1:1)*(narrow?3:5),H0,.25);
  X=railRun;add(X+W*.86,ry0,H0,.2);key(worksTop,X,0);
  if(xr-R>W*.87)add(X+xr-R,ry0,H0,.5);add(X+xr-R*.24,ry0+R*.3,H0,.7);add(X+xr,ry0+R*1.1,H0,.7,1);last=ry0+R*1.1;
  // the page waits while the end drops past the cards, then the two go down together
  const y1=Math.max(last+R,worksTop+vh*AT);add(X+xr,y1,H0,.5);key(worksTop,X,vh*.3);last=y1;
  const y2=box(land).t+H0*.7-R*2.2,turns=2*Math.floor(Math.max(0,(y2-last)/(vh*1.7)-1)/2+.5)+1;
  fall(last,y2,t=>W/2+(xr-xl)/2*Math.cos(Math.PI*turns*t)*(turns>1?lerp(.5,1,Math.pow(Math.abs(2*t-1),3)):1),AT,.6);
  // ending: in from the left, over the top, then straight down the middle, widening as it falls toward the
  // viewer until it is the whole screen. The contact section is printed on the last frame.
  const L=box(land),C=box(contact),x0=X+W/2,y0=L.t+H0*.7,yv=L.t+L.h*(narrow?.36:.4),topL=C.t-vh;
  const flare=t=>t<=0?0:t>=1?1:1-Math.pow(1-Math.pow(t,1.7),1.3);
  keys.push({p:corner(X+xl,y0,-1,0,0),top:Math.min(topL,y0-vh*.42),x:X,floor:0});const topA=Math.min(topL,y0-vh*.42);
  add(X+W*.24,lerp(y0,yv,.26));key(lerp(topA,topL,.25),X);add(X+W*(narrow?.42:.44),lerp(y0,yv,.62));add(x0,yv,H0,.2);key(topL,X,vh*.5);
  for(let q=1;q<=4;q++)add(x0,lerp(yv,C.t,q/4),H0,.2+q*.2);
  add(x0,(C.t+C.b)/2,H0,1);add(x0,C.b+W*.95,H0,1);key(topL,X,vh*1.1);key(topMax,X,0);

  // spline, then even spacing
  const qx=[],qy=[],qh=[],qg=[],qf=[];let px=P[0][0],py=P[0][1],run=0;const at=[0];
  const push=(x,y,h,g,f)=>{qx.push(x);qy.push(y);qh.push(h);qg.push(g);qf.push(f)};push(...P[0]);
  for(let i=0;i<P.length-1;i++){
    const p0=P[Math.max(0,i-1)],p1=P[i],p2=P[i+1],p3=P[Math.min(P.length-1,i+2)];
    const len=Math.hypot(p2[0]-p1[0],p2[1]-p1[1])||1,st=Math.ceil(len/1.5);
    // tangents scaled to this segment, so a long run beside a short turn cannot overshoot
    const l0=Math.hypot(p1[0]-p0[0],p1[1]-p0[1])||len,l2=Math.hypot(p3[0]-p2[0],p3[1]-p2[1])||len;
    const T=(c)=>[((p1[c]-p0[c])/l0*len+(p2[c]-p1[c])/len*l0)/(l0+len)*len,((p2[c]-p1[c])/len*l2+(p3[c]-p2[c])/l2*len)/(l2+len)*len];
    const tx=T(0),ty=T(1);
    for(let s=1;s<=st;s++){const t=s/st,t2=t*t,t3=t2*t,A=2*t3-3*t2+1,B=t3-2*t2+t,C=3*t2-2*t3,D=t3-t2;
      const x=A*p1[0]+B*tx[0]+C*p2[0]+D*tx[1],y=A*p1[1]+B*ty[0]+C*p2[1]+D*ty[1];
      const e=Math.hypot(x-px,y-py);run+=e;px=x;py=y;
      while(run>=DS){run-=DS;const w=sm(t);push(x,y,lerp(p1[2],p2[2],w),lerp(p1[3],p2[3],w),t<.5?p1[4]:p2[4])}
    }
    at[i+1]=qx.length-1;
  }
  n=qx.length;
  const F=()=>new Float32Array(n);rx=F();ry=F();rz=F();rt=F();hw=F();uu=F();kk=F();fl=F();vl=F();
  d=new Float32Array(n*4);v=new Float32Array(n*4);a=new Float32Array(n*4);
  const blur=(q,r,it)=>{let z=Float64Array.from(q);for(let k=0;k<it;k++){const o=Float64Array.from(z);for(let i=1;i<n-1;i++){const w=Math.min(r,i,n-1-i);let s=0;for(let j=-w;j<=w;j++)s+=z[i+j];o[i]=s/(2*w+1)}z=o}return z};
  const bx=blur(qx,4,2),by=blur(qy,4,2),bh=blur(qh,8,2).map((h,i)=>i>n/2&&by[i]>yv&&Math.abs(bx[i]-x0)<W*.2?h+(W*1.012-H0)*flare((by[i]-yv)/(C.t-yv)):h),bf=blur(qf,9,2),cv=new Float64Array(n);
  for(let i=1;i<n-1;i++){const ax=bx[i]-bx[i-1],ay=by[i]-by[i-1],cx=bx[i+1]-bx[i],cy=by[i+1]-by[i];cv[i]=Math.atan2(ax*cy-ay*cx,ax*cx+ay*cy)/DS}
  const cs=blur(cv,10,2);
  for(let i=0;i<n;i++){
    const s=i*DS,big=H0*1.7/Math.max(H0*1.7,bh[i]),free=sm((s-40)/260)*(1-qg[i]*.6)*(big<1&&s>800?big*big*(1-qg[i]):1);
    rx[i]=bx[i];ry[i]=by[i];hw[i]=bh[i]/2;fl[i]=bf[i];
    // film cannot bend edgewise, so it banks into a turn; between turns it lies in a lazy wave
    rt[i]=clamp(cs[i]*bh[i]*.95,-.72,.72)*sm(s/160)+.2*Math.sin(s/210+.6)*free;
    rz[i]=bh[i]*.22*Math.sin(s/290)*free;
    kk[i]=lerp(52,1500,qg[i]*qg[i]*qg[i]);
    uu[i]=i?uu[i-1]+DS/(ASPECT*(hw[i]+hw[i-1])):0;
  }
  // how far back the strip sinks at each point: fully behind words, clear in the gaps between them
  const pr=page.getBoundingClientRect(),words=[];
  for(const el of $$('.hero,#cases,#work,#about,.end-after'+(stacked?',#works':''))){const w=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),g=document.createRange();
    while(w.nextNode())if(w.currentNode.data.trim()){g.selectNodeContents(w.currentNode);const b=g.getBoundingClientRect();if(b.width)words.push([b.left-pr.left,b.right-pr.left,b.top-pr.top,b.bottom-pr.top])}}
  const ab=$('.about h2');if(ab){const b=box(ab);words.push([b.x,b.x+190,b.t,b.t+20])} // its small label is generated by CSS, so it has no text node
  const vz=new Float64Array(n);
  for(let i=0;i<n;i++){const x=rx[i]-(ry[i]>worksTop+vh*.3?railRun:0),y=ry[i];if(y<vh*.12)continue;
    for(const b of words){const dy=Math.max(b[2]-y,y-b[3],0);if(dy>140)continue;const dx=Math.max(b[0]-x,x-b[1],0);vz[i]=Math.max(vz[i],1-sm((Math.hypot(Math.max(0,dx-hw[i]),dy)-hw[i]*.75-(narrow?18:20))/(narrow?34:48)))}}
  vl.set(blur(vz,3,2));
  // the frame line that ends up where the strip is well over half the screen wide: past it is the last frame,
  // blank film the contact section prints on, and it is also the leader the whole way down
  let iB=n-1;while(iB>0&&bh[iB-1]>W*.6)iB--;
  tipMat=1+uu[n-1]-uu[iB];
  let i0=0;while(i0<n-1&&uu[i0]<1.4)i0++;trav0=uu[i0]-tipMat;
  // the score. A stretch lasts as long as the page has to move, or as long as the film needs to run, whichever is more
  let s=0,q={top:0,x:0,node:i0};track=[[0,0,0,i0]];
  for(const k of keys){const node=Math.max(q.node,at[k.p]),top=clamp(k.top,q.top,topMax),x=k.x;
    const cam=top-q.top+Math.abs(x-q.x),film=(node-q.node)*DS/2.3;
    s+=reduce?cam:Math.max(cam,film,k.floor,1);track.push([s,top,x,node]);q={top,x,node}}
  maxS=Math.max(1,Math.round(s));track[track.length-1][0]=maxS;
}
const railY=()=>(narrow?64:70)+(narrow?clamp(vw*.15,50,72):clamp(vh*.118,72,116))/2;
const railBottom=()=>{let b=0;for(const c of rail.children)b=Math.max(b,box(c).b);return b};
// a phone's screen grows when its address bar slides away: lay out for the taller size, so the film always reaches the bottom
const tall=document.createElement('div');tall.style.cssText='position:fixed;top:0;left:0;width:0;height:100vh;height:100lvh;visibility:hidden;pointer-events:none';document.body.append(tall);
const screenH=()=>coarse?Math.max(innerHeight,tall.offsetHeight):innerHeight;
function layout(){
  vw=document.documentElement.clientWidth;vh=screenH();narrow=vw<=760;
  dpr=Math.min(devicePixelRatio||1,2);
  document.documentElement.style.setProperty('--railtop',Math.round(railY()*2-(narrow?64:70)+(narrow?14:24))+'px');
  intro.style.height=vh*1.45+'px';
  works.classList.remove('stack');works.style.height='auto';worksTop=box(works).t;
  // on a phone the cards are taller than the screen, and a pinned rail would hide their ends: stack them instead
  stacked=narrow||coarse&&railBottom()-worksTop>innerHeight;works.classList.toggle('stack',stacked);
  works.style.height=Math.max(vh,railBottom()-worksTop+24)+'px';
  railRun=stacked?0:Math.max(0,rail.scrollWidth-vw);
  contactTop=box(contact).t;
  buildPath();document.body.style.height=maxS+vh+'px';resizeGL();
}
// where the page, the rail and the loose end are at a scroll position
const pos={top:0,x:0,u:0};
function at(s){
  let a=0,b=track.length-1;while(b-a>1){const m=(a+b)>>1;if(track[m][0]<=s)a=m;else b=m}
  const p=track[a],q=track[b],t=clamp((s-p[0])/(q[0]-p[0]||1),0,1),e=reduce?t:lerp(t,sm(t),.6);
  const f=lerp(p[3],q[3],t),i=Math.min(n-2,Math.floor(f));
  pos.top=lerp(p[1],q[1],e);pos.x=lerp(p[2],q[2],e);pos.u=reduce?uu[n-1]:lerp(uu[i],uu[i+1],f-i);return pos;
}
// the first scroll position that shows a page top or a rail x
function when(c,val){let a=0,b=maxS;for(let i=0;i<24;i++){const m=(a+b)/2,q=at(m);if((c?q.x:q.top)>=val-.5)b=m;else a=m}return Math.ceil(b)}

// ---------- physics ----------
const SUB=1/240,C2=1000*1000,B2=9000*9000,CT2=800*800;
let lo=0,hi=0,acc=0,clock=0,energy=0,puff=0;
const ptr={x:0,y:0,vx:0,vy:0,on:0};
function range(cx,cy){
  const mx=vw*.12+H0*2,my=H0*2.4;let l=n,h=-1;
  for(let i=0;i<n;i++){const x=rx[i]-cx,y=ry[i]-cy;if(x>-mx&&x<vw+mx&&y>-my&&y<vh+my){if(i<l)l=i;h=i}}
  if(h<0){l=0;h=0}
  // anything that has left the screen goes back to rest
  for(let i=lo;i<=hi&&i<n;i++)if(i<l||i>h)for(let c=0;c<4;c++)d[i*4+c]=v[i*4+c]=0;
  lo=l;hi=h;
}
function simulate(dt,camVx,camVy,cx,cy){
  acc=Math.min(acc+dt,.05);
  const wy=700*Math.tanh(camVy/1500),wx=700*Math.tanh(camVx/1500),speed=Math.hypot(wx,wy);
  const iT=1/(DS*DS),iB=iT*iT,l=Math.max(2,lo),h=Math.min(n-3,hi);
  while(acc>=SUB){
    acc-=SUB;clock+=SUB;
    for(let i=l;i<=h;i++){
      const o=i*4,k=kk[i],loose=52/k;
      const px=rx[i]+d[o]-cx-ptr.x,py=ry[i]+d[o+1]-cy-ptr.y,r=hw[i]*2.2,near=ptr.on?Math.exp(-(px*px+py*py)/(r*r))*ptr.on:0;
      // eddies shed along the strip as air goes past it, stronger with speed
      const eddy=Math.sin(i*.085-clock*7.3)+.6*Math.sin(i*.043+clock*4.7);
      const fx=wx*1.1*loose+ptr.vx*near*5,fy=wy*2.6*loose+ptr.vy*near*5,fz=(speed*1.5*eddy-near*260)*loose,ft=(wy*.034+speed*.012*eddy+(ptr.vy*.03)*near)*loose;
      for(let c=0;c<4;c++){
        const j=o+c,e=d[j-4]+d[j+4]-2*d[j];
        if(c<3){const q=d[j-8]-4*d[j-4]+6*d[j]-4*d[j+4]+d[j+8];a[j]=C2*iT*e-B2*iB*q-k*d[j]-5.2*v[j]+(c===0?fx:c===1?fy:fz)}
        else a[j]=CT2*iT*e-(k+30)*d[j]-6.5*v[j]+ft;
      }
    }
    for(let j=l*4;j<h*4+4;j++){v[j]+=a[j]*SUB;d[j]+=v[j]*SUB}
    const dec=Math.exp(-SUB*9);ptr.vx*=dec;ptr.vy*=dec;
  }
  energy=0;for(let j=l*4;j<h*4+4;j++){const e=Math.abs(v[j])*((j&3)===3?60:1);if(e>energy)energy=e}
}

// ---------- WebGL ----------
const CELL_H=(coarse||innerWidth<=760)?256:384,CELL_W=CELL_H*ASPECT,LEVELS=6,FLOATS=14,CROSS=5;
let gl=null,prog,U={},vbo,tex,verts=new Float32Array(0),maxNodes=0,ibo;
const VS=`#version 300 es
precision highp float;
layout(location=0) in vec3 aC;layout(location=1) in vec3 aW;layout(location=2) in vec3 aN;layout(location=3) in vec4 aQ;layout(location=4) in float aV; // side, u, flip, half width; veil
uniform vec2 uView;uniform float uShadow;out float vS,vU,vH,vV;out vec3 vN,vP;
void main(){
  float s=aQ.x,h=aQ.w,cup=.07*min(1.,110./h);
  vec3 p=aC+aW*s*h*(1.+.16*uShadow)-aN*s*s*h*cup;            // film base has a slight curl across its width
  vN=normalize(aN+aW*s*2.*cup);vS=s;vU=aQ.y;vH=h;vV=aV;
  if(uShadow>.5){float lift=20.+max(0.,p.z)*.6;p.xy+=vec2(.22,.6)*lift*sqrt(h/50.);p.z=-60.;}
  vP=p;float w=(1500.-p.z)/1500.;
  vec2 c=(p.xy-uView*.5)/(uView*.5);gl_Position=vec4(c.x,-c.y,-p.z/4000.*w,w)*(60./h); // scaled by 1/width so holes and photos stay true where the strip widens
}`;
const FS=`#version 300 es
precision highp float;precision highp sampler2DArray;precision highp sampler2D;
in float vS,vU,vH,vV;in vec3 vN,vP;uniform sampler2DArray uTex;uniform sampler2D uEnd;uniform float uN,uTip,uShadow,uMix,uF0,uFl[96];uniform vec2 uView;out vec4 o;
float rbox(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
void main(){
  float px=1./max(vH,1.);                                       // one css pixel in half-widths
  float fromTip=(uTip-vU)*3.;                                   // distance to the free end, in half-widths
  if(uShadow>.5){float e=smoothstep(1.,.35,abs(vS))*smoothstep(-.05,.7,fromTip);o=vec4(.03,.02,.01,.15)*e*(1.-vV);return;}
  // outline: straight edges, and the half-width tongue a 35mm leader is cut to
  float edge=(1.-abs(vS))/max(fwidth(vS),max(.09*vV,1e-5));
  float tongue=mix(1.,-.05,smoothstep(1.75,1.35,fromTip));
  float a=clamp(edge+.5,0.,1.)*clamp((tongue-vS)/max(fwidth(vS),1e-5)+.5,0.,1.)*clamp(fromTip/max(fwidth(fromTip),1e-5)+.5,0.,1.);
  // sprocket holes, cut for real: eight to a frame on both edges
  float cell=3./8.;vec2 hp=vec2((fract(vU*8.)-.5)*cell,abs(vS)-.875);
  float hole=rbox(hp,vec2(.088,.052),.03);a*=clamp(hole/(px*(1.+5.*vV))+.5,0.,1.);
  if(a<.004)discard;
  float f=floor(vU),lx=vU-f,ly=vS*.5+.5,m=mod(f,uN),fl=uFl[int(clamp(f-uF0,0.,95.))];
  vec2 gx=vec2(dFdx(vU),dFdx(vS)*.5),gy=vec2(dFdy(vU),dFdy(vS)*.5);gx*=1.+5.*vV;gy*=1.+5.*vV; // out of focus when it is behind words
  // photos stay the right way up on runs in both directions: each one dissolves to its other way up while it is in the margin
  vec4 t=vec4(0.);if(fl<.999)t=textureGrad(uTex,vec3(lx,ly,m),gx,gy);
  if(fl>.001)t=mix(t,textureGrad(uTex,vec3(1.-lx,1.-ly,m),gx,gy),fl);
  if(f==0.&&uMix>.5&&fl<.001)t=textureGrad(uEnd,vec2(lx,ly),gx,gy); // the lead photo fills the screen at the end: same picture, more pixels
  float end=step(.9995,vU);if(end>.5)t=vec4(0.);                    // the last frame: the page prints on it
  vec3 col=mix(vec3(.075,.06,.05),t.rgb,t.a);
  vec3 N=normalize(vN),V=normalize(vec3(uView*.5-vP.xy,1500.-vP.z)),L=normalize(vec3(-.35,-.6,.95));
  float dif=max(dot(N,L),0.);col*=.36+.78*dif;float wide=clamp(140./vH,.25,1.);
  // a softbox reflected in the gloss: it stays with the room, so it slides along the film as it moves
  vec3 R=reflect(-V,N);float g=(R.x*.75-R.y*.8-.16)/.13;col+=wide*vec3(1.,.97,.92)*(.15*exp(-g*g)+.5*pow(max(dot(R,L),0.),70.));
  col+=.10*exp(-abs(hole)/(px*1.3))*vec3(1.,.9,.8);              // cut edge of the hole catches light
  col*=1.-.35*smoothstep(.93,1.,abs(vS));
  col=mix(col,vec3(.5,.47,.44),.35*vV);a*=mix(1.,.16,vV);
  o=vec4(col*a,a);
}`;
function initGL(){
  gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,depth:true,powerPreference:'high-performance'});
  if(!gl)return false;
  const sh=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);return x};
  prog=gl.createProgram();gl.attachShader(prog,sh(gl.VERTEX_SHADER,VS));gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS)){console.error('film strip shader',gl.getProgramInfoLog(prog),gl.getShaderInfoLog(gl.getAttachedShaders(prog)[1]));gl=null;return false}
  gl.useProgram(prog);for(const k of ['uView','uShadow','uTex','uN','uTip','uMix','uF0','uFl','uEnd'])U[k]=gl.getUniformLocation(prog,k);
  vbo=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
  let off=0;[3,3,3,4,1].forEach((c,i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,c,gl.FLOAT,false,FLOATS*4,off*4);off+=c});
  ibo=gl.createBuffer();maxNodes=0;
  tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D_ARRAY,tex);gl.texStorage3D(gl.TEXTURE_2D_ARRAY,LEVELS,gl.RGBA8,CELL_W,CELL_H,N);
  const P=gl.texParameteri.bind(gl,gl.TEXTURE_2D_ARRAY);P(gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);P(gl.TEXTURE_MAG_FILTER,gl.LINEAR);P(gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);P(gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  const an=gl.getExtension('EXT_texture_filter_anisotropic');if(an)P(an.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  // unit 1: the frame before the end is shown hundreds of pixels wide, so it gets a texture of its own
  gl.uniform1i(U.uEnd,1);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.activeTexture(gl.TEXTURE0);endHeld=endReady=false;
  gl.uniform1f(U.uN,N);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);gl.depthFunc(gl.LEQUAL);gl.clearColor(0,0,0,0);
  held.fill(null);return true;
}
function resizeGL(){
  if(!gl)return;const w=Math.round(vw*dpr),h=Math.round(vh*dpr);if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  canvas.style.width=vw+'px';canvas.style.height=vh+'px';gl.viewport(0,0,w,h);gl.uniform2f(U.uView,vw,vh);
  if(n>maxNodes){maxNodes=n;verts=new Float32Array(n*CROSS*FLOATS);gl.bufferData(gl.ARRAY_BUFFER,verts.byteLength,gl.DYNAMIC_DRAW);
    const ix=new Uint32Array((n-1)*(CROSS-1)*6);let q=0;for(let i=0;i<n-1;i++)for(let c=0;c<CROSS-1;c++){const p=i*CROSS+c;ix[q++]=p;ix[q++]=p+CROSS;ix[q++]=p+1;ix[q++]=p+1;ix[q++]=p+CROSS;ix[q++]=p+CROSS+1}
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ibo);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,ix,gl.STATIC_DRAW)}
}
const flips=new Float32Array(96);
function drawFilm(cx,cy,travel,tip){
  if(!gl)return;gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  let l=lo,h=hi;while(h>l&&uu[h-1]>tip)h--;if(h-l<1)return;
  let q=0;
  for(let i=l;i<=h;i++){
    const p=Math.max(0,i-1),r=Math.min(n-1,i+1),o=i*4;
    let tx=rx[r]+d[r*4]-rx[p]-d[p*4],ty=ry[r]+d[r*4+1]-ry[p]-d[p*4+1],tz=rz[r]+d[r*4+2]-rz[p]-d[p*4+2];
    const m=Math.hypot(tx,ty)||1,nx=-ty/m,ny=tx/m,sl=clamp(tz/m,-1,1);
    // the free end keeps the curl it had on the spool
    const e=clamp(1-(tip-uu[i])/1.1,0,1),curl=e*e*hw[i];
    const ph=rt[i]+d[o+3]+e*e*.25,c=Math.cos(ph),s=Math.sin(ph);
    const X=rx[i]+d[o]-cx,Y=ry[i]+d[o+1]-cy,Z=rz[i]+d[o+2]+curl*.9;
    let Nx=-nx*s-tx/m*(sl+e*.8)*c,Ny=-ny*s-ty/m*(sl+e*.8)*c,Nz=c;const nl=Math.hypot(Nx,Ny,Nz);Nx/=nl;Ny/=nl;Nz/=nl;
    for(let k=0;k<CROSS;k++){
      verts[q++]=X;verts[q++]=Y;verts[q++]=Z;verts[q++]=nx*c;verts[q++]=ny*c;verts[q++]=s;verts[q++]=Nx;verts[q++]=Ny;verts[q++]=Nz;
      verts[q++]=k/(CROSS-1)*2-1;verts[q++]=uu[i]-travel;verts[q++]=fl[i];verts[q++]=hw[i];verts[q++]=vl[i];
    }
  }
  gl.bufferSubData(gl.ARRAY_BUFFER,0,verts,0,q);
  const count=(h-l)*(CROSS-1)*6;gl.uniform1f(U.uTip,tip-travel);gl.uniform1f(U.uMix,endReady?1:0);
  // which way up each frame is, taken at its middle
  const f0=Math.floor(uu[l]-travel);let w=l;while(w>0&&uu[w]>f0+.5+travel)w--;
  for(let k=0;k<96;k++){const c=f0+k+.5+travel;while(w<n-1&&uu[w]<c)w++;flips[k]=fl[w]}
  gl.uniform1f(U.uF0,f0);gl.uniform1fv(U.uFl,flips);
  gl.disable(gl.DEPTH_TEST);gl.uniform1f(U.uShadow,1);gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0);
  gl.enable(gl.DEPTH_TEST);gl.uniform1f(U.uShadow,0);gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0);
}

// ---------- frames: painted once, uploaded one per tick with their own mip levels ----------
const held=new Array(N).fill(null),ready=[];let flying=0,fontsIn=false;
const mips=Array.from({length:LEVELS},(_,i)=>{const c=document.createElement('canvas');c.width=CELL_W>>i;c.height=CELL_H>>i;return c.getContext('2d',{willReadFrequently:true})});
function drawFrame(g,W,H,i,img){
  const f=FR[i];
  const b=g.createLinearGradient(0,0,0,H);b.addColorStop(0,'#1d1712');b.addColorStop(.5,'#120e0b');b.addColorStop(1,'#1d1712');g.fillStyle=b;g.fillRect(0,0,W,H);
  g.textAlign='left';g.fillStyle='rgba(217,137,63,.85)';g.font='600 '+H*.024+'px Inter,sans-serif';g.textBaseline='middle';
  g.fillText('MUNISH 400  \u25B8 '+(i+11)+'A',W*.08,H*.0165);g.fillText('SAFETY FILM',W*.08,H*.984);
  const x=W*.014,w=W-2*x,h=Math.min(w*9/16,H*.8),y=(H-h)/2;
  g.save();g.beginPath();g.roundRect?g.roundRect(x,y,w,h,H*.026):g.rect(x,y,w,h);g.clip();
  if(f.src){g.fillStyle='#2a1d17';g.fillRect(x,y,w,h);
    if(img){const s=Math.max(w/img.width,h/img.height);g.imageSmoothingQuality='high';g.drawImage(img,x+(w-img.width*s)/2,y+(h-img.height*s)/2,img.width*s,img.height*s)}}
  else{g.fillStyle=f.bg;g.fillRect(x,y,w,h);g.fillStyle=f.fg;g.textBaseline='alphabetic';
    g.globalAlpha=.7;g.font='600 '+h*.1+'px Inter,sans-serif';g.fillText(f.k,x+w*.07,y+h*.24);g.globalAlpha=1;
    const z=h*.25;g.font='italic 400 '+z+'px "Instrument Serif",serif';let cur='';const lines=[];
    for(const wd of f.b.split(' ')){const t=cur?cur+' '+wd:wd;if(g.measureText(t).width>w*.86&&cur){lines.push(cur);cur=wd}else cur=t}lines.push(cur);
    lines.forEach((t,j)=>g.fillText(t,x+w*.07,y+h*.55+j*z*.98))}
  g.restore();
}
function paint(i,img){
  drawFrame(mips[0],CELL_W,CELL_H,i,img);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  for(let k=0;k<LEVELS;k++){const m=mips[k].canvas;if(k){mips[k].imageSmoothingQuality='high';mips[k].drawImage(mips[k-1].canvas,0,0,m.width,m.height)}
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,k,0,0,i,m.width,m.height,1,gl.RGBA,gl.UNSIGNED_BYTE,m)}
}
// Frame 0 leads the strip all the way and is the last picture before the contact frame, where it is hundreds of
// pixels wide. Same photo, same framing as its cell in the array, painted from a larger file.
let endHeld=false,endReady=false;
function wantEnd(){
  if(endHeld||!fontsIn)return;endHeld=true;const im=new Image();im.src='assets/film/end.webp';
  im.decode().then(()=>{if(!gl)return;const c=document.createElement('canvas');c.height=coarse?768:1024;c.width=c.height*ASPECT;
    drawFrame(c.getContext('2d'),c.width,c.height,0,im);
    gl.activeTexture(gl.TEXTURE1);gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,c);gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.activeTexture(gl.TEXTURE0);endReady=true;wake()}).catch(()=>{});
}
// nearest to the screen first, a few requests at a time
function wantFrames(travel){
  if(!gl||!fontsIn)return;wantEnd();
  if(ready.length){const r=ready.shift();if(FR[r.i]===r.f){paint(r.i,r.img)}else held[r.i]=null;if(r.img&&r.img.close)r.img.close()}
  const mid=Math.round((uu[lo]+uu[Math.min(hi,n-1)])/2-travel);
  for(let k=0;k<=N&&flying<8;k++){
    const i=(((mid+(k&1?(k+1)>>1:-(k>>1)))%N)+N)%N,f=FR[i];if(held[i]===f)continue;held[i]=f;
    if(!f.src){ready.push({i,f,img:null});continue}
    flying++;const im=new Image();im.decoding='async';im.src=f.src;
    im.decode().then(()=>ready.push({i,f,img:im}),()=>ready.push({i,f,img:null})).finally(()=>{flying--;wake()});
  }
}

// ---------- the one clock ----------
let S=scrollY,Sv=0,trav=0,travV=0,raf=0,then=0,lastTop=0,lastX=0,camVx=0,camVy=0,lastNow=-1,lastInk=-1,fresh=true;
function tick(now){
  raf=0;const dt=then?clamp((now-then)/1000,.001,.05):1/60;then=now;
  const goal=clamp(scrollY,0,maxS);
  if(reduce||fresh){S=goal;Sv=0}
  else{const w=coarse?34:19,x=S-goal,k=(Sv+w*x)*dt,e=Math.exp(-w*dt);Sv=(Sv-w*k)*e;S=goal+(x+k)*e;if(Math.abs(S-goal)<.05&&Math.abs(Sv)<2){S=goal;Sv=0}}
  const {top,x,u}=at(S);
  // film transport has weight: it lags a flick of the wheel, then coasts and settles
  const tg=u-tipMat;
  if(reduce||fresh){trav=tg;travV=0}
  else{const w=11,z=.82,m=4,h=dt/m;for(let i=0;i<m;i++){travV+=(w*w*(tg-trav)-2*z*w*travV)*h;trav+=travV*h}}
  if(fresh){lastTop=top;lastX=x}
  const f=1-Math.exp(-dt*22);camVy+=((top-lastTop)/dt-camVy)*f;camVx+=((x-lastX)/dt-camVx)*f;lastTop=top;lastX=x;
  const moved=S!==lastNow||fresh;lastNow=S;fresh=false;
  range(x,top);
  if(reduce)energy=0;else simulate(dt,camVx,camVy,x,top);
  if(moved){
    page.style.transform='translate3d(0,'+(-top)+'px,0)';rail.style.transform='translate3d('+(-x)+'px,0,0)';
    canEl.style.transform='translate3d(0,'+(-top)+'px,0)';
    hint.style.opacity=clamp(1-S/(vh*.12),0,1);document.body.classList.toggle('atstart',S<vh*.14);
    if(window.__can)window.__can.show(top<vh);
    document.body.classList.toggle('onfilm',contactTop-top<vh*.45); // the nav drops its pale bar over the dark film
    dispatchEvent(new Event('pagemove'));
  }
  if(window.__can)window.__can.pay((trav-trav0)*ASPECT*hw[0]*2);
  const ink=reduce?1:sm((trav+tipMat-uu[n-1]+.45)/.35);if(ink!==lastInk){lastInk=ink;contact.style.opacity=ink} // words need film under them
  wantFrames(trav);
  drawFilm(x,top,trav,trav+tipMat);
  if(S!==goal||Math.abs(tg-trav)>.0008||Math.abs(travV)>.004||energy>1.2||ready.length||Math.hypot(ptr.vx,ptr.vy)>2)raf=requestAnimationFrame(tick);
  else{then=0;camVx=camVy=0}
}
function wake(){if(!raf)raf=requestAnimationFrame(tick)}
addEventListener('scroll',wake,{passive:true});
document.addEventListener('visibilitychange',()=>{then=0;wake()});
// brushing past the strip with a mouse moves it
if(!coarse&&!reduce)addEventListener('pointermove',e=>{const dx=e.clientX-ptr.x,dy=e.clientY-ptr.y;ptr.x=e.clientX;ptr.y=e.clientY;
  if(ptr.on&&Math.hypot(dx,dy)<200){ptr.vx=clamp(ptr.vx*.6+dx*14,-1400,1400);ptr.vy=clamp(ptr.vy*.6+dy*14,-1400,1400);
    for(let i=lo;i<=hi;i+=3)if(Math.hypot(rx[i]-lastX-ptr.x,ry[i]-lastTop-ptr.y)<hw[i]*3){wake();return}ptr.vx=ptr.vy=0}
  ptr.on=1},{passive:true});

// ---------- links: the page is moved by transform, so the browser cannot scroll to an anchor itself ----------
function scrollFor(el){
  const card=el.closest('.rail>*');if(card)return stacked?when(0,box(card).t-90):Math.max(when(0,worksTop),when(1,clamp(box(card).x-Math.max(28,(vw-1124)/2),0,railRun)));
  if(el.id==='top')return 0;if(el.closest('#contact'))return maxS;
  return clamp(when(0,box(el).t-(el.tagName==='SECTION'?200-parseFloat(getComputedStyle(el).paddingTop):vh*.3)),0,maxS);
}
function goTo(el,smooth){scrollTo({top:scrollFor(el),behavior:smooth&&!reduce?'smooth':'instant'})}
document.addEventListener('click',e=>{const l=e.target.closest&&e.target.closest('a[href^="#"]');if(!l||e.metaKey||e.ctrlKey)return;const el=document.getElementById(l.hash.slice(1));
  if(el){e.preventDefault();history.pushState(null,'',l.hash);goTo(el,true)}});
addEventListener('popstate',()=>{const el=location.hash?document.getElementById(location.hash.slice(1)):null;if(el)goTo(el,false)});
document.addEventListener('focusin',e=>{if(!page.contains(e.target)||!e.target.matches(':focus-visible'))return;const r=e.target.getBoundingClientRect();
  if(r.top<70||r.bottom>innerHeight||r.left<0||r.right>innerWidth)goTo(e.target,false)});

// ---------- start, and lay out again only when the layout really changed ----------
let lw=0,lh=0,lp=0,timer=0;
function relayout(force){
  const w=document.documentElement.clientWidth,h=screenH();
  // a phone hiding its address bar is not a resize
  if(!force&&w===lw&&Math.abs(h-lh)<(coarse?140:1)&&Math.abs(page.offsetHeight-lp)<2)return;
  if(window.__can&&(w!==lw||h!==lh))window.__can.resize();
  lw=w;lh=h;layout();lp=page.offsetHeight;fresh=true;wake();
}
const later=()=>{clearTimeout(timer);timer=setTimeout(relayout,120)};
document.body.classList.toggle('nofilm',!initGL());
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();gl=null});
canvas.addEventListener('webglcontextrestored',()=>{if(initGL()){resizeGL();wake()}});
relayout(true);
addEventListener('resize',later);addEventListener('load',()=>{relayout();const el=location.hash.length>1&&document.getElementById(location.hash.slice(1));if(el)goTo(el,false)});
if(window.ResizeObserver)new ResizeObserver(later).observe(page);
const go=()=>{if(!fontsIn){fontsIn=true;relayout();wake()}};
if(document.fonts)Promise.all([document.fonts.load('600 16px Inter'),document.fonts.load('italic 400 40px "Instrument Serif"')]).then(go,go);
setTimeout(go,2500);
window.__film={get lo(){return lo},get hi(){return hi},get n(){return n},get idle(){return !raf},get energy(){return energy},get max(){return maxS},get track(){return track},get tip(){const u=trav+tipMat;let i=0;while(i<n-1&&uu[i]<u)i++;return[rx[i]+d[i*4]-lastX,ry[i]+d[i*4+1]-lastTop,hw[i]]},get trav(){return trav},
  get veil(){return vl},get pts(){const o=[];for(let i=lo;i<=hi;i+=4)o.push([rx[i]+d[i*4]-lastX,ry[i]+d[i*4+1]-lastTop,hw[i]*Math.cos(rt[i]+d[i*4+3]),vl[i],uu[i]<=trav+tipMat]);return o}};
})();
