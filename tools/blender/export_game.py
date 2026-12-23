# 把 qin.py 做好的高模減面、烘焙成遊戲用的 models/boss_qin.glb。由 qin.py 的 game 模式呼叫。
# 減面原則：每個零件各自找「和高模差距小於容許值」的最少面數；法線直接抄高模，陰影才不會變髒。
import bpy, bmesh, json, struct, math, os
import numpy as np
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
from mathutils.interpolate import poly_3d_calc

# 容許誤差（身高 = 10）。Boss 3.4 公尺高、站在 3 公尺外時，手機上一個畫素約 0.011
TOL = .007
FINE = dict(head=.0024, fist=.0028, claw=.0032, talons=.004, eyeball=.002, iris=.0015, lash=.002, brow=.004, moustache=.005, beard=.006, hair=.007, scalp=.007, robe=.009, collar=.007, ornament=.005, ring=.004, gem=.0015,
            gem2=.002, band=.005, trim=.005, beads=.0032, beadsRed=.0032, buckleGem=.003, buckle=.005, beltjade=.004, beltrim=.006, bossgem=.003, boss=.005, stud=.005, halo=.005, halo2=.006, pendant=.004, strings=.004, pin=.004, pinend=.002, cord=.005, knot=.005, tassel=.006, cloud=.006, hem2=.006, cords=.02, rune=.002, grip=.006, gemSpark=.003,
            thigh=.03, torso=.02, uparm=.014, sole=.02)
KEEP = {'skirt', 'skirtHem', 'skirtLine', 'apron', 'apronRim', 'apronLine', 'string', 'capeCloth', 'capeHem', 'haloBlade', 'blade', 'edge', 'lamellar', 'tasset'}  # 布要會彎、甲片本來就很省，不減
SKINS = ('head', 'fist', 'claw')
UNLIT, METAL = {'jade', 'jadeDeep', 'ink', 'glow', 'eyeDeep', 'eyeRed', 'eyeCore', 'rune', 'amber'}, {'gold', 'bronze', 'blood', 'steel', 'edge'}
W, H = 1536, 1024


def tris(me):
    return sum(len(p.vertices) - 2 for p in me.polygons)


def normals(me):
    n = np.zeros((len(me.vertices), 3))
    c = np.empty(len(me.loops) * 3)
    me.corner_normals.foreach_get('vector', c)
    vi = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get('vertex_index', vi)
    np.add.at(n, vi, c.reshape(-1, 3))
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def outward(me):
    """封閉的零件把面統一朝外；遊戲只畫正面，朝內的會變黑"""
    b = bmesh.new()
    b.from_mesh(me)
    bmesh.ops.remove_doubles(b, verts=b.verts[:], dist=1e-4)
    caps = [f for f in b.faces if all(len(e.link_faces) > 2 for e in f.edges)]  # 繞一圈的管子，頭尾相接處多出來的蓋子
    if caps and len(caps) <= 2:
        bmesh.ops.delete(b, geom=caps, context='FACES_ONLY')
        b.to_mesh(me)
        me.update()
    if all(len(e.link_faces) == 2 for e in b.edges):
        old = [f.normal.copy() for f in b.faces]
        bmesh.ops.recalc_face_normals(b, faces=b.faces[:])
        if any(a.dot(f.normal) < 0 for a, f in zip(old, b.faces)):
            b.to_mesh(me)
            me.update()
    b.free()


def bvh(me):
    return BVHTree.FromPolygons([v.co for v in me.vertices], [tuple(p.vertices) for p in me.polygons])


def reduce(o, tol):
    """二分搜尋最少的面數，讓高模的點到低模表面的距離（99.5%）小於 tol"""
    hi = o.data
    if tris(hi) < 40:
        return hi, 0
    step = max(1, len(hi.vertices) // 2500)
    pts = [v.co.copy() for v in list(hi.vertices)[::step]]
    m = o.modifiers.new('d', 'DECIMATE')
    m.use_collapse_triangulate = True
    best, err, a, b = None, 0, .004, 1.0
    for _ in range(7):
        m.ratio = math.sqrt(a * b)  # 高低差很大，用等比的方式找
        r = m.ratio
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        ok = len(me.polygons) > 3
        if ok:
            t = bvh(me)
            e = float(np.percentile([t.find_nearest(p)[3] for p in pts], 99.5))
            ok = e < tol
        if ok:
            best, err, b = me, e, r
        else:
            a = r
    o.modifiers.remove(m)
    return (best, err) if best else (hi, 0)


def bake(pairs, make_flat):
    """龜裂、唇色、皺紋烘成貼圖；陰影留給遊戲即時算"""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 8
    img = bpy.data.images.new('skin', W, H)
    img.generated_color = (1, 1, 1, 1)
    flat = make_flat()
    cells = ((0, 0, 1024), (1024, 0, 500), (1024, 512, 500))
    for (hi, low), (x0, y0, size) in zip(pairs, cells):
        for o in bpy.data.objects:
            o.select_set(False)
        bpy.context.view_layer.objects.active = low
        low.select_set(True)
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=.006)
        bpy.ops.object.mode_set(mode='OBJECT')
        uv = low.data.uv_layers.active.data
        for l in uv:
            l.uv = ((x0 + 4 + l.uv[0] * (size - 8)) / W, (y0 + 4 + l.uv[1] * (size - 8)) / H)
        hi.data.materials.clear()
        hi.data.materials.append(flat)
        mat = bpy.data.materials.new('target')
        mat.use_nodes = True
        node = mat.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = img
        mat.node_tree.nodes.active = node
        low.data.materials.clear()
        low.data.materials.append(mat)
        hi.select_set(True)
        bpy.ops.object.bake(type='EMIT', use_selected_to_active=True, cage_extrusion=.04, max_ray_distance=.1, margin=5, margin_type='EXTEND', use_clear=False)
    px = np.empty(W * H * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(H, W, 4)
    px[-10:, -10:] = 1  # 右上角留白，給不用貼圖的零件
    img.pixels.foreach_set(px.ravel())
    return img


def run(q, out):
    q['body']()
    bpy.context.view_layer.update()
    JN, PAR, EMPTY = dict(q['JN']), dict(q['PAR']), q['EMPTY']
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    base = lambda o: o.name.split('.')[0]
    bone_of = {}
    # 冕旒前後兩排、劍輪要能自己動
    strings = [o for o in objs if base(o) in ('beads', 'beadsRed', 'strings')]
    P = [o.matrix_world @ v.co for o in strings for v in o.data.vertices]
    mid = (min(p.y for p in P) + max(p.y for p in P)) / 2
    for n, side in (('beadF', [p for p in P if p.y < mid]), ('beadB', [p for p in P if p.y >= mid])):
        JN[n], PAR[n] = (0, sum(p.y for p in side) / len(side), max(p.z for p in side)), 'head'
    JN['wheel'], PAR['wheel'] = JN['halo'], 'halo'
    names = list(JN)
    done, pairs, total = [], [], [0, 0]
    for o in objs:
        n, hi = base(o), o.data
        if n not in SKINS:
            outward(hi)
        before = tris(hi)
        me, err = (hi, 0) if n in KEEP else reduce(o, FINE.get(n, TOL))
        total[0] += before
        total[1] += tris(me)
        print('REDUCE', o.name, before, tris(me), round(err, 4))
        low = bpy.data.objects.new('low_' + o.name, me.copy())
        bpy.context.scene.collection.objects.link(low)
        low.matrix_world = o.matrix_world
        if n in SKINS:
            pairs.append((o, low))
        done.append((o, low, normals(hi), bvh(hi), [m.name.split('.')[0] for m in hi.materials]))
    print('TRIANGLES', *total)
    bpy.context.view_layer.update()
    pairs.sort(key=lambda p: SKINS.index(base(p[0])))
    img = bake(pairs, lambda: q['body_material']('flat', flat=True))
    img.filepath_raw, img.file_format = out[:-4] + '_skin.webp', 'WEBP'
    img.save(quality=92) if 'quality' in bpy.types.Image.bl_rna.functions['save'].parameters else img.save()
    skin = open(out[:-4] + '_skin.webp', 'rb').read()
    os.remove(out[:-4] + '_skin.webp')

    game = lambda p: (p[0] / 10, p[2] / 10, -p[1] / 10)  # Blender（面向 -Y、Z 朝上）→ 遊戲（面向 +Z、Y 朝上）
    turn = lambda p: (p[0], p[2], -p[1])
    groups = {'body': {}, 'low': {}, 'cape': {}}
    for g in groups.values():
        g.update(pos=[], nor=[], soft=[], uv=[], col=[], kind=[], bone=[], idx=[], n=0)
    for o, low, N, tree, mats in done:
        n, me, M = base(o), low.data, o.matrix_world
        g = groups[o.get('cloth') or 'body']
        me.calc_loop_triangles()
        own = normals(me)
        flat = not o.data.polygons[0].use_smooth
        soft = []
        hiV, hiP = o.data.vertices, o.data.polygons
        for i, v in enumerate(me.vertices):
            if me is o.data or len(me.vertices) == len(hiV):
                soft.append(V(N[i]))
                continue
            c, fn, f, _ = tree.find_nearest(v.co)
            ids = hiP[f].vertices
            w = poly_3d_calc([hiV[k].co for k in ids], c)
            t = V(sum((N[k] * a for k, a in zip(ids, w)), np.zeros(3)))
            soft.append(t.normalized() if t.length > .2 and t.dot(V(own[i])) > .1 else V(own[i]))
        parent = o.parent.name[2:] if o.parent else 'body'
        uvs = me.uv_layers.active.data if n in SKINS else None
        line, seen = int(round(min(127, o['line'] * 10000))), {}
        for t in me.loop_triangles:
            if t.area < 1e-9:
                continue
            m = mats[min(t.material_index, len(mats) - 1)]
            tri = []
            for l, vi in zip(t.loops, t.vertices):
                uv = tuple(round(c, 5) for c in uvs[l].uv) if uvs else None
                key = (vi, m, uv, t.polygon_index if flat else 0)
                if key not in seen:
                    seen[key] = g['n']
                    g['n'] += 1
                    p = M @ me.vertices[vi].co
                    b = parent
                    if n in ('beads', 'beadsRed', 'strings'):
                        b = 'beadF' if p.y < mid else 'beadB'
                    elif b == 'halo':
                        b = 'wheel'
                    g['pos'].append(game(p))
                    g['nor'].append(turn(t.normal if flat else soft[vi]))
                    g['soft'].append((*turn(soft[vi]), line / 127))
                    g['uv'].append((uv[0], 1 - uv[1]) if uv else (1 - 5 / W, 5 / H))
                    g['col'].append((1, 1, 1, 1) if uvs else (*q['COLOR'][m][:3], 1))
                    g['kind'].append((1 if m in METAL else 2 if m in UNLIT else 0, 0, 0, 0))
                    g['bone'].append((names.index(b), 0, 0, 0))
                tri.append(seen[key])
            g['idx'] += tri

    # ---- 寫成 GLB ----
    blob, views, acc = bytearray(), [], []

    def add(a, target, kind, ctype, norm=False, box=False):
        while len(blob) % 4:
            blob.append(0)
        raw = a.tobytes()
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(raw), **({'target': target} if target else {})})
        blob.extend(raw)
        d = {'bufferView': len(views) - 1, 'componentType': ctype, 'count': len(a), 'type': kind}
        if norm:
            d['normalized'] = True
        if box:
            d['min'], d['max'] = a.min(0).tolist(), a.max(0).tolist()
        acc.append(d)
        return len(acc) - 1
    meshes = []
    i8 = lambda a: np.round(np.clip(np.array(a), -1, 1) * 127).astype(np.int8)
    pad = lambda a: np.concatenate([a, np.zeros((len(a), 1), a.dtype)], 1)
    for name, g in groups.items():
        # 法線補成 4 位元組對齊
        nor = pad(i8(g['nor']))
        while len(blob) % 4:
            blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': nor.nbytes, 'byteStride': 4, 'target': 34962})
        blob.extend(nor.tobytes())
        acc.append({'bufferView': len(views) - 1, 'componentType': 5120, 'normalized': True, 'count': len(nor), 'type': 'VEC3'})
        at = {'NORMAL': len(acc) - 1,
              'POSITION': add(np.array(g['pos'], np.float32), 34962, 'VEC3', 5126, box=True),
              'TEXCOORD_0': add(np.round(np.array(g['uv']) * 65535).astype(np.uint16), 34962, 'VEC2', 5123, True),
              'COLOR_0': add(np.round(np.array(g['col']) * 65535).astype(np.uint16), 34962, 'VEC4', 5123, True),
              '_INK': add(i8(g['soft']), 34962, 'VEC4', 5120, True),
              '_KIND': add(np.array(g['kind'], np.uint8), 34962, 'VEC4', 5121)}
        if name == 'body':
            at['JOINTS_0'] = add(np.array(g['bone'], np.uint8), 34962, 'VEC4', 5121)
            at['WEIGHTS_0'] = add(np.tile(np.array([[255, 0, 0, 0]], np.uint8), (g['n'], 1)), 34962, 'VEC4', 5121, True)
        big = g['n'] > 65535
        ix = add(np.array(g['idx'], np.uint32 if big else np.uint16), 34963, 'SCALAR', 5125 if big else 5123)
        meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': ix, 'material': 0}]})
        print('GLB', name, 'verts', g['n'], 'tris', len(g['idx']) // 3)
    inv = []
    for n in names:
        x, y, z = game(JN[n])
        inv.append([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1])
    ibm = add(np.array(inv, np.float32), None, 'MAT4', 5126)
    while len(blob) % 4:
        blob.append(0)
    views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(skin)})
    blob.extend(skin)
    while len(blob) % 4:
        blob.append(0)
    nodes = [{'name': n, 'translation': [a - b for a, b in zip(game(JN[n]), game(JN[PAR[n]]) if n in PAR else (0, 0, 0))]} for n in names]
    for i, n in enumerate(names):
        if n in PAR:
            nodes[names.index(PAR[n])].setdefault('children', []).append(i)
    k = len(nodes)
    nodes += [{'name': 'mesh_body', 'mesh': 0, 'skin': 0}, {'name': 'mesh_low', 'mesh': 1}, {'name': 'mesh_cape', 'mesh': 2}]
    doc = {'asset': {'version': '2.0', 'generator': 'tools/blender/export_game.py'}, 'extensionsUsed': ['KHR_mesh_quantization', 'EXT_texture_webp'], 'extensionsRequired': ['KHR_mesh_quantization', 'EXT_texture_webp'],
           'scene': 0, 'scenes': [{'nodes': [names.index('body'), k, k + 1, k + 2]}], 'nodes': nodes, 'meshes': meshes, 'skins': [{'joints': list(range(k)), 'inverseBindMatrices': ibm}],
           'materials': [{'name': 'qin', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0}}], 'textures': [{'extensions': {'EXT_texture_webp': {'source': 0}}}],
           'images': [{'bufferView': len(views) - 1, 'mimeType': 'image/webp'}], 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}]}
    js = json.dumps(doc, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    with open(out, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
    print('GLB size', os.path.getsize(out), 'skin', len(skin), 'bones', {n: [round(c, 4) for c in game(JN[n])] for n in names})
