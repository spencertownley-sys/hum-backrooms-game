#!/usr/bin/env python3
"""Bakes the wallpaper, carpet and ceiling textures for Level 0, and the concrete for Level 1, into assets/textures/ (needs numpy and pillow).

usage: python3 tools/bake-surfaces.py [outdir]

Everything is computed from a height field, so the relief (normal maps) matches the colour exactly and every map tiles.
Sizes in the game (see SURF in index.html): wallpaper 1.06 m, carpet 1.6 m, ceiling 4/3 m (2 x 2 tiles) per repeat.
grime.webp is not a surface: R = soft mottling, G = water stains with a tide line, B = vertical runs. index.html lays it
over the whole level in world space, at other scales than the surfaces, so nothing visibly repeats.
"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw

OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'textures')
N = 1024
rng = np.random.default_rng(20)
yy, xx = np.mgrid[0:N, 0:N].astype(np.float32)
fx, fy = np.meshgrid(np.fft.fftfreq(N), np.fft.fftfreq(N))


def blur(a, sx, sy=None):  # wraps round, so the result still tiles
    sy = sx if sy is None else sy
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * np.pi ** 2 * ((fx * sx) ** 2 + (fy * sy) ** 2))).real


def noise(sx, sy=None):  # smooth tiling noise, mean 0, deviation 1
    a = blur(rng.standard_normal((N, N)), sx, sy); a -= a.mean(); return a / a.std()


def fbm(s, octaves=5):
    a = sum(noise(s / 2 ** o) * .55 ** o for o in range(octaves)); return a / a.std()


def step(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1); return t * t * (3 - 2 * t)


def rgb(h):
    return np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], np.float32) / 255


def mix(a, b, t):
    return a + (b - a) * t[..., None]


def normal(h, strength):  # height in pixels -> tangent space normal, green up
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * .5 * strength; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * .5 * strength
    n = np.dstack([-dx, dy, np.ones_like(h)]); return n / np.linalg.norm(n, axis=2, keepdims=True) * .5 + .5


def save(name, a, q):
    p = os.path.join(OUT, name + '.webp'); Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(p, quality=q, method=6)
    print(f'{name:14s} {os.path.getsize(p) // 1024:4d} KB  mean', np.round(a.mean((0, 1)) * 255).astype(int))


def wallpaper():
    # eight stripes per drop, a small stacked arrow in every other one; two drops per repeat with a seam between them
    P = N // 16; col = (xx // P).astype(int); lx = np.abs(xx % P - P / 2 + .5); ly = yy % P
    fibre = noise(2.2, .7) * .6 + noise(.8) * .5
    wear = step(fbm(70) + noise(5) * .35, -1.5, .1)
    edge = lambda d, w: 1 - step(np.abs(d), w - .8, w + .8)
    arrow = np.maximum(edge(ly - 14 - lx * .85, 2.6), edge(ly - 26 - lx * .85, 1.7)) * (lx < 17)
    dia = 1 - step(np.abs(ly - 52) + lx * 1.15, 5.0, 6.6)
    ink = np.maximum(arrow, dia) * (col % 2 == 0)
    pin = edge(np.minimum(xx % P, P - xx % P), 1.5)
    band = (col % 2 == 1).astype(np.float32)
    seam = np.minimum(xx % 512, 512 - xx % 512)
    h = fibre * .16 + ink * .9 + pin * .45 + blur(np.maximum(0, noise(9) - 2.1), 2) * 1.6   # raised ink, trapped air
    h += noise(60, 26) * 2.2 - (1 - step(seam, 0, 2.4)) * 1.5 + np.exp(-((seam - 6) / 4) ** 2) * .5  # uneven plaster, lifting seams
    a = np.ones((N, N, 3), np.float32) * rgb('#c2b156')
    a = mix(a, rgb('#b3a044'), band * .85)
    a = mix(a, rgb('#7a6722'), ink * (.55 + .40 * wear)); a = mix(a, rgb('#94822f'), pin * (.40 + .40 * wear))
    a *= (1 + fibre * .022 + fbm(40) * .02)[..., None]
    a = mix(a, rgb('#5c4a18'), (1 - step(seam, .3, 2.2)) * .55)
    save('wall', a, 88); save('wall_n', normal(h, 1.0), 90)


def carpet():
    # commercial loop pile: every loop is a small dome with its own yarn colour, height and lean
    C = 8; M = N // C; ax = rng.uniform(-1.5, 1.5, (M, M)); ay = rng.uniform(-1.3, 1.3, (M, M))
    tall = rng.uniform(.62, 1, (M, M)); yarn = rng.random((M, M)); lean = rng.uniform(-.35, .35, (M, M))
    best = np.zeros((N, N), np.float32); who = np.zeros((N, N), np.float32); ci, cj = (xx // C).astype(int), (yy // C).astype(int)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            i, j = ci + di, cj + dj; I, J = i % M, j % M
            u = xx - (i * C + C / 2 + ax[J, I] + (j % 2) * C / 2); v = yy - (j * C + C / 2 + ay[J, I])
            u += v * lean[J, I]
            d = tall[J, I] * np.sqrt(np.clip(1 - (u / 4.3) ** 2 - (v / 5.4) ** 2, 0, 1)); m = d > best
            best = np.where(m, d, best); who = np.where(m, yarn[J, I], who)
    skip = lambda n: [rng.standard_normal((N, N)) for _ in range(n)]  # draws the first version used; kept so the approved ceiling and stains do not change
    skip(5)
    ply = np.sin((xx * .9 + yy * 1.5) * 1.35 + who * 40) * .5 + noise(.7) * .5
    # nothing larger than a few loops may stand out here, or it shows up again every 1.6 m: wear and dirt are laid on in the game instead
    h = best * 2.9 + ply * .22 * best
    a = np.where((who < .55)[..., None], rgb('#7d6c33'), np.where((who < .82)[..., None], rgb('#6b5a26'), rgb('#94834a')))
    a = a * (.36 + .80 * best ** .8 + ply * .05)[..., None]
    a *= (a.mean((0, 1)) / np.dstack([blur(a[..., c], 14) for c in range(3)])) * np.array([.93, .92, .90])  # take out what is left of the slow variation
    skip(4); rng.random((N, N))
    save('carpet', a, 80); save('carpet_n', normal(h, .85), 82)


def ceiling():
    # mineral fibre tiles in a white T-bar grid: pinholes, wormy fissures, a shadow line where the tile drops below the bar
    im = Image.new('L', (N * 2, N * 2), 0); d = ImageDraw.Draw(im)
    def wrapped(f):
        for ox in (-2 * N, 0, 2 * N):
            for oy in (-2 * N, 0, 2 * N): f(ox, oy)
    for _ in range(1500):
        x, y, t = rng.uniform(0, 2 * N), rng.uniform(0, 2 * N), rng.uniform(0, 6.28); pts = [(x, y)]
        for _ in range(int(rng.integers(4, 13))):
            t += rng.normal(0, .55); x += np.cos(t) * 6; y += np.sin(t) * 6; pts.append((x, y))
        w = int(rng.integers(3, 8)); g = int(rng.integers(130, 255))
        lo, hi = np.min(pts) - 10, np.max(pts) + 10
        if lo > 0 and hi < 2 * N: d.line(pts, g, w, joint='curve')
        else: wrapped(lambda ox, oy: d.line([(p + ox, q + oy) for p, q in pts], g, w, joint='curve'))
    for _ in range(13000):
        x, y, r = rng.uniform(4, 2 * N - 4), rng.uniform(4, 2 * N - 4), rng.uniform(1, 2.9); d.ellipse([x - r, y - r, x + r, y + r], int(rng.integers(120, 255)))
    pits = np.asarray(im.resize((N, N), Image.LANCZOS), np.float32) / 255
    gx, gy = np.minimum(xx % 512, 512 - xx % 512), np.minimum(yy % 512, 512 - yy % 512); g = np.minimum(gx, gy)
    bar = 1 - step(g, 8.6, 9.8); gap = step(g, 8.8, 9.8) * (1 - step(g, 12, 17)); tile = 1 - bar
    pits = pits * step(g, 17, 22)
    rough = noise(1.1) * .5 + noise(3) * .5
    h = tile * (rough * .22 - pits * 3.0 - 2.0 - (1 - step(g, 10, 20)) * 3.2) + noise(110) * tile * 1.5
    corner = (np.maximum(gx, gy) < 9.2).astype(np.float32)
    a = np.ones((N, N, 3), np.float32) * rgb('#cbc4a6')
    a *= (1 + rough * .018 + fbm(60) * .02)[..., None]; a = mix(a, rgb('#5a5134'), pits * .78)
    a = mix(a, rgb('#4b432a'), gap * .72)
    rust = step(fbm(30), .9, 2.2) * bar
    a = mix(a, rgb('#d6d0b8') * .97, bar); a = mix(a, rgb('#7b5a2c'), rust * .6)
    joint = ((np.abs(gx - 9) < 1) & (gy < 9)) | ((np.abs(gy - 9) < 1) & (gx < 9)); a = mix(a, rgb('#6f6748'), joint * corner * .6)
    save('ceiling', a, 84); save('ceiling_n', normal(h, .55), 86)


def grime():
    mott = step(fbm(75, 6), -2, 2.1)
    warpx, warpy = fbm(60) * 26, fbm(60) * 26; stain = np.zeros((N, N), np.float32)
    for r in (150, 118, 96, 84, 70, 60, 48, 42, 36, 30, 26, 22, 18, 15):
        cx, cy = rng.uniform(0, N, 2); k = min(1, r / 80)
        dx = (xx + warpx * k - cx + N / 2) % N - N / 2; dy = (yy + warpy * k - cy + N / 2) % N - N / 2; q = np.hypot(dx, dy * rng.uniform(.8, 1.25)) / r
        for s, w in ((1, 1), (rng.uniform(.55, .8), .7)):  # it dried more than once
            p = q / s; stain = np.maximum(stain, w * ((1 - step(p, .55, 1.0)) * .42 + np.exp(-((p - .95) / np.where(p > .95, .035, .11)) ** 2) * .66 * step(noise(26) + 1.2, 0, 1.4)))
    runs = step(noise(5, 240) * .75 + noise(16, 300) * .75 + noise(2.2, 120) * .3, .75, 2.6)
    save('grime', np.dstack([mott, np.clip(stain, 0, 1), runs]), 90)


def concrete():
    # poured and trowelled: pale cement, dark sand, air holes. Neutral grey, so floor, walls and ceiling can each tint it
    sand = noise(.8) * .5 + noise(1.8) * .5; sweep = noise(3, 40) * .5 + noise(34, 2.5) * .5
    im = Image.new('L', (N * 2, N * 2), 0); d = ImageDraw.Draw(im)
    for _ in range(3400):  # small and even: anything that stands out in the tile comes round again every few metres, so stains and cracks are laid on in the game
        x, y, r = rng.uniform(12, 2 * N - 12), rng.uniform(12, 2 * N - 12), min(4.2, rng.gamma(2.0, .7) + .7); d.ellipse([x - r, y - r * rng.uniform(.6, 1), x + r, y + r], int(rng.integers(90, 255)))
    pits = np.asarray(im.resize((N, N), Image.LANCZOS), np.float32) / 255
    h = sand * .30 + sweep * .35 - pits * 2.6
    a = np.ones((N, N, 3), np.float32) * rgb('#8f8d82')
    a *= (1 + sand * .055 + sweep * .022)[..., None]; a = mix(a, rgb('#c3c0b2'), step(noise(1.3), 1.5, 2.6) * .4); a = mix(a, rgb('#4a4840'), step(noise(1.5), 1.6, 2.7) * .5)
    a = mix(a, rgb('#3b3a34'), np.clip(pits * .7, 0, .9))
    save('concrete', a, 80); save('concrete_n', normal(h, .7), 82)


os.makedirs(OUT, exist_ok=True)
for f in (wallpaper, carpet, ceiling, grime, concrete): f()
