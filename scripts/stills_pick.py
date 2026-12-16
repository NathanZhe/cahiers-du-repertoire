"""人工审过的剧照 → data/stills.json（366 张）。
输入：review/pool-1.json + build/stills_bad_idx.json，review/pool-2.json + build/stills_bad2_idx.json（不合格的下标）。
每部片一张，每位导演最多 3 张，按年代配额，不够的年代由其他年代补。"""
import json, random, collections
L = json.load(open('data/lookup.json')); F = {f['db']: f for f in L['films'] if not f.get('x')}
C = json.load(open('build/stills_candidates.json'))
good = collections.OrderedDict()
for pool, bad in (('review/pool-1.json', 'build/stills_bad_idx.json'), ('review/pool-2.json', 'build/stills_bad2_idx.json')):
    P, B = json.load(open(pool)), set(json.load(open(bad)))
    for i, (db, p) in enumerate(P):
        if i not in B and db in F and db not in good: good[db] = p
dec = lambda y: min(max(y // 10 * 10, 1920), 2020)
quota = {1920: 14, 1930: 22, 1940: 26, 1950: 40, 1960: 48, 1970: 44, 1980: 40, 1990: 42, 2000: 42, 2010: 34, 2020: 14}
score = lambda db: (C[db]['va'] / 2 + (3 if F[db]['t'] else 0) + (1.5 if F[db]['s5'] else 0) + 0.7 * len(F[db]['p']) + min(C[db]['vc'], 5000) ** 0.5 / 40)
by = collections.defaultdict(list)
for db in good: by[dec(F[db]['year'])].append(db)
pick, perdir, spare = [], collections.Counter(), []
for d0, q in quota.items():
    got = 0
    for db in sorted(by[d0], key=score, reverse=True):
        if got >= q: spare.append(db); continue
        if any(perdir[i] >= 3 for i in F[db]['d']): continue
        pick.append(db); got += 1
        for i in F[db]['d']: perdir[i] += 1
    print(d0, 'good', len(by[d0]), 'picked', got, 'quota', q)
for db in sorted(spare, key=score, reverse=True):
    if len(pick) >= 366: break
    if any(perdir[i] >= 3 for i in F[db]['d']): continue
    pick.append(db); [perdir.__setitem__(i, perdir[i] + 1) for i in F[db]['d']]
random.Random(366).shuffle(pick)
json.dump({'base': 'https://image.tmdb.org/t/p/', 'stills': [[db, good[db]] for db in pick]}, open('data/stills.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('good', len(good), 'stills', len(pick), collections.Counter(dec(F[db]['year']) for db in pick))
