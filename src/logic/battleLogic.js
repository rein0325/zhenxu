// 戰鬥邏輯：始皇的招式、分身的動作與傷害判定。不碰畫面，可以單獨測試。
// 座標同 spawnLogic：玩家在原點，公尺；yaw 的正前方是 (sin yaw, cos yaw)。

import { computeStats, CRIT_BONUS } from './gear.js';

// 分身的生命、攻擊、移速等數值不在這裡，由 gear.js 的裝備決定
export const BCFG = {
  arenaR: 6, bossR: 4.2, bossMinDist: 4.5, bossNear: 5.5, // 分身活動半徑、Boss 活動半徑、Boss 離玩家本人的最近距離；bossNear 是分身在場時的最近距離，讓始皇和玩家之間留得出路
  avatarMin: 3, bossSize: 0.4, // 分身離玩家本人的最近距離；Boss 的身體半徑比分身多出的部分（影響貼身距離與打不打得到）
  bossHp: 1300, phaseAt: [0.65, 0.3], phaseTime: 1.6, staggerTime: 2.6, staggerBonus: 1.5,
  bossSpeed: [1.9, 2.2, 2.5], gap: [1.0, 0.75, 0.55], // 各階段的走速、招式間隔
  hurtSafe: 0.6, stun: 0.25,
  roll: { time: 0.45, speed: 5, safe: 0.36, near: 3.2, perfect: 0.25 }, // near：離 Boss 多近時，側滾會繞著牠、往牠滾會從腳邊穿過去；perfect：翻滾後這段時間內剛好被打到，算完美閃避
  hop: { from: 0.03, to: 0.25, dist: 2 }, // 後躍、疾步：只有騰空這段時間會移動，落地就踩穩不動，才不會像溜冰
  slip: { from: 0.02, to: 0.34, dist: 1.3 }, // 左右閃身：先快後慢，橫跨一步
  rush: { time: 0.6, speed: 10 }, // 離太遠時按攻擊，先衝過去
  counter: { time: 3, hold: 0.6, power: 1.8 }, // 完美閃避後 time 秒內出手有加傷；從第一刀起算維持 hold 秒，快的武器可以多砍幾刀，才不會只對重武器有利
  buffer: 0.5,                    // 動作還沒做完就按下一個，先記住多久
  comboWindow: 0.5,
  lanes: 7, forgive: 0.08,
};

// 魔力：本體的資源，召喚分身、護盾、支援技能都用它。固定數值，不受裝備影響
export const MANA = { max: 100, regen: 2, hit: 1, dodge: 8, summon: 40, shield: 20 }; // 每秒回復、分身打中一下、本體閃避成功；召喚與護盾的花費
// 支援技能：分身在場時才能用；cd 是同一招再次使用的間隔
export const SKILLS = {
  heal: { name: '治癒', cost: 30, cd: 3, part: 0.3 },             // 分身回復的生命比例
  empower: { name: '附靈', cost: 25, cd: 14, time: 8, might: 0.3 }, // 分身攻擊加成與持續秒數
  bind: { name: '束縛', cost: 35, cd: 10, time: 2 },              // Boss 定身，正在出的招式會中斷
};
// 本體危機：分身倒下後，Boss 轉向鏡頭攻擊玩家本人，直到玩家存夠魔力重新召喚。玩家血量整場共用，不受裝備影響
export const CRISIS = {
  hp: 100, intro: 1.6, minDown: 6, dizzy: 3.2,    // Boss 走近的時間、倒下後最快幾秒能再召喚、分身回來時 Boss 暈眩的秒數
  warn: [1.6, 1.4, 1.25], gap: [1.0, 0.9, 0.8], dmg: [18, 20, 22], // 各階段的預警、間隔（身體要有時間擺回來）、傷害
  dodge: 0.7, late: 0.12,                         // 閃避的有效時間；late 是晚一點點也算的寬容
};

// warn：預警秒數；end：整招結束的時間；recover：收招破綻
export const MOVES = {
  sweep:   { name: '泰阿橫掃', warn: 0.9, end: 1.1, recover: 0.8, dmg: 18, r: 3.0, half: 1.3 },
  dash:    { name: '縮地突刺', warn: 0.8, end: 1.1, recover: 0.8, dmg: 20, w: 1.5 },
  leap:    { name: '天降皇威', warn: 1.1, end: 1.3, recover: 1.0, dmg: 24, r: 1.7 },
  rain:    { name: '十二金人・劍雨', warn: 0.85, recover: 1.0, dmg: 12, r: 0.55 },
  mercury: { name: '水銀江海', warn: 0.9, recover: 0.9, dmg: 16, speed: 3, width: 0.22, gap: 1.9 },
  army:    { name: '兵馬俑軍陣', warn: 1.3, recover: 0, dmg: 28, run: 1.0, gap: 1.7 },
};
const POOL = [['sweep', 'dash', 'leap'], ['sweep', 'dash', 'leap', 'rain', 'mercury'], ['sweep', 'dash', 'leap', 'rain', 'mercury', 'army']];
const OPENER = [null, 'rain', 'army']; // 進入新階段時，第一招固定用新招

// 閃避動作做到第 t 秒時移動了幾公尺
export const stepMoved = (style, t) => { const side = style === 'left' || style === 'right', H = side ? BCFG.slip : BCFG.hop, u = Math.min(1, Math.max(0, (t - H.from) / (H.to - H.from))); return H.dist * (side ? 1 - (1 - u) ** 2 : u); };
const PI = Math.PI, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));

// 點 p 此刻是否在招式的範圍內；forgive 是擦邊寬容（公尺），判定傷害時範圍比預警圈略小
export function hits(h, p, forgive = 0) {
  const dx = p.x - h.x, dz = p.z - h.z, d = Math.hypot(dx, dz);
  if (h.shape === 'circle') return d <= h.r - forgive;
  if (h.shape === 'fan') return d <= h.r - forgive && Math.abs(angle(Math.atan2(dx, dz) - h.yaw)) <= h.half;
  if (h.shape === 'ring') return Math.abs(d - ringRadius(h)) <= h.width;
  const along = dx * Math.sin(h.yaw) + dz * Math.cos(h.yaw), side = dx * Math.cos(h.yaw) - dz * Math.sin(h.yaw);
  if (Math.abs(side) > h.w / 2 - forgive || along < 0 || along > h.len) return false;
  return h.shape === 'rect' || Math.abs(along - laneFront(h)) <= 0.45; // lane：只有士兵所在的位置會受傷
}
export const ringRadius = h => Math.max(0, h.age - h.warn) * h.speed;
export const laneFront = h => clamp((h.age - h.warn) / h.active, 0, 1) * h.len;

export class BattleLogic {
  constructor({ dir, boss, avatar, stats = computeStats(), center = 5, bossMax = Infinity, avatarMax = bossMax, rng = Math.random, onEvent = () => {} }) {
    this.bossMax = bossMax; this.avatarMax = avatarMax; // 離玩家最遠多少，才不會走進台座裡，或遠到看不清楚
    this.bossNear = clamp(bossMax - 1.5, BCFG.bossMinDist, BCFG.bossNear); // 台座很近時場地本來就淺，不硬把 Boss 往後推
    this.stats = stats; this.rng = rng; this.onEvent = onEvent; this.dir = dir; this.yawOut = Math.atan2(dir.x, dir.z);
    this.center = { x: dir.x * center, z: dir.z * center };
    this.boss = { ...boss, y: 0, hp: BCFG.bossHp, yaw: 0, state: 'idle', t: -0.6, move: null, dur: 0 };
    this.avatar = { ...avatar, hp: stats.hp, yaw: 0, state: 'move', t: 0, safe: 0, rollCd: 0, combo: 0, comboT: 0, struck: false, moving: false, rush: 0, want: 0, step: null, counter: 0, path: null, side: 1, style: 'roll' };
    this.boss.yaw = yawTo(this.boss, this.avatar); this.avatar.yaw = yawTo(this.avatar, this.boss);
    this.hazards = []; this.phase = 0; this.next = null; this.last = null; this.time = 0; this.deaths = 0; this.over = false; this.lost = false; this.id = 0;
    this.player = { hp: CRISIS.hp, mana: MANA.max - MANA.summon, act: null, actT: 9, shield: false }; this.crisis = null; // 開場召喚分身已花掉一次魔力；act：'left'、'right'
    this.cds = { heal: 0, empower: 0, bind: 0 }; this.buff = 0;
  }

  get bossProgress() { return this.boss.dur ? clamp(this.boss.t / this.boss.dur, 0, 1) : 0; }
  keepAvatar(p) {
    const r = Math.hypot(p.x, p.z), want = Math.max(BCFG.avatarMin, Math.min(this.avatarMax, r)); if (r > 0 && want !== r) { p.x *= want / r; p.z *= want / r; } // 不貼到鏡頭、不走進台座
    const d = dist(p, this.center); if (d > BCFG.arenaR) { const k = BCFG.arenaR / d; p.x = this.center.x + (p.x - this.center.x) * k; p.z = this.center.z + (p.z - this.center.z) * k; } return p; }
  keepBoss(p) {
    const d = dist(p, this.center); if (d > BCFG.bossR) { const k = BCFG.bossR / d; p.x = this.center.x + (p.x - this.center.x) * k; p.z = this.center.z + (p.z - this.center.z) * k; }
    const r = Math.hypot(p.x, p.z); const want = Math.max(this.bossNear, Math.min(this.bossMax, r)); if (want !== r) { p.x *= want / r; p.z *= want / r; }
    return p;
  }

  // ---- 分身 ----
  attack() {
    const a = this.avatar; if (this.over) return false;
    if (a.state !== 'move') { if (a.state !== 'down') a.want = BCFG.buffer; return false; } // 還在動作中：先記住，做完就接著打
    a.want = 0; a.rush = BCFG.rush.time; a.combo = a.comboT > 0 ? (a.combo + 1) % this.stats.combo.length : 0;
    a.state = 'attack'; a.t = 0; a.struck = false; a.yaw = yawTo(a, this.boss); this.onEvent('swing', a.combo); return true;
  }
  roll(mx = 0, mz = 0) {
    const a = this.avatar; if (this.over || a.rollCd > 0 || !['move', 'attack'].includes(a.state)) return false;
    a.rollCd = this.stats.rollCd; a.safe = Math.max(a.safe, BCFG.roll.safe); this.startRoll(Math.hypot(mx, mz) > 0.1 ? Math.atan2(mx, mz) : yawTo(this.boss, a)); a.clean = true; return true; // 沒推搖桿就往後閃
  }
  // 滑動操控的移動：隨時能滑，但只有冷卻好的時候才無敵；連滑躲不掉攻擊，要看準時機
  step(mx, mz) {
    const a = this.avatar; if (this.over || a.state === 'down') return false;
    if (!['move', 'attack'].includes(a.state)) { a.step = { x: mx, z: mz, t: BCFG.buffer }; return false; }
    a.step = null; if (a.rollCd > 0) { this.startRoll(Math.atan2(mx, mz)); return true; }
    return this.roll(mx, mz);
  }
  startRoll(yaw) {
    const a = this.avatar, b = this.boss, R = BCFG.roll, d = dist(a, b), gap = this.gap, off = angle(yaw - yawTo(a, b)), close = d < R.near && b.y < 0.6;
    Object.assign(a, { state: 'roll', t: 0, yaw, want: 0, perfect: false, clean: false, from: { x: a.x, z: a.z }, path: { speed: R.speed, yaw } });
    // 動作：只有從 Boss 腳邊穿過去才翻滾；左右是閃身、往後是後躍、離得遠往前是疾步。除了翻滾和疾步，都一直面向 Boss
    a.style = Math.abs(off) < 0.87 ? (close ? 'roll' : 'dash') : Math.abs(off) < 2.27 ? (off > 0 ? 'left' : 'right') : 'back';
    if (close && Math.abs(off) < 0.87) { const side = d * Math.sin(off), len = d * Math.cos(off) + Math.sqrt(Math.max(0, gap * gap - side * side)) + 0.15; a.path.speed = Math.max(R.speed, len / R.time); } // 往 Boss 滾：從腳邊穿到另一側
    else if (close && Math.abs(off) < 2.27) a.path = { yaw, speed: R.speed, x: b.x, z: b.z, r: Math.max(d, gap + 0.05), at: yawTo(b, a), dir: -Math.sign(off) }; // 往旁邊滾：保持距離繞著牠走
    this.onEvent('roll');
  }
  get gap() { return 0.75 + BCFG.bossSize; }
  // 不會被 Boss 的身體卡住：擠在牠和場邊之間時，沿著牠身邊找最近的空位
  settle(a) {
    const b = this.boss, gap = this.gap; this.keepAvatar(a); if (b.y >= 0.6 || dist(a, b) >= gap - 1e-6) return;
    const y = dist(a, b) > 0.01 ? yawTo(b, a) : this.yawOut + Math.PI;
    for (let k = 0; k <= 32; k++) { const t = y + (k % 2 ? a.side : -a.side) * Math.ceil(k / 2) * PI / 16, p = { x: b.x + Math.sin(t) * gap, z: b.z + Math.cos(t) * gap }, q = this.keepAvatar({ ...p }); if (dist(p, q) < 1e-6) { a.x = p.x; a.z = p.z; return; } }
  }
  updateAvatar(dt, input) {
    const a = this.avatar, b = this.boss, S = this.stats, go = (yaw, v) => { a.x += Math.sin(yaw) * v * dt; a.z += Math.cos(yaw) * v * dt; };
    a.t += dt; a.safe = Math.max(0, a.safe - dt); a.rollCd = Math.max(0, a.rollCd - dt); a.comboT = Math.max(0, a.comboT - dt); a.want = Math.max(0, a.want - dt); a.counter = Math.max(0, a.counter - dt); if (a.step && (a.step.t -= dt) <= 0) a.step = null; a.moving = false; a.pace = 0;
    if (a.state === 'down') return;
    if (a.state === 'move' && a.step) this.step(a.step.x, a.step.z); else if (a.state === 'move' && a.want > 0) this.attack();
    if (a.state === 'move') {
      const m = Math.min(1, Math.hypot(input.x, input.z));
      if (m > 0.1) { a.yaw = Math.atan2(input.x, input.z); a.pace = S.speed * m; const to = yawTo(a, b), off = angle(a.yaw - to); go(a.yaw, a.pace); a.moving = true;
        if (dist(a, b) < this.gap && b.y < 0.6 && Math.abs(off) < PI / 2) { if (Math.abs(off) > 0.05) a.side = -Math.sign(off); const t = to + PI + a.side * a.pace * dt / this.gap; a.x = b.x + Math.sin(t) * this.gap; a.z = b.z + Math.cos(t) * this.gap; } // 撞到 Boss：全速沿著牠身邊滑過去
      }
    } else if (a.state === 'roll') {
      const P = a.path; const v = a.style === 'roll' ? P.speed : (stepMoved(a.style, a.t) - stepMoved(a.style, a.t - dt)) / dt; if (P.r) { P.at += P.dir * v * dt / P.r; a.x = P.x + Math.sin(P.at) * P.r; a.z = P.z + Math.cos(P.at) * P.r; } else go(P.yaw, v);
      a.yaw = a.style === 'roll' || a.style === 'dash' ? P.yaw : yawTo(a, b);
      if (a.t >= BCFG.roll.time) a.state = 'move';
    } else if (a.state === 'attack' && a.rush > 0 && b.y < 0.6 && dist(a, b) - BCFG.bossSize > S.range * 0.9) { // 先衝到打得到的距離再揮
      a.rush -= dt; a.t = 0; a.yaw = yawTo(a, b); a.pace = BCFG.rush.speed; go(a.yaw, a.pace);
    } else if (a.state === 'attack') {
      a.rush = 0;
      if (a.t < S.hitAt && dist(a, b) - BCFG.bossSize > S.range * 0.63) go(a.yaw, 2.5); // 小踏步貼近
      if (!a.struck && a.t >= S.hitAt) { a.struck = true; if (dist(a, b) - BCFG.bossSize <= S.range && b.y < 0.6) { const crit = this.rng() < S.crit; this.gain(MANA.hit); const back = a.counter > 0 ? BCFG.counter.power : 1; a.counter = Math.min(a.counter, BCFG.counter.hold); this.hurtBoss(S.atk * S.combo[a.combo] * back * (crit ? CRIT_BONUS : 1) * (this.buff > 0 ? 1 + SKILLS.empower.might : 1), crit || back > 1); } }
      if (a.t >= S.time) { a.state = 'move'; a.comboT = BCFG.comboWindow; }
    } else if (a.state === 'hurt' && a.t >= BCFG.stun) a.state = 'move';
    if (a.state === 'roll') this.keepAvatar(a); else this.settle(a);
  }
  hurtAvatar(h) {
    const a = this.avatar; if (a.safe > 0 || a.state === 'down') return;
    a.hp = Math.max(0, a.hp - Math.max(1, Math.round(h.dmg * (1 - this.stats.guard)))); a.safe = BCFG.hurtSafe; a.t = 0; h.landed = true;
    if (a.hp === 0) { a.state = 'down'; this.deaths++; this.hazards = []; this.buff = 0; this.setBoss('crisis', 0); this.crisis = { atk: null, wait: CRISIS.intro, last: null, same: 0 }; Object.assign(this.player, { act: null, actT: 9, shield: false }); this.onEvent('down'); }
    else { a.state = 'hurt'; this.onEvent('hurt', h); }
  }

  // ---- 魔力與支援技能 ----
  gain(n) { this.player.mana = Math.min(MANA.max, this.player.mana + n); }
  canUse(name) {
    const a = this.avatar, b = this.boss, K = SKILLS[name]; if (this.over || a.state === 'down' || this.cds[name] > 0 || this.player.mana < K.cost) return false;
    return name === 'heal' ? a.hp < this.stats.hp : name === 'bind' ? ['idle', 'cast', 'recover'].includes(b.state) && b.y < 0.1 : true; // 沒受傷不能補；跳在空中、換階段、已經暈眩時綁不住
  }
  use(name) {
    if (!this.canUse(name)) return false; const K = SKILLS[name], a = this.avatar; this.player.mana -= K.cost; this.cds[name] = K.cd;
    if (name === 'heal') { const n = Math.min(this.stats.hp - a.hp, Math.round(this.stats.hp * K.part)); a.hp += n; this.onEvent('heal', n); }
    if (name === 'empower') { this.buff = K.time; this.onEvent('empower'); }
    if (name === 'bind') { this.hazards = []; this.setBoss('bound', K.time); this.onEvent('bind'); }
    return true;
  }

  // ---- 本體危機 ----
  dodge(dir) { const p = this.player; if (!this.crisis || this.over || p.actT < CRISIS.dodge) return false; p.act = dir; p.actT = 0; this.onEvent('dodging', dir); return true; }
  get canShield() { const p = this.player; return !!this.crisis && !this.over && !p.shield && p.mana >= MANA.shield; }
  shield() { if (!this.canShield) return false; this.player.mana -= MANA.shield; this.player.shield = true; this.onEvent('shield'); return true; } // 留到擋下一次攻擊，或分身回來為止
  get summonWait() { return Math.max(0, CRISIS.minDown - this.avatar.t); }
  get canResummon() { return !!this.crisis && !this.over && this.summonWait === 0 && this.player.mana >= MANA.summon; }
  resummon() {
    if (!this.canResummon) return false; const a = this.avatar, b = this.boss, to = this.keepBoss({ x: b.x, z: b.z }); this.player.mana -= MANA.summon; this.player.shield = false; this.crisis = null; this.setBoss('stagger', CRISIS.dizzy); this.knock = { from: { x: b.x, z: b.z }, to }; // 分身回來時把 Boss 擊退回戰場
    Object.assign(a, { hp: this.stats.hp, state: 'move', t: 0, safe: 1.5, rollCd: 0 }, this.keepAvatar({ x: to.x - this.dir.z * 1.2, z: to.z + this.dir.x * 1.2 })); a.yaw = yawTo(a, to); this.onEvent('revive'); return true;
  }
  updateCrisis(dt) {
    const c = this.crisis, b = this.boss, p = this.player, ph = this.phase; p.actT += dt;
    const to = { x: this.dir.x * BCFG.bossMinDist, z: this.dir.z * BCFG.bossMinDist }, d = dist(b, to), step = Math.min(d, 3.2 * dt); // 走出戰場，直接到玩家面前
    b.moving = d > 0.05; if (d > 0) { b.x += (to.x - b.x) / d * step; b.z += (to.z - b.z) / d * step; }
    b.yaw += angle(Math.atan2(-b.x, -b.z) - b.yaw) * Math.min(1, dt * 6);
    if (!c.atk) {
      c.wait -= dt; if (c.wait > 0) return;
      const kinds = ['any', 'left', 'right'].filter(k => !(k === c.last && c.same >= 1)), kind = kinds[Math.floor(this.rng() * kinds.length)]; // 同一種最多連續兩次。any：直劈，往哪邊閃都可以；left、right：橫掃，要閃的方向
      c.same = kind === c.last ? c.same + 1 : 0; c.last = kind; c.atk = { kind, age: 0, warn: CRISIS.warn[ph] }; this.onEvent('aim', kind); return;
    }
    const A = c.atk; A.age += dt; if (A.age < A.warn) return;
    const ok = p.act && p.actT <= CRISIS.dodge && (A.kind === 'any' || p.act === A.kind);
    if (!ok && !p.shield && A.age < A.warn + CRISIS.late) return;
    c.atk = null; c.wait = CRISIS.gap[ph];
    if (ok) { this.gain(MANA.dodge); this.onEvent('dodged', p.act); return; }
    if (p.shield) { p.shield = false; this.onEvent('shielded'); return; }
    p.hp = Math.max(0, p.hp - CRISIS.dmg[ph]); this.onEvent('playerHit', CRISIS.dmg[ph]);
    if (p.hp === 0) { this.over = this.lost = true; this.crisis = null; this.setBoss('taunt', 9); this.onEvent('lose'); }
  }

  // ---- 始皇 ----
  setBoss(state, dur, move = null) { Object.assign(this.boss, { state, dur, move, t: 0 }); if (state !== 'cast') this.boss.y = 0; }
  hurtBoss(dmg, crit = false) {
    const b = this.boss; if (b.state === 'phase' || this.over) return;
    const n = Math.round(dmg * (b.state === 'stagger' ? BCFG.staggerBonus : 1));
    b.hp = Math.max(0, b.hp - n); this.onEvent('bossHit', { dmg: n, crit });
    if (b.hp === 0) { this.over = true; this.hazards = []; this.setBoss('dead', 2.5); this.onEvent('win'); return; }
    if (this.phase < 2 && b.hp / BCFG.bossHp <= BCFG.phaseAt[this.phase]) { // 換階段：清場、怒吼、下一招用新招
      this.phase++; this.hazards = []; this.next = OPENER[this.phase]; this.setBoss('phase', BCFG.phaseTime); this.onEvent('phase', this.phase);
    }
  }
  choose() {
    if (this.next) { const n = this.next; this.next = null; return n; }
    const d = dist(this.boss, this.avatar);
    const list = POOL[this.phase].filter(m => m !== this.last && !(m === 'sweep' && d > MOVES.sweep.r) && !(m === 'dash' && d < 1.6));
    return list[Math.floor(this.rng() * list.length)];
  }
  addHazard(o) { this.hazards.push({ id: ++this.id, age: -(o.delay || 0), active: 0.15, landed: false, ...o }); }

  cast(name) {
    const M = MOVES[name], b = this.boss, a = this.avatar, base = { move: name, warn: M.warn, dmg: M.dmg };
    b.yaw = yawTo(b, a); this.last = name; let end = M.end;
    if (name === 'sweep') this.addHazard({ ...base, shape: 'fan', x: b.x, z: b.z, yaw: b.yaw, r: M.r, half: M.half });
    if (name === 'dash') {
      const len = dist(b, a) + 0.9, to = this.keepBoss({ x: b.x + Math.sin(b.yaw) * len, z: b.z + Math.cos(b.yaw) * len });
      b.from = { x: b.x, z: b.z }; b.to = to;
      this.addHazard({ ...base, shape: 'rect', x: b.x, z: b.z, yaw: b.yaw, w: M.w, len: len + 0.3, active: 0.2 }); // 劍尖會刺到 Boss 停步處之外
    }
    if (name === 'leap') {
      b.from = { x: b.x, z: b.z }; b.to = this.keepBoss({ x: a.x, z: a.z });
      this.addHazard({ ...base, shape: 'circle', x: b.to.x, z: b.to.z, r: M.r });
    }
    if (name === 'rain') { const n = this.phase >= 2 ? 12 : 8, gap = this.phase >= 2 ? 0.3 : 0.36; b.rain = { n, gap, sent: 0 }; end = n * gap + M.warn; }
    if (name === 'mercury') {
      const n = this.phase >= 2 ? 3 : 2, active = BCFG.arenaR * 2 / M.speed;
      for (let i = 0; i < n; i++) this.addHazard({ ...base, shape: 'ring', x: b.x, z: b.z, speed: M.speed, width: M.width, active, delay: i * M.gap });
      end = M.warn + (n - 1) * M.gap + 0.6;
    }
    if (name === 'army') {
      // 七條通道留兩條安全；安全通道就在分身（或上一波）隔壁，保證跑得到
      const w = BCFG.arenaR * 2 / BCFG.lanes, right = { x: Math.cos(this.yawOut), z: -Math.sin(this.yawOut) };
      let near = clamp(Math.floor(((a.x - this.center.x) * right.x + (a.z - this.center.z) * right.z + BCFG.arenaR) / w), 0, BCFG.lanes - 1);
      for (let v = 0; v < 2; v++) {
        const opts = Array.from({ length: BCFG.lanes - 1 }, (_, i) => i).filter(i => Math.min(Math.abs(i - near), Math.abs(i + 1 - near)) <= 1 && i !== near && i + 1 !== near);
        const safe = opts[Math.floor(this.rng() * opts.length)];
        for (let i = 0; i < BCFG.lanes; i++) if (i !== safe && i !== safe + 1) {
          const s = (i + 0.5) * w - BCFG.arenaR, f = BCFG.arenaR, len = f + Math.min(f, Math.hypot(this.center.x, this.center.z) - 2); // 士兵停在玩家面前 2 公尺，不衝到鏡頭上
          this.addHazard({ ...base, shape: 'lane', x: this.center.x + right.x * s + this.dir.x * f, z: this.center.z + right.z * s + this.dir.z * f, yaw: this.yawOut + Math.PI, w, len, active: M.run, delay: v * M.gap });
        }
        near = safe;
      }
      end = M.warn + M.gap + M.run;
    }
    this.setBoss('cast', end, name); this.onEvent('cast', name);
  }

  updateBoss(dt) {
    const b = this.boss, a = this.avatar; b.t += dt;
    if (b.state === 'crisis') this.updateCrisis(dt); else this.moveBoss(dt, a);
    const r = Math.hypot(b.x, b.z), low = this.crisis || this.knock ? BCFG.bossMinDist : this.bossNear; if (r > 0 && r < low) { b.x *= low / r; b.z *= low / r; } // Boss 走直線橫越場地時，不能切到玩家面前
  }
  moveBoss(dt, a) {
    const b = this.boss;
    if (this.knock) { const { from, to } = this.knock, k = 1 - (1 - Math.min(1, b.t / 0.35)) ** 3; b.x = from.x + (to.x - from.x) * k; b.z = from.z + (to.z - from.z) * k; if (k >= 1) this.knock = null; }
    if (b.state === 'idle') {
      const want = yawTo(b, a); b.yaw += angle(want - b.yaw) * Math.min(1, dt * 6); b.moving = false;
      if (dist(b, a) > 2) { const x = b.x, z = b.z; b.x += Math.sin(want) * BCFG.bossSpeed[this.phase] * dt; b.z += Math.cos(want) * BCFG.bossSpeed[this.phase] * dt; this.keepBoss(b); b.moving = Math.hypot(b.x - x, b.z - z) > dt * 0.3; }
      if (b.t >= BCFG.gap[this.phase]) this.cast(this.choose());
    } else if (b.state === 'cast') {
      const M = MOVES[b.move];
      if (b.move === 'dash') { const k = clamp((b.t - M.warn) / 0.2, 0, 1); b.x = b.from.x + (b.to.x - b.from.x) * k; b.z = b.from.z + (b.to.z - b.from.z) * k; }
      if (b.move === 'leap') { const k = clamp((b.t - 0.3) / (M.warn - 0.3), 0, 1); b.x = b.from.x + (b.to.x - b.from.x) * k; b.z = b.from.z + (b.to.z - b.from.z) * k; b.y = Math.sin(Math.PI * k) * 2.2; }
      if (b.move === 'rain') while (b.rain.sent < b.rain.n && b.t >= b.rain.sent * b.rain.gap) {
        const i = b.rain.sent++, off = i % 3 === 0 ? 0 : 0.4 + this.rng(), an = this.rng() * Math.PI * 2; // 每三把有一把直接瞄準分身
        this.addHazard({ move: 'rain', warn: M.warn, dmg: M.dmg, shape: 'circle', r: M.r, active: 0.06, ...this.keepAvatar({ x: a.x + Math.cos(an) * off, z: a.z + Math.sin(an) * off }) });
      }
      if (b.t >= b.dur) { if (b.move === 'army') { this.setBoss('stagger', BCFG.staggerTime); this.onEvent('stagger'); } else this.setBoss('recover', M.recover, b.move); }
    } else if (b.t >= b.dur && b.state !== 'dead') this.setBoss('idle', 0);
  }

  update(dt, input = { x: 0, z: 0 }) {
    this.time += dt;
    if (this.over) { this.boss.t += dt; this.avatar.t += dt; this.avatar.moving = false; return; }
    this.gain(MANA.regen * dt); this.buff = Math.max(0, this.buff - dt); for (const k in this.cds) this.cds[k] = Math.max(0, this.cds[k] - dt);
    this.updateAvatar(dt, input); this.updateBoss(dt); if (this.over) return;
    for (const h of [...this.hazards]) {
      const was = h.age; h.age += dt;
      if (was < h.warn && h.age >= h.warn) this.onEvent('strike', h);
      const v = this.avatar; if (h.age >= h.warn && !h.landed && v.state === 'roll' && !v.perfect && v.safe > 0 && v.t <= BCFG.roll.perfect && hits(h, v.from)) { v.perfect = true; v.counter = BCFG.counter.time; this.onEvent('perfect'); }
      if (h.age >= h.warn && !h.landed && hits(h, this.avatar, h.shape === 'lane' ? 0 : BCFG.forgive)) { // 通道彼此相鄰，套寬容會留下死角
        if (h.shape === 'ring' && this.avatar.state === 'roll' && this.avatar.clean) { h.landed = true; this.onEvent('dodge'); } // 整個翻滾都算跳過水銀；翻滾穿過一次，這圈就算躲過
        else this.hurtAvatar(h);
      }
    }
    this.hazards = this.hazards.filter(h => h.age < h.warn + h.active);
  }
}
