// 深度遮擋：比相機量到的真實物體還遠的畫素不畫，角色就會被柱子、牆、路人擋住。
// 只負責畫面；深度資料由 arView.js 每一幀從 WebXR 拿進來。
import * as THREE from 'three';

export function makeOcclusion(scene) {
  const U = { occMap: { value: null }, occMatrix: { value: new THREE.Matrix4() }, occView: { value: new THREE.Vector4(0, 0, 1, 1) }, occScale: { value: 0 }, occRG: { value: true }, occOn: { value: false } };
  const done = new WeakSet();
  // gl_FragCoord.w 的倒數就是這個畫素沿鏡頭方向的距離，和深度資料的量法相同
  const HEAD = `uniform sampler2D occMap; uniform mat4 occMatrix; uniform vec4 occView; uniform float occScale; uniform bool occRG; uniform bool occOn;
  `;
  const BODY = `
    if (occOn) {
      vec2 nv = (gl_FragCoord.xy - occView.xy) / occView.zw; nv.y = 1.0 - nv.y; // WebXR 的畫面座標原點在左上
      vec4 d = texture2D(occMap, (occMatrix * vec4(nv, 0.0, 1.0)).xy);
      float real = occRG ? (d.r * 255.0 + d.g * 65280.0) * occScale : d.r * occScale, mine = 1.0 / gl_FragCoord.w;
      // 0 代表沒量到；太遠的深度不準，不拿來遮。越遠容許的誤差越大，腳才不會被地面吃掉
      if (real > 0.0 && real < 8.0 && mine > real + 0.15 + mine * 0.05) discard;
    }`;
  function patch(m) {
    if (done.has(m)) return; done.add(m);
    const own = m.onBeforeCompile, key = m.customProgramCacheKey(); // 始皇的材質本來就有自己的改寫，接在後面
    m.customProgramCacheKey = () => `${key}-occ`;
    m.onBeforeCompile = (shader, r) => { own.call(m, shader, r); Object.assign(shader.uniforms, U); shader.fragmentShader = HEAD + shader.fragmentShader.replace('void main() {', `void main() {${BODY}`); };
    m.needsUpdate = true;
  }
  return {
    get on() { return U.occOn.value; },
    // info：XRCPUDepthInformation；view：這個畫面在畫布上的範圍
    update(info, view) {
      if (!info || !view) { U.occOn.value = false; return; }
      const rg = info.data.byteLength === info.width * info.height * 2, tex = U.occMap.value;
      if (!tex || tex.image.width !== info.width || tex.image.height !== info.height || U.occRG.value !== rg) {
        tex?.dispose();
        const t = new THREE.DataTexture(rg ? new Uint8Array(info.width * info.height * 2) : new Float32Array(info.width * info.height), info.width, info.height, rg ? THREE.RGFormat : THREE.RedFormat, rg ? THREE.UnsignedByteType : THREE.FloatType);
        t.unpackAlignment = 1; U.occMap.value = t; U.occRG.value = rg;
      }
      const t = U.occMap.value; t.image.data.set(rg ? new Uint8Array(info.data) : new Float32Array(info.data)); t.needsUpdate = true;
      U.occMatrix.value.fromArray(info.normDepthBufferFromNormView.matrix); U.occScale.value = info.rawValueToMeters; U.occView.value.copy(view); U.occOn.value = true;
      scene.traverse(o => { if (o.material) [o.material].flat().forEach(patch); }); // 招式預警等是臨時建立的，每幀補上
    },
  };
}
