"""Compare Douban page reads (build/r3/*.json: [id, h1, directors]) with lookup rows. Prints mismatches; merges into build/douban_pages.json"""
import json, glob, re, sys
L = json.load(open('data/lookup.json')); D = L['directors']
dp = json.load(open('build/douban_pages.json'))
def nz(s): return re.sub(r'[\s·・\.\-‧]', '', s or '').lower()
rows = []
for p in sorted(glob.glob('build/r3/*.json')): rows += json.load(open(p))
by = {f['db']: f for f in L['films'] if f['db']}
bad = []
for i, h1, dirs in rows:
    m = re.match(r'^(.*?)(?:\s+\((\d{4})\))?$', h1.strip()); t, y = m.group(1), m.group(2)
    dp[i] = {'title': t, 'year': int(y) if y else None, 'dirs': dirs}
    f = by.get(i)
    if not f: continue
    ds = [nz(x) for x in dirs.split(' / ') if x]
    ours = [D[k] for k in f['d']]
    ok = any(nz(d['name']) in ds or nz(d.get('en')) in ds or nz(d.get('native')) in ds or any(nz(a) in ds for a in d.get('alt', [])) for d in ours) or any(nz(x) in ds for x in f['dn'])
    if not ok: bad.append((i, f['zh'], f['orig'], f['year'], [d['name'] for d in ours] + f['dn'], '→ 豆瓣:', t, y, dirs))
json.dump(dp, open('build/douban_pages.json', 'w'), ensure_ascii=False, indent=0)
print('pages', len(rows), 'director mismatch', len(bad))
for b in bad: print(*b)
