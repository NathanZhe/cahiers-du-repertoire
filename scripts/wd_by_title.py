"""Third pass: for directors still without a QID, find their films on Wikidata by original title + year, take the film's directors."""
import json, sys, os, time, re, urllib.request, urllib.parse, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
UA = 'cahiers-director-tool/0.1 (personal research)'
def api(**p):
    p.update(format='json')
    for i in range(4):
        try:
            req = urllib.request.Request('https://www.wikidata.org/w/api.php?' + urllib.parse.urlencode(p), headers={'User-Agent': UA})
            return json.load(urllib.request.urlopen(req, timeout=60))
        except Exception as e:
            print('retry', e, file=sys.stderr); time.sleep(3 * (i + 1))
    return {}
raw = json.load(open(sys.argv[1])); dm = json.load(open(sys.argv[2])); bn = json.load(open(sys.argv[3]))['unique']
known = {**dm, **bn}; used = set(known.values())
todo = {d['name'] for d in raw['directors'] if d['name'] not in known}
films = [f for f in raw['films'] if any(x in todo for x in f['dirs']) and f['orig'] and f['year']]
print('films to look up', len(films), file=sys.stderr)
cache_p = 'build/title_cache.json'
cache = json.load(open(cache_p)) if os.path.exists(cache_p) else {}
def year_of(e):
    for c in e.get('claims', {}).get('P577', []):
        t = c['mainsnak'].get('datavalue', {}).get('value', {}).get('time')
        if t: return int(t[1:5])
def ids(e, p): return [c['mainsnak']['datavalue']['value']['id'] for c in e.get('claims', {}).get(p, []) if 'datavalue' in c['mainsnak']]
for n, f in enumerate(films):
    key = f"{f['orig']}|{f['year']}"
    if key in cache: continue
    s = api(action='wbsearchentities', search=f['orig'][:200], language='en', strictlanguage='false', type='item', limit='10')
    cand = [x['id'] for x in s.get('search', [])]
    hit = None
    if cand:
        ents = api(action='wbgetentities', ids='|'.join(cand), props='claims').get('entities', {})
        for q in cand:
            e = ents.get(q, {})
            if ids(e, 'P57') and year_of(e) and abs(year_of(e) - f['year']) <= 1: hit = {'q': q, 'd': ids(e, 'P57')}; break
    cache[key] = hit
    if n % 25 == 0:
        json.dump(cache, open(cache_p, 'w'), ensure_ascii=False); print(n, file=sys.stderr)
    time.sleep(0.3)
json.dump(cache, open(cache_p, 'w'), ensure_ascii=False)
votes = collections.defaultdict(collections.Counter)
for f in films:
    h = cache.get(f"{f['orig']}|{f['year']}")
    if not h: continue
    ours = [x for x in f['dirs'] if x in todo]; theirs = [q for q in h['d'] if q not in used]
    if len(f['dirs']) == len(h['d']) == 1 and ours and theirs: votes[ours[0]][theirs[0]] += 1
    elif len(ours) == 1 and len(theirs) == 1: votes[ours[0]][theirs[0]] += 1
res = {}
for o, c in votes.items():
    (q, s), *rest = c.most_common()
    if not rest or rest[0][1] < s: res[o] = q
json.dump(res, open(sys.argv[4], 'w'), ensure_ascii=False)
print('todo', len(todo), 'new matches', len(res))
