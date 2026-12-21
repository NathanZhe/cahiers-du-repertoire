"""Apply scripts/audit_fixes.json to the published data, then recompute what depends on it.

Run from the repository root after build_data.py (build.sh does this):  python3 -I scripts/data_patch.py
Can be run again: every fix sets a value, every derived field is recomputed, so a second run changes nothing.

What it does
1. films (data/lookup.json): set fields per film key (db:<豆瓣号> / Allociné link / orig|year), add_dirs adds directors by name.
2. new_directors are appended at the end of the director list, so existing director indexes (festivals' d) stay valid.
3. directors: set fields by name (English name, Commons photo).
4. ties: mark every entry with the same rank in that list as tied (top10.json and the films' r).
5. Recompute every director's n / top10 / s4 / s5 / recent / last / span / tier / rep from the films
   (build_data.py used to skip this when a director's film count did not change).
6. Editor picks: every linked pick in data/editors.json gets its reverse record in the film's overview shard (ov.ed),
   and the film gets ov=1 (build_data.py used to miss picks resolved through editor_douban.json).
7. overviews: fill missing zh / en / cast from audit_fixes.json, never overwriting.
8. Rewrite data/site.json + data/alt.json (compact_lookup.py), data/stats.json (build_stats.py), extension/lookup.json.
Prints a change log; with --log FILE also writes it as Markdown.
"""
import json, os, sys, glob, collections, runpy, shutil
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(R)
FX = json.load(open('scripts/audit_fixes.json'))
L = json.load(open('data/lookup.json')); F, D = L['films'], L['directors']
EDS = json.load(open('data/editors.json')); T10 = json.load(open('data/top10.json'))
LOG = []
def log(kind, who, field, old, new):
    if old != new: LOG.append((kind, who, field, old, new))
key = lambda f: 'db:' + f['db'] if f['db'] else ('lb:' + f['lb'] if f.get('lb') else f.get('link') or f['orig'] + '|' + str(f['year']))
P = 'https://image.tmdb.org/t/p/w185'

# 2. new directors (before films, so add_dirs can find them)
byname = {}
for i, d in enumerate(D):
    for nm in (d['name'], d.get('en'), d.get('native')):
        if nm: byname.setdefault(nm, i)
for nd in FX.get('new_directors', []):
    if nd['name'] in byname: continue
    d = {'name': nd['name'], 'en': nd.get('en', ''), 'native': nd.get('native', ''), 'country': nd['country'], 'continent': nd['continent'],
         'tier': '', 'n': 0, 'recent': 0, 'top10': 0, 's4': 0, 's5': 0, 'span': '', 'last': None, 'rep': '', 'q': nd.get('q'),
         'qhow': 'manual', 'alt': nd.get('alt', [])}
    for k in ('img', 'ti', 'tp'):
        if nd.get(k): d[k] = nd[k]
    D.append(d); byname[nd['name']] = len(D) - 1
    log('新增导演', nd['name'], '', None, f"下标 {len(D) - 1}，{nd['country']}，{nd.get('q')}")

# 1. films
bykey = {key(f): f for f in F}
for k, fx in FX.get('films', {}).items():
    f = bykey.get(k)
    if f is None: print('!! film not found', k, fx.get('zh')); continue
    for field, v in fx['set'].items():
        if field == 'remove_dirs':
            gone = {i for i, d in enumerate(D) if d.get('en') in v or d['name'] in v}
            ids = [i for i in f['d'] if i not in gone]
            log('影片', f['zh'], 'd', [D[i]['name'] for i in f['d']], [D[i]['name'] for i in ids]); f['d'] = ids
            continue
        if field == 'add_dirs':
            ids = sorted(set(f['d']) | {byname[n] for n in v})
            log('影片', f['zh'], 'd', [D[i]['name'] for i in f['d']], [D[i]['name'] for i in ids]); f['d'] = ids
            f['dn'] = [x for x in f.get('dn', []) if x not in v and x != '（导演不详）']
            continue
        log('影片', f['zh'] + f'（{k}）', field, f.get(field), v); f[field] = v

# 3. directors
dbyname = {d['name']: d for d in D}
for nm, s in FX.get('directors', {}).items():
    d = dbyname.get(nm)
    if d is None: print('!! director not found', nm); continue
    for field, v in s.items(): log('导演', nm, field, d.get(field), v); d[field] = v

# 3b. TMDB portraits for directors without a Commons photo (ti = profile path, tp = TMDB person id)
for nm, s_ in FX.get('director_photos_tmdb', {}).items():
    d = dbyname.get(nm)
    if d is None or d.get('img'): continue
    for field, v in s_.items():
        if d.get(field) != v: log('导演照片(TMDB)', nm, field, d.get(field), v); d[field] = v

# 3c. directors left without any film are dropped (as build_data.py does); every director index is renumbered:
#     films d, data/editors.json di, data/festivals/*.json d
used = {i for f in F for i in f['d']}
if len(used) < len(D):
    keep = [i for i in range(len(D)) if i in used]
    remap = {o: n for n, o in enumerate(keep)}
    for i in range(len(D)):
        if i not in used: log('删除导演（已无影片）', D[i]['name'], '', D[i].get('en'), None)
    D[:] = [D[i] for i in keep]
    for f in F: f['d'] = [remap[i] for i in f['d']]
    for e, picks in EDS['picks'].items():
        for p in picks:
            if 'di' in p:
                p['di'] = [remap[i] for i in p['di'] if i in remap]
                if not p['di']: del p['di']
    json.dump(EDS, open('data/editors.json', 'w'), ensure_ascii=False, separators=(',', ':'))
    for fp in glob.glob('data/festivals/*.json'):
        if fp.endswith('index.json'): continue
        fe = json.load(open(fp)); ch = False
        for x in fe.get('films', []):
            if x.get('d'):
                nd_ = [remap[i] for i in x['d'] if i in remap]
                if nd_ != x['d']: x['d'] = nd_; ch = True
        if ch: json.dump(fe, open(fp, 'w'), ensure_ascii=False, indent=1)

# 4. ties
for y, n in FX.get('ties', []):
    dbs = {e['db'] for e in T10.get(y, []) if e['n'] == n}
    for e in T10.get(y, []):
        if e['n'] == n and not e.get('tie'): e['tie'] = True; log('并列', f'{y} 第 {n} 名', e['db'], None, True)
    yy = int(y) if y.isdigit() else y
    for f in F:
        if f['db'] in dbs:
            for r in f.get('r', []):
                if r['y'] == yy and r['n'] == n: r['tie'] = True

# 5. director statistics (x=1 films: editor-only, not counted, as in build_data.py)
by = collections.defaultdict(list)
for f in F:
    if f.get('x'): continue
    for i in f['d']: by[i].append(f)
for i, d in enumerate(D):
    fs = by[i]; ys = sorted(f['year'] for f in fs if f['year'])
    rec = sorted([f for f in fs if f['year']], key=lambda f: -f['year'])[:3]
    new = {'n': len(fs), 'top10': sum(bool(f['t']) for f in fs), 's4': sum(bool(f['s4']) for f in fs), 's5': sum(bool(f['s5']) for f in fs),
           'recent': sum(1 for y in ys if y >= 2016), 'last': ys[-1] if ys else None, 'span': f'{ys[0]}–{ys[-1]}' if ys else '',
           'tier': '核心' if len(fs) >= 5 else '常客' if len(fs) >= 2 else '入选1部',
           'rep': '；'.join(f"{x['zh']}（{x['orig']}，{x['year']}）" if x['orig'] != x['zh'] else f"{x['zh']}（{x['year']}）" for x in rec)}
    for k, v in new.items():
        if d.get(k) != v:
            if k != 'rep': log('导演统计', d['name'], k, d.get(k), v)
            d[k] = v

# 6/7. overview shards: editor reverse records + filled text
OV = {}
for p in glob.glob('data/overviews/*.json'): OV[os.path.basename(p)[:2]] = json.load(open(p))
shard = lambda db: db[-2:].rjust(2, '0')
bydb = {f['db']: f for f in F if f['db']}
for e, picks in EDS['picks'].items():
    for p in picks:
        if 'db' not in p: continue
        ent = OV.setdefault(shard(p['db']), {}).setdefault(p['db'], {})
        ed = ent.setdefault('ed', [])
        if not any(x['e'] == e and x['y'] == p['y'] and x['n'] == p['n'] for x in ed):
            ed.append({'e': e, 'y': p['y'], 'n': p['n']}); log('编辑榜反向记录', bydb[p['db']]['zh'], e, None, f"{p['y']} 第 {p['n']}")
for db, s in FX.get('overviews', {}).items():
    ent = OV.setdefault(shard(db), {}).setdefault(db, {})
    for k, v in s.items():
        if not ent.get(k): log('简介/主演', bydb[db]['zh'], k, None, v if k != 'zh' and k != 'en' else v[:30] + '…'); ent[k] = v
for m in OV.values():
    for db, ent in m.items():
        if ent and db in bydb and not bydb[db].get('ov'): bydb[db]['ov'] = 1
for k, m in OV.items():
    json.dump(m, open(f'data/overviews/{k}.json', 'w'), ensure_ascii=False, separators=(',', ':'))

# 8. write
json.dump(T10, open('data/top10.json', 'w'), ensure_ascii=False, separators=(',', ':'))
json.dump(L, open('data/lookup.json', 'w'), ensure_ascii=False, separators=(',', ':'))
runpy.run_path('scripts/compact_lookup.py')
_out = sys.stdout; sys.stdout = open(os.devnull, 'w')
try: runpy.run_path('scripts/build_stats.py')
finally: sys.stdout.close(); sys.stdout = _out
shutil.copy('data/lookup.json', 'extension/lookup.json')

c = collections.Counter((k, f) for k, _, f, _, _ in LOG)
print('changes:', len(LOG)); [print(f'  {k} {f}: {n}') for (k, f), n in sorted(c.items())]
if '--log' in sys.argv:
    out = open(sys.argv[sys.argv.index('--log') + 1], 'w')
    out.write('| 类别 | 对象 | 字段 | 旧值 | 新值 |\n|---|---|---|---|---|\n')
    esc = lambda x: str(x).replace('|', '\\|').replace('\n', ' ')
    for k, w, f, o, n in LOG: out.write(f'| {k} | {esc(w)} | {f} | {esc(o)} | {esc(n)} |\n')
