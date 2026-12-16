"""Films without a Douban id (Allociné-only rows): find TMDB by orig title + year (±1) + director match,
record TMDB id, IMDb id, zh/en titles, poster. Output build/nodb_tmdb.json keyed by 'orig|year'."""
import json, re, time, unicodedata, urllib.request, urllib.parse, concurrent.futures as cf
L = json.load(open('data/lookup.json')); D = L['directors']
def norm(s): return re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower())
def get(u):
    for i in range(4):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2 * (i + 1))
        except Exception: time.sleep(2 * (i + 1))
todo = [f for f in L['films'] if not f['db']]
def one(f):
    names = {norm(x) for i in f['d'] for x in [D[i].get('en'), D[i].get('native'), D[i].get('name'), *D[i].get('alt', [])] if x and norm(x)}
    names |= {norm(x) for x in f['dn'] if norm(x)}; names.discard('')
    for t in dict.fromkeys([f['orig'], f['en'], f['zh']]):
        if not t: continue
        for kind, yk in (('movie', 'release_date'), ('tv', 'first_air_date')):
            for c in (get(f"/search/{kind}?query={urllib.parse.quote(t)}") or {}).get('results', [])[:8]:
                y = (c.get(yk) or '')[:4]
                if f['year'] and (not y or abs(int(y) - f['year']) > 1): continue
                cr = get(f"/{kind}/{c['id']}/credits") or {}
                dirs = {norm(x['name']) for x in cr.get('crew', []) if x.get('job') in ('Director', 'Co-Director')}
                if dirs & names:
                    r = get(f"/{kind}/{c['id']}?language=zh-CN&append_to_response=external_ids,translations") or {}
                    tr = {t['iso_639_1'] + '-' + t['iso_3166_1']: (t.get('data') or {}).get('title') or (t.get('data') or {}).get('name') for t in (r.get('translations') or {}).get('translations', [])}
                    return f"{f['orig']}|{f['year']}", {'kind': kind, 'id': c['id'], 'imdb': (r.get('external_ids') or {}).get('imdb_id'),
                        'zh': tr.get('zh-CN') or '', 'zh_tw': tr.get('zh-TW') or tr.get('zh-HK') or '', 'en': tr.get('en-US') or '',
                        'orig': r.get('original_title') or r.get('original_name'), 'poster': r.get('poster_path'), 'year': y}
    return f"{f['orig']}|{f['year']}", None
with cf.ThreadPoolExecutor(8) as ex: res = dict(ex.map(one, todo))
json.dump(res, open('build/nodb_tmdb.json', 'w'), ensure_ascii=False, indent=1)
for k, v in res.items(): print(k, '=>', v and (v['zh'] or v['zh_tw'], v['en'], v['imdb'], v['year']))
