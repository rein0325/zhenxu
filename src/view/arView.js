// 真正的 AR（WebXR，Android Chrome）：手機自己追蹤空間位置，Boss 固定在現實的地面上。
// 支援的手機另外有深度遮擋（被真實物體擋住）和光源估計（亮度、光的方向跟現場一致）。
// 介面用 DOM overlay 疊在相機畫面上。不支援的手機（例如 iPhone）走 main.js 原本的相機＋陀螺儀模式。
import * as THREE from 'three';
import { makeOcclusion } from './occlusion.js';

export function makeAR({ renderer, scene, hemi, sun, shadows, onEnd }) {
  let supported = false, source = null, hit = null, probe = null;
  navigator.xr?.isSessionSupported('immersive-ar').then(v => { supported = v; }).catch(() => {});
  const occlusion = makeOcclusion(scene), white = new THREE.Color(1, 1, 1), tint = new THREE.Color(), dir = new THREE.Vector3();

  // 腳下再疊一塊較小較深的影子，角色才像踩在地上
  const ground = () => { for (const s of shadows) { const c = new THREE.Mesh(s.geometry, new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.4, depthWrite: false })); c.scale.setScalar(0.55); c.position.z = 0.002; s.add(c); } };

  function light(e) {
    if (!e) return;
    const p = e.primaryLightIntensity, d = e.primaryLightDirection, sh = e.sphericalHarmonicsCoefficients, k = 0.08; // 慢慢跟上，避免閃爍
    const ambient = (sh[0] + sh[1] + sh[2]) / 3, peak = Math.max(p.x, p.y, p.z, 1e-3);
    hemi.intensity += (THREE.MathUtils.clamp(0.7 + ambient * 2, 0.8, 2.6) - hemi.intensity) * k;
    sun.intensity += (THREE.MathUtils.clamp(peak * 1.5, 0.4, 2.8) - sun.intensity) * k;
    sun.color.lerp(tint.setRGB(p.x / peak, p.y / peak, p.z / peak).lerp(white, 0.4), k);
    sun.position.lerp(dir.set(d.x, Math.max(0.3, d.y), d.z).normalize().multiplyScalar(8), k);
  }

  return {
    get supported() { return supported; },
    get canHit() { return !!source; }, // 這支手機能不能偵測地面
    get hit() { return hit; }, // 畫面中央對到的水平面（世界座標），沒偵測到是 null
    occlusion,
    async start() {
      const session = await navigator.xr.requestSession('immersive-ar', {
        requiredFeatures: ['local-floor', 'dom-overlay'], optionalFeatures: ['hit-test', 'depth-sensing', 'light-estimation'], domOverlay: { root: document.body },
        depthSensing: { usagePreference: ['cpu-optimized'], dataFormatPreference: ['luminance-alpha', 'float32'] },
      }).catch(e => { supported = false; throw e; });
      session.addEventListener('end', () => { source = hit = probe = null; onEnd(); });
      // three r170 看到 depth-sensing 會改走 GPU 版的讀法，在手機的 CPU 版深度上會丟錯誤、畫面停住；對它隱藏這一項，遮擋由 occlusion.js 做
      const features = session.enabledFeatures; if (features) Object.defineProperty(session, 'enabledFeatures', { value: [...features].filter(f => f !== 'depth-sensing') });
      renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor'); await renderer.xr.setSession(session);
      document.documentElement.classList.add('ar'); ground();
      // 以下都是加分功能，拿不到就照沒有的方式顯示
      session.requestReferenceSpace('viewer').then(space => session.requestHitTestSource({ space })).then(s => { source = s; }).catch(() => {});
      session.requestLightProbe?.().then(p => { probe = p; }).catch(() => {});
    },
    update(frame) {
      hit = null; if (!frame) return;
      const space = renderer.xr.getReferenceSpace();
      if (probe) light(frame.getLightEstimate(probe));
      let depth = null; const view = frame.getViewerPose?.(space)?.views[0];
      if (view && frame.getDepthInformation) try { depth = frame.getDepthInformation(view); } catch { /* 這支手機沒有深度功能 */ }
      occlusion.update(depth, renderer.xr.getCamera?.().cameras[0]?.viewport);
      if (!source) return;
      const pose = frame.getHitTestResults(source)[0]?.getPose(space); if (!pose) return;
      const p = pose.transform.position, up = 1 - 2 * (pose.transform.orientation.x ** 2 + pose.transform.orientation.z ** 2); // 表面法線的 y
      if (up > 0.85 && Math.abs(p.y) < 0.6) hit = { x: p.x, y: p.y, z: p.z }; // 只收接近地面高度的水平面，牆和桌面不算
    },
    // 用偵測到的地面校正高度，讓地面就是 y = 0
    setFloor(y) { if (Math.abs(y) > 0.02) renderer.xr.setReferenceSpace(renderer.xr.getReferenceSpace().getOffsetReferenceSpace(new XRRigidTransform({ x: 0, y, z: 0 }))); },
  };
}
