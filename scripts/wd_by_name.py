"""Second pass: unmatched directors -> Wikidata by exact label/alias match, limited to film people."""
import json, sys, re, time, collections
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wikidata_util import sparql, v, qid
from opencc import OpenCC
s2t = OpenCC('s2t').convert; s2tw = OpenCC('s2twp').convert
raw = json.load(open(sys.argv[1])); dm = json.load(open(sys.argv[2]))
todo = [d['name'] for d in raw['directors'] if d['name'] not in dm]
def lits(n):
    esc = n.replace('\\', '\\\\').replace('"', '\\"')
    if re.search(r'[一-鿿぀-ヿ가-힯]', n):
        out = set()
        for form in {n, s2t(n), s2tw(n), n.replace('·', '・')}:
            e = form.replace('"', '\\"')
            out |= {f'"{e}"@{l}' for l in ('zh', 'zh-hans', 'zh-cn', 'zh-hant', 'zh-tw', 'zh-hk', 'ja', 'ko')}
        return out
    return {f'"{esc}"@{l}' for l in ('en', 'fr', 'de', 'es', 'it', 'pt', 'mul', 'nl', 'sv', 'pl', 'cs', 'hu', 'ro', 'tr')}
OCC = 'wd:Q2526255 wd:Q3455803 wd:Q1414443 wd:Q28389 wd:Q3282637 wd:Q4220892 wd:Q22132694 wd:Q2059704 wd:Q266569 wd:Q7042855 wd:Q33999 wd:Q1028181 wd:Q483501 wd:Q1281618 wd:Q10800557 wd:Q3391743'
hits = collections.defaultdict(set)
B = 40
for i in range(0, len(todo), B):
    chunk = todo[i:i+B]; vals = ' '.join(l for n in chunk for l in lits(n))
    q = f'SELECT DISTINCT ?d ?l WHERE {{ VALUES ?l {{{vals}}} {{?d rdfs:label ?l}} UNION {{?d skos:altLabel ?l}} ?d wdt:P31 wd:Q5 ; wdt:P106 ?o . VALUES ?o {{{OCC}}} }}'
    for b in sparql(q):
        l = v(b, 'l'); hits[l].add(qid(v(b, 'd')))
    print(i, len(hits), file=sys.stderr); time.sleep(0.5)
from opencc import OpenCC as _O
t2s = _O('t2s').convert
res = {}; amb = {}
for n in todo:
    cands = set()
    for form in {n, s2t(n), s2tw(n), n.replace('·', '・')}: cands |= hits.get(form, set())
    if len(cands) == 1: res[n] = cands.pop()
    elif cands: amb[n] = sorted(cands)
json.dump({'unique': res, 'ambiguous': amb}, open(sys.argv[3], 'w'), ensure_ascii=False)
print('todo', len(todo), 'unique', len(res), 'ambiguous', len(amb))
