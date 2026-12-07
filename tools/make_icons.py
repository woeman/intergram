"""Makes Intergram's coloured app icons from the painted picture assets/icons/icon-source.jpg.

Run after replacing that picture:  python3 tools/make_icons.py
(The one-colour icon for phones that theme their icons is drawn from icon-mono.svg
by  node tools/make_icons.js.)

- icon-192, icon-512, apple-touch-icon (180): the whole picture, shrunk.
- maskable-512: the picture shrunk to 72% on its own purple, so Android can crop it
  to a circle, squircle or teardrop without cutting into the camera.
- favicon-32, favicon-64: the browser tab icon.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

DIR = Path(__file__).resolve().parent.parent / 'assets' / 'icons'
EDGE = (48, 1, 48)          # the purple at the picture's edges
GLOW = (66, 4, 58)          # the slightly brighter purple behind the camera
MASKABLE_SCALE = 0.72       # keeps the camera inside Android's 80% safe circle

src = Image.open(DIR / 'icon-source.jpg').convert('RGB')


def shrink(size):
    return src.resize((size, size), Image.LANCZOS)


def maskable(size):
    # a soft purple glow like the painting's own background
    bg = Image.new('RGB', (size, size), EDGE)
    glow = Image.new('L', (size, size), 0)
    r = size * 0.42
    ImageDraw.Draw(glow).ellipse((size / 2 - r, size / 2 - r, size / 2 + r, size / 2 + r), fill=255)
    glow = glow.filter(ImageFilter.GaussianBlur(size * 0.12))
    bg = Image.composite(Image.new('RGB', (size, size), GLOW), bg, glow)
    # the picture, shrunk, with its square edge faded out so no seam shows
    inner = round(size * MASKABLE_SCALE)
    art = src.resize((inner, inner), Image.LANCZOS)
    fade = Image.new('L', (inner, inner), 0)
    m = inner * 0.06
    ImageDraw.Draw(fade).rounded_rectangle((m, m, inner - m, inner - m), radius=inner * 0.12, fill=255)
    fade = fade.filter(ImageFilter.GaussianBlur(inner * 0.03))
    off = (size - inner) // 2
    bg.paste(art, (off, off), fade)
    return bg


outputs = {
    'icon-192.png': shrink(192),
    'icon-512.png': shrink(512),
    'apple-touch-icon.png': shrink(180),
    'maskable-512.png': maskable(512),
    'favicon-32.png': shrink(32),
    'favicon-64.png': shrink(64),
}
for name, im in outputs.items():
    im.save(DIR / name, optimize=True)
    print('wrote', name)
