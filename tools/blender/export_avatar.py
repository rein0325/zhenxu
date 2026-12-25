# 把 avatar.py 的高模減面，寫成遊戲用的 models/avatar.glb。由 avatar.py 的 game 模式呼叫。
# 本體與每件裝備各是一塊網格，共用同一副骨架；沒有貼圖，顏色存在頂點，可自訂的顏色只存編號（SLOT）。
import bpy, json, struct, math, os
import numpy as np
from mathutils import Vector as V
from mathutils.interpolate import poly_3d_calc
from export_game import tris, normals, outward, bvh, reduce

TOL = .008  # 容許誤差（身高 = 10）
FINE = dict(head=.0028, hand=.005, eyeWhite=.0015, eyeShade=.0015, irisDeep=.0015, iris=.0015, glint=.0015, pupil=.0015, shine=.0015, lash=.0015, lashLow=.0015, crease=.0015, brow=.002, nose=.001, mouth=.001,
            starGem=.003, circlet=.004, circletWing=.004, feather=.005, featherGem=.006, buckle=.006, buckleGem=.004, studGem=.007, kneeGem=.005, guard=.009, pommel=.010, jade=.005, scalp=.006, uparm=.012, forearm=.012, suit=.014, hips=.02, cord=.006, lapelLine=.006, strap=.011, tie=.006,
            rim=.015, crownRim=.012, stream=.013, bell=.012, hatRing=.014, hatRibs=.012, greaveRim=.013, greaveMark=.012, bootTrim=.012, toeRim=.012, beltrim=.012, grip=.011, bead=.012, shoe=.013, sole=.014, boot=.012, greave=.011, toecap=.013, stud=.010, swordgem=.007, belt=.012, wrap=.012, bracer=.012, pauldron=.010)
KEEP = {'lamella', 'tasset', 'shoulder', 'thread', 'board', 'hair', 'hairBack', 'hairTail', 'skirt', 'skirtTrim', 'skirtLine', 'scarfTail', 'scarfEnd', 'edge', 'blade', 'fuller'}  # 髮絲與會彎的布已經用省的格線做
METAL, SHINY, GLOW, FLAT = {'gold', 'steel', 'bronze', 'bronzeEdge', 'silver', 'iron', 'ironLight'}, {'teal', 'navy', 'jade', 'lacquer', 'moon', 'wood'}, {'glow', 'jadeGlow', 'ember', 'emberCore'}, {'eyeWhite', 'eyeShade', 'shine', 'ink', 'iris', 'irisDeep', 'irisLight', 'browInk', 'mouth', 'nose'}
SLOT = dict(skin=1, face=1, strand=2, hair=2, hairDeep=3, iris=4, irisDeep=5, irisLight=6, browInk=7)  # 0 是固定顏色
smooth = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (v - a) / (b - a))))


def kind(m):
    return 1 if m in METAL else 2 if m in GLOW else 3 if m in FLAT else 4 if m == 'skin' else 5 if m == 'face' else 6 if m in ('strand', 'hair', 'hairDeep') else 7 if m in SHINY else 0


def bend(name, parent, p):
    """這個點跟著哪些骨頭動：關節附近漸變，衣服彎起來才不會斷開"""
    two = lambda a, b, t: [(a, 1 - t), (b, t)]
    i = parent[-1]
    if name in ('skirt', 'skirtTrim', 'skirtLine', 'tasset'):
        t = smooth(5.50, 4.55, p.z)
        f = smooth(.35, -.35, p.y / math.hypot(p.x, p.y))
        return [('body', 1 - t), ('hemF' + i, t * f), ('hemB' + i, t * (1 - f))]
    if name in ('string', 'jade', 'tassel') or name.startswith(('seal', 'charm')):
        return [('charm', 1)]
    if name in ('scarfTail', 'scarfEnd'):
        s = 'scarfA' if p.x < 0 or name == 'x' else 'scarfB'
        return chain(s, p)
    if name == 'hairTail':
        return chain('tail', p)
    if name in ('grip', 'pommel', 'guard', 'swordgem', 'edge', 'fuller', 'blade'):
        return [('weapon' + i, 1)]
    if name in ('sleeveTop', 'uparm', 'sleeve', 'sleeveLine', 'forearm', 'bracerCloth'):
        return two('arm' + i, 'elbow' + i, smooth(6.68, 5.88, p.z))
    if name in ('thigh', 'knee'):
        return two('leg' + i, 'knee' + i, smooth(3.25, 2.45, p.z))
    if name in ('boot', 'bootCuff', 'bootTrim'):
        a = smooth(3.25, 2.45, p.z)
        b = smooth(.75, .42, p.z)
        return [('leg' + i, 1 - a), ('knee' + i, a * (1 - b)), ('foot' + i, a * b)]
    if name in ('coat', 'suit', 'lapel', 'lapelLine', 'lamella', 'crackChest'):
        return two('body', 'chest', smooth(5.60, 6.30, p.z))
    if name == 'neck':
        return two('chest', 'head', smooth(8.15, 8.55, p.z))
    return [(parent, 1)]


def slim(o, tol):
    """面數很多的先一次減到 15%，再從那裡找最省的面數，快很多；誤差仍然跟高模比"""
    hi = o.data
    if tris(hi) < 20000:
        return reduce(o, tol)
    m = o.modifiers.new('d', 'DECIMATE')
    m.use_collapse_triangulate, m.ratio = True, .15
    mid = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    o.modifiers.remove(m)
    o.data = mid
    me, err = reduce(o, tol * .9)
    o.data = hi
    t = bvh(me)
    err = float(np.percentile([t.find_nearest(v.co)[3] for v in list(hi.vertices)[::max(1, len(hi.vertices) // 2500)]], 99.5))
    assert err < tol * 1.15, (o.name, err)
    return me, err


CHAINS = {}


def chain(s, p):
    z = [CHAINS[s + str(k)][2] for k in range(3)]
    h = (z[0] - z[2]) / 4
    a, b = smooth(z[1] + h, z[1] - h, p.z), smooth(z[2] + h, z[2] - h, p.z)
    root = [('chest' if s != 'tail' else 'head', 0)]
    return root[:0] + [(s + '0', 1 - a), (s + '1', a * (1 - b)), (s + '2', a * b)]


def run(q, out):
    q['body']()
    bpy.context.view_layer.update()
    JN, PAR = dict(q['JN']), dict(q['PAR'])
    for i in '01':
        del JN['hem' + i], PAR['hem' + i]
        for f in 'FB':
            JN[f'hem{f}{i}'], PAR[f'hem{f}{i}'] = (0, 0, 5.45), 'body'
        x, _, z = JN['hand' + i]
        JN['weapon' + i], PAR['weapon' + i] = q['GRIP'], 'hand' + i
    gx, gy, gz = q['GRIP']
    JN['weapon0'], JN['weapon1'] = (gx, gy, gz), (-gx, gy, gz)
    JN['charm'], PAR['charm'] = (.62, -.66, 5.50), 'body'
    M = q['HEAD']
    for k, (y, z) in enumerate(((.60, 1.24), (1.02, .30), (.98, -.55))):
        JN[f'tail{k}'], PAR[f'tail{k}'] = tuple(M @ V((0, y, z))), f'tail{k - 1}' if k else 'head'
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    base = lambda o: o.name.split('.')[0]
    for o in objs:  # 圍巾兩條尾端各一串骨頭，沿著布的中線取點
        if base(o) == 'scarfTail':
            P = np.array([o.matrix_world @ v.co for v in o.data.vertices])
            s = 'scarfA' if P[:, 0].mean() < 0 else 'scarfB'
            o['side'] = s
            hi, lo = P[:, 2].max(), P[:, 2].min()
            for k in range(3):
                z = hi - (hi - lo) * k / 3
                c = P[np.abs(P[:, 2] - z) < .35].mean(0)
                JN[f'{s}{k}'], PAR[f'{s}{k}'] = (float(c[0]), float(c[1]), float(z)), f'{s}{k - 1}' if k else 'chest'
    CHAINS.update(JN)
    names = [n for n in JN]
    names.sort(key=lambda n: (lambda d: d(d, n))(lambda d, m: 1 + d(d, PAR[m]) if m in PAR else 0))
    game = lambda p: (p[0] / 10, p[2] / 10, -p[1] / 10)
    turn = lambda p: (p[0], p[2], -p[1])
    pieces, total, count = {}, [0, 0], {}
    for o in objs:
        n, hi = base(o), o.data
        if n not in ('head', 'hand') and not o.get('aimed'):  # aimed：建模時已指定朝外的面
            outward(hi)
        before = tris(hi)
        me, err = (hi, 0) if n in KEEP else slim(o, FINE.get(n, TOL))
        total[0] += before
        total[1] += tris(me)
        count[n] = count.get(n, 0) + tris(me)
        W = o.matrix_world
        g = pieces.setdefault(o['piece'], dict(pos=[], nor=[], soft=[], col=[], kind=[], bone=[], wt=[], hair=[], idx=[], n=0))
        me.calc_loop_triangles()
        own, N, tree = normals(me), normals(hi), bvh(hi)
        flat = not hi.polygons[0].use_smooth
        shade = np.empty(len(hi.vertices) * 3) if n == 'head' else None
        if n == 'head':  # 臉的陰影用算好的乾淨法線
            hi.attributes['N'].data.foreach_get('vector', shade)
            shade = shade.reshape(-1, 3)
        soft, lit = [], []
        same = me is hi or len(me.vertices) == len(hi.vertices)
        for i, v in enumerate(me.vertices):
            if same:
                soft.append(V(own[i]))
                lit.append(V(shade[i]) if shade is not None else soft[-1])
                continue
            c, _, f, _ = tree.find_nearest(v.co)
            ids = hi.polygons[f].vertices
            w = poly_3d_calc([hi.vertices[k].co for k in ids], c)
            mixn = lambda A: V(sum((A[k] * a for k, a in zip(ids, w)), np.zeros(3)))
            t = mixn(N)
            soft.append(t.normalized() if t.length > .2 and t.dot(V(own[i])) > .1 else V(own[i]))
            lit.append(mixn(shade).normalized() if shade is not None else soft[-1])
        strands = n in ('hair', 'hairBack', 'hairTail') and 'ring' in me.attributes
        H = [[d.value for d in me.attributes[a].data] for a in ('tone', 'ring', 'ringh', 'across')] if strands else None
        mats = [m.name.split('.')[0] for m in hi.materials]
        parent, line, seen = o.parent.name[2:], int(round(min(127, o['line'] * 10000))), {}
        side = o.get('side') or ('scarfA' if n == 'scarfEnd' and np.mean([(W @ v.co).x for v in me.vertices]) < 0 else 'scarfB')
        for t in me.loop_triangles:
            if t.area < 1e-9:
                continue
            m = mats[min(t.material_index, len(mats) - 1)]
            for vi in t.vertices:
                key = (vi, m, t.polygon_index if flat else 0)
                if key not in seen:
                    seen[key] = g['n']
                    g['n'] += 1
                    p = W @ me.vertices[vi].co
                    R = W.to_3x3().normalized()
                    b = chain(side, p) if n in ('scarfTail', 'scarfEnd') else bend(n, parent, p)
                    b = [(names.index(x), w) for x, w in b if w > .004]
                    w = [int(round(x[1] * 255 / sum(y[1] for y in b))) for x in b]
                    w[int(np.argmax(w))] += 255 - sum(w)
                    g['bone'].append(([x[0] for x in b] + [0] * 4)[:4])
                    g['wt'].append((w + [0] * 4)[:4])
                    g['pos'].append(game(p))
                    g['nor'].append(turn(R @ (t.normal if flat else lit[vi])))
                    g['soft'].append((*turn(R @ soft[vi]), line / 127))
                    c = q['COLOR'].get({'face': 'skin', 'strand': 'hair'}.get(m, m), (1, 1, 1, 1))
                    g['col'].append((*c[:3], 1))
                    g['kind'].append((kind(m), SLOT.get(m, 0), 1 if o.get('ink') else 0, 0))
                    g['hair'].append(tuple(h[vi] for h in H) if H else (0, 0, 0, 0))
                g['idx'].append(seen[key])
    print('TRIANGLES', *total)
    print('PARTS', ' '.join(f'{k}:{v}' for k, v in sorted(count.items(), key=lambda x: -x[1])[:40]))

    blob, views, acc, meshes = bytearray(), [], [], []

    def add(a, target, typ, ctype, norm=False, box=False):
        while len(blob) % 4:
            blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, **({'target': target} if target else {})})
        blob.extend(a.tobytes())
        acc.append({'bufferView': len(views) - 1, 'componentType': ctype, 'count': len(a), 'type': typ, **({'normalized': True} if norm else {}), **({'min': a.min(0).tolist(), 'max': a.max(0).tolist()} if box else {})})
        return len(acc) - 1
    i8 = lambda a: np.round(np.clip(np.array(a), -1, 1) * 127).astype(np.int8)
    for name, g in pieces.items():
        nor = i8(g['nor'])
        k = add(np.concatenate([nor, np.zeros((len(nor), 1), np.int8)], 1), 34962, 'VEC3', 5120, True)
        views[-1]['byteStride'] = 4
        at = {'NORMAL': k, 'POSITION': add(np.array(g['pos'], np.float32), 34962, 'VEC3', 5126, box=True), 'COLOR_0': add(np.round(np.array(g['col']) * 65535).astype(np.uint16), 34962, 'VEC4', 5123, True),
              '_INK': add(i8(g['soft']), 34962, 'VEC4', 5120, True), '_KIND': add(np.array(g['kind'], np.uint8), 34962, 'VEC4', 5121),
              'JOINTS_0': add(np.array(g['bone'], np.uint8), 34962, 'VEC4', 5121), 'WEIGHTS_0': add(np.array(g['wt'], np.uint8), 34962, 'VEC4', 5121, True)}
        if any(h[2] for h in g['hair']):  # 髮光環的位置除以 4，才放得進 -1～1
            at['_HAIR'] = add(np.round(np.clip(np.array(g['hair']) * (1, .25, .25, 1), -1, 1) * 32767).astype(np.int16), 34962, 'VEC4', 5122, True)
        meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': add(np.array(g['idx'], np.uint16 if g['n'] < 65536 else np.uint32), 34963, 'SCALAR', 5123 if g['n'] < 65536 else 5125)}]})
        print('GLB', name, 'verts', g['n'], 'tris', len(g['idx']) // 3)
    inv = [[1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, *(-c for c in game(JN[n])), 1] for n in names]
    ibm = add(np.array(inv, np.float32), None, 'MAT4', 5126)
    nodes = [{'name': n, 'translation': [a - b for a, b in zip(game(JN[n]), game(JN[PAR[n]]) if n in PAR else (0, 0, 0))]} for n in names]
    for i, n in enumerate(names):
        if n in PAR:
            nodes[names.index(PAR[n])].setdefault('children', []).append(i)
    k = len(nodes)
    nodes += [{'name': 'mesh_' + m['name'], 'mesh': i, 'skin': 0} for i, m in enumerate(meshes)]
    while len(blob) % 4:
        blob.append(0)
    doc = {'asset': {'version': '2.0', 'generator': 'tools/blender/export_avatar.py'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': [names.index('body'), *range(k, len(nodes))]}],
           'nodes': nodes, 'meshes': meshes, 'skins': [{'joints': list(range(k)), 'inverseBindMatrices': ibm}], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
    js = json.dumps(doc, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(out, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
    print('GLB size', os.path.getsize(out))
    for n in names:
        print('BONE', n, PAR.get(n), [round(c, 4) for c in game(JN[n])])
