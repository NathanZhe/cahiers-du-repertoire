/* Shared matching logic for the website and the Chrome extension. No DOM use here. */
(function (g) {
  'use strict';
  const PUNCT = /[\s·・•‧\.\-‐‑–—_'’‘"“”:：;；,，、!！?？()（）\[\]【】《》〈〉「」『』\/\\&+]/g;
  function norm(s) {
    if (!s) return '';
    return String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(PUNCT, '');
  }
  const CJK = /[぀-ヿ㐀-鿿가-힯]/;

  // data/site.json is a compact copy of lookup.json (scripts/compact_lookup.py): restore omitted defaults in place.
  function expandData(data) {
    if (!data.compact) return data;
    const P = data.imgPrefix || '';
    data.films.forEach(f => {
      if (f.t === undefined) f.t = false;
      if (f.s4 === undefined) f.s4 = false;
      if (f.s5 === undefined) f.s5 = false;
      if (!f.dn) f.dn = [];
      if (f.lb === undefined) f.lb = null;
      if (f.en === undefined) f.en = '';
      if (f.link === undefined) f.link = f.db ? 'https://movie.douban.com/subject/' + f.db + '/' : null;
      if (f.img && !/^https?:/.test(f.img)) f.img = P + f.img;
    });
    data.directors.forEach(d => { if (!d.alt) d.alt = []; });
    delete data.compact;
    return data;
  }

  // Index extra director name variants (data/alt.json: [[director index, [names]]]) after the first load.
  function addAlt(ix, alt) {
    for (const [i, names] of alt || []) {
      const d = ix.data.directors[i];
      if (!d) continue;
      for (const a of names) {
        if (!d.alt.includes(a)) d.alt.push(a);
        const k = norm(a);
        if (k.length < 2) continue;
        let arr = ix.byName.get(k);
        if (!arr) ix.byName.set(k, arr = []);
        if (!arr.includes(i)) { arr.push(i); arr.sort((x, y) => x - y); }
      }
    }
    return ix;
  }

  function buildIndex(data) {
    expandData(data);
    const byName = new Map(), byTitle = new Map(), byDb = new Map(), byLb = new Map(), byQ = new Map();
    const add = (m, k, v) => { if (!k) return; let a = m.get(k); if (!a) m.set(k, a = []); if (!a.includes(v)) a.push(v); };
    const filmsOf = data.directors.map(() => []);
    data.directors.forEach((d, i) => {
      add(byName, norm(d.name), i); add(byName, norm(d.en), i); add(byName, norm(d.native), i);
      (d.alt || []).forEach(a => { const k = norm(a); if (k.length >= 2) add(byName, k, i); });
      if (d.q) byQ.set(d.q, i);
    });
    data.films.forEach((f, i) => {
      add(byTitle, norm(f.zh), i); add(byTitle, norm(f.orig), i); add(byTitle, norm(f.en), i);
      if (f.db) add(byDb, f.db, i);
      if (f.lb) add(byLb, f.lb, i);
      f.d.forEach(di => filmsOf[di].push(i));   // 含 x=1（只在编辑个人十佳里）的片，网站按 f.x 分开显示；插件加载时已去掉
    });
    filmsOf.forEach(a => a.sort((x, y) => (data.films[y].year || 0) - (data.films[x].year || 0)));
    return { data, byName, byTitle, byDb, byLb, byQ, filmsOf };
  }

  function parseLine(line) {
    const s = line.trim();
    if (!s) return null;
    // 只按片名和导演名检索：任何链接（豆瓣、Letterboxd、IMDb 等）都不识别，返回 kind 'link'、查不到结果
    if (/https?:\/\/|www\.|\b(?:douban\.com|letterboxd\.com|boxd\.it|imdb\.com|themoviedb\.org)\b|^tt\d{5,}$/i.test(s)) return { kind: 'link', raw: s };
    let m;
    let text = s, year = null;
    m = s.match(/^(.*?)[\s(（\[]*((?:18|19|20)\d\d)[)）\]]*\s*$/);
    if (m && norm(m[1]).length > 0) { text = m[1]; year = +m[2]; }
    return { kind: 'text', text: text.trim(), year, raw: s };
  }

  /* Local lookup. Returns {directors:[idx], films:[idx], fuzzy:bool} */
  function lookupLocal(ix, q) {
    if (q.kind !== 'text') return { directors: [], films: [], link: q.kind === 'link' };
    const k = norm(q.text);
    if (!k) return { directors: [], films: [] };
    let directors = (ix.byName.get(k) || []).slice();
    let films = (ix.byTitle.get(k) || []).slice();
    if (q.year) {
      const y = films.filter(i => Math.abs((ix.data.films[i].year || 0) - q.year) <= 1);
      if (y.length) films = y;
    }
    let fuzzy = false;
    if (!directors.length && !films.length && k.length >= (CJK.test(k) ? 2 : 4)) {
      fuzzy = true;
      for (const [name, arr] of ix.byName) { if (name.includes(k)) arr.forEach(i => directors.includes(i) || directors.push(i)); if (directors.length > 12) break; }
      for (const [t, arr] of ix.byTitle) { if (t.includes(k)) arr.forEach(i => films.includes(i) || films.push(i)); if (films.length > 20) break; }
    }
    return { directors, films, fuzzy };
  }

  /* Find a director by a name shown on a page (Douban shows "王家卫 Kar Wai Wong", Letterboxd shows English). */
  function directorByName(ix, text) {
    const tries = [text];
    const parts = String(text).split(/\s+(?=[A-Za-zÀ-ÿ])/);
    if (parts.length > 1) { tries.push(parts[0]); tries.push(parts.slice(1).join(' ')); }
    const cjk = String(text).match(/^[^A-Za-zÀ-ÿ]+/); if (cjk) tries.push(cjk[0]);
    const lat = String(text).match(/[A-Za-zÀ-ÿ].*$/); if (lat) {
      tries.push(lat[0]);
      const w = lat[0].trim().split(/\s+/); if (w.length === 2) tries.push(w[1] + ' ' + w[0]);
    }
    for (const t of tries) { const a = ix.byName.get(norm(t)); if (a && a.length === 1) return a[0]; }
    for (const t of tries) { const a = ix.byName.get(norm(t)); if (a && a.length) return a[0]; }
    return null;
  }

  /* --- Live Wikidata lookups (for films not in the list) --- */
  const WD = 'https://www.wikidata.org/w/api.php';
  async function wdApi(params) {
    const u = WD + '?' + new URLSearchParams({ format: 'json', origin: '*', ...params });
    const r = await fetch(u); if (!r.ok) throw new Error('Wikidata ' + r.status); return r.json();
  }
  function label(ent, langs) {
    for (const l of langs) if (ent.labels && ent.labels[l]) return ent.labels[l].value;
    const any = ent.labels && Object.values(ent.labels)[0]; return any ? any.value : ent.id;
  }
  const LANGS = ['zh-cn', 'zh-hans', 'zh', 'zh-hk', 'zh-tw', 'en', 'mul', 'fr', 'ja', 'ko', 'de', 'es', 'it'];
  function claimIds(ent, p) { return ((ent.claims || {})[p] || []).map(c => c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value && c.mainsnak.datavalue.value.id).filter(Boolean); }
  function claimYear(ent) {
    const c = ((ent.claims || {}).P577 || [])[0]; const t = c && c.mainsnak.datavalue && c.mainsnak.datavalue.value.time;
    return t ? +t.slice(1, 5) : null;
  }
  async function getEntities(ids, props) {
    const out = {};
    for (let i = 0; i < ids.length; i += 50) {
      const j = await wdApi({ action: 'wbgetentities', ids: ids.slice(i, i + 50).join('|'), props: props || 'labels|claims', languages: LANGS.join('|') });
      Object.assign(out, j.entities || {});
    }
    return out;
  }
  async function filmsFromEntities(ix, ents) {
    const films = Object.values(ents).filter(e => claimIds(e, 'P57').length);
    const dq = [...new Set(films.flatMap(e => claimIds(e, 'P57')))];
    const unknown = dq.filter(q => !ix.byQ.has(q));
    const dents = unknown.length ? await getEntities(unknown, 'labels') : {};
    return films.map(e => ({
      q: e.id, title: label(e, LANGS), en: label(e, ['en', 'mul']), year: claimYear(e),
      directors: claimIds(e, 'P57').map(q => ix.byQ.has(q) ? { idx: ix.byQ.get(q), q } : { idx: null, q, name: dents[q] ? label(dents[q], LANGS) : q })
    }));
  }
  async function byExternalId(ix, prop, id) {
    // CirrusSearch haswbstatement via the normal API (gentler rate limits than the SPARQL endpoint)
    const s = await wdApi({ action: 'query', list: 'search', srsearch: `haswbstatement:${prop}=${id.replace(/[^\w\-]/g, '')}`, srlimit: '5' });
    const ids = ((s.query || {}).search || []).map(x => x.title);
    if (!ids.length) return [];
    return filmsFromEntities(ix, await getEntities(ids));
  }
  async function lookupWikidata(ix, q) {
    if (q.kind !== 'text') return [];
    const lang = CJK.test(q.text) ? 'zh' : 'en';
    const s = await wdApi({ action: 'wbsearchentities', search: q.text, language: lang, uselang: lang, type: 'item', limit: '12' });
    const ids = (s.search || []).map(x => x.id);
    if (!ids.length) return [];
    let films = await filmsFromEntities(ix, await getEntities(ids));
    if (q.year) { const y = films.filter(f => f.year && Math.abs(f.year - q.year) <= 1); if (y.length) films = y; }
    return films.slice(0, 6);
  }

  // 想看片单 → Letterboxd 导入用的 CSV（https://letterboxd.com/about/importing-data/）
  // Letterboxd 按 LetterboxdURI > imdbID > Title+Year(+Directors) 的顺序匹配影片
  function letterboxdCSV(ix, films) {
    const q = v => { v = v == null ? '' : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const rows = [['LetterboxdURI', 'imdbID', 'tmdbID', 'Title', 'Year', 'Directors']];
    for (const f of films) {
      if (f.kd === 'game' || f.kd === 'perf') continue;   // not on Letterboxd
      const ds = (f.d || []).map(i => ix.data.directors[i]).map(d => d.en || d.native || d.name).concat(f.dn || []);
      rows.push([f.lb ? 'https://letterboxd.com/film/' + f.lb + '/' : '', f.imdb || '', f.tm || '', f.en || f.orig || f.zh, f.year || '', ds.join(', ')]);
    }
    return rows.map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
  }

  g.CahiersMatch = { norm, buildIndex, parseLine, lookupLocal, lookupWikidata, directorByName, letterboxdCSV, expandData, addAlt };
})(typeof globalThis !== 'undefined' ? globalThis : this);
