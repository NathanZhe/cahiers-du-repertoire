"""编辑十佳里没有豆瓣链接的行：按导演 + 片名（允许一个字不同）或片名 + 年份（±1，唯一）对到网站影片。
被 build_data.py 调用：match_rows(films, directors, rows) -> {行号: 豆瓣编号}"""
import re, unicodedata, collections
def _n(s):
    s = unicodedata.normalize('NFKD', s or '').lower()
    return re.sub(r'[\W_]+', '', ''.join(c for c in s if not unicodedata.combining(c)))
def _close(a, b):
    return bool(a) and (a == b or (len(a) == len(b) >= 3 and sum(x != y for x, y in zip(a, b)) == 1))
def match_rows(F, D, rows, skip=()):
    bydir = collections.defaultdict(set); bytitle = collections.defaultdict(set)
    for i, f in enumerate(F):
        if not f.get('db'): continue
        for k in (f['zh'], f['orig'], f.get('en')): bytitle[_n(k)].add(i)
        for d in f['d']:
            for nm in (D[d]['name'], D[d].get('en'), D[d].get('native')): bydir[_n(nm)].add(i)
    out = {}
    for r, (e, y, n, t, d, db) in enumerate(rows):
        if db or (t, d) in skip: continue
        yy = int(str(y)[:4]); tn = _n(t)
        c = [i for i in bydir.get(_n(d), ()) if any(_close(tn, _n(F[i][k])) for k in ('zh', 'orig', 'en') if F[i].get(k))] if d else []
        if not d:
            c = [i for i in bytitle.get(tn, ()) if F[i]['year'] and abs(F[i]['year'] - yy) <= 1]
        if len(c) == 1: out[r] = F[c[0]]['db']
    return out
