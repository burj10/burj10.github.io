// يدوّر على بوستر كل عمل في want.json من خدمة TMDB الرسمية، ويحفظ النتيجة في found.json عشان تنراجع قبل ما تنزل بالموقع.
// المفتاح يجي من أسرار المستودع (TMDB_KEY) وما ينكتب في أي ملف ولا في السجل.
import{readFile,writeFile}from'node:fs/promises';
const KEY=(process.env.TMDB_KEY||'').trim(),API=process.env.TMDB_API||'https://api.themoviedb.org/3',dir=new URL('.',import.meta.url);
if(!KEY){console.error('::error::ما لقيت المفتاح. أضفه في Settings > Secrets and variables > Actions باسم TMDB_KEY');process.exit(1)}
const V4=KEY.startsWith('eyJ'),wait=ms=>new Promise(r=>setTimeout(r,ms));
async function get(path,q={}){
  const u=new URL(API+path);for(const k in q)u.searchParams.set(k,q[k]);if(!V4)u.searchParams.set('api_key',KEY);
  for(let n=0;n<5;n++){let r;try{r=await fetch(u,{headers:{accept:'application/json',...(V4?{authorization:'Bearer '+KEY}:{})}})}catch{await wait(800*(n+1));continue}
    if(r.ok)return r.json();if(r.status===401){console.error('::error::المفتاح غير صحيح');process.exit(1)}if(r.status===429||r.status>=500){await wait(1000*(n+1));continue}throw Error(path+' '+r.status)}
  throw Error(path+' ما رد')}
const flat=s=>String(s||'').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/×/g,'x').replace(/&/g,'and').replace(/[^\p{L}\p{N}]/gu,'');
async function find([id,type,year,anime,names,tmdb]){
  // رقم محدد: اخترناه بعد المراجعة
  if(tmdb){const x=await get(`/${type}/${tmdb}`,{language:'en-US',append_to_response:'credits'});return{id,type,want:names[0],wantYear:year,ok:!!x.poster_path,tmdb,title:x.title||x.name,year:+(x.release_date||x.first_air_date||'').slice(0,4),poster:x.poster_path,by:(x.credits?.crew||[]).filter(c=>c.job==='Director').map(c=>c.name).join()||(x.origin_country||[]).join()}}
  const pool=new Map();
  for(const q of names)for(const language of['en-US','ja-JP'].slice(0,anime?2:1)){const r=await get('/search/'+type,{query:q,language,include_adult:'false'});for(const x of(r.results||[]).slice(0,12)){const o=pool.get(x.id)||{x,names:new Set()};for(const t of[x.title,x.name,x.original_title,x.original_name])t&&o.names.add(t);if(language==='en-US')o.x=x;pool.set(x.id,o)}}
  const want=names.map(flat),rank=[...pool.values()].map(({x,names:N})=>{
    const y=+(x.release_date||x.first_air_date||'').slice(0,4)||0,same=[...N].some(t=>want.includes(flat(t))),part=[...N].some(t=>want.some(w=>flat(t).includes(w)||w.includes(flat(t)))),dy=y?Math.abs(y-year):9,cartoon=(x.genre_ids||[]).includes(16);
    return{tmdb:x.id,title:[...N][0],year:y,poster:x.poster_path||'',same,dy,score:(same?50:part?25:0)+(dy===0?30:dy===1?24:dy<4?6:-20)+(anime?(cartoon?15:-30):0)+(x.poster_path?10:-40)+Math.min(8,Math.log10(1+(x.vote_count||0))*2)}}).sort((a,b)=>b.score-a.score);
  const b=rank[0],ok=!!b&&b.score>=75&&!!b.poster&&(!rank[1]||b.score-rank[1].score>=3);
  return{id,type,want:names[0],wantYear:year,ok,...(b?{tmdb:b.tmdb,title:b.title,year:b.year,poster:b.poster}:{}),...(ok?{}:{others:rank.slice(0,5).map(({tmdb,title,year,poster})=>({tmdb,title,year,poster}))})};
}
// بدائل لبوسترات ما عجبتنا: ALTS="op saw"
if(process.env.ALTS){const F=JSON.parse(await readFile(new URL('found.json',dir),'utf8')),r={};for(const id of process.env.ALTS.split(' ')){const o=F.find(x=>x.id===id),x=await get(`/${o.type}/${o.tmdb}/images`,{include_image_language:'en,ja,null'});r[id]=x.posters.sort((a,b)=>b.vote_count-a.vote_count||b.vote_average-a.vote_average).slice(0,12).map(p=>p.file_path)}await writeFile(new URL('alts.json',dir),JSON.stringify(r,null,1)+'\n')}
const list=JSON.parse(await readFile(new URL('want.json',dir),'utf8')),out=[];let i=0;
await Promise.all(Array.from({length:6},async()=>{while(i<list.length){const k=i++,w=list[k];try{out[k]=await find(w)}catch(e){out[k]={id:w[0],ok:false,error:e.message}}}}));
await writeFile(new URL('found.json',dir),'[\n'+out.map(o=>JSON.stringify(o)).join(',\n')+'\n]\n');
// شعارهم الرسمي لصفحة الحقوق
try{const r=await fetch('https://www.themoviedb.org/assets/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg'),t=r.ok?await r.text():'';if(t.includes('<svg'))await writeFile(new URL('tmdb.svg',dir),t);else console.log('الشعار ما نزل: '+r.status)}catch(e){console.log('الشعار ما نزل')}
const bad=out.filter(o=>!o.ok);console.log(`لقينا ${out.length-bad.length} من ${out.length}. يحتاج مراجعة: ${bad.map(o=>o.id).join(' ')||'ولا شي'}`);
