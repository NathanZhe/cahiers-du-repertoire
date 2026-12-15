"""Add English-locale director names (dirs_en) to build/tmdb_details.json"""
import json, time, urllib.request, concurrent.futures as cf
T = json.load(open('build/tmdb_details.json'))
def get(u):
    for i in range(6):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 * (i + 1))
        except Exception: time.sleep(2 * (i + 1))
def one(k):
    t = T[k]; r = get(f"/{t['kind']}/{t['id']}/credits") or {}
    ds = [(x['name'], x['id']) for x in r.get('crew', []) if x.get('job') in ('Director', 'Co-Director')]
    if t['kind'] == 'tv':
        r2 = get(f"/tv/{t['id']}") or {}
        ds += [(x['name'], x['id']) for x in r2.get('created_by', [])]
    return k, ds
with cf.ThreadPoolExecutor(6) as ex:
    for k, ds in ex.map(one, [k for k in T if 'dirs_en' not in T[k]]):
        T[k]['dirs_en'] = [x[0] for x in ds]; T[k]['dir_ids'] = [x[1] for x in ds]
json.dump(T, open('build/tmdb_details.json', 'w'), ensure_ascii=False)
print('done', sum(1 for t in T.values() if t.get('dirs_en')))
