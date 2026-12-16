"""Fetch TMDB facts for verified matches: runtime, countries, languages, genres (zh-CN), top cast, IMDb id.
Input: verified map {douban_id: [kind, tmdb_id]}. Output: build/tmdb_facts.json"""
import json, sys, time, urllib.request, concurrent.futures as cf, os
acc = json.load(open(sys.argv[1])); out_p = 'build/tmdb_facts.json'
out = json.load(open(out_p)) if os.path.exists(out_p) else {}
def get(u):
    for i in range(5):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 * (i + 1))
        except Exception: time.sleep(2 * (i + 1))
def one(db):
    kind, i = acc[db]
    r = get(f'/{kind}/{i}?language=zh-CN&append_to_response=credits,external_ids')
    if not r: return db, None
    rt = r.get('runtime') or ((r.get('episode_run_time') or [None])[0])
    return db, {'kind': kind, 'id': i, 'runtime': rt,
        'countries': [c['iso_3166_1'] for c in r.get('production_countries', [])] or r.get('origin_country', []),
        'olang': r.get('original_language'), 'langs': [l['iso_639_1'] for l in r.get('spoken_languages', [])],
        'genres': [g['id'] for g in r.get('genres', [])],
        'cast': [{'n': c['name'], 'id': c['id']} for c in sorted(r.get('credits', {}).get('cast', []), key=lambda c: c.get('order', 99))[:5]],
        'imdb': (r.get('external_ids') or {}).get('imdb_id') or r.get('imdb_id')}
todo = [d for d in acc if d not in out]
with cf.ThreadPoolExecutor(8) as ex:
    for n, (db, v) in enumerate(ex.map(one, todo)):
        out[db] = v
        if n % 500 == 0: print(n, flush=True); json.dump(out, open(out_p, 'w'), ensure_ascii=False)
json.dump(out, open(out_p, 'w'), ensure_ascii=False)
print('done', len(out), sum(1 for v in out.values() if v))
