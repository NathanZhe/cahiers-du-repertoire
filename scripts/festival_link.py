"""Link festival films to library entries: same director index AND (same TMDB id OR same normalized title).
Writes k (library key, same as app.js keyFor) and zh (library Chinese title) into data/festivals/<id>.json.
Usage: python3 scripts/festival_link.py <id> [<id>...]   (re-run after build_data.py or re-import)"""
import json, sys, re, unicodedata
L = json.load(open('data/lookup.json')); V = json.load(open('build/tmdb_verified.json'))
def norm(s): return re.sub(r'[^a-z0-9一-鿿]', '', unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower() if s and s.isascii() else unicodedata.normalize('NFKC', s or '').lower())
def key(f): return 'db:' + f['db'] if f.get('db') else 'lb:' + f['lb'] if f.get('lb') else f.get('link') or f"{f.get('orig')}|{f.get('year')}"
byd = {}
for f in L['films']:
    for d in f.get('d') or []: byd.setdefault(d, []).append(f)
for fid in sys.argv[1:]:
    fn = f'data/festivals/{fid}.json'; F = json.load(open(fn)); n = 0
    for x in F['films']:
        x.pop('k', None); x.pop('zh', None)
        cands = {id(f): f for d in x.get('d') or [] for f in byd.get(d, [])}.values()
        hit = None
        for f in cands:
            tm = V.get(f.get('db') or '', [None, None])[1]
            if x.get('tmdb') and tm == x['tmdb']: hit = f; break
            if {norm(x['title']), norm(x.get('orig'))} - {''} & {norm(f.get('en')), norm(f.get('orig')), norm(f.get('zh'))}: hit = f
        if hit:
            x['k'] = key(hit); n += 1
            if hit.get('zh') and hit['zh'] != x['title']: x['zh'] = hit['zh']
            print(' ', x['title'], '→', hit.get('zh'), hit.get('year'), x['k'])
    json.dump(F, open(fn, 'w'), ensure_ascii=False, indent=1)
    print(fid, n, 'linked')
