// 裝備資料與數值計算。分身的數值全部由裝備決定：BASE 只是沒穿裝備時的底子，角色沒有等級；等級在裝備上（強化）。
// 不碰畫面，可以單獨測試。要調平衡，改這個檔案就好。

export const BASE = { hp: 20, guard: 0, speed: 2, crit: 0.05, rollCd: 1.05, might: 0 };
export const LIMIT = { guard: 0.4, rollCd: 0.6 }; // 減傷上限、閃避冷卻下限
export const CRIT_BONUS = 1.5;
export const MAX_LEVEL = 5, LEVEL_GAIN = 0.08; // 強化上限；每級讓這件裝備的優點增加 8%，缺點不變
export const BROKEN_LOSS = 0.2; // 受損時優點降低 20%，維修後恢復

export const SLOTS = { weapon: '武器', head: '頭部', body: '衣甲', feet: '鞋子', charm: '飾品' };

// 加成欄位：hp 生命、guard 減傷、speed 移速（公尺/秒）、crit 暴擊率、rollCd 閃避冷卻（秒，負的較好）、might 攻擊加成
// from：地標主題裝備，要有該地 Boss 掉的圖紙才能製作（見 inventory.js 的 BOSSES）；沒寫的是通用裝備，不用圖紙
// 武器另有：kind 動作類型、atk 每擊基本傷害、combo 各段倍率、time 每擊秒數、hitAt 出手後幾秒命中、range 攻擊距離
export const ITEMS = {
  weapon: {
    sword: { name: '青鋒長劍', note: '攻守平均，第三擊加重', kind: 'sword', atk: 10, combo: [1, 1, 1.8], time: 0.38, hitAt: 0.12, range: 1.6 },
    twin: { name: '雙月短刃', note: '四連擊很快，但要貼身', kind: 'twin', atk: 7, combo: [1, 1, 1, 1.7], time: 0.25, hitAt: 0.08, range: 1.45, crit: 0.12 },
    spear: { name: '破陣長槍', note: '打得遠又重，出手較慢', kind: 'spear', atk: 14, combo: [1, 1, 1.6], time: 0.54, hitAt: 0.2, range: 2.2 },
    qin: { name: '秦銅長劍', note: '比長劍更長更重，慢一點', from: 'qin', kind: 'sword', atk: 11, combo: [1, 1, 1.9], time: 0.42, hitAt: 0.14, range: 1.8 },
  },
  head: {
    circlet: { name: '星紗額冠', hp: 10, crit: 0.1 },
    helm: { name: '玄鐵戰盔', hp: 25, guard: 0.05 },
    hat: { name: '風羽斗笠', hp: 10, speed: 0.15, rollCd: -0.05 },
    crown: { name: '十二旒冠', from: 'qin', hp: 15, might: 0.06 },
  },
  body: {
    robe: { name: '青雲長衣', hp: 40, rollCd: -0.15 },
    plate: { name: '山紋重甲', hp: 75, guard: 0.12, speed: -0.15 },
    night: { name: '夜行短裝', hp: 30, speed: 0.15, crit: 0.08 },
    clay: { name: '兵馬俑札甲', from: 'qin', hp: 60, guard: 0.08 },
  },
  feet: {
    cloud: { name: '雲頭布靴', hp: 10, speed: 0.4 },
    iron: { name: '鎮岳鐵靴', hp: 30, guard: 0.05, speed: 0.2 },
    swallow: { name: '踏燕靴', speed: 0.5, rollCd: -0.1 },
    mercury: { name: '水銀履', from: 'qin', speed: 0.35, rollCd: -0.2 },
  },
  charm: {
    jade: { name: '平安玉佩', hp: 20 },
    flame: { name: '赤焰符', might: 0.12 },
    bell: { name: '流風鈴', rollCd: -0.15 },
    seal: { name: '始皇玉璽', from: 'qin', hp: 10, crit: 0.05, might: 0.06 },
  },
};
export const DEFAULT = { weapon: 'sword', head: 'circlet', body: 'robe', feet: 'cloud', charm: 'jade' };

// 存檔可能是舊的或壞的：不認得的裝備一律換回預設
export const cleanLoadout = x => Object.fromEntries(Object.keys(SLOTS).map(s => [s, typeof x?.[s] === 'string' && Object.hasOwn(ITEMS[s], x[s]) ? x[s] : DEFAULT[s]]));

// 套用強化等級與受損後的裝備數值；閃避冷卻是越負越好
export function boosted(it, lv = 0, broken = false) {
  const out = { ...it }, k = (1 + LEVEL_GAIN * lv) * (broken ? 1 - BROKEN_LOSS : 1), r = v => Math.round(v * 1000) / 1000;
  for (const n of ['guard', 'crit', 'speed', 'might', 'atk']) if (it[n] > 0) out[n] = r(it[n] * k);
  if (it.hp > 0) out.hp = Math.round(it.hp * k); if (it.rollCd < 0) out.rollCd = r(it.rollCd * k);
  return out;
}
// levels：'部位:代號' → 強化等級；broken：'部位:代號' → 是否受損
export function computeStats(loadout, levels = {}, broken = {}) {
  const L = cleanLoadout(loadout), s = { ...BASE }, on = slot => boosted(ITEMS[slot][L[slot]], levels[`${slot}:${L[slot]}`] || 0, !!broken[`${slot}:${L[slot]}`]);
  for (const slot of Object.keys(SLOTS)) for (const k of Object.keys(BASE)) s[k] += on(slot)[k] || 0;
  const w = on('weapon'), round = v => Math.round(v * 1000) / 1000;
  return {
    weapon: L.weapon, kind: w.kind, hp: s.hp, guard: round(Math.min(LIMIT.guard, s.guard)), speed: round(s.speed), crit: round(s.crit), rollCd: round(Math.max(LIMIT.rollCd, s.rollCd)),
    atk: round(w.atk * (1 + s.might)), combo: w.combo, time: w.time, hitAt: w.hitAt, range: w.range,
  };
}

// 介面顯示：數值名稱、格式、是否越低越好
const pct = v => `${Math.round(v * 100)}%`;
export const STAT_VIEW = [
  { key: 'hp', name: '生命', show: v => `${v}` }, { key: 'atk', name: '攻擊', show: v => `${+v.toFixed(1)}` }, { key: 'time', name: '每擊耗時', show: v => `${v.toFixed(2)} 秒`, low: true },
  { key: 'guard', name: '減傷', show: pct }, { key: 'crit', name: '暴擊率', show: pct }, { key: 'range', name: '攻擊距離', show: v => `${v.toFixed(2)} 公尺` },
  { key: 'speed', name: '移動速度', show: v => v.toFixed(2) }, { key: 'rollCd', name: '閃避冷卻', show: v => `${v.toFixed(2)} 秒`, low: true },
];
const sign = (v, f) => `${v > 0 ? '+' : '−'}${f(Math.abs(v))}`;
export function describe(item, lv = 0, broken = false) {
  const it = boosted(item, lv, broken);
  const out = it.atk ? [`攻擊 ${+it.atk.toFixed(1)}`, `${it.combo.length} 連擊`] : [];
  if (it.hp) out.push(`生命 ${sign(it.hp, String)}`);
  if (it.might) out.push(`攻擊 ${sign(it.might, pct)}`);
  if (it.guard) out.push(`減傷 ${sign(it.guard, pct)}`);
  if (it.crit) out.push(`暴擊 ${sign(it.crit, pct)}`);
  if (it.speed) out.push(`移速 ${sign(it.speed, v => v.toFixed(2))}`);
  if (it.rollCd) out.push(`閃避冷卻 ${sign(it.rollCd, v => `${v.toFixed(2)} 秒`)}`);
  return out.map(x => x.replaceAll(' ', '\u00a0')).join('　'); // 同一項不從中間斷行
}
