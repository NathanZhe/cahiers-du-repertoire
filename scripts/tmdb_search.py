"""For films with no TMDB/IMDb ID: search TMDB by title+year, accept only if a director in TMDB credits matches our director's name. Adds to build/tmdb_posters.json"""
import json, sys, time, unicodedata, re, urllib.request, urllib.parse, concurrent.futures as cf
L = json.load(open('data/lookup.json')); D = L['directors']
have = json.load(open('build/tmdb_posters.json'))
def norm(s): return re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower())
def get(u):
    for i in range(4):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 * (i + 1))
        except Exception: time.sleep(2 * (i + 1))
todo = [f for f in L['films'] if f['db'] and f['db'] not in have and f['year'] and f['d']]
def one(f):
    names = {norm(x) for i in f['d'] for x in [D[i].get('en'), D[i].get('native'), *D[i].get('alt', [])] if x and norm(x)}
    titles = [t for t in dict.fromkeys([f['orig'], f['en'], f['zh']]) if t]
    for t in titles:
        for kind, yk in (('movie', 'year'), ('tv', 'first_air_date_year')):
            r = get(f"/search/{kind}?query={urllib.parse.quote(t)}&{yk}={f['year']}")
            for c in (r or {}).get('results', [])[:4]:
                cr = get(f"/{kind}/{c['id']}/credits") or {}
                dirs = {norm(x['name']) for x in cr.get('crew', []) if x.get('job') in ('Director', 'Co-Director')}
                if kind == 'tv': dirs |= {norm(x['name']) for x in (get(f"/tv/{c['id']}") or {}).get('created_by', [])}
                if dirs & names and c.get('poster_path'): return f['db'], c['poster_path']
    return f['db'], None
n = 0
with cf.ThreadPoolExecutor(8) as ex:
    for db, p in ex.map(one, todo):
        if p: have[db] = 'https://image.tmdb.org/t/p/w185' + p; n += 1
json.dump(have, open('build/tmdb_posters.json', 'w'))
print('searched', len(todo), 'found', n, 'total', len(have))
