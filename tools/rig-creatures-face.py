# part of rig-creatures.py (runs inside it): sets the separately built grinning face onto the hair side of No Front's head.
# Uses H, J, me, ob, np, V, M, bpy, bmesh from there; leaves one mesh with a 2:1 atlas and FACE = indices to keep detailed.
old = set(bpy.data.objects); bodyim = max(bpy.data.images, key=lambda i: i.size[0])
bpy.ops.import_scene.gltf(filepath=os.environ['HEAD'])
new = [o for o in bpy.data.objects if o not in old]; hd = next(o for o in new if o.type == 'MESH')
mw = hd.matrix_world.copy(); hd.parent = None; hd.matrix_world = mw
bpy.ops.object.select_all(action='DESELECT'); hd.select_set(True); bpy.context.view_layer.objects.active = hd
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in new:
    if o is not hd: bpy.data.objects.remove(o)
hm = hd.data; headim = next(i for i in bpy.data.images if i is not bodyim and i.size[0] > 256)
Q_ = np.array([v.co for v in hm.vertices]); top, bot = Q_[:, 2].max(), Q_[:, 2].min(); hh = top - bot
CH = .78                                             # crown to chin as a share of the whole bust
k = .192 * H / (hh * CH); zc = top - hh * CH
fore = Q_[np.abs(Q_[:, 2] - (top - hh * .35)) < hh * .06]; wide = (fore[:, 0].min() + fore[:, 0].max()) / 2
bm = bmesh.new(); bm.from_mesh(hm); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=hh * 1e-5)
yf, yb = Q_[:, 1].min(), Q_[:, 1].max(); cut = yf + (yb - yf) * .60   # keep the front of the head, sink the rest
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.y > cut or (v.co.z < zc - hh * .10 and abs(v.co.x - wide) < hh * .22) or v.co.z < bot + hh * .03], context='VERTS')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
bm.to_mesh(hm); bm.free()
B_ = np.array([v.co for v in me.vertices]); q = B_[(B_[:, 2] > .90 * H) & (B_[:, 2] < .96 * H) & (np.abs(B_[:, 0]) < .03 * H)]
ybody = q[:, 1].min(); mid = (q[:, 1].min() + q[:, 1].max()) / 2
hm.transform(M.Translation(V((0, ybody + .042 * H, 1.004 * H))) @ M.Scale(k, 4) @ M.Translation(V((-wide, -cut, -top))))
print('face: body hair at', round(ybody, 3), 'mid', round(mid, 3), 'nose at', round(min(v.co.y for v in hm.vertices), 3), 'width', round(max(v.co.x for v in hm.vertices) - min(v.co.x for v in hm.vertices), 3))
d_ = hd.modifiers.new('d', 'DECIMATE'); hm.calc_loop_triangles(); d_.ratio = min(1, 5200 / len(hm.loop_triangles)); bpy.ops.object.modifier_apply(modifier='d')
# atlas: body on the left, face on the right
def px(i, n):
    i.scale(n, n); a = np.empty(n * n * 4, np.float32); i.pixels.foreach_get(a); return a.reshape(n, n, 4)
body_ = px(bodyim, 1024)
# the hair side must have no face: the generator's own one is blacked out behind the strands and its nose pressed flat
flat_ = np.percentile([v.co.y for v in me.vertices if .955 * H < v.co.z < .985 * H], 97)
uv_ = me.uv_layers.active.data; mask = np.zeros((1024, 1024), bool)
for p_ in me.polygons:
    c_ = p_.center
    if c_.z < .862 * H or c_.y < mid - .01 * H or abs(c_.x) > .07 * H: continue
    t_ = np.array([uv_[l].uv for l in p_.loop_indices]) * 1024
    lo, hi = np.floor(t_.min(0)).astype(int) - 1, np.ceil(t_.max(0)).astype(int) + 1
    if (hi - lo).max() > 60: continue
    lo = np.clip(lo, 0, 1023); hi = np.clip(hi, 1, 1024); mask[lo[1]:hi[1], lo[0]:hi[0]] = True
peak = body_[..., :3].max(-1); cap = np.where(mask, np.minimum(1, (.05 + .22 * np.minimum(peak, .3)) / np.maximum(peak, 1e-3)), 1)
body_[..., :3] *= cap[..., None]
for v in me.vertices:
    if .862 * H < v.co.z < .955 * H and v.co.y > flat_ and abs(v.co.x) < .03 * H: v.co.y = flat_
at = np.concatenate([grime(body_, .95), grime(px(headim, 1024), .4)], 1)
atlas = bpy.data.images.new('atlas', 2048, 1024); atlas.pixels.foreach_set(at.ravel()); atlas.update(); atlas.pack()
for m_, off in ((me, 0), (hm, .5)):
    u = m_.uv_layers.active.data; a = np.empty(len(u) * 2, np.float32); u.foreach_get('uv', a); a = a.reshape(-1, 2); a[:, 0] = np.clip(a[:, 0], 0, 1) * .5 + off; u.foreach_set('uv', a.ravel())
hm.uv_layers.active.name = me.uv_layers.active.name
# the old hair right behind the new face goes, or it pokes through the skin
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z > .835 * H and v.co.y < ybody + .022 * H and abs(v.co.x) < .036 * H], context='VERTS')
bm.to_mesh(me); bm.free()
nb = len(me.vertices)
bpy.ops.object.select_all(action='DESELECT'); hd.select_set(True); ob.select_set(True); bpy.context.view_layer.objects.active = ob; bpy.ops.object.join()
FACE = set(range(nb, len(me.vertices)))
for i in (bodyim, headim): bpy.data.images.remove(i)
