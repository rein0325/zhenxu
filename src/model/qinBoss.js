// Boss「始皇・地宮之主」：半張臉化成陶俑的秦始皇，動畫奇幻風（色階陰影＋描邊）。
// 模型是 models/boss_qin.glb，由 tools/blender/qin.py 產生；這裡負責材質、骨架與布料。
// 關節名稱依角色 SOP：成對關節固定 [右, 左]，面向 +Z（右手在 -X），靜止時旋轉為 0。
// 尺寸以身高為 1 計算，最後整體放大成 height 公尺。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PI, cyl, ball, cone, merge } from './toonKit.js';
import { makeCloth, prepareLow, prepareCape, bendLow, makeBack, bendCape, footDrop } from '../logic/qinCloth.js';

// 關節在靜止時的位置，順序與 GLB 的骨架相同（tests/bossModel.test.mjs 會核對）
export const BONES = [
  ['body', null, 0, 0.675, 0], ['chest', 'body', 0, 0.735, 0], ['head', 'chest', 0, 0.885, 0],
  ['arm0', 'chest', -0.192, 0.828, 0], ['elbow0', 'arm0', -0.192, 0.662, 0], ['hand0', 'elbow0', -0.192, 0.505, 0], ['leg0', 'body', -0.0715, 0.645, 0], ['knee0', 'leg0', -0.0715, 0.345, 0], ['foot0', 'knee0', -0.0715, 0.04, 0],
  ['arm1', 'chest', 0.192, 0.828, 0], ['elbow1', 'arm1', 0.192, 0.662, 0], ['hand1', 'elbow1', 0.192, 0.505, 0], ['leg1', 'body', 0.0715, 0.645, 0], ['knee1', 'leg1', 0.0715, 0.345, 0], ['foot1', 'knee1', 0.0715, 0.04, 0],
  ['pad0', 'chest', -0.192, 0.828, 0], ['pad1', 'chest', 0.192, 0.828, 0], ['halo', 'chest', 0, 0.855, -0.24], ['beadF', 'head', 0, 1.0226, 0.105], ['beadB', 'head', 0, 1.0354, -0.0651], ['wheel', 'halo', 0, 0.855, -0.24],
];
const URL_ = new URL('../../models/boss_qin.glb', import.meta.url).href;

// 兵馬俑小兵：衝鋒用的簡化模型，單一材質，面向 +Z，腳底為 0，高約 1.6 公尺
export function soldierGeometry() {
  const put = (g, x, y, z, rx = 0, rz = 0) => (g.index ? g.toNonIndexed() : g).rotateX(rx).rotateZ(rz).translate(x, y, z);
  return merge([
    put(cyl(0.2, 0.27, 0.5, 8), 0, 0.72, 0), put(cyl(0.21, 0.19, 0.42, 8), 0, 1.12, 0), put(ball(0.13, 10, 8), 0, 1.46, 0), put(cyl(0.05, 0.07, 0.12, 6), 0.03, 1.62, -0.03),
    put(cyl(0.075, 0.065, 0.5, 6), -0.1, 0.25, 0.1, -0.3), put(cyl(0.075, 0.065, 0.5, 6), 0.1, 0.25, -0.1, 0.3),
    put(cyl(0.06, 0.05, 0.42, 6), -0.26, 1.08, 0.14, -1), put(cyl(0.06, 0.05, 0.42, 6), 0.26, 1.08, 0.1, -0.7),
    put(cyl(0.018, 0.018, 1.5, 5), -0.27, 1.0, 0.45, PI / 2 - 0.1), put(cone(0.05, 0.24, 4), -0.27, 1.09, 1.28, PI / 2 - 0.1),
  ]);
}

// 三段色階：亮部、偏紫的中間色、暗部；金屬再多一塊反光。天光不分方向，陰影才會乾淨
const SHADE = `
  varying float vKind; uniform vec3 uGlow;
  vec3 getGradientIrradiance(vec3 normal, vec3 lightDirection) {
    float d = dot(normal, lightDirection), w = fwidth(d) * 0.75;
    vec3 c = mix(vec3(0.15, 0.05, 0.25), vec3(0.48, 0.35, 0.54), smoothstep(-0.12 - w, -0.12 + w, d));
    c = mix(c, vec3(1.11), smoothstep(0.2 - w, 0.2 + w, d));
    return vKind > 0.5 && vKind < 1.5 ? mix(c, vec3(1.7, 2.1, 3.2), smoothstep(0.87 - w, 0.87 + w, d)) : c;
  }`;
function toonMaterial(map, U) {
  const m = new THREE.MeshToonMaterial({ map, vertexColors: true, transparent: true, side: THREE.DoubleSide, forceSinglePass: true });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('void main() {', 'attribute vec4 _kind; varying float vKind;\nvoid main() { vKind = _kind.x;');
    s.fragmentShader = s.fragmentShader.replace('#include <gradientmap_pars_fragment>', SHADE)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal )', '0.35 * getHemisphereLightIrradiance( hemisphereLights[ i ], normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) )'))
      .replace('#include <opaque_fragment>', 'if (vKind > 1.5) outgoingLight = diffuseColor.rgb * uGlow + totalEmissiveRadiance;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'qin-toon'; return m;
}
// 描邊：背面往外推。粗細跟著距離調整，遠近看起來差不多粗
function inkMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: 0x0c0a10, transparent: true, side: THREE.BackSide });
  m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('void main() {', 'attribute vec4 _ink;\nvoid main() {')
    .replace('#include <begin_vertex>', 'vec3 transformed = position; float inkFar = clamp(-(modelViewMatrix * vec4(position, 1.0)).z / 3.5, 0.35, 2.5); transformed += normalize(normal) * _ink.w * 0.00127 * 2.6 * inkFar;')
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal;'); };
  m.customProgramCacheKey = () => 'qin-ink'; return m;
}

export function makeQinBoss(scene, height = 2.5) {
  const root = new THREE.Group(), rig = new THREE.Group(); rig.scale.setScalar(height); root.add(rig);
  const at = Object.fromEntries(BONES.map(([n, , ...p]) => [n, p])), B = {}, list = [], inverse = [];
  for (const [n, parent, x, y, z] of BONES) {
    const b = new THREE.Bone(), o = parent ? at[parent] : [0, 0, 0]; b.name = n; b.position.set(x - o[0], y - o[1], z - o[2]);
    (parent ? B[parent] : rig).add(b); B[n] = b; list.push(b); inverse.push(new THREE.Matrix4().makeTranslation(-x, -y, -z));
  }
  const j = { body: B.body, chest: B.chest, head: B.head }; for (const n of ['arm', 'elbow', 'hand', 'leg', 'knee', 'foot']) j[n] = [B[n + 0], B[n + 1]];

  // ---- 材質與網格：模型下載完才掛上去，骨架先能用 ----
  const U = { uGlow: { value: new THREE.Color(1, 1, 1) } }, mat = toonMaterial(null, U), ink = inkMaterial(), cloth = {}, back = makeBack(); let triangles = 0;
  mat.visible = ink.visible = false; // 還沒載入貼圖前不畫
  const ready = new GLTFLoader().loadAsync(URL_).then(({ scene: file }) => {
    const skeleton = new THREE.Skeleton(list, inverse), sources = []; file.traverse(o => { if (o.isMesh) sources.push(o); });
    for (const src of sources) {
      const g = src.geometry, name = src.name.replace('mesh_', ''), skinned = src.isSkinnedMesh;
      mat.map ??= src.material.map; triangles += g.index.count / 3;
      // 寬度 0 的零件（眼睛、花紋）不描邊
      const ix = g.index.array, W = g.attributes._ink, keep = []; for (let i = 0; i < ix.length; i += 3) if (W.getW(ix[i]) > 0) keep.push(ix[i], ix[i + 1], ix[i + 2]);
      if (!skinned) {
        const c = cloth[name] = makeCloth(Float32Array.from(g.attributes.position.array), Float32Array.from({ length: g.attributes.normal.count * 3 }, (_, i) => g.attributes.normal.getComponent(i / 3 | 0, i % 3)));
        g.setAttribute('position', new THREE.BufferAttribute(c.out, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(c.outNormal, 3).setUsage(THREE.DynamicDrawUsage)); c.geometry = g;
        (name === 'low' ? prepareLow : prepareCape)(c);
      }
      const line = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) line.setAttribute(k, a); line.setIndex(keep);
      for (const [geo, m] of [[g, mat], [line, ink]]) {
        const mesh = skinned ? new THREE.SkinnedMesh(geo, m) : new THREE.Mesh(geo, m); mesh.frustumCulled = false; rig.add(mesh);
        if (skinned) mesh.bind(skeleton, new THREE.Matrix4());
      }
    }
    mat.visible = ink.visible = true; mat.needsUpdate = true; settle(0, 0);
  });

  // ---- 水銀珠：繞著身體漂浮（取自地宮以水銀為江海的記載）----
  const silver = new THREE.MeshPhongMaterial({ color: 0xa9bccb, specular: 0xffffff, shininess: 90, emissive: 0x26313c, transparent: true });
  const drops = Array.from({ length: 7 }, (_, i) => { const d = new THREE.Mesh(ball(0.011 + (i % 3) * 0.006), silver); rig.add(d); return d; });

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(height * 0.24, 32), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.45, depthWrite: false }));
  shadow.rotation.x = -PI / 2; scene.add(shadow, root); root.visible = shadow.visible = false;

  // 跟著主要關節走的部分：手臂張開、肩甲、劍輪、身體高度、布料
  const two = a => [a[0].rotation.x, a[1].rotation.x];
  function settle(t, power) {
    const chest = j.chest.rotation, arm = two(j.arm), elbow = two(j.elbow), leg = two(j.leg), knee = two(j.knee), drop = footDrop(leg, knee);
    for (const [i, s] of [[0, -1], [1, 1]]) {
      j.arm[i].rotation.z = s * (0.24 + 0.375 * Math.abs(chest.y)); // 轉身時手臂張開，手才不會插進身體
      B['pad' + i].rotation.set(arm[i] * 0.72, 0, s * 0.12);
    }
    // 披風被手頂開時，劍輪跟著往後仰、往後退，下方的劍才不會刺進披風
    const lift = Math.min(1, Math.max(0, arm[0] + 0.5 * elbow[0] + chest.x, arm[1] + 0.5 * elbow[1] + chest.x)), lean = Math.abs(chest.y);
    B.halo.rotation.set(-0.8 * chest.x + 0.06 + 0.8 * lift, -0.22 * chest.y, 0); B.halo.position.z = at.halo[2] - 0.02 - 0.05 * lift - 0.05 * Math.min(1, lean) - 0.05 * Math.max(0, chest.x); j.body.position.y = at.body[1] - drop;
    if (!cloth.cape) return;
    bendLow(cloth.low, leg, [leg[0] + knee[0], leg[1] + knee[1]], drop, Math.sin(t * 1.7) * 0.02);
    const turn = { y: at.chest[1], x: chest.x, twist: chest.y }; back.update(cloth.low, drop, turn, leg, [leg[0] + knee[0], leg[1] + knee[1]]);
    bendCape(cloth.cape, turn, [0, 1].map(i => arm[i] + 0.5 * elbow[i] + chest.x), back, drop, 0.03 + Math.sin(t * 1.4) * 0.03 + power * 0.15);
    for (const c of [cloth.low, cloth.cape]) c.geometry.attributes.position.needsUpdate = c.geometry.attributes.normal.needsUpdate = true;
  }

  return {
    root, j, shadow, wheel: B.wheel, ready, cloth, get triangles() { return triangles; },
    flash(v) { mat.emissive.setScalar(v * 0.7); }, // 被打到時閃白
    setOpacity(o) { for (const m of [mat, ink, silver]) m.opacity = o; },
    // 不屬於骨架的飄動：power 0～1 是怒氣，越高越亮、轉越快
    animate(dt, t, power = 0) {
      const k = 1 - Math.exp(-8 * dt), ease = (o, axis, v) => { o.rotation[axis] += (v - o.rotation[axis]) * k; };
      B.wheel.rotation.z -= dt * (0.25 + power * 2.5);
      U.uGlow.value.setScalar(0.9 + Math.sin(t * 3) * 0.1 + power * 0.5);
      ease(B.beadF, 'x', -j.chest.rotation.x - j.head.rotation.x + Math.sin(t * 2.1) * 0.05);
      ease(B.beadB, 'x', -j.chest.rotation.x - j.head.rotation.x + Math.sin(t * 2.1 + 1) * 0.05);
      settle(t, power);
      drops.forEach((d, i) => { const a = t * (0.5 + power) + i * 0.9; d.position.set(Math.cos(a) * 0.42, 0.3 + i * 0.075 + Math.sin(t * 1.3 + i * 2) * 0.03, Math.sin(a) * 0.36); });
    },
  };
}
