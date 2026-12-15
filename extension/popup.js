const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dline = d => `<div><b>${esc(d.name)}</b>${d.en && d.en !== d.name ? ' ' + esc(d.en) : ''}<span class="b b-${esc(d.tier)}">${esc(d.tier)}</span> <span class="muted">入选 ${d.n} 部 · ${esc(d.span)}</span></div>`;
$('#q').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  chrome.runtime.sendMessage({ type: 'search', text: $('#q').value }, r => {
    if (!r) return;
    let h = (r.directors || []).map(d => `<div class="card">${dline(d)}<div class="muted">${esc(d.films.slice(0, 4).join('；'))}</div></div>`).join('');
    h += (r.films || []).map(f => `<div class="card"><div>${esc(f.title)}${f.orig && f.orig !== f.title ? '（' + esc(f.orig) + '）' : ''}，${f.year}</div>${f.directors.map(dline).join('')}</div>`).join('');
    $('#out').innerHTML = h || `<div class="card muted">名单里没有找到。<a href="${esc(r.site)}" target="_blank">到网页上联网查</a></div>`;
  });
});
$('#refresh').onclick = e => { e.preventDefault(); $('#ver').textContent = '更新中…'; chrome.runtime.sendMessage({ type: 'refresh' }, r => $('#ver').textContent = r && r.version ? '数据版本 ' + r.version : '更新失败'); };
