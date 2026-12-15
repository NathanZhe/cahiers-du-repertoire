"""Resolve TMDB id per film (Wikidata P4947 -> IMDb find -> title+year search verified by director), then fetch details:
original title, zh-CN title, directors (crew job Director / TV created_by), year. Writes build/tmdb_details.json {douban_id: {...}}"""
import json, time, unicodedata, re, urllib.request, urllib.parse, concurrent.futures as cf
L = json.load(open('data/lookup.json')); D = L['directors']
W = {}
for w in json.load(open('build/film_wd.json')):
    W.setdefault(w['db'], []).append(w)
def norm(s): return re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower())
def get(u):
    for i in range(5):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 * (i + 1))
        except Exception: time.sleep(2 * (i + 1))
def details(kind, i):
    r = get(f"/{kind}/{i}?language=zh-CN&append_to_response=credits,translations,external_ids")
    if not r: return None
    dirs = [x['name'] for x in r.get('credits', {}).get('crew', []) if x.get('job') in ('Director', 'Co-Director')]
    if kind == 'tv': dirs += [x['name'] for x in r.get('created_by', [])]
    tr = {}
    for t in r.get('translations', {}).get('translations', []):
        if t['iso_639_1'] == 'zh': tr[t['iso_3166_1']] = (t['data'].get('title') or t['data'].get('name') or '')
    return {'kind': kind, 'id': i, 'orig': r.get('original_title') or r.get('original_name'), 'zh_cn': r.get('title') or r.get('name'),
            'zh': tr, 'year': (r.get('release_date') or r.get('first_air_date') or '')[:4], 'dirs': dirs,
            'imdb': (r.get('external_ids') or {}).get('imdb_id'), 'poster': r.get('poster_path')}
def one(f):
    names = {norm(x) for i in f['d'] for x in [D[i].get('en'), D[i].get('native'), *D[i].get('alt', [])] if x and norm(x)}
    for w in W.get(f['db'], []):
        if w.get('tmdb'):
            d = details('movie', w['tmdb'])
            if d: d['how'] = 'wikidata'; return f['db'], d
    for w in W.get(f['db'], []):
        if w.get('imdb'):
            r = get(f"/find/{w['imdb']}?external_source=imdb_id") or {}
            for kind, k in (('movie', 'movie_results'), ('tv', 'tv_results')):
                if len(r.get(k, [])) == 1:
                    d = details(kind, r[k][0]['id'])
                    if d: d['how'] = 'imdb'; return f['db'], d
    if not f['year']: return f['db'], None
    for t in [t for t in dict.fromkeys([f['orig'], f['en'], f['zh']]) if t]:
        for kind, yk in (('movie', 'year'), ('tv', 'first_air_date_year')):
            for c in (get(f"/search/{kind}?query={urllib.parse.quote(t)}&{yk}={f['year']}") or {}).get('results', [])[:4]:
                d = details(kind, c['id'])
                if d and {norm(x) for x in d['dirs']} & names: d['how'] = 'search'; return f['db'], d
    return f['db'], None
todo = [f for f in L['films'] if f['db']]
out = {}
with cf.ThreadPoolExecutor(8) as ex:
    for db, d in ex.map(one, todo):
        if d: out[db] = d
json.dump(out, open('build/tmdb_details.json', 'w'), ensure_ascii=False)
print('films', len(todo), 'tmdb', len(out))
