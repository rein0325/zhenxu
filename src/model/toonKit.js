// 動畫風建模工具：色階陰影材質、黑色描邊、零件合併。Boss 和分身共用。
import * as THREE from 'three';

export const PI = Math.PI, INK = 0x0c0a10;
export const box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
export const cyl = (top, bottom, h, seg = 12, open = false, from = 0, len = PI * 2) => new THREE.CylinderGeometry(top, bottom, h, seg, 1, open, from, len);
export const ball = (r, a = 16, b = 12) => new THREE.SphereGeometry(r, a, b);
export const cone = (r, h, seg = 6) => new THREE.ConeGeometry(r, h, seg);
export const torus = (r, tube, seg = 24, arc = PI * 2) => new THREE.TorusGeometry(r, tube, 6, seg, arc);

// 劍刃：菱形剖面、每面平塗，刃脊才會清楚；底部在 y = 0
export function blade(w, len, tip) {
  const body = cyl(w * 0.8, w, len - tip, 4).translate(0, (len - tip) / 2, 0).toNonIndexed(), end = cone(w * 0.8, tip, 4).translate(0, len - tip / 2, 0).toNonIndexed();
  const g = merge([body, end]).scale(1, 1, 0.3); g.computeVertexNormals(); return g;
}
// 合併同一關節、同一材質的零件，減少繪製次數
export function merge(list) {
  const pos = [], nor = [];
  for (const g of list) { pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
}
// 描邊外殼：同位置的頂點用平均法線往外推，轉角才不會裂開
export function hull(g, w = 0.0032) {
  const out = g.clone(), P = out.attributes.position, N = g.attributes.normal, sum = new Map(), keys = [];
  for (let i = 0; i < P.count; i++) {
    const k = [P.getX(i), P.getY(i), P.getZ(i)].map(v => Math.round(v * 1e4)).join(); keys.push(k);
    if (!sum.has(k)) sum.set(k, new THREE.Vector3());
    sum.get(k).add(new THREE.Vector3(N.getX(i), N.getY(i), N.getZ(i)));
  }
  for (const n of sum.values()) n.normalize();
  for (let i = 0; i < P.count; i++) { const n = sum.get(keys[i]); P.setXYZ(i, P.getX(i) + n.x * w, P.getY(i) + n.y * w, P.getZ(i) + n.z * w); }
  return out;
}

// 一個角色一組材質。toon：有陰影的顏色；flat：不受光的顏色；double：雙面；bare：不描邊
export function makeKit({ toon, flat = {}, double = [], bare = [], outlineWidth = 0.0032 }) {
  const ramp = new THREE.DataTexture(new Uint8Array([95, 175, 255]), 3, 1, THREE.RedFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
  const M = {}, side = n => double.includes(n) ? THREE.DoubleSide : THREE.FrontSide;
  for (const [n, color] of Object.entries(toon)) M[n] = new THREE.MeshToonMaterial({ color, gradientMap: ramp, transparent: true, side: side(n) });
  for (const [n, color] of Object.entries(flat)) M[n] = new THREE.MeshBasicMaterial({ color, transparent: true, side: side(n) });
  const outline = new THREE.MeshBasicMaterial({ color: INK, transparent: true, side: THREE.BackSide });
  const queue = new Map(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  return {
    M, outline,
    joint(parent, x = 0, y = 0, z = 0) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; },
    add(parent, mat, geo, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      g.applyMatrix4(m4.compose(new THREE.Vector3(...p), q.setFromEuler(e.set(...r)), new THREE.Vector3(...s)));
      if (!queue.has(parent)) queue.set(parent, {});
      (queue.get(parent)[mat] ??= []).push(g);
    },
    // 把排隊中的零件合併成網格，回傳三角形數
    flush() {
      let triangles = 0;
      for (const [parent, mats] of queue) {
        const shells = []; // 同一關節的描邊合成一片，繪製次數少一半
        for (const [n, list] of Object.entries(mats)) { const g = merge(list); parent.add(new THREE.Mesh(g, M[n])); triangles += g.attributes.position.count / 3; if (!bare.includes(n)) shells.push(hull(g, outlineWidth)); }
        if (shells.length) { const g = merge(shells); parent.add(new THREE.Mesh(g, outline)); triangles += g.attributes.position.count / 3; }
      }
      queue.clear(); return triangles;
    },
  };
}
