// 穿模計算：兩組三角形（每 9 個數字一片）互相穿過的數量。motion.html 與 avatar.html 共用。
const cross = (T, a, b, U, o) => { // 線段 T[a]→T[b] 是否穿過三角形 U[o..]
  const px = T[a], py = T[a + 1], pz = T[a + 2], dx = T[b] - px, dy = T[b + 1] - py, dz = T[b + 2] - pz, x0 = U[o], y0 = U[o + 1], z0 = U[o + 2], ax = U[o + 3] - x0, ay = U[o + 4] - y0, az = U[o + 5] - z0, bx = U[o + 6] - x0, by = U[o + 7] - y0, bz = U[o + 8] - z0;
  const hx = dy * bz - dz * by, hy = dz * bx - dx * bz, hz = dx * by - dy * bx, det = ax * hx + ay * hy + az * hz; if (Math.abs(det) < 1e-14) return false;
  const f = 1 / det, sx = px - x0, sy = py - y0, sz = pz - z0, u = f * (sx * hx + sy * hy + sz * hz); if (u < 0 || u > 1) return false;
  const qx = sy * az - sz * ay, qy = sz * ax - sx * az, qz = sx * ay - sy * ax, v = f * (dx * qx + dy * qy + dz * qz); if (v < 0 || u + v > 1) return false;
  const t = f * (bx * qx + by * qy + bz * qz); return t >= 0 && t <= 1;
};
const bounds = T => { const b = [9, 9, 9, -9, -9, -9]; for (let i = 0; i < T.length; i++) { const k = i % 3; if (T[i] < b[k]) b[k] = T[i]; if (T[i] > b[k + 3]) b[k + 3] = T[i]; } return b; };
const near = (T, b) => { const out = []; for (let o = 0; o < T.length; o += 9) { let ok = true; for (let k = 0; k < 3 && ok; k++) ok = Math.min(T[o + k], T[o + 3 + k], T[o + 6 + k]) <= b[k + 3] && Math.max(T[o + k], T[o + 3 + k], T[o + 6 + k]) >= b[k]; if (ok) for (let i = 0; i < 9; i++) out.push(T[o + i]); } return new Float32Array(out); };
export function hits(A, B) {
  B = near(B, bounds(A)); A = near(A, bounds(B)); if (!A.length || !B.length) return 0; // 離太遠的先不算
  const S = 0.03, grid = new Map(), cells = (T, o, fn) => { const lo = [0, 1, 2].map(k => Math.floor(Math.min(T[o + k], T[o + 3 + k], T[o + 6 + k]) / S)), hi = [0, 1, 2].map(k => Math.floor(Math.max(T[o + k], T[o + 3 + k], T[o + 6 + k]) / S)); for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) if (fn((x + 99) * 1e6 + (y + 99) * 1e3 + z + 99)) return; };
  for (let o = 0; o < B.length; o += 9) cells(B, o, k => { (grid.get(k) ?? grid.set(k, []).get(k)).push(o); });
  let n = 0;
  for (let o = 0; o < A.length; o += 9) { let hit = false; cells(A, o, k => { for (const q of grid.get(k) ?? []) if (cross(A, o, o + 3, B, q) || cross(A, o + 3, o + 6, B, q) || cross(A, o + 6, o, B, q) || cross(B, q, q + 3, A, o) || cross(B, q + 3, q + 6, A, o) || cross(B, q + 6, q, A, o)) return hit = true; }); n += hit; }
  return n;
}
