"""Fetch Wikidata P18 (image) for every director QID in data/lookup.json -> build/images.json {qid: commons filename}"""
import json, sys, os, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wikidata_util import sparql, v, qid
d = json.load(open(sys.argv[1]))
qs = sorted({x['q'] for x in d['directors'] if x['q']})
out = {}
for i in range(0, len(qs), 300):
    vals = ' '.join('wd:' + q for q in qs[i:i + 300])
    for b in sparql(f'SELECT ?d (SAMPLE(?img) AS ?i) WHERE {{ VALUES ?d {{ {vals} }} ?d wdt:P18 ?img }} GROUP BY ?d'):
        out[qid(v(b, 'd'))] = urllib.parse.unquote(v(b, 'i').rsplit('/', 1)[-1])
json.dump(out, open(sys.argv[2], 'w'), ensure_ascii=False)
print(len(qs), 'qids', len(out), 'with image')
