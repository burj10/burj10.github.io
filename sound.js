// أصوات الموقع: كلها مولّدة بالكود بدون ملفات صوت، وتتجهز هنا برا الصفحة عشان ما تعلق
// city: مدينة نايمة (تتكرر)، buzz: أزيز اللمبة مع رمشتها، whoosh: هبّة هواء مع انفتاح البرج
{
  const TAU=Math.PI*2,SR=32000;
  const rng=s=>()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
  const buf=sec=>[new Float32Array(Math.round(sec*SR)),new Float32Array(Math.round(sec*SR))],mono=sec=>new Float32Array(Math.round(sec*SR));
  const clamp=(x,a=0,b=1)=>x<a?a:x>b?b:x,smooth=x=>{x=clamp(x);return x*x*(3-2*x)};
  // فلتر: نوعه lp أو hp أو bp، والتردد رقم ثابت أو دالة مع الوقت
  function filt(x,type,f,q=.707){
    const y=new Float32Array(x.length);let a=0,b=0,c=0,d=0,b0,b1,b2,a1,a2;
    for(let i=0;i<x.length;i++){
      if(i%32===0){const w=TAU*Math.min(typeof f==='function'?f(i/SR):f,SR*.45)/SR,s=Math.sin(w),k=Math.cos(w),al=s/(2*q),n=1+al;a1=-2*k/n;a2=(1-al)/n;if(type==='lp'){b0=b2=(1-k)/2/n;b1=(1-k)/n}else if(type==='hp'){b0=b2=(1+k)/2/n;b1=-(1+k)/n}else{b0=al/n;b1=0;b2=-al/n}}
      const v=b0*x[i]+b1*a+b2*b-a1*c-a2*d;b=a;a=x[i];d=c;c=v;y[i]=v}
    return y}
  const noise=(sec,r)=>{const x=mono(sec);for(let i=0;i<x.length;i++)x[i]=r()*2-1;return x};
  // يضيف صوت على المسار عند وقت معين، وإذا طلع عن آخره يكمل من أوله (عشان التكرار ما ينسمع)
  function mix(o,x,at=0,g=1,pan=0,loop){const n=o[0].length,s=Math.round(at*SR),l=g*Math.cos((pan+1)*Math.PI/4)*1.414,r=g*Math.sin((pan+1)*Math.PI/4)*1.414;for(let i=0;i<x.length;i++){let k=s+i;if(loop)k=(k%n+n)%n;else if(k<0||k>=n)continue;o[0][k]+=x[i]*l;o[1][k]+=x[i]*r}}
  const tone=(sec,f)=>{const x=mono(sec);for(let i=0;i<x.length;i++)x[i]=f(i/SR,i);return x};
  // ضجيج يتكرر بدون فاصل
  const loopNoise=(sec,r,fn)=>{const n=Math.round(sec*SR),f=Math.round(.8*SR),x=fn(noise(sec+.8,r)),y=x.slice(f,f+n);for(let i=0;i<f;i++){const t=i/f;y[n-f+i]=y[n-f+i]*Math.cos(t*Math.PI/2)+x[i]*Math.sin(t*Math.PI/2)}return y};
  // صدى
  function room(o,wet,size=1,damp=.35,loop){
    const n=o[0].length,out=[o[0].slice(),o[1].slice()],C=[[1116,1188,1277,1356],[1139,1211,1300,1379]],A=[225,556];
    for(const c of[0,1]){const x=o[c],W=new Float32Array(n);
      for(const d0 of C[c]){const d=Math.round(d0*size*SR/44100),b=new Float32Array(d);let p=0,lp=0;for(let pass=loop?0:1;pass<2;pass++)for(let i=0;i<n;i++){const y=b[p];lp=y*(1-damp)+lp*damp;b[p]=x[i]+lp*.8;p=p+1===d?0:p+1;if(pass)W[i]+=y*.25}}
      let w=W;for(const d0 of A){const d=Math.round(d0*SR/44100),b=new Float32Array(d),y=new Float32Array(n);let p=0;for(let pass=loop?0:1;pass<2;pass++)for(let i=0;i<n;i++){const v=b[p],q=w[i]+v*.5;b[p]=q;p=p+1===d?0:p+1;if(pass)y[i]=v-q*.5}w=y}
      for(let i=0;i<n;i++)out[c][i]+=w[i]*wet}
    return out}
  const level=(o,pk)=>{let m=0;for(const c of o)for(const v of c)m=Math.max(m,Math.abs(v));const g=pk/(m||1);for(const c of o)for(let i=0;i<c.length;i++)c[i]*=g;return o};
  const fade=(o,a,b)=>{const n=o[0].length,A=a*SR,B=b*SR;for(const c of o)for(let i=0;i<n;i++)c[i]*=Math.min(1,i/A,(n-1-i)/B);return o};

  const pulse=(f,d)=>tone(d,t=>{const x=t/d,e=Math.sin(Math.PI*Math.pow(x,.7))**2;return e*(Math.sin(TAU*f*t*(1+.006*(1-x)))+.05*Math.sin(TAU*2*f*t))});
  // صرصور: نبضات قصيرة ورا بعض ثم سكتة
  function cricket(o,sec,r,{f,rate,n=3,gap=.033,d=.021,g,pan,rest=0}){
    const N=Math.round(rate*sec),p=pulse(f,d);let skip=0;
    for(let k=0;k<N;k++){if(skip>0){skip--;continue}if(rest&&r()<rest)skip=2+Math.floor(r()*5);const at=(k+.12*(r()-.5))*sec/N,a=g*(.8+.2*r());for(let j=0;j<n;j++)mix(o,p,at+j*gap,a*[.55,.85,1,.9,.75][j],pan,1)}}
  // مدينة نايمة
  function city(){const S=22,r=rng(9),o=buf(S);for(const c of[-1,1]){mix(o,loopNoise(S,r,x=>filt(filt(x,'lp',260),'hp',60)),0,2.2,c*.8,1);mix(o,loopNoise(S,r,x=>filt(x,'bp',520,.5)),0,.3,c*.8,1)}
      for(const[at,len,g,a,b]of[[1.5,5,.9,-1,1],[8.4,6,.55,1,-1],[15.2,5.5,.75,-.8,.9]]){const x=filt(filt(noise(len,r),'bp',t=>430+650*Math.exp(-(((t-len*.45)/(len*.2))**2)),.8),'lp',2600),n=x.length,L=mono(len),R=mono(len);for(let i=0;i<n;i++){const u=i/n,e=Math.exp(-(((u-.45)/.17)**2))*smooth(u/.1)*smooth((1-u)/.1),p=a+(b-a)*u;L[i]=x[i]*e*(1-p)/2;R[i]=x[i]*e*(1+p)/2}mix(o,L,at,g*2,-1,1);mix(o,R,at,g*2,1,1)}
      cricket(o,S,r,{f:4420,rate:1.9,g:.055,pan:.4,rest:.1});return level(room(o,.25,1.6,.5,1),.5)}
  // اللمبة: نفس حركة الضوء في الصفحة بالضبط (bl)، 0.95 ثانية
  const KF=[[0,0],[.09,1],[.18,1],[.3,.05],[.44,.9],[.62,.08],[.76,.75],[.9,.25],[1,1]],BL=.95;
  const light=t=>{const x=t/BL;if(x<0)return 0;if(x>=1)return 1;let i=1;while(KF[i][0]<x)i++;const[a,p]=KF[i-1],[b,q]=KF[i];return p+(q-p)*(x-a)/(b-a)};
  const PK=[[.06,.8],[.4,.75],[.695,.6],[.94,1]];
  const hum=(t,f)=>{let v=0;for(let h=1;h<=18;h++)v+=Math.sin(TAU*f*h*t+h*h)*(h<4?.5:1)/Math.pow(h,.55);return v*.16};
  function buzz(){const S=1.7,r=rng(2),o=buf(S);let k=1;const x=tone(S,(t,i)=>{if(i%130===0)k=.55+.45*r();const e=t<BL?light(t)**1.4:Math.exp(-(t-BL)*5);return hum(t,120)*e*k});mix(o,filt(filt(x,'hp',300),'lp',5200),0,1);const c=filt(noise(.006,r),'bp',3200,.8);for(const[t,g]of PK)mix(o,c,t-.02,g*.9);return level(fade(room(o,.14,.8),.001,.1),.5)}
  // فتح القسم: نفس سرعة حركة البرج (EASE وSPLIT في الصفحة)
  const X1=.62,Y1=.02,X2=.18,Y2=1,bz=(p,a,b)=>3*p*(1-p)**2*a+3*p*p*(1-p)*b+p**3,ease=x=>{let a=0,b=1;for(let i=0;i<18;i++){const m=(a+b)/2;bz(m,X1,X2)<x?a=m:b=m}return bz(a,Y1,Y2)};
  // سرعة حركة البرج في كل لحظة: الصوت يقوى إذا أسرع ويهدى إذا وقف
  const V=(()=>{const n=96,y=[...Array(n+1)].map((_,i)=>ease(i/n)),v=y.map((q,i)=>i?q-y[i-1]:0),m=Math.max(...v);return t=>{const x=(t-.23)/.95*n;if(x<=0||x>=n)return 0;const i=Math.floor(x);return(v[i]+(v[i+1]-v[i])*(x-i))/m}})();
  const POS=t=>t<.23?0:t>1.18?1:ease((t-.23)/.95);
  function whoosh(){const S=1.8,r=rng(40),o=buf(S);for(const c of[-1,1]){const x=filt(filt(noise(S,r),'bp',t=>340+1500*V(t)**1.3+250*POS(t),.9),'lp',5200);mix(o,tone(S,(t,i)=>x[i]*(V(t-c*.02)**1.25)),0,1,c*.65)}const a=filt(noise(S,r),'hp',3800);mix(o,tone(S,(t,i)=>a[i]*V(t)**3),0,.12);mix(o,tone(.3,t=>Math.sin(TAU*(150*t-130*t*t))*Math.exp(-t*16)*Math.min(1,t/.006)),1.06,.16);return level(fade(room(o,.3,1.3),.001,.3),.55)}
  const MAKE={city:[city,0.764],buzz:[buzz,0.783],whoosh:[whoosh,0.584]};
  onmessage=e=>{const[f,v]=MAKE[e.data],[a,b]=f().map(c=>(f===city?c:filt(c,'hp',45)).map(s=>clamp(s*v,-.98,.98)));postMessage([e.data,SR,a,b],[a.buffer,b.buffer])};
}
