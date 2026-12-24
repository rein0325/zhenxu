# Blender 建模的共用工具：三階色材質、髮束與布料、手勢、預覽圖。qin.py（始皇）與 avatar.py（分身）都用它。
import bpy, bmesh, sys, math, random
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

SRC, OUT, PART = sys.argv[sys.argv.index('--') + 1:][:3]  # poses 後面再加 back 是背面
random.seed(11)
PI = math.pi
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
scene = bpy.context.scene
V = Vector


# ======== 材質：三階色，可接「人皮／陶土」的圖案 ========
def srgb(h):
    f = lambda c: c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
    return (*(f((h >> s & 255) / 255) for s in (16, 8, 0)), 1)


LIGHT = V((-.5, -.62, .6)).normalized()


class Nodes:
    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        self.m.use_nodes = True
        self.t = self.m.node_tree
        self.t.nodes.clear()

    def new(self, kind, **kw):
        n = self.t.nodes.new('ShaderNode' + kind)
        for k, v in kw.items():
            setattr(n, k, v)
        return n

    def link(self, a, b):
        self.t.links.new(a, b)

    def math(self, op, a, b=None, clamp=False):
        n = self.new('Math', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                n.inputs[i].default_value = v
            else:
                self.link(v, n.inputs[i])
        return n.outputs[0]

    def mix(self, f, a, b):
        n = self.new('Mix', data_type='RGBA')
        for s, v in ((n.inputs[0], f), (n.inputs[6], a), (n.inputs[7], b)):
            if isinstance(v, (int, float, tuple)):
                s.default_value = v
            else:
                self.link(v, s)
        return n.outputs[2]

    def attr(self, name):
        return self.new('Attribute', attribute_name=name)

    def toon(self, color, tint=(.56, .47, .6), deep=(.33, .26, .4), cuts=(-.12, .2), shine=None, normal=None):
        geo = self.new('NewGeometry')
        dot = self.new('VectorMath', operation='DOT_PRODUCT')
        dot.inputs[1].default_value = LIGHT
        self.link(normal or geo.outputs['Normal'], dot.inputs[0])
        d = dot.outputs['Value']
        mul = lambda c: self._mul(color, c)
        col = self.mix(self.math('GREATER_THAN', d, cuts[0]), mul(deep), mul(tint))
        col = self.mix(self.math('GREATER_THAN', d, cuts[1]), col, color)
        if shine:
            col = self.mix(self.math('GREATER_THAN', d, shine[0]), col, srgb(shine[1]))
        return col

    def _mul(self, a, c):
        n = self.new('Mix', data_type='RGBA', blend_type='MULTIPLY')
        n.inputs[0].default_value = 1
        if isinstance(a, tuple):
            n.inputs[6].default_value = a
        else:
            self.link(a, n.inputs[6])
        n.inputs[7].default_value = (*c, 1)
        return n.outputs[2]

    def done(self, col):
        em, out = self.new('Emission'), self.new('OutputMaterial')
        if isinstance(col, tuple):
            em.inputs[0].default_value = col
        else:
            self.link(col, em.inputs[0])
        self.link(em.outputs[0], out.inputs[0])
        return self.m


GAME_MODE = PART == 'game'
MATS, COLOR = {}, {}  # COLOR 給遊戲匯出用


# ======== 幾何工具 ========
def obj(name, verts, faces, mat, line=.007, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.materials.append(MATS[mat] if isinstance(mat, str) else mat)
    me.polygons.foreach_set('use_smooth', [smooth] * len(me.polygons))
    me.update()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o['line'] = line
    return o


def join_faces(parts):
    vs, fs = [], []
    for v, f in parts:
        n = len(vs)
        vs += v
        fs += [tuple(i + n for i in q) for q in f]
    return vs, fs


def grid(rings, closed=True, caps=True):
    n = len(rings[0])
    fs = [(i * n + k, i * n + (k + 1) % n, (i + 1) * n + (k + 1) % n, (i + 1) * n + k) for i in range(len(rings) - 1) for k in range(n if closed else n - 1)]
    if caps and closed:
        fs += [tuple(reversed(range(n))), tuple(range((len(rings) - 1) * n, len(rings) * n))]
    return [V(p) for r in rings for p in r], fs


def bez(pts, n):  # Catmull-Rom 平滑曲線
    P = [V(p) for p in pts]
    P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    out = []
    for i in range(n):
        t = i / (n - 1) * (len(P) - 3)
        k = min(int(t), len(P) - 4)
        t -= k
        a, b, c, d = P[k:k + 4]
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out


def lock(pts, width, out=(0, -1, 0), n=14, thick=.34, root=.55, fat=.35, tip=1.7):
    """一束頭髮：剖面像柳葉，中段最寬、尾端收尖；out 是髮片朝外的方向"""
    P = bez(pts, n)
    rings = []
    for i, p in enumerate(P):
        t = i / (n - 1)
        d = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized()
        s = d.cross(V(out)).normalized()
        u = s.cross(d)
        w = width * ((root + (1 - root) * min(1, t / fat) ** .8) if t < fat else max(.012, (1 - ((t - fat) / (1 - fat)) ** tip)))
        rings.append([p - s * w, p - s * w * .5 + u * w * thick, p + u * w * thick * 1.35, p + s * w * .5 + u * w * thick, p + s * w, p - u * w * thick * .5])
    return grid(rings)


def tube(pts, r, sides=10, n=None):
    if GAME_MODE:
        sides = 4 if sides < 7 else 5 if sides < 8 else sides
    P = bez(pts, n) if n else [V(p) for p in pts]
    rad = r if callable(r) else (lambda t: r)
    rings, u = [], None
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        u = (u - d * u.dot(d)).normalized() if u else d.orthogonal().normalized()
        w = d.cross(u)
        q = rad(i / (len(P) - 1))
        rings.append([p + (u * math.cos(a) + w * math.sin(a)) * q for a in (2 * PI * k / sides for k in range(sides))])
    return grid(rings)


def ball(c, r, nu=12, nv=8):
    r = V(r) if hasattr(r, '__len__') else V((r, r, r))
    rings = [[V(c) + V((math.cos(t) * math.cos(a) * r.x, math.cos(t) * math.sin(a) * r.y, math.sin(t) * r.z)) for a in (2 * PI * k / nu for k in range(nu))] for t in (-PI / 2 * .98 + PI * .98 * j / nv for j in range(nv + 1))]
    return grid(rings)


def lathe(profile, rx=1, ry=1, c=(0, 0, 0), n=48):
    return grid([[V((c[0] + math.cos(a) * r * rx, c[1] + math.sin(a) * r * ry, c[2] + z)) for a in (2 * PI * k / n for k in range(n))] for r, z in profile])


def smooth_normals(me, times):
    """動畫臉的陰影要乾淨：法線先互相抹平再拿去算明暗，形狀不變"""
    nv = len(me.vertices)
    N = np.empty(nv * 3)
    me.vertices.foreach_get('normal', N)
    N = N.reshape(-1, 3)
    E_ = np.empty(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get('vertices', E_)
    a, b = E_.reshape(-1, 2).T
    for _ in range(times):
        S = N.copy()
        for q in range(3):
            S[:, q] += np.bincount(a, N[b, q], nv) + np.bincount(b, N[a, q], nv)
        N = S / np.maximum(np.linalg.norm(S, axis=1, keepdims=True), 1e-9)
    me.normals_split_custom_set_from_vertices(N.tolist())


def load(names, levels):
    with bpy.data.libraries.load(SRC) as (a, b):
        b.objects = names
    out = []
    for o in b.objects:
        scene.collection.objects.link(o)
    bpy.context.view_layer.update()
    for o in b.objects:
        for m in o.modifiers:
            if m.type == 'MULTIRES':  # 素材只存到第 1 層，再細分用平滑
                m.levels = m.render_levels = 1
        if levels > 1:
            s = o.modifiers.new('s', 'SUBSURF')
            s.levels = s.render_levels = levels - 1
    dg = bpy.context.evaluated_depsgraph_get()
    for o in b.objects:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        me.transform(o.matrix_world)
        out.append(me)
    for o in list(b.objects):
        bpy.data.objects.remove(o)
    return out


def coords(me):
    P = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', P)
    return P.reshape(-1, 3)


def put(me, P):
    me.vertices.foreach_set('co', P.ravel())
    me.update()


def attr(me, name, v):
    vec = v.ndim == 2
    a = me.attributes.new(name, 'FLOAT_VECTOR' if vec else 'FLOAT', 'POINT')
    a.data.foreach_set('vector' if vec else 'value', v.astype(np.float32).ravel())


def finish(name, me, mat, line):
    me.materials.clear()
    me.materials.append(mat)
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    o['line'] = line
    return o


def plate(c, n, w, h, t=.035, up=(0, 0, 1)):
    """一片微凸的甲片，上緣平、下緣圓"""
    n = V(n).normalized()
    s = V(up).cross(n).normalized()
    u = n.cross(s)
    out = [(-1, 1), (1, 1), (1, -.45), (.72, -.86), (0, -1), (-.72, -.86), (-1, -.45)]
    f = lambda k, d: [V(c) + s * x * w / 2 * k + u * y * h / 2 * k + n * d for x, y in out]
    return grid([f(1, -t), f(1, t * .4), f(.8, t)])


def drape(x, t, n, seed):
    """布的皺褶：0 是谷、1 是脊。脊窄谷寬、寬窄不一，越往下越深，偶爾兩道併成一道"""
    x = x + .35 / n * math.sin(x * 7 + seed) + .2 / n * math.sin(x * 17 + seed * 2 + t * 1.5)
    big = abs(math.sin(PI * n * x + .35 * math.sin(t * 3 + seed))) ** 1.5
    small = abs(math.sin(PI * n * 2 * x + 1 + seed)) ** 2 * max(0, t - .35)
    return big * (.72 + .28 * math.sin(x * 11 + seed)) + .45 * small


def sheet(name, rows, mat, inner, thick=.05, line=.007):
    """有厚度、內外不同色的布"""
    o = obj(name, *grid(rows, closed=False, caps=False), mat, line)
    o.data.materials.append(MATS[inner])
    if all((V(r[0]) - V(r[-1])).length < 1e-4 for r in rows):  # 捲成筒的布（袖子）：縫起來，接縫才不會有一條描邊
        b = bmesh.new()
        b.from_mesh(o.data)
        bmesh.ops.remove_doubles(b, verts=b.verts[:], dist=1e-4)
        b.to_mesh(o.data)
        b.free()
    m = o.modifiers.new('thick', 'SOLIDIFY')
    m.thickness, m.offset, m.material_offset = thick, -1, 1
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear()
    o.data = me
    return o

# ======== 手：量好指節位置，彎成指定的姿勢 ========
J = dict(pinky=((1388, 415), (1368, 478), (1355, 525), (1347, 572)), ring=((1427, 418), (1427, 515), (1428, 570), (1432, 632)), middle=((1475, 420), (1484, 525), (1491, 590), (1498, 656)),
         index=((1527, 418), (1555, 512), (1567, 568), (1577, 622)), thumb=((1530, 275), (1590, 335), (1624, 392), (1656, 450)))


def hand_shape(bend, thumb, spread, stretch=1.0, soft=8, flat_=False):
    """bend：每根手指三節的累積彎曲角度；thumb：拇指三節的方向；spread：張開程度；stretch：手指加長"""
    me, = load(['Hand  - Realistic'], 3)
    P = coords(me)
    joints = {}
    for f, pts in J.items():
        joints[f] = []
        for x, z in pts:  # 量測圖的像素 → 座標，深度取附近網格的中間
            x, z = 1.4235 + (x - 1500) * .000457, .29 - (z - 350) * .000457
            near = np.hypot(P[:, 0] - x, P[:, 2] - z) < .011
            y = (P[near, 1].min() + P[near, 1].max()) / 2 if near.any() else .025
            joints[f].append(np.array((x, y, z)))
    # 權重：每個頂點找最近的骨節，關節附近漸變
    segs = [('palm', 0, np.array((1.43, .012, .43)), np.array((1.43, .012, .30)))]
    segs += [('palm', 0, np.array((1.43, .012, .30)), joints[f][0]) for f in J if f != 'thumb']
    segs += [(f, i, joints[f][i], joints[f][i + 1]) for f in J for i in range(3)]
    D = []
    for f, i, a, b in segs:
        t = np.clip(((P - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
        D.append(np.linalg.norm(P - a - t[:, None] * (b - a), axis=1))
    D = np.array(D)
    best = D.argmin(0)
    keys = [(s[0], s[1]) for s in segs]
    uniq = list(dict.fromkeys(keys))
    W = np.zeros((len(uniq), len(P)))
    for i, k in enumerate(keys):
        W[uniq.index(k)] = np.maximum(W[uniq.index(k)], best == i)
    E_ = np.empty(len(me.edges) * 2, dtype=np.int64)
    me.edges.foreach_get('vertices', E_)
    a, b = E_.reshape(-1, 2).T
    deg = np.bincount(a, minlength=len(P)) + np.bincount(b, minlength=len(P))
    for _ in range(30):
        W = np.array([.4 * w + .6 * (np.bincount(a, w[b], len(P)) + np.bincount(b, w[a], len(P))) / deg for w in W])
    W /= W.sum(0)

    T = {('palm', 0): (np.eye(3), np.zeros(3))}
    tips = {}
    for f in J:
        pos = joints[f][0].copy()
        for i in range(3):
            d0 = joints[f][i + 1] - joints[f][i]
            L = np.linalg.norm(d0)
            if f == 'thumb':
                tgt = V(thumb[i]).normalized()
            else:
                th = math.radians(bend[f][i])
                splay = (d0[0] / L) * spread
                tgt = V((splay if flat_ else splay * abs(math.cos(th)), math.sin(th), -math.cos(th))).normalized()
            rest = V(d0 / L)
            if f == 'thumb':
                R = np.array(rest.rotation_difference(tgt).to_matrix())
            else:  # 先把手指轉回正下方，再繞關節軸彎，避免扭轉
                flat = V((0, 0, -1))
                th = math.atan2(tgt.y, -tgt.z)
                R1 = rest.rotation_difference(flat).to_matrix()
                R2 = Matrix.Rotation(th, 3, 'X')
                R3 = (R2 @ flat).rotation_difference(tgt).to_matrix()
                R = np.array(R3 @ R2 @ R1)
            k = stretch
            S = np.eye(3) + (k - 1) * np.outer(d0 / L, d0 / L)
            R = R @ S
            T[(f, i)] = (R, pos - R @ joints[f][i])
            pos = pos + np.array(tgt) * L * k
        tips[f] = (pos, np.array(tgt))
    Q = np.zeros_like(P)
    for w, k in zip(W, uniq):
        R, t = T[k]
        Q += w[:, None] * (P @ R.T + t)
    for _ in range(soft):  # 握拳時手指根部容易塌，抹順一點
        A_ = np.array([np.bincount(a, Q[b, q], len(P)) + np.bincount(b, Q[a, q], len(P)) for q in range(3)]).T / deg[:, None]
        Q += .35 * (A_ - Q)
    org = np.array((1.43, .012, .36))
    return me, P, Q, W, uniq, joints, tips, org


def render(shots, lines=None, before=None, cols=99):
    inks = {}

    def ink_of(c):  # 描邊顏色：預設近黑，零件可以自己指定 o['ink']
        if c not in inks:
            ink = inks[c] = bpy.data.materials.new('outline')
            ink.use_nodes = True
            ink.use_backface_culling = True
            nt = ink.node_tree
            nt.nodes.clear()
            out, em = nt.nodes.new('ShaderNodeOutputMaterial'), nt.nodes.new('ShaderNodeEmission')
            em.inputs[0].default_value = srgb(c)
            nt.links.new(em.outputs[0], out.inputs[0])
        return inks[c]
    tris = 0
    for o in list(scene.objects):
        if o.type != 'MESH':
            continue
        n = sum(len(p.vertices) - 2 for p in o.data.polygons)
        tris += n
        print('PART', o.name, n)
        if o['line']:
            slot = len(o.data.materials)
            o.data.materials.append(ink_of(o.get('ink', 0x0c0a10)))
            m = o.modifiers.new('outline', 'SOLIDIFY')
            m.name = 'outline'
            m.thickness, m.offset, m.use_flip_normals, m.material_offset, m.use_rim = o['line'], 1, True, slot, False
    print('TRIANGLES', tris)
    names = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    scene.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in names else 'BLENDER_EEVEE'
    scene.view_settings.view_transform = 'Standard'
    scene.world = bpy.data.worlds.new('w')
    scene.world.use_nodes = True
    bg = next(n for n in scene.world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = srgb(0x59636b)
    cam = bpy.data.cameras.new('c')
    cam.type = 'ORTHO'
    co = bpy.data.objects.new('c', cam)
    scene.collection.objects.link(co)
    scene.camera = co
    A = []
    for i, (t, yaw, pitch, s, w, h, *eye) in enumerate(shots):
        d = V((math.sin(yaw) * math.cos(pitch), -math.cos(yaw) * math.cos(pitch), math.sin(pitch)))
        co.location, co.rotation_euler, cam.ortho_scale = V(t) + d * 12, (-d).to_track_quat('-Z', 'Y').to_euler(), s
        cam.type = 'PERSP' if eye else 'ORTHO'
        if before:
            before(i)
        if eye:
            co.location, cam.angle = V(eye[0]), s
            co.rotation_euler = (V(t) - V(eye[0])).to_track_quat('-Z', 'Y').to_euler()
        for o in scene.objects:
            if lines and o.get('line'):
                o.modifiers['outline'].thickness = o['line'] * lines[i]
        scene.render.resolution_x, scene.render.resolution_y = w, h
        scene.render.filepath = f'{OUT[:-4]}_{i}.png'
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(scene.render.filepath)
        px = np.empty(w * h * 4, dtype=np.float32)
        im.pixels.foreach_get(px)
        A.append(px.reshape(h, w, 4))
    s = np.concatenate([np.concatenate(A[r:r + cols], 1) for r in range(0, len(A), cols)][::-1], 0)
    im = bpy.data.images.new('s', s.shape[1], s.shape[0])
    im.pixels.foreach_set(s.ravel())
    im.filepath_raw, im.file_format = OUT, 'PNG'
    im.save()
