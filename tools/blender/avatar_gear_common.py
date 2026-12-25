# 分身的通用裝備（不屬於哪個地標主題）：雙月短刃、破陣長槍、玄鐵戰盔、風羽斗笠、山紋重甲、夜行短裝、鎮岳鐵靴、踏燕靴、赤焰符、流風鈴。
# 用法和 avatar_gear.py 相同：setup() 接工具，SETS 是「裝備塊名稱 → (掛在哪, 做法)」。
import math
import numpy as np
from kit import *
import avatar_gear as base


def setup(q):
    for n in ('On', 'torso', 'band', 'limb', 'trimmed', 'ang', 'N_', 'toon', 'flat', 'JN', 'HEAD'):
        globals()[n] = q[n]
    for n in ('loop', 'ring', 'facing', 'aimed', 'out_of'):
        globals()[n] = getattr(base, n)
    for n, c, sh in (('iron', 0x59667f, (.78, 0xb9c8de)), ('ironLight', 0x8796b0, (.74, 0xe6f0ff)), ('ironDeep', 0x2c3346, None), ('moon', 0x3a4a86, (.80, 0x8fa8ee)), ('night', 0x40365f, None), ('nightDeep', 0x272139, None), ('nightLight', 0x64568e, None),
                     ('straw', 0xe2c07c, None), ('strawDeep', 0xb58b48, None), ('strawDark', 0x7c5a34, None), ('paper', 0xf0d9a0, None), ('wood', 0x5a2f30, (.84, 0x9c5a50))):
        toon(n, c, sh)
    flat('ember', 0xff8a3c)
    flat('emberCore', 0xffe08a)


lat = lambda G, rows, n=20: grid([[G(x, math.cos(q) * r, math.sin(q) * r) for q in ang(n)] for x, r in rows])


# ======== 武器：G(沿武器, 厚度, 寬度)，寬度正向是握著時的上方 ========
def moon_blade(G):  # 雙月短刃：刃口在外弧，刀背托著一輪小月
    obj('grip', *lat(G, [(-.100 + .165 * i / 26, .0112 + .0014 * (i % 2)) for i in range(27)]), 'navy', .004)
    obj('pommel', *lat(G, [(-.104, .008), (-.100, .017), (-.090, .017), (-.086, .010)]), 'gold', .005)
    r = [G(-.134 + math.cos(a) * .028, 0, math.sin(a) * .028) for a in ang(20)]
    obj('pommel', *tube(r + r[:1], .036, 8), 'gold', .006)
    f = tuple((G(0, 1, 0) - G(0, 0, 0)).normalized())
    # 護手：一上一下兩道月牙
    obj('guard', *join_faces([lock([G(.072, 0, s * .004), G(.070, 0, s * .046), G(.098, 0, s * .076), G(.140, 0, s * .072)], .10, out=f, n=14, thick=.55, root=.9) for s in (-1, 1)] + [ball(G(.078), (.12, .11, .12), 14, 9)]), 'gold', .006)
    for s in (-1, 1):
        obj('swordgem', *ball(G(.078, s * .020), (.055, .05, .055), 10, 7), 'glow', .004)
    # 刀身：中線往上彎成月牙；edge 是外弧、back 是刀背
    n = N_(40, 11)
    P = []
    for i in range(n):
        t = i / (n - 1)
        a = -.30 + 1.42 * t
        c = V((.095 + .56 * math.sin(.30) + .56 * math.sin(a), 0, .56 * (math.cos(.30) - math.cos(a)) + .0))
        w = .050 * (math.sin(PI * min(1, .22 + .80 * t)) ** .8) * (1 - t ** 6) + .0006
        d = V((math.cos(a), 0, math.sin(a)))
        o = V((d.z, 0, -d.x))
        P.append((c, o, w, t))
    pt = lambda c, o, k, y: G(c.x + o.x * k, y, c.z + o.z * k)
    for y in (-1, 1):
        up = G(0, y) - G(0)
        T = lambda w: .0100 * min(1, w / .018)
        aimed('edge', facing(grid([[pt(c, o, w * 1.15, 0), pt(c, o, w * .25, y * T(w) * .75)] for c, o, w, t in P], closed=False), up), 'steel', .006, False)
        aimed('blade', facing(grid([[pt(c, o, w * .25, y * T(w) * .75), pt(c, o, -w * .62, y * T(w)), pt(c, o, -w * .80, 0)] for c, o, w, t in P], closed=False), up), 'moon', .006, False)
        aimed('fuller', facing(grid([[pt(c, o, w * (.02 + k * .10 * math.sin(PI * min(1, max(0, (t - .06) / .78)))), y * (T(w) * .86 + .0016)) for k in (-1, 1)] for c, o, w, t in P if .05 < t < .86], closed=False), up), 'glow', 0, False)
    # 刀背上的小月環
    c, o, w, t = P[round((n - 1) * .44)]
    m = c - o * (w * .80 + .016)
    h = [V((m.x + math.cos(a) * .030, 0, m.z + math.sin(a) * .030)) for a in np.linspace(-.5, 3.9, 16)]
    obj('guard', *tube([G(p.x, 0, p.z) for p in h], lambda t: .010 + .040 * math.sin(PI * t) ** .8, 8), 'gold', .005)
    obj('swordgem', *ball(G(m.x, 0, m.z), (.062, .062, .062), 12, 8), 'glow', .004)


def twin(G):
    moon_blade(G)


def twin_left(G):  # 左手那把是鏡像，面要翻回來
    old = set(bpy.context.scene.objects)
    moon_blade(lambda x, y=0, z=0: (lambda p: V((-p.x, p.y, p.z)))(G(x, y, z)))
    for o in set(bpy.context.scene.objects) - old:
        if not o.get('aimed'):  # aimed 的面在鏡像之後才指定朝向，本來就是對的
            o.data.flip_normals()


def spear(G):  # 破陣長槍：虎口吞刃、赤纓、朱漆槍桿
    f = tuple((G(0, 1, 0) - G(0, 0, 0)).normalized())
    obj('grip', *lat(G, [(-.62, .0125), (-.10, .0125), (.10, .0125), (1.02, .0125)], 14), 'wood', .006)
    wrap = [(-.13 + .26 * i / 34, .0134 + .0012 * (i % 2)) for i in range(35)]
    obj('grip', *lat(G, wrap, 14), 'navy', .004)
    for x, w in ((-.140, .012), (.140, .012), (-.40, .010), (.42, .010), (.70, .010)):
        obj('pommel', *lat(G, [(x - w, .012), (x - w * .8, .0178), (x + w * .8, .0178), (x + w, .012)], 16), 'gold', .005)
    for x0, x1 in ((.44, .68), (-.385, -.155)):  # 盤在桿上的金線
        obj('pommel', *tube([G(x0 + (x1 - x0) * t, math.cos(t * 4 * PI) * .0138, math.sin(t * 4 * PI) * .0138) for t in np.linspace(0, 1, N_(40, 17))], .016, 5), 'gold', 0)
    obj('pommel', *lat(G, [(-.615, .012), (-.62, .021), (-.650, .023), (-.672, .017), (-.745, .001)], 12), 'gold', .006)
    # 赤纓：往下垂的一圈毛
    for k, (r0, r1, L, m) in enumerate(((.018, .064, .22, 'red'), (.018, .044, .30, 'redDeep'))):
        obj('pommel', *join_faces([lock([G(1.00, math.cos(a) * r0, math.sin(a) * r0), G(.95, math.cos(a) * r1, math.sin(a) * r1), G(.95 - L * (.8 + .2 * math.sin(i * 2.3)), math.cos(a + .2) * r1 * .8, math.sin(a + .2) * r1 * .8)], .105, out=G(0, math.cos(a), math.sin(a)) - G(0), n=N_(10, 6), thick=.5, root=.6) for i, a in enumerate(x + k * .3 for x in ang(9))]), m, .006)
    obj('pommel', *lat(G, [(.985, .014), (.990, .026), (1.012, .026), (1.03, .019), (1.055, .022), (1.075, .017)]), 'gold', .006)
    # 虎口：左右往前捲的牙
    P = [lock([G(1.040, 0, s * .010), G(1.040, 0, s * .062), G(1.085, 0, s * .108), G(1.180, 0, s * .102)], .125, out=f, n=14, thick=.6, root=.9) for s in (-1, 1)]
    P += [lock([G(1.050, 0, s * .012), G(1.022, 0, s * .056), G(.960, 0, s * .084)], .075, out=f, n=10, thick=.6, root=.9) for s in (-1, 1)]
    obj('guard', *join_faces(P + [ball(G(1.068), (.15, .13, .15), 14, 9)]), 'gold', .006)
    shape = [(1.075, .024), (1.10, .034), (1.13, .052), (1.165, .068), (1.20, .074), (1.24, .070), (1.31, .056), (1.39, .042), (1.47, .031), (1.55, .019), (1.61, .009), (1.655, .0006)]
    T = lambda w: .0165 * min(1, w / .034)
    for s in (-1, 1):
        obj('swordgem', *ball(G(1.068, s * .024), (.062, .05, .062), 10, 7), 'ember', .004)
        for y in (-1, 1):
            up = (G(0, y) - G(0)) * 3 + (G(0, 0, s) - G(0))
            aimed('edge', facing(grid([[G(x, 0, s * w), G(x, y * T(w) * .55, s * w * .55)] for x, w in shape], closed=False), up), 'steel', .006, False)
            aimed('blade', facing(grid([[G(x, y * T(w) * .55, s * w * .55), G(x, y * T(w), 0)] for x, w in shape], closed=False), up), 'iron', 0, False)
        d = [(1.115, .0005), (1.185, .017), (1.25, .0065), (1.50, .0040), (1.57, .0004)]
        aimed('fuller', facing(grid([[G(x, s * (T(float(np.interp(x, [a for a, _ in shape], [b for _, b in shape]))) + .0014), k * w) for k in (-1, 1)] for x, w in d], closed=False), G(0, s) - G(0)), 'ember', 0, False)


# ======== 頭部座標：下巴 0、頭頂 1.4，前方 -Y ========
def helm():  # 玄鐵戰盔：後面留口讓馬尾出來
    C = V((0, .06, .92))

    def dome(a, t, d=0):  # a 從正面算起；t 從盔沿 0 到頂 1
        k = math.cos(a)
        back = max(0, -k) ** 1.5
        lo = .15 * max(0, k) ** 2 - .10 * (1 - abs(k)) ** 1.2 + .72 * back
        th = lo + (PI / 2 - lo) * t
        c = math.cos(th)
        return C + V((math.sin(a) * c * (.755 + d), -k * c * (.80 + d), math.sin(th) * (.78 + d)))
    rows = [[dome(a, t) for a in ang(N_(56, 32))] for t in np.linspace(0, .985, N_(16, 9))]
    obj('helmDome', *grid(rows, caps=False), 'iron', .009)
    obj('helmIn', *facing(grid([[dome(a, 0, -.01) for a in ang(32)], [dome(a, .05, -.06) for a in ang(32)]], caps=False), lambda p: C - p), 'ironDeep', 0)
    loop([dome(a, .0, .012) for a in ang(N_(64, 40))], .036, 'gold', 'helmRim', 7, .006)
    for a in (-1.15, -.62, .62, 1.15):  # 盔面的脊線
        obj('helmRib', *tube([dome(a, t, .008) for t in np.linspace(.01, .97, 12)], lambda t: .034 - .016 * t, 6), 'ironLight', .005)
    # 眉心獸面：往上的主角、兩側長角、綠光
    f = dome(0, .10, .03)
    brow = [lock([f + V((s * .02, 0, -.02)), f + V((s * .20, .03, .03)), f + V((s * .46, .15, .20)), f + V((s * .62, .30, .58))], .088, out=(s * .3, -1, .2), n=16, thick=.5, root=.9) for s in (-1, 1)]
    brow += [lock([f + V((s * .02, -.02, .03)), f + V((s * .13, .0, .16)), f + V((s * .20, .08, .40))], .055, out=(s * .3, -1, .2), n=12, thick=.5, root=.9) for s in (-1, 1)]
    obj('helmHorn', *join_faces(brow + [lock([f + V((0, .0, -.13)), f + V((0, -.045, .05)), f + V((0, .06, .34)), f + V((0, .17, .52))], .070, out=(0, -1, .2), n=14, thick=.7, root=.5)]), 'gold', .006)
    obj('starGem', *ball(f + V((0, -.105, .07)), (.062, .045, .095), 14, 8), 'glow', .005)
    # 護頰：兩片往下包住臉側
    for s in (-1, 1):
        rows = []
        for t in np.linspace(0, 1, 9):
            z = .92 - .66 * t
            w = .36 * (1 - .55 * t ** 1.8)
            rows.append([V((s * (.735 - .08 * t - .05 * u * u), -.02 - .10 * t + u * w, z)) for u in np.linspace(-1, 1, 7)])
        rows = rows if s < 0 else [r[::-1] for r in rows]
        sheet('helmCheek', rows, 'iron', 'ironDeep', .035, .008)
        e = [r[0] for r in rows] + rows[-1][1:-1] + [r[-1] for r in rows[::-1]]
        obj('helmRim', *tube(e, .024, 6), 'gold', .005)
        p = V((s * .80, .0, .95))
        obj('helmStud', *ball(p, (.05, .115, .115), 16, 8), 'gold', .006)
        obj('featherGem', *ball(p + V((s * .035, 0, 0)), (.035, .06, .06), 12, 8), 'glow', .004)
    # 頂上的紅纓：從前往後的一排，尾端垂在馬尾上方
    top = C + V((0, .0, .78))
    obj('helmPost', *lathe([(.10, -.03), (.12, .02), (.06, .08), (.075, .13), (.02, .16)], c=tuple(top), n=16), 'gold', .006)
    q = top + V((0, 0, .11))
    obj('helmPlume', *join_faces([lock([q, q + V((x * .5, .10 + .05 * k, .30 - .05 * k)), q + V((x * 1.2, .46 + .08 * k, .30 - .16 * k)), q + V((x * 1.5, .86 + .02 * k, -.06 - .20 * k))], .125 - .012 * k, out=(x, -.2, 1), n=N_(16, 9), thick=.45, root=.4) for k in range(3) for x in ((-.10, .10) if k else (-.05, .05))]), 'red', .007)
    obj('helmPlume', *join_faces([lock([q, q + V((0, .06, .34)), q + V((0, .44, .44)), q + V((0, .92, .10))], .11, out=(0, -.2, 1), n=N_(16, 9), thick=.6, root=.4)]), 'redDeep', .007)


def hat():  # 風羽斗笠
    T = Matrix.Translation((0, .06, 1.06)) @ Matrix.Rotation(-.12, 4, 'X')
    at = lambda x, y, z: T @ V((x, y, z))
    prof = [(1.52, 0), (1.22, .15), (.90, .31), (.56, .50), (.25, .70), (.07, .80)]
    R = lambda t: (float(np.interp(t, np.linspace(0, 1, 6), [p[0] for p in prof])), float(np.interp(t, np.linspace(0, 1, 6), [p[1] for p in prof])))
    on = lambda a, t, d=0: at(math.sin(a) * R(t)[0], -math.cos(a) * R(t)[0], R(t)[1] + d)
    n = N_(72, 48)
    obj('hatTop', *facing(grid([[on(a, t) for a in ang(n)] for t in np.linspace(0, 1, 9)], caps=False), at(0, 0, 1) - at(0, 0, 0)), 'straw', .009)
    obj('hatIn', *facing(grid([[on(a, t, -.05) for a in ang(24)] for t in (0, .5, 1)], caps=False), at(0, 0, 0) - at(0, 0, 1)), 'strawDark', 0)
    loop([on(a, 0, -.02) for a in ang(n)], .040, 'strawDeep', 'hatRim', 7, .006)
    for t in (.10, .20, .30, .40, .50):  # 編紋：同心圈
        loop([on(a, t, .008) for a in ang(N_(56, 36))], .013, 'strawDeep', 'hatRing', 5, 0)
    obj('hatRibs', *join_faces([tube([on(a, t, .008) for t in (.01, .2, .4, .6)], .013, 5) for a in ang(36)]), 'strawDeep', 0)
    band_ = [[on(a, t, .022) for a in ang(40)] for t in (.60, .63, .76, .79)]
    obj('hatBand', *facing(grid(band_, caps=False), at(0, 0, 1) - at(0, 0, 0)), 'teal', .007)
    for t in (.60, .79):
        loop([on(a, t, .028) for a in ang(40)], .020, 'gold', 'hatTrim', 6)
    c = at(0, 0, .78)
    obj('hatCap', *ball(c, (.13, .13, .085), 16, 8), 'gold', .006)
    obj('starGem', *ball(c + V((0, 0, .085)), .06, 12, 8), 'glow', .005)
    # 羽毛：插在左側帽帶上，順著風往後
    b = on(1.05, .68, .05)
    for k, (m, L, h, dx) in enumerate((('white', 1.25, .62, .30), ('teal', 1.00, .80, .16), ('white', .80, .42, .44))):
        p = [b, b + V((dx * .5, L * .30, h * .55)), b + V((dx, L * .68, h * .95)), b + V((dx * 1.1, L, h * .80))]
        obj('hatFeather', *lock(p, .105 - .012 * k, out=(.9, -.1, .5), n=N_(18, 11), thick=.20, root=.25, fat=.45), m, .007)
        obj('hatQuill', *tube([x + V((.022, 0, .014)) for x in bez(p, 9)[:8]], .010, 5), 'gold', 0)
    obj('hatPin', *ball(b, (.075, .075, .075), 12, 8), 'gold', .006)
    # 紅色繫帶，垂到臉側
    for s in (-1, 1):
        p = [V((s * .66, -.02, 1.22)), V((s * .735, -.06, .92)), V((s * .70, -.12, .50)), V((s * .60, -.20, .08))]
        obj('hatCord', *tube(p, .018, 6, N_(16, 9)), 'red', .004)
        obj('featherGem', *ball(p[-1], .048, 12, 8), 'jade', .005)
        e = p[-1] - V((0, 0, .04))
        obj('hatTassel', *join_faces([lock([e, e + V((dx, 0, -.15)), e + V((dx * 1.5, .01, -.34))], .032, n=8) for dx in (-.03, 0, .03)]), 'red', .004)


# ======== 衣甲 ========
def peak(c, n, w, h, up=(0, 0, 1), t=.045):
    """一片山形甲：像倒過來的 V，中間有稜，上下相疊就成了山紋"""
    n = V(n).normalized()
    s = V(up).cross(n).normalized()
    u = n.cross(s)
    q = lambda x, y, d: V(c) + s * x * w / 2 + u * y * h / 2 + n * d
    a, b, l, r, l2, r2 = q(0, 1, t), q(0, -.10, t), q(-1, .15, .010), q(1, .15, .010), q(-1, -.95, .010), q(1, -.95, .010)
    d = n * (t * 1.0)
    return (facing(([a, b, l, l2], [(0, 1, 3, 2)]), n), facing(([a, b, r, r2], [(0, 1, 3, 2)]), n),
            facing(([l2, b, r2, l2 - d, b - d * 1.2, r2 - d], [(0, 1, 4, 3), (1, 2, 5, 4)]), -u))


class Peaks:
    def __init__(self, name):
        self.name, self.p = name, {'ironLight': [], 'iron': [], 'gold': []}

    def add(self, *a, gold=False, **k):
        l, r, e = peak(*a, **k)
        self.p['ironLight'].append(l)
        self.p['iron'].append(r)
        self.p['gold'].append(e)

    def done(self):
        for m, p in self.p.items():
            if p:
                aimed(self.name, join_faces(p), m, 0, False)


def shell(name, f, a0, a1, zs, n, mat, rim=.030):  # 貼著曲面的一整片胸甲或背甲，金邊
    rows = [[f(a, z) for a in np.linspace(a0(z), a1(z), n)] for z in zs]
    sheet(name, rows, mat, 'ironDeep', .05, .009)
    e = [r[0] for r in rows] + rows[-1][1:-1] + [r[-1] for r in rows[::-1]] + rows[0][::-1][1:-1]
    loop(e, rim, 'gold', 'rim', 7, .005)


def side_skirt(i, s, mat, inner, trim, L, grow=(.62, .66), pleat=.14, a0=.40, line=None, w=.040, seed=2.3, name='skirt'):
    def cloth(u, t, d=0, fold=True):
        a = a0 + .08 * t + (PI - a0 - .06 - .08 * t) * u
        p = (.01 + pleat * t) * drape(u, t, 5, seed + s) if fold else 0
        x, y = .76 + grow[0] * t ** .9 + d + p, .56 + grow[1] * t ** .9 + d + p
        return V((s * math.sin(a) * x, -math.cos(a) * y + .10 * t * t, 5.52 - (L + .10 * L * u) * t))
    rows = []
    for r in range(N_(16, 10)):
        row = [cloth(q / N_(40, 20), r / N_(15, 9)) for q in range(N_(41, 21))]
        rows.append(row[::-1] if s > 0 else row)
    trimmed(name, rows, mat, inner, trim, line, w)
    return cloth


def plate_armor():  # 山紋重甲
    with On('chest'):
        rows = [[torso(a, z, .06) for a in ang(44)] for z in np.linspace(5.5, 7.98, 16)]
        obj('coat', *grid(rows, caps=False), 'ironDeep', .009)
        A = Peaks('lamella')
        S = lambda a, z: torso(a, z, .105)
        for r in range(6):  # 腰腹一圈山紋
            z, n = 5.66 + .215 * r, 18
            for i in range(n):
                a = 2 * PI * (i + .5 * (r % 2)) / n
                nn = out_of(S, a, z)
                A.add(S(a, z) + nn.normalized() * .02, nn.normalized() + V((0, 0, .30)), (S(a + PI / n, z) - S(a - PI / n, z)).length * 1.0, .42)
        A.done()
        F = lambda a, z: torso(a, z, .17 + .05 * math.exp(-((z - 7.15) / .5) ** 2))
        zs = np.linspace(6.80, 7.92, 11)
        cut = lambda z: 1.22 - .52 * max(0, (z - 7.35) / .57) ** .8
        shell('breast', F, lambda z: -cut(z), lambda z: cut(z), zs, N_(33, 19), 'iron')
        shell('backplate', F, lambda z: PI - cut(z), lambda z: PI + cut(z), zs, N_(33, 19), 'iron')
        # 護心鏡：胸前、背後各一面，胸前的外圈是一輪山
        for a, z, r in ((0, 7.24, .40), (PI, 7.25, .36)):
            nn = out_of(F, a, z).normalized()
            c = F(a, z) + nn * .045
            M = Matrix.Translation(c) @ nn.to_track_quat('Z', 'Y').to_matrix().to_4x4()
            disc = [[M @ V((math.cos(b) * k * r, math.sin(b) * k * r, h)) for b in ang(32)] for k, h in ((1.0, -.10), (.96, .03), (.70, .065), (.35, .085), (.02, .09))]
            obj('mirror', *grid(disc, caps=False), 'ironLight', .007)
            loop([M @ V((math.cos(b) * r, math.sin(b) * r, .02)) for b in ang(32)], .046, 'gold', 'rim', 7, .005)
            zig = [M @ V((math.cos(b) * r * k, math.sin(b) * r * k, .055 if k > .7 else .075)) for i, b in enumerate(ang(16)) for k in [.80 if i % 2 else .55]]
            loop(zig, .014, 'gold', 'rim', 5, 0)
            obj('studGem', *ball(M @ V((0, 0, .08)), (.12, .12, .12), 16, 9), 'glow', .005)
        # 從護心鏡往肩膀展開的兩道金翼
        c = F(0, 7.24) + V((0, -.03, 0))
        obj('mirrorHorn', *join_faces([lock([c + V((s * .30, 0, .22 - .34 * k)), F(s * (.62 + .10 * k), 7.52 - .42 * k) + V((0, -.05, 0)), F(s * (.98 - .02 * k), 7.66 - .30 * k) + V((s * .03, -.03, 0))], .072 - .012 * k, out=(s * .4, -1, .1), n=11, thick=.5, root=.8) for s in (-1, 1) for k in (0, 1)]), 'gold', .006)
        for s in (-1, 1):
            p = [F(s * .62, 7.80), V((s * .50, -.20, 8.06)), V((s * .50, .16, 8.07)), F(PI - s * .62, 7.80)]
            P = bez(p, 13)
            aimed('strapPlate', facing(grid([[q + V((k * .10, 0, .03 - .02 * abs(k))) for k in (-1, 0, 1)] for q in P], closed=False), lambda p: p - V((0, 0, 7.5))), 'red', .008)
            obj('stud', *ball(p[0] + V((0, -.03, 0)), (.07, .05, .07), 12, 8), 'gold', .005)
    with On('body'):
        band(5.36, 5.92, .17, 'red', 'sash')
        band(5.48, 5.76, .215, 'ironDeep', 'belt')
        for z in (5.48, 5.76):
            loop([torso(a, z, .225) for a in ang(48)], .024, 'gold', 'beltrim')
        # 腰前的虎面
        c = torso(0, 5.62, .27)
        obj('buckle', *ball(c, (.25, .10, .22), 22, 10), 'gold', .007)
        h = [lock([c + V((s * .10, -.05, .10)), c + V((s * .24, -.03, .24)), c + V((s * .22, .0, .40))], .055, n=10, thick=.6, root=.9) for s in (-1, 1)]
        h += [lock([c + V((s * .04, -.09, .02)), c + V((s * .15, -.10, .08)), c + V((s * .27, -.03, .06))], .040, n=8, thick=.7, root=.9) for s in (-1, 1)]
        h += [lock([c + V((s * .07, -.08, -.10)), c + V((s * .10, -.10, -.20)), c + V((s * .05, -.06, -.30))], .036, n=8, thick=.8, root=.9) for s in (-1, 1)]
        obj('buckleWing', *join_faces(h), 'gold', .006)
        for s in (-1, 1):
            obj('buckleGem', *ball(c + V((s * .095, -.085, .01)), (.038, .03, .028), 10, 7), 'ember', .003)
        # 前擋：上面三排山紋，底下紅布
        rows = [[V((x * (.29 + .04 * t), -.65 - .26 * t - .05 * (1 - x * x), 5.46 - 1.95 * t - .18 * (1 - abs(x)) * t)) for x in np.linspace(-1, 1, 7)] for t in np.linspace(0, 1, 9)]
        trimmed('apron', rows, 'red', 'redDeep', 'gold', None, .030)
        A = Peaks('apronPeak')
        for r in range(4):
            z = 5.14 - .24 * r
            for x in ((-.14, .14) if r % 2 else (0,)):
                A.add(V((x, -.78 - .035 * r, z)), V((0, -1, .12)), .27, .42)
        A.done()
    for i, s in enumerate((-1, 1)):
        with On(f'hem{i}'):
            cloth = side_skirt(i, s, 'red', 'redDeep', 'gold', 2.35)
            A = Peaks('tasset')
            f = lambda a, b: cloth(a, b, .11, False)
            for r in range(6):
                t = .06 + .095 * r
                n = 9
                for q in range(n):
                    u = .06 + .88 * (q + .5) / n
                    nn = (f(u + .02, t) - f(u - .02, t)).cross(f(u, t + .02) - f(u, t - .02))
                    c = f(u, t)
                    nn = nn if nn.dot(V((c.x, c.y, 0))) > 0 else -nn
                    A.add(c, nn.normalized() + V((0, 0, .28)), (f(u + .5 / n, t) - f(u - .5 / n, t)).length * 1.0, .42)
            A.done()
            e = [f(u, .60) + V((0, 0, 0)) for u in np.linspace(.05, .95, N_(24, 14))]
            obj('skirtLine', *tube(e, .036, 6), 'gold', .005)
        x = s * .98
        with On(f'arm{i}'):
            limb('sleeveTop', x, [(7.91, .05, 0), (7.88, .14, 0), (7.80, .22, 0), (7.6, .27, 0), (7.0, .265, 0), (6.62, .275, 0), (6.50, .292, 0), (6.40, .268, 0), (6.28, .292, 0), (6.16, .266, 0), (6.04, .284, 0), (5.90, .262, 0), (5.72, .235, 0), (5.70, .15, 0)], 'red', .008)  # 整條連到護臂裡，手肘彎起來才不會露出內裡
            for n in (3, 2, 1, 0):  # 層層相疊的肩甲
                r = .55 - .035 * n
                T = Matrix.Translation(V((x + s * (.03 + .062 * n), 0, 7.74 - .20 * n))) @ Matrix.Rotation(s * (.36 + .05 * n), 4, 'Y')
                dome = [[T @ V((math.cos(a) * r * math.cos(t), math.sin(a) * r * 1.04 * math.cos(t), r * .74 * math.sin(t))) for a in ang(N_(32, 20))] for t in np.linspace(0, PI / 2 * .97, N_(8, 5))]
                obj('pauldron', *grid(dome, caps=False), 'ironLight' if n % 2 else 'iron', .008)
                loop([T @ V((math.cos(a) * r * 1.01, math.sin(a) * r * 1.05, 0)) for a in ang(N_(32, 20))], .030, 'gold', 'rim', 7)
            c = T @ V((s * .10, -.02, r * .70))  # 肩頭的獸角
            obj('pauldronHorn', *join_faces([lock([c + V((0, y * .06, -.04)), c + V((s * .10, y * .15, .17)), c + V((s * .02, y * .20, .40))], .075, out=(s, 0, .3), n=12, thick=.7, root=.95) for y in (-1, 1)] + [ball(c, (.15, .17, .11), 14, 8)]), 'gold', .006)
            obj('studGem', *ball(c + V((s * .11, 0, .05)), (.05, .07, .05), 12, 8), 'ember', .004)
        with On(f'elbow{i}'):
            limb('bracer', x, [(5.90, .18, 0), (5.88, .295, 0), (5.45, .280, 0), (5.06, .232, 0), (5.04, .13, 0)], 'iron', .008)
            for z, w in ((5.88, .300), (5.06, .240)):
                ring(x, 0, z, w, .028, 'gold', 'cuff')
            obj('bracerFin', *join_faces([lock([V((x + s * (.26 - .02 * k), 0, 5.20 + .20 * k)), V((x + s * (.33 - .01 * k), 0, 5.36 + .20 * k)), V((x + s * (.42 - .02 * k), 0, 5.58 + .20 * k))], .085, out=(s, 0, -.4), n=9, thick=.6, root=.9) for k in range(3)]), 'ironLight', .006)


def night():  # 夜行短裝
    with On('chest'):
        path = [(-.62, 8.02), (-.40, 7.55), (-.12, 7.08), (.22, 6.62), (.62, 6.12), (1.02, 5.68)]
        over = [(.62, 8.02), (.44, 7.62), (.16, 7.22), (-.08, 6.98)]
        at = lambda P, z: float(np.interp(z, [p[1] for p in P[::-1]], [p[0] for p in P[::-1]]))
        rows = []
        for z in np.linspace(5.5, 8.02, N_(24, 18)):  # 開口沿著斜襟走，接縫藏在襟邊底下
            a = at(path, z)
            rows.append([torso(q, z, .065) for q in np.linspace(max(a - .03, at(over, z)), 2 * PI + a, N_(45, 33))])
        sheet('coat', rows, 'night', 'nightDeep', .04, .009)
        # 斜襟：從左肩往右腰一道到底

        def strip(name, path, w, d, mat, n, line=.007):
            A_ = [float(np.interp(t, np.linspace(0, 1, len(path)), [p[0] for p in path])) for t in np.linspace(0, 1, n)]
            Z_ = [float(np.interp(t, np.linspace(0, 1, len(path)), [p[1] for p in path])) for t in np.linspace(0, 1, n)]
            P = [torso(a, z, d) for a, z in zip(A_, Z_)]
            R = []
            for k, p in enumerate(P):
                tan = (P[min(k + 1, n - 1)] - P[max(k - 1, 0)]).normalized()
                nn = out_of(lambda a, z: torso(a, z, d), A_[k], Z_[k]).normalized()
                sd = tan.cross(nn).normalized()
                R.append([p - sd * w - nn * .05, p - sd * w * .72, p + nn * .02, p + sd * w * .72, p + sd * w - nn * .05])
            aimed(name, facing(grid(R, closed=False), lambda c: c - V((0, 0, c.z))), mat, line)
            return P, R
        P, R = strip('lapel', path, .105, .105, 'nightLight', N_(24, 14))
        obj('lapelLine', *tube([r[1] + V((0, -.012, 0)) for r in R], .016, 5), 'glow', 0)
        strip('lapel', over, .10, .080, 'nightLight', 12)
        # 皮帶與三把飛刀
        P, R = strip('strapBelt', [(.80, 7.80), (.55, 7.30), (.12, 6.80), (-.42, 6.36), (-1.0, 5.98)], .085, .135, 'leather', N_(24, 14))
        strip('strapBelt', [(2.35, 7.80), (2.8, 7.25), (3.5, 6.70), (4.4, 6.25), (5.28, 5.98)], .085, .135, 'leather', N_(22, 12))
        for t in (.30, .50, .70):
            k = int(t * (len(P) - 1))
            c = P[k] + V((0, -.055, 0))
            aimed('knife', facing(grid([[c + V((x * w, -.012 * (1 - abs(x)), z)) for x in (-1, 0, 1)] for z, w in ((.02, .045), (-.16, .040), (-.30, .002))], closed=False), V((0, -1, 0))), 'steel', .005, False)
            obj('knifeGrip', *tube([c + V((0, -.01, .02)), c + V((0, -.01, .17))], .026, 7), 'red', .004)
            obj('stud', *ball(c + V((0, -.01, .19)), .035, 10, 7), 'gold', .004)
        c = P[1] + V((0, -.04, 0))
        obj('clasp', *ball(c, (.10, .05, .10), 14, 8), 'gold', .006)
    with On('body'):
        band(5.44, 5.96, .15, 'red', 'sash')
        for z, d in ((5.56, .178), (5.69, .182), (5.82, .176)):
            loop([torso(a, z + .03 * math.sin(2 * a + z), d) for a in ang(44)], .017, 'redDeep', 'sashFold', 5, 0)
        c = torso(.72, 5.64, .20)
        obj('knot', *ball(c, (.11, .10, .13), 14, 8), 'red', .006)
        c = torso(-.95, 5.40, .20)  # 右腰小皮囊
        M = Matrix.Translation(c) @ Matrix.Rotation(-.85, 4, 'Z')
        box = lambda w, d, z: [M @ V((x * w, y * d, z)) for x, y in ((-1, -.7), (-.7, -1), (.7, -1), (1, -.7), (1, .7), (.7, 1), (-.7, 1), (-1, .7))]
        obj('pouch', *grid([box(.12, .06, -.22), box(.165, .10, -.17), box(.165, .10, .06), box(.13, .07, .10)]), 'leather', .008, False)
        obj('pouch', *grid([box(.180, .118, -.03), box(.180, .118, .07), box(.14, .08, .115)]), 'wood', .006, False)
        obj('clasp', *ball(M @ V((0, -.125, -.01)), (.04, .03, .04), 10, 7), 'gold', .004)
    for i, s in enumerate((-1, 1)):
        x = s * .98
        with On(f'hem{i}'):
            side_skirt(i, s, 'night', 'nightDeep', 'nightLight', 1.42, grow=(.42, .46), pleat=.09, a0=.30, line='glow', w=.034, seed=.7)
            if i:  # 腰結垂下的兩條帶子
                b = torso(.72, 5.60, .24)
                for k, L in ((-1, 1.75), (1, 1.35)):
                    rows = [[b + V((.10 * k * t + .20 * t + u * (.055 + .03 * t), -.06 - .34 * t + .03 * math.sin(t * 7 + k), -L * t)) for u in (-1, 0, 1)] for t in np.linspace(0, 1, N_(12, 7))]
                    sheet('skirt', rows, 'red', 'redDeep', .025, .006)
        with On(f'arm{i}'):
            limb('sleeveTop', x, [(7.91, .05, 0), (7.89, .13, 0), (7.82, .205, 0), (7.68, .262, 0), (7.3, .262, 0), (6.9, .245, 0), (6.70, .250, 0), (6.66, .20, 0)], 'night', .008)
            ring(x, 0, 6.70, .255, .026, 'nightLight', 'armTrim')
            if i:  # 左肩皮甲
                for n in (2, 1, 0):
                    r = .43 - .03 * n
                    T = Matrix.Translation(V((x + s * (.02 + .062 * n), 0, 7.76 - .17 * n))) @ Matrix.Rotation(s * (.40 + .06 * n), 4, 'Y')
                    dome = [[T @ V((math.cos(a) * r * math.cos(t), math.sin(a) * r * 1.04 * math.cos(t), r * .70 * math.sin(t))) for a in ang(N_(28, 18))] for t in np.linspace(0, PI / 2 * .97, N_(8, 5))]
                    obj('pauldron', *grid(dome, caps=False), 'leather', .008)
                    loop([T @ V((math.cos(a) * r * 1.01, math.sin(a) * r * 1.05, 0)) for a in ang(N_(28, 18))], .022, 'gold', 'rim', 6)
                obj('stud', *ball(T @ V((0, 0, r * .72)), (.08, .08, .05), 12, 8), 'gold', .005)
        with On(f'elbow{i}'):  # 綁帶護腕
            limb('bracer', x, [(5.92, .14, 0), (5.90, .222, 0), (5.45, .212, 0), (5.06, .180, 0), (5.04, .11, 0)], 'leather', .007)
            W = lambda z: float(np.interp(z, [5.06, 5.45, 5.90], [.186, .218, .228]))
            for k in (0, 1):
                obj('wrap', *tube([V((x + math.cos(a) * W(z), math.sin(a) * W(z), z)) for t in np.linspace(0, 1, N_(44, 25)) for a, z in [(k * PI + t * 4 * PI, 5.12 + .72 * t)]], .028, 6), 'red', .004)
            for z in (5.90, 5.06):
                ring(x, 0, z, W(z) + .006, .022, 'gold', 'cuff')
    with On('leg0'):  # 右大腿的刀套
        x = -.40
        for z in (3.92, 3.62):
            w = float(np.interp(z, [3.4, 4.2], [.325, .380]))
            ring(x, -.015, z, w, .034, 'leather', 'legStrap')
        o = V((x - .385, -.05, 3.78))
        obj('sheath', *lock([o + V((0, 0, .26)), o + V((-.02, 0, 0)), o + V((.03, 0, -.42))], .085, out=(-1, 0, 0), n=9, thick=.6, root=.9), 'leather', .007)
        obj('knifeGrip', *tube([o + V((.0, 0, .24)), o + V((.015, 0, .50))], .034, 7), 'red', .005)
        obj('stud', *ball(o + V((.017, 0, .53)), .046, 10, 7), 'gold', .004)


# ======== 鞋 ========
def shoe(x, prof, mat, sole, k=.75, lift=.10):
    sup = lambda y, w, z0, z1: [V((x + math.copysign(abs(math.cos(a)) ** k, math.cos(a)) * w, y, z0 + (z1 - z0) * (.5 + .5 * math.copysign(abs(math.sin(a)) ** k, math.sin(a))))) for a in ang(20)]
    obj('shoe', *grid([sup(*q) for q in prof]), mat, .009)
    obj('sole', *grid([sup(y, w + .026, 0, lift) for y, w, _, _ in prof]), sole, .008)
    return sup


def iron_boots():  # 鎮岳鐵靴
    for i, s in enumerate((-1, 1)):
        x = s * .40
        with On(f'knee{i}'):
            prof = [(2.50, .24, .01), (2.48, .345, .01), (2.0, .350, .04), (1.4, .300, .05), (.85, .245, .03), (.45, .245, 0)]
            limb('boot', x, prof, 'ironDeep', .009)
            W = lambda z: float(np.interp(z, [p[0] for p in prof[::-1]], [p[1] for p in prof[::-1]]))
            Y = lambda z: float(np.interp(z, [p[0] for p in prof[::-1]], [p[2] for p in prof[::-1]]))
            on = lambda a, z, d=0: V((x + math.sin(a) * (W(z) + d), Y(z) - math.cos(a) * (W(z) + d), z))
            # 前後兩片脛甲，中間有稜
            for a0, mat in ((0, 'iron'), (PI, 'iron')):
                g = lambda a, z: on(a, z, .035 + (.085 if a0 == 0 else .03) * math.exp(-((a - a0) / .28) ** 2))
                zs = np.linspace(.72, 2.33, 9)
                rows = [[g(a, z) for a in np.linspace(a0 - 1.32, a0 + 1.32, N_(19, 13))] for z in zs]
                sheet('greave', rows, mat, 'ironDeep', .04, .008)
                e = [r[0] for r in rows] + rows[-1][1:-1] + [r[-1] for r in rows[::-1]] + rows[0][::-1][1:-1]
                loop(e, .024, 'gold', 'greaveRim', 6)
            for k, z in enumerate((1.05, 1.42, 1.79)):  # 脛甲上的山形
                p = [on(a, z + .16 - abs(a) * .42, .055 + .085 * math.exp(-(a / .28) ** 2)) for a in np.linspace(-.72, .72, 9)]
                obj('greaveMark', *tube(p, .026, 6), 'ironLight' if k != 1 else 'glow', .004 if k != 1 else 0)
            # 膝蓋：三座相連的山峰
            top_ = lambda a: 2.56 + .46 * max(0, 1 - abs(a) / .42) + .24 * max(0, 1 - abs(abs(a) - .74) / .30)
            A_ = sorted({*np.linspace(-1.12, 1.12, N_(29, 15)), 0, -.74, .74, -.42, .42})
            pk = lambda a, t: on(a, 2.30, .085 + .06 * math.exp(-(a / .30) ** 2) - .05 * t) + V((0, 0, (top_(a) - 2.30) * t))
            rows = [[pk(a, t) for a in A_] for t in (0, .3, .65, 1)]
            sheet('kneePeak', rows, 'ironLight', 'ironDeep', .05, .008)
            loop([p for p in rows[-1]] + rows[0][::-1], .026, 'gold', 'greaveRim', 6)
            c = pk(0, .42)
            obj('kneeGem', *ball(c + V((0, -.02, 0)), (.07, .05, .11), 12, 8), 'glow', .005)
            loop([on(a, 2.44, .05 if math.cos(a) < .35 else -.09) for a in ang(26)], .036, 'gold', 'bootTrim', 7)
        with On(f'foot{i}'):
            prof = ((.27, .18, .05, .46), (.15, .235, .03, .58), (-.05, .25, .03, .62), (-.30, .26, .03, .50), (-.55, .26, .03, .39), (-.76, .225, .04, .33), (-.92, .13, .06, .27))
            sup = shoe(x, prof, 'ironDeep', 'ironDeep', .72, .13)
            for k, (y0, y1, w0, w1, h0, h1) in enumerate(((-.90, -.66, .15, .245, .30, .40), (-.70, -.44, .24, .275, .385, .46), (-.48, -.18, .27, .270, .445, .59))):  # 一節一節的腳背甲
                R = []
                for t in np.linspace(0, 1, 4):
                    y, w, h = y0 + (y1 - y0) * t, w0 + (w1 - w0) * t + .045, h0 + (h1 - h0) * t + .045
                    R.append([V((x + math.copysign(abs(math.cos(a)) ** .72, math.cos(a)) * w, y, .10 + max(0, math.sin(a)) ** .62 * (h - .06) + .03 * math.exp(-((a - PI / 2) / .25) ** 2))) for a in np.linspace(.0, PI, 13)])
                aimed('toecap', facing(grid(R, closed=False), lambda p: p - V((x, p.y, .05))), 'ironLight' if k % 2 else 'iron', .008)
                obj('toeRim', *tube(R[0], .022, 6), 'gold', .004)
            for q in (-1, 1):  # 腳踝鉚釘
                obj('stud', *ball((x + q * .245, .06, .42), (.045, .07, .07), 12, 8), 'gold', .005)


def swallow_boots():  # 踏燕靴
    for i, s in enumerate((-1, 1)):
        x = s * .40
        with On(f'knee{i}'):
            prof = [(2.06, .22, .03), (2.05, .325, .03), (1.75, .322, .05), (1.4, .285, .05), (.85, .222, .03), (.45, .222, 0)]
            limb('boot', x, prof, 'red', .009)
            W = lambda z: float(np.interp(z, [p[0] for p in prof[::-1]], [p[1] for p in prof[::-1]]))
            Y = lambda z: float(np.interp(z, [p[0] for p in prof[::-1]], [p[2] for p in prof[::-1]]))
            on = lambda a, z, d=0: V((x + math.sin(a) * (W(z) + d), Y(z) - math.cos(a) * (W(z) + d), z))
            # 靴口：前高後低的白邊
            top = lambda a: 2.10 + .20 * max(0, math.cos(a)) ** 2
            rows = [[on(a, 2.05, d) + V((0, 0, top(a) + dz - 2.05)) for a in ang(N_(36, 24))] for dz, d in ((-.27, -.02), (-.26, .040), (-.12, .055), (.015, .035), (.0, -.05), (-.30, -.06))]
            obj('bootCuff', *grid(rows, caps=False), 'white', .008)
            for dz, d in ((.01, .035), (-.255, .048)):
                loop([on(a, 2.05, d) + V((0, 0, top(a) + dz - 2.05)) for a in ang(N_(36, 24))], .022, 'gold', 'bootTrim', 6)
            obj('kneeGem', *ball(on(0, 2.05, .085) + V((0, 0, .11)), (.07, .045, .09), 12, 8), 'glow', .005)
            for z0 in (.86, 1.16, 1.46):  # 金色綁帶，前面交叉
                loop([on(a, z0 + .07 * math.cos(2 * a), .012) for a in ang(24)], .018, 'gold', 'strap', 5, .003)
            # 腳踝的燕翼：三排羽
            b = V((x + s * .25, .06, .98))
            for k, (L, h, m) in enumerate(((1.02, .92, 'white'), (.84, .62, 'white'), (.66, .34, 'white'), (.46, .12, 'teal'))):
                p = [b + V((0, .02, -.05 * k)), b + V((s * .15, L * .36, h * .30 - .05 * k)), b + V((s * .24, L * .74, h * .74 - .05 * k)), b + V((s * .20, L, h - .02 * k))]
                obj('wing', *lock(p, .105 - .010 * k, out=(s, -.15, .1), n=N_(14, 9), thick=.28, root=.45, fat=.5), m, .007)
            obj('wingRoot', *join_faces([lock([b + V((s * .02, -.13, .06)), b + V((s * .08, .06, .10)), b + V((s * .16, .30, .30))], .085, out=(s, -.2, 0), n=10, thick=.5, root=.7), ball(b + V((s * .02, -.02, .02)), (.07, .12, .12), 14, 8)]), 'gold', .006)
            obj('featherGem', *ball(b + V((s * .075, -.03, .02)), (.035, .06, .06), 12, 8), 'glow', .004)
        with On(f'foot{i}'):
            prof = ((.24, .15, .06, .44), (.14, .20, .04, .56), (-.05, .215, .04, .59), (-.30, .215, .04, .44), (-.55, .20, .04, .31), (-.78, .14, .05, .26), (-.94, .05, .10, .22))
            shoe(x, prof, 'red', 'navy', .85, .09)
            obj('toe', *tube([(x, -.80, .17), (x, -.98, .21), (x, -1.08, .33), (x, -1.05, .44)], lambda t: .070 * (1 - t) ** .6 + .010, 9, 10), 'gold', .006)
            top = lambda y: float(np.interp(y, [-.94, -.78, -.55, -.30, -.05], [.22, .26, .31, .44, .59]))
            for q in (-1, 1):  # 鞋面的燕尾金線
                obj('shoeLine', *tube([V((x + q * d, y, top(y) * (1 - d * d * 5) + .012)) for d, y in ((.0, -.76), (.07, -.56), (.13, -.36), (.17, -.16))], .016, 5, 8), 'gold', 0)


# ======== 飾品：掛左腰 ========
def flame():  # 赤焰符
    with On('hem1'):
        b = V((.62, -.66, 5.50))
        c = b + V((.05, -.27, -.78))
        M = Matrix.Translation(c) @ Matrix.Rotation(.40, 4, 'Z') @ Matrix.Rotation(-.24, 4, 'X')
        P = lambda x, y, z: M @ V((x, y, z))
        obj('charmCord', *tube([b, b + V((.02, -.07, -.18)), P(0, 0, .40)], .020, 6), 'red', .004)
        obj('charmKnot', *ball(P(0, 0, .43), (.055, .05, .05), 12, 8), 'gold', .005)
        out = [(-.17, .32), (-.10, .39), (.10, .39), (.17, .32), (.17, -.40), (0, -.50), (-.17, -.40)]
        obj('charmPaper', *grid([[P(x * k, y, z * k) for x, z in out] for y, k in ((.022, .97), (-.022, 1), (-.028, .97))]), 'red', .008, False)
        loop([P(x * 1.02, -.012, z * 1.01) for x, z in out], .024, 'gold', 'charmRim', 6)
        loop([P(x * .80, -.032, z * .86) for x, z in out], .009, 'gold', 'charmRim', 5, 0)
        # 正中的火焰：外焰、焰心、兩側火舌
        F = lambda pts, w, d: lock([P(x, -.040 - d, z) for x, z in pts], w, out=P(0, -1, 0) - P(0, 0, 0), n=N_(12, 8), thick=.35, root=.5, fat=.4)
        obj('charmFire', *join_faces([F([(0, -.20), (-.035, -.04), (.03, .12), (0, .27)], .085, 0), F([(-.03, -.19), (-.095, -.06), (-.075, .08)], .045, 0), F([(.03, -.19), (.10, -.08), (.085, .05)], .045, 0)]), 'ember', .004)
        obj('charmCore', *F([(0, -.17), (-.012, -.06), (.012, .06)], .042, .035), 'emberCore', 0)
        for q in (-1, 1):  # 符文
            obj('charmRune', *tube([P(q * .10, -.036, -.24), P(q * .04, -.036, -.29), P(q * .10, -.036, -.34)], .010, 5), 'gold', 0)
        obj('charmRune', *tube([P(0, -.036, -.24), P(0, -.036, -.41)], .010, 5), 'gold', 0)
        for x, h, r in ((-.24, .10, .026), (.25, -.10, .020), (.22, .30, .016)):  # 旁邊飄的火星
            obj('charmSpark', *lock([P(x, -.03, h - .05), P(x + .01, -.03, h + .01), P(x - .01, -.03, h + .10)], r * 1.4, n=7, thick=.8), 'ember', .003)
        t = P(0, 0, -.50)
        obj('charmKnot', *ball(t + V((0, 0, -.02)), (.045, .045, .04), 10, 7), 'gold', .005)
        obj('tassel', *join_faces([lock([t + V((dx * .3, 0, -.04)), t + V((dx, -.09, -.28)), t + V((dx * 1.4, -.17, -.58))], .042, n=8) for dx in (-.06, -.02, .02, .06)]), 'red', .005)


def bell():  # 流風鈴：一大一小，飄帶順著風
    with On('hem1'):
        b = V((.62, -.66, 5.50))
        r = [b + V((math.cos(a) * .085, -.05, -.10 + math.sin(a) * .085)) for a in ang(18)]
        obj('charmRing', *tube(r + r[:1], .026, 7), 'gold', .005)
        for dx, L, k in ((-.05, .42, 1.0), (.20, .24, .72)):
            t = b + V((dx * .4, -.06, -.17))
            c = b + V((dx, -.24, -.17 - L))
            obj('charmCord', *tube([t, (t + c) / 2 + V((0, -.02, 0)), c], .016, 6), 'teal', .004)
            prof = [(.012, .035), (.050, .02), (.095, -.02), (.125, -.10), (.140, -.22), (.175, -.30), (.178, -.325), (.150, -.325), (.110, -.22), (.02, -.10)]
            obj('charmBell', *lathe([(q * k, z * k) for q, z in prof], c=tuple(c), n=N_(26, 16)), 'gold', .007)
            for z, w in ((-.115, .131), (-.245, .152)):
                loop([c + V((math.cos(a) * w * k, math.sin(a) * w * k, z * k)) for a in ang(20)], .013, 'jade', 'charmLine', 5, 0)
            obj('charmBall', *ball(c + V((0, 0, -.36 * k)), .055 * k, 12, 8), 'glow', .005)
            e = c + V((0, 0, -.41 * k))
            rows = [[e + V((.12 * t * k + .05 * math.sin(t * 7) + u * (.05 + .035 * t) * k, -.34 * t + .03 * math.sin(t * 5 + 1), -(.95 * t) * k)) for u in (-1, 0, 1)] for t in np.linspace(0, 1, N_(14, 8))]
            sheet('charmRibbon', rows, 'teal', 'teal', .018, .006)
        # 繞著鈴的兩道風
        for q, (z0, w) in enumerate(((-.62, .27), (-.80, .23))):
            c = b + V((-.05, -.24, z0))
            obj('charmWind', *tube([c + V((math.cos(a) * w, math.sin(a) * w, .05 * (a - 2))) for a in np.linspace(.4 + q * 2.4, 4.6 + q * 2.4, N_(26, 15))], lambda t: .017 * math.sin(PI * t) ** .7 + .002, 6), 'glow', 0)


SETS = dict(weapon_twin=('grip', twin), weapon_spear=('grip', spear), head_helm=('head', helm), head_hat=('head', hat), body_plate=(None, plate_armor), body_night=(None, night),
            feet_iron=(None, iron_boots), feet_swallow=(None, swallow_boots), charm_flame=(None, flame), charm_bell=(None, bell))
