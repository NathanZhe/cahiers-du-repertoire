"""编辑个人十佳里的片（scripts/editor_films.json）：用豆瓣页上的 IMDb 编号在 TMDB /find 找到条目，
或用 editor_resolve 里 TMDB 搜索已核对的结果，写进 build/tmdb_verified.json（之后跑 tmdb_facts/overviews/posters）"""
import json, time, urllib.request
EF = json.load(open('scripts/editor_films.json')); vp = 'build/tmdb_verified.json'; V = json.load(open(vp))
def get(u):
    for i in range(4):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except Exception: time.sleep(2)
n = 0
for db, e in EF.items():
    if db in V: continue
    hit = None
    if e.get('imdb'):
        r = get(f"/find/{e['imdb']}?external_source=imdb_id") or {}
        if r.get('movie_results'): hit = ['movie', r['movie_results'][0]['id']]
        elif r.get('tv_results'): hit = ['tv', r['tv_results'][0]['id']]
    if not hit and e.get('tmdb'): hit = e['tmdb']
    if hit: V[db] = hit; n += 1
json.dump(V, open(vp, 'w'))
print('added', n, 'of', len(EF))
