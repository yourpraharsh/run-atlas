# India highways, rivers and lakes from Natural Earth (public domain). Usage: india.py <ne_geojson_dir> <out.json>
import json, sys
from shapely.geometry import shape
from shapely.prepared import prep
src, out_path = sys.argv[1], sys.argv[2]
c = json.load(open(f"{src}/ne_10m_admin_0_countries_ind.geojson"))
india = shape([f for f in c["features"] if f["properties"].get("ADMIN") == "India"][0]["geometry"])
P = prep(india.buffer(0.05))
def lines(g):
    g = shape(g); return [list(g.coords)] if g.geom_type == "LineString" else [list(l.coords) for l in g.geoms]
def enc(coords):
    out = []; lx = ly = None
    for x, y in coords:
        qx, qy = round(x * 1000), round(y * 1000)
        if lx is None: out += [qx, qy]
        elif (qx, qy) != (lx, ly): out += [qx - lx, qy - ly]
        else: continue
        lx, ly = qx, qy
    return out
roads = []
for f in json.load(open(f"{src}/ne_10m_roads.geojson"))["features"]:
    if not P.intersects(shape(f["geometry"])): continue
    t = 0 if f["properties"]["type"] == "Major Highway" or f["properties"].get("expressway") == 1 else 1
    for l in lines(f["geometry"]):
        e = enc(l)
        if len(e) >= 4: roads.append([t] + e)
rivers = []
for f in json.load(open(f"{src}/ne_10m_rivers_lake_centerlines.geojson"))["features"]:
    if not f["geometry"] or not P.intersects(shape(f["geometry"])): continue
    for l in lines(f["geometry"]):
        e = enc(l)
        if len(e) >= 4: rivers.append(e)
lakes = []
for f in json.load(open(f"{src}/ne_10m_lakes.geojson"))["features"]:
    if not f["geometry"] or not P.intersects(shape(f["geometry"])): continue
    g = shape(f["geometry"]); polys = [g] if g.geom_type == "Polygon" else list(g.geoms)
    for p in polys:
        e = enc(list(p.exterior.coords))
        if len(e) >= 8: lakes.append(e)
open(out_path, "w").write(json.dumps({"roads": roads, "rivers": rivers, "lakes": lakes}, separators=(",", ":")))
