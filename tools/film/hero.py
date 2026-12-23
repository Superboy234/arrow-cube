"""主視覺算圖：讀 model.cjs 匯出的箭與方塊，用 Blender 的 Cycles 打光。
用法：python hero.py 模型.json 風格 輸出.png 寬 高 取樣數    （需要 pip install bpy，不用裝 Blender）
風格：harbor 深港、morning 晨光
"""
import bpy, json, math, sys
from mathutils import Vector, Matrix

src, style, out, W, H, SPP = sys.argv[1], sys.argv[2], sys.argv[3], *map(int, sys.argv[4:7])
M = json.load(open(src))
lin = lambda h: tuple(((c / 12.92) if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)))
wide = W / H > 1.6

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = SPP; S.cycles.use_adaptive_sampling = True; S.cycles.adaptive_threshold = .02
S.cycles.use_denoising = True; S.cycles.denoiser = 'OPENIMAGEDENOISE'; S.cycles.max_bounces = 12; S.cycles.transmission_bounces = 10; S.cycles.transparent_max_bounces = 12
S.cycles.caustics_reflective = S.cycles.caustics_refractive = False; S.cycles.sample_clamp_indirect = 4
S.render.resolution_x, S.render.resolution_y, S.render.filepath = W, H, out
S.view_settings.view_transform = 'Khronos PBR Neutral'

def mat(name, **kw):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    for k, v in kw.items(): b.inputs[k.replace('_', ' ')].default_value = (*v, 1) if isinstance(v, tuple) and len(v) == 3 and k not in ('Subsurface_Radius',) else v
    return m, m.node_tree, b
def add(name, me, m):
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o); o.data.materials.append(m) if m else None; return o

# 遊戲是 y 朝上，Blender 是 z 朝上
Z = lambda x, y, z: (x, -z, y)
P, C = M['pos'], M['col']; verts = [Z(*P[i:i + 3]) for i in range(0, len(P), 3)]
me = bpy.data.meshes.new('arrows'); me.from_pydata(verts, [], M['idx']); me.update()
ca = me.color_attributes.new('c', 'FLOAT_COLOR', 'POINT'); ca.data.foreach_set('color', [v for i in range(len(verts)) for v in (*C[i * 3:i * 3 + 3], 1)])
import bmesh as _b; q = _b.new(); q.from_mesh(me); _b.ops.recalc_face_normals(q, faces=q.faces); q.to_mesh(me)
am, nt, b = mat('arrow', Roughness=.26, Coat_Weight=.5, Coat_Roughness=.08, Subsurface_Weight=.12, Subsurface_Scale=.12)
at = nt.nodes.new('ShaderNodeVertexColor'); at.layer_name = 'c'; hs = nt.nodes.new('ShaderNodeHueSaturation'); hs.inputs['Saturation'].default_value = {'harbor': 1.08, 'morning': 1.25}[style]; hs.inputs['Value'].default_value = 1
nt.links.new(at.outputs['Color'], hs.inputs['Color']); nt.links.new(hs.outputs['Color'], b.inputs['Base Color'])
ar = add('arrows', me, am)
w = ar.modifiers.new('w', 'WELD'); w.merge_threshold = .0005
for p in me.polygons: p.use_smooth = True

def box(size, r, m):
    bpy.ops.mesh.primitive_cube_add(size=size); o = bpy.context.object; bv = o.modifiers.new('b', 'BEVEL'); bv.width = r; bv.segments = 6
    for p in o.data.polygons: p.use_smooth = True
    o.data.materials.append(m); return o
def light(kind, loc, energy, color, size=4, look=(0, 0, 0), **kw):
    l = bpy.data.lights.new('l', kind); l.energy = energy; l.color = color
    if kind == 'AREA': l.size = size
    if kind == 'SPOT': l.spot_size = kw.get('angle', .5); l.spot_blend = .8; l.shadow_soft_size = size
    o = bpy.data.objects.new('l', l); S.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o
def world(top, mid, low, strength=1):
    w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; t = w.node_tree; bg = t.nodes['Background']
    tc = t.nodes.new('ShaderNodeTexCoord'); sx = t.nodes.new('ShaderNodeSeparateXYZ'); r = t.nodes.new('ShaderNodeValToRGB'); mp = t.nodes.new('ShaderNodeMapRange')
    mp.inputs['From Min'].default_value = -.5; mp.inputs['From Max'].default_value = .6
    e = r.color_ramp.elements; e[0].color = (*low, 1); e[1].color = (*top, 1); x = e.new(.5); x.color = (*mid, 1)
    t.links.new(tc.outputs['Generated'], sx.inputs[0]); t.links.new(sx.outputs['Z'], mp.inputs['Value']); t.links.new(mp.outputs[0], r.inputs[0]); t.links.new(r.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = strength
def glass(tint, veil, amount, rough=.06, shine=1.0):
    """半透明外殼：看得穿、背面的箭只隱約看得到，邊緣與高光靠反射"""
    m = bpy.data.materials.new('glass'); m.use_nodes = True; t = m.node_tree; n = t.nodes; n.remove(n['Principled BSDF']); L = t.links.new
    tr = n.new('ShaderNodeBsdfTransparent'); tr.inputs[0].default_value = (*tint, 1)
    df = n.new('ShaderNodeBsdfDiffuse'); df.inputs[0].default_value = (*veil, 1); tl = n.new('ShaderNodeBsdfTranslucent'); tl.inputs[0].default_value = (*veil, 1)
    v = n.new('ShaderNodeMixShader'); v.inputs[0].default_value = .5; L(df.outputs[0], v.inputs[1]); L(tl.outputs[0], v.inputs[2])
    a = n.new('ShaderNodeMixShader'); a.inputs[0].default_value = amount; L(tr.outputs[0], a.inputs[1]); L(v.outputs[0], a.inputs[2])
    g = n.new('ShaderNodeBsdfGlossy'); g.inputs['Roughness'].default_value = rough
    f = n.new('ShaderNodeFresnel'); f.inputs[0].default_value = 1.45; k = n.new('ShaderNodeMath'); k.operation = 'MULTIPLY'; k.inputs[1].default_value = shine; L(f.outputs[0], k.inputs[0])
    o = n.new('ShaderNodeMixShader'); L(k.outputs[0], o.inputs[0]); L(a.outputs[0], o.inputs[1]); L(g.outputs[0], o.inputs[2]); L(o.outputs[0], n['Material Output'].inputs['Surface']); return m
A = M['size'][0]
yaw, pitch, dist, lens = math.radians(39), math.radians(19), 21, 50
S.render.film_transparent = True; S.view_settings.exposure = .5 if style == 'morning' else .08
if style == 'harbor':
    world(lin('#e6fbfc'), lin('#7fbac3'), lin('#1b4c58'), .7)
    box(A - .02, .24, glass(lin('#b4e2e8'), lin('#3f97a6'), .36))
    light('AREA', (5, 10, 9), 3600, lin('#d6fbff'), 4)                      # 背光：勾出輪廓
    light('AREA', (-5, -11, 13), 2900, lin('#fff4e6'), 3.2)                   # 主光
    light('AREA', (14, -7, 4), 900, lin('#dff8ff'), 5)                      # 右側補光
    light('AREA', (0, -5, -11), 260, lin('#49c6d6'), 8)                     # 海底反光
else:
    world(lin('#ffffff'), lin('#f4fafb'), lin('#dcecef'), 1.0)
    box(A - .02, .24, glass(lin('#ffffff'), lin('#ffffff'), .72))
    light('AREA', (-8, -8, 13), 2700, lin('#fff1dc'), 2.6); light('AREA', (8, 9, 7), 900, lin('#d3efff'), 5)
pitch = math.radians(21)

cam = bpy.data.cameras.new('cam'); co = bpy.data.objects.new('cam', cam); S.collection.objects.link(co); S.camera = co
d = Vector((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch)))
if wide: cam.lens = lens; cam.shift_x = -.215; cam.shift_y = 0.0; dist = 29 * A / 6
else: cam.lens = 46; cam.shift_x = -.2; dist = 27 * A / 6
co.location = d * dist; co.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
co.rotation_euler.rotate_axis('Z', math.radians(-4))
cam.dof.use_dof = True; cam.dof.focus_distance = dist - A * .62; cam.dof.aperture_fstop = .55
bpy.ops.render.render(write_still=True)
