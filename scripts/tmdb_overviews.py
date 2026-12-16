"""Fetch TMDB overviews (zh + en) and English titles for films whose TMDB match was verified (director + year/title).
Input: /tmp/tmdb_acc.json {douban_id: [kind, tmdb_id]}. Output: build/tmdb_overviews.json"""
import json, sys, time, urllib.request, concurrent.futures as cf, os
acc = json.load(open(sys.argv[1])); out_p = 'build/tmdb_overviews.json'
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
    r = get(f'/{kind}/{i}?language=en-US&append_to_response=translations')
    if not r: return db, None
    tr = {}
    for t in r.get('translations', {}).get('translations', []):
        tr[t['iso_639_1'] + '-' + t['iso_3166_1']] = {'o': (t['data'].get('overview') or '').strip(), 't': t['data'].get('title') or t['data'].get('name') or ''}
    return db, {'kind': kind, 'id': i, 'en_title': r.get('title') or r.get('name'), 'en': (r.get('overview') or '').strip(), 'tr': {k: v for k, v in tr.items() if k.startswith(('zh', 'en', 'fr'))}}
todo = [d for d in acc if d not in out]
with cf.ThreadPoolExecutor(8) as ex:
    for n, (db, v) in enumerate(ex.map(one, todo)):
        out[db] = v
        if n % 500 == 0: print(n, flush=True); json.dump(out, open(out_p, 'w'), ensure_ascii=False)
json.dump(out, open(out_p, 'w'), ensure_ascii=False)
print('done', len(out), sum(1 for v in out.values() if v))
