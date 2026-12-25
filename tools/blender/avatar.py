# 分身：臉、髮型、顏色分開做，之後捏臉直接換零件或調比例。底模是 Blender 官方的 Human Base Meshes（CC0）。
# 用法：blender -b --factory-startup --disable-autoexec -P tools/blender/avatar.py -- <底模.blend> <輸出.png> <head|looks|body|faces|裝備塊名稱,…（例：head_crown,body_clay）>；最後改成 <models/avatar.glb> game 就輸出遊戲用的模型
# 單位：身高 1 的十分之一，面向 -Y。頭部自己的座標：下巴 z=0、頭頂 z=1.4。
import os, sys
sys.dont_write_bytecode = True  # 不留 __pycache__
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

N_ = lambda fine, game: game if GAME_MODE else fine  # 預覽圖用細的，遊戲用省的
SOFT, SOFTER = (.74, .70, .86), (.56, .52, .74)
# 可以自訂的顏色集中在這裡；look() 換一組顏色時會重設這些材質
PALETTE = dict(skin=0xf8dcc8, hair=0xc6d4ee, hairDeep=0x8fa4d0, brow=0x5d70a6, iris=0x35b4ec, irisDeep=0x14508c)


def toon(n, c, shine=None, tint=SOFT, deep=SOFTER, cuts=(-.16, .16)):
    k = Nodes(n)
    COLOR[n] = srgb(c)
    MATS[n] = k.done(k.toon(srgb(c), tint, deep, cuts, shine))


def flat(n, c):
    COLOR[n] = srgb(c)
    MATS[n] = Nodes(n).done(srgb(c))


def dark(c, k):
    return sum(int(v * k) << b for b in (16, 8, 0) for v in [c >> b & 255])


def light(c, k):  # 往白色調亮
    return sum(int(v + (255 - v) * k) << b for b in (16, 8, 0) for v in [c >> b & 255])


PALETTE_NOW = {}


def paint(p):
    PALETTE_NOW.update(p)
    toon('skin', p['skin'], tint=(.93, .74, .72), deep=(.80, .58, .62), cuts=(-.30, .02))
    k = Nodes('face')  # 臉用自己算好的法線（N），陰影才會乾淨
    n = k.new('VectorTransform', vector_type='NORMAL', convert_from='OBJECT', convert_to='WORLD')
    k.link(k.attr('N').outputs['Vector'], n.inputs[0])
    MATS['face'] = k.done(k.toon(srgb(p['skin']), (.93, .74, .72), (.86, .64, .66), (-.42, -.02), normal=n.outputs[0]))
    toon('hair', p['hair'], (.955, light(p['hair'], .62)), cuts=(-.25, .12))
    toon('hairDeep', p['hairDeep'])
    flat('browInk', p['brow'])
    flat('iris', p['iris'])
    flat('irisDeep', p['irisDeep'])
    flat('irisLight', light(p['iris'], .62))


for n, c, sh in (('white', 0xf6f4ee, None), ('navy', 0x2b3350, (.9, 0x55618c)), ('teal', 0x1f8fae, (.88, 0x6fd3e6)), ('red', 0xcf2f2c, None), ('redDeep', 0x8e1c26, None), ('gold', 0xe6b04a, (.84, 0xfff0b8)),
                 ('steel', 0xaebccc, (.8, 0xffffff)), ('leather', 0x4a3a40, None), ('jade', 0x7fd6b0, (.8, 0xe6fff4))):
    toon(n, c, sh)
for n, c in (('ink', 0x14121c), ('eyeWhite', 0xfdfdff), ('eyeShade', 0xbcc4e0), ('shine', 0xffffff), ('mouth', 0xb0605c), ('nose', 0xd99a86), ('glow', 0x9af2ff)):
    flat(n, c)
paint(PALETTE)

# ======== 臉型：同一組網格的不同變形，比例可以混合 ========
FACE = dict(Toon_Anime_Kid=.80, Real_FEMALE=.22)


def jawline(P, k):
    """雕出下顎：臉頰收平、下顎角、往前的下巴，下顎底面往上收，和脖子分開。k 是明顯程度"""
    st = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
    x, y, z = P[:, 0].copy(), P[:, 1].copy(), P[:, 2].copy()
    A, sg = np.abs(x), np.sign(x)
    g = lambda c, r: np.exp(-(((np.stack([A, y, z], 1) - c) / r) ** 2).sum(1))
    # 正面輪廓：量出每個高度的臉寬，縮放到指定的線條（顴骨 → 下顎角 → 下巴），轉折在 z=.24
    zs = np.linspace(0, .9, 46)
    face_ = (y < -.02) & (A < .56)
    now = np.array([A[face_ & (np.abs(z - q) < .03)].max() for q in zs])
    now = np.convolve(np.pad(now, 3, mode='edge'), np.ones(7) / 7, 'valid')
    want = np.interp(zs, [0, .03, .08, .15, .24, .34, .46, .60, .75, .9], [.125, .195, .255, .322, .388, .434, .477, .507, .52, .53])
    ratio = np.interp(z, zs, np.clip(want / now, .6, 1.25))
    fade = st(.95, .62, z) * st(.55, .25, y)
    P[:, 0] *= 1 + k * (ratio - 1) * fade
    q = g((.38, .02, .24), (.18, .16, .11))  # 下顎角往下，側面才看得到轉折
    P[:, 2] -= k * .050 * q
    # 下巴往前、往下，稍微收窄
    q = g((0, -.50, .05), (.17, .20, .10))
    P[:, 1] -= k * .030 * q
    P[:, 2] -= k * .020 * q
    # 下顎底面：下顎線以內的部分往上收，邊緣才會銳利
    edge = .02 + .20 * st(-.48, .02, y)  # 下顎線在每個前後位置的高度
    under = np.clip((edge + .03 - z) / .08, 0, 1)
    inner = np.clip((.40 - A) / .16, 0, 1) * st(-.52, -.36, y)
    P[:, 2] += k * .05 * under * inner


def contour(P, k, want):
    """正面輪廓：把每個高度的臉寬縮放到 want，只動左右，不影響側面"""
    st = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
    A, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]
    zs = np.linspace(.01, .60, 40)
    now = np.array([A[(y < .15) & (A < .53) & (np.abs(z - q) < .02)].max() for q in zs])
    r = np.clip(np.interp(zs, *want) / now, .6, 1.1)
    r = np.convolve(np.pad(r, 5, mode='edge'), np.ones(11) / 11, 'valid')
    P[:, 0] *= 1 + k * (np.interp(z, zs, r) - 1) * st(.52, .36, z) * st(.60, .30, y) * np.where(z > .30, st(.50, .44, A), 1)


def profile(P, k):
    """側面輪廓：嘴和下巴退到眉心的垂直線附近；下巴底先平一段，再沿下顎骨彎上耳下，才有下顎的厚度"""
    st = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
    P[:, 1] += k * .055 * st(.40, .16, P[:, 2]) * st(-.10, -.42, P[:, 1])
    A, y, z = np.abs(P[:, 0]), P[:, 1].copy(), P[:, 2].copy()
    yc = y[z < .12].min()  # 下巴最前面
    us = np.linspace(.05, .66, 32)
    low = np.array([z[(A < .5) & (np.abs(y - yc - u) < .025)].min() for u in us])
    low = np.convolve(np.pad(low, 2, mode='edge'), np.ones(5) / 5, 'valid')
    want = np.interp(us, [.05, .16, .28, .40, .50, .58, .66], [.004, .0, .028, .080, .135, .205, .300])
    print('MEAS chin', round(yc, 3), 'low', low[::4].round(3), 'want', want[::4].round(3))
    u = y - yc
    d = np.interp(u, us, want - low) * st(.72, .60, u)
    h = z - np.interp(u, us, low)
    P[:, 2] += k * d * st(.34, .0, h) * st(.56, .48, A)


def face_mesh(weights, jaw=1.0):
    with bpy.data.libraries.load(SRC) as (a, b):
        b.objects = ['Head - Generic Topology']
    o = b.objects[0]
    scene.collection.objects.link(o)
    o.show_only_shape_key = False
    for k in o.data.shape_keys.key_blocks:
        k.mute = False
        k.value = weights.get(k.name, 0)
    for m in o.modifiers:
        m.levels = m.render_levels = 4
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(o)
    P = coords(me)
    P[:, 0] -= (P[:, 0].min() + P[:, 0].max()) / 2
    z0, z1 = P[:, 2].min(), P[:, 2].max()
    P = (P - (0, (P[:, 1].min() + P[:, 1].max()) / 2, z0)) * 1.4 / (z1 - z0)
    jawline(P, jaw)
    E_ = np.array([e.vertices[:] for e in me.edges])  # 雕完把下半臉磨順，鼻子嘴巴不動
    deg = np.bincount(E_.ravel(), minlength=len(P))[:, None]
    m = (np.clip((.52 - P[:, 2]) / .12, 0, 1) * np.maximum(np.clip((np.abs(P[:, 0]) - .14) / .1, 0, 1), np.clip((.14 - P[:, 2]) / .06, 0, 1)) * (np.abs(P[:, 0]) < .56))[:, None]
    for _ in range(int(45 * jaw)):
        S = np.stack([np.bincount(E_[:, 0], P[E_[:, 1], q], len(P)) + np.bincount(E_[:, 1], P[E_[:, 0], q], len(P)) for q in range(3)], 1) / deg
        P += .6 * m * (S - P)
    profile(P, jaw)
    contour(P, jaw, ([.01, .04, .09, .16, .24, .33, .45, .60], [.120, .188, .255, .322, .380, .428, .474, .507]))
    m = (np.clip((.36 - P[:, 2]) / .14, 0, 1) * np.maximum(np.clip((np.abs(P[:, 0]) - .14) / .1, 0, 1), np.clip((.10 - P[:, 2]) / .06, 0, 1)))[:, None]
    for _ in range(int(40 * jaw)):
        S = np.stack([np.bincount(E_[:, 0], P[E_[:, 1], q], len(P)) + np.bincount(E_[:, 1], P[E_[:, 0], q], len(P)) for q in range(3)], 1) / deg
        P += .5 * m * (S - P)
    return me, P


# 眼型：上緣與下緣的曲線（鼻側 → 眼尾），單位是半個眼寬；w 眼寬、iris 虹膜大小
EYES = dict(
    sharp=dict(w=.150, up=[(-1, -.22), (-.62, .42), (-.05, .70), (.5, .72), (1, .30)], dn=[(-1, -.22), (-.55, -.52), (.05, -.62), (.6, -.42), (1, .30)], iris=(.52, .68), lash=1.0, brow=(.055, .20)),
    round=dict(w=.145, up=[(-1, -.15), (-.65, .62), (0, .92), (.6, .74), (1, .02)], dn=[(-1, -.15), (-.6, -.62), (0, -.78), (.6, -.62), (1, .02)], iris=(.60, .84), lash=.9, brow=(.02, .26)),
    calm=dict(w=.158, up=[(-1, -.20), (-.6, .26), (0, .48), (.55, .46), (1, .10)], dn=[(-1, -.20), (-.5, -.46), (.05, -.54), (.6, -.36), (1, .10)], iris=(.48, .58), lash=.85, brow=(.03, .17)),
)
EX, EZ = .262, .600


def head(face=FACE, eyes='sharp', hair='tail', brow=1.2, jaw=1.0):
    me, P = face_mesh(face, jaw)
    put(me, P)
    faces = [tuple(f.vertices) for f in me.polygons]
    bvh = BVHTree.FromPolygons([tuple(p) for p in P], faces)
    print('HEAD', P.min(0), P.max(0), 'front@eye', bvh.ray_cast(V((EX, -3, EZ)), V((0, 1, 0)))[0], 'forehead', bvh.ray_cast(V((0, -3, 1.0)), V((0, 1, 0)))[0])
    smooth_normals(me, 40)
    # 動畫臉的陰影要整片乾淨：法線往「以頭心為中心的橢球」靠攏
    N = np.empty(len(me.loops) * 3)
    me.corner_normals.foreach_get('vector', N)
    vi = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get('vertex_index', vi)
    Nv = np.zeros_like(P)
    Nv[vi] = N.reshape(-1, 3)
    B = (P - (0, .05, .62)) * (1.0, .85, .62)
    B /= np.linalg.norm(B, axis=1, keepdims=True)
    fr = (np.clip((.05 - P[:, 1]) / .2, 0, 1) * np.clip((P[:, 2] - .10) / .12, 0, 1) * .85)[:, None]
    Nv = Nv * (1 - fr) + B * fr
    attr(me, 'N', Nv / np.linalg.norm(Nv, axis=1, keepdims=True))
    o = finish('head', me, MATS['face'], .007)
    o['ink'] = dark(PALETTE_NOW['skin'], .42)

    def front(x, z, lift=0.0):
        h = bvh.ray_cast(V((x, -3, z)), V((0, 1, 0)))
        return h[0] + V((0, -1, 0)) * lift if h[0] else V((x, -.4, z - 0))

    def strip(name, a, b, mat, lift, n=4):  # 兩條曲線之間鋪一片，貼在臉上
        rows = [[front(*(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n), lift) for k in range(n + 1)] for p, q in zip(a, b)]
        vs, fs = grid(rows, closed=False, caps=False)
        nrm = (vs[fs[len(fs) // 2][1]] - vs[fs[len(fs) // 2][0]]).cross(vs[fs[len(fs) // 2][2]] - vs[fs[len(fs) // 2][0]])
        obj(name, vs, fs if nrm.y < 0 else [f[::-1] for f in fs], mat, 0)
    E = EYES[eyes]
    w = E['w']
    U = np.linspace(-1, 1, 33)

    def curve(pts):
        c = bez([(x, 0, z) for x, z in pts], 60)
        return np.interp(U, [p.x for p in c], [p.z for p in c])
    up, dn = curve(E['up']) * w, curve(E['dn']) * w
    for s in (-1, 1):
        X = lambda u: s * (EX + u * w)
        at = lambda u, z: (X(u), EZ + z)
        strip('eyeWhite', [at(u, z) for u, z in zip(U, dn)], [at(u, z) for u, z in zip(U, up)], 'eyeWhite', .004)
        strip('eyeShade', [at(u, z - .30 * w) for u, z in zip(U, up)], [at(u, z) for u, z in zip(U, up)], 'eyeShade', .006)

        def disc(name, r, c, mat, lift, clip=True):  # 橢圓，超出眼眶的部分收在邊緣上
            v = np.linspace(-1, 1, 21)
            a, b = [], []
            for q in v:
                u, h = c[0] + q * r[0], math.sqrt(1 - q * q) * r[1] * w
                lo, hi = (np.interp(u, U, dn), np.interp(u, U, up)) if clip else (-9, 9)
                a.append(at(u, min(hi, max(lo, c[1] * w - h))))
                b.append(at(u, min(hi, max(lo, c[1] * w + h))))
            strip(name, a, b, mat, lift)
        rx, ry = E['iris']
        cu, cz = -.06, .06
        disc('irisDeep', (rx, ry), (cu, cz), 'irisDeep', .008)
        disc('iris', (rx * .82, ry * .62), (cu, cz - ry * .30), 'iris', .010)
        disc('glint', (rx * .50, ry * .20), (cu, cz - ry * .66), 'irisLight', .012)
        disc('pupil', (rx * .36, ry * .46), (cu, cz + ry * .02), 'ink', .014)
        disc('shine', (.15, .17), (cu - s * .22, cz + ry * .42), 'shine', .018)  # 亮點兩眼都在同一側，像同一個光源
        disc('shine', (.07, .08), (cu + s * .22, cz - ry * .42), 'shine', .018)
        # 上睫毛：眼尾加粗再挑起
        L = E['lash']
        a = [at(u, z - .01) for u, z in zip(U, up)]
        th = [w * L * (.10 + .20 * ((u + 1) / 2) ** 1.2) for u in U]
        b = [(p[0] + s * t * .25, p[1] + t) for p, t in zip(a, th)]
        a += [(X(1.10), EZ + up[-1] + .16 * w * L), (X(1.30), EZ + up[-1] + .44 * w * L)]
        b += [(X(1.16), EZ + up[-1] + .34 * w * L), (X(1.31), EZ + up[-1] + .45 * w * L)]
        strip('lash', a, b, 'ink', .020)
        k = slice(12, 33)
        strip('lashLow', [at(u, z - w * .07 * (u + .2)) for u, z in zip(U[k], dn[k])], [at(u, z + .002) for u, z in zip(U[k], dn[k])], 'ink', .016)
        # 雙眼皮的細線
        k = slice(5, 31)
        strip('crease', [at(u, z + w * (.42 + .06 * u)) for u, z in zip(U[k], up[k])], [at(u, z + w * (.42 + .06 * u + .06 * math.sin(PI * q))) for u, z, q in zip(U[k], up[k], np.linspace(0, 1, 26))], 'nose', .006)
        # 眉
        dz, rise = E['brow']
        T = np.linspace(0, 1, 24)
        base = [(s * (EX - 1.0 * w + 2.25 * w * t), EZ + .150 + dz + rise * w * 3.4 * t - .085 * t ** 2.6) for t in T]
        thick = [.036 * brow * min(1, t / .22 + .12) ** .7 * (1 - t ** 2.4) + .003 for t in T]
        strip('brow', base, [(x - s * .02 * (1 - t), z + h) for (x, z), h, t in zip(base, thick, T)], 'browInk', .014)
    strip('nose', [(-.014, .345), (0, .338), (.016, .345)], [(-.012, .352), (0, .352), (.014, .352)], 'nose', .005, 1)
    T = np.linspace(-1, 1, 15)
    m = [(.074 * t, .190 + .010 * t * t + .009 * t) for t in T]
    strip('mouth', m, [(x, z + .0095 * (1 - t * t) ** .5 + .002) for (x, z), t in zip(m, T)], 'mouth', .006, 1)
    if hair:
        hair_material()
        HAIR[hair](bvh, P, faces, np.array([tuple(v.normal) for v in me.vertices]))


# ======== 頭髮的畫法 ========
def hair_material():
    """細髮絲的深淺（tone）＋一圈髮光環（ring）；髮色仍由 PALETTE 決定"""
    k = Nodes('strand')
    base = k.mix(k.math('MULTIPLY', k.attr('tone').outputs['Fac'], .42), COLOR['hair'], COLOR['hairDeep'])
    col = k.toon(base, SOFT, SOFTER, (-.30, .06))
    ring = k.math('SUBTRACT', k.math('MULTIPLY', k.math('SUBTRACT', 1, k.math('ABSOLUTE', k.attr('across').outputs['Fac'])), k.attr('ringh').outputs['Fac']), k.math('ABSOLUTE', k.attr('ring').outputs['Fac']))
    MATS['strand'] = k.done(k.mix(k.math('MULTIPLY', k.math('GREATER_THAN', ring, 0), .62), col, srgb(light(PALETTE_NOW['hair'], .72))))


class Hair:
    """收集髮絲，最後合成一個零件"""
    def __init__(self, name, line=.0045, ring=(1.17, .05)):
        self.name, self.line, self.ring, self.parts, self.tone, self.jit = name, line, ring, [], [], []

    def flow(self, pts, width, out, k=4, seed=0, split=.92, uneven=.10, thick=.30, tip=1.35, root=.5, fan=0.0, n=16):
        n = N_(n, 7 if n < 18 else 9)
        """一束髮流。pts：中線；width：半寬；k：髮絲數；split：尾端收攏的程度；uneven：長短差；fan：尾端往外翹"""
        R = random.Random(seed * 7919 + 13)
        C = bez(pts, 26)
        S, U_ = [], []
        for i in range(26):
            d = (C[min(i + 1, 25)] - C[max(i - 1, 0)]).normalized()
            x = d.cross(V(out)).normalized()
            S.append(x)
            U_.append(x.cross(d))
        order = sorted(range(k), key=lambda j: -abs(j - (k - 1) / 2))  # 外側在下、中間在上
        for lay, j in enumerate(order):
            q = ((j + .5) / k * 2 - 1) + R.uniform(-.12, .12)
            L = 1 - uneven * (abs(q) * .6 + R.random() * .6)
            w = width / k * R.uniform(2.1, 2.9)
            up = width * thick * (.25 + .9 * (1 - q * q)) * .55 + .006 * lay / k
            path = []
            for i in range(n):
                t = i / (n - 1) * L
                a = min(24, int(t * 25))
                f = t * 25 - a
                c, x, u = C[a].lerp(C[a + 1], f), S[a].lerp(S[a + 1], f), U_[a].lerp(U_[a + 1], f)
                e = root + (1 - root) * min(1, t / .30)
                path.append(c + x * width * q * (e * (1 - split * max(0, t - .22) / .78) + fan * max(0, t - .6) ** 1.5 * (1 if q > 0 else -1) * abs(q)) + u * up)
            self.parts.append(lock(path, w, out=out, n=n, thick=.30, root=max(.08, root), fat=.30, tip=tip))
            self.tone.append(R.random() ** 1.6)
            self.jit.append(R.uniform(-1, 1))

    def done(self):
        vs, fs = join_faces(self.parts)
        o = obj(self.name, vs, fs, 'strand', self.line)
        o['ink'] = dark(PALETTE_NOW['hairDeep'], .42)
        z0, h = self.ring
        tone, ring, size, across = [], [], [], []
        for (v, _), t, j in zip(self.parts, self.tone, self.jit):
            for q, p in enumerate(v):
                tone.append(t)
                ring.append(p.z - z0 - j * h * .6)
                size.append(h * (1.1 + .6 * abs(j)) if p.y < .30 else 0.)
                across.append((-1, -.5, 0, .5, 1, 0)[q % 6])
        for n, a in (('tone', tone), ('ring', ring), ('ringh', size), ('across', across)):
            attr(o.data, n, np.array(a))


# ======== 髮型：每種一個函式，都長在同一顆頭上 ========
def scalp(P, N, faces, thick=.045, mat='hairDeep'):
    def line(p):  # 大於 0 是頭髮範圍
        x, y, z = abs(p[0]), p[1], p[2]
        if y > .17:
            return z - .40  # 後頸只留到這裡，再往下由收尖的髮絲接到髮際線，才不會是平平一刀
        f = 1.10 - .16 * max(0, x - .25) / .25
        if x > .42:
            f = min(f, .95 - max(0, y + .35) * 1.6)
        return z - f
    k = np.array([line(p) for p in P])
    k[(np.abs(P[:, 0]) > .44) & (P[:, 2] < .84) & (P[:, 1] < .40)] = -1
    k[(np.abs(P[:, 0]) > .34) & (P[:, 2] < .62) & (P[:, 1] < .46)] = -1  # 耳後
    use = [f for f in faces if all(k[i] > 0 for i in f)]
    up = {}  # 只留最大的一片，耳朵邊的碎片不要
    def top(i):
        while up.setdefault(i, i) != i:
            up[i] = up[up[i]]
            i = up[i]
        return i
    for f in use:
        for i in f[1:]:
            up[top(f[0])] = top(i)
    big = [top(f[0]) for f in use]
    most = max(set(big), key=big.count)
    use = [f for f, b in zip(use, big) if b == most]
    ids = sorted({i for f in use for i in f})
    m = {i: n for n, i in enumerate(ids)}
    o = obj('scalp', [V(P[i]) + V(N[i]) * (.01 + thick * min(1, k[i] * 5)) for i in ids], [tuple(m[i] for i in f) for f in use], mat, .008)
    o['ink'] = dark(PALETTE_NOW['hairDeep'], .42)


def nearer(bvh):
    def f(p, lift):
        h = bvh.find_nearest(V(p))
        return h[0] + h[1] * lift
    return f


def bangs(H, near, spec, width=.12):
    """瀏海：從髮旋往前流到額頭。spec：(根部 x, 尾端 x, 尾端 z, 寬, 髮絲數)"""
    for i, (x0, x1, z1, k, n) in enumerate(spec):
        up = .022 * (i % 2)
        xm = x0 + (x1 - x0) * .5
        side = 1 if x1 > x0 else -1
        H.flow([near((x0 * .35, .14, 1.5), .015), near((x0, -.16, 1.40), .055 + up), near((xm * 1.06, -.56, 1.17), .085 + up), near((x1 * 1.0, -.75, (1.10 + z1) / 2 - .02), .080 + up), near((x1 + side * .055, -.75, z1), .045 + up)], width * k, (x1 * 1.3, -1, .3), n, seed=i + 1, root=.35, thick=.22)


def sides(H, near, spec):
    """鬢髮：貼著太陽穴往下"""
    for s in (-1, 1):
        for i, (y, z1, k, dx, n) in enumerate(spec):
            m = (z1 + .55) / 2
            H.flow([near((s * .26, y + .12, 1.4), .03), near((s * .50, y - .02, 1.12), .065), near((s * .58, y - .05, .84), .050), V((s * (.545 + dx), y - .08, .55)), V((s * (.535 + dx), y - .11, m)), V((s * (.50 + dx), y - .10, z1))], .10 * k, (s, -.75, 0), n, seed=20 + i + 5 * (s > 0), root=.4, thick=.30)


def tail_hair(bvh, P, faces, N):  # 高馬尾
    near = nearer(bvh)
    scalp(P, N, faces, .035, 'hair')
    tie = V((0, .56, 1.24))
    H = Hair('hairBack', .004)
    for i in range(24):  # 全部往後梳到綁髮的位置
        a = ((i + .5) / 24 * 2 - 1) * PI
        d = V((math.sin(a), math.cos(a), 0))
        f = max(0, abs(a) - 1.5) / (PI - 1.5)
        back = abs(a) < 1.28  # 後頸：髮根收尖，從髮際線往上梳
        z = .17 + .10 * abs(a) ** 2 if back else max(.20 + 1.02 * f ** .38, .90 * math.exp(-((abs(a) - 1.55) / .40) ** 4))
        r = near((d.x * .8, d.y * .8 + .05, z), .022 if back else .012)
        H.flow([r, near(r.lerp(tie, .33) + V((d.x * .1, 0, .05)), .075), near(r.lerp(tie, .70), .080), tie], .125, (d.x, d.y, .25 + f), 4, seed=60 + i, root=.10 if back else .30, thick=.14, tip=2.4)
    for i in range(11):  # 後頸的短髮：一撮撮往下收尖，貼著脖子，蓋住髮際線
        a = (i / 10 * 2 - 1) * .98
        e = .04 + .16 * abs(a) ** 1.5 + .05 * math.sin(i * 2.6)
        low = V((math.sin(a) * .262, .085 + math.cos(a) * .262, e))
        top = near((math.sin(a) * .8, math.cos(a) * .8 + .05, .66), .035)
        mid = near((math.sin(a) * .8, math.cos(a) * .8 + .05, .46), .040)
        H.flow([top, mid, mid.lerp(low, .55) + V((math.sin(a) * .035, math.cos(a) * .035, 0)), low], .095, (math.sin(a), math.cos(a), -.2), 3, seed=95 + i, root=.5, thick=.14, tip=1.5)
    H.done()
    H = Hair('hair')
    sides(H, near, [(-.24, -.02, .95, 0, 4), (-.14, .34, .8, .025, 3)])
    bangs(H, near, [(-.31, -.49, .54, .75, 4), (-.25, -.38, .74, .68, 4), (-.17, -.27, .76, .75, 4), (-.10, -.16, .78, .62, 4), (-.02, -.05, .61, .68, 4), (.06, .05, .78, .60, 4), (.13, .15, .72, .68, 4), (.21, .27, .80, .64, 4), (.27, .38, .77, .70, 4), (.33, .50, .54, .75, 4)])
    for i, (dx, dy, dz) in enumerate(((.16, .16, .05), (-.13, .20, .05), (.04, .24, .09))):  # 頭頂的碎髮
        b = near((dx * .3, .05, 1.5), .03)
        H.flow([b, b + V((dx * .4, dy * .3, dz)), b + V((dx, dy, dz * .9))], .035, (-dx, 0, 1), 3, seed=90 + i, root=.5)
    H.done()
    obj('tie', *tube([tie + V((math.cos(a) * .085, .04 + math.sin(a) * .05, math.sin(a) * .075)) for a in np.linspace(0, 2 * PI, 17)], .042, 8), 'red')
    H = Hair('hairTail', .005, (1.10, .05))
    for i in range(12):  # 馬尾：先往上拋，再彎著垂下，尾端散開
        a = 2 * PI * i / 12
        q = V((math.cos(a), math.sin(a) * .7, 0))
        ln = 1 + .20 * math.sin(i * 2.4)
        H.flow([tie, tie + V((q.x * .10, .22 + q.y * .08, .13)), tie + V((q.x * .23, .47 + q.y * .20, -.22)), tie + V((q.x * .25 + .05, .52 + q.y * .22, -.95 * ln)), tie + V((q.x * .20 - .04, .46 + q.y * .18, -1.65 * ln)), tie + V((q.x * .16 + .12, .56 + q.y * .15, -2.35 * ln))], .13, (q.x, q.y + .35, .2), 4, seed=120 + i, root=.35, thick=.5, n=20)
    H.done()


def short_hair(bvh, P, faces, N):  # 俐落短髮
    near = nearer(bvh)
    scalp(P, N, faces, .035)
    H = Hair('hairBack', .0045)
    for ring, (n, z0, z1, w) in enumerate(((14, 1.28, .14, .125), (12, 1.36, .44, .13), (9, 1.42, .78, .13))):
        for i in range(n):
            a = ((i + .5 * (ring % 2)) / (n - 1) * 2 - 1) * (1.95 + .1 * ring)
            d = V((math.sin(a), math.cos(a), 0))
            z = z1 + .34 * max(0, abs(a) - 1.2) + .05 * math.sin(i * 2.3)
            up = .022 * ring
            H.flow([near((d.x * .08, .08 + d.y * .08, 1.5), .02), near(V((d.x * .45, d.y * .45, z0)), .06 + up), near(V((d.x * .75, d.y * .75, (z0 + z) / 2)), .075 + up), near(V((d.x * .75, d.y * .75, z)), .055 + up) + V((d.x * .08, d.y * .08, -.02))], w, (d.x, d.y, .3), 3, seed=200 + ring * 20 + i, root=.3, thick=.20)
    H.done()
    H = Hair('hair')
    sides(H, near, [(-.26, .40, .75, 0, 5), (-.14, .46, .7, .015, 4)])
    bangs(H, near, [(-.31, -.48, .60, .85, 4), (.32, .49, .56, .85, 4), (-.20, -.34, .74, .95, 4), (.26, .40, .70, .9, 4), (-.08, -.20, .70, .95, 4), (.17, .27, .78, .9, 4), (.03, -.05, .66, .95, 4), (.10, .13, .74, .8, 4)])
    for i, (dx, dy, dz) in enumerate(((.18, .04, .08), (-.17, .10, .07), (.05, .20, .10), (-.06, .22, .06))):
        b = near((dx * .4, .06, 1.5), .03)
        H.flow([b, b + V((dx * .4, dy * .3, dz)), b + V((dx, dy, dz * .7))], .05, (-dx, 0, 1), 3, seed=290 + i, root=.5)
    H.done()


def long_hair(bvh, P, faces, N):  # 中分長直髮
    near = nearer(bvh)
    scalp(P, N, faces, .035)
    H = Hair('hairBack', .0045)
    for i in range(17):
        t = i / 16 * 2 - 1
        a = t * 2.05
        d = V((math.sin(a), math.cos(a), 0))
        e = V((t * .66, .60 - .30 * t * t, 0))
        H.flow([near((d.x * .05, .06 + d.y * .06, 1.5), .02), near(V((d.x * .45, d.y * .45, 1.32)), .06), near(V((d.x * .75, d.y * .75, .85)), .075), near(V((d.x * .72, d.y * .72, .35)), .07), e + V((0, 0, -.6)), e + V((t * .04, .06, -1.6)), e + V((t * .06 + .04 * math.sin(i * 2), .10, -2.5 + .18 * math.sin(i * 1.7)))], .125, (d.x, d.y, .15), 4, seed=300 + i, root=.3, thick=.22, n=22)
    H.done()
    H = Hair('hair')
    sides(H, near, [(-.26, -.75, .85, .0, 4), (-.14, -.45, .8, .02, 4)])
    bangs(H, near, [(-.12, -.50, .50, .95, 4), (.12, .50, .50, .95, 4), (-.07, -.43, .72, .95, 4), (.07, .43, .72, .95, 4), (-.03, -.28, .88, .85, 4), (.03, .28, .88, .85, 4)])
    H.done()


HAIR = dict(tail=tail_hair, short=short_hair, long=long_hair)


# ======== 全身：六成是腿，約七頭身 ========
JN = dict(body=(0, 0, 5.30), chest=(0, 0, 5.95), head=(0, 0, 8.38))
for i_, s_ in enumerate((-1, 1)):  # [右, 左]
    JN.update({f'arm{i_}': (s_ * .98, 0, 7.72), f'elbow{i_}': (s_ * .98, 0, 6.28), f'hand{i_}': (s_ * .98, 0, 4.95), f'leg{i_}': (s_ * .40, 0, 5.05), f'knee{i_}': (s_ * .40, 0, 2.85), f'foot{i_}': (s_ * .40, 0, .50), f'hem{i_}': (0, 0, 5.45)})
PAR = dict(chest='body', head='chest', **{f'{a}{i}': (b if b in ('chest', 'body') else f'{b}{i}') for a, b in (('arm', 'chest'), ('elbow', 'arm'), ('hand', 'elbow'), ('leg', 'body'), ('knee', 'leg'), ('foot', 'knee'), ('hem', 'body')) for i in (0, 1)})
EMPTY = {}
HEAD = Matrix.Translation((0, -.10, 8.42)) @ Matrix.Scale(.97, 4)
TZ = [4.75, 5.05, 5.45, 5.95, 6.5, 7.05, 7.45, 7.75, 7.95, 8.10]
TX = [.66, .74, .70, .60, .68, .82, .91, .84, .56, .32]
TY = [.46, .50, .46, .41, .46, .52, .50, .41, .33, .26]


class On:
    """with On('chest'): 裡面用全身座標做的零件，掛到這個關節"""
    def __init__(self, joint, change=None):
        self.j, self.m = joint, change

    def __enter__(self):
        self.old = set(scene.objects)

    def __exit__(self, *_):
        for o in set(scene.objects) - self.old:
            if self.m:
                o.data.transform(self.m)
                o['line'] *= self.m.to_scale().x
            o.data.transform(Matrix.Translation(-V(JN[self.j])))
            o.parent = EMPTY[self.j]


ang = lambda n: [2 * PI * i / n for i in range(n)]


def torso(a, z, off=0):
    rx, ry = np.interp(z, TZ, TX) + off, np.interp(z, TZ, TY) + off
    c, q = math.cos(a), math.sin(a)
    k = (abs(q) ** 2.2 + abs(c) ** 2.2) ** (-1 / 2.2)
    return V((q * k * rx, -c * k * ry, z))


def band(z0, z1, off, mat, name='belt', bulge=.02, line=.008):
    rows = [(off - .05, z0), (off, z0 + .015), (off + bulge, (z0 + z1) / 2), (off, z1 - .015), (off - .05, z1)]
    obj(name, *grid([[torso(a, z, o) for a in ang(56)] for o, z in rows]), mat, line)


def limb(name, x, rows, mat, line=.008, n=24):  # rows：(z, 粗細, 前後位移)
    obj(name, *grid([[V((x + math.cos(a) * w, y + math.sin(a) * w, z)) for a in ang(n)] for z, w, y in rows]), mat, line)


def hands(extra=False):
    fist = dict(index=(68, 160, 212), middle=(72, 166, 220), ring=(76, 170, 224), pinky=(78, 172, 226))
    ease = dict(index=(12, 34, 52), middle=(18, 44, 66), ring=(24, 52, 76), pinky=(28, 58, 84))
    out = None
    for i, s in enumerate((-1, 1)):
        if extra and not i:
            continue
        closed = extra or not i or 'weapon_twin' in WEAR and not GAME_MODE  # 左手只有拿雙刀時握拳
        thumb = ((.55, .55, -.62), (.35, .60, -.75), (.10, .62, -.80)) if not closed else ((.60, .62, -.50), (-.05, .78, -.62), (-.62, .62, -.48))
        me, P, Q, W, uniq, joints, tips, org = hand_shape(fist if closed else ease, thumb, .12 if closed else .5, 1.0, 8 if closed else 4)
        with On(f'hand{i}'):
            M = Matrix.Translation(JN[f'hand{i}']) @ Matrix.Rotation(s * PI / 2, 4, 'Z') @ Matrix.Diagonal((-s, 1, 1, 1)) @ Matrix.Scale(5.4, 4)
            M3, Mt = np.array(M.to_3x3()), np.array(M.translation)
            go = lambda p, org=org, M3=M3, Mt=Mt: (np.asarray(p) - org) @ M3.T + Mt  # 先記住這隻手的位置，迴圈換手後才不會跟著變
            put(me, go(Q))
            if i:
                me.flip_normals()
            smooth_normals(me, 20)
            glove = sum(W[k] for k, (f, n) in enumerate(uniq) if f == 'palm' or n == 0) > .5
            o = finish('hand', me, MATS['skin'], .007)
            o['piece'] = 'fist' if extra else 'palm' if i else 'base'
            me.materials.append(MATS['navy'])
            for f in me.polygons:
                f.material_index = int(all(glove[v] for v in f.vertices))
            if not i:
                curl = np.mean([Q[W[uniq.index((f, k))] > .6].mean(0) for f in ('index', 'middle', 'ring') for k in (0, 1, 2)], axis=0)
                G = lambda x, y=0, z=0, go=go, curl=curl: V(go((1.43 + x, curl[1] + y, curl[2] + z)))
                globals()['GRIP_AT'] = G
                globals()['GRIP'] = tuple(G(0))  # 握把中心，武器骨頭的位置
                sword(G)
                for n in WEAR:
                    if n.startswith('weapon_'):
                        piece(n, lambda: SETS[n][1](G))


def sword(G):  # 青鋒長劍：G(沿劍身, 厚度, 寬度)
    lat = lambda rows, sy=1: grid([[G(x, math.cos(q) * r * sy, math.sin(q) * r) for q in ang(24)] for x, r in rows])
    obj('grip', *lat([(-.10 + .17 * i / 30, .0105 + .0012 * (i % 2)) for i in range(31)]), 'navy', .004)
    obj('pommel', *lat([(-.140, .003), (-.134, .013), (-.122, .018), (-.110, .014), (-.102, .017), (-.096, .010)]), 'gold', .006)
    f = tuple((G(0, 1, 0) - G(0, 0, 0)).normalized())
    parts = [lock([G(.080, 0, 0), G(.080, 0, s * .035), G(.094, 0, s * .066), G(.128, 0, s * .078)], .11, out=f, n=14, thick=.55, root=.9) for s in (-1, 1)]
    parts += [lock([G(.085, 0, s * .012), G(.115, 0, s * .024), G(.150, 0, s * .010)], .06, out=f, n=10, thick=.8, root=.9) for s in (-1, 1)]
    obj('guard', *join_faces(parts + [ball(G(.084), .115, 16, 10)]), 'gold', .006)
    shape = [(.09, .025), (.16, .031), (.34, .027), (.60, .026), (.80, .029), (.88, .024), (.985, .001)]
    T = lambda w: .0075 * min(1, w / .02)
    for s in (-1, 1):
        obj('swordgem', *ball(G(.084, s * .018), .052, 12, 8), 'glow', .004)
        obj('edge', *grid([[G(x, 0, s * w), G(x, T(w), s * w * .30), G(x, -T(w), s * w * .30)] for x, w in shape]), 'steel', .006, False)
        obj('fuller', *grid([[G(x, s * (T(w) + .0008), .0045 * k), G(x, s * (T(w) + .0008), -.0045 * k)] for x, w, k in ((.15, .03, .2), (.20, .03, 1), (.62, .027, .9), (.80, .029, .05))], closed=False), 'glow', 0)
    obj('blade', *grid([[G(x, T(w), w * .31), G(x, T(w), -w * .31), G(x, -T(w), -w * .31), G(x, -T(w), w * .31)] for x, w in shape]), 'teal', 0, False)


def trimmed(name, rows, mat, inner, trim='teal', line='gold', w=.055, sides=True):
    """一塊布，邊緣滾邊，內側再走一道金線"""
    sheet(name, rows, mat, inner, .04, .009)
    e = ([r[0] for r in rows] if sides else [rows[-1][0]]) + rows[-1][1:-1] + ([r[-1] for r in rows[::-1]] if sides else [rows[-1][-1]])
    obj(name + 'Trim', *tube(e, w, 7), trim, .008)
    if line:
        k = N_(2, 1)
        g = ([r[k] for r in rows[:-k]] if sides else [rows[-1 - k][k]]) + rows[-1 - k][k + 1:-k - 1] + ([r[-k - 1] for r in rows[:-k][::-1]] if sides else [rows[-1 - k][-k - 1]])
        c = V((0, 0, 0))
        g = [p + V((p.x, p.y, 0)).normalized() * .012 for p in g]
        obj(name + 'Line', *tube(g, .016, 5), line, 0)


def outfit_robe():  # 青雲長衣
    with On('chest'):
        rows = []
        for z in np.linspace(5.55, 8.05, 24):
            g = .10 + .62 * min(1, max(0, (z - 6.2) / 1.73)) ** 1.1
            rows.append([torso(a, z, .075) for a in np.linspace(g, 2 * PI - g, 49)])
        sheet('coat', rows, 'white', 'teal', .04, .009)
        for s, k in ((-1, 0), (1, -1)):  # 領緣：寬的青色襟邊加金線
            e = [r[k] for r in rows]
            q = [(p + V((0, -.03, 0))) for p in e]
            inn = V((-s, 0, 0)) if k == 0 else V((-s, 0, 0))
            rs = []
            for p in q:
                x = V((1 if k == 0 else 1, 0, 0))
                o = 1 if p.x > 0 else -1
                rs.append([p + V((o * .20, .035, 0)), p + V((o * .19, -.03, 0)), p + V((o * .02, -.045, 0)), p + V((-o * .03, -.01, 0)), p + V((-o * .02, .04, 0))])
            obj('lapel', *grid(rs), 'teal', .008)
            obj('lapelLine', *tube([p + V(((1 if p.x > 0 else -1) * .20, .0, 0)) for p in q], .022, 6), 'gold', .004)
        # 胸前的金扣與紅繩
        for z in (6.55, 6.95):
            p = [torso(a, z, .11) for a in np.linspace(-.5, .5, 9)]
            obj('cord', *tube([V((q.x, q.y - .02, q.z - .10 * (1 - (q.x / p[-1].x) ** 2))) for q in p], .028, 7), 'red', .005)
            for q in (p[0], p[-1]):
                obj('clasp', *ball(q, (.075, .05, .075), 14, 8), 'gold', .005)
    with On('body'):
        band(5.42, 5.98, .12, 'teal', 'sash')
        band(5.56, 5.84, .165, 'navy', 'belt')
        for z in (5.56, 5.84):
            r = [torso(a, z, .175) for a in ang(56)]
            obj('beltrim', *tube(r + r[:1], .024, 6), 'gold', .005)
        c = torso(0, 5.70, .20)
        obj('buckle', *ball(c, (.24, .07, .22), 24, 10), 'gold', .007)
        obj('buckleGem', *ball(c + V((0, -.06, 0)), (.12, .06, .11), 16, 8), 'glow', .005)
        obj('buckleWing', *join_faces([lock([c + V((s * .18, 0, .05 * q)), c + V((s * .38, .03, .13 * q)), c + V((s * .56, .10, .06 * q))], .055, n=10, thick=.5) for s in (-1, 1) for q in (-1, 1)]), 'gold', .006)
    for i, s in enumerate((-1, 1)):
        with On(f'hem{i}'):  # 下襬左右兩片，各跟著同側的腿
            rows = []
            for r in range(N_(18, 11)):
                t = r / N_(17, 10)
                row = []
                for q in range(N_(45, 25)):
                    u = q / N_(44, 24)
                    a = .40 + .10 * t + (PI - .46 - .10 * t) * u
                    pl = (.02 + .30 * t ** .9) * drape(u, t, 5, 1.1 + s)
                    R1, R2 = .80 + .80 * t ** .9 + pl, .60 + .82 * t ** .9 + pl
                    row.append(V((s * math.sin(a) * R1, -math.cos(a) * R2 + .10 * t * t, 5.52 - (3.55 + .45 * u) * t)))
                rows.append(row[::-1] if s > 0 else row)
            trimmed('skirt', rows, 'white', 'teal', w=.05)
        up = [(7.91, .05, 0), (7.89, .13, 0), (7.82, .215, 0), (7.68, .28, 0), (7.4, .30, 0), (7.0, .29, 0), (6.6, .30, .01), (6.42, .325, .0)]
        with On(f'arm{i}'):
            x = s * .98
            if not GAME_MODE:  # 遊戲裡和下半截連成一整塊，手肘才沒有接縫；預覽圖不會彎布，所以分開
                limb('sleeveTop', x, up + [(6.22, .345, .01)], 'white', .009)
            if not i:  # 右臂的臂環
                limb('armband', x, [(7.10, .27, 0), (7.10, .315, 0), (6.86, .315, 0), (6.86, .27, 0)], 'teal', .007)
                for z in (7.10, 6.86):
                    r = [V((x + math.cos(a) * .325, math.sin(a) * .325, z)) for a in ang(24)]
                    obj('rim', *tube(r + r[:1], .022, 6), 'gold', .005)
        with On(f'elbow{i}'):
            rows = []
            for k in range(12):
                t = k / 11
                row = []
                for a in np.linspace(0, 2 * PI, 41):
                    pl = .05 * t * (math.sin(5 * a + t * 2) + .5 * math.sin(9 * a))
                    rx, ry = .33 + .11 * t + pl * .6, .34 + .34 * t ** 1.3 + pl
                    bk = max(0, math.sin(a))
                    row.append(V((x + math.cos(a) * rx, .20 * t ** 1.4 + math.sin(a) * ry, 6.36 - 1.02 * t - .42 * bk ** 1.4 * t ** 2)))
                rows.append(row[::-1])
            if GAME_MODE:
                rows = [[V((x + math.cos(a) * w, y + math.sin(a) * w, z)) for a in np.linspace(0, 2 * PI, 41)][::-1] for z, w, y in up] + rows
            trimmed('sleeve', rows, 'white', 'teal', w=.05, sides=False)
            limb('bracer', x, [(5.55, .16, 0), (5.53, .225, 0), (5.05, .175, 0), (5.03, .12, 0)], 'leather', .007)
            for z, w in ((5.52, .235), (5.06, .185)):
                r = [V((x + math.cos(a) * w, math.sin(a) * w, z)) for a in ang(24)]
                obj('cuff', *tube(r + r[:1], .026, 7), 'gold', .005)
    # 左肩的護甲：三層青色甲片，金邊
    with On('arm1'):
        for n in range(3):
            r = .47 - .02 * n
            T = Matrix.Translation(V((.98 + .02 + .075 * n, 0, 7.80 - .20 * n))) @ Matrix.Rotation(.38 + .08 * n, 4, 'Y')
            dome = [[T @ V((math.cos(a) * r * math.cos(t), math.sin(a) * r * 1.05 * math.cos(t), r * .72 * math.sin(t))) for a in ang(32)] for t in np.linspace(0, PI / 2 * .97, 8)]
            obj('pauldron', *grid(dome, caps=False), 'teal', .008)
            rim = [T @ V((math.cos(a) * r * 1.01, math.sin(a) * r * 1.06, 0)) for a in ang(32)]
            obj('rim', *tube(rim + rim[:1], .028, 7), 'gold', .006)
        c = V((1.20, -.34, 8.02))
        obj('stud', *ball(c, (.12, .10, .12), 16, 8), 'gold', .006)
        obj('studGem', *ball(c + V((.02, -.07, .02)), (.065, .05, .065), 12, 8), 'glow', .004)
        obj('wing', *join_faces([lock([c + V((-.02, 0, .04)), c + V((-.06 - .05 * n, .16, .16 + .03 * n)), c + V((-.04 - .10 * n, .40 + .05 * n, .30 - .05 * n))], .07, out=(.3, 0, 1), n=12, thick=.35, root=.7) for n in range(3)]), 'gold', .006)


def scarf():  # 赤色長圍巾：固定的識別
    with On('chest'):
        for z, r, w, tl in ((7.98, .44, .15, .10), (8.14, .37, .13, -.12)):
            ring = [V((math.sin(a) * r * 1.12, -math.cos(a) * r - .02, z + tl * -math.cos(a) * .8 + .02 * math.sin(3 * a))) for a in ang(40)]
            rows = [[p + V((math.sin(2 * PI * i / 40), -math.cos(2 * PI * i / 40), 0)) * w * math.cos(b) * (1 + .12 * math.sin(4 * PI * i / 40 * 2 + b)) + V((0, 0, w * 1.05 * math.sin(b))) for b in ang(12)] for i, p in enumerate(ring)]
            vs, fs = grid(rows + rows[:1], caps=False)
            obj('scarf', vs, [f[::-1] for f in fs], 'red', .009)
        for s, ln, sw in ((-1, 5.2, .5), (1, 4.3, 1.1)):
            rows = []
            for k in range(N_(30, 15)):
                t = k / N_(29, 14)
                c = V((s * (.18 + .95 * t ** 1.2) + .30 * math.sin(t * 6 + sw) * t, .42 + 1.75 * t ** .8 + .42 * math.sin(t * 7.5 + sw) * t ** .7, 7.95 - ln * t * (.62 + .22 * t)))
                w = .20 + .16 * t
                tw = 1.0 * math.sin(t * 4.5 + sw) * t
                d = V((math.cos(tw) * 1.0, math.sin(tw) * .7, .10 * s))
                rows.append([c + d * w * u + V((0, .055 * math.cos(u * 6 + t * 5), 0)) for u in np.linspace(-1, 1, N_(9, 5))])
            sheet('scarfTail', rows, 'red', 'redDeep', .035, .009)
            for k, th in ((N_(-3, -2), .028), (-1, .05)):
                obj('scarfEnd', *tube([p for p in rows[k]], th, 6), 'gold', .006)


def circlet():  # 星紗額冠，用頭部座標
    P_ = [V((math.sin(a) * .655, -math.cos(a) * .665 + .02, 1.02 + .10 * (1 - math.cos(a)) / 2 * 1.2)) for a in ang(56)]
    obj('circlet', *tube(P_ + P_[:1], .030, 8), 'gold', .007)
    f = V((0, -.70, .99))
    obj('circletWing', *join_faces([lock([f + V((s * .03, 0, .02 * q)), f + V((s * .12, .01, .05 + .07 * q)), f + V((s * .25, .07, .12 + .08 * q))], .034, n=10, thick=.5) for s in (-1, 1) for q in (0, 1)]), 'gold', .005)
    obj('starGem', *grid([[f + V((x * k, -.03 - .045 * (1 - k), z * k)) for x, z in ((0, .13), (.055, 0), (0, -.15), (-.055, 0))] for k in (1.0, .45)]), 'glow', .007, False)
    for s in (-1, 1):  # 兩側的羽飾與青紗
        b = V((s * .665, .02, 1.07))
        obj('feather', *join_faces([lock([b, b + V((s * .09, .10, .08 + .10 * n)), b + V((s * (.13 + .02 * n), .34 + .05 * n, .14 + .20 * n))], .055, out=(s, 0, 0), n=12, thick=.3, root=.7) for n in range(3)]), 'gold', .006)
        obj('featherGem', *ball(b + V((s * .035, 0, .01)), (.04, .06, .06), 12, 8), 'glow', .005)
        rows = [[b + V((s * (.04 + .10 * t), .10 + .30 * t + .06 * math.sin(t * 7), -.05 - 1.55 * t)) + V((0, u * (.05 + .03 * t), 0)) for u in (-1, -.3, .3, 1)] for t in np.linspace(0, 1, 16)]
        sheet('veil', rows if s < 0 else [r[::-1] for r in rows], 'teal', 'teal', .02, .006)


def legs():
    for i, s in enumerate((-1, 1)):
        x = s * .40
        with On(f'leg{i}'):
            limb('thigh', x, [(5.25, .36, 0), (4.9, .39, 0), (4.2, .37, -.01), (3.4, .315, -.02), (2.95, .285, -.02), (2.70, .28, -.02)], 'navy')
        with On(f'knee{i}'):  # 雲頭布靴
            limb('knee', x, [(3.02, .20, -.03), (2.95, .275, -.03), (2.75, .29, -.03), (2.4, .285, .01)], 'navy')
            limb('boot', x, [(2.50, .24, .01), (2.48, .335, .01), (2.0, .335, .04), (1.4, .285, .05), (.85, .225, .03), (.45, .225, 0)], 'white', .009)
            limb('bootCuff', x, [(2.30, .30, .02), (2.30, .355, .02), (2.42, .375, .01), (2.56, .375, .01), (2.56, .30, .01)], 'teal', .008)
            for z, w in ((2.30, .362), (2.56, .38)):
                r = [V((x + math.cos(a) * w, .015 + math.sin(a) * w, z)) for a in ang(24)]
                obj('bootTrim', *tube(r + r[:1], .024, 6), 'gold', .005)
            for z0 in (.95, 1.28):  # 綁帶
                w = np.interp(z0, [.85, 1.4], [.225, .285]) + .012
                r = [V((x + math.cos(a) * w, .045 + math.sin(a) * w, z0 + .10 * math.sin(a))) for a in ang(24)]
                obj('strap', *tube(r + r[:1], .030, 6), 'navy', .005)
            obj('kneeGem', *ball((x, -.34, 2.62), (.11, .06, .14), 14, 8), 'gold', .006)
        with On(f'foot{i}'):
            prof = ((.24, .16, .06, .44), (.14, .21, .04, .56), (-.05, .225, .04, .60), (-.30, .23, .04, .46), (-.55, .225, .04, .33), (-.75, .175, .05, .30), (-.88, .09, .08, .27))
            sup = lambda y, w, z0, z1: [V((x + math.copysign(abs(math.cos(a)) ** .8, math.cos(a)) * w, y, z0 + (z1 - z0) * (.5 + .5 * math.copysign(abs(math.sin(a)) ** .75, math.sin(a))))) for a in ang(20)]
            obj('shoe', *grid([sup(*q) for q in prof]), 'white', .009)
            obj('sole', *grid([sup(y, w + .022, 0, .10) for y, w, _, _ in prof]), 'navy', .008)
            obj('toe', *tube([(x, -.66, .24), (x, -.88, .28), (x, -.98, .42), (x, -.90, .56), (x, -.80, .50)], lambda t: .085 * (1 - t) ** .6 + .012, 10, 14), 'teal', .007)


def pendant():  # 平安玉佩，掛左腰
    with On('hem1'):
        b = V((.62, -.66, 5.50))
        obj('string', *tube([b, b + V((.04, -.08, -.45))], .018, 6), 'red', .004)
        c = b + V((.05, -.10, -.64))
        r = [c + V((math.cos(a) * .15, -math.cos(a) * .03, math.sin(a) * .15)) for a in ang(24)]
        obj('jade', *tube(r + r[:1], .058, 8), 'jade', .006)
        obj('tassel', *join_faces([lock([c + V((dx * .3, 0, -.18)), c + V((dx, -.05, -.55)), c + V((dx * 1.3, -.10, -.98))], .045, n=8) for dx in (-.07, -.024, .024, .07)]), 'red', .005)


def arms():  # 貼身衣的手臂，穿別件衣服時才看得到上臂
    for i, s in enumerate((-1, 1)):
        x = s * .98
        with On(f'arm{i}'):
            limb('uparm', x, [(7.86, .08, 0), (7.80, .17, 0), (7.6, .235, 0), (7.0, .225, 0), (6.6, .205, 0), (6.28, .20, 0), (6.1, .20, 0)], 'navy')
        with On(f'elbow{i}'):
            limb('forearm', x, [(6.45, .19, 0), (6.28, .20, 0), (6.1, .205, 0), (5.7, .195, 0), (5.1, .155, 0)], 'navy')


def piece(name, make):
    """記下這些零件屬於哪一塊：本體、或某件裝備"""
    old = set(scene.objects)
    make()
    for o in set(scene.objects) - old:
        o['piece'] = o.get('piece') or name


def body(**look):
    for n in JN:
        e = bpy.data.objects.new('J_' + n, None)
        EMPTY[n] = e
        scene.collection.objects.link(e)
        e.parent = EMPTY.get(PAR.get(n))
        e.location = V(JN[n]) - V(JN[PAR[n]] if n in PAR else (0, 0, 0))
    def base():
        with On('head', HEAD):
            head(**look)
        with On('chest'):
            obj('suit', *grid([[torso(a, z) for a in ang(44)] for z in np.linspace(5.3, 8.10, 22)]), 'navy', .008)
            limb('neck', 0, [(8.0, .25, .02), (8.35, .225, .0), (8.75, .225, -.02)], 'skin', .006)
        with On('body'):
            obj('hips', *grid([[torso(a, z) for a in ang(44)] for z in np.linspace(4.75, 5.6, 8)]), 'navy', .008)
        arms()
        legs()
        scarf()
        hands()

    def crown():
        with On('head', HEAD):
            circlet()
    piece('base', base)
    if GAME_MODE:
        hands(True)
    piece('head_circlet', crown)
    piece('body_robe', outfit_robe)
    piece('charm_jade', pendant)
    for n in WEAR:
        where, make = SETS[n]
        if n == 'weapon_twin':
            with On('hand1'):
                piece(n, lambda: avatar_gear_common.twin_left(GRIP_AT))
        if where == 'head':
            with On('head', HEAD):
                piece(n, make)
        elif where is None:
            piece(n, make)
    for o in scene.objects:  # 混在同一個函式裡的，依名稱分開
        n = o.name.split('.')[0]
        if o.get('piece') == 'base' and n in ('grip', 'pommel', 'guard', 'swordgem', 'edge', 'fuller', 'blade'):
            o['piece'] = 'weapon_sword'
        if o.get('piece') == 'base' and n in ('boot', 'bootCuff', 'bootTrim', 'strap', 'kneeGem', 'shoe', 'sole', 'toe'):
            o['piece'] = 'feet_cloud'
    if not GAME_MODE:  # 預覽：換上指定的裝備，拿掉同部位的預設裝備
        for o in list(scene.objects):
            n = o.get('piece') or ''
            if n not in WEAR and n.split('_')[0] in [w.split('_')[0] for w in WEAR]:
                bpy.data.objects.remove(o)


import avatar_gear, avatar_gear_common
avatar_gear.setup(globals())
avatar_gear_common.setup(globals())
SETS = {**avatar_gear.SETS, **avatar_gear_common.SETS}
WEAR = list(SETS) if GAME_MODE else [n for n in PART.split(',') if n in SETS]


def stance():  # 只給預覽圖用
    def turn(n, x=0, y=0, z=0):
        EMPTY[n].rotation_euler = (x, y, z)
    turn('chest', .02, 0, .10)
    turn('head', .03, 0, -.12)
    turn('arm0', -.10, .30)
    turn('elbow0', -.42)
    turn('hand0', .55, 0, 0)
    turn('arm1', .10, -.26)
    turn('elbow1', -.30)
    turn('leg0', -.10, .09)
    turn('leg1', .10, -.10)
    turn('knee1', .05)
    turn('hem0', -.04, .03)
    turn('hem1', .04, -.03)


def showcase(name):
    bpy.context.view_layer.update()
    mine = [o for o in scene.objects if o.type == 'MESH' and o.get('piece') == name]
    P = np.array([o.matrix_world @ v.co for o in mine for v in list(o.data.vertices)[::3]])
    if name in ('weapon_twin',):  # 雙刀只拍右手那把
        solo = [o for o in mine if o.parent == EMPTY['hand0']]
        P = np.array([o.matrix_world @ v.co for o in solo for v in list(o.data.vertices)[::3]])
    elif name.startswith('feet'):
        solo = mine
    else:
        solo = mine
    c = (P.max(0) + P.min(0)) / 2
    r = float(np.linalg.norm(P - c, axis=1).max()) * 2.06
    views = [(.45, .10), (-.9, .16), (PI - .5, .12)]
    if name.startswith('weapon'):  # 對著武器的扁平面拍
        w, U = np.linalg.eigh(np.cov((P - P.mean(0)).T))
        d = U[:, 0] * (1 if U[1, 0] < 0 else -1)
        yaw, pitch = math.atan2(d[0], -d[1]), math.asin(max(-1, min(1, d[2])))
        views = [(yaw, pitch), (yaw + .8, pitch), (yaw, pitch)]
    shots = [(tuple(c), y, p, r, 900, 900) for y, p in views]
    if name.startswith('weapon'):  # 第三張靠近護手
        g = [o for o in solo if o.name.startswith('guard')]
        q = np.mean([o.matrix_world @ v.co for o in g for v in o.data.vertices], axis=0)
        shots[2] = (tuple(q), *views[2], 2.6, 900, 900)
    shots.append(((0, 0, 5.5), .32 if not name.startswith('charm') else .1, .03, 12.2 if name != 'weapon_spear' else 13, 900, 900))

    def before(i):
        for o in scene.objects:
            if o.type == 'MESH':
                o.hide_render = i < 3 and o not in solo
    k = r / 4.4
    render(shots, [max(.35, k), max(.35, k), .7 if name.startswith('weapon') else max(.35, k), 1.7], before, 2)


if PART == 'head':
    head()
    render([((0, 0, .62), 0, 0, 2.3, 800, 900), ((0, 0, .62), .7, .03, 2.3, 800, 900), ((0, .3, .2), 1.57, 0, 4.2, 800, 900), ((0, 0, .2), 2.7, .1, 4.2, 800, 900)], [1, 1, 1.4, 1.4])
elif PART == 'looks':  # 捏臉示範：臉型、眼型、髮型、顏色任意搭配
    LOOKS = [dict(), dict(face=dict(Toon_Anime_Kid=.55, Real_MALE=.45), eyes='calm', hair='short', brow=1.35, colors=dict(hair=0x3a3a4c, hairDeep=0x25243a, brow=0x1d1b2b, iris=0xd99a2e, irisDeep=0x6b3510)),
             dict(face=dict(Toon_Anime_Kid=1.0, Real_FEMALE=.0), eyes='round', hair='long', brow=.7, colors=dict(hair=0xe89aa8, hairDeep=0xb8607c, brow=0xa04a64, iris=0x9a62d8, irisDeep=0x3e2170, skin=0xfbe3d4)),
             dict(face=dict(Toon_Anime_Kid=.7, Toon_MALE=.2), eyes='sharp', hair='short', brow=1.2, colors=dict(hair=0xd8683a, hairDeep=0x9a3a2a, brow=0x7a2c20, iris=0x3fae6a, irisDeep=0x14502e, skin=0xd9a07c))]
    for i, l in enumerate(LOOKS):
        old = set(scene.objects)
        paint({**PALETTE, **l.pop('colors', {})})
        head(**l)
        for o in set(scene.objects) - old:
            o.matrix_world = Matrix.Translation((i * 2.0, 0, 0)) @ Matrix.Rotation(.42, 4, 'Z')
    render([((3.0, 0, .42), 0, 0, 8.0, 2400, 800)], [1.2])
elif PART == 'body' or WEAR and not GAME_MODE:
    body()
    stance()
    T = (0, 0, 5.2)
    if os.environ.get('ITEM'):  # 單件展示：三個角度的單品，加上穿在身上的樣子
        showcase(WEAR[0])
        sys.exit()
    near = [((0, .2, 8.9), PI * (.80 if 'crown' in PART else 1.12), .0, 3.0, 900, 1200), ((0, 0, 6.6), .3, .05, 4.4, 900, 1200), ((0, -.2, 1.5), .55, .22, 3.6, 900, 1200), ((.2, -.6, 4.6), -.5, .05, 5.2, 900, 1200)]
    if os.environ.get('NEAR'):  # 細節：後腦、胸口、鞋、腰
        render(near, [.8, 1.0, 1.0, 1.0])
    else:
        render([(T, .25, .02, 11.4, 900, 1200), (T, -.65, .04, 11.4, 900, 1200), (T, PI * .86, .05, 11.4, 900, 1200), ((0, 0, 8.3), .3, .02, 4.2, 900, 1200)], [1.7, 1.7, 1.7, 1.0])
elif PART == 'faces':  # 比較臉型用：每列一種，正面、斜側、側面
    mixes = [(FACE, 0), (FACE, 1.0)]
    for i, (f, jw) in enumerate(mixes):
        for k, yaw in enumerate((0, .7, 1.5, -1.5)):
            old = set(scene.objects)
            head(face=f, hair=None, jaw=jw)
            limb('neck', 0, [(-.75, .27, .10), (-.2, .235, .08), (.25, .235, .06), (.45, .23, .05)], 'skin', .006)
            for o in set(scene.objects) - old:
                o.matrix_world = (Matrix.Translation((k * 1.5 + (i % 2) * 6.2, 0, -(i // 2) * 2.1)) @ Matrix.Rotation(yaw, 4, 'Z'))
    render([((5.35, 0, .3), 0, 0, 12.4, 3200, 650)], [1.0])
elif PART == 'game':
    from export_avatar import run
    run(globals(), OUT)
