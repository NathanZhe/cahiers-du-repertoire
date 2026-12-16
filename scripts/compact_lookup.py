"""data/lookup.json -> data/site.json: same content, smaller for the website.
Omits default values (t/s4/s5 false, dn [], lb null, en ''), douban link when it is the standard URL,
TMDB poster URL prefix, unused qhow/rep. Director alt names (deduplicated by normalised key) go to data/alt.json [[director index, [names]]], loaded after first paint.
js/match.js expandData() restores the full shape (buildIndex calls it when data.compact is set); M.addAlt(ix, alt) indexes the alt names."""
import json, re, unicodedata
L = json.load(open('data/lookup.json'))
PUNCT = re.compile(r"[\s·・•‧.\-‐‑–—_'’‘\"“”:：;；,，、!！?？()（）\[\]【】《》〈〉「」『』/\\&+]")
def norm(s): return PUNCT.sub('', ''.join(c for c in unicodedata.normalize('NFKD', s or '') if not 0x300 <= ord(c) <= 0x36f).lower())
P = 'https://image.tmdb.org/t/p/w185'
F = []
for f in L['films']:
    g = dict(f)
    for k, v in (('t', False), ('s4', False), ('s5', False), ('dn', []), ('lb', None), ('en', '')):
        if g.get(k) == v: g.pop(k)
    if f['db'] and f['link'] == f'https://movie.douban.com/subject/{f["db"]}/': g.pop('link')
    elif not f['link'] and not f['db']: g.pop('link')   # 有豆瓣编号但 link 为空（豆瓣不收录）：保留 null
    if (g.get('img') or '').startswith(P): g['img'] = g['img'][len(P):]
    F.append(g)
D, ALT = [], []
for d in L['directors']:
    e = dict(d); e.pop('qhow', None)
    seen = {norm(d.get(k)) for k in ('name', 'en', 'native')}; alt = []
    for a in d.get('alt', []):
        k = norm(a)
        if len(k) >= 2 and k not in seen: seen.add(k); alt.append(a)
    e.pop('alt', None); e.pop('rep', None)   # rep: unused on the site; alt: loaded later from data/alt.json
    if alt: ALT.append([len(D), alt])
    D.append(e)
out = {k: v for k, v in L.items() if k not in ('films', 'directors')}
out.update(compact=1, imgPrefix=P, directors=D, films=F)
json.dump(out, open('data/site.json', 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(ALT, open('data/alt.json', 'w'), ensure_ascii=False, separators=(',', ':'))
