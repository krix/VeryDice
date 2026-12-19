"""Erzeugt die App-Icons (public/icons). Aufruf: python3 scripts/make-icons.py"""
from PIL import Image, ImageDraw, ImageFilter

BG = (12, 13, 16)
FELT = (28, 70, 54)
IVORY = (241, 232, 214)
PIP = (30, 26, 22)
BRASS = (226, 183, 101)

def icon(size, maskable=False):
    S = size * 4  # supersampling
    im = Image.new('RGB', (S, S), BG)
    d = ImageDraw.Draw(im)
    pad = int(S * (0.0 if maskable else 0.06))
    d.rounded_rectangle([pad, pad, S - pad, S - pad], radius=int(S * (0 if maskable else 0.2)), fill=FELT)
    # Würfel: im sicheren Bereich (maskable: innere 60 %)
    box = 0.5 if maskable else 0.6
    w = int(S * box)
    x0 = (S - w) // 2
    y0 = (S - w) // 2
    shadow = Image.new('L', (S, S), 0)
    ImageDraw.Draw(shadow).rounded_rectangle([x0 + S // 40, y0 + S // 25, x0 + w + S // 40, y0 + w + S // 25], radius=w // 5, fill=150)
    shadow = shadow.filter(ImageFilter.GaussianBlur(S // 60))
    im.paste((0, 0, 0), mask=shadow)
    d.rounded_rectangle([x0, y0, x0 + w, y0 + w], radius=w // 5, fill=IVORY, outline=BRASS, width=max(2, S // 90))
    r = w // 11
    for fx, fy in [(0.25, 0.25), (0.75, 0.25), (0.5, 0.5), (0.25, 0.75), (0.75, 0.75)]:
        cx, cy = x0 + w * fx, y0 + w * fy
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=PIP)
    return im.resize((size, size), Image.LANCZOS)

for s in (192, 512):
    icon(s).save(f'public/icons/icon-{s}.png', optimize=False)
    icon(s, maskable=True).save(f'public/icons/maskable-{s}.png', optimize=False)
icon(180).save('public/icons/apple-touch-icon.png', optimize=False)
