"""Export the director master xlsx to JSON (directors + films)."""
import json, re, sys, openpyxl
src, out = sys.argv[1], sys.argv[2]
wb = openpyxl.load_workbook(src, read_only=True)
ws = wb['总表']
hdr = None; dirs = []
for r in ws.iter_rows(values_only=True):
    if hdr is None: hdr = r; continue
    if not r[1]: continue
    d = dict(zip(hdr, r))
    dirs.append({
        'name': d['导演'].strip(), 'country': d['国家/地区'], 'continent': d['大洲'],
        'n': d['手册入选片数'], 'recent': d['近十年入选（2016–）'], 'top10': d['进入年度十佳次数'],
        'star4': d['Allocine 手册四星次数'], 'star5': d['Allocine 手册五星次数'],
        'last': d['最近入选片年份'], 'span': d['入选片年份跨度'], 'tier': d['手册分档'],
        'rep': d['代表片（按入选来源数排序）'],
    })
ws = wb['全部影片']; hdr = None; films = []
period_cols = None
for r in ws.iter_rows(values_only=True):
    if hdr is None:
        hdr = r; period_cols = [h for h in hdr if h and '时期' in h]; continue
    if not r[1] and not r[2]: continue
    d = dict(zip(hdr, r))
    link = d.get('豆瓣链接') or ''
    m = re.search(r'douban\.com/subject/(\d+)', link)
    films.append({
        'zh': d['中文片名'], 'orig': d['原名'], 'year': d['年份'],
        'dirs': [x.strip() for x in re.split(r'\s*/\s*', d['导演'] or '') if x.strip()],
        'db': m.group(1) if m else None,
        'link': link or None,
        'periods': [p.split(' 时期')[0] for p in period_cols if d.get(p)],
        'top10': bool(d.get('年度十佳')), 's4': bool(d.get('Allocine 手册四星')), 's5': bool(d.get('Allocine 手册五星')),
    })
json.dump({'directors': dirs, 'films': films}, open(out, 'w'), ensure_ascii=False)
print(len(dirs), len(films))
names = {d['name'] for d in dirs}
miss = {x for f in films for x in f['dirs'] if x not in names}
print('film directors not in 总表:', len(miss), list(miss)[:15])
