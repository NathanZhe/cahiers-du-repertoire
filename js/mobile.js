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
  const CDR = self.CDR || {};
  const RISE = 'cubic-bezier(.22, .8, .24, 1)', PUSH = 'cubic-bezier(.32, .72, 0, 1)';
  const moving = () => phone.matches && !calm.matches;
  // What makes up a page between the two bars, in order.
  const sections = ['main', '#feature', '#m-annual', '#shelf', '#m-feed', '#foot'];
  const buzz = (ms = 10) => navigator.vibrate?.(ms);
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
  const sheet = make('<dialog class="m-sheet" id="m-sheet"><div class="m-handle"><div class="m-grab" aria-hidden="true"></div><h2></h2></div><div class="m-items"></div></dialog>');
  const filterSheet = make(`<dialog class="m-sheet" id="m-filter"><div class="m-handle"><div class="m-grab" aria-hidden="true"></div>
    <div class="m-sheet-head"><h2></h2><span id="m-reset"></span></div></div><div id="m-filter-body"></div><button class="m-done"></button></dialog>`);
  document.body.append(sheet, filterSheet);
  // Closing is immediate for the page; what slides away is a picture of the sheet.
  function shut(d, from = 0) {
    if (!d.open) return;
    if (moving() && d.showPopover) {
      const ghost = d.cloneNode(true), top = d.scrollTop, h = d.offsetHeight;
      $$('select', d).forEach((el, i) => { $$('select', ghost)[i].value = el.value; });
      for (const el of [ghost, ...$$('[id]', ghost)]) if (el !== ghost) el.removeAttribute('id');
      ghost.removeAttribute('open');
      ghost.popover = 'manual';
      ghost.inert = true;
      ghost.classList.add('m-leaving');
      document.body.append(ghost);
      ghost.showPopover();
      ghost.scrollTop = top;
      const ms = Math.max(140, 280 * (1 - from / h));
      ghost.animate([{ transform: `translateY(${from}px)` }, { transform: 'translateY(105%)' }], { duration: ms, easing: 'cubic-bezier(.4, 0, .7, .6)', fill: 'forwards' })
        .finished.finally(() => ghost.remove());
      veil(Math.max(0, 1 - from / h), 0, ms);
    }
    d.style.transform = '';
    d.close();
  }
  // The dimming behind a sheet, as one element so it can follow a finger.
  const shade = make('<div id="m-shade" aria-hidden="true"></div>');
  document.body.append(shade);
  function veil(from, to, ms) {
    shade.getAnimations().forEach((a) => a.cancel());
    shade.style.opacity = to;
    if (ms && !calm.matches) shade.animate([{ opacity: from }, { opacity: to }], { duration: ms, easing: 'ease-out' });
  }
  function raise(d) {
    d.style.transform = '';
    d.showModal();
    d.scrollTop = 0;
    d.classList.toggle('fits', d.scrollHeight <= d.clientHeight + 1);
    veil(0, 1, 260);
    if (moving()) d.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 380, easing: PUSH });
  }
  for (const d of [sheet, filterSheet]) {
    d.addEventListener('click', (e) => { if (e.target === d && e.clientY < d.getBoundingClientRect().top) shut(d); });
    d.addEventListener('cancel', (e) => { e.preventDefault(); shut(d); });
    window.addEventListener('popstate', () => shut(d));
    // Pull it down to put it away.
    let grab;
    d.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.target.closest('select, input') || !(d.classList.contains('fits') || e.target.closest('.m-handle'))) return;
      grab = { id: e.pointerId, y: e.clientY, at: e.clientY, t: e.timeStamp, v: 0 };
    });
    d.addEventListener('pointermove', (e) => {
      if (!grab || e.pointerId !== grab.id) return;
      const y = e.clientY - grab.y;
      if (!grab.on && y < 7) return;
      if (!grab.on) { grab.on = true; grab.y += 7; }
      grab.v = (e.clientY - grab.at) / Math.max(1, e.timeStamp - grab.t);
      grab.at = e.clientY; grab.t = e.timeStamp;
      grab.d = Math.max(0, e.clientY - grab.y);
      d.style.transform = `translateY(${grab.d}px)`;
      shade.style.opacity = 1 - grab.d / d.offsetHeight;
    });
    const release = () => {
      const g = grab;
      grab = null;
      if (!g?.on) return;
      d.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); }, { capture: true, once: true });
      setTimeout(() => d.dispatchEvent(new Event('click')), 0);   // never swallow a later, real tap
      if (g.d > d.offsetHeight * .3 || g.v > .5) return shut(d, g.d);
      d.animate([{ transform: `translateY(${g.d}px)` }, { transform: 'none' }], { duration: 320, easing: RISE });
      d.style.transform = '';
      veil(1 - g.d / d.offsetHeight, 1, 200);
    };
    for (const type of ['pointerup', 'pointercancel']) d.addEventListener(type, release);
  }
  // items: [label, run or element to press, note]
  function open(title, items) {
    $('h2', sheet).textContent = title;
    $('.m-items', sheet).replaceChildren(...items.filter(Boolean).map(([label, run, note]) => {
      const b = make('<button><span></span></button>');
      $('span', b).textContent = label;
      if (note) b.append(Object.assign(document.createElement('small'), { textContent: note }));
      b.onclick = () => { shut(sheet); typeof run === 'function' ? run() : run.click(); };
      return b;
    }));
    raise(sheet);
  }
  // Offer an existing control in a sheet, under its own label.
  const offer = (el, label) => el && !el.disabled && [label || el.textContent.trim().replace(/^[＋+]\s*|\s*[↗＋+↓↑]$/g, ''), el];

  /* ---------- top bar and bottom bar ---------- */
  const tools = make('<div class="m-tools"><button id="m-search"></button><button id="m-menu"></button></div>');
  $('header .wrap').append(tools);
  $('#m-search').innerHTML = icon(ICONS.search);
  $('#m-menu').innerHTML = icon(ICONS.menu);
  const bar = make('<nav id="m-nav"><i aria-hidden="true"></i></nav>');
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
    b.onclick = () => tab(key, go);
    bar.append(b);
  }
  // Each place keeps its page, its filters and its scroll position.
  const order = Object.keys(places), left = {};
  let toward = 0;
  function tab(key, go) {
    const here = where();
    if (key === here) {
      if (scrollY > 4) return scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
      toward = 0;
      return go();
    }
    if (CDR.mark && here) left[here] = CDR.mark();
    toward = here ? Math.sign(order.indexOf(key) - order.indexOf(here)) : -1;
    const was = left[key];
    if (!was) return go();
    const url = new URL(was.href);
    url.searchParams.set('lang', new URLSearchParams(location.search).get('lang') || tr('zh', 'en'));
    CDR.visit(url.href, was.pos);
  }
  // A short sideways step as the page changes; the bars stay still.
  CDR.page = () => {
    const step = toward || (CDR.going === 'history' ? -1 : 1), still = CDR.going === 'still' || !CDR.ready;
    toward = 0;
    if (still || !moving()) return;
    queueMicrotask(() => {
      const home = document.body.classList.contains('cover');
      for (const el of home ? sections : ['.panel.active'])
        $(el)?.animate([{ transform: `translate3d(${step * 34}px, 0, 0)`, opacity: .001 }, { opacity: 1, offset: .6 }, { transform: 'none', opacity: 1 }], { duration: 340, easing: PUSH });
    });
  };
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

  // Searching from the cover: the field travels up to make room for the answers.
  const cancel = make('<button id="m-cancel"></button>'), field = $('#q'), box = $('.query');
  $('#tab-search').append(cancel);
  // Tapping the empty ground cancels too, and never reaches the cover underneath.
  const ground = (e) => e.target === cancel || e.target.id === 'tab-search' && e.target.classList.contains('typing');
  document.addEventListener('pointerdown', (e) => { if (phone.matches && ground(e)) e.stopPropagation(); }, true);
  $('#tab-search').addEventListener('click', (e) => {
    if (!phone.matches || !ground(e)) return;
    field.value = '';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.blur();
    $('#tab-search').classList.remove('typing');
  });
  // The keyboard goes away once there is something to read.
  const done = () => { if (phone.matches) setTimeout(() => field.blur(), 0); };
  field.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) done(); });
  $('#go').addEventListener('click', done);
  $('#sugg').addEventListener('click', (e) => { if (!e.target.closest('[data-forget], [data-clear-history]')) done(); });
  const rising = new MutationObserver((records) => {
    const on = $('#tab-search').classList.contains('typing');
    if (records.at(-1).oldValue?.includes('typing') === on || !moving() || !document.body.classList.contains('cover')) return;
    const to = box.getBoundingClientRect().top;
    if (fieldY != null && Math.abs(fieldY - to) < innerHeight) box.animate([{ transform: `translate3d(0, ${fieldY - to}px, 0)` }, { transform: 'none' }], { duration: 340, easing: PUSH });
    fieldY = to;
  });
  let fieldY;
  field.addEventListener('pointerdown', () => { fieldY = box.getBoundingClientRect().top; });
  rising.observe($('#tab-search'), { attributes: true, attributeFilter: ['class'], attributeOldValue: true });

  /* ---------- lists: year / decade / editors ---------- */
  const segment = make('<nav class="m-seg" id="m-seg"></nav>');
  const listBar = make('<div id="m-lists-bar"></div>');
  $('#tab-lists').prepend(listBar);
  const more = (id) => make(`<button class="m-more" id="${id}" aria-label="${tr('更多操作', 'More actions')}">${icon(ICONS.more)}</button>`);
  const listMore = more('m-list-more');
  listBar.append(segment);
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
  let dialAt, turned = 0;
  function wireDial(dial) {
    dial.dataset.m = 1;
    // Travel from the year that was showing instead of jumping to the new one.
    const on = $$('button', dial).findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    for (const b of $$('button', dial)) b.innerHTML = `<span>${b.textContent}</span>`;
    if (dialAt && dialAt.n === dial.childElementCount && dialAt.on !== on && moving()) {
      const to = dial.scrollLeft;
      dial.scrollLeft = dialAt.left;
      if (Math.abs(to - dialAt.left) > 1) dial.scrollTo({ left: to, behavior: 'smooth' });
    }
    turned = dialAt ? Math.sign(on - dialAt.on) : 0;
    dialAt = { n: dial.childElementCount, on, left: dial.scrollLeft };
    dial.addEventListener('scroll', () => { dialAt.left = dial.scrollLeft; }, { passive: true });
    const items = $$('button', dial);
    follow(dial, items, 'span', (el, d) => {
      const x = Math.max(-1, Math.min(1, d)), a = Math.abs(x);
      el.style.transform = `translateX(${(-12 * x).toFixed(1)}px) scale(${(1 - a * .5).toFixed(3)})`;
      el.style.opacity = (1 - a * .55).toFixed(3);
    });
    dial.addEventListener('click', (e) => {
      const now = e.target.closest('button');
      if (now?.getAttribute('aria-pressed') !== 'true') return;
      open(tr('选择年份', 'Choose a year'), []);
      const grid = make('<div class="m-years"></div>');
      grid.append(...items.slice().reverse().map((el) => {
        const b = document.createElement('button');
        b.textContent = el.dataset.year;
        b.disabled = el.disabled;
        if (el === now) b.setAttribute('aria-current', 'true');
        b.onclick = () => { shut(sheet); el.click(); };
        return b;
      }));
      $('.m-items', sheet).append(grid);
    });
  }
  // Report how far each child sits from the middle of a scroller, in child widths.
  // Children are equally wide, so the scroll position alone gives every distance and
  // nothing is measured while the finger moves. Browsers that can tie an animation to
  // scrolling do the turning in CSS; there `paint` is not needed at all.
  const scrub = !calm.matches && CSS.supports('animation-timeline: view(inline)') && CSS.supports('animation-range: cover');
  function follow(scroller, items, face, paint, after) {
    let frame = 0, w = 0, last = -1;
    const faces = items.map((el) => $(face, el));
    const run = () => {
      frame = 0;
      if (!scroller.isConnected) return;
      w ||= items[0].getBoundingClientRect().width || items[0].offsetWidth;
      if (!w) return;
      const at = scroller.scrollLeft / w, near = Math.max(0, Math.min(items.length - 1, Math.round(at)));
      if (!(scrub && innerWidth <= 446)) for (let i = 0; i < items.length; i++) {
        const d = i - at;
        if (Math.abs(d) < 3 || Math.abs(i - last) < 3) paint(faces[i], d);
      }
      if (near !== last) { after?.(near); last = near; }
    };
    scroller.addEventListener('scroll', () => { frame ||= requestAnimationFrame(run); }, { passive: true });
    new ResizeObserver(() => { w = 0; last = -1; run(); }).observe(scroller);
    run();
    return () => w;
  }
  /* ---------- the deck: ten posters you turn with a thumb ---------- */
  const sized = (src, size) => src?.replace(/\/w\d+\//, '/' + size + '/');
  const large = (src) => sized(src, 'w500');
  let washed = '';
  function deck(films, carry) {
    films = films.map((f) => ({ ...f, small: sized(f.src, 'w92'), src: large(f.src) }));
    const box = make('<div class="m-deck"><div class="m-glow" aria-hidden="true"></div><div class="m-track"></div><div class="m-now"><b></b><div aria-live="polite"><strong></strong><small></small></div><span></span></div></div>');
    const track = $('.m-track', box), glow = $('.m-glow', box);
    const cards = films.map((f, i) => {
      const card = make('<button class="m-card"><span><i></i></span></button>');
      card.dataset.film = f.film;
      card.setAttribute('aria-label', f.rank + ' · ' + f.title);
      const face = card.firstElementChild;
      face.firstChild.textContent = f.title;
      if (f.src) face.append(Object.assign(new Image(), { src: f.src, alt: '', draggable: false, decoding: 'async', loading: i < 4 ? 'eager' : 'lazy', onerror() { this.remove(); } }));
      // A card at the side comes to the middle first; the middle one opens.
      card.addEventListener('click', (e) => {
        if (i === at) return;
        e.stopPropagation();
        track.scrollTo({ left: i * width(), behavior: calm.matches ? 'auto' : 'smooth' });
      });
      return card;
    });
    track.append(...cards);
    let at = -1;
    const now = $('.m-now', box), rank = $('b', now), words = $('div', now);
    function wash(src) {
      const el = document.createElement('i');
      el.style.backgroundImage = `url("${src}")`;
      glow.append(el);
      return el;
    }
    if (carry && washed) wash(washed).classList.add('on');
    let washing;
    function show(i) {
      const step = Math.sign(i - at), first = at < 0;
      if (i === at) return;
      at = i;
      const f = films[i];
      cards.forEach((c, k) => { c.style.zIndex = 20 - Math.abs(k - i); });
      rank.textContent = f.rank;
      $('strong', words).textContent = f.title;
      $('small', words).textContent = f.note.filter(Boolean).join(' · ');
      if (f.pin) { const p = f.pin.cloneNode(true); now.lastElementChild.replaceWith(p); }
      if (!first && moving()) for (const el of [rank, words])
        el.animate([{ transform: `translate3d(${step * 14}px, 0, 0)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: RISE });
      // The colour behind follows once the cards slow down.
      clearTimeout(washing);
      washing = setTimeout(() => {
        if (!f.src) return;
        const el = wash(f.small);
        if (carry) washed = f.small;
        el.getBoundingClientRect();
        for (const x of $$('i', glow)) x.classList.toggle('on', x === el);
        setTimeout(() => { while (glow.children.length > 2) glow.firstChild.remove(); }, 720);
      }, first ? 0 : 90);
    }
    const width = follow(track, cards, 'span', (el, d) => {
      const x = calm.matches ? 0 : Math.max(-1.39, Math.min(1.39, d)), a = Math.abs(x);
      el.style.transform = `translate3d(${(x * -34).toFixed(2)}%, 0, ${(a * -150).toFixed(1)}px) rotateY(${(x * -46).toFixed(2)}deg)`;
      el.style.setProperty('--a', (a * .5).toFixed(3));
    }, show);
    return box;
  }
  // New cards are dealt in from the side the year came from.
  function deal(box, from) {
    if (!moving()) return;
    $$('.m-card', box).slice(0, 3).forEach((c, i) => c.animate([{ transform: `translate3d(${from * 90 + i * 40}px, 0, 0)`, opacity: 0 }, { opacity: 1, offset: .2 }, { transform: 'none', opacity: 1 }], { duration: 460, delay: i * 45, easing: RISE, fill: 'backwards' }));
    $('.m-now', box).animate([{ opacity: 0, transform: 'translate3d(0, 8px, 0)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 90, easing: RISE, fill: 'backwards' });
  }
  // The neighbours' first posters load ahead, so the next year is there when you land on it.
  const ahead = new Set();
  function preload(year) {
    for (const y of [+year - 1, +year + 1]) {
      if (!y || ahead.has(y) || !CDR.shelfTop) continue;
      ahead.add(y);
      CDR.shelfTop(String(y)).then((l) => { if (+l.year === y) l.films.slice(0, 2).forEach((f) => { if (f.src) new Image().src = large(f.src); }); });
    }
  }
  function lists() {
    const u = new URLSearchParams(location.search), lang = u.get('lang') || tr('zh', 'en');
    const active = u.has('top10') ? (/s$/.test(u.get('top10')) ? 1 : 0) : 2;
    const decade = $('#list-content .chart-mode a:nth-child(2)');
    if (decade) segment.dataset.decade = new URL(decade.href).searchParams.get('top10');
    segment.innerHTML = [['top10=latest', tr('年度', 'Annual')], ['top10=' + (segment.dataset.decade || '2010s'), tr('年代', 'Decades')], ['editors=1', tr('编辑', 'Editors')]]
      .map(([q, label], i) => `<a href="?${q}&lang=${lang}"${i === active && !u.has('editor') ? ' aria-current="page"' : i === active ? ' class="on"' : ''}>${label}</a>`).join('');
    const box = $('#list-content'), dial = $(':scope > .ruler', box), official = $('#official', box);
    if (dial && !dial.dataset.m) wireDial(dial);
    if (official && !$('.m-list-head', official)) {
      const head = make('<div class="m-list-head"><h2></h2></div>');
      $('h2', head).textContent = tr('完整榜单', 'Full list');
      head.append(listMore);
      ($('.ranked', official) || official.firstElementChild)?.before(head);
      const rows = $$('.ranked', official)[0] ? $$('li', $('.ranked', official)).filter((li) => $('[data-film]', li)) : [];
      if (rows.length > 2) {
        const box = deck(rows.map((li) => ({
          rank: $('.place', li).firstChild.textContent.trim(), film: $('[data-film]', li).dataset.film, src: $('img', li)?.src,
          title: $('.list-title', li).textContent, note: [$('.list-by', li)?.textContent.trim(), $('.original', li)?.textContent.match(/\d{4}$/)?.[0], $('.place small', li)?.textContent], pin: $('.pin', li)
        })).filter((x) => x.rank), true);
        head.before(box);
        deal(box, turned || 1);
        const y = u.get('top10');
        setTimeout(preload, 600, /^\d{4}$/.test(y) ? y : $('.ruler [aria-pressed=true]')?.textContent);
      }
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
  $('#m-filter-open').onclick = () => { paintFilter(); raise(filterSheet); };
  $('.m-done', filterSheet).onclick = () => shut(filterSheet);
  decades.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const era = $('#bf-era');
    era.value = b.dataset.v;
    era.onchange();
  };
  // The sheet reads as five short groups; css/mobile.css puts each control under its heading.
  function groups() {
    for (const [key, zh, en] of [['sort', '排序', 'Sort'], ['film', '影片', 'Film'], ['cahiers', '手册', 'Cahiers'], ['director', '导演', 'Director'], ['view', '显示', 'View']]) {
      const h = $(`#m-filter-body > .m-g-${key}`) || make(`<h3 class="m-g-${key}"></h3>`);
      h.textContent = tr(zh, en);
      if (!h.isConnected) $('#m-filter-body').append(h);
    }
  }
  function paintFilter() {
    groups();
    $('#m-filter-body').classList.toggle('m-people', where() === 'people');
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
    tip();
  }
  // Holding a poster saves it. Said once, the first time the posters are on screen.
  let told;
  function tip() {
    const old = $('#m-tip'), posters = where() === 'films' && $('#bf-list').matches('.grid') && $('#bf-list').childElementCount;
    if (old || !posters || told) return;
    told = true;
    try { if (localStorage.getItem('cdr-hold-tip')) return; localStorage.setItem('cdr-hold-tip', '1'); } catch {}
    const el = make('<div id="m-tip"><span></span><button>×</button></div>');
    $('span', el).textContent = tr('长按海报，加入想看', 'Hold a poster to save it to your watchlist');
    $('button', el).setAttribute('aria-label', tr('知道了', 'Got it'));
    $('button', el).onclick = () => el.remove();
    decades.after(el);
  }

  /* ---------- library ---------- */
  const libraryMore = make('<button id="m-library-more"></button>');
  $('#library-tools').prepend(libraryMore);
  libraryMore.onclick = () => open(tr('导出与备份', 'Export and backup'), [
    offer($('#export-csv'), tr('导出到 Letterboxd', 'Export to Letterboxd')),
    ...$$('#backup-tools button').map((b) => offer(b))
  ]);

  /* ---------- film and director pages ---------- */
  const dialog = $('#detail');
  // A whole row opens its film or director, not only the words in it.
  $('main').addEventListener('click', (e) => {
    if (!phone.matches || e.target.closest('button, a, summary, input, select, label')) return;
    const row = e.target.closest('.ranked li, .director-row, .visit, .compact-film, .result-film');
    if (row && !getSelection().toString()) $('[data-film], [data-director]', row)?.click();
  });

  // One of my lists: its actions sit behind the dots, and the tools for ordering
  // come out only while arranging.
  const mine = $('#my-lists');
  function myList() {
    const h = $(':scope > h2', mine);
    if (!h) return mine.classList.remove('arranging');
    if (h.dataset.m) return;
    h.dataset.m = 1;
    const name = h.textContent, dots = more('m-mine-more');
    const done = make(`<button class="m-ok">${tr('完成', 'Done')}</button>`);
    done.onclick = () => mine.classList.remove('arranging');
    dots.onclick = () => {
      const op = (k) => $(`[data-op=${k}]`, mine);
      open(name, [
        $$('.list-entry', mine).length > 1 && [tr('整理顺序', 'Arrange films'), () => {
          const sort = $('[data-list-sort]', mine);
          if (sort.value) { sort.value = ''; sort.onchange(); }
          $('[data-layout=list]', mine).click();
          mine.classList.add('arranging');
        }],
        offer(op('random')), offer(op('edit'), tr('改名和说明', 'Edit name and note')), offer(op('copy')),
        offer(op('csv'), tr('导出到 Letterboxd', 'Export to Letterboxd')), offer(op('remove'), tr('删除片单', 'Delete list'))
      ]);
    };
    h.append(dots, done);
  }
  // Take a film by its handle: it follows the finger and the others make room.
  mine.addEventListener('pointerdown', (e) => {
    const grip = phone.matches && !e.button && e.target.closest('.grip');
    if (!grip || !mine.classList.contains('arranging')) return;
    e.preventDefault();
    e.stopPropagation();
    const row = grip.closest('.list-entry'), wall = row.parentElement, rows = [...wall.children];
    const from = rows.indexOf(row), tall = row.offsetHeight, mid = rows.map((r) => r.offsetTop + r.offsetHeight / 2);
    const y0 = e.clientY + scrollY;
    let y = e.clientY, to = from, frame = 0, dy = 0;
    row.classList.add('m-held');
    buzz();
    const step = () => {
      const edge = y < 110 ? -8 : y > innerHeight - 130 ? 8 : 0;
      if (edge) scrollBy(0, edge);
      dy = Math.max(rows[0].offsetTop - row.offsetTop, Math.min(rows.at(-1).offsetTop - row.offsetTop, y + scrollY - y0));
      row.style.transform = `translate3d(0, ${dy}px, 0) scale(1.03)`;
      const at = mid[from] + dy;
      const now = dy < 0 ? rows.findIndex((_, i) => mid[i] > at - tall / 2 + 1) : rows.length - 1 - [...mid].reverse().findIndex((m) => m < at + tall / 2 - 1);
      if (now !== to) {
        to = now;
        rows.forEach((r, i) => { if (r !== row) r.style.transform = i > from && i <= to ? `translate3d(0, ${-tall}px, 0)` : i < from && i >= to ? `translate3d(0, ${tall}px, 0)` : ''; });
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    const move = (ev) => { if (ev.pointerId === e.pointerId) y = ev.clientY; };
    const drop = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      cancelAnimationFrame(frame);
      for (const [type, fn] of [['pointermove', move], ['pointerup', drop], ['pointercancel', drop]]) removeEventListener(type, fn);
      const goal = to > from ? rows[to].offsetTop + rows[to].offsetHeight - tall - row.offsetTop : rows[to].offsetTop - row.offsetTop;
      const land = row.animate([{ transform: row.style.transform }, { transform: `translate3d(0, ${goal}px, 0)` }], { duration: calm.matches ? 0 : 180, easing: PUSH, fill: 'forwards' });
      land.onfinish = () => {
        if (to !== from) return wall.reorder(+row.dataset.index, +rows[to].dataset.index);
        land.cancel();
        row.classList.remove('m-held');
        row.style.transform = '';
      };
    };
    for (const [type, fn] of [['pointermove', move], ['pointerup', drop], ['pointercancel', drop]]) addEventListener(type, fn);
  }, true);

  const detailMore = more('m-detail-more');
  $('#close').after(detailMore);
  const dock = make('<div id="m-dock" aria-hidden="true"><span></span></div>');
  detailMore.after(dock);
  // The arrow goes back one page; the way out of a long trail is in the menu.
  $('#close').addEventListener('click', (e) => {
    if (!phone.matches) return;
    e.stopImmediatePropagation();
    CDR.back();
  }, true);
  detailMore.onclick = () => open($('h2', $('#detail-body')).textContent, [
    CDR.depth() > 1 && [tr('回到列表', 'Back to the list'), () => history.go(-CDR.depth())],
    offer($('.sheet-actions .add-list', dialog), tr('加入片单', 'Add to a list')),
    !$('#copy-detail').hidden && [tr('复制链接', 'Copy link'), $('#copy-detail')],
    offer($('[data-copy20]', dialog)), offer($('[data-card20]', dialog)),
    offer($('.director-sheet .bulk', dialog)),
    offer($('.director-sheet .topic-links a', dialog)),
    offer($('[data-report20]', dialog))
  ]);
  function detail() {
    const body = $('#detail-body');
    const art = $('.film-lead .art img', body);
    const lead = $('.film-lead', body);
    if (lead && art && !$('.m-back', lead)) {
      const back = make('<div class="m-back" aria-hidden="true"></div>');
      back.style.backgroundImage = `url("${art.currentSrc || art.src}")`;
      lead.prepend(back);
      art.src = large(art.src);
    }
    const text = $('.synopsis', body);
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
    for (const box of $$('.records section', body)) {
      const rows = $$(':scope > div', box).filter((d) => !d.matches('.ranks'));
      if (rows.length <= 4 || box.dataset.m) continue;
      box.dataset.m = 1;
      rows.slice(3).forEach((r) => r.classList.add('m-off'));
      const b = make('<button class="m-open"></button>');
      b.textContent = tr(`查看全部 ${rows.length} 位编辑`, `All ${rows.length} editors`);
      b.onclick = () => { rows.forEach((r) => r.classList.remove('m-off')); b.remove(); };
      rows.at(-1).after(b);
    }
    // Figures over their labels, in even columns.
    for (const el of $$('.director-stats > span > button, .director-stats > span:not(:has(button))', body)) {
      const n = $('b', el);
      if (!n || el.dataset.m) continue;
      el.dataset.m = 1;
      const label = document.createElement('small');
      label.textContent = [...el.childNodes].filter((x) => x !== n).map((x) => x.textContent).join('').replace(/^[\s×·]+|\s*[部次×·]?\s*$/g, '').replace(/films? selected.*/i, 'Films').replace(/^annual top 10$/i, 'Top 10');
      el.replaceChildren(n, label);
    }
    // The next film of the list this one was opened from.
    const film = $('.film-sheet:not(.director-sheet)', body);
    if (film && !film.dataset.m) {
      film.dataset.m = 1;
      queueMicrotask(() => {
        const next = CDR.stepFilm?.();
        if (!next || !film.isConnected) return;
        const b = make('<button class="m-next"><span class="art"><i></i></span><span><small></small><strong></strong><em></em></span></button>');
        $('small', b).textContent = tr('下一部', 'Next');
        $('strong', b).textContent = $('i', b).textContent = next.title;
        $('em', b).textContent = next.line;
        if (next.src) $('.art', b).append(Object.assign(new Image(), { src: next.src, alt: '' }));
        b.onclick = () => CDR.stepFilm(true);
        CDR.warm(next.fi);
        film.append(b);
      });
    }
  }

  /* ---------- moving between pages ----------
     A film page slides in over the page it came from, which steps back and dims;
     going back plays the same thing in reverse, or follows the thumb. The page
     being left is kept as its own nodes in .m-ghost, so both are really there. */
  const ghost = make('<div class="m-ghost" inert aria-hidden="true"><div></div></div>');
  const dim = make('<div class="m-dim" aria-hidden="true"></div>');
  const sheetBody = $('#detail-body');
  sheetBody.after(dim, ghost);
  const kept = new Map(), trail = [];   // pages below this one, by history entry
  let shownId = null, shownDepth = 0, way = '', run = null, swiped = false, leaving = false;
  const chrome = () => [$('#close'), detailMore, dock];
  const beneath = () => ['header', ...sections, '#m-nav'].map((s) => $(s));
  // The nodes on screen move into the ghost, held at the same scroll position.
  function lift() {
    const old = ghost.firstElementChild, y = dialog.scrollTop;
    old.replaceChildren(...sheetBody.childNodes);
    old.style.top = -y + 'px';
    ghost.className = 'm-ghost';
  }
  function clearGhost() {
    ghost.firstElementChild.replaceChildren();
    ghost.className = 'm-ghost';
    ghost.style.transform = '';
  }
  function parts(kind) {   // [what slides, what lies beneath]
    if (kind === 'page') return [[sheetBody, ...chrome()], beneath()];
    return kind === 'on' ? [[sheetBody], [ghost]] : [[ghost], [sheetBody]];
  }
  const at = (p) => `translate3d(${(p * 100).toFixed(3)}vw, 0, 0)`, under = (p) => `translate3d(${(-24 * (1 - p)).toFixed(3)}vw, 0, 0)`;
  function place([over, below], p) {
    for (const el of over) el.style.transform = p == null ? '' : at(p);
    for (const el of below) el.style.transform = p == null ? '' : under(p);
    dim.style.opacity = p == null ? '' : .34 * (1 - p);
  }
  // p runs from 1 (off to the right) to 0 (in place).
  function glide(kind, from, to, ms, easing, done) {
    settle();
    const [over, below] = parts(kind);
    dialog.dataset.move = kind;
    place([over, below], null);
    const o = { duration: ms, easing, fill: 'both' };
    const all = [
      ...over.map((el) => el.animate([{ transform: at(from) }, { transform: at(to) }], o)),
      ...below.map((el) => el.animate([{ transform: under(from) }, { transform: under(to) }], o)),
      dim.animate([{ opacity: .34 * (1 - from) }, { opacity: .34 * (1 - to) }], o)
    ];
    const mine = run = {
      stop() { run = null; all.forEach((a) => a.cancel()); delete dialog.dataset.move; },
      end() {
        if (run !== mine) return;
        run = null;
        delete dialog.dataset.move;
        done?.();
        all.forEach((a) => a.cancel());
      }
    };
    all[0].finished.then(mine.end, () => {});
  }
  const settle = () => run?.end();
  // app.js is about to replace the page (stay) or close it.
  CDR.leave = (stay) => {
    if (leaving) {   // already on its way out
      if (!stay) return true;
      leaving = false;
      run?.stop();
      forget();
      return false;
    }
    if (!moving() || !dialog.classList.contains('film-view')) return false;
    if (!stay) {
      if (swiped || CDR.going === 'still') { swiped = false; forget(); return false; }
      settle();
      leaving = true;
      glide('page', 0, 1, 340, PUSH, () => { leaving = false; forget(); dialog.close(); });
      return true;
    }
    settle();
    const depth = CDR.depth(), still = CDR.going === 'still';
    way = still || (CDR.entry() === shownId && CDR.going !== 'next') ? '' : CDR.going === 'next' ? 'next' : depth > shownDepth ? 'on' : depth < shownDepth ? 'back' : '';
    if (swiped) return true;
    if (way) lift();
    if (way === 'on') trail.push(shownId);
    return true;
  };
  function forget() { kept.clear(); trail.length = 0; shownId = null; shownDepth = 0; clearGhost(); }
  // ...and has just put the new one in place.
  CDR.enter = () => {
    const fresh = shownId === null, go = way, from = shownId;
    shownId = CDR.entry();
    shownDepth = CDR.depth();
    way = '';
    queueMicrotask(() => {   // after app.js has finished the page, before it is drawn
      if (!dialog.classList.contains('film-view')) return;
      if (swiped) {
        swiped = false;
        place(parts('page'), null); place(parts('back'), null);
        kept.delete(trail.pop());
        clearGhost();
        delete dialog.dataset.move;
        return;
      }
      if (!moving() || CDR.going === 'still' || !CDR.ready) return clearGhost();
      if (fresh) return glide('page', 1, 0, 440, PUSH);
      if (go === 'on' || go === 'next') glide('on', 1, 0, 440, PUSH, () => {
        if (go === 'on') {
          // Keep the page for the way back.
          const old = ghost.firstElementChild;
          kept.set(from, { nodes: [...old.childNodes], top: old.style.top });
          if (kept.size > 8) kept.delete(kept.keys().next().value);
        }
        clearGhost();
      });
      if (go === 'back') { kept.delete(trail.pop()); glide('back', 0, 1, 360, PUSH, clearGhost); }
    });
  };
  // Drag right anywhere to go back. Vertical scrolling stays with the browser (touch-action: pan-y).
  let pull;
  const sideways = (el) => { for (; el && el !== dialog; el = el.parentElement) if (el.scrollWidth > el.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true; return false; };
  dialog.addEventListener('pointerdown', (e) => {
    pull = null;
    if (!e.isPrimary || e.pointerType === 'mouse' || !moving() || run || !dialog.classList.contains('film-view')) return;
    if (e.clientX < 22) return;   // the system's own back gesture
    if (e.target.closest('.film-lead .art, input, select, #m-dock') || sideways(e.target)) return;
    pull = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.clientX, t: e.timeStamp, v: 0 };
  });
  dialog.addEventListener('pointermove', (e) => {
    if (!pull || e.pointerId !== pull.id) return;
    const x = e.clientX - pull.x, y = Math.abs(e.clientY - pull.y);
    if (!pull.on) {
      if (y > 10 || x < -10) { pull = null; return; }
      if (x < 9 || x < y * 1.4) return;
      pull.on = true;
      pull.x = e.clientX;
      pull.kind = CDR.depth() > 1 ? 'on' : 'page';
      const was = pull.kind === 'on' && kept.get(trail.at(-1));
      if (was) { ghost.firstElementChild.replaceChildren(...was.nodes); ghost.firstElementChild.style.top = was.top; }
      dialog.dataset.move = pull.kind;
      pull.parts = parts(pull.kind);
    }
    const dt = Math.max(1, e.timeStamp - pull.t);
    pull.v = pull.v * .4 + ((e.clientX - pull.at) / dt) * .6;
    pull.at = e.clientX; pull.t = e.timeStamp;
    pull.p = Math.max(0, Math.min(1, (e.clientX - pull.x) / innerWidth));
    place(pull.parts, pull.p);
  });
  for (const type of ['pointerup', 'pointercancel']) dialog.addEventListener(type, () => {
    const g = pull;
    pull = null;
    if (!g?.on) return;
    const quit = type === 'pointerup' && (g.p > .36 || g.v > .4) && g.v > -.2;
    const guard = (e) => { e.stopPropagation(); e.preventDefault(); };
    dialog.addEventListener('click', guard, { capture: true, once: true });
    setTimeout(() => dialog.removeEventListener('click', guard, true), 60);
    const ms = Math.max(140, Math.min(320, (quit ? 1 - g.p : g.p) * innerWidth / Math.max(1.1, Math.abs(g.v))));
    glide(g.kind, g.p, quit ? 1 : 0, ms, 'cubic-bezier(.2, .7, .3, 1)', () => {
      if (!quit) { place(g.parts, null); clearGhost(); return; }
      // Hold the last frame until app.js has caught up with the history.
      place(g.parts, 1);
      dialog.dataset.move = g.kind;
      swiped = true;
      CDR.back();
    });
  });
  dialog.addEventListener('close', () => { tint(); place(parts('page'), null); delete dialog.dataset.move; swiped = false; shownId = null; dock.classList.remove('on'); });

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
  dialog.addEventListener('scroll', () => {
    const h = $('h2', sheetBody), art = $('.film-lead .art', sheetBody);
    if (!h || !phone.matches) return;
    const on = h.getBoundingClientRect().bottom < 50;
    if (on) dock.firstChild.textContent = h.textContent;
    dock.classList.toggle('on', on);
    if (art && !calm.matches) art.style.setProperty('--p', Math.min(1, dialog.scrollTop / 420).toFixed(3));
  }, { passive: true });

  /* ---------- hold a poster to save it ---------- */
  let hold, saved;
  document.addEventListener('pointerdown', (e) => {
    const tile = phone.matches && e.target.closest('.tile, .m-card');
    saved = false;
    if (!tile) return;
    if (tile.matches('.tile')) CDR.warm?.(+$('[data-film]', tile)?.dataset.film);
    const art = $('.art', tile) || tile.firstElementChild;
    hold = { x: e.clientX, y: e.clientY, art, press: setTimeout(() => tile.classList.add('m-pressed'), 90), timer: setTimeout(() => {
      saved = true;
      const pin = tile.matches('.tile') ? $('.pin', tile) : $('.pin', tile.closest('.m-deck'));
      const add = pin?.getAttribute('aria-pressed') !== 'true';
      pin?.click();
      $('#m-tip')?.remove();
      buzz(12);
      tile.classList.remove('m-pressed');
      mark(art, add);
    }, 460) };
  });
  const letGo = () => { clearTimeout(hold?.timer); clearTimeout(hold?.press); $$('.m-pressed').forEach((el) => el.classList.remove('m-pressed')); hold = null; };
  document.addEventListener('pointermove', (e) => { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 10) letGo(); });
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, letGo);
  // A ribbon drops onto the poster, and the library icon answers.
  function mark(art, add) {
    if (!moving()) return;
    const seal = make(`<span class="m-seal${add ? '' : ' off'}">${icon(add ? '<path d="m5 12.500 4.500 4.500L19 7.500"/>' : '<path d="M6 12h12"/>')}</span>`);
    art.append(seal);
    seal.animate([{ transform: 'scale(.3)', opacity: 0 }, { transform: 'scale(1.12)', opacity: 1, offset: .28 }, { transform: 'scale(1)', opacity: 1, offset: .42 }, { transform: 'scale(1)', opacity: 1, offset: .74 }, { transform: 'scale(.8)', opacity: 0 }], { duration: 900, easing: 'ease-out' }).finished.finally(() => seal.remove());
    bump();
  }
  const bump = () => $('[data-place=saved] svg', bar).animate([{ transform: 'none' }, { transform: 'translateY(-5px) scale(1.12)', offset: .35 }, { transform: 'none' }], { duration: 460, delay: 120, easing: RISE });
  document.addEventListener('click', (e) => {
    const pin = phone.matches && e.isTrusted && e.target.closest('.pin[data-save], .star[data-star]');
    if (!pin || !moving()) return;
    buzz();
    pin.animate([{ transform: 'scale(.9)' }, { transform: 'scale(1.05)', offset: .5 }, { transform: 'none' }], { duration: 320, easing: RISE });
    if (!dialog.open) bump();
  });
  document.addEventListener('contextmenu', (e) => { if (phone.matches && e.target.closest('.tile, .m-card')) e.preventDefault(); });
  document.addEventListener('click', (e) => {
    if (!saved || !e.isTrusted || !e.target.closest('.tile, .m-card')) return;
    saved = false;
    e.stopPropagation();
    e.preventDefault();
  }, true);

  /* ---------- home: this year's Top 10 as a shelf ---------- */
  const annual = make('<section id="m-annual"><div class="m-shelf-head"><h2></h2><button></button></div><div class="m-slot"></div></section>');
  $('#shelf').before(annual);
  $('.m-shelf-head button', annual).onclick = () => tab('top', places.top[1]);
  async function home() {
    const M = CDR.shelfTop;
    if (!M || annual.dataset.lang === document.documentElement.lang) return;
    annual.dataset.lang = document.documentElement.lang;
    const { year, films } = await M();
    $('h2', annual).textContent = tr(year + ' 年度十佳', year + ' Top 10');
    $('.m-shelf-head button', annual).textContent = tr('历年榜单', 'All years');
    $('.m-slot', annual).replaceChildren(deck(films.map((f) => ({ ...f, pin: make(f.pin) }))));
    feed.replaceChildren();
    turn = 0;
    watchFeed();
  }

  /* ---------- home goes on: one module after another, never the same twice ---------- */
  const feed = make('<section id="m-feed"></section>');
  const tail = make('<div id="m-tail" aria-hidden="true"></div>');
  $('#shelf').after(feed, tail);
  const rota = ['still', 'director', 'year', 'theme', 'still', 'theme', 'director', 'year'];
  let turn = 0, filling = false;
  function part(kind, m) {
    if (kind === 'still') {
      const el = make('<button class="m-still"><span class="m-frame"><img alt="" decoding="async"></span><span class="m-words"><small></small><strong></strong><em></em></span></button>');
      const img = $('img', el);
      img.style.objectPosition = `50% ${m.focus}%`;
      img.src = m.src;
      img.onerror = () => el.remove();
      $('strong', el).textContent = m.title;
      $('em', el).textContent = m.line;
      m.why ? $('small', el).textContent = m.why : $('small', el).remove();
      el.dataset.film = m.fi;
      return el;
    }
    const el = make(`<section class="m-part m-${kind}"><div class="m-shelf-head"><h2></h2></div></section>`), head = el.firstElementChild;
    if (kind === 'year') {
      $('h2', head).textContent = tr(m.year + ' 年度十佳', m.year + ' Top 10');
      const b = make('<button></button>');
      b.textContent = tr('完整榜单', 'Full list');
      b.onclick = () => go(`?top10=${m.year}`);
      head.append(b);
      el.append(deck(m.films.map((f) => ({ ...f, pin: make(f.pin) }))));
      return el;
    }
    if (kind === 'director') {
      const who = make(`<button class="m-who" data-director="${m.i}">${m.face}<span><strong></strong><small></small></span></button>`);
      $('strong', who).textContent = m.title;
      $('small', who).textContent = m.line;
      head.replaceWith(who);
      el.append(make(`<div class="more-films">${m.html}</div>`));
      return el;
    }
    $('h2', head).textContent = m.title;
    const b = make('<button></button>');
    b.textContent = m.line;
    b.onclick = () => go(m.href);
    head.append(b);
    el.append(make(`<div class="m-grid">${m.html}</div>`));
    return el;
  }
  function go(href) {
    const url = new URL(href, location.href);
    url.searchParams.set('lang', tr('zh', 'en'));
    left.home = CDR.mark();
    toward = 1;
    CDR.visit(url.href);
  }
  async function fill() {
    if (filling || !CDR.feedItem || !document.body.classList.contains('cover')) return;
    filling = true;
    let added = 0;
    try {
      while (document.body.classList.contains('cover') && tail.getBoundingClientRect().top < innerHeight * 2.6) {
        const kind = rota[turn++ % rota.length], m = await CDR.feedItem(kind);
        if (m) { feed.append(part(kind, m)); added++; }
        else if (turn > 400) break;
      }
    } finally { filling = false; }
    // New modules settle to their real height a moment later, so look once more.
    if (added) watchFeed();
  }
  let feeding;
  function watchFeed() {
    feeding ||= new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) fill(); }, { rootMargin: '0px 0px 160% 0px' });
    feeding.unobserve(tail);
    feeding.observe(tail);
  }
  // Lists load their next 60 before the end is reached.
  const moreFilms = new IntersectionObserver((e) => { for (const x of e) if (x.isIntersecting) x.target.click(); }, { rootMargin: '0px 0px 120% 0px' });

  /* ---------- pull the cover down for another still and another shelf ---------- */
  const spool = make(`<div id="m-spool" aria-hidden="true"><svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="15"/><circle cx="20" cy="20" r="15" pathLength="100"/></svg></div>`);
  document.body.append(spool);
  let tug, renewing = false;
  function tugTo(y, ms) {
    for (const el of sections.map((s) => $(s))) {
      const from = el.style.transform || 'none', to = y ? `translate3d(0, ${y}px, 0)` : 'none';
      el.style.transform = y ? to : '';
      if (ms) el.animate([{ transform: from }, { transform: to }], { duration: ms, easing: RISE });
    }
    const p = Math.min(1, y / 74);
    spool.style.setProperty('--p', p);
    spool.style.transitionDuration = (ms || 0) + 'ms';
    spool.style.opacity = Math.min(1, p * 1.4);
    spool.style.transform = `translate3d(-50%, ${(y * .5 - 34).toFixed(1)}px, 0) rotate(${(p * 200).toFixed(0)}deg)`;
  }
  for (const area of [$('main'), $('#feature')]) {
    area.addEventListener('touchstart', (e) => {
      tug = moving() && !renewing && scrollY <= 0 && e.touches.length === 1 && document.body.classList.contains('cover') && !$('#tab-search').classList.contains('typing') ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
    }, { passive: true });
    area.addEventListener('touchmove', (e) => {
      if (!tug) return;
      const x = e.touches[0].clientX - tug.x, y = e.touches[0].clientY - tug.y;
      if (!tug.on) {
        if (y < 4 || Math.abs(x) > y) { if (y < -3 || Math.abs(x) > 8) tug = null; return; }
        tug.on = true;
      }
      e.preventDefault();
      const d = Math.max(0, 150 * (1 - Math.exp(-(y - 4) / 210)));
      if ((d >= 74) !== !!tug.ready) { tug.ready = d >= 74; if (tug.ready) buzz(8); }
      tug.d = d;
      tugTo(d);
    }, { passive: false });
    for (const type of ['touchend', 'touchcancel']) area.addEventListener(type, async () => {
      const t = tug;
      tug = null;
      if (!t?.on) return;
      if (!t.ready) return tugTo(0, 320);
      renewing = true;
      spool.classList.add('spin');
      tugTo(62, 260);
      const start = performance.now();
      await renew();
      await new Promise((ok) => setTimeout(ok, Math.max(0, 620 - (performance.now() - start))));
      spool.classList.remove('spin');
      tugTo(0, 420);
      renewing = false;
    });
  }
  async function renew() {
    const gallery = $('#gallery'), old = gallery.firstElementChild;
    $('#random-still').click();
    $('.shelfHead button:not(#shelfAbout)')?.click();
    feed.replaceChildren();
    turn = Math.floor(Math.random() * rota.length);
    fill();
    for (let i = 0; i < 60 && gallery.firstElementChild === old; i++) await new Promise((ok) => setTimeout(ok, 50));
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
    cancel.textContent = tr('取消', 'Cancel');
    $('#m-search').setAttribute('aria-label', tr('搜索', 'Search'));
    $('#m-menu').setAttribute('aria-label', tr('更多', 'More'));
    libraryMore.textContent = tr('导出与备份', 'Export and backup');
  }
  // English names for the four library tabs are too long for a phone.
  const SHORT = { watch: 'Watchlist', favorites: 'Directors', lists: 'Lists', viewed: 'Recent' };
  // The strip above the page, where the phone draws the clock, takes the page's colour.
  const strip = $('meta[name=theme-color]');
  function tint() {
    const paper = dialog.open && dialog.classList.contains('film-view');
    strip.content = paper ? (document.documentElement.dataset.theme === 'dark' ? '#1e1d19' : '#fffcef') : '#ffd420';
  }
  function sync() {
    const here = where();
    tint();
    if (here === 'saved' && tr('', 'en')) for (const b of $$('.personal-tabs button')) if (b.firstChild.nodeType === 3 && b.firstChild.data !== SHORT[b.dataset.personal]) b.firstChild.data = SHORT[b.dataset.personal];
    $$('button', bar).forEach((b) => b.dataset.place === here ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    const spot = order.indexOf(here), pill = bar.firstElementChild;
    pill.classList.toggle('off', spot < 0);
    if (spot >= 0) pill.style.transform = `translateX(${spot * 100}%)`;
    labels();
    if (here === 'top') lists();
    if (here === 'films' || here === 'people') index();
    if (here === 'home') home();
    const next = $('#bf-more');
    if (next && !next.dataset.m) { next.dataset.m = 1; moreFilms.observe(next); }
    if ($('#tab-stats.active')) fold($$('#tab-stats > h2'));
    myList();
    if (dialog.open) detail();
    $('#watch-content').classList.toggle('empty', !$('#watch-grid').childElementCount && !!$('#watch-links').childElementCount);
  }
  // Controls that live in the filter sheet on a phone and in the page elsewhere.
  const homes = new Map();
  function move(el, to, first) {
    if (!homes.has(el)) { const mark = document.createComment(''); el.before(mark); homes.set(el, mark); }
    first ? to.prepend(el) : to.append(el);
  }
  // Pictures fade up as they arrive; ones already in the cache are simply there.
  function develop(records) {
    for (const { addedNodes } of records) for (const n of addedNodes) {
      if (n.nodeType !== 1) continue;
      for (const img of n.matches('img') ? [n] : n.querySelectorAll('img')) if (!img.complete && img.closest('.art, .m-card, .avatar, .m-frame')) img.classList.add('m-wait');
    }
  }
  for (const type of ['load', 'error']) document.addEventListener(type, (e) => { if (e.target.classList?.contains('m-wait')) e.target.classList.replace('m-wait', 'm-here'); }, true);
  let watcher;
  function layout() {
    if (phone.matches) {
      move($('#bf-text'), find, true);
      move($('.reset'), $('#m-reset'));
      for (const s of ['#filters', '#film-time', '#view-switch']) move($(s), $('#m-filter-body'));
      groups();
      // Runs before the browser draws, so nobody sees a page without its phone layout.
      watcher ||= new MutationObserver((records) => {
        develop(records);
        sync();
        develop(watcher.takeRecords());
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
      veil(1, 0);
    }
  }
  phone.addEventListener('change', () => { dialAt = null; layout(); CDR.redraw(); });
  layout();
})();
