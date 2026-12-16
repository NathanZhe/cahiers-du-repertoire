"""Editor picks with no Douban id: search TMDB (zh-CN) by the Chinese title / original title within the list's
year range; accept when a TMDB director matches the listed director (via our director list), or — when no
director is listed — when exactly one result has the exact title in range. Then IMDb -> Wikidata Douban id.
Output build/editor_tmdb.json {key: {...}} with status ok/ambiguous/none."""
import json, re, sys, time, unicodedata, urllib.request, urllib.parse, concurrent.futures as cf
sys.path.insert(0, 'scripts')
from wikidata_util import sparql, v
L = json.load(open('data/lookup.json')); D = L['directors']
byzh = {d['name']: d for d in D}
Q = [x for x in json.load(open('scripts/douban_queue.json')) if x['k'].startswith('E:')]
def norm(s): return re.sub(r'[\W_]', '', unicodedata.normalize('NFKD', s or '').lower())
def asc(s): return re.sub(r'[^a-z0-9]', '', unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower())
def get(u):
    for i in range(4):
        try: return json.load(urllib.request.urlopen('https://api.themoviedb.org/3' + u, timeout=30))
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(2)
        except Exception: time.sleep(2)
def one(it):
    y0, y1 = it['y']; names = set()
    for n in it['n']:
        d = byzh.get(n)
        for x in ([d.get('en'), d.get('native'), *d.get('alt', [])] if d else [n]):
            if x and asc(x): names.add(asc(x))
    tts = {norm(t) for t in it['tt'] if norm(t)}
    hits = []
    for q in it['q'][:3]:
        for kind, yk in (('movie', 'release_date'), ('tv', 'first_air_date')):
            r = get(f"/search/{kind}?query={urllib.parse.quote(q)}&language=zh-CN") or {}
            for c in r.get('results', [])[:10]:
                y = (c.get(yk) or '')[:4]
                if not y or not (y0 - 1 <= int(y) <= y1 + 1): continue
                t = {norm(c.get('title') or c.get('name')), norm(c.get('original_title') or c.get('original_name'))}
                tok = bool(t & tts)
                dok = None
                if names:
                    cr = get(f"/{kind}/{c['id']}/credits") or {}
                    ds = {asc(x['name']) for x in cr.get('crew', []) if x.get('job') in ('Director', 'Co-Director')}
                    if kind == 'tv': ds |= {asc(x['name']) for x in (get(f"/tv/{c['id']}") or {}).get('created_by', [])}
                    dok = bool(ds & names)
                if (names and dok and (tok or True)) or (not names and tok):
                    hits.append({'kind': kind, 'id': c['id'], 't': c.get('title') or c.get('name'), 'o': c.get('original_title') or c.get('original_name'), 'y': int(y), 'tok': tok, 'dok': dok})
        if hits: break
    uniq = {(h['kind'], h['id']): h for h in hits}
    hs = list(uniq.values())
    if names: hs = [h for h in hs if h['dok']]
    best = [h for h in hs if h['tok']] or hs
    st = 'ok' if len(best) == 1 and (best[0]['tok'] or names) else ('ambiguous' if best else 'none')
    if st == 'ok' and names and not best[0]['tok']: st = 'dir_only'
    return it['k'], {'status': st, 'cands': best[:4]}
with cf.ThreadPoolExecutor(8) as ex: R = dict(ex.map(one, Q))
# IMDb ids + Douban via Wikidata
ids = {}
for k, r in R.items():
    if r['status'] in ('ok', 'dir_only'):
        h = r['cands'][0]; x = get(f"/{h['kind']}/{h['id']}/external_ids") or {}
        h['imdb'] = x.get('imdb_id'); 
tts = [r['cands'][0]['imdb'] for r in R.values() if r['status'] in ('ok', 'dir_only') and r['cands'][0].get('imdb')]
db = {}
for i in range(0, len(tts), 300):
    vals = ' '.join(f'"{t}"' for t in tts[i:i+300])
    for b in sparql(f'SELECT ?imdb ?db WHERE {{ VALUES ?imdb {{ {vals} }} ?it wdt:P345 ?imdb ; wdt:P4529 ?db }}'): db.setdefault(v(b, 'imdb'), set()).add(v(b, 'db'))
for r in R.values():
    if r['status'] in ('ok', 'dir_only'):
        h = r['cands'][0]; s = db.get(h.get('imdb'), set())
        if len(s) == 1: h['db'] = next(iter(s))
json.dump(R, open('build/editor_tmdb.json', 'w'), ensure_ascii=False, indent=1)
import collections
print(collections.Counter(r['status'] for r in R.values()), 'with db', sum(1 for r in R.values() if r['cands'] and r['cands'][0].get('db') and r['status'] in ('ok','dir_only')))
