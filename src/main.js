import * as THREE from 'three';
import { SpawnLogic, CFG } from './logic/spawnLogic.js';
import { makeQinBoss } from './model/qinBoss.js';
import { makeAvatar, idlePose } from './model/avatar.js';
import { makeGearPanel } from './view/gearView.js';
import { SLOTS, describe } from './logic/gear.js';
import { BOSSES, MATERIALS, itemOf, makeStore } from './logic/inventory.js';
import { makeBattle } from './view/battleView.js';
import { BCFG } from './logic/battleLogic.js';
import { MotionLogic, LeanLogic } from './logic/motion.js';
import { makeAR } from './view/arView.js';
import { locate, howFar, cleanVisited, LANDMARKS } from './logic/places.js';
import { makeTitle } from './view/titleView.js';

const $ = id => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 100);
camera.position.set(0, CFG.eyeHeight, 0);
const hemi = new THREE.HemisphereLight(0xffffff, 0x56504a, 2); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dd, 2.2); sun.position.set(3, 6, 4); scene.add(sun);
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const boss = makeQinBoss(scene, 3.4), avatar = makeAvatar(scene, 1.5);
// 模型載完才能開始，不然網路慢時會打到隱形的始皇，或分身沒有身體；失敗時按鈕變成重試
const startText = $('goCam').textContent; $('goCam').disabled = $('goSim').disabled = true; $('goCam').textContent = '始皇甦醒中…';
Promise.all([boss.ready, avatar.ready]).then(() => { $('goCam').disabled = $('goSim').disabled = false; $('goCam').textContent = startText; },
  () => { $('goCam').disabled = false; $('goCam').textContent = '載入失敗，點這裡重試'; $('goCam').onclick = () => location.reload(); });

const ring = (r0, r1, c) => { const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48), new THREE.MeshBasicMaterial({ color: c, transparent: true, side: THREE.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); return m; };
const marker = ring(0.45, 0.6, 0xffffff), omenRing = ring(0.8, 1, 0x4dffc0), shock = ring(0.85, 1, 0xf2e2c8);
const DUST = 90, dustV = [], dustGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(DUST * 3), 3));
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xc9b99c, size: 0.16, transparent: true, depthWrite: false })); dust.visible = false; dust.frustumCulled = false; scene.add(dust);
let fxT = 9;
function burst(b) {
  fxT = 0; shock.position.set(b.x, 0.02, b.z);
  for (let i = 0; i < DUST; i++) { const a = Math.random() * 6.28, s = 0.8 + Math.random() * 2.2; dustGeo.attributes.position.setXYZ(i, b.x, 0.1, b.z); dustV[i] = [Math.cos(a) * s, 0.6 + Math.random() * 2, Math.sin(a) * s]; }
}

// 模擬場景：只在電腦模式出現，代替真實的廣場與台座
const sim = new THREE.Group(); scene.add(sim); sim.visible = false;
const SIM = { d: 9, top: 1.2 };
{ const g = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x8c8a80 })); g.rotation.x = -Math.PI / 2; g.position.y = -0.01;
  const stone = new THREE.MeshStandardMaterial({ color: 0xb9b2a3 });
  const p = new THREE.Mesh(new THREE.BoxGeometry(1.4, SIM.top, 1.4), stone); p.position.set(0, SIM.top / 2, -SIM.d - 0.7);
  sim.add(g, p, new THREE.GridHelper(60, 60, 0x6f6d65, 0x7c7a71)); }

// ---- 聲音（全部即時合成，沒有外部素材）----
let ac;
function tone(f0, f1, dur, vol, type = 'sawtooth') {
  if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(vol, t + 0.04); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
}
// 傷害數字：從命中點往上飄
const nums = Array.from({ length: 8 }, () => { const e = document.createElement('div'); e.className = 'num'; e.hidden = true; document.body.append(e); return { e, t: 1, p: new THREE.Vector3() }; }); let numI = 0;
function number(x, y, z, text, big, cls = '') { const n = nums[numI++ % nums.length]; n.t = 0; n.p.set(x + (Math.random() - 0.5) * 0.4, y, z); n.e.textContent = text; n.e.className = `num${big ? ' big' : ''} ${cls}`; }
function drawNumbers(dt) { for (const n of nums) { n.t += dt * 1.4; n.e.hidden = n.t >= 1; if (n.t >= 1) continue; const q = n.p.clone(); q.y += n.t * 0.6; q.project(camera); if (q.z > 1) { n.e.hidden = true; continue; } n.e.style.transform = `translate(${(q.x + 1) / 2 * innerWidth}px,${(1 - q.y) / 2 * innerHeight}px) translate(-50%,-50%)`; n.e.style.opacity = Math.min(1, (1 - n.t) * 3); } }
const buzz = p => navigator.vibrate?.(p);

// ---- 流程 ----
const MSG = {
  placeBase: '對準雕像台座的底部', placeTop: '再對準台座的頂部', omen: '……地宮的門開了', emerge: '', lockon: '始皇・地宮之主', leap: '', land: '',
  stalk: '它正朝你走來', roar: '', faceoff: '召喚分身迎戰！', feint: '小心！', arrive: '', ready: '',
};
// ---- 背包與戰利品 ----
const store = makeStore({ getItem: k => localStorage.getItem(k), setItem: (k, x) => localStorage.setItem(k, x) }, { unlockAll: new URLSearchParams(location.search).has('all') }); // 網址加 ?all：試玩全部裝備，不影響存檔
let lootAt = null, loseT = 0;
function lose(L) { loseT = 1.8; $('loseText').textContent = `始皇剩下 ${Math.ceil(L.boss.hp / BCFG.bossHp * 100)}% 血量。裝備與素材都沒有損失。`; }
$('loseAgain').onclick = () => logic.reset();
$('loseGear').onclick = () => { logic.reset(); gear.open(); };
function win(L) { lootAt = { t: 2.6, loot: store.win('qin', { deaths: L.deaths }) }; if (place) saveVisit(place.id); }
// ---- 地標打卡：定位只在手機上比對，不會傳出去 ----
let place = null; // 現在所在的地標；不在任何地標附近是 null
const visited = () => { try { return cleanVisited(JSON.parse(localStorage.getItem('argame.places'))); } catch { return []; } };
const saveVisit = id => { try { localStorage.setItem('argame.places', JSON.stringify(cleanVisited([...visited(), id]))); } catch { /* 存不了就算了，不影響遊戲 */ } };
$('where').onclick = () => {
  const b = $('where'), tell = t => { b.textContent = t; };
  if (!navigator.geolocation) return tell('這個瀏覽器不支援定位');
  tell('尋找中……');
  navigator.geolocation.getCurrentPosition(({ coords: c }) => {
    const r = locate({ lat: c.latitude, lon: c.longitude, accuracy: c.accuracy }); place = r.at ? r.place : null;
    const done = visited(), mark = done.includes(r.place.id) ? '（已鎮）' : '';
    tell(r.weak ? '定位不夠準，到空曠處再按一次' : r.at ? `此地有墟：${r.place.name}${mark}` : `最近的墟：${r.place.name}${mark}，約 ${howFar(r.dist)}`);
    if (new URLSearchParams(location.search).has('here')) b.textContent += `｜${c.latitude.toFixed(6)}, ${c.longitude.toFixed(6)}（±${Math.round(c.accuracy)}m）`;
  }, x => tell(x.code === 1 ? '沒有定位權限，可以直接開始玩' : '找不到位置，再按一次試試'), { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
}; // 贏的當下就存檔，演完倒地再顯示
function showLoot({ plan, mats, perfect }) {
  const line = (cls, text) => { const e = document.createElement('p'); e.className = cls; e.textContent = text; return e; }, box = $('lootList'), it = plan && itemOf(plan);
  box.replaceChildren(...(place ? [line('ok', `已鎮壓 ${place.name}（${visited().length}/${LANDMARKS.length}）`)] : []), ...(it ? [line('name', `圖紙：${it.name}`), line('', `${SLOTS[plan.split(':')[0]]}　${describe(it)}`)] : [line('', '這裡的圖紙已收齊，改為更多素材')]), ...Object.entries(mats).map(([m, n]) => line('mat', `${MATERIALS[m]} ×${n}`)), ...(perfect ? [line('ok', '分身沒有倒下，素材加量')] : []));
  $('lootTitle').textContent = `擊敗${BOSSES.qin.name.split('・')[0]}！`; $('lootMake').hidden = !it; $('lootMake').onclick = () => { logic.reset(); gear.open(plan, '獲得新圖紙'); };
  $('loot').hidden = false; document.body.classList.add('result'); tone(500, 1000, 0.5, 0.15, 'triangle');
}
$('lootAgain').onclick = () => logic.reset();
$('lootGear').onclick = () => { logic.reset(); gear.open(); };
const battle = makeBattle({ scene, boss, avatar, fx: { tone, buzz, burst, number, win, lose, hurt: () => { $('hit').style.opacity = 0.6; }, sway: s => { sway = s; }, shake: v => { shake = Math.max(shake, v); } } });
// 操控方式記在手機裡；預設滑動
const setControl = m => { battle.mode = m; $('control').textContent = `操控：${m === 'swipe' ? '滑動' : '搖桿'}（點這裡切換）`; try { localStorage.setItem('argame.control', m); } catch { /* 存不了就用這次的 */ } };
$('control').hidden = false; $('control').onclick = () => setControl(battle.mode === 'swipe' ? 'stick' : 'swipe');
setControl((() => { try { return localStorage.getItem('argame.control') === 'stick' ? 'stick' : 'swipe'; } catch { return 'swipe'; } })());
let menu = false, shake = 0, sway = 0, hint = '', hintT = 0; const times = [];
const logic = new SpawnLogic((s, l) => {
  if (s === 'placeBase') { document.body.classList.remove('fight', 'menu', 'result'); menu = false; $('loot').hidden = $('lose').hidden = true; lootAt = null; loseT = 0; times.length = 0; battle.stop(); }
  if (s === 'ready') { battle.start(l, store.stats); document.body.classList.add('fight'); }
  times.push(`${l.elapsed.toFixed(1).padStart(5)}s ${s}`);
  hint = '';
  if (s === 'omen') { tone(45, 70, 2.5, 0.25); buzz([60, 200, 60, 200, 120]); }
  if (s === 'leap') tone(90, 260, 0.6, 0.15);
  if (s === 'land') { shake = 1; burst(l.boss); tone(110, 28, 0.9, 0.6, 'square'); buzz(300); }
  if (s === 'roar') { shake = 0.6; tone(130, 50, 1.3, 0.45); buzz([200, 50, 200]); }
  if (s === 'arrive') { shake = 0.5; burst(l.boss); tone(300, 900, 0.5, 0.2, 'triangle'); buzz(120); }
});
let feintHit = false;

const look = new THREE.Vector3(), v = new THREE.Vector3(), eye = new THREE.Vector3(0, CFG.eyeHeight, 0); // eye：手機目前的位置；只有 AR 模式會移動
const ar = makeAR({ renderer, scene, hemi, sun, shadows: [boss.shadow, avatar.shadow], onEnd: () => location.reload() }); // 按返回離開 AR 就回到開始畫面；進度已經存在手機裡
const aimGround = () => { if (ar.hit) return ar.hit; camera.getWorldDirection(look); if (look.y > -0.03) return null; const k = eye.y / -look.y; return { x: eye.x + look.x * k, z: eye.z + look.z * k }; };
const aimHeight = () => { camera.getWorldDirection(look); const d = Math.hypot(logic.dir.x * logic.pedestal.dist - eye.x, logic.dir.z * logic.pedestal.dist - eye.z); return eye.y + d * look.y / Math.max(0.05, Math.hypot(look.x, look.z)); };
const WHY = { near: '太近了，請退後到 5 公尺以上，或對準遠一點', far: '太遠了，請靠近一點，或把手機朝下一點', high: '太高了，請對準台座頂部' };
$('place').onclick = () => {
  let r;
  if (logic.state === 'placeBase') { const g = aimGround(); r = g ? logic.placeBase(g) : { reason: 'far' }; if (r.ok && g.y !== undefined) ar.setFloor(g.y); }
  else r = logic.placeTop(aimHeight());
  if (!r.ok) { hint = WHY[r.reason] || ''; hintT = 2.5; }
};
// 沒有雕像也能玩：始皇從面前 8 公尺的地上出現。8 公尺時戰場有完整大小
const FLAT = 8;
$('flat').onclick = () => {
  if (ar.canHit && !ar.hit) { hint = '還沒偵測到地面，手機朝前下方慢慢左右移動'; hintT = 2.5; return; }
  const floor = ar.hit?.y; camera.getWorldDirection(look); const k = FLAT / Math.max(0.05, Math.hypot(look.x, look.z));
  if (!logic.placeBase({ x: look.x * k, z: look.z * k }).ok) return;
  if (floor !== undefined) ar.setFloor(floor); logic.placeTop(0);
};
$('summon').onclick = () => logic.summon();
$('redo').onclick = () => logic.reset();
$('dbg').onclick = () => { $('log').hidden = !$('log').hidden; if (menu) setMenu(false); };
// ---- 動作感測器：側身閃避；走動時暫停 ----
let walking = false, motionAt = 0, dodges = [];
const setPause = () => logic.setPaused(document.hidden || walking || menu), setMenu = on => { menu = on; document.body.classList.toggle('menu', on); setPause(); };
$('menu').onclick = () => setMenu(!menu); $('resume').onclick = () => setMenu(false);
 document.addEventListener('visibilitychange', setPause);
const motion = new MotionLogic({
  onDodge(d) { dodges = [...dodges.slice(-3), `${d === 'left' ? '左' : '右'}${Math.abs(motion.score).toFixed(1)}`]; battle.dodge(d); },
  onWalk(w) { walking = w && !!battle.logic; setPause(); },
});
const leaning = new LeanLogic({ onDodge: d => { dodges = [...dodges.slice(-3), d === 'left' ? '左' : '右']; battle.dodge(d); }, onWalk: w => { walking = w && !!battle.logic; setPause(); } });
let tiltNow = null;
function onMotion(m) { const now = m.timeStamp / 1000; if (tiltNow && motionAt) { motion.feed({ a: m.acceleration, g: m.accelerationIncludingGravity, ...tiltNow, angle: screen.orientation?.angle ?? window.orientation ?? 0, dt: now - motionAt }); battle.motion = motion.samples > 10; } motionAt = now; }

// ---- 視角：陀螺儀，或拖曳 ----
let yaw = 0, pitch = -0.1, gyro = null;
const e = new THREE.Euler(), q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), q0 = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), rad = THREE.MathUtils.degToRad;
function onOrient(o) {
  if (o.beta == null) return; tiltNow = { beta: o.beta, gamma: o.gamma };
  const first = !gyro; gyro ??= new THREE.Quaternion();
  e.set(rad(o.beta), rad(o.alpha || 0), -rad(o.gamma), 'YXZ');
  gyro.setFromEuler(e).multiply(q1).multiply(q0.setFromAxisAngle(Z, -rad(screen.orientation?.angle ?? window.orientation ?? 0)));
  if (first) camera.quaternion.copy(gyro);
}
let drag = null;
const startDrag = p => { drag = [p.clientX, p.clientY]; }; $('view').addEventListener('pointerdown', startDrag);
$('touch').addEventListener('pointerdown', p => { if (battle.mode === 'stick' && p.clientX > innerWidth / 2) startDrag(p); }); // 搖桿模式：右半邊拖曳看四周
addEventListener('pointermove', p => { if (!drag || gyro) return; yaw += (p.clientX - drag[0]) * 0.004; pitch = THREE.MathUtils.clamp(pitch + (p.clientY - drag[1]) * 0.004, -1.4, 1.4); drag = [p.clientX, p.clientY]; });
addEventListener('pointerup', () => { drag = null; }); addEventListener('pointercancel', () => { drag = null; });

let running = false;
function begin(simMode) {
  title.stop();   sim.visible = simMode; scene.background = simMode ? new THREE.Color(0xa9bcc6) : null;
  $('intro').hidden = true; $('bar').hidden = false; running = true; logic.reset();
}
const audio = () => { ac ??= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); };
$('goSim').onclick = () => { audio(); begin(true); };
$('goCam').onclick = async () => {
  audio();
  try {
    if (ar.supported) { await ar.start(); begin(false); battle.motion = true; return; }
    // iPhone 規定要在點擊當下先請求動作感測器
    const ask = E => E?.requestPermission?.() ?? Promise.resolve('granted'), [look, move] = await Promise.all([ask(window.DeviceOrientationEvent), ask(window.DeviceMotionEvent).catch(() => 'denied')]); // 兩個要在同一次點擊裡一起請求
    if (look !== 'granted') throw new Error('沒有動作感測器權限');
    if (!navigator.mediaDevices) throw new Error('相機需要 HTTPS 網址');
    const cam = $('cam'); cam.srcObject = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    cam.hidden = false; await cam.play(); addEventListener('deviceorientation', onOrient); if (move === 'granted') addEventListener('devicemotion', onMotion); begin(false); // 沒有動作權限時，改用滑動閃避
  } catch (x) { $('err').textContent = `無法啟動相機：${x.message}。再按一次試試，或先用電腦模擬。`; }
};

// ---- 每一幀 ----
function pose(f, dt, target) { // target：關節名稱 → x 旋轉；成對的給 [右, 左]
  const k = 1 - Math.exp(-12 * dt);
  for (const [n, g] of Object.entries(f.j)) { const t = target[n] ?? 0; if (Array.isArray(g)) g.forEach((o, i) => { o.rotation.x += ((Array.isArray(t) ? t[i] : t) - o.rotation.x) * k; }); else g.rotation.x += (t - g.rotation.x) * k; }
}
function bossPose(s, p, t) {
  const br = Math.sin(t * 2) * 0.03;
  if (s === 'emerge') return { chest: 0.5 * (1 - p), head: 0.6 * (1 - p) };
  if (s === 'lockon') return { chest: 0.1, head: logic.y > 0.5 ? 0.3 : 0.15, arm: [-0.3, 0] };
  if (s === 'leap') return { chest: 0.3, arm: [-2.4, -0.8], leg: [-0.9, -0.3], knee: [1.3, 0.8] };
  if (s === 'land') return { chest: 0.6, head: -0.4, arm: [-0.4, 0.5], leg: -0.5, knee: 0.9, foot: -0.4 };
  if (s === 'stalk') { const w = Math.sin(t * 4.2); return { chest: 0.15, head: 0.05, arm: [-w * 0.3, w * 0.4], elbow: -0.3, leg: [w * 0.4, -w * 0.4], knee: [Math.max(0, -w) * 0.5, Math.max(0, w) * 0.5] }; }
  if (s === 'roar') return { chest: -0.25, head: -0.3, arm: [0.5, 0.5], elbow: -0.9 };
  if (s === 'feint') return p < 0.6 ? { chest: -0.2, arm: [-2.3, -0.4], elbow: [-0.5, -0.5] } : { chest: 0.4, arm: [-0.9, 0.2] };
  if (s === 'arrive') return { chest: -0.35, arm: [0.4, 0.4], leg: [-0.3, 0.2] };
  return { chest: 0.12 + br, head: 0.15, arm: [-0.35 + br, 0.1], elbow: -0.35 };
}
const gear = makeGearPanel({ pose, store }); store.onChange(s => avatar.equip(s.loadout));
$('goGear').onclick = $('regear').onclick = () => gear.open();
// 開始畫面：等標題字型載入（最多 1.5 秒）再劈下去
const title = makeTitle({ scene, camera, boss, hemi, sun, pose }); title.start();
Promise.race([document.fonts.load('900 100px "Noto Serif TC"', '鎮墟'), new Promise(r => setTimeout(r, 1500))]).catch(() => {}).then(() => { $('intro').classList.add('go'); setTimeout(() => title.flash(), 900); });
let T = 0, seen = false;
const bossNdc = () => { const b = battle.logic?.boss ?? logic.boss; v.set(b.x, b.y + 1.5, b.z).applyMatrix4(camera.matrixWorldInverse); const front = v.z < 0, side = v.x; v.applyMatrix4(camera.projectionMatrix); return { ahead: front && Math.abs(v.x) < 1, seen: front && Math.abs(v.x) < 0.9 && Math.abs(v.y) < 1.1, side }; };

function step(dt) {
  T += dt;
  // 1. 先更新視角並判斷看不看得到，再疊加震動，震動才不會影響判定
  const xr = renderer.xr.isPresenting;
  if (xr) { renderer.xr.updateCamera(camera); eye.copy(camera.position); leaning.feed({ x: eye.x, z: eye.z, rx: camera.matrixWorld.elements[0], rz: camera.matrixWorld.elements[2], dt }); }
  else if (gyro) camera.quaternion.slerp(gyro, 1 - Math.exp(-25 * dt)); else camera.quaternion.setFromEuler(e.set(pitch, yaw, 0, 'YXZ'));
  if (!xr) camera.position.copy(eye);
  camera.updateMatrixWorld(); camera.getWorldDirection(look);
  const n = bossNdc(); seen = n.seen;
  logic.update(dt, seen);
  const s = logic.state, p = logic.progress, b = logic.boss, placing = s === 'placeBase' || s === 'placeTop';

  // 2. 戰鬥中由 battleView 控制 Boss 與分身；電腦模式的鏡頭自動跟著兩人中間
  const fighting = battle.logic; let say = '';
  if (fighting) {
    say = battle.update(dt, T, Math.atan2(-look.x, -look.z), pose, logic.paused);
    if (!gyro && !xr && !drag) { const m = fighting.boss, n2 = fighting.crisis ? m : fighting.avatar, tx = (m.x + n2.x) / 2, tz = (m.z + n2.z) / 2, k = 1 - Math.exp(-3 * dt), d = Math.atan2(-tx, -tz) - yaw; yaw += Math.atan2(Math.sin(d), Math.cos(d)) * k; pitch += ((fighting.crisis ? 0.1 : 0.03) - pitch) * k; }
  } else {
  // Boss
  boss.root.visible = !placing && s !== 'omen';
  boss.root.position.set(b.x, b.y, b.z); boss.root.rotation.y = b.yaw;
  if (s === 'emerge') { boss.root.position.y -= (1 - p) * 0.5; boss.setOpacity(p * 0.85); } else boss.setOpacity(1);
  if (!logic.waiting && !logic.paused) pose(boss, dt, bossPose(s, p, T));
  boss.animate(dt, T, s === 'roar' || s === 'feint' ? 1 : 0);
  const ground = s === 'emerge' || s === 'lockon' ? b.y : 0;
  boss.shadow.visible = boss.root.visible; boss.shadow.position.set(b.x, ground + 0.015, b.z);
  boss.shadow.material.opacity = 0.45 / (1 + (b.y - ground) * 1.2);
  if (s === 'feint') { if (p >= 0.65 && !feintHit) { feintHit = true; shake = 0.9; $('hit').style.opacity = 0.45; tone(500, 60, 0.35, 0.4); buzz(200); } } else feintHit = false;

  // 3. 分身：從玩家身後躍入，落在玩家與 Boss 之間
  const a = logic.avatar; avatar.root.visible = avatar.shadow.visible = !!a;
  if (a) {
    const k = s === 'ready' ? 1 : Math.min(1, p / 0.7), r = a.dist * k + 0.3 * (1 - k);
    const x = logic.dir.x * r - logic.dir.z * a.side, z = logic.dir.z * r + logic.dir.x * a.side;
    avatar.root.position.set(x, Math.sin(Math.PI * k) * 0.9, z); avatar.root.rotation.y = b.yaw + Math.PI; avatar.shadow.position.set(x, 0.015, z);
    pose(avatar, dt, k < 1 ? { arm: [-2.4, 0.4], leg: [-0.7, 0.3], knee: 0.8, weapon: 0.6 } : idlePose(store.stats.kind, T)); avatar.animate(dt, T, k < 1 ? 1 : 0.1, k >= 1);
  }

  }

  // 4. 特效
  marker.visible = s === 'placeBase'; const g = marker.visible && aimGround();
  if (g) { const d = Math.hypot(g.x, g.z), ok = d >= CFG.minDist && d <= CFG.maxDist; marker.position.set(g.x, 0.02, g.z); marker.material.color.set(ok ? 0x5be08a : 0xff5a45); } else marker.visible = false;
  omenRing.visible = s === 'placeTop' || s === 'omen' || s === 'emerge';
  if (omenRing.visible) { const top = s === 'placeTop' ? Math.max(0, Math.min(CFG.maxTop, aimHeight())) : b.y; omenRing.position.set(b.x, top + 0.03, b.z); omenRing.scale.setScalar(s === 'omen' ? 0.5 + ((T * 1.3) % 1) : 1); }
  fxT += dt; const f = fxT / 0.9; shock.visible = dust.visible = f < 1;
  if (f < 1) {
    shock.scale.setScalar(0.4 + f * 3); shock.material.opacity = dust.material.opacity = 1 - f; const P = dustGeo.attributes.position;
    for (let i = 0; i < DUST; i++) { const d = dustV[i]; d[1] -= 4 * dt; P.setXYZ(i, P.getX(i) + d[0] * dt, Math.max(0.03, P.getY(i) + d[1] * dt), P.getZ(i) + d[2] * dt); } P.needsUpdate = true;
  }
  sway *= Math.exp(-5 * dt); if (Math.abs(sway) > 0.01) camera.translateX(sway * 0.45); // 閃避時鏡頭往旁邊讓開
  shake *= Math.exp(-5 * dt); camera.position.x += Math.sin(T * 71) * shake * 0.05; camera.position.y += Math.sin(T * 93) * shake * 0.06;
  $('hit').style.opacity = Math.max(0, +$('hit').style.opacity - dt * 1.2);
  $('dark').style.opacity = placing || s === 'ready' ? 0 : s === 'omen' ? p * 0.75 : s === 'arrive' ? 0.75 * (1 - p) : 0.75;

  // 5. 介面
  hintT -= dt; const lost = fighting ? !fighting.over && !n.ahead : !placing && s !== 'ready' && !seen; // 戰鬥中只看左右，Boss 跳到畫面上方不算
  $('msg').textContent = walking ? '偵測到走動，已暫停。請停下來，看看周圍' : hintT > 0 && hint ? hint : say ? say : lost ? '它在另一邊，轉過去看' : MSG[s];
  $('arrow').hidden = !lost; if (lost) { const R = n.side > 0; $('arrow').textContent = R ? '▶' : '◀'; $('arrow').style.left = R ? 'auto' : '14px'; $('arrow').style.right = R ? '14px' : 'auto'; }
  $('cross').hidden = $('place').hidden = $('regear').hidden = !placing; $('flat').hidden = s !== 'placeBase'; $('summon').hidden = !logic.canSummon;
  if (!$('log').hidden) $('log').textContent = `台座 ${logic.pedestal ? `${logic.pedestal.dist.toFixed(1)}m 高 ${logic.pedestal.top.toFixed(1)}m` : '-'}\nBoss 距離 ${logic.dist.toFixed(1)}m\n等玩家看 ${logic.waited.toFixed(1)}s\n陀螺儀 ${gyro ? '有' : '無'}\n側身 ${motion.samples ? `${motion.score.toFixed(2)}　最大 ${motion.peak.toFixed(2)}（到 1 算閃避）\n　側移 ${motion.v.toFixed(2)}m/s　步數 ${motion.count}\n　觸發 ${dodges.join(' ') || '-'}` : '無感測器，用滑動'}${fighting ? '' : `\n${times.join('\n')}`}`;
  if (lootAt && (lootAt.t -= dt) <= 0) { showLoot(lootAt.loot); lootAt = null; }
  if (loseT > 0 && (loseT -= dt) <= 0) { $('lose').hidden = false; document.body.classList.add('result'); }
  camera.updateMatrixWorld(); drawNumbers(dt);
  renderer.render(scene, camera);
}
let last = performance.now();
renderer.setAnimationLoop((now, frame) => { const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; ar.update(frame); if (gear.isOpen) { if (renderer.xr.isPresenting) gear.frame(now); return; } if (running) step(dt); else { title.step(dt); renderer.render(scene, camera); } }); // AR 進行中瀏覽器可能停掉一般的動畫迴圈，整備預覽由 gear.frame 代跑

// 測試用：可直接指定視角並快轉
window.__spawn = { ar, leaning, camera, title, motion, logic, battle, gear, store, avatar, renderer, SIM, step, aim(y, p) { yaw = y; pitch = p; }, get seen() { return seen; } };
