"""编辑十佳里没有豆瓣编号的行 → 豆瓣编号 + 影片信息。
来源：build/douban_q*.tsv（内置浏览器搜豆瓣的结果：key, 豆瓣号, 标记, 豆瓣标题, 第一位导演）
      build/editor_tmdb.json（TMDB 搜索 + Wikidata 豆瓣号）
标记：D=导演对上 M=人工核过 N=Nathan 给的 ?=片名年份对上但原表没写导演 U=拿不准 x=导演名写法不同
输出 scripts/editor_douban.json {"片名|导演": 豆瓣号}、scripts/editor_films.json {豆瓣号: {zh, orig, year, dirs, tmdb?}}、
     build/editor_review.json（拿不准、要 Nathan 确认的）"""
import json, glob, re, os
B = 'build'
tm = json.load(open(f'{B}/editor_tmdb.json'))
man = json.load(open('scripts/editor_manual.json')) if os.path.exists('scripts/editor_manual.json') else {}
dq = {}
for p in sorted(glob.glob(f'{B}/douban_q*.tsv')):
    for ln in open(p, encoding='utf-8'):
        if not ln.strip(): continue
        k, db, fl, t, d = (ln.rstrip('\n').split('\t') + [''] * 5)[:5]
        dq[k] = dict(db=db, fl=fl, t=t, d=d)
def parse(t):
    m = re.match(r'^(.*?)\s*\((\d{4})\)\s*$', t); y = int(m[2]) if m else None; t = m[1] if m else t
    parts = t.split(' ', 1)
    zh = parts[0] if re.search(r'[一-鿿]', parts[0]) else ''
    orig = parts[1] if zh and len(parts) > 1 else (t if not zh else '')
    return zh, orig.strip(), y
out, films, review = {}, {}, []
for k in sorted(set(dq) | set(tm) | {'E:' + m for m in man}):
    if not k.startswith('E:'): continue
    key = k[2:]; title, _, dirn = key.partition('|')
    if key in man:
        if man[key]: out[key] = man[key]['db']; films[man[key]['db']] = {a: b for a, b in man[key].items() if a != '_why'}
        continue
    q = dq.get(k); t = tm.get(k, {}); c = (t.get('cands') or [None])[0]
    tdb = c.get('db') if c else None
    if q and q['db'] and q['fl'] in 'DMN':
        if tdb and tdb != q['db'] and t.get('status') == 'ok':
            review.append({'k': key, 'why': '豆瓣和TMDB不一致', 'douban': q, 'tmdb': c}); continue
        db = q['db']; zh, orig, y = parse(q['t'])
        info = {'zh': zh, 'orig': orig, 'year': y, 'dirs': [x for x in dirn.split(' / ') if x] or [q['d']]}
    elif q and q['db'] and q['fl'] == '?' and tdb == q['db']:
        db = q['db']; zh, orig, y = parse(q['t']); info = {'zh': zh, 'orig': orig, 'year': y, 'dirs': [q['d']]}
    elif t.get('status') == 'ok' and tdb and (not q or not q['db'] or q['db'] == tdb):
        db = tdb; info = {'zh': c['t'] if re.search(r'[一-鿿]', c['t']) else title, 'orig': c['o'], 'year': c['y'],
                          'dirs': [x for x in dirn.split(' / ') if x] or ([q['d']] if q and q['db'] == tdb else [])}
    else:
        if q and q['db'] or c: review.append({'k': key, 'why': '拿不准', 'douban': q, 'tmdb': c, 'status': t.get('status')})
        continue
    if c and c.get('db') == db: info['tmdb'] = [c['kind'], c['id']]; info['imdb'] = c.get('imdb')
    out[key] = db; films.setdefault(db, info)
# 豆瓣影片页（build/douban_xpages.tsv：豆瓣号, 页面标题, 导演, IMDb）为准；#HIDDEN=豆瓣不收录（保留条目、不给豆瓣链接），#MISSING=编号无效
for ln in open(f'{B}/douban_xpages.tsv', encoding='utf-8') if os.path.exists(f'{B}/douban_xpages.tsv') else []:
    db, h1, dr, im = (ln.rstrip('\n').split('\t') + [''] * 4)[:4]
    if db not in films: continue
    if h1 == '#MISSING':
        films.pop(db); out = {k: v for k, v in out.items() if v != db}; continue
    if h1 == '#HIDDEN': films[db]['dh'] = 1; continue
    zh, orig, y = parse(h1)
    if not zh and re.search(r'[\u4e00-\u9fff]', h1): zh, orig = re.sub(r'\s*\(\d{4}\)\s*$', '', h1), ''
    films[db].update(zh=zh or orig, orig=orig or zh, year=y or films[db]['year'], dirs=[x for x in dr.split(' / ') if x])
    if im: films[db]['imdb'] = im
# 影片年份晚于榜单年份的不可能（原表片名或导演写错），不采用
QY = {x['k'][2:]: x['y'] for x in json.load(open('scripts/douban_queue.json')) if x['k'].startswith('E:')}
for k, db in list(out.items()):
    y = films.get(db, {}).get('year'); c = ((tm.get('E:' + k) or {}).get('cands') or [None])[0]
    if c and c.get('y') and (c.get('db') == db or (c.get('imdb') and c.get('imdb') == films[db].get('imdb'))): y = min(y or 9999, c['y'])  # TMDB 年份多为首映年
    if y and k in QY and y > QY[k][1] and k not in man:
        review.append({'k': k, 'why': f'影片年份 {y} 晚于榜单年份', 'db': db, 'film': films[db]}); out.pop(k)
used = set(out.values()); films = {d: v for d, v in films.items() if d in used}
json.dump(out, open('scripts/editor_douban.json', 'w'), ensure_ascii=False, indent=0)
json.dump(films, open('scripts/editor_films.json', 'w'), ensure_ascii=False, indent=0)
json.dump(review, open(f'{B}/editor_review.json', 'w'), ensure_ascii=False, indent=1)
print('resolved', len(out), 'films', len(films), 'review', len(review))
