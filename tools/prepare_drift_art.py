#!/usr/bin/env python3
"""Turn the painted Drift artwork into small WebP files (and one video loop) for media/drift/.

Usage:  python3 tools/prepare_drift_art.py ~/Documents/Intergram/drift-art [media/drift]

Two kinds of picture come in:
- "glow" pictures painted on black (sky, galaxies, whale, wormhole...). Drift draws these with a
  screen blend, so black disappears. Here the black is made truly black and the edges are faded
  out, so no square edge ever shows.
- "solid" pictures painted on green (ships, rocks, the station, planets...). The green is cut
  away, green light spilling onto the edges is removed, and the picture is cropped to its shape,
  saved as WebP with a see-through background.

New pictures can also be named by kind, and are then picked up without being listed below:
  glow-<name>.png   painted on black          -> <name>.webp, screen blended
  cut-<name>.png    see-through or on green   -> <name>.webp, cut out
  tile-<name>.png   a repeating sky layer     -> <name>.webp
Anything else not listed in ART is skipped.

The source folder is never changed. Needs Pillow and numpy; the video needs ffmpeg.
"""
import os
import subprocess
import sys

import numpy as np
from PIL import Image

# source file -> (output name, kind, longest side in pixels)
ART = {
    '1.jpeg': ('sky-marble', 'glow', 1024),
    '2.jpeg': ('sky-pillars', 'glow', 1024),
    '3.jpeg': ('sky-aurora', 'glow', 1100),
    '4.jpeg': ('sky-teal', 'glow', 1024),
    '5.jpeg': ('sky-ember', 'glow', 1024),
    '6.jpeg': ('sky-stardust', 'tile', 1024),
    '7.jpeg': ('galaxy-spiral', 'glow', 512),
    '8.jpeg': ('galaxy-ring', 'glow', 512),
    '9.jpeg': ('galaxy-pair', 'glow', 512),
    '10.jpeg': ('blackhole', 'glow', 1100),
    '11.jpeg': ('wormhole', 'glow', 900),
    '12.jpeg': ('starwhale', 'glow', 1100),
    # 13.jpeg (jellyfish) left out: the owner dropped the jellyfish, 4 December 2026
    '14.jpeg': ('koi', 'glow', 900),
    '15.jpeg': ('sleeping-giant', 'glow', 900),
    '16.jpeg': ('comet', 'glow', 800),
    '17.jpeg': ('ship-ember-fighter', 'solid', 520),
    '18.jpeg': ('ship-ember-cruiser', 'solid', 760),
    '19.jpeg': ('ship-tide-fighter', 'solid', 520),
    '20.jpeg': ('ship-tide-cruiser', 'solid', 760),
    '21.jpeg': ('asteroid-1', 'solid', 256),
    '22.jpeg': ('asteroid-2', 'solid', 256),
    '23.jpeg': ('asteroid-3', 'solid', 420),
    '24.jpeg': ('station', 'solid', 760),
    '26.jpeg': ('sun-cage', 'glow', 900),
    'image27.jpeg': ('cassette', 'solid', 560),
    '28.jpeg': ('diner', 'solid', 720),
    '29.jpeg': ('planet-neon', 'solid', 720),
    '30.jpeg': ('planet-ocean', 'solid', 600),
    '31.jpeg': ('planet-desert', 'solid', 600),
}
VIDEO = {'32.mp4': 'blackhole'}


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def fit(im, side):
    w, h = im.size
    k = min(1, side / max(w, h))
    return im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS) if k < 1 else im


def glow(im, side):
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    h, w = a.shape[:2]
    # lift the black floor to true black, so the screen blend leaves no grey square
    a = np.clip((a - 7) * (255 / 248), 0, 255)
    # fade the edges to black
    y, x = np.mgrid[0:h, 0:w]
    ex = np.minimum(x, w - 1 - x) / (w * .12)
    ey = np.minimum(y, h - 1 - y) / (h * .12)
    a *= np.clip(np.minimum(ex, ey), 0, 1)[..., None] ** 1.5
    return fit(Image.fromarray(a.astype(np.uint8)), side)


def tile(im, side):
    # the star field is repeated mirror-wise, so only the black floor needs fixing
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    a = np.clip((a - 10) * (255 / 245), 0, 255)
    return fit(Image.fromarray(a.astype(np.uint8)), side)


def border_connected(mask):
    """The part of mask that touches the edge of the picture (so green inside the art is kept)."""
    seen = np.zeros_like(mask)
    seen[0, :] = mask[0, :]; seen[-1, :] = mask[-1, :]; seen[:, 0] = mask[:, 0]; seen[:, -1] = mask[:, -1]
    for _ in range(4000):
        grow = seen.copy()
        grow[1:] |= seen[:-1]; grow[:-1] |= seen[1:]; grow[:, 1:] |= seen[:, :-1]; grow[:, :-1] |= seen[:, 1:]
        grow &= mask
        if (grow == seen).all():
            break
        seen = grow
    return seen


def solid(im, side):
    if im.mode in ('RGBA', 'LA') or 'transparency' in im.info:
        rgba = im.convert('RGBA')
        if np.asarray(rgba)[..., 3].min() < 250:          # already see-through (ChatGPT can do this): just crop
            box = rgba.getchannel('A').point(lambda v: 255 if v > 10 else 0).getbbox()
            return fit(rgba.crop(box) if box else rgba, side)
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    key = g - np.maximum(r, b)                      # how much greener than it is red or blue
    edge = np.concatenate([key[:6].ravel(), key[-6:].ravel(), key[:, :6].ravel(), key[:, -6:].ravel()])
    bg = float(np.median(edge))                     # the green differs from picture to picture
    hard = smooth(bg * .32, bg * .72, key)          # 1 = background, 0 = art
    near = border_connected(key > bg * .25)
    # only cut green that is joined to the outside; a little soft edge everywhere
    cut = np.where(near, hard, 0)
    # grow the cut by a pixel so the green fringe goes
    c2 = cut.copy()
    c2[1:] = np.maximum(c2[1:], cut[:-1] * .6); c2[:-1] = np.maximum(c2[:-1], cut[1:] * .6)
    c2[:, 1:] = np.maximum(c2[:, 1:], cut[:, :-1] * .6); c2[:, :-1] = np.maximum(c2[:, :-1], cut[:, 1:] * .6)
    alpha = 1 - np.maximum(cut, c2 * (key > bg * .08))
    # despill: green light on the edges becomes neutral
    spill = np.clip(1 - alpha + smooth(bg * .05, bg * .3, key), 0, 1)
    g2 = g - np.clip(key, 0, None) * spill
    out = np.dstack([r, g2, b, alpha * 255]).clip(0, 255).astype(np.uint8)
    img = Image.fromarray(out, 'RGBA')
    box = Image.fromarray((alpha > .04).astype(np.uint8) * 255).getbbox()
    if box:
        pad = 6
        box = (max(0, box[0] - pad), max(0, box[1] - pad), min(img.width, box[2] + pad), min(img.height, box[3] + pad))
        img = img.crop(box)
    return fit(img, side)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    src = os.path.expanduser(sys.argv[1])
    dst = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', 'media', 'drift')
    os.makedirs(dst, exist_ok=True)
    jobs = dict(ART)
    sizes = {'glow': 1100, 'solid': 760, 'tile': 1024}
    for f in sorted(os.listdir(src)):
        stem, ext = os.path.splitext(f)
        pre, _, rest = stem.partition('-')
        if ext.lower() in ('.png', '.jpg', '.jpeg', '.webp') and rest and pre in ('glow', 'cut', 'tile') and f not in jobs:
            kind = {'cut': 'solid'}.get(pre, pre)
            jobs[f] = (rest, kind, sizes[kind])
    for name, (out, kind, side) in jobs.items():
        p = os.path.join(src, name)
        if not os.path.exists(p):
            print('missing', name, '->', out)
            continue
        im = Image.open(p)
        res = {'glow': glow, 'tile': tile, 'solid': solid}[kind](im, side)
        o = os.path.join(dst, out + '.webp')
        res.save(o, 'WEBP', quality=82, method=6, **({'exact': False} if kind == 'solid' else {}))
        print(f'{out:22} {res.size[0]}x{res.size[1]}  {os.path.getsize(o) // 1024} KB')
    for name, out in VIDEO.items():
        p = os.path.join(src, name)
        if not os.path.exists(p):
            continue
        o = os.path.join(dst, out + '.mp4')
        # no sound, small, and the end cross-fades into the start so the loop has no jump
        f = ('[0:v]fps=24,scale=640:360,split[a][b];[a]trim=1:10,setpts=PTS-STARTPTS[m];'
             '[b]trim=0:1,setpts=PTS-STARTPTS[h];[m][h]xfade=transition=fade:duration=1:offset=8[v]')
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', p, '-an',
                        '-filter_complex', f, '-map', '[v]', '-c:v', 'libx264', '-preset', 'slow',
                        '-crf', '27', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', o], check=True)
        print(f'{out + ".mp4":22} {os.path.getsize(o) // 1024} KB')


if __name__ == '__main__':
    main()
