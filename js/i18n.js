(function (g) {
  'use strict';
  const COUNTRY = {'中国':'China','中国台湾':'Taiwan, China','中国香港':'Hong Kong, China','丹麦':'Denmark','乌克兰':'Ukraine','乌兹别克斯坦':'Uzbekistan','乌拉圭':'Uruguay','乍得':'Chad','亚美尼亚':'Armenia','以色列':'Israel','伊拉克':'Iraq','伊朗':'Iran','俄罗斯':'Russia','保加利亚':'Bulgaria','克罗地亚':'Croatia','冰岛':'Iceland','几内亚':'Guinea','几内亚比绍':'Guinea-Bissau','刚果（金）':'DR Congo','加拿大':'Canada','匈牙利':'Hungary','北马其顿':'North Macedonia','南非':'South Africa','卢旺达':'Rwanda','印度':'India','印度尼西亚':'Indonesia','危地马拉':'Guatemala','叙利亚':'Syria','吉尔吉斯斯坦':'Kyrgyzstan','哈萨克斯坦':'Kazakhstan','哥伦比亚':'Colombia','哥斯达黎加':'Costa Rica','喀麦隆':'Cameroon','土耳其':'Turkey','埃及':'Egypt','埃塞俄比亚':'Ethiopia','塔吉克斯坦':'Tajikistan','塞内加尔':'Senegal','塞尔维亚':'Serbia','墨西哥':'Mexico','多米尼加':'Dominican Republic','奥地利':'Austria','委内瑞拉':'Venezuela','尼日利亚':'Nigeria','尼日尔':'Niger','尼泊尔':'Nepal','巴勒斯坦':'Palestine','巴基斯坦':'Pakistan','巴拉圭':'Paraguay','巴西':'Brazil','布基纳法索':'Burkina Faso','希腊':'Greece','德国':'Germany','意大利':'Italy','拉脱维亚':'Latvia','挪威':'Norway','捷克':'Czechia','摩洛哥':'Morocco','斯洛伐克':'Slovakia','斯洛文尼亚':'Slovenia','斯里兰卡':'Sri Lanka','新加坡':'Singapore','新西兰':'New Zealand','日本':'Japan','智利':'Chile','柬埔寨':'Cambodia','格鲁吉亚':'Georgia','比利时':'Belgium','毛里塔尼亚':'Mauritania','沙特阿拉伯':'Saudi Arabia','法国':'France','波兰':'Poland','波黑':'Bosnia and Herzegovina','泰国':'Thailand','海地':'Haiti','澳大利亚':'Australia','爱尔兰':'Ireland','爱沙尼亚':'Estonia','玻利维亚':'Bolivia','瑞典':'Sweden','瑞士':'Switzerland','科特迪瓦':'Ivory Coast','科索沃':'Kosovo','秘鲁':'Peru','突尼斯':'Tunisia','立陶宛':'Lithuania','约旦':'Jordan','缅甸':'Myanmar','罗马尼亚':'Romania','美国':'United States','芬兰':'Finland','苏丹':'Sudan','英国':'United Kingdom','荷兰':'Netherlands','莱索托':'Lesotho','菲律宾':'Philippines','葡萄牙':'Portugal','西班牙':'Spain','贝宁':'Benin','赞比亚':'Zambia','越南':'Vietnam','阿塞拜疆':'Azerbaijan','阿富汗':'Afghanistan','阿尔及利亚':'Algeria','阿根廷':'Argentina','韩国':'South Korea','马来西亚':'Malaysia','马里':'Mali','黎巴嫩':'Lebanon'};
  const CONTINENT = {'亚洲':'Asia','北美洲':'North America','南美洲':'South America','大洋洲':'Oceania','欧洲':'Europe','非洲':'Africa'};
  const TIER = {'核心':'Core','常客':'Regular','入选1部':'One film'};
  const S = {
    zh: {
      unsupported: '不支持链接搜索，请输入片名或导演名',
      credit: '影片简介与海报来自 TMDB，本站未获 TMDB 认可或认证。',
      title: '手册名录', sub: '输入片名或导演名，查看导演是否受到《电影手册》好评。',
      tabBrowse: '索引', bmDir: '好评导演', bmFilm: '好评电影', bfFText: '筛选片名或导演…', bfAllTag: '手册标记', sortRanks: '年度十佳次数', sortRandom: '随机', bfCountF: n => `共 ${n} 部影片`, bfMoreF: n => `再显示 ${n} 部`, sortYearD: '按年份（新→旧）', sortYearA: '按年份（旧→新）', sortTitle: '按片名', bfEraF: d => `${d} 年代`, bfText: '筛选名字…', bfAllTier: '全部分档', bfAllCont: '全部大洲', bfAllCountry: '全部国家/地区', bfAllEra: '全部年代',
      bfEra: d => `${d} 年代有入选`, sortN: '按入选部数', sortRecent: '按近十年入选', sortLast: '按最近入选年份', sortTop10: '按年度十佳次数', sortName: '按名字',
      bfCount: n => `共 ${n} 位导演`, bfMore: n => `再显示 ${n} 位`, share: '复制链接', copied: '已复制链接',
      sugDir: '导演', sugFilm: '影片',
      tabSearch: '扉页', tabFest: '电影节', tabAbout: '说明', go: '查询', live: '名单里查不到时，联网查 Wikidata',
      placeholder: '每行一条，可以一次查多条，例如：\n花样年华\nHong Sang-soo\nAnatomie d\'une chute 2023',
      loading: '正在加载数据…', hint: 'Ctrl/⌘ + Enter 也可以查询', loadFail: '数据加载失败：',
      query: '查询：', badge: t => '手册·' + t, notListed: '不在手册名单', country: '', films: n => `手册入选 <b>${n}</b> 部`,
      recent: n => `近十年 <b>${n}</b> 部`, top10: n => `年度十佳 <b>${n}</b> 次`, s5: n => `Allociné 五星 <b>${n}</b> 次`, s4: n => `Allociné 四星 <b>${n}</b> 次`,
      filmList: n => `入选影片（${n}）`, tagTop10: '年度十佳', tagS5: 'Allociné 五星', tagS4: 'Allociné 四星',
      director: '导演：', dirLine: (n, c) => `入选 ${n} 部${c ? ' · ' + c : ''}`, inList: p => `这部片本身就在手册好评片单里${p ? '（' + p + ' 时期）' : ''}`,
      notInListFilm: '这部片不在手册片单里，导演信息来自 Wikidata', fuzzy: '没有完全一致的结果，下面是名字里包含这几个字的：',
      notFound: '名单里没有找到。', checking: '名单里没有完全一致的结果，正在查 Wikidata…', wdNone: 'Wikidata 上也没有找到这部片。可以试试原名或英文名。',
      wdFail: e => `联网查询失败（${e}），请稍后再试。`, festNone: '还没有导入电影节片单。电影节公布片单后会出现在这里。', festLoading: '加载中…',
      festSummary: (n, h) => `共 ${n} 部，其中 <b>${h}</b> 部出自手册好评导演。`, festLink: '官方片单 ↗', festUpdated: d => ' · 更新于 ' + d,
      festRest: n => `其余 ${n} 部（导演不在手册名单）`, festDefault: '片单',
      about: (nd, nf, a, b, c, v, src) => `<p>名单来自《电影手册》历年好评影片的整理：原始好评片单、各主编时期豆列、历年十佳、Allociné 上的手册四星和五星评分等，共 <b>${nd}</b> 位导演、<b>${nf}</b> 部影片。</p>
        <p>分档按导演入选手册好评片单的片数：<span class="badge b-核心">核心</span> 5 部以上（${a} 位）、<span class="badge b-常客">常客</span> 2–4 部（${b} 位）、<span class="badge b-入选1部">入选1部</span>（${c} 位）。</p>
        <p>导演的中文名来自豆瓣；英文名、原名，以及名单以外影片的导演信息来自豆瓣和 <a href="https://www.wikidata.org" target="_blank" rel="noopener">Wikidata</a>。</p>
        <p>数据版本：${v}（${src}）</p>`,
      foot: (v, nd, nf) => `数据版本 ${v} · ${nd} 位导演 · ${nf} 部影片 · 非官方的影迷工具，与《电影手册》杂志无关`, toggle: 'EN',
    },
    en: {
      unsupported: "Links aren't supported. Please enter a film title or director name.",
      credit: 'This product uses the TMDB API but is not endorsed or certified by TMDB.',
      title: 'Cahiers du Répertoire', sub: 'Enter a film title or director name to see whether the director is favoured by Cahiers du cinéma.',
      tabBrowse: 'Browse', bmDir: 'Directors', bmFilm: 'Films', bfFText: 'Filter by title or director…', bfAllTag: 'Cahiers marks', sortRanks: 'Top 10 appearances', sortRandom: 'Shuffle', bfCountF: n => `${n} films`, bfMoreF: n => `Show ${n} more`, sortYearD: 'Newest first', sortYearA: 'Oldest first', sortTitle: 'Title', bfEraF: d => `${d}s`, bfText: 'Filter by name…', bfAllTier: 'All tiers', bfAllCont: 'All continents', bfAllCountry: 'All countries', bfAllEra: 'Any decade',
      bfEra: d => `Selected in the ${d}s`, sortN: 'Most films selected', sortRecent: 'Most since 2016', sortLast: 'Most recently selected', sortTop10: 'Most annual top 10s', sortName: 'Name',
      bfCount: n => `${n} directors`, bfMore: n => `Show ${n} more`, share: 'Copy link', copied: 'Link copied',
      sugDir: 'Director', sugFilm: 'Film',
      tabSearch: 'Home', tabFest: 'Festivals', tabAbout: 'About', go: 'Search', live: 'Look up Wikidata when not on the list',
      placeholder: 'One per line, several at once, e.g.:\nIn the Mood for Love\nHong Sang-soo\nAnatomie d\'une chute 2023',
      loading: 'Loading data…', hint: 'Ctrl/⌘ + Enter also searches', loadFail: 'Could not load data: ',
      query: 'Query: ', badge: t => 'Cahiers · ' + (TIER[t] || t), notListed: 'Not on the Cahiers list', films: n => `<b>${n}</b> film${n > 1 ? 's' : ''} selected by Cahiers`,
      recent: n => `<b>${n}</b> since 2016`, top10: n => `<b>${n}</b>× annual top 10`, s5: n => `Allociné 5★ ×<b>${n}</b>`, s4: n => `Allociné 4★ ×<b>${n}</b>`,
      filmList: n => `Selected films (${n})`, tagTop10: 'Top 10', tagS5: 'Allociné 5★', tagS4: 'Allociné 4★',
      director: 'Director: ', dirLine: (n, c) => `${n} film${n > 1 ? 's' : ''}${c ? ' · ' + c : ''}`, inList: p => `This film is itself on the Cahiers list${p ? ' (' + p + ' era)' : ''}`,
      notInListFilm: 'This film is not on the Cahiers list; director info from Wikidata', fuzzy: 'No exact match. Names containing your text:',
      notFound: 'Not found on the list.', checking: 'No exact match on the list, checking Wikidata…', wdNone: 'Not found on Wikidata either. Try the original or English title.',
      wdFail: e => `Online lookup failed (${e}). Please try again later.`, festNone: 'No festival line-ups imported yet. They will appear here once announced.', festLoading: 'Loading…',
      festSummary: (n, h) => `${n} films, <b>${h}</b> by directors favoured by Cahiers.`, festLink: 'Official line-up ↗', festUpdated: d => ' · updated ' + d,
      festRest: n => `Other ${n} films (directors not on the list)`, festDefault: 'Line-up',
      about: (nd, nf, a, b, c, v, src) => `<p>The list is compiled from films favoured by Cahiers du cinéma over the years: the original selections, lists for each editorial era, the annual top 10s, and Cahiers' 4- and 5-star ratings on Allociné. It covers <b>${nd}</b> directors and <b>${nf}</b> films.</p>
        <p>Tiers by number of selected films: <span class="badge b-核心">Core</span> 5 or more (${a}), <span class="badge b-常客">Regular</span> 2–4 (${b}), <span class="badge b-入选1部">One film</span> (${c}).</p>
        <p>Chinese names come from Douban; English and original names, and directors of films not on the list, come from Douban and <a href="https://www.wikidata.org" target="_blank" rel="noopener">Wikidata</a>.</p>
        <p>Data version: ${v} (${src})</p>`,
      foot: (v, nd, nf) => `Data ${v} · ${nd} directors · ${nf} films · An unofficial fan project, not affiliated with Cahiers du cinéma`, toggle: '中文',
    }
  };
  let lang = new URLSearchParams(location.search).get('lang');
  try { lang = lang || localStorage.getItem('lang'); } catch {}
  if (!lang) lang = (navigator.language || '').startsWith('zh') ? 'zh' : 'en';
  if (!S[lang]) lang = 'zh';
  try { localStorage.setItem('lang', lang); } catch {}
  g.I18N = {
    get lang() { return lang; },
    set(l) { lang = l; try { localStorage.setItem('lang', l); } catch (e) {} },
    t(k, ...a) { const v = S[lang][k]; return typeof v === 'function' ? v(...a) : v; },
    country: c => lang === 'en' ? (COUNTRY[c] || c) : c,
    continent: c => lang === 'en' ? (CONTINENT[c] || c) : c,
    tier: c => lang === 'en' ? (TIER[c] || c) : c,
    // primary + secondary display names for a director
    dname: d => lang === 'en' ? [d.en || d.name, ''] : [d.name, d.en && d.en !== d.name ? d.en : ''],
    // film title display
    ftitle: f => lang === 'en'
      ? ((f.en && f.en.toLowerCase() !== (f.orig || '').toLowerCase()) ? `${f.orig}（${f.en}）`.replace('（', ' (').replace('）', ')') : (f.orig || f.zh))
      : (f.zh && f.zh !== f.orig ? `${f.zh}（${f.orig}）` : (f.orig || f.zh)),
  };
})(window);
