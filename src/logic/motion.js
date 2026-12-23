// 側身閃避與走動偵測：讀手機的動作感測器，判斷「往左閃」「往右閃」「正在走路」。不碰畫面，可以單獨測試。
// 以後要換成真人走位或別的操作，只要換掉這個檔案，最後一樣呼叫 onDodge('left' | 'right')。
export const MCFG = {
  speed: 0.55, tilt: 22,          // 側移速度（公尺/秒）、傾斜（度）的門檻；兩者按比例相加，總分到 1 就算閃避
  leak: 0.3, tiltLeak: 0.6,       // 秒；多久以前的動作會被淡忘，避免感測器誤差累積
  rest: 0.9, rearm: 0.45,         // 閃完後身體會擺回來，這段時間不算；分數要先降回來才能再觸發
  step: 1.8, stepGap: [0.28, 0.9], steps: 6, still: 1.5, // 走路：上下晃動的強度、每步間隔、連續幾步算走動、停多久算站好
};
const rad = Math.PI / 180;

export class MotionLogic {
  constructor({ onDodge = () => {}, onWalk = () => {} } = {}) { this.onDodge = onDodge; this.onWalk = onWalk; this.v = 0; this.sign = 0; this.base = null; this.score = 0; this.peak = 0; this.wait = 0; this.armed = true; this.t = 0; this.last = -9; this.count = 0; this.high = false; this.walking = false; this.samples = 0; }
  // a：扣掉重力的加速度（可能沒有）；g：含重力的加速度；beta、gamma：手機角度；angle：螢幕旋轉角度；dt：秒
  feed({ a, g, beta, gamma, angle = 0, dt }) {
    if (!g || g.x == null || beta == null || !(dt > 0)) return; dt = Math.min(dt, 0.1); this.t += dt; this.samples++;
    const b = beta * rad, c = gamma * rad, up = [-Math.cos(b) * Math.sin(c), Math.sin(b), Math.cos(b) * Math.cos(c)], dot = p => p.x * up[0] + p.y * up[1] + p.z * up[2];
    this.sign += (Math.sign(dot(g)) - this.sign) * Math.min(1, dt * 4 + (this.samples < 2 ? 1 : 0)); const s = this.sign < 0 ? -1 : 1; // iPhone 與 Android 的正負號相反，用重力方向自動校正
    const acc = a?.x != null ? { x: a.x * s, y: a.y * s, z: a.z * s } : { x: g.x * s - 9.81 * up[0], y: g.y * s - 9.81 * up[1], z: g.z * s - 9.81 * up[2] };
    const th = angle * rad, side = acc.x * Math.cos(th) - acc.y * Math.sin(th);
    // 側移：加速度累積成速度，同時慢慢歸零；傾斜：和剛才的角度比，慢慢歪著拿不算
    this.v = (this.v + side * dt) * Math.exp(-dt / MCFG.leak);
    const ux = up[0] * Math.cos(th) - up[1] * Math.sin(th), uy = up[0] * Math.sin(th) + up[1] * Math.cos(th), flat = Math.hypot(ux, uy);
    const roll = flat > 0.4 ? Math.atan2(-ux, uy) / rad : this.base ?? 0; this.base ??= roll; const turn = ((roll - this.base + 540) % 360) - 180; this.base += turn * (1 - Math.exp(-dt / MCFG.tiltLeak));
    this.score = this.v / MCFG.speed + turn / MCFG.tilt; this.peak = Math.abs(this.score) > Math.abs(this.peak) ? this.score : this.peak * Math.exp(-dt / 1.5);
    this.wait -= dt; const m = Math.abs(this.score);
    if (this.armed && m >= 1) { this.armed = false; this.wait = MCFG.rest; this.onDodge(this.score < 0 ? 'left' : 'right'); }
    else if (!this.armed && this.wait <= 0 && m < MCFG.rearm) this.armed = true;
    this.walk(dot(acc));
  }
  walk(vert) { // 走路會有規律的上下晃動；側身一兩下不會連續這麼多步
    if (!this.high && vert > MCFG.step) { this.high = true; const gap = this.t - this.last; if (gap >= MCFG.stepGap[0]) { this.count = gap <= MCFG.stepGap[1] ? this.count + 1 : 1; this.last = this.t; } } else if (vert < MCFG.step * 0.4) this.high = false;
    if (!this.walking && this.count >= MCFG.steps) { this.walking = true; this.onWalk(true); }
    if (this.t - this.last > MCFG.still) { this.count = 0; if (this.walking) { this.walking = false; this.onWalk(false); } }
  }
}

// AR 模式：手機知道自己在空間中的位置，直接量身體往左右移了多少，比加速度推算準。
export const LCFG = {
  side: 0.22,                  // 往旁邊移多少公尺算一次閃避
  follow: 1.5,                 // 秒；基準位置多久跟上身體，慢慢挪動不會觸發
  rest: 0.9, rearm: 0.45,      // 閃完要站回原位（分數降到這以下）才算下一次
  stay: 6,                     // 秒；閃完一直沒站回來，就改用現在的位置當基準
  leave: 1.5, back: 1.2,       // 離開起點多遠算走掉、走回多近算回來（公尺）
};
export class LeanLogic {
  constructor({ onDodge = () => {}, onWalk = () => {} } = {}) { this.onDodge = onDodge; this.onWalk = onWalk; this.base = null; this.score = 0; this.wait = 0; this.armed = true; this.walking = false; }
  // x、z：手機位置；rx、rz：鏡頭右方的水平方向；dt：秒
  feed({ x, z, rx, rz, dt }) {
    const len = Math.hypot(rx, rz); if (!(dt > 0) || !len) return; dt = Math.min(dt, 0.1); this.base ??= { x, z };
    this.score = ((x - this.base.x) * rx + (z - this.base.z) * rz) / len / LCFG.side;
    const k = this.armed ? 1 - Math.exp(-dt / LCFG.follow) : 0; this.base.x += (x - this.base.x) * k; this.base.z += (z - this.base.z) * k;
    this.wait -= dt; const m = Math.abs(this.score);
    if (this.armed && m >= 1) { this.armed = false; this.wait = LCFG.rest; this.held = 0; this.onDodge(this.score < 0 ? 'left' : 'right'); }
    else if (!this.armed && this.wait <= 0 && m < LCFG.rearm) this.armed = true;
    else if (!this.armed && (this.held += dt) > LCFG.stay) { this.armed = true; this.base = { x, z }; }
    const far = Math.hypot(x, z); // 起點是開始 AR 時站的位置
    if (!this.walking && far > LCFG.leave) { this.walking = true; this.onWalk(true); } else if (this.walking && far < LCFG.back) { this.walking = false; this.onWalk(false); }
  }
}
