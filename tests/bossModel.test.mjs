import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeCloth, prepareLow, prepareCape, bendLow, makeBack, bendCape, footDrop } from '../src/logic/qinCloth.js';

const file = readFileSync(new URL('../models/boss_qin.glb', import.meta.url)), size = file.readUInt32LE(12), doc = JSON.parse(file.toString('utf8', 20, 20 + size)), bin = 28 + size;
const read = (mesh, name) => { const a = doc.accessors[mesh.primitives[0].attributes[name]], v = doc.bufferViews[a.bufferView], n = a.count * 3, out = new Float32Array(n); for (let i = 0; i < a.count; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = a.componentType === 5126 ? file.readFloatLE(bin + v.byteOffset + (i * 3 + k) * 4) : file.readInt8(bin + v.byteOffset + i * v.byteStride + k) / 127; return out; };
const mesh = n => doc.meshes.find(m => m.name === n), piece = n => makeCloth(read(mesh(n), 'POSITION'), read(mesh(n), 'NORMAL'));

test('模型面數與檔案大小在手機能負擔的範圍', () => {
  const tris = doc.meshes.reduce((s, m) => s + doc.accessors[m.primitives[0].indices].count / 3, 0);
  assert.ok(tris > 40000 && tris < 80000, `${tris} 面`); assert.ok(file.length < 3e6);
});
test('程式裡的關節與模型檔一致', () => {
  const src = readFileSync(new URL('../src/model/qinBoss.js', import.meta.url), 'utf8'), rows = [...src.matchAll(/\['(\w+)', (null|'\w+'), (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\]/g)], pos = {};
  assert.equal(rows.length, doc.skins[0].joints.length);
  rows.forEach(([, n, parent, ...p], i) => {
    const node = doc.nodes[doc.skins[0].joints[i]], o = parent === 'null' ? [0, 0, 0] : pos[parent.slice(1, -1)]; pos[n] = p.map(Number); assert.equal(node.name, n);
    node.translation.forEach((v, k) => assert.ok(Math.abs(v + o[k] - pos[n][k]) < 2e-3, `${n} 位置不符`));
  });
});
test('站直時布料不動、身體不下降；蹲下時身體下降', () => {
  const low = prepareLow(piece('low')); bendLow(low, [0, 0], [0, 0], footDrop([0, 0], [0, 0]));
  assert.ok(Math.abs(footDrop([0, 0], [0, 0])) < 1e-9); for (let i = 0; i < low.rest.length; i++) assert.ok(Math.abs(low.out[i] - low.rest[i]) < 5e-3);
  assert.ok(footDrop([-0.6, -0.6], [1, 1]) > 0.04);
});
test('任何姿勢下布料都不會鑽進地面或變成無效數字，披風都在長袍外側', () => {
  const low = prepareLow(piece('low')), cape = prepareCape(piece('cape')), back = makeBack();
  for (const leg of [[0, 0], [0.45, -0.45], [-1.3, 0.1], [0.7, -0.8], [-0.6, -0.6]]) for (const knee of [[0, 0], [1.4, 1.5], [0.2, 0.7]]) for (const [cx, tw] of [[0, 0], [0.7, 0], [-0.25, 0], [0.25, -1.3], [0.25, 1.5]]) {
    const drop = footDrop(leg, knee); bendLow(low, leg, [leg[0] + knee[0], leg[1] + knee[1]], drop); back.update(low, drop, { y: 0.735, x: cx, twist: tw }, leg, [leg[0] + knee[0], leg[1] + knee[1]]); bendCape(cape, { y: 0.735, x: cx, twist: tw }, [cx - 0.5, cx + 0.8], back, drop);
    for (const c of [low, cape]) for (let i = 0; i < c.n; i++) { assert.ok(Number.isFinite(c.out[i * 3] + c.out[i * 3 + 2])); assert.ok(c.out[i * 3 + 1] > 0.004); }
    for (let i = 0; i < cape.n; i++) { const [x, y, z] = cape.out.subarray(i * 3, i * 3 + 3); if (cape.rest[i * 3 + 1] < 0.6) assert.ok(-(x * back.s + z * back.c) > back.at(x * back.c - z * back.s, y) - 0.03); }
  }
});
