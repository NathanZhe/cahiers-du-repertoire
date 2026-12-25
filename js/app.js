(function () {
  'use strict';
  const M = window.CahiersMatch,
    L = window.I18N,
    t = (...a) => L.t(...a);
  const $ = (s) => document.querySelector(s);
  const esc = (s) =>
    String(s == null ? '' : s).replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]
    );
  let ix = null,
    lastRun = false;
  // The phone shell (mobile.js) animates screens as they change. Wider layouts leave these empty.
  const shell = window.CDR = { leave() {}, enter() {}, page() {}, going: '' };

  const tr = (zh, en) => (L.lang === 'en' ? en : zh);
  async function readJSON(path) {
    const response = await fetch(path, { cache: 'no-cache' });
    if (!response.ok) throw new Error(response.status + ' ' + path);
    return response.json();
  }
  function displayName(name) {
    return L.lang === 'en' && /\p{Script=Han}/u.test(name) ? '—' : name;
  }
  const watchKey = 'cdr-watch-v1';
  let saved = new Set(), memory = false;
  function readWatchlist() {
    if (memory) return;
    try {
      saved = new Set(JSON.parse(localStorage.getItem(watchKey) || '[]'));
    } catch {
      memory = true;
    }
  }
  function syncWatchlist() {
    readWatchlist();
    paintWatchlist();
  }
  function paintWatchlist() {
    if (!ix) return;
    // Saved films that were merged into another entry: follow them to the kept one.
    const mv = ix.data.moved || {};
    for (const k of [...saved]) {
      const to = mv[k.startsWith('db:') ? k.slice(3) : k];
      if (to) { saved.delete(k); saved.add('db:' + to); }
    }
    refreshPins();
    watch();
    updateSave();
  }
  function changeWatchlist(edit) {
    // Serialize across tabs and merge each action into the latest saved list.
    const write = () => {
      readWatchlist();
      edit(saved);
      if (!memory) {
        try {
          localStorage.setItem(watchKey, JSON.stringify([...saved]));
        } catch {
          memory = true;
        }
      }
      paintWatchlist();
    };
    if (navigator.locks && !memory) navigator.locks.request(watchKey, write);
    else write();
  }
  readWatchlist();
  window.addEventListener('storage', e => {
    if (e.key === watchKey || e.key === null) syncWatchlist();
  });
  window.addEventListener('pageshow', e => {
    if (e.persisted && ix) { readFavorites(); syncWatchlist(); refreshFavorites(); }
  });
  function keyFor(f) {
    return f.db ? 'db:' + f.db : f.lb ? 'lb:' + f.lb : f.link || f.orig + '|' + f.year;
  }
  function refreshPins() {
    document.querySelectorAll('[data-save]').forEach((b) => {
      const f = ix.data.films[+b.dataset.save],
        on = saved.has(keyFor(f));
      b.innerHTML = saveText(on, b.classList.contains('save-text'));
      b.setAttribute('aria-pressed', on);
      b.title = tr(on ? '取消想看' : '加入想看', on ? 'Remove from watchlist' : 'Watchlist') + ' · ' + L.ftitle(f);
      b.setAttribute('aria-label', b.title);
    });

    refreshAnnual();
  }
  function saveText(on, text) {
    if (!text) return `<svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${on ? 'M3 10l5 5 9-10' : 'M3 10h14M10 3v14'}"/></svg>`;
    return on ? tr('✓ 已想看', '✓ Saved') : tr('＋ 加到想看', '+ Watchlist');
  }
  function saveButton(i, text = false) {
    const f = ix.data.films[i],
      on = saved.has(keyFor(f)),
      label = tr(on ? '取消想看' : '加入想看', on ? 'Remove from watchlist' : 'Watchlist') + ' · ' + L.ftitle(f);
    return `<button class="${text ? 'save-text' : 'pin'}" data-save="${i}" title="${esc(label)}" aria-label="${esc(label)}" aria-pressed="${on}">${saveText(on, text)}</button>`;
  }
  // Preserve the original film indices for search, detail links and the watchlist.
  const selected = f => !f.x;
  let selectedFilms = [];
  // Works that are not films (kd): TV series, TV programmes, video games, live performances.
  const workKinds = () => ({tv:tr('剧集','TV series'), show:tr('电视节目','TV programme'), game:tr('电子游戏','Video game'), perf:tr('现场演出','Live performance')});
  const workKind = f => workKinds()[f.kd] || '';
  const kindBadge = f => f.kd ? '<span class="kind-tag">' + esc(workKind(f)) + '</span>' : '';
  const byline = f => f.kd === 'game' ? tr('开发：','Developed by ') : f.kd === 'perf' ? tr('表演：','Performed by ') : f.kd === 'show' ? tr('主创：','Created by ') : t('byline');
  function pickBadge(f) {
    return kindBadge(f) + (f.x ? '<span class="pick-only">' + t('onlyPick') + '</span>' : '');
  }
  // Local preferences and personal lists never change the shared catalogue.
  const stored = (key, fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  };
  function persist(key,value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  }
  const filmIds = new Map(), recordIds = new Map(), directorIds = new Map();
  const viewedKey = 'cdr-viewed-v1', privateKey = 'cdr-viewed-off';
  let recentMode = 'all', personal = 'watch', watchResults = [];
  let paused = stored(privateKey,false), recent = [], noticeTimer;
  // Persistent identifiers only. Array offsets are local to this catalogue build.
  const favoriteKey = 'cdr-directors-v1', qids = new Map();
  let favorites = new Set(), favoriteSort = '', favoriteMemory = false;
  function identifyDirector(item) {
    return qids.get(item?.q) ?? directorIds.get(item?.name);
  }
  function favoriteRecords() {
    return [...favorites].map(i=>{
      const {q,name} = ix.data.directors[i];
      return {q,name};
    });
  }
  function readFavorites() {
    if (favoriteMemory) return;
    const rows = stored(favoriteKey,[]);
    favorites = new Set(Array.isArray(rows) ? rows.map(identifyDirector).filter(i=>i!=null) : []);
  }
  function starLabel(i) {
    return (favorites.has(i) ? tr('取消收藏','Remove favorite') : tr('收藏导演','Favorite director')) +
      ' · ' + L.dname(ix.data.directors[i])[0];
  }
  function star(i) {
    const label = esc(starLabel(i));
    return `<button class="star" data-star="${i}" aria-pressed="${favorites.has(i)}" aria-label="${label}" title="${label}">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 2 15 8.7 22 9.4 16.8 14.4 18.2 21.6 12 18 5.8 21.6 7.2 14.4 2 9.4 9 8.7Z"/></svg></button>`;
  }
  function refreshFavorites() {
    document.querySelectorAll('[data-star]').forEach(b=>{
      const i = +b.dataset.star;
      b.setAttribute('aria-pressed',favorites.has(i));
      b.setAttribute('aria-label',b.title = starLabel(i));
    });
    personalTabs();
    if ($('#tab-fest.active')) loadFestivals();
    if ($('#tab-browse.active') && bState.mode==='f' && $('#bf-favorites').value) browse();
  }
  function changeFavorites(edit) {
    const write = ()=>{
      readFavorites();
      edit(favorites);
      favoriteMemory = !persist(favoriteKey,favoriteRecords());
      refreshFavorites();
      if (favoriteMemory) notice(tr('无法保存，仅本次有效','Storage unavailable. Saved for this session only.'));
    };
    if (navigator.locks) navigator.locks.request(favoriteKey,write);
    else write();
  }
  window.addEventListener('storage',e=>{
    if (ix && (!e.key || e.key===favoriteKey)) { readFavorites(); refreshFavorites(); }
  });
  let favList=stored('cdr-favorite-view',false), favQuery='';
  function renderFavorites() {
    const D = ix.data.directors, F = ix.data.films;
    const ids = [...favorites].reverse();
    const host = $('#favorites');
    if (!ids.length) {
      host.innerHTML = `<p>${tr('点击导演名旁的 ☆，在这里收藏导演。','Select the star beside a director’s name to save them here.')}</p>${listLink('bm','d',tr('浏览中好评导演 →','Browse directors →'))}`;
      return;
    }
    if (favoriteSort) ids.sort((a,b)=>(D[b][favoriteSort]||0)-(D[a][favoriteSort]||0));
    host.innerHTML = `<div class="explore-row">
      <a href="${esc(listURL('bm','f'))}&amp;favorites=1">${tr('浏览他们的中好评作品 →','Browse their films →')}</a>
      <div class="switches"><button data-layout="grid" aria-pressed="${!favList}">${tr('网格','Grid')}</button>
        <button data-layout="list" aria-pressed="${favList}">${tr('列表','List')}</button></div></div>
      <div class="tool-grid">${searchBox(tr('搜索收藏导演','Search favorite directors'),favQuery)}
      ${field('order',tr('最近收藏','Recently added'),[['n',tr('入选部数','Selected films')],['top10',tr('年度十佳次数','Top 10 appearances')]],favoriteSort)}</div>
      <div class="favorite-grid${favList?' as-list':''}">${ids.map(i=>{
        const d = D[i], [name,alt] = L.dname(d);
        const latest = ix.filmsOf[i].filter(j=>selected(F[j])).sort((a,b)=>(F[b].year||0)-(F[a].year||0)).slice(0,3);
        return `<article data-fav-id="${i}"><div class="fav-head">${avatar(d,false)}
          <div><button class="author" data-director="${i}">${esc(name)}</button>
          ${alt ? '<small>'+esc(alt)+'</small>':''}</div>${star(i)}</div>
          <p class="fav-origin">${badge(d)} <span>${esc(L.country(d.country))}</span></p>
          <p>${t('films',d.n)} · ${t('top10',d.top10||0)}</p>
          ${favList?'':`<div class="fav-previews">${latest.map(j=>directorTile(j)).join('')}</div>`}</article>`;
      }).join('')}</div>`;
    host.querySelectorAll('[data-layout]').forEach(b=>b.onclick=()=>{
      favList=b.dataset.layout==='list';
      persist('cdr-favorite-view',favList);
      renderFavorites();
    });
    const input=host.querySelector('input');
    input.oninput=()=>{
      favQuery=input.value;
      host.querySelectorAll('[data-fav-id]').forEach(row=>{
        const d=D[row.dataset.favId];
        row.hidden=![d.name,d.native,d.en,...(d.alt||[])].some(x=>x && M.norm(x).includes(M.norm(favQuery)));
      });
    };
    input.oninput();
    host.querySelector('select').onchange = e=>{ favoriteSort = e.target.value; renderFavorites(); };
  }

  // Lists store stable film keys. Never persist catalogue array positions.
  const listsKey='cdr-lists-v1', picker=$('#list-picker');
  let lists=stored(listsKey,[]), currentList='', listQuery='', festivalPool=[];
  if (!Array.isArray(lists)) lists=[];
  const listNameLabel=()=>tr('我的片单','My lists');
  const listIds=list=>list.keys.map(k=>recordIds.get(k)).filter(i=>i!=null);
  const listCount=n=>tr(n+' 部影片',n+(n===1?' film':' films'));
  const listIcon=i=>`<button class="add-list" data-collect="${i}" title="${tr('加入片单','Add to list')}" aria-label="${tr('加入片单','Add to list')}">
    <svg width="19" height="19" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 4h16M2 9h10M2 14h7M15 11v8M11 15h8"/></svg></button>`;
  function storeLists(next) {
    next=next.map(l=>l.cover && !l.keys.includes(l.cover)?{...l,cover:null}:l);
    if (!persist(listsKey,next)) {
      alert(tr('存储空间不足或不可用，片单未保存。','Browser storage unavailable. Changes were not saved.'));
      return false;
    }
    lists=next;
    personalTabs();
    return true;
  }
  window.addEventListener('storage',e=>{
    if (!ix || (e.key && e.key!==listsKey)) return;
    lists=stored(listsKey,[]);
    if (picker.open) picker.close();
    personalTabs();
  });
  function updateList(id,patch) {
    return storeLists(lists.map(x=>x.id===id?{...x,...patch,updated:Date.now()}:x));
  }
  function newList(name,keys=[],note='') {
    return {id:entryId(),name,note,keys,updated:Date.now()};
  }
  function backupLists(rows) {
    if (!Array.isArray(rows)) throw Error();
    const known=new Set(lists.map(x=>x.id));
    const result=[];
    for (const row of rows) {
      if (typeof row?.name!=='string' || !row.name.trim() || typeof row.note!=='string' ||
          !Array.isArray(row.keys) || !row.keys.every(k=>typeof k==='string')) throw Error();
      if ([...lists,...result].some(x=>x.name===row.name && x.note===row.note &&
          JSON.stringify(x.keys)===JSON.stringify(row.keys))) continue;
      const copy=newList(row.name,[...new Set(row.keys)],row.note);
      if (/^[a-z0-9-]{1,80}$/i.test(row.id) && !known.has(row.id)) copy.id=row.id;
      if (copy.keys.includes(row.cover)) copy.cover=row.cover;
      known.add(copy.id);
      result.push(copy);
    }
    return result;
  }
  function showPicker(title,body,done) {
    picker.innerHTML=`<form><h2 id="picker-title">${esc(title)}</h2>${body}
      <div class="picker-actions"><button type="button" data-cancel>${tr('取消','Cancel')}</button>
      <button class="ghost" type="submit">${tr('完成','Done')}</button></div></form>`;
    picker.querySelector('[data-cancel]').onclick=()=>picker.close();
    picker.querySelector('form').onsubmit=e=>{
      e.preventDefault();
      if (done(new FormData(e.target))!==false) picker.close();
    };
    picker.showModal();
  }
  function editList(list) {
    showPicker(list?tr('编辑片单','Edit list'):tr('新建片单','New list'),
      `<label>${tr('片单名称','List name')}<input name="title" required maxlength="120" value="${esc(list?.name)}"></label>
       <label>${tr('简介','Description')}<textarea name="note" rows="4" maxlength="2000">${esc(list?.note)}</textarea></label>`,data=>{
      const name=data.get('title').trim(),note=data.get('note').trim();
      if (!name) return false;
      if (list) return updateList(list.id,{name,note});
      return storeLists([newList(name,[],note),...lists]);
    });
  }
  function saveGroup(ids) {
    const keys=[...new Set(ids.map(i=>keyFor(ix.data.films[i])))];
    changeWatchlist(set=>{
      const added=keys.filter(k=>!set.has(k));
      added.forEach(k=>set.add(k));
      if (added.length) notice(tr('已加入想看 '+added.length+' 部','Saved '+added.length+' films'),
        ()=>changeWatchlist(s=>added.forEach(k=>s.delete(k))));
    });
  }
  function collect(ids,single=false,missing=0) {
    const unique=[...new Set(ids)];
    const keys=unique.map(i=>filmKey(ix.data.films[i])).filter(Boolean);
    const skipped=missing+unique.length-keys.length;
    const included=list=>single && list.keys.includes(keys[0]);
    const csv=unique.map(i=>ix.data.films[i]).filter(selected);
    const heading=single?movieName(ix.data.films[ids[0]]):tr('批量操作','Batch actions');
    showPicker(heading,`<p>${listCount(keys.length)}${skipped?tr(' · 未关联 '+skipped+' 部，已跳过',' · '+skipped+' unlinked, skipped'):''}</p>
      ${!single && keys.length?`<div class="routes"><button type="button" data-all-watch>${tr('全部加入想看','Save to watchlist')}</button>
        ${csv.length?`<button type="button" data-csv>Letterboxd CSV ↓ (${csv.length})</button>`:''}</div>
        <p class="muted">${unique.slice(0,4).map(i=>esc(movieName(ix.data.films[i]))).join(' · ')}${unique.length>4?' …':''}</p>`:''}
      ${keys.length?`<h3>${tr('加入片单','Add to lists')}</h3>
        ${lists.map((list,i)=>`<label><input type="checkbox" name="target" value="${i}" ${included(list)?'checked':''}> ${esc(list.name)} · ${list.keys.length}</label>`).join('')}
        <input name="title" maxlength="120" placeholder="${tr('＋ 新建片单，输入名称','＋ New list name')}" aria-label="${tr('新建片单','New list')}">`:''}`,data=>{
      if (!keys.length) return;
      const checked=data.getAll('target'), title=data.get('title').trim();
      if (!checked.length && !title && !lists.some(included)) { picker.querySelector('[name=title]').focus();return false; }
      const next=lists.map((list,i)=>{
        const add=checked.includes(String(i));
        if (!add && !included(list)) return list;
        return {...list,updated:Date.now(),keys:add?[...new Set([...list.keys,...keys])]:list.keys.filter(k=>k!==keys[0])};
      });
      if (title) next.unshift(newList(title,keys));
      if (!storeLists(next)) return false;
      notice(tr('片单已保存','Lists saved'));
    });
    const watch=picker.querySelector('[data-all-watch]'), exportButton=picker.querySelector('[data-csv]');
    if (watch) watch.onclick=()=>{picker.close();saveGroup(unique);};
    if (exportButton) exportButton.onclick=()=>download('cahiers-selection.csv',M.letterboxdCSV(ix,csv),'text/csv;charset=utf-8');
  }
  function batchAction(scope,label=tr('加入片单','Add to list')) {
    return `<button class="inline-link bulk" data-collect="${scope}">${label} ＋</button>`;
  }
  function collectFrom(b) {
    const scope=b.dataset.collect;
    if(scope==='winners') return collect(firstIds());
    if (/^\d+$/.test(scope)) return collect([+scope],true);
    if (scope==='matches') return collect(matches);
    if (scope==='festival') {
      keyIndex ??= new Map(ix.data.films.map((x,i)=>[keyFor(x),i]));
      const linked=festivalPool.map(f=>keyIndex.get(f.k)).filter(i=>i!=null);
      return collect(linked,false,festivalPool.length-linked.length);
    }
    const root=scope==='ranked'?b.parentNode.nextElementSibling:
      scope==='director'?$('#selected-wall'):b.closest('details');
    const ids=[...root.querySelectorAll('[data-save]')].filter(el=>!el.closest('[hidden]')).map(el=>+el.dataset.save);
    collect(ids,false,root.querySelectorAll('li.unlinked:not([hidden])').length);
  }

  let collectionGrid=stored('cdr-collection-grid',false), collectionSort='';
  function coverIds(list) {
    const cover=list.keys.includes(list.cover) ? recordIds.get(list.cover) : null;
    return cover==null ? listIds(list).slice(0,4) : [cover];
  }
  function listActions(list,i) {
    const f=ix.data.films[i], key=filmKey(f);
    const targets=lists.filter(l=>l.id!==list.id);
    const actions=[['cover',list.cover===key?tr('恢复拼贴封面','Restore collage'):tr('设为片单封面','Set as cover')]];
    if (targets.length) actions.push(['copy',tr('复制到其他片单','Copy to another list')],['move',tr('移动到其他片单','Move to another list')]);
    showPicker(movieName(f),`<label>${tr('操作','Action')}<select name="op">${actions.map(([k,v])=>opt(k,v,'')).join('')}</select></label>
      <label hidden>${tr('目标片单','Destination')}<select name="dest">${targets.map(l=>opt(l.id,l.name,'')).join('')}</select></label>`, data=>{
      const op=data.get('op'), id=data.get('dest');
      if (op==='cover') return updateList(list.id,{cover:list.cover===key?null:key});
      if (!targets.some(l=>l.id===id)) return false;
      const now=Date.now();
      return storeLists(lists.map(l=>{
        if (l.id===id) return {...l,updated:now,keys:[...new Set([...l.keys,key])]};
        if (op==='move' && l===list) return {...l,updated:now,keys:l.keys.filter(k=>k!==key)};
        return l;
      }));
    });
    const op=picker.querySelector('[name=op]');
    op.onchange=()=>picker.querySelector('[name=dest]').parentElement.hidden=op.value==='cover';
  }

  function bindOrder(wall,move) {
    let drag;
    function end() {
      if (!drag) return;
      clearTimeout(drag.timer);
      cancelAnimationFrame(drag.frame);
      drag.row.classList.remove('moving');
      drag.target?.classList.remove('drop-at');
      drag=null;
    }
    function track() {
      if (!drag || !wall.isConnected) return end();
      const {x,y}=drag;
      if (y<54 || y>innerHeight-54) window.scrollBy(0,y<54?-9:9);
      const target=document.elementFromPoint(x,y)?.closest('.list-entry');
      drag.target?.classList.remove('drop-at');
      drag.target=target && wall.contains(target) && target!==drag.row ? target : null;
      drag.target?.classList.add('drop-at');
      drag.frame=requestAnimationFrame(track);
    }
    wall.onpointerdown=e=>{
      if (!e.target.closest('.grip') || e.button!==0 || drag) return;
      e.preventDefault();
      wall.setPointerCapture(e.pointerId);
      drag={row:e.target.closest('.list-entry'),id:e.pointerId,x:e.clientX,y:e.clientY};
      drag.timer=setTimeout(()=>{
        drag.row.classList.add('moving');
        track();
      },e.pointerType==='mouse'?0:290);
    };
    wall.onpointermove=e=>{
      if (!drag || drag.id!==e.pointerId) return;
      drag.x=e.clientX; drag.y=e.clientY;
    };
    wall.onlostpointercapture=wall.onpointercancel=end;
    wall.onpointerup=e=>{
      if (!drag || drag.id!==e.pointerId) return;
      const {row,frame}=drag;
      const to=document.elementFromPoint(e.clientX,e.clientY)?.closest('.list-entry');
      end();
      if (frame && to && to!==row && wall.contains(to)) move(+row.dataset.index,+to.dataset.index);
    };
  }

  function renderMyLists() {
    const root=$('#my-lists'), list=lists.find(x=>x.id===currentList);
    if (!list) {
      root.innerHTML=`<div class="explore-row"><span class="muted">${tr('仅保存在当前浏览器，请定期备份。','Stored in this browser. Back up regularly.')}</span>
        <button class="ghost" data-create>${tr('＋ 新建片单','＋ New list')}</button></div>
        <div class="collection-grid">${lists.map(l=>`<button data-list="${esc(l.id)}">
          <span class="covers">${coverIds(l).map(i=>`<span class="art"><i>${esc(movieName(ix.data.films[i]))}</i>${poster(ix.data.films[i])}</span>`).join('')}</span>
          <strong>${esc(l.name)}</strong><small>${listCount(l.keys.length)} · ${new Date(l.updated).toLocaleDateString(L.lang)}</small></button>`).join('')}</div>`;
      root.querySelector('[data-create]').onclick=()=>editList();
      root.querySelectorAll('[data-list]').forEach(b=>b.onclick=()=>{collectionSort='';currentList=b.dataset.list;listQuery='';renderMyLists();});
      return;
    }
    const ids=listIds(list);
    root.innerHTML=`<button class="inline-link" data-back>← ${listNameLabel()}</button><h2>${esc(list.name)}</h2>
      <p>${esc(list.note)}</p><div class="routes">${[['edit',tr('编辑','Edit')],['copy',tr('复制','Duplicate')],['remove',tr('删除','Delete')],['csv','Letterboxd CSV ↓'],['random',tr('随机一部','Random')]].map(([k,v])=>`<button data-op="${k}">${v}</button>`).join('')}</div>
      <div class="tool-grid">${searchBox(t('bfFText'),listQuery)}
        <select data-list-sort aria-label="${tr('片单排序','Sort list')}">
        ${[['',tr('自定义顺序','Manual order')],['year',tr('年份 · 新到旧','Newest films')],['rt',tr('片长 · 短到长','Shortest first')],['director',tr('导演姓名','Director name')]].map(([k,v])=>opt(k,v,collectionSort)).join('')}</select></div>
      <div class="explore-row"><div class="switches"><button data-layout="grid">${tr('网格','Grid')}</button><button data-layout="list">${tr('列表','List')}</button></div>
        <span class="muted" data-size></span></div>
      <div class="collection-films"></div>`;
    const op=k=>root.querySelector('[data-op="'+k+'"]');
    root.querySelector('[data-back]').onclick=()=>{currentList='';renderMyLists();};
    op('edit').onclick=()=>editList(list);
    op('copy').onclick=()=>storeLists([{...newList(list.name+tr(' 副本',' copy'),list.keys.slice(),list.note),cover:list.cover},...lists]);
    op('remove').onclick=()=>{
      if (confirm(tr('确认删除片单「','Delete “')+list.name+tr('」？','”?'))) storeLists(lists.filter(x=>x!==list));
    };
    const csv=ids.map(i=>ix.data.films[i]).filter(selected);
    op('csv').disabled=!csv.length;
    op('csv').textContent+=' ('+csv.length+')';
    op('csv').onclick=()=>download('cahiers-list.csv',M.letterboxdCSV(ix,csv),'text/csv;charset=utf-8');
    const wall=root.querySelector('.collection-films');
    const sort=root.querySelector('[data-list-sort]');
    sort.value=collectionSort;
    sort.onchange=()=>{collectionSort=sort.value;draw();};
    root.querySelectorAll('[data-layout]').forEach(b=>b.onclick=()=>{
      collectionGrid=b.dataset.layout==='grid';
      persist('cdr-collection-grid',collectionGrid);
      draw();
    });
    const F=ix.data.films;
    const author=i=>directorCredits(F[i]).map(creditName).join(', ');
    function draw() {
      const pool=ids.filter(i=>filmMatches(F[i],M.norm(listQuery)));
      if (collectionSort==='director') pool.sort((a,b)=>author(a).localeCompare(author(b),L.lang));
      if (collectionSort==='year') pool.sort((a,b)=>(+F[b].year||0)-(+F[a].year||0));
      if (collectionSort==='rt') pool.sort((a,b)=>(F[a].rt||Infinity)-(F[b].rt||Infinity));
      op('random').disabled=!pool.length;
      op('random').onclick=()=>drawFilm(pool);
      root.querySelector('[data-size]').textContent=listCount(pool.length)+' / '+list.keys.length;
      root.querySelectorAll('[data-layout]').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.layout==='grid')===collectionGrid));
      wall.classList.toggle('grid',collectionGrid);
      const manual=!collectionSort && !listQuery.trim();
      wall.innerHTML=pool.map((i,n)=>`<div class="list-entry" data-index="${i}">${collectionGrid?filmRow(i):compactFilm(i)}
        <div class="reorder">
        ${manual?`<span class="grip" aria-hidden="true" title="${tr('按住拖动','Hold to drag')}">⠿</span>
        <button data-move="0" ${n?'':'disabled'} aria-label="${tr('上移','Move up')}">↑</button>
        <button data-move="1" ${n+1===pool.length?'disabled':''} aria-label="${tr('下移','Move down')}">↓</button>`:''}
        <button data-move="menu" aria-label="${tr('封面、复制与移动','Cover, copy and move')}">•••</button>
        <button data-move="2" aria-label="${tr('移除','Remove')}">×</button></div></div>`).join('');
      function move(i,to) {
        const keys=list.keys.slice(), pos=keys.indexOf(filmKey(F[i]));
        const end=to==null?-1:keys.indexOf(filmKey(F[to]));
        if(pos<0 || (to!=null && end<0)) return;
        const [key]=keys.splice(pos,1);
        if(end>=0) keys.splice(end,0,key);
        updateList(list.id,{keys});
      }
      bindOrder(wall,move);
      wall.reorder=move;
      wall.onclick=e=>{
        const action=e.target.dataset.move;
        if (!action) return;
        const i=+e.target.closest('.list-entry').dataset.index;
        if (action==='menu') return listActions(list,i);
        if (action==='2') return move(i);
        const to=pool[pool.indexOf(i)+(action==='0'?-1:1)];
        if (manual && to!=null) {
          move(i,to);
          root.querySelector(`[data-index="${i}"] [data-move="${action}"]`)?.focus({preventScroll:true});
        }
      };
    }
    root.querySelector('input').oninput=e=>{listQuery=e.target.value;draw();};
    draw();
  }


  function readRecent() {
    const items = stored(viewedKey,[]);
    recent = Array.isArray(items) ? items.filter(item=>item && ['film','director'].includes(item.kind) && Number.isFinite(item.time) &&
      (item.kind === 'film' ? recordIds : directorIds).has(item.key)).slice(0,100) : [];
  }
  function remember(kind,key) {
    if (!key || paused) return;
    recent = [{kind,key,time:Date.now()},...recent.filter(x=>x.kind !== kind || x.key !== key)].slice(0,100);
    persist(viewedKey,recent);
    if ($('#tab-watch.active')) personalTabs();
  }
  window.addEventListener('storage', e=>{
    if (!ix || (e.key && e.key !== viewedKey && e.key !== privateKey)) return;
    paused = stored(privateKey,false);
    readRecent();
    if ($('#tab-watch.active')) personalTabs();
  });
  function personalTabs() {
    const history = personal === 'viewed';
    $('#watch-content').hidden = personal !== 'watch';
    $('#favorites').hidden = personal !== 'favorites';
    $('#library-tools').hidden = history;
    $('#my-lists').hidden=personal!=='lists';
    if (personal==='lists') renderMyLists();
    $('#backup-lists').disabled=!lists.length;
    $('#saved-count').textContent = saved.size + favorites.size;
    $('#backup-directors').disabled = !favorites.size;
    $('#backup-all').disabled = !favorites.size && !saved.size && !lists.length;
    if (personal==='favorites') renderFavorites();
    $('#viewed').hidden = !history;
    $('.personal-tabs').innerHTML = [['watch',t('watchTitle'),watchIds().length],['favorites',t('favorites'),favorites.size],['lists',listNameLabel(),lists.length],['viewed',t('viewed'),recent.length]]
      .map(([key,label,n])=>`<button data-personal="${key}" aria-pressed="${key===personal}">${label} <small>${n}</small></button>`).join('');
    if (!history) return;
    const now = new Date();
    const day = offset => new Date(now.getFullYear(),now.getMonth(),now.getDate()-offset).getTime();
    const today = day(0), yesterday = day(1);
    const groups = [[],[],[]];
    recent.forEach(({kind,key,time},index)=>{
      if (recentMode !== 'all' && kind !== recentMode) return;
      const film = kind === 'film', i = (film ? recordIds : directorIds).get(key);
      const item = film ? ix.data.films[i] : ix.data.directors[i];
      const title = film ? movieName(item) : L.dname(item)[0];
      const sub = film ? [item.year,shortCredits(directorCredits(item),undefined,creditName)].filter(Boolean).join(' · ') :
        [L.country(item.country),item.span].filter(Boolean).join(' · ');
      groups[time>=today?0:time>=yesterday?1:2].push(`<article class="visit">
        <button data-${kind}="${i}">${film ? '<span class="art">'+poster(item)+'</span>' : avatar(item,false)}
        <span><b>${esc(title)}</b><small>${esc(sub)}</small></span></button>
        ${film ? saveButton(i) : ''}<button data-dismiss="${index}" aria-label="${tr('删除','Remove')} ${esc(title)}">×</button></article>`);
    });
    const dates = tr(['今天','昨天','更早'],['Today','Yesterday','Earlier']);
    $('#viewed').innerHTML = `<div class="explore-row"><div class="switches">
      ${[['all',tr('全部','All')],['film',tr('影片','Films')],['director',tr('导演','Directors')]].map(([k,label])=>
        `<button data-kind="${k}" aria-pressed="${recentMode===k}">${label}</button>`).join('')}</div>
      <div class="routes"><button data-pause>${paused?tr('恢复记录','Resume history'):tr('暂停记录','Pause history')}</button>
      <button data-empty ${recent.length?'':'disabled'}>${tr('清空','Clear history')}</button></div></div>
      <p class="muted">${paused?tr('已暂停记录。','History paused. '):''}${tr('仅保存在本机，最多 100 条。','Up to 100 entries on this device.')}</p>` +
      (groups.map((g,i)=>g.length?`<h3>${dates[i]}</h3><div class="visits">${g.join('')}</div>`:'').join('') ||
        `<div class="no-visits">${tr('暂无浏览记录','No history yet')}</div>`);
  }
  $('#tab-watch').addEventListener('click',e=>{
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.personal) { personal=d.personal;currentList=''; }
    else if (d.kind) recentMode = d.kind;
    else if ('pause' in d) { paused = !paused; persist(privateKey,paused); }
    else if ('dismiss' in d) { recent.splice(+d.dismiss,1); persist(viewedKey,recent); }
    else if ('empty' in d && confirm(tr('清空最近浏览记录？','Clear all viewing history?'))) {
      recent = []; persist(viewedKey,recent);
    } else return;
    personalTabs();
  });
  function notice(text,undo) {
    const box = $('#notice');
    (dialog.open ? dialog : document.body).append(box);
    box.textContent = text;
    box.hidden = false;
    if (undo) {
      const b = document.createElement('button');
      b.textContent = tr('撤销','Undo');
      b.onclick = () => { box.hidden = true; undo(); };
      box.append(b);
    }
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(()=>box.hidden = true,5000);
  }
  function removeSaved(list,key) {
    const order = [...list], next = order[order.indexOf(key)+1];
    if (!list.delete(key)) return;
    notice(tr('已移出想看','Removed from watchlist'),()=>changeWatchlist(current=>{
      if (current.has(key)) return;
      const values = [...current];
      values.splice(current.has(next)?values.indexOf(next):values.length,0,key);
      current.clear();
      values.forEach(x=>current.add(x));
    }));
  }
  function watchIds() {
    return [...saved].reverse().map(k=>filmIds.get(k)).filter(i=>i!=null);
  }
  function download(name,content,type) {
    const a = document.createElement('a');
    a.download = name;
    a.href = URL.createObjectURL(new Blob([content], {type}));
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  $('#export-csv').onclick = () => {
    const films = watchIds().map(i=>ix.data.films[i]).filter(selected);
    if (films.length) download('cahiers-watchlist.csv',M.letterboxdCSV(ix,films),'text/csv;charset=utf-8');
  };
  $('#backup').onclick = () => {
    const keys = watchIds().reverse().map(i=>filmKey(ix.data.films[i]));
    download('cahiers-watchlist.json',JSON.stringify({format:'cdr-watchlist',version:1,keys},null,2),'application/json');
  };
  for (const scope of ['directors','lists','all']) {
    $('#backup-'+scope).onclick = ()=>{
      const keys = scope==='all' ? watchIds().reverse().map(i=>filmKey(ix.data.films[i])) : [];
      const data = {format:'cdr-library', version:2, keys, directors:scope==='lists'?[]:favoriteRecords(),lists:scope==='directors'?[]:lists};
      download('cahiers-'+scope+'.json',JSON.stringify(data,null,2),'application/json');
    };
  }
  $('#restore').onclick = () => $('#backup-file').click();
  $('#backup-file').onchange = async e=>{
    const file = e.target.files[0], review = $('#import-review');
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 12000000) throw Error();
      const data = JSON.parse(await file.text());
      const library = data?.format==='cdr-library';
      if ((!library && data?.format!=='cdr-watchlist') ||
          (library && (!Array.isArray(data.directors) || !data.directors.every(d=>typeof d?.name==='string'))) || (data.version!==1 && !(library && data.version===2)) || !Array.isArray(data.keys) ||
          !data.keys.every(k=>typeof k==='string')) throw Error();
      const add = new Set();
      let duplicates = 0, unknown = 0;
      for (const k of data.keys) {
        const i = recordIds.get(k);
        if (i==null) { unknown++; continue; }
        const key = keyFor(ix.data.films[i]);
        if (saved.has(key) || add.has(key)) duplicates++;
        else add.add(key);
      }
      const people = new Set();
      if (library) for (const item of data.directors) {
        const i = identifyDirector(item);
        if (i==null) unknown++;
        else if (favorites.has(i) || people.has(i)) duplicates++;
        else people.add(i);
      }
      const imported=data.version===2?backupLists(data.lists):[];
      const count = add.size + people.size + imported.length;
      const summary = library ? tr(
        `可恢复 ${add.size} 部影片、${people.size} 位导演 · 重复 ${duplicates} · 未匹配 ${unknown}`,
        `Restore ${add.size} films and ${people.size} directors · ${duplicates} duplicates · ${unknown} unmatched`) : tr(`可恢复 ${add.size} 部 · 重复 ${duplicates} 部 · 未匹配 ${unknown} 部`,
        `${add.size} to restore · ${duplicates} duplicates · ${unknown} unmatched`);
      review.innerHTML = summary + (data.version===2?tr(' · 新片单 '+imported.length,' · New lists '+imported.length):'') + ` <button class="ghost" ${count?'':'disabled'}>${library ? tr('合并到收藏','Merge into library') : tr('合并到想看','Merge into watchlist')}</button>
        <button>${tr('取消','Cancel')}</button>`;
      review.firstElementChild.onclick = ()=>{
        if (imported.length && !storeLists([...imported,...lists])) return;
        if (people.size) changeFavorites(list=>people.forEach(i=>list.add(i)));
        if (add.size) changeWatchlist(list=>add.forEach(k=>list.add(k)));
        review.replaceChildren();
      };
      review.lastElementChild.onclick = ()=>review.replaceChildren();
    } catch { review.textContent = tr('无法读取，请选择本站导出的 JSON 备份。','Choose a valid JSON backup from this site.'); }
  };
  function filmMatches(f,q) {
    return !q || [f.zh,f.orig,f.en,...f.dn,...f.d.flatMap(i=>{
      const d = ix.data.directors[i];
      return [d.name,d.native,d.en,...(d.alt||[])];
    })].some(x=>x && M.norm(x).includes(q));
  }
  function field(name,label,items,cur='') {
    return `<select name="${name}" aria-label="${esc(label)}">${opt('',label,cur)}${items.map(([k,v])=>opt(String(k),v,cur)).join('')}</select>`;
  }
  function searchBox(label,value='') {
    return `<input type="search" name="query" placeholder="${esc(label)}" aria-label="${esc(label)}" value="${esc(value)}">`;
  }
  const watchFilter = {};
  const watchTools = $('#watch-tools');
  function makeWatchTools(ids) {
    const films = ids.map(i=>ix.data.films[i]);
    const facet = (key,group) => [...new Set(films.flatMap(f=>f[key]||[]))].map(k=>[k,filmNames[group]?.[k]?.[tr(0,1)]||k])
      .sort((a,b)=>String(a[1]).localeCompare(String(b[1]),L.lang==='zh'?'zh-Hans':'en'));
    const decades = [...new Set(films.filter(f=>f.year).map(f=>Math.floor(f.year/10)*10))].sort((a,b)=>b-a);
    const w = watchFilter;
    watchTools.innerHTML = searchBox(t('bfFText'),w.query) +
      field('genre',tr('全部类型','All genres'),facet('g','genres'),w.genre) +
      field('country',tr('制片国家/地区','Production country'),facet('c','countries'),w.country) +
      field('decade',tr('全部年代','All decades'),decades.map(y=>[y,t('bfEraF',y)]),w.decade) +
      field('runtime',tr('全部片长','All runtimes'),Object.entries(runtimeLabels()),w.runtime) +
      field('sort',tr('最近加入','Newest additions'),[['old',tr('最早加入','Oldest additions')],['yd',t('sortYearD')],['ya',t('sortYearA')],
        ['title',t('sortTitle')],['rt',tr('片长从短到长','Shortest first')],['pick',tr('手册推荐优先','Cahiers picks first')]],w.sort) +
      `<label><input type="checkbox" name="top" ${w.top?'checked':''}> ${tr('仅年度十佳','Top 10 only')}</label>`;
    for (const el of watchTools.querySelectorAll('select')) w[el.name] = el.value;
  }
  watchTools.oninput = ({target:el})=>{
    watchFilter[el.name] = el.type==='checkbox'?el.checked:el.value;
    watch(false);
  };
  $('[data-reset-watch]').onclick = ()=>{
    Object.keys(watchFilter).forEach(k=>delete watchFilter[k]);
    watch();
  };
  function watch(rebuild=true) {
    const ids = watchIds(), F = ix.data.films, w = watchFilter;
    const excluded = ids.filter(i=>F[i].x).length, newest = Math.max(...annualLists.keys());
    personalTabs();
    watchTools.hidden = !ids.length;
    $('[data-reset-watch]').hidden = !ids.length;
    $('[data-reset-watch]').classList.toggle('idle', !Object.values(w).some(Boolean));
    if (rebuild && ids.length) makeWatchTools(ids);
    const q = M.norm(w.query||'');
    const pool = ids.filter(i=>{
      const f = F[i];
      return (!w.genre || f.g?.some(k=>String(k)===w.genre)) && (!w.country || f.c?.includes(w.country)) &&
        (!w.decade || Math.floor(f.year/10)*10===+w.decade) && (!w.top || f.t) &&
        (!w.runtime || (f.rt && runtimeKey(f.rt)===w.runtime)) && filmMatches(f,q);
    });
    const score = f=>f.x?4:f.t?0:f.s5?1:f.s4?2:3;
    if (w.sort==='old') pool.reverse();
    if (w.sort==='title') pool.sort((a,b)=>movieName(F[a]).localeCompare(movieName(F[b]),L.lang==='zh'?'zh-Hans':'en'));
    if (w.sort==='rt') pool.sort((a,b)=>(F[a].rt||Infinity)-(F[b].rt||Infinity));
    if (w.sort==='pick') pool.sort((a,b)=>score(F[a])-score(F[b]) || F[b].year-F[a].year);
    if (['yd','ya'].includes(w.sort)) pool.sort((a,b)=>(F[a].year-F[b].year)*(w.sort==='yd'?-1:1));
    watchResults = pool;
    $('#random-watch').hidden = !pool.length;
    $('#backup').disabled = !ids.length;
    $('#export-csv').disabled = ids.length === excluded;
    $('#watch-grid').innerHTML = pool.map(filmRow).join('');
    const storage = memory ? tr('仅本次会话有效','Session only') : tr('保存在当前浏览器','Saved in this browser');
    $('#watch-note').textContent = ids.length ? (pool.length===ids.length ? t('bfCountF',ids.length) : pool.length+' / '+t('bfCountF',ids.length)) + ' · ' + storage :
      (matchMedia('(max-width: 759px)').matches ? tr('长按任意海报，或在影片页点「想看」，电影就会放在这里。','Hold any poster, or tap Watchlist on a film page, to keep it here.') : tr('按海报上的 ＋ 把想看的电影放在这里。','Use + on a poster to add a film.')) +
        (memory ? tr('列表仅本次会话有效。',' This list lasts only for this session.') : tr('列表只保存在当前浏览器。',' Your watchlist is saved only in this browser.'));
    if (excluded) $('#watch-note').textContent += tr(' · 导出不含仅入选编辑个人十佳的影片',' · Editors’ picks only are excluded from export');
    $('#watch-links').innerHTML = ids.length ? (pool.length ? '' : t('emptySearch')) :
      listLink('top10','latest',tr('去看看 '+newest+' 年度十佳 →','Explore the '+newest+' Top 10 →')) +
      listLink('bm','f',tr('浏览中好评电影 →','Browse films →'));
  }
  function detail(html) {
    $('#detail').append($('#copy-detail')); // park it before the body is replaced
    if ($('#detail').open) shell.leave(true);
    $('#detail').removeAttribute('aria-labelledby');
    $('#detail').classList.remove('film-view');
    $('#detail-body').innerHTML = html;
    $('#detail-body .copy-slot')?.replaceWith($('#copy-detail'));
    if (!$('#detail').open) {
      $('#detail').showModal();
      // Focus the sheet itself, so the close button doesn't open with a focus ring (it sat on top of 复制链接 on phones).
      $('#detail').tabIndex = -1;
      $('#detail').focus({ preventScroll: true });
    }
    $('#detail').scrollTop = 0;
    shell.enter();
  }
  function closeSheet() {
    if (!shell.leave(false)) dialog.close();
  }
  // Only these three local covers have a fixed crop. The archive's featured
  // order is independent of the visitor's cover preference.
  const artwork = new Map([
    ['wSc6tOp1yoAFbZqxG5XVGHcFvRN', '20 309 921.659 1169.798'],
    ['5y1mTTYPVvaPeKIVqy3DymE6osv', '0 937.5 1000 562.5'],
    ['x7A59t6ySylr1L7aubOQEA480vM', '0 0 1000 1221.0']
  ]);
  const featuredPosters = [
    'wSc6tOp1yoAFbZqxG5XVGHcFvRN',
    '9Wx0Wdn2EOqeCZU4SP6tlS3LOml',
    'mR8dSQZI8X6Z1NClJhFrtJp636z',
    '3l8fOAwiN3N5n3hHnZ51eog7Zu2',
    'x7A59t6ySylr1L7aubOQEA480vM',
    'kO4KjUkQOfWSBw06Bdl7m6AlEP7',
    '1mNJ4PFyECg2j09upmzcspZypFd',
    'slEjKfxK1arChYTJmaydk18ZfbC',
    'i124H6iQB4CawrgFW9aZaZs7OBO',
    '6v1zYh2FKOYVddY5pCQhd4PO9uX',
    '8BgGbbWiLNhPtkMkN0gGTnbtvBv',
    '5y1mTTYPVvaPeKIVqy3DymE6osv'
  ];
  const imageId = f => (f.img || '').split('/').pop().split('.')[0];
  const phoneScreen = matchMedia('(max-width: 759px)');   // three posters a row on a 3x screen need the larger size
  const posterURL = f => featuredPosters.includes(imageId(f)) ? 'assets/covers/' + imageId(f) + '.webp' :
    phoneScreen.matches ? f.img?.replace('/w185/', '/w342/') : f.img;
  const coverSelect = $('#cover-choice');
  const fixedCovers = new Map();
  let curated = [], selection = [];
  let cover = initialCoverChoice, shownCover, coverRequest = 0, coverDay, midnight;
  function setupCover() {
    const byImage = new Map(ix.data.films.map((f,i) => [imageId(f),i]));
    curated = featuredPosters.map(key => byImage.get(key)).filter(i => Number.isInteger(i) && selected(ix.data.films[i]));
    for (const key of artwork.keys()) {
      if (byImage.has(key)) fixedCovers.set(key, byImage.get(key));
    }
    if (!fixedCovers.has(cover)) cover = 'daily';
    $('#reshuffle').hidden = selectedFilms.filter(f => f.img).length <= 6;
    drawSelection();
  }
  function drawSelection() {
    const pool = ix.data.films.flatMap((f, i) => selected(f) && f.img ? [i] : []);
    const eligible = pool.length >= 12 ? pool.filter(i => !selection.includes(i)) : pool;
    selection = [];
    while (selection.length < 6 && eligible.length)
      selection.push(eligible.splice(Math.floor(Math.random() * eligible.length), 1)[0]);
  }
  function shelf() {
    if (!ix) return;
    $('#shelfGrid').innerHTML = selection
      .map(filmRow)
      .join('');
  }
  // ---- what the phone shell asks for ----
  // Go to a page as it was left: same filters, same number of rows, same scroll position.
  async function visit(href, pos) {
    if (dialog.open) closeSheet();
    pushPage(href);
    await restoreView(undefined, pos);
    if (pos) window.scrollTo({top:pos.y, behavior:'instant'});
  }
  function back() {
    if (current.record) history.back();
    else closeSheet();
  }
  // The film after this one in the list it was opened from.
  function stepFilm(open) {
    const list = sequences.get(current.id), fi = +$('.sheet-actions [data-save]')?.dataset.save;
    const next = list?.[list.indexOf(fi) + 1];
    if (next == null || !list.includes(fi) || !filmKey(ix.data.films[next])) return null;
    const f = ix.data.films[next];
    if (open) {
      // Like the arrow keys: stay on this entry, so going back returns to the list.
      const url = new URL(location.href);
      url.searchParams.set('film', filmKey(f));
      history.replaceState(current, '', url);
      remember('film', filmKey(f));
      shell.going = 'next';
      openRecord('film', next, true);
      shell.going = '';
    }
    return { fi:next, title:movieName(f), line:[shortCredits(directorCredits(f), undefined, creditName), f.year].filter(Boolean).join(' · '), src:f.img && posterURL(f) };
  }
  // Start loading a film's synopsis before its page opens.
  // On a phone every place opens at once: its list is fetched before anyone taps.
  async function prime() {
    if (navigator.connection?.saveData) return;
    for (const f of ['data/top10.json', 'data/stats.json', 'data/editors.json', 'data/festivals/index.json']) await cachedFile(f);
    const festivals = await cachedFile('data/festivals/index.json');
    if (festivals.length) for (const m of festivals) await cachedFile('data/festivals/' + m.file);
  }
  function warm(fi) {
    const f = ix.data.films[fi];
    if (f?.ov) overviewFile(f);
    cachedFile('data/names.json').then(n => { filmNames ||= n; });
  }
  // One module of the endless home page. kind: still, director, year or theme.
  let feedStills = [];
  const some = (list, n) => { const pool = [...list], out = []; while (out.length < n && pool.length) out.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]); return out; };
  async function feedItem(kind) {
    const F = ix.data.films, D = ix.data.directors;
    if (kind === 'still') {
      const {base, stills} = await cachedFile('data/stills.json');
      const focus = await cachedFile('assets/still-focus.json');
      if (!feedStills.length) feedStills = some(stills, stills.length);
      for (let row; (row = feedStills.pop());) {
        const fi = dbIndex.get(String(row[0]));
        if (fi == null || fi === shownCover?.fi) continue;
        const f = F[fi], best = (f.r || []).filter(annualRank).sort((a,b) => a.n - b.n)[0];
        return { fi, src:base + 'w780' + row[1], focus:focus[row[1]] ?? 50, title:movieName(f),
          line:[shortCredits(directorCredits(f), undefined, creditName), f.year].filter(Boolean).join(' · '),
          why:best ? rankParts(best).join('') : f.s5 ? t('tagS5') : f.s4 ? t('tagS4') : '' };
      }
      return null;
    }
    if (kind === 'director') {
      const [i] = some(D.flatMap((d,i) => (d.img || d.ti) && d.n >= 5 ? [i] : []), 1);
      const ids = ix.filmsOf[i].filter(fi => selected(F[fi]) && F[fi].img);
      return { i, face:avatar(D[i], false, 200), title:L.dname(D[i])[0], line:tr('手册入选 ' + D[i].n + ' 部', D[i].n + ' films'), html:some(ids, 8).sort((a,b) => F[b].year - F[a].year).map(directorTile).join('') };
    }
    if (kind === 'year') return shelfTop('any');
    const names = filmNames || {}, [seedFilm] = some(selectedFilms.filter(f => f.img && f.year && f.g?.length && f.c?.length), 1);
    const from = Math.floor(seedFilm.year/10)*10, country = seedFilm.c[0], genre = seedFilm.g[0];
    const near = (test) => F.flatMap((f,i) => selected(f) && f.img && f.year >= from && f.year < from+10 && test(f) ? [i] : []);
    const land = near(f => f.c?.[0] === country);
    const byLand = land.length >= 6, ids = byLand ? land : near(f => f.g?.includes(genre));
    if (ids.length < 6) return null;
    const what = byLand ? names.countries?.[country] : names.genres?.[genre];
    return { href:'?bm=f&' + (byLand ? 'production=' + encodeURIComponent(country) : 'genre=' + genre) + '&be=' + from + '&lang=' + L.lang,
      title:tr(from + ' 年代' + ' · ' + (what?.[0] || ''), (what?.[1] || '') + ', ' + from + 's'), line:t('bfCountF', ids.length), html:some(ids, 6).map(filmRow).join('') };
  }
  // The phone home page (mobile.js) shows the newest annual list as a shelf.
  async function shelfTop(want) {
    const lists = await cachedFile('data/top10.json');
    const years = Object.keys(lists).filter(y => !y.endsWith('s')).sort();
    const year = want === 'any' ? some(years.slice(0, -1), 1)[0] : lists[want] ? want : years.at(-1);
    const rows = lists[year].filter(x => x.n <= 10 && !x.pt).map(x => [x, dbIndex.get(String(x.db))]).filter(([,fi]) => fi != null);
    return { year, films: rows.map(([x,fi]) => {
      const f = ix.data.films[fi];
      return { rank: String(x.n), film: fi, src: f.img && posterURL(f), title: movieName(f),
        note: [shortCredits(directorCredits(f), undefined, creditName), f.year, x.tie && tr('并列', 'tie')], pin: saveButton(fi) };
    }) };
  }
  function translateCover() {
    coverSelect.replaceChildren(new Option(t('dailyStill'),'daily'));
    for (const [id, fi] of fixedCovers) coverSelect.add(new Option(movieName(ix.data.films[fi]), id));
    coverSelect.value = cover;
    $('#feature').setAttribute('aria-label',t('coverLabel'));
    if (shownCover) captionCover();
  }
  function captionCover() {
    const {fi, fixed, random, date} = shownCover;
    const f = ix.data.films[fi];
    const title = movieName(f);
    const directors = shortCredits(directorCredits(f), tr('、', ', '), creditName);
    // 两层：片名在上（大、粗），导演 · 年份在下（小、淡），长名字截断不挤成一团
    const line = (cls, text) => { const span = document.createElement('span'); span.className = cls; span.textContent = text; return span; };
    $('#featureTitle').replaceChildren(line('ft-title', title),
      line('ft-meta', [directors, f.year].filter(Boolean).join(' · ')));
    $('#seq').textContent = fixed
      ? '0' + ([...fixedCovers.keys()].indexOf(fixed)+1) + ' / 0' + fixedCovers.size
      : random ? t('randomStill') : new Date(date).toLocaleDateString(L.lang, {month:'short',day:'numeric',timeZone:'UTC'});
    $('#today-still').hidden = !random;
    $('#gallery').dataset.film = fi;
    $('#gallery').setAttribute('aria-label', t('viewStill') + title);
    $('#caption').dataset.film = fi;
    $('#caption').hidden = false;
  }
  // Count days since 1970-01-01 from local calendar components, not elapsed local
  // hours: a day can have 23 or 25 hours across a daylight saving change.
  function localDay(now) {
    const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
    const date = Date.UTC(y,m,d);
    return {
      index: date / 86400000,
      date,
      next: new Date(y,m,d+1)
    };
  }
  function loadCoverImage(url) {
    return new Promise(resolve => {
      const img = new Image();
      img.alt = '';
      img.fetchPriority = 'high';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  }
  // A still's focal point is a percentage of the source width. CSS
  // object-position instead uses the width cropped away by object-fit.
  function positionStill() {
    const img = $('#gallery > img');
    if (!img || !img.clientHeight || !img.naturalWidth) return;
    const visible = img.clientWidth * img.naturalHeight / (img.clientHeight * img.naturalWidth);
    const x = visible < 1 ? (Number(img.dataset.focus) - 50 * visible) / (1 - visible) : 50;
    img.style.objectPosition = Math.max(0, Math.min(100,x)) + '% 50%';
  }
  new ResizeObserver(positionStill).observe($('#gallery'));
  function displayCover(node, info) {
    shownCover = info;
    $('#gallery').replaceChildren(node);
    positionStill();
    $('#gallery').disabled = false;
    $('#feature').removeAttribute('aria-busy');
    captionCover();
  }
  async function renderCover(random = false) {
    if (!ix || !document.body.classList.contains('cover')) return;
    const day = localDay(new Date());
    const daily = cover === 'daily';
    const request = ++coverRequest;
    clearTimeout(midnight);
    if (daily) {
      midnight = setTimeout(() => renderCover(), Math.max(1, day.next - Date.now() + 50));
    }
    $('#random-still').hidden = !daily;
    if (!random) $('#today-still').hidden = true; // keep 回到今日 steady while shuffling
    $('#feature').setAttribute('aria-busy','true');
    if (!random) {
      shownCover = null;
      $('#caption').hidden = true;
      $('#gallery').disabled = true;
      $('#gallery').replaceChildren();
    }
    if (daily) {
      coverDay = day.date;
      const [{base,stills}, focus] = await Promise.all([
        cachedFile('data/stills.json'), cachedFile('assets/still-focus.json')
      ]);
      if (request !== coverRequest) return;
      if (stills?.length) {
        const count = stills.length;
        const previous = shownCover?.index ?? day.index % count;
        const start = random && count > 1
          ? (previous + 1 + Math.floor(Math.random()*(count-1))) % count
          : day.index % count;
        const size = matchMedia('(min-width:1600px)').matches ? 'original'
          : matchMedia('(max-width:759px)').matches ? 'w780' : 'w1280';
        // Limit retries when the image service is offline. Local artwork is
        // the final fallback and never overwrites the stored preference.
        let attempts = 0;
        for (let step = 0; step < count && attempts < 5; step++) {
          const index = (start + step) % count;
          if (random && count > 1 && index === previous) continue;
          const [db,path] = stills[index];
          const fi = dbIndex.get(String(db));
          if (fi == null || !path) continue;
          attempts++;
          const img = await loadCoverImage(base + size + path);
          if (request !== coverRequest) return;
          if (img) {
            img.dataset.focus = focus[path] ?? 50;
            displayCover(img,{fi,index,date:day.date,random});
            return;
          }
        }
      }
    }
    const choices = [...fixedCovers.keys()].filter(id => id !== cover);
    if (!daily) choices.unshift(cover);
    for (const fixed of choices) {
      const fi = fixedCovers.get(fixed);
      const url = posterURL(ix.data.films[fi]);
      const img = await loadCoverImage(url);
      if (request !== coverRequest) return;
      if (!img) continue;
      const frame = document.createElement('span');
      frame.className = 'frame current';
      frame.innerHTML = `<svg width="100%" height="100%" viewBox="${artwork.get(fixed)}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><image href="${esc(url)}" width="1000" height="1500" preserveAspectRatio="none"/></svg>`;
      displayCover(frame,{fi,fixed});
      return;
    }
    $('#feature').removeAttribute('aria-busy');
  }
  coverSelect.onchange = () => {
    cover = coverSelect.value;
    try { localStorage.setItem('cover', cover); } catch {}
    renderCover();
  };
  $('#random-still').onclick = () => renderCover(true);
  $('#today-still').onclick = () => renderCover();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && cover === 'daily' && localDay(new Date()).date !== coverDay) renderCover();
  });
  $('#shelfAbout').onclick = () => $('.tab[data-tab="about"]').click();
  $('#reshuffle').onclick = () => {
    drawSelection();
    shelf();
  };
  function refreshIssue() {
    $('#q').placeholder = tr('搜片名或导演名', 'Film title or director');
    $('#go').setAttribute('aria-label', tr('查询', 'Search'));
    if (ix) translateCover();
    shelf();
  }
  $('#q').addEventListener('focus', () => $('#tab-search').classList.add('typing'));
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.query,.row,.sugg')) $('#tab-search').classList.remove('typing');
  });

  function head() {
    document.querySelectorAll('[data-en]').forEach((e) => (e.textContent = tr(e.dataset.zh, e.dataset.en)));

    if (ix) {
      $('#nd').textContent = ix.data.directors.length.toLocaleString('en-US');
      $('#nf').textContent = selectedFilms.length.toLocaleString('en-US');
      refreshPins();
      watch();
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || !ix) return;
    const d = b.dataset;
    if ('collect' in d) { collectFrom(b); return; }
    if ('star' in d) {
      const i = +d.star, remove = favorites.has(i);
      changeFavorites(list=>{
        if (!remove) return list.add(i);
        const order = [...list];
        if (!list.delete(i)) return;
        notice(tr('已取消收藏导演','Director removed'),()=>changeFavorites(now=>{
          const merged = [...order.filter(j=>j===i || now.has(j)),...now];
          now.clear();
          merged.forEach(j=>now.add(j));
        }));
      });
      return;
    }
    if ('save' in d) {
      const key = keyFor(ix.data.films[+d.save]);
      const remove = b.getAttribute('aria-pressed') === 'true';
      changeWatchlist(list => remove ? removeSaved(list,key) : list.add(key));
      return;
    }
    if ('peopleToggle' in d) { togglePeople(b); return; }
    if ('film' in d) {
      const order = sequenceFor(b);
      openRecord('film', +d.film);
      if (order.length>1) sequences.set(current.id,order);
    }
    if ('director' in d) openRecord('director', +d.director);
    if ('jump' in d) {
      navigateIndex(listURL('bm', d.jump));
    }
    if ('home' in d) {
      $('.tab[data-tab="search"]').click();
      setURL({ q: null });
    }

    if ('reset' in d) {
      document.querySelector('[data-jump="' + bState.mode + '"]').click();
    }
  });
  // One history entry per page or sheet. Keep positions out of shared URLs.
  const dialog = $('#detail');
  history.scrollRestoration = 'manual';
  const positions = new Map();
  const entryId = () => crypto.getRandomValues(new Uint32Array(2)).join('-');
  let current = history.state?.id ? history.state : {id: entryId()};
  history.replaceState(current, '', location.href);
  // Keep the original list order while paging, even after removing a saved film.
  const sequences = new Map();
  function sequenceFor(button) {
    const list = button.closest('#bf-list,#watch-grid,.m-track,.m-grid,.film-wall,.grid,.more-films,.ranked,.comparison-grid,.fav-previews,.collection-films,#results,#viewed,.programme,.votes');
    if (!list) return [];
    if (list.id==='bf-list') return matches.slice();
    return [...new Set([...list.querySelectorAll('[data-film]')]
      .filter(el=>!el.closest('[hidden],details:not([open]):not([data-inside])'))
      .map(el=>+el.dataset.film))];
  }
  const help = $('#keys-help');
  function showKeys() {
    const rows = [
      ['/',tr('聚焦搜索框','Focus search')],['Esc',tr('关闭弹窗','Close dialog')],
      ['← →',tr('同一列表中的上部 / 下部影片','Previous / next film in the list')],
      ['W',tr('影片详情 · 加入或移出想看','Film · toggle watchlist')],
      ['F',tr('导演详情 · 收藏或取消收藏','Director · toggle favorite')],
      ['?',tr('快捷键说明','Keyboard shortcuts')]
    ];
    help.innerHTML = `<button aria-label="${tr('关闭','Close')}">×</button><h2 id="keys-title">${tr('键盘快捷键','Keyboard shortcuts')}</h2>
      ${rows.map(([k,label])=>`<div class="pair-count"><kbd>${k}</kbd>${label}</div>`).join('')}`;
    help.querySelector('button').onclick = ()=>help.close();
    help.showModal();
  }
  document.addEventListener('keydown',e=>{
    if (!ix || e.defaultPrevented || e.isComposing || e.keyCode===229 || e.ctrlKey || e.metaKey || e.altKey ||
        e.target.isContentEditable || e.target.closest('input,textarea,select,[role=textbox]') || viewer.open || help.open || picker.open ||
        (!dialog.open && !$('#batchBox').hidden && $('#tab-search.active'))) return;
    const k = e.key.toLowerCase();
    if (k==='?') { e.preventDefault(); showKeys(); return; }
    if (k==='/' && !dialog.open) {
      e.preventDefault();
      if (!$('#tab-search.active')) $('.tab[data-tab="search"]').click();
      $('#q').focus();
      return;
    }
    if (!dialog.open || e.repeat) return;
    if (k==='w') $('.sheet-actions [data-save]')?.click();
    if (k==='f') $('.sheet-actions [data-star]')?.click();
    if (k!=='arrowleft' && k!=='arrowright') return;
    const list = sequences.get(current.id);
    const pin = $('.sheet-actions [data-save]');
    if (!list || !pin) return;
    const at = list.indexOf(+pin.dataset.save);
    const next = list[at + (k==='arrowleft' ? -1 : 1)];
    if (at<0 || next==null || !filmKey(ix.data.films[next])) return;
    e.preventDefault();
    const url = new URL(location.href);
    url.searchParams.set('film',filmKey(ix.data.films[next]));
    history.replaceState(current,'',url);
    remember('film',filmKey(ix.data.films[next]));
    openRecord('film',next,true);
  });


  function snapshot() {
    const pos = {
      y: scrollY, shown: bState.shown, sheet: dialog.scrollTop,
      walls: [...dialog.querySelectorAll('.film-wall')].map(el => el.scrollLeft),
      category: $('#director-filter [aria-pressed=true]')?.dataset.category,
      expanded: $('#filters').classList.contains('expanded'),
      extra: $('#filters').classList.contains('show-extra'),
      guide: !!$('.list-guide[open]')
    };
    positions.set(current.id, pos);
    if (positions.size > 150) {
      const oldest = positions.keys().next().value;
      sequences.delete(oldest);
      positions.delete(oldest);
    }
    return pos;
  }
  function pushPage(href, record = false) {
    const pos = snapshot();
    history.replaceState({...current, pos}, '', location.href);
    const next = {id: entryId()};
    if (record) {
      next.record = (current.record || 0) + 1;
      next.base = current.base || current.id;
      // Reloading a sheet also needs the page size and filters beneath it.
      next.pos = {...pos, sheet:0, walls:[], category:'all'};
      next.cover = current.cover ?? document.body.classList.contains('cover');
    }
    history.pushState(next, '', href);
    current = next;
  }
  function restorePosition(pos) {
    if (!pos) return;
    if (pos.guide && $('.list-guide')) $('.list-guide').open = true;
    window.scrollTo({top:pos.y, behavior:'instant'});
    dialog.scrollTop = pos.sheet;
    dialog.querySelectorAll('.film-wall').forEach((wall,i) => {
      wall.scrollLeft = pos.walls[i] || 0;
    });
  }
  let festivalTitle = '';
  function updateTitle() {
    if (dialog.open) return;
    const tab = $('.panel.active')?.id;
    const params = new URLSearchParams(location.search);
    const labels = {
      'tab-stats': t('tabStats'), 'tab-about': t('tabAbout'),
      'tab-watch': t('library'), 'tab-fest': festivalTitle || t('tabFest'),
      'tab-browse': t(bState.mode === 'f' ? 'bmFilm' : 'bmDir'),
      'tab-search': batch ? tr('批量查询', 'Batch search') : params.get('q') && tr('「' + params.get('q') + '」的查询结果', '“' + params.get('q') + '” · Search')
    };
    const page = tab === 'tab-lists' ? (params.get('top10') ? listName(params.get('top10')) :
      [params.get('editor'), t('editorsPicks')].filter(Boolean).join(' · ')) : labels[tab];
    document.title = [page, t('title')].filter(Boolean).join(' · ');
  }
  dialog.addEventListener('close', () => {
    updateTitle();
    if (!dialog.open && dialog.contains($('#notice'))) document.body.append($('#notice'));
  });
  // A few films have no Douban ID. Use their existing Allociné link for
  // a stable share key, independent of the array order or display language.
  function filmKey(f) {
    if (f.db) return String(f.db);
    const id = f.link?.match(/allocine\.fr\/film\/fichefilm_gen_cfilm=(\d+)\.html/)?.[1];
    return id ? 'ac-' + id : null;
  }
  const sources = {'allocine.fr':'Allociné', 'themoviedb.org':'TMDB', 'wikipedia.org':'Wikipedia', 'vimeo.com':'Vimeo', 'lundi.am':'lundimatin',
    'unifrance.org':'Unifrance', 'cinemadureel.org':'Cinéma du réel', 'rockstargames.com':'Rockstar Games'};
  const sourceName = f => Object.entries(sources).find(([host]) => f.link?.split('/')[2]?.endsWith(host))?.[1] || tr('豆瓣', 'Douban');
  function openRecord(kind, index, fromHistory = false) {
    const film = kind === 'film';
    const key = film ? filmKey(ix.data.films[index]) : ix.data.directors[index].name;
    if (key && !fromHistory) {
      const url = new URL(location.href);
      url.searchParams.delete('film');
      url.searchParams.delete('director');
      url.searchParams.set(kind, key);
      if (L.lang === 'en') url.searchParams.set('lang', 'en');
      pushPage(url, true);
      remember(kind,key);
    }
    $('#copy-detail').hidden = !key;
    copyIdle();
    document.title = (film ? movieName(ix.data.films[index]) : L.dname(ix.data.directors[index])[0]) + ' · ' + t('title');
    if (film) return openFilm(index);
    openDirector(index, fromHistory ? (positions.get(current.id) || current.pos)?.category : 'all');
  }
  function readRecord() {
    const u = new URLSearchParams(location.search);
    if (u.get('film')) {
      const want = ix.data.moved?.[u.get('film')] || u.get('film');   // films merged into another entry keep their old links
      const i = ix.data.films.findIndex(f => filmKey(f) === want);
      if (i >= 0) return ['film', i];
    }
    if (u.get('director')) {
      const who = u.get('director'), i = directorIds.get(who) ?? qids.get(who) ?? ix.byName.get(M.norm(who))?.[0];
      if (i != null) return ['director', i];
    }
  }
  function closeRecord() {
    if (!dialog.open) return;
    if (current.record) history.go(-current.record);
    else closeSheet();
  }
  // Turning a phone swaps its layout: draw what is on screen again for the new one.
  shell.redraw = async () => {
    if (!ix) return;
    if ($('#tab-lists.active')) renderLists();
    if ($('#tab-browse.active')) browse();
    if ($('#tab-watch.active')) watch();
    const record = dialog.open && readRecord();
    if (!record) return;
    shell.going = 'still';
    await openRecord(...record, true);
    shell.going = '';
  };
  window.addEventListener('popstate', async e => {
    if (!ix) return;
    snapshot();
    shell.going = e.hasUAVisualTransition ? 'still' : 'history';   // still: the browser already moved the page itself
    const oldBase = current.base || current.id;
    current = history.state || {id:entryId()};
    const entry = current;
    const pos = positions.get(entry.id) || entry.pos;
    const record = readRecord();
    if (oldBase !== (entry.base || entry.id)) {
      if (dialog.open) closeSheet();
      await restoreView(record, pos);
      if (entry !== current) return;
    }
    if (record) await openRecord(...record, true);
    else if (dialog.open) closeSheet();
    if (entry === current) restorePosition(pos);
    shell.going = '';
  });
  dialog.oncancel = e => {
    e.preventDefault();
    closeRecord();
  };
  $('#close').onclick = closeRecord;
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeRecord();
  };
  const linkIcon = '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.07 0l3-3a5 5 0 0 0-7.07-7.07l-1.5 1.5"/><path d="M14 11a5 5 0 0 0-7.07 0l-3 3a5 5 0 0 0 7.07 7.07l1.5-1.5"/></svg>';
  function copyIdle() {
    const b = $('#copy-detail');
    b.innerHTML = linkIcon;
    b.classList.remove('done');
    b.title = tr('复制链接', 'Copy link');
    b.setAttribute('aria-label', b.title);
  }
  $('#copy-detail').onclick = async e => {
    const button = e.currentTarget;
    const url = location.href;
    try {
      await navigator.clipboard.writeText(url);
      if (url === location.href) {
        button.textContent = '✓';
        button.classList.add('done');
        button.title = t('copied');
        button.setAttribute('aria-label', t('copied'));
        clearTimeout(button.timer);
        button.timer = setTimeout(copyIdle, 1600);
      }
    } catch {
      prompt(tr('复制链接', 'Copy link'), url);
    }
  };

  function directorTile(fi) {
    const f = ix.data.films[fi], title = movieName(f);
    const ranks = (f.r || []).map(({y, n, tie}) => {
      const year = /s$/.test(y) ? tr(String(y).slice(0,-1) + ' 年代', y)
        : n > 10 ? y + tr(' 扩展', ' Ext.') : y;
      return '<span>' + esc(year + ' · ' + (tie ? tr('并列', 'Joint ') : '') + '#' + n) + '</span>';
    });
    if (!ranks.length && f.t) ranks.push('<span>' + t('tagTop10') + '</span>');
    return `<article class="tile"><button class="movie" data-film="${fi}">
      <span class="art"><i aria-hidden="true">${esc(title)}</i>${poster(f)}
      ${ranks.length ? '<span class="rank-label">' + ranks.join('') + '</span>' : ''}</span>
      <strong>${esc(title)}</strong>${pickBadge(f)}${f.year ? '<small>' + esc(f.year) + '</small>' : ''}
      </button>${saveButton(fi)}${listIcon(fi)}</article>`;
  }
  function directorFilter(key, value, label) {
    const params = new URLSearchParams({bm:'d', [key]:value, lang:L.lang});
    return `<a href="?${esc(params.toString())}">${label}</a>`;
  }
  function openDirector(i, category = 'all') {
    const d = ix.data.directors[i], [name] = L.dname(d);
    const native = L.lang === 'zh' ? d.native || d.en : '';
    const place = [d.country && directorFilter('bn',d.country,esc(L.country(d.country))),
      d.continent && directorFilter('bc',d.continent,esc(L.continent(d.continent)))].filter(Boolean).join(' · ');
    const stat = (key,label) => `<button data-category="${key}">${label}</button>`;
    const stats = [d.n && t('films', d.n), d.top10 && stat('t',t('top10', d.top10)),
      d.s5 && stat('s5',t('s5', d.s5)), d.s4 && stat('s4',t('s4', d.s4))].filter(Boolean);
    const films = ix.data.films;
    const ordered = [...ix.filmsOf[i]].sort((a,b) => (films[b].year || 0) - (films[a].year || 0));
    const ids = ordered.filter(fi => selected(films[fi]));
    const picks = ordered.filter(fi => films[fi].x);
    const groups = [['all',tr('全部作品','All films')],['t',t('tagTop10')],['s5',t('tagS5')],['s4',t('tagS4')]]
      .filter(([key]) => key === 'all' || ids.some(j => films[j][key]));
    const decades = new Map();
    for (const j of ids) {
      if (!films[j].year) continue;
      const y = Math.floor(films[j].year/10)*10;
      if (!decades.has(y)) decades.set(y,[]);
      decades.get(y).push(j);
    }
    const peak = Math.max(1,...[...decades.values()].map(group=>group.length));
    const timeline = ids.length >= 5 && decades.size > 1 ? `<details class="career" ${String(category).startsWith('era-')?'open':''}>
      <summary>${tr('手册收录轨迹','Selections by decade')}</summary>
      <p>${tr('按影片出品年份统计。每条色带的总长度表示该年代收录的中好评影片数，不代表导演的全部作品。',
        'Each bar counts films in this index’s main selection by release decade. It excludes the rest of the director’s filmography.')}</p>
      <div class="career-key">
        <span>${tr('年度十佳','Annual Top 10')}</span>
        <span>${tr('其余中好评影片','Other selected films')}</span>
        <button class="reset-era" data-category="all">${tr('全部年代 ↺','All decades ↺')}</button>
      </div>
      ${[...decades].reverse().map(([y,group])=>{
        const n = group.filter(j=>films[j].r?.some(annualRank)).length;
        const label = group.map(j=>movieName(films[j])).join(' · ');
        return `<button data-category="era-${y}" title="${esc(label)}">${y}s
          <span><i style="width:${group.length/peak*100}%"><b style="width:${n/group.length*100}%"></b></i></span>
          <small>${tr('共 '+group.length+' 部 · 十佳 '+n+' 部',group.length+' total · '+n+' in Top 10')}</small></button>`;
      }).join('')}</details>` : '';
    const wall = key => (key.startsWith('era-') ? decades.get(+key.slice(4)) || [] :
      ids.filter(j => key === 'all' || films[j][key])).map(directorTile).join('');
    detail(`<article class="film-sheet director-sheet">
      <div class="crumb">${esc(t('title'))} · ${t('bmDir')} &gt; ${esc(name)}</div>
      <div class="portrait">${avatar(d, true, 400)}
        <div><div class="title-line"><h2 id="director-name">${esc(name)}</h2><span class="sheet-actions"><span class="copy-slot"></span>${star(i)}</span></div>
        ${native && native !== name ? '<div class="original">' + esc(native) + '</div>' : ''}
        <div class="bio">${d.tier ? directorFilter('bt',d.tier,badge(d)) : ''}${place ? '<span>' + place + '</span>' : ''}
        ${d.span ? '<span>' + esc(d.span) + '</span>' : ''}</div></div>
        ${stats.length ? '<div class="director-stats">' + stats.map(x => '<span>' + x + '</span>').join('') + '</div>' : ''}
      </div>
      ${ids.length ? `<section><h3>${t('bmFilm')}</h3>
        ${timeline}
        ${groups.length > 1 || timeline ? `<div id="director-filter">${groups.map(([key,label])=>stat(key,label)).join('')}</div>` : ''}
        ${batchAction('director',tr('当前作品批量操作','Batch actions'))}
        <div id="selected-wall" class="film-wall">${wall(category)}</div></section>` : ''}
      ${picks.length ? `<section><h3>${tr('编辑个人十佳里的其他作品','Other films in editors’ Top 10 lists')}</h3>
        <div class="film-wall">${picks.map(directorTile).join('')}</div></section>` : ''}
      <div class="topic-links">${topicLink('pair',tr('与另一位导演对比','Compare directors'),{left:d.name})}</div>
      <details class="profile20" id="network20"><summary>${tr('编辑与导演','Editors and director')}</summary><div>${t('loading')}</div></details>
      ${shareTools(name,tr('中好评影片 '+d.n+' 部 · 年度十佳 '+d.top10+' 次',d.n+(d.n===1?' film':' films')+' · Annual Top 10 ×'+d.top10),d.q||d.name)}
      <div class="film-links">${credit()}</div>
    </article>`);
    dialog.classList.add('film-view');
    dialog.setAttribute('aria-labelledby', 'director-name');
    $('#network20').ontoggle=e=>directorNetwork(e.currentTarget,i);
    const sheet = $('.director-sheet');
    const mark = key => sheet.querySelectorAll('[data-category]').forEach(el =>
      el.setAttribute('aria-pressed', String(el.dataset.category === key)));
    mark(category);
    sheet.onclick = e => {
      const action = e.target.closest('[data-category]');
      if (!action || !$('#selected-wall')) return;
      const key = action.closest('.career') && action.getAttribute('aria-pressed')==='true' ?
        'all' : action.dataset.category;
      mark(key);
      $('#selected-wall').innerHTML = wall(key);
      $('#selected-wall').scrollLeft = 0;
      if (!action.closest('#director-filter,.career')) $('#selected-wall').scrollIntoView({block:'nearest'});
    };
    $('#detail').focus({ preventScroll: true });
  }
  // Festival director cards: folded to the first 4; animate height between folded and full.
  function foldedHeight(grid) {
    const cards = grid.children, last = cards[Math.min(3, cards.length - 1)];
    return last.offsetTop + last.offsetHeight; // 4 cards: one row on desktop, two rows on phones
  }
  function setFold(wrap) {
    if (wrap.classList.contains('folded')) wrap.style.height = foldedHeight(wrap.firstElementChild) + 'px';
  }
  function togglePeople(btn) {
    const wrap = btn.previousElementSibling, grid = wrap.firstElementChild;
    const open = wrap.classList.contains('folded');
    const n = grid.children.length;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) wrap.style.transition = 'none';
    wrap.style.height = wrap.offsetHeight + 'px';
    wrap.offsetHeight; // commit start height
    wrap.classList.toggle('folded', !open);
    wrap.classList.toggle('opening', open);
    wrap.style.height = (open ? grid.scrollHeight : foldedHeight(grid)) + 'px';
    btn.setAttribute('aria-expanded', open);
    btn.textContent = open ? tr('收起', 'Show less') : tr('展开全部 ' + n + ' 位', 'Show all ' + n);
    wrap.addEventListener('transitionend', function done(e) {
      if (e.target !== wrap) return;
      wrap.removeEventListener('transitionend', done);
      wrap.classList.remove('opening');
      if (!wrap.classList.contains('folded')) wrap.style.height = 'auto';
    });
    if (!open) wrap.closest('.fest-people-wrap').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  addEventListener('resize', () => document.querySelectorAll('.fest-people-wrap.folded').forEach(setFold));
  function festMetrics(fest, hit) {
    const names = [...new Set(hit.flatMap((f) => f.d))];
    return (
      '<div class="metrics">' +
      [
        [fest.films.length, tr('片单影片', 'Programme films')],
        [names.length, tr('中好评导演（去重）', 'Distinct directors')],
        [hit.length, tr('中好评导演执导的影片', 'Films by these directors')],
      ]
        .map(([num, label]) => '<div><strong>' + num + '</strong>' + label + '</div>')
        .join('') +
      '</div><div class="fest-people-wrap' + (names.length > 4 ? ' folded' : '') + '"><div class="fest-people">' +
      names.map((i, n) => {
        const d = ix.data.directors[i], mine = hit.filter((f) => f.d.includes(i));
        const what = mine.length > 1 ? tr(mine.length + ' 部', mine.length + ' films') : tr(mine[0].zh || mine[0].title, mine[0].title);
        const secs = [...new Set(mine.map((f) => f.section).filter(Boolean))].join(' / ');
        return '<button class="fest-person" style="--n:' + Math.max(0, n - 4) + '" data-director="' + i + '">' + avatar(d, false, 112) +
          '<span><b>' + esc(L.dname(d)[0]) + '</b><small>' + esc([what, secs].filter(Boolean).join(' · ')) + '</small></span></button>';
      }).join('') +
      '</div></div>' + (names.length > 4 ? '<button class="fest-more" data-people-toggle aria-expanded="false">' +
        tr('展开全部 ' + names.length + ' 位', 'Show all ' + names.length) + '</button>' : '')
    );
  }

  const systemDark = matchMedia('(prefers-color-scheme: dark)');
  function themeButton() {
    const dark = document.documentElement.dataset.theme === 'dark';
    const label = dark ? tr('切换到浅色模式', 'Use light mode') : tr('切换到深色模式', 'Use dark mode');
    $('#theme').title = label;
    $('#theme').setAttribute('aria-label', label);
    $('#theme').textContent = dark ? '☀' : '☾';
  }
  let manual = !!document.documentElement.dataset.theme;
  function followSystem() {
    if (!manual) document.documentElement.dataset.theme = systemDark.matches ? 'dark' : 'light';
    themeButton();
  }
  systemDark.addEventListener('change', followSystem);
  followSystem();
  $('#theme').onclick = () => {
    manual = true;
    const root = document.documentElement;
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('theme', root.dataset.theme); } catch {}
    themeButton();
  };
  function applyStatic() {
    themeButton();
    $('meta[name=description]').content=tr('检索《电影手册》中好评影片、导演、历年十佳、编辑个人榜单和电影节片目。','Explore films and directors championed by Cahiers du cinéma, annual Top 10 lists, individual critics’ picks and festival programmes.');
    document.documentElement.lang = L.lang === 'en' ? 'en' : 'zh-CN';
    updateTitle();
    document.querySelectorAll('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
    $('#q').placeholder = t('placeholder');
    $('#lang').textContent = t('toggle');
    $('#share').textContent = t('share');
    $('#bf-text').placeholder = t(bState.mode === 'f' ? 'bfFText' : 'bfText');
    head();
    refreshIssue();
    if (ix) browseControls();
    bt.placeholder = tr(
      '花样年华 2000\n王家卫',
      'In the Mood for Love 2000\nWong Kar-wai'
    );
    if (batch) {
      stopJob();
      paintBatch();
    } else tally();
    if (ix) {
      $('#status').textContent = matchMedia('(hover: none) and (pointer: coarse)').matches ? '' : t('hint');
      $('#foot').innerHTML = esc(t('foot', ix.data.version, ix.data.directors.length, selectedFilms.length)) + ' · ' + credit() +
        ' <span class="keyboard-help"> · <button class="inline-link" id="keys-open">'+tr('快捷键','Keyboard shortcuts')+' (?)</button></span>';
      $('#keys-open').onclick = showKeys;
      if ($('#tab-about').classList.contains('active')) about();
    }
  }
  $('#lang').onclick = () => {
    L.set(L.lang === 'en' ? 'zh' : 'en');
    setURL({ lang: L.lang });
    applyStatic();
    if (lastRun && $('#tab-search').classList.contains('active')) run();
    if (ix && $('#tab-browse').classList.contains('active')) browse();
    if (ix && $('#tab-lists').classList.contains('active')) renderLists();
    if (ix && $('#tab-fest.active')) loadFestivals();
    if (ix && $('#tab-stats.active')) renderStatistics();
  };

  function setURL(o) {
    if (current.record) return;
    const u = new URLSearchParams(location.search);
    if ('tab' in o || o.q) {
      for (const k of ['top10', 'editor', 'editors', 'find', 'festival', 'fq', 'section', 'scope', 'eq', 'compare', 'votes', 'year', 'topic', 'key', 'left', 'right', 'dec', 'layout', 'historyFilter']) u.delete(k);
    }
    if ('q' in o && !o.batch) u.delete('batch');
    if (o.q || ('tab' in o && o.tab !== 'browse'))
      for (const k of ['bm', 'bg', 'bt', 'bc', 'bn', 'be', 'by', 'bs', 'bq', ...filmKeys, 'seed','from','to']) u.delete(k);

    for (const [k, v] of Object.entries(o)) {
      if (v) u.set(k, v);
      else u.delete(k);
    }
    const qs = u.toString();
    try {
      history.replaceState(current, '', location.pathname + (qs ? '?' + qs : ''));
    } catch {}
  }
  function showTab(name, query = false) {
    stopJob();
    if (name === 'search') mode(false, false, query);
    if (!['search', 'browse', 'watch', 'fest', 'stats', 'about', 'lists'].includes(name)) name = 'search';
    document.body.classList.toggle('cover', name === 'search' && !query);
    if (name === 'search') {
      if (ix) refreshPins();
      lastRun = false;
      $('#results').innerHTML = '';
      $('#share').hidden = true;
    }
    if (name === 'watch' && ix) watch();
    window.scrollTo(0, 0);
    shell.page(name);
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x.dataset.tab === (name === 'lists' ? 'browse' : name)));
    document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + name));
    festivalTitle = '';
    updateTitle();
    if (name === 'about' && ix) return about();
    if (name === 'lists' && ix) return renderLists();
    if (name === 'stats' && ix) return renderStatistics();
    if (name === 'fest' && ix) return loadFestivals();
    if (name === 'browse' && ix) browse();
  }
  document.querySelectorAll('.tab').forEach(
    (b) =>
      (b.onclick = () => {
        const tab = b.dataset.tab;
        if (tab === 'search') $('#q').value = '';
        if (!b.classList.contains('active') || location.search.match(/[?&](q|festival|editor|editors|top10)=/))
          pushPage(location.href);
        setURL({q:null, tab:tab === 'search' ? null : tab});
        showTab(tab);
      })
  );
  async function copyQuery(button) {
    const link = new URL(location.href);
    link.search = new URLSearchParams({ q: link.searchParams.get('q') || '', lang: L.lang });
    if (batch) link.searchParams.set('batch', '1');
    link.hash = '';
    try {
      await navigator.clipboard.writeText(link.href);
    } catch {
      prompt(t('share'), link.href);
      return;
    }
    button.textContent = t('copied');
    setTimeout(() => (button.textContent = t('share')), 1500);
  }
  $('#share').onclick = () => copyQuery($('#share'));
  const badge = (d) => `<span class="badge b-${esc(d.tier)}">${esc(t('badge', d.tier))}</span>`;
  const noBadge = () => `<span class="badge b-none">${esc(t('notListed'))}</span>`;
  function dirLine(i) {
    const d = ix.data.directors[i],
      [a, b] = L.dname(d);
    return `<div class="dir-line">${t('director')}<button class="author" data-director="${i}">${esc(a)}\u2060<span class="go-arrow">\u00a0↗</span></button>${b ? ` <span class="alt">${esc(b)}</span>` : ''}${badge(d)} <span class="muted">${esc(t('dirLine', d.n, L.country(d.country)))}</span></div>`;
  }
  function avatar(d, link, size = 120) {
    const ini = esc(
      ([...(L.lang === 'en' ? d.en || d.name : d.name).replace(/[^\p{L}]/gu, '')][0] || '?').toUpperCase()
    );
    if (!d.img && !d.ti) return `<span class="avatar ini">${ini}</span>`;
    // Commons photo (d.img) first; otherwise the TMDB profile picture (d.ti path, d.tp person id)
    const src = d.img ? `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(d.img)}?width=${size}` : `https://image.tmdb.org/t/p/${size > 185 ? 'h632' : 'w185'}${encodeURI(d.ti)}`;
    const href = d.img ? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(d.img)}` : `https://www.themoviedb.org/person/${encodeURIComponent(d.tp)}`;
    const img = `<img loading="lazy" alt="" src="${src}" onerror="this.parentNode.outerHTML='<span class=&quot;avatar ini&quot;>${ini}</span>'">`;
    return link
      ? `<a class="avatar" href="${href}" target="_blank" rel="noopener" title="${d.img ? 'Wikimedia Commons' : 'TMDB'}">${img}</a>`
      : `<span class="avatar">${img}</span>`;
  }
  // Leave the underlying title visible for missing or failed artwork.
  document.addEventListener('error', event => {
    if (event.target.matches?.('.poster img, .programme-art img, .fest-stills img')) event.target.remove();
  }, true);
  function poster(f, big) {
    if (!f.img) return big ? '<span class="poster big none">—</span>' : '';
    return `<span class="poster${big ? ' big' : ''}"><img loading="lazy" alt="" src="${esc(posterURL(f))}"></span>`;
  }
  function directorCard(i, open) {
    const d = ix.data.directors[i],
      [a, b] = L.dname(d);
    const alt = [
      ...new Set(
        [b, L.lang === 'en' ? '' : d.native].filter(
          (x) => x && x !== a && !(L.lang === 'en' && /\p{Script=Han}/u.test(x))
        )
      ),
    ];
    const films = ix.filmsOf[i].filter(fi => selected(ix.data.films[fi]));
    const av = avatar(d, true);
    return `<div class="card"><div class="dhead">${av}<div><h3><button class="author" data-director="${i}">${esc(a)}\u2060<span class="go-arrow">\u00a0↗</span></button>${badge(d)}${star(i)}</h3>
      ${alt.length ? `<div class="alt">${esc(alt.join(' / '))}</div>` : ''}</div></div>
      <div class="stats"><span>${esc(L.country(d.country))} · ${esc(L.continent(d.continent))}</span><span>${t('films', d.n)}</span>
        ${d.recent ? `<span>${t('recent', d.recent)}</span>` : ''}${d.top10 ? `<span>${t('top10', d.top10)}</span>` : ''}
        ${d.s5 ? `<span>${t('s5', d.s5)}</span>` : ''}${d.s4 ? `<span>${t('s4', d.s4)}</span>` : ''}
        <span>${esc(d.span)}</span></div>
      <details${open ? ' open' : ''}><summary>${t('filmList', films.length)}</summary><div class="grid">${films.map(filmRow).join('')}</div></details></div>`;
  }
  const filmFiles = new Map();
  function cachedFile(path) {
    if (!filmFiles.has(path)) {
      filmFiles.set(path, readJSON(path).then(d => path === 'data/editors.json' ? expandPicks(d) : d).catch(() => {
        filmFiles.delete(path);
        return {};
      }));
    }
    return filmFiles.get(path);
  }
  // One editor pick can name several films (dbs: "黑社会1+2"). Expand it into one entry per film, so counts and
  // links treat each film as picked; gi/gn keep them together on the list (gi 0 shows the rank and the original text).
  function expandPicks(data) {
    for (const [e, list] of Object.entries(data.picks || {})) {
      if (!list.some(p => p.dbs)) continue;
      data.picks[e] = list.flatMap(p => p.dbs ? p.dbs.map((db, gi) => ({...p, db, gi, gn: p.dbs.length})) : [p]);
    }
    return data;
  }
  function overviewFile(f) {
    return f.ov && f.db ? cachedFile('data/overviews/' + String(f.db).slice(-2) + '.json') : {};
  }
  function synopsisText(info) {
    return tr(info.zh || info.en, info.en)?.trim();
  }
  function credit() {
    return '<a class="credit" href="https://www.themoviedb.org/" target="_blank" rel="noopener">' +
      esc(t('credit')) + '</a>';
  }
  const annualRank = entry => /^\d{4}$/.test(entry.y) && entry.n >= 1 && entry.n <= 10;
  const annualCount = film => film.r?.reduce((n, entry) => n + Number(annualRank(entry)), 0) || 0;
  function rankParts({ y, n, tie, e }) {
    const decade = /s$/.test(y);
    const year = decade ? tr(String(y).slice(0, -1) + ' 年代', y) : y;
    const label = e || (!decade && n > 10 ? y + tr(' 扩展十佳', ' Extended Top 10') : listName(y));
    const place = n === 'sp' ? tr('特别提及', 'Special mention') : tr('第 ' + n + ' 名', '#' + n);
    return [label, (e ? ' · ' + year : '') + ' ' + place + (tie ? tr('（并列）', ' (tie)') : '')];
  }
  function rankLine(entry) {
    const [label, suffix] = rankParts(entry);
    return '<div>' + listLink(entry.e ? 'editor' : 'top10', entry.e || entry.y, label) + esc(suffix) + '</div>';
  }
  function record(label, content, source = '') {
    return content ? `<section><small>${label}</small>${content}${source ? '<small>' + source + '</small>' : ''}</section>` : '';
  }
  const movieName = f => tr(f.zh || f.orig || f.en, f.en || f.orig || f.zh);
  function filmDirector(i, fi) {
    const d = ix.data.directors[i], [name, alt] = L.dname(d);
    const stats = [t('films', d.n), d.top10 && t('top10', d.top10), esc(L.country(d.country)), esc(d.span)]
      .filter(Boolean).join(' · ');
    const films = ix.data.films;
    const catalogue = ix.filmsOf[i].filter(j => selected(films[j]));
    const remaining = catalogue.filter(j => j !== fi);
    const others = remaining.filter(j => films[j].img)
      .sort((a,b) => Number(!!films[b].t) - Number(!!films[a].t) || films[b].year - films[a].year)
      .slice(0, 6);
    const row = others.map(j => {
      const f = films[j];
      return `<article class="tile"><button class="movie" data-film="${j}"><span class="art"><i aria-hidden="true">${esc(movieName(f))}</i>${poster(f)}</span>
        <strong>${esc(movieName(f))}</strong><small>${[f.year, f.t && t('tagTop10')].filter(Boolean).join(' · ')}</small></button>${saveButton(j)}</article>`;
    }).join('');
    return `<div class="film-by">${avatar(d,true)}<div><button class="author" data-director="${i}">${esc(name)}</button>
      ${esc(alt)} ${badge(d)}<div>${stats}</div></div></div>` +
      (remaining.length ? `<div class="explore-row by-selection">
        <span>${tr('其他中好评作品','Other selected films')}${others.length && remaining.length > others.length ?
          tr(' · 选映 ' + others.length + ' 部',' · Showing ' + others.length) : ''}</span>
        <button class="inline-link" data-director="${i}">${tr('查看全部 ' + catalogue.length + ' 部','View all ' + catalogue.length + ' films')} →</button>
      </div>${row ? '<div class="more-films">' + row + '</div>' : ''}` : '');
  }
  function creditSuffix(total) {
    return total <= 3 ? '' : tr('等 ' + total + ' 位', ' +' + (total-3) + ' more');
  }
  function shortCredits(names, separator = tr('、', ', '), render = String) {
    return names.slice(0,3).map(render).join(separator) + creditSuffix(names.length);
  }
  // Credited names that have no page of their own.
  const plainCredits = f => (L.lang === 'en' && f.dn_en || f.dn).map(displayName).filter(x => x && x !== '—');
  function directorCredits(f) {
    return [...f.d, ...plainCredits(f)];
  }
  function creditName(x) {
    return typeof x === 'number' ? L.dname(ix.data.directors[x])[0] : x;
  }
  function filmCredits(f) {
    return shortCredits(directorCredits(f), tr('、', ', '), x =>
      typeof x === 'number' ? directorLink(x) : esc(x));
  }
  // Toubiana 和 Bazin/Doniol-Valcroze/Rivette 两个时期的豆列只收好评，其他时期收中好评
  const eraTag = key => /^(Toubiana|Bazin)/.test(key) ? tr(' 时期好评', ' era') : tr(' 时期中好评', ' era');
  function periodRecord(key) {
    const years = eras.find(([id]) => id === key)?.[1];
    const name = eraNames[key] || key;
    const label = years ? tr(name + ' 主编时期（' + years + '）', name + (key.includes('/') ? ' (editors-in-chief, ' : ' (editor-in-chief, ') + years + ')') : name;
    return '<strong>' + filmFilter('period',key,label) + '</strong>';
  }
  // Use the same official annual ranks as the index. No extra network round trip.
  const annualLists = new Map();
  function sameYear(fi, year) {
    const others = (annualLists.get(year) || []).filter(j => j !== fi).slice(0,6);
    if (!others.length) return '';
    const title = tr(year + ' 年度十佳的其他影片', 'More from the ' + year + ' Top 10');
    return `<section class="peers"><div class="explore-row"><h3>${title}</h3>
      ${listLink('top10',year,tr('查看完整榜单 →','Full list →'))}</div>
      <div class="more-films">${others.map(filmRow).join('')}</div></section>`;
  }
  function inclusion(f,info) {
    const reasons = [];
    if (f.x) reasons.push(tr((f.kd ? '这' + (f.kd === 'game' ? '部游戏' : f.kd === 'perf' ? '场演出' : f.kd === 'show' ? '档节目' : '部剧集') : '本片') + '入选编辑个人十佳，未计入本站中好评电影总表。','An individual editor’s pick, excluded from the main film index.'));
    for (const r of f.r || []) {
      const [title,place] = rankParts(r);
      reasons.push(tr('编辑部榜单 · ','Editorial list · ')+listLink('top10',r.y,title+place));
    }
    for (const era of f.p) reasons.push(tr('收录于','Listed in the ')+filmFilter('period',era,era.replaceAll('/',' / ')+eraTag(era)+tr('片单',' selections')));
    for (const key of ['s4','s5']) if (f[key]) reasons.push(tr('《电影手册》在 Allociné 的评价 · ','Cahiers rating on Allociné · ')+filmFilter('bg',key,key==='s4'?t('tagS4'):t('tagS5')));
    const editors = [...new Set((info.ed||[]).map(x=>x.e))];
    if (editors.length) {
      const names = editors.slice(0,3).map(e=>listLink('editor',e,e)).join(tr('、',', '));
      reasons.push(tr('个人榜单收录 · ','Individual lists · ')+names+
        (editors.length>3 ? tr(' 等 '+editors.length+' 位编辑',' and '+(editors.length-3)+' more') : ''));
    }
    return reasons.length ? `<details class="inclusion"><summary>ⓘ ${tr('为什么被收录',f.kd ? 'Why this is listed' : 'Why this film is listed')}</summary>
      <ul>${reasons.map(r=>'<li>'+r+'</li>').join('')}</ul></details>` : '';
  }
  function filmBody(fi, info, names) {
    const f = ix.data.films[fi], title = movieName(f);
    const credits = filmCredits(f);
    const titles = [...new Set([f.orig, f.en].filter(x => x && x !== title))].map(esc);
    if (f.year) titles.push(filmFilter('by',f.year,f.year));
    const mapped = (group, codes, key) => (codes || []).map(code => {
      const label = names[group]?.[code]?.[tr(0,1)];
      return label && filmFilter(key,code,label);
    }).filter(Boolean).join(' / ');
    const meta = [f.plat && esc(f.plat), f.rt && filmFilter('runtime',runtimeKey(f.rt),f.rt + tr(' 分钟',' min')),
      mapped('countries',f.c,'production'), mapped('languages',f.lg,'language'), mapped('genres',f.g,'genre')].filter(Boolean).join(' · ');
    const annual = (f.r || []).filter(annualRank);
    const tags = [f.kd && esc(workKind(f)), f.x && t('onlyPick'), ...annual.map(({y})=>listLink('top10',y,annual.length > 1 ? listName(y) : t('tagTop10'))),
      f.s5 && filmFilter('bg','s5',t('tagS5')), f.s4 && filmFilter('bg','s4',t('tagS4')),
      ...f.p.map(x => filmFilter('period',x,x.replaceAll('/', ' / ') + eraTag(x)))].filter(Boolean);
    const synopsis = synopsisText(info);
    const cast = tr(info.cast, info.cast_en);
    const records = record(tr(f.r?.some(r => !annualRank(r)) ? '榜单名次' : '年度十佳名次','Top 10 rankings'),
      f.r?.length ? '<div class="ranks">' + f.r.map(rankLine).join('') + '</div>' : '',
      tr('来自手册历年十佳','Cahiers Top 10 lists')) +
      record(tr('中好评时期','Editorial era'), f.p.map(periodRecord).join(''), tr('以当时的主编命名','')) +
      record(tr('编辑个人十佳','Editors’ Top 10 lists'), info.ed?.map(rankLine).join(''),
        tr('来自《手册编辑十佳》','Individual editors’ selections'));
    const directors = f.d.map(i => filmDirector(i, fi)).join('') +
      plainCredits(f).map(x => '<p>' + esc(x) + '</p>').join('');
    const links = [
      [sourceName(f), f.link],
      ['Letterboxd', ['game','perf'].includes(f.kd) ? null : f.lb ? 'https://letterboxd.com/film/' + f.lb + '/' : f.imdb ? 'https://letterboxd.com/imdb/' + f.imdb + '/' : f.tm ? 'https://letterboxd.com/tmdb/' + f.tm + '/' : null],
      ['IMDb', f.imdb && 'https://www.imdb.com/title/' + f.imdb + '/']
    ].filter(([,url]) => url && /^https?:/.test(url))
      .map(([name,url]) => `<a href="${esc(url)}" target="_blank" rel="noopener">${name} ↗</a>`).join('');
    return `<article class="film-sheet">
      <div class="crumb">${esc(t('title'))} · ${t(f.x ? 'editorsPicks' : 'bmFilm')} &gt; ${esc(title)}</div>
      <div class="film-lead">
        ${f.img ? `<button class="art enlarge${f.wide ? ' wide' : ''}" data-zoom="${fi}" aria-label="${tr('放大海报','Enlarge poster')}"><i aria-hidden="true">${esc(title)}</i>${poster(f)}</button>` : ''}
        <div><div class="title-line"><h2 id="film-name">${esc(title)}</h2><span class="sheet-actions"><span class="copy-slot"></span>${listIcon(fi)}${saveButton(fi)}</span></div>
        ${titles.length ? '<div class="original">' + titles.join(' · ') + '</div>' : ''}
        ${credits ? `<p class="byline">${byline(f)}${credits}</p>` : ''}
        ${meta ? '<p>' + meta + '</p>' : ''}
        ${tags.length ? '<div class="film-tags">' + tags.map(x => '<span>' + x + '</span>').join('') + '</div>' : ''}
        ${synopsis ? `<div class="synopsis"><small>${tr('简介','Synopsis')}</small>${synopsis.split(/\n+/).map(x => '<p>' + esc(x) + '</p>').join('')}<small>${f.own ? tr('说明由本站整理','Note by this site') : tr('简介来自 TMDB','Synopsis from TMDB')}${f.imc ? tr(' · 图片来自 ',' · Image from ') + esc(f.imc) : ''}</small></div>` : ''}
        ${cast?.length ? '<p>' + tr('主演　','Cast · ') + esc(cast.join(tr('、', ', '))) + '</p>' : ''}
        </div>
      </div>
      ${records || f.x || f.s4 || f.s5 ? `<section class="record-block"><h3>${tr('手册里的记录','Cahiers records')}</h3>
        ${inclusion(f,info)}${records ? '<div class="records">'+records+'</div>':''}</section>` : ''}
      ${directors ? `<section><h3>${f.kd === 'game' ? tr('开发','Developed by') : f.kd === 'perf' ? tr('表演','Performed by') : f.kd === 'show' ? tr('主创','Created by') : tr('导演','Directed by')}</h3>${directors}</section>` : ''}
      ${annual.map(({y})=>sameYear(fi,y)).join('')}
      ${shareTools(title,[f.year,shortCredits(directorCredits(f),undefined,creditName),annualOf(f).slice(0,1).map(r=>rankParts(r).join('')).join('')].filter(Boolean).join(' · '),filmKey(f)||f.imdb||title)}
      <div class="film-links">${links}${credit()}</div>
    </article>`;
  }
  function setupDiscovery(sheet,fi) {
    const films=ix.data.films, f=films[fi];
    const skip=new Set([fi,...Array.from(sheet.querySelectorAll('[data-film]'),el=>+el.dataset.film)]);
    const section=document.createElement('section');
    section.className='discovery';
    section.innerHTML=`<details><summary>${tr('相关影片','Related films')}</summary>
      <div class="explore-row"><div class="switches"></div>
      <button class="inline-link" data-next hidden>${tr('换一组','Shuffle')} ↻</button></div>
      <div class="more-films" aria-live="polite">${t('loading')}</div></details>`;
    sheet.querySelector('.film-links').before(section);
    const details=section.querySelector('details'), wall=section.querySelector('.more-films');
    details.ontoggle=async()=>{
      if (!details.open) return;
      details.ontoggle=null;
      const [shard,names]=await Promise.all([overviewFile(f),cachedFile('data/names.json')]);
      const ballots=shard[f.db]?.ed||[];
      const editors=ballots.length ? await cachedFile('data/editors.json') : {};
      if (!section.isConnected) return;
      const shared=new Map();
      for (const {e,y} of ballots) {
        for (const pick of editors.picks?.[e]||[]) {
          const id=dbIndex.get(String(pick.db));
          if (String(pick.y)===String(y) && id!=null) shared.set(id,e+' · '+y+tr(' 个人十佳',' personal picks'));
        }
      }
      const years=new Set((f.r||[]).filter(annualRank).map(r=>String(r.y)));
      const groups=[tr('综合','Closest'),tr('同一主编时期','Editorial era'),tr('同类型','Genre'),
        tr('同地区','Region'),tr('同年代','Decade'),tr('编辑个人十佳','Editors’ picks')].map(label=>({label,pool:[]}));
      const label=(key,code)=>names[key]?.[code]?.[tr(0,1)];
      films.forEach((other,i)=>{
        if (skip.has(i) || !selected(other)) return;
        const match=k=>other[k]?.find(v=>f[k]?.includes(v));
        const year=other.r?.find(r=>annualRank(r)&&years.has(String(r.y)))?.y;
        const era=match('p'), genre=match('g'), region=match('c');
        const decade=f.year && Math.floor(f.year/10)===Math.floor(other.year/10) && Math.floor(f.year/10)*10;
        const reasons=[year && tr('同入选 ','Both in the ')+listName(String(year)),era && era+eraTag(era),genre && label('genres',genre),
          region && label('countries',region),decade && decade+tr(' 年代','s'),shared.get(i)];
        const score=(year?12:0)+(shared.has(i)?9:0)+(era?3:0)+(genre?2:0)+(region?2:0)+(decade?1:0);
        if (!score) return;
        const summary=reasons[0] || reasons[5] ||
          [reasons[3],reasons[2],reasons[4],reasons[1]].filter(Boolean).slice(0,2).join(' · ');
        reasons[0]=summary;
        reasons.forEach((reason,j)=>{if(reason) groups[j].pool.push({i,score,reason});});
      });
      const tabs=section.querySelector('.switches'), shuffle=section.querySelector('[data-next]');
      const available=groups.filter(g=>g.pool.length);
      if (!available.length) { wall.textContent=tr('暂无相关影片','No related films found');return; }
      tabs.innerHTML=available.map((g,j)=>`<button data-group="${j}">${g.label}</button>`).join('');
      let active, previous=[], seen=new Set();
      function show(j) {
        const pool=available[j].pool;
        if (active!==j) { previous=[]; seen.clear(); }
        active=j;
        if (seen.size===pool.length) seen.clear();
        const priority=id=>previous.includes(id)?2:seen.has(id)?1:0;
        const choices=pool.map(item=>({...item,rank:item.score+Math.random()}))
          .sort((a,b)=>priority(a.i)-priority(b.i) || b.rank-a.rank).slice(0,6);
        choices.forEach(item=>seen.add(item.i));
        previous=choices.map(x=>x.i);
        tabs.querySelectorAll('button').forEach((el,n)=>el.setAttribute('aria-pressed',n===j));
        shuffle.hidden=pool.length<=6;
        wall.innerHTML=choices.map(({i,reason})=>`<div class="related-item">${filmRow(i)}<p>${esc(reason)}</p></div>`).join('');
        wall.scrollLeft=0;
      }
      tabs.onclick=e=>{if(e.target.dataset.group!=null) show(+e.target.dataset.group);};
      shuffle.onclick=()=>show(active);
      show(0);
    };
  }

  const viewer = $('#poster-viewer');
  $('#detail-body').addEventListener('click', e => {
    const button = e.target.closest('[data-zoom]');
    if (!button) return;
    const f = ix.data.films[+button.dataset.zoom];
    const img = viewer.querySelector('img');
    img.alt = movieName(f);
    const fallback = posterURL(f);
    const large = f.img.replace(/\/w\d+\//, '/original/');
    img.onerror = () => {
      img.onerror = null;
      if (large !== fallback) {
        img.onerror = () => viewer.close();
        img.src = fallback;
      } else viewer.close();
    };
    img.src = large;
    viewer.showModal();
  });
  viewer.onclick = e => { if (!e.target.matches('img')) viewer.close(); };
  viewer.onclose = () => {
    const img = viewer.querySelector('img');
    img.onerror = null;
    img.removeAttribute('src');
  };
  window.addEventListener('popstate', () => viewer.close());

  async function openFilm(fi) {
    const f = ix.data.films[fi];
    detail(filmBody(fi, {}, filmNames || {}));
    const initial = $('.film-sheet');
    setupDiscovery(initial, fi);
    dialog.classList.add('film-view');
    dialog.setAttribute('aria-labelledby', 'film-name');
    $('#detail').focus({ preventScroll: true });
    if (!f.ov && !f.c && !f.lg && !f.g) return;
    const [shard, names] = await Promise.all([
      overviewFile(f),
      f.c || f.lg || f.g ? cachedFile('data/names.json') : {}
    ]);
    if (dialog.open && $('#detail-body').contains(initial)) {
      const loaded = document.createElement('template');
      loaded.innerHTML = filmBody(fi, shard[f.db] || {}, names);
      $('#detail').append($('#copy-detail'));
      for (const selector of ['.film-lead > div:last-child', '.record-block']) {
        const next = loaded.content.querySelector(selector);
        const old = initial.querySelector(selector);
        if (old && next) {
          if (old.querySelector('.inclusion[open]') && next.querySelector('.inclusion')) next.querySelector('.inclusion').open = true;
          old.replaceWith(next);
        } else if (next) initial.querySelector('.film-lead').after(next);
      }
      initial.querySelector('.copy-slot')?.replaceWith($('#copy-detail'));
    }
  }
  function resultDirector(i) {
    const d = ix.data.directors[i], [name, alt] = L.dname(d);
    return `<div class="result-director">${avatar(d, false)}
      <div><span>${tr('导演', 'Director')}</span>
      <button class="author" data-director="${i}">${esc(name)}</button>
      ${alt ? '<span>' + esc(alt) + '</span>' : ''}${badge(d)}${star(i)}
      <span>${esc(t('dirLine', d.n, L.country(d.country)))}</span></div></div>`;
  }
  function filmCard(fi) {
    const f = ix.data.films[fi], title = movieName(f);
    const titles = [...new Set([f.orig, f.en, f.year].filter(x => x && x !== title))];
    const annual = f.r?.find(annualRank) || f.r?.find(entry => /^\d{4}$/.test(entry.y));
    const tags = [workKind(f), f.x && t('onlyPick'), annual ? rankParts(annual).join('') : f.t && t('tagTop10'),
      f.s5 ? t('tagS5') : f.s4 && t('tagS4'),
      ...f.p.map(x => x.replaceAll('/', ' / ') + eraTag(x))].filter(Boolean);
    const directors = shortCredits(directorCredits(f), '', x =>
      typeof x === 'number' ? resultDirector(x) : '<div>' + byline(f) + esc(x) + '</div>');
    return `<article class="card result-film">
      <div class="result-poster"><span class="art"><i aria-hidden="true">${esc(title)}</i>${poster(f)}</span>${saveButton(fi)}</div>
      <div class="result-heading"><h2>${esc(title)}</h2>
        ${titles.length ? '<div class="original">' + esc(titles.join(' · ')) + '</div>' : ''}
        ${tags.length ? '<div class="film-tags">' + tags.map(x => '<span>' + esc(x) + '</span>').join('') + '</div>' : ''}
      </div>
      ${f.ov && f.db ? '<p class="preview-text" hidden></p>' : ''}
      ${directors ? '<div class="result-credits">' + directors + '</div>' : ''}
      <div class="result-actions">
        <button data-film="${fi}">${f.kd && f.kd !== 'tv' ? tr('查看词条', 'Details') : tr('影片详情', 'Film details')} →</button>
        ${f.link ? `<a href="${esc(f.link)}" target="_blank" rel="noopener">${sourceName(f)} ↗</a>` : ''}
        ${saveButton(fi, true)}
      </div>
    </article>`;
  }
  async function previewSynopsis(box, fi) {
    const target = box.querySelector('.preview-text');
    if (!target) return;
    const f = ix.data.films[fi];
    const shard = await overviewFile(f);
    const text = synopsisText(shard[f.db] || {});
    if (target.isConnected && text) {
      target.textContent = text;
      target.hidden = false;
    }
  }
  function wdCard(f) {
    const ds = shortCredits(f.directors, '', x =>
        x.idx != null
          ? dirLine(x.idx)
          : `<div class="dir-line">${t('director')}${esc(displayName(x.name))}${noBadge()}</div>`
    );
    const title = L.lang === 'en' ? f.en || f.title : f.en && f.en !== f.title ? `${f.title}（${f.en}）` : f.title;
    return `<div class="card"><div class="film-title">${esc(title)}${L.lang === 'en' ? ', ' : '，'}${f.year || '?'} <a class="src" href="https://www.wikidata.org/wiki/${f.q}" target="_blank" rel="noopener">Wikidata ↗</a></div>${ds}<div class="src">${esc(t('notInListFilm'))}</div></div>`;
  }

  let batch = null,
    job = null;
  const bt = $('#batchText'),
    report = $('#batchReport');
  function demo() {
    if (!ix) return [];
    const sample = curated.slice(0, 6).map((i) => ix.data.films[i]);
    return [
      ...sample.map((f) => tr(f.zh || f.orig, f.en || f.orig || f.zh)),
      ...sample.slice(0, 2).flatMap((f) => f.d.map((i) => L.dname(ix.data.directors[i])[0])),
    ].filter(Boolean);
  }
  function parseBatch(text) {
    const arr = [];
    function split(s) {
      s = s
        .trim()
        .replace(/^[-•●] +|^\d+[.)、] +/, '')
        .replace(/^《(.+)》$/, '$1')
        .trim();
      if (!s) return;
      if (
        ix &&
        s.length < 400 &&
        /[、;；，,]/.test(s) &&
        (ix.byTitle.has(M.norm(s)) || ix.byName.has(M.norm(s)))
      ) {
        arr.push(s);
        return;
      }
      const parts = s.split(/[、;；，]|\s+(?=https?:\/\/)/i);
      if (parts.length > 1) {
        parts.forEach(split);
        return;
      }
      if (s.includes(',') && !s.includes('://')) {
        const pieces = s
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);
        if (
          ix &&
          pieces.length > 1 &&
          pieces.every((x) => ix.byTitle.has(M.norm(x)) || ix.byName.has(M.norm(x)))
        ) {
          arr.push(...pieces);
          return;
        }
      }
      arr.push(s);
    }
    for (const line of text.split(/\r?\n/)) {
      const cells = line
        .split('\t')
        .map((x) => x.trim())
        .filter(Boolean);
      for (let i = 0; i < cells.length; i++) {
        if (/^(片名|导演|年份|film|director|year|title|链接|url)$/i.test(cells[i]) && cells.length > 1) continue;
        const cell = cells[i];
        if (/^(18|19|20)\d\d$/.test(cells[i + 1]) && !/https?:/i.test(cell)) split(cell + ' ' + cells[++i]);
        else split(cell);
      }
    }
    return arr;
  }
  function tally() {
    const n = parseBatch(bt.value).length;
    $('#tally').textContent =
      n > 50
        ? tr(
            '共 ' + n + ' 条，超出 ' + (n - 50) + ' 条，请分批查询',
            'Over limit by ' + (n - 50) + ' entries. Split the list.'
          )
        : tr(n + ' / 50 条', n + ' / 50 entries') + (matchMedia('(hover: none) and (pointer: coarse)').matches ? '' : tr(' · ⌘ 或 Ctrl + Enter 查询', ' · ⌘ or Ctrl + Enter'));
    $('#tally').classList.toggle('warn', n > 50);
    $('#submitBatch').disabled = !ix || !n || n > 50;
    return n;
  }
  function stopJob() {
    if (job) {
      job.abort();
      job = null;
    }
  }
  function mode(on, focus = false, query = false) {
    stopJob();
    lastRun = false;
    batch = null;
    $('#tab-search').classList.remove('typing');
    $('#tab-search').classList.toggle('multi', on);
    $('#batchBox').hidden = !on;
    $('#batchEdit').hidden = false;
    report.hidden = true;
    report.innerHTML = '';
    $('#sample').hidden = false;
    $('#sugg').hidden = true;
    $('#results').innerHTML = '';
    $('#share').hidden = true;
    if (!query) {
      document.body.classList.add('cover');
      if (!shownCover || (cover === 'daily' && localDay(new Date()).date !== coverDay)) renderCover();
      setURL({ q: null, tab: null });
    }
    if (on) tally();
    if (focus) {
      const target = on ? bt : $('#q');
      target.focus({ preventScroll: true });
      target.closest(on ? '#batchBox' : '.query').scrollIntoView({ block: 'nearest' });
    }
  }
  function localBatch(items) {
    const films = new Set(),
      dirs = new Set(),
      pending = [],
      links = [],
      unknown = [],
      repeat = [],
      seen = new Set();
    const put = (set, id, raw) => {
      if (set.has(id)) repeat.push(raw);
      else set.add(id);
    };
    items.forEach((raw) => {
      const q = M.parseLine(raw);
      const token = raw.trim().toLowerCase();
      if (seen.has(token)) {
        repeat.push(raw);
        return;
      }
      seen.add(token);
      if (q.kind === 'link') {
        links.push(raw);
        return;
      }

      const match = M.lookupLocal(ix, q);
      const f = match.films,
        d = match.part && f.length ? [] : match.directors;
      const mismatch = q.year && f.length && !f.some((i) => ix.data.films[i].year === q.year);
      if (!d.length && !f.length) {
        unknown.push({ raw, q });
        return;
      }
      if (match.fuzzy || mismatch || f.length + d.length !== 1) {
        pending.push({ raw, f, d, mismatch, fuzzy: match.fuzzy });
        return;
      }
      if (f.length) put(films, f[0], raw);
      else put(dirs, d[0], raw);
    });
    return { films, dirs, pending, links, unknown, repeat, n: items.length };
  }
  async function submitBatch() {
    if (!ix || !tally() || $('#submitBatch').disabled) return;
    stopJob();
    if (pendingAliases) {
      const ctrl = (job = new AbortController());
      const query = bt.value;
      await pendingAliases;
      if (ctrl.signal.aborted || query !== bt.value) return;
      job = null;
    }
    batch = localBatch(parseBatch(bt.value));
    setURL({ q: bt.value, tab: null, batch: '1' });
    document.body.classList.remove('cover');
    $('#batchEdit').hidden = true;
    report.hidden = false;
    $('#sample').hidden = true;
    updateTitle();
    paintBatch();
    window.scrollTo(0, 0);
  }
  function paintBatch() {
    if (!batch) return;
    const { films, dirs, pending, links, unknown, repeat, n } = batch;
    const labels = [
      tr('匹配影片', 'Matched films'),
      t('bmDir'),
      tr('待确认', 'Review'),
      tr('未匹配', 'Unmatched'),
    ];
    const counts = [films.size, dirs.size, pending.length, unknown.length];
    const heading = (j, action = '') => '<div class="resultHead"><h2>' + labels[j] + '</h2>' + action + '</div>';
    const group = (j, s) => (counts[j] ? '<section tabindex="-1" id="part' + j + '">' + s + '</section>' : '');
    const cards = [...films].map(filmRow).join('');
    const e = esc;
    let html =
      '<div class="batchCounts">' +
      counts
        .map(
          (n, j) =>
            '<button data-part="' +
            j +
            '" ' +
            (n ? '' : 'disabled') +
            '>' +
            labels[j] +
            '<b>' +
            n +
            '</b></button>'
        )
        .join('') +
      '</div>';
    html +=
      '<div class="batchNote"><span>' +
      tr(
        '输入 ' + n + ' 条 · 合并重复 ' + repeat.length + ' 条 · 导演仅统计直接查询的名字',
        n + ' entries · ' + repeat.length + ' duplicates · Directors count only submitted names'
      ) +
      '</span><button id="copyBatch">' +
      t('share') +
      '</button><button id="editBatch">' +
      tr('编辑片单', 'Edit list') +
      '</button></div>';
    if (links.length)
      html += '<div class="unsupported">' + esc(t('unsupported')) + '<br>' + links.map(esc).join('<br>') + '</div>';
    if (repeat.length)
      html +=
        '<details><summary>' +
        tr('查看重复项', 'Show duplicates') +
        '</summary>' +
        repeat.map(e).join('<br>') +
        '</details>';
    html += group(
      0,
      heading(0, '<button id="saveBatch" class="primary"></button>') + '<div class="grid">' + cards + '</div>'
    );
    html += group(
      1,
      heading(1) +
        '<div class="people">' +
        [...dirs]
          .map((i) => '<button data-director="' + i + '">' + e(L.dname(ix.data.directors[i])[0]) + ' ↗</button>')
          .join('') +
        '</div>'
    );
    html += group(
      2,
      heading(2) +
        pending
          .map((p, k) => {
            const options = p.f
              .map((i) => ['f', i, L.ftitle(ix.data.films[i]) + ' · ' + ix.data.films[i].year])
              .concat(p.d.map((i) => ['d', i, L.dname(ix.data.directors[i])[0] + tr(' · 导演', ' · Director')]));
            return (
              '<div class="review"><b>' +
              e(p.raw) +
              '</b><span class="muted">' +
              (p.mismatch
                ? tr('年份不符', 'Year mismatch')
                : p.fuzzy
                  ? tr('相近结果', 'Similar results')
                  : tr('多个结果', 'Multiple results')) +
              '</span><details><summary>' +
              tr('选择匹配项', 'Choose a match') +
              '</summary>' +
              options
                .map(
                  ([type, id, name]) =>
                    '<p><button data-choice="' +
                    [k, type, id].join(':') +
                    '">' +
                    tr('确认', 'Confirm') +
                    ' · ' +
                    e(name) +
                    '</button></p>'
                )
                .join('') +
              '</details></div>'
            );
          })
          .join('')
    );
    html += group(
      3,
      heading(3, '<button class="primary" id="online">' + tr('联网查 Wikidata', 'Check Wikidata') + '</button>') +
        '<p class="muted" id="networkState" role="status">' +
        tr(
          '仅在点击后向 Wikidata 发送未匹配项，结果供核对。',
          'Only unmatched entries are sent to Wikidata on request.'
        ) +
        '</p>' +
        unknown
          .map(
            (u, i) =>
              '<div class="review"><b>' +
              e(u.raw) +
              '</b><div id="wd' +
              i +
              '">' +
              (u.answer || '') +
              '</div></div>'
          )
          .join('')
    );
    report.innerHTML = html;
    updateSave();
  }
  function updateSave() {
    if (!batch || !$('#saveBatch')) return;
    const count = [...batch.films].filter((i) => !saved.has(keyFor(ix.data.films[i]))).length;
    $('#saveBatch').disabled = !count;
    $('#saveBatch').textContent = count
      ? tr('＋ 加入想看（' + count + ' 部）', '＋ Save ' + count + ' films')
      : tr('✓ 已全部加入想看', '✓ All saved');
  }
  async function online() {
    const label = $('#networkState'),
      btn = $('#online');
    if (job) {
      stopJob();
      label.textContent = tr('查询已取消', 'Cancelled');
      btn.textContent = tr('继续查询', 'Resume');
      return;
    }
    const ctrl = (job = new AbortController()),
      items = batch.unknown;
    btn.textContent = tr('取消查询', 'Cancel');
    for (const [i, u] of items.entries()) {
      if (u.answer && !u.failed) continue;
      label.textContent = tr('正在查询 ', 'Checking ') + (i + 1) + ' / ' + items.length;
      try {
        const found = await M.lookupWikidata(ix, u.q);
        if (ctrl.signal.aborted) return;
        u.answer = found.length ? found.map(wdCard).join('') : tr('未查到候选', 'No candidates');
        u.failed = false;
      } catch (err) {
        if (ctrl.signal.aborted) return;
        u.failed = true;
        u.answer = tr('请求失败，可重试', 'Request failed. Retry.');
      }
      $('#wd' + i).innerHTML = u.answer;
    }
    job = null;
    label.textContent = tr('查询结束 · 失败 ', 'Finished · failures ') + items.filter((u) => u.failed).length;
    btn.textContent = tr('重试失败项', 'Retry failures');
    btn.disabled = !items.some((u) => u.failed);
  }
  $('#batchToggle').onclick = () => {
    if ($('#q').value.trim() && !bt.value.trim()) bt.value = $('#q').value;
    mode(true, true);
  };
  $('#single').onclick = () => mode(false, true);
  $('#sample').onclick = () => {
    if (bt.value.trim() && !confirm(tr('用示例替换当前片单？', 'Replace this list with the sample?'))) return;
    bt.value = demo().join('\n');
    tally();
    bt.focus();
    bt.scrollTop = 0;
  };
  $('#wipe').onclick = () => {
    bt.value = '';
    tally();
    bt.focus();
  };
  $('#submitBatch').onclick = submitBatch;
  bt.oninput = tally;
  bt.onkeydown = (e) => {
    if (!e.isComposing && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      submitBatch();
    }
  };
  bt.onpaste = (e) => {
    if (
      e.clipboardData.getData('text/plain').length >
      100000 - bt.value.length + bt.selectionEnd - bt.selectionStart
    ) {
      e.preventDefault();
      $('#tally').textContent = tr('粘贴内容过长，请分批输入', 'Text too long. Paste in batches.');
    }
  };
  $('#q').addEventListener('paste', (e) => {
    const txt = e.clipboardData.getData('text/plain');
    if (ix && parseBatch(txt).length > 1) {
      e.preventDefault();
      bt.value = txt;
      mode(true, true);
    }
  });
  report.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.id === 'copyBatch') {
      copyQuery(b);
      return;
    }
    if (b.id === 'editBatch') {
      mode(true, true);
      return;
    }
    if (b.id === 'online') {
      online();
      return;
    }
    if (b.id === 'saveBatch') {
      const keys = [...batch.films].map(i => keyFor(ix.data.films[i]));
      changeWatchlist(list => keys.forEach(key => list.add(key)));
    }
    if (b.dataset.part) {
      const el = $('#part' + b.dataset.part);
      el.focus({ preventScroll: true });
      el.scrollIntoView({ block: 'start' });
    }
    if (b.dataset.choice) {
      stopJob();
      const [k, t, id] = b.dataset.choice.split(':'),
        set = t === 'f' ? batch.films : batch.dirs;
      if (set.has(+id)) batch.repeat.push(batch.pending[k].raw);
      set.add(+id);
      batch.pending.splice(+k, 1);
      paintBatch();
    }
  };

  let pendingAliases;
  const wdCache = new Map();
  const recentKey = 'cdr-search-v1';
  function recentQueries() {
    try {
      const list = JSON.parse(localStorage.getItem(recentKey) || '[]');
      return list.filter(x => typeof x === 'string' && x.length <= 300).slice(0,8);
    } catch { return []; }
  }
  function storeRecent(list) {
    try { localStorage.setItem(recentKey, JSON.stringify(list.slice(0,8))); } catch {}
  }
  function historyMenu() {
    const box = $('#sugg'), queries = recentQueries();
    sug.items = [];
    sug.on = -1;
    box.removeAttribute('role');
    box.hidden = !queries.length;
    if (!queries.length) return;
    box.innerHTML = `<section class="recents"><div class="recent-head"><b>${t('recentTitle')}</b>
      <button data-clear-history>${tr('清空','Clear')}</button></div>${queries.map((text,i)=>{
      const query = M.parseLine(text);
      const result = M.lookupLocal(ix,query);
      const hint = result.directors.length ? t('sugDir') :
        result.films.length === 1 && !query.year ? ix.data.films[result.films[0]].year : '';
      return `<section class="recent-line"><button data-recall="${i}"><span>↺　${esc(text)}</span>
        <small>${esc(hint)}</small></button><button data-forget="${i}" aria-label="${tr('删除','Delete')} ${esc(text)}">×</button></section>`;
    }).join('')}</section>`;
    box.querySelector('.recents').onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      if ('recall' in b.dataset) {
        $('#q').value = queries[b.dataset.recall];
        run(true);
      } else {
        storeRecent('forget' in b.dataset ? queries.filter(x=>x!==queries[b.dataset.forget]) : []);
        $('#q').focus({preventScroll:true});
        historyMenu();
      }
    };
  }
  function missingPanel(q) {
    const near = M.nearest(ix, q.text), any = near.directors.length + near.films.length;
    return `<div class="missing"><h2>${t('emptySearch')}</h2>${any ? `<p>${tr('你要找的是不是：','Did you mean:')}</p>
      ${near.directors.map(i => directorCard(i, false)).join('')}${near.films.length ? '<div class="grid">' + near.films.map(filmRow).join('') + '</div>' : ''}` :
      `<p>${t('emptyHelp')}</p>${nearby20(q)}`}
      <div class="routes"><button class="ghost" data-lookup>${tr('联网查询 Wikidata','Search Wikidata')} ↗</button>
      ${listLink('bm','f',t('bmFilm')+' →')}${listLink('top10','latest',tr('历年十佳 →','Annual Top 10 →'))}</div>
      <div class="wd-results" role="status"></div></div>`;
  }
  async function liveResults(target, q) {
    target.textContent = t('checking');
    try {
      if (!wdCache.has(q.raw)) wdCache.set(q.raw, await M.lookupWikidata(ix, q));
      const wd = wdCache.get(q.raw);
      target.innerHTML = wd.length ? wd.map(wdCard).join('') : esc(t('wdNone'));
    } catch (e) { target.textContent = t('wdFail', e.message); }
  }
  async function run(submitted = false) {
    lastRun = true;
    const lines = $('#q').value.split('\n').map(M.parseLine).filter(Boolean).slice(0, 50);
    const out = $('#results');
    if (ix && parseBatch($('#q').value).length > 1) {
      bt.value = $('#q').value;
      mode(true, true);
      submitBatch();
      return;
    }
    if (!lines.length) {
      $('[data-jump="f"]').click();
      return;
    }
    if (submitted) {
      const q = lines[0];
      if (lines.length === 1 && q.kind === 'text' && q.raw.length <= 300)
        storeRecent([q.raw,...recentQueries().filter(x=>x!==q.raw)]);
      if (new URLSearchParams(location.search).get('q') !== q.raw) pushPage(location.href);
    }
    out.innerHTML = '';
    document.body.classList.remove('cover');
    $('#sugg').hidden = true;
    window.scrollTo(0, 0);
    setURL({ q: lines.map((l) => l.raw).join('\n'), tab: null });
    updateTitle();
    $('#share').hidden = false;
    for (const q of lines) {
      const box = document.createElement('div');
      out.appendChild(box);
      const head = `<div class="q">${t('query')}<b>${esc(q.raw)}</b></div>`;
      if (q.kind === 'link') {
        box.innerHTML = head + '<div class="unsupported">' + esc(t('unsupported')) + '</div>';
        continue;
      }
      let r = M.lookupLocal(ix, q);
      // Shared queries may run before the deferred alias index is ready.
      if (pendingAliases && (r.fuzzy || (!r.directors.length && !r.films.length))) {
        box.textContent = t('loading');
        await pendingAliases;
        if (!box.isConnected || !$('#tab-search.active')) return;
        r = M.lookupLocal(ix, q);
      }
      // Keep all exact title matches even if match.js narrowed them to ±1 year.
      let notice = '';
      if (q.year && r.films.length && ix.byTitle.has(M.norm(q.text))) {
        const films = ix.data.films;
        const candidates = ix.byTitle.get(M.norm(q.text));
        const distance = i => Math.abs(films[i].year - q.year);
        r.films = [...candidates].sort((a,b)=>distance(a)-distance(b));
        if (!candidates.some(i=>films[i].year === q.year)) notice =
          `<p class="year-note">${esc(t('yearMismatch',q.text,q.year))}</p>`;
      }
      let html = '';
      if (r.directors.length)
        html += r.directors
          .slice(0, 8)
          .map((i) => directorCard(i, r.directors.length === 1 && !r.films.length))
          .join('');
      if (r.films.length === 1) html += filmCard(r.films[0]);
      else if (r.films.length > 1)
        html += '<div class="grid">' + r.films.slice(0, 60).map(filmRow).join('') + '</div>';
      if (r.fuzzy && html) html = `<div class="muted">${esc(t('fuzzy'))}</div>` + html;
      const singleFilm = r.films.length === 1;
      box.innerHTML = (singleFilm && !r.fuzzy && !r.directors.length ? '' : head) + notice + html;
      if (html) {
        box.insertAdjacentHTML('afterbegin',matched20(q,r));
        highlight20(box,q.text);
      }
      if (singleFilm) previewSynopsis(box, r.films[0]);
      if (html && !r.fuzzy) continue;
      const extra = document.createElement('div');
      box.appendChild(extra);
      if (!html) {
        extra.innerHTML = missingPanel(q);
        const button = extra.querySelector('[data-lookup]');
        button.onclick = async () => {
          button.disabled = true;
          await liveResults(extra.querySelector('.wd-results'),q);
          button.disabled = false;
        };
        if ($('#live').checked) button.click();
      } else if ($('#live').checked) await liveResults(extra,q);
    }
  }

  function festivalDates({start, end}) {
    const a = new Date(start), b = new Date(end);
    const fmt = new Intl.DateTimeFormat(tr('zh-CN','en-US'), {
      timeZone:'UTC', year:'numeric', month:'short', day:'numeric'
    });
    const Y = d => d.getUTCFullYear(), Mo = d => d.getUTCMonth()+1, D = d => d.getUTCDate();
    if (start.slice(0,7) !== end.slice(0,7)) return tr(
      `${Y(a)} 年 ${Mo(a)} 月 ${D(a)} 日 – ${Y(b) !== Y(a) ? Y(b) + ' 年 ' : ''}${Mo(b)} 月 ${D(b)} 日`, fmt.formatRange(a,b));
    return tr(`${a.getUTCFullYear()} 年 ${a.getUTCMonth()+1} 月 ${a.getUTCDate()} 日 – ${b.getUTCDate()} 日`,
      fmt.formatRange(a,b));
  }
  function festivalBanner(meta, films, detail) {
    const name = esc(tr(meta.name,meta.name_en || meta.name));
    const paths = [...new Set(films.map(f=>f.bd).filter(Boolean))].slice(0,3);
    const images = paths.map(path=>`<img src="https://image.tmdb.org/t/p/w780${esc(path)}" alt="">`).join('');
    const tag = detail ? 'h1' : 'h2';
    const badge = esc(meta.badge || (meta.name_en || meta.name).replace(' Film Festival',''));
    const followed = new Set(films.flatMap(f=>f.d || []).filter(i=>favorites.has(i))).size;
    const note = followed ? `<span class="fest-favorites">★ ${tr('其中 '+followed+' 位是你收藏的导演',followed+' of your favorite directors')}</span>` : '';
    const contents = `<div class="fest-stills">${images}</div><span class="fest-badge">${badge}</span>
      <div><${tag}>${name}</${tag}><p>${festivalDates(meta)} · <span class="place-name">${esc(tr(meta.city,meta.city_en))}</span></p>${note}
      ${detail ? `<a href="${esc(meta.site)}" target="_blank" rel="noopener">${tr('电影节官网','Festival website')} ↗</a>` :
        `<strong>${meta.films}${tr(' 部影片',' films')}　${meta.listed}${tr(' 位手册导演',meta.listed === 1 ? ' indexed director' : ' indexed directors')} →</strong>`}</div>`;
    return detail ? `<div class="fest-banner">${contents}</div>` :
      `<a class="fest-banner" href="${esc(listURL('tab','fest'))}&amp;festival=${encodeURIComponent(meta.id)}">${contents}</a>`;
  }
  let keyIndex = null; // festival film k → library index
  function programmeCard(f) {
    const ids = f.d || [];
    const title = tr(f.zh || f.title, f.title);
    const original = f.orig || f.title;
    const src = f.bd ? 'w780'+f.bd : f.p && 'w500'+f.p; // Prefer landscape stills in the grid.
    const image = src ? `<img class="${f.bd ? 'still' : 'poster-only'}" loading="lazy" alt="" src="https://image.tmdb.org/t/p/${esc(src)}">` : '';
    const directors = pickDirectors({favoriteMarks:true,di:ids, d:(f.director || '').replaceAll(', ', ' / ')});
    keyIndex ??= new Map(ix.data.films.map((x, i) => [keyFor(x), i]));
    const fi = f.k ? keyIndex.get(f.k) : null;
    return `<article class="programme-card"><span class="programme-art"><i aria-hidden="true">${esc(title)}</i>${image}</span>
      <div><h4>${fi != null ? `<button class="fest-film" data-film="${fi}">${esc(title)}</button>` : esc(title)}</h4>${original !== title ? '<em>'+esc(original)+'</em>' : ''}
      <p>${directors}</p>${ids.map(i=>festivalHistory(i,ids.length>1)).join('')}</div></article>`;
  }
  function programmeSection(name, films, highlight) {
    const content = highlight ? `<div class="programme-grid">${films.map(programmeCard).join('')}</div>` :
      `<ul class="programme-list">${films.map(f => `<li><strong>${esc(tr(f.zh || f.title,f.title))}</strong>
        ${f.director ? '<span>'+esc(f.director)+'</span>' : ''}</li>`).join('')}</ul>`;
    return `<details open><summary>${esc(name)} <small>· ${films.length}</small></summary>${content}</details>`;
  }
  function programmeGroup(films, title, highlight) {
    if (!films.length) return '';
    const sections = new Map();
    for (const f of films) {
      const key = f.section || t('festDefault');
      if (!sections.has(key)) sections.set(key,[]);
      sections.get(key).push(f);
    }
    return `<section class="programme${highlight?' highlighted':''}"><h2>${title} · ${films.length}</h2>
      ${[...sections].map(([name,group])=>programmeSection(name,group,highlight)).join('')}</section>`;
  }
  let festivalVersion = 0;
  async function loadFestivals() {
    const version = ++festivalVersion;
    const root = $('#fest-body');
    if (!root.children.length) root.textContent = t('festLoading');
    const index = await cachedFile('data/festivals/index.json');
    if (version !== festivalVersion) return;
    if (!index.length) {
      root.textContent = Array.isArray(index) ? t('festNone') : t('loadFail');
      return;
    }
    const id = new URLSearchParams(location.search).get('festival');
    const meta = index.find(m=>m.id===id);
    if ($('#tab-fest.active')) {
      festivalTitle = meta ? tr(meta.name,meta.name_en || meta.name) : '';
      updateTitle();
    }
    const read = m => cachedFile('data/festivals/'+m.file);
    const credit = `<p class="muted">${tr('海报和剧照来自','Posters and stills from')} <a href="https://www.themoviedb.org/">TMDB</a></p>`;
    if (!meta) {
      // ISO opening dates sort chronologically. Keep undated editions last.
      const ordered = [...index].sort((a,b) => (a.start || '9999-12-31').localeCompare(b.start || '9999-12-31'));
      const cards = await Promise.all(ordered.map(async m=>festivalBanner(m,(await read(m)).films || [],false)));
      if (version === festivalVersion) root.innerHTML = `<div class="archive-title"><h1>${t('tabFest')}</h1></div>${cards.join('')}${credit}`;
      return;
    }
    const fest = await read(meta);
    if (version !== festivalVersion || !$('#tab-fest.active')) return;
    if (!fest.films) { root.textContent = t('loadFail'); return; }
    const hit = fest.films.filter(f=>f.d?.length);

    const note = tr(meta.note,meta.note_en);
    root.innerHTML = `${listLink('tab','fest',tr('← 全部电影节','← All festivals'))}
      ${festivalBanner(meta,fest.films,true)}
      <p class="muted">${note ? esc(note)+' · ' : ''}${fest.url ? `<a href="${esc(fest.url)}">${tr('片单来源','Programme source')} ↗</a>` : ''} <span style="white-space:nowrap">${esc(fest.updated)}</span></p>
      ${festMetrics(fest,hit)}
      <div class="tool-grid" id="festival-tools"></div>
      <div class="explore-row"><div id="fest-scope" class="switches"></div><button id="fold-fest" class="inline-link"></button></div>
      ${batchAction('festival',tr('从当前片目创建片单','Create list from selection'))}
      <div id="programme"></div>${credit}`;
    const params = new URLSearchParams(location.search);
    const tools = $('#festival-tools'), results = $('#programme'), fold = $('#fold-fest');
    const sections = [...new Set(fest.films.map(f=>f.section||t('festDefault')))];
    tools.innerHTML = searchBox(tr('搜索本届影片或导演…','Search this programme…'),params.get('fq')||'') +
      field('section',tr('全部单元','All sections'),sections.map(k=>[k,k]),params.get('section'))+
      field('historyFilter',tr('导演入选记录','Director history'),[['core',tr('手册核心','Core directors')],['annual',t('tagTop10')],['winner',tr('年度第一名','Annual winners')],['recent',tr('近十年入选','Selected in the last decade')]],params.get('historyFilter'));
    const query = tools.querySelector('input'), section = tools.querySelector('select');
    let scope = ['listed','stars','others'].includes(params.get('scope')) ? params.get('scope') : '';
    const captions = [tr('全部','All'),tr('手册导演作品','Indexed directors'),tr('★ 收藏导演作品','★ Favorite directors'),tr('其他入选影片','Other selections')];
    function foldLabel() {
      fold.textContent = results.querySelector('details[open]') ? tr('收起全部','Collapse all') : tr('展开全部','Expand all');
    }
    fold.onclick = ()=>{
      const open = !results.querySelector('details[open]');
      results.querySelectorAll('details').forEach(el=>el.open=open);
      foldLabel();
    };
    results.addEventListener('toggle',foldLabel,true);
    function render() {
      const q = M.norm(query.value);
      const historyFilter=tools.querySelector('[name=historyFilter]').value;
      const filtered = fest.films.filter(f=>
        (!historyFilter || f.d?.some(i=>festivalTest(i,historyFilter))) &&
        (!section.value || (f.section||t('festDefault'))===section.value) &&
        (!q || [f.zh,f.title,f.orig,f.director,...(f.d||[]).flatMap(i=>{
          const d=ix.data.directors[i];
          return [d.name,d.en,d.native,...(d.alt||[])];
        })].some(x=>x && M.norm(x).includes(q))));
      const listed = filtered.filter(f=>f.d?.length), rest = filtered.filter(f=>!f.d?.length);
      const favorite = f=>f.d.some(i=>favorites.has(i));
      const featured = listed.filter(favorite);
      const ordered = featured.concat(listed.filter(f=>!favorite(f)));
      $('#fest-scope').innerHTML = ['', 'listed','stars','others'].map((key,i)=>
        `<button data-scope="${key}" aria-pressed="${key===scope}">${captions[i]} · ${[filtered,listed,featured,rest][i].length}</button>`).join('');
      results.innerHTML = ((scope==='others'?'':programmeGroup(scope==='stars'?featured:ordered,scope==='stars'?captions[2]:tr('手册导演作品','Films by indexed directors'),true)) +
        (scope==='listed'||scope==='stars'?'':programmeGroup(rest,captions[3],false))) || '<p>'+t('emptySearch')+'</p>';
      festivalPool=scope==='stars'?featured:scope==='others'?rest:scope==='listed'?ordered:ordered.concat(rest);
      const bulk=root.querySelector('[data-collect=festival]');
      bulk.disabled=!festivalPool.length;
      fold.hidden = !results.querySelector('details');
      foldLabel();
      setURL({fq:query.value,section:section.value,scope,historyFilter});
    }
    tools.oninput = render;
    $('#fest-scope').onclick = e=>{
      if (e.target.hasAttribute('data-scope')) { scope=e.target.dataset.scope; render(); }
    };
    render();
    root.querySelectorAll('.fest-people-wrap.folded').forEach(setFold);
  }

  function filmFilter(key, value, label, period) {
    const params = new URLSearchParams({bm:'f', [key]:value, lang:L.lang});
    if (period) params.set('period', period);
    return `<a href="?${esc(params.toString())}">${esc(label)}</a>`;
  }
  // Archive features. All film and director references resolve against the live index.
  const topicURL=(topic,params={})=>'?'+new URLSearchParams({tab:'stats',topic,lang:L.lang,...params});
  const topicLink=(key,label,params)=>`<a href="${esc(topicURL(key,params))}">${esc(label)} ↗</a>`;
  const topicNames=()=>({first:tr('历年第一名','Annual winners'),era:tr('主编时期','Editorial eras'),
    country:tr('国家与地区','Production countries'),pair:tr('导演对比','Compare directors')});
  const topicNav=(active='')=>`<nav class="topics topic-navigation" aria-label="${tr('统计专题','Statistics topics')}">${Object.entries(topicNames()).map(([k,v])=>`<a href="${esc(topicURL(k))}" ${k===active?'aria-current="page"':''}>${esc(v)}</a>`).join('')}</nav>`;
  const filmAt=i=>ix.data.films[i];
  const works=i=>(ix.filmsOf[i]||[]).map(filmAt).filter(selected);
  const annualOf=f=>(f.r||[]).filter(annualRank);
  const labelFor=(group,k)=>filmNames[group]?.[k]?.[tr(0,1)]||k;
  const countBy=keys=>{
    const m=new Map();
    for(const k of keys) m.set(k,(m.get(k)||0)+1);
    return [...m].sort((a,b)=>b[1]-a[1]);
  };
  const charts=(...parts)=>'<div class="topic-charts">'+parts.join('')+'</div>';
  const facts20=rows=>`<div class="topic-facts">${rows.map(([k,v])=>`<div><strong>${esc(v)}</strong>${esc(k)}</div>`).join('')}</div>`;
  const filmButton=i=>`<button class="author" data-film="${i}">${esc(movieName(filmAt(i)))}</button>`;
  function nominations(films) {
    return films.flatMap(f=>annualOf(f).map(r=>({...r,i:dbIndex.get(String(f.db))}))).sort((a,b)=>b.y-a.y);
  }
  function winners(entries,showRank=false) {
    return `<div class="grid winners">${entries.map(r=>`<div><span>${listLink('top10',r.y,r.y+(showRank?' · #'+r.n:'')+(r.tie?tr(' · 并列',' · Tie'):''))}</span>${filmRow(r.i)}<small class="muted">${esc((filmAt(r.i).c||[]).map(k=>labelFor('countries',k)).join(' / '))}</small></div>`).join('')}</div>`;
  }
  function firstPage(u) {
    const rows=nominations(selectedFilms).filter(r=>r.n===1 && r.i!=null);
    const decades=[...new Set(rows.map(r=>Math.floor(r.y/10)*10))];
    const d=+u.get('dec'), compact=u.get('layout')==='list';
    const shown=rows.filter(r=>!d||r.y>=d&&r.y<d+10);
    const links=(dec,list)=>topicURL('first',{...(dec?{dec}:{}),...(list?{layout:'list'}:{})});
    const choice=(href,label,active)=>`<a href="${esc(href)}" ${active?'aria-current="page"':''}>${label}</a>`;
    const missing=spanYears(Math.min(...annualLists.keys()),Math.max(...annualLists.keys())).filter(y=>!annualLists.has(y));
    return `<p class="eyebrow">LES NUMÉROS UN</p><h1>${topicNames().first}</h1>
      <p class="muted">${tr('按榜单年份排列，保留并列。未评选或暂无榜单资料的年份','By poll year, including ties. No poll or no records for')} · ${missing.join(', ')}</p>
      <nav class="topics winner-decades" aria-label="${tr('按年代筛选','Filter by decade')}">${[0,...decades].map(n=>choice(links(n,compact),n?n+'s':tr('全部','All'),n===d)).join('')}</nav>
      <div class="explore-row winner-tools"><nav class="topics winner-layout" aria-label="${tr('显示方式','Layout')}">${choice(links(d,false),tr('网格','Grid'),!compact)}${choice(links(d,true),tr('列表','List'),compact)}</nav>
      <div class="winner-actions"><button class="inline-link" data-first-save>${tr('全部加入想看','Save selection')} ＋</button>${batchAction('winners',tr('加入片单','Add to list'))}</div></div>
      <div id="first-wall">${compact?shown.map(r=>`<div class="first-row">${listLink('top10',r.y,r.y+(r.tie?tr(' 并列',' tie'):''))}${compactFilm(r.i)}</div>`).join(''):winners(shown)}</div>`;
  }
  const firstIds=()=>[...document.querySelectorAll('#first-wall [data-film]')].map(el=>+el.dataset.film);
  function featurePage(kind,u) {
    const byEra=kind==='era';
    const choices=byEra?eras.map(([key,years])=>[key,years+' · '+key]):countBy(selectedFilms.flatMap(f=>f.c||[])).map(([k])=>[k,labelFor('countries',k)]);
    const key=choices.find(([k])=>k===u.get('key'))?.[0]||(byEra?'Delorme':'JP');
    const pos=eras.findIndex(a=>a[0]===key), era=eras[pos];
    const pool=selectedFilms.filter(f=>(byEra?f.p:f.c)?.includes(key));
    const people=countBy(pool.flatMap(f=>f.d));
    const rows=nominations(pool);
    const titles=[...pool].filter(f=>f.img).sort((a,b)=>(Math.min(...annualOf(a).map(x=>x.n),99)-Math.min(...annualOf(b).map(x=>x.n),99)) || b.year-a.year).slice(0,6);
    const counts=byEra?countBy(pool.flatMap(f=>f.c||[])):eras.map(([k])=>[k,pool.filter(f=>f.p.includes(k)).length]);
    const previous=pos>0?selectedFilms.filter(f=>f.p.includes(eras[pos-1][0])):[];
    const earlier=new Set(selectedFilms.filter(f=>eras.slice(0,pos).some(([k])=>f.p.includes(k))).flatMap(f=>f.d));
    const fresh=people.filter(([i])=>!earlier.has(i));
    const diff=pool.length-previous.length;
    const years=countBy(pool.filter(f=>f.year).map(f=>Math.floor(f.year/10)*10)).sort((a,b)=>a[0]-b[0]);
    return `<div class="topic-select">${field(kind,topicNames()[kind],choices,key)}</div>
      <div class="topic-lead"><div><div class="eyebrow">${byEra?era[1]:tr('制片国家 / 地区 · 含合拍片','Production country · including co-productions')}</div>
      <h1>${esc(byEra?eraNames[key]:labelFor('countries',key))}</h1>
      <p>${byEra?esc(era[tr(2,3)]):tr('按制片地区统计，导演可来自其他国家。','Based on production credits, regardless of director nationality.')}</p>
      ${filmFilter(byEra?'period':'production',key,tr('浏览全部影片 →','Browse all films →'))}</div></div>
      ${facts20([[tr('影片','Films'),pool.length],[tr('导演','Directors'),people.length],[t('tagTop10'),new Set(rows.map(x=>x.i)).size]])}
      <h2>${tr('代表作品','Highlights')}</h2><div class="more-films">${titles.map(f=>filmRow(recordIds.get(filmKey(f)))).join('')}</div>
      ${charts(ranking(tr('入选最多的导演','Leading directors'),people.slice(0,10)),
        statBars(byEra?tr('制片地区 · 含合拍片','Production countries'):topicNames().era,counts.slice(0,10),k=>topicLink(byEra?'country':'era',byEra?labelFor('countries',k):k,{key:k})))}
      ${byEra?`<h2>${tr('首次出现在时期片单','First appearances in era lists')} · ${fresh.length}</h2>
        <p class="muted">${tr('仅比较七份时期片单的收录顺序，含重评作品。','Based on the order of the seven era lists, including retrospectives.')}</p>
        ${pos>0?`<p>${topicLink('era',eras[pos-1][0],{key:eras[pos-1][0]})} · ${tr('与上一时期相比，影片数变化','Change in film count from previous era')} ${diff>0?'+':''}${diff}</p>`:''}
        <details><summary>${tr('查看导演','Show directors')}</summary><div class="topic-links">${fresh.map(([i])=>directorLink(i)).join('')}</div></details>`:
        statBars(tr('出品年代','Release decade'),years,y=>`<a href="?bm=f&production=${esc(key)}&be=${y}&lang=${L.lang}">${y}s</a>`)}
      ${rows.length?`<h2>${byEra?tr('本时期片单中的年度第一名','Annual winners in this selection'):t('tagTop10')}</h2>${winners(rows.filter(x=>!byEra||x.n===1),!byEra)}`:''}`;
  }

  function comparePage(u) {
    const D=ix.data.directors;
    const find=(k,fallback)=>directorIds.get(u.get(k))??fallback;
    const left=find('left',0),right=find('right',left===0?1:0);
    const pair=[left,right].map(i=>{
      const d=D[i], pool=works(i), ranks=nominations(pool);
      const periods=new Set(pool.flatMap(f=>f.p));
      const first=ranks.at(-1)?.y, best=Math.min(...ranks.map(r=>+r.n));
      const labels=[tr('中好评影片','Selected films'),tr('年度十佳次数','Annual placements'),tr('首次入选年度十佳','First annual placement'),
        tr('最高名次','Best rank'),tr('主编时期数','Editorial eras'),tr('Allociné 四星 / 五星','Allociné 4★ / 5★')];
      const values=[pool.length,ranks.length,first||'—',isFinite(best)?'#'+best:'—',periods.size,d.s4+' / '+d.s5];
      return {i,d,pool,body:`<article>${avatar(d,false,200)}<h2>${directorLink(i)}</h2>
        ${labels.map((label,j)=>`<p>${label}<b>${values[j]}</b></p>`).join('')}</article>`};
    });
    const years=[...new Set(pair.flatMap(({pool})=>pool.map(f=>f.year).filter(Boolean)))].sort((a,b)=>a-b);
    const peak=Math.max(1,...pair.flatMap(({pool})=>countBy(pool.map(f=>f.year)).map(x=>x[1])));
    return `<h1>${topicNames().pair}</h1><div class="pair20">${pair.map(({i,body},n)=>`<div>
      <label>${tr('导演','Director')} ${n+1}<input type="search" placeholder="${tr('搜索并更换导演','Search to replace')}" data-find="${n}"></label>
      <div class="options20"></div>${body}</div>`).join('')}</div>
      <h2>${tr('作品时间轴','Films by release year')}</h2><p class="muted">${tr('按影片出品年对齐，黄色为其中入选年度十佳的作品。展开年份查看片名。','Aligned by release year. Yellow marks annual Top 10 selections. Expand a year for titles.')}</p>
      <div class="axis20"><div>${directorLink(left)}<span>·</span>${directorLink(right)}</div>
      ${years.map(y=>{
        const sides=pair.map(({pool})=>pool.filter(f=>f.year===y));
        const bar=items=>`<span><i style="width:${items.length/peak*100}%"><b style="width:${items.filter(f=>annualOf(f).length).length/(items.length||1)*100}%"></b></i>${items.length||''}</span>`;
        return `<details><summary>${bar(sides[0])}${y}${bar(sides[1])}</summary><div>${sides.map(items=>`<span>${items.map(f=>filmButton(recordIds.get(filmKey(f)))).join(' · ')||'—'}</span>`).join('<span></span>')}</div></details>`;
      }).join('')}</div>`;
  }
  function renderTopic(root,u) {
    const key=u.get('topic'), title=topicNames()[key];
    const body=key==='pair'?comparePage(u):key==='first'?firstPage(u):featurePage(key,u);
    root.innerHTML=`<div class="feature20"><a href="?tab=stats&lang=${L.lang}">← ${t('tabStats')}</a>${topicNav(key)}${body}${credit()}</div>`;
    document.title=root.querySelector('h1').textContent+' · '+t('title');
    for (const selectedLink of root.querySelectorAll('.topic-navigation [aria-current], .winner-decades [aria-current]')) {
      const strip = selectedLink.parentElement;
      strip.scrollLeft = matchMedia('(max-width: 759px)').matches
        ? selectedLink.getBoundingClientRect().left - strip.getBoundingClientRect().left + strip.scrollLeft - (strip.clientWidth - selectedLink.offsetWidth) / 2
        : Math.max(0, selectedLink.offsetLeft - 12);
    }
    const select=root.querySelector('.topic-select select');
    const lead=root.querySelector('.topic-lead');
    if (lead && select) cachedFile('data/stills.json').then(({base,stills})=>{
      if (!lead.isConnected || !stills) return;
      const row=stills.find(([id])=>{
        const f=filmAt(dbIndex.get(String(id)));
        return f && selected(f) && f[key==='era'?'p':'c']?.includes(select.value);
      });
      if (!row) return;
      const i=dbIndex.get(String(row[0])), f=filmAt(i);
      const button=document.createElement('button'), image=new Image();
      button.dataset.film=i;
      image.alt='';
      button.append(image, movieName(f)+' · '+f.year+' · TMDB');
      image.onload=()=>{if (lead.isConnected) lead.append(button);};
      image.src=base+'w780'+row[1];
    });
    if (select) select.onchange=()=>{if(select.value) navigateIndex(topicURL(key,{key:select.value}));};
    const save=root.querySelector('[data-first-save]');
    if (save) save.onclick=()=>saveGroup(firstIds());
    for(const input of root.querySelectorAll('[data-find]')) input.oninput=()=>{
      const q=M.norm(input.value), n=+input.dataset.find;
      const pair=[...root.querySelectorAll('.pair20 h2 button')].map(b=>ix.data.directors[b.dataset.director].name);
      const found=q?ix.data.directors.filter(d=>!pair.includes(d.name)&&[d.name,d.en,d.native,...(d.alt||[])].some(v=>v&&M.norm(v).includes(q))).slice(0,8):[];
      input.parentElement.nextElementSibling.innerHTML=found.map(d=>topicLink('pair',esc(L.dname(d)[0]),{left:n?pair[0]:d.name,right:n?d.name:pair[1]})).join('');
    };
  }

  // One vote per linked title, editor and annual poll. Exclude decade polls and special mentions.
  const annualPicks=items=>items.filter(p=>annualRank(p)&&dbIndex.has(String(p.db)));
  function editorProfile(data,name) {
    const items=annualPicks(data.picks[name]);
    if(!items.length) return '';
    const films=items.map(p=>filmAt(dbIndex.get(String(p.db))));
    const ids=new Set(items.map(p=>String(p.db)));
    const comparable=items.filter(p=>annualLists.has(+p.y));
    const overlap=comparable.filter(p=>annualLists.get(+p.y).includes(dbIndex.get(String(p.db))));
    const other=[...new Set(comparable.filter(p=>!overlap.includes(p)).map(p=>dbIndex.get(String(p.db))))];
    const similar=Object.entries(data.picks).filter(([e])=>e!==name).map(([e,list])=>{
      const set=new Set(annualPicks(list).map(p=>String(p.db)));
      const n=[...set].filter(k=>ids.has(k)).length;
      return [e,n,Math.round(100*n/(ids.size+set.size-n))];
    }).filter(x=>x[1]).sort((a,b)=>b[2]-a[2]||b[1]-a[1]).slice(0,6);
    const group=(k,dict,title)=>statBars(title,countBy(films.flatMap(f=>f[k]||[])).slice(0,5),v=>esc(labelFor(dict,v)));
    return `<details class="profile20"><summary>${tr('选片档案','Selection profile')} · ${items.length}</summary>
      <p>${tr('只计已关联的年度个人榜前十名。制片地区和类型可多选。与同年正式十佳重合','Linked annual ranks 1–10 only. All production countries and genres count. Same-year official overlap')} · ${overlap.length} / ${comparable.length} ${comparable.length?'('+Math.round(100*overlap.length/comparable.length)+'%)':''}</p>
      ${charts(ranking(tr('常选导演','Frequent directors'),countBy(films.flatMap(f=>f.d)).slice(0,6)),group('c','countries',tr('制片地区','Production countries')),group('g','genres',tr('类型','Genres')))}
      <h3>${tr('选片相近的编辑','Editors with similar selections')}</h3><p class="muted">${tr('共同影片数及其占双方全部去重影片的比例，不限同年。','Shared films as a fraction of all distinct films picked by either editor, across years.')}</p>
      <div class="topic-links">${similar.map(([e,n,p])=>`<a href="?editor=${encodeURIComponent(name)}&compare=${encodeURIComponent(e)}&lang=${L.lang}">${esc(e)} · ${n} (${p}%)</a>`).join('')}</div>
      <details><summary>${tr('未进同年正式十佳','Outside the official list that year')} · ${other.length}</summary><div class="topic-links">${other.map(filmButton).join('')}</div></details></details>`;
  }
  async function directorNetwork(el,i) {
    if (!el.open || el.dataset.ready) return;
    el.dataset.ready='1';
    const target=el.querySelector('div');
    const data=await cachedFile('data/editors.json');
    if(!target.isConnected) return;
    const ids=new Set(ix.filmsOf[i]);
    const years=[], editors=[];
    for(const [e,list] of Object.entries(data.picks||{})) {
      const picks=annualPicks(list).filter(p=>ids.has(dbIndex.get(String(p.db))));
      if(picks.length) editors.push([e,picks.length]);
      years.push(...new Set(picks.map(p=>p.y)));
    }
    const periods=countBy(works(i).flatMap(f=>f.p));
    target.innerHTML=`<p class="muted">${tr('个人榜统计限已关联年度前十名，含仅入选个人榜的影片。时期只计中好评片单。','Linked annual ranks 1–10, including personal picks only. Era counts use the main selection.')}</p>`+
      charts(statBars(tr('编辑选片次数','Picks by editor'),editors.sort((a,b)=>b[1]-a[1]).slice(0,8),e=>listLink('editor',e,esc(e))),
        statBars(topicNames().era,periods,k=>topicLink('era',k,{key:k})),
        statBars(tr('同年选片的编辑人数','Distinct editors by year'),countBy(years).filter(x=>x[1]>1).slice(0,8),y=>annualLists.has(+y)?listLink('top10',y,y):y));
  }

  function shareTools(title,line,id='') {
    return `<div class="routes share20" data-title="${esc(title)}" data-line="${esc(line)}" data-ref="${esc(id)}">
      <button data-copy20>${tr('复制分享文案','Copy share text')}</button>
      <button data-card20>${tr('保存分享卡','Save share card')}</button>
      ${id?`<button data-report20>${tr('反馈此条目','Report an error')} ↗</button>`:''}</div>`;
  }
  function drawShare(canvas,title,line) {
    canvas.width=1200;canvas.height=630;
    const c=canvas.getContext('2d');
    c.fillStyle='#ffd421';c.fillRect(0,0,1200,630);
    c.fillStyle='#181711';c.fillRect(68,126,1064,3);c.fillRect(68,512,1064,3);
    c.font='bold 40px Georgia, serif';c.fillText('Cahiers du Répertoire',68,91);
    c.textAlign='right';c.fillText('手册名录',1132,91);c.textAlign='left';
    let lines;
    for(let size=96;size>=36;size-=4) {
      c.font='bold '+size+'px Georgia, serif';
      lines=[''];
      for(const char of title) {
        if(c.measureText(lines.at(-1)+char).width>1060) lines.push('');
        lines[lines.length-1]+=char;
      }
      if(lines.length*size*1.15<=264) break;
    }
    const step=Math.min(110,264/lines.length);
    lines.forEach((l,i)=>c.fillText(l,68,322+(i-(lines.length-1)/2)*step,1064));
    c.font='32px system-ui';c.fillText(line,68,473,1064);
    c.font='26px system-ui';c.fillText('nathanzhe.github.io/cahiers-du-repertoire',68,579);
  }
  document.addEventListener('click',async e=>{
    const b=e.target.closest('.share20 button');
    if (!b) return;
    const {title,line,ref}=b.parentElement.dataset;
    const current=new URL(location.href), target=new URL(location.pathname,location.origin);
    const key=ref ? (current.searchParams.has('director')?'director':'film') : 'top10';
    if (current.searchParams.has(key)) target.searchParams.set(key,current.searchParams.get(key));
    if (L.lang==='en') target.searchParams.set('lang','en');
    const url=target.href;
    if (b.hasAttribute('data-copy20')) {
      const text=[title,line,'— '+t('title'),url].join('\n');
      try {await navigator.clipboard.writeText(text);notice(t('copied'));}
      catch {prompt(tr('请复制','Copy'),text);}
    } else if(b.hasAttribute('data-card20')) {
      const a=document.createElement('a'), canvas=document.createElement('canvas');
      drawShare(canvas,title,line);
      a.href=canvas.toDataURL();a.download='cahiers-card.png';a.click();
    } else {
      const kinds=tr(['片名或姓名','导演归属','年份','图片','收录遗漏','其他'],['Title or name','Director credit','Year','Artwork','Missing entry','Other']);
      showPicker(tr('反馈此条目','Report an error'),`<p>${esc(title)}</p>${field('issue',tr('选择错误类型','Issue type'),kinds.map(x=>[x,x]))}
        <p>${tr('下一步打开 GitHub，补充说明后由你提交。','Review and submit the issue on GitHub.')}</p>`,data=>{
          const params=new URLSearchParams({title:'['+(data.get('issue')||kinds.at(-1))+'] '+title,body:[title,ref,url,'',tr('更正内容与来源','Correction and source')].join('\n')});
          window.open(repository+'/issues/new?'+params,'_blank','noopener');
        });
    }
  });
  function festivalTest(i,kind) {
    const d=ix.data.directors[i];
    if (kind==='core') return d.tier==='核心';
    if (kind==='recent') return d.recent>0;
    if (kind==='annual') return d.top10>0;
    return works(i).some(f=>annualOf(f).some(r=>r.n===1));
  }
  function festivalHistory(i,multiple) {
    const d=ix.data.directors[i], last=works(i).sort((a,b)=>b.year-a.year)[0];
    return `<div class="fest-history">${multiple?directorLink(i):''} ${badge(d)} ${tr('入选 '+d.n+' 部 · 十佳 '+d.top10+' 次',d.n+(d.n===1?' film':' films')+' · Top 10 ×'+d.top10)}
      ${last?`<br>${tr('最近作品','Latest film')} · ${filmButton(recordIds.get(filmKey(last)))} ${esc(last.year)}`:''}</div>`;
  }
  function dataStatus(years,editors,fest) {
    const count=selectedFilms.length;
    const pct=n=>n+' / '+count+' · '+(100*n/count).toFixed(1)+'%';
    const gap=spanYears(Math.min(...years),Math.max(...years)).filter(y=>!years.includes(y));
    const staff=editors.editors||[];
    return `<section class="status20"><div class="eyebrow">DATA · ${esc(ix.data.version)}</div>
      <h2>${tr('资料覆盖与更新','Coverage and updates')}</h2>
      <p>${t('bmFilm')} ${count} · ${t('bmDir')} ${ix.data.directors.length}</p>
      <p>${tr('海报','Posters')} · ${pct(selectedFilms.filter(f=>f.img).length)}</p>
      <button class="inline-link" id="check-synopsis">${tr('核算简介覆盖率（按需读取全部简介分片）','Calculate synopsis coverage (loads all synopsis files)')}</button>
      <p>${t('tagTop10')} · ${years.length} ${tr('份年度榜，未评或资料暂缺','polls. No poll or missing data')} · ${gap.join(', ')}</p>
      <p>${t('editorsPicks')} · ${staff.length?staff.length+' · '+Math.min(...staff.map(e=>e.from))+'–'+Math.max(...staff.map(e=>e.to)):'—'}</p>
      <p>${t('tabFest')} · ${Array.isArray(fest)?fest.map(f=>`<a href="?tab=fest&festival=${encodeURIComponent(f.id)}&lang=${L.lang}">${esc(tr(f.name,f.name_en))}</a>`).join(' · '):'—'}</p>
      <details><summary>${tr('更新记录','Release notes')}</summary>
      <p>20 · ${tr('主编与地区专题、导演对比、编辑选片档案、分享与纠错','Archive features, director comparisons, editor profiles, sharing and corrections')}</p>
      <p>19 · ${tr('片单管理、相关影片、时间轴导航','List management, related films and timelines')}</p>
      <p>18 · ${tr('自定义片单、导演网格、年份区间','Custom lists, director grid and year ranges')}</p></details></section>`;
  }
  async function checkSynopsis(b) {
    b.disabled=true;
    const pool=selectedFilms.filter(f=>f.ov&&f.db);
    const parts=[...new Set(pool.map(f=>String(f.db).slice(-2)))];
    let done=0,total=0,failed=false;
    async function worker() {
      while(parts.length && b.isConnected) {
        const part=parts.pop();
        const data=await cachedFile('data/overviews/'+part+'.json');
        if(!Object.keys(data).length) failed=true;
        total+=pool.filter(f=>String(f.db).endsWith(part)&&synopsisText(data[f.db]||{})).length;
        b.textContent=tr('正在核算','Checking')+' · '+(++done);
      }
    }
    await Promise.all(Array.from({length:4},worker));
    b.disabled=!failed;
    b.textContent=failed?tr('部分分片未加载，点击重试','Incomplete data. Retry'):tr('可显示简介','Available synopses')+' · '+total+' / '+selectedFilms.length+' · '+(100*total/selectedFilms.length).toFixed(1)+'%';
  }
  function highlight20(root,text) {
    if (!text) return;
    const q=text.toLowerCase();
    for (const el of root.querySelectorAll('.result-heading h2,.result-heading .original,.movie strong,.dhead .author,.dhead .alt,#sugg [data-k] span')) {
      const node=el.firstChild;
      if (node?.nodeType!==3) continue;
      const at=node.data.toLowerCase().indexOf(q);
      if(at<0) continue;
      const mark=document.createElement('mark');
      mark.textContent=node.data.slice(at,at+text.length);
      node.replaceWith(node.data.slice(0,at),mark,node.data.slice(at+text.length));
    }
  }
  function matched20(q,r) {
    const fields=r.films.length===1?(()=>{
      const f=filmAt(r.films[0]);return [[f.zh,tr('中文片名','Chinese title')],[f.orig,tr('原名','Original title')],[f.en,tr('英文片名','English title')]];
    })():r.directors.length===1?(()=>{
      const d=ix.data.directors[r.directors[0]];
      return [[d.en,tr('英文名','English name')],[d.native,tr('原名','Native name')],[d.name,tr('中文名','Chinese name')],...(d.alt||[]).map(a=>[a,tr('别名','Alias')])];
    })():[];
    const found=fields.find(([value])=>value&&M.norm(value)===M.norm(q.text));
    return found?`<p class="muted">${tr('匹配依据','Matched by')} · ${found[1]}</p>`:'';
  }
  function nearby20(q) {
    const word=M.norm(q.text);
    if(word.length<2) return '';
    const prefix=word.slice(0,Math.max(1,Math.min(4,word.length-1)));
    const near=(...names)=>names.some(x=>x&&M.norm(x).startsWith(prefix));
    const dirs=ix.data.directors.flatMap((d,i)=>near(d.en,d.name,d.native)?[i]:[]).slice(0,3);
    const films=ix.data.films.flatMap((f,i)=>near(f.zh,f.en,f.orig)?[i]:[]).slice(0,4);
    const options=[...dirs.map(directorLink),...films.map(i=>filmButton(i)+' '+esc(filmAt(i).year))];
    return options.length?`<p>${tr('相近条目','Similar entries')}</p><div class="topic-links">${options.join('')}</div>`:'';
  }


  function statBars(title, pairs, label = esc) {
    const max = Math.max(1, ...pairs.map(([,n]) => n));
    return `<section class="stat-bars"><h3>${title}</h3>${pairs.map(([key,n]) =>
      `<div style="--share:${100*n/max}%"><span>${label(key)}</span><b>${number(n)}</b></div>`).join('')}</section>`;
  }
  function ranking(title, pairs) {
    return `<section class="ranking"><h3>${title}</h3><ol>${pairs.map(([i,n],j) =>
      `<li><small>${String(j+1).padStart(2,'0')}</small>${directorLink(i)}<b>${n}</b></li>`).join('')}</ol></section>`;
  }
  function decadeChart(decades) {
    const max = Math.max(...decades.map(d => d.films));
    return `<div class="decade-key">${tr('影片数','Films')} <span>${tr('其中入选年度十佳','Of which Top 10')}</span></div>
      <div class="decades">${decades.map(({decade, films, top10}) =>
        `<div><b>${number(films)}</b><small>${top10}</small>
          <div class="decade-track"><div style="--share:${100*films/max}%"><i style="--share:${100*top10/films}%"></i></div></div>
          <span>${decade}s</span></div>`).join('')}</div>`;
  }
  async function renderStatistics() {
    const root = $('#tab-stats');
    const params=new URLSearchParams(location.search);
    if(Object.hasOwn(topicNames(),params.get('topic'))) return renderTopic(root,params);
    const s = await cachedFile('data/stats.json');
    if(new URLSearchParams(location.search).has('topic')) return;
    if (!s.totals) {
      root.textContent = tr('统计加载失败，请刷新重试。','Statistics unavailable. Please reload.');
      return;
    }
    const a = s.totals;
    const runtime = runtimeLabels();
    const facts = [
      [a.films,tr('影片','Films')], [a.directors,tr('导演','Directors')], [a.countries,tr('国家 / 地区','Countries / regions')],
      [a.top10_films,tr('年度十佳影片','Top 10 films')], [a.stars4,'Allociné 4★'], [a.stars5,'Allociné 5★']
    ];
    const category = (list, group, filter, title, limit = 8) =>
      statBars(title, list[group].slice(0,limit), code =>
        filmFilter(filter, code, filmNames[group]?.[code]?.[tr(0,1)] || code, list.key));
    const countries = (list, limit) => category(list,'countries','production',tr('主要制片国家 / 地区','Primary production countries'),limit);
    root.innerHTML = `<div class="archive-title"><h1>${t('tabStats')}</h1><span>${tr('影片年份','Film years')} · ${a.from}–${a.to}</span></div>
      ${topicNav()}<div class="stat-facts">${facts.map(([n,label])=>`<div><strong>${number(n)}</strong>${label}</div>`).join('')}</div>
      <h2>${tr('影片年代','Films by decade')}</h2>
      <p class="muted">${tr('按影片出品年份统计。《电影手册》1951 年创刊，片单也收录此前的作品。','By film release year. Cahiers du cinéma was founded in 1951 and its selections include earlier films.')}</p>${decadeChart(s.decades)}
      <p class="muted">${tr('1969–1980 年《电影手册》未评选年度十佳，因此 1970 年代的十佳影片很少。','Cahiers published no annual top 10 from 1969 to 1980, so few 1970s films carry a top-10 mark.')}</p>
      <h2>${tr('影片分布','Films in the index')}</h2>
      <p class="muted">${tr('国家与语言仅统计首项，类型可多选。点击名称可浏览所有匹配影片，包括合拍片和多语种影片。','Country and language counts use the first entry. Films may have multiple genres. Links include all matches, including co-productions and multilingual films.')}</p>
      <div class="stat-grid">${countries(s.all)}
        ${category(s.all,'genres','genre',tr('类型','Genres'))}
        ${category(s.all,'languages','language',tr('原始语言','Original languages'))}
      </div>
      <div class="stat-grid">
        ${statBars(tr('已知片长 · 不含剧集','Known runtimes · excluding series'),Object.entries(s.runtime), k=>{
          const key = k === 'feature' ? 'long' : k;
          return filmFilter('runtime',key,runtime[key]);
        })}
        ${statBars(tr('导演分档','Director tiers'),Object.entries(s.tiers),k=>esc(L.tier(k)))}
        ${statBars(tr('导演所在大洲','Directors by continent'),s.continents,k=>esc(L.continent(k)))}
      </div>
      <h2>${tr('主编时期','Editorial eras')}</h2>
      ${s.periods.map((p,i)=>`<article class="stat-era">
        <div><small>${String(i+1).padStart(2,'0')} / ${s.periods.length}</small><h3>${esc(eraNames[p.key] || p.key)}</h3>
        ${filmFilter('period',p.key,number(p.films)+tr(' 部影片 →',' films →'))}</div>
        ${countries(p,5)}${ranking(tr('入选影片最多的导演','Most selected directors'),p.top_directors.slice(0,5))}</article>`).join('')}
      <h2>${tr('导演排行','Director rankings')}</h2>
      <div class="stat-grid">${ranking(tr('中好评影片最多','Most films'),s.most_films)}
        ${ranking(tr('年度十佳次数最多','Most Top 10 appearances'),s.most_top10)}
        ${ranking(tr('跨越主编时期最多','Most editorial eras'),s.most_periods)}</div>
      <h2>${tr('导演国籍','Directors by nationality')}</h2>
      ${statBars(tr('国家 / 地区','Country / region'),s.director_countries,k=>esc(L.country(k)))}`;
  }

  // Real links allow sharing and opening a new tab. Plain index clicks use history.
  function listURL(key, value) {
    return '?' + key + '=' + encodeURIComponent(value) + '&lang=' + L.lang;
  }
  function listLink(key, value, label) {
    return `<a href="${esc(listURL(key, value))}">${esc(label)}</a>`;
  }
  function listName(year) {
    return /s$/.test(year) ? tr(String(year).slice(0, -1) + ' 年代十佳', year + ' Top 10')
      : year + tr(' 年度十佳', ' Top 10');
  }
  function listNav(active) {
    const items = [
      ['bm', 'd', t('bmDir')],
      ['bm', 'f', t('bmFilm')],
      ['top10', 'latest', tr('年度十佳', 'Top 10')],
      ['editors', 1, t('editorsPicks')]
    ];
    return items.map(([key, value, label]) => {
      const mode = key === 'bm' ? value : key;
      const current = mode === active ? ' aria-current="page"' : '';
      const data = key === 'bm' ? ` data-m="${value}"` : '';
      return `<a href="${esc(listURL(key, value))}"${data}${current}>${esc(label)}</a>`;
    }).join('');
  }
  function directorLink(i) {
    return `<button class="author" data-director="${i}">${esc(L.dname(ix.data.directors[i])[0])}</button>`;
  }
  function pickDirectors(item) {
    const ids = (item.di || []).filter(i => Number.isInteger(i) && ix.data.directors[i]);
    if (!ids.length) return esc(item.d);
    const names = ids.map(i=>(item.favoriteMarks && favorites.has(i) ? '<span class="fest-star">★</span> ' : '') + directorLink(i));
    // Keep unmatched co-directors as plain credits, even if their names resemble indexed names.
    const credits = (item.d || '').split(/\s+\/\s+/).filter(Boolean);
    if (credits.length > ids.length) {
      for (const name of credits) {
        if (!ids.includes(M.directorByName(ix, name))) names.push(esc(name));
      }
    }
    return shortCredits(names);
  }
  let dbIndex, listRequest = 0;
  const byRank = (a,b) => (a.n === 'sp' ? Infinity : a.n) - (b.n === 'sp' ? Infinity : b.n);
  function pickNote(item) {
    if (item.gi > 0) return '';   // one note per pick, under its first film
    const also = item.also?.length ? tr('同一条还选了：', 'Also in this pick: ') + item.also.map(esc).join(tr('；', '; ')) : '';
    return [item.gi === 0 && item.t ? tr('这一条选了 ' + item.gn + ' 部：', 'One pick, ' + item.gn + ' titles: ') + esc(item.t) : '',
      also, item.note ? esc(tr(item.note, item.note_en || item.note)) : ''].filter(Boolean).map(x => '<small class="pick-note">' + x + '</small>').join('');
  }
  function listRow(item) {
    const fi = dbIndex.get(String(item.db));
    const f = ix.data.films[fi];
    const rank = item.gi > 0 ? '<small>' + tr('同上', 'same pick') + '</small>' : item.n === 'sp' ? '<small>' + tr('特别提及', 'Special mention') + '</small>'
      : esc(item.n) + (item.tie ? '<small>' + tr('并列','tie') + '</small>' : '');
    const number = '<div class="place">' + rank + '</div>';
    if (item.kind === 'dir') {
      // The editor picked a director (or a retrospective), not a film called by that name.
      const ids = (item.di || []).filter(i => ix.data.directors[i]);
      const name = tr(item.pn, item.pn_en) || item.t;
      const what = {works:tr('选的是这位导演的作品，没有指明哪一部','The director’s work, no single film named'),
        tvwork:tr('选的是电视作品','Television work'), focus:tr('选的是导演专题','A programme devoted to the director')}[item.tg];
      if (!ids.length) return `<li class="unlinked pick-dir">${number}<span class="pick-faces">${avatar({name,ti:item.pi}, false, 112)}</span>
        <div><b class="pick-name">${esc(name)}</b><span class="kind-tag">${item.tg === 'tvwork' ? tr('电视作品','Television') : tr('导演','Director')}</span>
        <small>${what}</small>${pickNote({...item, note:item.tg === 'focus' ? item.note : ''})}</div></li>`;
      return `<li class="unlinked pick-dir">${number}<span class="pick-faces">${ids.map(i => avatar(ix.data.directors[i], false, 112)).join('')}</span>
        <div>${ids.length ? ids.map(directorLink).join(tr('、', ', ')) : esc(item.t)}
        <small>${tr('选的是导演，不是某一部影片', 'A director, not a single film')}</small>${pickNote(item)}</div></li>`;
    }
    if (!f) {
      const credits = pickDirectors(item);
      if (item.tg === 'blank') return `<li class="unlinked">${number}<div class="muted">${tr('原表此处空缺','Left blank in the source')}</div></li>`;
      const tag = {ads:tr('广告片','Commercials'), mv:tr('音乐录像','Music videos')}[item.tg];
      return `<li class="unlinked">${number}<div><b class="pick-name">${esc(item.t)}</b>${tag ? '<span class="kind-tag">' + tag + '</span>' : ''}
        ${credits ? '<small>' + credits + '</small>' : ''}${pickNote(item)}</div></li>`;
    }
    const title = movieName(f);
    // A right-to-left title would otherwise swap places with the year.
    const orig = /[\u0590-\u08ff]/.test(f.orig) ? '\u2067' + f.orig + '\u2069' : f.orig;
    const subtitle = [f.orig !== title && orig, f.year].filter(Boolean).join(' · ');
    const directors = filmCredits(f);
    return `<li${item.gi > 0 ? ' class="joint"' : ''}>${number}
      <button class="list-art" data-film="${fi}" aria-label="${esc(title)}"><span class="art"><i aria-hidden="true">${esc(title)}</i>${poster(f)}</span></button>
      <div><button class="list-title" data-film="${fi}">${esc(title)}</button>${pickBadge(f)}
      ${subtitle ? '<div class="original">' + esc(subtitle) + '</div>' : ''}
      ${directors.length ? '<div class="list-by">' + directors + '</div>' : ''}${pickNote(item)}</div>${saveButton(fi)}</li>`;
  }
  function refreshAnnual() {
    for (const button of document.querySelectorAll('#official [data-save-group]')) {
      const ids=[...button.parentElement.nextElementSibling.querySelectorAll('[data-save]')].map(b=>+b.dataset.save);
      const n=ids.filter(i=>!saved.has(keyFor(ix.data.films[i]))).length;
      button.disabled=!n;
      button.textContent=n?tr('＋ 将'+button.dataset.saveGroup+'加入想看 · '+n,'+ Save '+button.dataset.saveGroup+' · '+n):tr('✓ 已全部加入想看','✓ All saved');
      button.onclick=()=>saveGroup(ids);
    }
  }
  function groupBar(label='') {
    return `<div class="routes group-actions">${label?`<button class="ghost" data-save-group="${label}"> </button>`:''}${batchAction('ranked')}</div>`;
  }
  function ranked(items, officialYear = false) {
    const sorted = [...items].sort(byRank);
    const top = officialYear===true ? sorted.filter(x => x.n <= 10) : sorted;
    const ext = officialYear===true ? sorted.filter(x => x.n > 10) : [];
    return groupBar(officialYear===true?tr('年度十佳','annual Top 10'):officialYear==='decade'?tr('年代十佳','decade Top 10'):'') + '<ol class="ranked">' + top.map(listRow).join('') + '</ol>' + (ext.length ?
      '<h2>' + tr('扩展十佳', 'Extended Top 10') + '</h2><p class="muted">' +
      tr('《电影手册》当年榜单中排在十佳之后的影片。', 'Films ranked after the Top 10 in that year\'s Cahiers list.') + '</p>' +
      groupBar(tr('扩展十佳','extended list')) + '<ol class="ranked">' + ext.map(listRow).join('') + '</ol>' : '');
  }
  // Shared ruler: scrolling previews years; committing a drag changes the view once.
  const spanYears = (a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
  function ruler(keys,annual=false) {
    const years = annual ? spanYears(+keys[0],+keys.at(-1)).map(String) : keys;
    return `<div class="ruler" role="group" aria-label="${tr('时间轴','Timeline')}">${years.map(y=>{
      const gap = !keys.includes(y);
      return `<button data-year="${esc(y)}" title="${esc(gap ? y+tr(' · 没有榜单',' · No list') : listName(y))}"
        ${gap?'disabled':''}>${esc(y)}</button>`;
    }).join('')}</div>`;
  }
  // The notes on a list float over it: a click elsewhere, or Esc, puts them away.
  document.addEventListener('click', e => {
    const open = !phoneScreen.matches && $('.list-guide[open]');
    if (open && !open.contains(e.target)) open.open = false;
  });
  document.addEventListener('keydown', e => {
    const open = e.key === 'Escape' && !phoneScreen.matches && $('.list-guide[open]');
    if (open) { open.open = false; open.firstElementChild.focus(); }
  });
  function fadeEdges(bar) {
    function edges() {
      bar.classList.toggle('has-before',bar.scrollLeft>1);
      bar.classList.toggle('has-after',bar.scrollLeft+bar.clientWidth<bar.scrollWidth-1);
    }
    edges();
    bar.addEventListener('scroll',edges,{passive:true});
  }
  function wireRuler(bar,value,commit,preview) {
    const buttons = [...bar.children];
    let drag, timer, manual=false, active, suppressClick=false, touching=false;
    const enabled = ()=>buttons.filter(b=>!b.disabled && !b.hidden);
    const center = b=>b.offsetLeft + b.offsetWidth/2 - bar.clientWidth/2;
    function mark(y,align=true) {
      active = buttons.find(b=>b.dataset.year===y);
      buttons.forEach(b=>b.setAttribute('aria-pressed',b===active));
      if (active && align) {
        manual=false;
        bar.scrollLeft=center(active);
      }
    }
    mark(value);
    function nearest() {
      return enabled().reduce((best,b)=>!best || Math.abs(center(b)-bar.scrollLeft)<Math.abs(center(best)-bar.scrollLeft)?b:best,null);
    }
    function settle() {
      if (!bar.isConnected || drag || touching || !manual) return;
      manual=false;
      const b=nearest();
      if (b && b!==active) commit(b.dataset.year);
      else if (b) mark(b.dataset.year);
    }
    bar.onscroll=()=>{
      if (!manual) return;
      const b=nearest();
      if (b && preview) preview(b.dataset.year);
      clearTimeout(timer);
      timer=setTimeout(settle,160);
    };
    // Resting a finger on the ruler is not a choice yet.
    bar.ontouchstart=()=>{touching=true;};
    bar.ontouchend=bar.ontouchcancel=()=>{touching=false; clearTimeout(timer); timer=setTimeout(settle,160);};
    bar.onwheel=e=>{if (Math.abs(e.deltaX)>Math.abs(e.deltaY)) manual=true;};
    fadeEdges(bar);
    bar.onpointerdown=e=>{
      if (e.button!==0) return;
      suppressClick=false;
      manual=true;
      if (e.pointerType==='mouse') drag={start:e.clientX,left:bar.scrollLeft};
    };
    bar.onpointermove=e=>{
      if (!drag || !e.buttons) return;
      const dx=drag.start-e.clientX;
      if (Math.abs(dx)>5) {
        drag.moved=true;
        bar.setPointerCapture(e.pointerId);
        bar.scrollLeft=drag.left+dx;
      }
    };
    bar.onpointerup=()=>{
      const moved=drag?.moved;
      drag=null;
      if (moved) { suppressClick=true; settle(); }
    };
    bar.onpointerleave=()=>{if (drag && !drag.moved) drag=null;};
    bar.onpointercancel=()=>{drag=null;};
    bar.onclick=e=>{
      if (suppressClick && e.detail) return;
      manual=false;
      if (e.target.dataset.year) commit(e.target.dataset.year);
    };
    bar.onkeydown=e=>{
      if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const list=enabled(), next=list[list.indexOf(e.target)+(e.key==='ArrowLeft'?-1:1)];
      if (next) { next.focus({preventScroll:true}); commit(next.dataset.year,true); }
    };
    return mark;
  }

  let trackScroll;
  window.addEventListener('scroll',()=>trackScroll?.(),{passive:true});
  function editorTrack(root,groups,comparison=false) {
    const bar=root.querySelector('.ruler');
    if (!bar) return;
    const year=g=>g.dataset.pickYear;
    const dock=bar.closest('.year-dock');
    function jump(y) {
      const group=groups.find(g=>year(g)===y && !g.hidden);
      if (!group) return;
      // A year is a position within the same editor page.
      setURL({year:y});
      group.style.setProperty('--dock-height', dock.offsetHeight+'px');
      const details=group.matches('details')?group:group.querySelector('details');
      details.open=true;
      mark(y);
      group.scrollIntoView({block:'start',behavior:'instant'});
    }
    const mark=wireRuler(bar,year(groups[0]),jump);
    let last;
    trackScroll=()=>{
      if (!bar.isConnected || !root.closest('.active') || dialog.open) return;
      const top = dock.getBoundingClientRect().bottom+28;
      const current=groups.filter(g=>!g.hidden && g.getBoundingClientRect().top<=top).at(-1)||groups.find(g=>!g.hidden);
      if (current && last!==current) { last=current; mark(year(current)); }
    };
    const requested=new URLSearchParams(location.search).get('year');
    if (requested) jump(requested);
    return jump;
  }

  let interval=null;
  function filmTimeline(pool) {
    const root=$('#film-time');
    const counts=new Map();
    for (const i of pool) {
      const f=ix.data.films[i];
      if (!f.year) continue;
      const v=counts.get(f.year)||[0,0];
      v[0]++; if (f.t) v[1]++;
      counts.set(f.year,v);
    }
    const years=[...$('#bf-year').options].slice(1).map(o=>+o.value);
    const min=Math.min(...years), max=Math.max(...years), peak=Math.max(1,...[...counts.values()].map(c=>c[0]));
    const decade=+$('#bf-era').value, exact=+$('#bf-year').value;
    const [lo,hi]=interval || (exact?[exact,exact]:decade?[Math.max(min,decade),Math.min(max,decade+9)]:[min,max]);
    const old=root.querySelector('.distribution');
    const scroll=old?.scrollLeft;
    const focus=root.contains(document.activeElement)?document.activeElement.dataset.tick:null;
    const desc=y=>{
      const [n,tops]=counts.get(y)||[0,0];
      return y+' · '+tr(n+' 部 · 十佳 '+tops,n+' films · Top 10: '+tops);
    };
    const label=exact?String(exact):interval||decade?lo+'–'+hi:tr('全部年份','All years');
    root.innerHTML=`<div class="time-tools"><strong>${label}<select aria-label="${tr('选择年份','Choose year')}">${$('#bf-year').innerHTML}</select></strong>
      <button data-range aria-expanded="${!!interval}">${tr('选择区间','Range')}</button>
      <button data-reset-time>${tr('全部年份 ↺','All years ↺')}</button>
      <output></output></div>
      <div class="distribution"><div class="bars">${spanYears(min,max).map(y=>{
        const h=counts.get(y)?.[0]||0;
        return `<button data-tick="${y}" aria-label="${desc(y)}" title="${desc(y)}" aria-pressed="${!!(interval||decade||exact)&&y>=lo&&y<=hi}"
          tabindex="${y===(exact||hi)?0:-1}"><i style="height:${Math.max(2,h/peak*100)}%"></i>${y%10===0?'<span>'+y+'</span>':''}</button>`;
      }).join('')}</div></div>
      <div class="range-tools" ${interval?'':'hidden'}>${[lo,hi].map((y,i)=>`<label>${i?tr('至','To'):tr('从','From')}
        <input type="number" min="${min}" max="${max}" value="${y}">
        <input type="range" min="${min}" max="${max}" value="${y}"></label>`).join('')}</div>
      <div class="decade-strip">${[...$('#bf-era').options].slice(1).reverse().map(o=>`<button data-era="${o.value}" aria-pressed="${+o.value===decade}">${o.value}s</button>`).join('')}</div>`;
    const scroller=root.querySelector('.distribution'), bars=root.querySelector('.bars'), out=root.querySelector('output');
    scroller.scrollLeft=scroll??scroller.scrollWidth;
    const locate=y=>bars.children[y-min];
    if (focus && locate(+focus)) locate(+focus).focus({preventScroll:true});
    if (exact||interval||decade) scroller.scrollLeft=locate(Math.min(max,Math.max(min,Math.round((lo+hi)/2)))).offsetLeft-scroller.clientWidth/2;
    fadeEdges(scroller);
    fadeEdges(root.querySelector('.decade-strip'));
    const range=root.querySelector('.range-tools');
    function choose(a,b=a,era=false) {
      if (a>b) [a,b]=[b,a];
      interval=a!==b?[a,b]:null;
      $('#bf-era').value=era?String(a):'';
      $('#bf-year').value=!era && a===b && a?String(a):'';
      bState.shown=60;
      browse();
    }
    const quickYear = root.querySelector('.time-tools select');
    quickYear.value = $('#bf-year').value;
    quickYear.onchange = ()=>choose(+quickYear.value);
    root.querySelector('[data-reset-time]').onclick=()=>choose(0);
    root.querySelector('[data-range]').onclick=e=>{
      range.hidden=!range.hidden;
      e.target.setAttribute('aria-expanded',!range.hidden);
    };
    const fields=[...range.querySelectorAll('input[type=number]')];
    function paint(a,b) {
      for (const el of bars.children) el.setAttribute('aria-pressed',+el.dataset.tick>=Math.min(a,b)&&+el.dataset.tick<=Math.max(a,b));
      out.textContent=Math.min(a,b)+'–'+Math.max(a,b);
    }
    range.oninput=e=>{
      const el=e.target;
      if (el.type==='range') el.previousElementSibling.value=el.value;
      paint(...fields.map(x=>+x.value));
    };
    range.onchange=()=>{
      if (fields.every(el=>el.value && el.validity.valid)) choose(...fields.map(x=>+x.value));
    };
    root.querySelector('.decade-strip').onclick=e=>{if(e.target.dataset.era) choose(+e.target.dataset.era,undefined,true);};
    let start;
    const tick=e=>Math.max(min,Math.min(max,min+Math.floor((e.clientX-bars.getBoundingClientRect().left)/bars.clientWidth*bars.children.length)));
    bars.onpointerdown=e=>{
      if (e.pointerType!=='mouse'||e.button!==0) return;
      start=tick(e);
      bars.setPointerCapture(e.pointerId);
    };
    bars.onpointermove=e=>{
      if (start) paint(start,tick(e));
      else out.textContent=desc(tick(e));
    };
    bars.onpointerleave=()=>{if(!start)out.textContent='';};
    bars.onpointerup=e=>{if(start) choose(start,tick(e)); start=null;};
    bars.onpointercancel=()=>{start=null;};
    bars.onclick=e=>{const y=e.target.closest('[data-tick]')?.dataset.tick;if(y) choose(+y);};
    bars.onkeydown=e=>{
      if (!['ArrowLeft','ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      const el=e.key==='ArrowLeft'?e.target.previousElementSibling:e.target.nextElementSibling;
      if (el) { e.target.tabIndex=-1; el.tabIndex=0; el.focus(); out.textContent=desc(+el.dataset.tick); }
    };
  }


  function topPage(data, requested) {
    data = Object.fromEntries(Object.entries(data).map(([key,items]) =>
      [key, items.filter(item => !ix.data.films[dbIndex.get(String(item.db))]?.x)]));
    const keys = Object.keys(data).filter(key => data[key].length);
    if (!keys.length) return '';
    const years = keys.filter(k => !k.endsWith('s')).sort((a,b) => b-a);
    const decades = keys.filter(k => k.endsWith('s')).sort();
    const all = decades.includes(requested) ? decades : years;
    // A year without a list opens the nearest one, and says so.
    const wanted = /^\d{4}$/.test(requested) && +requested;
    const nearest = wanted ? years.reduce((best, y) => Math.abs(y - wanted) < Math.abs(best - wanted) ? y : best) : all[0];
    const year = all.includes(requested) ? requested : nearest;
    if (year !== requested && !dialog.open) {
      setURL({ top10: year });
      if (requested !== 'latest') notice(wanted ? tr('没有 ' + wanted + ' 年的年度十佳，先看最近的 ' + year + ' 年。', 'There is no Top 10 for ' + wanted + '. Showing ' + year + ', the nearest year.') :
        tr('没有找到这份榜单，先看 ' + listName(year) + '。', 'That list doesn’t exist. Showing ' + listName(year) + '.'));
    }
    const group = year.endsWith('s') ? decades : [...years].reverse();
    const i = group.indexOf(year);
    const step = (delta, arrow, label) => group[i+delta] ? `<a href="${esc(listURL('top10', group[i+delta]))}" aria-label="${label}" title="${label}">${arrow}</a>`
      : `<span aria-hidden="true">${arrow}</span>`;
    const decade = year.endsWith('s');
    const jumps = new Map();
    for (const y of [...years].reverse()) {
      const decadeStart = Math.floor(Number(y)/10)*10;
      if (!jumps.has(decadeStart)) jumps.set(decadeStart,y);
    }
    const guide = `<details class="list-guide"><summary>${t('listGuide')}</summary>
      <ul>${t('listNotes').map(note=>`<li>${esc(note)}</li>`).join('')}</ul></details>`;
    const jumpRow = decade ? '' : `<nav class="decade-jumps" aria-label="${tr('按年代跳转到年度榜','Jump to annual lists by decade')}">
      ${[...jumps].map(([start,y])=>`<a href="${esc(listURL('top10',y))}"${Math.floor(year/10)*10===start?' class="here"':''}>${start}s</a>`).join('')}</nav>`;
    // One line for the title and its links, one for the choice of list, then the ruler.
    return `<div class="list-top"><h1>${esc(listName(year))}</h1><div class="list-links">
      <div class="topic-links">${topicLink('first',topicNames().first)}</div>
      ${shareTools(listName(year),data[year].filter(x=>x.n===1).map(x=>movieName(filmAt(dbIndex.get(String(x.db))))).join(' / '))}${guide}</div></div>
      <div class="list-switch"><nav class="switches chart-mode">
      ${[[years[0],tr('年度榜单','Annual lists')],[decades.at(-1),tr('年代榜单','Decade lists')]].map(([y,label],n)=>y?`<a href="${esc(listURL('top10',y))}" ${n===+decade?'aria-current="page"':''}>${label}</a>`:'').join('')}</nav>${jumpRow}</div>
      <div class="list-tools" data-year="${esc(year)}">${step(-1,'←',decade ? tr('上一年代','Earlier') : tr('上一年','Previous year'))}
      ${step(1,'→',decade ? tr('下一年代','Later') : tr('下一年','Next year'))}</div>
      ${ruler(group,!decade)}
      ${decade?'':'<div id="annual-tabs" class="switches"></div>'}
      <div id="official">${ranked(data[year], decade?'decade':true)}</div><div id="annual-panel" hidden></div>`;
  }
  function editorDirectory(editors) {
    const container = $('#editor-groups');
    const query = M.norm($('#editor-search').value);
    const groups = new Map();
    for (const editor of editors) {
      if (!M.norm(editor.e).includes(query)) continue;
      const decade = Math.floor(editor.from / 10) * 10;
      if (!groups.has(decade)) groups.set(decade, []);
      groups.get(decade).push(editor);
    }
    container.innerHTML = [...groups].map(([year, entries]) =>
      `<section><h2>${year}${tr(' 年代','s')}</h2><div class="editor-grid">${entries.map(({e,from,to,n}) =>
        `<a href="${esc(listURL('editor',e))}"><strong>${esc(e)}</strong>
          <small>${esc(from === to ? from : from + '–' + to)} · ${n}${tr(' 条', n === 1 ? ' pick' : ' picks')}</small></a>`
      ).join('')}</div></section>`).join('') || '<p>' + tr('没有匹配的编辑','No editors found') + '</p>';
  }
  function groupedPicks(items) {
    const groups = new Map();
    for (const item of items) {
      const key = String(item.y);
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(item);
    }
    return groups;
  }
  function linkedPicks(items) {
    return new Set(items.map(x=>dbIndex.get(String(x.db))).filter(i=>i!=null));
  }
  function compareEditors(data,a,b) {
    const left = data.picks[a], right = data.picks[b];
    const A = linkedPicks(left), B = linkedPicks(right);
    const common = [...A].filter(i=>B.has(i));
    const filmGroup = (title,films,open=false)=>`<details ${open?'open':''}><summary>${esc(title)} · ${films.length}</summary>
      ${films.length?batchAction('group'):''}
      <div class="comparison-grid">${films.map(filmRow).join('')}</div></details>`;
    const tally = set=>{
      const counts = new Map();
      for (const i of set) for (const j of new Set(ix.data.films[i].d)) counts.set(j,(counts.get(j)||0)+1);
      return counts;
    };
    const da = tally(A), db = tally(B);
    const both = [...da.keys()].filter(i=>db.has(i)).sort((i,j)=>da.get(j)+db.get(j)-da.get(i)-db.get(i));
    const ya = groupedPicks(left), yb = groupedPicks(right);
    const years = [...ya.keys()].filter(y=>yb.has(y)).sort((x,y)=>parseInt(y)-parseInt(x));
    const missing = [...left,...right].filter(x=>!dbIndex.has(String(x.db))).length;
    return `<section class="comparison">
      <h2>${esc(a)} × ${esc(b)}</h2>
      <p class="muted">${tr('按关联影片去重，含特别提及和年代榜。未匹配的 '+missing+' 条仅列在同年对照中，不参与统计。',
        'Distinct linked films, including special mentions and decade lists. '+missing+' unlinked entries are excluded from counts but retained in shared years.')}</p>
      ${filmGroup(tr('共同选择','In common'),common,true)}
      <details><summary>${tr('共同选择的导演','Directors in common')} · ${both.length}</summary>
        <p>${esc(a)} / ${esc(b)} · ${tr('入选影片数','Distinct films')}</p>
        ${both.map(i=>`<div class="pair-count">${directorLink(i)}<span>${da.get(i)} / ${db.get(i)}</span></div>`).join('')}</details>
      ${filmGroup(tr('仅 ','Only ')+a,[...A].filter(i=>!B.has(i)))}
      ${filmGroup(tr('仅 ','Only ')+b,[...B].filter(i=>!A.has(i)))}
      <h3>${tr('同年对照','Side by side')} · ${years.length}</h3>
      ${years.length?'<div class="year-dock">'+ruler(years.slice().reverse())+'</div>':''}
      ${years.map(y=>`<details data-pick-year="${esc(y)}"><summary>${esc(listName(y))}</summary>
        <div class="pair-lists">${[[a,ya],[b,yb]].map(([name,m])=>`<div><h3>${esc(name)}</h3>${ranked(m.get(y))}</div>`).join('')}</div></details>`).join('')}
    </section>`;
  }
  function setupComparison(root,data,name,other) {
    const names = data.editors.map(x=>x.e).filter(e=>e!==name).sort((a,b)=>a.localeCompare(b));
    const active = names.includes(other);
    const node = document.createElement('div');
    node.className = 'compare-tools';
    node.innerHTML = field('compare',tr('与另一位编辑对比…','Compare with another editor…'),names.map(e=>[e,e]),other)
      + (active ? listLink('editor',name,tr('退出对比','Exit comparison')) : '');
    root.querySelector('h1').after(node);
    node.querySelector('select').onchange = e=>{
      const url = new URL(location.href);
      if (e.target.value) url.searchParams.set('compare',e.target.value);
      else url.searchParams.delete('compare');
      navigateIndex(url.href);
    };
    if (active) {
      while (node.nextSibling) node.nextSibling.remove();
      node.insertAdjacentHTML('afterend',compareEditors(data,name,other));
      node.parentNode.className = 'editor-comparison';
      editorTrack(root,[...root.querySelectorAll('[data-pick-year]')]);
    } else setupPicks();
  }

  function annualPanel(rows,official) {
    const mentions = new Map();
    let missing = 0;
    for (const [name,items] of rows) for (const item of items) {
      const i = dbIndex.get(String(item.db));
      if (i==null) { missing++; continue; }
      if (!(item.n>=1 && item.n<=10)) continue;
      if (!mentions.has(i)) mentions.set(i,new Set());
      mentions.get(i).add(name);
    }
    const top = new Set(official.filter(x=>x.n<=10).map(x=>String(x.db)));
    const films = [...mentions].sort((a,b)=>b[1].size-a[1].size);
    const insideCount=films.filter(([i])=>top.has(String(filmAt(i).db))).length;
    const max=films[0]?.[1].size;
    const subset=(title,test)=>{
      const ids=films.filter(([i,v])=>test(v.size,top.has(String(filmAt(i).db))));
      return ids.length?`<details><summary>${title} · ${ids.length}</summary><div class="topic-links">${ids.map(([i,v])=>'<span>'+filmButton(i)+' ×'+v.size+'</span>').join('')}</div></details>`:'';
    };
    return `<section class="ballots">
      <h2>${tr('编辑部之外','Beyond the official list')}</h2>
      <p>${tr('正式十佳中也被编辑选中的影片','Official titles also on individual lists')} · ${insideCount} / ${top.size}</p>
      ${subset(tr('最多编辑共同选择','Most widely selected'),n=>n===max)}
      ${subset(tr('多位编辑选择，未进正式十佳','Multiple editors, outside the official list'),(n,inTop)=>n>1&&!inTop)}
      ${subset(tr('仅一位编辑选择','One editor only'),n=>n===1)}
      <p class="muted">${tr('根据本站已收录的编辑个人十佳统计，可能并非完整投票记录。特别提及、十名以外及未关联条目不计入人数。',
      'Based on available individual lists, which may be incomplete. Special mentions, ranks beyond ten and unlinked entries are excluded from counts.')}</p>
      <h2>${tr('按入选编辑人数','By number of editors')}</h2>
      <label><input type="checkbox" id="outside-top"> ${tr('仅看未进编辑部十佳的影片','Outside the official Top 10 only')}</label>
      <div class="votes">${films.map(([i,names])=>{
        const f = ix.data.films[i], inside = top.has(String(f.db));
        return `<details data-inside="${inside}"><summary><span>${esc(movieName(f))} ${inside?'<small>'+t('tagTop10')+'</small>':''}</span>
          <b>${names.size} ${tr(' 位编辑',names.size===1?'editor':'editors')}</b></summary>
          <button class="author" data-film="${i}">${tr('影片详情 →','Film details →')}</button>
          <p>${[...names].map(n=>listLink('editor',n,n)).join(' · ')}</p></details>`;
      }).join('')}</div>
      <p id="no-votes" hidden>${t('emptySearch')}</p>
      <h2>${tr('个人十佳','Individual lists')} · ${rows.length}</h2>
      <p class="muted">${tr('未关联影片条目','Unlinked entries')} · ${missing}</p>
      ${rows.map(([name,items])=>`<details><summary>${esc(name)}</summary>
        ${listLink('editor',name,tr('历年选择 →','All years →'))}${ranked(items)}</details>`).join('')}
    </section>`;
  }
  async function setupAnnual(year,items,request) {
    const data = await cachedFile('data/editors.json');
    if (request!==listRequest || !data.picks || !$('#tab-lists.active') || !$('#annual-tabs')) return;
    const rows = Object.entries(data.picks).map(([e,list])=>[e,list.filter(x=>String(x.y)===year)]).filter(([,p])=>p.length);
    if (!rows.length) return;
    const tabs = $('#annual-tabs'), panel = $('#annual-panel');
    tabs.innerHTML = `<button>${t('tagTop10')}</button><button>${tr('编辑个人选择','Editors’ selections')} · ${rows.length}</button>`;
    function select(active) {
      $('#official').hidden = active;
      panel.hidden = !active;
      [...tabs.children].forEach((el,i)=>el.setAttribute('aria-pressed',!!i===active));
      if (!active || panel.children.length) return;
      panel.innerHTML = annualPanel(rows,items);
      const filter = $('#outside-top');
      filter.onchange = ()=>{
        const entries = [...panel.querySelectorAll('[data-inside]')];
        entries.forEach(el=>el.hidden = filter.checked && el.dataset.inside==='true');
        $('#no-votes').hidden = entries.some(el=>!el.hidden);
      };
      filter.onchange();
    }
    tabs.onclick = e=>{
      if (!e.target.matches('button')) return;
      const active = e.target===tabs.lastElementChild;
      select(active);
      setURL({votes:active?'1':null});
    };
    select(new URLSearchParams(location.search).get('votes')==='1');
  }

  function editorPage(data, name) {
    const items = data.picks[name];
    const back = listLink('editors', 1, tr('← 全部编辑', '← All editors'));
    if (!Array.isArray(items)) return back + '<p>' + tr('找不到这位编辑','Editor not found') + '</p>';
    const years = groupedPicks(items);
    const keys = [...years.keys()].sort((a,b) => Number(a.endsWith('s')) - Number(b.endsWith('s')) || parseInt(b) - parseInt(a));
    return `<div class="editor-picks">${back}<h1>${esc(name)}</h1>${editorProfile(data,name)}
      <div class="tool-grid" id="pick-tools">${searchBox(t('bfFText'),new URLSearchParams(location.search).get('eq')||'')}
        ${field('year',tr('跳至年份','Jump to year'),keys.map(y=>[y,y]))}</div>
      <div class="year-dock"><strong>${esc(name)}</strong>${ruler(keys.slice().reverse())}</div>
      <p id="no-picks" hidden>${t('emptySearch')}</p>
      ${keys.map(y=>`<section data-pick-year="${esc(y)}"><details open><summary>${esc(listName(y))}</summary>
        <div class="annual-link"></div>${ranked(years.get(y))}</details></section>`).join('')}</div>`;
  }
  function setupPicks() {
    const root = $('.editor-picks');
    if (!root) return;
    const query = root.querySelector('#pick-tools input'), select = root.querySelector('#pick-tools select');
    const groups = [...root.querySelectorAll('[data-pick-year]')];
    cachedFile('data/top10.json').then(lists=>{
      for (const group of groups) {
        const y = group.dataset.pickYear;
        if (lists[y]?.length) group.querySelector('.annual-link').innerHTML =
          listLink('top10',y,tr('查看手册榜单 →','Cahiers list →'));
      }
    });
    function filter() {
      const q = M.norm(query.value);
      groups.forEach((group,i)=>{
        for (const li of group.querySelectorAll('li')) {
          const film = li.querySelector('[data-film]');
          li.hidden = !!q && !(film ? filmMatches(ix.data.films[+film.dataset.film],q) : M.norm(li.textContent).includes(q));
        }
        const hide = !group.querySelector('li:not([hidden])');
        root.querySelector(`[data-year="${group.dataset.pickYear}"]`).disabled = group.hidden = hide;
        select.options[i+1].disabled = hide;
        if (q && !hide) group.querySelector('details').open = true;
      });
      $('#no-picks').hidden = groups.some(g=>!g.hidden);
      setURL({eq:query.value});
    }
    query.oninput = ()=>{setURL({year:null}); filter(); trackScroll?.();};
    if (query.value) filter();
    const jump=editorTrack(root,groups);
    select.onchange=()=>{
      jump(select.value);
      groups.find(g=>g.dataset.pickYear===select.value)?.querySelector('summary')?.focus({preventScroll:true});
      select.value='';
    };
  }
  async function renderLists() {
    const request = ++listRequest;
    const params = new URLSearchParams(location.search);
    trackScroll=null;
    const year = params.get('top10'), editor = params.get('editor');
    const root = $('#list-content');
    $('#list-tabs').innerHTML = listNav(year ? 'top10' : 'editors');
    if (!year || !root.querySelector('.list-tools')) root.textContent = t('loading');
    const data = await cachedFile(year ? 'data/top10.json' : 'data/editors.json');
    if (request !== listRequest || !$('#tab-lists').classList.contains('active')) return;
    if (!Object.keys(data).length) {
      root.textContent = tr('榜单加载失败，请刷新重试。', 'Could not load lists. Please reload.');
      return;
    }
    if (year) {
      root.innerHTML = topPage(data, year);
      const firstGroup=$('#official [data-save-group]');
      if (firstGroup) firstGroup.id='save-year';
      refreshAnnual();
      updateTitle();
      const actual = root.querySelector('.list-tools')?.dataset.year;
      if (!actual) return;
      wireRuler(root.querySelector('.ruler'),actual,(y,key)=>{
        if (actual!==y) navigateIndex(listURL('top10',y)+(params.get('votes')==='1'?'&votes=1':''));
        if (key) requestAnimationFrame(()=>$('#list-content .ruler [aria-pressed=true]')?.focus({preventScroll:true}));
      });
      if ($('#annual-tabs')) setupAnnual(actual,data[actual],request);
    } else if (editor) {
      root.innerHTML = editorPage(data,editor);
      if ($('.editor-picks')) setupComparison(root,data,editor,params.get('compare'));
    }
    else {
      const label = tr('搜索编辑姓名','Search editors');
      root.innerHTML = `<h1>${esc(t('editorsPicks'))}</h1>
        <input type="search" id="editor-search" placeholder="${label}" aria-label="${label}">
        <div id="editor-groups"></div>`;
      $('#editor-search').value = params.get('find') || '';
      $('#editor-search').oninput = e => {
        setURL({ find: e.target.value });
        editorDirectory(data.editors);
      };
      editorDirectory(data.editors);
    }
  }

  // ---------- browse ----------
  const bState = { ready: false, shown: 60, mode: 'f' };
  const filmKeys = ['genre', 'production', 'language', 'runtime', 'period', 'favorites'];
  const facets = { genre: ['g','genres'], production: ['c','countries'], language: ['lg','languages'], period: ['p'] };
  let filmNames, seed;
  const optionsByFacet = {};
  function countOptions() {
    for (const [key, [field]] of Object.entries(facets)) {
      const counts = new Map();
      for (const f of selectedFilms) {
        for (const code of new Set(f[field] || [])) counts.set(code, (counts.get(code) || 0) + 1);
      }
      optionsByFacet[key] = [...counts].sort((a,b) => b[1] - a[1]);
    }
  }
  const runtimeKey = minutes => minutes < 40 ? 'short' : minutes < 90 ? 'medium' : 'long';
  function runtimeLabels() {
    return {
      short: tr('短片 · < 40 分钟','Short · < 40 min'),
      medium: tr('中长片 · 40–89 分钟','Medium-length · 40–89 min'),
      long: tr('长片 · ≥ 90 分钟','Feature · ≥ 90 min')
    };
  }
  function filmControls(fm) {
    const labels = {
      genre: tr('全部类型', 'All genres'), production: tr('制片国家/地区', 'Film country'),
      language: tr('全部语言', 'All languages'), period: tr('中好评时期', 'Editorial era')
    };
    for (const key of filmKeys) $('#bf-' + key).hidden = !fm;
    if (!fm) return;
    for (const [key, [, group]] of Object.entries(facets)) {
      const control = $('#bf-' + key);
      const current = control.value;
      control.innerHTML = opt('', labels[key], current) + optionsByFacet[key].map(([code, count]) => {
        const name = filmNames[group]?.[code]?.[tr(0,1)] || code;
        return opt(String(code), name + ' (' + count + ')', current);
      }).join('');
    }
    const favorite = $('#bf-favorites');
    favorite.innerHTML = opt('',tr('收藏导演 · 不限','Favorite directors · any'),favorite.value) +
      opt('1',tr('★ 仅收藏导演','★ Favorite directors only'),favorite.value);
    const runtime = $('#bf-runtime');
    runtime.innerHTML = [
      ['', tr('全部片长','All runtimes')], ...Object.entries(runtimeLabels())
    ].map(([k,label]) => opt(k,label,runtime.value)).join('');
  }
  let matches = [], lastDraw;
  function drawFilm(pool) {
    if (!pool.length) return;
    const choices = pool.length > 1 ? pool.filter(i=>i!==lastDraw) : pool;
    lastDraw = choices[Math.floor(Math.random()*choices.length)];
    openRecord('film',lastDraw);
  }
  $('#random-result').onclick = () => drawFilm(matches);
  $('#random-watch').onclick = () => drawFilm(watchResults);
  $('#filter-chips').onclick = e => {
    const chip = e.target.closest('[data-clear]');
    if (!chip) return;
    const field = document.getElementById(chip.dataset.clear);
    field.value = '';
    bState.shown = 60;
    if (field.id === 'bf-cont') browseControls();
    browse();
    const next = $('#filter-chips button') || ($('#bf-text').offsetWidth ? $('#bf-text') : $('#filter-toggle'));
    next.focus({preventScroll:true});
  };
  function filterSummary() {
    const controls = [...document.querySelectorAll('#filters select:not([hidden])')];
    const chosen = controls.filter(el => el.selectedIndex > 0 && el.id !== 'bf-sort');
    if ($('#bf-text').value.trim()) chosen.unshift($('#bf-text'));
    const active = chosen.length;
    $('#filter-chips').innerHTML = chosen.map(el => {
      const value = el.selectedOptions ? el.selectedOptions[0].textContent.replace(/ \(\d+\)$/,'') : el.value;
      const prefix = el.id === 'bf-country' ? tr('国籍 · ','Nationality · ') :
        el.id === 'bf-production' ? tr('制片 · ','Production · ') : '';
      const label = esc(prefix + value);
      return `<button data-clear="${el.id}" aria-label="${tr('移除 ','Remove ')}${label}">${label} <span aria-hidden="true">×</span></button>`;
    }).join('');
    for (const el of controls) {
      el.title = el.selectedOptions[0]?.textContent || '';
      el.classList.toggle('chosen', el.selectedIndex > 0);
    }
    const films = bState.mode === 'f';
    const extra = controls.filter(el => el.classList.contains('extra') && el.selectedIndex > 0).length;
    $('#filters').classList.toggle('film-filters', films);
    $('#more-filters').hidden = !films;
    $('#more-filters').textContent = t('moreFilters') + (extra ? ' · ' + extra : '');
    $('#filter-toggle').textContent = tr('筛选','Filters') + (active ? ' · ' + active : '');
  }
  $('#more-filters').onclick = e => {
    const open = $('#filters').classList.toggle('show-extra');
    e.currentTarget.setAttribute('aria-expanded', open);
  };
  $('#filter-toggle').onclick = e => {
    const open = $('#filters').classList.toggle('expanded');
    e.currentTarget.setAttribute('aria-expanded', open);
  };
  // A shared seed keeps the same order on pagination, reload and shared links.
  function shuffle(list) {
    if (!seed) seed = crypto.getRandomValues(new Uint32Array(1))[0] || 1;
    let x = seed;
    for (let i = list.length - 1; i > 0; i--) {
      x ^= x << 13;
      x ^= x >>> 17;
      x ^= x << 5;
      const j = Math.floor((x >>> 0) / 4294967296 * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
  }
  const RANK = { 核心: 0, 常客: 1, 入选1部: 2 };
  function opt(v, label, cur) {
    return `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
  }
  function browseControls() {
    const D = ix.data.directors,
      cur = (id) => $(id).value;
    const fm = bState.mode === 'f';
    filmControls(fm);
    const cont = cur('#bf-cont'),
      cnt = {},
      ccnt = {};
    D.forEach((d) => {
      ccnt[d.continent] = (ccnt[d.continent] || 0) + 1;
      if (!cont || d.continent === cont) cnt[d.country] = (cnt[d.country] || 0) + 1;
    });
    $('#bf-tier').innerHTML =
      opt('', t('bfAllTier'), cur('#bf-tier')) +
      ['核心', '常客', '入选1部'].map((x) => opt(x, L.tier(x), cur('#bf-tier'))).join('');
    $('#bf-cont').innerHTML =
      opt('', fm ? tr('导演所属大洲','Continent') : t('bfAllCont'), cont) +
      Object.keys(ccnt)
        .filter(Boolean)
        .sort((a, b) => ccnt[b] - ccnt[a])
        .map((x) => opt(x, `${L.continent(x)} (${ccnt[x]})`, cont))
        .join('');
    $('#bf-country').innerHTML =
      opt('', fm ? tr('导演国籍','Director country') : t('bfAllCountry'), cur('#bf-country')) +
      Object.keys(cnt)
        .filter(Boolean)
        .sort((a, b) => cnt[b] - cnt[a])
        .map((x) => opt(x, `${L.country(x)} (${cnt[x]})`, cur('#bf-country')))
        .join('');
    const years = [...new Set(selectedFilms.map(f => f.year).filter(Boolean))].sort((a,b) => b-a);
    const decs = [...new Set(years.map(y => String(Math.floor(y / 10) * 10)))];
    $('#bf-era').innerHTML =
      opt('', t('bfAllEra'), cur('#bf-era')) +
      decs.map((x) => opt(x, t(fm ? 'bfEraF' : 'bfEra', x), cur('#bf-era'))).join('');
    $('#bf-year').hidden = !fm;
    $('#bf-year').innerHTML = opt('', tr('全部年份', 'All years'), '') +
      years.map(y => opt(String(y), y, cur('#bf-year'))).join('');
    $('#bf-tag').hidden = !fm;
    $('#bf-tag').innerHTML = [
      ['', 'bfAllTag'],
      ['t', 'tagTop10'],
      ['s5', 'tagS5'],
      ['s4', 'tagS4'],
    ]
      .map(([v, k]) => opt(v, t(k), cur('#bf-tag')))
      .join('');
    const sorts = fm
      ? [
          ['pick', 'curated'],
          ['yd', 'sortYearD'],
          ['ya', 'sortYearA'],
          ['title', 'sortTitle'],
          ['ranks', 'sortRanks'],
          ['random', 'sortRandom'],
        ]
      : [
          ['n', 'sortN'],
          ['recent', 'sortRecent'],
          ['last', 'sortLast'],
          ['top10', 'sortTop10'],
          ['name', 'sortName'],
        ];
    const cs = cur('#bf-sort'),
      def = sorts[0][0];
    $('#bf-sort').innerHTML = sorts
      .map(([v, k]) =>
        opt(
          v,
          k === 'curated' ? tr('手册推荐优先', 'Cahiers picks first') : t(k),
          sorts.some((x) => x[0] === cs) ? cs : def
        )
      )
      .join('');
    $('#bf-text').placeholder = t(fm ? 'bfFText' : 'bfText');
    $('#browse-tabs').innerHTML = listNav(bState.mode);
    bState.ready = true;
  }
  function yearsOf(i) {
    return ix.filmsOf[i].filter(fi => selected(ix.data.films[fi])).map((f) => ix.data.films[f].year).filter(Boolean);
  }
  function directorRow(i) {
    const d = ix.data.directors[i],
      [a, b] = L.dname(d);
    return `<div class="director-row"><button aria-haspopup="dialog" class="brow" data-director="${i}">${avatar(d, false, directorView==="grid" ? 320 : 120)}<div><span class="nm">${esc(a)}</span>${b ? `<span class="alt">${esc(b)}</span>` : ''}${badge(d)}</div><div class="meta"><span class="wide-only">${esc(L.country(d.country))} · </span>${esc(t('dirLine', d.n, ''))}<span class="wide-only"><br>${esc(d.span || '')}</span></div></button>${star(i)}</div>`;
  }
  // Load the next 60 in place: what is already on screen stays put.
  function wireMore(list, draw, label) {
    const more = $('#bf-more');
    if (!more) return;
    more.onclick = () => {
      const from = bState.shown;
      bState.shown += 60;
      more.insertAdjacentHTML('beforebegin', list.slice(from, bState.shown).map(draw).join(''));
      const left = list.length - bState.shown;
      if (left > 0) more.textContent = t(label, Math.min(60, left));
      else more.remove();
    };
  }
  // Nothing left after filtering: say so, and offer the way out.
  function noResults(n) {
    $('#bf-none')?.remove();
    if (n) return;
    const typed = $('#bf-text').value.trim(), el = document.createElement('div');
    el.id = 'bf-none';
    el.innerHTML = `<strong>${tr('没有符合条件的结果', 'Nothing matches these filters')}</strong>
      <p>${typed ? tr('当前在筛「' + esc(typed) + '」，可以换个写法，或去掉几个条件。', 'You are filtering by “' + esc(typed) + '”. Try another spelling, or remove a filter.') : tr('去掉上面的一两个条件再试试。', 'Remove one or two of the filters above.')}</p>
      <button data-reset>${tr('清空筛选', 'Clear filters')}</button>`;
    $('#bf-list').after(el);
  }
  function browse() {
    if (!bState.ready) browseControls();
    updateTitle();
    filterSummary();
    const filmMode = bState.mode === 'f';
    const views = $('#view-switch');
    views.hidden = false;
    views.querySelector('[data-view=grid]').textContent = filmMode ? tr('海报','Posters') : tr('网格','Grid');
    const activeView = filmMode ? (listView ? 'list' : 'grid') : directorView;
    views.querySelectorAll('button').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.view===activeView)));
    $('#bf-list').classList.toggle('director-grid', !filmMode && directorView==='grid');
    $('#bf-list').classList.toggle('grid', filmMode && !listView);
    $('#bf-list').classList.toggle('compact', filmMode && listView);
    $('[data-collect=matches]').hidden=!filmMode;
    $('#film-time').hidden=!filmMode;
    if (filmMode) return browseFilms();
    interval=null;
    const D = ix.data.directors,
      v = (id) => $(id).value;
    const q = M.norm(v('#bf-text')),
      tier = v('#bf-tier'),
      cont = v('#bf-cont'),
      ctry = v('#bf-country'),
      era = +v('#bf-era'),
      sort = v('#bf-sort') || 'n';
    let list = D.map((d, i) => i).filter((i) => {
      const d = D[i];
      if (tier && d.tier !== tier) return false;
      if (cont && d.continent !== cont) return false;
      if (ctry && d.country !== ctry) return false;
      if (era && !yearsOf(i).some((y) => y >= era && y < era + 10)) return false;
      if (q && ![d.name, d.en, d.native, ...(d.alt || [])].some((x) => x && M.norm(x).includes(q))) return false;
      return true;
    });
    const key = {
      n: (d) => -d.n,
      recent: (d) => -(d.recent || 0),
      last: (d) => -(d.last || 0),
      top10: (d) => -(d.top10 || 0),
    }[sort];
    const nm = (d) => (L.lang === 'en' ? d.en || d.name : d.name);
    list.sort((a, b) =>
      key
        ? key(D[a]) - key(D[b]) || D[b].n - D[a].n || nm(D[a]).localeCompare(nm(D[b]))
        : nm(D[a]).localeCompare(nm(D[b]), L.lang === 'en' ? 'en' : 'zh-Hans-CN')
    );
    $('#random-result').hidden = true;
    $('#bf-count').textContent = t('bfCount', list.length);
    const shown = list.slice(0, bState.shown);
    $('#bf-list').innerHTML =
      shown.map(directorRow).join('') +
      (list.length > shown.length
        ? `<button id="bf-more" class="ghost">${esc(t('bfMore', Math.min(60, list.length - shown.length)))}</button>`
        : '');
    wireMore(list, directorRow, 'bfMore');
    noResults(list.length);
    setURL({
      bm: 'd', from:null,to:null,
      ...Object.fromEntries(filmKeys.map(k => [k, null])),
      seed: null,
      by: null,
      bg: null,
      bt: tier,
      bc: cont,
      bn: ctry,
      be: v('#bf-era'),
      bs: sort === 'n' ? '' : sort,
      bq: v('#bf-text'),
    });
  }

  function filmRow(fi) {
    const f = ix.data.films[fi];
    const tags = [f.t ? t('tagTop10') : '', f.s5 ? t('tagS5') : f.s4 ? t('tagS4') : '']
      .filter(Boolean)
      .map((x) => `<span class="tag">${esc(x)}</span>`)
      .join('');
    const credits = directorCredits(f);
    const dirs = credits.slice(0,3).map(creditName).join(tr('、', ', '));
    const suffix = creditSuffix(credits.length);
    const title = L.lang === 'en' ? f.en || f.orig || f.zh : f.zh || f.orig;
    return `<article class="tile"><button data-film="${fi}" class="movie"><span class="art"><i aria-hidden="true">${esc(title)}</i>${poster(f)}</span><strong>${esc(title)}</strong><small>${esc([f.year,dirs].filter(Boolean).join(' · '))}</small>${suffix ? '<small>' + suffix + '</small>' : ''}</button>${saveButton(fi)}${listIcon(fi)}<div>${pickBadge(f)}${tags}</div></article>`;
  }
  let listView = stored('cdr-view-v1','grid')==='list';
  let directorView = stored('cdr-director-view','list')==='grid' ? 'grid' : 'list';
  $('#view-switch').onclick = e=>{
    const view = e.target.dataset.view;
    if (!view || e.target.getAttribute('aria-pressed')==='true') return;
    if (bState.mode==='f') {
      listView = view==='list';
      persist('cdr-view-v1',view);
    } else {
      directorView = view;
      persist('cdr-director-view',view);
    }
    browse();
  };
  function compactFilm(fi) {
    const f = ix.data.films[fi];
    const countries = (f.c||[]).map(k=>filmNames.countries?.[k]?.[tr(0,1)]||k);
    const meta = [f.year,f.rt && f.rt+tr(' 分钟',' min'),countries.join(' / ')].filter(Boolean);
    const rank = f.r?.find(annualRank);
    const tags = [rank ? rankParts(rank).join('') : f.t && t('tagTop10'), f.s5 && t('tagS5'),f.s4 && t('tagS4')].filter(Boolean);
    return `<article class="compact-film"><button class="movie" data-film="${fi}">
      <span class="art">${poster(f)}</span><span><b>${esc(movieName(f))}</b>
      <small>${esc(meta.join(' · '))}</small></span>
      <span>${esc(shortCredits(directorCredits(f),undefined,creditName))}</span>
      <span>${tags.map(tag=>'<span class="tag">'+esc(tag)+'</span>').join(' ')}</span>
      </button>${saveButton(fi)}</article>`;
  }
  function browseFilms() {
    const F = ix.data.films,
      D = ix.data.directors,
      v = (id) => $(id).value;
    const q = M.norm(v('#bf-text')),
      tier = v('#bf-tier'),
      cont = v('#bf-cont'),
      ctry = v('#bf-country'),
      era = +v('#bf-era'),
      year = +v('#bf-year'),
      tag = v('#bf-tag'),
      sort = v('#bf-sort') || 'yd';
    const values = Object.fromEntries(filmKeys.map(k => [k, v('#bf-' + k)]));
    const {genre, production, language, period, runtime} = values;
    const pool = F.map((f, i) => i).filter((i) => {
      if (!selected(F[i])) return false;
      const f = F[i],
        ds = f.d.map((j) => D[j]);
      if (values.favorites && !f.d.some(j=>favorites.has(j))) return false;
      if (tier && !ds.some((d) => d.tier === tier)) return false;
      if (cont && !ds.some((d) => d.continent === cont)) return false;
      if (ctry && !ds.some((d) => d.country === ctry)) return false;

      if (tag && !f[tag]) return false;
      if (genre && !f.g?.includes(+genre)) return false;
      if (production && !f.c?.includes(production)) return false;
      if (language && !f.lg?.includes(language)) return false;
      if (period && !f.p?.includes(period)) return false;
      if (runtime && (!f.rt || runtime !== runtimeKey(f.rt))) return false;
      if (
        q &&
        ![f.zh, f.orig, f.en, ...f.dn, ...ds.flatMap((d) => [d.name, d.en, d.native])].some(
          (x) => x && M.norm(x).includes(q)
        )
      )
        return false;
      return true;
    });
    filmTimeline(pool);
    const list=pool.filter(i=>{
      const y=F[i].year;
      return (!era || (y>=era && y<era+10)) && (!year || year===y) && (!interval || (y>=interval[0] && y<=interval[1]));
    });
    const tt = movieName;
    if (sort === 'pick') {
      const score = f => f.t ? 0 : f.s5 ? 1 : f.s4 ? 2 : 3;
      list.sort((a, b) => score(F[a]) - score(F[b]) || (F[b].year || 0) - (F[a].year || 0));
    } else if (sort === 'random') shuffle(list);
    else if (sort === 'ranks')
      list.sort((a,b) => annualCount(F[b]) - annualCount(F[a]) || F[b].year - F[a].year);
    else if (sort === 'title')
      list.sort((a, b) => tt(F[a]).localeCompare(tt(F[b]), L.lang === 'en' ? 'en' : 'zh-Hans-CN'));
    else
      list.sort(
        (a, b) =>
          ((F[a].year || 0) - (F[b].year || 0)) * (sort === 'ya' ? 1 : -1) || tt(F[a]).localeCompare(tt(F[b]))
      );
    matches = list;
    $('[data-collect=matches]').disabled=!list.length;
    $('#random-result').hidden = !list.length;
    $('#bf-count').textContent = t('bfCountF', list.length);
    const shown = list.slice(0, bState.shown);
    $('#bf-list').innerHTML =
      shown.map(listView ? compactFilm : filmRow).join('') +
      (list.length > shown.length
        ? `<button id="bf-more" class="ghost">${esc(t('bfMoreF', Math.min(60, list.length - shown.length)))}</button>`
        : '');

    wireMore(list, listView ? compactFilm : filmRow, 'bfMoreF');
    noResults(list.length);
    setURL({
      bm: 'f', from:interval?.[0],to:interval?.[1],
      ...values,
      seed: sort === 'random' ? seed : null,
      bt: tier,
      bc: cont,
      bn: ctry,
      be: v('#bf-era'),
      by: v('#bf-year'),
      bg: tag,
      bs: sort === 'pick' ? '' : sort,
      bq: v('#bf-text'),
    });
  }
  function readFilters(u, pos) {
    bState.mode = u.get('bm') === 'd' || !u.has('bm') ? 'd' : 'f';
    bState.shown = pos?.shown || 60;
    for (const [cls, id, open] of [['expanded','#filter-toggle',pos?.expanded],['show-extra','#more-filters',pos?.extra]]) {
      $('#filters').classList.toggle(cls, !!open);
      $(id).setAttribute('aria-expanded', String(!!open));
    }
    for (const el of document.querySelectorAll('#bf-text, #filters select')) el.value = '';
    browseControls();
    const a=Number(u.get('from')), b=Number(u.get('to'));
    interval=Number.isInteger(a)&&Number.isInteger(b)&&a>=1000&&b>=a&&b<=9999?[a,b]:null;
    seed = Number(u.get('seed')) >>> 0;
    for (const [k, id] of [
      ...filmKeys.map(k => [k, '#bf-' + k]),
      ['bg', '#bf-tag'],
      ['bt', '#bf-tier'],
      ['bc', '#bf-cont'],
      ['bn', '#bf-country'],
      ['be', '#bf-era'],
      ['by', '#bf-year'],
      ['bs', '#bf-sort'],
      ['bq', '#bf-text'],
    ])
      if (u.get(k)) {
        const field = $(id);
        field.value = u.get(k);
        if (field.selectedIndex === -1) field.selectedIndex = 0;
        if (k === 'bc') browseControls();
      }
  }
  // Initial loads, index clicks and history traversal use the same URL rules.
  function restoreView(record, pos) {
    const u = new URLSearchParams(location.search);
    const lang = u.get('lang');
    if ((lang === 'en' || lang === 'zh') && lang !== L.lang) {
      L.set(lang);
      applyStatic();
    }
    const query = u.get('q') || new URLSearchParams(location.hash.slice(1)).get('q');
    if (u.has('top10') || u.has('editor') || u.has('editors')) return showTab('lists');
    else if (query && (!u.has('tab') || u.get('tab') === 'search')) {
      showTab('search', true);
      if (u.get('batch') === '1') {
        bt.value = query;
        mode(true, false, true);
        return submitBatch();
      } else {
        $('#q').value = query;
        return run();
      }
    } else if (u.has('festival')) return showTab('fest');
    else if (u.has('bm') || u.get('tab') === 'browse') {
      readFilters(u, pos);
      showTab('browse');
    } else if (u.get('tab')) return showTab(u.get('tab'));
    else if (record && !current.cover) {
      // Give a shared detail a meaningful background without changing its link.
      const base = location.href;
      bState.mode = record[0] === 'director' ? 'd' : 'f';
      browseControls();
      showTab('browse');
      history.replaceState(current, '', base);
    } else { $('#q').value = ''; showTab('search'); }
  }
  function navigateIndex(href) {
    const annual = !dialog.open && $('#tab-lists.active .list-tools') &&
      new URL(href,location.href).searchParams.has('top10');
    if (annual) {
      history.replaceState(current,'',href);
      return renderLists();
    }
    else pushPage(href);
    if (dialog.open) closeSheet();
    restoreView();
  }
  function indexClick(e) {
    const link = e.target.closest('a[href]');
    if (!ix || !link || e.button !== 0 || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ||
        link.target || link.hasAttribute('download') || !link.search || link.origin !== location.origin || link.pathname !== location.pathname) return;
    e.preventDefault();
    if (link.hasAttribute('aria-current')) return;
    navigateIndex(link.href);
    $('.panel.active .list-tabs [aria-current]')?.focus({preventScroll:true});
  }
  for (const root of document.querySelectorAll('main, #detail-body')) root.addEventListener('click', indexClick);
  [...filmKeys.map(k => '#bf-' + k), '#bf-tier', '#bf-country', '#bf-era', '#bf-year', '#bf-tag', '#bf-sort'].forEach(
    (id) =>
      ($(id).onchange = () => {
        if (bState.mode==='f' && (id==='#bf-year'||id==='#bf-era')) {
          interval=null;
          $(id==='#bf-year'?'#bf-era':'#bf-year').value='';
        }
        if (id === '#bf-sort') seed = null;
        bState.shown = 60;
        browse();
      })
  );
  $('#bf-cont').onchange = () => {
    bState.shown = 60;
    $('#bf-country').value = '';
    browseControls();
    browse();
  };
  $('#bf-text').oninput = () => {
    if (!ix) return;
    bState.shown = 60;
    browse();
  };

  // ---------- suggestions ----------
  const sug = { items: [], on: -1 };
  function syncSuggestions() {
    const box = $('#sugg'), input = $('#q');
    const expanded = !box.hidden && box.getAttribute('role') === 'listbox';
    input.parentElement.setAttribute('aria-expanded', String(expanded));
    const option = expanded && sug.on >= 0 ? box.querySelector('[data-k="'+sug.on+'"]') : null;
    if (option) input.setAttribute('aria-activedescendant', option.id);
    else input.removeAttribute('aria-activedescendant');
  }
  new MutationObserver(syncSuggestions).observe($('#sugg'), {attributes:true, attributeFilter:['hidden','role']});
  function curLine() {
    const ta = $('#q'),
      v = ta.value,
      p = ta.selectionStart;
    const a = v.lastIndexOf('\n', p - 1) + 1,
      b = v.indexOf('\n', p);
    return { a, b: b < 0 ? v.length : b, text: v.slice(a, b < 0 ? v.length : b) };
  }
  function suggest() {
    const box = $('#sugg'),
      { text } = curLine(),
      q = M.norm(text);
    if (ix && !$('#q').value.trim()) return historyMenu();
    const cjk = /[\u3400-\u9fff]/.test(text);
    if (!ix || !q || (!cjk && q.length < 2) || M.parseLine(text)?.kind === 'link') {
      box.hidden = true;
      sug.items = [];
      return;
    }
    const D = ix.data.directors,
      F = ix.data.films,
      res = [];
    const score = (vals) => {
      let best = 9;
      for (const x of vals) {
        if (!x) continue;
        const k = M.norm(x);
        if (k === q) return 0;
        if (k.startsWith(q)) best = Math.min(best, 1);
        else if (k.includes(q)) best = Math.min(best, 2);
      }
      return best;
    };
    const surname = new Set(M.byPart(ix, q));   // 雷诺阿: the director before the film of that name
    D.forEach((d, i) => {
      const s = surname.has(i) ? 0.4 : score([d.name, d.en, d.native,...(d.alt||[])]);
      if (s < 9) res.push({ s, w: -d.n, kind: 'd', i });
    });
    F.forEach((f, i) => {
      const s = score([f.zh, f.orig, f.en]);
      if (s < 9) res.push({ s: s + 0.5, w: -(f.year || 0) / 10000, kind: 'f', i });
    });
    if (!res.length) {   // a director with a title, or a slip of the pen
      const r = M.lookupLocal(ix, M.parseLine(text)), near = r.films.length || r.directors.length ? r : M.nearest(ix, text);
      near.directors.forEach((i, n) => res.push({ s: 3, w: n, kind: 'd', i }));
      near.films.forEach((i, n) => res.push({ s: 3.5, w: n, kind: 'f', i }));
    }
    res.sort((a, b) => a.s - b.s || a.w - b.w);
    sug.items = res.slice(0, 8);
    sug.on = -1;
    if (!sug.items.length) {
      box.hidden = true;
      return;
    }
    box.innerHTML = sug.items
      .map((r, k) => {
        if (r.kind === 'd') {
          const d = D[r.i],
            [a, b] = L.dname(d);
          return `<div data-k="${k}" id="suggestion-${k}" role="option" aria-selected="false"><span>${esc(a)}</span>${b ? `<span class="s">${esc(b)}</span>` : ''}<span class="k">${esc(t('sugDir'))} · ${esc(L.tier(d.tier))}</span></div>`;
        }
        const f = F[r.i];
        return `<div data-k="${k}" id="suggestion-${k}" role="option" aria-selected="false"><span>${esc(L.ftitle(f))}${f.x ? '<span class="pick-only">' + t('onlyPick') + '</span>' : ''}</span><span class="s">${esc([f.year,shortCredits(directorCredits(f),undefined,creditName)].filter(Boolean).join(' · '))}</span><span class="k">${esc(workKind(f) || t('sugFilm'))}</span></div>`;
      })
      .join('');
    highlight20(box,text.trim());
    box.setAttribute('role', 'listbox');
    box.setAttribute('aria-label', tr('搜索联想','Search suggestions'));
    box.hidden = false;
    syncSuggestions();
    box.querySelectorAll('div[data-k]').forEach(
      (el) =>
        (el.onmousedown = (e) => {
          e.preventDefault();
          pick(+el.dataset.k);
        })
    );
  }
  function pick(k) {
    const r = sug.items[k];
    if (!r) return;
    const D = ix.data.directors,
      F = ix.data.films;
    let val;
    if (r.kind === 'd') {
      const d = D[r.i];
      val = L.lang === 'en' ? d.en || d.name : d.name;
    } else {
      const f = F[r.i];
      val = ((L.lang === 'en' ? f.orig : f.zh) || f.orig || f.zh) + (f.year ? ' ' + f.year : '');
    }
    const ta = $('#q'),
      { a, b } = curLine();
    ta.value = ta.value.slice(0, a) + val + ta.value.slice(b);
    const pos = a + val.length;
    ta.setSelectionRange(pos, pos);
    ta.focus();
    $('#sugg').hidden = true;
    sug.items = [];
  }
  $('#q').addEventListener('input', suggest);
  $('#q').addEventListener('focus', () => {
    if (ix && !$('#q').value.trim()) historyMenu();
  });
  $('#sugg').addEventListener('keydown', e => {
    if (e.key === 'Escape') { $('#q').focus(); $('#sugg').hidden = true; }
  });
  $('#sugg').addEventListener('focusout', e => {
    if (!$('#sugg').contains(e.relatedTarget) && e.relatedTarget !== $('#q')) $('#sugg').hidden = true;
  });
  $('#q').addEventListener('blur', () => setTimeout(() => {
    if (document.activeElement !== $('#q') && !$('#sugg').contains(document.activeElement)) $('#sugg').hidden = true;
  }, 100));
  $('#q').addEventListener('keydown', (e) => {
    if ($('#sugg').hidden) return;
    if (!sug.items.length) {
      if (e.key === 'Escape') $('#sugg').hidden = true;
      if (e.key === 'ArrowDown') { e.preventDefault(); $('[data-recall]')?.focus(); }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      sug.on = (sug.on + (e.key === 'ArrowDown' ? 1 : -1) + sug.items.length) % sug.items.length;
      $('#sugg')
        .querySelectorAll('div[data-k]')
        .forEach((el, k) => {
          el.classList.toggle('on', k === sug.on);
          el.setAttribute('aria-selected', String(k === sug.on));
          if (k === sug.on) el.scrollIntoView({block:'nearest', inline:'nearest'});
        });
      syncSuggestions();
    } else if ((e.key === 'Enter' || e.key === 'Tab') && sug.on >= 0 && !(e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      pick(sug.on);
    } else if (e.key === 'Escape') {
      $('#sugg').hidden = true;
    }
  });

  const eras = [
    ['Bazin/Doniol-Valcroze/Rivette', '1951–1968', '新浪潮诞生，作者论成形', 'New Wave and the auteur theory', '156889860'],
    ['Comolli/Daney', '1968–1980', '政治化与理论化的年代', 'The political and theoretical years', '161936458'],
    ['Toubiana', '1981–1990', '回归影评，重新拥抱作者电影', 'A return to criticism and auteurs', '139593559'],
    ['Jousse/de Baecque/Tesson', '1991–2002', '向亚洲与世界电影敞开', 'Opening to Asian and world cinema', '139677140'],
    ['Frodon', '2003–2009', '关注当代国际作者', 'Contemporary international auteurs', '139172682'],
    ['Delorme', '2009–2020', '鲜明而激进的审美立场', 'A sharp, radical aesthetic stance', '135900179'],
    ['Uzal', '2020–', '当下', 'The present', '139173312']
  ];
  const repository = 'https://github.com/NathanZhe/cahiers-du-repertoire';
  const number = n => n.toLocaleString('en-US');
  const eraNames = {
    'Bazin/Doniol-Valcroze/Rivette': 'André Bazin / Jacques Doniol-Valcroze / Jacques Rivette',
    'Comolli/Daney': 'Jean-Louis Comolli / Serge Daney',
    Toubiana: 'Serge Toubiana',
    'Jousse/de Baecque/Tesson': 'Thierry Jousse / Antoine de Baecque / Charles Tesson',
    Frodon: 'Jean-Michel Frodon',
    Delorme: 'Stéphane Delorme',
    Uzal: 'Marcos Uzal'
  };
  let aboutVersion = 0, selectedEra = 0;
  function setupTimeline(counts) {
    const buttons = [...document.querySelectorAll('#era-tabs button')];
    function select(i) {
      selectedEra = i;
      buttons.forEach((el, j) => {
        el.setAttribute('aria-selected', i === j);
        el.tabIndex = i === j ? 0 : -1;
      });
      const [key, years, zh, en] = eras[i];
      const panel = $('#era-card');
      panel.setAttribute('aria-labelledby', buttons[i].id);
      panel.innerHTML = `<div><small>${years}</small><h3>${esc(eraNames[key] || key)}</h3>${tr(zh,en)}</div>
        <a href="?bm=f&amp;period=${encodeURIComponent(key)}&amp;lang=${L.lang}">
        <strong>${number(counts[i])}</strong>${tr('部影片 · 浏览这个时期 →','films · Browse this era →')}</a>`;
    }
    buttons.forEach((el, i) => {
      el.onclick = () => select(i);
      el.onkeydown = e => {
        const end = buttons.length;
        const j = { ArrowLeft: (i+end-1)%end, ArrowRight: (i+1)%end, Home: 0, End: end-1 }[e.key];
        if (!Number.isInteger(j)) return;
        e.preventDefault();
        select(j);
        buttons[j].focus();
      };
    });
    select(selectedEra);
    const active = buttons[selectedEra];
    active.parentElement.scrollLeft = active.offsetLeft - buttons[0].offsetLeft;
  }
  function aboutTags() {
    const filmLabel = (...tags) => '<span class="film-tags">' + tags.map(x => '<span>' + x + '</span>').join('') + '</span>';
    const tags = [
      [badge({tier:'核心'}), tr('5 部及以上作品获中好评','5 or more selected films'), tr('导演有至少 5 部作品获手册中好评。','At least five films by this director appear in the index.')],
      [badge({tier:'常客'}), tr('2–4 部作品获中好评','2–4 selected films'), tr('导演有 2 至 4 部作品获手册中好评。','Two to four films by this director appear in the index.')],
      [badge({tier:'入选1部'}), tr('1 部作品获中好评','1 selected film'), tr('目前仅有一部作品入选，不代表导演只拍过一部电影。','One film by this director is listed, regardless of the size of their filmography.')],
      [filmLabel(t('tagTop10')), tr('入选编辑部年度十佳','Selected for the annual Top 10'), tr('影片详情页列出入选年份与名次，点击年份可看完整榜单。','The film page shows the year and rank. Select a year to see the full list.')],
      [filmLabel(t('tagS4'), t('tagS5')), tr('手册在 Allociné 的星级','Cahiers ratings on Allociné'), tr('《电影手册》在法国影评网站 Allociné 上给予该片四星或五星。','Cahiers awarded the film four or five stars on the French film site Allociné.')],
      [filmLabel(tr('Delorme 时期中好评','Delorme era')), tr('获中好评时的主编时期','Editorial era of the review'), tr('以影片获中好评时的主编划分，可能与影片出品年份不同。','The era reflects when Cahiers reviewed the film, which can differ from its release year.')],
      [filmLabel(tr('编辑个人十佳','Editor’s Top 10')), tr('入选某位编辑的个人年度十佳','An individual editor’s selection'), tr('这是编辑的个人选择。点击影片详情中的编辑名，可查阅其历年片单。','Select the editor’s name on a film page to explore their individual lists across the years.')]
    ];
    return tags.map(([tag,desc,tip],i) => `<div class="paper tag-guide" tabindex="0" aria-describedby="tip-${i}">
      ${tag}<small>${desc}</small><div role="tooltip" id="tip-${i}">${tip}</div></div>`).join('');
  }
  function aboutSources(counts, years, span) {
    const external = (url, label) => `<a href="${esc(url)}" target="_blank" rel="noopener">${label}</a>`;
    const doulist = (id, name) => external('https://www.douban.com/doulist/' + id + '/', name + ' ↗');
    const person = (id, name) => external('https://www.douban.com/people/' + id + '/', name);
    const curators = person('migong9606','大耳朵迷宫') + ' · ' + person('164242014','Olafisaac');
    const count = key => number(selectedFilms.filter(f => f[key]).length);
    const view = tr('查看来源','Source');
    const links = eras.map(([key,,,,id]) => doulist(id, eraNames[key] || key)).join('');
    const sources = [
      [eras.length + tr(' 个主编时期豆列',' editorial era lists'), curators,
        number(counts.reduce((a,b) => a+b,0)) + tr(' 部',' entries'),
        `<details><summary>${tr('展开豆列','View lists')}</summary>${links}</details>`],
      [tr('历年十佳 ','Annual Top 10 ') + span, curators, years.length + tr(' 年 · ',' years · ') + count('t') + tr(' 部',' films'), doulist('137680612',view)],
      [tr('手册四星 / 五星','Cahiers 4★ / 5★'), person('36941035','弓长忄享'), count('s4') + ' / ' + count('s5') + tr(' 部',' films'),
        doulist('151129652',tr('四星','4★')) + '　' + doulist('46469562',tr('五星','5★'))],
      [tr('原始 Excel 表','Original spreadsheet'), person('142230412','本位'), tr('项目起点','Project origin'),person('142230412',view + ' ↗')],
      [tr('手册编辑十佳','Editors’ Top 10 lists'), curators, '<span id="source-editors">…</span>' + tr(' 位编辑',' editors'),listLink('editors',1,tr('查看编辑 →','View editors →'))],
      ['TMDB · Wikidata · Commons', tr('开放数据社区','Open data community'), tr('简介 · 海报 · 剧照 · 照片','Synopses · Posters · Stills · Photos'),
        external('https://www.themoviedb.org/', 'TMDB ↗') + ' · ' + external('https://www.wikidata.org/', 'Wikidata ↗') + ' · ' + external('https://commons.wikimedia.org/', 'Commons ↗')]
    ];
    return sources.map(([title,by,metric,action]) => `<article class="paper"><h3>${title}</h3>
      <small>${tr('整理 · ','By ')}${by}</small><strong>${metric}</strong><div>${action}</div></article>`).join('');
  }
  async function about() {
    const version = ++aboutVersion;
    const root = $('#about');
    const [top, editors,fest] = await Promise.all([cachedFile('data/top10.json'), cachedFile('data/editors.json'),cachedFile('data/festivals/index.json')]);
    if (version !== aboutVersion) return;
    const years = Object.keys(top).filter(y => /^\d{4}$/.test(y)).map(Number);
    if (!years.length) {
      root.textContent = tr('榜单数据加载失败，请刷新重试。','Could not load the lists. Please reload.');
      return;
    }
    const start = Math.min(...years), last = Math.max(...years), span = start + '–' + last;
    const films = selectedFilms, directors = ix.data.directors;
    const counts = eras.map(([key]) => films.filter(f => f.p.includes(key)).length);
    const values = [films.length, directors.length, last-start+1, editors.editors?.length].map(n => n == null ? '—' : number(n));
    const stats = [tr('部影片','Films'),tr('位导演','Directors'),tr('年 · ','Years · ') + span,tr('位编辑的个人十佳','Editors with personal lists')];
    const heading = (label,title) => `<div class="eyebrow">${label}</div><h2>${title}</h2>`;
    const uses = [
      [tr('查询','Search'),tr('输入片名或导演名，查看手册的推荐记录。','Search by film title or director to see the magazine’s selections.'),listLink('film','1353745',tr('试试《精疲力尽》 →','Try Breathless →'))],
      [tr('索引','Browse'),tr('按年代、国家、类型、主编时期浏览全部影片，或翻阅历年十佳。','Browse by decade, country, genre or editorial era, or explore the annual Top 10 lists.'),listLink('top10',1960,tr('打开 1960 年度十佳 →','Open the 1960 Top 10 →'))],
      [tr('浏览器插件','Browser extension'),tr('在豆瓣、Letterboxd 影片页上直接显示导演的手册分档。','See the director’s Cahiers tier on film pages on Douban and Letterboxd.'),`<a href="${repository}/tree/main/extension" target="_blank" rel="noopener">${tr('安装插件','Install the extension')} ↗</a>`]
    ];
    root.innerHTML = `
      <section><div class="eyebrow">${tr('关于本站 · About','About')}</div>
      <h1>${tr('一份非官方的《电影手册》<br>推荐影片与导演索引','An unofficial index of films and directors championed by Cahiers du cinéma')}</h1>
      <p class="intro-copy">${tr('收录 ' + start + ' 年至今经《电影手册》中好评、入选年度十佳或获 Allociné 四星以上评价的影片，以及拍摄它们的导演。','Since ' + start + ', this index covers films rated fair or better by Cahiers, its annual Top 10 selections and films it rated four or five stars on Allociné, along with their directors.')}</p>
      <p class="muted">${tr('开发：Nathan (kis) Zhe','Developed by Nathan (kis) Zhe')}</p>
      <div class="about-numbers">${stats.map((label,i) => '<div><strong>' + values[i] + '</strong><small>' + label + '</small></div>').join('')}</div></section>
      <section>${heading(tr('01 · 《电影手册》','01 · Cahiers du cinéma'), tr('七十余年，七个主编时期','Seven editorial eras in over seven decades'))}
      <p>${tr('《电影手册》（Cahiers du cinéma）1951 年创刊于巴黎，由安德烈·巴赞、雅克·多尼奥尔-瓦尔克罗兹等人创办。特吕弗、戈达尔、里维特、侯麦、夏布洛尔最初都是它的影评人，后来成为法国新浪潮的导演。杂志提出的「作者论」深刻影响了此后人们理解电影的方式。','André Bazin, Jacques Doniol-Valcroze and others founded Cahiers du cinéma in Paris in 1951. Truffaut, Godard, Rivette, Rohmer and Chabrol wrote for the magazine before becoming directors of the French New Wave. The magazine’s advocacy of auteur theory reshaped how audiences and critics understand cinema.')}</p>
      <p class="muted">${tr('名录以当时的主编命名这一时期。','Each era is named after the editors-in-chief of the time.')}</p>
      <div id="era-tabs" role="tablist" aria-label="${tr('主编时期','Editorial eras')}">${eras.map(([,years],i) =>
        `<button id="era-${i}" role="tab" aria-controls="era-card" style="flex-grow:${counts[i]}">${years}</button>`).join('')}</div>
      <div id="era-card" class="paper" role="tabpanel"></div></section>
      <section>${heading(tr('02 · 使用方法','02 · Getting started'),tr('三种用法','Three ways to explore'))}
      <div class="about-grid uses">${uses.map(([name,desc,link],i) => `<article class="paper"><b>0${i+1}</b><h3>${name}</h3><p>${desc}</p>${link}</article>`).join('')}</div></section>
      <section>${heading(tr('03 · 标签说明','03 · Key'),tr('页面上的标签','Understanding the labels'))}
      <div class="about-grid guide-grid">${aboutTags()}</div></section>
      <section>${heading(tr('04 · 数据来源与致谢','04 · Sources and acknowledgements'),tr('本站建立在这些整理工作之上','The work behind the index'))}
      <p class="intro-copy">${tr('名单来自豆瓣影迷整理的手册片单，经合并、去重，并以豆瓣、IMDb、Wikidata 核对导演与片名。感谢每一位整理者。','We combined lists compiled by film enthusiasts on Douban, removed duplicates and checked directors and titles against Douban, IMDb and Wikidata. We thank every curator.')}</p>
      <div class="about-grid sources">${aboutSources(counts, years, span)}</div></section>
      <section>${heading(tr('05 · 版权与免责','05 · Copyright and disclaimer'),tr('常见问题','Frequently asked questions'))}
      <div class="faq">${t('faq').map(([q,a],i) => `<button aria-expanded="false" aria-controls="answer-${i}">${q}</button>
        <p hidden id="answer-${i}">${a}${i ? '' : ' <a target="_blank" rel="noopener" href="https://www.cahiersducinema.com/">cahiersducinema.com ↗</a>'}</p>`).join('')}</div>
      <small>${tr('以上是本站对版权问题的理解和做法，不构成法律意见。','This describes our understanding and practice and does not constitute legal advice.')}</small></section>
      ${dataStatus(years,editors,fest)}
      <section class="feedback"><div><h3>${tr('发现错误或遗漏？','Found an error or omission?')}</h3>
      ${tr('欢迎指正，最好附上手册期号或豆瓣、IMDb 链接。','Please include the Cahiers issue number or a Douban or IMDb link if possible.')}</div>
      <a href="${repository}/issues" target="_blank" rel="noopener">${tr('在 GitHub 反馈','Report on GitHub')} ↗</a></section>
      <small>${tr('本站使用 TMDB API，但未获 TMDB 认可或认证。导演资料来自 Wikidata（CC0），照片来自 Wikimedia Commons 和 TMDB，版权归各摄影者。','This product uses the TMDB API but is not endorsed or certified by TMDB. Director data comes from Wikidata (CC0). Portraits come from Wikimedia Commons and TMDB and belong to their respective photographers.')}</small>`;
    $('#check-synopsis').onclick=e=>checkSynopsis(e.currentTarget);
    setupTimeline(counts);
    root.querySelectorAll('.tag-guide').forEach(card => {
      card.onclick = () => card.focus({ preventScroll: true });
      card.onkeydown = e => { if (e.key === 'Escape') card.blur(); };
    });
    root.querySelectorAll('.faq button').forEach(button => {
      button.onclick = () => {
        const answer = document.getElementById(button.getAttribute('aria-controls'));
        answer.hidden = !answer.hidden;
        button.setAttribute('aria-expanded', String(!answer.hidden));
      };
    });
    $('#source-editors').textContent = values[3];
  }

  $('#go').onclick = () => {
    if (ix) run(true);
  };
  $('#q').addEventListener('input', (e) => {
    const x = e.target;
    x.style.height = 'auto';
    x.style.height = Math.min(200, x.scrollHeight + 2) + 'px';
  });
  $('#q').addEventListener('keydown', (e) => {
    if (ix && !e.defaultPrevented && !e.isComposing && !e.shiftKey && e.key === 'Enter') {
      e.preventDefault();
      run(true);
    }
  });
  applyStatic();
  $('#status').textContent = t('loading');
  Promise.all([readJSON('data/site.json'), cachedFile('data/names.json'), readJSON('data/han.json').catch(() => null)])
    .then(([data, names, han]) => {
      M.setHan(han);
      filmNames = names;
      for (const d of data.directors) if (d.span) d.span = d.span.replace(/^(\d{4})[–-]\1$/, '$1');   // one film: one year
      ix = M.buildIndex(data);
      // Picks name films by Douban id, tm<TMDB id>, or ac-<Allociné id> for films without either.
      dbIndex = new Map(data.films.flatMap((f,i) => f.db ? [[String(f.db),i]] : filmKey(f) ? [[filmKey(f),i]] : []));
      selectedFilms = data.films.filter(selected);
      data.films.forEach((f,i)=>{
        filmIds.set(keyFor(f),i);
        if (filmKey(f)) recordIds.set(filmKey(f),i);
      });
      data.directors.forEach((d,i)=>{
        directorIds.set(d.name,i);
        if (d.q) qids.set(d.q,i);
      });
      readFavorites();
      readRecent();
      data.films.forEach((film,i) => {
        if (!selected(film)) return;
        for (const {y,n} of (film.r || []).filter(annualRank)) {
          if (!annualLists.has(y)) annualLists.set(y, []);
          annualLists.get(y).push({i,n});
        }
      });
      for (const [year,entries] of annualLists)
        annualLists.set(year, entries.sort((a,b)=>a.n-b.n).map(e=>e.i));
      // extra director name variants (other scripts/languages) load after first paint
      pendingAliases = readJSON('data/alt.json').then(alt => M.addAlt(ix, alt)).catch(() => {})
        .finally(() => { pendingAliases = null; });
      countOptions();
      setupCover();
      applyStatic();
      Object.assign(shell, { shelfTop, feedItem, visit, back, stepFilm, warm, mark: () => ({ href:location.href, pos:snapshot() }), entry: () => current.id, depth: () => current.record || 0 });
      const record = readRecord();
      const restored = !!current.record;
      const asked = new URLSearchParams(location.search), lost = !record && (asked.get('film') ? 'film' : asked.get('director') && 'director');
      if (record || lost) setURL({ film: null, director: null });
      browseControls();
      const pos = current.pos;
      const entry = current;
      const ready = restoreView(record, pos);
      document.documentElement.classList.remove('opening-view');
      return Promise.resolve(ready).then(async () => {
        if (phoneScreen.matches) setTimeout(prime, 700);
        shell.ready = entry !== current;
        if (shell.ready) return;
        shell.going = 'still';
        if (record) await openRecord(...record, restored);
        if (current === entry) restorePosition(pos);
        shell.going = '';
        shell.ready = true;
        if (lost) notice(lost === 'film' ? tr('这个链接指向的影片不在名录里，可以搜片名试试。','That link points to a film that isn’t in the index. Try searching for its title.') :
          tr('这个链接指向的导演不在名录里，可以搜姓名试试。','That link points to a director who isn’t in the index. Try searching by name.'));
      });
    })
    .catch((e) => {
      document.documentElement.classList.remove('opening-view');
      document.body.classList.remove('cover');
      $('#status').textContent = t('loadFail') + e.message;
    });
})();
