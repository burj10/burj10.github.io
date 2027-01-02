// ===== سيرفر الأونلاين لبرج العشرة (Cloudflare Workers + Durable Objects) =====
// يوصل اللاعبين ببعض، ويقرر مين كتب الاسم أول. ملفات الموقع نفسها ما تمر من هنا
import {DurableObject} from 'cloudflare:workers';

// مواقع ثانية مسموح لها تتصل بهذا السيرفر، غير العنوان اللي هو عليه
const SITES=['burj10.github.io'];

export default{
  async fetch(req,env){
    const u=new URL(req.url);
    if(u.pathname!=='/live')return new Response('الصفحة مو موجودة',{status:404,headers:{'content-type':'text/plain; charset=utf-8'}});
    if((req.headers.get('Upgrade')||'').toLowerCase()!=='websocket')return new Response('السيرفر شغال',{status:426,headers:{'content-type':'text/plain; charset=utf-8'}});
    let from='';try{from=new URL(req.headers.get('Origin')).host}catch{}
    if(from!==u.host&&!SITES.includes(from))return new Response('',{status:403});
    return env.HALL.get(env.HALL.idFromName('hall'),{locationHint:'me'}).fetch(req);
  }
};

const ABC='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',ROUND=180000,LATE=11000,DEAD=16000,WAIT=18e5,IDLE=6e5;
const rnd=n=>[...crypto.getRandomValues(new Uint8Array(n))],hex=a=>a.map(b=>b.toString(16).padStart(2,'0')).join('');
const isName=n=>typeof n==='string'&&n.trim().length>0&&n.length<=12,isSecs=s=>typeof s==='string'&&/^[fsavb]{1,5}$/.test(s),isInt=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
const mix=(a,b)=>[...a].filter(c=>b.includes(c)).join('');
const tell=(ws,m)=>{try{ws.send(JSON.stringify(m))}catch{}};
const seat=(r,u)=>r.p[0].u===u?0:r.p[1]&&r.p[1].u===u?1:-1;

// الصالة: كل اللاعبين والغرف هنا. كل طلب ينفذ لحاله، فما يمكن اثنين ياخذون نفس الدور
export class Hall extends DurableObject{
  constructor(ctx,env){
    super(ctx,env);
    this.rooms=new Map();this.codes=new Map();this.dirty=new Set();this.saved=new Set();this.rate=new WeakMap();this.info=new WeakMap();this.flushT=0;this.sweepT=0;this.alarmOn=false;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'));
    // السيرفر ينام إذا ما فيه أحد، فنرجّع الغرف من التخزين أول ما يصحى
    ctx.blockConcurrencyWhile(async()=>{
      for(const[k,r]of await ctx.storage.list({prefix:'r:'})){const id=k.slice(2);this.rooms.set(id,r);this.saved.add(id);if(r.code)this.codes.set(r.code,id)}
      this.alarmOn=!!await ctx.storage.getAlarm();this.check();this.watch();
    });
  }

  // ===== الاتصال =====
  async fetch(req){
    const k=new URL(req.url).searchParams.get('k')||'';
    if(!/^[a-f0-9]{32}$/.test(k))return new Response('',{status:400});
    if(this.ctx.getWebSockets().length>=3000)return new Response('',{status:503});
    // k سر عند اللاعب، والرقم اللي يشوفه خصمه مشتق منه وما يرجع له
    const u=hex([...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(k)))].slice(0,8)),pair=new WebSocketPair(),ws=pair[1];
    this.ctx.acceptWebSocket(ws,[u]);this.set(ws,{u,t:Date.now()});tell(ws,{t:'hi',u,now:Date.now()});
    return new Response(null,{status:101,webSocket:pair[0]});
  }
  async webSocketMessage(ws,m){
    if(typeof m!=='string'||m.length>600)return ws.close(1009,'big');
    const now=Date.now(),q=this.rate.get(ws)||{t:now,n:0};if(now-q.t>10000){q.t=now;q.n=0}this.rate.set(ws,q);if(++q.n>120)return ws.close(1008,'fast');
    let d;try{d=JSON.parse(m)}catch{return}if(!d||typeof d!=='object')return;
    const a=this.get(ws),f=Object.hasOwn(OPS,d.op)&&OPS[d.op];let v=null;
    if(f)try{v=await f.call(this,ws,a,d)}catch(e){console.error(e);v=null}
    tell(ws,v==null||v===false?{t:'a',x:d.x,e:1}:{t:'a',x:d.x,v});
  }
  async webSocketClose(ws){this.gone(ws);try{ws.close()}catch{}}
  async webSocketError(ws){this.gone(ws)}
  gone(ws){this.info.set(ws,{out:1});this.check()}

  // معلومات كل متصل: في الذاكرة، ونسخة تبقى معه إذا نام السيرفر
  get(ws){let a=this.info.get(ws);if(!a){a=ws.deserializeAttachment()||{out:1};this.info.set(ws,a)}return a}
  set(ws,a){this.info.set(ws,a);ws.serializeAttachment(a)}
  live(u){return this.ctx.getWebSockets(u).filter(w=>w.readyState===1&&!this.get(w).out)}
  mine(u,f){return this.live(u).filter(w=>f(this.get(w)))}
  here(id,u){return this.mine(u,a=>a.rid===id).length>0}
  // مين طلع من غرفته أو انقطع؟
  check(){for(const[id,r]of this.rooms){let ch=0;for(const u in r.on)if(r.on[u]&&!this.here(id,u)){r.on[u]=false;ch=1}if(ch)this.push(id,1)}}
  // آخر مرة رد فيها جوال اللاعب
  alive(w){const p=this.ctx.getWebSocketAutoResponseTimestamp(w);return Date.now()-Math.max(p?p.getTime():0,this.get(w).t||0)<DEAD}

  // ===== الغرف =====
  push(id,now){
    const r=this.rooms.get(id);if(r)r.z=Date.now();
    if(r)for(const s of[0,1])if(r.p[s])for(const w of this.mine(r.p[s].u,a=>a.rid===id))tell(w,{t:'room',id,v:r});
    this.dirty.add(id);if(now)this.ctx.waitUntil(this.flush());else if(!this.flushT)this.flushT=setTimeout(()=>{this.flushT=0;this.ctx.waitUntil(this.flush())},5000);
    this.watch();
  }
  async flush(){
    const ids=[...this.dirty];this.dirty.clear();
    for(const id of ids){const r=this.rooms.get(id);if(r){this.saved.add(id);await this.ctx.storage.put('r:'+id,r)}else if(this.saved.delete(id))await this.ctx.storage.delete('r:'+id)}
    if(this.rooms.size&&!this.alarmOn){this.alarmOn=true;await this.ctx.storage.setAlarm(Date.now()+IDLE)}
  }
  drop(id){
    const r=this.rooms.get(id);if(!r)return;this.rooms.delete(id);if(r.code)this.codes.delete(r.code);
    for(const s of[0,1])if(r.p[s])for(const w of this.mine(r.p[s].u,a=>a.rid===id)){tell(w,{t:'room',id,v:null});this.set(w,{...this.get(w),rid:''})}
    this.dirty.add(id);this.ctx.waitUntil(this.flush());
  }
  // كل 10 دقايق نمسح الغرف اللي راحوا أهلها
  async alarm(){
    this.alarmOn=false;const now=Date.now();
    for(const[id,r]of[...this.rooms])if(r.p[1]?!Object.values(r.on||{}).includes(true)&&now-r.z>IDLE:now-r.t>WAIT)this.drop(id);
    await this.flush();
  }
  // وقت الجولة نتأكد كل 4 ثواني إن الاثنين موجودين، لأن الجوال إذا انقطع ما يقول لنا
  watch(){
    const on=()=>[...this.rooms].filter(([,r])=>r.p[1]&&r.on&&r.on[r.p[0].u]&&r.on[r.p[1].u]);if(this.sweepT||!on().length)return;
    this.sweepT=setTimeout(()=>{this.sweepT=0;for(const[id,r]of on())for(const p of[r.p[0],r.p[1]])for(const w of this.mine(p.u,a=>a.rid===id))if(!this.alive(w)){try{w.close(1001,'quiet')}catch{}this.gone(w)}this.watch()},4000);
  }
  room(a){const r=a.rid&&this.rooms.get(a.rid);return r&&r.p[1]?r:null}
  round(a,n){const r=this.room(a),g=r&&r.cur===n&&r.g[n];return g?{r,g,s:seat(r,a.u),o:r.p[1-seat(r,a.u)].u,now:Date.now()}:{}}
}

// ===== الأوامر اللي يرسلها الموقع =====
const OPS={
  now:()=>Date.now(),
  // البحث: يا نلقى له واحد ينتظر من نفس أقسامه، أو ينتظر هو
  seek(ws,a,{n,s,last}){
    if(!isName(n)||!isSecs(s))return;a={u:a.u,t:Date.now(),q:{n,s,t:Date.now(),last:String(last||'').slice(0,16)}};
    const c=this.live().map(w=>({w,a:this.get(w)})).filter(({w,a:b})=>b.q&&b.u!==a.u&&mix(b.q.s,s)&&this.alive(w)).sort((x,y)=>(x.a.u===a.q.last||x.a.q.last===a.u)-(y.a.u===a.q.last||y.a.q.last===a.u)||x.a.q.t-y.a.q.t)[0];
    if(!c){this.set(ws,a);return 1}
    const id=hex(rnd(8)),b=c.a;this.rooms.set(id,{k:'m',t:Date.now(),c:mix(b.q.s,s),p:[{u:b.u,n:b.q.n},{u:a.u,n}],on:{}});
    this.set(c.w,{...b,q:null});this.set(ws,{u:a.u,t:a.t});
    tell(c.w,{t:'match',id,seat:0,o:a.u});tell(ws,{t:'match',id,seat:1,o:b.u});this.push(id);return 1;
  },
  stop(ws,a){this.set(ws,{...a,q:null});return 1},
  // غرفة برابط. old يرجّعه لنفس غرفته إذا الجوال قفل الصفحة وهو يرسل الرابط
  host(ws,a,{n,s,old}){
    if(!isName(n)||!isSecs(s))return;const now=Date.now();let id=old&&String(old.rid),r=this.rooms.get(id),code=old&&String(old.code);
    if(r&&(r.k!=='f'||r.p[0].u!==a.u))return;
    if(!r){
      for(const[i,x]of[...this.rooms])if(x.k==='f'&&x.p[0].u===a.u&&!x.p[1])this.drop(i);
      if(!old||!/^[a-f0-9]{16}$/.test(id)||!/^[A-HJ-NP-Z2-9]{4}$/.test(code)||this.codes.has(code)){id=hex(rnd(8));do code=rnd(4).map(b=>ABC[b%32]).join('');while(this.codes.has(code))}
      r={k:'f',t:now,c:s,code,p:[{u:a.u,n}],on:{}};this.rooms.set(id,r);this.codes.set(code,id);this.push(id,1);
    }
    this.set(ws,{...a,h:id});return{rid:id,code:r.code,came:!!r.p[1]};
  },
  unhost(ws,a,{rid}){const r=this.rooms.get(rid);this.set(ws,{...a,h:''});if(r&&r.k==='f'&&r.p[0].u===a.u&&r.cur==null)this.drop(rid);return 1},
  peek(ws,a,{code}){const id=this.codes.get(code),r=this.rooms.get(id);if(!r||!r.p[1]&&Date.now()-r.t>WAIT)return{no:'gone'};if(r.p[0].u===a.u)return{no:'self'};if(r.p[1]&&r.p[1].u!==a.u)return{no:'full'};return{rid:id,n:r.p[0].n}},
  join(ws,a,{rid,n}){
    const r=this.rooms.get(rid);if(!r||r.k!=='f'||!isName(n)||r.p[0].u===a.u)return;if(r.p[1])return r.p[1].u===a.u?r.p[0].u:null;
    r.p[1]={u:a.u,n};this.push(rid,1);for(const w of this.mine(r.p[0].u,b=>b.h===rid))tell(w,{t:'came',id:rid});return r.p[0].u;
  },
  begin(ws,a,{rid}){
    const r=this.rooms.get(rid);if(!r||seat(r,a.u)<0){tell(ws,{t:'room',id:rid,v:null});return}
    if(a.rid&&a.rid!==rid)OPS.leave.call(this,ws,a);this.set(ws,{u:a.u,t:Date.now(),rid});(r.on??={})[a.u]=true;this.push(rid);return 1;
  },
  leave(ws,a){
    const id=a.rid,r=this.rooms.get(id);this.set(ws,{u:a.u,t:a.t});if(!r||this.here(id,a.u))return 1;const s=seat(r,a.u);delete r.on[a.u];
    // ضيف طلع قبل ما تبدأ الجولة: يفضى مكانه ويبقى الرابط شغال. وإذا الثاني مو موجود نمسح الغرفة
    if(s===1&&r.k==='f'&&r.cur==null){r.p.length=1;this.push(id,1)}else if(r.p[1-s]&&r.on[r.p[1-s].u]===true)this.push(id);else this.drop(id);
    return 1;
  },
  // ===== الجولة =====
  // جولة جديدة: أول وحدة، أو الاثنين وافقوا يغيرون السؤال، أو الاثنين يبون إعادة
  round(ws,a,{r:n,list,w}){
    const r=this.room(a);if(!r||!/^[a-z0-9]{2,12}$/.test(list)||!isInt(w,1000,9000)||n!==(r.cur==null?0:r.cur+1)||n>999)return;
    const A=r.again||{},s=r.sw,ok=n===0||A[r.p[0].u]===n&&A[r.p[1].u]===n||s&&s.r===n-1&&s.s==='ask'&&s.u!==a.u;if(!ok)return;
    r.cur=n;r.g={[n]:{list,at:Date.now(),w}};delete r.sw;delete r.again;this.push(a.rid);return 1;
  },
  claim(ws,a,{r:n,i}){
    const{r,g,now}=this.round(a,n);if(!r||!isInt(i,0,9))return;const f=(g.f??={})[i];if(f)return f.u===a.u;
    if((g.l||{})[a.u]===0||g.q||g.e||now<g.at+g.w-800||now>g.at+g.w+ROUND+LATE)return;g.f[i]={u:a.u,t:now};this.push(a.rid);return 1;
  },
  life(ws,a,{r:n,n:v}){const{r,g}=this.round(a,n);if(!r||!isInt(v,0,2))return;const L=g.l??={};if(L[a.u]==null||v<L[a.u]){L[a.u]=v;this.push(a.rid)}return 1},
  quit(ws,a,{r:n}){const{r,g}=this.round(a,n);if(!r)return;(g.q??={})[a.u]=true;this.push(a.rid);return 1},
  // الخصم انقطع وما رجع
  win(ws,a,{r:n}){const{r,g,o}=this.round(a,n);if(!r||r.on[o]===true||g.e)return;g.e=a.u;this.push(a.rid);return 1},
  ask(ws,a,{r:n}){const{r,g}=this.round(a,n);if(!r)return;const A=g.a??={};if(A[a.u])return 1;A[a.u]=true;r.sw={u:a.u,r:n,s:'ask'};this.push(a.rid);return 1},
  no(ws,a){const r=this.room(a);if(!r||!r.sw||r.sw.u===a.u)return 1;r.sw.s='no';this.push(a.rid);return 1},
  again(ws,a,{r:n}){const r=this.room(a);if(!r||n!==r.cur+1)return;(r.again??={})[a.u]=n;this.push(a.rid);return 1}
};
