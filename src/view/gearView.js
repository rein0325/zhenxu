// 整備畫面：轉動分身、換裝備、製作、強化、維修、看數值變化。只負責顯示與選擇；數值在 gear.js，背包規則在 inventory.js。
import * as THREE from 'three';
import { SLOTS, ITEMS, STAT_VIEW, MAX_LEVEL, BROKEN_LOSS, describe } from '../logic/gear.js';
import { BOSSES, MATERIALS, REPAIR, itemOf, hasPlan, craftCost, canCraft, canPay, upgradeCost, upgradeRate, maxWards, canUpgrade } from '../logic/inventory.js';
import { makeAvatar, idlePose } from '../model/avatar.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

export function makeGearPanel({ pose, store }) {
  let before = store.stats, slot = 'weapon', pick = '', note = '', wards = 0, stage = null, yaw = 0.45, drag = null;

  function openStage() { // 第一次打開才建立預覽畫面
    const renderer = new THREE.WebGLRenderer({ canvas: $('gearView'), antialias: true, alpha: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    scene.add(new THREE.HemisphereLight(0xffffff, 0x56504a, 2)); const sun = new THREE.DirectionalLight(0xfff2dd, 2.2); sun.position.set(2, 4, 5); scene.add(sun);
    const doll = makeAvatar(scene); doll.root.visible = doll.shadow.visible = true; doll.shadow.position.y = 0.003;
    return { renderer, scene, cam, doll, last: 0 };
  }
  function frame(now) {
    const { renderer, scene, cam, doll } = stage, c = renderer.domElement, w = c.clientWidth, h = c.clientHeight, dt = Math.min(0.05, Math.max(0, (now - stage.last) / 1000)); stage.last = now;
    if (!w || !h) return;
    const size = renderer.getSize(new THREE.Vector2()); if (size.x !== w || size.y !== h) { renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    pose(doll, dt, idlePose(ITEMS.weapon[doll.loadout.weapon].kind, now / 1000)); doll.animate(dt, now / 1000, 0.12); doll.root.rotation.y = yaw;
    const d = 4.1 * Math.max(1, 0.72 / cam.aspect); cam.position.set(0, 1.2, d); cam.lookAt(0, 0.9, 0); renderer.render(scene, cam);
  }
  $('gearView').addEventListener('pointerdown', e => { drag = e.clientX; e.target.setPointerCapture(e.pointerId); });
  $('gearView').addEventListener('pointermove', e => { if (drag === null) return; yaw += (e.clientX - drag) * 0.012; drag = e.clientX; });
  for (const n of ['pointerup', 'pointercancel']) $('gearView').addEventListener(n, () => { drag = null; });

  // f 回傳 false 代表沒有改變；doll 一律穿目前選的那件，還沒做的也能試穿
  const change = f => { const old = store.stats; if (!f()) return; before = old; draw(); };
  const wear = () => { const [s, id] = pick.split(':'); stage?.doll.equip({ ...store.save.loadout, [s]: id }); };
  const select = key => { pick = key; note = ''; wards = 0; before = store.stats; };
  function draw() {
    const now = store.stats, save = store.save, { loadout, gear, mats, broken } = save; wear();
    $('gearStats').replaceChildren(...STAT_VIEW.map(v => {
      const d = now[v.key] - before[v.key], same = v.show(now[v.key]) === v.show(before[v.key]), good = v.low ? d < 0 : d > 0, box = el('div');
      box.append(el('span', '', v.name), el('strong', same ? '' : good ? 'up' : 'down', v.show(now[v.key]) + (same ? '' : d > 0 ? ' ▲' : ' ▼'))); return box;
    }));
    $('gearTabs').replaceChildren(...Object.entries(SLOTS).map(([id, name]) => { const b = el('button', '', name); b.setAttribute('aria-pressed', id === slot); b.onclick = () => { slot = id; select(`${id}:${store.save.loadout[id]}`); draw(); }; return b; }));
    $('gearItems').replaceChildren(...Object.entries(ITEMS[slot]).map(([id, item]) => {
      const key = `${slot}:${id}`, own = key in gear, b = el('button', own ? '' : 'none'); b.setAttribute('aria-pressed', key === pick);
      const head = el('div'); head.append(el('strong', '', item.name + (gear[key] ? ` +${gear[key]}` : ''))); if (loadout[slot] === id) head.append(el('em', '', '使用中')); if (broken[key]) head.append(el('em', 'bad', '受損'));
      b.append(head, el('span', '', describe(item, gear[key], broken[key]))); if (!own) b.append(el('span', 'lock', hasPlan(save, key) ? '可製作' : '需要圖紙')); else if (item.note) b.append(el('span', 'note', item.note));
      b.onclick = () => { select(key); if (!own || loadout[slot] === id) draw(); else change(() => store.equip(key)); }; return b;
    }));
    action(save, mats);
  }
  // 選中的那件現在能做什麼：找圖紙 → 製作 → 穿上 → 維修／強化
  function action(save, mats) {
    const it = itemOf(pick), lv = save.gear[pick], own = lv !== undefined, info = el('div'), btns = el('div', 'btns');
    const button = (text, ok, f, cls = '') => { const b = el('button', cls, text); b.disabled = !ok; b.onclick = f; btns.append(b); return b; };
    const needs = c => { for (const [m, n] of Object.entries(c)) info.append(el('span', mats[m] < n ? 'down' : '', `${MATERIALS[m]} ${mats[m]}/${n}`)); };
    info.append(el('strong', '', it.name + (own ? ` +${lv}` : '')));
    if (note) info.append(el('span', note.bad ? 'down' : 'up', note.text));
    if (!own && !hasPlan(save, pick)) { info.append(el('span', '', `打贏${BOSSES[it.from].name.split('・')[0]}可獲得圖紙`)); button('製作', false); }
    else if (!own) { if (it.from) info.append(el('span', '', '已有圖紙')); needs(craftCost(pick)); button('製作', canCraft(save, pick), () => change(() => { const ok = store.craft(pick); if (ok) note = { text: '製作完成！' }; return ok; })); }
    else if (save.loadout[slot] !== pick.split(':')[1]) button('穿上', true, () => change(() => { note = ''; return store.equip(pick); }));
    else if (save.broken[pick]) { info.append(el('span', 'down', `受損中，優點降低 ${Math.round(BROKEN_LOSS * 100)}%，修好才能強化`)); needs(REPAIR); button('維修', canPay(save, REPAIR), () => change(() => { note = { text: '已修好' }; return store.repair(pick); })); }
    else if (lv >= MAX_LEVEL) { info.append(el('span', '', `已強化到最高 +${MAX_LEVEL}`)); button('最高級', false); }
    else {
      const max = maxWards(save, pick), rate = upgradeRate(lv, wards = Math.min(wards, max)), pct = `${Math.round(rate * 100)}%`;
      info.append(el('span', '', `下一級：${describe(it, lv + 1)}`), el('span', rate < 1 ? 'warn' : '', rate < 1 ? `成功率 ${pct}，失敗會受損，退一半素材` : '成功率 100%')); needs(upgradeCost(save, pick));
      if (upgradeRate(lv) < 1) button(`護符 ${wards}/${mats.ward}`, max > 0, () => { wards = (wards + 1) % (max + 1); note = ''; draw(); }, 'ward').setAttribute('aria-label', `使用強化護符 ${wards} 個，持有 ${mats.ward} 個`);
      button('強化', canUpgrade(save, pick), () => change(() => { const r = store.upgrade(pick, wards); wards = 0; if (r) note = r === 'ok' ? { text: '強化成功！' } : { text: '強化失敗，已退還一半素材', bad: true }; return r; }));
    }
    $('gearUp').replaceChildren(info, btns);
  }
  $('gearDone').onclick = () => { stage.renderer.setAnimationLoop(null); $('gear').hidden = true; };
  return {
    get isOpen() { return !$('gear').hidden; }, get stage() { return stage; }, frame,
    open(key) { // key：直接選好某一件；沒給就停在目前部位正在用的那件
      if (key) slot = key.split(':')[0]; select(key || `${slot}:${store.save.loadout[slot]}`); $('gear').hidden = false; stage ??= openStage(); draw(); stage.last = performance.now(); stage.renderer.setAnimationLoop(frame);
    },
  };
}
