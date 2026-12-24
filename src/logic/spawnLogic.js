// 怪物生成邏輯：只管狀態、時間與位置，不碰畫面，可以單獨測試。
// 座標依角色 SOP：Y 朝上、公尺、角色面向 +Z。玩家固定站在原點。

export const CFG = {
  eyeHeight: 1.4,        // 手機離地高度（假設值）
  minDist: 5, maxDist: 12, // 台座可放置的距離
  maxTop: 5,             // 台座最高
  stopDist: 4.2,         // Boss 停下的距離；太近時 3.4 公尺高的臉會出鏡
  landMin: 4.6, landMax: 6,
  stalkSpeed: 0.9,       // 逼近速度（公尺/秒）
  leapArc: 0.5,
  feintAfter: 6,         // 對峙多久沒召喚，Boss 就揮一次威嚇攻擊
  time: { omen: 1.8, emerge: 1.6, lockon: 1.0, leap: 0.9, land: 0.7, roar: 1.4, feint: 1.6, arrive: 1.0 },
};

// 玩家沒看著 Boss 時，這些狀態會停住等玩家，避免錯過演出
const NEEDS_GAZE = new Set(['omen', 'emerge', 'lockon', 'roar', 'feint']);
const NEXT = { omen: 'emerge', emerge: 'lockon', lockon: 'leap', leap: 'land', land: 'stalk', roar: 'faceoff', feint: 'faceoff', arrive: 'ready' };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;

export class SpawnLogic {
  constructor(onEvent = () => {}) { this.onEvent = onEvent; this.reset(); }

  reset() {
    this.state = 'placeBase';
    this.t = 0; this.elapsed = 0; this.waited = 0; this.feints = 0;
    this.paused = false; this.waiting = false;
    this.dir = { x: 0, z: -1 }; this.pedestal = null; this.dist = 0; this.y = 0;
    this.avatar = null;
    this.onEvent('placeBase', this);
  }

  placeBase({ x, z }) {
    if (this.state !== 'placeBase') return { ok: false, reason: 'state' };
    const d = Math.hypot(x, z);
    if (!(d >= CFG.minDist)) return { ok: false, reason: 'near' };
    if (d > CFG.maxDist) return { ok: false, reason: 'far' };
    this.dir = { x: x / d, z: z / d };
    this.pedestal = { dist: d, top: 0 };
    this.dist = d; this.y = 0;
    this.go('placeTop');
    return { ok: true };
  }

  placeTop(h) {
    if (this.state !== 'placeTop') return { ok: false, reason: 'state' };
    if (!(h <= CFG.maxTop)) return { ok: false, reason: 'high' };
    this.pedestal.top = h < 0.3 ? 0 : h; // 太矮就當成從地面出現
    this.y = this.pedestal.top;
    this.go('omen');
    return { ok: true };
  }

  get canSummon() { return !this.paused && (this.state === 'faceoff' || this.state === 'feint'); }

  summon() {
    if (!this.canSummon) return false;
    this.knockTo = Math.min(this.pedestal.dist - 0.5, 6.5); // 擊退到戰場裡，離玩家遠一點才看得清楚地上的攻擊範圍
    this.avatar = { dist: this.knockTo - 1.7, side: 0.8 };
    this.go('arrive');
    return true;
  }

  setPaused(v) { this.paused = v; }

  // 沒有台座時後面沒有牆，只限制別遠到看不清楚
  get limits() { const { dist, top } = this.pedestal; return top > 0 ? { bossMax: dist - 0.4, avatarMax: dist - 0.4 } : { bossMax: 9, avatarMax: 10.5 }; }
  get arenaDist() { return this.pedestal.top > 0 ? Math.min(this.pedestal.dist - 0.5, 7) : 7; } // 戰場中心離玩家的距離
  get landDist() { return clamp(this.pedestal.dist * 0.65, CFG.landMin, CFG.landMax); }
  get progress() { const d = CFG.time[this.state]; return d ? clamp(this.t / d, 0, 1) : 0; }
  get boss() {
    return { x: this.dir.x * this.dist, y: this.y, z: this.dir.z * this.dist, yaw: Math.atan2(-this.dir.x, -this.dir.z) };
  }

  go(s) { this.state = s; this.t = 0; this.onEvent(s, this); }

  // seen：Boss 目前是否在玩家畫面內
  update(dt, seen) {
    if (this.paused || this.state === 'placeBase' || this.state === 'placeTop' || this.state === 'ready') { this.waiting = false; return; }
    if (this.state !== 'arrive') this.elapsed += dt;
    this.waiting = NEEDS_GAZE.has(this.state) && !seen;
    if (this.waiting) { this.waited += dt; return; }
    this.t += dt;
    const p = this.progress;

    if (this.state === 'leap') {
      const { dist, top } = this.pedestal;
      this.dist = lerp(dist, this.landDist, p);
      this.y = lerp(top, 0, p * p) + Math.sin(Math.PI * p) * CFG.leapArc;
    } else if (this.state === 'stalk') {
      // 就算玩家轉開視線，Boss 仍會逼近，但絕不越過 stopDist
      this.dist = Math.max(CFG.stopDist, this.dist - CFG.stalkSpeed * dt);
      if (this.dist <= CFG.stopDist) this.go('roar');
      return;
    } else if (this.state === 'faceoff') {
      if (this.t >= CFG.feintAfter && seen) { this.feints++; this.go('feint'); }
      return;
    } else if (this.state === 'arrive') {
      this.dist = lerp(CFG.stopDist, this.knockTo, 1 - (1 - p) ** 3);
    }
    if (p >= 1) {
      if (this.state === 'leap') { this.y = 0; this.dist = this.landDist; }
      this.go(NEXT[this.state]);
    }
  }
}
