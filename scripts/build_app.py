"""Builds the phone app's web files (app/www) from src/ and the map data: same page as the website,
plus the phone bridge (src/native.js, bundled) and the map libraries inlined so nothing loads from a CDN.
Usage: python3 scripts/build_app.py <data_dir>   (run after: npm i esbuild, d3, topojson and the app plugins)"""
import json, os, shutil, subprocess, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = lambda *p: os.path.join(root, *p)
data_dir = sys.argv[1]
S = lambda f: open(P("src", f), encoding="utf-8").read()
def data(f, minify=False):
    t = open(os.path.join(data_dir, f), encoding="utf-8").read()
    if minify: t = json.dumps(json.loads(t), separators=(",", ":"))
    return t.replace("<", "\\u003c")
subprocess.run([P("node_modules/.bin/esbuild"), P("src/native.js"), "--bundle", "--minify", "--format=iife", "--target=es2020",
                "--outfile=" + P("native.bundle.js")], check=True)
bundle = "<script>" + open(P("native.bundle.js"), encoding="utf-8").read().replace("</script", "<\\/script") + "</script>"
page = S("index.html")
page = page.replace("/*__TRACKER_CSS__*/", S("tracker.css")).replace("/*__TRACKER_JS__*/", S("tracker.js")) \
           .replace("/*__PROMPTS__*/", S("prompts.mjs").replace("export const", "const").replace("export function", "function")) \
           .replace("/*__ACCOUNT_JS__*/", S("account.js"))
for key, f, mini in [("WORLD110", "world110.json", True), ("WORLD50", "world50.json", True), ("LAND10", "land10.json", True),
                     ("BLR", "blr.json", False), ("INDIA", "india.json", False), ("CITIES", "cities.json", False)]:
    page = page.replace(f"/*__{key}__*/", data(f, mini))
page = page.replace("<!--__NATIVE__-->", bundle)
assert "/*__" not in page
libs = "<script>" + open(P("node_modules/d3/dist/d3.min.js"), encoding="utf-8").read() + "</script>\n<script>" + \
       open(P("node_modules/topojson/dist/topojson.min.js"), encoding="utf-8").read() + "</script>"
a = page.index('<script src="https://cdnjs.cloudflare.com/ajax/libs/d3/')
b = page.index("</script>", page.index('topojson.min.js"></script>') - 5) + len("</script>")
page = page[:a] + libs + page[b:]
page = page.replace('<link href="https://fonts.googleapis.com', '<link data-optional href="https://fonts.googleapis.com')
www = P("app/www"); shutil.rmtree(www, ignore_errors=True); os.makedirs(www)
open(os.path.join(www, "index.html"), "w", encoding="utf-8").write(page)
shutil.copy(P("src/config.json"), os.path.join(www, "config.json"))
print("app page", os.path.getsize(os.path.join(www, "index.html")), "bytes")
