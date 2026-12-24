import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { skirtSwing, legDrop, tipTilt } from '../src/logic/avatarCloth.js';
import { ITEMS } from '../src/logic/gear.js';

const file = readFileSync(new URL('../models/avatar.glb', import.meta.url)), size = file.readUInt32LE(12), doc = JSON.parse(file.toString('utf8', 20, 20 + size)), src = readFileSync(new URL('../src/model/avatar.js', import.meta.url), 'utf8');
const names = doc.meshes.map(m => m.name), size1 = n => doc.accessors[doc.meshes[names.indexOf(n)].primitives[0].indices].count / 3;
const heaviest = Object.keys(ITEMS).reduce((s, slot) => s + Math.max(0, ...names.filter(n => n.startsWith(slot + '_')).map(size1)), size1('base') + size1('fist')); // 同時只會穿一套：每個部位取最重的那件

test('分身面數與檔案大小在手機能負擔的範圍', () => { assert.ok(heaviest > 20000 && heaviest < 52000, `${heaviest} 面`); assert.ok(file.length < 2.5e6, `${file.length} 位元組`); });
test('程式裡的骨頭與模型檔一致', () => {
  const rows = [...src.matchAll(/\['(\w+)', (null|'\w+'), (-?[\d.]+), (-?[\d.]+), (-?[\d.]+)\]/g)], pos = {};
  assert.equal(rows.length, doc.skins[0].joints.length);
  rows.forEach(([, n, parent, ...p], i) => {
    const node = doc.nodes[doc.skins[0].joints[i]], o = parent === 'null' ? [0, 0, 0] : pos[parent.slice(1, -1)]; pos[n] = p.map(Number); assert.equal(node.name, n);
    node.translation.forEach((v, k) => assert.ok(Math.abs(v + o[k] - pos[n][k]) < 1e-3, `${n} 位置不符`));
  });
});
test('每件裝備都有外觀：不是在模型檔裡，就是由程式拼出來，不會兩邊都有', () => {
  const build = src.slice(src.indexOf('const BUILD = {'), src.indexOf('const built'));
  for (const [slot, list] of Object.entries(ITEMS)) for (const id of Object.keys(list)) assert.notEqual(names.includes(`${slot}_${id}`), new RegExp(`^ {6}${id}(\\(at\\)|: at)`, 'm').test(build), `${slot}:${id}`);
  for (const n of ['base', 'palm', 'fist']) assert.ok(names.includes(n));
});
test('站直時下襬不動；腿往前抬前片掀開，往後踢後片掀開', () => {
  assert.deepEqual(skirtSwing(0, 0), [0, 0]);
  const [f1, b1] = skirtSwing(-0.9, 0.3), [f2, b2] = skirtSwing(0.6, 1.2); assert.ok(f1 > 0.3 && b1 < 0.1); assert.ok(b2 > 0.3 && f2 < 0.1);
});
test('蹲下時身體下降，站直時不動；刃尖會碰地才翻手腕', () => {
  const r = (...v) => v.map(x => ({ rotation: { x } }));
  assert.ok(Math.abs(legDrop(r(0, 0), r(0, 0), r(0, 0))) < 1e-9); assert.ok(legDrop(r(-0.6, -0.6), r(1, 1), r(-0.4, -0.4)) > 0.03);
  assert.equal(tipTilt(0.5, 0.5, 0.5), 0); const a = tipTilt(0.4, 1, 0.53); assert.ok(Math.abs(Math.cos(a) * 0.53 - 0.38) < 1e-9);
});
test('刃口對準揮砍方向：橫砍時翻前臂九十度，左右相反；最後一刀直劈不翻', () => {
  const pose = new Function(`const PI = Math.PI; ${src.slice(src.indexOf('export function avatarPose'), src.indexOf('\n}', src.indexOf('export function avatarPose')) + 2).replace('export ', '')} return avatarPose;`)();
  for (const id of ['sword', 'qin', 'twin']) { const S = ITEMS.weapon[id], at = combo => pose({ state: 'attack', t: S.time, combo }, S, 0, 0)[0].roll ?? 0; assert.ok(Math.abs(at(0) + Math.PI / 2) < 1e-9); assert.ok(Math.abs(at(1) - Math.PI / 2) < 1e-9); assert.equal(at(S.combo.length - 1), 0); }
});
