"""冷门作者片剧照候选：TMDB 评分人数 < 400 的中好评片，无字横版剧照（宽 ≥ 1280，比例 1.6–1.9）。
输出 build/stills_obscure.json {db: {vc, b:[[path, va, vc, w], ...]}}"""
import json, time, urllib.request, concurrent.futures as cf, os
L = json.load(open('data/lookup.json')); V = json.load(open('build/tmdb_verified.json'))
C = json.load(open('build/stills_candidates.json'))
op = 'build/stills_obscure.json'; O = json.load(open(op)) if os.path.exists(op) else {}
def get(u):
    for i in range(4):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 * (i + 1))
        except Exception: time.sleep(2 * (i + 1))
films = [f for f in L['films'] if not f.get('x') and f['db'] in V and V[f['db']][0] == 'movie' and f['year']
         and C.get(f['db'], {}).get('vc', 0) < 400 and f['db'] not in O]
def one(f):
    k, i = V[f['db']]
    d = get(f'/movie/{i}/images?include_image_language=null') or {}
    bs = [b for b in d.get('backdrops', []) if b.get('iso_639_1') is None and b['width'] >= 1280 and 1.6 <= b['aspect_ratio'] <= 1.9]
    bs.sort(key=lambda b: (-b['vote_average'], -b['vote_count'], -b['width']))
    return f['db'], {'vc': C.get(f['db'], {}).get('vc', 0), 'b': [[b['file_path'], b['vote_average'], b['vote_count'], b['width']] for b in bs[:4]]}
with cf.ThreadPoolExecutor(10) as ex:
    for n, (db, v) in enumerate(ex.map(one, films)):
        O[db] = v
json.dump(O, open(op, 'w'))
print(len(films), sum(1 for v in O.values() if v['b']))
