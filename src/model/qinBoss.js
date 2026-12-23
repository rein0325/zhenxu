// Boss「始皇・地宮之主」：兵馬俑化的秦始皇，動畫奇幻風（色階陰影＋描邊），全部用程式產生，沒有外部素材。
// 關節名稱與位置依角色 SOP：成對關節固定 [右, 左]，面向 +Z（右手在 -X），靜止時旋轉為 0。
// 尺寸以身高為 1 計算，最後整體放大成 height 公尺。
import * as THREE from 'three';
import { PI, box, cyl, ball, cone, blade, merge, makeKit } from './toonKit.js';

const COLOR = { clay: 0xa98a72, clayDark: 0x54382c, robe: 0x23222e, lining: 0x8c1d26, gold: 0xe0a93a, bronze: 0x5f8f78, hair: 0x17151a, bead: 0xe9f2e6, beadRed: 0xa8242c };
const JADE = 0x4dffc0, INK = 0x0c0a10;
const WIDE = 1.25; // 肩寬倍率，與方塊版相同

// 兵馬俑小兵：衝鋒用的簡化模型，單一材質，面向 +Z，腳底為 0，高約 1.6 公尺
export function soldierGeometry() {
  const put = (g, x, y, z, rx = 0, rz = 0) => (g.index ? g.toNonIndexed() : g).rotateX(rx).rotateZ(rz).translate(x, y, z);
  return merge([
    put(cyl(0.2, 0.27, 0.5, 8), 0, 0.72, 0), put(cyl(0.21, 0.19, 0.42, 8), 0, 1.12, 0), put(ball(0.13, 10, 8), 0, 1.46, 0), put(cyl(0.05, 0.07, 0.12, 6), 0.03, 1.62, -0.03),
    put(cyl(0.075, 0.065, 0.5, 6), -0.1, 0.25, 0.1, -0.3), put(cyl(0.075, 0.065, 0.5, 6), 0.1, 0.25, -0.1, 0.3),
    put(cyl(0.06, 0.05, 0.42, 6), -0.26, 1.08, 0.14, -1), put(cyl(0.06, 0.05, 0.42, 6), 0.26, 1.08, 0.1, -0.7),
    put(cyl(0.018, 0.018, 1.5, 5), -0.27, 1.0, 0.45, PI / 2 - 0.1), put(cone(0.05, 0.24, 4), -0.27, 1.09, 1.28, PI / 2 - 0.1),
  ]);
}

export function makeQinBoss(scene, height = 2.5) {
  const root = new THREE.Group(), rig = new THREE.Group(); rig.scale.setScalar(height); root.add(rig);
  const { M, outline, add, joint, flush } = makeKit({ toon: COLOR, flat: { jade: JADE, ink: INK }, double: ['robe', 'lining', 'jade'], bare: ['jade', 'bead', 'beadRed'] });
  // 發光裂痕：依序連接各點的細長條
  const crack = (parent, pts, w = 0.005) => {
    for (let i = 1; i < pts.length; i++) {
      const a = new THREE.Vector3(...pts[i - 1]), b = new THREE.Vector3(...pts[i]), d = b.clone().sub(a), len = d.length();
      const g = box(w, len * 1.08, w); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
      add(parent, 'jade', g, a.add(b).multiplyScalar(0.5).toArray());
    }
  };

  const j = {};
  j.body = joint(rig, 0, 0.5, 0); j.chest = joint(j.body, 0, 0.1, 0); j.head = joint(j.chest, 0, 0.24, 0);
  for (const n of ['arm', 'elbow', 'hand', 'leg', 'knee', 'foot']) j[n] = [];
  for (const s of [-1, 1]) {
    const a = joint(j.chest, s * 0.145 * WIDE, 0.18, 0), el = joint(a, 0, -0.17, 0), hd = joint(el, 0, -0.16, 0);
    const l = joint(j.body, s * 0.055 * WIDE, -0.02, 0), k = joint(l, 0, -0.23, 0), f = joint(k, 0, -0.21, 0);
    j.arm.push(a); j.elbow.push(el); j.hand.push(hd); j.leg.push(l); j.knee.push(k); j.foot.push(f);
  }

  // ---- 骨盆與下襬：前方留開口讓腿活動，中間垂一片蔽膝 ----
  add(j.body, 'robe', cyl(0.105, 0.125, 0.12, 16), [0, 0.03, 0], [0, 0, 0], [1.1, 1, 0.8]);
  add(j.body, 'gold', cyl(0.112, 0.114, 0.035, 16), [0, 0.075, 0], [0, 0, 0], [1.1, 1, 0.82]);
  add(j.body, 'bronze', cyl(0.036, 0.036, 0.02, 8), [0, 0.075, 0.095], [PI / 2, 0, 0]);
  add(j.body, 'jade', cyl(0.018, 0.018, 0.024, 8), [0, 0.075, 0.097], [PI / 2, 0, 0]);
  const skirt = joint(j.body, 0, 0.02, 0), GAP = 0.6;
  add(skirt, 'robe', cyl(0.12, 0.195, 0.4, 20, true, GAP, PI * 2 - GAP * 2), [0, -0.2, 0], [0, 0, 0], [1.05, 1, 0.85]);
  add(skirt, 'gold', cyl(0.193, 0.201, 0.03, 20, true, GAP, PI * 2 - GAP * 2), [0, -0.385, 0], [0, 0, 0], [1.05, 1, 0.86]);
  const apron = joint(j.body, 0, 0.05, 0.1);
  add(apron, 'lining', box(0.12, 0.36, 0.012), [0, -0.19, 0.012], [-0.08, 0, 0]);
  for (const x of [-0.06, 0.06]) add(apron, 'gold', box(0.01, 0.37, 0.018), [x, -0.19, 0.012], [-0.08, 0, 0]);
  add(apron, 'gold', box(0.13, 0.02, 0.018), [0, -0.37, 0.027], [-0.08, 0, 0]);
  for (let i = 0; i < 4; i++) add(apron, 'gold', new THREE.TorusGeometry(0.022, 0.005, 4, 10, PI * 1.4), [(i % 2 ? 1 : -1) * 0.012, -0.09 - i * 0.07, 0.016 + i * 0.006], [0, 0, i % 2 ? 0 : PI]);

  // ---- 胸口：陶俑身體、交領黑袍、札甲片、胸前裂痕 ----
  add(j.chest, 'robe', cyl(0.15, 0.11, 0.2, 16), [0, 0.1, 0], [0, 0, 0], [1.08, 1, 0.68]);
  add(j.chest, 'robe', ball(0.15), [0, 0.19, 0], [0, 0, 0], [1.08, 0.32, 0.68]);
  add(j.chest, 'clay', cyl(0.042, 0.052, 0.07, 12), [0, 0.235, 0.005]);
  for (const s of [-1, 1]) {
    add(j.chest, 'lining', box(0.036, 0.19, 0.014), [s * 0.038, 0.165, 0.098], [-0.1, 0, s * -0.42]);
    add(j.chest, 'gold', box(0.01, 0.19, 0.02), [s * 0.058, 0.158, 0.098], [-0.1, 0, s * -0.42]);
  }
  for (let r = 0; r < 3; r++) for (let c = -2; c <= 2; c++) {
    if (r === 0 && Math.abs(c) < 1) continue;
    const a = c * 0.4, R = 0.128 + (2 - r) * 0.006;
    add(j.chest, 'bronze', box(0.042, 0.046, 0.012), [Math.sin(a) * R * 1.1, 0.1 - r * 0.04, Math.cos(a) * R * 0.74], [0.12, a, 0]);
    add(j.chest, 'gold', ball(0.005, 6, 4), [Math.sin(a) * (R + 0.008) * 1.1, 0.108 - r * 0.04, Math.cos(a) * (R + 0.011) * 0.74]);
  }
  // 胸口陶土裂開，露出玉心
  add(j.chest, 'clay', new THREE.CylinderGeometry(0.075, 0.02, 0.13, 3, 1), [0, 0.165, 0.074], [-0.1, 0, 0], [0.8, 1, 0.32]);
  add(j.chest, 'jade', new THREE.OctahedronGeometry(0.018), [0, 0.15, 0.104], [0, 0, 0], [0.8, 1.5, 0.7]);
  for (const [x, y] of [[-0.036, 0.205], [0.03, 0.212], [0.024, 0.165], [-0.022, 0.172]]) crack(j.chest, [[0, 0.152, 0.103], [x * 0.5 + 0.004, (0.152 + y) / 2 + 0.006, 0.101], [x, y, 0.097]], 0.004);
  crack(j.chest, [[-0.022, 0.265, 0.046], [-0.008, 0.24, 0.053], [-0.02, 0.222, 0.056], [0, 0.2, 0.062]]);

  // ---- 頭：陶土臉，左半臉剝落，露出玉光 ----
  const H = j.head;
  add(H, 'clay', ball(0.062, 20, 16), [0, 0.075, 0], [0, 0, 0], [0.9, 1.12, 0.98]);
  add(H, 'clay', cyl(0.05, 0.027, 0.06, 12), [0, 0.027, 0.012], [0, 0, 0], [0.92, 1, 0.95]);
  add(H, 'clay', new THREE.ConeGeometry(0.011, 0.036, 4), [0, 0.068, 0.063], [-0.2, PI / 4, 0]);
  for (const s of [-1, 1]) {
    add(H, 'clay', ball(0.014, 8, 6), [s * 0.058, 0.066, 0], [0, 0, 0], [0.5, 1.4, 1]);
    add(H, 'ink', ball(0.0135, 10, 8), [s * 0.0235, 0.079, 0.0505], [0, 0, s * 0.22], [1.25, 0.62, 0.5]);
    add(H, 'jade', ball(0.0085, 10, 8), [s * 0.0225, 0.079, 0.0565], [0, 0, s * 0.22], [1.25, 0.62, 0.5]);
    add(H, 'hair', box(0.036, 0.0085, 0.012), [s * 0.0245, 0.0945, 0.0565], [0, s * 0.3, s * 0.38]);
    add(H, 'hair', cone(0.0055, 0.05, 6), [s * 0.024, 0.037, 0.0575], [0, 0, s * -2.0], [1, 1, 0.8]);
    add(H, 'hair', cone(0.012, 0.09, 6), [s * 0.051, 0.03, 0.012], [PI, 0, s * 0.1]);
  }
  add(H, 'clayDark', box(0.026, 0.005, 0.01), [0, 0.031, 0.053]);
  for (const [x, l] of [[0, 0.17], [-0.016, 0.12], [0.016, 0.12]]) { // 長鬚往前斜，垂在衣領外面
    const tilt = 0.8; add(H, 'hair', cone(0.0135, l, 7), [x, 0.022 - Math.cos(tilt) * l / 2, 0.052 + Math.sin(tilt) * l / 2], [PI - tilt, 0, 0]);
  }
  for (const s of [-1, 1]) {
    add(H, 'bead', cone(0.0042, 0.018, 5), [s * 0.011, 0.024, 0.06], [PI, 0, 0]); // 獠牙
    let p = new THREE.Vector3(s * 0.052, 0.112, 0.004); // 龍角：逐節變細、往後上彎
    for (let n = 0; n < 5; n++) {
      const d = new THREE.Vector3(s * (0.9 - n * 0.13), 0.35 + n * 0.3, -0.5 + n * 0.08).normalize(), len = 0.036;
      const g = cyl(0.0135 - (n + 1) * 0.0025, 0.0135 - n * 0.0025, len * 1.15, 7); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d));
      add(H, n % 2 ? 'gold' : 'clayDark', g, p.clone().addScaledVector(d, len / 2).toArray()); p.addScaledVector(d, len);
    }
  }
  add(H, 'hair', ball(0.064, 18, 12), [0, 0.088, -0.011], [0, 0, 0], [0.96, 1.02, 1]);
  add(H, 'clayDark', box(0.022, 0.026, 0.006), [0.036, 0.055, 0.0475], [0.1, 0.65, 0.5]);
  crack(H, [[0.03, 0.108, 0.052], [0.036, 0.094, 0.0515], [0.043, 0.082, 0.047], [0.036, 0.066, 0.053], [0.044, 0.053, 0.044], [0.034, 0.038, 0.047]], 0.0042);
  crack(H, [[0.036, 0.066, 0.053], [0.022, 0.056, 0.0585]], 0.0036);

  // 冕冠：前後各十二串玉珠，前短後長的長方冕板
  add(H, 'ink', cyl(0.056, 0.061, 0.05, 14), [0, 0.142, -0.006]);
  add(H, 'gold', cyl(0.0635, 0.065, 0.017, 14), [0, 0.12, -0.006]);
  add(H, 'gold', cyl(0.004, 0.004, 0.17, 6), [0, 0.146, -0.006], [0, 0, PI / 2]);
  add(H, 'jade', ball(0.009, 6, 5), [0, 0.123, 0.06], [0, 0, 0], [1, 1.3, 0.6]);
  const board = joint(H, 0, 0.174, 0); board.rotation.x = 0.07;
  add(board, 'robe', box(0.142, 0.01, 0.245)); add(board, 'lining', box(0.13, 0.004, 0.23), [0, -0.007, 0]);
  for (const z of [-0.123, 0.123]) add(board, 'gold', box(0.15, 0.016, 0.007), [0, 0, z]);
  for (const x of [-0.072, 0.072]) add(board, 'gold', box(0.007, 0.016, 0.245), [x, 0, 0]);
  const beads = [joint(board, 0, -0.008, 0.118), joint(board, 0, -0.008, -0.118)];
  beads.forEach((g, side) => {
    for (let i = 0; i < 12; i++) for (let n = 0; n < (side ? 7 : 4); n++) // 前排只垂到眉毛上方，不遮住眼睛
      add(g, n % 3 === 2 ? 'beadRed' : 'bead', ball(0.0038, 6, 4), [(i - 5.5) * 0.0118, -0.008 - n * 0.0112, 0]);
  });

  // ---- 手腳：[右, 左] ----
  [-1, 1].forEach((s, i) => {
    const a = j.arm[i], el = j.elbow[i], hd = j.hand[i], l = j.leg[i], k = j.knee[i], f = j.foot[i];
    add(l, 'robe', cyl(0.054, 0.046, 0.24, 12), [0, -0.115, 0]);
    add(k, 'clayDark', cyl(0.044, 0.034, 0.21, 12), [0, -0.105, 0]);
    add(k, 'bronze', box(0.056, 0.13, 0.016), [0, -0.1, 0.038], [0.04, 0, 0]);
    add(k, 'gold', cone(0.034, 0.05, 5), [0, -0.012, 0.038], [0.25, 0, 0], [1, 1, 0.6]);
    add(f, 'ink', box(0.066, 0.04, 0.14), [0, -0.02, 0.025]);
    add(f, 'gold', box(0.07, 0.022, 0.03), [0, -0.005, 0.098], [-0.45, 0, 0]);
    add(a, 'robe', cyl(0.044, 0.042, 0.19, 12), [0, -0.085, 0]);
    for (let n = 0; n < 3; n++) { // 三層肩甲
      add(a, n === 0 ? 'gold' : 'bronze', new THREE.SphereGeometry(0.078 - n * 0.006, 14, 6, 0, PI * 2, 0, PI / 2), [s * (0.008 + n * 0.012), 0.012 - n * 0.032, 0], [0, 0, -s * 0.35], [1, 0.75, 1]);
    }
    add(a, 'gold', cone(0.017, 0.085, 6), [s * 0.05, 0.075, 0], [0, 0, -s * 0.7]);
    add(a, 'gold', cone(0.012, 0.055, 6), [s * 0.076, 0.035, 0], [0, 0, -s * 1.15]);
    add(el, 'robe', cyl(0.043, 0.088, 0.15, 14, true), [0, -0.068, 0], [0, 0, 0], [0.8, 1, 1.1]); // 寬袖
    add(el, 'gold', cyl(0.086, 0.09, 0.016, 14, true), [0, -0.138, 0], [0, 0, 0], [0.82, 1, 1.12]);
    add(el, 'clay', cyl(0.026, 0.022, 0.16, 10), [0, -0.08, 0]);
    crack(el, [[0, -0.115, 0.026], [0.008, -0.132, 0.025], [-0.004, -0.15, 0.024]], 0.004);
    if (i === 1) { // 左手：崩裂變大的陶土巨爪
      add(el, 'clay', cyl(0.034, 0.048, 0.1, 7), [0, -0.12, 0]);
      add(hd, 'clay', new THREE.DodecahedronGeometry(0.05), [0, -0.035, 0], [0, 0.3, 0], [0.75, 1, 1.05]);
      for (let n = 0; n < 4; n++) {
        const z = -0.039 + n * 0.026, x = n === 3 ? 0.004 : 0.022;
        add(hd, 'clay', cyl(0.0125, 0.0105, 0.055, 6), [x, -0.092, z * 1.15], [z * -4, 0, 0.1]);
        add(hd, 'clayDark', cyl(0.0112, 0.009, 0.045, 6), [x + 0.003, -0.137, z * 1.4], [z * -2, 0, 0]);
        add(hd, 'jade', cone(0.0085, 0.055, 5), [x + 0.001, -0.18, z * 1.45], [PI, 0, 0.12]);
      }
      crack(hd, [[0.036, 0, 0.012], [0.04, -0.022, 0.02], [0.039, -0.04, 0.006], [0.034, -0.062, 0.016]]);
      crack(hd, [[0.012, -0.002, 0.05], [0, -0.024, 0.056], [0.014, -0.044, 0.054], [0.004, -0.066, 0.046]]);
      return;
    }
    add(hd, 'clay', box(0.042, 0.048, 0.05), [0, -0.022, 0]);
    for (let n = 0; n < 4; n++) add(hd, 'clay', cyl(0.0075, 0.0065, 0.036, 6), [-s * 0.012, -0.048, -0.019 + n * 0.0125], [0, 0, s * 0.7]);
  });

  // ---- 秦劍：細長青銅劍，中央玉光劍脊 ----
  const sword = joint(j.hand[0], 0, -0.03, 0); sword.rotation.x = PI / 2;
  add(sword, 'hair', cyl(0.0095, 0.0095, 0.11, 8), [0, -0.01, 0]);
  add(sword, 'gold', cyl(0.019, 0.015, 0.014, 10), [0, -0.068, 0]);
  add(sword, 'gold', box(0.082, 0.02, 0.028), [0, 0.05, 0]);
  add(sword, 'bronze', blade(0.032, 0.58, 0.15), [0, 0.055, 0]);
  add(sword, 'jade', box(0.006, 0.38, 0.021), [0, 0.25, 0]);

  // ---- 背後：十二金人化成的十二柄銅劍光輪 ----
  const halo = joint(j.chest, 0, 0.2, -0.17), wheel = joint(halo, 0, 0, 0);
  add(wheel, 'gold', new THREE.TorusGeometry(0.185, 0.0065, 6, 48)); add(wheel, 'jade', new THREE.TorusGeometry(0.165, 0.0028, 4, 48));
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * PI * 2, at = r => [Math.sin(a) * r, Math.cos(a) * r, 0], r = [0, 0, -a];
    add(wheel, 'gold', box(0.034, 0.009, 0.014), at(0.215), r);
    add(wheel, 'bronze', blade(0.019, i % 3 ? 0.13 : 0.18, 0.07), at(0.218), r);
  }
  // 披風
  const cape = joint(j.chest, 0, 0.2, -0.085);
  add(cape, 'lining', cyl(0.13, 0.25, 0.62, 18, true, PI * 0.62, PI * 0.76), [0, -0.31, 0.04], [0, 0, 0], [1.1, 1, 0.55]);
  add(cape, 'gold', cyl(0.249, 0.254, 0.02, 18, true, PI * 0.62, PI * 0.76), [0, -0.612, 0.04], [0, 0, 0], [1.1, 1, 0.56]);

  const triangles = flush();

  // ---- 水銀珠：繞著身體漂浮（取自地宮以水銀為江海的記載）----
  const silver = new THREE.MeshPhongMaterial({ color: 0xa9bccb, specular: 0xffffff, shininess: 90, emissive: 0x26313c, transparent: true });
  const drops = Array.from({ length: 7 }, (_, i) => { const d = new THREE.Mesh(ball(0.011 + (i % 3) * 0.006), silver); rig.add(d); return d; });

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(height * 0.24, 32), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.45, depthWrite: false }));
  shadow.rotation.x = -PI / 2; scene.add(shadow, root); root.visible = shadow.visible = false;

  const all = [...Object.values(M), outline, silver], jade = new THREE.Color(JADE);
  return {
    root, j, shadow, wheel, triangles,
    flash(v) { for (const m of Object.values(M)) m.emissive?.setScalar(v * 0.7); }, // 被打到時閃白
    setOpacity(o) { for (const m of all) m.opacity = o; },
    // 不屬於骨架的飄動：power 0～1 是怒氣，越高越亮、轉越快
    animate(dt, t, power = 0) {
      const k = 1 - Math.exp(-8 * dt), ease = (o, axis, v) => { o.rotation[axis] += (v - o.rotation[axis]) * k; };
      wheel.rotation.z -= dt * (0.25 + power * 2.5);
      M.jade.color.copy(jade).multiplyScalar(0.8 + Math.sin(t * 3) * 0.12 + power * 0.35);
      ease(apron, 'x', Math.min(0, j.leg[0].rotation.x, j.leg[1].rotation.x) + Math.sin(t * 1.7) * 0.02); // 蔽膝跟著抬高的那條腿，才不會穿過去
      ease(cape, 'x', 0.1 + Math.max(0, j.chest.rotation.x) * 0.5 + Math.sin(t * 1.4) * 0.04 + power * 0.2);
      ease(beads[0], 'x', -j.chest.rotation.x - j.head.rotation.x + Math.sin(t * 2.1) * 0.05);
      ease(beads[1], 'x', -j.chest.rotation.x - j.head.rotation.x + Math.sin(t * 2.1 + 1) * 0.05);
      drops.forEach((d, i) => { const a = t * (0.5 + power) + i * 0.9; d.position.set(Math.cos(a) * 0.36, 0.3 + i * 0.075 + Math.sin(t * 1.3 + i * 2) * 0.03, Math.sin(a) * 0.3); });
    },
  };
}
