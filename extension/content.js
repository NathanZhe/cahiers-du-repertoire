(() => {
  const host = location.hostname;
  let db = null, lb = null, anchors = [];
  if (host === 'movie.douban.com') {
    db = (location.pathname.match(/subject\/(\d+)/) || [])[1];
    anchors = [...document.querySelectorAll('#info a[rel="v:directedBy"]')];
  } else {
    lb = (location.pathname.match(/\/film\/([^\/]+)/) || [])[1];
    anchors = [...document.querySelectorAll('a.contributor[href^="/director/"]')];
    if (!anchors.length) {
      const seen = new Set();
      anchors = [...document.querySelectorAll('a[href^="/director/"]')].filter(a => a.textContent.trim() && !seen.has(a.getAttribute('href')) && seen.add(a.getAttribute('href')));
    }
  }
  if (!anchors.length) return;
  const EN = host !== 'movie.douban.com';
  const TIER = { '核心': 'Core', '常客': 'Regular', '入选1部': 'One film' };
  const names = anchors.map(a => a.textContent.trim());
  chrome.runtime.sendMessage({ type: 'page', db, lb, names }, res => {
    if (!res || res.error) return;
    anchors.forEach((a, k) => {
      const d = res.names[k];
      const b = document.createElement('a');
      b.className = 'cahiers-badge ' + (d ? 'cb-' + d.tier : 'cb-none');
      b.target = '_blank'; b.rel = 'noopener';
      if (d) {
        b.href = d.url;
        b.textContent = EN ? `Cahiers · ${TIER[d.tier] || d.tier} · ${d.n}` : `手册·${d.tier} ${d.n}部`;
        b.title = (EN ? `${d.en || d.name} / ${d.name}\n${d.n} film(s) favoured by Cahiers du cinéma (${d.span})` + (d.recent ? `\n${d.recent} since 2016` : '') + (d.top10 ? `\n${d.top10}× annual top 10` : '')
          : `${d.name}${d.en && d.en !== d.name ? ' / ' + d.en : ''}\n《电影手册》中好评片单入选 ${d.n} 部（${d.span}）` + (d.recent ? `\n近十年 ${d.recent} 部` : '') + (d.top10 ? `\n年度十佳 ${d.top10} 次` : '')) + `\n\n${d.films.join('\n')}${d.n > d.films.length ? '\n…' : ''}`;
      } else {
        b.href = 'https://nathanzhe.github.io/cahiers-du-repertoire/';
        b.textContent = EN ? 'Not on Cahiers list' : '不在手册名单';
        b.title = EN ? 'This director is not on the Cahiers du cinéma list (or the name did not match)' : '这位导演不在《电影手册》中好评导演名单里（也可能是名字没对上）';
      }
      a.insertAdjacentElement('afterend', b);
    });
  });
})();
