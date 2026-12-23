# 始皇第二版：頭、雙手與全身。底模是 Blender 官方的 Human Base Meshes（CC0），在這裡改雕。
# 用法：blender -b --factory-startup --disable-autoexec -P tools/blender/qin.py -- <底模.blend> <輸出.png> <head|hands|body|poses>
# 匯出遊戲用的模型：最後改成 <底模.blend> models/boss_qin.glb game（減面與烘焙在 export_game.py，約 1.5 分鐘）
# 單位：身高 1 的十分之一（下巴 z=0、眼睛 z=0.8、頭頂 z=1.57），面向 -Y。
import bpy, sys, math, random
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

    def toon(self, color, tint=(.56, .47, .6), deep=(.33, .26, .4), cuts=(-.12, .2), shine=None):
        geo = self.new('NewGeometry')
        dot = self.new('VectorMath', operation='DOT_PRODUCT')
        dot.inputs[1].default_value = LIGHT
        self.link(geo.outputs['Normal'], dot.inputs[0])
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


MATS, COLOR = {}, {}  # COLOR 給遊戲匯出用
GAME_MODE = PART == 'game'
for n, c, sh in (('robe', 0x2b2838, None), ('lining', 0x86202a, None), ('gold', 0xe3a83a, (.86, 0xffe39a)), ('hair', 0x2a2731, (.9, 0x5a5870)), ('cap', 0x201d29, None),
                 ('bead', 0xe9f1ea, None), ('beadRed', 0xb52a32, None), ('bronze', 0x5f9079, (.88, 0xb4dcc4)), ('leather', 0x3a2a2c, None), ('steel', 0x36534b, (.88, 0x7fb09c)), ('edge', 0xa3cdb6, (.84, 0xf0fff6)), ('blood', 0x6e0a12, (.84, 0xb32a2c)), ('cape', 0x66141d, None), ('white', 0xeee9e2, None)):
    k = Nodes(n)
    COLOR[n] = srgb(c)
    MATS[n] = k.done(k.toon(srgb(c), shine=sh))
for n, c in (('jade', 0x6dffd0), ('jadeDeep', 0x1fa883), ('ink', 0x0c0a10), ('glow', 0xe6fff6), ('eyeDeep', 0x3a060b), ('eyeRed', 0xa80f1b), ('eyeCore', 0xff7a5c), ('rune', 0x8e0b15)):
    COLOR[n] = srgb(c)
    MATS[n] = Nodes(n).done(srgb(c))


def body_material(name, scale=2.6, flat=False):  # flat：不含陰影，烘焙貼圖用
    """side > 0 是陶土（有龜裂、玉光），side < 0 是人皮；lip、fold 是畫上去的唇色與皺紋"""
    k = Nodes(name)
    side = k.attr('side').outputs['Fac']
    tc = k.attr('rest').outputs['Vector']
    lip = k.math('GREATER_THAN', k.attr('lip').outputs['Fac'], 0)
    fold = k.math('GREATER_THAN', k.attr('fold').outputs['Fac'], 0)
    noise = k.new('TexNoise')
    noise.inputs['Scale'].default_value = 5
    k.link(tc, noise.inputs['Vector'])
    warp = k.new('VectorMath', operation='MULTIPLY_ADD')
    k.link(noise.outputs['Color'], warp.inputs[0])
    warp.inputs[1].default_value = (.16,) * 3
    k.link(tc, warp.inputs[2])
    vor = k.new('TexVoronoi', feature='DISTANCE_TO_EDGE')
    vor.inputs['Scale'].default_value = scale
    k.link(warp.outputs[0], vor.inputs['Vector'])
    cell = k.new('TexVoronoi', feature='F1')
    cell.inputs['Scale'].default_value = scale
    k.link(warp.outputs[0], cell.inputs['Vector'])
    tone = k.math('LESS_THAN', cell.outputs['Distance'], .16)
    clay = k.mix(k.math('GREATER_THAN', noise.outputs['Fac'], .56), srgb(0xb58f70), srgb(0xa47d60))
    clay = k.mix(k.math('MULTIPLY', tone, .35), clay, srgb(0xc9a583))
    skin = k.mix(lip, srgb(0xe2bb9e), srgb(0xb87a6a))
    skin = k.mix(fold, skin, srgb(0xb07f70))
    clay = k.mix(k.math('MULTIPLY', lip, .8), clay, srgb(0x7a5342))
    base = k.mix(k.math('GREATER_THAN', side, 0), skin, clay)
    col = base if flat else k.toon(base, cuts=(-.2, .12))
    d = vor.outputs['Distance']
    on = k.math('GREATER_THAN', side, .01)
    near = k.math('SUBTRACT', 1, k.math('MULTIPLY', side, 2.0), True)   # 離交界越近裂得越開
    wide = k.math('ADD', .009, k.math('MULTIPLY', near, .032))
    dark = k.math('MULTIPLY', on, k.math('LESS_THAN', d, wide))
    lit = k.math('MULTIPLY', on, k.math('LESS_THAN', d, k.math('SUBTRACT', k.math('MULTIPLY', wide, .62), .006)))
    seam = k.math('ABSOLUTE', side)
    dark = k.math('MAXIMUM', dark, k.math('LESS_THAN', seam, .021))
    lit = k.math('MAXIMUM', lit, k.math('LESS_THAN', seam, .010))
    col = k.mix(dark, col, srgb(0x1c0406))
    return k.done(k.mix(lit, col, srgb(0x8e0b15)))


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


def lock(pts, width, out=(0, -1, 0), n=14, thick=.34, root=.55, fat=.35):
    """一束頭髮：剖面像柳葉，中段最寬、尾端收尖；out 是髮片朝外的方向"""
    P = bez(pts, n)
    rings = []
    for i, p in enumerate(P):
        t = i / (n - 1)
        d = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized()
        s = d.cross(V(out)).normalized()
        u = s.cross(d)
        w = width * ((root + (1 - root) * min(1, t / fat) ** .8) if t < fat else max(.012, (1 - ((t - fat) / (1 - fat)) ** 1.7)))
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


SKIN = body_material('body')
K = 6.8


# ======== 頭 ========
def head(torso=None):
    me, *_ = load(['GEO-head_animation_realistic'], 2)
    P = (coords(me) - (1.4627, -.045, .649)) * K
    EYE = np.array((.22, -.55, .796))

    def g(c, r):  # 左右對稱的筆刷範圍
        r = np.broadcast_to(np.array(r, float), 3)
        A = P.copy()
        A[:, 0] = np.abs(A[:, 0])
        return np.exp(-(((A - c) / r) ** 2).sum(1))

    sx = np.tanh(P[:, 0] / .04)

    def push(c, r, d):
        w = g(c, r)
        P[:, 0] += w * d[0] * sx
        P[:, 1] += w * d[1]
        P[:, 2] += w * d[2]

    # 眼睛放大、眼尾上挑
    A = np.abs(P[:, 0])
    rr = np.sqrt((A - EYE[0]) ** 2 + ((P[:, 2] - EYE[2]) * 1.2) ** 2)
    w = np.clip((.27 - rr) / .13, 0, 1) * (P[:, 1] < -.2)
    w = w * w * (3 - 2 * w)
    dx, dz = A - EYE[0], P[:, 2] - EYE[2]
    P[:, 0] += w * dx * .2 * np.sign(P[:, 0])
    P[:, 2] += w * (dz * .12 + dx * .2)
    # 臉型：長、方、瘦
    low = np.clip((.8 - P[:, 2]) / .8, 0, 1) * np.clip((P[:, 2] + .35) / .35, 0, 1)
    P[:, 2] -= low * .06
    push((.15, -.68, .93), (.13, .2, .075), (0, -.05, -.05))      # 眉頭壓低
    push((.33, -.55, .97), (.13, .2, .08), (0, -.03, .02))
    push((.37, -.42, .60), (.13, .2, .1), (.03, -.045, .01))       # 顴骨
    push((.34, -.42, .33), (.14, .25, .14), (-.05, .05, 0))        # 凹頰
    push((.38, -.05, .16), (.16, .25, .15), (.06, -.02, -.03))     # 下顎角
    push((.08, -.62, .03), (.13, .2, .1), (.03, -.06, -.03))       # 下巴
    push((0, -.72, .72), (.05, .2, .16), (0, -.04, 0))             # 鼻樑
    push((.17, -.62, .29), (.07, .15, .05), (0, .01, -.03))        # 嘴角下壓
    nw = g((.09, -.7, .52), (.09, .2, .08))
    P[:, 0] *= 1 - .16 * nw
    # 陶土側的外殼略厚
    Z = [1.7, 1.42, 1.30, 1.16, 1.05, .93, .84, .70, .60, .50, .40, .30, .19, .08, -.05, -.2, -.36, -.6, -1.2]
    X = [.10, .02, .14, .01, .11, -.02, .05, -.035, .05, -.03, .06, -.02, .08, .0, .09, -.03, .1, .02, .1]
    side = P[:, 0] - np.interp(-P[:, 2], [-z for z in Z], X)
    put(me, P)
    N = np.empty(len(P) * 3)
    me.vertices.foreach_get('normal', N)
    lid = np.clip((rr - .13) / .1, 0, 1)
    P += N.reshape(-1, 3) * (np.clip(side / .025, 0, 1) * .014 * lid)[:, None]
    put(me, P)
    attr(me, 'side', side)
    attr(me, 'rest', P)
    lipd = ((P[:, 0] / .165) ** 2 + ((P[:, 2] - .262 + .25 * P[:, 0] ** 2) / .048) ** 2)
    attr(me, 'lip', np.where(P[:, 1] < -.5, 1 - lipd, -1.))
    # 法令紋與眼下的陰影
    A = np.abs(P[:, 0])
    t = np.clip((.5 - P[:, 2]) / .22, 0, 1)
    fold = .010 * np.sin(np.clip(t, .001, .999) * PI) - np.abs(A - (.135 + .085 * t ** .8))
    attr(me, 'fold', np.where(P[:, 1] < -.35, fold, -1.) * 100)
    bvh = BVHTree.FromPolygons([tuple(p) for p in P], [tuple(f.vertices) for f in me.polygons])
    faces = [tuple(f.vertices) for f in me.polygons]
    Nv = np.array([tuple(v.normal) for v in me.vertices])
    # 只留到脖子根部；肩膀另外做成衣服
    smooth_normals(me, 26)
    finish('head', me, SKIN, .0075)

    def front(x, z, lift=0.0):  # 從正前方投到臉上
        h = bvh.ray_cast(V((x, -3, z)), V((0, 1, 0)))
        return (h[0] + h[1] * lift) if h[0] else V((x, -.4, z))

    # 眼球：照眼窩放，虹膜畫成動畫眼
    for s in (-1, 1):
        c = V((s * .22, -.5385, .796))
        R = .098
        obj('eyeball', *ball(c, R, 32, 24), 'white' if s < 0 else 'eyeDeep', 0)

        def disc(r, x, z, mat, lift, ry=None):
            pts = [V((c.x + x, c.y - math.sqrt(max(R * R - x * x - z * z, 0)) - lift, c.z + z))]
            for a in (2 * PI * i / 28 for i in range(28)):
                px, pz = x + math.cos(a) * r, z + math.sin(a) * (ry or r)
                pts.append(V((c.x + px, c.y - math.sqrt(max(R * R - px * px - pz * pz, 0)) - lift, c.z + pz)))
            obj('iris', pts, [(0, i + 1, (i + 1) % 28 + 1) for i in range(28)], mat, 0)
        ix = -s * .008
        if s < 0:
            disc(.047, ix, .006, 'ink', .002)
            k = Nodes('amber')
            COLOR['amber'] = srgb(0xb57a22)
            MATS['amber'] = k.done(srgb(0xb57a22))
            disc(.040, ix, .004, 'amber', .003)
            disc(.021, ix, .006, 'ink', .004, .026)
            disc(.0105, ix - .016, .024, 'white', .005)
        else:
            disc(.05, ix, .004, 'eyeRed', .002)
            disc(.02, ix, .004, 'eyeCore', .003)
        # 眼線：由正前方掃描，找出眼球露出來的上下緣
        ball_bvh = BVHTree.FromPolygons(*ball(c, R, 32, 24))
        up, dn = [], []
        for i in range(25):
            x = c.x + (-.125 + .25 * i / 24)
            zs = []
            for j in range(90):
                z = c.z - .1 + .2 * j / 89
                b = ball_bvh.ray_cast(V((x, -3, z)), V((0, 1, 0)))
                f = bvh.ray_cast(V((x, -3, z)), V((0, 1, 0)))
                if b[0] and (not f[0] or b[0].y < f[0].y):
                    zs.append(z)
            if zs:
                up.append((x, max(zs)))
                dn.append((x, min(zs)))
        if len(up) > 5:
            if s < 0:
                up.reverse()
                dn.reverse()  # 一律從鼻側排到眼尾
            pu = [front(x, z + .006, .008) for x, z in up]
            e = pu[-1]
            pu += [e + V((s * .03, .02, .018)), e + V((s * .062, .05, .045))]
            obj('lash', *tube(pu, lambda t: .004 + .0135 * math.sin(PI * min(1, t * .9 + .06)) ** .8, 8, 26), 'ink', 0)
            obj('lash', *tube([front(x, z - .003, .003) for x, z in dn], lambda t: .001 + .0045 * math.sin(PI * t), 6, 18), 'ink', 0)
            print('EYE', s, len(up), [round(v, 3) for v in (up[0][0], up[-1][0], max(z for _, z in up), min(z for _, z in dn))])
        # 眉毛：一根根短毛疊成劍眉
        parts = []
        for i in range(17):
            t = i / 16
            x, z = .055 + .33 * t, .885 + .17 * t - .035 * t * t
            ln = .13 - .035 * t
            ang = .95 - .72 * min(1, t * 2.2) + .12 * t
            a = front(s * x, z - .022 * (1 - t), .012)
            b = front(s * (x + math.cos(ang) * ln * .55), z + math.sin(ang) * ln * .55, .026)
            d = front(s * (x + math.cos(ang * .75) * ln), z + math.sin(ang * .75) * ln * .95, .016)
            parts.append(lock([a, b, d], .023 * (1 - .55 * t), n=7, root=.7))
        obj('brow', *join_faces(parts), 'hair', .005)

    # ---- 鬍子 ----
    parts = []
    for s in (-1, 1):  # 八字鬚：從人中往兩側再垂下
        for i in range(9):
            t = i / 8
            r = front(s * (.022 + .10 * t), .372 - .035 * t, .004)
            x = .17 + .10 * t - .03 * random.random()
            e = V((s * (.30 - .13 * (1 - t) + random.uniform(-.015, .015)), -.66 - .04 * t, -.22 - .30 * t * (1 - .3 * t) - .1 * random.random()))
            parts.append(lock([r, front(s * (x * .72), .335 - .02 * t, .05), front(s * x * 1.05, .21, .06) + V((0, -.01, 0)), (r + e) * .5 + V((s * .13, -.05, -.08)), e], .034 - .008 * t, n=16, root=.6))
    obj('moustache', *join_faces(parts), 'hair', .006)
    parts = []
    for row, (z, cnt, spread) in enumerate(((.145, 5, .075), (.07, 9, .17), (.0, 11, .23), (-.055, 9, .19))):
        for i in range(cnt):
            u = (i / (cnt - 1) * 2 - 1)
            x = u * spread
            r = front(x, z + .045 * u * u, .0) if row < 3 else V((x, -.50, z))
            ln = (.95 - .42 * abs(u) ** 1.4) * (.75 + .1 * row) + random.uniform(-.08, .05)
            e = V((x * .45 + random.uniform(-.03, .03), -.80 + .05 * row + .06 * abs(u), z - ln))
            m1 = r + V((u * .035, -.085 + .02 * row, -.12))
            m2 = r.lerp(e, .55) + V((u * .05 + .02 * math.sin(i * 2.1), -.055, .02))
            parts.append(lock([r + V((0, .03, .02)), m1, m2, e], .052 - .012 * abs(u), n=16, root=.55))
    obj('beard', *join_faces(parts), 'hair', .006)

    # ---- 頭髮：貼著頭皮的底層，加上往後梳的髮束、鬢髮與垂髮 ----
    def hairline(p):  # >0 是頭髮範圍
        x, y, z = abs(p[0]), p[1], p[2]
        if y > .1:
            return z + .12
        front_z = 1.24 - .22 * max(0, x - .25) / .25
        if x > .40:
            front_z = min(front_z, 1.02 - max(0, y + .42) * 1.5)
        return z - front_z
    keep = np.array([hairline(p) for p in P])
    ears = (np.abs(P[:, 0]) > .5) & (P[:, 2] < .92) & (P[:, 2] > .3) & (P[:, 1] < .16)
    keep[ears] = -1
    use = [f for f in faces if all(keep[i] > 0 for i in f)]
    ids = sorted({i for f in use for i in f})
    m = {i: k for k, i in enumerate(ids)}
    obj('scalp', [V(P[i]) + V(Nv[i]) * (.012 + .03 * min(1, keep[i] * 4)) for i in ids], [tuple(m[i] for i in f) for f in use], 'hair', .007)
    parts = []
    near = lambda p, lift: (lambda h: h[0] + h[1] * lift)(bvh.find_nearest(V(p)))
    for i in range(19):  # 前額往上梳進冠裡
        u = i / 18 * 2 - 1
        x = u * .47
        z = 1.225 - .2 * max(0, abs(x) - .25) / .25
        a = front(x, z, .004)
        parts.append(lock([a, near(a + V((x * .05, .06, .10)), .055), near(a + V((-x * .02, .16, .2)), .05), near(a + V((-x * .2, .36, .32)), .03)], .046, out=(x * .8, -1, .5), n=9, root=.35, fat=.45))
    for s in (-1, 1):  # 兩側往後梳
        for i in range(9):
            z = 1.05 - i * .035
            a = near((s * .5, -.30 + i * .035, z), .006)
            parts.append(lock([a, near(a + V((s * .02, .14, .035)), .06), near(a + V((0, .34, .06)), .06), near(a + V((-s * .06, .62, .02)), .04)], .05, out=(s, -.1, .15), n=11, root=.35))
        for i in range(5):  # 鬢髮：垂在耳前
            a = near((s * .5, -.30 + i * .04, 1.0), .015)
            ln = 1.45 - .16 * abs(i - 2) - .1 * random.random()
            parts.append(lock([a, V((s * (.565 + .01 * i), -.33 + i * .035, .72)), V((s * (.56 + .02 * i), -.37 + i * .04, .25)), V((s * (.47 + .035 * i), -.42 + i * .05, 1.0 - ln))], .05, out=(s, -.7, 0), n=16, root=.5))
    for i in range(23):  # 背後長髮
        t = i / 22 * 2 - 1
        a = near((t * .62, .45 + .2 * (1 - t * t), .55), .02)
        parts.append(lock([a, a + V((t * .06, .10, -.35)), V((t * .72, .42 + .13 * (1 - t * t), -.45)), V((t * .74 + random.uniform(-.04, .04), .50, -.62 - random.random() * .12))], .085, out=(t * 1.2, 1, 0), n=14, root=.7))
    obj('hair', *join_faces(parts), 'hair', .006)

    # ---- 冕旒 ----
    cy = .02
    obj('cap', *lathe([(.50, 1.30), (.535, 1.33), (.53, 1.5), (.50, 1.72), (.44, 1.80), (.1, 1.82)], 1, 1.16, (0, cy, 0)), 'cap')
    obj('band', *lathe([(.52, 1.27), (.565, 1.275), (.582, 1.295), (.57, 1.315), (.566, 1.39), (.582, 1.41), (.565, 1.432), (.52, 1.435)], 1, 1.17, (0, cy, 0), 64), 'gold')
    fy = cy - .582 * 1.17
    # 正面金飾：雲紋火焰托著玉
    parts = []
    for s in (-1, 1):
        parts += [lock([(s * .02, fy - .02, 1.29), (s * .13, fy - .015, 1.30), (s * .20, fy + .03, 1.40), (s * .13, fy + .01, 1.50)], .035, n=12, thick=.6),
                  lock([(s * .02, fy - .02, 1.40), (s * .09, fy - .025, 1.47), (s * .075, fy - .01, 1.60)], .032, n=10, thick=.6)]
    parts.append(lock([(0, fy - .02, 1.42), (0, fy - .03, 1.55), (0, fy, 1.70)], .04, n=10, thick=.6))
    obj('ornament', *join_faces(parts), 'gold', .006)
    obj('ring', *ball((0, fy - .02, 1.355), (.068, .03, .085), 20, 12), 'gold')
    obj('gem', *ball((0, fy - .04, 1.355), (.046, .03, .062), 16, 10), 'jade', 0)
    obj('gem2', *ball((-.014, fy - .064, 1.378), (.012, .008, .017), 10, 6), 'glow', 0)
    # 冕板：前圓後方、中間微拱、包金邊
    W, F, Bk, H = .80, -1.28, 1.18, 1.93
    outline = [(-W, Bk), (-W, F + .30)] + [(-W + .30 * (1 - math.cos(a)), F + .30 - .30 * math.sin(a)) for a in (PI / 2 * i / 7 for i in range(1, 8))]
    outline += [(-x, y) for x, y in reversed(outline)]
    lift = lambda x, y: H + .07 * (1 - (x / W) ** 2) + y * .075
    prof = [(.90, -.045), (1.0, -.035), (1.0, .03), (.90, .045)]
    rings = [[V((x * k, (y + .05) * k - .05, lift(x * k, y) + dz)) for x, y in outline] for k, dz in prof]
    vs, fs = grid(rings, caps=False)
    n = len(outline)
    for base, dz, flip in ((0, -.045, True), (3 * n, .045, False)):  # 上下面收成一條中脊
        mid = len(vs)
        vs += [V((0, (y + .05) * .9 - .05, lift(0, y) + dz)) for _, y in outline]
        for i in range(n):
            j = (i + 1) % n
            q = (base + i, base + j, mid + j, mid + i)
            fs.append(q[::-1] if flip else q)
    b = obj('board', vs, fs, 'cap')
    b.modifiers.new('n', 'EDGE_SPLIT').split_angle = .6
    loop = [V((x * 1.005, y, lift(x, y))) for x, y in outline]
    dense = [p.lerp(q, k / 4) for p, q in zip(loop, loop[1:] + loop[:1]) for k in range(4)]
    dense.append(dense[0])
    obj('trim', *tube(dense, .045, 8), 'gold')
    strings, white, red = [], [], []
    for f in (0, 1):
        for i in range(12):
            u = (i / 11 * 2 - 1) * .88
            x = u * W
            y = (F + .07 + .24 * max(0, abs(u) - .62) ** 1.5 * 3) if not f else Bk - .07
            z0 = lift(x, y) - .05
            cnt = (6 if abs(u) > .55 else 5) if not f else 9
            strings.append(tube([(x, y, z0), (x, y, z0 - cnt * .108 - .02)], .006, 5))
            for k in range(cnt):
                (red if k % 3 == 2 else white).append(ball((x, y, z0 - .07 - k * .108), (.041, .041, .045), 8, 5))
    obj('strings', *join_faces(strings), 'gold', 0)
    obj('beads', *join_faces(white), 'bead', .005)
    obj('beadsRed', *join_faces(red), 'beadRed', .005)
    # 髮簪與垂下的紅纓
    obj('pin', *tube([(-.86, cy, 1.52), (.86, cy, 1.52)], .035, 12), 'gold')
    for s in (-1, 1):
        obj('pinend', *ball((s * .88, cy, 1.52), (.05, .075, .075), 16, 10), 'jade')
        obj('cord', *tube([(s * .78, cy - .02, 1.5), (s * .80, -.12, 1.0), (s * .74, -.25, .45), (s * .70, -.33, .02)], .02, 8, 20), 'beadRed')
        obj('knot', *ball((s * .70, -.335, -.02), (.045, .045, .06), 12, 8), 'gold')
        obj('tassel', *join_faces([lock([(s * .70 + dx * .3, -.335, -.06), (s * .70 + dx, -.34, -.22), (s * .70 + dx * 1.3, -.33, -.46)], .028, n=8) for dx in (-.035, -.012, .012, .035)]), 'beadRed', .005)

    # ---- 肩頸的衣服：由身體表面往外長，貼身不直筒 ----
    use = [f for f in faces if all(P[i][2] < -.30 - .22 * max(0, -P[i][1] + .1) for i in f)]
    ids = sorted({i for f in use for i in f})
    m = {i: k for k, i in enumerate(ids)}
    rv, rf = [V(P[i]) + V(Nv[i]) * .06 for i in ids], [tuple(m[i] for i in f) for f in use]
    obj('robe', rv, rf, 'robe')
    if torso:
        rv, rf = join_faces([(rv, rf), torso])
    rb = BVHTree.FromPolygons(rv, rf)
    for s, up in ((-1, .0), (1, .045)):  # 右衽：角色左邊的衣襟壓在上面
        P2 = bez([(0, .46, -.10), (s * .36, .34, -.14), (s * .50, .04, -.27), (s * .40, -.18, -.50), (s * .17, -.34, -.76), (-s * .10, -.40, -1.02)] + ([(-s * .42, -.8, -1.55), (-s * .60, -.8, -2.35)] if torso and s > 0 else []), 30)
        for i, q in enumerate(P2):
            if torso:  # 由外往身體中心投影，貼在最外層的衣服上
                if q.z < -.42:
                    d = V((q.x, q.y - .22, 0)).normalized()
                    h = rb.ray_cast(V((0, .22, q.z)) + d * 5, -d)
                    if h[0]:
                        P2[i] = q.lerp(h[0] + d * .05, min(1, (-.42 - q.z) / .18))
            else:
                h = rb.find_nearest(q)
                P2[i] = q.lerp(h[0] + h[1] * .03, min(1, max(0, (i - 8) / 8)))
        P2 = bez(P2[::4] + [P2[-1]], 30)
        for mat, off, wd, th in (('lining', .0, .165 if torso else .115, .028), ('gold', .175 if torso else .122, .026, .036)):
            rings = []
            for i, p in enumerate(P2):
                d = (P2[min(i + 1, 29)] - P2[max(i - 1, 0)]).normalized()
                o_ = V((p.x, p.y - .1, .18)).normalized()
                w_ = d.cross(o_).normalized() * -s
                q = p + w_ * off + o_ * up
                rings.append([q - w_ * wd - o_ * th, q - w_ * wd + o_ * th * .6, q + o_ * th * 1.3, q + w_ * wd + o_ * th * .6, q + w_ * wd - o_ * th])
            obj('collar', *grid(rings), mat)


# ======== 手 ========
J = dict(pinky=((1388, 415), (1368, 478), (1355, 525), (1347, 572)), ring=((1427, 418), (1427, 515), (1428, 570), (1432, 632)), middle=((1475, 420), (1484, 525), (1491, 590), (1498, 656)),
         index=((1527, 418), (1555, 512), (1567, 568), (1577, 622)), thumb=((1530, 275), (1590, 335), (1624, 392), (1656, 450)))


def hand(kind, place, turn):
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

    claw = kind == 'claw'
    # 累積彎曲角度（度）、往中間併攏的角度、長度倍率
    bend = dict(index=(68, 160, 212), middle=(72, 166, 220), ring=(76, 170, 224), pinky=(78, 172, 226)) if not claw else dict(index=(-8, 42, 74), middle=(-2, 46, 80), ring=(6, 54, 86), pinky=(12, 60, 92))
    T = {('palm', 0): (np.eye(3), np.zeros(3))}
    tips = {}
    for f in J:
        pos = joints[f][0].copy()
        for i in range(3):
            d0 = joints[f][i + 1] - joints[f][i]
            L = np.linalg.norm(d0)
            if f == 'thumb':
                tgt = [((.60, .62, -.50), (-.05, .78, -.62), (-.62, .62, -.48)), ((.80, .30, -.52), (.62, .42, -.66), (.30, .52, -.80))][claw][i]
                tgt = V(tgt).normalized()
            else:
                th = math.radians(bend[f][i])
                splay = (d0[0] / L) * (.12 if not claw else 1.25)
                tgt = V((splay * abs(math.cos(th)) if not claw else splay, math.sin(th), -math.cos(th))).normalized()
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
            k = 1.18 if claw else 1.0
            S = np.eye(3) + (k - 1) * np.outer(d0 / L, d0 / L)
            R = R @ S
            T[(f, i)] = (R, pos - R @ joints[f][i])
            pos = pos + np.array(tgt) * L * k
        tips[f] = (pos, np.array(tgt))
    Q = np.zeros_like(P)
    for w, k in zip(W, uniq):
        R, t = T[k]
        Q += w[:, None] * (P @ R.T + t)
    if not claw:  # 握拳時手指根部容易塌，抹順一點
        for _ in range(8):
            A_ = np.array([np.bincount(a, Q[b, q], len(P)) + np.bincount(b, Q[a, q], len(P)) for q in range(3)]).T / deg[:, None]
            Q += .35 * (A_ - Q)
    org = np.array((1.43, .012, .36))
    M = Matrix.Translation(place) @ turn @ Matrix.Diagonal((-1 if claw else 1, 1, 1, 1)) @ Matrix.Scale(K * (1.16 if claw else 1), 4)
    M3, Mt = np.array(M.to_3x3()), np.array(M.translation)
    go = lambda p: (np.asarray(p) - org) @ M3.T + Mt
    put(me, go(Q))
    if claw:
        me.flip_normals()
    attr(me, 'rest', (P - org) * K * .8 + 3.3)
    wrist = np.clip((P[:, 2] - .29) * 9, 0, 1)
    attr(me, 'side', (.12 + .5 * wrist) if claw else np.full(len(P), -1.))
    for n in ('lip', 'fold'):
        attr(me, n, np.full(len(P), -1.))
    smooth_normals(me, 22)
    finish(kind, me, SKIN, .0065)
    p = lambda x, y, z: V(go((x, y, z)))
    if claw:  # 玉爪從指尖長出來，往掌心勾
        parts = []
        for f, (tip, d) in tips.items():
            s = K * 1.16
            tip = V(go(tip))
            d = V(M3 @ d).normalized()
            inn = V(M3 @ np.array((0, 1, 0))).normalized()
            inn = (inn - d * inn.dot(d)).normalized() if abs(inn.dot(d)) < .98 else V(M3 @ np.array((0, 0, 1))).normalized()
            r = .0068 * s
            parts.append(tube([tip - d * .010 * s, tip + d * .006 * s, tip + d * .024 * s + inn * .005 * s, tip + d * .040 * s + inn * .017 * s], lambda t: r * (1.08 - t ** 1.5) + .002, 12, 14))
        obj('talons', *join_faces(parts), 'blood', .006)
    # 護腕：皮革底、上下金環
    ax = lambda r, z: [p(1.4075 + math.cos(q) * r * 1.02, .002 + math.sin(q) * r * .86, z) for q in (2 * PI * i / 40 for i in range(40))]
    flip = lambda vf: (vf[0], [f[::-1] for f in vf[1]]) if claw else vf
    prof = lambda rows: flip(grid([ax(r, z) for r, z in rows]))
    obj('bracer', *prof([(.030, .392), (.036, .394), (.0385, .42), (.043, .455), (.044, .47), (.03, .471)]), 'leather')
    for z, r in ((.394, .038), (.462, .0455)):
        obj('cuff', *prof([(r - .006, z - .0065), (r, z - .006), (r + .0025, z), (r, z + .006), (r - .006, z + .0065)]), 'gold')
    if not claw:  # 劍柄：穿過四指圍成的圈
        ring = np.mean([joints[f][0] for f in ('index', 'middle', 'ring', 'pinky')], axis=0)
        curl = np.mean([Q[W[uniq.index((f, i))] > .6].mean(0) for f in ('index', 'middle', 'ring') for i in (0, 1, 2)], axis=0)
        cy_, cz = curl[1], curl[2]
        print('GRIP', curl, ring)
        G = lambda x, y=0, z=0: p(1.43 + x, cy_ + y, cz + z)
        circ = lambda r, x, sy=1: [G(x, math.cos(q) * r * sy, math.sin(q) * r) for q in (2 * PI * i / 24 for i in range(24))]
        lat = lambda rows, sy=1: grid([circ(r, x, sy) for x, r in rows])
        obj('grip', *lat([(-.115 + .19 * i / 36, .0112 + .0012 * (i % 2)) for i in range(37)]), 'leather', .004)
        obj('pommel', *lat([(-.172, .004), (-.166, .018), (-.152, .027), (-.138, .025), (-.126, .016), (-.118, .020), (-.112, .013)]), 'gold')
        obj('collar', *lat([(.064, .013), (.068, .021), (.076, .022), (.082, .016)]), 'gold')
        # 劍格：厚重的獸角形，中間鑲血色寶石
        front_ = tuple((G(0, 1, 0) - G(0, 0, 0)).normalized())
        parts = [lock([G(.092, 0, 0), G(.090, 0, s * .050), G(.100, 0, s * .096), G(.142, 0, s * .120)], .24, out=front_, n=14, thick=.62, root=.95) for s in (-1, 1)]
        parts += [lock([G(.10, 0, s * .012), G(.135, 0, s * .026), G(.185, 0, s * .012)], .12, out=front_, n=10, thick=.95, root=.9) for s in (-1, 1)]  # 抱住劍身的兩片
        obj('guard', *join_faces(parts + [ball(G(.095), .20, 18, 12)]), 'gold')
        for s in (-1, 1):
            obj('swordgem', *ball(G(.095, s * .026), .085, 14, 8), 'eyeRed', .004)
        # 劍身：闊刃，中段收腰、近尖處再放寬。中間是深色劍脊，兩側是磨亮的刃
        L_ = lambda x: .10 + (x - .10) * 1.45  # 劍身加長
        shape = [(L_(x), w * 1.25) for x, w in ((.10, .040), (.17, .051), (.30, .045), (.48, .041), (.64, .049), (.74, .052), (.80, .043), (.90, .0012))]
        T_ = lambda w: .0115 * min(1, w / .035)
        obj('blade', *grid([[G(x, T_(w), w * .58), G(x, T_(w) * 1.45, 0), G(x, T_(w), -w * .58), G(x, -T_(w), -w * .58), G(x, -T_(w) * 1.45, 0), G(x, -T_(w), w * .58)] for x, w in shape]), 'steel', .007, False)
        for s in (-1, 1):
            obj('edge', *grid([[G(x, 0, s * w), G(x, T_(w), s * w * .56), G(x, -T_(w), s * w * .56)] for x, w in shape]), 'edge', .007, False)
            # 劍脊裂開的血光，往兩側岔出細紋
            up_ = lambda x, z: G(L_(x), s * (.0115 * (1.45 - .45 * min(1, abs(z) * 1.25 / .026)) + .0008), z * 1.25)
            main = [(.18, 0), (.24, .004), (.30, -.004), (.37, .003), (.45, -.003), (.53, .004), (.61, -.003), (.69, .003), (.77, 0)]
            forks = [[(.24, .004), (.265, .014), (.30, .019)], [(.30, -.004), (.33, -.014), (.36, -.017)], [(.45, -.003), (.47, -.013), (.51, -.018)], [(.53, .004), (.56, .013), (.585, .022)], [(.61, -.003), (.64, -.014), (.665, -.023)]]
            obj('rune', *join_faces([tube([up_(*q) for q in main], lambda t: .036 * math.sin(PI * min(1, t + .12)) ** .6 + .003, 6)] + [tube([up_(*q) for q in f], lambda t: .017 * (1 - t) + .003, 5) for f in forks]), 'rune', 0)


# ======== 全身 ========
JP = dict(body=(0, 0, 5), chest=(0, 0, 6), head=(0, 0, 8.4))
for i_, s_ in enumerate((-1, 1)):  # [右, 左]，和遊戲的關節相同
    JP.update({f'arm{i_}': (s_ * 1.885, 0, 7.8), f'elbow{i_}': (s_ * 1.885, 0, 6.1), f'hand{i_}': (s_ * 1.885, 0, 4.5),
               f'leg{i_}': (s_ * .715, 0, 4.8), f'knee{i_}': (s_ * .715, 0, 2.5), f'foot{i_}': (s_ * .715, 0, .4)})
PAR = dict(chest='body', head='chest', **{f'{a}{i}': (b if b in ('chest', 'body') else f'{b}{i}') for a, b in (('arm', 'chest'), ('elbow', 'arm'), ('hand', 'elbow'), ('leg', 'body'), ('knee', 'leg'), ('foot', 'knee')) for i in (0, 1)})


# 三七身：腰線 6.95、頭縮成 0.74。JN 是換算後的關節位置
JN = dict(body=(0, 0, 6.75), chest=(0, 0, 7.35), head=(0, 0, 8.85))
for i_, s_ in enumerate((-1, 1)):
    JN.update({f'arm{i_}': (s_ * 1.92, 0, 8.28), f'elbow{i_}': (s_ * 1.92, 0, 6.62), f'hand{i_}': (s_ * 1.92, 0, 5.05),
               f'leg{i_}': (s_ * .715, 0, 6.45), f'knee{i_}': (s_ * .715, 0, 3.45), f'foot{i_}': (s_ * .715, 0, .4)})


JN.update(pad0=JN['arm0'], pad1=JN['arm1'], halo=(0, 2.4, 8.55))
PAR.update(pad0='chest', pad1='chest', halo='chest')


def zmap(*pairs):
    a, b = zip(*pairs)

    def f(p):
        z = p[2]
        if z >= a[-1]:
            return V((p[0], p[1], b[-1] + (z - a[-1]) * (b[-1] - b[-2]) / (a[-1] - a[-2])))
        return V((p[0], p[1], float(np.interp(z, a, b)) if z > a[0] else b[0] + z - a[0]))
    return f


def around(old, new, k):  # 以某一點為中心等比縮放再搬過去
    return Matrix.Translation(V(new)) @ Matrix.Scale(k, 4) @ Matrix.Translation(-V(old))


Z_TRUNK = zmap((4.9, 6.70), (5.27, 6.95), (7.9, 8.47))
Z_BELT = zmap((4.9, 6.62), (5.27, 6.95), (5.6, 7.25))
Z_LOW = zmap((.67, .42), (5.12, 6.85))
Z_LEG = zmap((.42, .42), (2.5, 3.45), (4.8, 6.45))
Z_CAPE = zmap((.79, .40), (7.74, 8.40))
HEAD = around((0, 0, 0), (0, -.17, 8.85), .74)  # 頭部自己的座標 → 全身


class Into:
    """with Into('chest', 換算): 裡面做出來的零件換算到新比例，再掛到這個關節"""
    def __init__(self, joint, change=None, cloth=None):
        self.j, self.f, self.cloth = joint, change or around(JP[joint], JN[joint], 1), cloth

    def __enter__(self):
        self.old = set(scene.objects)

    def __exit__(self, *_):
        for o in set(scene.objects) - self.old:
            if isinstance(self.f, Matrix):
                o.data.transform(self.f)
                o['line'] = o['line'] * self.f.to_scale().x
            else:
                for v in o.data.vertices:
                    v.co = self.f(v.co)
            if self.cloth:
                o['cloth'] = self.cloth
                continue
            o.data.transform(Matrix.Translation(-V(JN[self.j])))
            o.parent = EMPTY[self.j]


EMPTY = {}
TZ = [4.9, 5.3, 5.9, 6.5, 7.0, 7.4, 7.65, 7.82, 7.9]
TX = [1.06, 1.02, 1.20, 1.48, 1.66, 1.68, 1.45, 1.05, .70]
TY = [.86, .82, .88, .97, .98, .86, .70, .55, .40]


def torso(a, z, off=0):
    rx, ry = np.interp(z, TZ, TX) + off, np.interp(z, TZ, TY) + off
    c, q = math.cos(a), math.sin(a)
    k = (abs(q) ** 2.4 + abs(c) ** 2.4) ** (-1 / 2.4)  # 比橢圓方一點，胸膛才厚實
    return V((q * k * rx, -c * k * ry, z))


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
    m = o.modifiers.new('thick', 'SOLIDIFY')
    m.thickness, m.offset, m.material_offset = thick, -1, 1
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear()
    o.data = me
    return o


def body():
    for n in JN:
        e = bpy.data.objects.new('J_' + n, None)
        EMPTY[n] = e
        scene.collection.objects.link(e)
        e.parent = EMPTY.get(PAR.get(n))
        e.location = V(JN[n]) - V(JN[PAR[n]] if n in PAR else (0, 0, 0))
    ang = lambda n: [2 * PI * i / n for i in range(n)]
    trunk = grid([[torso(a, z) for a in ang(48)] for z in np.linspace(4.9, 7.9, 18)])
    inv = HEAD.inverted()
    with Into('head', HEAD):
        head(([inv @ Z_TRUNK(p) for p in trunk[0]], trunk[1]))
    # 領子和肩頸的布歸胸口
    for o in list(scene.objects):
        if o.name.split('.')[0] in ('robe', 'collar'):
            o.data.transform(Matrix.Translation(V(JN['head']) - V(JN['chest'])))
            o.parent = EMPTY['chest']
    with Into('chest', Z_TRUNK):
        obj('torso', *trunk, 'robe')
        # 札甲：一片壓一片，胸前留開領口，紅繩串接
        parts, cords = [], []
        for r in range(5):
            z = 5.60 + r * .345
            n = 22
            for i in range(n):
                a = (i + (.5 if r % 2 else 0)) / n * 2 * PI
                a = (a + PI) % (2 * PI) - PI
                p = torso(a, z, .085 + .012 * (r % 2))
                if p.y < 0 and abs(p.x) < .28 + max(0, z - 5.7) * .50:
                    continue
                q = torso(a + .01, z, .085) - torso(a - .01, z, .085)
                nrm = V((q.y, -q.x, 0)).normalized()
                nrm = nrm if nrm.dot(V((p.x, p.y, 0))) > 0 else -nrm
                parts.append(plate(p, nrm + V((0, 0, .1)), .37, .50))
                cords.append(ball(p + nrm * .045 + V((0, 0, .06)), (.032, .032, .07), 5, 3))
        obj('lamellar', *join_faces(parts), 'bronze', .006)
        obj('cords', *join_faces(cords), 'beadRed', 0)
        # 甲的領口與上緣包金
        for s in (-1, 1):
            edge = []
            for i in range(14):
                z = 5.5 + 1.66 * i / 13
                x = .24 + max(0, z - 5.7) * .50
                a = math.asin(min(.98, x / (np.interp(z, TZ, TX) + .1))) * .9
                p = torso(a * s, z, .13)
                edge.append(V((s * x, p.y, z)))
            top = [torso(s * a, 7.16, .12) for a in np.linspace(.62, PI, 12)]
            obj('rim', *tube(edge + top[1:], .05, 8, 44), 'gold')

    # ---- 肩甲：層層相疊的弧形甲片、捲邊、彎角 ----
    for i, s in enumerate((-1, 1)):
        with Into(f'pad{i}', around(JP[f'arm{i}'], JN[f'arm{i}'], .96)):
            O = V(JP[f'arm{i}'])
            for n in range(4):
                r = .92 - .05 * n
                T = Matrix.Translation(O + V((s * (.02 + .13 * n), 0, .16 - .33 * n))) @ Matrix.Rotation(s * (.42 + .07 * n), 4, 'Y')
                dome = [[T @ V((math.cos(a) * r * math.cos(t), math.sin(a) * r * 1.02 * math.cos(t), r * .74 * math.sin(t))) for a in ang(32)] for t in np.linspace(0, PI / 2 * .97, 8)]
                obj('pauldron', *grid(dome, caps=False), 'gold' if n == 0 else 'bronze')
                rim = [T @ V((math.cos(a) * r * 1.01, math.sin(a) * r * 1.03, 0)) for a in ang(32)]
                obj('rim', *tube(rim + rim[:1], .05, 7), 'gold')
            T = Matrix.Translation(O + V((s * .02, 0, .16))) @ Matrix.Rotation(s * .42, 4, 'Y')
            for a in ang(12):  # 放射狀的稜線，匯到頂端的圓釘
                pts = [T @ V((math.cos(a) * .935 * math.cos(t), math.sin(a) * .955 * math.cos(t), .70 * math.sin(t))) for t in np.linspace(.10, 1.25, 8)]
                obj('rib', *tube(pts, lambda t: .055 * (1 - .55 * t), 6), 'gold', .004)
            obj('stud', *ball(T @ V((0, 0, .70)), (.24, .24, .14), 16, 8), 'gold')
            for y, ln in ((-.50, .72), (0, 1.0), (.50, .72)):
                b = O + V((s * .52, y * .9, .60 - abs(y) * .30))
                obj('horn', *tube([b, b + V((s * .42 * ln, y * .25, .28 * ln)), b + V((s * .78 * ln, y * .5, .78 * ln)), b + V((s * .80 * ln, y * .6, 1.45 * ln))], lambda t: .17 * (1 - t) ** .8 + .004, 10, 12), 'gold')
            c = O + V((s * .62, -.66, .30))
            obj('boss', *ball(c, (.22, .16, .22), 16, 10), 'gold')
            obj('bossgem', *ball(c + V((s * .05, -.12, 0)), (.12, .09, .12), 14, 8), 'jade', .004)
        # 上臂的袖子
        with Into(f'arm{i}', around(JP[f'arm{i}'], JN[f'arm{i}'], .96)):
            O = V(JP[f'arm{i}'])
            fold = lambda a, z: .035 * math.sin(3 * a + z * 7) + .025 * math.sin(5 * a - z * 11)
            obj('uparm', *grid([[O + V((math.cos(a) * (w + fold(a, z)), math.sin(a) * (w + fold(a, z)), -z)) for a in ang(24)] for z, w in ((-.1, .5), (.4, .5), (.8, .48), (1.2, .46), (1.5, .47), (1.8, .43))]), 'robe')
        # 寬袖：往下張開、後側垂得低，袖口看得到紅裡
        with Into(f'elbow{i}'):
            O = V(JP[f'elbow{i}'])
            rows = []
            for k in range(10):
                t = k / 9
                row = []
                for a in [2 * PI * q / 40 for q in range(41)]:
                    w = .07 * t ** 1.2 * (math.sin(6 * a + 1.5 * t + i) + .6 * math.sin(11 * a - 2 * t))
                    rx, ry = .44 + .12 * t + w * .7, .46 + .62 * t ** 1.4 + w
                    back = max(0, math.sin(a))
                    row.append(O + V((s * .10 * t + math.cos(a) * rx, .34 * t ** 1.5 + math.sin(a) * ry, .12 - 1.13 * t - .62 * back ** 1.5 * t ** 2)))
                rows.append(row[::-1])
            sheet('sleeve', rows, 'robe', 'lining')
            obj('hem', *tube([p + (p - O - V((0, .3, -1))).normalized() * .0 for p in rows[-1]], .055, 7), 'gold')
            for q in (-1, 1):
                obj('hem2', *tube([a_.lerp(b_, .55) + V(((a_.x - O.x) * .035, (a_.y - O.y) * .02, 0)) for a_, b_ in zip(rows[-2], rows[-1])], .018, 5), 'gold', 0) if q > 0 else None
        with Into(f'hand{i}', around(JP[f'hand{i}'], JN[f'hand{i}'], .9)):
            hand('claw' if i else 'fist', V(JP[f'hand{i}']), Matrix.Rotation(s * PI / 2, 4, 'Z'))

    # ---- 腰 ----
    with Into('body', Z_BELT):
        belt = lambda rows, n=56: grid([[torso(a, z, off) for a in ang(n)] for off, z in rows])
        obj('sash', *belt([(.05, 4.98), (.13, 5.02), (.15, 5.2), (.13, 5.5), (.05, 5.54)]), 'lining')
        obj('belt', *belt([(.10, 5.12), (.19, 5.13), (.21, 5.16), (.18, 5.19), (.18, 5.35), (.21, 5.38), (.19, 5.41), (.10, 5.42)]), 'leather')
        for z in (5.13, 5.41):
            r_ = [torso(a, z, .2) for a in ang(56)]
            obj('beltrim', *tube(r_ + r_[:1], .038, 7), 'gold')
        for k in range(1, 7):  # 腰帶上的玉片
            for s in (-1, 1):
                a = s * (.32 + k * .21)
                p = torso(a, 5.27, .2)
                obj('beltjade', *ball(p, (.09, .06, .075), 10, 6), 'gold', .004)
        c = torso(0, 5.27, .22)
        ringp = lambda r: [c + V((math.cos(a) * r, -.03, math.sin(a) * r)) for a in ang(36)]
        obj('buckle', *ball(c, (.36, .09, .36), 28, 10), 'gold')
        obj('buckleRing', *tube(ringp(.29) + ringp(.29)[:1], .045, 8), 'gold')
        obj('buckleGem', *ball(c + V((0, -.08, 0)), (.17, .09, .17), 20, 10), 'jade', .005)
        obj('gemSpark', *ball(c + V((-.05, -.165, .06)), (.045, .02, .04), 8, 5), 'glow', 0)
        horns = [lock([c + V((s * .28, -.02, .12 * q)), c + V((s * .52, .02, .22 * q)), c + V((s * .72, .12, .10 * q))], .075, n=10, thick=.6) for s in (-1, 1) for q in (-1, 1)]
        obj('buckleHorn', *join_faces(horns), 'gold')

    # 下襬：前面留開口讓腿活動
    with Into('body', Z_LOW, 'low'):
        gap, nc, nr = (.38, 91, 12) if GAME_MODE else (.38, 131, 20)
        rows = []
        for r in range(nr):
            t = r / (nr - 1)
            row = []
            for q in range(nc):
                a = gap + (2 * PI - 2 * gap) * q / (nc - 1)
                pl = (.02 + .27 * t ** .9) * drape(q / (nc - 1), t, 15, 1.7)
                R1, R2 = 1.14 + .92 * t ** .85 + pl, .88 + .88 * t ** .85 + pl
                row.append(V((math.sin(a) * R1, -math.cos(a) * R2, 5.12 - 4.45 * t - .10 * pl * t)))
            rows.append(row[::-1])
        sheet('skirt', rows, 'robe', 'lining', .05)
        edge = [r[0] for r in rows] + rows[-1][1:-1] + [r[-1] for r in rows[::-1]]
        obj('skirtHem', *tube(edge, .062, 7), 'gold')
        obj('skirtLine', *tube([a_.lerp(b_, .2) + V((a_.x, a_.y, 0)).normalized() * .035 for a_, b_ in zip(rows[-3], rows[-2])], .02, 5), 'gold', 0)
        sk = grid(rows, closed=False, caps=False)
        skb = BVHTree.FromPolygons(*sk)

        # 腿側的甲裙：三片一組，跟著下襬的弧度
        for s in (-1, 1):
            parts, cords, line = [], [], []
            for r in range(6):
                z = 4.82 - r * .26
                for k in range(5):
                    a = s * (1.0 + (k + (.5 if r % 2 else 0)) * .235)
                    d = V((math.sin(a), -math.cos(a) * .9, 0)).normalized()
                    h = skb.ray_cast(V((d.x * 6, d.y * 6, z)), -d)
                    p = (h[0] if h[0] else d * (1.35 + r * .06) + V((0, 0, z)))
                    rad = max(V((p.x, p.y, 0)).length, 1.32 + r * .085)
                    p = d * (rad + .09) + V((0, 0, z))
                    parts.append(plate(p, d + V((0, 0, .16)), .37, .34))
                    cords.append(ball(p + d * .05 + V((0, 0, .07)), (.032, .032, .07), 5, 3))
                    if r == 5:
                        line.append(p + V((0, 0, -.17)) + d * .02)
            obj('tasset', *join_faces(parts), 'bronze', .006)
            obj('cords', *join_faces(cords), 'beadRed', 0)
            obj('rim', *tube(line, .05, 7, 16), 'gold')

        # 蔽膝：微微外凸的長幅，金邊加雲紋
        def ap(u, t):
            w = .50 + .16 * t
            return V((u * w, -1.12 - .95 * t ** .8 + .10 * u * u - .03 * math.sin(t * 9 + u * 2) * t, 5.08 - 3.95 * t - .16 * (1 - u * u) * t ** 6))
        sheet('apron', [[ap(u, t) for u in np.linspace(1, -1, 9)] for t in np.linspace(0, 1, 16)], 'lining', 'robe', .05)
        rim = [ap(-1, t) for t in np.linspace(0, 1, 16)] + [ap(u, 1) for u in np.linspace(-.8, .8, 8)] + [ap(1, t) for t in np.linspace(1, 0, 16)]
        obj('apronRim', *tube(rim, .055, 7), 'gold')
        inner = [ap(-.8, t) for t in np.linspace(.03, .93, 14)] + [ap(u, .95) for u in np.linspace(-.6, .6, 6)] + [ap(.8, t) for t in np.linspace(.93, .03, 14)]
        obj('apronLine', *tube([p + V((0, -.01, 0)) for p in inner], .015, 5), 'gold', 0)
        parts = []
        on = lambda u, t: ap(u, t) + V((0, -.02, 0))
        for k in range(7):  # 對稱的捲雲
            t0 = .13 + k * .118
            for s in (-1, 1):
                pts = [on(s * .04, t0 + .062)]
                pts += [on(s * (.36 + .20 * (1 - q / 15) * math.cos(1.6 - q * .5)), t0 + .030 * (1 - q / 15) * math.sin(1.6 - q * .5)) for q in range(12)]
                parts.append(tube(pts, lambda t: .030 * (1 - .55 * t), 6, 26))
            parts.append(ball(on(0, t0 + .02), (.05, .02, .055), 8, 6))
        obj('cloud', *join_faces(parts), 'gold', 0)
    # 腰側的玉佩與穗
    with Into('body', around((0, 0, 5.05), (0, 0, 6.75), 1), 'low'):
        for s in (-1, 1):
            b = V((s * .82, -1.12, 5.05))
            obj('string', *tube([b, b + V((0, -.10, -.55))], .02, 6), 'gold')
            c2 = b + V((0, -.12, -.78))
            rg = [c2 + V((math.cos(a) * .17, 0, math.sin(a) * .17)) for a in ang(24)]
            obj('pendant', *tube(rg + rg[:1], .06, 8), 'jade', .006)
            obj('tassel', *join_faces([lock([c2 + V((dx * .3, 0, -.2)), c2 + V((dx, -.10, -.7)), c2 + V((dx * 1.3, -.2, -1.25))], .055, n=8) for dx in (-.09, -.03, .03, .09)]), 'beadRed', .005)

    # ---- 腿與靴 ----
    for i, s in enumerate((-1, 1)):
        with Into(f'leg{i}', Z_LEG):
            obj('thigh', *tube([(s * .66, 0, 5.0), (s * .715, 0, 2.45)], lambda t: .56 - .12 * t, 16, 6), 'robe')
        with Into(f'knee{i}', Z_LEG):
            x = s * .715
            rows = [[V((x + math.cos(a) * w, y + math.sin(a) * w * 1.08, z)) for a in ang(20)] for z, w, y in ((2.75, .46, 0), (2.3, .46, .03), (1.8, .47, .07), (1.2, .39, .06), (.7, .33, .02), (.42, .34, 0))]
            obj('boot', *grid(rows), 'cap')
            g = [[V((x + math.sin(a) * w, y - math.cos(a) * w * 1.12, z)) for a in np.linspace(1.05, -1.05, 11)] for z, w, y in ((2.75, .40, -.10), (2.62, .53, -.04), (2.2, .54, 0), (1.7, .54, .04), (1.15, .46, .03), (.72, .42, 0))]
            sheet('greave', g, 'bronze', 'cap', .06)
            e = [r[0] for r in g] + g[-1][1:-1] + [r[-1] for r in g[::-1]] + g[0][1:-1][::-1]
            obj('rim', *tube(e + e[:1], .04, 7), 'gold')
            obj('ridge', *tube([r[5] + V((0, -.02, 0)) for r in g], lambda t: .045 * (1 - .4 * t), 6, 14), 'gold', .004)
            obj('knee', *ball((x, -.5, 2.55), (.30, .20, .32), 16, 10), 'gold')
            obj('kneeSpike', *tube([(x, -.66, 2.6), (x, -.80, 2.8), (x, -.78, 3.08)], lambda t: .12 * (1 - t) + .004, 8, 8), 'gold')
        with Into(f'foot{i}'):
            prof = ((.42, .28, .02, .50), (.30, .33, 0, .62), (0, .36, 0, .66), (-.35, .37, 0, .50), (-.7, .36, 0, .40), (-1.0, .29, .03, .38), (-1.2, .18, .10, .40), (-1.32, .08, .22, .42))
            sup = lambda y, w, z0, z1: [V((s * .715 + math.copysign(abs(math.cos(a)) ** .8, math.cos(a)) * w, y, z0 + (z1 - z0) * (.5 + .5 * math.copysign(abs(math.sin(a)) ** .75, math.sin(a))))) for a in ang(18)]
            obj('shoe', *grid([sup(*q) for q in prof]), 'cap')
            obj('sole', *grid([sup(y, w + .03, z0 - .0, z0 + .09) for y, w, z0, _ in prof]), 'leather')
            obj('toe', *tube([(s * .715, -.98, .30), (s * .715, -1.24, .34), (s * .715, -1.42, .56), (s * .715, -1.30, .78)], lambda t: .15 * (1 - t) ** .7 + .01, 10, 12), 'gold')

    # ---- 披風：肩上收攏，往下散開，布料垂墜 ----
    with Into('chest', Z_CAPE, 'cape'):
        nc, nr = (61, 13) if GAME_MODE else (91, 22)
        rows = []
        for r in range(nr):
            t = r / (nr - 1)
            row = []
            for q in range(nc):
                u = q / (nc - 1) * 2 - 1
                pl = (.03 + .36 * t ** .8) * drape(q / (nc - 1), t, 9, 4.2)
                w = 1.42 + 1.45 * t ** 1.2
                out = V((-u * .55, 1, 0)).normalized()
                row.append(V((-u * w, .66 + .46 * (1 - u * u) + 1.15 * t ** .8 - .55 * u * u * t, 7.74 + .12 * (1 - u * u) - 6.95 * t - .25 * (1 - abs(u)) * t ** 4)) + out * pl)
            rows.append(row)
        sheet('capeCloth', rows, 'cape', 'lining', .05)
        edge = [r[0] for r in rows] + rows[-1][1:-1] + [r[-1] for r in rows[::-1]]
        obj('capeHem', *tube(edge, .06, 7), 'gold')
        obj('capeTop', *tube([p + V((0, 0, .02)) for p in rows[0]], .10, 8), 'gold')

    # ---- 背後十二劍輪 ----
    with Into('halo', around((0, 0, 8.1), (0, .1, 8.55), 1.12)):
        c = V((0, 2.4, 8.1))
        rg = lambda r: [c + V((math.sin(a) * r, 0, math.cos(a) * r)) for a in ang(64)]
        obj('halo', *tube(rg(1.95) + rg(1.95)[:1], .085, 8), 'gold')
        obj('halo2', *tube(rg(1.72) + rg(1.72)[:1], .045, 6), 'rune', .004)
        for k in range(12):
            a = 2 * PI * k / 12
            u, w = V((math.sin(a), 0, math.cos(a))), V((math.cos(a), 0, -math.sin(a)))
            ln = 1.35 if k % 3 else 1.95
            y = V((0, 1, 0))
            sec = lambda r, hw, th: [c + u * r + w * hw, c + u * r + y * th * 2.4, c + u * r - w * hw, c + u * r - y * th * 2.4]
            obj('haloBlade', *grid([sec(2.2, .15, .05), sec(2.2 + ln * .35, .125, .045), sec(2.2 + ln * .72, .16, .045), sec(2.2 + ln, .004, .003)]), 'bronze', .007, False)
            obj('haloGuard', *join_faces([lock([c + u * 2.17, c + u * 2.18 + w * q * .17, c + u * 2.32 + w * q * .30], .085, n=8, thick=.8, root=.9) for q in (-1, 1)] + [ball(c + u * 2.16, .11, 10, 6), ball(c + u * 1.95, .13, 10, 6)]), 'gold')


def pose():  # 只給預覽圖用的站姿，匯出時關節仍是 0
    r = lambda n, *e: setattr(EMPTY[n], 'rotation_euler', e)
    r('head', .10, 0, 0)
    r('arm0', -.12, .26, 0)
    r('elbow0', -.30, .05, 0)
    r('hand0', .95, 0, -.35)
    r('arm1', .05, -.30, 0)
    r('elbow1', -.28, 0, 0)


# 遊戲裡的姿勢（抄自 src/view/battleView.js 的 bossPose）：關節 → x 旋轉，成對的是 [右, 左]；最後是胸口扭轉
GAME = dict(
    stand=(dict(chest=.12, head=.15, arm=(-.35, .1), elbow=-.35), 0),
    walkA=(dict(chest=.18, head=.05, arm=(-.7, .4), elbow=-.35, leg=(.4, -.4), knee=(0, .5)), 0),
    walkB=(dict(chest=.18, head=.05, arm=(-.3, -.4), elbow=-.35, leg=(-.4, .4), knee=(.5, 0)), 0),
    sweepA=(dict(chest=.25, arm=(-1.35, .3), elbow=(-.15, -.5), leg=(.2, -.3), knee=.2), -1.3),
    sweepB=(dict(chest=.25, arm=(-1.35, .3), elbow=(-.15, -.5), leg=(.2, -.3), knee=.2), 1.5),
    dashA=(dict(chest=.35, head=-.1, arm=(.7, -.6), elbow=(-1.4, -.4), leg=(.4, -.6), knee=(.6, .8)), -.6),
    dashB=(dict(chest=.5, head=-.3, arm=(-1.5, .8), leg=(.7, -.8), knee=(.2, .7)), .5),
    leapA=(dict(chest=-.15, arm=(-2.3, -1), elbow=(-.5, -.3), leg=(-.9, -.3), knee=(1.3, .8)), 0),
    leapB=(dict(chest=.7, head=-.4, arm=(-.7, .4), leg=-.6, knee=1, foot=-.4), 0),
    rain=(dict(chest=-.1, head=-.2, arm=(-.4, -2.3), elbow=(-.3, -.3)), 0),
    mercury=(dict(chest=.55, head=-.2, arm=(-.3, -.7), leg=(-.7, .1), knee=(.9, .8)), 0),
    army=(dict(chest=-.2, head=-.2, arm=(-2.3, .3), elbow=(-.4, -.1)), 0),
    stagger=(dict(chest=.6, head=-.05, arm=(-.7, -.6), elbow=-.2, leg=(-.9, .2), knee=(1.1, .9), foot=(-.2, 0)), .1),
    dead=(dict(chest=.7, head=.15, arm=(.2, .2), leg=(-1.3, .1), knee=(1.4, 1.5)), 0))


def sm(a, b, x):  # 從 a 到 b 平滑地由 0 變 1（a 可以大於 b）
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def rx(a, y, z):
    return y * math.cos(a) - z * math.sin(a), y * math.sin(a) + z * math.cos(a)


HIP, KNEE = 6.45, 3.45


def low_cloth(p, leg, shank, drop):
    """下襬與蔽膝：前片跟著往前抬的腿，後片跟著往後擺的腿，膝蓋以下自然垂"""
    x, y, z = p
    w = [sm(-.55, .12, s * x) for s in (-1, 1)]
    f1, f2 = (min(0, *(w[i] * v[i] for i in (0, 1))) for v in (leg, shank))
    b1, b2 = (max(0, *(w[i] * v[i] for i in (0, 1))) for v in (leg, shank))
    f, t, k = sm(.45, -.35, y / 1.2), sm(6.8, 5.9, z), sm(3.9, 3.0, z)
    a1, a2 = (f * f1 + (1 - f) * b1) * t, f * f2 + (1 - f) * b2
    ky, kz = rx(a1, 0, KNEE - HIP)
    qy, qz = rx(a1 * (1 - k) + a2 * k, y, z - KNEE)
    q = V((x, ky + qy, HIP + kz + qz - drop))
    if q.z < .08:  # 拖到地上就攤開
        q.y += (1 if y > 0 else -1) * (.08 - q.z) * .35
        q.z = .08
    return q


def cape_cloth(p, C, twist, arm, back, drop):
    """披風：上緣跟著肩膀，其餘往下垂；手往後擺、腿往後踢時被頂開"""
    x, y, z = p
    t = min(1, max(0, (8.4 - z) / 8))
    top = V((x / (1 + 1.02 * t ** 1.2), .85, 8.4))
    phi = min(1.0, max(0, *(arm[i] * sm(-.9, 1.1, s * x) for i, s in enumerate((-1, 1)))))
    v = p - top
    vy, vz = rx(phi, v.y, v.z)
    q = C @ top + Matrix.Rotation(twist * (1 - .6 * t), 3, 'Z') @ V((v.x, vy, vz))
    k = sm(0, .14, t)
    q = (C @ p).lerp(q, k)
    # 不能穿進背後與下襬
    q.z = max(.06, q.z - drop)
    b = back(q.x, q.z, (C @ V((0, 0, 8.4))).y, drop)
    q.y = .5 * (q.y + b + math.sqrt((q.y - b) ** 2 + .02)) if t > .03 else q.y
    return q


def back_surface(points):
    """長袍後面的外緣：切成格子，記住每格最靠後的位置，披風只能在它外面"""
    G = np.full((26, 34), -9.)
    for q in points:
        if q.y > -.3:
            i, k = int((q.x + 3.25) / .25), int(q.z / .25)
            if 0 <= i < 26 and 0 <= k < 34:
                G[i, k] = max(G[i, k], q.y)
    near = lambda A: [np.pad(A, 1, mode='edge')[1 + a:27 + a, 1 + b:35 + b] for a in (-1, 0, 1) for b in (-1, 0, 1)]
    big = np.maximum(np.max(near(np.max(near(G), 0)), 0), 0)  # 先往外擴兩格，再抹平三次，披風才不會坑坑疤疤
    for _ in range(3):
        big = np.mean(near(big), 0)

    def at(x, z, lean, drop):
        fx, fz = min(24.99, max(0, (x + 3.25) / .25 - .5)), min(32.99, max(0, z / .25 - .5))
        i, k = int(fx), int(fz)
        u, v = fx - i, fz - k
        c = big[i:i + 2, k:k + 2]
        y = (c[0, 0] * (1 - u) + c[1, 0] * u) * (1 - v) + (c[0, 1] * (1 - u) + c[1, 1] * u) * v + .10
        h = z + drop
        if h > 6.7:  # 腰以上貼著背
            t = min(1, (h - 6.7) / 1.7)
            y = max(y, lean * t + 1.12 * math.sqrt(max(0, 1 - (x / 1.8) ** 2)))
        return y
    return at


REST = {}


def game_pose(name):
    rot, twist = GAME[name]
    two = lambda k: rot[k] if isinstance(rot.get(k, 0), tuple) else (rot.get(k, 0),) * 2
    arm, elbow, leg, knee, chest = two('arm'), two('elbow'), two('leg'), two('knee'), rot.get('chest', 0)
    shank = [leg[i] + knee[i] for i in (0, 1)]
    X, Y, Z = (lambda a, ax=ax: Matrix.Rotation(a, 3, ax) for ax in 'XYZ')
    foot = [3.0 * math.cos(leg[i]) + 3.45 * math.cos(shank[i]) for i in (0, 1)]
    kneel = [3.0 * math.cos(leg[i]) + .5 for i in (0, 1)]
    drop = HIP - max(*foot, *kneel) if name not in ('leapA',) else 0  # 最低的腳或膝蓋貼地
    for n, e in EMPTY.items():
        k, i = n.rstrip('01'), int(n[-1]) if n[-1] in '01' else 0
        out = (-1, 1)[i]
        R = {'chest': lambda: X(chest) @ Z(twist), 'arm': lambda: X(arm[i]) @ Y(-out * (.24 + .375 * abs(twist))), 'pad': lambda: X(arm[i] * .72) @ Y(-out * .12),
             'halo': lambda: X(-.8 * chest)}.get(k, lambda: X(two(k)[i]))()
        e.rotation_mode = 'QUATERNION'
        e.rotation_quaternion = R.to_quaternion()
    EMPTY['body'].location = V(JN['body']) - V((0, 0, drop))
    bpy.context.view_layer.update()
    C = Matrix.Translation(V(JN['chest'])) @ (X(chest) @ Z(twist)).to_4x4() @ Matrix.Translation(-V(JN['chest']))
    back = [arm[i] + .5 * elbow[i] + chest for i in (0, 1)]
    surface = None
    for o in sorted((o for o in scene.objects if o.get('cloth')), key=lambda o: o['cloth'] == 'cape'):
        if o['cloth'] == 'cape' and not surface:
            surface = back_surface([v.co for q in scene.objects if q.name.split('.')[0] in ('skirt', 'skirtHem', 'tasset') for v in q.data.vertices])
        P = REST.setdefault(o.name, [v.co.copy() for v in o.data.vertices])
        for v, p in zip(o.data.vertices, P):
            v.co = low_cloth(p, leg, shank, drop) if o['cloth'] == 'low' else cape_cloth(p, C, twist, back, surface, drop)
        o.data.update()


# 會互相穿過的組合：名稱 → (零件, 零件)
PAIRS = {'腿穿出下襬': (('thigh', 'boot', 'greave', 'knee', 'kneeSpike'), ('skirt',)), '腿穿出蔽膝': (('thigh', 'boot', 'greave', 'knee', 'kneeSpike', 'toe'), ('apron',)),
         '袖子碰身體': (('sleeve',), ('torso', 'lamellar', 'skirt', 'tasset', 'belt')), '手碰身體': (('fist', 'claw', 'talons'), ('torso', 'lamellar', 'skirt', 'tasset', 'belt')), '袖子碰披風': (('sleeve', 'fist', 'claw'), ('capeCloth',)),
         '肩甲碰頭': (('pauldron', 'horn'), ('head', 'board', 'beads', 'hair', 'cord')), '肩甲碰劍輪': (('pauldron', 'horn', 'sleeve', 'uparm'), ('halo', 'haloBlade')),
         '劍輪碰披風': (('haloBlade', 'halo'), ('capeCloth',)), '劍碰身體': (('blade', 'edge', 'guard'), ('torso', 'skirt', 'apron', 'lamellar', 'pauldron', 'head', 'board')), '披風碰下襬': (('capeCloth',), ('skirt', 'boot')), '胸甲碰下襬': (('torso', 'lamellar'), ('skirt', 'apron', 'tasset'))}


def clipping():
    def tree(names):
        vs, fs = [], []
        for o in scene.objects:
            if o.type == 'MESH' and o.name.split('.')[0] in names:
                n, M = len(vs), o.matrix_world
                vs += [M @ v.co for v in o.data.vertices]
                fs += [tuple(i + n for i in p.vertices) for p in o.data.polygons]
        return BVHTree.FromPolygons(vs, fs), len(fs)
    out = {}
    for k, (a, b) in PAIRS.items():
        out[k] = len({i for i, _ in tree(a)[0].overlap(tree(b)[0])})
    return out


# ======== 預覽 ========
def render(shots, lines=None, before=None, cols=99):
    ink = bpy.data.materials.new('outline')
    ink.use_nodes = True
    ink.use_backface_culling = True
    nt = ink.node_tree
    nt.nodes.clear()
    out, em = nt.nodes.new('ShaderNodeOutputMaterial'), nt.nodes.new('ShaderNodeEmission')
    em.inputs[0].default_value = srgb(0x0c0a10)
    nt.links.new(em.outputs[0], out.inputs[0])
    tris = 0
    for o in list(scene.objects):
        if o.type != 'MESH':
            continue
        n = sum(len(p.vertices) - 2 for p in o.data.polygons)
        tris += n
        print('PART', o.name, n)
        if o['line']:
            slot = len(o.data.materials)
            o.data.materials.append(ink)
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


if PART == 'head':
    head()
    render([((0, 0, .62), 0, 0, 3.3, 800, 1000), ((0, 0, .62), .7, .05, 3.3, 800, 1000), ((0, -.1, .62), -.5, .02, 2.0, 800, 1000)])
elif PART == 'body':
    body()
    pose()
    render([((0, 0, 6.6), 0, 0, 14.4, 1000, 1200), ((0, 0, 6.6), .75, .05, 14.4, 1000, 1200), ((0, 0, 6.6), PI * .86, .05, 14.4, 1000, 1200),
            ((0, 0, 6.6), 0, 0, .98, 1000, 1200, (-3.2, -13.0, 4.4)), ((0, 0, 8.7), .3, .02, 4.4, 1000, 1200)], [3.2, 3.2, 3.2, 2.6, 1.6])
elif PART == 'poses':
    body()
    names = list(GAME)
    rest = clipping()

    def before(i):
        game_pose(names[i])
        now = clipping()
        print('POSE', names[i], {k: v for k, v in now.items() if v > (rest[k] if k == '胸甲碰下襬' else 0) + 8})  # 腰帶下的重疊本來就有，其餘看實際數字
    print('POSE rest', rest)
    v = 2.5 if len(sys.argv[sys.argv.index('--') + 1:]) > 3 else .75
    if 'count' in sys.argv:
        for i in range(len(names)):
            before(i)
        sys.exit()
    render([((0, -.8 if v < 1 else .8, 6.0), v, .08, 16.5, 460, 520)] * len(names), [3.4] * len(names), before, 7)
elif PART == 'game':
    import os
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import export_game
    export_game.run(globals(), OUT)
else:
    up = Matrix.Identity(4)
    hand('fist', V((-4, 0, 0)), up)
    hand('claw', V((4, 0, 0)), up)
    render([((-3.9, 0, -.3), -.35, -.3, 2.0, 700, 800), ((-3.9, 0, -.3), PI * .85, .05, 2.0, 700, 800), ((4, 0, -.5), .1, .1, 2.3, 700, 800), ((4, 0, -.5), -1.0, .1, 2.3, 700, 800)])
