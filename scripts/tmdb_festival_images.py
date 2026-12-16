"""Festival films: search TMDB (year 2025-2027), accept only if a TMDB director matches the festival's director name.
Writes poster (p) and backdrop/still (bd) paths into data/festivals/<id>.json films[]. Usage: python3 scripts/tmdb_festival_images.py <id>"""
import json, sys, time, unicodedata, re, urllib.request, urllib.parse, concurrent.futures as cf
fid = sys.argv[1]; fn = f'data/festivals/{fid}.json'; F = json.load(open(fn))
def norm(s): return re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower())
def get(u):
    for i in range(4):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 * (i + 1))
        except Exception: time.sleep(2 * (i + 1))
def one(f):
    names = {norm(x) for x in re.split(r',| and | & |/', f.get('director') or '') if norm(x)}
    if not names: return None
    for t in dict.fromkeys([f['title'], f.get('orig')]):
        if not t: continue
        for y in (2027, 2026, 2025, None):  # None: retrospectives (Cinema Regained etc.), still director-checked
            r = get(f"/search/movie?query={urllib.parse.quote(t)}" + (f"&primary_release_year={y}" if y else '')) or {}
            for c in r.get('results', [])[:4]:
                if norm(c['title']) != norm(t) and norm(c.get('original_title')) != norm(t): continue
                cr = get(f"/movie/{c['id']}/credits") or {}
                dirs = {norm(x['name']) for x in cr.get('crew', []) if x.get('job') in ('Director', 'Co-Director')}
                if dirs & names: return {'tmdb': c['id'], 'p': c.get('poster_path'), 'bd': c.get('backdrop_path')}
    return None
with cf.ThreadPoolExecutor(8) as ex: res = list(ex.map(one, F['films']))
n = [0, 0, 0]
for f, r in zip(F['films'], res):
    for k in ('tmdb', 'p', 'bd'): f.pop(k, None)
    if r:
        n[0] += 1; f['tmdb'] = r['tmdb']
        if r['p']: f['p'] = r['p']; n[1] += 1
        if r['bd']: f['bd'] = r['bd']; n[2] += 1
json.dump(F, open(fn, 'w'), ensure_ascii=False, indent=1)
print(fid, len(F['films']), 'matched', n[0], 'poster', n[1], 'still', n[2])
