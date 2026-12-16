"""剧集「某某 Season N」：按剧名搜 TMDB 剧集，名字完全一致且第 N 季首播年份与豆瓣年份相差不超过 1 年，取该季海报。加到 build/tmdb_posters.json"""
import json, re, time, urllib.request, urllib.parse, unicodedata
L = json.load(open('data/lookup.json')); have = json.load(open('build/tmdb_posters.json'))
norm = lambda s: re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower())
def get(u):
    for i in range(4):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2)
        except Exception: time.sleep(2)
n = 0
for f in L['films']:
    m = re.match(r'(.+?) Season (\d+)$', f['orig'] or '')
    if not f['db'] or f['db'] in have or not m: continue
    name, sn = m[1], int(m[2])
    for c in (get('/search/tv?query=' + urllib.parse.quote(name)) or {}).get('results', [])[:5]:
        if norm(c['name']) != norm(name) and norm(c.get('original_name')) != norm(name): continue
        s = get(f"/tv/{c['id']}/season/{sn}") or {}
        y = int((s.get('air_date') or '0')[:4] or 0)
        if s.get('poster_path') and abs(y - f['year']) <= 1:
            have[f['db']] = 'https://image.tmdb.org/t/p/w185' + s['poster_path']; n += 1; print(f['zh'], c['name'], sn, y); break
json.dump(have, open('build/tmdb_posters.json', 'w'))
print('found', n)
