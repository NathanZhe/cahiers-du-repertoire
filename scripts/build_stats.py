"""Precompute statistics page data from data/lookup.json -> data/stats.json.
Labels: countries/languages/genres via data/names.json codes; directors via lookup directors index."""
import json, collections as C
L = json.load(open('data/lookup.json')); F, D = L['films'], L['directors']
F = [f for f in F if not f.get('x')]  # 只在编辑个人十佳里的片不计入统计
PER = ['Bazin/Doniol-Valcroze/Rivette', 'Comolli/Daney', 'Toubiana', 'Jousse/de Baecque/Tesson', 'Frodon', 'Delorme', 'Uzal']
top = lambda c, n: [[k, v] for k, v in c.most_common(n)]
def block(fs):
    cc, gc, lc, dc = C.Counter(), C.Counter(), C.Counter(), C.Counter()
    for f in fs:
        cc.update(f.get('c', [])[:1]); gc.update(str(g) for g in f.get('g', [])); lc.update(f.get('lg', [])[:1]); dc.update(f['d'])
    ys = [f['year'] for f in fs if f['year']]
    return {'films': len(fs), 'directors': len(dc), 'from': min(ys), 'to': max(ys),
            'top10': sum(f['t'] for f in fs), 'countries': top(cc, 10), 'genres': top(gc, 8),
            'languages': top(lc, 8), 'top_directors': top(dc, 10)}
dec = C.defaultdict(lambda: [0, 0])
for f in F:
    if f['year']: dec[f['year'] // 10 * 10][0] += 1; dec[f['year'] // 10 * 10][1] += f['t']
rt = C.Counter()
for f in F:
    if f.get('rt'): rt['short' if f['rt'] < 40 else 'medium' if f['rt'] < 90 else 'feature'] += 1
S = {
  'note': 'country/language = first listed (main production country / original language); genres can be several per film; runtime excludes TV series',
  'totals': {'films': len(F), 'directors': len(D), 'countries': len({c for f in F for c in f.get('c', [])}),
             'top10_films': sum(f['t'] for f in F), 'stars4': sum(f['s4'] for f in F), 'stars5': sum(f['s5'] for f in F),
             'from': min(f['year'] for f in F if f['year']), 'to': max(f['year'] for f in F if f['year'])},
  'all': block(F),
  'decades': [{'decade': k, 'films': v[0], 'top10': v[1]} for k, v in sorted(dec.items())],
  'periods': [dict(block([f for f in F if p in f['p']]), key=p) for p in PER],
  'runtime': {'short': rt['short'], 'medium': rt['medium'], 'feature': rt['feature']},
  'tiers': dict(C.Counter(d['tier'] for d in D)),
  'continents': top(C.Counter(d['continent'] for d in D if d.get('continent')), 10),
  'director_countries': top(C.Counter(d['country'] for d in D if d.get('country')), 20),
  'most_films': [[i, D[i]['n']] for i in sorted(range(len(D)), key=lambda i: -D[i]['n'])[:20]],
  'most_top10': [[i, D[i]['top10']] for i in sorted(range(len(D)), key=lambda i: -D[i]['top10'])[:20]],
  'most_periods': [[i, n] for i, n in sorted(((i, len({p for f in F if i in f['d'] for p in f['p']})) for i in range(len(D))), key=lambda x: -x[1])[:20]],
}
json.dump(S, open('data/stats.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(json.dumps(S['totals'], ensure_ascii=False), S['runtime'], S['tiers'])
for p in S['periods']: print(p['key'], p['films'], p['from'], p['to'], p['countries'][:3], [D[i]['name'] for i, _ in p['top_directors'][:3]])
print([D[i]['name'] for i, _ in S['most_periods'][:8]], S['most_periods'][:8])
