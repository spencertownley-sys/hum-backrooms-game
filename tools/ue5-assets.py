#!/usr/bin/env python3
"""Makes Unreal-ready copies of Level 0's models and textures. Runs on the Mac with nothing to install.

    python3 tools/ue5-assets.py ~/HumUE5/Import          (from the repo root; the folder is created)

Why copies: the game's models are packed for the web (positions stored as small integers, the
KHR_mesh_quantization extension, and a scale on the node), and its textures are .webp. Unreal's importer
wants plain glTF and does not read .webp. The copies have plain float data with the size baked in:
each model is in metres, stands on y=0 and is centred on its own footprint, exactly as the game places it.

Writes:  <out>/props/<name>.glb      every model docs/ue5/level0.json uses, plus the three pickups
         <out>/textures/<name>.png   wallpaper, carpet, ceiling, grime (colour and _n normal maps)
Only the standard library is used. Textures are converted with macOS's own `sips`; with Pillow if that is
installed instead. Nothing in the repo is changed.
"""
import json, os, struct, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FMT = {5120: 'b', 5121: 'B', 5122: 'h', 5123: 'H', 5125: 'I', 5126: 'f'}
NUM = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
DEN = {5120: 127.0, 5121: 255.0, 5122: 32767.0, 5123: 65535.0}
TEXTURES = ['wall', 'wall_n', 'carpet', 'carpet_n', 'ceiling', 'ceiling_n', 'grime']


def read_glb(path):
    d = open(path, 'rb').read()
    n = struct.unpack_from('<I', d, 12)[0]
    j = json.loads(d[20:20 + n])
    return j, d[28 + n:]


def accessor(j, bin_, k):
    """One accessor as a list of tuples of floats (integers for indices), normalised if the file says so."""
    a = j['accessors'][k]; v = j['bufferViews'][a['bufferView']]
    f = FMT[a['componentType']]; n = NUM[a['type']]; size = struct.calcsize(f) * n
    stride = v.get('byteStride') or size
    at = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    rows = [struct.unpack_from('<' + f * n, bin_, at + i * stride) for i in range(a['count'])]
    if a.get('normalized'):
        den = DEN[a['componentType']]
        rows = [tuple(max(c / den, -1.0) for c in r) for r in rows]
    return rows


def convert(src, dst):
    j, bin_ = read_glb(src)
    node = [n for n in j['nodes'] if 'mesh' in n][0]
    if 'rotation' in node or 'matrix' in node or len(j['meshes'][node['mesh']]['primitives']) != 1:
        raise SystemExit(src + ': not a plain one-piece prop; this tool does not handle it')
    s = node.get('scale', [1, 1, 1]); t = node.get('translation', [0, 0, 0])
    p = j['meshes'][node['mesh']]['primitives'][0]
    pos = [tuple(c * s[k] + t[k] for k, c in enumerate(r)) for r in accessor(j, bin_, p['attributes']['POSITION'])]
    nor = []
    for r in accessor(j, bin_, p['attributes']['NORMAL']):
        r = tuple(c / s[k] for k, c in enumerate(r)); l = (r[0] ** 2 + r[1] ** 2 + r[2] ** 2) ** 0.5 or 1.0
        nor.append((r[0] / l, r[1] / l, r[2] / l))
    uv = accessor(j, bin_, p['attributes']['TEXCOORD_0'])
    idx = [r[0] for r in accessor(j, bin_, p['indices'])]
    iv = j['bufferViews'][j['images'][0]['bufferView']]
    image = bin_[iv.get('byteOffset', 0):iv.get('byteOffset', 0) + iv['byteLength']]

    chunks, views = [], []
    def view(data, target=None):
        at = sum(len(c) for c in chunks); pad = (-len(data)) % 4
        chunks.append(data + b'\0' * pad)
        v = {'buffer': 0, 'byteOffset': at, 'byteLength': len(data)}
        if target: v['target'] = target
        views.append(v); return len(views) - 1
    big = len(pos) > 65535
    vi = view(struct.pack('<%d%s' % (len(idx), 'I' if big else 'H'), *idx), 34963)
    vp = view(b''.join(struct.pack('<3f', *r) for r in pos), 34962)
    vn = view(b''.join(struct.pack('<3f', *r) for r in nor), 34962)
    vu = view(b''.join(struct.pack('<2f', *r) for r in uv), 34962)
    vm = view(image)
    lo = [min(r[k] for r in pos) for k in range(3)]; hi = [max(r[k] for r in pos) for k in range(3)]
    name = os.path.splitext(os.path.basename(src))[0]
    mat = dict(j['materials'][0]); mat['name'] = 'M_' + name
    out = {'asset': {'version': '2.0', 'generator': 'hum tools/ue5-assets.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}],
           'nodes': [{'name': name, 'mesh': 0}],
           'meshes': [{'name': name, 'primitives': [{'attributes': {'POSITION': 1, 'NORMAL': 2, 'TEXCOORD_0': 3}, 'indices': 0, 'material': 0, 'mode': 4}]}],
           'materials': [mat], 'textures': [{'source': 0, 'sampler': 0}], 'samplers': j.get('samplers', [{}])[:1],
           'images': [{'bufferView': vm, 'mimeType': j['images'][0].get('mimeType', 'image/jpeg'), 'name': 'T_' + name}],
           'accessors': [{'bufferView': vi, 'componentType': 5125 if big else 5123, 'count': len(idx), 'type': 'SCALAR'},
                         {'bufferView': vp, 'componentType': 5126, 'count': len(pos), 'type': 'VEC3', 'min': lo, 'max': hi},
                         {'bufferView': vn, 'componentType': 5126, 'count': len(nor), 'type': 'VEC3'},
                         {'bufferView': vu, 'componentType': 5126, 'count': len(uv), 'type': 'VEC2'}],
           'bufferViews': views, 'buffers': [{'byteLength': sum(len(c) for c in chunks)}]}
    js = json.dumps(out, separators=(',', ':')).encode(); js += b' ' * ((-len(js)) % 4)
    body = b''.join(chunks)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(body)))
        f.write(struct.pack('<I4s', len(js), b'JSON') + js)
        f.write(struct.pack('<I4s', len(body), b'BIN\0') + body)
    return [hi[k] - lo[k] for k in range(3)], lo[1], len(idx) // 3


def to_png(src, dst):
    try:
        from PIL import Image
        Image.open(src).save(dst); return 'Pillow'
    except ImportError:
        pass
    try:
        subprocess.run(['sips', '-s', 'format', 'png', src, '--out', dst], check=True, capture_output=True)
        return 'sips'
    except (OSError, subprocess.CalledProcessError) as e:
        raise SystemExit('Could not convert %s to PNG: need macOS sips or `python3 -m pip install pillow` (%s)' % (src, e))


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    out = os.path.abspath(os.path.expanduser(sys.argv[1]))
    if out.startswith(ROOT + os.sep) or out == ROOT:
        raise SystemExit('Choose a folder outside the game repo: these copies must not be committed to it.')
    level = json.load(open(os.path.join(ROOT, 'docs', 'ue5', 'level0.json')))
    names = sorted(set(p['mesh'] for p in level['props']) | {'cell', 'bottle', 'fuse'})
    os.makedirs(os.path.join(out, 'props'), exist_ok=True); os.makedirs(os.path.join(out, 'textures'), exist_ok=True)
    bad = 0
    for n in names:
        size, floor, tris = convert(os.path.join(ROOT, 'assets', 'props', n + '.glb'), os.path.join(out, 'props', n + '.glb'))
        want = level['mesh_sizes'].get(n)  # Unreal [X,Y,Z] cm = game [x,z,y] * 100
        got = [round(size[0] * 100, 1), round(size[2] * 100, 1), round(size[1] * 100, 1)]
        ok = abs(floor) < 0.005 and (want is None or all(abs(a - b) < 0.6 for a, b in zip(got, want)))
        bad += not ok
        print('%-11s %6d triangles  %s cm  %s' % (n, tris, got, 'ok' if ok else 'DOES NOT MATCH level0.json ' + str(want)))
    how = [to_png(os.path.join(ROOT, 'assets', 'textures', t + '.webp'), os.path.join(out, 'textures', t + '.png')) for t in TEXTURES][0]
    print('%d models and %d textures (via %s) written to %s' % (len(names), len(TEXTURES), how, out))
    if bad:
        raise SystemExit('%d models did not match their expected size' % bad)


if __name__ == '__main__':
    main()
