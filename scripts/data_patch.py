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
import datetime, json, os, sys, glob, collections, runpy, shutil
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

# 1a. add_films: editor-only (x=1) entries for films picked in editors' lists that are not in the library yet.
#     dirs = director names already in the list (-> d); dn = other credited directors (plain names).
have = {key(f) for f in F}
for nf in FX.get('add_films', []):
    rec = {k: v for k, v in nf.items() if k not in ('dirs', 'why')}
    rec['d'] = [byname[n] for n in nf.get('dirs', [])]
    if key(rec) in have: continue
    F.append(rec); have.add(key(rec)); log('新增影片（仅编辑个人十佳）' if rec.get('x') else '新增影片', rec['zh'], rec['db'], None, f"{rec['orig']}，{rec['year']}")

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

# 1b. merge_films: the same film entered twice (same IMDb). Keep `into`, carry over its marks, drop `from`.
#     L['moved'] maps the dropped film's share key to the kept one (?film= links and watchlists keep working).
def share_key(f):
    if f['db']: return str(f['db'])
    import re as _re
    m = _re.search(r'cfilm=(\d+)', f.get('link') or '')
    return 'ac-' + m[1] if m else None
moved = L.setdefault('moved', {})
for mg in FX.get('merge_films', []):
    a_, b_ = bykey.get(mg['from']), bykey.get(mg['into'])
    if b_ is None: print('!! merge target not found', mg); continue
    if a_ is None: continue          # already merged
    for k in ('t', 's4', 's5'):
        if a_.get(k) and not b_.get(k): log('合并影片', b_['zh'], k, b_.get(k), True); b_[k] = True
    b_['p'] = list(dict.fromkeys(b_.get('p', []) + a_.get('p', [])))
    rs = b_.get('r', [])
    for r in a_.get('r', []):
        if r not in rs: rs.append(r)
    if rs: b_['r'] = rs
    old, new = share_key(a_), share_key(b_)
    moved[old] = new
    if a_.get('link'): moved[a_['link']] = new
    for e, picks in EDS['picks'].items():
        for p in picks:
            if p.get('db') == old: p['db'] = new
            if 'dbs' in p: p['dbs'] = [new if x == old else x for x in p['dbs']]
    for fp in glob.glob('data/festivals/*.json'):
        if fp.endswith('index.json'): continue
        fe = json.load(open(fp)); ch = False
        for x in fe.get('films', []):
            if x.get('k') == mg['from']: x['k'] = mg['into']; ch = True
        if ch: json.dump(fe, open(fp, 'w'), ensure_ascii=False, indent=1)
    F.remove(a_); del bykey[mg['from']]
    log('合并影片', a_['zh'] + f"（{mg['from']}）", '并入', None, f"{b_['zh']}（{mg['into']}）：{mg.get('why', '')}")
if not moved: L.pop('moved')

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

# 3d. editor picks (data/editors.json), matched by the original text t (and year y when given):
#     or by editor / year / rank (e, y, n), plus t (original text) or was (the film it points to now) when a rank holds several picks.
#     db = the film (key: Douban id / tm<TMDB id> / tmtv<TMDB id> / cx<nnnn> / ac-<Allociné id>); dbs = every film when one pick names several;
#     kind 'dir' = the editor picked a director's work: di = director indexes, or pn / pn_en / pi (name, TMDB portrait) when not in the list;
#     tg = what the pick is ('works', 'tvwork', 'focus', 'ads', 'mv', 'blank'); note / note_en = shown under the pick;
#     also = titles in the same pick that have no film entry. db null = unlink.
PICK_KEYS = ('t', 'd', 'di', 'kind', 'note', 'note_en', 'also', 'dbs', 'pn', 'pn_en', 'pi', 'tg')
names_ix = {d['name']: i for i, d in enumerate(D)}
fkeys = {share_key(f) for f in F}
for op in FX.get('editor_picks', []):
    hit = 0
    for e, picks in EDS['picks'].items():
        if op.get('e') and e != op['e']: continue
        for p in picks:
            if 'e' in op:   # a linked pick, matched by editor / year / rank
                if str(p['y']) != str(op['y']) or p['n'] != op['n']: continue
                if 'was' in op and p.get('db') not in (op['was'], op['set'].get('db')): continue
                if 't' in op and p.get('t') != op['t']: continue
            elif p.get('t') != op['t'] or (op.get('y') and p['y'] not in op['y']): continue
            hit += 1
            s_ = dict(op['set'])
            if 'dirs' in s_: s_['di'] = [names_ix[n] for n in s_.pop('dirs')]
            for k_ in [k_ for k_ in s_ if k_ in ('db', 'dbs')]:
                for x in (s_[k_] if k_ == 'dbs' else [s_[k_]]):
                    if x and x not in fkeys: print('!! pick film not found', op, x)
            if 'db' in s_:      # the op states the whole pick: nothing left over from an earlier version
                for k_ in PICK_KEYS:
                    if k_ not in s_ and not (k_ == 't' and ('dbs' in s_ or 'also' in s_)): p.pop(k_, None)
                if s_['db'] is None: s_.pop('db'); p.pop('db', None)
            for k_, v in s_.items():
                if p.get(k_) != v: log('编辑选片', f"{e} {p['y']} 第 {p['n']}", k_, p.get(k_), v); p[k_] = v
    if not hit and not any(p.get('db') == op['set'].get('db') for ps in EDS['picks'].values() for p in ps):
        print('!! editor pick not found', op.get('t') or op)
json.dump(EDS, open('data/editors.json', 'w'), ensure_ascii=False, separators=(',', ':'))

# 3e. top10_set: an entry of the annual / decade list pointed at the wrong film ({y, n, from, into}).
for ts in FX.get('top10_set', []):
    for e_ in T10.get(ts['y'], []):
        if e_['n'] == ts['n'] and e_['db'] == ts['from']:
            log('年度十佳', f"{ts['y']} 第 {ts['n']} 名", 'db', ts['from'], ts['into']); e_['db'] = ts['into']

# 3f. top10_edit: add / remove an entry of an annual or decade list ({y, n, add | remove, tie, part}) and the film's own rank (r).
#     part = the entry is another part of the film at the same rank (gi / gn keep them together; the film's pt = 1 is not counted twice).
t10film = {f['db']: f for f in F if f['db']}
for te in FX.get('top10_edit', []):
    lst, y_, n_ = T10[te['y']], te['y'], te['n']; ry = int(y_) if y_.isdigit() else y_
    k_ = te.get('add') or te['remove']; f = t10film[k_]; at = [e_ for e_ in lst if e_['n'] == n_ and e_['db'] == k_]
    if 'remove' in te:
        for e_ in at: lst.remove(e_); log('十佳榜单', f"{y_} 第 {n_} 名", '移除', f['zh'], None)
        rs = [r for r in f.get('r', []) if not (r['y'] == ry and r['n'] == n_)]
        if rs: f['r'] = rs
        else: f.pop('r', None)
        if f['t'] and not any(isinstance(r['y'], int) and r['n'] <= 10 for r in f.get('r', [])): f['t'] = False; log('十佳榜单', f['zh'], '年度十佳', True, False)
        # A tie left with one film is no longer a tie.
        left = [x for x in lst if x['n'] == n_]
        if len(left) == 1 and left[0].pop('tie', None):
            for r in t10film[left[0]['db']].get('r', []):
                if r['y'] == ry and r['n'] == n_: r.pop('tie', None)
        continue
    if not at:
        e_ = {'n': n_, 'db': k_, **({'tie': True} if te.get('tie') else {})}
        lst.insert(sum(1 for x in lst if x['n'] <= n_), e_); log('十佳榜单', f"{y_} 第 {n_} 名", '加入', None, f['zh'])
    if te.get('part'):
        group = [x for x in lst if x['n'] == n_]
        for gi, x in enumerate(group): x['gi'], x['gn'] = gi, len(group)
        if y_.isdigit(): f['pt'] = 1
    if not any(r['y'] == ry and r['n'] == n_ for r in f.get('r', [])):
        f['r'] = sorted(f.get('r', []) + [{'y': ry, 'n': n_, **({'tie': True} if te.get('tie') else {})}], key=lambda r: (not isinstance(r['y'], int), str(r['y'])))
    if y_.isdigit() and n_ <= 10 and not f['t']: f['t'] = True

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
    new = {'n': len(fs), 'top10': sum(bool(f['t']) and not f.get('pt') for f in fs), 's4': sum(bool(f['s4']) for f in fs), 's5': sum(bool(f['s5']) for f in fs),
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
# reverse records whose pick now points at another film are dropped
valid = {(db, e, str(p['y']), p['n']) for e, picks in EDS['picks'].items() for p in picks for db in (p.get('dbs') or ([p['db']] if 'db' in p else []))}
for m in OV.values():
    for db, ent in m.items():
        if ent.get('ed'):
            keep_ = [x for x in ent['ed'] if (db, x['e'], str(x['y']), x['n']) in valid]
            if len(keep_) < len(ent['ed']):
                log('编辑榜反向记录（删除过时）', bydb.get(db, {}).get('zh', db), '', len(ent['ed']), len(keep_)); ent['ed'] = keep_
for e, picks in EDS['picks'].items():
    for p in picks:
        for db in (p.get('dbs') or ([p['db']] if 'db' in p else [])):
            if db not in bydb: continue   # Allociné films (ac-…) have no overview shard
            ent = OV.setdefault(shard(db), {}).setdefault(db, {})
            ed = ent.setdefault('ed', [])
            if not any(x['e'] == e and x['y'] == p['y'] and x['n'] == p['n'] for x in ed):
                ed.append({'e': e, 'y': p['y'], 'n': p['n']}); log('编辑榜反向记录', bydb[db]['zh'], e, None, f"{p['y']} 第 {p['n']}")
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
if json.dumps(L, ensure_ascii=False, separators=(',', ':')) != open('data/lookup.json').read(): L['version'] = datetime.date.today().isoformat()   # the date in the footer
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
