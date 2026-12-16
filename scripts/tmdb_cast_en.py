"""Original (untranslated) cast names for verified TMDB matches → build/tmdb_cast_en.json {db: [names]}"""
import json, time, urllib.request, concurrent.futures as cf, os
F = json.load(open('build/tmdb_facts.json')); out_p = 'build/tmdb_cast_en.json'
out = json.load(open(out_p)) if os.path.exists(out_p) else {}
def get(u):
    for i in range(5):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 * (i + 1))
        except Exception: time.sleep(2 * (i + 1))
def one(db):
    x = F[db]; ids = [c['id'] for c in x['cast']]
    r = get(f"/{x['kind']}/{x['id']}/credits?language=en-US") or {}
    m = {c['id']: c.get('original_name') or c['name'] for c in r.get('cast', [])}
    return db, [m.get(i) for i in ids]
todo = [d for d, x in F.items() if x and x.get('cast') and d not in out]
with cf.ThreadPoolExecutor(8) as ex:
    for db, v in ex.map(one, todo): out[db] = v
json.dump(out, open(out_p, 'w'), ensure_ascii=False)
print('done', len(out), sum(1 for v in out.values() if None in v))
