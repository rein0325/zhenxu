// 戰鬥畫面：把 battleLogic 的狀態畫出來，並收集搖桿、按鈕、鍵盤輸入。不決定任何勝負規則。
import * as THREE from 'three';
import { BattleLogic, BCFG, CRISIS, MANA, SKILLS, MOVES, ringRadius, laneFront } from '../logic/battleLogic.js';
import { blade, hull } from '../model/toonKit.js';
import { avatarPose, slipSway } from '../model/avatar.js';
import { soldierGeometry } from '../model/qinBoss.js';
import { bossPose } from './bossPose.js';

const $ = id => document.getElementById(id), PI = Math.PI;
const WARN = 0xff4a2a, HIT = 0xfff1d0;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), ease = p => p * p * (3 - 2 * p);

export function makeBattle({ scene, boss, avatar, fx }) {
  let L = null, input = { x: 0, y: 0 }, flash = 0, gait = 0, trailT = 1, banner = '', bannerT = 0, lunge = 0, landed = 0, struckT = 9, lastKind = 'any', lastDir = 'left', motion = false;
  const views = new Map(), keys = new Set();

  // 共用的形狀與材質，只建立一次
  const flat = g => g.rotateX(-PI / 2);
  const G = {
    circle: flat(new THREE.CircleGeometry(1, 40)), rect: flat(new THREE.PlaneGeometry(1, 1)).translate(0, 0, 0.5),
    fan: flat(new THREE.RingGeometry(0.02, 1, 40, 1, -PI / 2 - MOVES.sweep.half, MOVES.sweep.half * 2)),
    wave: new THREE.TorusGeometry(1, 0.07, 8, 64).rotateX(PI / 2),
    sword: blade(0.13, 1.5, 0.4).rotateX(PI), hilt: new THREE.BoxGeometry(0.42, 0.07, 0.12), soldier: soldierGeometry(),
  };
  G.swordHull = hull(G.sword, 0.014); G.soldierHull = hull(G.soldier, 0.012);
  const toon = c => new THREE.MeshToonMaterial({ color: c });
  const M = { bronze: toon(0x5f8f78), gold: toon(0xe0a93a), clay: toon(0xa98a72), ink: new THREE.MeshBasicMaterial({ color: 0x0c0a10, side: THREE.BackSide }), mercury: new THREE.MeshPhongMaterial({ color: 0xb9ccdb, specular: 0xffffff, shininess: 90, emissive: 0x33424f }) };

  // 揮擊的弧光：大小等於武器的攻擊距離，看得出打不打得到
  const trail = new THREE.Mesh(flat(new THREE.RingGeometry(0.6, 1, 32, 1, -PI / 2 - 1.05, 2.1)), new THREE.MeshBasicMaterial({ color: 0x9af2ff, transparent: true, depthWrite: false, side: THREE.DoubleSide })); trail.visible = false; trail.renderOrder = 3; trail.rotation.order = 'YXZ'; scene.add(trail);
  // 弧光常常落在始皇身體裡面：比深度時當作近一公尺，就會蓋過始皇，但還是在分身後面
  trail.material.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    vec4 nearer = projectionMatrix * vec4(mvPosition.xy, min(mvPosition.z + 1.0, -0.2), 1.0); gl_Position.z = nearer.z / nearer.w * gl_Position.w;`); };
  function drawTrail(a, S, dt) {
    if (a.state === 'attack' && a.t >= S.hitAt && a.t - dt < S.hitAt) trailT = 0;
    trailT += dt * 6; trail.visible = trailT < 1; if (!trail.visible) return;
    const last = a.combo === S.combo.length - 1, thin = S.kind === 'spear' && !last ? 0.14 : 1, chop = last && S.kind !== 'spear'; // chop：最後一刀由上往下劈，弧光要立起來，留一點斜度從背後才看得到
    trail.position.set(a.x, chop ? 1.05 : 0.85, a.z); trail.rotation.set(chop ? -0.45 : 0, a.yaw, chop ? PI / 2 - 0.4 : S.kind === 'spear' ? 0 : a.combo % 2 ? -0.35 : 0.35); trail.scale.set(S.range * thin, 1, S.range); trail.material.color.set(L.buff > 0 ? 0xffc94a : 0x9af2ff); trail.material.opacity = (1 - trailT) * (last ? 0.85 : 0.6);
  }

  function makeHazard(h) {
    const g = new THREE.Group(); g.position.set(h.x, 0, h.z); g.rotation.y = h.yaw || 0; scene.add(g);
    const decal = (geo, o, y) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: WARN, transparent: true, opacity: o, depthWrite: false, side: THREE.DoubleSide })); m.position.y = y; m.renderOrder = -1; g.add(m); return m; };
    const v = { g, props: [] }, shape = { circle: G.circle, fan: G.fan, rect: G.rect, lane: G.rect, ring: G.circle }[h.shape];
    v.size = h.shape === 'rect' || h.shape === 'lane' ? [h.w * 0.97, h.len] : [h.r || 0.8, h.r || 0.8];
    v.base = decal(shape, 0.3, 0.02 + h.id % 9 * 0.001); v.base.scale.set(v.size[0], 1, v.size[1]);
    v.fill = decal(shape, 0.45, 0.032 + h.id % 9 * 0.001);
    if (h.move === 'rain') { const s = new THREE.Group(); s.add(new THREE.Mesh(G.sword, M.bronze), new THREE.Mesh(G.swordHull, M.ink)); const k = new THREE.Mesh(G.hilt, M.gold); s.add(k); s.rotation.y = h.id; g.add(s); v.sword = s; }
    if (h.shape === 'ring') { v.wave = new THREE.Mesh(G.wave, M.mercury); g.add(v.wave); }
    if (h.shape === 'lane') for (let i = 0; i < 3; i++) { const s = new THREE.Group(); s.add(new THREE.Mesh(G.soldier, M.clay), new THREE.Mesh(G.soldierHull, M.ink)); g.add(s); v.props.push(s); }
    return v;
  }
  function drawHazard(h, v, t) {
    v.g.visible = h.age >= 0; if (!v.g.visible) return;
    const p = clamp(h.age / h.warn, 0, 1), live = h.age >= h.warn;
    const long = h.shape === 'rect' || h.shape === 'lane';
    v.fill.scale.set(long ? v.size[0] : v.size[0] * p, 1, v.size[1] * Math.max(0.01, p));
    v.fill.material.color.set(live ? HIT : WARN); v.fill.material.opacity = live ? 0.75 : 0.4;
    if (h.shape === 'lane' && live) v.fill.material.opacity = 0;
    if (v.sword) v.sword.position.y = 1.4 + (1 - clamp((h.age - h.warn + 0.22) / 0.22, 0, 1)) * 4.5;
    if (v.wave) { v.base.visible = v.fill.visible = !live; const r = Math.max(0.01, ringRadius(h)); v.wave.visible = live; v.wave.scale.set(r, 2.2, r); v.wave.position.y = 0.12; }
    v.props.forEach((s, i) => { // 先在盡頭列隊升起，再向前衝鋒；跑到底就沉入地面
      const z = laneFront(h) - i * 0.55, sink = z > h.len - 0.3 ? 1 : 0;
      s.position.set((i % 2 - 0.5) * 0.3, -1.5 * (1 - ease(clamp(p * 1.6, 0, 1))) - sink * 1.6 + (live ? Math.abs(Math.sin(t * 16 + i)) * 0.08 : 0), z); s.rotation.x = live ? 0.25 : 0;
    });
  }
  const drop = v => { scene.remove(v.g); v.base.material.dispose(); v.fill.material.dispose(); };

  // ---- 特效：短暫擴散的光圈（命中、落地）----
  const pops = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(G.circle, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0 })); m.visible = false; m.renderOrder = 3; scene.add(m); return { m, t: 1, r: 1 }; }); let popI = 0;
  const pop = (x, y, z, r, c, face) => { const o = pops[popI++ % pops.length]; o.t = 0; o.r = r; o.m.position.set(x, y, z); o.m.rotation.set(face ? PI / 2 : 0, 0, 0); o.m.material.color.set(c); };
  const say = (s, t = 1.6) => { banner = s; bannerT = t; };

  function onEvent(n, d) {
    const b = L?.boss, a = L?.avatar;
    if (n === 'cast') { say(MOVES[d].name, 1.8); fx.tone(80, 160, 0.4, 0.14); }
    if (n === 'strike') {
      if (d.move === 'rain') { fx.tone(900, 120, 0.12, 0.12, 'triangle'); pop(d.x, 0.05, d.z, d.r * 1.5, 0xe0a93a); }
      if (d.move === 'leap') { fx.shake(0.9); fx.burst(d); fx.tone(110, 28, 0.7, 0.5, 'square'); fx.buzz(160); }
      if (d.move === 'sweep' || d.move === 'dash') { fx.tone(600, 90, 0.25, 0.25); fx.shake(0.25); }
      if (d.move === 'mercury') { fx.tone(60, 240, 0.8, 0.25, 'sine'); fx.shake(0.3); }
      if (d.move === 'army') { fx.tone(70, 45, 0.9, 0.18, 'square'); fx.shake(0.35); }
    }
    if (n === 'perfect') { slow = 0.3; fx.number(a.x, 1.9, a.z, '完美閃避！', true); pop(a.x, 0.05, a.z, 1.3, 0x5fd3ec); fx.tone(700, 1600, 0.25, 0.18, 'triangle'); fx.buzz(50); }
    if (n === 'swing') fx.tone(700, 300, 0.1, 0.06, 'triangle');
    if (n === 'bossHit') { flash = 1; fx.number(b.x, 2.8, b.z, d.crit ? `${d.dmg}！` : d.dmg, d.crit); if (d.crit) fx.tone(1200, 500, 0.15, 0.12, 'triangle'); pop(b.x * 0.8 + a.x * 0.2, 1.4, b.z * 0.8 + a.z * 0.2, 0.4, HIT, true); fx.tone(260, 90, 0.12, 0.2, 'square'); }
    if (n === 'hurt') { fx.shake(0.5); fx.tone(200, 60, 0.2, 0.25); fx.buzz(80); }
    if (n === 'phase') { say(d === 1 ? '第二階段　金人甦醒' : '最終階段　萬俑聽令', 2.4); fx.shake(0.8); fx.tone(130, 45, 1.4, 0.45); fx.buzz([200, 60, 200]); }
    if (n === 'stagger') say('始皇力竭，快攻擊！', 2.4);
    if (n === 'aim') { lastKind = d; fx.tone(d === 'any' ? 420 : 300, d === 'any' ? 520 : 460, 0.18, 0.12, 'triangle'); }
    if (n === 'dodging') { lastDir = d; fx.sway(d === 'left' ? -1 : 1); fx.tone(500, 240, 0.12, 0.06, 'triangle'); }
    if (n === 'dodged') { struckT = 0; verdict(`閃過了！魔力 +${MANA.dodge}`, true); fx.tone(1300, 700, 0.18, 0.2, 'triangle'); fx.buzz(40); }
    if (n === 'shield') { fx.tone(400, 900, 0.3, 0.15, 'sine'); }
    if (n === 'shielded') { struckT = 0; verdict('護盾擋下了！', true); fx.shake(0.4); fx.tone(900, 200, 0.35, 0.3, 'triangle'); fx.buzz(80); }
    if (n === 'heal') { fx.number(a.x, 1.7, a.z, `+${d}`, false, 'heal'); pop(a.x, 0.05, a.z, 1, 0x5fcf7a); fx.tone(500, 1000, 0.35, 0.14, 'sine'); }
    if (n === 'empower') { pop(a.x, 0.05, a.z, 1, 0xffc94a); fx.tone(200, 800, 0.4, 0.16, 'triangle'); }
    if (n === 'bind') { say('始皇被定住了！'); pop(b.x, 0.05, b.z, 1.4, 0xb28cff); fx.shake(0.3); fx.tone(240, 120, 0.5, 0.2, 'square'); }
    if (n === 'playerHit') { struckT = 0; verdict(`−${d}`, false); fx.hurt(); fx.shake(1); fx.tone(160, 40, 0.4, 0.45, 'square'); fx.buzz(220); }
    if (n === 'lose') { fx.lose(L); say('先撤退！', 9); fx.tone(200, 40, 1.4, 0.35); }
    if (n === 'down') { release(); say('分身倒下！始皇朝你來了', 1.6); verdictT = 9; fx.tone(220, 50, 0.9, 0.3); fx.buzz(300); }
    if (n === 'revive') { say('分身歸來！始皇暈眩，快反擊！', 2.4); fx.tone(300, 900, 0.5, 0.2, 'triangle'); }
    if (n === 'win') { fx.win(L); fx.shake(1); fx.burst(b); fx.tone(180, 720, 1.4, 0.3, 'triangle'); fx.buzz([100, 80, 300]); }
  }

  // ---- 輸入 ----
  // 兩種操控。swipe：點一下攻擊（按住連續攻擊），往任意方向滑就往那邊閃。stick：左半邊按哪裡，搖桿就出現在哪裡，右下是按鈕
  const TAP = 28, HOLD = 0.22; // 手指移動超過幾像素算滑動；按住超過幾秒算連續攻擊
  const stick = $('stick'), knob = $('knob'), touch = $('touch'), fingers = new Map(); let sid = null, mode = 'swipe', home = null, slow = 0;
  const moveStick = e => { const R = 62; let x = (e.clientX - home.x) / R, y = (e.clientY - home.y) / R; const d = Math.hypot(x, y); if (d > 1) { x /= d; y /= d; } input = { x, y: -y }; knob.style.transform = `translate(${x * R * 0.6}px,${y * R * 0.6}px)`; };
  const dropStick = () => { sid = null; home = null; input = { x: 0, y: 0 }; knob.style.transform = stick.style.left = stick.style.top = stick.style.bottom = ''; };
  const flick = (dx, dy) => { const d = Math.hypot(dx, dy) || 1, w = toWorld(dx / d, -dy / d); L?.step(w.x, w.z); };
  touch.addEventListener('pointerdown', e => {
    if (!L || paused) return; touch.setPointerCapture(e.pointerId);
    if (mode === 'swipe') { fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: 0, done: false }); return; }
    if (sid !== null || e.clientX > innerWidth / 2) return; sid = e.pointerId;
    home = { x: clamp(e.clientX, 70, innerWidth - 70), y: clamp(e.clientY, 70, innerHeight - 70) }; Object.assign(stick.style, { left: `${home.x - 64}px`, top: `${home.y - 64}px`, bottom: 'auto' }); moveStick(e);
  });
  touch.addEventListener('pointermove', e => {
    if (e.pointerId === sid) return moveStick(e); const f = fingers.get(e.pointerId); if (!f || f.done) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y; if (Math.hypot(dx, dy) >= TAP) { f.done = true; if (!paused) flick(dx, dy); }
  });
  touch.addEventListener('pointerup', e => { if (e.pointerId === sid) dropStick(); const f = fingers.get(e.pointerId); fingers.delete(e.pointerId); if (f && !f.done && f.t < HOLD && !paused) attack(); });
  touch.addEventListener('pointercancel', e => { if (e.pointerId === sid) dropStick(); fingers.delete(e.pointerId); });
  const release = () => { dropStick(); fingers.clear(); keys.clear(); }; // 危機開始時操作區會藏起來，手指放開的事件收不到

  // 本體危機：閃避由動作感測器觸發（見 motion.js）；沒有感測器時，在畫面上左右滑
  let swipe = null, verdictT = 9; const verdict = (text, good) => { $('verdict').textContent = text; $('verdict').className = good ? 'up' : 'down'; verdictT = 0; };
  $('guard').addEventListener('pointerdown', e => { swipe = { id: e.pointerId, x: e.clientX }; $('guard').setPointerCapture(e.pointerId); });
  $('guard').addEventListener('pointermove', e => { if (swipe?.id !== e.pointerId) return; const d = e.clientX - swipe.x; if (Math.abs(d) > 36) { swipe = null; dodge(d < 0 ? 'left' : 'right'); } });
  for (const n of ['pointerup', 'pointercancel']) $('guard').addEventListener(n, () => { swipe = null; });
  let paused = false; const live = f => () => { if (L && !paused) f(); }, dodge = d => { if (L && !paused) L.dodge(d); };
  $('shield').addEventListener('pointerdown', live(() => L.shield())); $('resummon').addEventListener('pointerdown', live(() => L.resummon()));
  const skillBtns = Object.entries(SKILLS).map(([id, K]) => { const b = document.createElement('button'); b.append(K.name, Object.assign(document.createElement('small'), { textContent: K.cost })); b.setAttribute('aria-label', `${K.name}，消耗魔力 ${K.cost}`); b.addEventListener('pointerdown', live(() => L.use(id))); $('skills').append(b); return { id, b, small: b.lastChild }; });
  // 定身的光環、護盾的光罩
  const bindRings = [0.7, 1.5, 2.3].map(y => { const m = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 8, 40).rotateX(PI / 2), new THREE.MeshBasicMaterial({ color: 0xb28cff, transparent: true })); m.visible = false; m.position.y = y; m.scale.setScalar(1.36); scene.add(m); return m; });
  function drawSupport(dt, t) {
    const p = L.player, c = L.crisis, A = c?.atk; verdictT += dt; $('guard').hidden = !c; $('crisisPad').hidden = !c; $('pad').hidden = !!c || L.over;
    $('mpNum').textContent = `${Math.floor(p.mana)}/${MANA.max}`; $('mp').style.transform = `scaleX(${p.mana / MANA.max})`;
    bindRings.forEach((m, i) => { m.visible = L.boss.state === 'bound'; m.position.x = L.boss.x; m.position.z = L.boss.z; m.rotation.set(Math.sin(t * 3 + i) * 0.15, 0, Math.cos(t * 3 + i) * 0.15); });
    if (!c) { for (const { id, b, small } of skillBtns) { b.classList.toggle('off', !L.canUse(id)); b.classList.toggle('on', id === 'empower' && L.buff > 0); small.textContent = L.cds[id] > 0 ? `${Math.ceil(L.cds[id])} 秒` : SKILLS[id].cost; } return; }
    $('shieldFx').hidden = !p.shield; $('shield').classList.toggle('off', !L.canShield); $('shieldNote').textContent = p.shield ? '已展開' : `魔力 ${MANA.shield}`;
    $('resummon').classList.toggle('off', !L.canResummon); $('resummonNote').textContent = p.mana < MANA.summon ? `魔力 ${Math.floor(p.mana)}/${MANA.summon}` : L.summonWait > 0 ? `還要 ${Math.ceil(L.summonWait)} 秒` : `魔力 ${MANA.summon}`;
    $('verdict').style.opacity = clamp(3 - verdictT * 3, 0, 1); $('cue').hidden = !A; $('crisisTip').hidden = !!A || L.avatar.t > CRISIS.intro; $('crisisTip').textContent = motion ? '站在原地，拿著手機往旁邊側身閃避' : '左右滑動畫面閃避'; if (!A) return;
    const open = A.warn - A.age <= CRISIS.dodge - 0.05, any = A.kind === 'any'; // 變金色就是可以閃了
    $('cue').className = `${A.kind}${open ? ' now' : ''}`; $('cueIcon').textContent = any ? '◀ ▶' : A.kind === 'left' ? '◀' : '▶'; $('cueText').textContent = any ? '往旁邊閃' : A.kind === 'left' ? '往左閃' : '往右閃';
    $('cueRing').style.transform = `scale(${1 + 1.1 * clamp(1 - A.age / A.warn, 0, 1)})`;
  }
  let viewYaw = 0;
  const toWorld = (x, y) => { const s = Math.sin(viewYaw), c = Math.cos(viewYaw); return { x: x * c - y * s, z: -x * s - y * c }; };
  const world = () => { // 搖桿「上」＝鏡頭前方
    const x = clamp(input.x + (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0), -1, 1), y = clamp(input.y + (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0), -1, 1);
    return toWorld(x, y);
  };
  const attack = () => L?.attack(), roll = () => { const w = world(); L?.roll(w.x, w.z); };
  $('atk').addEventListener('pointerdown', attack); $('dodge').addEventListener('pointerdown', roll);
  addEventListener('keydown', e => { if (!L) return; if (!keys.has(e.code) && L.crisis) { if (paused) return; if (e.code === 'KeyJ' || e.code === 'Space') L.shield(); if (e.code === 'KeyR') L.resummon(); if (e.code === 'KeyA' || e.code === 'ArrowLeft') L.dodge('left'); if (e.code === 'KeyD' || e.code === 'ArrowRight') L.dodge('right'); } else if (!keys.has(e.code)) { const k = Object.keys(SKILLS)[+e.code.match(/^Digit([1-9])$/)?.[1] - 1]; if (k && !paused) L.use(k); if (e.code === 'KeyJ' || e.code === 'Space') attack(); if (e.code === 'KeyK' || e.code.startsWith('Shift')) roll(); } keys.add(e.code); if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); });
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());

  const twist = (f, y, dt) => { f.j.chest.rotation.y += (y - f.j.chest.rotation.y) * (1 - Math.exp(-20 * dt)); };

  function clear() { for (const v of views.values()) drop(v); views.clear(); for (const o of pops) { o.t = 1; o.m.visible = false; } }
  return {
    get logic() { return L; }, dodge, set motion(v) { motion = v; }, get mode() { return mode; },
    set mode(m) { mode = m; release(); document.body.classList.toggle('swipe', m === 'swipe'); },
    start(spawn, stats) {
      clear(); const b = spawn.boss, av = spawn.avatar, d = spawn.dir;
      L = new BattleLogic({ dir: d, boss: { x: b.x, z: b.z }, avatar: { x: d.x * av.dist - d.z * av.side, z: d.z * av.dist + d.x * av.side }, stats, center: spawn.arenaDist, ...spawn.limits, onEvent });
      lunge = 0; struckT = verdictT = 9; $('hud').hidden = $('pad').hidden = false; avatar.root.rotation.order = 'YXZ';
      $('ticks').replaceChildren(...BCFG.phaseAt.map(p => { const i = document.createElement('i'); i.style.left = `${p * 100}%`; return i; })); say(mode === 'swipe' ? '點一下攻擊，滑動閃避' : '開戰！', mode === 'swipe' ? 3 : 1.2); slow = 0; release();
    },
    stop() {
      clear(); L = null; trail.visible = false; $('hud').hidden = $('pad').hidden = $('guard').hidden = $('crisisPad').hidden = true; avatar.behind = false; for (const m of bindRings) m.visible = false; swipe = null; keys.clear(); boss.flash(0); boss.wheel.visible = true;
      for (const f of [boss, avatar]) { f.j.chest.rotation.y = 0; f.root.rotation.x = 0; }
    },
    update(dt, t, yaw, pose, stop) {
      viewYaw = yaw; paused = stop; if (paused) fingers.clear(); else { for (const f of fingers.values()) if (!f.done && (f.t += dt) >= HOLD) L.attack(); if (slow > 0) { slow -= dt; dt *= 0.3; } L.update(dt, world()); } // 完美閃避的瞬間放慢
      const b = L.boss, a = L.avatar;
      for (const h of L.hazards) { if (!views.has(h.id)) views.set(h.id, makeHazard(h)); drawHazard(h, views.get(h.id), t); }
      const alive = new Set(L.hazards.map(h => h.id)); for (const [id, v] of views) if (!alive.has(id)) { drop(v); views.delete(id); }

      const fade = b.state === 'dead' ? clamp(1 - (b.t - 1) / 1.5, 0, 1) : 1;
      struckT += dt; { const A = L.crisis?.atk, want = b.state !== 'crisis' ? 0 : struckT < 0.25 || (A && A.warn - A.age < 0.12) ? 1.1 : 0; lunge += (want - lunge) * (1 - Math.exp(-(want ? 22 : 7) * dt)); } // 出招瞬間撲向鏡頭，只是畫面，不影響判定
      const near = lunge / (Math.hypot(b.x, b.z) || 1), bx = b.x * (1 - near), bz = b.z * (1 - near);
      boss.root.visible = boss.shadow.visible = fade > 0.01; boss.setOpacity(fade); boss.root.position.set(bx, b.y, bz); boss.root.rotation.y = b.yaw;
      boss.shadow.position.set(bx, 0.015, bz); boss.shadow.material.opacity = 0.45 * fade / (1 + b.y);
      const [bp, bt] = bossPose(L, t, struckT, lastKind); pose(boss, dt, bp); twist(boss, bt, dt);
      boss.animate(dt, t, b.state === 'phase' ? 1 : L.phase * 0.25 + (b.state === 'cast' ? 0.4 : 0));
      boss.wheel.visible = b.move !== 'rain' || b.state !== 'cast'; // 光輪的劍飛出去了
      flash = Math.max(0, flash - dt * 7); boss.flash(flash);

      gait += a.pace * dt * 5.2; // 步伐依實際速度，腳才不會滑
      const tumble = a.state === 'roll' && a.style === 'roll', slip = slipSway(a), across = a.state === 'roll' && (a.style === 'left' || a.style === 'right'), hop = across ? slip.step : a.state === 'roll' && !tumble ? clamp((a.t - BCFG.hop.from) / (BCFG.hop.to - BCFG.hop.from), 0, 1) : 0;
      if (hop === 1 && landed < 1) { const o = a.style === 'left' ? 0.35 : a.style === 'right' ? -0.35 : 0; pop(a.x + Math.cos(a.yaw) * o, 0.04, a.z - Math.sin(a.yaw) * o, o ? 0.45 : 0.8, 0xe8e0d0); fx.tone(130, 60, 0.07, o ? 0.08 : 0.12); } landed = hop; // 落地：揚塵和腳步聲
      const S = L.stats, [ap, at] = avatarPose(a, S, t, gait), quick = a.state === 'attack' && !(a.rush > 0 && a.pace) || a.state === 'roll' && !tumble ? dt * 2.2 : dt, spin = tumble ? a.t / BCFG.roll.time * PI * 2 : a.state === 'down' ? -PI / 2 * clamp(a.t * 4, 0, 1) : 0;
      avatar.root.visible = avatar.shadow.visible = true; avatar.sway = slip; avatar.root.rotation.set(spin, a.yaw, 0);
      const up = tumble ? 0.53 : 0.75, back = Math.sin(spin) * up; // 以身體中心翻轉
      avatar.root.position.set(a.x - Math.sin(a.yaw) * back, a.state === 'down' ? 0.15 * clamp(a.t * 4, 0, 1) : tumble ? 0.6 * (1 - Math.cos(spin)) * 0.75 : ({ back: 0.22, dash: 0.15 }[a.style] ?? 0) * Math.sin(PI * hop), a.z - Math.cos(a.yaw) * back);
      if (a.state === 'down') avatar.root.position.set(a.x, 0.15, a.z);
      avatar.shadow.position.set(a.x, 0.015, a.z); pose(avatar, quick, ap); twist(avatar, at, quick); avatar.animate(dt, t, a.state === 'roll' ? 1 : a.moving ? a.pace / 2.6 : a.state === 'attack' ? 0.5 : 0.1, !tumble && a.state !== 'down'); drawTrail(a, S, dt);
      avatar.setOpacity(a.state === 'down' ? 0.5 : a.safe > 0 && a.state !== 'roll' && Math.sin(t * 40) > 0 ? 0.4 : 1);

      { const r = Math.hypot(b.x, b.z) || 1, deep = (a.x * b.x + a.z * b.z) / r, side = Math.abs(a.x * b.z - a.z * b.x) / r; avatar.behind = deep > r && side / deep * r < 1.6 && b.state !== 'dead'; }
      for (const o of pops) { o.t += dt * 5; o.m.visible = o.t < 1; if (o.m.visible) { o.m.scale.setScalar(o.r * (0.3 + o.t * 0.7)); o.m.material.opacity = (1 - o.t) * 0.8; } }
      drawSupport(dt, t); bannerT -= dt;
      $('bossHp').style.transform = `scaleX(${b.hp / BCFG.bossHp})`; $('meHp').style.transform = `scaleX(${a.hp / S.hp})`; $('meNum').textContent = `${a.hp}/${S.hp}`; $('youHp').style.transform = `scaleX(${L.player.hp / CRISIS.hp})`; $('youNum').textContent = `${L.player.hp}/${CRISIS.hp}`; $('dodge').classList.toggle('wait', a.rollCd > 0);
      if (L.lost) return '先撤退！'; if (L.over) return '始皇・地宮之主 已被擊敗！';
      if (L.crisis && a.t > CRISIS.intro) return L.canResummon ? '魔力足夠，快重新召喚！' : '閃開攻擊，存魔力召喚分身';
      return bannerT > 0 ? banner : '';
    },
  };
}
