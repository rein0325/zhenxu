// 始皇的布料：下襬、蔽膝、披風怎麼跟著腿和手動，才不會被穿過去。純計算，不碰畫面，可以單獨測試。
// 與 tools/blender/qin.py 的 low_cloth、cape_cloth、back_surface 是同一套算法；單位是身高 1，Y 朝上，面向 +Z。
const HIP = 0.645, KNEE = 0.345, FLOOR = 0.008;
const NX = 26, NY = 34, CELL = 0.025, X0 = -0.325; // 長袍背面的格子
const { cos, sin, sqrt, max, min, abs, PI } = Math;
const sm = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 腿彎的時候身體要降多少，最低的腳或膝蓋才會剛好踩在地上
export function footDrop(leg, knee) {
  let low = 0;
  for (const i of [0, 1]) low = max(low, 0.3 * cos(leg[i]) + 0.345 * cos(leg[i] + knee[i]), 0.3 * cos(leg[i]) + 0.05);
  return HIP - low;
}

// 一片布：rest、normal 是靜止時的位置與法線，out、outNormal 是這一幀的結果
export function makeCloth(rest, normal) {
  const n = rest.length / 3;
  return { rest, normal, n, out: new Float32Array(rest), outNormal: new Float32Array(normal) };
}

// 下襬與蔽膝：前片跟著往前抬的腿，後片跟著往後擺的腿，膝蓋以下自然垂。每個頂點的權重不會變，先算好
export function prepareLow(c) {
  c.w = new Float32Array(c.n * 6);
  for (let i = 0; i < c.n; i++) { const x = c.rest[i * 3], y = c.rest[i * 3 + 1], z = c.rest[i * 3 + 2]; c.w.set([sm(-0.055, 0.012, -x), sm(-0.055, 0.012, x), sm(0.045, -0.035, -z / 1.2), sm(0.68, 0.59, y), sm(0.39, 0.3, y), 0.6 + 0.4 * sin(x * 30)], i * 6); }
  return c;
}
export function bendLow(c, leg, shank, drop, sway = 0) {
  const { rest, normal, out, outNormal, w } = c;
  for (let i = 0; i < c.n; i++) {
    const p = i * 3, q = i * 6, r = w[q], l = w[q + 1], f = w[q + 2], t = w[q + 3], k = w[q + 4], x = rest[p], y = rest[p + 1], z = rest[p + 2];
    const p0 = r * leg[0], p1 = l * leg[1], q0 = r * shank[0], q1 = l * shank[1];
    const a1 = (f * (p0 < p1 ? (p0 < 0 ? p0 : 0) : p1 < 0 ? p1 : 0) + (1 - f) * (p0 > p1 ? (p0 > 0 ? p0 : 0) : p1 > 0 ? p1 : 0)) * t;
    const a2 = f * (q0 < q1 ? (q0 < 0 ? q0 : 0) : q1 < 0 ? q1 : 0) + (1 - f) * (q0 > q1 ? (q0 > 0 ? q0 : 0) : q1 > 0 ? q1 : 0) + sway * w[q + 5];
    const a = a1 * (1 - k) + a2 * k, C = cos(a), S = sin(a), h = y - KNEE;
    // 膝蓋的位置跟著 a1 轉，膝蓋以上以下各自再轉
    let Y = HIP + (KNEE - HIP) * cos(a1) + h * C - z * S - drop, Z = (KNEE - HIP) * sin(a1) + h * S + z * C;
    if (Y < FLOOR) { Z += (z < 0 ? -1 : 1) * (FLOOR - Y) * 0.35; Y = FLOOR; } // 拖到地上就攤開
    out[p] = x; out[p + 1] = Y; out[p + 2] = Z;
    const ny = normal[p + 1], nz = normal[p + 2]; outNormal[p] = normal[p]; outNormal[p + 1] = ny * C - nz * S; outNormal[p + 2] = ny * S + nz * C;
  }
}

// 胸口的轉動：先扭轉（Y）再前傾（X）
function chestTurn({ y: Y, x: ax, twist }) {
  const cx = cos(ax), sx = sin(ax), ct = cos(twist), st = sin(twist), depth = (x, z) => z * ct - x * st;
  return [(x, y, z) => x * ct + z * st, (x, y, z) => Y + (y - Y) * cx - depth(x, z) * sx, (x, y, z) => (y - Y) * sx + depth(x, z) * cx];
}

// 長袍背面的外緣：每格記住最靠後的位置，往外擴兩格再抹平三次，披風只能在它外面
const TORSO = []; // 背甲的外形，靜止時的點
for (let y = 0.65; y < 0.86; y += 0.0155) for (let q = 0; q < 24; q++) { const u = cos(q * PI / 12), v = sin(q * PI / 12), r = (abs(u) ** 2.4 + abs(v) ** 2.4) ** (-1 / 2.4); TORSO.push([u * r * 0.182, y, v * r * 0.122]); }
export function makeBack() {
  const N = NX * NY; let a = new Float32Array(N), b = new Float32Array(N);
  const pass = mean => {
    // 先左右、再上下，結果和 3×3 一次算相同，但快很多
    for (const across of [true, false]) {
      for (let i = 0, o = 0; i < NX; i++) for (let k = 0; k < NY; k++, o++) {
        const g = a[o], l = across ? (i ? a[o - NY] : g) : k ? a[o - 1] : g, r = across ? (i < NX - 1 ? a[o + NY] : g) : k < NY - 1 ? a[o + 1] : g;
        b[o] = mean ? (g + l + r) / 3 : l > r ? (l > g ? l : g) : r > g ? r : g;
      }
      const s = a; a = b; b = s;
    }
  };
  return {
    c: 1, s: 0, // 格子跟著身體轉向，轉身時披風才會留在背後
    // chest、leg、shank 有給的話，背甲和往後踢出長袍的小腿也算進去
    update(low, drop = 0, chest, leg, shank) {
      a.fill(-9); const F = 0.7 * (chest?.twist ?? 0), fc = this.c = cos(F), fs = this.s = sin(F);
      if (chest) {
        const [tx, ty, tz] = chestTurn(chest);
        for (const [X, y, Z] of TORSO) {
          const gx = tx(X, y, Z), gz = tz(X, y, Z), i = Math.floor((gx * fc - gz * fs - X0) / CELL), k = Math.floor((ty(X, y, Z) - drop) / CELL);
          if (i >= 0 && i < NX && k >= 0 && k < NY) a[i * NY + k] = max(a[i * NY + k], -(gx * fs + gz * fc));
        }
      }
      if (leg) for (const [i, s] of [[0, -1], [1, 1]]) for (let q = 0; q <= 8; q++) for (const dx of [-0.045, 0, 0.045]) {
        const d = 0.36 * q / 8, lx = s * 0.0715 + dx, lz = -0.3 * sin(leg[i]) - d * sin(shank[i]) - 0.055, x = Math.floor((lx * fc - lz * fs - X0) / CELL), y = Math.floor((HIP - 0.3 * cos(leg[i]) - d * cos(shank[i]) - drop) / CELL), z = -(lx * fs + lz * fc);
        if (x >= 0 && x < NX && y >= 0 && y < NY) a[x * NY + y] = max(a[x * NY + y], z);
      }
      for (let i = 0; i < low.n; i++) {
        const lx = low.out[i * 3], lz = low.out[i * 3 + 2], z = -(lx * fs + lz * fc); if (z < -0.03) continue;
        const x = Math.floor((lx * fc - lz * fs - X0) / CELL), y = Math.floor(low.out[i * 3 + 1] / CELL);
        if (x >= 0 && x < NX && y >= 0 && y < NY) a[x * NY + y] = max(a[x * NY + y], z);
      }
      pass(false); pass(false); for (let i = 0; i < N; i++) a[i] = max(0, a[i]);
      pass(true); pass(true); pass(true);
    },
    // 背面在 (x, y) 的深度，正值往後；x 是跟著身體轉向後的左右
    at(x, y) {
      const fx = min(NX - 1.01, max(0, (x - X0) / CELL - 0.5)), fy = min(NY - 1.01, max(0, y / CELL - 0.5)), i = fx | 0, k = fy | 0, u = fx - i, v = fy - k, o = i * NY + k;
      return (a[o] * (1 - u) + a[o + NY] * u) * (1 - v) + (a[o + 1] * (1 - u) + a[o + NY + 1] * u) * v + 0.014;
    },
  };
}

// 披風每個頂點不會變的量：垂下的程度、上緣、兩側手臂的影響、飄動
export function prepareCape(c) {
  c.w = new Float32Array(c.n * 6);
  for (let i = 0; i < c.n; i++) { const x = c.rest[i * 3], t = min(1, max(0, (0.84 - c.rest[i * 3 + 1]) / 0.8)); c.w.set([t, sm(0, 0.14, t), x / (1 + 1.02 * t ** 1.2), sm(-0.09, 0.11, -x), sm(-0.09, 0.11, x), t * (0.7 + 0.3 * sin(x * 20))], i * 6); }
  return c;
}
// 披風：上緣跟著肩膀，其餘往下垂；手往後擺、腿往後踢時被頂開
// chest：{ y, x, twist } 胸口關節的高度與旋轉；arm：[右, 左] 手往後擺的角度
export function bendCape(c, chest, arm, back, drop, sway = 0) {
  const { rest, normal, out, outNormal, w: W } = c, [turnX, turnY, turnZ] = chestTurn(chest);
  for (let i = 0; i < c.n; i++) {
    const p = i * 3, x = rest[p], y = rest[p + 1], z = rest[p + 2], e = i * 6, t = W[e], k = W[e + 1];
    const topX = W[e + 2], topZ = -0.085;
    const phi = min(1, max(0, arm[0] * W[e + 3], arm[1] * W[e + 4])) + sway * W[e + 5], C = cos(phi), S = sin(phi);
    const vx = x - topX, y0 = y - 0.84, z0 = z - topZ, vy = y0 * C - z0 * S, vz = y0 * S + z0 * C, w = chest.twist * (1 - 0.35 * t), cw = cos(w), sw = sin(w);
    let X = turnX(topX, 0.84, topZ) + vx * cw + vz * sw, Y = turnY(topX, 0.84, topZ) + vy, Z = turnZ(topX, 0.84, topZ) + vz * cw - vx * sw;
    if (k < 1) { X = turnX(x, y, z) * (1 - k) + X * k; Y = turnY(x, y, z) * (1 - k) + Y * k; Z = turnZ(x, y, z) * (1 - k) + Z * k; }
    Y = max(0.006, Y - drop);
    if (t > 0.03) { const { c: fc, s: fs } = back, u = X * fc - Z * fs, d = -(X * fs + Z * fc), b = back.at(u, Y) + (normal[p + 2] < 0 ? 0.006 : 0), z2 = -0.5 * (d + b + sqrt((d - b) ** 2 + 0.0002)); X = u * fc + z2 * fs; Z = z2 * fc - u * fs; } // 平滑地推到長袍外面；外層多留一點，布才有厚度
    out[p] = X; out[p + 1] = Y; out[p + 2] = Z;
    const nx = normal[p], ny = normal[p + 1] * C - normal[p + 2] * S, nz = normal[p + 1] * S + normal[p + 2] * C; outNormal[p] = nx * cw + nz * sw; outNormal[p + 1] = ny; outNormal[p + 2] = nz * cw - nx * sw;
  }
}
