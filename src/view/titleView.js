// 開始畫面的背景：始皇站在黑暗中，只有輪廓光與發光的眼睛；刀光劈開標題時照亮一瞬間。標題文字在 index.html
import * as THREE from 'three';

export function makeTitle({ scene, camera, boss, hemi, sun, pose }) {
  const day = { hemi: hemi.intensity, sun: sun.intensity, pos: sun.position.clone(), color: sun.color.clone() }; let on = false, t = 0, flash = 0;
  const group = new THREE.Group(); group.visible = false; scene.add(group);
  const rimL = new THREE.DirectionalLight(0x4dffc0, 0), rimR = new THREE.DirectionalLight(0xff5a3a, 0); rimL.position.set(-4, 3, -4); rimR.position.set(4, 1.5, -3); group.add(rimL, rimL.target, rimR, rimR.target);
  // 往上飄的靈塵
  const N = 70, geo = new THREE.BufferGeometry(), P = new Float32Array(N * 3), V = Array.from({ length: N }, () => [Math.random() * 6.3, 0.08 + Math.random() * 0.22]); for (let i = 0; i < N; i++) P.set([(Math.random() - 0.5) * 4, Math.random() * 3.4, (Math.random() - 0.5) * 2.4], i * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); const motes = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x7dffd2, size: 0.022, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })); motes.frustumCulled = false; group.add(motes);
  return {
    get on() { return on; }, flash() { flash = 1; },
    start() { on = true; group.visible = true; scene.background = new THREE.Color(0x090c0f); boss.setOpacity(1); boss.root.visible = true; boss.shadow.visible = false; boss.root.scale.setScalar(2.5 / 3.4); boss.root.position.set(0, 0, 0); boss.root.rotation.set(0, 0.28, 0); }, // 開始畫面的構圖以 2.5 公尺取景
    stop() { if (!on) return; on = false; group.visible = false; boss.root.visible = false; boss.root.scale.setScalar(1); boss.root.rotation.set(0, 0, 0); hemi.intensity = day.hemi; sun.intensity = day.sun; sun.position.copy(day.pos); sun.color.copy(day.color); camera.clearViewOffset(); camera.rotation.set(0, 0, 0); },
    step(dt) {
      t += dt; flash *= Math.exp(-3.2 * dt); const br = Math.sin(t * 1.4) * 0.03;
      hemi.intensity = 0.1 + flash * 1.8; sun.intensity = 0.12 + flash * 2.6; sun.position.set(-2, 3, 4); rimL.intensity = 0.42 + Math.sin(t * 1.1) * 0.12; rimR.intensity = 0.16; // 卡通材質背光面也會亮七成，所以要壓很低
      pose(boss, dt, { chest: 0.08 + br, head: 0.12 - br, arm: [0.25 + br, 0.12], elbow: [-0.35, -0.3] }); boss.animate(dt, t, 0.35);
      const p = geo.attributes.position; for (let i = 0; i < N; i++) { let y = p.getY(i) + V[i][1] * dt; if (y > 3.4) y = 0; p.setXYZ(i, p.getX(i) + Math.sin(t * 0.7 + V[i][0]) * 0.05 * dt, y, p.getZ(i)); } p.needsUpdate = true;
      // 直式：臉在左上，右邊留給標題；橫式：整個人靠左
      const tall = camera.aspect < 1, x = tall ? 0.34 : camera.aspect > 1.9 ? 1.75 : 0.75, y = tall ? 1.62 : 1.5; camera.position.set(x + Math.sin(t * 0.25) * 0.04, 1.15, tall ? 2.75 : 2.6); camera.lookAt(x, y, 0); camera.updateMatrixWorld();
    },
  };
}
