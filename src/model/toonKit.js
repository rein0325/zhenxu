// 建模工具：基本形狀、零件合併、描邊外殼。用在始皇的零件和戰鬥特效。
import * as THREE from 'three';

export const PI = Math.PI;
export const cyl = (top, bottom, h, seg = 12, open = false, from = 0, len = PI * 2) => new THREE.CylinderGeometry(top, bottom, h, seg, 1, open, from, len);
export const ball = (r, a = 16, b = 12) => new THREE.SphereGeometry(r, a, b);
export const cone = (r, h, seg = 6) => new THREE.ConeGeometry(r, h, seg);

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
