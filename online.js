// ===== الأونلاين: الاتصال بين اللاعبين =====
// هذا الملف يتكلم مع server.js بس، والشاشات وقوانين الجولة في index.html
let HOST=location.host;
// عنوان السيرفر ينكتب في index.html (السطر SERVER)
export const server=h=>{if(h)HOST=h};
let ws=null,uid='',want=false,up=false,gen=0,off=0,tries=0,openT=0,seen=0,seq=0,last='';
let ops=[],waits=[],Q=null,H=null,room=null;

// رقم سري ثابت لهذا الجوال، منه يعرف السيرفر إنك نفس اللاعب إذا رجعت
const key=(()=>{let k='';try{k=localStorage.getItem('b10.key')||''}catch{}if(!/^[a-f0-9]{32}$/.test(k)){k=[...crypto.getRandomValues(new Uint8Array(16))].map(b=>b.toString(16).padStart(2,'0')).join('');try{localStorage.setItem('b10.key',k)}catch{}}return k})();

export const id=()=>uid,time=()=>Date.now()+off;

// ===== الاتصال: يفتح، ويرجع لحاله إذا انقطع =====
function open(){
  clearTimeout(openT);if(ws||!want)return;
  const s=ws=new WebSocket(`${HOST.startsWith('localhost')?'ws':'wss'}://${HOST}/live?k=${key}`);openT=setTimeout(()=>{if(ws===s&&!up)lost()},8000);
  s.onmessage=e=>{if(ws!==s)return;seen=Date.now();if(e.data!=='pong')got(JSON.parse(e.data))};
  s.onclose=s.onerror=()=>{if(ws===s)lost()};
}
function lost(){
  const s=ws,was=up;ws=null;up=false;if(s){s.onmessage=s.onclose=s.onerror=null;try{s.close()}catch{}}
  ops=ops.filter(o=>o.keep||(o.no(Error('net')),false));if(was&&room)room.on.link(false);
  clearTimeout(openT);if(want)openT=setTimeout(open,Math.min(4000,400*2**tries++));
}
const put=m=>{if(up)ws.send(JSON.stringify(m))};
// يرسل أمر وينتظر رد السيرفر. اللي فيه keep ينحفظ ويرسل إذا رجع النت
const ask=(op,d,keep)=>new Promise((ok,no)=>{if(!up&&!keep)return no(Error('net'));const m={op,x:++seq,...d};ops.push({m,ok,no,keep});put(m)}),quiet=p=>p.catch(()=>{});
function got(m){
  if(m.t==='hi'){
    uid=m.u;up=true;tries=0;off=m.now-Date.now();clock();
    if(room){quiet(ask('begin',{rid:room.rid}));room.on.link(true)}if(Q)quiet(ask('seek',{...Q.me,last}));if(H&&H.rid)rehost();
    for(const o of ops)if(o.keep)put(o.m);waits.forEach(f=>f());waits=[];
  }
  if(m.t==='a'){const k=ops.findIndex(o=>o.m.x===m.x);if(k<0)return;const o=ops.splice(k,1)[0];if(o.m.op==='claim')show();m.e?o.no(Error('no')):o.ok(m.v)}
  if(m.t==='match'&&Q){const f=Q.found;Q=null;last=m.o;f(m.id,m.seat)}
  if(m.t==='came'&&H&&H.rid===m.id)arrived();
  if(m.t==='room'&&room&&room.rid===m.id){room.v=m.v;show()}
}
// فرق ساعة الجوال عن ساعة السيرفر: ناخذ أسرع رد من ثلاثة
async function clock(){let best=1e9;for(let i=0;i<3;i++){const a=Date.now();try{const v=await ask('now');const d=Date.now()-a;if(d<best){best=d;off=Math.round(v-a-d/2)}}catch{return}}}
// كل 5 ثواني نتأكد إن الاتصال حي
setInterval(()=>{if(up){if(Date.now()-seen>13000)return lost();ws.send('ping')}},5000);
const wake=()=>{if(!want)return;if(!ws){tries=0;return open()}if(up){const s=ws,t=Date.now();ws.send('ping');setTimeout(()=>{if(ws===s&&seen<t){tries=0;lost()}},2500)}};
addEventListener('online',wake);document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake()});

export async function connect(){
  gen++;want=true;if(up)return;tries=0;open();
  await new Promise((ok,no)=>{const t=setTimeout(()=>{waits=waits.filter(f=>f!==done);no(Error('net'))},12000),done=()=>{clearTimeout(t);ok()};waits.push(done)});
}
export function close(){stopSeek();leave();const k=++gen;setTimeout(()=>{if(k===gen){want=false;if(ws)lost()}},1500)}

// ===== البحث عن لاعب =====
export function seek(me,found){Q={me,found};quiet(ask('seek',{...me,last}))}
export function stopSeek(){if(Q){Q=null;quiet(ask('stop'))}}

// ===== غرفة برابط =====
const arrived=()=>{const h=H;if(!h||h.done)return;h.done=1;setTimeout(()=>{if(H===h){H=null;h.came(h.rid)}})};
const rehost=async()=>{const h=H;try{const r=await ask('host',{...h.me,old:{rid:h.rid,code:h.code}});if(H===h&&r.came)arrived()}catch{}};
// ترجع الرمز، وتنادي came أول ما يدخل الضيف
export async function host(me,came,old){
  const r=await ask('host',{...me,old}),h=H={me,came,rid:r.rid,code:r.code};if(r.came)arrived();
  return{rid:h.rid,code:h.code,stop:keep=>{if(H===h)H=null;if(!keep)quiet(ask('unhost',{rid:h.rid}))}};
}
// وش وضع الرابط؟ ترجع اسم صاحبه، أو سبب ما يشتغل
export const peek=code=>ask('peek',{code});
// يدخل الغرفة، ويرجع رقم صاحبها
export const join=(rid,me)=>ask('join',{rid,n:me.n}).catch(()=>0);

// ===== داخل الغرفة =====
export function begin(rid,on){if(room)leave();room={rid,on};if(up)quiet(ask('begin',{rid}))}
// يعرض آخر نسخة من الغرفة، ومعها الأدوار اللي كتبتها وما وصل ردها للحين
function show(){
  const m=room;if(!m||m.v===undefined)return;const v=m.v&&structuredClone(m.v);
  if(v)for(const{m:o}of ops)if(o.op==='claim'&&v.g&&v.g[o.r]){const f=v.g[o.r].f??={};f[o.i]??={u:uid,t:time()}}
  m.on.room(v);
}
const inRoom=(op,d)=>room?ask(op,d,1):Promise.reject(Error('room'));
export const round=(r,list,w)=>inRoom('round',{r,list,w}),claim=(r,i)=>inRoom('claim',{r,i}),life=(r,n)=>inRoom('life',{r,n}),quit=r=>inRoom('quit',{r}),win=r=>inRoom('win',{r}),swap=r=>inRoom('ask',{r}),no=()=>inRoom('no'),again=r=>inRoom('again',{r});
export function leave(){if(!room)return;room=null;ops=ops.filter(o=>!o.keep);quiet(ask('leave'))}

// ===== فلتر الأسماء =====
const plain=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640\u200b-\u200f]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/ؤ/g,'و').replace(/ئ/g,'ي').replace(/[013457@$]/g,c=>({0:'o',1:'i',3:'e',4:'a',5:'s',7:'t','@':'a',$:'s'})[c]);
const ANY='قحبه قحاب شرموط شراميط منيوك منيوق منيك نيك كسمك كسامك كساختك كسختك طيزك زبي زبك عيري خنيث مخنث لوطي ديوث عاهره عرص كواد قواد خول بزازك كلبابن ابنكلب ولدكلب ابنالكلب fuck shit bitch nigg cunt whore slut faggot porn dick pussy penis sharmut kosomak kosom zebi hitler nazi داعش'.split(' ');
const ONE='كس طيز زب زق خرا خري عير نيج كلب حمار حيوان خنزير ass sex cum gay kos zb'.split(' ');
export function bad(name){const p=plain(name),w=p.split(/[^a-z\u0621-\u064a]+/).filter(Boolean),j=w.join(''),q=j.replace(/(.)\1+/g,'$1');return!j&&!/\d/.test(name)||ANY.some(x=>j.includes(x)||q.includes(x))||ONE.some(x=>w.includes(x)||j===x||q===x)||/\d{6}|https?|www|\.com|\.net/i.test(name)}
// اسم الخصم قبل ما ينعرض عندك
export const safe=n=>{n=String(n||'').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim().slice(0,12);return!n||bad(n)?'لاعب':n};
