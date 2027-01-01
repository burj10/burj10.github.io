// يجيب روابط صور الأفلام من TMDB والألعاب من RAWG ويحفظها في pics.json
// المفاتيح تجي من أسرار المستودع (TMDB_KEY و RAWG_KEY) وما تنكتب في أي ملف
import fs from 'node:fs';

const html = fs.readFileSync('index.html', 'utf8');
const cut = id => { const t = `<script id="${id}">`, a = html.indexOf(t) + t.length; return html.slice(a, html.indexOf('</script>', a)); };
const { L, K } = new Function(cut('data') + cut('match') + ';return {L,K}')();

const simp = x => String(x || '').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/^the /, '').replace(/[^a-z0-9]/g, '');
const wait = ms => new Promise(r => setTimeout(r, ms));
// تصحيح يدوي إذا طلعت صورة غلط: معرف الجواب = رقمه في TMDB أو اسمه المختصر في RAWG
const FIX = { m: {}, g: {} };

const need = { m: new Map(), g: new Map() };
for (const l of L) {
  if (!need[l.k]) continue;
  for (const [id, v] of l.a) {
    const year = !l.yr && /^(19|20)\d\d$/.test(v) ? +v : 0;
    const old = need[l.k].get(id);
    need[l.k].set(id, { name: K[id].en || K[id].n, year: year || (old ? old.year : 0) });
  }
}

// rows: [{t:[أسماء], y:السنة, w:الشهرة, u:الرابط}]
function best({ name, year }, rows) {
  rows = rows.filter(r => r.u);
  const n = simp(name), top = a => a.sort((x, y) => y.w - x.w)[0];
  const exact = rows.filter(r => r.t.some(t => simp(t) === n));
  const near = rows.filter(r => r.t.some(t => { const s = simp(t); return s.length > 5 && n.length > 5 && (s.startsWith(n) || n.endsWith(s)); }));
  if (!year) return top(exact) || top(near);
  const ok = (a, d) => a.filter(r => Math.abs(r.y - year) <= d);
  return top(ok(exact, 0)) || top(ok(exact, 1)) || top(ok(near, 1)) || ok(rows.slice(0, 2), 0)[0];
}

async function json(url, headers) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(url, { headers });
    if (r.ok) return r.json();
    if (r.status === 401 || r.status === 403) throw new Error('المفتاح مرفوض، تأكد إنك نسخته كامل');
    if (r.status === 404) return null;
    await wait(1500 * (i + 1));
  }
  throw new Error('الخدمة ما ردت');
}

const tmdb = key => {
  const v4 = key.length > 60, head = v4 ? { Authorization: 'Bearer ' + key } : {}, q = v4 ? '' : '&api_key=' + key;
  const row = x => ({ t: [x.title, x.original_title], y: +(x.release_date || '').slice(0, 4), w: x.vote_count || 0, u: x.poster_path });
  return async (id, it) => {
    if (FIX.m[id]) return row(await json(`https://api.themoviedb.org/3/movie/${FIX.m[id]}?language=en-US${q}`, head));
    const d = await json(`https://api.themoviedb.org/3/search/movie?include_adult=false&language=en-US&query=${encodeURIComponent(it.name)}${q}`, head);
    return best(it, (d ? d.results : []).map(row));
  };
};
const rawg = key => {
  const row = x => ({ t: [x.name], y: +(x.released || '').slice(0, 4), w: x.added || 0, u: x.background_image });
  return async (id, it) => {
    if (FIX.g[id]) return row(await json(`https://api.rawg.io/api/games/${FIX.g[id]}?key=${key}`));
    const d = await json(`https://api.rawg.io/api/games?page_size=10&search=${encodeURIComponent(it.name)}&key=${key}`);
    return best(it, (d ? d.results : []).map(row));
  };
};

const out = fs.existsSync('pics.json') ? JSON.parse(fs.readFileSync('pics.json', 'utf8')) : {};
for (const [k, key, make, label] of [['m', process.env.TMDB_KEY, tmdb, 'الأفلام'], ['g', process.env.RAWG_KEY, rawg, 'الألعاب']]) {
  if (!key) { console.log(label + ': ما فيه مفتاح للحين'); continue; }
  const find = make(key.trim()), got = {}, got2 = {}, miss = [];
  for (const [id, it] of need[k]) {
    const r = await find(id, it);
    if (r && r.u) { got[id] = r.u; got2[id] = `${it.name} ${it.year || ''} => ${r.t[0]} ${r.y}`; } else miss.push(`${id}: ${it.name}`);
    await wait(120);
  }
  out[k] = got; out[k + 'Check'] = got2; out[k + 'Miss'] = miss;
  console.log(`${label}: ${Object.keys(got).length} صورة، وناقص ${miss.length}`);
}
fs.writeFileSync('pics.json', JSON.stringify(out, null, 1) + '\n');
