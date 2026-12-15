"""Map 总表 director names to Wikidata QIDs: votes over shared films + name match, mutual best."""
import json, sys, collections, re
from opencc import OpenCC
t2s = OpenCC('t2s').convert
raw = json.load(open(sys.argv[1])); wd = json.load(open(sys.argv[2]))
def norm(s): return re.sub(r'[\s·・\.\-‧•‐,]', '', t2s(s or '')).lower()
def names_of(q):
    p = wd['people'].get(q, {}); return list(p.get('labels', {}).values()) + p.get('alias', []) + p.get('native', [])
score = collections.defaultdict(collections.Counter)
for f in raw['films']:
    e = wd['films'].get(f['db'] or '')
    if not e or not e['d']: continue
    for o in f['dirs']:
        for t in e['d']:
            score[o][t] += 1 if len(f['dirs']) == len(e['d']) == 1 else 1 / len(e['d'])
for o, c in score.items():
    for t in list(c):
        if any(norm(o) == norm(n) for n in names_of(t)): c[t] += 5
byq = collections.defaultdict(dict)
for o, c in score.items():
    for t, s in c.items(): byq[t][o] = s
res = {}
for o, c in score.items():
    if o.startswith('（'): continue
    (q, s), *rest = c.most_common()
    if rest and rest[0][1] >= s: continue
    if s < max(byq[q].values()) and s < 5: continue   # another name owns this QID more strongly
    if s < 1: continue
    res[o] = q
# elimination over co-directed films: if all but one of our names are mapped, the leftover Wikidata director goes to the leftover name
used = set(res.values())
for _ in range(5):
    added = 0
    for f in raw['films']:
        e = wd['films'].get(f['db'] or '')
        if not e or len(f['dirs']) < 2: continue
        left_o = [o for o in f['dirs'] if o not in res and not o.startswith('（')]
        left_t = [t for t in e['d'] if t not in used]
        if len(left_o) == 1 and len(left_t) == 1:
            res[left_o[0]] = left_t[0]; used.add(left_t[0]); added += 1
    if not added: break
json.dump(res, open(sys.argv[3], 'w'), ensure_ascii=False)
alld = [d['name'] for d in raw['directors']]
print('matched', sum(1 for d in alld if d in res), 'of', len(alld))
inv = collections.defaultdict(list)
for k, q in res.items(): inv[q].append(k)
d = [(q, v) for q, v in inv.items() if len(v) > 1]
print('names sharing a QID:', len(d)); print(d[:40])
