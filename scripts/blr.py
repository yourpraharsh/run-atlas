# Bengaluru streets, parks, lakes and rail (OpenStreetMap, ODbL) re-encoded from the
# MIT-licensed github.com/nehalgajraj/bangaloreTraffic pipeline. Usage: blr.py <roads.json> <out.json>
import json, math, re, sys
d = json.load(open(sys.argv[1])); names = d["names"]
nmap, nl = {}, []
def ni(i):
    if not i: return 0
    if i not in nmap: nl.append(names[i - 1]); nmap[i] = len(nl)
    return nmap[i]
out = {"o": [12.9767, 77.5713], "r": 20.0, "q": 65535,
       "w": [[w[0]] + w[3:] for w in d["ways"]],
       "p": [[ni(p[0])] + p[1:] for p in d["parks"]],
       "a": [[ni(p[0])] + p[1:] for p in d["water"]],
       "l": [r for r in d["rails"]], "n": nl}
# One searchable point per named road (its longest stretch's middle), skipping generic names
idx = {n: i + 1 for i, n in enumerate(nl)}
generic = re.compile(r'^(\d+(st|nd|rd|th)\s+(main|cross|a main|b main|a cross|b cross|block|stage|phase)|\d+\w*\s+(main|cross)\s+road|main road|cross road|service road|road)\b', re.I)
best = {}
for w in d["ways"]:
    cls, c, nid = w[0], w[1], w[2]
    if not nid: continue
    name = names[nid - 1].strip()
    if not name or generic.match(name) or len(name) < 4: continue
    pts = []; x, y = w[3], w[4]; pts.append((x, y))
    for i in range(5, len(w) - 1, 2): x += w[i]; y += w[i + 1]; pts.append((x, y))
    L = sum(math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) for i in range(1, len(pts)))
    mid = pts[len(pts) // 2]
    if name not in best or L > best[name][0]: best[name] = (L, mid, cls)
rn = []
for name, (L, mid, cls) in best.items():
    if name not in idx: nl.append(name); idx[name] = len(nl)
    rn.append([idx[name], mid[0], mid[1], cls])
out["rn"] = rn
open(sys.argv[2], "w").write(json.dumps(out, separators=(",", ":"), ensure_ascii=False))
