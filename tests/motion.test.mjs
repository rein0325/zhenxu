import test from 'node:test';
import assert from 'node:assert/strict';
import { MotionLogic, LeanLogic } from '../src/logic/motion.js';

// 用假的動作產生感測器資料。x(t)：手機往右的位移（公尺）；roll：順時針傾斜（度）；z(t)：上下位移
function play({ x = () => 0, z = () => 0, roll = () => 0, T = 3, hz = 60, ios = false, noAcc = false, angle = 0, noise = 0 }) {
  const got = [], walks = [], m = new MotionLogic({ onDodge: d => got.push(d), onWalk: w => walks.push(w) }), dt = 1 / hz, e = 1e-3, acc = (f, t) => (f(t + e) - 2 * f(t) + f(t - e)) / e / e, s = ios ? -1 : 1; let k = 7; const n = () => { k = (k * 16807) % 2147483647; return (k / 2147483647 - 0.5) * 2 * noise; };
  for (let t = 0; t < T; t += dt) {
    const r = (roll(t) - angle) * Math.PI / 180, up = [-Math.sin(r), Math.cos(r), 0], right = [Math.cos(r), Math.sin(r), 0], ax = acc(x, t), az = acc(z, t); // 直拿；手機順時針轉 r，世界的上方在手機座標偏左
    const v = [0, 1, 2].map(i => right[i] * ax + up[i] * az + n()), g = v.map((q, i) => q + 9.81 * up[i]), o = q => ({ x: q[0] * s, y: q[1] * s, z: q[2] * s });
    const gamma = Math.abs(up[1]) > 0.999 ? 0 : undefined, beta = Math.asin(Math.max(-1, Math.min(1, up[1]))) / Math.PI * 180, G = gamma ?? (up[0] > 0 ? -90 : 90);
    m.feed({ a: noAcc ? null : o(v), g: o(g), beta, gamma: G, angle, dt });
  }
  return { got, walks, m };
}
const ease = p => p <= 0 ? 0 : p >= 1 ? 1 : p * p * p * (p * (6 * p - 15) + 10);
const lean = (d, t0 = 1, time = 0.4, hold = 0.5) => t => d * (ease((t - t0) / time) - ease((t - t0 - time - hold) / 0.6)); // 閃過去再擺回來

test('側身 30 公分：方向正確，擺回來不會算成反方向；iPhone、Android、沒有線性加速度都一樣', () => {
  for (const o of [{}, { ios: true }, { noAcc: true }, { ios: true, noAcc: true }, { angle: 90 }, { angle: 270 }, { angle: 90, ios: true }, { hz: 30 }, { noise: 0.4 }]) for (const [d, name] of [[0.3, 'right'], [-0.3, 'left']]) assert.deepEqual(play({ ...o, x: lean(d) }).got, [name], JSON.stringify(o));
});
test('側身時手機跟著歪，移動較小也算；兩個方向都對', () => { for (const [k, name] of [[1, 'right'], [-1, 'left']]) assert.deepEqual(play({ x: lean(0.12 * k), roll: lean(18 * k) }).got, [name]); });
test('不會誤判：拿著不動、手抖、慢慢移動、慢慢歪', () => {
  for (const o of [{}, { noise: 1 }, { x: t => 0.02 * ease(t) * Math.sin(t * 20) }, { x: lean(0.3, 0.5, 2.5) , T: 3 }, { roll: lean(25, 0.5, 3), T: 4 }]) assert.deepEqual(play({ T: 5, ...o }).got, []);
});
test('連續閃兩次都算', () => { const a = lean(0.3, 1), b = lean(-0.3, 3.6); assert.deepEqual(play({ T: 6, x: t => a(t) + b(t) }).got, ['right', 'left']); });
test('連續走動會提醒，停下就解除；側身閃避不算走路', () => {
  const step = t => t < 5 ? 0.025 * Math.sin(t * Math.PI * 2 * 1.9) : 0.025 * Math.sin(5 * Math.PI * 2 * 1.9); assert.deepEqual(play({ T: 8, z: step }).walks, [true, false]);
  const many = [1, 3.2, 5.4, 7.6].map((t, i) => lean(i % 2 ? 0.35 : -0.35, t)), dip = [1, 3.2, 5.4, 7.6].map(t => lean(-0.06, t)); assert.deepEqual(play({ T: 10, x: t => many.reduce((s, f) => s + f(t), 0), z: t => dip.reduce((s, f) => s + f(t), 0) }).walks, []);
});

// AR 模式：直接用位置。face 是玩家面向的角度，x(t) 是往自己右邊移的公尺數
function ar({ x = () => 0, face = 0, T = 4, hz = 60 }) {
  const got = [], walks = [], m = new LeanLogic({ onDodge: d => got.push(d), onWalk: w => walks.push(w) }), rx = Math.cos(face), rz = -Math.sin(face);
  for (let t = 0; t < T; t += 1 / hz) m.feed({ x: rx * x(t), z: rz * x(t), rx, rz, dt: 1 / hz });
  return { got, walks };
}
test('AR 側身：任何面向都分得出左右，擺回來不算反方向', () => {
  for (const face of [0, 1.6, 3.14, -2]) for (const hz of [30, 60]) for (const [d, name] of [[0.3, 'right'], [-0.3, 'left']]) assert.deepEqual(ar({ face, hz, x: lean(d) }).got, [name], `${face} ${hz} ${d}`);
});
test('AR 側身：站著晃、慢慢挪都不算；連續兩次都算', () => {
  for (const x of [t => 0.05 * Math.sin(t * 8), lean(0.3, 0.5, 3)]) assert.deepEqual(ar({ x, T: 6 }).got, []);
  const a = lean(0.3, 1), b = lean(-0.3, 3.6); assert.deepEqual(ar({ T: 6, x: t => a(t) + b(t) }).got, ['right', 'left']);
});
test('AR：走離起點會暫停，走回來解除', () => { assert.deepEqual(ar({ T: 20, x: t => t < 8 ? t * 0.25 : Math.max(0, 2 - (t - 8) * 0.25) }).walks, [true, false]); });
test('AR 側身：閃過去停多久再站回來，都只算一次', () => { for (const hold of [0.5, 1.5, 2.5, 5]) for (const d of [0.3, -0.3]) assert.equal(ar({ T: 10, x: lean(d, 1, 0.4, hold) }).got.length, 1, `${hold} ${d}`); });
