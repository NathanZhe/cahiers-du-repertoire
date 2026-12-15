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
        b.textContent = `手册·${d.tier} ${d.n}部`;
        b.title = `${d.name}${d.en && d.en !== d.name ? ' / ' + d.en : ''}\n《电影手册》好评片单入选 ${d.n} 部（${d.span}）` +
          (d.recent ? `\n近十年 ${d.recent} 部` : '') + (d.top10 ? `\n年度十佳 ${d.top10} 次` : '') + `\n\n${d.films.join('\n')}${d.n > d.films.length ? '\n…' : ''}`;
      } else {
        b.href = 'https://nathanzhe.github.io/cahiers-directors/';
        b.textContent = '不在手册名单';
        b.title = '这位导演不在《电影手册》好评导演名单里（也可能是名字没对上）';
      }
      a.insertAdjacentElement('afterend', b);
    });
  });
})();
