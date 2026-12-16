"""首页轮换剧照：从手册好评片（非 x）里挑 366 部不太冷门的片，每部取一张 TMDB 无字剧照（backdrop，iso_639_1 为空，宽 ≥1920，按图片评分）。
冷门程度用 TMDB vote_count；按年代配额让新老片都有；每位导演最多 3 张。输出 build/stills_candidates.json（全部候选）和 data/stills.json。
用法：python3 -I scripts/tmdb_stills.py [--exclude db1,db2]"""
import json, sys, time, random, urllib.request, concurrent.futures as cf, os, collections
L = json.load(open('data/lookup.json')); V = json.load(open('build/tmdb_verified.json'))
cp = 'build/stills_candidates.json'; C = json.load(open(cp)) if os.path.exists(cp) else {}
def get(u):
    for i in range(4):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 * (i + 1))
        except Exception: time.sleep(2 * (i + 1))
films = [f for f in L['films'] if not f.get('x') and f['db'] in V and V[f['db']][0] == 'movie' and f['year']]
def one(f):
    k, i = V[f['db']]
    d = get(f'/movie/{i}?append_to_response=images&include_image_language=null') or {}
    bs = [b for b in (d.get('images') or {}).get('backdrops', []) if b.get('iso_639_1') is None and b['width'] >= 1920 and 1.7 <= b['aspect_ratio'] <= 1.8]
    bs.sort(key=lambda b: (-b['vote_average'], -b['vote_count'], -b['width']))
    return f['db'], {'vc': d.get('vote_count', 0), 'pop': d.get('popularity', 0), 'va': d.get('vote_average', 0),
                     'b': [[b['file_path'], b['vote_average'], b['vote_count']] for b in bs[:4]]}
todo = [f for f in films if f['db'] not in C]
with cf.ThreadPoolExecutor(10) as ex:
    for n, (db, v) in enumerate(ex.map(one, todo)):
        C[db] = v
        if n % 1000 == 0: print(n, flush=True)
json.dump(C, open(cp, 'w'))
ex_ = set(sys.argv[sys.argv.index('--exclude') + 1].split(',')) if '--exclude' in sys.argv else set()
# 人工看过不合格的剧照（海报拼图、带字、宣传照等）：scripts/stills_reject.json {"db": ["/路径", ...] 或 "*"（整部不用）}
RJ = json.load(open('scripts/stills_reject.json')) if os.path.exists('scripts/stills_reject.json') else {}
for db, v in C.items():
    r = RJ.get(db)
    if r == '*': v['b'] = []
    elif r: v['b'] = [b for b in v['b'] if b[0] not in r]
# 候选：有无字高清剧照、TMDB 评分人数 ≥ 400（不太冷门）
cand = [f for f in films if C.get(f['db'], {}).get('b') and C[f['db']]['vc'] >= 400 and f['db'] not in ex_]
dec = lambda y: min(max(y // 10 * 10, 1920), 2020)
quota = {1920: 14, 1930: 22, 1940: 26, 1950: 40, 1960: 48, 1970: 44, 1980: 40, 1990: 42, 2000: 42, 2010: 34, 2020: 14}
assert sum(quota.values()) == 366
by = collections.defaultdict(list)
for f in cand: by[dec(f['year'])].append(f)
pick, perdir = [], collections.Counter()
# 偏向手册标记多的片（年度十佳、五星、多个时期），其次是 TMDB 评分；人气只做门槛
score = lambda f: (C[f['db']]['b'][0][1] + C[f['db']]['va'] / 2 + (3 if f['t'] else 0) + (1.5 if f['s5'] else 0) + 0.7 * len(f['p']) + min(C[f['db']]['vc'], 5000) ** 0.5 / 40)
spare = []
for d0, q in quota.items():
    got = 0
    for f in sorted(by[d0], key=score, reverse=True):
        if got >= q: spare.append(f); continue
        if any(perdir[i] >= 3 for i in f['d']): continue
        pick.append(f); got += 1
        for i in f['d']: perdir[i] += 1
    print(d0, len(by[d0]), got)
for f in sorted(spare, key=score, reverse=True):   # 某个年代不够时用其他年代补齐
    if len(pick) >= 366: break
    if f in pick or any(perdir[i] >= 3 for i in f['d']): continue
    pick.append(f); [perdir.__setitem__(i, perdir[i] + 1) for i in f['d']]
random.Random(366).shuffle(pick)
out = [[f['db'], C[f['db']]['b'][0][0]] for f in pick]
json.dump({'base': 'https://image.tmdb.org/t/p/', 'stills': out}, open('data/stills.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('stills', len(out), 'candidates', len(cand))
