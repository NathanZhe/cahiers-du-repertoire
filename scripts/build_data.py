"""Combine 总表 export + Wikidata matches into the compact lookup.json used by the site and the extension."""
import urllib.parse, re, json, collections, sys, os, time, datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wikidata_util import sparql, v, qid
from opencc import OpenCC
t2s = OpenCC('t2s').convert
raw_p, wd_p, dm_p, bn_p, out_p = sys.argv[1:6]
raw = json.load(open(raw_p)); wd = json.load(open(wd_p)); dm = json.load(open(dm_p)); bn = json.load(open(bn_p))
qmap = {**{k: (q, 'film') for k, q in dm.items()}, **{k: (q, 'name') for k, q in bn['unique'].items()}}
db_res = json.load(open('build/douban_result.json')) if os.path.exists('build/douban_result.json') else {}
for name, r in db_res.items():
    if r['status'] in ('verified', 'new_qid', 'qid_corrected'): qmap[name] = (r['qid'], 'douban')
    elif r['status'] == 'qid_unconfirmed': qmap.pop(name, None)
MAN = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'manual_names.json')))
MAN.pop('_note', None)
for name, r in MAN.items():
    if r.get('q'): qmap[name] = (r['q'], 'manual')
missing = sorted({q for q, _ in qmap.values() if q not in wd['people']})
for i in range(0, len(missing), 300):
    vals = ' '.join(f'wd:{x}' for x in missing[i:i+300])
    for b in sparql(f'''SELECT ?d ?l ?lang ?kind WHERE {{ VALUES ?d {{{vals}}}
      {{ ?d rdfs:label ?l BIND("label" AS ?kind) }} UNION {{ ?d skos:altLabel ?l BIND("alias" AS ?kind) }} UNION {{ ?d wdt:P1559 ?l BIND("native" AS ?kind) }}
      BIND(lang(?l) AS ?lang)
      FILTER(?kind = "native" || ?lang IN ("en","fr","de","es","it","pt","zh","zh-hans","zh-cn","zh-hant","zh-tw","zh-hk","ja","ko","ru")) }}'''):
        p = wd['people'].setdefault(qid(v(b, 'd')), {'labels': {}, 'alias': [], 'native': []})
        k, l, lang = v(b, 'kind'), v(b, 'l'), v(b, 'lang')
        if k == 'label': p['labels'][lang] = l
        elif k == 'alias' and l not in p['alias']: p['alias'].append(l)
        elif k == 'native' and l not in p['native']: p['native'].append(l)
    time.sleep(1)
for q in missing: wd['people'].setdefault(q, {'labels': {}, 'alias': [], 'native': []})
json.dump(wd, open(wd_p, 'w'), ensure_ascii=False)

D = []; idx = {}
for d in raw['directors']:
    q, how = qmap.get(d['name'], (None, None))
    p = wd['people'].get(q, {}) if q else {}
    L = p.get('labels', {})
    en = L.get('en') or L.get('mul') or L.get('fr') or ''
    dbr = db_res.get(d['name'], {})
    if d['name'] in MAN: dbr = {'en': MAN[d['name']]['en']}; en = dbr['en']
    if dbr.get('en') and (not q or not en): en = dbr['en']
    if not en:  # Wikidata item without en/mul label: first Latin-script alias
        lat = [a for a in list(L.values()) + p.get('alias', []) if re.fullmatch(r"[A-Za-zÀ-ɏ .'\-]+", a)]
        en = collections.Counter(a for a in lat if ' ' in a).most_common(1)[0][0] if any(' ' in a for a in lat) else (lat[0] if lat else '')
    names = {d['name']} | ({dbr['en']} if dbr.get('en') else set())
    if q:
        names |= set(L.values()) | set(p.get('alias', [])) | set(p.get('native', []))
        names |= {t2s(x) for x in names}
    names.discard(''); names -= {'FICUNAM'}  # Wikidata 上误挂的别名
    if not en:
        lat = sorted(a for a in names if ' ' in a and re.fullmatch(r"[A-Za-zÀ-ɏ .'\-]+", a))
        en = lat[0] if lat else ''
    idx[d['name']] = len(D)
    D.append({'name': d['name'], 'en': en, 'native': (p.get('native') or [''])[0], 'country': d['country'], 'continent': d['continent'],
              'tier': (d['tier'] or '').split('（')[0], 'n': d['n'], 'recent': d['recent'], 'top10': d['top10'], 's4': d['star4'], 's5': d['star5'],
              'span': d['span'], 'last': d['last'], 'rep': d['rep'], 'q': q, 'qhow': how, 'alt': sorted(names - {d['name']})})
# merge directors that share a Wikidata QID (duplicates in the 总表)
byq = {}
merged = {}
for i, d in enumerate(D):
    if not d['q']: continue
    if d['q'] in byq:
        j = byq[d['q']]; a, b = D[j], d
        import re as _re
        cjk = lambda x: bool(_re.search(r'[\u4e00-\u9fff]', x['name']))
        keep, drop = (a, b) if (cjk(a), a['n'] or 0) >= (cjk(b), b['n'] or 0) else (b, a)
        if keep is b: D[j], D[i] = b, a; keep, drop = D[j], D[i]
        keep['alt'] = sorted(set(keep['alt']) | set(drop['alt']) | {drop['name']})
        keep['n'] = (keep['n'] or 0) + (drop['n'] or 0)
        for k in ('recent', 'top10', 's4', 's5'): keep[k] = (keep[k] or 0) + (drop[k] or 0)
        merged[drop['name']] = keep['name']
    else: byq[d['q']] = i
if merged:
    print('merged duplicates:', merged)
    D = [d for d in D if d['name'] not in merged]
    idx = {d['name']: k for k, d in enumerate(D)}
    for a, b in merged.items(): idx[a] = idx[b]

# Fix Douban titles split in the wrong place, e.g. zh '双峰' + orig '第一季 Twin Peaks Season 1'
_KANA = re.compile(r'[\u3040-\u30ff]')
_SPLIT = re.compile(r'^\s*(\S*[\u4e00-\u9fff]\S*(?:\s+\S*[\u4e00-\u9fff]\S*)*)\s+([A-Za-z0-9].*)$')
ZH_FIX = {'27028934': '15点17分，启程巴黎'}  # 总表里这一行的中文名误填成了《骡子》
# 总表里链错的豆瓣链接（Nathan 12-15 确认）：(中文名, 原名, 年份) -> (正确中文名, 豆瓣 id 或 None)
LINK_FIX = {('亲密', 'Close', 2022): ('亲密', '35205617'), ('水中女妖', 'El agua', 2022): ('水的传说', None),
            ('攻壳机动队', 'Ghost in the Shell', 2017): ('攻壳机动队', '25818101')}
def fix_title(f):
    zh, orig = (f['zh'] or '').strip(), (f['orig'] or '').strip()
    if f.get('db') in ZH_FIX: zh = ZH_FIX[f['db']]
    m = _SPLIT.match(orig)
    if m and not _KANA.search(orig):
        pre, rest = m.group(1), m.group(2)
        if zh == orig or not zh: zh = pre
        elif pre not in zh:
            zh = zh + pre if zh[-1] in ':：，,' else zh + ' ' + pre
        orig = rest
    if zh.endswith((' ' + orig)): zh = zh[:-len(orig)].strip()
    return zh, orig
_ff = json.load(open(os.path.join(os.path.dirname(__file__), 'film_fixes.json')))
_dp = os.path.join(os.path.dirname(raw_p), 'douban_pages.json')
DPAGE = json.load(open(_dp)) if os.path.exists(_dp) else {}
_HAN = re.compile(r'[\u4e00-\u9fff]')
def split_douban(title):
    # 豆瓣标题 "中文名 原名"：第一段含汉字就是中文名，其余是原名；没有汉字时中外文相同
    a = title.split(' ', 1)
    if _HAN.search(a[0]) and len(a) == 2:
        m = re.match(r'(第[一二三四五六七八九十百零\d]+季)\s+(.*)', a[1])
        if m: return a[0] + ' ' + m.group(1), m.group(2)
        return a[0], a[1]
    return title, title
PERIOD_END = {'Bazin/Doniol-Valcroze/Rivette': 1968, 'Comolli/Daney': 1980, 'Toubiana': 1990, 'Jousse/de Baecque/Tesson': 2002, 'Frodon': 2009, 'Delorme': 2020, 'Uzal': 9999}
# 总表导演写错、由 Nathan 确认过的修正：新增导演、整行删除、改导演
for nd_ in _ff.get('new_directors', []):
    if nd_['name'] in idx: continue
    idx[nd_['name']] = len(D)
    D.append({'name': nd_['name'], 'en': nd_.get('en', ''), 'native': '', 'country': nd_['country'], 'continent': nd_['continent'],
              'tier': '', 'n': 0, 'recent': 0, 'top10': 0, 's4': 0, 's5': 0, 'span': '', 'last': None, 'rep': '', 'q': nd_.get('q'), 'qhow': 'manual' if nd_.get('q') else None,
              'alt': [nd_['en']] if nd_.get('en') else []})
F = []
# 同一位导演在总表里有两条（中文名/英文名）：并到一条
_rn = _ff.get('rename', {})
for f in raw['films']: f['dirs'] = list(dict.fromkeys(_rn.get(x, x) for x in f['dirs']))
for d in D:
    if d['name'] in _ff.get('dir_set', {}): d.update(_ff['dir_set'][d['name']])
# 总表里被并进别的行、由 Nathan 确认拆出来的片
for af in _ff.get('add_films', []):
    raw['films'].append(dict(af, link=None if af['db'].startswith('tm') else f"https://movie.douban.com/subject/{af['db']}/", _added=True))  # tm<TMDB 编号>：豆瓣不收录的片（王兵等）
# 没有豆瓣编号、其实是已有影片的重复行（多来自 Allociné）：把四星五星等标记并进目标影片后去掉
_mg = {(m['title'], m['year']): m['into'] for m in _ff.get('merge', [])}
_byd = {f['db']: f for f in raw['films'] if f['db']}
for f in raw['films']:
    tgt = None if f['db'] else _byd.get(_mg.get((f['zh'], f['year'])))
    if tgt:
        for k in ('top10', 's4', 's5'): tgt[k] = tgt.get(k) or f.get(k)
        tgt['periods'] = list(dict.fromkeys(tgt['periods'] + f['periods'])); f['_merged'] = True
raw['films'] = [f for f in raw['films'] if not f.get('_merged')]
for f in raw['films']:
    if (f['db'] or '') in _ff.get('drop', []) and not f.get('_added'): continue
    _ns = None if f['db'] else _ff.get('nodb_set', {}).get(f"{f['zh']}|{f['year']}")
    _nl = None if f['db'] else _ff.get('nodb_link', {}).get(f"{f['zh']}|{f['year']}")
    if _nl: f['db'] = _nl['db']; f['link'] = f"https://movie.douban.com/subject/{_nl['db']}/"
    nd = None if f.get('_added') else _ff['relink'].get(f['db'] or '')
    if nd and nd != f['db']:
        f['db'] = nd; f['link'] = f'https://movie.douban.com/subject/{nd}/'
    fx = LINK_FIX.get((f['zh'], f['orig'], f['year']))
    if fx:
        f['zh'], f['db'] = fx
        f['link'] = f'https://movie.douban.com/subject/{fx[1]}/' if fx[1] else None
    f['zh'], f['orig'] = fix_title(f)
    if _nl: f['zh'], f['orig'] = _nl['zh'], _nl['orig']
    pg = DPAGE.get(f['db'] or '')
    if pg:  # 豆瓣页面上核对过的标题和年份为准
        f['zh'], f['orig'] = split_douban(pg['title'])
        if pg.get('year'): f['year'] = pg['year']
    if (f['db'] or '') in _ff.get('year', {}): f['year'] = _ff['year'][f['db']]
    if (f['db'] or '') in _ff.get('dirs', {}): f['dirs'] = _ff['dirs'][f['db']]
    if not f.get('_added') and (f['db'] or '') in _ff.get('set', {}): f.update(_ff['set'][f['db']])
    if f['year']:  # 时期早于影片年份的不可能是这部片
        f['periods'] = [p for p in f['periods'] if PERIOD_END.get(p, 9999) >= f['year'] - 1]
    e = wd['films'].get(f['db'] or '', {})
    F.append({'zh': f['zh'], 'orig': f['orig'], 'en': e.get('en') or '', 'year': f['year'],
              'd': sorted({idx[x] for x in f['dirs'] if x in idx}), 'dn': [x for x in f['dirs'] if x not in idx],
              'db': f['db'], 'lb': e.get('lb'), 'link': f['link'], 'p': f['periods'], 't': f['top10'], 's4': f['s4'], 's5': f['s5']})
    if _ns:  # 豆瓣找不到的片：TMDB 核对过的中英文名、IMDb、海报等
        F[-1].update({k: v for k, v in _ns.items() if k not in ('tmdb', 'zh')})
        if _ns.get('zh'): F[-1]['zh'] = _ns['zh']
        if not _ns.get('imdb'): F[-1]['tm'] = _ns['tmdb']
# 同一个豆瓣编号的行合并（链接纠正后会出现重复）
_seen = {}; _F = []
for x in F:
    k = x['db']
    if k and k in _seen:
        y = _seen[k]
        y['p'] = sorted(set(y['p']) | set(x['p'])); y['t'] |= x['t']; y['s4'] |= x['s4']; y['s5'] |= x['s5']
        y['d'] = sorted(set(y['d']) | set(x['d'])); y['dn'] = sorted(set(y['dn']) | set(x['dn']))
        continue
    if k: _seen[k] = x
    _F.append(x)
F = _F
# 合并/纠正后按影片重新统计每位导演的数字
_by = collections.defaultdict(list)
for x in F:
    for i in x['d']: _by[i].append(x)
for i, d in enumerate(D):
    fs = _by[i]; ys = sorted(x['year'] for x in fs if x['year'])
    # 作品数没变也要重算：四星五星、年份跨度、分档可能因纠错而变（审计 12-21：原先这里会跳过）
    d['n'] = len(fs); d['top10'] = sum(x['t'] for x in fs); d['s4'] = sum(x['s4'] for x in fs); d['s5'] = sum(x['s5'] for x in fs)
    d['recent'] = sum(1 for y in ys if y >= 2016); d['last'] = ys[-1] if ys else None
    d['span'] = f'{ys[0]}–{ys[-1]}' if ys else ''
    d['tier'] = '核心' if d['n'] >= 5 else '常客' if d['n'] >= 2 else '入选1部'
    rec = sorted([x for x in fs if x['year']], key=lambda x: -x['year'])[:3]
    d['rep'] = '；'.join(f"{x['zh']}（{x['orig']}，{x['year']}）" if x['orig'] != x['zh'] else f"{x['zh']}（{x['year']}）" for x in rec)
# 没有影片的导演（修正后）去掉，影片里的导演下标重新编号
_keep = [i for i, d in enumerate(D) if _by[i]]
if len(_keep) < len(D):
    print('dropped directors without films:', [D[i]['name'] for i in range(len(D)) if not _by[i]])
    _map = {o: n for n, o in enumerate(_keep)}
    D = [D[i] for i in _keep]
    for x in F: x['d'] = [_map[i] for i in x['d']]
# 只在编辑个人十佳里出现、不是手册好评的片（scripts/editor_films.json，由 editor_resolve.py 生成）：x=1，不计入任何统计
_sdir = os.path.dirname(os.path.abspath(__file__))
_EF = json.load(open(os.path.join(_sdir, 'editor_films.json'))) if os.path.exists(os.path.join(_sdir, 'editor_films.json')) else {}
_have = {x['db'] for x in F if x['db']}
_nidx = {}
for i, dd in enumerate(D):
    for nm in [dd['name'], dd.get('en'), dd.get('native')] + list(dd.get('alt') or []):
        if nm: _nidx.setdefault(nm, i)
# 网站界面支持 x=1 之前（Codex 第十一轮）先不放进数据：EDITOR_ONLY=0
if os.environ.get('EDITOR_ONLY', '1') == '0': _EF = {}
for db, e in _EF.items():
    if db in _have: continue
    e2 = wd['films'].get(db, {})
    x = {'zh': e['zh'], 'orig': e['orig'], 'en': e2.get('en') or '', 'year': e['year'],
         'd': sorted({_nidx[n] for n in e['dirs'] if n in _nidx}), 'dn': [n for n in e['dirs'] if n not in _nidx],
         'db': db, 'lb': e2.get('lb'), 'link': None if e.get('dh') else f'https://movie.douban.com/subject/{db}/',
         'p': [], 't': False, 's4': False, 's5': False, 'x': 1}
    if e.get('imdb'): x['imdb'] = e['imdb']
    F.append(x)
print('editor-only films', sum(1 for x in F if x.get('x')))
_ip = os.path.join(os.path.dirname(raw_p), 'images.json')
IMG = json.load(open(_ip)) if os.path.exists(_ip) else {}
for d in D:
    if d.get('q') in IMG: d['img'] = IMG[d['q']]
_pp = os.path.join(os.path.dirname(raw_p), 'posters.json')
POS = json.load(open(_pp)) if os.path.exists(_pp) else {}
_tp = os.path.join(os.path.dirname(raw_p), 'tmdb_posters.json')
if os.path.exists(_tp): POS.update(json.load(open(_tp)))  # TMDB first, Wikidata P3383 as fallback
_tv = os.path.join(os.path.dirname(raw_p), 'tmdb_posters_v.json')   # 核对过的 TMDB 条目的海报最优先（tmdb_posters_verified.py）
if os.path.exists(_tv): POS.update({k: v for k, v in json.load(open(_tv)).items() if v})
for f in F:
    p = POS.get(f['db'] or '')
    if p: f['img'] = p if p.startswith('http') else 'https://commons.wikimedia.org/wiki/Special:FilePath/' + urllib.parse.quote(p) + '?width=300'
# 详情页数据：TMDB 简介/主演/片长/国家/语言/类型/IMDb（只用核对过的匹配），手册年度十佳名次，编辑个人十佳
# 简介、主演、编辑十佳按豆瓣编号末两位分片写到 data/overviews/NN.json，影片带 ov=1 表示有分片条目
_bd = os.path.dirname(raw_p); _sd = os.path.dirname(os.path.abspath(__file__))
_rl = _ff.get('relink', {})
_ld = lambda p, d=None: json.load(open(p)) if os.path.exists(p) else d
_fdb = {f['db'] for f in F if f['db']}
_rk = lambda k: k if k in _fdb else _rl.get(k, k)  # 已是现有影片的编号就不再 relink（如 1389923 两部《奇遇》）
CEN = _ld(os.path.join(_bd, 'tmdb_cast_en.json'), {})
OV = _ld(os.path.join(_bd, 'tmdb_overviews.json'), {}); FACT = _ld(os.path.join(_bd, 'tmdb_facts.json'), {})
ED = {}
for k, v in _ld(os.path.join(_sd, 'editor_top10.json'), {'films': {}})['films'].items(): ED.setdefault(_rk(k), []).extend(v)
_er = _ld(os.path.join(_sd, 'editor_rows.json'), {'rows': []})['rows']
sys.path.insert(0, _sd); from editor_match import match_rows
# 自动对上时会错的几行（片名相同但不是同一部 / 原表导演或年份写错），不对
_skip = {('审判', '奥逊·威尔斯'), ('蓝胡子', '凯瑟琳·布雷亚'), ('细细的红线', '泰伦斯·马力克'), ('入侵', 'Emmanuel Bourdieu'), ('宿命吾爱：第二部', '阿布戴·柯西胥')}
_EDB = _ld(os.path.join(_sd, 'editor_douban.json'), {})   # editor_resolve.py：豆瓣/TMDB 查到的编号
_er = [r[:5] + [r[5] or _EDB.get(f"{r[3]}|{r[4] or ''}", '')] for r in _er]
_em = match_rows(F, D, _er, _skip)
_er = [r[:5] + [_em.get(i, r[5])] for i, r in enumerate(_er)]
# 所有关联到影片的编辑选片都写进影片详情（审计 12-21：原先只写自动匹配的行，漏了 editor_douban.json 查到编号的 345 条）
for e, y, n, t, d, db in _er:
    if not db: continue
    db = _rk(db); x = {'e': e, 'y': y, 'n': n}
    if x not in ED.setdefault(db, []): ED[db].append(x)
RANK = {}
_rp = os.path.join(_sd, 'top10_ranks.txt')
_rx = os.path.join(_sd, 'top10_ext.txt')   # 扩展十佳（1951–1968 第 11 名起）
for _p in (_rp, _rx):
    if not os.path.exists(_p): continue
    for e in re.sub(r'(?m)^#.*$', '', open(_p).read()).split():
        k, v = e.split(':', 1); k = _rk(k)
        for x in v.split(','):
            m = re.match(r'(\d{4}s?)\.(\d+)(t?)$', x)
            if m: RANK.setdefault(k, []).append(dict({'y': int(m[1]) if m[1].isdigit() else m[1], 'n': int(m[2])}, **({'tie': True} if m[3] else {})))
# 「年度十佳」只认《电影手册》杂志当年的年度十佳榜（top10_ranks.txt，来自手册历年十佳豆列）；年代十佳、编辑个人十佳不算
_T_KEEP = set(_ff.get('top10_keep', []))   # 榜单缺年份时人工确认保留的
_tchg = []
for f in F:
    nt = bool(f['db'] and any(isinstance(r['y'], int) and r['n'] <= 10 for r in RANK.get(f['db'], []))) or (f['db'] in _T_KEEP)
    if nt != f['t']: _tchg.append((f['db'], f['zh'], f['year'], f['t'], nt))
    f['t'] = nt
for i, d in enumerate(D): d['top10'] = sum(F[j]['t'] for j in range(len(F)) if i in F[j]['d'])
print('top10 flag changes', len(_tchg))
json.dump(_tchg, open(os.path.join(_bdir if '_bdir' in dir() else 'build', 'top10_changes.json'), 'w'), ensure_ascii=False)
_t2s = OpenCC('t2s'); shards = collections.defaultdict(dict)
_clean = lambda x: re.sub(r'\s*(\[[^\]]{1,30}\]|【[^】]{1,30}】|\(TIFF\))\s*$', '', re.sub(r'\n{2,}', '\n', re.sub(r'[ \t]*(?:\u3000\u3000|\r?\n)[\s\u3000]*', '\n', x)).strip()).strip()
for f in F:
    db = f['db'] or ''
    if not db: continue
    ent = {}
    v = OV.get(db)
    if v:
        tr = v.get('tr', {})
        zh = next((tr[k]['o'] for k in ('zh-CN', 'zh-SG') if tr.get(k, {}).get('o')), '')
        if not zh:
            zt = next((tr[k]['o'] for k in ('zh-TW', 'zh-HK') if tr.get(k, {}).get('o')), '')
            zh = _t2s.convert(zt) if zt else ''
        zh, en = _clean(_t2s.convert(zh)), _clean(v.get('en') or '')
        if not f['en'] and v.get('en_title') and v['en_title'] != f['orig']: f['en'] = v['en_title']
        if zh: ent['zh'] = zh
        if en: ent['en'] = en
    x = FACT.get(db)
    if x:
        if x.get('runtime') and x.get('kind') != 'tv': f['rt'] = x['runtime']  # 剧集只有单集时长，不显示
        if x.get('countries'): f['c'] = x['countries']
        lg = [l for l in [x.get('olang')] + x.get('langs', []) if l and l != 'xx']
        if lg: f['lg'] = list(dict.fromkeys(lg))
        if x.get('genres'): f['g'] = x['genres']
        if x.get('imdb'): f['imdb'] = x['imdb']
        elif x.get('kind') == 'movie' and not f.get('lb'): f['tm'] = x['id']   # Letterboxd 可用 /tmdb/ID 跳转
        if x.get('cast'):
            ent['cast'] = [c['n'] for c in x['cast']]
            ce = CEN.get(db) or []
            ent['cast_en'] = [ce[i] if i < len(ce) and ce[i] else c['n'] for i, c in enumerate(x['cast'])]
    if db in RANK: f['r'] = RANK[db]
    if db in ED: ent['ed'] = ED[db]
    if ent:
        shards[db[-2:].rjust(2, '0')][db] = ent; f['ov'] = 1
od = os.path.join(os.path.dirname(out_p), 'overviews'); os.makedirs(od, exist_ok=True)
for fn in os.listdir(od): os.remove(os.path.join(od, fn))
for k, m in shards.items(): json.dump(m, open(os.path.join(od, k + '.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
import shutil; shutil.copy(os.path.join(_sd, 'names.json'), os.path.join(os.path.dirname(out_p), 'names.json'))
print('detail entries', sum(len(m) for m in shards.values()), 'ranks', sum(1 for f in F if f.get('r')), 'facts', sum(1 for f in F if f.get('rt')), 'editors', sum(1 for m in shards.values() for e in m.values() if 'ed' in e))
# 年度十佳榜单页、编辑页：data/top10.json、data/editors.json（网站按需加载）
_ddir = os.path.dirname(out_p)
_lists = collections.defaultdict(list)
for db, rs in RANK.items():
    if db not in _fdb: continue
    for r in rs: _lists[str(r['y'])].append(dict({'n': r['n'], 'db': db}, **({'tie': True} if r.get('tie') else {})))
_ky = lambda k: (int(k[:4]), k.endswith('s'))
json.dump({k: sorted(v, key=lambda x: x['n']) for k, v in sorted(_lists.items(), key=lambda kv: _ky(kv[0]))},
          open(os.path.join(_ddir, 'top10.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
_dix = {}
for i, dd in enumerate(D):
    for nm in (dd['name'], dd.get('en'), dd.get('native')):
        if nm: _dix.setdefault(nm, i)
_eds = collections.defaultdict(list)
for e, y, n, t, d, db in _er:
    db = _rk(db) if db else ''
    x = {'y': y, 'n': n}
    if db in _fdb: x['db'] = db
    else:
        x.update({k: v for k, v in (('t', t), ('d', d)) if v})
        di = [_dix[nm] for nm in (d or '').split(' / ') if nm in _dix]
        if di: x['di'] = di  # 网站上有的导演：可点
    _eds[e].append(x)
_ys = lambda v: [int(str(x['y'])[:4]) for x in v]
_ed_out = {'editors': sorted(({'e': e, 'n': len(v), 'from': min(_ys(v)), 'to': max(_ys(v))} for e, v in _eds.items()), key=lambda x: (x['from'], x['e'])),
           'picks': {e: sorted(v, key=lambda x: (str(x['y']), x['n'] if isinstance(x['n'], int) else 99)) for e, v in _eds.items()}}
json.dump(_ed_out, open(os.path.join(_ddir, 'editors.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
print('top10 lists', len(_lists), 'editors', len(_eds), 'picks', len(_er), 'picks on site', sum(1 for v in _eds.values() for x in v if 'db' in x))
out = {'version': datetime.date.today().isoformat(), 'source': os.path.basename(sys.argv[6]) if len(sys.argv) > 6 else '', 'directors': D, 'films': F}
json.dump(out, open(out_p, 'w'), ensure_ascii=False, separators=(',', ':'))
print('directors', len(D), 'with QID', sum(1 for d in D if d['q']), 'films', len(F), 'with lb', sum(1 for f in F if f['lb']), 'size', os.path.getsize(out_p))

# derived files for the website: compact data (site.json + alt.json) and statistics page
import runpy as _runpy, os as _os
_here = _os.path.dirname(_os.path.abspath(__file__))
_runpy.run_path(_os.path.join(_here, 'compact_lookup.py'))
_runpy.run_path(_os.path.join(_here, 'build_stats.py'))
