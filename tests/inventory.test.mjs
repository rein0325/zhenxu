import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEMS, SLOTS, DEFAULT, MAX_LEVEL, LIMIT, BROKEN_LOSS, computeStats, boosted } from '../src/logic/gear.js';
import { cleanSave, reward, craft, canCraft, craftCost, hasPlan, upgradeCost, upgradeRate, maxWards, canUpgrade, upgrade, repair, equip, itemOf, makeStore, BOSSES, REPAIR, WARD_CHANCE } from '../src/logic/inventory.js';

const KEYS = Object.keys(SLOTS).flatMap(s => Object.keys(ITEMS[s]).map(id => `${s}:${id}`)), QIN = KEYS.filter(k => itemOf(k).from === 'qin');
const seeded = s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const rich = (lv = 0) => cleanSave({ gear: Object.fromEntries(KEYS.map(k => [k, lv])), mats: { dust: 9999, qinJade: 999, ward: 99 } });
const win = () => 0, lose = () => 0.999;

test('新玩家只有起始裝備；壞存檔不會出錯，也不能穿沒有的裝備', () => {
  for (const x of [null, 3, 'x', {}, { gear: 5, mats: 'a', loadout: [], plans: 'zz', broken: 7 }]) { const s = cleanSave(x); assert.equal(Object.keys(s.gear).length, 5); assert.deepEqual(s.loadout, DEFAULT); assert.equal(s.mats.dust, 0); assert.deepEqual([s.plans, s.broken], [{}, {}]); }
  const s = cleanSave({ gear: { 'weapon:qin': 99, 'weapon:nope': 1, 'body:plate': -4 }, plans: { 'head:crown': true, 'head:helm': true, nope: true }, broken: { 'body:plate': true, 'head:crown': true }, mats: { dust: 7.9, qinJade: NaN }, loadout: { weapon: 'qin', head: 'helm' } });
  assert.equal(s.gear['weapon:qin'], MAX_LEVEL); assert.equal(s.gear['body:plate'], 0); assert.ok(!('weapon:nope' in s.gear)); assert.equal(s.mats.dust, 7); assert.equal(s.mats.qinJade, 0); assert.equal(s.loadout.weapon, 'qin'); assert.equal(s.loadout.head, DEFAULT.head);
  assert.deepEqual(s.plans, { 'weapon:qin': true, 'head:crown': true }); assert.deepEqual(s.broken, { 'body:plate': true });
});
test('打贏掉圖紙不掉裝備：第一次必掉秦劍，不重複，收齊後改給素材', () => {
  for (let seed = 1; seed < 40; seed++) {
    let s = cleanSave(); const rng = seeded(seed), got = [];
    for (let i = 0; i < QIN.length; i++) { const r = reward(s, 'qin', { deaths: 1 }, rng); assert.ok(r.loot.plan && !s.plans[r.loot.plan]); got.push(r.loot.plan); s = r.save; }
    assert.equal(got[0], BOSSES.qin.first); assert.deepEqual([...got].sort(), [...QIN].sort()); assert.equal(Object.keys(s.gear).length, 5);
    const r = reward(s, 'qin', { deaths: 1 }, rng); assert.equal(r.loot.plan, null); assert.ok(r.loot.mats.dust > BOSSES.qin.drop.dust);
  }
});
test('分身沒倒下素材較多；護符是低機率掉落', () => {
  const a = reward(cleanSave(), 'qin', { deaths: 0 }).loot.mats, b = reward(cleanSave(), 'qin', { deaths: 2 }).loot.mats; assert.ok(a.dust > b.dust && a.qinJade > b.qinJade);
  const rng = seeded(7); let n = 0; for (let i = 0; i < 4000; i++) n += reward(cleanSave(), 'qin', {}, rng).loot.mats.ward || 0; assert.ok(Math.abs(n / 4000 - WARD_CHANCE) < 0.03, `${n}`);
});
test('製作：主題裝備要有圖紙，通用不用；第一次打贏的素材一定夠做秦劍', () => {
  assert.equal(canCraft({ ...rich(), gear: {}, plans: {} }, 'weapon:qin'), false); assert.ok(hasPlan(cleanSave(), 'body:plate')); assert.equal(canCraft(cleanSave(), 'body:plate'), false);
  const s = reward(cleanSave(), 'qin', { deaths: 3 }).save, c = craft(s, 'weapon:qin'); assert.equal(c.gear['weapon:qin'], 0); assert.equal(c.mats.dust, s.mats.dust - craftCost('weapon:qin').dust); assert.equal(c.mats.qinJade, 0); assert.equal(craft(c, 'weapon:qin'), c);
  const p = craft(cleanSave({ mats: { dust: 30 } }), 'body:plate'); assert.equal(p.gear['body:plate'], 0); assert.equal(p.mats.dust, 0);
});
test('強化：+1～+3 必成，+4 起會失敗；護符提高成功率；最高 +5', () => {
  let s = rich(); for (let i = 0; i < 3; i++) { const r = upgrade(s, 'weapon:qin', 0, lose); assert.equal(r.result, 'ok'); s = r.save; }
  assert.equal(upgrade(s, 'weapon:qin', 0, () => 0.71).result, 'fail'); assert.equal(upgrade(s, 'weapon:qin', 0, () => 0.69).result, 'ok');
  assert.deepEqual([upgradeRate(3), upgradeRate(4), upgradeRate(3, 1), upgradeRate(4, 2), upgradeRate(4, 3)], [0.7, 0.5, 0.9, 0.9, 1]);
  assert.deepEqual([0, 3, 4].map(l => maxWards(rich(l), 'weapon:qin')), [0, 2, 3]);
  const w = upgrade(s, 'weapon:qin', 99, lose); assert.equal(w.result, 'ok'); assert.equal(w.save.mats.ward, 97);
  s = upgrade(w.save, 'weapon:qin', 0, win).save; assert.equal(s.gear['weapon:qin'], MAX_LEVEL); assert.equal(s.mats.dust, 9999 - 115); assert.equal(s.mats.qinJade, 999 - 6); assert.equal(canUpgrade(s, 'weapon:qin'), false); assert.equal(upgradeCost(s, 'weapon:qin'), null);
  const poor = cleanSave(); assert.deepEqual(upgrade(poor, 'weapon:sword'), { save: poor, result: null }); assert.equal(equip(poor, 'weapon:qin'), poor);
});
test('失敗：等級不變、退一半素材、護符不退、裝備受損；修好才能再強化', () => {
  const s = rich(3), { save: f, result } = upgrade(s, 'weapon:qin', 1, lose); assert.equal(result, 'fail'); assert.equal(f.gear['weapon:qin'], 3); assert.equal(f.mats.dust, 9999 - 15); assert.equal(f.mats.qinJade, 999 - 1); assert.equal(f.mats.ward, 98); assert.ok(f.broken['weapon:qin']);
  assert.equal(upgrade(f, 'weapon:qin', 0, win).result, null); assert.equal(repair({ ...f, mats: { ...f.mats, dust: REPAIR.dust - 1 } }, 'weapon:qin').broken['weapon:qin'], true);
  const r = repair(f, 'weapon:qin'); assert.equal(r.mats.dust, f.mats.dust - REPAIR.dust); assert.deepEqual(r.broken, {}); assert.equal(repair(r, 'weapon:qin'), r); assert.equal(upgrade(r, 'weapon:qin', 0, win).result, 'ok');
  const L = { weapon: 'qin' }, a = computeStats(L, s.gear), b = computeStats(L, s.gear, f.broken); assert.ok(Math.abs(b.atk / a.atk - (1 - BROKEN_LOSS)) < 0.01); assert.equal(b.hp, a.hp);
});
test('每件裝備每升一級都變強，受損都變弱，缺點不變，上下限仍有效', () => {
  const G = ['hp', 'guard', 'crit', 'speed', 'might', 'atk'];
  for (const [slot, list] of Object.entries(ITEMS)) for (const [id, it] of Object.entries(list)) for (let lv = 1; lv <= MAX_LEVEL; lv++) {
    const a = boosted(it, lv - 1), b = boosted(it, lv), x = boosted(it, lv, true); let up = 0, down = 0;
    for (const k of G) { if ((it[k] || 0) < 0) { assert.equal(b[k], it[k]); assert.equal(x[k], it[k]); } else { assert.ok((b[k] || 0) >= (a[k] || 0)); up += (b[k] || 0) > (a[k] || 0); down += (x[k] || 0) < (b[k] || 0); } }
    if (it.rollCd) { up += b.rollCd < a.rollCd; down += x.rollCd > b.rollCd; } assert.ok(up && down, `${slot}:${id} +${lv}`);
  }
  const lv = Object.fromEntries(KEYS.map(k => [k, 5])), s = computeStats({ head: 'helm', body: 'plate', feet: 'iron' }, lv), f = computeStats({ head: 'hat', body: 'night', feet: 'swallow', charm: 'bell' }, lv);
  assert.ok(s.guard <= LIMIT.guard && f.rollCd >= LIMIT.rollCd && f.speed < 3.3);
});
test('存檔：重開後還在；舊存檔的裝備保留；測試模式不會蓋掉存檔', () => {
  const mem = {}, st = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  const a = makeStore(st); const loot = a.win('qin', { deaths: 0 }); assert.equal(loot.plan, 'weapon:qin'); assert.equal(a.equip(loot.plan), false); assert.ok(a.craft(loot.plan)); a.equip(loot.plan); assert.equal(a.upgrade(loot.plan), 'ok');
  const b = makeStore(st); assert.equal(b.save.loadout.weapon, 'qin'); assert.equal(b.save.gear['weapon:qin'], 1); assert.ok(b.save.plans['weapon:qin']); assert.equal(b.save.wins, 1); assert.deepEqual(b.stats, a.stats);
  const saved = mem['argame.save'], t = makeStore(st, { unlockAll: true }); t.equip('body:plate'); t.win('qin', {}); assert.equal(mem['argame.save'], saved); assert.equal(Object.keys(t.save.gear).length, KEYS.length);
  mem['argame.save'] = JSON.stringify({ gear: { 'body:plate': 2, 'weapon:qin': 1 }, mats: { dust: 5, qinJade: 1 }, loadout: { ...DEFAULT, body: 'plate' }, wins: 3 }); const old = makeStore(st).save; assert.equal(old.gear['body:plate'], 2); assert.equal(old.loadout.body, 'plate'); assert.ok(old.plans['weapon:qin']); assert.equal(old.mats.ward, 0);
  const no = makeStore({ getItem() { throw 1; }, setItem() { throw 1; } }); assert.ok(no.win('qin', {}).plan); assert.equal(no.save.wins, 1);
});
