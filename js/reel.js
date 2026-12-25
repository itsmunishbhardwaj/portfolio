/* Film strip: one long 35mm strip that leaves the canister and runs through the whole page.

   One clock. Native scroll is eased once, and that single value moves the page, the case-study rail,
   the canister and the film in the same frame, so nothing slides against anything else.

   The strip is a ribbon in 3D, drawn with WebGL2. It hangs on a guide path laid through the gaps in
   the page, held firmly where it turns (off screen, like rollers) and loosely in between. Each point
   on it is a small mass, simulated as a tensioned beam:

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
/* His photos in his order, with a title card after every CARD_EVERY of them. To add photos, drop
   56.webp and so on into assets/film/ and raise PHOTO_COUNT. */
const PHOTO_COUNT=55,CARD_EVERY=8;
const CARDS=[{bg:'#d97757',k:'H2O.AI',b:'Senior Engineer, QA',fg:'#101010'},{bg:'#101010',k:'SINCE 2020',b:'7 years',fg:'#f6d9c8'},
 {bg:'#f6d9c8',k:'BANKS',b:'TD Bank, CBA',fg:'#101010'},{bg:'#d97757',k:'AGENTS',b:'Tested before they ship',fg:'#101010'},{bg:'#101010',k:'CLOUDS',b:'AWS Azure GCP',fg:'#f6d9c8'},
 {bg:'#f6d9c8',k:'BECOMING',b:'A life planner',fg:'#101010'},{bg:'#d97757',k:'CLAUDE',b:'Certified Architect',fg:'#101010'}];
const BASE=[{src:'assets/munish-portrait.jpg'}];
for(let i=1,c=0;i<=PHOTO_COUNT;i++){BASE.push({src:'assets/film/'+String(i).padStart(2,'0')+'.webp'});if(i%CARD_EVERY===0&&c<CARDS.length)BASE.push(CARDS[c++])}
const N=BASE.length,LEADER=.62,ASPECT=1.5; // one frame is 1.5 strip-widths long
let FR=BASE.slice();

// ---------- layout ----------
let vw=0,vh=0,dpr=1,narrow=false,hold=0,worksTop=0,railRun=0,maxS=0,contactTop=0,stacked=false;
const bend=d=>d<=-80?0:d>=80?d:(d+80)*(d+80)/320; // 80px corner between scrolling down and sideways
const railAt=t=>bend(t-worksTop)-bend(t-worksTop-railRun);
// offsets inside #page; unlike getBoundingClientRect these ignore transforms and reveal animations
function box(el){let x=0,y=0,e=el;while(e&&e!==page){x+=e.offsetLeft;y+=e.offsetTop;e=e.offsetParent}return{x,t:y,b:y+el.offsetHeight,h:el.offsetHeight}}

// ---------- guide path, in page space (x carries on by railRun after the rail) ----------
const DS=12;
let n=0,H0=76;
let rx,ry,rz,rt,hw,uu,kk,fl;            // rest position, twist, half width, film coordinate in frames, stiffness, flip
let d,v,a;                              // displacement, velocity, acceleration: [x,y,z,twist] per node
let feed=0,slope=0,tipU0=0;
function buildPath(){
  const W=vw,m=window.__mouth||{x:W*.56,y:vh*.5,h:narrow?80:160};
  const Hm=m.h*1.0;H0=narrow?clamp(W*.15,50,72):clamp(vh*.118,72,116);
  const P=[];const add=(x,y,h=H0,grip=0,f=0)=>P.push([x,y,h,grip,f]);
  const out=H0*1.1;
  const hero=box($('.hero'));
  // out of the slit, across, and down the open right side of the first screen
  add(m.x-16,m.y,Hm,1);add(m.x+8,m.y,Hm,1);
  if(narrow){add(lerp(m.x,W,.5),m.y+4,Hm*.94);add(W*.9,m.y+vh*.13,Hm*.8);add(W-H0*.2,m.y+vh*.34,H0*1.05);add(W-H0*.02,vh*1.05);add(W+H0*.05,hero.t+hero.h*.5)}
  else{add(m.x+(W*.88-m.x)*.45,m.y+2,Hm*.96);add(W*.845,m.y+vh*.13,Hm*.82);add(W*.885,m.y+vh*.4,H0*1.2);add(W*.865,vh*1.2,H0*1.06);add(W*.885,hero.t+hero.h*.34);add(W*.865,hero.t+hero.h*.6)}
  let side=1,X=0,last=0;
  // cross the page inside a clear band, leave it, turn round off screen, come back lower down
  const turn=(y1,y2,h,f0)=>{const s=side,ex=X+(s>0?W+out:-out),r=clamp((y2-y1)/2,H0*.8,H0*2.6);
    add(ex+s*r*.75,y1+(y2-y1)*.18,h,1,f0);add(ex+s*r,(y1+y2)/2,h,1,f0?0:1);add(ex+s*r*.75,y1+(y2-y1)*.82,h,1,f0?0:1)};
  const cross=(t,b)=>{const c=(t+b)/2,am=clamp((b-t-H0)/2-8,0,narrow?26:44),f=side>0?1:0,at=q=>X+(side>0?W*(1-q):W*q);
    const y0=c-am;turn(last,y0,H0,f?0:1);
    add(X+(side>0?W+out:-out),y0,H0,1,f);add(at(.27),c+am*.55,H0,0,f);add(at(.64),c-am*.5,H0,0,f);
    add(X+(side>0?-out:W+out),c+am,H0,1,f);last=c+am;side=-side};
  const facts=$('.facts')?box($('.facts')).b:hero.b,cases=box($('#cases .kick')).t;
  last=Math.min(hero.t+hero.h*.86,facts-H0);
  add(W+out,last,H0,1);
  cross(facts,cases);
  // the case-study rail: the cards hang under one long level run
  const ry0=worksTop+railY();
  turn(last,ry0,H0,1);add(-out,ry0,H0,1,0);
  const span=railRun+W,k=Math.max(3,Math.round(span/420));
  for(let i=1;i<k;i++)add(span*i/k,ry0+(i%2?1:-1)*(narrow?3:5),H0,.25,0);
  X=railRun;add(X+W+out,ry0,H0,1,0);last=ry0;side=1;
  const wb=box(works).b;
  cross(Math.max(railBottom(),wb-H0),box($('#work .kick')).t);
  const jobs=$$('.tl .job');
  for(let i=1;i<jobs.length;i++)cross(box(jobs[i-1]).b,box(jobs[i].firstElementChild).t);
  cross(box(jobs[jobs.length-1]).b,box($('#about .about')).t);
  cross(box($('#about .about')).b,box($('.skills')).t);
  cross(box($('.skills')).b,box($('.end-after h3')).t);
  // landing: the strip comes toward the viewer and settles just above the contact frame
  const L=box(land),HL=narrow?W*.44:clamp(W*.21,190,330),yl=L.b-HL*.5-46,f=side>0?1:0,o2=HL*1.1;
  turn(last,L.t+H0*1.4,H0*1.05,f?0:1);
  const at=q=>X+(side>0?W*(1-q):W*q);
  add(at(-.12),L.t+H0*1.4,H0*1.1,1,f);add(at(.2),lerp(L.t,yl,.78),lerp(H0,HL,.62),0,f);
  add(at(.5),yl,HL,.4,f);const iMid=P.length-1;add(at(.8),yl+6,HL*1.06,.3,f);add(side>0?X-o2:X+W+o2,yl-10,HL*1.1,1,f);add(side>0?X-o2*3:X+W+o2*3,yl-10,HL*1.1,1,f);

  // spline, then even spacing
  const qx=[],qy=[],qh=[],qg=[],qf=[];let px=P[0][0],py=P[0][1],run=0,midAt=0;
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
    if(i+1===iMid)midAt=qx.length-1;
  }
  n=qx.length;
  const F=()=>new Float32Array(n);rx=F();ry=F();rz=F();rt=F();hw=F();uu=F();kk=F();fl=F();
  d=new Float32Array(n*4);v=new Float32Array(n*4);a=new Float32Array(n*4);
  const blur=(q,r,it)=>{let z=Float64Array.from(q);for(let k=0;k<it;k++){const o=Float64Array.from(z);for(let i=1;i<n-1;i++){const w=Math.min(r,i,n-1-i);let s=0;for(let j=-w;j<=w;j++)s+=z[i+j];o[i]=s/(2*w+1)}z=o}return z};
  const bx=blur(qx,4,2),by=blur(qy,4,2),bh=blur(qh,8,2),cv=new Float64Array(n);
  for(let i=1;i<n-1;i++){const ax=bx[i]-bx[i-1],ay=by[i]-by[i-1],cx=bx[i+1]-bx[i],cy=by[i+1]-by[i];cv[i]=Math.atan2(ax*cy-ay*cx,ax*cx+ay*cy)/DS}
  const cs=blur(cv,10,2);
  for(let i=0;i<n;i++){
    const s=i*DS,free=sm((s-40)/260)*(1-qg[i]*.6);
    rx[i]=bx[i];ry[i]=by[i];hw[i]=bh[i]/2;fl[i]=qf[i];
    // film cannot bend edgewise, so it banks into a turn; between turns it lies in a lazy wave
    rt[i]=clamp(cs[i]*bh[i]*.95,-.72,.72)*sm(s/160)+.2*Math.sin(s/210+.6)*free;
    rz[i]=bh[i]*.22*Math.sin(s/290)*free;
    kk[i]=lerp(52,1500,qg[i]*qg[i]*qg[i]);
    uu[i]=i?uu[i-1]+DS/(ASPECT*(hw[i]+hw[i-1])):0;
  }
  // intro: enough film leaves the can during the hold for its end to clear the screen
  let iOff=0;while(iOff<n-1&&!(ry[iOff]>vh+H0*1.5))iOff++;
  tipU0=1+LEADER;feed=uu[iOff];
  // after that the film keeps running, slowly, and stops with a frame centred over the contact box
  const rough=feed+.0016*(maxS-hold),mid=uu[midAt]-rough,fr=Math.round(mid-.5);
  slope=(uu[midAt]-(fr+.5)-feed)/Math.max(1,maxS-hold);
  const at0=((fr%N)+N)%N,fr2=BASE.slice();
  if(fr2[at0].src){const c=fr2.findIndex(f=>f.k==='AGENTS');[fr2[c],fr2[at0]]=[fr2[at0],fr2[c]]}
  FR=fr2;
}
const railY=()=>(narrow?64:70)+(narrow?clamp(vw*.15,50,72):clamp(vh*.118,72,116))/2;
const railBottom=()=>{let b=0;for(const c of rail.children)b=Math.max(b,box(c).b);return b};
function layout(){
  vw=document.documentElement.clientWidth;vh=innerHeight;narrow=vw<=760;
  dpr=Math.min(devicePixelRatio||1,2);
  document.documentElement.style.setProperty('--railtop',Math.round(railY()*2-(narrow?64:70)+(narrow?14:24))+'px');
  hold=reduce?0:vh*1.1;intro.style.height=vh*1.45+'px';
  works.classList.remove('stack');works.style.height='auto';worksTop=box(works).t;
  // on a phone the cards are taller than the screen, and a pinned rail would hide their ends: stack them instead
  stacked=narrow&&railBottom()-worksTop>vh;works.classList.toggle('stack',stacked);
  works.style.height=Math.max(vh,railBottom()-worksTop+24)+'px';
  railRun=stacked?0:Math.max(0,rail.scrollWidth-vw);
  const total=hold+railRun+page.offsetHeight;document.body.style.height=total+'px';
  maxS=Math.max(1,total-vh);contactTop=box(contact).t;
  buildPath();resizeGL();
}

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
const CELL_H=(coarse||innerWidth<=760)?256:384,CELL_W=CELL_H*ASPECT,LEVELS=6,FLOATS=13,CROSS=5;
let gl=null,prog,U={},vbo,tex,verts=new Float32Array(0),maxNodes=0,ibo;
const VS=`#version 300 es
precision highp float;
layout(location=0) in vec3 aC;layout(location=1) in vec3 aW;layout(location=2) in vec3 aN;layout(location=3) in vec4 aQ; // side, u, flip, half width
uniform vec2 uView;uniform float uShadow;out float vS,vU,vF,vH;out vec3 vN,vP;
void main(){
  float s=aQ.x,h=aQ.w,cup=.07;
  vec3 p=aC+aW*s*h*(1.+.16*uShadow)-aN*s*s*h*cup;            // film base has a slight curl across its width
  vN=normalize(aN+aW*s*2.*cup);vS=s;vU=aQ.y;vF=aQ.z;vH=h;
  if(uShadow>.5){float lift=20.+max(0.,p.z)*.6;p.xy+=vec2(.22,.6)*lift*sqrt(h/50.);p.z=-60.;}
  vP=p;float w=(1500.-p.z)/1500.;
  vec2 c=(p.xy-uView*.5)/(uView*.5);gl_Position=vec4(c.x,-c.y,-p.z/4000.*w,w);
}`;
const FS=`#version 300 es
precision highp float;precision highp sampler2DArray;
in float vS,vU,vF,vH;in vec3 vN,vP;uniform sampler2DArray uTex;uniform float uN,uTip,uShadow;uniform vec2 uView;out vec4 o;
float rbox(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
void main(){
  float px=1./max(vH,1.);                                       // one css pixel in half-widths
  float fromTip=(uTip-vU)*3.;                                   // distance to the free end, in half-widths
  if(uShadow>.5){float e=smoothstep(1.,.35,abs(vS))*smoothstep(-.05,.7,fromTip);o=vec4(.03*e,.02*e,.01*e,.15*e);return;}
  // outline: straight edges, and the half-width tongue a 35mm leader is cut to
  float edge=(1.-abs(vS))/max(fwidth(vS),1e-5);
  float tongue=mix(1.,-.05,smoothstep(1.75,1.35,fromTip));
  float a=clamp(edge+.5,0.,1.)*clamp((tongue-vS)/max(fwidth(vS),1e-5)+.5,0.,1.)*clamp(fromTip/max(fwidth(fromTip),1e-5)+.5,0.,1.);
  // sprocket holes, cut for real: eight to a frame on both edges
  float cell=3./8.;vec2 hp=vec2((fract(vU*8.)-.5)*cell,abs(vS)-.875);
  float hole=rbox(hp,vec2(.088,.052),.03);a*=clamp(hole/(px)+.5,0.,1.);
  if(a<.004)discard;
  float f=floor(vU),lx=vU-f,ly=vS*.5+.5;if(vF>.5){lx=1.-lx;ly=1.-ly;}
  vec2 gx=vec2(dFdx(vU),dFdx(vS)*.5),gy=vec2(dFdy(vU),dFdy(vS)*.5);
  vec4 t=textureGrad(uTex,vec3(lx,ly,mod(f,uN)),gx,gy);if(uTip<1e6&&f>=1.)t=vec4(0.);                                // clear leader ahead of the first frame
  vec3 col=mix(vec3(.075,.06,.05),t.rgb,t.a);
  vec3 N=normalize(vN),V=normalize(vec3(uView*.5-vP.xy,1500.-vP.z)),L=normalize(vec3(-.35,-.6,.95));
  float dif=max(dot(N,L),0.);col*=.36+.78*dif;
  // a softbox reflected in the gloss: it stays with the room, so it slides along the film as it moves
  vec3 R=reflect(-V,N);float g=(R.x*.75-R.y*.8-.16)/.13;col+=vec3(1.,.97,.92)*(.15*exp(-g*g)+.5*pow(max(dot(R,L),0.),70.));
  col+=.10*exp(-abs(hole)/(px*1.3))*vec3(1.,.9,.8);              // cut edge of the hole catches light
  col*=1.-.35*smoothstep(.93,1.,abs(vS));
  o=vec4(col*a,a);
}`;
function initGL(){
  gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,depth:true,powerPreference:'high-performance'});
  if(!gl)return false;
  const sh=(t,s)=>{const x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);return x};
  prog=gl.createProgram();gl.attachShader(prog,sh(gl.VERTEX_SHADER,VS));gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS)){console.error('film strip shader',gl.getProgramInfoLog(prog),gl.getShaderInfoLog(gl.getAttachedShaders(prog)[1]));gl=null;return false}
  gl.useProgram(prog);for(const k of ['uView','uShadow','uTex','uN','uTip'])U[k]=gl.getUniformLocation(prog,k);
  vbo=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vbo);
  let off=0;[3,3,3,4].forEach((c,i)=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,c,gl.FLOAT,false,FLOATS*4,off*4);off+=c});
  ibo=gl.createBuffer();maxNodes=0;
  tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D_ARRAY,tex);gl.texStorage3D(gl.TEXTURE_2D_ARRAY,LEVELS,gl.RGBA8,CELL_W,CELL_H,N);
  const P=gl.texParameteri.bind(gl,gl.TEXTURE_2D_ARRAY);P(gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);P(gl.TEXTURE_MAG_FILTER,gl.LINEAR);P(gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);P(gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  const an=gl.getExtension('EXT_texture_filter_anisotropic');if(an)P(an.TEXTURE_MAX_ANISOTROPY_EXT,Math.min(8,gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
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
      verts[q++]=k/(CROSS-1)*2-1;verts[q++]=uu[i]-travel;verts[q++]=fl[i];verts[q++]=hw[i];
    }
  }
  gl.bufferSubData(gl.ARRAY_BUFFER,0,verts,0,q);
  const count=(h-l)*(CROSS-1)*6;gl.uniform1f(U.uTip,tip-travel);
  gl.disable(gl.DEPTH_TEST);gl.uniform1f(U.uShadow,1);gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0);
  gl.enable(gl.DEPTH_TEST);gl.uniform1f(U.uShadow,0);gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0);
}

// ---------- frames: painted once, uploaded one per tick with their own mip levels ----------
const held=new Array(N).fill(null),ready=[];let flying=0,fontsIn=false;
const mips=Array.from({length:LEVELS},(_,i)=>{const c=document.createElement('canvas');c.width=CELL_W>>i;c.height=CELL_H>>i;return c.getContext('2d',{willReadFrequently:true})});
function paint(i,img){
  const g=mips[0],W=CELL_W,H=CELL_H,f=FR[i];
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
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  for(let k=0;k<LEVELS;k++){const m=mips[k].canvas;if(k){mips[k].imageSmoothingQuality='high';mips[k].drawImage(mips[k-1].canvas,0,0,m.width,m.height)}
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,k,0,0,i,m.width,m.height,1,gl.RGBA,gl.UNSIGNED_BYTE,m)}
}
// nearest to the screen first, a few requests at a time
function wantFrames(travel){
  if(!gl||!fontsIn)return;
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
let S=scrollY,Sv=0,trav=0,travV=0,raf=0,then=0,lastTop=0,lastX=0,camVx=0,camVy=0,lastNow=-1,fresh=true;
const travelFor=s=>s<=hold?feed*(hold?s/hold:1):feed+slope*(s-hold);
function tick(now){
  raf=0;const dt=then?clamp((now-then)/1000,.001,.05):1/60;then=now;
  const goal=clamp(scrollY,0,maxS);
  if(reduce||fresh){S=goal;Sv=0}
  else{const w=coarse?34:19,x=S-goal,k=(Sv+w*x)*dt,e=Math.exp(-w*dt);Sv=(Sv-w*k)*e;S=goal+(x+k)*e;if(Math.abs(S-goal)<.05&&Math.abs(Sv)<2){S=goal;Sv=0}}
  const t=Math.max(0,S-hold),x=railAt(t),top=t-x;
  // film transport has weight: it lags a flick of the wheel, then coasts and settles
  const tg=travelFor(S);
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
    const p=clamp((vh*.98-(contactTop-top))/(vh*.6),0,1);
    contact.style.transform=p>=1?'none':'perspective(1400px) rotateX('+((1-sm(p))*(reduce?0:30)).toFixed(2)+'deg)';
    dispatchEvent(new Event('pagemove'));
  }
  if(window.__can)window.__can.pay(trav*ASPECT*hw[0]*2);
  wantFrames(trav);
  drawFilm(x,top,trav,S>=hold*.985?1e9:tipU0+trav);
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
  const card=el.closest('.rail>*');if(card&&stacked)return clamp(hold+box(card).t-90,0,maxS);if(card)return hold+worksTop+clamp(box(card).x-Math.max(28,(vw-1124)/2),0,railRun);
  if(el.id==='top')return 0;
  const t=box(el).t-(el.id==='contact'?0:el.tagName==='SECTION'?200-parseFloat(getComputedStyle(el).paddingTop):vh*.3);
  return clamp(hold+t+(t>worksTop?railRun:0),0,maxS);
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
  const w=document.documentElement.clientWidth,h=innerHeight;
  // a phone hiding its address bar is not a resize
  if(!force&&w===lw&&Math.abs(h-lh)<(coarse?140:1)&&Math.abs(page.offsetHeight-lp)<2)return;
  if(window.__can&&(w!==lw||h!==lh))window.__can.resize();
  lw=w;lh=h;layout();lp=page.offsetHeight;fresh=true;wake();
}
const later=()=>{clearTimeout(timer);timer=setTimeout(relayout,120)};
initGL();
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();gl=null});
canvas.addEventListener('webglcontextrestored',()=>{if(initGL()){resizeGL();wake()}});
relayout(true);
addEventListener('resize',later);addEventListener('load',()=>{relayout();const el=location.hash.length>1&&document.getElementById(location.hash.slice(1));if(el)goTo(el,false)});
if(window.ResizeObserver)new ResizeObserver(later).observe(page);
const go=()=>{if(!fontsIn){fontsIn=true;relayout();wake()}};
if(document.fonts)Promise.all([document.fonts.load('600 16px Inter'),document.fonts.load('italic 400 40px "Instrument Serif"')]).then(go,go);
setTimeout(go,2500);
window.__film={get lo(){return lo},get hi(){return hi},get n(){return n},get idle(){return !raf},get energy(){return energy},get max(){return maxS},get hold(){return hold},
  get pts(){const o=[];for(let i=lo;i<=hi;i+=4)o.push([rx[i]+d[i*4]-lastX,ry[i]+d[i*4+1]-lastTop,hw[i]*Math.cos(rt[i]+d[i*4+3])]);return o}};
})();
