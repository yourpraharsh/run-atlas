"""Writes the app icons and launch screens for every screen density into app/android from app/icons/."""
import os
from PIL import Image
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
res = os.path.join(root, "app/android/app/src/main/res")
I = lambda f: Image.open(os.path.join(root, "app/icons", f)).convert("RGBA")
BG = (5, 11, 20)
icon = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
port = {"mdpi": (320, 480), "hdpi": (480, 800), "xhdpi": (720, 1280), "xxhdpi": (960, 1600), "xxxhdpi": (1280, 1920)}
def save(im, path):
    os.makedirs(os.path.dirname(path), exist_ok=True); im.save(path, optimize=True)
def fit(src, size):
    s = min(size[0] / src.width, size[1] / src.height)
    im = src.resize((round(src.width * s), round(src.height * s)), Image.LANCZOS)
    out = Image.new("RGB", size, BG); out.paste(im, ((size[0] - im.width) // 2, (size[1] - im.height) // 2), im); return out
launcher, rnd, fg, sp, sl = I("launcher.png"), I("round.png"), I("foreground.png"), I("splash-port.png"), I("splash-land.png")
for d, n in icon.items():
    save(launcher.resize((n, n), Image.LANCZOS), f"{res}/mipmap-{d}/ic_launcher.png")
    save(rnd.resize((n, n), Image.LANCZOS), f"{res}/mipmap-{d}/ic_launcher_round.png")
    f = round(n * 2.25); save(fg.resize((f, f), Image.LANCZOS), f"{res}/mipmap-{d}/ic_launcher_foreground.png")
    w, h = port[d]
    save(fit(sp, (w, h)), f"{res}/drawable-port-{d}/splash.png")
    save(fit(sl, (h, w)), f"{res}/drawable-land-{d}/splash.png")
save(fit(sl, (480, 320)), f"{res}/drawable/splash.png")
print("icons and launch screens written")
