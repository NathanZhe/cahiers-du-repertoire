(function (g) {
  'use strict';
  const COUNTRY = {'中国':'China','中国台湾':'Taiwan, China','中国香港':'Hong Kong, China','丹麦':'Denmark','乌克兰':'Ukraine','乌兹别克斯坦':'Uzbekistan','乌拉圭':'Uruguay','乍得':'Chad','亚美尼亚':'Armenia','以色列':'Israel','伊拉克':'Iraq','伊朗':'Iran','俄罗斯':'Russia','保加利亚':'Bulgaria','克罗地亚':'Croatia','冰岛':'Iceland','几内亚':'Guinea','几内亚比绍':'Guinea-Bissau','刚果（金）':'DR Congo','加拿大':'Canada','匈牙利':'Hungary','北马其顿':'North Macedonia','南非':'South Africa','卢旺达':'Rwanda','印度':'India','印度尼西亚':'Indonesia','危地马拉':'Guatemala','叙利亚':'Syria','吉尔吉斯斯坦':'Kyrgyzstan','哈萨克斯坦':'Kazakhstan','哥伦比亚':'Colombia','哥斯达黎加':'Costa Rica','喀麦隆':'Cameroon','土耳其':'Turkey','埃及':'Egypt','埃塞俄比亚':'Ethiopia','塔吉克斯坦':'Tajikistan','塞内加尔':'Senegal','塞尔维亚':'Serbia','墨西哥':'Mexico','多米尼加':'Dominican Republic','奥地利':'Austria','委内瑞拉':'Venezuela','尼日利亚':'Nigeria','尼日尔':'Niger','尼泊尔':'Nepal','巴勒斯坦':'Palestine','巴基斯坦':'Pakistan','巴拉圭':'Paraguay','巴西':'Brazil','布基纳法索':'Burkina Faso','希腊':'Greece','德国':'Germany','意大利':'Italy','拉脱维亚':'Latvia','挪威':'Norway','捷克':'Czechia','摩洛哥':'Morocco','斯洛伐克':'Slovakia','斯洛文尼亚':'Slovenia','斯里兰卡':'Sri Lanka','新加坡':'Singapore','新西兰':'New Zealand','日本':'Japan','智利':'Chile','柬埔寨':'Cambodia','格鲁吉亚':'Georgia','比利时':'Belgium','毛里塔尼亚':'Mauritania','沙特阿拉伯':'Saudi Arabia','法国':'France','波兰':'Poland','波黑':'Bosnia and Herzegovina','泰国':'Thailand','海地':'Haiti','澳大利亚':'Australia','爱尔兰':'Ireland','爱沙尼亚':'Estonia','玻利维亚':'Bolivia','瑞典':'Sweden','瑞士':'Switzerland','科特迪瓦':'Ivory Coast','科索沃':'Kosovo','秘鲁':'Peru','突尼斯':'Tunisia','立陶宛':'Lithuania','约旦':'Jordan','缅甸':'Myanmar','罗马尼亚':'Romania','美国':'United States','芬兰':'Finland','苏丹':'Sudan','英国':'United Kingdom','荷兰':'Netherlands','莱索托':'Lesotho','菲律宾':'Philippines','葡萄牙':'Portugal','西班牙':'Spain','贝宁':'Benin','赞比亚':'Zambia','越南':'Vietnam','阿塞拜疆':'Azerbaijan','阿富汗':'Afghanistan','阿尔及利亚':'Algeria','阿根廷':'Argentina','韩国':'South Korea','马来西亚':'Malaysia','马里':'Mali','黎巴嫩':'Lebanon'};
  const CONTINENT = {'亚洲':'Asia','北美洲':'North America','南美洲':'South America','大洋洲':'Oceania','欧洲':'Europe','非洲':'Africa'};
  const TIER = {'核心':'Core','常客':'Regular','入选1部':'One film'};
  const S = {
    zh: {
      unsupported: '不支持链接搜索，请输入片名或导演名',
      viewed: '最近浏览', library: '收藏', favorites: '收藏导演', watchTitle: '想看', recentTitle: '最近查询', emptySearch: '暂未找到匹配记录',
      emptyHelp: '试试影片原名、英文译名或导演姓名。未收录可能与译名、资料进度或影片尚未获评有关，不能据此判断为差评。',
      yearMismatch: (title, year) => `未找到 ${year} 年的《${title}》，以下是其他年份的匹配结果。`,
      surprise: '随机一部', listGuide: '关于历年榜单',
      listNotes: ['1951–1968 年部分榜单另收录第 11 名起的扩展十佳。','1969–1980 年《电影手册》未评选年度十佳。','本站暂缺 2003 年年度榜单资料。','年代十佳独立于年度榜，目前部分年代榜尚未收录完整。','沿用原榜并列名次，部分年份超过十部影片。'],
      coverLabel: '封面', dailyStill: '每日剧照', shuffleStill: '随机', todayStill: '回到今日',
      randomStill: '随机剧照', viewStill: '查看影片详情 · ',
      credit: '影片简介、海报与剧照来自 TMDB，本站未获 TMDB 认可或认证。',
      title: '手册名录', sub: '输入片名或导演名，查看导演是否受到《电影手册》中好评。',
      tabBrowse: '索引', onlyPick: '仅编辑个人十佳', tabStats: '统计', moreFilters: '更多筛选', byline: '导演：', editorsPicks: '编辑之选', bmDir: '中好评导演', bmFilm: '中好评电影', bfFText: '筛选片名或导演…', bfAllTag: '手册标记', sortRanks: '年度十佳次数', sortRandom: '随机', bfCountF: n => `共 ${n} 部影片`, bfMoreF: n => `再显示 ${n} 部`, sortYearD: '按年份（新→旧）', sortYearA: '按年份（旧→新）', sortTitle: '按片名', bfEraF: d => `${d} 年代`, bfText: '筛选名字…', bfAllTier: '全部分档', bfAllCont: '全部大洲', bfAllCountry: '全部国家/地区', bfAllEra: '全部年代',
      bfEra: d => `${d} 年代有入选`, sortN: '按入选部数', sortRecent: '按 2016 年以来入选部数', sortLast: '按最近入选年份', sortTop10: '按年度十佳次数', sortName: '按名字',
      bfCount: n => `共 ${n} 位导演`, bfMore: n => `再显示 ${n} 位`, share: '复制链接', copied: '已复制链接',
      sugDir: '导演', sugFilm: '影片',
      tabSearch: '扉页', tabFest: '电影节', tabAbout: '说明', go: '查询', live: '名单里查不到时，联网查 Wikidata',
      placeholder: '每行一条，可以一次查多条，例如：\n花样年华\nHong Sang-soo\nAnatomie d\'une chute 2023',
      loading: '正在加载数据…', hint: 'Ctrl/⌘ + Enter 也可以查询', loadFail: '数据加载失败：',
      query: '查询：', badge: t => '手册·' + t, notListed: '不在手册名单', country: '', films: n => `手册入选 <b>${n}</b> 部`,
      recent: n => `2016 年以来 <b>${n}</b> 部`, top10: n => `年度十佳 <b>${n}</b> 次`, s5: n => `Allociné 五星 <b>${n}</b> 次`, s4: n => `Allociné 四星 <b>${n}</b> 次`,
      filmList: n => `入选影片（${n}）`, tagTop10: '年度十佳', tagS5: 'Allociné 五星', tagS4: 'Allociné 四星',
      director: '导演：', dirLine: (n, c) => `入选 ${n} 部${c ? ' · ' + c : ''}`, inList: p => `这部片本身就在手册中好评片单里${p ? '（' + p + ' 时期）' : ''}`,
      notInListFilm: '这部片不在手册片单里，导演信息来自 Wikidata', fuzzy: '没有完全一致的结果，下面是名字里包含这几个字的：',
      notFound: '名单里没有找到。', checking: '名单里没有完全一致的结果，正在查 Wikidata…', wdNone: 'Wikidata 上也没有找到这部片。可以试试原名或英文名。',
      wdFail: e => `联网查询失败（${e}），请稍后再试。`, festNone: '还没有导入电影节片单。电影节公布片单后会出现在这里。', festLoading: '加载中…',
      festSummary: (n, h) => `共 ${n} 部，其中 <b>${h}</b> 部出自手册中好评导演。`, festLink: '官方片单 ↗', festUpdated: d => ' · 更新于 ' + d,
      festRest: n => `其余 ${n} 部（导演不在手册名单）`, festDefault: '片单',
      faq: [
        [
          "本站和《电影手册》是什么关系？",
          "没有关系。本站是影迷个人制作的非官方索引，未获《电影手册》认可，不代表其立场。提到刊名仅为说明信息来源。本站不使用杂志的 Logo、封面或版式。想读原文评论，请支持正版。"
        ],
        [
          "本站收录的内容有版权吗？",
          "本站只收录片名、导演、年份、十佳名次、星级等事实信息，并注明来自哪份片单。不收录、不转载手册的文章和评论。豆列是整理者的劳动成果，本站注明整理者并链接原豆列。"
        ],
        [
          "海报、剧照、简介和导演照片来自哪里？",
          "简介、海报与剧照通过 TMDB 公开接口获取，海报版权属于片方或发行方。导演资料来自 Wikidata（公共领域 CC0）。导演照片来自 Wikimedia Commons，版权归各摄影者，按各自许可证使用；Commons 没有照片的导演使用 TMDB 人物照。本站使用 TMDB API，但未获 TMDB 认可或认证。"
        ],
        [
          "我们不做哪些事？",
          "不收费、不放广告、不卖数据。不搬运豆瓣、Letterboxd、Allociné 的评分和短评，只放链接。不提供任何电影的观看或下载资源。"
        ],
        [
          "如果我是权利人或整理者，想修改或删除？",
          "请通过下方反馈方式联系，我们会在核实后尽快修改或删除。"
        ]
      ],
      foot: (v, nd, nf) => `数据版本 ${v} · ${nd} 位导演 · ${nf} 部影片 · 非官方的影迷工具，与《电影手册》杂志无关`, toggle: 'EN',
    },
    en: {
      unsupported: "Links aren't supported. Please enter a film title or director name.",
      viewed: 'Recently viewed', library: 'Library', favorites: 'Favorite Directors', watchTitle: 'Watchlist', recentTitle: 'Recent searches', emptySearch: 'No matching records',
      emptyHelp: 'Try the original title, an English title or the director’s name. Titles vary and coverage is incomplete. A missing entry does not imply a negative review.',
      yearMismatch: (title, year) => `No match for “${title}” in ${year}. Showing other years.`,
      surprise: 'Pick a film', listGuide: 'About the lists',
      listNotes: ['Some lists from 1951 to 1968 include extended rankings from 11th place onward.','Cahiers published no annual lists from 1969 to 1980.','The 2003 list is missing from this archive.','Decade lists are separate from annual lists. Some are incomplete.','Tied ranks are preserved, so some years have more than ten films.'],
      coverLabel: 'Cover', dailyStill: 'Daily still', shuffleStill: 'Shuffle', todayStill: 'Today',
      randomStill: 'Random still', viewStill: 'View film · ',
      credit: 'Film stills from TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.',
      title: 'Cahiers du Répertoire', sub: 'Enter a film title or director name to see whether the director is favoured by Cahiers du cinéma.',
      tabBrowse: 'Browse', onlyPick: "Editors' picks only", tabStats: 'Statistics', moreFilters: 'More filters', byline: 'Directed by ', editorsPicks: "Editors' Picks", bmDir: 'Directors', bmFilm: 'Films', bfFText: 'Filter by title or director…', bfAllTag: 'Cahiers marks', sortRanks: 'Top 10 appearances', sortRandom: 'Shuffle', bfCountF: n => `${n} films`, bfMoreF: n => `Show ${n} more`, sortYearD: 'Newest first', sortYearA: 'Oldest first', sortTitle: 'Title', bfEraF: d => `${d}s`, bfText: 'Filter by name…', bfAllTier: 'All tiers', bfAllCont: 'All continents', bfAllCountry: 'All countries', bfAllEra: 'Any decade',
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
      faq: [
        [
          "Is this site affiliated with Cahiers du cinéma?",
          "No. This independent fan project is neither endorsed by the magazine nor representative of its views. We name the magazine to identify our source and do not use its logo, covers or layouts. Please support the magazine by reading its original reviews on its website."
        ],
        [
          "What material does the index reproduce?",
          "We record facts such as titles, directors, years, rankings and star ratings, with links to the source lists. We do not reproduce articles or reviews from Cahiers. We credit the curators of the Douban lists and link to their work."
        ],
        [
          "Where do the posters, stills, synopses and portraits come from?",
          "Posters, film stills and synopses come from TMDB. Poster rights belong to the producers or distributors. Director data comes from Wikidata (CC0). Portraits from Wikimedia Commons belong to their photographers and are used under their respective licences; directors without a Commons photo use their TMDB profile picture. This product uses the TMDB API but is not endorsed or certified by TMDB."
        ],
        [
          "What does this site exclude?",
          "The site is free, carries no advertising and does not sell data. We link to Douban, Letterboxd and Allociné without copying their user ratings or reviews. We offer no film streams or downloads."
        ],
        [
          "How can a rights holder or curator request a correction or removal?",
          "Please contact us using the feedback link below. We will review your request and make any necessary changes or removals promptly."
        ]
      ],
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
