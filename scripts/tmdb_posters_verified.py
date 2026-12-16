"""按 build/tmdb_verified.json（核对过的 TMDB 条目）重新取海报 → build/tmdb_posters_v.json {db: url}。
build_data.py 优先用它（旧的 tmdb_posters.json 来自 Wikidata 的 TMDB 编号，个别会错，比如《女性瘾者》第一部用了第二部的海报）。"""
import json, time, urllib.request, concurrent.futures as cf, os
V = json.load(open('build/tmdb_verified.json')); op = 'build/tmdb_posters_v.json'
out = json.load(open(op)) if os.path.exists(op) else {}
def get(u):
    for i in range(4):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 * (i + 1))
        except Exception: time.sleep(2 * (i + 1))
def one(db):
    k, i = V[db]; r = get(f'/{k}/{i}') or {}
    return db, ('https://image.tmdb.org/t/p/w185' + r['poster_path']) if r.get('poster_path') else None
todo = [d for d in V if d not in out]
with cf.ThreadPoolExecutor(10) as ex:
    for n, (db, p) in enumerate(ex.map(one, todo)):
        out[db] = p
        if n % 1000 == 0: print(n, flush=True)
json.dump(out, open(op, 'w'))
print('done', len(out), sum(1 for v in out.values() if v))
