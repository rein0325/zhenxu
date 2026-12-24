import test from 'node:test';
import assert from 'node:assert/strict';
import { BASE, ITEMS, SLOTS, DEFAULT, LIMIT, computeStats, cleanLoadout, describe } from '../src/logic/gear.js';
import { BattleLogic, BCFG, CRISIS } from '../src/logic/battleLogic.js';

const all = Object.keys(SLOTS).reduce((l, s) => l.flatMap(o => Object.keys(ITEMS[s]).map(id => ({ ...o, [s]: id }))), [{}]);
const game = (load, rng = () => 0.99) => new BattleLogic({ dir: { x: 0, z: -1 }, boss: { x: 0, z: -6 }, avatar: { x: 0, z: -4.9 }, stats: computeStats(load), rng });

test('1024 種搭配的數值都合理', () => {
  assert.equal(all.length, 1024);
  for (const l of all) { const s = computeStats(l); for (const [k, v] of Object.entries(s)) if (typeof v === 'number') assert.ok(Number.isFinite(v) && v >= 0, k); assert.ok(s.hp >= 60 && s.speed >= 1.8 && s.speed <= 3 && s.guard <= LIMIT.guard && s.rollCd >= LIMIT.rollCd && s.hitAt < s.time); }
});
test('換任何一件裝備都會改變數值，而且沒有一件全面輸給同部位的另一件', () => {
  const good = it => ({ hp: it.hp || 0, guard: it.guard || 0, speed: it.speed || 0, crit: it.crit || 0, might: it.might || 0, rollCd: -(it.rollCd || 0), atk: it.atk || 0, range: it.range || 0, fast: -(it.time || 0) });
  for (const slot of Object.keys(SLOTS)) for (const [a, A] of Object.entries(ITEMS[slot])) for (const [b, B] of Object.entries(ITEMS[slot])) if (a !== b) {
    assert.notDeepEqual(computeStats({ ...DEFAULT, [slot]: a }), computeStats({ ...DEFAULT, [slot]: b }));
    const x = good(A), y = good(B); assert.ok(Object.keys(x).some(k => x[k] > y[k]), `${A.name} 全面輸給 ${B.name}`); assert.ok(describe(A));
  }
});
test('存檔壞掉時換回預設裝備', () => {
  for (const x of [null, 5, 'x', {}, { weapon: 'constructor', head: 3 }]) assert.deepEqual(cleanLoadout(x), DEFAULT);
  assert.equal(cleanLoadout({ weapon: 'spear', head: '?' }).weapon, 'spear');
});
test('裝備數值真的進到戰鬥：生命、減傷、攻擊、距離、移速、冷卻、暴擊', () => {
  const heavy = game({ body: 'plate', head: 'helm', feet: 'iron' }), light = game({ body: 'night' });
  assert.ok(heavy.avatar.hp > light.avatar.hp);
  for (const g of [heavy, light]) { g.hurtAvatar({ dmg: 20 }); } 
  assert.equal(heavy.stats.hp - heavy.avatar.hp, 16); assert.equal(light.stats.hp - light.avatar.hp, 20);
  const swing = (load, gap, rng) => { const g = game(load, rng); g.updateBoss = () => {}; g.avatar.z = g.boss.z + gap; g.attack(); g.avatar.rush = 0; for (let i = 0; i < 60; i++) g.update(1 / 60); return BCFG.bossHp - g.boss.hp; };
  assert.equal(swing({}, 1.1), 10); assert.equal(swing({ charm: 'flame' }, 1.1), 11); assert.equal(swing({}, 1.1, () => 0), 15);
  assert.equal(swing({ weapon: 'spear' }, 2.3), 14); assert.equal(swing({ weapon: 'twin' }, 2.3), 0);
  const run = load => { const g = game(load); g.updateBoss = () => {}; const x = g.avatar.x; for (let i = 0; i < 30; i++) g.update(1 / 60, { x: 1, z: 0 }); return g.avatar.x - x; };
  assert.ok(run({ feet: 'swallow' }) > run({}));
  const b = game({ charm: 'bell' }); b.roll(1, 0); assert.equal(b.avatar.rollCd, b.stats.rollCd); assert.ok(b.stats.rollCd < computeStats().rollCd);
});
test('重新召喚後回到裝備給的滿血', () => { const g = game({ body: 'plate' }); g.player.mana = 100; g.avatar.hp = 1; g.hurtAvatar({ dmg: 50 }); for (let i = 0; i < 60 * (CRISIS.minDown + 0.2); i++) g.update(1 / 60); assert.ok(g.resummon()); assert.equal(g.avatar.hp, g.stats.hp); assert.equal(BASE.hp, 20); });
