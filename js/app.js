(function () {
  'use strict';
  const M = window.CahiersMatch;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let ix = null;

  document.querySelectorAll('.tab').forEach(b => b.onclick = () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === b));
    document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + b.dataset.tab));
    if (b.dataset.tab === 'fest') loadFestivals();
  });

  const badge = d => `<span class="badge b-${esc(d.tier)}">手册·${esc(d.tier)}</span>`;
  const noBadge = '<span class="badge b-none">不在手册名单</span>';
  function filmLine(f) {
    const tags = [f.t ? '年度十佳' : '', f.s5 ? 'Allociné 五星' : f.s4 ? 'Allociné 四星' : ''].filter(Boolean).map(t => `<span class="tag">${t}</span>`).join('');
    const title = f.zh && f.zh !== f.orig ? `${esc(f.zh)}（${esc(f.orig)}）` : esc(f.orig || f.zh);
    const link = f.link ? ` <a href="${esc(f.link)}" target="_blank" rel="noopener" class="src">↗</a>` : '';
    return `${title}，${f.year || '?'}${tags}${link}`;
  }
  function directorCard(i, open) {
    const d = ix.data.directors[i];
    const alt = [d.en, d.native].filter(x => x && x !== d.name);
    const films = ix.filmsOf[i];
    return `<div class="card"><h3>${esc(d.name)}${badge(d)}</h3>
      ${alt.length ? `<div class="alt">${esc([...new Set(alt)].join(' / '))}</div>` : ''}
      <div class="stats"><span>${esc(d.country)} · ${esc(d.continent)}</span><span>手册入选 <b>${d.n}</b> 部</span>
        ${d.recent ? `<span>近十年 <b>${d.recent}</b> 部</span>` : ''}${d.top10 ? `<span>年度十佳 <b>${d.top10}</b> 次</span>` : ''}
        ${d.s5 ? `<span>Allociné 五星 <b>${d.s5}</b></span>` : ''}${d.s4 ? `<span>四星 <b>${d.s4}</b></span>` : ''}
        <span>${esc(d.span)}</span></div>
      <details${open ? ' open' : ''}><summary>入选影片（${films.length}）</summary><ul class="films">${films.map(f => `<li>${filmLine(ix.data.films[f])}</li>`).join('')}</ul></details></div>`;
  }
  function filmCard(fi) {
    const f = ix.data.films[fi];
    const ds = f.d.map(i => { const d = ix.data.directors[i]; return `<div class="dir-line">导演：<b>${esc(d.name)}</b>${d.en && d.en !== d.name ? ` <span class="alt">${esc(d.en)}</span>` : ''}${badge(d)} <span class="muted">入选 ${d.n} 部 · ${esc(d.country)}</span></div>`; }).join('')
      + f.dn.map(n => `<div class="dir-line">导演：${esc(n)}</div>`).join('');
    return `<div class="card"><div class="film-title">${filmLine(f)}</div>${ds}<div class="src">这部片本身就在手册好评片单里${f.p.length ? '（' + esc(f.p.join('、')) + ' 时期）' : ''}</div></div>`;
  }
  function wdCard(f) {
    const ds = f.directors.map(x => x.idx != null
      ? (() => { const d = ix.data.directors[x.idx]; return `<div class="dir-line">导演：<b>${esc(d.name)}</b>${d.en && d.en !== d.name ? ` <span class="alt">${esc(d.en)}</span>` : ''}${badge(d)} <span class="muted">入选 ${d.n} 部</span></div>`; })()
      : `<div class="dir-line">导演：${esc(x.name)}${noBadge}</div>`).join('');
    const t = f.en && f.en !== f.title ? `${esc(f.title)}（${esc(f.en)}）` : esc(f.title);
    return `<div class="card"><div class="film-title">${t}，${f.year || '?'} <a class="src" href="https://www.wikidata.org/wiki/${f.q}" target="_blank" rel="noopener">Wikidata ↗</a></div>${ds}<div class="src">这部片不在手册片单里，导演信息来自 Wikidata</div></div>`;
  }

  async function run() {
    const lines = $('#q').value.split('\n').map(M.parseLine).filter(Boolean).slice(0, 50);
    const out = $('#results'); out.innerHTML = '';
    if (!lines.length) return;
    const params = new URLSearchParams({ q: lines.map(l => l.raw).join('\n') });
    history.replaceState(null, '', '#' + params.toString());
    for (const q of lines) {
      const box = document.createElement('div'); out.appendChild(box);
      const head = `<div class="q">查询：<b>${esc(q.raw)}</b></div>`;
      const r = M.lookupLocal(ix, q);
      let html = '';
      if (r.directors.length) html += r.directors.slice(0, 8).map((i, k) => directorCard(i, r.directors.length === 1 && !r.films.length && ix.filmsOf[i].length <= 12)).join('');
      if (r.films.length) html += r.films.slice(0, 10).map(filmCard).join('');
      if (r.fuzzy && html) html = `<div class="muted">没有完全一致的结果，下面是名字里包含这几个字的：</div>` + html;
      if (html && !r.fuzzy) { box.innerHTML = head + html; continue; }
      if (!$('#live').checked) { box.innerHTML = head + (html || '<div class="muted">名单里没有找到。</div>'); continue; }
      box.innerHTML = head + html + '<div class="muted">名单里没有完全一致的结果，正在查 Wikidata…</div>';
      try {
        const wd = await M.lookupWikidata(ix, q);
        box.innerHTML = head + html + (wd.length ? wd.map(wdCard).join('') : '<div class="muted">Wikidata 上也没有找到这部片。可以试试原名或英文名，或者贴豆瓣链接。</div>');
      } catch (e) {
        box.innerHTML = head + html + `<div class="muted">联网查询失败（${esc(e.message)}），请稍后再试。</div>`;
      }
    }
  }

  let festLoaded = false;
  async function loadFestivals() {
    if (festLoaded) return; festLoaded = true;
    const list = $('#fest-list');
    let idx = [];
    try { idx = await (await fetch('data/festivals/index.json', { cache: 'no-cache' })).json(); } catch (e) { }
    if (!idx.length) { list.innerHTML = '<p class="muted">还没有导入电影节片单。电影节公布片单后会出现在这里。</p>'; return; }
    list.innerHTML = idx.map((f, k) => `<span class="fest-item" data-k="${k}">${esc(f.name)}</span>`).join('');
    list.querySelectorAll('.fest-item').forEach(el => el.onclick = () => showFest(idx[+el.dataset.k], el));
    showFest(idx[0], list.querySelector('.fest-item'));
  }
  async function showFest(meta, el) {
    document.querySelectorAll('.fest-item').forEach(x => x.classList.toggle('active', x === el));
    const body = $('#fest-body'); body.innerHTML = '<p class="muted">加载中…</p>';
    const fest = await (await fetch('data/festivals/' + meta.file, { cache: 'no-cache' })).json();
    const hit = fest.films.filter(f => (f.d || []).length);
    const rank = { '核心': 0, '常客': 1, '入选1部': 2 };
    const best = f => Math.min(...f.d.map(i => rank[ix.data.directors[i].tier] ?? 3));
    const sections = [...new Set(fest.films.map(f => f.section || '片单'))];
    let html = `<h2>${esc(fest.name)}</h2><p class="muted">共 ${fest.films.length} 部，其中 <b>${hit.length}</b> 部出自手册好评导演。${fest.url ? `<a href="${esc(fest.url)}" target="_blank" rel="noopener">官方片单 ↗</a>` : ''}${fest.updated ? ' · 更新于 ' + esc(fest.updated) : ''}</p>`;
    for (const s of sections) {
      const fs = hit.filter(f => (f.section || '片单') === s).sort((a, b) => best(a) - best(b));
      if (!fs.length) continue;
      html += `<h2>${esc(s)}（${fs.length}）</h2>` + fs.map(f => `<div class="card"><div class="film-title">${esc(f.title)}${f.orig && f.orig !== f.title ? '（' + esc(f.orig) + '）' : ''}</div>${f.d.map(i => { const d = ix.data.directors[i]; return `<div class="dir-line">导演：<b>${esc(d.name)}</b>${d.en && d.en !== d.name ? ` <span class="alt">${esc(d.en)}</span>` : ''}${badge(d)} <span class="muted">入选 ${d.n} 部 · ${esc(d.span)}</span></div>`; }).join('')}</div>`).join('');
    }
    const rest = fest.films.filter(f => !(f.d || []).length);
    if (rest.length) html += `<details><summary>其余 ${rest.length} 部（导演不在手册名单）</summary><ul class="films">${rest.map(f => `<li>${esc(f.title)}${f.director ? ' — ' + esc(f.director) : ''}${f.section ? ' <span class="tag">' + esc(f.section) + '</span>' : ''}</li>`).join('')}</ul></details>`;
    body.innerHTML = html;
  }

  function about() {
    const D = ix.data.directors, n = t => D.filter(d => d.tier === t).length;
    $('#about').innerHTML = `<p>名单来自《电影手册》历年好评影片的整理：原始好评片单、各主编时期豆列、历年十佳、Allociné 上的手册四星和五星评分等，共 <b>${D.length}</b> 位导演、<b>${ix.data.films.length}</b> 部影片。</p>
      <p>分档按导演入选手册好评片单的片数：<span class="badge b-核心">核心</span> 5 部以上（${n('核心')} 位）、<span class="badge b-常客">常客</span> 2–4 部（${n('常客')} 位）、<span class="badge b-入选1部">入选1部</span>（${n('入选1部')} 位）。</p>
      <p>导演的英文名、原名，以及名单以外影片的导演信息来自 <a href="https://www.wikidata.org" target="_blank" rel="noopener">Wikidata</a>，可能有遗漏或错配。</p>
      <p>数据版本：${esc(ix.data.version)}（${esc(ix.data.source)}）</p>`;
    $('#foot').textContent = `数据版本 ${ix.data.version} · ${D.length} 位导演 · ${ix.data.films.length} 部影片`;
  }

  $('#go').onclick = run;
  $('#q').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) run(); });
  $('#status').textContent = '正在加载数据…';
  fetch('data/lookup.json').then(r => r.json()).then(data => {
    ix = M.buildIndex(data); $('#status').textContent = 'Ctrl/⌘ + Enter 也可以查询'; about();
    const h = new URLSearchParams(location.hash.slice(1)).get('q');
    if (h) { $('#q').value = h; run(); }
  }).catch(e => { $('#status').textContent = '数据加载失败：' + e.message; });
})();
