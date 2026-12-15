"""Fill film posters from TMDB by ID (Wikidata P4947 TMDB movie ID, else IMDb via /find). Auth header injected by the environment.
Input build/film_wd.json (from Wikidata: db, tmdb, imdb). Merges into build/posters.json (keeps Wikidata posters first)."""
import json, sys, time, urllib.request, concurrent.futures as cf
W = json.load(open('build/film_wd.json'))
want = {f['db'] for f in json.load(open('data/lookup.json'))['films'] if f['db']}
by = {}
for w in W:
    if w['db'] in want: by.setdefault(w['db'], w if w.get('tmdb') or w.get('imdb') else None) or by.__setitem__(w['db'], w)
def get(u):
    for i in range(4):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 * (i + 1))
        except Exception: time.sleep(2 * (i + 1))
def one(item):
    db, w = item
    if w.get('tmdb'):
        r = get(f"/movie/{w['tmdb']}")
        if r and r.get('poster_path'): return db, r['poster_path']
    if w.get('imdb'):
        r = get(f"/find/{w['imdb']}?external_source=imdb_id")
        if r:
            for k in ('movie_results', 'tv_results'):
                if len(r[k]) == 1 and r[k][0].get('poster_path'): return db, r[k][0]['poster_path']
    return db, None
out = {}
with cf.ThreadPoolExecutor(8) as ex:
    for n, (db, p) in enumerate(ex.map(one, [x for x in by.items() if x[1]])):
        if p: out[db] = 'https://image.tmdb.org/t/p/w185' + p
json.dump(out, open('build/tmdb_posters.json', 'w'))
print('tmdb posters', len(out), 'of', len(by))
