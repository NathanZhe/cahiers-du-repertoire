// 手册名录 · motion layer (Claude 12-16).
// Adds animation on top of app.js without changing how it renders: everything
// hooks in through observers and event delegation, so app.js stays the owner
// of the DOM. Nothing here runs when the visitor asks for reduced motion.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches) return;
  const root = document.documentElement;
  root.classList.add('motion');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const ease = 'cubic-bezier(.2,.8,.2,1)';

  /* 1. Scroll reveal: cards rise in, a few at a time, as they enter the view. */
  const REVEAL = '.tile, .programme-card, .fest-person, .programme-list li, .editor-grid > *, .stat-bars, .ranking, .decades, .stat-facts > div, .metrics > div, .brow, .film-sheet > section, .film-lead, .portrait';
  let batch = 0, batchTimer = 0;
  const shown = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const el = e.target;
      shown.unobserve(el);
      el.style.setProperty('--rv', Math.min(batch++, 12));
      clearTimeout(batchTimer);
      batchTimer = setTimeout(() => (batch = 0), 120);
      requestAnimationFrame(() => el.classList.add('rv-in'));
      if (el.matches('.stat-bars, .decades')) grow(el);
      count(el);
    }
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.01 });
  function prime(node) {
    if (!(node instanceof Element)) return;
    const list = node.matches(REVEAL) ? [node] : [];
    list.push(...node.querySelectorAll(REVEAL));
    for (const el of list) {
      if (el.classList.contains('rv')) continue;
      el.classList.add('rv');
      shown.observe(el);
    }
  }

  /* 2. Numbers count up when they come into view. */
  const NUM = '.stat-facts strong, .metrics strong, .director-stats b';
  function count(scope) {
    const els = scope.matches(NUM) ? [scope] : [...scope.querySelectorAll(NUM)];
    for (const el of els) {
      if (el.dataset.counted) continue;
      el.dataset.counted = 1;
      const text = el.textContent, m = text.match(/^(\D*)([\d,，]+)(\D*)$/);
      if (!m) continue;
      const end = +m[2].replace(/[,，]/g, ''), sep = /[,，]/.test(m[2]);
      if (!end) continue;
      const fmt = (n) => m[1] + (sep ? n.toLocaleString('en-US') : n) + m[3];
      const t0 = performance.now(), dur = Math.min(1400, 500 + end * 4);
      el.style.fontVariantNumeric = 'tabular-nums';
      const tick = (now) => {
        const p = Math.min(1, (now - t0) / dur), k = 1 - Math.pow(1 - p, 4);
        el.textContent = fmt(Math.round(end * k));
        if (p < 1) requestAnimationFrame(tick);
        else el.textContent = text;
      };
      requestAnimationFrame(tick);
    }
  }

  /* 3. Bars and decade columns grow from zero. */
  function grow(el) {
    el.classList.add('grow-0');
    requestAnimationFrame(() => requestAnimationFrame(() => el.classList.replace('grow-0', 'grow-1')));
  }

  /* 4. Posters tilt toward the cursor, with a soft light sweep. */
  if (finePointer) {
    const ART = '.movie .art, .programme-art, .film-lead .art, .list-art .art';
    let active = null;
    document.addEventListener('pointermove', (e) => {
      const art = e.target.closest?.(ART);
      if (active && active !== art) { active.classList.remove('tilt'); active.style.removeProperty('--rx'); active.style.removeProperty('--ry'); }
      active = art;
      if (!art) return;
      const r = art.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      art.classList.add('tilt');
      art.style.setProperty('--rx', ((0.5 - y) * 9).toFixed(2) + 'deg');
      art.style.setProperty('--ry', ((x - 0.5) * 11).toFixed(2) + 'deg');
      art.style.setProperty('--gx', (x * 100).toFixed(1) + '%');
      art.style.setProperty('--gy', (y * 100).toFixed(1) + '%');
    }, { passive: true });
    document.addEventListener('pointerleave', () => active?.classList.remove('tilt'));
  }

  /* 5. Cover still: slow drift with the cursor (the still itself does a slow push-in in CSS). */
  const feature = document.getElementById('feature');
  if (feature && finePointer) {
    feature.addEventListener('pointermove', (e) => {
      const r = feature.getBoundingClientRect();
      feature.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
      feature.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
    }, { passive: true });
    feature.addEventListener('pointerleave', () => { feature.style.setProperty('--px', 0); feature.style.setProperty('--py', 0); });
  }

  /* 6. Clicking a poster: it flies into the detail sheet (View Transitions, where supported). */
  let flying = false;
  if (document.startViewTransition) {
    document.addEventListener('click', (e) => {
      if (flying || e.defaultPrevented || e.button) return;
      const b = e.target.closest?.('button[data-film]');
      const img = b?.querySelector('.art img, .programme-art img') || (b?.matches('.list-title, .fest-film') && b.closest('article,li')?.querySelector('.art img'));
      if (!b || !img || b.closest('#detail-body')) return;
      e.stopImmediatePropagation();
      img.style.viewTransitionName = 'poster';
      root.classList.add('vt-film');
      const t = document.startViewTransition(() => {
        img.style.viewTransitionName = '';
        flying = true; b.click(); flying = false;
        const target = document.querySelector('#detail-body .film-lead .art img');
        if (target) target.style.viewTransitionName = 'poster';
      });
      t.finished.finally(() => {
        root.classList.remove('vt-film');
        document.querySelectorAll('#detail-body img').forEach((x) => (x.style.viewTransitionName = ''));
      });
    }, true);
  }

  /* 7. Adding to the watchlist: a small disc flies to the 想看 counter. */
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('button[data-save]');
    if (!b || b.getAttribute('aria-pressed') === 'true') return;
    const to = document.getElementById('saved-count');
    if (!to || !to.offsetParent) return;
    const a = b.getBoundingClientRect(), z = to.getBoundingClientRect();
    const dot = document.createElement('span');
    dot.className = 'fly-dot';
    dot.style.left = a.left + a.width / 2 - 7 + 'px';
    dot.style.top = a.top + a.height / 2 - 7 + 'px';
    document.body.append(dot);
    const dx = z.left + z.width / 2 - (a.left + a.width / 2), dy = z.top + z.height / 2 - (a.top + a.height / 2);
    dot.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1 },
      { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 60}px) scale(1.25)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${dx}px, ${dy}px) scale(.45)`, opacity: 0.9 },
    ], { duration: 720, easing: 'cubic-bezier(.5,0,.3,1)' }).finished.then(() => {
      dot.remove();
      to.classList.remove('bump'); void to.offsetWidth; to.classList.add('bump');
    });
  }, true);

  /* 8. Navigation: an ink underline slides between tabs. */
  const nav = document.querySelector('header nav');
  if (nav) {
    const ink = document.createElement('span');
    ink.className = 'tab-ink';
    ink.setAttribute('aria-hidden', 'true');
    nav.append(ink);
    const place = () => {
      const a = nav.querySelector('.tab.active');
      if (!a || !a.offsetParent || document.body.classList.contains('cover')) { ink.style.opacity = 0; return; }
      ink.style.opacity = 1;
      ink.style.width = a.offsetWidth + 'px';
      ink.style.transform = `translate(${a.offsetLeft}px, ${a.offsetTop + a.offsetHeight - 2}px)`;
    };
    new MutationObserver(place).observe(nav, { subtree: true, attributes: true, attributeFilter: ['class'] });
    new MutationObserver(place).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    addEventListener('resize', place);
    document.fonts?.ready.then(place);
    requestAnimationFrame(place);
  }

  /* Watch for whatever app.js renders next. */
  new MutationObserver((records) => {
    for (const r of records) for (const n of r.addedNodes) prime(n);
  }).observe(document.body, { childList: true, subtree: true });
  prime(document.body);
  reduce.addEventListener('change', () => location.reload());
})();
