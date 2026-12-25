import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStats } from '../src/logic/gear.js';
import { BattleLogic, BCFG, CRISIS, MANA, SKILLS, MOVES, hits } from '../src/logic/battleLogic.js';

const DT = 1 / 60;
const seeded = s => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const make = (seed = 1, o = {}) => { const log = []; const g = new BattleLogic({ dir: { x: 0, z: -1 }, boss: { x: 0, z: -5.5 }, avatar: { x: 0.5, z: -3.8 }, rng: seeded(seed), onEvent: (n, d) => log.push([n, d]), ...o }); return { g, log }; };

// 危機時的玩家：每招有 skill 的機率在命中前 0.3 秒往對的方向閃；能召喚就召喚
function defend(g, skill, R, back = true) { const A = g.crisis?.atk; if (back) g.resummon(); if (!A || !g.crisis || A.warn - A.age > 0.3) return; if (A.plan === undefined) A.plan = R() < skill; if (A.plan && !A.used) A.used = g.dodge(A.kind === 'any' ? 'left' : A.kind); }
// 模擬玩家：預警出現 0.3 秒後才反應，挑一個走得到的安全方向；水銀波和走不掉的招式用翻滾
function bot(g, fight) {
  const a = g.avatar, b = g.boss, seen = g.hazards.filter(h => h.age > 0.3);
  const risk = (vx, vz) => {
    let r = 0;
    for (const h of seen) {
      if (h.shape === 'ring') continue;
      for (const lead of h.age < h.warn ? [h.warn - h.age, h.warn - h.age + h.active] : [0, 0.15, 0.3]) {
        const p = g.keepAvatar({ x: a.x + vx * lead, z: a.z + vz * lead });
        if (hits(h.shape === 'lane' ? { ...h, shape: 'rect' } : h, p)) r += 1 / (0.2 + lead);
      }
    }
    return r;
  };
  const toBoss = Math.atan2(b.x - a.x, b.z - a.z), d = Math.hypot(b.x - a.x, b.z - a.z);
  let best = { x: 0, z: 0 }, low = risk(0, 0);
  if (low > 0) for (let i = 0; i < 16; i++) { const y = i / 16 * Math.PI * 2, v = { x: Math.sin(y), z: Math.cos(y) }, r = risk(v.x * g.stats.speed, v.z * g.stats.speed); if (r < low - 1e-6) { low = r; best = v; } }
  const ring = seen.find(h => h.shape === 'ring' && h.age > h.warn && (q => q > 0 && q < 0.45)(Math.hypot(a.x - h.x, a.z - h.z) - (h.age - h.warn) * h.speed));
  const soon = seen.some(h => h.shape !== 'ring' && h.age < h.warn && h.warn - h.age < 0.1 && hits(h.shape === 'lane' ? { ...h, shape: 'rect' } : h, a));
  if (ring) g.roll(-Math.sin(Math.atan2(a.x - ring.x, a.z - ring.z)), -Math.cos(Math.atan2(a.x - ring.x, a.z - ring.z)));
  else if (soon) g.roll(best.x, best.z);
  else if (fight && low === 0 && !seen.length) { if (d - BCFG.bossSize < g.stats.range + 1) g.attack(); else best = { x: Math.sin(toBoss), z: Math.cos(toBoss) }; }
  return best;
}

// 只用「點」和「滑」的玩家：命中前 lead 秒內才滑，往八個方向裡最安全的滑；沒事就一直點
const risky = (g, p, soon) => g.hazards.filter(h => h.age > 0.3 && h.shape !== 'ring' && h.warn - h.age < soon).reduce((n, h) => n + (hits(h.shape === 'lane' ? { ...h, shape: 'rect' } : h, p) ? 1 : 0), 0);
function swiper(g, R, { early = 0.35, blind = 0, fight = true } = {}) {
  const a = g.avatar, b = g.boss; if (a.state === 'down') return;
  for (const h of g.hazards) h.plan ??= R() < blind ? -1 : 0.03 + R() * (early - 0.03);
  const now = g.hazards.some(h => h.plan > 0 && h.age > 0.3 && (h.shape === 'ring' ? h.age > h.warn && (q => q > 0 && q < h.plan * h.speed + h.width)(Math.hypot(a.x - h.x, a.z - h.z) - (h.age - h.warn) * h.speed) && !h.landed : h.age < h.warn + h.active && h.warn - h.age < h.plan && hits(h.shape === 'lane' ? { ...h, shape: 'rect' } : h, a)));
  const wave = g.hazards.find(h => h.shape === 'ring' && h.plan > 0 && !h.landed && (q => q > 0 && q < h.plan * h.speed + h.width)(Math.hypot(a.x - h.x, a.z - h.z) - (h.age - h.warn) * h.speed));
  if (now && wave && a.state !== 'roll') g.step(wave.x - a.x, wave.z - a.z); // 水銀要迎著跳過去
  else if (now && a.state !== 'roll') {
    let best = null, low = 1e9; const to = Math.atan2(b.x - a.x, b.z - a.z);
    for (let i = 0; i < 8; i++) { const y = to + i * Math.PI / 4, t = { x: Math.sin(y), z: Math.cos(y) }, sim = Object.assign(Object.create(BattleLogic.prototype), g, { avatar: { ...a, rollCd: 1 }, onEvent() {}, hazards: [] }); sim.step(t.x, t.z); for (let k = 0; k < 28; k++) sim.updateAvatar(DT, { x: 0, z: 0 }); const r = risky(g, sim.avatar, 9) + (i === 0 ? 0.2 : 0) + R() * 0.1; if (r < low) { low = r; best = t; } }
    g.step(best.x, best.z);
  } else if (fight && !now && !risky(g, a, 0.6)) g.attack();
}

test('每一招都躲得掉：反應 0.3 秒的玩家在各種站位下幾乎不受傷', () => {
  for (const name of Object.keys(MOVES)) {
    let hit = 0; const N = 120;
    for (let s = 0; s < N; s++) {
      const R = seeded(s + 99), an = R() * 6.28, r = R() * 2.4, { g } = make(s, { avatar: { x: Math.cos(an) * r, z: -5 + Math.sin(an) * r } });
      g.phase = 2; g.cast(name); g.hurtBoss = () => {};
      while (g.boss.state === 'cast' || g.hazards.length) { if (!['cast'].includes(g.boss.state)) g.boss.t = 0; g.update(DT, bot(g, false)); }
      if (g.avatar.hp < g.stats.hp || g.deaths) hit++;
    }
    console.log(`  ${MOVES[name].name}：${N} 次中被打到 ${hit} 次`);
    assert.ok(hit / N <= 0.08, `${name} ${hit}/${N}`);
  }
});
test('站著不動，每一招都會受傷', () => {
  for (const name of Object.keys(MOVES)) {
    let hit = 0;
    for (let s = 0; s < 30; s++) { const { g } = make(s); g.phase = 1; g.cast(name); for (let t = 0; t < 6 && !hit; t += DT) { g.update(DT); if (g.avatar.hp < 100) hit++; } }
    assert.ok(hit > 0, name);
  }
});
test('預警期間不會受傷', () => {
  for (const name of Object.keys(MOVES)) { const { g } = make(3); g.cast(name); for (let t = 0; t < MOVES[name].warn - 0.05; t += DT) g.update(DT); assert.equal(g.avatar.hp, 100, name); }
});
test('整場打得完：會進三個階段，新階段先用新招，時間合理', () => {
  const times = [], deaths = [];
  for (let s = 0; s < 30; s++) {
    const { g, log } = make(s);
    while (!g.over && g.time < 400) { defend(g, 1, Math.random); g.update(DT, bot(g, true)); }
    assert.ok(g.over, `seed ${s} 沒打完`); times.push(g.time); deaths.push(g.deaths);
    assert.deepEqual(log.filter(e => e[0] === 'phase').map(e => e[1]), [1, 2]);
    for (const [p, m] of [[1, 'rain'], [2, 'army']]) { const i = log.findIndex(e => e[0] === 'phase' && e[1] === p); assert.equal(log.slice(i).find(e => e[0] === 'cast')[1], m); }
  }
  times.sort((x, y) => x - y); console.log(`  擊敗時間 ${times[0].toFixed(0)}～${times.at(-1).toFixed(0)} 秒，中位數 ${times[15].toFixed(0)}；分身共倒下 ${deaths.reduce((x, y) => x + y)} 次／30 場`);
  assert.ok(times[15] > 40 && times[15] < 180);
});
test('Boss 不會貼到玩家本人，分身不出戰場', () => {
  for (const center of [4.5, 5]) for (let s = 0; s < 15; s++) {
    const { g } = make(s, { center }); g.phase = 2; g.player.hp = 1e9;
    for (let i = 0; i < 60 * 60; i++) { g.update(DT, { x: Math.sin(i / 50 + s), z: Math.cos(i / 37) }); if (i % 90 === 0) g.roll(1, 0);
      assert.ok(Math.hypot(g.boss.x, g.boss.z) >= BCFG.bossMinDist - 1e-6); assert.ok(Math.hypot(g.avatar.x - g.center.x, g.avatar.z - g.center.z) <= BCFG.arenaR + 1e-6); }
  }
});
test('分身倒下會清除招式；魔力夠而且至少過 6 秒，才能重新召喚', () => {
  const { g, log } = make(1); g.player.mana = 100; g.avatar.hp = 1; while (g.avatar.state !== 'down') g.update(DT);
  assert.equal(g.hazards.length, 0); assert.equal(g.attack(), false); assert.equal(g.resummon(), false); g.player.hp = 1e9;
  for (let t = 0; t < CRISIS.minDown + 0.05; t += DT) g.update(DT);
  g.player.mana = MANA.summon - 1; assert.equal(g.resummon(), false); g.player.mana = 55; assert.ok(g.resummon()); assert.equal(g.player.mana, 15);
  assert.equal(g.avatar.hp, 100); assert.equal(g.boss.state, 'stagger'); assert.equal(g.crisis, null); assert.ok(log.some(e => e[0] === 'revive')); assert.equal(g.resummon(), false);
});
test('翻滾無敵、破綻加傷、換階段時無敵', () => {
  const { g } = make(1); assert.ok(g.roll(1, 0)); assert.equal(g.roll(1, 0), false); g.hurtAvatar({ dmg: 50 }); assert.equal(g.avatar.hp, 100);
  g.setBoss('stagger', 2); g.hurtBoss(10); assert.equal(g.boss.hp, BCFG.bossHp - 15);
  g.boss.hp = BCFG.bossHp * 0.65 + 1; g.setBoss('idle', 0); g.hurtBoss(10); assert.equal(g.boss.state, 'phase'); const hp = g.boss.hp; g.hurtBoss(50); assert.equal(g.boss.hp, hp);
});

test('最輕和最重的裝備、三種武器都躲得掉也打得贏', () => {
  const sets = { 重裝: { head: 'helm', body: 'plate', feet: 'iron' }, 輕裝: { head: 'hat', body: 'night', feet: 'swallow', charm: 'bell' } }, mid = [];
  for (const [label, set] of Object.entries(sets)) for (const weapon of ['sword', 'twin', 'spear']) {
    const stats = computeStats({ ...set, weapon }), T = []; let deaths = 0;
    for (let s = 0; s < 10; s++) { const { g } = make(s, { stats }); while (!g.over && g.time < 300) { defend(g, 1, Math.random); g.update(DT, bot(g, true)); } assert.ok(g.over && !g.lost, `${label} ${weapon} 沒打完`); T.push(g.time); deaths += g.deaths; }
    T.sort((a, b) => a - b); mid.push(T[5]); console.log(`  ${label}・${weapon}：中位數 ${T[5].toFixed(0)} 秒，倒下 ${deaths} 次`); assert.ok(deaths <= 1);
  }
  assert.ok(Math.max(...mid) / Math.min(...mid) < 1.35, '武器或裝備的強弱差太多');
});

// 讓分身立刻倒下，跑到重新召喚或輸掉為止
const crisis = (seed, phase, skill, { hp = CRISIS.hp, mana = 0, back = true } = {}) => { const { g, log } = make(seed); g.phase = phase; Object.assign(g.player, { hp, mana }); g.avatar.hp = 1; g.hurtAvatar({ dmg: 50 }); const R = seeded(seed + 5); let t = 0; for (; t < 60 && g.crisis; t += DT) { defend(g, skill, R, back); g.update(DT); assert.ok(Math.hypot(g.boss.x, g.boss.z) >= BCFG.bossMinDist - 1e-6); } return { g, log, t, n: k => log.filter(e => e[0] === k).length }; };
test('本體危機：從 0 魔力開始，會閃的人不掉血很快叫回分身；完全不閃一定輸；不會卡死', () => {
  for (let ph = 0; ph < 3; ph++) for (let s = 0; s < 40; s++) {
    const a = crisis(s, ph, 1); assert.equal(a.g.player.hp, 100); assert.ok(a.t >= CRISIS.minDown && a.t < 14, `${a.t}`); assert.equal(a.g.avatar.state, 'move');
    const z = crisis(s, ph, 0); assert.ok(z.g.lost && z.g.over); assert.equal(z.n('win'), 0);
  }
  for (let ph = 0; ph < 3; ph++) for (const mana of [0, 30]) { let lost = 0, hp = 0, T = 0; for (let s = 0; s < 200; s++) { const { g, t } = crisis(s, ph, 0.5, { mana }); lost += g.lost; hp += g.player.hp; T += t; } console.log(`  危機・第 ${ph + 1} 階段・魔力 ${mana}・閃一半：${(T / 200).toFixed(1)} 秒，剩 ${(hp / 200).toFixed(0)} 血，失敗 ${lost}/200`); assert.ok(lost < 40); }
});
test('閃避判定：方向錯、太早都沒用；直劈往哪邊都可以；晚一點點仍算', () => {
  const at = (kind, f, set) => { const { g } = make(1); g.avatar.hp = 1; g.hurtAvatar({ dmg: 9 }); g.player.mana = 50; set?.(g); g.crisis.atk = { kind, age: 0, warn: 1.6 }; let t = 0; while (g.crisis.atk) { f(g, t); g.update(DT); t += DT; } return g.player; };
  const once = (dir, when) => { let done = false; return (g, t) => { if (!done && t >= when) { done = true; g.dodge(dir); } }; }, safe = p => p.hp === 100;
  assert.ok(safe(at('left', once('left', 1.1)))); assert.ok(safe(at('left', once('left', 1.68)))); assert.ok(!safe(at('left', once('left', 0.5)))); assert.ok(!safe(at('left', once('right', 1.3)))); for (const d of ['left', 'right']) assert.ok(safe(at('any', once(d, 1.3))));
  assert.ok(safe(at('left', (g, t) => { once('left', 1.0)(g, t); if (t > 1.4) g.dodge('right'); }))); // 身體擺回來不會蓋掉剛才的閃避
  assert.ok(at('left', once('left', 1.3)).mana > 50 + MANA.dodge); const { g } = make(1); assert.equal(g.dodge('left'), false);
  const p = at('left', () => {}, g => { assert.ok(g.shield()); assert.equal(g.shield(), false); }); assert.ok(safe(p)); assert.equal(p.shield, false); assert.ok(p.mana < 50 - MANA.shield + 5); // 護盾擋一次就消失
  assert.equal(at('left', once('left', 1.3), g => g.shield()).shield, true); // 自己閃過，護盾留著
  const q = at('left', () => {}, g => { g.player.mana = 10; assert.equal(g.shield(), false); }); assert.ok(!safe(q));
});
test('支援技能：扣魔力、效果正確，不能用時不扣', () => {
  const { g } = make(1), p = g.player; assert.equal(p.mana, MANA.max - MANA.summon); assert.equal(g.use('heal'), false); assert.equal(p.mana, 60);
  g.avatar.hp = 50; assert.ok(g.use('heal')); assert.equal(g.avatar.hp, 80); assert.equal(p.mana, 30); assert.equal(g.use('heal'), false);
  assert.equal(g.use('bind'), false); p.mana = 100; g.cast('sweep'); assert.ok(g.use('bind')); assert.equal(g.hazards.length, 0); const at = { x: g.boss.x, z: g.boss.z }; for (let t = 0; t < SKILLS.bind.time - 0.05; t += DT) g.update(DT); assert.equal(g.boss.state, 'bound'); assert.deepEqual({ x: g.boss.x, z: g.boss.z }, at); for (let i = 0; i < 6; i++) g.update(DT); assert.equal(g.boss.state, 'idle');
  p.mana = 100; g.cds.bind = 0; for (const s of ['phase', 'stagger', 'bound']) { g.setBoss(s, 2); assert.equal(g.use('bind'), false); } g.setBoss('cast', 1, 'leap'); g.boss.y = 1; assert.equal(g.use('bind'), false);
  const hit = buff => { const { g } = make(1, { rng: () => 0.99, avatar: { x: 0, z: -4.4 } }); g.updateBoss = () => {}; if (buff) assert.ok(g.use('empower')); g.attack(); for (let i = 0; i < 30; i++) g.update(DT); return BCFG.bossHp - g.boss.hp; }; assert.equal(hit(false), 10); assert.equal(hit(true), 13);
  g.avatar.hp = 1; g.avatar.safe = 0; g.hurtAvatar({ dmg: 9 }); p.mana = 100; for (const k of Object.keys(SKILLS)) assert.equal(g.use(k), false);
});
test('不用技能也打得贏；會用技能的比較快、分身比較少倒下', () => {
  const play = (use, miss) => { const T = []; let deaths = 0, lost = 0; for (let s = 0; s < 40; s++) { const { g } = make(s), R = seeded(s + 77), blind = new Set(); let n = 0;
    while (!g.over && g.time < 400) { for (const h of g.hazards) if (h.id > n) { n = h.id; if (R() < miss) blind.add(h.id); } const all = g.hazards; // 粗心的玩家：有些招式沒注意到
      if (use && g.avatar.state !== 'down') { if (g.avatar.hp < g.stats.hp * 0.5) g.use('heal'); else if (g.player.mana > 45) g.use('empower'); }
      defend(g, 0.75, R); g.hazards = all.filter(h => !blind.has(h.id)); const v = bot(g, true); g.hazards = all; g.update(DT, v); }
    if (g.lost) lost++; else T.push(g.time); deaths += g.deaths; } T.sort((a, b) => a - b); return { mid: T[T.length >> 1], deaths, lost }; };
  for (const miss of [0, 0.35]) { const a = play(false, miss), b = play(true, miss); console.log(`  漏看 ${miss * 100}%：不用技能 ${a.mid.toFixed(0)} 秒、倒下 ${a.deaths}、輸 ${a.lost}／40；用技能 ${b.mid.toFixed(0)} 秒、倒下 ${b.deaths}、輸 ${b.lost}／40`); assert.ok(b.mid < a.mid && b.deaths <= a.deaths); assert.ok(a.lost <= 8 && b.lost <= a.lost); }
});
test('分身回來時把 Boss 擊退回戰場；Boss 不會走進台座', () => {
  for (const ped of [5, 7, 12]) { const c = Math.min(ped - 0.5, 6.5), { g } = make(2, { center: c, bossMax: ped - 0.4, boss: { x: 0, z: -c }, avatar: { x: 0.5, z: -(c - 1.7) } }); g.avatar.hp = 1; g.hurtAvatar({ dmg: 9 }); g.player.hp = 1e9; g.player.mana = 90;
    for (let i = 0; i < 60 * 6.1; i++) g.update(DT); assert.ok(Math.abs(Math.hypot(g.boss.x, g.boss.z) - BCFG.bossMinDist) < 0.01); assert.ok(g.resummon()); const near = () => Math.hypot(g.boss.x - g.avatar.x, g.boss.z - g.avatar.z);
    for (let i = 0; i < 30; i++) g.update(DT); assert.equal(g.boss.state, 'stagger'); assert.ok(Math.hypot(g.boss.x - g.center.x, g.boss.z - g.center.z) <= BCFG.bossR + 0.01); assert.ok(near() < 1.6, `${near()}`);
    g.phase = 2; for (let i = 0; i < 60 * 40; i++) { g.update(DT, { x: Math.sin(i / 50), z: Math.cos(i / 37) }); if (!g.crisis) assert.ok(Math.hypot(g.boss.x, g.boss.z) <= ped - 0.4 + 1e-6 || g.boss.state === 'stagger'); g.resummon(); } }
});
test('滑動操控：只用點和滑，每一招都躲得掉；整場打得完，三種武器差不多', () => {
  for (const name of Object.keys(MOVES)) {
    let hit = 0; const N = 120;
    for (let s = 0; s < N; s++) { const R = seeded(s + 99), an = R() * 6.28, r = R() * 2.4, { g } = make(s, { avatar: { x: Math.cos(an) * r, z: -5 + Math.sin(an) * r } }); g.phase = 2; g.cast(name); g.hurtBoss = () => {}; while (g.boss.state === 'cast' || g.hazards.length) { if (g.boss.state !== 'cast') g.boss.t = 0; swiper(g, R, { fight: false }); g.update(DT); } if (g.avatar.hp < g.stats.hp || g.deaths) hit++; }
    console.log(`  滑動・${MOVES[name].name}：${N} 次中被打到 ${hit} 次`); assert.ok(hit / N <= 0.2, `${name} ${hit}/${N}`);
  }
  const mid = [];
  for (const weapon of ['sword', 'twin', 'spear']) for (const blind of [0, 0.35]) {
    const T = []; let deaths = 0, lost = 0, perfect = 0;
    for (let s = 0; s < 16; s++) { const { g, log } = make(s, { stats: computeStats({ weapon }) }), R = seeded(s + 31); while (!g.over && g.time < 400) { defend(g, 0.75, R); swiper(g, R, { blind }); g.update(DT); } assert.ok(g.over); if (g.lost) lost++; else T.push(g.time); deaths += g.deaths; perfect += log.filter(e => e[0] === 'perfect').length; }
    T.sort((a, b) => a - b); if (!blind) mid.push(T[T.length >> 1]); console.log(`  滑動・${weapon}・漏看 ${blind * 100}%：中位數 ${T[T.length >> 1]?.toFixed(0)} 秒，每場倒下 ${(deaths / 16).toFixed(1)}、完美閃避 ${(perfect / 16).toFixed(1)}，輸 ${lost}／16`); assert.ok(lost <= 4);
  }
  assert.ok(Math.max(...mid) / Math.min(...mid) < 1.35);
});
test('不會被始皇的身體卡住：正面走過去會滑開，往牠滑會穿到背後，側滑會繞著牠', () => {
  const still = (at, o) => { const { g } = make(1, { avatar: at, ...o }); g.moveBoss = () => {}; return g; }, far = g => Math.hypot(g.avatar.x - g.boss.x, g.avatar.z - g.boss.z);
  for (const bz of [-5.5, -7, -9]) { const g = still({ x: 0, z: bz + 1.6 }, { boss: { x: 0, z: bz }, center: 7, bossMax: 9, avatarMax: 10.5 }); let moved = 0; for (let i = 0; i < 240; i++) { const p = { ...g.avatar }; g.update(DT, { x: 0, z: -1 }); moved = Math.max(moved, bz - g.avatar.z); assert.ok(far(g) >= g.gap - 1e-6); assert.ok(Math.hypot(p.x - g.avatar.x, p.z - g.avatar.z) < 0.4, '瞬移'); } assert.ok(moved > 1, `${bz} 沒繞到背後 ${moved}`); }
  const g = still({ x: 0, z: -4 }); g.step(0, -1); for (let i = 0; i < 30; i++) g.update(DT); assert.ok(g.avatar.z < -6.5 && far(g) >= g.gap - 1e-6);
  const s = still({ x: 0, z: -4 }), d = far(s); s.step(1, 0); for (let i = 0; i < 25; i++) s.update(DT); assert.ok(s.avatar.x > 0.8 && Math.abs(far(s) - d) < 0.05);
});
test('閃身、後躍、疾步做完就站穩，不會繼續滑；左右閃身只有一小步', () => {
  for (const [x, z, style, from] of [[1, 0, 'right', -5.2], [-1, 0, 'left', -5.2], [0, 1, 'back', -5.2], [0, -1, 'dash', -3.5]]) {
    const { g } = make(1, { avatar: { x: 0, z: from }, boss: { x: 0, z: -7 } }), a = g.avatar; g.updateBoss = () => {}; g.step(x, z); assert.equal(a.style, style); let sum = 0, late = 0;
    while (a.state === 'roll') { const p = { x: a.x, z: a.z }; g.update(DT); const d = Math.hypot(a.x - p.x, a.z - p.z); sum += d; if (a.t > BCFG.slip.to + DT) late += d; }
    assert.ok(late < 1e-6, `${style} 落地後滑了 ${late}`); const [lo, hi] = x ? [1, 1.35] : [1.6, 2.05]; assert.ok(sum > lo && sum < hi, `${style} ${sum}`); if (x) assert.ok(Math.abs(Math.sin(a.yaw - Math.atan2(g.boss.x - a.x, g.boss.z - a.z))) < 0.05, '要一直面向 Boss');
  }
});
test('離很遠也能點一下就衝過去打中；動作中先按的攻擊會接上', () => {
  const { g } = make(1, { boss: { x: 0, z: -9 }, avatar: { x: 0, z: -3.2 }, center: 7, bossMax: 9, avatarMax: 10.5 }); g.moveBoss = () => {}; g.attack(); for (let i = 0; i < 48; i++) g.update(DT); assert.ok(g.boss.hp < BCFG.bossHp);
  const hp = g.boss.hp; while (g.avatar.state !== 'attack') { g.attack(); g.update(DT); } assert.equal(g.attack(), false); for (let i = 0; i < 40; i++) g.update(DT); assert.ok(g.boss.hp < hp - 15);
});
test('完美閃避：快被打到才閃有加傷，太早閃沒有；冷卻中連滑沒有無敵', () => {
  const run = lead => { const { g, log } = make(1, { boss: { x: 0, z: -5.5 }, avatar: { x: 0, z: -4 } }); g.cast('sweep'); let done = false; for (let i = 0; i < 80; i++) { if (!done && MOVES.sweep.warn - g.hazards[0]?.age <= lead) { done = true; g.step(1, 0); } g.update(DT); } return { n: log.filter(e => e[0] === 'perfect').length, g }; };
  assert.equal(run(0.1).n, 1); assert.equal(run(0.1).g.avatar.hp, 100); assert.equal(run(0.5).n, 0);
  const { g } = make(1); g.step(1, 0); for (let i = 0; i < 28; i++) g.update(DT); assert.equal(g.avatar.state, 'move'); assert.ok(g.step(-1, 0)); assert.equal(g.avatar.safe, 0);
});
test('輸了就停住：不能再打、不會變成贏', () => { const { g, log } = crisis(3, 2, 0, { hp: 10 }); assert.ok(g.lost); const hp = g.boss.hp; assert.equal(g.attack(), false); assert.equal(g.resummon(), false); g.hurtBoss(9999); for (let i = 0; i < 1200; i++) g.update(DT); assert.equal(g.boss.hp, hp); assert.equal(log.filter(e => e[0] === 'lose').length, 1); assert.ok(!log.some(e => e[0] === 'win')); });
