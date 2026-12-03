# Turns mapshaper 0.6.102's land-10m simplify output into the exact topology the app ships:
# joins two split arcs and drops 12 degenerate slivers.
import json, sys
src, out = sys.argv[1], sys.argv[2]
d = json.load(open(src))
arcs = d["arcs"]
JOIN = {4: 5, 1913: 1914}
DROP = {5, 1914, 548, 549, 550, 551, 725, 726, 990, 991, 1455, 1456, 1517, 1616}
new, remap = [], {}
for i, arc in enumerate(arcs):
    if i in DROP: continue
    remap[i] = len(new)
    new.append(arc + arcs[JOIN[i]][1:] if i in JOIN else arc)
def ref(r):
    i = r if r >= 0 else ~r
    if i in remap: return remap[i] if r >= 0 else ~remap[i]
    return None
geoms = d["objects"]["land"]["geometries"]
for g in geoms:
    polys = []
    for poly in g["arcs"]:
        rings = []
        for ring in poly:
            rr = [ref(r) for r in ring]
            rr = [r for r in rr if r is not None]
            if rr: rings.append(rr)
        if rings: polys.append(rings)
    g["arcs"] = polys
d["arcs"] = new
open(out, "w").write(json.dumps(d, separators=(",", ":")))
