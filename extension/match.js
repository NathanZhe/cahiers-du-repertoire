/* Shared matching logic for the website and the Chrome extension. No DOM use here. */
(function (g) {
  'use strict';
  const PUNCT = /[\s·・•‧\.\-‐‑–—_'’‘"“”:：;；,，、!！?？()（）\[\]【】《》〈〉「」『』\/\\&+]/g;
  // Traditional characters read as simplified ones (data/han.json: [traditional, simplified]). Set before building the index.
  let han = null;
  const cache = new Map();
  function setHan(pair) {
    if (!pair || !pair[0]) return;
    han = new Map([...pair[0]].map((c, i) => [c, pair[1][i]]));
    cache.clear();
  }
  function norm(s) {
    if (!s) return '';
    let k = cache.get(s);
    if (k !== undefined) return k;
    k = String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(PUNCT, '');
    if (han) k = k.replace(/[㐀-鿿]/g, c => han.get(c) || c);
    if (cache.size > 90000) cache.clear();   // the filters ask for the same names on every keystroke
    cache.set(s, k);
    return k;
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
    ix.byPart = null;
    return ix;
  }

  // Directors by one word of their name: 帕索里尼, Ozu, Tarkovsky.
  const PARTICLES = new Set('de da di du del der des den van von el al la le los ben bin and of jr'.split(' '));
  function parts(ix) {
    if (ix.byPart) return ix.byPart;
    const m = new Map();
    ix.data.directors.forEach((d, i) => {
      for (const name of [d.name, d.en, d.native, ...(d.alt || [])]) {
        const w = String(name || '').split(/[\s·・•‧.\-‐‑–—=]+/).map(norm).filter(Boolean);
        if (w.length < 2) continue;
        w.forEach((k, n) => {
          if (k.length < 2 || PARTICLES.has(k)) return;
          let a = m.get(k);
          if (!a) m.set(k, a = new Map());
          a.set(i, a.get(i) || n === w.length - 1);   // true: it is the last word, usually the surname
        });
      }
    });
    return ix.byPart = m;
  }
  function byPart(ix, k, surnameOnly) {
    const found = parts(ix).get(k);
    if (!found) return [];
    let ids = [...found.keys()];
    if (surnameOnly || ids.length > 5) ids = ids.filter(i => found.get(i));
    return ids.sort((a, b) => ix.data.directors[b].n - ix.data.directors[a].n);
  }
  const titles = f => [f.zh, f.orig, f.en].map(norm).filter(Boolean);
  // "王家卫 花样年华", "Breathless Godard": a director and one of their films, in either order.
  function credited(ix, k) {
    const exact = new Set(), partial = new Set();
    const look = (name, ids) => {
      if (name.length >= k.length || name.length < (CJK.test(name) ? 2 : 3)) return;
      for (const rest of [k.startsWith(name) && k.slice(name.length), k.endsWith(name) && k.slice(0, -name.length)]) {
        const want = rest && rest.replace(/^(?:的|导演)/, '').replace(/(?:的|导演|by)$/, '');
        if (!want || want.length < 2) continue;
        for (const di of ids) for (const fi of ix.filmsOf[di]) {
          const all = titles(ix.data.films[fi]);
          if (all.includes(want)) exact.add(fi);
          else if (want.length >= (CJK.test(want) ? 2 : 4) && all.some(x => x.includes(want))) partial.add(fi);
        }
      }
    };
    for (const [name, ids] of ix.byName) look(name, ids);
    if (!exact.size) for (const [name, ids] of parts(ix)) look(name, ids.keys());
    return exact.size ? { films: [...exact], exact: true } : { films: [...partial] };
  }
  // "Les 400 coups", "7 Samurai": figures where the title spells the number out.
  const NUMBERS = { 2: ['two', 'deux', 'due'], 3: ['three', 'trois', 'tre'], 4: ['four', 'quatre'], 5: ['five', 'cinq'], 6: ['six'], 7: ['seven', 'sept'], 8: ['eight', 'huit'],
    9: ['nine', 'neuf'], 10: ['ten', 'dix'], 11: ['eleven', 'onze'], 12: ['twelve', 'douze'], 13: ['thirteen', 'treize'], 100: ['hundred', 'cent'], 400: ['quatre cents', 'four hundred'], 1000: ['thousand', 'mille'], 1001: ['mille et une'] };
  function spelled(ix, text) {
    const m = String(text).match(/(^|\D)(\d{1,4})(?=\D|$)/), words = m && NUMBERS[m[2]];
    if (!words) return [];
    const at = m.index + m[1].length;
    return [...new Set(words.flatMap(w => ix.byTitle.get(norm(text.slice(0, at) + w + text.slice(at + m[2].length))) || []))];
  }
  // Letters to change to get from one to the other; more than max counts as too far.
  function distance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let row = Array.from({ length: b.length + 1 }, (_, j) => j), before;
    for (let i = 1; i <= a.length; i++) {
      const next = [i];
      let low = i;
      for (let j = 1; j <= b.length; j++) {
        next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (before && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], before[j - 2] + 1);
        if (next[j] < low) low = next[j];
      }
      if (low > max) return max + 1;
      before = row; row = next;
    }
    return row[b.length];
  }
  /* Closest names when nothing matched: 特吕佛 -> 特吕弗, Tarkovksy -> Tarkovsky. A guess, always shown as one. */
  function nearest(ix, text) {
    const k = norm(text), cjk = CJK.test(k);
    if (k.length < (cjk ? 3 : 5)) return { directors: [], films: [] };
    const max = k.length >= 8 ? 2 : 1;
    const scan = (entries, limit) => {
      const best = new Map();
      for (const [name, ids] of entries) {
        const d = distance(k, name, max);
        if (d <= max) for (const i of ids) if (!(best.get(i) <= d)) best.set(i, d);
      }
      const low = Math.min(...best.values());
      return [...best].filter(x => x[1] === low).map(x => x[0]).slice(0, limit);
    };
    const D = ix.data.directors;
    const directors = scan([...ix.byName, ...[...parts(ix)].map(([name, m]) => [name, m.keys()])], 40).sort((a, b) => D[b].n - D[a].n).slice(0, 3);
    return { directors, films: k.length >= (cjk ? 4 : 6) ? scan(ix.byTitle, 6) : [] };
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

  /* Local lookup. Returns {directors:[idx], films:[idx], fuzzy:bool, part:bool}. part: the directors only share this word. */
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
    let fuzzy = false, part = false;
    if (!directors.length && k.length >= 2 && !(q.year && films.length)) {
      directors = byPart(ix, k, films.length > 0);
      part = directors.length > 0;
    }
    if (!directors.length && !films.length) {
      const hit = credited(ix, k);
      films = hit.films;
      fuzzy = films.length > 0 && !hit.exact;
      if (!films.length) films = spelled(ix, q.text);
    }
    if (part && !films.length && k.length >= (CJK.test(k) ? 2 : 4))
      for (const [t, arr] of ix.byTitle) { if (t.includes(k)) arr.forEach(i => films.includes(i) || films.push(i)); if (films.length > 20) break; }
    if (!directors.length && !films.length && k.length >= (CJK.test(k) ? 2 : 4)) {
      fuzzy = true;
      for (const [name, arr] of ix.byName) { if (name.includes(k)) arr.forEach(i => directors.includes(i) || directors.push(i)); if (directors.length > 12) break; }
      for (const [t, arr] of ix.byTitle) { if (t.includes(k)) arr.forEach(i => films.includes(i) || films.push(i)); if (films.length > 20) break; }
    }
    return { directors, films, fuzzy, part };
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

  g.CahiersMatch = { norm, buildIndex, parseLine, lookupLocal, lookupWikidata, directorByName, letterboxdCSV, expandData, addAlt, setHan, nearest, byPart };
})(typeof globalThis !== 'undefined' ? globalThis : this);
