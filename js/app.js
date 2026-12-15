(function () {
  'use strict';
  const M = window.CahiersMatch, L = window.I18N, t = (...a) => L.t(...a);
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let ix = null, lastRun = false, festIdx = null, festCur = null;

  function applyStatic() {
    document.documentElement.lang = L.lang === 'en' ? 'en' : 'zh-CN';
    document.title = t('title');
    document.querySelectorAll('[data-i18n]').forEach(el => el.textContent = t(el.dataset.i18n));
    $('#q').placeholder = t('placeholder');
    $('#lang').textContent = t('toggle');
    $('#share').textContent = t('share');
    $('#bf-text').placeholder = t(bState.mode === 'f' ? 'bfFText' : 'bfText');
    if (ix) browseControls();
    if (ix) { $('#status').textContent = t('hint'); about(); }
  }
  $('#lang').onclick = () => {
    L.set(L.lang === 'en' ? 'zh' : 'en'); applyStatic();
    if (lastRun) run();
    if (bState.ready) browse();
    if (festCur) showFest(festCur.meta, festCur.el);
    else if (festIdx) renderFestList();
  };

  function setURL(o) {
    const u = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(o)) { if (v) u.set(k, v); else u.delete(k); }
    const qs = u.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
  }
  function showTab(name) {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === name));
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + name));
    if (name === 'fest') loadFestivals();
    if (name === 'browse' && ix) browse();
  }
  document.querySelectorAll('.tab').forEach(b => b.onclick = () => { showTab(b.dataset.tab); setURL({ tab: b.dataset.tab === 'search' ? null : b.dataset.tab }); });
  $('#share').onclick = async () => {
    try { await navigator.clipboard.writeText(location.href); } catch (e) { prompt('', location.href); }
    $('#share').textContent = t('copied'); setTimeout(() => $('#share').textContent = t('share'), 1500);
  };

  const badge = d => `<span class="badge b-${esc(d.tier)}">${esc(t('badge', d.tier))}</span>`;
  const noBadge = () => `<span class="badge b-none">${esc(t('notListed'))}</span>`;
  function filmLine(f) {
    const tags = [f.t ? t('tagTop10') : '', f.s5 ? t('tagS5') : f.s4 ? t('tagS4') : ''].filter(Boolean).map(x => `<span class="tag">${x}</span>`).join('');
    const link = f.link ? ` <a href="${esc(f.link)}" target="_blank" rel="noopener" class="src">↗</a>` : '';
    return `${esc(L.ftitle(f))}${L.lang === 'en' ? ', ' : '，'}${f.year || '?'}${tags}${link}`;
  }
  function dirLine(i) {
    const d = ix.data.directors[i], [a, b] = L.dname(d);
    return `<div class="dir-line">${t('director')}<b>${esc(a)}</b>${b ? ` <span class="alt">${esc(b)}</span>` : ''}${badge(d)} <span class="muted">${esc(t('dirLine', d.n, L.country(d.country)))}</span></div>`;
  }
  function avatar(d, link) {
    const ini = esc(([...(L.lang === 'en' ? (d.en || d.name) : d.name).replace(/[^\p{L}]/gu, '')][0] || '?').toUpperCase());
    if (!d.img) return `<span class="avatar ini">${ini}</span>`;
    const img = `<img loading="lazy" alt="" src="https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(d.img)}?width=120" onerror="this.parentNode.outerHTML='<span class=&quot;avatar ini&quot;>${ini}</span>'">`;
    return link ? `<a class="avatar" href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(d.img)}" target="_blank" rel="noopener" title="Wikimedia Commons">${img}</a>` : `<span class="avatar">${img}</span>`;
  }
  function poster(f, big) {
    if (!f.img) return ix.hasPosters && !big ? `<span class="poster none"></span>` : '';
    return `<span class="poster${big ? ' big' : ''}"><img loading="lazy" alt="" src="${esc(f.img)}" onerror="this.parentNode.classList.add('none');this.remove()"></span>`;
  }
  function directorCard(i, open) {
    const d = ix.data.directors[i], [a, b] = L.dname(d);
    const alt = [...new Set([b, d.native].filter(x => x && x !== a && !(L.lang === 'en' && /\p{Script=Han}/u.test(x))))];
    const films = ix.filmsOf[i];
    const av = avatar(d, true);
    return `<div class="card"><div class="dhead">${av}<div><h3>${esc(a)}${badge(d)}</h3>
      ${alt.length ? `<div class="alt">${esc(alt.join(' / '))}</div>` : ''}</div></div>
      <div class="stats"><span>${esc(L.country(d.country))} · ${esc(L.continent(d.continent))}</span><span>${t('films', d.n)}</span>
        ${d.recent ? `<span>${t('recent', d.recent)}</span>` : ''}${d.top10 ? `<span>${t('top10', d.top10)}</span>` : ''}
        ${d.s5 ? `<span>${t('s5', d.s5)}</span>` : ''}${d.s4 ? `<span>${t('s4', d.s4)}</span>` : ''}
        <span>${esc(d.span)}</span></div>
      <details${open ? ' open' : ''}><summary>${t('filmList', films.length)}</summary><ul class="films">${films.map(f => `<li>${filmLine(ix.data.films[f])}</li>`).join('')}</ul></details></div>`;
  }
  function filmCard(fi) {
    const f = ix.data.films[fi];
    return `<div class="card${f.img ? ' withposter' : ''}">${f.img ? poster(f, true) : ''}<div class="film-title">${filmLine(f)}</div>${f.d.map(dirLine).join('')}${f.dn.map(n => `<div class="dir-line">${t('director')}${esc(n)}</div>`).join('')}<div class="src">${esc(t('inList', f.p.join(L.lang === 'en' ? ', ' : '、')))}</div></div>`;
  }
  function wdCard(f) {
    const ds = f.directors.map(x => x.idx != null ? dirLine(x.idx) : `<div class="dir-line">${t('director')}${esc(x.name)}${noBadge()}</div>`).join('');
    const title = L.lang === 'en' ? (f.en || f.title) : (f.en && f.en !== f.title ? `${f.title}（${f.en}）` : f.title);
    return `<div class="card"><div class="film-title">${esc(title)}${L.lang === 'en' ? ', ' : '，'}${f.year || '?'} <a class="src" href="https://www.wikidata.org/wiki/${f.q}" target="_blank" rel="noopener">Wikidata ↗</a></div>${ds}<div class="src">${esc(t('notInListFilm'))}</div></div>`;
  }

  const wdCache = new Map();
  async function run() {
    lastRun = true;
    const lines = $('#q').value.split('\n').map(M.parseLine).filter(Boolean).slice(0, 50);
    const out = $('#results'); out.innerHTML = '';
    if (!lines.length) return;
    setURL({ q: lines.map(l => l.raw).join('\n'), tab: null });
    $('#share').hidden = false;
    for (const q of lines) {
      const box = document.createElement('div'); out.appendChild(box);
      const head = `<div class="q">${t('query')}<b>${esc(q.raw)}</b></div>`;
      const r = M.lookupLocal(ix, q);
      let html = '';
      if (r.directors.length) html += r.directors.slice(0, 8).map(i => directorCard(i, r.directors.length === 1 && !r.films.length && ix.filmsOf[i].length <= 12)).join('');
      if (r.films.length) html += r.films.slice(0, 10).map(filmCard).join('');
      if (r.fuzzy && html) html = `<div class="muted">${esc(t('fuzzy'))}</div>` + html;
      if (html && !r.fuzzy) { box.innerHTML = head + html; continue; }
      if (!$('#live').checked) { box.innerHTML = head + (html || `<div class="muted">${esc(t('notFound'))}</div>`); continue; }
      box.innerHTML = head + html + `<div class="muted">${esc(t('checking'))}</div>`;
      try {
        if (!wdCache.has(q.raw)) wdCache.set(q.raw, await M.lookupWikidata(ix, q));
        const wd = wdCache.get(q.raw);
        box.innerHTML = head + html + (wd.length ? wd.map(wdCard).join('') : `<div class="muted">${esc(t('wdNone'))}</div>`);
      } catch (e) {
        box.innerHTML = head + html + `<div class="muted">${esc(t('wdFail', e.message))}</div>`;
      }
    }
  }

  async function loadFestivals() {
    if (festIdx) return;
    try { festIdx = await (await fetch('data/festivals/index.json', { cache: 'no-cache' })).json(); } catch (e) { festIdx = []; }
    renderFestList();
    if (festIdx.length) showFest(festIdx[0], $('#fest-list .fest-item'));
  }
  const festName = f => (L.lang === 'en' && f.name_en) || f.name;
  function renderFestList() {
    const list = $('#fest-list');
    if (!festIdx.length) { list.innerHTML = `<p class="muted">${esc(t('festNone'))}</p>`; return; }
    list.innerHTML = festIdx.map((f, k) => `<span class="fest-item${festCur && festCur.meta === f ? ' active' : ''}" data-k="${k}">${esc(festName(f))}</span>`).join('');
    list.querySelectorAll('.fest-item').forEach(el => el.onclick = () => showFest(festIdx[+el.dataset.k], el));
  }
  const festCache = new Map();
  async function showFest(meta, el) {
    festCur = { meta, el }; renderFestList();
    const body = $('#fest-body'); body.innerHTML = `<p class="muted">${esc(t('festLoading'))}</p>`;
    if (!festCache.has(meta.file)) festCache.set(meta.file, await (await fetch('data/festivals/' + meta.file, { cache: 'no-cache' })).json());
    const fest = festCache.get(meta.file);
    const hit = fest.films.filter(f => (f.d || []).length);
    const rank = { '核心': 0, '常客': 1, '入选1部': 2 };
    const best = f => Math.min(...f.d.map(i => rank[ix.data.directors[i].tier] ?? 3));
    const sec = f => f.section || t('festDefault');
    const sections = [...new Set(fest.films.map(sec))];
    let html = `<h2>${esc(festName(fest))}</h2><p class="muted">${t('festSummary', fest.films.length, hit.length)}${fest.url ? ` <a href="${esc(fest.url)}" target="_blank" rel="noopener">${t('festLink')}</a>` : ''}${fest.updated ? esc(t('festUpdated', fest.updated)) : ''}</p>`;
    for (const s of sections) {
      const fs = hit.filter(f => sec(f) === s).sort((a, b) => best(a) - best(b));
      if (!fs.length) continue;
      html += `<h2>${esc(s)}（${fs.length}）</h2>` + fs.map(f => `<div class="card"><div class="film-title">${esc(f.title)}${f.orig && f.orig !== f.title ? '（' + esc(f.orig) + '）' : ''}</div>${f.d.map(dirLine).join('')}</div>`).join('');
    }
    const rest = fest.films.filter(f => !(f.d || []).length);
    if (rest.length) html += `<details><summary>${esc(t('festRest', rest.length))}</summary><ul class="films">${rest.map(f => `<li>${esc(f.title)}${f.director ? ' — ' + esc(f.director) : ''}${f.section ? ' <span class="tag">' + esc(f.section) + '</span>' : ''}</li>`).join('')}</ul></details>`;
    body.innerHTML = html;
  }

  // ---------- browse ----------
  const bState = { ready: false, shown: 60, open: new Set(), mode: 'd' };
  const RANK = { '核心': 0, '常客': 1, '入选1部': 2 };
  function opt(v, label, cur) { return `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`; }
  function browseControls() {
    const D = ix.data.directors, cur = id => $(id).value;
    const cont = cur('#bf-cont'), cnt = {}, ccnt = {};
    D.forEach(d => { ccnt[d.continent] = (ccnt[d.continent] || 0) + 1; if (!cont || d.continent === cont) cnt[d.country] = (cnt[d.country] || 0) + 1; });
    $('#bf-tier').innerHTML = opt('', t('bfAllTier'), cur('#bf-tier')) + ['核心', '常客', '入选1部'].map(x => opt(x, L.tier(x), cur('#bf-tier'))).join('');
    $('#bf-cont').innerHTML = opt('', t('bfAllCont'), cont) + Object.keys(ccnt).filter(Boolean).sort((a, b) => ccnt[b] - ccnt[a]).map(x => opt(x, `${L.continent(x)} (${ccnt[x]})`, cont)).join('');
    $('#bf-country').innerHTML = opt('', t('bfAllCountry'), cur('#bf-country')) + Object.keys(cnt).filter(Boolean).sort((a, b) => cnt[b] - cnt[a]).map(x => opt(x, `${L.country(x)} (${cnt[x]})`, cur('#bf-country'))).join('');
    const decs = []; for (let y = 2020; y >= 1910; y -= 10) decs.push(String(y));
    const fm = bState.mode === 'f';
    $('#bf-era').innerHTML = opt('', t('bfAllEra'), cur('#bf-era')) + decs.map(x => opt(x, t(fm ? 'bfEraF' : 'bfEra', x), cur('#bf-era'))).join('');
    $('#bf-tag').hidden = !fm;
    $('#bf-tag').innerHTML = [['', 'bfAllTag'], ['t', 'tagTop10'], ['s5', 'tagS5'], ['s4', 'tagS4']].map(([v, k]) => opt(v, t(k), cur('#bf-tag'))).join('');
    const sorts = fm ? [['yd', 'sortYearD'], ['ya', 'sortYearA'], ['title', 'sortTitle']] : [['n', 'sortN'], ['recent', 'sortRecent'], ['last', 'sortLast'], ['top10', 'sortTop10'], ['name', 'sortName']];
    const cs = cur('#bf-sort'), def = sorts[0][0];
    $('#bf-sort').innerHTML = sorts.map(([v, k]) => opt(v, t(k), sorts.some(x => x[0] === cs) ? cs : def)).join('');
    $('#bf-text').placeholder = t(fm ? 'bfFText' : 'bfText');
    document.querySelectorAll('#tab-browse .seg button').forEach(b => b.classList.toggle('on', b.dataset.m === bState.mode));
    bState.ready = true;
  }
  function yearsOf(i) { return ix.filmsOf[i].map(f => ix.data.films[f].year).filter(Boolean); }
  function browse() {
    if (!bState.ready) browseControls();
    if (bState.mode === 'f') return browseFilms();
    const D = ix.data.directors, v = id => $(id).value;
    const q = M.norm(v('#bf-text')), tier = v('#bf-tier'), cont = v('#bf-cont'), ctry = v('#bf-country'), era = +v('#bf-era'), sort = v('#bf-sort') || 'n';
    let list = D.map((d, i) => i).filter(i => {
      const d = D[i];
      if (tier && d.tier !== tier) return false;
      if (cont && d.continent !== cont) return false;
      if (ctry && d.country !== ctry) return false;
      if (era && !yearsOf(i).some(y => y >= era && y < era + 10)) return false;
      if (q && ![d.name, d.en, d.native, ...(d.alt || [])].some(x => x && M.norm(x).includes(q))) return false;
      return true;
    });
    const key = { n: d => -d.n, recent: d => -(d.recent || 0), last: d => -(d.last || 0), top10: d => -(d.top10 || 0) }[sort];
    const nm = d => (L.lang === 'en' ? (d.en || d.name) : d.name);
    list.sort((a, b) => key ? (key(D[a]) - key(D[b]) || D[b].n - D[a].n || nm(D[a]).localeCompare(nm(D[b]))) : nm(D[a]).localeCompare(nm(D[b]), L.lang === 'en' ? 'en' : 'zh-Hans-CN'));
    $('#bf-count').textContent = t('bfCount', list.length);
    const shown = list.slice(0, bState.shown);
    $('#bf-list').innerHTML = shown.map(i => {
      const d = D[i], [a, b] = L.dname(d);
      const row = `<div class="brow" data-i="${i}">${avatar(d, false)}<div><span class="nm">${esc(a)}</span>${b ? `<span class="alt">${esc(b)}</span>` : ''}${badge(d)}</div><div class="meta">${esc(L.country(d.country))} · ${esc(t('dirLine', d.n, ''))}<br>${esc(d.span || '')}</div></div>`;
      return row + (bState.open.has(i) ? `<div class="bopen">${directorCard(i, true)}</div>` : '');
    }).join('') + (list.length > shown.length ? `<button id="bf-more" class="ghost">${esc(t('bfMore', Math.min(60, list.length - shown.length)))}</button>` : '');
    $('#bf-list').querySelectorAll('.brow').forEach(el => el.onclick = () => { const i = +el.dataset.i; bState.open.has(i) ? bState.open.delete(i) : bState.open.add(i); browse(); });
    const more = $('#bf-more'); if (more) more.onclick = () => { bState.shown += 60; browse(); };
    setURL({ bm: null, bg: null, bt: tier, bc: cont, bn: ctry, be: v('#bf-era'), bs: sort === 'n' ? '' : sort, bq: v('#bf-text') });
  }

  function filmRow(fi) {
    const f = ix.data.films[fi], D = ix.data.directors;
    const tags = [f.t ? t('tagTop10') : '', f.s5 ? t('tagS5') : f.s4 ? t('tagS4') : ''].filter(Boolean).map(x => `<span class="tag">${esc(x)}</span>`).join('');
    const dirs = [...f.d.map(i => L.dname(D[i])[0]), ...f.dn].join(L.lang === 'en' ? ', ' : '、');
    return `<div class="brow frow" data-f="${fi}">${poster(f)}<div><span class="nm">${esc(L.ftitle(f))}</span>${tags}<div class="alt">${esc(dirs)}</div></div><div class="meta">${f.year || ''}</div></div>`;
  }
  function browseFilms() {
    const F = ix.data.films, D = ix.data.directors, v = id => $(id).value;
    const q = M.norm(v('#bf-text')), tier = v('#bf-tier'), cont = v('#bf-cont'), ctry = v('#bf-country'), era = +v('#bf-era'), tag = v('#bf-tag'), sort = v('#bf-sort') || 'yd';
    const list = F.map((f, i) => i).filter(i => {
      const f = F[i], ds = f.d.map(j => D[j]);
      if (tier && !ds.some(d => d.tier === tier)) return false;
      if (cont && !ds.some(d => d.continent === cont)) return false;
      if (ctry && !ds.some(d => d.country === ctry)) return false;
      if (era && !(f.year >= era && f.year < era + 10)) return false;
      if (tag && !f[tag] && !(tag === 's4' && f.s5)) return false;
      if (q && ![f.zh, f.orig, f.en, ...f.dn, ...ds.flatMap(d => [d.name, d.en, d.native])].some(x => x && M.norm(x).includes(q))) return false;
      return true;
    });
    const tt = f => L.lang === 'en' ? (f.orig || f.zh) : (f.zh || f.orig);
    if (sort === 'title') list.sort((a, b) => tt(F[a]).localeCompare(tt(F[b]), L.lang === 'en' ? 'en' : 'zh-Hans-CN'));
    else list.sort((a, b) => ((F[a].year || 0) - (F[b].year || 0)) * (sort === 'ya' ? 1 : -1) || tt(F[a]).localeCompare(tt(F[b])));
    $('#bf-count').textContent = t('bfCountF', list.length);
    const shown = list.slice(0, bState.shown);
    $('#bf-list').innerHTML = shown.map(i => filmRow(i) + (bState.open.has('f' + i) ? `<div class="bopen">${filmCard(i)}</div>` : '')).join('')
      + (list.length > shown.length ? `<button id="bf-more" class="ghost">${esc(t('bfMoreF', Math.min(60, list.length - shown.length)))}</button>` : '');
    $('#bf-list').querySelectorAll('.frow').forEach(el => el.onclick = () => { const k = 'f' + el.dataset.f; bState.open.has(k) ? bState.open.delete(k) : bState.open.add(k); browse(); });
    const more = $('#bf-more'); if (more) more.onclick = () => { bState.shown += 60; browse(); };
    setURL({ bm: 'f', bt: tier, bc: cont, bn: ctry, be: v('#bf-era'), bg: tag, bs: sort === 'yd' ? '' : sort, bq: v('#bf-text') });
  }
  document.querySelectorAll('#tab-browse .seg button').forEach(b => b.onclick = () => {
    if (bState.mode === b.dataset.m) return;
    bState.mode = b.dataset.m; bState.shown = 60; bState.open.clear(); browseControls(); browse();
  });
  ['#bf-tier', '#bf-country', '#bf-era', '#bf-tag', '#bf-sort'].forEach(id => $(id).onchange = () => { bState.shown = 60; browse(); });
  $('#bf-cont').onchange = () => { bState.shown = 60; $('#bf-country').value = ''; browseControls(); browse(); };
  $('#bf-text').oninput = () => { bState.shown = 60; browse(); };

  // ---------- suggestions ----------
  const sug = { items: [], on: -1 };
  function curLine() {
    const ta = $('#q'), v = ta.value, p = ta.selectionStart;
    const a = v.lastIndexOf('\n', p - 1) + 1, b = v.indexOf('\n', p);
    return { a, b: b < 0 ? v.length : b, text: v.slice(a, b < 0 ? v.length : b) };
  }
  function suggest() {
    const box = $('#sugg'), { text } = curLine(), q = M.norm(text);
    const cjk = /[\u3400-\u9fff]/.test(text);
    if (!ix || !q || (!cjk && q.length < 2) || /^https?:/i.test(text.trim())) { box.hidden = true; sug.items = []; return; }
    const D = ix.data.directors, F = ix.data.films, res = [];
    const score = (vals) => { let best = 9; for (const x of vals) { if (!x) continue; const k = M.norm(x); if (k === q) return 0; if (k.startsWith(q)) best = Math.min(best, 1); else if (k.includes(q)) best = Math.min(best, 2); } return best; };
    D.forEach((d, i) => { const s = score([d.name, d.en, d.native]); if (s < 9) res.push({ s, w: -d.n, kind: 'd', i }); });
    F.forEach((f, i) => { const s = score([f.zh, f.orig, f.en]); if (s < 9) res.push({ s: s + 0.5, w: -(f.year || 0) / 10000, kind: 'f', i }); });
    res.sort((a, b) => a.s - b.s || a.w - b.w);
    sug.items = res.slice(0, 8); sug.on = -1;
    if (!sug.items.length) { box.hidden = true; return; }
    box.innerHTML = sug.items.map((r, k) => {
      if (r.kind === 'd') { const d = D[r.i], [a, b] = L.dname(d); return `<div data-k="${k}"><span>${esc(a)}</span>${b ? `<span class="s">${esc(b)}</span>` : ''}<span class="k">${esc(t('sugDir'))} · ${esc(L.tier(d.tier))}</span></div>`; }
      const f = F[r.i]; return `<div data-k="${k}"><span>${esc(L.ftitle(f))}</span><span class="s">${f.year || ''}</span><span class="k">${esc(t('sugFilm'))}</span></div>`;
    }).join('');
    box.hidden = false;
    box.querySelectorAll('div[data-k]').forEach(el => el.onmousedown = e => { e.preventDefault(); pick(+el.dataset.k); });
  }
  function pick(k) {
    const r = sug.items[k]; if (!r) return;
    const D = ix.data.directors, F = ix.data.films;
    let val;
    if (r.kind === 'd') { const d = D[r.i]; val = L.lang === 'en' ? (d.en || d.name) : d.name; }
    else { const f = F[r.i]; val = ((L.lang === 'en' ? f.orig : f.zh) || f.orig || f.zh) + (f.year ? ' ' + f.year : ''); }
    const ta = $('#q'), { a, b } = curLine();
    ta.value = ta.value.slice(0, a) + val + ta.value.slice(b);
    const pos = a + val.length; ta.setSelectionRange(pos, pos); ta.focus();
    $('#sugg').hidden = true; sug.items = [];
  }
  $('#q').addEventListener('input', suggest);
  $('#q').addEventListener('blur', () => setTimeout(() => $('#sugg').hidden = true, 100));
  $('#q').addEventListener('keydown', e => {
    if ($('#sugg').hidden || !sug.items.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); sug.on = (sug.on + (e.key === 'ArrowDown' ? 1 : -1) + sug.items.length) % sug.items.length;
      $('#sugg').querySelectorAll('div[data-k]').forEach((el, k) => el.classList.toggle('on', k === sug.on));
    } else if ((e.key === 'Enter' || e.key === 'Tab') && sug.on >= 0 && !(e.metaKey || e.ctrlKey)) { e.preventDefault(); pick(sug.on); }
    else if (e.key === 'Escape') { $('#sugg').hidden = true; }
  });

  function about() {
    const D = ix.data.directors, n = x => D.filter(d => d.tier === x).length;
    $('#about').innerHTML = t('about', D.length, ix.data.films.length, n('核心'), n('常客'), n('入选1部'), esc(ix.data.version), esc(ix.data.source));
    $('#foot').textContent = t('foot', ix.data.version, D.length, ix.data.films.length);
  }

  $('#go').onclick = run;
  $('#q').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) run(); });
  applyStatic();
  $('#status').textContent = t('loading');
  fetch('data/lookup.json', { cache: 'no-cache' }).then(r => r.json()).then(data => {
    ix = M.buildIndex(data); ix.hasPosters = data.films.some(f => f.img); applyStatic();
    const u = new URLSearchParams(location.search), h = u.get('q') || new URLSearchParams(location.hash.slice(1)).get('q');
    if (u.get('bm') === 'f') bState.mode = 'f';
    browseControls();
    for (const [k, id] of [['bg', '#bf-tag'], ['bt', '#bf-tier'], ['bc', '#bf-cont'], ['bn', '#bf-country'], ['be', '#bf-era'], ['bs', '#bf-sort'], ['bq', '#bf-text']]) if (u.get(k)) { $(id).value = u.get(k); if (k === 'bc') browseControls(); }
    if (h) { $('#q').value = h; run(); }
    if (u.get('tab')) showTab(u.get('tab'));
  }).catch(e => { $('#status').textContent = t('loadFail') + e.message; });
})();
