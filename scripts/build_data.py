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
    names.discard('')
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
F = []
for f in raw['films']:
    fx = LINK_FIX.get((f['zh'], f['orig'], f['year']))
    if fx:
        f['zh'], f['db'] = fx
        f['link'] = f'https://movie.douban.com/subject/{fx[1]}/' if fx[1] else None
    f['zh'], f['orig'] = fix_title(f)
    e = wd['films'].get(f['db'] or '', {})
    F.append({'zh': f['zh'], 'orig': f['orig'], 'en': e.get('en') or '', 'year': f['year'],
              'd': sorted({idx[x] for x in f['dirs'] if x in idx}), 'dn': [x for x in f['dirs'] if x not in idx],
              'db': f['db'], 'lb': e.get('lb'), 'link': f['link'], 'p': f['periods'], 't': f['top10'], 's4': f['s4'], 's5': f['s5']})
_ip = os.path.join(os.path.dirname(raw_p), 'images.json')
IMG = json.load(open(_ip)) if os.path.exists(_ip) else {}
for d in D:
    if d.get('q') in IMG: d['img'] = IMG[d['q']]
_pp = os.path.join(os.path.dirname(raw_p), 'posters.json')
POS = json.load(open(_pp)) if os.path.exists(_pp) else {}
_tp = os.path.join(os.path.dirname(raw_p), 'tmdb_posters.json')
if os.path.exists(_tp): POS.update(json.load(open(_tp)))  # TMDB first, Wikidata P3383 as fallback
for f in F:
    p = POS.get(f['db'] or '')
    if p: f['img'] = p if p.startswith('http') else 'https://commons.wikimedia.org/wiki/Special:FilePath/' + urllib.parse.quote(p) + '?width=300'
out = {'version': datetime.date.today().isoformat(), 'source': os.path.basename(sys.argv[6]) if len(sys.argv) > 6 else '', 'directors': D, 'films': F}
json.dump(out, open(out_p, 'w'), ensure_ascii=False, separators=(',', ':'))
print('directors', len(D), 'with QID', sum(1 for d in D if d['q']), 'films', len(F), 'with lb', sum(1 for f in F if f['lb']), 'size', os.path.getsize(out_p))
