// 真正的 AR（WebXR，Android Chrome）：手機自己追蹤空間位置，Boss 固定在現實的地面上。
// 介面用 DOM overlay 疊在相機畫面上。不支援的手機（例如 iPhone）走 main.js 原本的相機＋陀螺儀模式。
export function makeAR({ renderer, onEnd }) {
  let supported = false, source = null, hit = null;
  navigator.xr?.isSessionSupported('immersive-ar').then(v => { supported = v; }).catch(() => {});
  return {
    get supported() { return supported; },
    get hit() { return hit; }, // 畫面中央對到的水平面（世界座標），沒偵測到是 null
    async start() {
      const session = await navigator.xr.requestSession('immersive-ar', { requiredFeatures: ['local-floor', 'dom-overlay'], optionalFeatures: ['hit-test'], domOverlay: { root: document.body } }).catch(e => { supported = false; throw e; });
      session.addEventListener('end', () => { source = hit = null; onEnd(); });
      renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor'); await renderer.xr.setSession(session);
      document.documentElement.classList.add('ar');
      // 偵測地面是加分功能，拿不到就用估計的地面高度
      session.requestReferenceSpace('viewer').then(space => session.requestHitTestSource({ space })).then(s => { source = s; }).catch(() => {});
    },
    update(frame) {
      hit = null; if (!source || !frame) return;
      const pose = frame.getHitTestResults(source)[0]?.getPose(renderer.xr.getReferenceSpace()); if (!pose) return;
      const p = pose.transform.position, up = 1 - 2 * (pose.transform.orientation.x ** 2 + pose.transform.orientation.z ** 2); // 表面法線的 y
      if (up > 0.85 && Math.abs(p.y) < 0.6) hit = { x: p.x, y: p.y, z: p.z }; // 只收接近地面高度的水平面，牆和桌面不算
    },
    // 用偵測到的地面校正高度，讓地面就是 y = 0
    setFloor(y) { if (Math.abs(y) > 0.02) renderer.xr.setReferenceSpace(renderer.xr.getReferenceSpace().getOffsetReferenceSpace(new XRRigidTransform({ x: 0, y, z: 0 }))); },
  };
}
