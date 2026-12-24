# 分身的裝備造型（青雲那套以外的）。由 avatar.py 載入：setup() 把 avatar.py 的工具和座標接過來，SETS 是「裝備塊名稱 → 做法」。
# 彎曲方式看零件名稱（export_avatar.py 的 bend）：skirt／tasset 跟下襬，lamella 跟上身，其他跟著所掛的關節。
import math, random
import numpy as np
from kit import *


def setup(q):
    for n in ('On', 'torso', 'band', 'limb', 'trimmed', 'ang', 'N_', 'toon', 'flat', 'JN', 'HEAD'):
        globals()[n] = q[n]
    for n, c, sh in (('robeDark', 0x37324a, None), ('lining', 0xa02830, None), ('clay', 0xbf8a66, None), ('clayDeep', 0xa8745a, None), ('clayEdge', 0x6e4638, None), ('bronze', 0x5f9a86, (.80, 0xbfeedd)), ('bronzeEdge', 0xa9cdbd, (.80, 0xffffff)),
                     ('clayLight', 0xd2a07a, None), ('silver', 0x9db0c9, (.66, 0xf6fbff)), ('lacquer', 0x2a2c40, (.86, 0x66709c)), ('pearl', 0xf3efe2, None)):
        toon(n, c, sh)
    flat('jadeGlow', 0x7dffd4)


def loop(pts, r, mat, name='rim', sides=6, line=.005):
    obj(name, *tube(pts + pts[:1], r, sides), mat, line)


def ring(x, y, z, w, r, mat='gold', name='rim', n=24):
    loop([V((x + math.cos(a) * w, y + math.sin(a) * w, z)) for a in ang(n)], r, mat, name)


def facing(part, out):
    """開口的曲面，匯出時猜不出哪面朝外：這裡逐面指定。out 是方向，或「面中心 → 方向」"""
    vs, fs = part
    r = []
    for f in fs:
        p = [V(vs[i]) for i in f]
        n = sum(((p[i] - p[0]).cross(p[i + 1] - p[0]) for i in range(1, len(p) - 1)), V((0, 0, 0)))
        d = out(sum(p, V((0, 0, 0))) / len(p)) if callable(out) else out
        r.append(tuple(f) if n.dot(d) >= 0 else tuple(f)[::-1])
    return vs, r


def aimed(name, part, *a):
    obj(name, *part, *a)['aimed'] = 1


def scale(c, n, w, h, up=(0, 0, 1), t=.035):
    """一片札甲：上緣平、下緣圓，正面微凸；背面看不到就不做"""
    n = V(n).normalized()
    s = V(up).cross(n).normalized()
    u = n.cross(s)
    out = [(-1, 1), (1, 1), (1, -.5), (.6, -.95), (-.6, -.95), (-1, -.5)]
    f = lambda k, d: [V(c) + s * x * w / 2 * k + u * y * h / 2 * k + n * d for x, y in out]
    cord = [V(c) + s * x * w * .055 + u * (y * h * .10 + h * .16) + n * (t + .006) for x, y in ((-1, 1), (-1, -1), (1, -1), (1, 1))]
    return facing(grid([f(1, -t * .6), f(.80, t)], caps=False), lambda p: p - V(c)), facing((f(.80, t), [(0, 1, 2, 3, 4, 5)]), n), facing((cord, [(0, 1, 2, 3)]), n)


class Plates:
    """很多甲片依顏色合成幾個零件（深色邊、正面三種陶色、紅繩），面數才省"""
    def __init__(self, name, seed):
        self.name, self.R, self.parts = name, random.Random(seed), {'clayEdge': [], 'clay': [], 'clayDeep': [], 'clayLight': [], 'red': []}

    def add(self, *a, **k):
        side, face, cord = scale(*a, **k)
        r = self.R.random()
        self.parts['clayEdge'].append(side)
        self.parts['clayDeep' if r < .14 else 'clayLight' if r > .72 else 'clay'].append(face)
        self.parts['red'].append(cord)

    def done(self):
        for m, p in self.parts.items():
            if p:
                aimed(self.name, join_faces(p), m, .007 if m == 'clayEdge' else 0, False)


def out_of(f, a, z, d=.02):  # 曲面 f(a, z) 朝外的方向
    n = (f(a + d, z) - f(a - d, z)).cross(f(a, z + d) - f(a, z - d))
    n.normalize()
    return n if n.dot(V((math.sin(a), -math.cos(a), 0))) > 0 else -n


def crack(f, pts, name='crack', r=.017):  # 沿著曲面走的裂縫，透出玉光
    P = []
    for (a, z), (b, y) in zip(pts, pts[1:]):
        P += [f(a + (b - a) * t, z + (y - z) * t) for t in (0, .5)]
    P.append(f(*pts[-1]))
    obj(name, *tube(P, lambda t: r * (1.15 - .9 * t), 5), 'jadeGlow', 0)


def qin_sword(G):  # 秦銅長劍：束腰的寬劍身、菱紋玉光、獸面劍格。G(沿劍身, 厚度, 寬度)
    f = tuple((G(0, 1, 0) - G(0, 0, 0)).normalized())
    lat = lambda rows: grid([[G(x, math.cos(q) * r, math.sin(q) * r) for q in ang(20)] for x, r in rows])
    obj('grip', *lat([(-.115 + .18 * i / 26, .0115 + .0016 * (i % 2)) for i in range(27)]), 'lining', .004)
    for x in (-.075, -.02, .035):
        obj('pommel', *lat([(x - .008, .010), (x - .006, .0165), (x + .006, .0165), (x + .008, .010)]), 'gold', .004)
    obj('pommel', *lat([(-.152, .004), (-.150, .026), (-.136, .030), (-.124, .022), (-.112, .012)]), 'gold', .006)
    obj('swordgem', *lat([(-.158, .002), (-.157, .013), (-.149, .015)]), 'jadeGlow', .004)
    # 劍格：中間獸面、兩側往前捲的角
    parts = [lock([G(.080, 0, s * .010), G(.074, 0, s * .050), G(.096, 0, s * .088), G(.150, 0, s * .092), G(.178, 0, s * .070)], .135, out=f, n=16, thick=.6, root=.95) for s in (-1, 1)]
    parts += [lock([G(.092, 0, s * .014), G(.130, 0, s * .046), G(.185, 0, s * .034)], .075, out=f, n=10, thick=.7, root=.9) for s in (-1, 1)]
    obj('guard', *join_faces(parts + [ball(G(.088), (.16, .14, .16), 16, 10)]), 'gold', .006)
    shape = [(.10, .030), (.18, .041), (.40, .037), (.72, .031), (.92, .036), (1.06, .031), (1.17, .017), (1.245, .001)]
    T = lambda w: .0105 * min(1, w / .024)
    k = .52  # 刃面從哪裡開始
    for s in (-1, 1):
        for y in (-1, 1):  # 菱形剖面：每一側上下兩個刃面
            up = (G(0, y) - G(0)) * 3 + (G(0, 0, s) - G(0))
            aimed('edge', facing(grid([[G(x, 0, s * w), G(x, y * T(w) * (1 - k) * 1.05, s * w * k)] for x, w in shape], closed=False), up), 'bronzeEdge', .006, False)
            aimed('blade', facing(grid([[G(x, y * T(w) * (1 - k) * 1.05, s * w * k), G(x, y * T(w), 0)] for x, w in shape], closed=False), up), 'bronze', 0, False)
        obj('swordgem', *ball(G(.088, s * .026), (.055, .05, .055), 10, 7), 'jadeGlow', .004)
        dia = []  # 劍脊兩面的菱紋
        for i in range(9):
            x, r = .225 + i * .082, .0125 - .0006 * i
            y = s * (T(float(np.interp(x, [a for a, _ in shape], [b for _, b in shape]))) + .0012)
            dia.append(([G(x - r * 2.2, y), G(x, y * .82, r), G(x + r * 2.2, y), G(x, y * .82, -r)], [(0, 1, 2, 3) if s > 0 else (3, 2, 1, 0)]))
            if i < 8:
                a, b = x + r * 2.2 + .006, x + .082 - r * 2.2 - .004
                dia.append(([G(a, y, .0018), G(b, y, .0018), G(b, y, -.0018), G(a, y, -.0018)], [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)]))
        aimed('fuller', facing(join_faces(dia), G(0, s) - G(0)), 'jadeGlow', 0, False)


def crown():  # 十二旒冠，頭部座標；整頂往前傾，後面讓出馬尾
    T = Matrix.Translation((0, .0, 1.18)) @ Matrix.Rotation(.20, 4, 'X')
    at = lambda x, y, z: T @ V((x, y, z))
    old = lambda a, r, z: at(math.sin(a) * r, -math.cos(a) * r * 1.02 + .02, z)
    obj('cap', *grid([[old(a, r, z) for a in ang(40)] for r, z in ((.60, -.06), (.700, -.05), (.690, .12), (.640, .30), (.52, .40), (.30, .43))]), 'lacquer', .008)
    for z, r in ((-.045, .705), (.085, .702)):
        loop([old(a, r, z) for a in ang(48)], .026, 'gold', 'crownRim', 7)
    # 冕板：前圓後方
    side = [(-.47, .80), (-.47, -.62)] + [(-.47 * math.cos(a), -.62 - .24 * math.sin(a)) for a in np.linspace(0, PI, 13)[1:-1]] + [(.47, -.62), (.47, .80)]
    B = lambda k, z: [at(x * k, (y + .1) * k - .1, z) for x, y in side]
    obj('board', *grid([B(1, .47), B(1, .53)]), 'lacquer', .008, False)
    aimed('board', facing(([at(x * .93, (y + .1) * .93 - .1, .463) for x, y in side], [tuple(range(len(side)))]), at(0, 0, 0) - at(0, 0, 1)), 'lining', 0, False)
    loop(B(1.01, .50), .036, 'gold', 'crownRim', 7)
    loop(B(.80, .533), .014, 'gold', 'crownRim', 5, 0)
    obj('capPost', *grid([[at(math.cos(a) * r, math.sin(a) * r, z) for a in ang(16)] for r, z in ((.30, .38), (.20, .48))]), 'gold', .006)
    # 十二旒：前六後六，玉、珍珠、朱砂相間
    beads = {m: [] for m in ('jadeGlow', 'pearl', 'red')}
    threads = []
    for front in (1, 0):
        for i in range(6):
            x = (i - 2.5) * .165
            y = -.62 - .24 * math.sqrt(max(0, 1 - (x / .47) ** 2)) if front else .785
            p = at(x, y, .47)
            n = 6 if front else 7
            threads.append(tube([p, p - V((0, 0, .066 * n + .02))], .007, 4))
            for j in range(n):
                beads[('jadeGlow', 'pearl', 'red', 'pearl')[(j + i) % 4]].append(ball(p - V((0, 0, .045 + .066 * j)), .031, N_(10, 6), N_(8, 4)))
    obj('thread', *join_faces(threads), 'gold', 0)
    for m, p in beads.items():
        obj('bead', *join_faces(p), m, .005)
    # 正面的火焰金飾托著玉
    f = at(0, -.72, .06)
    obj('crownFlame', *join_faces([lock([f + V((s * .03 * n, .0, -.06)), f + V((s * (.05 + .10 * n), -.01 + .03 * n, .06)), f + V((s * (.03 + .13 * n), .05 * n, .30 - .07 * n))], .052, out=(s * .3, -1, 0), n=12, thick=.45, root=.7) for s in (-1, 1) for n in (0, 1, 2)]), 'gold', .006)
    obj('starGem', *ball(f + V((0, -.045, .03)), (.055, .035, .075), 14, 8), 'jadeGlow', .006)
    # 玉笄與垂到臉側的紅纓
    b = [at(s * .86, .06, .02) for s in (-1, 1)]
    obj('hairpin', *tube(b, .028, 8), 'gold', .006)
    for s, p in zip((-1, 1), b):
        obj('pinGem', *ball(p, (.045, .065, .065), 12, 8), 'jadeGlow', .005)
        q = p + V((-s * .06, 0, 0))
        obj('crownCord', *tube([q, q + V((s * .015, .0, -.40)), q + V((-s * .02, .01, -.78))], .016, 6), 'red', .004)
        e = q + V((-s * .02, .01, -.82))
        obj('cordBead', *ball(e, .045, 12, 8), 'jadeGlow', .005)
        obj('crownTassel', *join_faces([lock([e + V((dx * .4, 0, -.03)), e + V((dx, 0, -.18)), e + V((dx * 1.4, .01, -.40))], .030, n=8) for dx in (-.03, 0, .03)]), 'red', .005)


def clay():  # 兵馬俑札甲
    T_ = lambda o: (lambda a, z: torso(a, z, o))
    with On('chest'):
        rows = []
        for z in np.linspace(5.5, 8.05, 20):
            g = .03 + .62 * min(1, max(0, (z - 7.0) / .95))
            rows.append([torso(a, z, .06) for a in np.linspace(g, 2 * PI - g, 41)])
        o = sheet('coat', rows, 'robeDark', 'lining', .04, .009)
        for k in (0, -1):  # 紅領金線
            e = [r[k] for r in rows if r[0].z > 6.9]
            obj('lapel', *grid([[p + V((o_ * .13, .02, 0)), p + V((o_ * .12, -.05, 0)), p + V((-o_ * .02, -.06, 0)), p + V((-o_ * .03, .03, 0))] for p in e for o_ in [1 if k == 0 else -1]]), 'lining', .007)
            obj('lapelLine', *tube([p + V(((1 if k == 0 else -1) * .135, -.03, 0)) for p in e], .022, 6), 'gold', .004)
        A = Plates('lamella', 3)
        S = T_(.13)
        zs = [5.72 + .285 * i for i in range(8)]
        for r, z in enumerate(zs):
            n = 18
            gap = max(0, .34 + .62 * (z - 7.25) / .5) if z > 7.2 else 0
            for i in range(n):
                a = 2 * PI * (i + .5 * (r % 2)) / n
                d = min(a % (2 * PI), 2 * PI - a % (2 * PI))
                if d < gap or (z > 7.35 and 1.05 < d < 2.05):
                    continue
                c, nn = S(a, z), out_of(S, a, z)
                w = (S(a + PI / n, z) - S(a - PI / n, z)).length * 1.06
                A.add(c + nn.normalized() * (.012 * (r % 2)), nn + V((0, 0, .10)), w, .37)
        A.done()
        C = T_(.195)
        crack(C, [(-.75, 7.42), (-.62, 7.12), (-.78, 6.90), (-.55, 6.62), (-.66, 6.35)], 'crackChest')
        crack(C, [(-.62, 7.12), (-.38, 6.98), (-.30, 6.80)], 'crackChest', .013)
        crack(C, [(2.5, 7.5), (2.75, 7.1), (2.6, 6.8), (2.95, 6.4)], 'crackChest')
        # 胸口的獸面護心鏡
        c = torso(0, 7.02, .20)
        obj('mirror', *ball(c, (.27, .06, .25), 24, 10), 'gold', .008)
        obj('mirrorHorn', *join_faces([lock([c + V((s * .10, -.05, .14)), c + V((s * .30, -.03, .24)), c + V((s * .40, .04, .10 + .34 * n))], .06, n=12, thick=.5, root=.8) for s in (-1, 1) for n in (0, 1)]), 'gold', .006)
        obj('starGem', *ball(c + V((0, -.055, 0)), (.115, .05, .125), 16, 8), 'jadeGlow', .006)
    with On('body'):
        band(5.38, 5.94, .165, 'lining', 'sash')
        band(5.52, 5.80, .21, 'lacquer', 'belt')
        for z in (5.52, 5.80):
            loop([torso(a, z, .22) for a in ang(48)], .024, 'gold', 'beltrim')
        c = torso(0, 5.66, .25)
        loop([c + V((math.cos(a) * .17, 0, math.sin(a) * .17)) for a in ang(24)], .062, 'jade', 'buckle', 8, .006)
        obj('buckleGem', *ball(c, (.085, .05, .085), 14, 8), 'gold', .005)
        # 前擋：開口中間垂下的紅布，金邊
        rows = [[V((x * (.25 + .05 * t), -.63 - .30 * t - .05 * (1 - x * x), 5.50 - 1.75 * t - .16 * (1 - abs(x)) * t)) for x in np.linspace(-1, 1, 7)] for t in np.linspace(0, 1, 9)]
        trimmed('apron', rows, 'lining', 'robeDark', 'gold', None, .028)
        for k, z in enumerate((4.98, 4.55, 4.14)):
            t = (5.50 - z) / 1.75
            y = -.70 - .30 * t
            obj('apronMark', *join_faces([tube([V((x, y - .02 - .17 * (z - h), h)) for x, h in p], .017, 5) for p in ([(0, z + .15), (.12, z), (0, z - .15), (-.12, z), (0, z + .15)], [(0, z + .06), (.05, z), (0, z - .06), (-.05, z), (0, z + .06)])]), 'gold', 0)
    for i, s in enumerate((-1, 1)):
        with On(f'hem{i}'):
            R = lambda u, t, d=0: (.76 + .55 * t ** .9 + d, .56 + .62 * t ** .9 + d)

            def cloth(u, t, d=0, pleat=True):
                a = .36 + .08 * t + (PI - .42 - .08 * t) * u
                p = (.01 + .13 * t) * drape(u, t, 5, 2.3 + s) if pleat else 0
                x, y = R(u, t, d + p)
                return V((s * math.sin(a) * x, -math.cos(a) * y + .10 * t * t, 5.52 - (2.45 + .25 * u) * t))
            rows = []
            for r in range(N_(16, 10)):
                row = [cloth(q / N_(40, 20), r / N_(15, 9)) for q in range(N_(41, 21))]
                rows.append(row[::-1] if s > 0 else row)
            trimmed('skirt', rows, 'robeDark', 'lining', 'gold', None, .040)
            A = Plates('tasset', 8 + i)  # 垂在腰側的甲裙
            for r in range(4):
                t = .07 + .125 * r
                n = 9
                for q in range(n):
                    u = .07 + .86 * (q + .5) / n
                    f = lambda a, b: cloth(a, b, .13, False)
                    du, dt = f(u + .02, t) - f(u - .02, t), f(u, t + .02) - f(u, t - .02)
                    nn = du.cross(dt)
                    c = f(u, t)
                    if nn.dot(V((c.x, c.y, 0))) < 0:
                        nn = -nn
                    w = (f(u + .43 / n, t) - f(u - .43 / n, t)).length * 1.05
                    A.add(c + nn.normalized() * (.05 - .012 * r), nn + V((0, 0, .3)) * nn.length, w, .40)
            A.done()
        with On(f'arm{i}'):
            x = s * .98
            limb('sleeveTop', x, [(7.91, .05, 0), (7.88, .14, 0), (7.80, .22, 0), (7.6, .27, 0), (7.0, .265, 0), (6.6, .27, 0), (6.34, .285, 0), (6.20, .20, 0)], 'robeDark', .008)
            limb('armband', x, [(6.66, .24, 0), (6.66, .305, 0), (6.44, .312, 0), (6.44, .24, 0)], 'lining', .006)
            for z in (6.66, 6.44):
                ring(x, 0, z, .312, .020)
            M = Matrix.Translation((x + s * .03, 0, 7.76)) @ Matrix.Rotation(s * .34, 4, 'Y')

            def dome(a, z, d=0):  # 肩甲的曲面：a 從外側正中間算起
                t = max(0, .42 - z)
                r = (.50 + d) * math.sqrt(max(.02, 1 - (max(0, z) / .46) ** 2)) + .05 * min(1, t)
                return M @ V((s * math.cos(a) * r, math.sin(a) * r * 1.02, z * 1.0))
            A = Plates('shoulder', 20 + i)
            for r, z in enumerate((.10, -.08, -.26, -.44, -.62)):
                n = 9
                for q in range(n):
                    a = (q - (n - 1) / 2) * .36 + (.18 if r % 2 else 0) - (.09 if r % 2 else 0)
                    if abs(a) > 1.62 - .10 * r:
                        continue
                    p = dome(a, z)
                    side = (dome(a + .05, z) - dome(a - .05, z)).normalized()
                    down = (dome(a, z - .05) - dome(a, z + .05)).normalized()
                    nn = side.cross(down)
                    if nn.dot(p - M @ V((0, 0, -.3))) < 0:
                        nn = -nn
                    A.add(p + nn * (.055 - .008 * r), nn - down * .22, (dome(a + .18, z) - dome(a - .18, z)).length * 1.08, .28, -down)
            A.done()
            top = [[M @ V((math.cos(a) * r * 1.0, math.sin(a) * r * 1.02, z)) for a in ang(24)] for r, z in ((.475, .14), (.485, .20), (.43, .33), (.29, .45), (.13, .52), (.02, .53))]
            obj('cap2', *grid(top), 'clay', .008)
            loop(top[4], .022, 'gold', 'rim', 6)
            loop(top[1], .026, 'gold', 'rim', 7)
            obj('stud', *ball(M @ V((0, 0, .54)), .085, 14, 8), 'gold', .006)
            obj('studGem', *ball(M @ V((0, -.03, .60)), .052, 12, 8), 'jadeGlow', .004)
            f = lambda a, z: dome(a, z, .115)
            y = -1 if s < 0 else 1  # 正面看得到的那一側
            crack(f, [(-.9 * 1, .20), (-.7, .0), (-1.0, -.18), (-.75, -.42)] if i else [(-1.1, .16), (-.8, -.06), (-.95, -.26), (-.6, -.50)], 'crackArm')
        with On(f'elbow{i}'):
            limb('bracerCloth', x, [(6.30, .15, 0), (6.22, .24, 0), (5.95, .27, 0), (5.72, .23, 0), (5.70, .15, 0)], 'robeDark', .007)
            limb('bracer', x, [(5.86, .17, 0), (5.84, .272, 0), (5.45, .268, 0), (5.06, .228, 0), (5.04, .13, 0)], 'clay', .008)
            for z, w in ((5.84, .280), (5.45, .275), (5.06, .235)):
                ring(x, 0, z, w, .025, 'gold', 'cuff')
            g = lambda a, z: V((x + math.sin(a) * float(np.interp(z, [5.06, 5.45, 5.84], [.234, .274, .278])), -math.cos(a) * float(np.interp(z, [5.06, 5.45, 5.84], [.234, .274, .278])), z))
            crack(g, [(-.5 * s, 5.80), (-.2 * s, 5.66), (-.6 * s, 5.52), (-.25 * s, 5.34), (-.45 * s, 5.14)], 'crackArm')


def mercury():  # 水銀履：黑漆長靴，水銀沿著靴身往上爬、往下滴
    for i, s in enumerate((-1, 1)):
        x = s * .40
        with On(f'knee{i}'):
            prof = [(2.62, .24, .0), (2.60, .33, .0), (2.0, .33, .04), (1.4, .28, .05), (.85, .222, .03), (.45, .225, 0)]
            limb('boot', x, prof, 'lacquer', .009)
            W = lambda z: float(np.interp(z, [p[0] for p in prof[::-1]], [p[1] for p in prof[::-1]]))
            Y = lambda z: float(np.interp(z, [p[0] for p in prof[::-1]], [p[2] for p in prof[::-1]]))
            on = lambda a, z, d=0: V((x + math.sin(a) * (W(z) + d), Y(z) - math.cos(a) * (W(z) + d), z))
            # 靴口：一圈水銀，往下流成長短不一的滴
            top = 2.58
            low = lambda a: .13 + .10 * math.sin(3 * a + s) + .07 * math.sin(5 * a + 1)
            rows = [[on(a, top + dz, d) for a in ang(48)] for dz, d in ((.05, -.06), (.07, .02), (.03, .06))]
            rows.append([on(a, top - max(.03, low(a)) * .6, .055) for a in ang(48)])
            rows.append([on(a, top - max(.05, low(a)), .02) for a in ang(48)])
            rows.append([on(a, top - max(.05, low(a)), -.05) for a in ang(48)])
            obj('mercuryCuff', *grid(rows), 'silver', .008)
            for a, L in ((-.5, .62), (.35, .40), (1.5, .55), (2.7, .45), (4.0, .60)):
                p = [on(a * 1.0, top - .10 - L * t, .025) for t in np.linspace(0, 1, 6)]
                obj('drip', *tube(p, lambda t: .050 * (1 - t) ** .7 + .020, 8), 'silver', .006)
                obj('drip', *ball(p[-1], (.048, .048, .062), 10, 7), 'silver', .006)
            for k in (0, 1):  # 兩道水銀繞著小腿往上
                p = [on(k * PI + s * (.4 + t * 4.4), .62 + 1.15 * t, .012) for t in np.linspace(0, 1, 22)]
                obj('stream', *tube(p, lambda t: .042 * math.sin(PI * min(1, .12 + .95 * t)) ** .6 + .006, 8), 'silver', .005)
            for a, z, r, d in ((s * 1.7, 1.02, .062, .17), (s * 2.3, 1.42, .042, .20), (s * 1.2, .72, .036, .15)):  # 飄在旁邊的水銀珠
                obj('drop', *ball(on(a, z, d), r, 12, 8), 'silver', .006)
        with On(f'foot{i}'):
            prof = ((.25, .16, .06, .46), (.14, .215, .04, .58), (-.05, .23, .04, .62), (-.30, .235, .04, .48), (-.55, .235, .04, .36), (-.76, .215, .06, .33), (-.90, .19, .12, .34))
            sup = lambda y, w, z0, z1: [V((x + math.copysign(abs(math.cos(a)) ** .7, math.cos(a)) * w, y, z0 + (z1 - z0) * (.5 + .5 * math.copysign(abs(math.sin(a)) ** .7, math.sin(a))))) for a in ang(20)]
            obj('shoe', *grid([sup(*q) for q in prof]), 'lacquer', .009)
            obj('sole', *grid([sup(y, w + .030 + .010 * math.sin(k * 2.2), 0 if k < 5 else .04 * (k - 4), .13 + .05 * max(0, k - 4)) for k, (y, w, _, _) in enumerate(prof)]), 'silver', .008)
            toe = []  # 齊頭的履首：從鞋底往前、往上捲
            for t in np.linspace(0, 1, 9):
                b = -.3 + 2.0 * t
                c = V((x, -.84 - .11 * math.cos(b - .5), .22 + .13 * math.sin(b - .5) + .05 * t))
                o = V((0, -math.cos(b - .5), math.sin(b - .5)))
                toe.append([c + V((math.copysign(abs(math.cos(a)) ** .6, math.cos(a)) * (.185 - .03 * t), 0, 0)) + o * math.sin(a) * .045 * (1 - .45 * t) for a in ang(14)])
            obj('toe', *grid(toe), 'lacquer', .007)
            obj('stream', *tube([V((x - .19, -.10, .50)), V((x - .05, -.34, .50)), V((x + .10, -.52, .42)), V((x + .16, -.74, .36))], lambda t: .040 * (1 - t) ** .5 + .012, 8, 12), 'silver', .005)


def seal():  # 始皇玉璽：螭虎鈕，缺掉的一角用黃金補上
    with On('hem1'):
        b = V((.62, -.66, 5.50))
        c = b + V((.05, -.13, -.62))
        M = Matrix.Translation(c) @ Matrix.Rotation(.45, 4, 'Z')
        P = lambda x, y, z: M @ V((x, y, z))
        obj('sealChain', *tube([b, b + V((.02, -.07, -.18)), P(0, 0, .30)], .022, 7), 'gold', .004)
        box = lambda w, z: [P(x * w, y * w, z) for x, y in ((-1, -.86), (-.86, -1), (.86, -1), (1, -.86), (1, .86), (.86, 1), (-.86, 1), (-1, .86))]
        obj('sealBody', *grid([box(.165, -.115), box(.185, -.095), box(.185, .075), (box(.160, .100))]), 'jade', .008, False)
        obj('sealTrim', *grid([box(.196, -.150), box(.196, -.105)]), 'gold', .007, False)
        obj('sealFace', *grid([box(.170, -.175), box(.170, -.150)]), 'red', .005, False)
        g = [(-.196, -.200, .105), (-.06, -.200, .105), (-.10, -.200, .01), (-.15, -.200, -.03), (-.196, -.200, -.05)]  # 正面左上角的金補丁
        obj('sealFix', *join_faces([([P(x, y, z) for x, y, z in g] + [P(x, y + .06, z) for x, y, z in g], [(4, 3, 2, 1, 0), (0, 1, 6, 5), (1, 2, 7, 6), (2, 3, 8, 7), (3, 4, 9, 8), (4, 0, 5, 9)])]), 'gold', .005, False)
        obj('sealMark', *tube([P(.02, -.189, .045), P(.12, -.189, .045), P(.12, -.189, -.06), P(.02, -.189, -.06), P(.02, -.189, -.005), P(.08, -.189, -.005)], .011, 5), 'jadeGlow', 0)
        # 螭虎：弓起的身體、頭、尾
        obj('sealBeast', *join_faces([tube([P(.12, .02, .09), P(.11, .0, .19), P(.0, .0, .235), P(-.09, .0, .17), P(-.13, -.02, .19)], lambda t: .052 - .012 * abs(t - .5), 9, 14), ball(P(-.135, -.03, .185), (.062, .062, .055), 12, 8)]
                                      + [lock([P(-.12, y * .03, .22), P(-.08, y * .06, .28), P(-.02, y * .07, .30)], .024, n=8) for y in (-1, 1)] + [lock([P(.12, .02, .15), P(.18, .04, .20), P(.13, .05, .29)], .030, n=8)]), 'jade', .006)
        t = P(0, 0, -.17)
        obj('tassel', *join_faces([lock([t + V((dx * .3, 0, 0)), t + V((dx, -.03, -.35)), t + V((dx * 1.4, -.08, -.72))], .045, n=8) for dx in (-.07, -.024, .024, .07)]), 'lining', .005)
        obj('sealKnot', *ball(t + V((0, 0, -.03)), (.06, .06, .045), 10, 7), 'gold', .005)


# 裝備塊名稱 → (掛在哪, 做法)。head 用頭部座標；weapon 由 avatar.py 的 hands() 給握把座標
SETS = dict(head_crown=('head', crown), body_clay=(None, clay), feet_mercury=(None, mercury), charm_seal=(None, seal), weapon_qin=('grip', qin_sword))
