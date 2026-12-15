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
    if (ix) { $('#status').textContent = t('hint'); about(); }
  }
  $('#lang').onclick = () => {
    L.set(L.lang === 'en' ? 'zh' : 'en'); applyStatic();
    if (lastRun) run();
    if (festCur) showFest(festCur.meta, festCur.el);
    else if (festIdx) renderFestList();
  };

  document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === b));
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + b.dataset.tab));
    if (b.dataset.tab === 'fest') loadFestivals();
  });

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
  function directorCard(i, open) {
    const d = ix.data.directors[i], [a, b] = L.dname(d);
    const alt = [...new Set([b, d.native].filter(x => x && x !== a))];
    const films = ix.filmsOf[i];
    const ini = esc(([...(d.en || d.name).replace(/[^\p{L}]/gu, '')][0] || '?').toUpperCase());
    const av = d.img
      ? `<a class="avatar" href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(d.img)}" target="_blank" rel="noopener" title="Wikimedia Commons"><img loading="lazy" alt="" src="https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(d.img)}?width=160" onerror="this.parentNode.outerHTML='<span class=&quot;avatar ini&quot;>${ini}</span>'"></a>`
      : `<span class="avatar ini">${ini}</span>`;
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
    return `<div class="card"><div class="film-title">${filmLine(f)}</div>${f.d.map(dirLine).join('')}${f.dn.map(n => `<div class="dir-line">${t('director')}${esc(n)}</div>`).join('')}<div class="src">${esc(t('inList', f.p.join(L.lang === 'en' ? ', ' : '、')))}</div></div>`;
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
    history.replaceState(null, '', location.pathname + location.search + '#' + new URLSearchParams({ q: lines.map(l => l.raw).join('\n') }));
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
    ix = M.buildIndex(data); applyStatic();
    const h = new URLSearchParams(location.hash.slice(1)).get('q');
    if (h) { $('#q').value = h; run(); }
  }).catch(e => { $('#status').textContent = t('loadFail') + e.message; });
})();
