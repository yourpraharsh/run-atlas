"""Assembles the Run Atlas page from src/ and the map data in data/ into _site/.
Usage: python3 scripts/build_pages.py <data_dir> <out_dir>"""
import json, os, shutil, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
data_dir, out = sys.argv[1], sys.argv[2]
S = lambda f: open(os.path.join(root, "src", f), encoding="utf-8").read()
def data(f, minify=False):
    t = open(os.path.join(data_dir, f), encoding="utf-8").read()
    if minify: t = json.dumps(json.loads(t), separators=(",", ":"))
    return t.replace("<", "\\u003c")
page = S("index.html")
page = page.replace("/*__TRACKER_CSS__*/", S("tracker.css")).replace("/*__TRACKER_JS__*/", S("tracker.js")) \
           .replace("/*__PROMPTS__*/", S("prompts.mjs").replace("export const", "const").replace("export function", "function")) \
           .replace("/*__ACCOUNT_JS__*/", S("account.js"))
for key, f, mini in [("WORLD110", "world110.json", True), ("WORLD50", "world50.json", True), ("LAND10", "land10.json", True),
                     ("BLR", "blr.json", False), ("INDIA", "india.json", False), ("CITIES", "cities.json", False)]:
    page = page.replace(f"/*__{key}__*/", data(f, mini))
# Accounts and phone bridge (built by scripts/build_app.py); the page works without it, just with no sign-in
b = os.path.join(root, "native.bundle.js")
bundle = "<script>" + open(b, encoding="utf-8").read().replace("</script", "<\\/script") + "</script>" if os.path.exists(b) else ""
page = page.replace("<!--__NATIVE__-->", bundle)
assert "/*__" not in page
os.makedirs(out, exist_ok=True)
open(os.path.join(out, "index.html"), "w", encoding="utf-8").write(page)
shutil.copy(os.path.join(root, "src", "config.json"), os.path.join(out, "config.json"))
print("built", os.path.getsize(os.path.join(out, "index.html")), "bytes")
