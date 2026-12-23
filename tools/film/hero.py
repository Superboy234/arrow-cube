"""主視覺算圖：方塊懸在日蝕前面，逆光、霧、景深，幾支箭正飛向鏡頭。
用法：python hero.py 模型.json 輸出.png 寬 高 取樣數    （需要 pip install bpy，不用裝 Blender）
"""
import bpy, bmesh, json, math, sys
from mathutils import Vector
src, out, W, H, SPP = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:6])
M = json.load(open(src)); ONLY = M.get('only'); A = M['size'][0]
lin = lambda h: tuple(((c / 12.92) if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)))
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; C = S.cycles
S.render.engine = 'CYCLES'; C.device = 'CPU'; C.samples = SPP; C.use_adaptive_sampling = True; C.adaptive_threshold = .03; C.use_denoising = True; C.denoiser = 'OPENIMAGEDENOISE'
C.max_bounces = 10; C.transparent_max_bounces = 12; C.caustics_reflective = C.caustics_refractive = False; C.sample_clamp_indirect = 3; C.volume_bounces = 0
S.render.resolution_x, S.render.resolution_y, S.render.filepath = W, H, out; S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.view_settings.exposure = .5
Z = lambda x, y, z: (x, -z, y)  # 遊戲是 y 朝上，Blender 是 z 朝上
def emit(name, col, power):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; n = t.nodes; n.remove(n['Principled BSDF']); e = n.new('ShaderNodeEmission'); e.inputs[0].default_value = (*col, 1); e.inputs[1].default_value = power; t.links.new(e.outputs[0], n['Material Output'].inputs['Surface']); return m, t, e
def light(kind, loc, energy, color, size=4, look=(0, 0, 0)):
    l = bpy.data.lights.new('l', kind); l.energy = energy; l.color = color
    if kind == 'AREA': l.size = size
    else: l.shadow_soft_size = size
    o = bpy.data.objects.new('l', l); S.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
# 箭
P, K = M['pos'], M['col']; me = bpy.data.meshes.new('arrows'); me.from_pydata([Z(*P[i:i + 3]) for i in range(0, len(P), 3)], [], M['idx'])
ca = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', [v for i in range(0, len(K), 3) for v in (*K[i:i + 3], 1)])
q = bmesh.new(); q.from_mesh(me); bmesh.ops.recalc_face_normals(q, faces=q.faces); q.to_mesh(me)
for p in me.polygons: p.use_smooth = True
am = bpy.data.materials.new('arrow'); am.use_nodes = True; t = am.node_tree; b = t.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = .22; b.inputs['Coat Weight'].default_value = .7; b.inputs['Coat Roughness'].default_value = .06
at = t.nodes.new('ShaderNodeVertexColor'); at.layer_name = 'c'; hs = t.nodes.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value = 1.25; t.links.new(at.outputs[0], hs.inputs['Color']); t.links.new(hs.outputs[0], b.inputs['Base Color'])
o = bpy.data.objects.new('arrows', me); S.collection.objects.link(o); me.materials.append(am)
# 半透明外殼
def shell(size, r, tint, veil, amount, rough=.05):
    bpy.ops.mesh.primitive_cube_add(size=size); o = bpy.context.object; bv = o.modifiers.new('b', 'BEVEL'); bv.width = r; bv.segments = 8
    for p in o.data.polygons: p.use_smooth = True
    m = bpy.data.materials.new('glass'); m.use_nodes = True; t = m.node_tree; n = t.nodes; n.remove(n['Principled BSDF']); L = t.links.new
    tr = n.new('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value = (*tint, 1); tl = n.new('ShaderNodeBsdfTranslucent'); tl.inputs[0].default_value = (*veil, 1); df = n.new('ShaderNodeBsdfDiffuse'); df.inputs[0].default_value = (*veil, 1)
    v = n.new('ShaderNodeMixShader'); v.inputs[0].default_value = .6; L(df.outputs[0], v.inputs[1]); L(tl.outputs[0], v.inputs[2]); a = n.new('ShaderNodeMixShader'); a.inputs[0].default_value = amount; L(tr.outputs[0], a.inputs[1]); L(v.outputs[0], a.inputs[2])
    g = n.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = rough; f = n.new('ShaderNodeFresnel'); f.inputs[0].default_value = 1.5; ge = n.new('ShaderNodeNewGeometry'); su = n.new('ShaderNodeMath'); su.operation = 'SUBTRACT'; su.use_clamp = True; e = n.new('ShaderNodeMixShader'); L(f.outputs[0], su.inputs[0]); L(ge.outputs['Backfacing'], su.inputs[1]); L(su.outputs[0], e.inputs[0]); L(a.outputs[0], e.inputs[1]); L(g.outputs[0], e.inputs[2]); L(e.outputs[0], n['Material Output'].inputs['Surface']); o.data.materials.append(m)
yaw, pitch = math.radians(38), math.radians(5); d = Vector((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch))); right = Vector((math.cos(yaw), math.sin(yaw), 0)); back = -Vector((d.x, d.y, 0)).normalized()
cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); S.collection.objects.link(co); S.camera = co
dist = 29; cam.lens = 38; cam.clip_end = 900; co.location = d * dist; co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler(); cam.shift_x = -.2 if W / H > 1.7 else -.17; cam.shift_y = -.005
cam.dof.use_dof = True; cam.dof.focus_distance = dist - A * .66; cam.dof.aperture_fstop = .22; cam.dof.aperture_blades = 7
# 日輪：遠處的發光圓盤，中間被月影蓋住，只剩一圈漸層的光
def disc(at, r, seg=128):
    bpy.ops.mesh.primitive_circle_add(vertices=seg, radius=r, fill_type='NGON', location=at); o = bpy.context.object; o.rotation_euler = back.to_track_quat('Z', 'Y').to_euler(); o.visible_shadow = False; return o
sun = back * 90 + Vector((0, 0, 3.5)); R = 19
m, t, e = emit('corona', lin('#ff5a1e'), 1); n = t.nodes; tc = n.new('ShaderNodeTexCoord'); ln = n.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; rp = n.new('ShaderNodeValToRGB'); mp = n.new('ShaderNodeMapRange'); mp.inputs['From Max'].default_value = R * 6
t.links.new(tc.outputs['Object'], ln.inputs[0]); t.links.new(ln.outputs['Value'], mp.inputs['Value']); t.links.new(mp.outputs[0], rp.inputs[0]); el = rp.color_ramp.elements; edge = 1 / 6
stops = [(0, 0), (edge - .004, .0), (edge, 1), (edge + .006, .3), (edge + .025, .055), (edge + .08, .013), (edge + .25, .002), (1, 0)]
el[0].position, el[0].color = stops[0][0], (*[stops[0][1]] * 3, 1); el[1].position, el[1].color = 1, (0, 0, 0, 1)
for x, v in stops[1:-1]: k = el.new(x); k.color = (v, v, v, 1)
mu = n.new('ShaderNodeMath'); mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = 7; t.links.new(rp.outputs[0], mu.inputs[0]); t.links.new(mu.outputs[0], e.inputs[1])
tp = n.new('ShaderNodeBsdfTransparent'); ad = n.new('ShaderNodeAddShader'); t.links.new(e.outputs[0], ad.inputs[0]); t.links.new(tp.outputs[0], ad.inputs[1]); t.links.new(ad.outputs[0], n['Material Output'].inputs['Surface']); disc(sun, R * 6).data.materials.append(m)
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (*lin('#0c1420'), 1); bg.inputs[1].default_value = .35
# 遠山與水面：給畫面一條地平線
def ridge(dist, h, seed, col, rough=1):
    import random; r = random.Random(seed); n = 90; w = 320; y = [0] * (n + 1)
    for o in range(1, 6):
        ph = r.random() * 9; f = 1.7 ** o * .5
        for i in range(n + 1): y[i] += math.sin(i / n * f * 6.28 + ph) / 1.7 ** o
    pts = []; base = back * dist
    for i in range(n + 1): x = (i / n - .5) * w; pts += [tuple(base + right * x + Vector((0, 0, -9))), tuple(base + right * x + Vector((0, 0, -9 + max(.5, h * (1 + y[i])))))]
    me = bpy.data.meshes.new('r'); me.from_pydata(pts, [], [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(n)]); o = bpy.data.objects.new('r', me); S.collection.objects.link(o); m, _, _ = emit('ridge', col, 1); me.materials.append(m); o.visible_shadow = False
ridge(84, 5.5, 3, lin('#3a1210')); ridge(66, 3.6, 8, lin('#1c090b')); ridge(50, 2, 5, lin('#0c0406'))
bpy.ops.mesh.primitive_plane_add(size=600, location=(0, 0, -9)); wm = bpy.data.materials.new('water'); wm.use_nodes = True; t = wm.node_tree; b = t.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*lin('#0a0406'), 1); b.inputs['Roughness'].default_value = .12; b.inputs['Metallic'].default_value = .2
ns = t.nodes.new('ShaderNodeTexNoise'); ns.inputs['Scale'].default_value = 90; ns.inputs['Detail'].default_value = 4; bp = t.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .28; bp.inputs['Distance'].default_value = .6; tc = t.nodes.new('ShaderNodeTexCoord'); t.links.new(tc.outputs['Generated'], ns.inputs['Vector']); t.links.new(ns.outputs[0], bp.inputs['Height']); t.links.new(bp.outputs[0], b.inputs['Normal']); bpy.context.object.data.materials.append(wm)
shell(A - .02, .26, lin('#cfb0ac'), lin('#33232f'), .42); warm, cool = lin('#ff8a4a'), lin('#a9ccff')
light('POINT', (0, 0, 0), 400, lin('#ff8436'), 1.2)                                   # 方塊裡的光，讓外殼透出暖色
light('AREA', back * 13 + Vector((0, 0, 7)), 15000, warm, 6); light('AREA', back * 9 + right * 11, 9000, warm, 3); light('AREA', back * 9 - right * 11, 9000, warm, 3)
light('AREA', d * 13 - right * 13 + Vector((0, 0, 9)), 4600, lin('#eaf1ff'), 3.5); light('AREA', d * 15 + right * 9 + Vector((0, 0, 2)), 650, lin('#ffd2b4'), 6)
# 餘燼：遊戲的 Boss 場景本來就有，近的會散成光斑
import random; r = random.Random(4); em, _, _ = emit('ember', lin('#ff7a2e'), 30)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1); base = bpy.context.object; base.data.materials.append(em); base.location = (0, 0, -500)
for i in range(110):
    o = bpy.data.objects.new('e', base.data); S.collection.objects.link(o); z = r.uniform(-24, 45); w = (dist + z) * .55; o.location = back * z + right * r.uniform(-w - 6, w) + Vector((0, 0, r.uniform(-8, 13))); o.scale = [r.uniform(.012, .035)] * 3; o.visible_shadow = o.visible_diffuse = False
# 片名：一支支箭排成的字，擺在鏡頭前、面向鏡頭，吃同一組光
ttl = M.get('title')
if ttl:
    from mathutils import Matrix
    dep = dist - A * .5; vw = 36 / cam.lens * dep; R3 = co.rotation_euler.to_matrix(); ax, ay = R3 @ Vector((1, 0, 0)), R3 @ Vector((0, 1, 0)); k = ttl['width'] * vw / ttl['w']
    org = co.location + R3 @ Vector((0, 0, -dep)) + ax * ((ttl['x'] - .5 + cam.shift_x) * vw) + ay * ((.5 - ttl['y']) * vw * H / W + cam.shift_y * vw); fwd = R3 @ Vector((0, 0, 1))
    pt = lambda q: org + ax * ((q[0]) * k) + ay * ((ttl['h'] / 2 - q[1]) * k); T, HL, HW = ttl['size']; mats = []
    for c in ttl['colors']:
        m = am.copy(); mats.append(m); t = m.node_tree; b = t.nodes['Principled BSDF']; [t.links.remove(l) for l in list(b.inputs['Base Color'].links)]; b.inputs['Base Color'].default_value = (*lin(c), 1); b.inputs['Coat Weight'].default_value = .35; b.inputs['Emission Color'].default_value = (*lin(c), 1); b.inputs['Emission Strength'].default_value = .06
    for s in ttl['list']:
        P2 = [pt(q) for q in s['p']]; tip = P2[-1]; dr = (P2[-1] - P2[-2]).normalized(); lift = fwd * (s['k'] * .06 * k)
        if s['head']:
            cut = HL * .75 * k  # 箭身縮回來，讓箭頭蓋住
            while len(P2) > 2 and (P2[-1] - P2[-2]).length < cut: cut -= (P2[-1] - P2[-2]).length; P2.pop()
            P2[-1] = P2[-1] - (P2[-1] - P2[-2]).normalized() * cut
        cu = bpy.data.curves.new('s', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = T / 2 * k; cu.bevel_resolution = 8; sp = cu.splines.new('POLY'); sp.points.add(len(P2) - 1)
        for i, q in enumerate(P2): sp.points[i].co = (*(q + lift), 1)
        o = bpy.data.objects.new('s', cu); S.collection.objects.link(o); cu.materials.append(mats[s['c']])
        for q in (P2[0], P2[-1]):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=T / 2 * k, location=q + lift); b = bpy.context.object; b.data.materials.append(mats[s['c']]); [setattr(f, 'use_smooth', True) for f in b.data.polygons]
        if s['head']:
            sd = fwd.cross(dr).normalized(); th = T * .62 * k; tri = [tip, tip - dr * HL * k + sd * HW * k, tip - dr * HL * k - sd * HW * k]
            me = bpy.data.meshes.new('h'); me.from_pydata([tuple(q + lift - fwd * th) for q in tri] + [tuple(q + lift + fwd * th) for q in tri], [], [(0, 2, 1), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)]); o = bpy.data.objects.new('h', me); S.collection.objects.link(o); me.materials.append(mats[s['c']])
            bv = o.modifiers.new('b', 'BEVEL'); bv.width = th * .7; bv.segments = 5; [setattr(f, 'use_smooth', True) for f in me.polygons]
    light('AREA', org + ax * (ttl['width'] * vw * .2) + fwd * 9 + ay * 7, 210, lin('#fff3e6'), 3, org + ax * (ttl['width'] * vw * .5))
    if ONLY: # 只算片名，疊在已經算好的底圖上
        S.render.film_transparent = True
        for o in S.objects:
            if o.type in ('MESH', 'CURVE') and not (o.name.split('.')[0] in ('s', 'h', 'Sphere')): o.hide_render = True
        cam.dof.use_dof = False
bpy.ops.render.render(write_still=True)
