#!/usr/bin/env python3
"""Turns the photo-like picture of the player's hand into the cut-out the game holds in front of the camera.
The hand is only ever seen from the player's own eye, so one picture from that eye beats a 3D model.
Needs numpy and pillow. Usage: bake-hand.py <picture on pure white> [output folder, default assets/textures]
Writes hand.webp (colour + transparency) and hand_n.webp (a normal map, so ceiling lamps still shade it).
Source picture: Higgsfield generation de916ca7."""
import os, sys
import numpy as np
from PIL import Image, ImageFilter

src = Image.open(sys.argv[1]).convert('RGB')
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '..', 'assets', 'textures')
N = src.width
c = np.asarray(src).astype(np.float32) / 255
low = c.min(-1)

def im(a): return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
def arr(i): return np.asarray(i).astype(np.float32) / 255
def blur(a, r): return arr(im(a).filter(ImageFilter.GaussianBlur(r)))

# Background is pure white. Only pixels within a few steps of it may be partly see-through, so pale highlights inside stay solid.
bg = im((low > .965).astype(np.float32)).filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(5))  # drop specks
near = arr(bg.filter(ImageFilter.MaxFilter(15))) > .5
a = np.where(near, np.clip((.965 - low) / .30, 0, 1), 1.0)
a = np.where(arr(bg) > .5, 0, a)
col = np.clip((c - (1 - a[..., None])) / np.maximum(a[..., None], .06), 0, 1)  # take the white back out of the edge
# carry solid colour outwards, so shrinking never pulls a pale rim in
solid = (a > .9).astype(np.float32)
fill, w = col * solid[..., None], solid
for r in (3, 8, 24, 80):
    b = blur(w, r); f = np.dstack([blur(fill[..., k], r) for k in range(3)]) / np.maximum(b[..., None], 1e-3)
    m = (w < .5) & (b > .02); fill[m] = f[m]; w = np.where(m, 1, w)
col = np.where(a[..., None] > .9, col, fill)
a = blur(a, 1.2)

SIZE = 1024
rgba = Image.merge('RGBA', [*Image.fromarray((np.clip(col, 0, 1) * 255).astype(np.uint8)).split(), im(a)]).resize((SIZE, SIZE), Image.LANCZOS)
rgba.save(os.path.join(out, 'hand.webp'), quality=88, method=6, exact=True)

# Relief: round the outline off like an inflated shape, then add the folds and knuckles from the picture itself.
M = 512
al = arr(im(a).resize((M, M), Image.LANCZOS)); lum = arr(Image.fromarray((np.clip(col, 0, 1) * 255).astype(np.uint8)).convert('L').resize((M, M), Image.LANCZOS))
h = sum(np.sqrt(np.clip(blur(al, r) * 2 - 1, 0, 1)) * r for r in (6, 14, 30)) * .55 + (blur(lum, 1.5) - blur(lum, 12)) * 9
gy, gx = np.gradient(h)
n = np.dstack([-gx, gy, np.ones_like(h)]); n /= np.linalg.norm(n, axis=-1, keepdims=True)
Image.fromarray(((n * .5 + .5) * 255).astype(np.uint8)).save(os.path.join(out, 'hand_n.webp'), quality=88, method=6)
for f in ('hand.webp', 'hand_n.webp'): print(f, os.path.getsize(os.path.join(out, f)) // 1024, 'KB')
