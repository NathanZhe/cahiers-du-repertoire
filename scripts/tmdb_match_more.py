"""Second pass for films with a Douban id but no verified TMDB match: search TMDB (movie+tv) by orig/en/zh title,
year within ±1, accept only when a TMDB director (or TV creator) matches one of our director names.
Adds accepted matches to build/tmdb_verified.json ({db: [kind, id]}); prints the rest."""
import json, re, time, unicodedata, urllib.request, urllib.parse, concurrent.futures as cf
L = json.load(open('data/lookup.json')); D = L['directors']
V = json.load(open('build/tmdb_verified.json'))
def norm(s): return re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower())
def get(u):
    for i in range(4):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 * (i + 1))
        except Exception: time.sleep(2 * (i + 1))
todo = [f for f in L['films'] if f['db'] and f['db'] not in V and f['year'] and (f['d'] or f['dn'])]
def one(f):
    names = {norm(x) for i in f['d'] for x in [D[i].get('en'), D[i].get('native'), *D[i].get('alt', [])] if x and norm(x)}
    names |= {norm(x) for x in f['dn'] if norm(x)}
    names.discard('')
    if not names: return f['db'], None
    seen = set()
    for t in dict.fromkeys([f['orig'], f['en'], f['zh']]):
        if not t: continue
        for kind, yk, dk in (('movie', 'release_date', 'title'), ('tv', 'first_air_date', 'name')):
            r = get(f"/search/{kind}?query={urllib.parse.quote(t)}&language=zh-CN") or {}
            for c in r.get('results', [])[:8]:
                if (kind, c['id']) in seen: continue
                seen.add((kind, c['id']))
                y = (c.get(yk) or '')[:4]
                if not y or abs(int(y) - f['year']) > 1: continue
                cr = get(f"/{kind}/{c['id']}/credits") or {}
                dirs = {norm(x['name']) for x in cr.get('crew', []) if x.get('job') in ('Director', 'Co-Director')}
                if kind == 'tv': dirs |= {norm(x['name']) for x in (get(f"/tv/{c['id']}") or {}).get('created_by', [])}
                if dirs & names: return f['db'], [kind, c['id']]
    return f['db'], None
n = 0; miss = []
with cf.ThreadPoolExecutor(8) as ex:
    for db, m in ex.map(one, todo):
        if m: V[db] = m; n += 1
        else: miss.append(db)
json.dump(V, open('build/tmdb_verified.json', 'w'))
json.dump(miss, open('build/tmdb_unmatched.json', 'w'))
print('searched', len(todo), 'matched', n, 'unmatched', len(miss))
