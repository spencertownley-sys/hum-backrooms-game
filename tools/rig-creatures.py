# Blender (bpy) script: raw Higgsfield GLB in, small rigged and animated creature GLB out.
# usage: python rig-creatures.py <raw.glb> <stoop|nofront|level> <out.glb>   (No Front also needs HEAD=<face.glb>)
import bpy, os, sys, math, numpy as np
from mathutils import Vector as V, Matrix as M, Quaternion as Q
SRC, NAME, OUT = sys.argv[-3:]
# joints as (sideways, height) read off the front reference view, both as fractions of standing height
J = {
 'stoop': dict(H=5.0, tris=11000, tex=1024, pelvis=.555, spine1=.635, chest=.73, neck=.822, neck2=.85, head=.885, crown=1,
    sh=(.077, .80), el=(.107, .626), wr=(.128, .454), fk=(.135, .40), tip=(.12, .318), hip=(.038, .525), kn=(.044, .311), an=(.051, .056), toe=(.065, .01)),
 'nofront': dict(H=2.35, tris=15000, tex=1024, pelvis=.53, spine1=.61, chest=.71, neck=.80, neck2=.83, head=.86, crown=1,
    sh=(.086, .783), el=(.151, .60), wr=(.211, .443), fk=(.225, .385), tip=(.232, .292), hip=(.041, .50), kn=(.053, .298), an=(.079, .04), toe=(.09, .01)),
 'level': dict(H=2.45, tris=11000, tex=1024, pelvis=.53, spine1=.61, chest=.71, neck=.805, neck2=.845, head=.885, crown=1,
    sh=(.085, .78), el=(.150, .60), wr=(.223, .432), fk=(.235, .375), tip=(.245, .278), hip=(.041, .50), kn=(.056, .298), an=(.066, .035), toe=(.08, .01)),
}[NAME]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
sc = bpy.context.scene
ms = [o for o in sc.objects if o.type == 'MESH']
for o in ms:
    mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
bpy.ops.object.select_all(action='DESELECT')
for o in ms: o.select_set(True)
bpy.context.view_layer.objects.active = ms[0]
if len(ms) > 1: bpy.ops.object.join()
ob = bpy.context.view_layer.objects.active; ob.name = NAME
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in list(sc.objects):
    if o is not ob: bpy.data.objects.remove(o)
me = ob.data
P = np.array([v.co for v in me.vertices]); H = J['H']
s = H / (P[:, 2].max() - P[:, 2].min())
core = P[(P[:, 2] - P[:, 2].min()) * s > H * .6]
cx = (core[:, 0].min() + core[:, 0].max()) / 2; feet = P[(P[:, 2] - P[:, 2].min()) * s < H * .3]; cy = (feet[:, 1].min() + feet[:, 1].max()) / 2
me.transform(M.Rotation(math.pi if NAME != 'stoop' else 0, 4, 'Z') @ M.Scale(s, 4) @ M.Translation(V((-cx, -cy, -P[:, 2].min()))))
P = np.array([v.co for v in me.vertices])
# loose crumbs (stray hair, specks) go
import bmesh
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=H * 1e-5)
seen, isl = set(), []
for v in bm.verts:
    if v in seen: continue
    st, g = [v], []; seen.add(v)
    while st:
        a = st.pop(); g.append(a)
        for e in a.link_edges:
            b = e.other_vert(a)
            if b not in seen: seen.add(b); st.append(b)
    isl.append(g)
isl.sort(key=len, reverse=True); print('islands', [len(i) for i in isl[:12]], len(isl))
bmesh.ops.delete(bm, geom=[v for g in isl[1:] if len(g) < 60 for v in g], context='VERTS')
if NAME == 'nofront':  # a stray strand of hair ended up between the legs
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if abs(v.co.x) < .0125 * H and .37 * H < v.co.z < .484 * H], context='VERTS')
def grime(a, k):  # pull the pale skin down so a flashlight does not bleach it white
    a = a.copy(); a[..., :3] /= 1 + k * a[..., :3].max(-1, keepdims=True); return a
bm.to_mesh(me); bm.free()
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'rig-creatures-face.py')).read()) if NAME == 'nofront' and os.environ.get('HEAD') else None
FACE = globals().get('FACE', set())
# fewer triangles, but the head and the hands keep more of theirs
vg = ob.vertex_groups.new(name='keep')
for v in me.vertices:
    z = v.co.z / H; w = 1.0
    if z > J['head'] - .03: w = 0.0 if NAME != 'nofront' else .5
    if v.index in FACE: w = 0.0
    elif abs(v.co.x) / H > J['wr'][0] - .01 and z < J['wr'][1] + .02 and z > J['tip'][1] - .04: w = .35
    vg.add([v.index], w, 'REPLACE')
me.calc_loop_triangles(); n = len(me.loop_triangles); print('raw tris', n)
d = ob.modifiers.new('d', 'DECIMATE'); d.vertex_group = 'keep'; d.vertex_group_factor = 1.0
lo, hi = 0.0, 1.0
for _ in range(9):
    d.ratio = (lo + hi) / 2; dg = bpy.context.evaluated_depsgraph_get(); t = sum(len(p.vertices) - 2 for p in ob.evaluated_get(dg).data.polygons)
    if t > J['tris']: hi = d.ratio
    else: lo = d.ratio
bpy.ops.object.modifier_apply(modifier='d'); ob.vertex_groups.clear()
me.calc_loop_triangles(); print('tris', len(me.loop_triangles), 'verts', len(me.vertices))
bpy.ops.object.shade_smooth()
P = np.array([v.co for v in me.vertices])
def depth(x, z, r=.035):
    q = P[(np.abs(P[:, 0] - x) < r * H) & (np.abs(P[:, 2] - z) < r * H * .7)]
    return float((q[:, 1].min() + q[:, 1].max()) / 2) if len(q) else 0.0
def pt(u, v): return V((u * H, depth(u * H, v * H), v * H))
ax = {k: pt(0, J[k]) for k in ('pelvis', 'spine1', 'chest', 'neck', 'neck2', 'head')}; ax['crown'] = V((0, ax['head'].y, H))
bones = [('pelvis', None, ax['pelvis'], ax['spine1']), ('spine', 'pelvis', ax['spine1'], ax['chest']), ('chest', 'spine', ax['chest'], ax['neck']),
         ('neck', 'chest', ax['neck'], ax['neck2']), ('neck2', 'neck', ax['neck2'], ax['head']), ('head', 'neck2', ax['head'], ax['crown'])]
for sd, sg in (('L', 1), ('R', -1)):
    q = {k: pt(sg * J[k][0], J[k][1]) for k in ('sh', 'el', 'wr', 'fk', 'tip', 'hip', 'kn', 'an')}
    front = P[(np.sign(P[:, 0]) == sg) & (P[:, 2] < .03 * H)]
    back = 1 if NAME != 'stoop' else -1  # which way the toes point: with the face for the Stoop, away from it for the two with their heads on backwards
    q['toe'] = V((sg * J['toe'][0] * H, front[:, 1].max() if back == 1 else front[:, 1].min(), .01 * H))
    bones += [('arm' + sd, 'chest', q['sh'], q['el']), ('fore' + sd, 'arm' + sd, q['el'], q['wr']), ('hand' + sd, 'fore' + sd, q['wr'], q['fk']), ('fing' + sd, 'hand' + sd, q['fk'], q['tip']),
              ('leg' + sd, 'pelvis', q['hip'], q['kn']), ('shin' + sd, 'leg' + sd, q['kn'], q['an']), ('foot' + sd, 'shin' + sd, q['an'], q['toe'])]
arm = bpy.data.objects.new('rig', bpy.data.armatures.new('rig')); sc.collection.objects.link(arm)
bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = arm; arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for n_, p_, a_, b_ in bones:
    e = arm.data.edit_bones.new(n_); e.head = a_; e.tail = b_; e.roll = 0
    if p_: e.parent = arm.data.edit_bones[p_]
bpy.ops.object.mode_set(mode='OBJECT')
ob.select_set(True); bpy.ops.object.parent_set(type='ARMATURE_AUTO')
bad = sum(1 for v in me.vertices if not v.groups or sum(g.weight for g in v.groups) < .01); print('unweighted', bad, 'of', len(me.vertices))
names = [b[0] for b in bones]; A = np.array([list(b[2]) for b in bones]); B = np.array([list(b[3]) for b in bones])
if bad:  # bone heat gave up on some islands: nearest bone by distance, softened
    for v in me.vertices:
        if v.groups and sum(g.weight for g in v.groups) >= .01: continue
        p = np.array(v.co); ab = B - A; t = np.clip(((p - A) * ab).sum(1) / (ab * ab).sum(1), 0, 1); dist = np.linalg.norm(p - A - ab * t[:, None], axis=1)
        w = 1 / (dist + .01 * H) ** 6; k = np.argsort(-w)[:3]
        for i in k: ob.vertex_groups[names[i]].add([v.index], float(w[i] / w[k].sum()), 'REPLACE')
def hairy(v):  # hair and face hang off the head; skin lower down belongs to the neck and chest
    return False
# the head is one solid thing: no arm may own any of it, and the hair follows the head
for v in me.vertices:
    z = v.co.z / H
    if (z > J['head'] + .012 or (NAME == 'nofront' and z > .70 and abs(v.co.x) < .062 * H and hairy(v))) and abs(v.co.x) < .13 * H:
        for g in list(v.groups): ob.vertex_groups[g.group].remove([v.index])
        ob.vertex_groups['head'].add([v.index], 1.0, 'REPLACE')
bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4); bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)

# ---------- posing: forward kinematics from wanted directions, arms and legs by two-bone IK ----------
rest = {b[0]: (b[2].copy(), b[3].copy(), b[1]) for b in bones}
restM = {b.name: b.matrix_local.copy() for b in arm.data.bones}
L = {k: (v[1] - v[0]).length for k, v in rest.items()}
I3 = M.Identity(3)
def rotx(a): return M.Rotation(a, 3, 'X')
def roty(a): return M.Rotation(a, 3, 'Y')
def rotz(a): return M.Rotation(a, 3, 'Z')
class Pose:
    def __init__(s): s.R = {}; s.h = {}
    def at(s, n):  # where this bone's head ends up
        p = rest[n][2]; return s.h[p] + s.R[p] @ (rest[n][0] - rest[p][0])
    def set(s, n, R, pos=None): s.R[n] = R; s.h[n] = pos if pos is not None else s.at(n)
    def aim(s, n, d, twist=0.0):
        d = d.normalized(); Rp = s.R[rest[n][2]]; d0 = (Rp @ (rest[n][1] - rest[n][0])).normalized()
        R = d0.rotation_difference(d).to_matrix() @ Rp
        if twist: R = M.Rotation(twist, 3, d) @ R
        s.set(n, R)
    def tail(s, n): return s.h[n] + s.R[n] @ (rest[n][1] - rest[n][0])
    def ik(s, a, b, target, pole):
        o = s.at(a); la, lb = L[a], L[b]; dv = target - o; D = min(max(dv.length, abs(la - lb) + 1e-3), (la + lb) * .999); u = dv.normalized()
        x = (la * la - lb * lb + D * D) / (2 * D); y = math.sqrt(max(0, la * la - x * x)); pl = (pole - u * pole.dot(u)).normalized()
        e = o + u * x + pl * y; s.aim(a, e - o); s.aim(b, (o + u * D) - e); return o + u * D
W = lambda t, T, k=1, ph=0: math.sin(2 * math.pi * (k * t / T + ph))

def stoop(t, T, reach):
    p = Pose(); sw = W(t, T); br = W(t, T, 2)
    hipz = 2.60 + .012 * br; hips = V((.03 * sw, .55, hipz))
    p.set('pelvis', rotx(math.radians(62)), hips)                       # leaning forward (-Y), the back flat along the ceiling
    p.set('spine', rotx(math.radians(103 + 1.2 * br))); p.set('chest', rotx(math.radians(146 + 1.5 * br)) @ rotz(math.radians(4 * sw)))
    p.set('neck', rotx(math.radians(138))); p.set('neck2', rotx(math.radians(112)) @ rotz(math.radians(6 * W(t, T, 1, .2))))
    hr = 14 if reach else 40                                             # the mouth turns up at whoever is looking
    p.set('head', rotz(math.radians(9 * W(t, T, 1, .35))) @ rotx(math.radians(hr + 4 * sw)))
    for sd, sg in (('L', 1), ('R', -1)):
        p.ik('leg' + sd, 'shin' + sd, V((sg * .36, .62 if sg > 0 else .30, J['an'][1] * H)), V((sg * .35, -1, .2))); p.set('foot' + sd, rotz(math.radians(sg * 8)))
        if reach and sg < 0:                                             # one hand braced on the ceiling
            sh = p.at('armR'); tg = V((-1.35, -.55 + .02 * sw, 2.62)); tg = sh + (tg - sh).normalized() * min((tg - sh).length, (L['armR'] + L['foreR']) * .97)
            p.ik('armR', 'foreR', tg, V((-.5, .2, -1))); p.aim('handR', V((-.35, -.35, .55))); p.aim('fingR', V((-.35, -1, .10)))
        elif reach:                                                      # the other one comes for you
            p.ik('armL', 'foreL', V((.42 + .04 * sw, -1.95, .95 + .05 * br)), V((1, .3, .5))); p.aim('handL', V((-.1, -1, -.25))); p.aim('fingL', V((-.15, -1, -.75 + .18 * W(t, T, 3))))
        else:                                                            # fingertips dragging on the carpet
            p.ik('arm' + sd, 'fore' + sd, V((sg * (.42 + .02 * sw), -1.02 + .07 * W(t, T, 1, .25 * sg), .62)), V((sg * .8, 1, 0))); p.aim('hand' + sd, V((0, -.12, -1))); p.aim('fing' + sd, V((-.1 * sg, -.45, -1)))
    return p

def nofront(t, T, face, walk=0):
    ph = t / T; p = Pose(); sw = W(t, T); br = W(t, T, 2); sh = (W(t, T, 11) * .5 + W(t, T, 17) * .5) if face else 0
    p.set('pelvis', rotz(math.radians(1.5 * sw)), rest['pelvis'][0] + V((.012 * sw, 0, -.03 - (.03 + .02 * W(t, T, 2, .1)) * walk)))
    b = 1 if not face else -.4                                           # hunched to its belly side (+Y), away from its face
    p.set('spine', rotx(math.radians(-5 * b)) @ roty(math.radians(1.5 * sw))); p.set('chest', rotx(math.radians(-11 * b + .8 * br)) @ roty(math.radians(-2 * sw + .8 * sh)))
    p.set('neck', rotx(math.radians(-16 * b))); p.set('neck2', rotx(math.radians(-18 * b)) @ roty(math.radians(4 * sw)))
    tilt = (17 + 2.2 * sh) if face else 5 * W(t, T, 1, .3)
    p.set('head', roty(math.radians(tilt)) @ rotx(math.radians((-20 if not face else 8) + 1.5 * sh)))
    for sd, sg in (('L', 1), ('R', -1)):
        fw, li = 0, 0
        if walk:                                                         # toes lead (+Y): a slow dragging stride
            q = (ph + (.5 if sg < 0 else 0)) % 1; fw = (.5 - q / .6) if q < .6 else (-.5 + (q - .6) / .4); li = 0 if q < .6 else math.sin(math.pi * (q - .6) / .4)
        p.ik('leg' + sd, 'shin' + sd, V((sg * J['an'][0] * H * (1 - .35 * walk), rest['foot' + sd][0].y + fw * .62, J['an'][1] * H + .07 * li)), V((sg * .2, 1, 0))); p.set('foot' + sd, rotx(math.radians(-14 * li)))
        s0 = p.at('arm' + sd)
        if face: tg = s0 + V((sg * .33, -.10 + .02 * sw, -.62 + .012 * sh)); pole = V((sg, .7, .1))
        else: tg = s0 + V((sg * .10, .05 + .02 * W(t, T, 1, .2), -.80)); pole = V((sg * .4, -1, 0))
        p.ik('arm' + sd, 'fore' + sd, tg, pole)
        p.aim('hand' + sd, V((sg * .15, -.25 if face else .1, -1))); p.aim('fing' + sd, V((-.1 * sg, -.55 if face else .25, -1 + .15 * W(t, T, 2, .3 * sg))))
    return p

def level(t, T, crawl):  # bent over backwards: belly up, spine to the floor, face forward (-Y) and the right way up
    p = Pose(); br = W(t, T, 2)
    ph = t / T; hx = .035 * math.sin(2 * math.pi * ph) if crawl else .012 * W(t, T)
    p.set('pelvis', roty(math.radians(3 * math.sin(2 * math.pi * ph) if crawl else 1)) @ rotx(math.radians(98)), V((hx, .55, 1.20 + .012 * br)))
    p.set('spine', rotx(math.radians(112))); p.set('chest', rotx(math.radians(126 + 1.5 * br)) @ rotz(math.radians(-4 * math.sin(2 * math.pi * ph) if crawl else 0)))
    p.set('neck', rotx(math.radians(122))); p.set('neck2', rotx(math.radians(70)))
    jerk = 0 if crawl else 14 * max(0, W(t, T, 1, .1)) ** 6
    p.set('head', roty(math.radians(jerk)) @ rotx(math.radians(-4)))     # the head never moves with the rest of it
    def step(q):  # 0..1 through one limb's cycle: slides back on the floor, then lifts forward
        q %= 1
        return (.5 - q / .62, 0) if q < .62 else (-.5 + (q - .62) / .38, math.sin(math.pi * (q - .62) / .38))
    for sd, sg, oa, ol in (('L', 1, 0, .5), ('R', -1, .5, 0)):
        fa, la = step(ph + oa) if crawl else (.2 * sg, 0); fl, ll = step(ph + ol) if crawl else (0, 0); st = .42
        p.ik('leg' + sd, 'shin' + sd, V((sg * .34, 1.02 - fl * st, J['an'][1] * H + .14 * ll)), V((sg * .55, .35, 1)))
        p.set('foot' + sd, rotz(math.radians(-sg * 14)) @ rotx(math.radians(-35 * ll)))
        p.ik('arm' + sd, 'fore' + sd, V((sg * .60, -.66 - fa * st, .085 + .17 * la)), V((sg * 1, .1, .9)))
        p.aim('hand' + sd, V((sg * .1, -1, -.18 + .3 * la))); p.aim('fing' + sd, V((-sg * .05, -1, -.22 - .5 * la)))
    return p

CLIPS = {'stoop': {'idle': (6, lambda t: stoop(t, 6, 0)), 'reach': (4, lambda t: stoop(t, 4, 1))},
         'nofront': {'idle': (5, lambda t: nofront(t, 5, 0)), 'face': (2, lambda t: nofront(t, 2, 1)), 'walk': (1.4, lambda t: nofront(t, 1.4, 0, 1))},
         'level': {'idle': (4, lambda t: level(t, 4, 0)), 'crawl': (1.1, lambda t: level(t, 1.1, 1))}}[NAME]
sc.render.fps = 20; arm.animation_data_create()
order = [b[0] for b in bones]
for cn, (T, fn) in CLIPS.items():
    act = bpy.data.actions.new(cn); act.use_fake_user = True; arm.animation_data.action = act
    n = int(round(T * 20)); prev = {}
    for f in range(n + 1):
        p = fn(T * f / n); W4 = {}
        for b in order:
            R = p.R[b].to_4x4(); W4[b] = M.Translation(p.h[b]) @ R @ M.Translation(-rest[b][0]) @ restM[b]
            pa = rest[b][2]; pb = arm.pose.bones[b]
            loc = restM[b].inverted() @ (restM[pa] @ W4[pa].inverted() @ W4[b] if pa else W4[b])
            q = loc.to_quaternion()
            if b in prev and prev[b].dot(q) < 0: q.negate()
            prev[b] = q; pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = q; pb.keyframe_insert('rotation_quaternion', frame=f)
            if not pa: pb.location = loc.to_translation(); pb.keyframe_insert('location', frame=f)
    tr = arm.animation_data.nla_tracks.new(); tr.name = cn; tr.strips.new(cn, 0, act); tr.mute = True
arm.animation_data.action = None
# one small texture
for im in list(bpy.data.images):
    print('image', im.name, im.size[:])
im = max(bpy.data.images, key=lambda i: i.size[0])  # one colour texture; anything else the generator sent is dropped
mat = bpy.data.materials.new(NAME); mat.use_nodes = True; bsdf = next(x for x in mat.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
tx = mat.node_tree.nodes.new('ShaderNodeTexImage'); tx.image = im; mat.node_tree.links.new(tx.outputs['Color'], bsdf.inputs['Base Color']); bsdf.inputs['Roughness'].default_value = .7
me.materials.clear(); me.materials.append(mat)
if im.size[0] == im.size[1]: im.scale(J['tex'], J['tex'])
if NAME == 'level':
    a_ = np.empty(im.size[0] * im.size[1] * 4, np.float32); im.pixels.foreach_get(a_); im.pixels.foreach_set(grime(a_.reshape(-1, 4), .95).ravel()); im.update()
for tk in arm.animation_data.nla_tracks: tk.mute = False
bpy.ops.wm.save_as_mainfile(filepath=OUT.replace('.glb', '.blend'))
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animation_mode='NLA_TRACKS', export_image_format='JPEG', export_image_quality=84, export_tangents=False,
    export_skins=True, export_influence_nb=4, export_optimize_animation_size=True, export_force_sampling=True, export_frame_step=2)
import os; print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')

# previews: every clip at two moments, front three-quarter and side
if os.environ.get('SHOW', '1') == '1':
    for tk in arm.animation_data.nla_tracks: tk.mute = True
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'
    fl = bpy.data.meshes.new('f'); fl.from_pydata([(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], [], [(0, 1, 2, 3)]); fo = bpy.data.objects.new('f', fl); sc.collection.objects.link(fo)
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 5; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .5, .5, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.4
    sun = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); sun.data.energy = 1.5; sun.rotation_euler = (.7, .3, 0); sc.collection.objects.link(sun)
    sc.view_settings.view_transform = 'Standard'; sc.render.resolution_x = sc.render.resolution_y = 460
    sz = {'stoop': 4.1, 'nofront': 2.7, 'level': 3.0}[NAME]; k = 0
    for cn, (T, fn) in CLIPS.items():
        arm.animation_data.action = bpy.data.actions[cn]
        try: arm.animation_data.action_slot = bpy.data.actions[cn].slots[0]
        except Exception as e: pass
        for fr, az in ((0, 25), (0, 90), (int(T * 20 * .3), 180 if NAME == 'nofront' else -35)):
            sc.frame_set(fr); r = math.radians(az); dv = V((math.sin(r), -math.cos(r), .22)).normalized()
            cam.data.ortho_scale = sz; cam.location = V((0, -.1 if NAME != 'stoop' else -.5, sz * .43)) + dv * 9; cam.rotation_euler = (-dv).to_track_quat('-Z', 'Y').to_euler()
            sc.render.filepath = OUT.replace('.glb', f'_p{k}.png'); bpy.ops.render.render(write_still=True); k += 1
