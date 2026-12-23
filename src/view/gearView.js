// 整備畫面的介面。三層：home 環身（分身與身邊五件）→ slot 選單（同部位的裝備）→ book 圖鑑（一次看一件大圖）。
// 只負責顯示與選擇；3D 在 gearStage.js，數值在 gear.js，背包規則在 inventory.js。
import { SLOTS, ITEMS, STAT_VIEW, MAX_LEVEL, BROKEN_LOSS, describe, computeStats } from '../logic/gear.js';
import { BOSSES, MATERIALS, REPAIR, itemOf, hasPlan, craftCost, canCraft, canPay, upgradeCost, upgradeRate, maxWards, canUpgrade } from '../logic/inventory.js';
import { makeStage } from './gearStage.js';

const $ = id => document.getElementById(id), MAIN = ['hp', 'atk', 'guard', 'crit'];
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k !== undefined && k !== '')); return e; };

export function makeGearPanel({ pose, store }) {
  let view = 'home', slot = 'weapon', pick = '', note = null, banner = '', wards = 0, all = false, stage = null;
  const idOf = key => key.split(':')[1], worn = () => store.save.loadout[slot] === idOf(pick), keys = () => Object.keys(ITEMS[slot]).map(id => `${slot}:${id}`);

  // 沒被介面遮住、可以放分身或裝備的範圍
  function region(w, h) {
    const wide = w >= 760, panel = $(view === 'home' ? 'gearHome' : view === 'slot' ? 'gearSheet' : 'gearBook').getBoundingClientRect(), top = $('gearHead').getBoundingClientRect().bottom + 6;
    if (wide) return view === 'home' ? { x: 110, y: top, w: panel.left - 220, h: h - top - 20 } : { x: 20, y: top, w: panel.left - 40, h: h - top - 20 };
    if (view === 'home') return { x: 22, y: top, w: w - 116, h: panel.top - top - 6 };
    return view === 'slot' ? { x: 16, y: top, w: w - 32, h: panel.top - top - 6 } : { x: 14, y: top, w: w - 100, h: panel.top - top - 20 };
  }
  const icon = key => { const i = el('img'); i.alt = ''; i.dataset.key = key; i.src = stage.icons.get(key) ?? 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='; return i; };
  const go = to => { view = to; note = null; banner = ''; wards = 0; draw(); };
  const select = key => { pick = key; note = null; banner = ''; wards = 0; draw(); };
  const turn = n => { const l = keys(); select(l[(l.indexOf(pick) + n + l.length) % l.length]); };
  const change = f => { if (f()) draw(); };

  const cell = (v, now, old = now) => {
    const [num, unit] = v.show(now).split(' '), same = v.show(now) === v.show(old), up = now > old, good = v.low ? !up : up;
    return el('div', '', el('span', '', v.name), el('strong', same ? '' : good ? 'up' : 'down', num, unit ? el('small', '', unit) : '', same ? '' : up ? '▲' : '▼'));
  };
  // 換上（或強化）之後只列出會變的數值
  function compare() {
    const { loadout, gear, broken } = store.save, now = store.stats, next = worn() ? computeStats(loadout, { ...gear, [pick]: gear[pick] + 1 }, broken) : computeStats({ ...loadout, [slot]: idOf(pick) }, gear, broken);
    if (worn() && (broken[pick] || gear[pick] >= MAX_LEVEL)) return [];
    return STAT_VIEW.filter(v => v.show(now[v.key]) !== v.show(next[v.key])).map(v => cell(v, next[v.key], now[v.key]));
  }
  // 選中的那件現在能做什麼：找圖紙 → 製作 → 穿上 → 維修／強化
  function action() {
    const save = store.save, it = itemOf(pick), lv = save.gear[pick], own = lv !== undefined, info = [], btns = [];
    const line = (text, cls) => info.push(el('span', cls, text)), needs = c => info.push(el('div', 'needs', ...Object.entries(c).map(([m, n]) => el('span', save.mats[m] < n ? 'down' : '', `${MATERIALS[m]} ${save.mats[m]}/${n}`))));
    const button = (text, ok, f, cls = '') => { const b = el('button', cls, text); b.disabled = !ok; b.onclick = f; btns.push(b); return b; };
    if (note) line(note.text, note.bad ? 'down' : 'up');
    if (!own && !hasPlan(save, pick)) button(`打贏${BOSSES[it.from].name.split('・')[0]}可獲得圖紙`, false);
    else if (!own) { needs(craftCost(pick)); button(canCraft(save, pick) ? '製作' : '素材不足', canCraft(save, pick), () => { if (store.craft(pick)) { view = 'book'; note = null; banner = '製作完成'; draw(); } }); }
    else if (!worn()) button('穿上', true, () => change(() => { note = { text: '已穿上' }; banner = ''; return store.equip(pick); }));
    else if (save.broken[pick]) { line(`受損中，優點降低 ${Math.round(BROKEN_LOSS * 100)}%，修好才能強化`, 'down'); needs(REPAIR); button('維修', canPay(save, REPAIR), () => change(() => { note = { text: '已修好' }; return store.repair(pick); })); }
    else if (lv >= MAX_LEVEL) button(`已強化到最高 +${MAX_LEVEL}`, false);
    else {
      const max = maxWards(save, pick), rate = upgradeRate(lv, wards = Math.min(wards, max));
      line(rate < 1 ? `成功率 ${Math.round(rate * 100)}%，失敗會受損，退一半素材` : '成功率 100%', rate < 1 ? 'warn' : ''); needs(upgradeCost(save, pick));
      if (upgradeRate(lv) < 1) button(`護符 ${wards}/${save.mats.ward}`, max > 0, () => { wards = (wards + 1) % (max + 1); note = null; draw(); }, 'ward').setAttribute('aria-label', `使用強化護符 ${wards} 個，持有 ${save.mats.ward} 個`);
      button(`強化到 +${lv + 1}`, canUpgrade(save, pick), () => change(() => { const r = store.upgrade(pick, wards); wards = 0; if (r) note = r === 'ok' ? { text: '強化成功！' } : { text: '強化失敗，已退還一半素材', bad: true }; return r; }));
    }
    return [...info, el('div', 'btns', ...btns)];
  }
  const state = key => { const s = store.save, [p, id] = key.split(':'); return s.broken[key] ? '受損' : s.loadout[p] === id ? '使用中' : key in s.gear ? '已擁有' : !hasPlan(s, key) ? '缺圖紙' : canCraft(s, key) ? '可製作' : '素材不足'; };
  const tile = (key, tag, name) => el('i', '', icon(key), store.save.gear[key] ? el('b', '', `+${store.save.gear[key]}`) : '', tag ? el('em', tag === '受損' ? 'bad' : '', tag) : '');
  const name = () => { const lv = store.save.gear[pick]; return itemOf(pick).name + (lv ? ` +${lv}` : ''); };

  function draw() {
    const save = store.save, now = store.stats;
    stage.wear(view === 'home' ? save.loadout : { ...save.loadout, [slot]: idOf(pick) }); stage.show(view === 'book' ? pick : null); // 還沒做的也能試穿
    $('gear').className = view; $('gearHome').hidden = $('gearSlots').hidden = view !== 'home'; $('gearSheet').hidden = view !== 'slot'; $('gearBook').hidden = $('gearName').hidden = view !== 'book';
    $('gearTitle').textContent = view === 'home' ? '整備分身' : SLOTS[slot] + (view === 'book' ? `　${keys().indexOf(pick) + 1}／${keys().length}` : '');
    $('gearMats').replaceChildren(...['dust', 'qinJade'].map(m => el('span', '', `${MATERIALS[m]} ${save.mats[m]}`)));
    $('gearClose').setAttribute('aria-label', view === 'home' ? '關閉' : '返回'); $('gearClose').textContent = view === 'home' ? '✕' : '‹';
    if (view === 'home') {
      $('gearSlots').replaceChildren(...Object.keys(SLOTS).map(s => { const key = `${s}:${save.loadout[s]}`, b = el('button', `tile at-${s}`, tile(key, save.broken[key] ? '受損' : ''), itemOf(key).name); b.setAttribute('aria-label', `${SLOTS[s]}：${itemOf(key).name}`); b.onclick = () => { slot = s; pick = key; go('slot'); }; return b; }));
      $('gearStats').replaceChildren(...STAT_VIEW.filter(v => all || MAIN.includes(v.key)).map(v => cell(v, now[v.key]))); $('gearMore').textContent = all ? '收起' : '看全部數值'; $('gearMore').setAttribute('aria-expanded', all); $('gear').style.setProperty('--home', `${$('gearHome').offsetHeight}px`);
    } else if (view === 'slot') {
      const row = keys().map(key => { const b = el('button', `tile${key in save.gear || hasPlan(save, key) ? '' : ' none'}`, tile(key, state(key)), itemOf(key).name); b.setAttribute('aria-pressed', key === pick); b.onclick = () => select(key); return b; });
      const big = el('button', 'link', '看大圖'); big.onclick = () => go('book'); const diff = compare();
      $('gearSheet').replaceChildren(el('div', 'row', ...row), el('div', 'hd', el('strong', 'se', name()), big), el('span', '', describe(itemOf(pick), save.gear[pick], save.broken[pick])),
        ...(diff.length ? [el('small', 'cap', worn() ? '強化後' : '換上後'), el('div', 'stats', ...diff)] : []), ...action());
    } else {
      $('gearName').replaceChildren(name()); const it = itemOf(pick), diff = compare(), nav = (t, n, l) => { const b = el('button', 'link', t); b.setAttribute('aria-label', l); b.onclick = () => turn(n); return b; };
      $('gearBook').replaceChildren(banner ? el('strong', 'se banner', banner) : '', el('div', 'hd', nav('‹', -1, '上一件'), el('span', '', it.note ?? describe(it, save.gear[pick], save.broken[pick])), nav('›', 1, '下一件')), ...(diff.length ? [el('small', 'cap', worn() ? '強化後' : '換上後'), el('div', 'stats', ...diff)] : []), ...action());
    }
  }
  const close = () => { stage.stop(); $('gear').hidden = true; };
  $('gearDone').onclick = close; $('gearClose').onclick = () => view === 'home' ? close() : go(view === 'book' ? 'slot' : 'home'); $('gearMore').onclick = () => { all = !all; draw(); };
  return {
    get isOpen() { return !$('gear').hidden; }, get stage() { return stage; }, frame: now => stage.frame(now),
    open(key, text = '') { // key：直接打開某一件的圖鑑（例如剛拿到圖紙），text：上面的大字；沒給就從環身開始
      $('gear').hidden = false; stage ??= makeStage($('gearView'), { pose, region, onSwipe: turn, onIcon: (k, url) => { for (const i of document.querySelectorAll(`#gear img[data-key="${k}"]`)) i.src = url; } });
      if (key) { slot = key.split(':')[0]; pick = key; } view = key ? 'book' : 'home'; note = null; banner = text; wards = 0; draw(); stage.start();
    },
  };
}
