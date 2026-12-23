// 背包：圖紙、製作、強化、維修、素材、掉落。規則都在這裡，不碰畫面，可以單獨測試。
import { ITEMS, SLOTS, DEFAULT, MAX_LEVEL, cleanLoadout, computeStats } from './gear.js';

export const MATERIALS = { dust: '古蹟靈塵', qinJade: '地宮玉魄', ward: '強化護符' };
// 每個地標的 Boss：first 是第一次打贏必掉的圖紙，essence 是該地專屬素材。新增古蹟時在這裡加一筆，並在 gear.js 加 from 相同的裝備
export const BOSSES = {
  qin: { name: '始皇・地宮之主', first: 'weapon:qin', essence: 'qinJade', drop: { dust: 20, essence: 2 } },
};
export const NO_DEATH = { dust: 10, essence: 1 }; // 分身一次都沒倒下的獎勵
export const ALL_PLANS = { dust: 20 };            // 該地圖紙收齊後，改給素材
export const WARD_CHANCE = 0.15, WARD_BONUS = 0.2; // 護符的掉落機率；每個護符提高的成功率
export const CRAFT = { common: { dust: 30 }, theme: { dust: 20, essence: 2 } }; // 主題裝備：打贏一場的素材一定夠做第一件
export const REPAIR = { dust: 15 }, REFUND = 0.5; // 維修費；強化失敗退還的比例
export const RATE = [1, 1, 1, 0.7, 0.5];           // 升到 +1～+5 的成功率
const DUST_COST = [10, 15, 20, 30, 40], ESSENCE_COST = [0, 0, 1, 2, 3]; // 升到 +1～+5；專屬素材只有主題裝備需要

const split = key => key.split(':');
export const itemOf = key => { const [s, id] = split(key); return Object.hasOwn(ITEMS, s) && Object.hasOwn(ITEMS[s], id) ? ITEMS[s][id] : null; };
const KEYS = Object.keys(SLOTS).flatMap(s => Object.keys(ITEMS[s]).map(id => `${s}:${id}`));
const START = Object.entries(DEFAULT).map(([s, id]) => `${s}:${id}`);
const whole = (v, max) => Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0;
const cost = (from, { dust, essence }) => ({ dust, ...(from && essence ? { [BOSSES[from].essence]: essence } : {}) });
const pay = (save, c, sign = -1) => { for (const [m, n] of Object.entries(c)) save.mats[m] += sign * n; };
export const canPay = (save, c) => !!c && Object.entries(c).every(([m, n]) => save.mats[m] >= n);

// 存檔可能是舊的或壞的：逐項檢查，起始裝備一定有，沒有的裝備不能穿。舊存檔已有的裝備全部保留
export function cleanSave(x) {
  const gear = Object.fromEntries(START.map(k => [k, 0])), plans = {}, broken = {}, has = (o, k) => !!o && typeof o === 'object' && Object.hasOwn(o, k);
  for (const k of KEYS) {
    if (has(x?.gear, k)) gear[k] = whole(x.gear[k], MAX_LEVEL);
    if (itemOf(k).from && (k in gear || (has(x?.plans, k) && x.plans[k] === true))) plans[k] = true; // 做得出來就一定有圖紙
    if (k in gear && has(x?.broken, k) && x.broken[k] === true) broken[k] = true;
  }
  const mats = Object.fromEntries(Object.keys(MATERIALS).map(m => [m, whole(x?.mats?.[m], 99999)]));
  const loadout = cleanLoadout(x?.loadout); for (const s of Object.keys(SLOTS)) if (!(`${s}:${loadout[s]}` in gear)) loadout[s] = DEFAULT[s];
  return { gear, plans, broken, mats, loadout, wins: whole(x?.wins, 99999) };
}

// 打贏一場：掉一張還沒有的該地圖紙與素材，低機率掉護符。回傳新存檔與這次的戰利品
export function reward(save, bossId, { deaths = 0 } = {}, rng = Math.random) {
  const B = BOSSES[bossId], perfect = deaths === 0, mats = { dust: B.drop.dust, [B.essence]: B.drop.essence };
  if (perfect) { mats.dust += NO_DEATH.dust; mats[B.essence] += NO_DEATH.essence; }
  const pool = KEYS.filter(k => itemOf(k).from === bossId && !save.plans[k]);
  const plan = pool.includes(B.first) ? B.first : pool.length ? pool[Math.floor(rng() * pool.length)] : null;
  if (!plan) mats.dust += ALL_PLANS.dust;
  if (rng() < WARD_CHANCE) mats.ward = 1;
  const next = structuredClone(save); if (plan) next.plans[plan] = true;
  pay(next, mats, 1); next.wins++; return { save: next, loot: { plan, mats, perfect } };
}

// ---- 製作 ----
export const hasPlan = (save, key) => !itemOf(key).from || !!save.plans[key]; // 通用裝備不用圖紙
export const craftCost = key => { const { from } = itemOf(key); return cost(from, from ? CRAFT.theme : CRAFT.common); };
export const canCraft = (save, key) => !(key in save.gear) && hasPlan(save, key) && canPay(save, craftCost(key));
export function craft(save, key) { if (!canCraft(save, key)) return save; const next = structuredClone(save); pay(next, craftCost(key)); next.gear[key] = 0; return next; }

// ---- 強化 ----
// 強化到下一級要多少素材；滿級或沒有這件裝備時回傳 null
export function upgradeCost(save, key) { const lv = save.gear[key]; return lv === undefined || lv >= MAX_LEVEL ? null : cost(itemOf(key).from, { dust: DUST_COST[lv], essence: ESSENCE_COST[lv] }); }
export const upgradeRate = (lv, wards = 0) => Math.min(1, Math.round((RATE[lv] + WARD_BONUS * wards) * 100) / 100);
export const maxWards = (save, key) => { const lv = save.gear[key]; return lv === undefined || lv >= MAX_LEVEL ? 0 : Math.min(save.mats.ward, Math.max(0, Math.ceil((1 - RATE[lv]) / WARD_BONUS - 1e-9))); }; // 到 100% 就不能再放
export const canUpgrade = (save, key) => !save.broken[key] && canPay(save, upgradeCost(save, key)); // 受損要先維修
export function upgrade(save, key, wards = 0, rng = Math.random) { // result：'ok' 成功、'fail' 失敗、null 沒有執行
  if (!canUpgrade(save, key)) return { save, result: null };
  const next = structuredClone(save), c = upgradeCost(save, key), use = Math.min(whole(wards, 99), maxWards(save, key)), ok = rng() < upgradeRate(save.gear[key], use);
  pay(next, c); next.mats.ward -= use;
  if (ok) next.gear[key]++; else { pay(next, Object.fromEntries(Object.entries(c).map(([m, n]) => [m, Math.ceil(n * REFUND)])), 1); next.broken[key] = true; }
  return { save: next, result: ok ? 'ok' : 'fail' };
}
export function repair(save, key) { if (!save.broken[key] || !canPay(save, REPAIR)) return save; const next = structuredClone(save); pay(next, REPAIR); delete next.broken[key]; return next; }
export const equip = (save, key) => { const [s, id] = split(key); return key in save.gear ? { ...save, loadout: { ...save.loadout, [s]: id } } : save; };

const KEY = 'argame.save';
export function makeStore(storage, { unlockAll = false } = {}) { // unlockAll：測試用，全部裝備加大量素材，而且不寫入存檔
  let data = null; try { data = JSON.parse(storage.getItem(KEY)); } catch { /* 壞掉就用新存檔 */ }
  let save = cleanSave(unlockAll ? { gear: Object.fromEntries(KEYS.map(k => [k, 0])), mats: { dust: 9999, qinJade: 999, ward: 99 } } : data); const subs = [];
  const set = next => { if (next === save) return false; save = next; if (!unlockAll) try { storage.setItem(KEY, JSON.stringify(save)); } catch { /* 無痕模式存不了，這次仍有效 */ } for (const f of subs) f(save); return true; };
  return {
    get save() { return save; }, get stats() { return computeStats(save.loadout, save.gear, save.broken); }, onChange(f) { subs.push(f); f(save); },
    equip: key => set(equip(save, key)), craft: key => set(craft(save, key)), repair: key => set(repair(save, key)),
    upgrade(key, wards, rng) { const r = upgrade(save, key, wards, rng); set(r.save); return r.result; },
    win(boss, result, rng) { const r = reward(save, boss, result, rng); set(r.save); return r.loot; },
  };
}
