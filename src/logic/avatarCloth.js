// 分身的下襬與腿：算出下襬前後片要掀開多少，腿才不會穿出來。純計算，不碰畫面。單位：身高為 1。
export const LEG = { hip: 0.505, thigh: 0.22, shin: 0.235, waist: 0.545, skirt: 0.4 };
const { hip, thigh, shin, waist, skirt } = LEG;
// 下襬在腰下 d 處離身體中心多遠（和 avatar.py 的裙片相同，扣掉皺褶）
const flare = d => 0.06 + 0.082 * Math.min(1, d / 0.355) ** 0.9;

// leg、knee：髖與膝的 x 旋轉（負的往前）。回傳 [前片往前, 後片往後] 的角度，都是正數
export function skirtSwing(leg, knee) {
  let front = 0, back = 0;
  const probe = (y, z, r) => {
    const d = Math.hypot(waist - y, z); if (d > skirt + 0.03) return; // 比下襬還低的小腿碰不到布
    const at = Math.atan2(z, waist - y), room = Math.atan2(flare(d), d), thick = r / d, loose = 1 / Math.min(1, Math.max(0.45, d / 0.12)); // 腰際的布轉得少，要多給一點
    front = Math.max(front, (at + thick - room) * loose); back = Math.max(back, (-at + thick - room) * loose);
  };
  const kz = -Math.sin(leg) * thigh, ky = hip - Math.cos(leg) * thigh, s = leg + knee;
  for (let i = 1; i <= 6; i++) { const f = i / 6; probe(hip + (ky - hip) * f, kz * f, 0.036); probe(ky - Math.cos(s) * shin * f, kz - Math.sin(s) * shin * f, 0.036); }
  return [Math.min(front, 2), Math.min(back, 2)];
}
// 武器尖端會碰到地面時，手腕要往外側翻多少，讓刃從旁邊掃過去。hand：手離地高度；down：刃朝下的程度 0～1；length：手到刃尖
export const tipTilt = (hand, down, length) => down * length <= hand - 0.02 ? 0 : Math.acos(Math.max(0, hand - 0.02) / (down * length));
// 腿張開或彎曲時身體要降低多少，較低的那隻腳才會踩在地上
export function legDrop(leg, knee, foot, out = [0, 0]) { // out：腿往旁邊張開的角度
  const reach = i => { // 髖到鞋底最低點：腳尖朝下時是鞋尖，朝上時是鞋跟
    const a = leg[i].rotation.x, b = a + knee[i].rotation.x, c = b + foot[i].rotation.x;
    return Math.cos(out[i]) * (thigh * Math.cos(a) + shin * Math.cos(b) + 0.05 * Math.cos(c) + Math.max(0.07 * Math.sin(c), -0.022 * Math.sin(c)));
  };
  return thigh + shin + 0.05 - Math.max(reach(0), reach(1));
}
