"""Look up films on Wikidata by Douban ID; then fetch director labels. Writes build/wd.json"""
import json, sys, time, urllib.request, urllib.parse
UA = 'cahiers-director-tool/0.1 (personal research)'
def sparql(q):
    for i in range(5):
        try:
            req = urllib.request.Request('https://query.wikidata.org/sparql', data=urllib.parse.urlencode({'query': q}).encode(),
                headers={'Accept': 'application/sparql-results+json', 'User-Agent': UA})
            return json.load(urllib.request.urlopen(req, timeout=120))['results']['bindings']
        except Exception as e:
            print('retry', e, file=sys.stderr); time.sleep(5 * (i + 1))
    raise SystemExit('sparql failed')
v = lambda b, k: b[k]['value'] if k in b else None
qid = lambda u: u.rsplit('/', 1)[-1] if u else None
raw = json.load(open(sys.argv[1]))
ids = sorted({f['db'] for f in raw['films'] if f['db']})
films = {}
for i in range(0, len(ids), 300):
    vals = ' '.join(f'"{x}"' for x in ids[i:i+300])
    for b in sparql(f'SELECT ?f ?db ?lb ?d ?en WHERE {{ VALUES ?db {{{vals}}} ?f wdt:P4529 ?db . OPTIONAL{{?f wdt:P6127 ?lb}} OPTIONAL{{?f wdt:P57 ?d}} OPTIONAL{{?f rdfs:label ?en FILTER(lang(?en)="en")}} }}'):
        e = films.setdefault(v(b, 'db'), {'q': qid(v(b, 'f')), 'lb': None, 'd': [], 'en': None})
        if v(b, 'lb'): e['lb'] = v(b, 'lb')
        if v(b, 'en'): e['en'] = v(b, 'en')
        d = qid(v(b, 'd'))
        if d and d not in e['d']: e['d'].append(d)
    print(i, len(films), file=sys.stderr); time.sleep(1)
dq = sorted({d for e in films.values() for d in e['d']})
people = {}
for i in range(0, len(dq), 300):
    vals = ' '.join(f'wd:{x}' for x in dq[i:i+300])
    for b in sparql(f'''SELECT ?d ?l ?lang ?kind WHERE {{ VALUES ?d {{{vals}}}
      {{ ?d rdfs:label ?l BIND("label" AS ?kind) }} UNION {{ ?d skos:altLabel ?l BIND("alias" AS ?kind) }} UNION {{ ?d wdt:P1559 ?l BIND("native" AS ?kind) }}
      BIND(lang(?l) AS ?lang)
      FILTER(?kind = "native" || ?lang IN ("en","fr","de","es","it","pt","zh","zh-hans","zh-cn","zh-hant","zh-tw","zh-hk","ja","ko","ru")) }}'''):
        p = people.setdefault(qid(v(b, 'd')), {'labels': {}, 'alias': [], 'native': []})
        k, l, lang = v(b, 'kind'), v(b, 'l'), v(b, 'lang')
        if k == 'label': p['labels'][lang] = l
        elif k == 'alias' and l not in p['alias']: p['alias'].append(l)
        elif k == 'native' and l not in p['native']: p['native'].append(l)
    print('people', i, len(people), file=sys.stderr); time.sleep(1)
json.dump({'films': films, 'people': people}, open(sys.argv[2], 'w'), ensure_ascii=False)
print(len(films), 'films matched of', len(ids), ';', len(people), 'people')
