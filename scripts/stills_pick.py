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

# 第二批：冷门作者片 366 张（Nathan 12-16 要求：像《尽管黑夜》《大都会》、斯特劳布、杜拉斯、罗伯特·克拉默这样的片，也要好看），
# 候选 review/pool-3.json（scripts/tmdb_stills_obscure.py），人工审过不合格的下标 build/stills_bad3_idx.json。
# 两批交替混在一起：第 0、2、4… 张是第一批，第 1、3、5… 张是冷门片；网站按「距 1970-01-01 的天数 % 总数」取当天那张。
P3, B3 = json.load(open('review/pool-3.json')), set(json.load(open('build/stills_bad3_idx.json')))
O = json.load(open('build/stills_obscure.json'))
g3 = collections.OrderedDict((db, p) for i, (db, p) in enumerate(P3) if i not in B3 and db in F and db not in good)
q3 = {1920: 20, 1930: 24, 1940: 24, 1950: 40, 1960: 56, 1970: 50, 1980: 44, 1990: 36, 2000: 30, 2010: 26, 2020: 16}
by3 = collections.defaultdict(list)
for i, db in enumerate(g3): by3[dec(F[db]['year'])].append((i, db))   # pool-3 已按年代内得分排好
pick3, spare3 = [], []
for d0, q in q3.items():
    got = 0
    for i, db in by3[d0]:
        if got >= q: spare3.append((i, db)); continue
        if any(perdir[k] >= 4 for k in F[db]['d']): continue
        pick3.append(db); got += 1
        for k in F[db]['d']: perdir[k] += 1
    print('obscure', d0, len(by3[d0]), got, q)
for i, db in sorted(spare3):
    if len(pick3) >= 366: break
    if any(perdir[k] >= 4 for k in F[db]['d']): continue
    pick3.append(db); [perdir.__setitem__(k, perdir[k] + 1) for k in F[db]['d']]
random.Random(733).shuffle(pick3)
mixed = [x for pair in zip(pick, pick3) for x in pair] + pick[len(pick3):] + pick3[len(pick):]
both = {**good, **g3}
json.dump({'base': 'https://image.tmdb.org/t/p/', 'stills': [[db, both[db]] for db in mixed]}, open('data/stills.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print('obscure', len(pick3), 'total', len(mixed), collections.Counter(dec(F[db]['year']) for db in pick3))
