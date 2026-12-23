// 整備畫面的 3D 部分：分身全身、單件裝備的大圖、選單用的裝備圖示。圖示直接拍遊戲模型，模型換了就跟著換。
import * as THREE from 'three';
import { SLOTS, ITEMS } from '../logic/gear.js';
import { makeAvatar, idlePose } from '../model/avatar.js';

const calm = matchMedia('(prefers-reduced-motion:reduce)');
export function makeStage(canvas, { pose, region, onIcon, onSwipe }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28, 1, 0.05, 40), lens = new THREE.PerspectiveCamera(20, 1, 0.01, 40);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); lens.layers.set(1); // 第 1 層：只看得到單獨一件裝備
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.2); sun.position.set(2, 4, 5); const sky = new THREE.HemisphereLight(0xffffff, 0x56504a, 2); scene.add(sky, sun); for (const l of [sky, sun]) l.layers.enable(1);
  const doll = makeAvatar(scene); doll.root.visible = doll.shadow.visible = true; doll.shadow.position.y = 0.003;
  const icons = new Map(), queue = Object.keys(SLOTS).flatMap(s => Object.keys(ITEMS[s]).map(id => `${s}:${id}`));
  let last = 0, yaw = -0.4, spin = 0, drag = null, moved = 0, focus = null, solo = null, view = null, modelReady = false, wearing = null;
  doll.ready.then(() => { for (let i = 0; i < 60; i++) { pose(doll, 0.05, idlePose('sword', 0)); doll.animate(0.05, 0, 0.12); } modelReady = true; }); // 先站好再拍圖示

  const only = (key, on) => { for (const m of doll.pieces(key)) on ? m.layers.enable(1) : m.layers.disable(1); };
  function bounds(key) { doll.root.updateMatrixWorld(true); const b = new THREE.Box3(); for (const m of doll.pieces(key)) b.expandByObject(m, true); return { c: b.getCenter(new THREE.Vector3()), r: b.getSize(new THREE.Vector3()).length() / 2 }; }
  const angle = key => key.startsWith('weapon') ? 1.2 : 0.5;
  function aim({ c, r }, a, far) { lens.position.set(c.x + Math.sin(a) * r * far, c.y + r * 0.9, c.z + Math.cos(a) * r * far); lens.lookAt(c); lens.updateProjectionMatrix(); }
  function shoot(key) {
    const [s, id] = key.split(':'), turn = doll.root.rotation.y, px = 220; doll.root.rotation.y = 0; if (solo) only(solo.key, false); doll.equip({ ...wearing, [s]: id }); only(key, true);
    lens.clearViewOffset(); lens.aspect = 1; aim(bounds(key), angle(key), 5.4);
    const k = px / renderer.getPixelRatio(); renderer.setViewport(0, 0, k, k); renderer.render(scene, lens);
    const o = document.createElement('canvas'); o.width = o.height = px; o.getContext('2d').drawImage(canvas, 0, canvas.height - px, px, px, 0, 0, px, px);
    only(key, false); doll.equip(wearing); doll.root.rotation.y = turn; icons.set(key, o.toDataURL()); onIcon(key, icons.get(key));
  }
  // 讓主角剛好落在介面沒有遮住的範圍 v 裡
  function fit(c, v, w, h, tall, wide) {
    const total = Math.max(tall * h / v.h, wide * h / v.w); c.aspect = w / h; c.setViewOffset(w, h, w / 2 - (v.x + v.w / 2), h / 2 - (v.y + v.h / 2), w, h); return total / 2 / Math.tan(c.fov * Math.PI / 360);
  }
  function frame(now) {
    const w = canvas.clientWidth, h = canvas.clientHeight, dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; if (!w || !h || !wearing) return;
    const size = renderer.getSize(new THREE.Vector2()); if (size.x !== w || size.y !== h) renderer.setSize(w, h, false);
    if (modelReady && queue.length) shoot(queue.shift()); // 一幀拍一張，才不會卡住
    renderer.setViewport(0, 0, w, h);
    const to = region(w, h), k = view && !calm.matches ? 1 - Math.exp(-14 * dt) : 1; view ??= { ...to }; for (const n in to) view[n] += (to[n] - view[n]) * k;
    if (focus && modelReady) {
      if (solo?.key !== focus) { if (solo) only(solo.key, false); doll.root.rotation.y = 0; solo = { key: focus, ...bounds(focus) }; }
      only(focus, true); if (!calm.matches && drag === null) spin += dt * 0.35; // 轉的是模型，光從固定方向來
      const c = solo.c.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spin); doll.root.rotation.y = spin; const a = angle(focus), d = fit(lens, view, w, h, solo.r * 2, solo.r * 1.7);
      aim({ c, r: solo.r }, a, d / solo.r); renderer.render(scene, lens); return;
    }
    if (solo) { only(solo.key, false); solo = null; }
    pose(doll, dt, idlePose(ITEMS.weapon[doll.loadout.weapon].kind, now / 1000)); doll.animate(dt, now / 1000, 0.12); doll.root.rotation.y = yaw;
    cam.position.set(0, 1.15, fit(cam, view, w, h, 2.05, 1.38)); cam.lookAt(0, 0.9, 0); renderer.render(scene, cam);
  }
  canvas.addEventListener('pointerdown', e => { drag = e.clientX; moved = 0; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (drag === null) return; const d = e.clientX - drag; moved += d; drag = e.clientX; if (!focus) yaw += d * 0.012; });
  canvas.addEventListener('pointerup', () => { if (drag !== null && focus && Math.abs(moved) > 40) onSwipe(moved < 0 ? 1 : -1); drag = null; });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  return {
    renderer, doll, icons, frame,
    get pending() { return queue.length; },
    wear(loadout) { if (solo) { only(solo.key, false); solo = null; } wearing = loadout; doll.equip(loadout); },
    show(key) { if (key !== focus) spin = 0; focus = key; }, // key：只看這一件；null：看全身
    start() { last = performance.now(); view = null; renderer.setAnimationLoop(frame); }, stop() { renderer.setAnimationLoop(null); },
  };
}
