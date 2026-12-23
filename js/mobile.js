// 手册名录 · phone layout.
// The phone has its own shell: a bottom bar for the five places people go, and
// bottom sheets for everything else. app.js still renders every page and owns all
// the state; this file only moves its controls or presses them.
(() => {
  const phone = matchMedia('(max-width: 759px)');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (s, root = document) => root.querySelector(s);
  const $$ = (s, root = document) => [...root.querySelectorAll(s)];
  const tr = (zh, en) => document.documentElement.lang === 'en' ? en : zh;
  const make = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const press = (s) => $(s)?.click();
  const icon = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    home: '<path d="M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4z"/>',
    films: '<rect x="3.5" y="5" width="17" height="14" rx="1.5"/><path d="M8 5v14M16 5v14M3.5 9.7H8M3.5 14.3H8M16 9.7h4.5M16 14.3h4.5"/>',
    top: '<path d="M4 20v-7h5v7M9.500 20V5h5v15M15 20v-10h5v10M3 20h18"/>',
    people: '<circle cx="12" cy="8.500" r="3.700"/><path d="M4.500 20c.6-4 3.600-6 7.500-6s6.900 2 7.500 6"/>',
    saved: '<path d="M6.500 4h11v16L12 15.700 6.500 20z"/>',
    search: '<circle cx="10.800" cy="10.800" r="6.300"/><path d="m15.500 15.500 5 5"/>',
    menu: '<path d="M4 8h16M4 16h16"/>',
    more: '<path d="M5.500 12h.01M12 12h.01M18.500 12h.01" stroke-width="2.800"/>',
    tune: '<path d="M4 7.500h9M18 7.500h2M4 16.500h2M11 16.500h9"/><circle cx="15.500" cy="7.500" r="2.300"/><circle cx="8.500" cy="16.500" r="2.300"/>'
  };

  /* ---------- sheets ---------- */
  const sheet = make('<dialog class="m-sheet" id="m-sheet"><div class="m-grab" aria-hidden="true"></div><h2></h2><div class="m-items"></div></dialog>');
  const filterSheet = make(`<dialog class="m-sheet" id="m-filter"><div class="m-grab" aria-hidden="true"></div>
    <div class="m-sheet-head"><h2></h2><span id="m-reset"></span></div><div id="m-filter-body"></div><button class="m-done"></button></dialog>`);
  document.body.append(sheet, filterSheet);
  for (const d of [sheet, filterSheet]) {
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    window.addEventListener('popstate', () => d.close());
  }
  // items: [label, run or element to press, note]
  function open(title, items) {
    $('h2', sheet).textContent = title;
    $('.m-items', sheet).replaceChildren(...items.filter(Boolean).map(([label, run, note]) => {
      const b = make('<button><span></span></button>');
      $('span', b).textContent = label;
      if (note) b.append(Object.assign(document.createElement('small'), { textContent: note }));
      b.onclick = () => { sheet.close(); typeof run === 'function' ? run() : run.click(); };
      return b;
    }));
    sheet.showModal();
  }
  // Offer an existing control in a sheet, under its own label.
  const offer = (el, label) => el && !el.disabled && [label || el.textContent.trim().replace(/^[＋+]\s*|\s*[↗＋+↓↑]$/g, ''), el];

  /* ---------- top bar and bottom bar ---------- */
  const tools = make('<div class="m-tools"><button id="m-search"></button><button id="m-menu"></button></div>');
  $('header .wrap').append(tools);
  $('#m-search').innerHTML = icon(ICONS.search);
  $('#m-menu').innerHTML = icon(ICONS.menu);
  const bar = make('<nav id="m-nav"></nav>');
  document.body.append(bar);
  const places = {
    home: [['首页', 'Home'], () => press('.tab[data-tab=search]')],
    films: [['电影', 'Films'], () => press('[data-jump=f]')],
    top: [['十佳', 'Top 10'], () => press('#browse-tabs a[href*="top10="]')],
    people: [['导演', 'Directors'], () => press('[data-jump=d]')],
    saved: [['收藏', 'Library'], () => press('.tab[data-tab=watch]')]
  };
  for (const [key, [, go]] of Object.entries(places)) {
    const b = make(`<button data-place="${key}">${icon(ICONS[key])}<span></span></button>`);
    b.onclick = go;
    bar.append(b);
  }
  $('#m-search').onclick = () => {
    if (!document.body.classList.contains('cover')) press('.tab[data-tab=search]');
    $('#q').focus();
  };
  $('#m-menu').onclick = () => {
    const dark = $('#theme').textContent.trim() !== '☾';
    open(tr('更多', 'More'), [
      [tr('电影节', 'Festivals'), $('.tab[data-tab=fest]'), tr('片单与手册导演', 'Programmes and Cahiers directors')],
      [tr('统计', 'Statistics'), $('.tab[data-tab=stats]'), tr('年代、国家、主编时期', 'Decades, countries, editors')],
      [tr('批量查询', 'Batch search'), () => { press('.tab[data-tab=search]'); press('#batchToggle'); }, tr('一次查一份片单', 'Check a whole list')],
      [tr('说明', 'About'), $('.tab[data-tab=about]')],
      [dark ? tr('浅色模式', 'Light mode') : tr('深色模式', 'Dark mode'), $('#theme')],
      [tr('English', '中文'), $('#lang')]
    ]);
  };

  /* ---------- lists: year / decade / editors ---------- */
  const segment = make('<nav class="m-seg" id="m-seg"></nav>');
  const listBar = make('<div id="m-lists-bar"></div>');
  $('#tab-lists').prepend(listBar);
  const more = (id) => make(`<button class="m-more" id="${id}" aria-label="${tr('更多操作', 'More actions')}">${icon(ICONS.more)}</button>`);
  const listMore = more('m-list-more');
  listBar.append(segment, listMore);
  listMore.onclick = () => {
    const box = $('#list-content');
    open($('h1', box).textContent, [
      offer($('#save-year', box)),
      offer($('#official [data-collect]', box), tr('加入片单', 'Add to a list')),
      offer($('.topic-links a', box)),
      offer($('[data-copy20]', box)), offer($('[data-card20]', box)),
      [tr('关于历年榜单', 'About these lists'), () => { const d = $('.list-guide', box); d.classList.add('m-show'); d.open = true; d.scrollIntoView({ block: 'center' }); }]
    ]);
  };
  // The year dial: numerals grow toward the centre; tap the big one for every year.
  function wireDial(dial) {
    dial.dataset.m = 1;
    const items = $$('button', dial);
    follow(dial, items, (el, d) => {
      el.style.setProperty('--d', Math.min(1, Math.abs(d)).toFixed(3));
      el.style.setProperty('--s', Math.max(-1, Math.min(1, d)).toFixed(3));
    });
    dial.addEventListener('click', (e) => {
      if (e.target.getAttribute('aria-pressed') !== 'true') return;
      open(tr('选择年份', 'Choose a year'), []);
      const grid = make('<div class="m-years"></div>');
      grid.append(...items.slice().reverse().map((el) => {
        const b = document.createElement('button');
        b.textContent = el.dataset.year;
        b.disabled = el.disabled;
        if (el === e.target) b.setAttribute('aria-current', 'true');
        b.onclick = () => { sheet.close(); el.click(); };
        return b;
      }));
      $('.m-items', sheet).append(grid);
    });
  }
  // Report how far each child sits from the middle of a scroller, in child widths.
  function follow(scroller, items, paint, after) {
    let frame = 0;
    const run = () => {
      frame = 0;
      if (!scroller.isConnected) return;
      const mid = scroller.scrollLeft + scroller.clientWidth / 2, w = items[0].offsetWidth || 1;
      let near = 0, best = Infinity;
      items.forEach((el, i) => {
        const d = (el.offsetLeft - scroller.offsetLeft * (el.offsetParent !== scroller) + w / 2 - mid) / w;
        paint(el, d);
        if (Math.abs(d) < best) { best = Math.abs(d); near = i; }
      });
      after?.(near);
    };
    scroller.addEventListener('scroll', () => { frame ||= requestAnimationFrame(run); }, { passive: true });
    requestAnimationFrame(run);
  }
  /* ---------- the deck: ten posters you turn with a thumb ---------- */
  const large = (src) => src?.replace(/\/w(185|342)\//, '/w500/');
  function deck(films) {
    films = films.map((f) => ({ ...f, small: f.src, src: large(f.src) }));
    const box = make('<div class="m-deck"><div class="m-glow" aria-hidden="true"></div><div class="m-track"></div><div class="m-now"><b></b><div aria-live="polite"><strong></strong><small></small></div><span></span></div></div>');
    const track = $('.m-track', box), glow = $('.m-glow', box);
    const cards = films.map((f, i) => {
      const card = make('<button class="m-card"><span></span></button>');
      card.dataset.film = f.film;
      card.setAttribute('aria-label', f.rank + ' · ' + f.title);
      const face = card.firstElementChild;
      face.textContent = f.title;
      if (f.src) face.append(Object.assign(new Image(), { src: f.src, alt: '', draggable: false, onerror() { this.remove(); } }));
      // A card at the side comes to the middle first; the middle one opens.
      card.addEventListener('click', (e) => {
        if (i === at) return;
        e.stopPropagation();
        track.scrollTo({ left: card.offsetLeft - (track.clientWidth - card.offsetWidth) / 2, behavior: calm.matches ? 'auto' : 'smooth' });
      });
      return card;
    });
    track.append(...cards);
    let at = -1;
    function show(i) {
      if (i === at) return;
      at = i;
      const f = films[i];
      $('.m-now b', box).textContent = f.rank;
      $('.m-now strong', box).textContent = f.title;
      $('.m-now small', box).textContent = f.note.filter(Boolean).join(' · ');
      if (f.pin) { const p = f.pin.cloneNode(true); $('.m-now > :last-child', box).replaceWith(p); }
      if (f.src) {
        const wash = document.createElement('i');
        wash.style.backgroundImage = `url("${f.small}")`;
        glow.append(wash);
        requestAnimationFrame(() => requestAnimationFrame(() => { $$('i', glow).forEach((x) => x.classList.toggle('on', x === wash)); }));
        setTimeout(() => { while (glow.children.length > 2) glow.firstChild.remove(); }, 720);
      }
    }
    follow(track, cards, (el, d) => {
      const x = calm.matches ? 0 : Math.max(-1.6, Math.min(1.6, d));
      el.style.setProperty('--x', x.toFixed(3));
      el.style.setProperty('--a', Math.abs(x).toFixed(3));
      el.style.zIndex = 20 - Math.round(Math.abs(d) * 4);
    }, show);
    return box;
  }
  function lists() {
    const u = new URLSearchParams(location.search), lang = u.get('lang') || tr('zh', 'en');
    const active = u.has('top10') ? (/s$/.test(u.get('top10')) ? 1 : 0) : 2;
    const decade = $('#list-content .chart-mode a:nth-child(2)');
    if (decade) segment.dataset.decade = new URL(decade.href).searchParams.get('top10');
    segment.innerHTML = [['top10=latest', tr('年度', 'Annual')], ['top10=' + (segment.dataset.decade || '2010s'), tr('年代', 'Decades')], ['editors=1', tr('编辑', 'Editors')]]
      .map(([q, label], i) => `<a href="?${q}&lang=${lang}"${i === active && !u.has('editor') ? ' aria-current="page"' : i === active ? ' class="on"' : ''}>${label}</a>`).join('');
    const box = $('#list-content'), dial = $(':scope > .ruler', box), official = $('#official', box);
    $('#m-list-more').hidden = !official;
    if (dial && !dial.dataset.m) wireDial(dial);
    if (official && !$('.m-deck', official)) {
      const rows = $$('.ranked', official)[0] ? $$('li', $('.ranked', official)).filter((li) => $('[data-film]', li)) : [];
      if (rows.length > 2) $('.ranked', official).before(deck(rows.map((li) => ({
        rank: $('.place', li).firstChild.textContent.trim(), film: $('[data-film]', li).dataset.film, src: $('img', li)?.src,
        title: $('.list-title', li).textContent, note: [$('.original', li)?.textContent, $('.list-by', li)?.textContent.trim()], pin: $('.pin', li)
      })).filter((x) => x.rank)));
    }
    // One editor: keep the newest list open, the rest one tap away.
    const page = $('.editor-picks', box);
    if (page && !page.dataset.m) {
      page.dataset.m = 1;
      $$('[data-pick-year] > details', page).slice(1).forEach((d) => { d.open = false; });
    }
    const groups = $('#editor-groups', box);
    if (groups && !$('#editor-search').value) fold($$('section > h2', groups), true);
  }
  // Turn a run of headings into rows that open on tap.
  function fold(heads, last) {
    heads.forEach((h, i) => {
      if (h.classList.contains('m-fold')) return;
      h.classList.add('m-fold');
      h.tabIndex = 0;
      h.setAttribute('role', 'button');
      const set = (on) => {
        h.setAttribute('aria-expanded', on);
        for (let el = h.nextElementSibling; el && !el.matches('h2'); el = el.nextElementSibling) el.classList.toggle('m-off', !on);
      };
      set(i === (last ? heads.length - 1 : 0));
      h.onclick = () => set(h.getAttribute('aria-expanded') !== 'true');
      h.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); h.click(); } };
    });
  }
  /* ---------- index: one search field, one filter button ---------- */
  const find = make(`<div id="m-find"><button id="m-filter-open">${icon(ICONS.tune)}<b hidden></b></button></div>`);
  const decades = make('<div id="m-decades"></div>');
  $('#browse-tabs').after(find, decades);
  $('#m-filter-open').onclick = () => { paintFilter(); filterSheet.showModal(); };
  $('.m-done', filterSheet).onclick = () => filterSheet.close();
  decades.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const era = $('#bf-era');
    era.value = b.dataset.v;
    era.onchange();
  };
  function paintFilter() {
    $('h2', filterSheet).textContent = tr('筛选', 'Filters');
    $('.m-done', filterSheet).textContent = tr('看结果 · ', 'Show · ') + $('#bf-count').textContent;
  }
  function index() {
    const era = $('#bf-era');
    const key = [...era.options].map((o) => o.value).join() + era.value + document.documentElement.lang;
    if (decades.dataset.key !== key) {
      decades.dataset.key = key;
      decades.innerHTML = [...era.options].map((o) => `<button data-v="${o.value}" aria-pressed="${o.value === era.value}">${o.value ? o.value + 's' : tr('全部', 'All')}</button>`).join('');
      const on = $('[aria-pressed=true]', decades);
      decades.scrollLeft = on.offsetLeft - decades.clientWidth / 2 + on.clientWidth / 2;
    }
    const n = $$('#filter-chips button').length, badge = $('#m-filter-open b');
    badge.hidden = !n;
    badge.textContent = n;
    $('#m-filter-open').setAttribute('aria-label', tr('筛选与排序', 'Filter and sort'));
    if (filterSheet.open) paintFilter();
  }

  /* ---------- library ---------- */
  const libraryMore = more('m-library-more');
  $('.personal-tabs').after(libraryMore);
  libraryMore.onclick = () => open(tr('导出与备份', 'Export and backup'), [
    offer($('#export-csv'), tr('导出到 Letterboxd', 'Export to Letterboxd')),
    ...$$('#backup-tools button').map((b) => offer(b))
  ]);

  /* ---------- film and director pages ---------- */
  const dialog = $('#detail');
  const detailMore = more('m-detail-more');
  $('#close').after(detailMore);
  detailMore.onclick = () => open($('h2', dialog).textContent, [
    offer($('.sheet-actions .add-list', dialog), tr('加入片单', 'Add to a list')),
    !$('#copy-detail').hidden && [tr('复制链接', 'Copy link'), $('#copy-detail')],
    offer($('[data-copy20]', dialog)), offer($('[data-card20]', dialog)),
    offer($('.director-sheet .bulk', dialog)),
    offer($('.director-sheet .topic-links a', dialog)),
    offer($('[data-report20]', dialog))
  ]);
  function detail() {
    const art = $('.film-lead .art img', dialog);
    const lead = $('.film-lead', dialog);
    if (lead && art && !$('.m-back', lead)) {
      const back = make('<div class="m-back" aria-hidden="true"></div>');
      back.style.backgroundImage = `url("${art.currentSrc || art.src}")`;
      lead.prepend(back);
      art.src = large(art.src);
    }
    const text = $('.synopsis', dialog);
    if (text && !text.dataset.m) {
      text.dataset.m = 1;
      if (text.textContent.length > 130) {
        text.classList.add('m-clamp');
        const b = make('<button class="m-open"></button>');
        b.textContent = tr('展开', 'Read more');
        b.onclick = () => { text.classList.remove('m-clamp'); b.remove(); };
        text.append(b);
      }
    }
    for (const box of $$('.records section', dialog)) {
      const rows = $$(':scope > div', box).filter((d) => !d.matches('.ranks'));
      if (rows.length <= 4 || box.dataset.m) continue;
      box.dataset.m = 1;
      rows.slice(3).forEach((r) => r.classList.add('m-off'));
      const b = make('<button class="m-open"></button>');
      b.textContent = tr(`查看全部 ${rows.length} 位编辑`, `All ${rows.length} editors`);
      b.onclick = () => { rows.forEach((r) => r.classList.remove('m-off')); b.remove(); };
      rows.at(-1).after(b);
    }
  }

  // Turn the poster with a finger.
  let held;
  dialog.addEventListener('pointerdown', (e) => {
    const art = e.target.closest('.film-lead .art');
    if (!art || !phone.matches || calm.matches) return;
    held = { art, x: e.clientX, y: e.clientY };
  });
  dialog.addEventListener('pointermove', (e) => {
    if (!held) return;
    const x = e.clientX - held.x, y = e.clientY - held.y;
    if (!held.on && Math.abs(x) < 6) return;
    held.on = true;
    held.art.classList.add('held');
    const ry = Math.max(-38, Math.min(38, x * .32));
    held.art.style.setProperty('--ry', ry + 'deg');
    held.art.style.setProperty('--rx', Math.max(-16, Math.min(16, y * -.14)) + 'deg');
    held.art.style.setProperty('--g', 50 - ry * 1.4 + '%');
    held.art.style.setProperty('--go', Math.min(.7, Math.abs(ry) / 40));
  });
  const drop = () => {
    if (!held) return;
    const { art, on } = held;
    held = null;
    art.classList.remove('held');
    for (const v of ['--rx', '--ry', '--go']) art.style.removeProperty(v);
    if (on) dialog.addEventListener('click', (e) => { if (e.target.closest('.film-lead .art')) { e.stopPropagation(); e.preventDefault(); } }, { capture: true, once: true });
  };
  for (const type of ['pointerup', 'pointercancel']) dialog.addEventListener(type, drop);
  // The poster sinks back as the page scrolls, and the title docks at the top.
  const dock = make('<div id="m-dock" aria-hidden="true"><span></span></div>');
  detailMore.after(dock);
  dialog.addEventListener('scroll', () => {
    const h = $('h2', dialog), art = $('.film-lead .art', dialog);
    if (!h || !phone.matches) return;
    const on = h.getBoundingClientRect().bottom < 50;
    if (on) dock.firstChild.textContent = h.textContent;
    dock.classList.toggle('on', on);
    if (art && !calm.matches) art.style.setProperty('--p', Math.min(1, dialog.scrollTop / 420).toFixed(3));
  }, { passive: true });

  /* ---------- hold a poster to save it ---------- */
  let hold, kept;
  document.addEventListener('pointerdown', (e) => {
    const tile = phone.matches && e.target.closest('.tile');
    kept = false;
    if (!tile) return;
    hold = { x: e.clientX, y: e.clientY, timer: setTimeout(() => { kept = true; $('.pin', tile)?.click(); navigator.vibrate?.(12); }, 460) };
  });
  document.addEventListener('pointermove', (e) => { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) clearTimeout(hold.timer); });
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => { clearTimeout(hold?.timer); hold = null; });
  document.addEventListener('contextmenu', (e) => { if (phone.matches && e.target.closest('.tile, .m-card')) e.preventDefault(); });
  document.addEventListener('click', (e) => {
    if (!kept || !e.isTrusted || !e.target.closest('.tile')) return;
    kept = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);

  /* ---------- home: this year's Top 10 as a shelf ---------- */
  const annual = make('<section id="m-annual"><div class="m-shelf-head"><h2></h2><button></button></div><div class="m-slot"></div></section>');
  $('#shelf').before(annual);
  $('.m-shelf-head button', annual).onclick = places.top[1];
  async function home() {
    const M = self.CDR?.shelfTop;
    if (!M || annual.dataset.lang === document.documentElement.lang) return;
    annual.dataset.lang = document.documentElement.lang;
    const { year, films } = await M();
    $('h2', annual).textContent = tr(year + ' 年度十佳', year + ' Top 10');
    $('.m-shelf-head button', annual).textContent = tr('历年榜单', 'All years');
    $('.m-slot', annual).replaceChildren(deck(films.map((f) => ({ ...f, pin: make(f.pin) }))));
  }

  /* ---------- keep the shell in step with app.js ---------- */
  function where() {
    if (document.body.classList.contains('cover')) return 'home';
    const id = $('.panel.active')?.id;
    if (id === 'tab-lists') return 'top';
    if (id === 'tab-watch') return 'saved';
    if (id === 'tab-browse') return $('#bf-genre').hidden ? 'people' : 'films';
    return '';
  }
  function labels() {
    for (const [key, [label]] of Object.entries(places)) $(`[data-place=${key}] span`, bar).textContent = tr(...label);
    bar.setAttribute('aria-label', tr('主要页面', 'Main pages'));
    $('#m-search').setAttribute('aria-label', tr('搜索', 'Search'));
    $('#m-menu').setAttribute('aria-label', tr('更多', 'More'));
    libraryMore.setAttribute('aria-label', tr('导出与备份', 'Export and backup'));
  }
  function sync() {
    const here = where();
    $$('button', bar).forEach((b) => b.dataset.place === here ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    labels();
    if (here === 'top') lists();
    if (here === 'films' || here === 'people') index();
    if (here === 'home') home();
    if ($('#tab-stats.active')) fold($$('#tab-stats > h2'));
    if (dialog.open) detail();
  }
  // Controls that live in the filter sheet on a phone and in the page elsewhere.
  const homes = new Map();
  function move(el, to, first) {
    if (!homes.has(el)) { const mark = document.createComment(''); el.before(mark); homes.set(el, mark); }
    first ? to.prepend(el) : to.append(el);
  }
  let watcher, queued;
  function layout() {
    if (phone.matches) {
      move($('#bf-text'), find, true);
      move($('.reset'), $('#m-reset'));
      for (const s of ['#filters', '#film-time', '#view-switch']) move($(s), $('#m-filter-body'));
      watcher ||= new MutationObserver(() => {
        if (queued) return;
        queued = requestAnimationFrame(() => { sync(); watcher.takeRecords(); queued = 0; });
      });
      watcher.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
      watcher.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      for (const s of ['main', '#detail-body']) watcher.observe($(s), { childList: true, subtree: true });
      $$('.panel').forEach((p) => watcher.observe(p, { attributes: true, attributeFilter: ['class'] }));
      sync();
    } else {
      watcher?.disconnect();
      for (const [el, mark] of homes) mark.replaceWith(el);
      homes.clear();
      sheet.close();
      filterSheet.close();
    }
  }
  phone.addEventListener('change', layout);
  layout();
})();
