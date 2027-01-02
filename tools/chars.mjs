// يجيب صور شخصيات الأنمي من خدمة AniList الرسمية (110 شخصية محددة في chars-want.json)، ويحفظ النتيجة للمراجعة. ما يحتاج مفتاح
import{readFile,writeFile}from'node:fs/promises';
const dir=new URL('.',import.meta.url),wait=ms=>new Promise(r=>setTimeout(r,ms)),API=process.env.ANILIST_API||'https://graphql.anilist.co';
const list=JSON.parse(await readFile(new URL('chars-want.json',dir),'utf8')),out=[];
// ترتيب الاسم ما يهم (Zoro Roronoa = Roronoa Zoro)، واللي لقيناه قبل ما نعيد البحث عنه
let old={};try{for(const o of JSON.parse(await readFile(new URL('chars-found.json',dir),'utf8')))if(o.ok)old[o.id]=o}catch{}
const bag=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').split(/[^\p{L}\p{N}]+/u).filter(x=>x.length>1).sort().join(' ');
const flat=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/×/g,'x').replace(/[^\p{L}\p{N}]/gu,'');
async function ask(qs){
  const query='query('+qs.map((_,i)=>`$s${i}:String`).join()+'){'+qs.map((_,i)=>`r${i}:Page(perPage:12){characters(search:$s${i}){id name{full native alternative}image{large}favourites media(perPage:12,sort:POPULARITY_DESC){nodes{title{romaji english}}}}}`).join(' ')+'}',variables=Object.fromEntries(qs.map((q,i)=>['s'+i,q]));
  for(let n=0;n<6;n++){const r=await fetch(API,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({query,variables})}).catch(()=>null);
    if(r&&r.ok)return(await r.json()).data;const t=r&&+r.headers.get('retry-after')||5*(n+1);console.log('ننتظر',t,r&&r.status,r&&r.status===400?(await r.text()).slice(0,300):'');await wait(t*1000+500)}
  throw Error('AniList ما رد')}
const jobs=list.flatMap((w,k)=>old[w[0]]?[]:w[3].map(q=>[k,q])),pool=list.map(()=>new Map());
for(let i=0;i<jobs.length;i+=4){const part=jobs.slice(i,i+4),d=await ask(part.map(j=>j[1]));part.forEach(([k],n)=>{for(const c of d['r'+n].characters)pool[k].set(c.id,c)});await wait(2600)}
list.forEach(([id,from,shows,names],k)=>{
  if(old[id])return out.push(old[id]);
  const S=shows.map(flat),N=names.map(bag),rank=[...pool[k].values()].map(c=>{const all=[c.name.full,c.name.native,...(c.name.alternative||[])].map(bag),media=c.media.nodes.flatMap(m=>[m.title.romaji,m.title.english]).map(flat);
    return{c,ok:media.some(t=>S.some(s=>t.startsWith(s))),same:all.some(a=>N.includes(a)),score:(all.some(a=>N.includes(a))?50:0)+(media.some(t=>S.some(s=>t.startsWith(s)))?60:0)+Math.min(30,Math.log10(1+c.favourites)*7)}}).sort((a,b)=>b.score-a.score),b=rank[0];
  out.push({id,from,want:names[0],ok:!!b&&b.ok&&b.same&&!/default/.test(b.c.image.large),...(b?{anilist:b.c.id,name:b.c.name.full,show:b.c.media.nodes[0]?.title.romaji,img:b.c.image.large}:{}),...(b&&b.ok&&b.same?{}:{others:rank.slice(0,4).map(x=>[x.c.id,x.c.name.full,x.c.media.nodes[0]?.title.romaji,x.c.image.large])})})});
await writeFile(new URL('chars-found.json',dir),'[\n'+out.map(o=>JSON.stringify(o)).join(',\n')+'\n]\n');
const bad=out.filter(o=>!o.ok);console.log(`لقينا ${out.length-bad.length} من ${out.length}. مراجعة: ${bad.map(o=>o.id).join(' ')}`);
