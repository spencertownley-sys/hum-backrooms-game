# Makes the sheet-covered things of Level 1 by dropping simulated cloth over plain shapes (Blender's bpy from pip, numpy, pillow; no source models).
# usage: python tools/make-covers.py <sedan|van|tall|fallen> <out.glb> [triangles]
#   sedan, van: parked cars under dust sheets.  tall: something standing under one.  fallen: the same sheet with nothing in it.
# Output matches tools/bake-props.mjs: base at y=0, centred, front facing +z, metres, one JPEG texture.
import bpy, bmesh, io, json, math, struct, sys, numpy as np
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
from PIL import Image
args = [a for a in sys.argv[1:] if not a.startswith('-')][-3:]
NAME, OUT = args[0], args[1]; TRIS = int(args[2]) if len(args) > 2 else {'sedan': 3000, 'van': 2600, 'tall': 2600, 'fallen': 1800}[NAME]
rng = np.random.default_rng({'sedan': 3, 'van': 5, 'tall': 8, 'fallen': 13}[NAME])
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene


def mesh(name, v, f):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in v], [], f); me.update(); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o


def loft(rings):  # closed body through a list of rings with the same number of points
    n = len(rings[0]); v = [p for r in rings for p in r]; f = []
    for a in range(len(rings) - 1):
        for k in range(n): f.append((a * n + k, a * n + (k + 1) % n, (a + 1) * n + (k + 1) % n, (a + 1) * n + k))
    f += [tuple(range(n))[::-1], tuple(range((len(rings) - 1) * n, len(rings) * n))]; return v, f


def ball(name, c, r, s=(1, 1, 1), rot=0):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, location=c, radius=r); o = bpy.context.object; o.scale = s; o.rotation_euler = (0, rot, 0); o.name = name; return o


def limb(a, b, r):
    a, b = V(a), V(b); bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=r, depth=(b - a).length, location=(a + b) / 2); o = bpy.context.object
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (b - a).to_track_quat('Z', 'Y'); return o


solids = []; tyres = []
if NAME in ('sedan', 'van'):  # stations along the car, front at -y: y, sill width, body height, roof height, roof width
    st = {'sedan': [(-2.25, .70, .52, .56, .60), (-2.1, .82, .68, .72, .70), (-1.2, .87, .84, .88, .74), (-.75, .88, .90, 1.02, .70), (-.15, .88, .92, 1.38, .60), (.75, .88, .93, 1.40, .60), (1.35, .87, .93, 1.12, .66), (1.6, .86, .93, .97, .72), (2.1, .82, .86, .90, .70), (2.25, .74, .62, .66, .62)],
          'van': [(-2.35, .74, .60, .66, .64), (-2.2, .88, .92, .98, .78), (-1.65, .93, 1.05, 1.18, .80), (-1.15, .94, 1.10, 1.88, .78), (-.6, .94, 1.12, 2.02, .80), (2.1, .94, 1.12, 2.02, .82), (2.3, .92, 1.10, 1.92, .80)]}[NAME]
    v, f = loft([[(-w, y, .22), (-w - .02, y, b * .6), (-w, y, b), (-c, y, r), (c, y, r), (w, y, b), (w + .02, y, b * .6), (w, y, .22)] for y, w, b, r, c in st]); solids.append(mesh('body', v, f))
    for s in (-1, 1): solids.append(ball('mirror', (s * 1.02, -.78 if NAME == 'sedan' else -1.25, 1.0 if NAME == 'sedan' else 1.25), .11))
    L, W, CUT = (6.1, 3.75, 1.0) if NAME == 'sedan' else (7.7, 5.1, 1.7)
    tyres = [(s * .80, y) for s in (-1, 1) for y in ((-1.42, 1.38) if NAME == 'sedan' else (-1.55, 1.5))]; res = .055; top = 2.4
elif NAME == 'tall':  # shoulders too narrow, head too long and to one side, one arm half raised
    solids = [ball('head', (.05, -.10, 2.12), .115, (1, 1.1, 1.75), .22), ball('chest', (0, 0, 1.55), .20, (1.05, .8, 1.7)), limb((0, 0, 0), (0, 0, 1.5), .13), limb((.17, 0, 1.78), (.30, -.30, 1.42), .05), limb((.30, -.30, 1.42), (.24, -.70, 1.62), .042), ball('hand', (.24, -.72, 1.63), .06),
              limb((-.17, 0, 1.78), (-.24, .02, 1.05), .05)]
    L, W, CUT = 4.3, 4.3, 1.9; res = .042; top = 2.75
else:
    solids = [ball('b%d' % k, (rng.uniform(-.55, .55), rng.uniform(-.55, .55), 0), rng.uniform(.06, .13), (1.8, 1, .6)) for k in range(5)]; L, W, CUT = 2.9, 2.9, 1.2; res = .04; top = .5
floor = mesh('floor', [(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [(0, 1, 2, 3)])
for o in solids + [floor]:
    bpy.context.view_layer.objects.active = o; m = o.modifiers.new('c', 'COLLISION'); o.collision.thickness_outer = .015; o.collision.cloth_friction = 12
nx, ny = int(W / res), int(L / res); gx, gy = np.meshgrid(np.linspace(-W / 2, W / 2, nx + 1), np.linspace(-L / 2, L / 2, ny + 1))
wob = .03 * np.sin(gx * 3.1 + gy * 2.3) + .02 * np.sin(gx * 7 - gy * 5) + (.35 * np.sin(gx * 2.2) * np.cos(gy * 2.6) + .3 if NAME == 'fallen' else 0)
squeeze = .72 if NAME == 'fallen' else 1  # laid down with slack in it, so it crumples
ang = .05 if NAME != 'fallen' else .5; px, py = (gx * math.cos(ang) - gy * math.sin(ang)) * squeeze, (gx * math.sin(ang) + gy * math.cos(ang)) * squeeze
qx, qy = np.maximum(np.abs(gx) - (W / 2 - CUT), 0), np.maximum(np.abs(gy) - (L / 2 - CUT), 0); inn = (np.hypot(qx, qy) <= CUT + 1e-6)  # rounded corners
qr = np.hypot(qx, qy); hem_v = (qx > 0) & (qy > 0) & inn & (qr > CUT - res * 1.05); f_ = np.where(hem_v, CUT / np.maximum(qr, 1e-6) - 1, 0) * squeeze; ox, oy = np.sign(gx) * qx * f_, np.sign(gy) * qy * f_  # pull the stepped edge out onto the curve
px = px + ox * math.cos(ang) - oy * math.sin(ang); py = py + ox * math.sin(ang) + oy * math.cos(ang)
cl = mesh('cloth', np.dstack([px, py, top + wob]).reshape(-1, 3).tolist(), [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx) if inn[j:j + 2, i:i + 2].all()])
if squeeze < 1: cl.shape_key_add(name='Basis')
bpy.context.view_layer.objects.active = cl; m = cl.modifiers.new('cloth', 'CLOTH'); s = m.settings
s.quality = 6; s.mass = .25; s.tension_stiffness = s.compression_stiffness = 18; s.shear_stiffness = 8; s.bending_stiffness = .35; s.tension_damping = s.compression_damping = 12; s.air_damping = 2
m.collision_settings.distance_min = .012; m.collision_settings.collision_quality = 3; m.collision_settings.use_self_collision = NAME in ('fallen', 'tall'); m.collision_settings.self_distance_min = .008
END = {'sedan': 62, 'van': 66, 'tall': 80, 'fallen': 60}[NAME]; m.point_cache.frame_end = END; sc.frame_end = END
for f in range(1, END + 1): sc.frame_set(f)
ev = cl.evaluated_get(bpy.context.evaluated_depsgraph_get()); P = np.array([v.co for v in ev.data.vertices]); P[:, 2] = np.maximum(P[:, 2], .006)
G = P.reshape(ny + 1, nx + 1, 3)
# ---- shading from the full-resolution sheet: how much sky every point sees, folds, dust on what faces up, dirt at the hem
T = [tuple(p.vertices) for p in ev.data.polygons]; tree = BVHTree.FromPolygons([tuple(p) for p in P], T)
N = np.array([v.normal for v in ev.data.vertices]).reshape(ny + 1, nx + 1, 3)
k = np.arange(20) + .5; ph = k * 2.399963; r = np.sqrt(k / 20); disk = np.stack([r * np.cos(ph), r * np.sin(ph), np.sqrt(1 - r * r)], 1)
sky = np.zeros((ny + 1, nx + 1))
for j in range(ny + 1):
    for i in range(nx + 1):
        if not inn[j, i]: sky[j, i] = 14; continue
        n = V(N[j, i]); p = V(G[j, i]) + n * .02; t = n.orthogonal().normalized(); b = n.cross(t)
        for d in disk:
            q = t * d[0] + b * d[1] + n * d[2]
            if q.z < 0: sky[j, i] += .35 * (1 if p.z / -q.z > .5 else 0); continue  # the floor gives a little back
            sky[j, i] += tree.ray_cast(p, q, 1.2)[0] is None
sky /= len(disk)
soft = lambda a: sum(np.roll(np.pad(a, 1, 'edge'), (y, x), (0, 1))[1:-1, 1:-1] * w for y, x, w in [(0, 0, .25)] + [(y, x, .125) for y, x in ((0, 1), (0, -1), (1, 0), (-1, 0))] + [(y, x, .0625) for y in (1, -1) for x in (1, -1)])
sky = soft(soft(sky))
lap = sum(np.roll(G, s, a) for s, a in ((1, 0), (-1, 0), (1, 1), (-1, 1))) / 4 - G; fold = np.clip((lap * N).sum(2) / res * 5, -1, 1); fold[[0, -1]] = 0; fold[:, [0, -1]] = 0; fold[~(soft(soft(inn.astype(float))) > .999)] = 0; fold = soft(soft(fold)) * 1.3
TX = 1024 if NAME in ('sedan', 'van') else 768; TY = TX
def up(a): return np.asarray(Image.fromarray(a.astype(np.float32)).resize((TX, TY - 32), Image.BICUBIC))
def smooth(shape, cell): return np.asarray(Image.fromarray(rng.standard_normal((max(2, shape[0] // cell), max(2, shape[1] // cell))).astype(np.float32)).resize((shape[1], shape[0]), Image.BICUBIC))
sh = (TY - 32, TX); hem = up(CUT - np.where((qx > 0) & (qy > 0), np.hypot(qx, qy), np.maximum(np.abs(gx) - (W / 2 - CUT), np.abs(gy) - (L / 2 - CUT))))
weave = rng.standard_normal(sh) * .022 + np.sin(np.arange(TX) * 2.1)[None] * .012 + np.sin(np.arange(TY - 32) * 2.1)[:, None] * .012
mott = smooth(sh, 170) * .5 + smooth(sh, 60) * .3 + smooth(sh, 18) * .2; low = np.clip(1 - up(G[..., 2]) / .55, 0, 1)
c = np.ones(sh + (3,)) * np.array([.80, .765, .655]); c *= (1 + weave + mott * .055)[..., None]
c *= (.30 + .76 * np.clip(up(sky), 0, 1))[..., None] * (1 - .26 * np.clip(up(fold), -.6, 1))[..., None]
c = c + (np.array([.70, .67, .58]) - c) * (np.clip(up(N[..., 2]) - .6, 0, .4) * 1.1)[..., None]  # dust
stain = np.clip(smooth(sh, 120) * .8 + smooth(sh, 34) * .4 - .95, 0, 1); c *= 1 - stain[..., None] * np.array([.28, .38, .52])
c *= 1 - (low * (.30 + .22 * np.clip(mott + .5, 0, 1)))[..., None] * np.array([.8, .95, 1.15]); c *= np.where((hem > .035) & (hem < .05), .82, 1)[..., None]
img = np.ones((TY, TX, 3)) * np.array([.10, .10, .095]); img[:TY - 32] = np.clip(c, 0, 1); buf = io.BytesIO(); Image.fromarray((img * 255).astype(np.uint8)).save(buf, 'JPEG', quality=80, optimize=True)
# ---- thin the sheet, keep the hem, add tyres
me = bpy.data.meshes.new('low'); me.from_pydata([tuple(p) for p in P], [], T); uv = me.uv_layers.new(name='uv'); U = np.stack([(gx + W / 2) / W, (gy + L / 2) / L * (TY - 32) / TY], 2).reshape(-1, 2)
for l in me.loops: uv.data[l.index].uv = U[l.vertex_index]
lo = bpy.data.objects.new('low', me); sc.collection.objects.link(lo); d = lo.modifiers.new('d', 'DECIMATE'); d.ratio = (TRIS - 48 * len(tyres)) / (2 * len(T)); d.use_collapse_triangulate = True
e2 = lo.evaluated_get(bpy.context.evaluated_depsgraph_get()).data; e2.calc_loop_triangles(); lu = e2.uv_layers[0].data; pos, nor, tex, idx, seen = [], [], [], [], {}
for t in e2.loop_triangles:
    for li in t.loops:
        vi = e2.loops[li].vertex_index; q = tuple(round(x, 5) for x in lu[li].uv); key = (vi, q)
        if key not in seen:
            seen[key] = len(pos); p = e2.vertices[vi].co; i = int(round(q[0] * nx)); j = int(round(q[1] * TY / (TY - 32) * ny)); n = N[min(ny, max(0, j)), min(nx, max(0, i))]; pos.append((p.x, p.z, -p.y)); nor.append((n[0], n[2], -n[1])); tex.append(q)
        idx.append(seen[key])
for x, y in tyres:
    K = 12
    for side in (-1, 1):
        b0 = len(pos)
        for a in range(K):
            A = a / K * 2 * math.pi; pos.append((x + side * .1, .31 + .31 * math.cos(A), -y + .31 * math.sin(A))); nor.append((side * .5, math.cos(A) * .85, math.sin(A) * .85)); tex.append((.5, .995))
        for a in range(1, K - 1): idx += [b0, b0 + a, b0 + a + 1] if side > 0 else [b0, b0 + a + 1, b0 + a]
    b0 = len(pos) - 2 * K
    for a in range(K): n = (a + 1) % K; idx += [b0 + a, b0 + n, b0 + K + n, b0 + a, b0 + K + n, b0 + K + a]
pos = np.array(pos, np.float32); nor = np.array(nor, np.float32); tex = np.array(tex, np.float32); idx = np.array(idx, np.uint16); off = (pos.max(0) + pos.min(0)) / 2; off[1] = pos[:, 1].min(); pos -= off
parts = [pos.tobytes(), nor.tobytes(), tex.tobytes(), idx.tobytes(), buf.getvalue()]; views, blob = [], b''
for p in parts: views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(p)}); blob += p + b'\0' * (-len(p) % 4)
g = {'asset': {'version': '2.0', 'generator': 'make-covers.py'}, 'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0}], 'meshes': [{'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1, 'TEXCOORD_0': 2}, 'indices': 3, 'material': 0}]}],
     'materials': [{'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0}, 'doubleSided': True}], 'textures': [{'source': 0}], 'images': [{'bufferView': 4, 'mimeType': 'image/jpeg'}], 'buffers': [{'byteLength': len(blob)}], 'bufferViews': views,
     'accessors': [{'bufferView': 0, 'componentType': 5126, 'count': len(pos), 'type': 'VEC3', 'min': pos.min(0).tolist(), 'max': pos.max(0).tolist()}, {'bufferView': 1, 'componentType': 5126, 'count': len(pos), 'type': 'VEC3'}, {'bufferView': 2, 'componentType': 5126, 'count': len(pos), 'type': 'VEC2'}, {'bufferView': 3, 'componentType': 5123, 'count': len(idx), 'type': 'SCALAR'}]}
js = json.dumps(g, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(OUT, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
print(NAME, 'tris', len(idx) // 3, 'verts', len(pos), 'size', np.round(pos.max(0) - pos.min(0), 2), 'KB', (len(blob) + len(js)) // 1024)
