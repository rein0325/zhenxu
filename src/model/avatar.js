// 分身：玩家派出的守護者。銀藍髮、赤色長圍巾是固定的識別，其餘外觀由裝備組成。
// 全部用程式產生的原創造型，沒有外部素材。關節依角色 SOP：成對固定 [右, 左]，面向 +Z，靜止旋轉為 0。
// 尺寸以身高為 1 計算，最後整體放大成 height 公尺。每件裝備各自成一組零件，第一次穿上時才建立。
import * as THREE from 'three';
import { PI, INK, box, cyl, ball, cone, torus, blade, makeKit } from './toonKit.js';
import { SLOTS, cleanLoadout } from '../logic/gear.js';

const COLOR = {
  skin: 0xf4cfb6, hair: 0xb4c8e6, hairDark: 0x7d95c0, suit: 0x2c3550, white: 0xf3f0e8, teal: 0x2a9fbd, red: 0xd63d2e, gold: 0xe3b04a,
  steel: 0x9aa8b8, iron: 0x56616f, violet: 0x453a66, leather: 0x6d4a35, straw: 0xdcbb74, jadeite: 0x7cc9a0, eye: 0xffffff, shade: 0xc07a62, clay: 0xb99a80, clayDark: 0x6e4c3b, bronze: 0x5f8f78, robe: 0x2a2836, silver: 0xc3d2de,
};
const FLAT = { ink: INK, iris: 0x35c4ec, irisDark: 0x12628f, lash: 0x1a1c2c, shine: 0xffffff, glow: 0x9af2ff, ember: 0xff8a3c, jade: 0x4dffc0 };

export function makeAvatar(scene, height = 1.7) {
  const root = new THREE.Group(), rig = new THREE.Group(); rig.scale.setScalar(height); root.add(rig);
  const { M, outline, joint, add, flush } = makeKit({ toon: COLOR, flat: FLAT, double: ['white', 'teal', 'red', 'violet', 'robe', 'silver', 'glow', 'ember', 'jade'], bare: ['eye', 'shade', 'lash', 'irisDark', 'iris', 'shine', 'glow', 'ember', 'jade'] });
  const j = {};
  j.body = joint(rig, 0, 0.5, 0); j.chest = joint(j.body, 0, 0.1, 0); j.head = joint(j.chest, 0, 0.225, 0);
  for (const n of ['arm', 'elbow', 'hand', 'weapon', 'leg', 'knee', 'foot']) j[n] = [];
  for (const s of [-1, 1]) {
    const a = joint(j.chest, s * 0.118, 0.175, 0), el = joint(a, 0, -0.165, 0), hd = joint(el, 0, -0.155, 0), w = joint(hd, 0, -0.03, 0);
    const l = joint(j.body, s * 0.05, -0.02, 0), k = joint(l, 0, -0.23, 0), f = joint(k, 0, -0.21, 0);
    j.arm.push(a); j.elbow.push(el); j.hand.push(hd); j.weapon.push(w); j.leg.push(l); j.knee.push(k); j.foot.push(f);
  }
  // 下襬左右各半片，各自跟著同側的腿擺動，跑步時才不會穿模
  const hem = [joint(j.body, 0, 0.03, 0), joint(j.body, 0, 0.03, 0)];

  // ---- 身體：深色貼身衣 ----
  add(j.body, 'suit', cyl(0.07, 0.082, 0.11, 14), [0, 0.02, 0], [0, 0, 0], [1.08, 1, 0.8]);
  add(j.chest, 'suit', cyl(0.1, 0.068, 0.19, 14), [0, 0.095, 0], [0, 0, 0], [1.06, 1, 0.68]);
  add(j.chest, 'suit', ball(0.1), [0, 0.182, 0], [0, 0, 0], [1.06, 0.3, 0.68]);
  add(j.chest, 'skin', cyl(0.023, 0.028, 0.06, 10), [0, 0.215, 0]);
  [-1, 1].forEach((s, i) => {
    add(j.arm[i], 'suit', ball(0.036, 12, 8)); add(j.arm[i], 'suit', cyl(0.034, 0.028, 0.165, 10), [0, -0.082, 0]);
    add(j.elbow[i], 'suit', ball(0.028, 10, 6)); add(j.elbow[i], 'suit', cyl(0.028, 0.021, 0.14, 10), [0, -0.07, 0]);
    add(j.hand[i], 'skin', box(0.03, 0.04, 0.038), [0, -0.018, 0]);
    for (let n = 0; n < 4; n++) add(j.hand[i], 'skin', cyl(0.006, 0.0055, 0.028, 6), [-s * 0.009, -0.038, -0.0145 + n * 0.0097], [0, 0, s * 0.8]);
    add(j.hand[i], 'skin', cyl(0.006, 0.005, 0.026, 6), [-s * 0.012, -0.018, 0.021], [0.5, 0, 0]);
    add(j.leg[i], 'suit', cyl(0.049, 0.037, 0.23, 12), [0, -0.115, 0]);
    add(j.knee[i], 'suit', ball(0.037, 12, 8)); add(j.knee[i], 'suit', cyl(0.036, 0.025, 0.21, 12), [0, -0.105, 0]);
  });

  // ---- 臉：大眼、小鼻小嘴 ----
  const H = j.head;
  add(H, 'skin', ball(0.068, 24, 18), [0, 0.09, 0], [0, 0, 0], [0.95, 1, 0.96]);
  add(H, 'skin', ball(0.05, 20, 16), [0, 0.053, 0.012], [0, 0, 0], [0.98, 0.98, 0.92]);
  add(H, 'skin', ball(0.021, 14, 10), [0, 0.021, 0.03], [0, 0, 0], [1.1, 0.8, 1]); // 下巴
  add(H, 'shade', ball(0.0032, 8, 6), [0, 0.05, 0.0605], [0, 0, 0], [0.7, 1, 0.7]);
  for (const s of [-1, 1]) {
    const at = (x, y, z) => [s * x, y, z], turn = [-0.06, s * 0.44, 0];
    add(H, 'skin', ball(0.013, 8, 6), at(0.064, 0.07, -0.004), [0, 0, 0], [0.45, 1.3, 0.9]);
    add(H, 'eye', ball(0.0165, 16, 12), at(0.0268, 0.0705, 0.0538), turn, [1.08, 1.02, 0.42]);
    add(H, 'irisDark', ball(0.0128, 16, 12), at(0.0268, 0.071, 0.057), turn, [0.9, 1.26, 0.38]);
    add(H, 'iris', ball(0.0108, 16, 12), at(0.027, 0.0675, 0.0588), turn, [0.86, 1.08, 0.36]);
    add(H, 'ink', ball(0.0058, 10, 8), at(0.0272, 0.071, 0.0618), turn, [0.8, 1.35, 0.3]);
    add(H, 'shine', ball(0.0038, 8, 6), [s * 0.0272 - 0.0038, 0.0785, 0.0632], turn, [1, 1.15, 0.4]);
    add(H, 'shine', ball(0.0019, 6, 5), [s * 0.0272 + 0.0036, 0.0635, 0.0632], turn, [1, 1, 0.4]);
    // 上眼瞼：弧形粗線，壓住虹膜上緣，眼神才會定
    add(H, 'lash', torus(0.0182, 0.0024, 12, PI * 0.78), at(0.0272, 0.0695, 0.0585), [-0.06, s * 0.44, PI * 0.11 - s * 0.1], [1.02, 0.92, 1.3]);
    add(H, 'lash', cone(0.0028, 0.012, 4), at(0.0455, 0.0805, 0.0475), [0, 0, s * -1.2]);
    add(H, 'hairDark', torus(0.026, 0.0017, 8, PI * 0.36), at(0.0275, 0.0775, 0.0575), [-0.1, s * 0.42, PI * 0.32 - s * 0.16], [1, 1, 1]);
  }
  add(H, 'shade', torus(0.0095, 0.0011, 8, PI * 0.5), [0, 0.0435, 0.0575], [0.1, 0, PI * 1.25], [1, 0.75, 1]);

  // ---- 頭髮：髮束從根部長出、中段鼓起、末端收尖。頭頂翹髮戴盔帽時收起 ----
  const top = joint(H), lockGeo = (w, l) => new THREE.LatheGeometry([[0.0001, 0], [w * 0.7, 0.08], [w, 0.3], [w * 0.75, 0.62], [w * 0.35, 0.86], [0.0001, 1]].map(([r, y]) => new THREE.Vector2(r, y * l)), 7);
  const lock = (p, x, y, z, w, l, rx, rz, m = 'hair') => add(p, m, lockGeo(w, l), [x, y, z], [PI + rx, 0, rz], [1, 1, 0.45]); // 根部在 (x,y,z)，往下垂
  add(H, 'hair', ball(0.075, 22, 16), [0, 0.096, -0.012], [0, 0, 0], [0.97, 1.02, 0.98]);
  for (const [x, l, rz] of [[-0.052, 0.088, -0.12], [-0.034, 0.07, -0.02], [-0.014, 0.078, 0.14], [0.008, 0.058, 0.22], [0.03, 0.076, 0.1], [0.052, 0.09, 0.14]]) lock(H, x, 0.156 - Math.abs(x) * 0.35, 0.05 - Math.abs(x) * 0.42, 0.0175, l, -0.26, rz);
  for (const s of [-1, 1]) { lock(H, s * 0.063, 0.125, 0.022, 0.0165, 0.135, -0.06, s * 0.03); lock(H, s * 0.062, 0.11, -0.022, 0.022, 0.125, 0.08, s * 0.12, 'hairDark'); }
  for (const x of [-0.042, -0.015, 0.015, 0.042]) lock(H, x, 0.09, -0.058, 0.024, 0.1, 0.12, x * 3, 'hairDark');
  for (const [x, y, z, l, rx, rz] of [[-0.012, 0.155, 0.012, 0.055, -0.5, 0.45], [0.014, 0.15, 0, 0.066, -0.75, -0.5], [-0.034, 0.145, -0.012, 0.06, -0.8, 0.85], [0.04, 0.138, -0.022, 0.058, -1.0, -0.95], [0.002, 0.15, -0.035, 0.07, -1.25, 0.05]]) add(top, 'hair', lockGeo(0.021, l), [x, y, z], [rx, 0, rz], [1, 1, 0.55]);
  // 馬尾與圍巾：三節一串，動起來時依序延遲擺動
  const chain = (parent, x, y, z, len, n, part) => { const c = []; let p = joint(parent, x, y, z); for (let i = 0; i < n; i++) { part(p, i); c.push(p); p = joint(p, 0, -len, 0); } return c; };
  add(H, 'red', torus(0.013, 0.006, 12), [0, 0.118, -0.083], [0.4, 0, 0]);
  const tail = chain(H, 0, 0.118, -0.088, 0.095, 3, (p, i) => add(p, i === 2 ? 'hairDark' : 'hair', cyl([0.013, 0.026, 0.02][i], [0.026, 0.02, 0.001][i], 0.1, 8), [0, -0.048, 0], [0, 0, 0], [1, 1, 0.7]));
  add(j.chest, 'red', torus(0.043, 0.0175, 18), [0, 0.207, 0.002], [PI / 2 + 0.12, 0, 0], [1.12, 1, 1]);
  add(j.chest, 'red', torus(0.047, 0.014, 18), [0, 0.19, 0.006], [PI / 2 - 0.1, 0, 0], [1.15, 1, 1]);
  const scarf = [-1, 1].map(s => chain(j.chest, s * 0.026, 0.198, -0.052, s < 0 ? 0.13 : 0.1, 3, (p, i) => { add(p, 'red', box(0.042 + i * 0.004, s < 0 ? 0.134 : 0.104, 0.007), [0, s < 0 ? -0.065 : -0.05, 0]); if (i === 2) add(p, 'gold', box(0.052, 0.01, 0.009), [0, s < 0 ? -0.122 : -0.092, 0]); }));

  // ---- 裝備：每件一個函式。at(關節) 取得這件裝備專用的群組，換裝時整組顯示或隱藏 ----
  const sides = fn => [-1, 1].forEach((s, i) => fn(s, i));
  const halfHem = (at, m, trim, r0, r1, h, gap) => sides((s, i) => { // 前方留開口、後方開衩
    const from = s > 0 ? gap : PI + 0.05, len = PI - gap - 0.05, p = at(hem[i]);
    add(p, m, cyl(r0, r1, h, 12, true, from, len), [0, -h / 2, 0], [0, 0, 0], [1.08, 1, 0.86]);
    add(p, trim, cyl(r1 - 0.001, r1 + 0.004, 0.02, 12, true, from, len), [0, -h + 0.006, 0], [0, 0, 0], [1.08, 1, 0.87]);
  });
  const grip = (at, i) => { const g = at(j.weapon[i]); g.rotation.x = PI / 2; return g; }; // 靜止時刃朝前
  const BUILD = {
    weapon: {
      qin(at) { // 秦銅長劍：細長青銅刃、玉光劍脊
        const g = grip(at, 0); add(g, 'robe', cyl(0.0088, 0.0088, 0.11, 8), [0, -0.012, 0]); add(g, 'gold', cyl(0.018, 0.013, 0.014, 10), [0, -0.07, 0]);
        add(g, 'gold', box(0.078, 0.022, 0.026), [0, 0.05, 0]); add(g, 'jade', ball(0.008, 8, 6), [0, 0.05, 0.013]); add(g, 'bronze', blade(0.028, 0.6, 0.14), [0, 0.056, 0]); add(g, 'jade', box(0.0055, 0.42, 0.0185), [0, 0.27, 0]);
      },
      sword(at) {
        const g = grip(at, 0);
        add(g, 'suit', cyl(0.008, 0.008, 0.1, 8), [0, -0.012, 0]); add(g, 'gold', ball(0.013, 8, 6), [0, -0.068, 0]);
        add(g, 'gold', box(0.03, 0.02, 0.024), [0, 0.046, 0]); for (const s of [-1, 1]) add(g, 'gold', cone(0.012, 0.06, 5), [s * 0.038, 0.054, 0], [0, 0, -s * 1.15], [1, 1, 0.7]);
        add(g, 'steel', blade(0.026, 0.5, 0.11), [0, 0.054, 0]); add(g, 'glow', box(0.005, 0.32, 0.0175), [0, 0.23, 0]);
      },
      twin(at) {
        sides((s, i) => {
          const g = grip(at, i);
          add(g, 'leather', cyl(0.0078, 0.0078, 0.085, 8), [0, -0.005, 0]); add(g, 'gold', torus(0.016, 0.0045, 14), [0, -0.062, 0]);
          add(g, 'gold', cyl(0.024, 0.024, 0.01, 10), [0, 0.042, 0], [0, 0, 0], [1, 1, 0.8]);
          // 三段漸彎，拼成新月形短刃
          let y = 0.044, z = 0; for (let n = 0; n < 4; n++) { const a = 0.12 + n * 0.2, l = 0.085; add(g, 'steel', cyl([0.017, 0.0155, 0.012, 0.0005][n], [0.0165, 0.017, 0.0155, 0.012][n], l * 1.04, 4), [0, y + Math.cos(a) * l / 2, z - Math.sin(a) * l / 2], [-a, 0, 0], [0.32, 1, 1]); y += Math.cos(a) * l; z -= Math.sin(a) * l; }
          add(g, 'glow', box(0.012, 0.07, 0.004), [0, 0.09, -0.002], [-0.15, 0, 0]);
        });
      },
      spear(at) {
        const g = grip(at, 0);
        add(g, 'leather', cyl(0.0078, 0.0078, 0.92, 8), [0, 0.12, 0]); add(g, 'gold', cone(0.012, 0.05, 6), [0, -0.36, 0], [PI, 0, 0]);
        for (const y of [0.1, -0.12, 0.5]) add(g, 'gold', cyl(0.0105, 0.0105, 0.016, 8), [0, y, 0]);
        add(g, 'gold', cyl(0.017, 0.011, 0.035, 8), [0, 0.585, 0]); add(g, 'steel', blade(0.03, 0.2, 0.13), [0, 0.6, 0]); add(g, 'glow', box(0.005, 0.1, 0.02), [0, 0.67, 0]);
        for (let n = 0; n < 7; n++) { const a = n / 7 * PI * 2; add(g, 'red', cone(0.011, 0.085, 5), [Math.cos(a) * 0.017, 0.535, Math.sin(a) * 0.017], [PI + Math.sin(a) * 0.25, 0, Math.cos(a) * 0.25]); }
      },
    },
    head: {
      crown(at) { // 十二旒冠：較輕巧的冕冠，前後垂珠
        const g = at(H); add(g, 'robe', cyl(0.07, 0.0775, 0.05, 18), [0, 0.158, -0.012]); add(g, 'gold', torus(0.0775, 0.006, 28), [0, 0.136, -0.012], [PI / 2, 0, 0], [0.98, 1, 1]);
        add(g, 'robe', box(0.135, 0.011, 0.235), [0, 0.19, -0.008], [0.07, 0, 0]); for (const s of [-1, 1]) { add(g, 'gold', box(0.007, 0.017, 0.238), [s * 0.068, 0.19, -0.008], [0.07, 0, 0]); add(g, 'gold', box(0.143, 0.017, 0.007), [0, 0.19 - s * 0.0082, -0.008 + s * 0.118], [0.07, 0, 0]); add(g, 'red', box(0.004, 0.1, 0.004), [s * 0.07, 0.09, 0.012], [0, 0, s * 0.05]); }
        add(g, 'jade', ball(0.009, 8, 6), [0, 0.142, 0.068], [0, 0, 0], [1, 1.3, 0.6]);
        for (const s of [-1, 1]) for (let i = 0; i < 6; i++) for (let n = 0; n < (s > 0 ? 3 : 6); n++) add(g, n % 3 === 2 ? 'red' : 'eye', ball(0.0045, 6, 4), [(i - 2.5) * 0.022, 0.172 - s * 0.008 - n * 0.0125, -0.008 + s * 0.112]);
      },
      circlet(at) {
        const g = at(H); add(g, 'gold', torus(0.0755, 0.0042, 32), [0, 0.112, -0.008], [PI / 2 - 0.08, 0, 0], [0.97, 1, 1]);
        add(g, 'glow', new THREE.OctahedronGeometry(0.011), [0, 0.117, 0.073], [0, 0, 0], [0.8, 1.35, 0.6]);
        for (const s of [-1, 1]) { add(g, 'gold', cone(0.006, 0.034, 4), [s * 0.02, 0.124, 0.068], [0, 0, -s * 1.0]); add(g, 'gold', cone(0.009, 0.06, 4), [s * 0.071, 0.14, -0.012], [-0.35, 0, -s * 0.35], [0.5, 1, 1]); add(g, 'teal', box(0.012, 0.11, 0.003), [s * 0.074, 0.06, -0.034], [0.15, 0, s * 0.08]); }
      },
      helm(at) {
        const g = at(H); add(g, 'iron', new THREE.SphereGeometry(0.087, 20, 8, 0, PI * 2, 0, PI * 0.47), [0, 0.103, -0.01], [-0.1, 0, 0], [0.96, 0.98, 1]);
        add(g, 'gold', torus(0.0855, 0.006, 32), [0, 0.112, -0.01], [PI / 2 - 0.1, 0, 0], [0.96, 1, 1]);
        add(g, 'gold', cone(0.016, 0.07, 4), [0, 0.142, 0.073], [-0.35, 0, 0], [1, 1, 0.5]); add(g, 'glow', ball(0.0065, 8, 6), [0, 0.122, 0.083]);
        for (const s of [-1, 1]) { add(g, 'gold', cone(0.011, 0.085, 5), [s * 0.036, 0.155, 0.055], [-0.1, 0, -s * 0.75], [1, 1, 0.5]); add(g, 'iron', box(0.012, 0.075, 0.045), [s * 0.077, 0.066, 0.005], [0, 0, s * -0.08]); add(g, 'gold', ball(0.009, 8, 6), [s * 0.085, 0.09, 0.006]); }
        add(g, 'iron', cyl(0.084, 0.1, 0.055, 16, true, PI * 0.62, PI * 0.76), [0, 0.07, -0.01]);
        for (let n = 0; n < 5; n++) add(g, 'red', cone(0.024, 0.1 - n * 0.008, 5), [0, 0.2 - n * n * 0.0045, 0.012 - n * 0.022], [-0.35 - n * 0.4, 0, 0], [0.6, 1, 1]);
      },
      hat(at) {
        const g = at(H); add(g, 'straw', cone(0.165, 0.09, 20), [0, 0.176, -0.01], [-0.06, 0, 0]); add(g, 'leather', torus(0.163, 0.0045, 32), [0, 0.132, -0.0075], [PI / 2 - 0.06, 0, 0]);
        add(g, 'red', cyl(0.058, 0.078, 0.018, 18, true), [0, 0.186, -0.011], [-0.06, 0, 0]);
        for (const [z, l, m] of [[0, 0.15, 'white'], [-0.018, 0.12, 'teal']]) add(g, m, cone(0.015, l, 5), [0.08, 0.215, -0.035 + z], [-0.75, 0, -0.5], [1, 1, 0.25]);
        for (const s of [-1, 1]) add(g, 'red', box(0.004, 0.11, 0.004), [s * 0.066, 0.08, 0.03], [0.1, 0, s * 0.12]);
      },
    },
    body: {
      clay(at) { // 兵馬俑札甲：陶色甲片、青銅釘、玉光裂痕
        const c = at(j.chest), b = at(j.body);
        add(c, 'robe', cyl(0.112, 0.08, 0.185, 16), [0, 0.093, 0], [0, 0, 0], [1.05, 1, 0.74]); add(c, 'robe', ball(0.112), [0, 0.182, 0], [0, 0, 0], [1.05, 0.3, 0.74]);
        for (let r = 0; r < 4; r++) for (let n = -3; n <= 3; n++) { if (!r && Math.abs(n) < 1) continue; const a = n * 0.36, R = 0.109 - r * 0.007; add(c, (r + n) % 2 ? 'clay' : 'clayDark', box(0.036, 0.044, 0.01), [Math.sin(a) * R * 1.07, 0.152 - r * 0.037, Math.cos(a) * R * 0.79], [0.14, a, 0]); add(c, 'bronze', ball(0.0045, 6, 4), [Math.sin(a) * (R + 0.007) * 1.07, 0.162 - r * 0.037, Math.cos(a) * (R + 0.009) * 0.79]); }
        add(c, 'jade', new THREE.OctahedronGeometry(0.014), [0, 0.15, 0.086], [0, 0, 0], [0.9, 1.4, 0.6]);
        add(b, 'red', cyl(0.087, 0.09, 0.045, 16), [0, 0.07, 0], [0, 0, 0], [1.07, 1, 0.82]); add(b, 'bronze', cyl(0.024, 0.024, 0.014, 8), [0, 0.07, 0.076], [PI / 2, 0, 0]); add(b, 'jade', ball(0.009, 8, 6), [0, 0.07, 0.084]);
        halfHem(at, 'robe', 'bronze', 0.088, 0.14, 0.22, 0.4);
        sides((s, i) => { const a = at(j.arm[i]), e = at(j.elbow[i]);
          for (let n = 0; n < 3; n++) add(a, n % 2 ? 'clayDark' : 'clay', new THREE.SphereGeometry(0.06 - n * 0.004, 14, 6, 0, PI * 2, 0, PI / 2), [s * (0.006 + n * 0.008), 0.002 - n * 0.029, 0], [0, 0, -s * 0.3], [1, 0.78, 1.05]);
          add(a, 'robe', cyl(0.038, 0.034, 0.14, 12), [0, -0.09, 0]); add(e, 'clay', cyl(0.035, 0.028, 0.11, 10), [0, -0.085, 0]); add(e, 'bronze', torus(0.0345, 0.0045, 16), [0, -0.033, 0], [PI / 2, 0, 0]);
          for (const [x, y, r] of [[0.004, -0.06, 0.4], [-0.002, -0.08, -0.5], [0.005, -0.1, 0.4]]) add(e, 'jade', box(0.0045, 0.025, 0.005), [x, y, 0.0325], [0.06, 0, r]); });
      },
      robe(at) {
        const c = at(j.chest), b = at(j.body);
        add(c, 'white', cyl(0.11, 0.08, 0.19, 16), [0, 0.092, 0], [0, 0, 0], [1.05, 1, 0.74]); add(c, 'white', ball(0.11), [0, 0.182, 0], [0, 0, 0], [1.05, 0.3, 0.74]);
        for (const s of [-1, 1]) add(c, 'teal', box(0.022, 0.155, 0.01), [s * 0.022, 0.115, 0.0745], [-0.13, 0, s * -0.35]);
        add(b, 'teal', cyl(0.085, 0.089, 0.055, 16), [0, 0.07, 0], [0, 0, 0], [1.07, 1, 0.8]); add(b, 'gold', torus(0.0875, 0.004, 28), [0, 0.07, 0], [PI / 2, 0, 0], [1.08, 0.82, 1]);
        add(b, 'gold', cyl(0.018, 0.018, 0.012, 6), [0, 0.07, 0.073], [PI / 2, 0, 0]);
        halfHem(at, 'white', 'teal', 0.087, 0.16, 0.3, 0.42);
        sides((s, i) => { const a = at(j.arm[i]), e = at(j.elbow[i]); add(a, 'white', ball(0.046, 14, 8), [0, -0.002, 0]); add(a, 'white', cyl(0.044, 0.04, 0.16, 12), [0, -0.082, 0]); add(e, 'white', cyl(0.036, 0.058, 0.115, 12, true), [0, -0.05, 0], [0, 0, 0], [0.9, 1, 1.05]); add(e, 'teal', cyl(0.0575, 0.0605, 0.014, 12, true), [0, -0.103, 0], [0, 0, 0], [0.9, 1, 1.05]); });
      },
      plate(at) {
        const c = at(j.chest), b = at(j.body);
        add(c, 'iron', cyl(0.119, 0.088, 0.18, 16), [0, 0.095, 0], [0, 0, 0], [1.05, 1, 0.78]); add(c, 'iron', ball(0.119), [0, 0.18, 0], [0, 0, 0], [1.05, 0.28, 0.78]);
        for (const s of [-1, 1]) { add(c, 'steel', cyl(0.043, 0.048, 0.018, 6), [s * 0.047, 0.135, 0.083], [PI / 2 - 0.15, 0, s * 0.2]); add(c, 'gold', ball(0.013, 8, 6), [s * 0.047, 0.137, 0.094]); add(c, 'red', box(0.024, 0.09, 0.012), [s * 0.07, 0.2, 0.01], [0.9, 0, s * 0.2]); }
        for (let r = 0; r < 2; r++) for (let n = -2; n <= 2; n++) { const a = n * 0.42, R = 0.1 - r * 0.005; add(c, 'steel', box(0.034, 0.038, 0.01), [Math.sin(a) * R * 1.05, 0.062 - r * 0.033, Math.cos(a) * R * 0.8], [0.14, a, 0]); }
        add(b, 'red', cyl(0.09, 0.093, 0.04, 16), [0, 0.072, 0], [0, 0, 0], [1.07, 1, 0.82]); add(b, 'gold', cyl(0.027, 0.027, 0.016, 8), [0, 0.07, 0.077], [PI / 2, 0, 0]); add(b, 'ink', ball(0.01, 8, 6), [0, 0.07, 0.083]);
        add(b, 'iron', box(0.07, 0.13, 0.012), [0, -0.015, 0.084], [-0.12, 0, 0]); add(b, 'gold', box(0.078, 0.012, 0.016), [0, -0.077, 0.0915], [-0.12, 0, 0]);
        sides((s, i) => {
          const p = at(hem[i]), a = at(j.arm[i]), e = at(j.elbow[i]);
          for (const n of [0.75, 1.55, 2.4]) for (let r = 0; r < 3; r++) { const R = 0.098 + r * 0.017; add(p, r % 2 ? 'steel' : 'iron', box(0.072, 0.062, 0.012), [s * Math.sin(n) * R * 1.08, -0.02 - r * 0.052, Math.cos(n) * R * 0.86], [Math.cos(n) * -0.3, s * n, s * Math.sin(n) * 0.3]); }
          for (let n = 0; n < 3; n++) add(a, n ? 'iron' : 'steel', new THREE.SphereGeometry(0.066 - n * 0.005, 14, 6, 0, PI * 2, 0, PI / 2), [s * (0.008 + n * 0.008), 0.004 - n * 0.03, 0], [0, 0, -s * 0.3], [1, 0.78, 1.05]);
          add(a, 'gold', ball(0.012, 8, 6), [s * 0.026, 0.048, 0]); add(a, 'red', cyl(0.038, 0.034, 0.13, 12), [0, -0.09, 0]);
          add(e, 'steel', cyl(0.036, 0.029, 0.11, 10), [0, -0.085, 0]); add(e, 'gold', torus(0.0355, 0.004, 16), [0, -0.033, 0], [PI / 2, 0, 0]);
        });
      },
      night(at) {
        const c = at(j.chest), b = at(j.body);
        add(c, 'violet', cyl(0.108, 0.076, 0.185, 16), [0, 0.093, 0], [0, 0, 0], [1.05, 1, 0.72]); add(c, 'violet', ball(0.108), [0, 0.182, 0], [0, 0, 0], [1.05, 0.3, 0.72]);
        add(c, 'leather', box(0.022, 0.225, 0.01), [0, 0.11, 0.0725], [-0.13, 0, 0.72]); add(c, 'gold', box(0.03, 0.022, 0.012), [0.002, 0.11, 0.077], [-0.13, 0, 0.72]);
        for (const s of [-1, 1]) add(c, 'gold', box(0.005, 0.12, 0.008), [s * 0.063, 0.115, 0.062], [-0.12, s * 0.55, s * -0.12]);
        add(b, 'red', cyl(0.082, 0.087, 0.05, 16), [0, 0.068, 0], [0, 0, 0], [1.07, 1, 0.8]); add(b, 'leather', box(0.04, 0.045, 0.024), [-0.062, 0.03, 0.058], [0, -0.7, 0]); add(b, 'gold', box(0.012, 0.012, 0.028), [-0.062, 0.032, 0.0585], [0, -0.7, 0]);
        halfHem(at, 'violet', 'gold', 0.085, 0.115, 0.12, 0.35);
        sides((s, i) => { const a = at(j.arm[i]), e = at(j.elbow[i]); add(a, 'violet', ball(0.046, 14, 8), [0, 0, 0], [0, 0, 0], [1, 0.85, 1]); if (s > 0) for (let n = 0; n < 2; n++) add(a, 'leather', new THREE.SphereGeometry(0.056 - n * 0.004, 12, 6, 0, PI * 2, 0, PI / 2), [0.006 + n * 0.008, -n * 0.026, 0], [0, 0, -0.3], [1, 0.75, 1]); for (let n = 0; n < 4; n++) add(e, n % 2 ? 'red' : 'leather', cyl(0.031 - n * 0.0015, 0.03 - n * 0.0015, 0.027, 10), [0, -0.05 - n * 0.026, 0], [0, 0, (n % 2 ? 1 : -1) * 0.12]); });
      },
    },
    feet: {
      mercury: at => sides((s, i) => { const k = at(j.knee[i]), f = at(j.foot[i]);
        add(k, 'robe', cyl(0.041, 0.033, 0.12, 12), [0, -0.148, 0]); add(k, 'silver', torus(0.042, 0.007, 18), [0, -0.09, 0], [PI / 2, 0, 0]); add(k, 'silver', torus(0.038, 0.005, 18), [0, -0.13, 0], [PI / 2 + 0.3, 0, 0]);
        add(f, 'robe', box(0.055, 0.03, 0.11), [0, -0.018, 0.022]); add(f, 'silver', box(0.061, 0.012, 0.125), [0, -0.034, 0.024]); for (const [x, y, z, r] of [[0.036, 0.012, 0, 0.011], [0.042, 0.034, -0.02, 0.007], [0.033, -0.012, -0.03, 0.008]]) add(f, 'silver', ball(r, 10, 8), [s * x, y, z]); }),
      cloud: at => sides((s, i) => { const k = at(j.knee[i]), f = at(j.foot[i]);
        add(k, 'white', cyl(0.042, 0.034, 0.125, 12), [0, -0.145, 0]); add(k, 'teal', torus(0.042, 0.0055, 18), [0, -0.085, 0], [PI / 2, 0, 0]);
        add(f, 'white', box(0.056, 0.032, 0.115), [0, -0.018, 0.024]); add(f, 'teal', box(0.06, 0.01, 0.122), [0, -0.035, 0.024]); add(f, 'teal', torus(0.016, 0.0075, 12, PI * 1.5), [0, -0.006, 0.084], [0, PI / 2, 0]); }),
      iron: at => sides((s, i) => { const k = at(j.knee[i]), f = at(j.foot[i]);
        add(k, 'iron', cyl(0.047, 0.037, 0.17, 10), [0, -0.12, 0]); add(k, 'steel', box(0.04, 0.14, 0.014), [0, -0.11, 0.04], [0.06, 0, 0]); add(k, 'gold', cone(0.034, 0.055, 5), [0, -0.012, 0.036], [0.15, 0, 0], [1, 1, 0.6]);
        add(f, 'iron', box(0.066, 0.036, 0.1), [0, -0.018, 0.012]); for (let n = 0; n < 2; n++) add(f, 'steel', box(0.064 - n * 0.008, 0.028 - n * 0.006, 0.032), [0, -0.022 - n * 0.003, 0.07 + n * 0.026]); add(f, 'ink', box(0.068, 0.008, 0.14), [0, -0.036, 0.03]); }),
      swallow: at => sides((s, i) => { const k = at(j.knee[i]), f = at(j.foot[i]);
        add(k, 'red', cyl(0.0405, 0.031, 0.15, 12), [0, -0.135, 0]); add(k, 'gold', torus(0.04, 0.0045, 18), [0, -0.064, 0], [PI / 2, 0, 0]);
        for (let n = 0; n < 3; n++) add(k, 'white', cone(0.013, 0.085 - n * 0.016, 4), [s * (0.042 + n * 0.004), -0.135 - n * 0.018, -0.03 - n * 0.004], [-0.75 - n * 0.35, 0, -s * 0.3], [0.35, 1, 1]);
        add(f, 'red', box(0.05, 0.032, 0.09), [0, -0.018, 0.012]); add(f, 'red', cone(0.027, 0.06, 6), [0, -0.022, 0.082], [PI / 2, 0, 0], [0.95, 1, 0.6]); add(f, 'ink', box(0.052, 0.007, 0.11), [0, -0.036, 0.018]); }),
    },
    charm: { // 掛在左腰，跟著左側下襬擺動
      seal(at) { const g = at(hem[1]); add(g, 'gold', box(0.004, 0.06, 0.004), [0.085, -0.025, 0.084]); add(g, 'jadeite', box(0.04, 0.026, 0.04), [0.086, -0.082, 0.092], [0, 0.5, 0]); add(g, 'gold', box(0.043, 0.008, 0.043), [0.086, -0.098, 0.092], [0, 0.5, 0]); add(g, 'jadeite', ball(0.013, 10, 8), [0.086, -0.064, 0.092]); add(g, 'red', cone(0.008, 0.06, 6), [0.086, -0.135, 0.092]); },
      jade(at) { const g = at(hem[1]); add(g, 'red', box(0.004, 0.07, 0.004), [0.085, -0.03, 0.082]); add(g, 'jadeite', torus(0.019, 0.0085, 18), [0.085, -0.085, 0.09], [0, 0.5, 0]); for (let n = -1; n <= 1; n++) add(g, 'red', cone(0.006, 0.07, 5), [0.085 + n * 0.006, -0.145, 0.095], [0, 0, 0]); },
      flame(at) { const g = at(hem[1]); add(g, 'gold', box(0.052, 0.012, 0.01), [0.085, -0.028, 0.09], [0, 0.5, 0]); add(g, 'red', box(0.046, 0.115, 0.005), [0.088, -0.09, 0.098], [-0.1, 0.5, 0]); add(g, 'ember', cone(0.013, 0.05, 5), [0.09, -0.078, 0.103], [0, 0.5, 0], [1, 1, 0.25]); add(g, 'ember', box(0.03, 0.005, 0.004), [0.092, -0.12, 0.105], [-0.1, 0.5, 0]); },
      bell(at) { const g = at(hem[1]); add(g, 'teal', box(0.004, 0.06, 0.004), [0.085, -0.025, 0.084]); for (const [x, y] of [[0, 0], [0.03, 0.026]]) { add(g, 'gold', cyl(0.008, 0.021, 0.034, 10), [0.085 + x, -0.07 + y, 0.09 - x * 0.7]); add(g, 'gold', ball(0.006, 8, 6), [0.085 + x, -0.092 + y, 0.09 - x * 0.7]); add(g, 'teal', box(0.012, 0.05, 0.003), [0.085 + x, -0.122 + y, 0.09 - x * 0.7]); } },
    },
  };
  const HIDE_TOP = ['helm', 'hat', 'crown'], built = new Map();
  let triangles = flush(), loadout = null;
  function equip(next) {
    loadout = cleanLoadout(next);
    for (const slot of Object.keys(SLOTS)) {
      const key = `${slot}:${loadout[slot]}`;
      if (!built.has(key)) { const parts = []; BUILD[slot][loadout[slot]](p => { const g = joint(p); parts.push(g); return g; }); triangles += flush(); built.set(key, parts); }
    }
    for (const [key, parts] of built) { const [slot, id] = key.split(':'); for (const g of parts) g.visible = loadout[slot] === id; }
    top.visible = !HIDE_TOP.includes(loadout.head);
  }
  equip();

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(height * 0.2, 32), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.45, depthWrite: false }));
  shadow.rotation.x = -PI / 2; scene.add(shadow, root); root.visible = shadow.visible = false;
  const all = [...Object.values(M), outline];
  return {
    root, j, shadow, equip, get loadout() { return loadout; }, get triangles() { return triangles; },
    setOpacity(o) { for (const m of all) { m.opacity = o; m.depthWrite = o > 0.9; } },
    // 不屬於骨架的飄動：wind 0～1 是移動的快慢，越快飄得越高；grounded：腳要不要貼地
    animate(dt, t, wind = 0, grounded = true) {
      const k = 1 - Math.exp(-9 * dt), ease = (o, x, z = 0) => { o.rotation.x += (x - o.rotation.x) * k; o.rotation.z += (z - o.rotation.z) * k; };
      // 腿張開或彎曲時身體要跟著降低，較低的那隻腳才會踩在地上
      const reach = i => 0.23 * Math.cos(j.leg[i].rotation.x) + 0.21 * Math.cos(j.leg[i].rotation.x + j.knee[i].rotation.x), drop = grounded ? 0.44 - Math.max(reach(0), reach(1)) : 0;
      rig.position.y += (-drop * height - rig.position.y) * (1 - Math.exp(-30 * dt));
      const lean = j.chest.rotation.x + j.body.rotation.x;
      hem.forEach((h, i) => ease(h, j.leg[i].rotation.x * 0.62, (i ? 1 : -1) * (0.02 + wind * 0.05)));
      tail.forEach((g, i) => ease(g, (i ? 0.12 : 0.45 + lean) + wind * [0.75, 0.15, -0.1][i] + Math.sin(t * 2.2 - i * 0.9) * 0.06 + Math.sin(t * 9 - i) * 0.08 * wind, Math.sin(t * 1.6 - i * 0.8) * 0.07));
      scarf.forEach((c, n) => c.forEach((g, i) => ease(g, (i ? 0.05 : 0.3 + lean) + wind * [0.85, 0.12, -0.1][i] + Math.sin(t * 2 - i * 1.1 + n) * 0.07 + Math.sin(t * 11 - i * 1.3 + n) * 0.12 * wind, (n ? 1 : -1) * (i ? 0.02 : 0.13) + Math.sin(t * 1.7 - i + n * 2) * 0.05)));
      M.jade.color.set(FLAT.jade).multiplyScalar(0.9 + Math.sin(t * 3 + 1) * 0.1);
      M.glow.color.set(FLAT.glow).multiplyScalar(0.9 + Math.sin(t * 3) * 0.1);
    },
  };
}

// ---- 動作：依武器不同。回傳 [姿勢, 胸口左右扭轉]；gait 是步伐相位，由實際移動速度累加 ----
// weapon 的角度：0 = 刃與前臂垂直，1.4 = 刃沿著手臂往前伸
const IDLE = {
  sword: { chest: 0.1, arm: [-0.45, -0.2], elbow: [-0.6, -0.5], weapon: 0.15, leg: [0.22, -0.22], knee: [0.12, 0.16], foot: [-0.3, 0.06] },
  twin: { chest: 0.18, arm: [-0.35, -0.6], elbow: [-1.0, -1.0], weapon: [0.6, 0.6], leg: [0.3, -0.35], knee: [0.25, 0.35], foot: [-0.45, 0] },
  spear: { chest: 0.1, arm: [0.1, -0.75], elbow: [-0.9, -0.75], weapon: 0.65, leg: [0.32, -0.3], knee: [0.18, 0.25], foot: [-0.4, 0.05] },
};
export const idlePose = (kind, t) => { const p = IDLE[kind], br = Math.sin(t * 2.1) * 0.025; return { ...p, chest: p.chest + br, head: -0.05 - br, arm: p.arm.map((a, i) => a + br * (i ? -1 : 1)) }; };
export function avatarPose(a, S, t, gait) {
  const w = Math.sin(gait), kind = S.kind;
  if (a.state === 'down') return [{ arm: 0.2, chest: 0.1, weapon: 1.2 }, 0];
  if (a.state === 'roll') return [{ chest: 0.9, head: 0.6, arm: -1.2, elbow: -1, leg: -1.7, knee: 2, weapon: kind === 'spear' ? 2.2 : 1 }, 0];
  if (a.state === 'hurt') return [{ chest: -0.4, head: -0.3, arm: 0.5, elbow: -0.5, leg: [-0.3, 0.2] }, 0];
  if (a.state === 'attack') {
    const cut = a.t >= S.hitAt * 0.7, last = a.combo === S.combo.length - 1, side = a.combo % 2 ? -1 : 1, legs = { leg: [0.35, -0.55], knee: [0.2, 0.45], foot: [-0.4, 0.1] };
    if (kind === 'spear') return last
      ? [{ ...legs, chest: 0.25, arm: [-1.35, -0.9], elbow: [-0.15, -0.7], weapon: 1.45 }, cut ? 1.3 : -1.4]
      : cut ? [{ ...legs, chest: 0.35, head: -0.25, arm: [-1.65, -1.2], elbow: [-0.05, -0.3], weapon: 1.4 }, 0.08] : [{ ...legs, chest: 0.05, arm: [0.75, -0.9], elbow: [-1.6, -0.6], weapon: 0.85 }, -0.6];
    if (last) return [{ ...legs, chest: cut ? 0.55 : -0.3, head: cut ? -0.3 : 0.1, arm: kind === 'twin' ? (cut ? -0.7 : -2.9) : [cut ? -0.7 : -3, 0.3], elbow: cut ? -0.1 : -0.5, weapon: cut ? 1.2 : 0.3 }, 0];
    if (kind === 'twin') { const on = a.combo % 2; return [{ ...legs, chest: 0.3, head: -0.15, arm: on ? [0.3, cut ? -1.5 : -1.1] : [cut ? -1.5 : -1.1, 0.3], elbow: on ? [-1.2, cut ? -0.1 : -1.2] : [cut ? -0.1 : -1.2, -1.2], weapon: 1.25 }, side * (cut ? 0.9 : -0.8)]; }
    return [{ ...legs, chest: 0.25, head: -0.15, arm: [-1.4, 0.4], elbow: [-0.1, -0.8], weapon: 1.3 }, side * (cut ? 1.15 : -1)];
  }
  if (a.moving) {
    const p = a.pace / S.speed, bend = [Math.max(0, Math.cos(gait)) * 1.25 * p + 0.15, Math.max(0, -Math.cos(gait)) * 1.25 * p + 0.15];
    const arm = kind === 'spear' ? [0.25 - w * 0.15, w * 0.8 * p] : kind === 'twin' ? [0.7 - w * 0.25, 0.7 + w * 0.25] : [0.45 - w * 0.3, w * 0.9 * p];
    return [{ chest: 0.28 * p, head: -0.18 * p, arm, elbow: kind === 'twin' ? -0.35 : [kind === 'spear' ? -0.95 : -0.5, -1], weapon: kind === 'spear' ? 0.6 : 2.3, leg: [w * 0.75 * p - 0.1, -w * 0.75 * p - 0.1], knee: bend, foot: [-w * 0.25, w * 0.25] }, -w * 0.18 * p];
  }
  return [idlePose(kind, t), kind === 'sword' ? 0.15 : -0.3];
}
