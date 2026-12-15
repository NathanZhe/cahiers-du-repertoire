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
