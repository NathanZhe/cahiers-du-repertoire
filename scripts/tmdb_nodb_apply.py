"""没有豆瓣编号的总表行：把 build/nodb_tmdb.json（TMDB 按导演+年份核对的结果）写成 film_fixes.json 的 nodb_set
（中文名、英文名、IMDb、海报、片长、国家、语言、类型），已在豆瓣找到条目的（nodb_link）改为写进 tmdb_verified 走正常流程。"""
import json, time, urllib.request
from opencc import OpenCC
t2s = OpenCC('t2s')
N = json.load(open('build/nodb_tmdb.json')); ff = json.load(open('scripts/film_fixes.json')); V = json.load(open('build/tmdb_verified.json'))
raw = {f"{f['zh']}|{f['year']}": f for f in json.load(open('build/raw.json'))['films'] if not f['db']}
byorig = {f"{f['orig']}|{f['year']}": k for k, f in raw.items()}
def get(u):
    for i in range(4):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except Exception: time.sleep(2)
merged = {(m['title'], m['year']) for m in ff['merge']}
out = {}; nv = 0
for k, v in N.items():
    if not v: continue
    rk = byorig.get(k) or (k if k in raw else None)
    if not rk: print('no raw row', k); continue
    t, y = rk.rsplit('|', 1)
    if (t, int(y)) in merged: continue
    nl = ff.get('nodb_link', {}).get(rk)
    if nl:
        if nl['db'] not in V: V[nl['db']] = [v['kind'], v['id']]; nv += 1
        continue
    r = get(f"/{v['kind']}/{v['id']}?language=zh-CN") or {}
    zh = v['zh'] or (t2s.convert(v['zh_tw']) if v['zh_tw'] else '') or (v['orig'] if any('一' <= c <= '鿿' for c in v['orig']) else '')
    e = {'tmdb': v['id']}
    if zh: e['zh'] = t2s.convert(zh)
    if v.get('en'): e['en'] = v['en']
    if v.get('imdb'): e['imdb'] = v['imdb']
    if v.get('poster'): e['img'] = 'https://image.tmdb.org/t/p/w185' + v['poster']
    if r.get('runtime'): e['rt'] = r['runtime']
    if r.get('production_countries'): e['c'] = [c['iso_3166_1'] for c in r['production_countries']]
    if r.get('original_language') and r['original_language'] != 'xx': e['lg'] = [r['original_language']]
    if r.get('genres'): e['g'] = [g['id'] for g in r['genres']]
    out[rk] = e
ff['_note_nodb_set'] = '豆瓣上找不到的行（多为 Allociné、王兵等）：TMDB 按导演+年份核对后的中英文名、IMDb、海报等，scripts/tmdb_nodb_apply.py 生成'
ff['nodb_set'] = out
json.dump(ff, open('scripts/film_fixes.json', 'w'), ensure_ascii=False, indent=1)
json.dump(V, open('build/tmdb_verified.json', 'w'))
print('nodb_set', len(out), 'verified added', nv)
for k, e in out.items(): print(k, e.get('zh'), e.get('en'), e.get('imdb'))
