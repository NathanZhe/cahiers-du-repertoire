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


  /* ================= Round 2: film language ================= */
  const zh = () => (document.documentElement.lang || 'zh').startsWith('zh') && !/[?&]lang=en/.test(location.search) && localStorage.getItem('lang') !== 'en';

  /* --- 7 (used by the others). Sound: off by default, all synthesised, nothing downloaded. --- */
  const Sound = (() => {
    let on = false, ctx = null, hum = null;
    try { on = localStorage.getItem('cdr-sound') === '1'; } catch {}
    const ac = () => (ctx ??= new (window.AudioContext || window.webkitAudioContext)());
    const noise = (len) => {
      const c = ac(), b = c.createBuffer(1, c.sampleRate * len, c.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return b;
    };
    function burst({ dur = 0.25, from = 2400, to = 700, gain = 0.08, q = 1.2 } = {}) {
      if (!on) return;
      const c = ac(), t = c.currentTime, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      src.buffer = noise(dur); f.type = 'bandpass'; f.Q.value = q;
      f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + dur * 0.15); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f).connect(g).connect(c.destination); src.start(t);
    }
    function tick(freq = 1800, gain = 0.05, when = 0) {
      if (!on) return;
      const c = ac(), t = c.currentTime + when, o = c.createOscillator(), g = c.createGain();
      o.type = 'square'; o.frequency.value = freq;
      g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.04);
    }
    function humStart() {
      if (!on || hum) return;
      const c = ac(), src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), lfo = c.createOscillator(), depth = c.createGain();
      src.buffer = noise(2); src.loop = true; f.type = 'lowpass'; f.frequency.value = 520;
      g.gain.value = 0; g.gain.linearRampToValueAtTime(0.035, c.currentTime + 1.2);
      lfo.type = 'square'; lfo.frequency.value = 24; depth.gain.value = 0.012; // 24 fps shutter flutter
      lfo.connect(depth).connect(g.gain);
      src.connect(f).connect(g).connect(c.destination); src.start(); lfo.start();
      hum = { src, lfo, g };
    }
    function humStop() {
      if (!hum) return;
      const { src, lfo, g } = hum, c = ac(); hum = null;
      g.gain.cancelScheduledValues(c.currentTime); g.gain.setTargetAtTime(0, c.currentTime, 0.25);
      setTimeout(() => { src.stop(); lfo.stop(); }, 1200);
    }
    const syncHum = () => (on && document.body.classList.contains('cover') && !document.hidden ? humStart() : humStop());
    const header = document.querySelector('header .wrap');
    const btn = document.createElement('button');
    btn.id = 'sound'; btn.className = 'lang sound-toggle';
    const paint = () => {
      btn.setAttribute('aria-pressed', on);
      btn.title = zh() ? (on ? '关闭声音' : '打开声音（放映机、翻页声）') : (on ? 'Sound off' : 'Sound on (projector, paper)');
      btn.setAttribute('aria-label', btn.title);
      btn.innerHTML = `<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/>${on ? '<path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/>' : '<path d="m17 9 5 6m0-6-5 6"/>'}</svg>`;
    };
    btn.onclick = () => {
      on = !on;
      try { localStorage.setItem('cdr-sound', on ? '1' : '0'); } catch {}
      if (on) { ac().resume(); burst({ dur: 0.18, gain: 0.05 }); }
      paint(); syncHum();
    };
    paint();
    // On the cover it sits with the still's own controls (the projector hum belongs to the still); elsewhere beside the theme button.
    const place = () => {
      const cover = document.body.classList.contains('cover'), controls = document.querySelector('.cover-controls');
      if (cover && controls) { if (btn.parentNode !== controls) controls.append(btn); }
      else if (header && btn.parentNode !== header) header.insertBefore(btn, document.getElementById('theme'));
    };
    place();
    new MutationObserver(() => { place(); syncHum(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', syncHum);
    return { burst, tick, page: () => burst({ dur: 0.32, from: 3200, to: 600, gain: 0.06, q: 0.8 }), get on() { return on; } };
  })();

  /* --- 1. Lights down: once a day, the first visit opens like a screening. --- */
  (() => {
    if (!document.body.classList.contains('cover') || new URLSearchParams(location.search).toString().replace(/lang=\w+&?/, '')) return;
    const today = new Date().toDateString();
    try { if (localStorage.getItem('cdr-intro') === today) return; localStorage.setItem('cdr-intro', today); } catch { return; }
    const intro = document.createElement('div');
    intro.id = 'intro';
    intro.setAttribute('aria-hidden', 'true');
    intro.innerHTML = `<div class="leader"><svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="88"/><circle cx="100" cy="100" r="72"/><path d="M100 0v200M0 100h200"/><path class="sweep" d="M100 100 L100 12 A88 88 0 0 1 100 12 Z"/></svg><b>3</b></div>
      <div class="beam"></div><button class="skip">${zh() ? '跳过' : 'Skip'}</button>`;
    document.body.append(intro);
    const num = intro.querySelector('b'), sweep = intro.querySelector('.sweep');
    let done = false, step = 3;
    const end = () => {
      if (done) return; done = true;
      intro.classList.add('lights-up');
      setTimeout(() => intro.remove(), 1500);
      typeTitle();
    };
    intro.addEventListener('click', end);
    addEventListener('keydown', end, { once: true });
    const t0 = performance.now(), per = 520;
    const frame = (now) => {
      if (done) return;
      const e = now - t0, k = (e % per) / per;
      const a = k * 2 * Math.PI, x = 100 + 88 * Math.sin(a), y = 100 - 88 * Math.cos(a);
      sweep.setAttribute('d', `M100 100 L100 12 A88 88 0 ${k > 0.5 ? 1 : 0} 1 ${x.toFixed(1)} ${y.toFixed(1)} Z`);
      const n = 3 - Math.floor(e / per);
      if (n !== step && n > 0) { step = n; num.textContent = n; Sound.tick(900, 0.04); }
      if (e > per * 3) { intro.classList.add('flicker'); setTimeout(end, 650); return; }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    function typeTitle() {
      const go = (tries = 0) => {
        const el = document.querySelector('#featureTitle .ft-title');
        if (!el) return tries < 40 && setTimeout(() => go(tries + 1), 150);
        const text = el.textContent; el.textContent = ''; el.classList.add('typing');
        [...text].forEach((ch, i) => setTimeout(() => {
          el.textContent += ch;
          if (i === text.length - 1) setTimeout(() => el.classList.remove('typing'), 900);
        }, 500 + i * 85));
      };
      go();
    }
  })();

  /* --- 2. Cuts between pages: stats = hard cut with a white frame, festivals = wipe, the rest settle in. --- */
  let lastPanel = document.querySelector('.panel.active')?.id;
  const flash = (cls = 'flash') => {
    const f = document.createElement('div'); f.className = cls; document.body.append(f);
    f.addEventListener('animationend', () => f.remove());
  };
  new MutationObserver(() => {
    const now = document.querySelector('.panel.active');
    if (!now || now.id === lastPanel) return;
    lastPanel = now.id;
    now.classList.remove('fx-cut', 'fx-wipe', 'fx-rise');
    void now.offsetWidth;
    if (now.id === 'tab-stats') { now.classList.add('fx-cut'); flash(); Sound.tick(2400, 0.05); }
    else if (now.id === 'tab-fest') { now.classList.add('fx-wipe'); flash('wipe-edge'); Sound.page(); }
    else { now.classList.add('fx-rise'); if (now.id !== 'tab-search') Sound.page(); }
  }).observe(document.querySelector('main') || document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });

  // Iris-in for director pages, opening from where you clicked.
  let lastPoint = null;
  document.addEventListener('pointerdown', (e) => (lastPoint = { x: e.clientX, y: e.clientY }), true);
  const detailBody = document.getElementById('detail-body');
  if (detailBody) new MutationObserver(() => {
    const sheet = detailBody.querySelector('.director-sheet:not(.iris-done)');
    if (sheet) {
      sheet.classList.add('iris-done', 'iris');
      const r = sheet.getBoundingClientRect(), p = lastPoint || { x: r.left + r.width / 2, y: r.top + 120 };
      sheet.style.setProperty('--ix', Math.round(p.x - r.left) + 'px');
      sheet.style.setProperty('--iy', Math.round(p.y - r.top) + 'px');
      Sound.page();
    }
    if (detailBody.querySelector('.film-sheet:not(.director-sheet):not(.snd)')) {
      detailBody.querySelector('.film-sheet').classList.add('snd'); Sound.page();
    }
    // 5. Director filmstrip: wheel scrolls it sideways, speed blurs it.
    detailBody.querySelectorAll('.director-sheet .film-wall:not(.strip)').forEach(strip);
  }).observe(detailBody, { childList: true, subtree: true });

  /* --- 5. Filmstrip --- */
  const svgNS = 'http://www.w3.org/2000/svg';
  const blurDefs = document.createElementNS(svgNS, 'svg');
  blurDefs.setAttribute('width', 0); blurDefs.setAttribute('height', 0); blurDefs.style.position = 'absolute';
  blurDefs.innerHTML = '<filter id="mblur" x="-10%" y="0" width="120%" height="100%"><feGaussianBlur stdDeviation="0 0"/></filter>';
  document.body.append(blurDefs);
  const blurNode = blurDefs.querySelector('feGaussianBlur');
  function strip(wall) {
    wall.classList.add('strip');
    let last = wall.scrollLeft, lastT = performance.now(), v = 0, raf = 0;
    const decay = () => {
      v *= 0.86;
      blurNode.setAttribute('stdDeviation', `${Math.min(9, v).toFixed(2)} 0`);
      wall.classList.toggle('moving', v > 0.4);
      raf = v > 0.05 ? requestAnimationFrame(decay) : 0;
      if (!raf) blurNode.setAttribute('stdDeviation', '0 0');
    };
    wall.addEventListener('scroll', () => {
      const now = performance.now(), dx = Math.abs(wall.scrollLeft - last) / Math.max(8, now - lastT);
      last = wall.scrollLeft; lastT = now; v = Math.max(v, dx * 2.2);
      if (!raf) raf = requestAnimationFrame(decay);
    }, { passive: true });
    wall.addEventListener('wheel', (e) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const max = wall.scrollWidth - wall.clientWidth;
      if (max <= 0) return;
      const next = wall.scrollLeft + e.deltaY;
      if ((e.deltaY < 0 && wall.scrollLeft <= 0) || (e.deltaY > 0 && wall.scrollLeft >= max - 1)) return; // let the page scroll at the ends
      e.preventDefault();
      wall.scrollLeft = next;
    }, { passive: false });
    // drag with the mouse, like pulling film through a viewer
    let drag = null;
    wall.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') drag = { x: e.clientX, left: wall.scrollLeft, moved: false }; });
    addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 4) { drag.moved = true; wall.classList.add('dragging'); }
      wall.scrollLeft = drag.left - dx;
    });
    addEventListener('pointerup', () => { setTimeout(() => wall.classList.remove('dragging'), 0); if (drag?.moved) wall.dataset.justDragged = 1; drag = null; });
    wall.addEventListener('click', (e) => { if (wall.dataset.justDragged) { delete wall.dataset.justDragged; e.stopPropagation(); e.preventDefault(); } }, true);
  }

  /* --- 4. Decades: a flip clock on a strip of film, and the wall slides the way you travel. --- */
  const yearOf = (sel) => {
    const o = sel.selectedOptions[0];
    return { label: (o?.textContent || '').trim(), n: parseInt(sel.value, 10) };
  };
  const prevSel = new WeakMap();
  document.addEventListener('focusin', (e) => { if (e.target.matches?.('#bf-era, #bf-year')) prevSel.set(e.target, yearOf(e.target)); });
  document.addEventListener('pointerdown', (e) => { if (e.target.matches?.('#bf-era, #bf-year')) prevSel.set(e.target, yearOf(e.target)); }, true);
  document.addEventListener('change', (e) => {
    const sel = e.target;
    if (!sel.matches?.('#bf-era, #bf-year')) return;
    const from = prevSel.get(sel) || { label: '', n: NaN }, to = yearOf(sel);
    prevSel.set(sel, to);
    const dir = isNaN(from.n) || isNaN(to.n) ? (isNaN(to.n) ? -1 : 1) : Math.sign(to.n - from.n) || 1;
    const list = document.getElementById('bf-list');
    if (list) { list.classList.remove('slide-l', 'slide-r'); void list.offsetWidth; list.classList.add(dir > 0 ? 'slide-l' : 'slide-r'); }
    flipClock(from.label, to.label, dir);
  }, true);
  let clock = null;
  function flipClock(fromText, toText, dir) {
    clock?.remove();
    const label = toText.replace(/\s*年代$/, 's').replace(/^全部.*|^All.*/i, zh() ? '全部' : 'ALL');
    const old = fromText.replace(/\s*年代$/, 's').replace(/^全部.*|^All.*/i, zh() ? '全部' : 'ALL');
    clock = document.createElement('div');
    clock.className = 'flip-band';
    clock.setAttribute('aria-hidden', 'true');
    clock.innerHTML = `<div class="holes"></div><div class="flip-row">${[...label].map((ch, i) => `<span class="flip-card"><i>${[...old][i] || ' '}</i></span>`).join('')}</div><div class="holes"></div>`;
    document.body.append(clock);
    const band = clock;
    band.style.setProperty('--dir', dir);
    [...band.querySelectorAll('.flip-card i')].forEach((face, i) => {
      const target = [...label][i], digit = /\d/.test(target);
      const seq = digit ? Array.from({ length: 3 + i }, () => String(Math.floor(Math.random() * 10))).concat(target) : [target];
      seq.forEach((ch, j) => setTimeout(() => {
        face.parentNode.animate([{ transform: 'rotateX(0)' }, { transform: 'rotateX(-90deg)' }], { duration: 55, easing: 'ease-in' }).finished.then(() => {
          face.textContent = ch;
          face.parentNode.animate([{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0)' }], { duration: 70, easing: 'ease-out' });
        });
        Sound.tick(2600 + Math.random() * 600, 0.018);
      }, 120 + i * 60 + j * 120));
    });
    setTimeout(() => band.classList.add('out'), 1500);
    setTimeout(() => band.remove(), 2100);
  }

  /* --- 6. Viewfinder on the cover still --- */
  if (feature && finePointer) {
    const finder = document.createElement('div');
    finder.className = 'finder';
    finder.setAttribute('aria-hidden', 'true');
    finder.innerHTML = '<i></i><i></i><i></i><i></i><b></b><small></small>';
    const veil = document.createElement('div');
    veil.className = 'finder-veil';
    feature.append(veil, finder);
    const gallery = document.getElementById('gallery');
    const meta = finder.querySelector('small');
    gallery?.addEventListener('pointerenter', () => feature.classList.add('finding'));
    gallery?.addEventListener('pointerleave', () => feature.classList.remove('finding'));
    gallery?.addEventListener('pointermove', (e) => {
      const r = feature.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      feature.style.setProperty('--fx', x + 'px');
      feature.style.setProperty('--fy', y + 'px');
      meta.textContent = `${Math.round((x / r.width) * 100)}·${Math.round((y / r.height) * 100)}`;
    }, { passive: true });
    gallery?.addEventListener('pointerdown', () => {
      finder.classList.remove('snap'); void finder.offsetWidth; finder.classList.add('snap');
      flash('shutter');
      Sound.tick(1400, 0.06); Sound.tick(900, 0.05, 0.07);
    });
  }

  /* --- 7. Sounds for the actions already animated above --- */
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('button');
    if (!b) return;
    if (b.matches('[data-save]')) Sound.tick(b.getAttribute('aria-pressed') === 'true' ? 1200 : 2100, 0.05);
    else if (b.matches('#copy-detail')) Sound.tick(2600, 0.04);
    else if (b.matches('.fest-more')) Sound.page();
  }, true);

  /* Watch for whatever app.js renders next. */
  new MutationObserver((records) => {
    for (const r of records) for (const n of r.addedNodes) prime(n);
  }).observe(document.body, { childList: true, subtree: true });
  prime(document.body);
  reduce.addEventListener('change', () => location.reload());
})();
