// 分身：玩家派出的守護者。銀藍髮、赤色長圍巾是固定的識別，其餘外觀由裝備組成。
// 本體和已重做的裝備在 models/avatar.glb（tools/blender/avatar.py 產生），每件裝備是其中一塊；還沒重做的裝備仍由程式拼出來（下面的 BUILD）。
// 關節依角色 SOP：成對固定 [右, 左]，面向 +Z，靜止旋轉為 0。尺寸以身高為 1 計算，最後整體放大成 height 公尺。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PI, INK, box, cyl, ball, cone, torus, blade, makeKit } from './toonKit.js';
import { SLOTS, cleanLoadout } from '../logic/gear.js';
import { BCFG, stepMoved } from '../logic/battleLogic.js';
import { skirtSwing, legDrop, tipTilt } from '../logic/avatarCloth.js';

const COLOR = {
  suit: 0x2c3550, white: 0xf3f0e8, teal: 0x2a9fbd, red: 0xd63d2e, gold: 0xe3b04a, eye: 0xffffff,
  steel: 0x9aa8b8, iron: 0x56616f, violet: 0x453a66, leather: 0x6d4a35, straw: 0xdcbb74,
};
const FLAT = { ink: INK, glow: 0x9af2ff, ember: 0xff8a3c };
// 可以自訂的顏色，順序和 export_avatar.py 的 SLOT 相同。之後的捏臉直接改這裡：avatar.paint({ hair: 0x... })
export const LOOK = { skin: 0xf8dcc8, hair: 0xc6d4ee, hairDeep: 0x8fa4d0, iris: 0x35b4ec, irisDeep: 0x14508c, irisLight: 0xb1e2f8, brow: 0x5d70a6 };
const URL_ = new URL('../../models/avatar.glb', import.meta.url).href;
let file = null; // 戰鬥和整備畫面共用同一份模型，只下載一次
const load = () => file ??= new GLTFLoader().loadAsync(URL_).catch(e => { file = null; throw e; });

// 三段色階，每種材質的分界與陰影色不同；眼睛等平塗的部分不算陰影
const VERT = `attribute vec4 _kind; attribute vec4 _hair; varying float vKind; varying vec3 vDeep; varying vec4 vHair; uniform vec3 uLook[8];`;
const SHADE = `
  varying float vKind; varying vec3 vDeep; varying vec4 vHair; uniform vec3 uGlow; uniform vec3 uShine;
  bool is(float k) { return abs(vKind - k) < 0.5; }
  vec3 getGradientIrradiance(vec3 normal, vec3 lightDirection) {
    float d = dot(normal, lightDirection), w = fwidth(d) * 0.75; vec2 cut = vec2(-0.16, 0.16); vec3 deep = vec3(0.49, 0.43, 0.74), mid = vec3(0.74, 0.69, 0.91);
    if (is(4.0)) { cut = vec2(-0.30, 0.02); deep = vec3(0.83, 0.51, 0.57); mid = vec3(1.01, 0.74, 0.71); }
    if (is(5.0)) { cut = vec2(-0.42, -0.02); deep = vec3(0.91, 0.60, 0.63); mid = vec3(1.01, 0.74, 0.71); }
    if (is(6.0)) cut = vec2(-0.30, 0.06);
    vec3 c = mix(mix(deep, mid, smoothstep(cut.x - w, cut.x + w, d)), vec3(1.11), smoothstep(cut.y - w, cut.y + w, d));
    if (is(1.0)) c = mix(c, vec3(1.3, 1.7, 2.9), smoothstep(0.86 - w, 0.86 + w, d));
    if (is(7.0)) c = mix(c, vec3(2.4, 1.9, 1.7), smoothstep(0.9 - w, 0.9 + w, d));
    return c;
  }`;
function toonMaterial(U) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, transparent: true, side: THREE.FrontSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('void main() {', `${VERT}\nvoid main() { vKind = _kind.x; vHair = _hair;`)
      .replace('#include <color_vertex>', '#include <color_vertex>\n int slot = int(_kind.y + 0.5); if (slot > 0) vColor.rgb = uLook[slot]; vDeep = uLook[3];');
    s.fragmentShader = s.fragmentShader.replace('#include <gradientmap_pars_fragment>', SHADE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (is(6.0)) { diffuseColor.rgb = mix(diffuseColor.rgb, vDeep, vHair.x * 0.42); if ((1.0 - abs(vHair.w)) * vHair.z > abs(vHair.y)) diffuseColor.rgb = mix(diffuseColor.rgb, uShine, 0.62); }`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal )', '0.35 * getHemisphereLightIrradiance( hemisphereLights[ i ], normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ) )'))
      .replace('#include <opaque_fragment>', 'if (is(2.0)) outgoingLight = diffuseColor.rgb * uGlow; if (is(3.0)) outgoingLight = diffuseColor.rgb;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'avatar-toon'; return m;
}
// 描邊：背面往外推，粗細跟著距離調整。臉和頭髮用自己的深色描邊，其餘近黑
function inkMaterial(U) {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, side: THREE.BackSide });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('void main() {', 'attribute vec4 _ink; attribute vec4 _kind; uniform vec3 uLook[8];\nvoid main() {')
    .replace('#include <color_vertex>', '#include <color_vertex>\n int slot = int(_kind.y + 0.5); vColor.rgb = _kind.z > 0.5 && slot > 0 ? uLook[slot == 2 ? 3 : slot] * 0.15 : vec3(0.0037, 0.003, 0.0052);')
    .replace('#include <begin_vertex>', 'vec3 transformed = position; float inkFar = clamp(-(modelViewMatrix * vec4(position, 1.0)).z / 3.5, 0.35, 2.5); transformed += normalize(normal) * _ink.w * 0.00127 * 3.2 * inkFar;')
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal;'); };
  m.customProgramCacheKey = () => 'avatar-ink'; return m;
}

// 被始皇擋住時的發光輪廓：只畫在比較近的東西後面，用斜紋鏤空，看起來是半透明
function ghostMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: 0x5fe8ff, transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth });
  m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'if (mod(gl_FragCoord.x + gl_FragCoord.y, 6.0) > 3.0) discard;\n#include <opaque_fragment>'); };
  m.customProgramCacheKey = () => 'avatar-ghost'; return m;
}

// 骨頭在靜止時的位置，順序與 GLB 相同（tests/avatarModel.test.mjs 會核對）
export const BONES = [
  ['body', null, 0, 0.53, 0], ['chest', 'body', 0, 0.595, 0], ['leg0', 'body', -0.04, 0.505, 0], ['leg1', 'body', 0.04, 0.505, 0],
  ['hemF0', 'body', 0, 0.545, 0], ['hemB0', 'body', 0, 0.545, 0], ['hemF1', 'body', 0, 0.545, 0], ['hemB1', 'body', 0, 0.545, 0],
  ['charm', 'body', 0.062, 0.55, 0.066], ['head', 'chest', 0, 0.838, 0], ['arm0', 'chest', -0.098, 0.772, 0], ['knee0', 'leg0', -0.04, 0.285, 0],
  ['arm1', 'chest', 0.098, 0.772, 0], ['knee1', 'leg1', 0.04, 0.285, 0], ['scarfA0', 'chest', -0.0192, 0.797, -0.0553], ['scarfB0', 'chest', 0.0213, 0.797, -0.0558],
  ['elbow0', 'arm0', -0.098, 0.628, 0], ['foot0', 'knee0', -0.04, 0.05, 0], ['elbow1', 'arm1', 0.098, 0.628, 0], ['foot1', 'knee1', 0.04, 0.05, 0],
  ['tail0', 'head', 0, 0.9623, -0.0482], ['scarfA1', 'scarfA0', -0.0456, 0.6492, -0.1161], ['scarfB1', 'scarfB0', 0.0462, 0.6744, -0.1063], ['hand0', 'elbow0', -0.098, 0.495, 0],
  ['hand1', 'elbow1', 0.098, 0.495, 0], ['tail1', 'tail0', 0, 0.8711, -0.0889], ['scarfA2', 'scarfA1', -0.1069, 0.5014, -0.1739], ['scarfB2', 'scarfB1', 0.0652, 0.5518, -0.181],
  ['weapon0', 'hand0', -0.0786, 0.4435, 0], ['weapon1', 'hand1', 0.0786, 0.4435, 0], ['tail2', 'tail1', 0, 0.7886, -0.0851],
];
// 舊裝備是照舊身材做的：接到新關節時，照新身材縮放、挪位
const REACH = { sword: 0.53, qin: 0.67, twin: 0.4, spear: 0.82 }; // 手到刃尖的長度
const FIT = { head: [0.9, 0.96, 0.92, 0, 0.004, 0], chest: [0.92, 0.98, 0.95, 0, 0, 0], body: [0.98, 1, 1, 0, -0.01, 0], arm: [0.95, 0.9, 1, 0, 0, 0], elbow: [1, 0.86, 1, 0, 0, 0], leg: [1, 0.96, 1, 0, 0, 0], knee: [1, 1.05, 1, 0, 0, 0], foot: [1, 1.1, 1, 0, -0.006, 0], hem: [1, 1, 1, 0, -0.01, 0], weapon: [1, 1, 1, 0, 0, 0] };

export function makeAvatar(scene, height = 1.7) {
  const root = new THREE.Group(), rig = new THREE.Group(); rig.scale.setScalar(height); root.add(rig);
  const { M, outline, joint, add, flush } = makeKit({ toon: COLOR, flat: FLAT, double: ['white', 'teal', 'red', 'violet', 'glow', 'ember'], bare: ['eye', 'glow', 'ember'] });
  const pos = Object.fromEntries(BONES.map(([n, , ...p]) => [n, p])), B = {}, list = [], inverse = [];
  for (const [n, parent, x, y, z] of BONES) {
    const b = new THREE.Bone(), o = parent ? pos[parent] : [0, 0, 0]; b.name = n; b.position.set(x - o[0], y - o[1], z - o[2]);
    (parent ? B[parent] : rig).add(b); B[n] = b; list.push(b); inverse.push(new THREE.Matrix4().makeTranslation(-x, -y, -z));
  }
  B.hand0.rotation.order = B.hand1.rotation.order = 'YZX';
  const at = new THREE.Vector3();
  // weapon 是「手腕＋劍」合起來的角度，由 animate 分給手和武器兩根骨頭，握拳才會跟著劍轉
  // roll.x：前臂翻轉多少，讓刃口對準揮砍方向；0 是直劈，±90 度是橫砍
  const pair = n => [B[n + 0], B[n + 1]], j = { roll: new THREE.Object3D(), body: B.body, chest: B.chest, head: B.head, weapon: [new THREE.Object3D(), new THREE.Object3D()] }; for (const n of ['arm', 'elbow', 'leg', 'knee', 'foot']) j[n] = pair(n);
  const hem = [joint(B.body), joint(B.body)]; for (const h of hem) h.position.set(0, pos.hemF0[1] - pos.body[1], 0); // 舊裝備的下襬
  // 舊裝備掛的位置：名稱 → 該關節底下縮放過的群組
  const slotOf = new Map(), fit = (name, bone) => { const g = joint(bone), [sx, sy, sz, x, y, z] = FIT[name]; g.scale.set(sx, sy, sz); g.position.set(x, y, z); slotOf.set(g, name); return g; };
  const J = { body: fit('body', B.body), chest: fit('chest', B.chest), head: fit('head', B.head), hem: hem.map(h => fit('hem', h)), weapon: pair('weapon').map(b => fit('weapon', b)) }; for (const n of ['arm', 'elbow', 'leg', 'knee', 'foot']) J[n] = pair(n).map(b => fit(n, b));

  // ---- 模型：下載完才掛上去，骨架先能用 ----
  const U = { uGlow: { value: new THREE.Color(1, 1, 1) }, uShine: { value: new THREE.Color() }, uLook: { value: Array.from({ length: 8 }, () => new THREE.Color()) } }, mat = toonMaterial(U), ink = inkMaterial(U), blocks = {}, ghosts = {}, ghostMat = ghostMaterial(); let hiddenBehind = false, side = 0, sway = { lean: 0, low: 0, out: [0, 0] }; const out = [0, 0];
  const paint = next => { const c = { ...LOOK, ...next }; Object.keys(LOOK).forEach((k, i) => U.uLook.value[i + 1].set(c[k])); U.uShine.value.set(c.hair).lerp(new THREE.Color(1, 1, 1), 0.6); }; paint();
  const ready = load().then(({ scene: src }) => {
    const skeleton = new THREE.Skeleton(list, inverse);
    src.traverse(o => {
      if (!o.isMesh) return;
      const g = o.geometry, W = g.attributes._ink, ix = g.index.array, keep = [], name = o.name.replace('mesh_', '');
      if (!g.userData.line) { // 寬度 0 的零件（眼睛）不描邊
        for (let i = 0; i < ix.length; i += 3) if (W.getW(ix[i]) > 0) keep.push(ix[i], ix[i + 1], ix[i + 2]);
        const line = g.userData.line = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) line.setAttribute(k, a); line.setIndex(keep);
      }
      blocks[name] = [[g, mat], [g.userData.line, ink]].map(([geo, m]) => { const mesh = new THREE.SkinnedMesh(geo, m); mesh.frustumCulled = false; rig.add(mesh); mesh.renderOrder = 2; mesh.bind(skeleton, new THREE.Matrix4()); return mesh; });
      const gh = ghosts[name] = new THREE.SkinnedMesh(g, ghostMat); gh.frustumCulled = false; gh.renderOrder = 1; rig.add(gh); gh.bind(skeleton, new THREE.Matrix4()); // 先畫輪廓，再畫分身蓋上去
    });
    show();
  });

  // ---- 還沒重做的裝備：每件一個函式。at(關節) 取得這件裝備專用的群組，換裝時整組顯示或隱藏 ----
  const sides = fn => [-1, 1].forEach((s, i) => fn(s, i));
  const halfHem = (at, m, trim, r0, r1, h, gap) => sides((s, i) => { // 前方留開口、後方開衩
    const from = s > 0 ? gap : PI + 0.05, len = PI - gap - 0.05, p = at(J.hem[i]);
    add(p, m, cyl(r0, r1, h, 12, true, from, len), [0, -h / 2, 0], [0, 0, 0], [1.08, 1, 0.86]);
    add(p, trim, cyl(r1 - 0.001, r1 + 0.004, 0.02, 12, true, from, len), [0, -h + 0.006, 0], [0, 0, 0], [1.08, 1, 0.87]);
  });
  const grip = (at, i) => { const g = at(J.weapon[i]); g.rotation.x = PI / 2; return g; }; // 靜止時刃朝前
  const BUILD = {
    weapon: {
      twin(at) {
        sides((s, i) => {
          const g = grip(at, i);
          add(g, 'leather', cyl(0.0078, 0.0078, 0.085, 8), [0, -0.005, 0]); add(g, 'gold', torus(0.016, 0.0045, 14), [0, -0.062, 0]);
          add(g, 'gold', cyl(0.024, 0.024, 0.01, 10), [0, 0.042, 0], [0, 0, 0], [1, 1, 0.8]);
          // 三段漸彎，拼成新月形短刃
          let y = 0.044, z = 0; for (let n = 0; n < 4; n++) { const a = 0.12 + n * 0.2, l = 0.085; add(g, 'steel', cyl([0.017, 0.0155, 0.012, 0.0005][n], [0.0165, 0.017, 0.0155, 0.012][n], l * 1.04, 4), [0, y + Math.cos(a) * l / 2, z - Math.sin(a) * l / 2], [-a, 0, 0], [0.32, 1, 1]); y += Math.cos(a) * l; z -= Math.sin(a) * l; }
          add(g, 'glow', box(0.012, 0.07, 0.004), [0, 0.09, -0.002], [-0.15, 0, 0]);
        });
      },
      spear(at) {
        const g = grip(at, 0);
        add(g, 'leather', cyl(0.0078, 0.0078, 0.92, 8), [0, 0.12, 0]); add(g, 'gold', cone(0.012, 0.05, 6), [0, -0.36, 0], [PI, 0, 0]);
        for (const y of [0.1, -0.12, 0.5]) add(g, 'gold', cyl(0.0105, 0.0105, 0.016, 8), [0, y, 0]);
        add(g, 'gold', cyl(0.017, 0.011, 0.035, 8), [0, 0.585, 0]); add(g, 'steel', blade(0.03, 0.2, 0.13), [0, 0.6, 0]); add(g, 'glow', box(0.005, 0.1, 0.02), [0, 0.67, 0]);
        for (let n = 0; n < 7; n++) { const a = n / 7 * PI * 2; add(g, 'red', cone(0.011, 0.085, 5), [Math.cos(a) * 0.017, 0.535, Math.sin(a) * 0.017], [PI + Math.sin(a) * 0.25, 0, Math.cos(a) * 0.25]); }
      },
    },
    head: {
      helm(at) {
        const g = at(J.head); add(g, 'iron', new THREE.SphereGeometry(0.087, 20, 8, 0, PI * 2, 0, PI * 0.47), [0, 0.103, -0.01], [-0.1, 0, 0], [0.96, 0.98, 1]);
        add(g, 'gold', torus(0.0855, 0.006, 32), [0, 0.112, -0.01], [PI / 2 - 0.1, 0, 0], [0.96, 1, 1]);
        add(g, 'gold', cone(0.016, 0.07, 4), [0, 0.142, 0.073], [-0.35, 0, 0], [1, 1, 0.5]); add(g, 'glow', ball(0.0065, 8, 6), [0, 0.122, 0.083]);
        for (const s of [-1, 1]) { add(g, 'gold', cone(0.011, 0.085, 5), [s * 0.036, 0.155, 0.055], [-0.1, 0, -s * 0.75], [1, 1, 0.5]); add(g, 'iron', box(0.012, 0.075, 0.045), [s * 0.077, 0.066, 0.005], [0, 0, s * -0.08]); add(g, 'gold', ball(0.009, 8, 6), [s * 0.085, 0.09, 0.006]); }
        add(g, 'iron', cyl(0.084, 0.1, 0.055, 16, true, PI * 0.62, PI * 0.76), [0, 0.07, -0.01]);
        for (let n = 0; n < 5; n++) add(g, 'red', cone(0.024, 0.1 - n * 0.008, 5), [0, 0.2 - n * n * 0.0045, 0.012 - n * 0.022], [-0.35 - n * 0.4, 0, 0], [0.6, 1, 1]);
      },
      hat(at) {
        const g = at(J.head); add(g, 'straw', cone(0.165, 0.09, 20), [0, 0.176, -0.01], [-0.06, 0, 0]); add(g, 'leather', torus(0.163, 0.0045, 32), [0, 0.132, -0.0075], [PI / 2 - 0.06, 0, 0]);
        add(g, 'red', cyl(0.058, 0.078, 0.018, 18, true), [0, 0.186, -0.011], [-0.06, 0, 0]);
        for (const [z, l, m] of [[0, 0.15, 'white'], [-0.018, 0.12, 'teal']]) add(g, m, cone(0.015, l, 5), [0.08, 0.215, -0.035 + z], [-0.75, 0, -0.5], [1, 1, 0.25]);
        for (const s of [-1, 1]) add(g, 'red', box(0.004, 0.11, 0.004), [s * 0.066, 0.08, 0.03], [0.1, 0, s * 0.12]);
      },
    },
    body: {
      plate(at) {
        const c = at(J.chest), b = at(J.body);
        add(c, 'iron', cyl(0.119, 0.088, 0.18, 16), [0, 0.095, 0], [0, 0, 0], [1.05, 1, 0.78]); add(c, 'iron', ball(0.119), [0, 0.18, 0], [0, 0, 0], [1.05, 0.28, 0.78]);
        for (const s of [-1, 1]) { add(c, 'steel', cyl(0.043, 0.048, 0.018, 6), [s * 0.047, 0.135, 0.083], [PI / 2 - 0.15, 0, s * 0.2]); add(c, 'gold', ball(0.013, 8, 6), [s * 0.047, 0.137, 0.094]); add(c, 'red', box(0.024, 0.09, 0.012), [s * 0.07, 0.2, 0.01], [0.9, 0, s * 0.2]); }
        for (let r = 0; r < 2; r++) for (let n = -2; n <= 2; n++) { const a = n * 0.42, R = 0.1 - r * 0.005; add(c, 'steel', box(0.034, 0.038, 0.01), [Math.sin(a) * R * 1.05, 0.062 - r * 0.033, Math.cos(a) * R * 0.8], [0.14, a, 0]); }
        add(b, 'red', cyl(0.09, 0.093, 0.04, 16), [0, 0.072, 0], [0, 0, 0], [1.07, 1, 0.82]); add(b, 'gold', cyl(0.027, 0.027, 0.016, 8), [0, 0.07, 0.077], [PI / 2, 0, 0]); add(b, 'ink', ball(0.01, 8, 6), [0, 0.07, 0.083]);
        add(b, 'iron', box(0.07, 0.13, 0.012), [0, -0.015, 0.084], [-0.12, 0, 0]); add(b, 'gold', box(0.078, 0.012, 0.016), [0, -0.077, 0.0915], [-0.12, 0, 0]);
        sides((s, i) => {
          const p = at(J.hem[i]), a = at(J.arm[i]), e = at(J.elbow[i]);
          for (const n of [0.75, 1.55, 2.4]) for (let r = 0; r < 3; r++) { const R = 0.098 + r * 0.017; add(p, r % 2 ? 'steel' : 'iron', box(0.072, 0.062, 0.012), [s * Math.sin(n) * R * 1.08, -0.02 - r * 0.052, Math.cos(n) * R * 0.86], [Math.cos(n) * -0.3, s * n, s * Math.sin(n) * 0.3]); }
          for (let n = 0; n < 3; n++) add(a, n ? 'iron' : 'steel', new THREE.SphereGeometry(0.066 - n * 0.005, 14, 6, 0, PI * 2, 0, PI / 2), [s * (0.008 + n * 0.008), 0.004 - n * 0.03, 0], [0, 0, -s * 0.3], [1, 0.78, 1.05]);
          add(a, 'gold', ball(0.012, 8, 6), [s * 0.026, 0.048, 0]); add(a, 'red', cyl(0.038, 0.034, 0.13, 12), [0, -0.09, 0]);
          add(e, 'steel', cyl(0.036, 0.029, 0.11, 10), [0, -0.085, 0]); add(e, 'gold', torus(0.0355, 0.004, 16), [0, -0.033, 0], [PI / 2, 0, 0]);
        });
      },
      night(at) {
        const c = at(J.chest), b = at(J.body);
        add(c, 'violet', cyl(0.108, 0.076, 0.185, 16), [0, 0.093, 0], [0, 0, 0], [1.05, 1, 0.72]); add(c, 'violet', ball(0.108), [0, 0.182, 0], [0, 0, 0], [1.05, 0.3, 0.72]);
        add(c, 'leather', box(0.022, 0.225, 0.01), [0, 0.11, 0.0725], [-0.13, 0, 0.72]); add(c, 'gold', box(0.03, 0.022, 0.012), [0.002, 0.11, 0.077], [-0.13, 0, 0.72]);
        for (const s of [-1, 1]) add(c, 'gold', box(0.005, 0.12, 0.008), [s * 0.063, 0.115, 0.062], [-0.12, s * 0.55, s * -0.12]);
        add(b, 'red', cyl(0.082, 0.087, 0.05, 16), [0, 0.068, 0], [0, 0, 0], [1.07, 1, 0.8]); add(b, 'leather', box(0.04, 0.045, 0.024), [-0.062, 0.03, 0.058], [0, -0.7, 0]); add(b, 'gold', box(0.012, 0.012, 0.028), [-0.062, 0.032, 0.0585], [0, -0.7, 0]);
        halfHem(at, 'violet', 'gold', 0.085, 0.115, 0.12, 0.35);
        sides((s, i) => { const a = at(J.arm[i]), e = at(J.elbow[i]); add(a, 'violet', ball(0.046, 14, 8), [0, 0, 0], [0, 0, 0], [1, 0.85, 1]); if (s > 0) for (let n = 0; n < 2; n++) add(a, 'leather', new THREE.SphereGeometry(0.056 - n * 0.004, 12, 6, 0, PI * 2, 0, PI / 2), [0.006 + n * 0.008, -n * 0.026, 0], [0, 0, -0.3], [1, 0.75, 1]); for (let n = 0; n < 4; n++) add(e, n % 2 ? 'red' : 'leather', cyl(0.031 - n * 0.0015, 0.03 - n * 0.0015, 0.027, 10), [0, -0.05 - n * 0.026, 0], [0, 0, (n % 2 ? 1 : -1) * 0.12]); });
      },
    },
    feet: {
      iron: at => sides((s, i) => { const k = at(J.knee[i]), f = at(J.foot[i]);
        add(k, 'iron', cyl(0.047, 0.037, 0.17, 10), [0, -0.12, 0]); add(k, 'steel', box(0.04, 0.14, 0.014), [0, -0.11, 0.04], [0.06, 0, 0]); add(k, 'gold', cone(0.034, 0.055, 5), [0, -0.012, 0.036], [0.15, 0, 0], [1, 1, 0.6]);
        add(f, 'iron', box(0.066, 0.036, 0.1), [0, -0.018, 0.012]); for (let n = 0; n < 2; n++) add(f, 'steel', box(0.064 - n * 0.008, 0.028 - n * 0.006, 0.032), [0, -0.022 - n * 0.003, 0.07 + n * 0.026]); add(f, 'ink', box(0.068, 0.008, 0.14), [0, -0.036, 0.03]); }),
      swallow: at => sides((s, i) => { const k = at(J.knee[i]), f = at(J.foot[i]);
        add(k, 'red', cyl(0.0405, 0.031, 0.15, 12), [0, -0.135, 0]); add(k, 'gold', torus(0.04, 0.0045, 18), [0, -0.064, 0], [PI / 2, 0, 0]);
        for (let n = 0; n < 3; n++) add(k, 'white', cone(0.013, 0.085 - n * 0.016, 4), [s * (0.042 + n * 0.004), -0.135 - n * 0.018, -0.03 - n * 0.004], [-0.75 - n * 0.35, 0, -s * 0.3], [0.35, 1, 1]);
        add(f, 'red', box(0.05, 0.032, 0.09), [0, -0.018, 0.012]); add(f, 'red', cone(0.027, 0.06, 6), [0, -0.022, 0.082], [PI / 2, 0, 0], [0.95, 1, 0.6]); add(f, 'ink', box(0.052, 0.007, 0.11), [0, -0.036, 0.018]); }),
    },
    charm: { // 掛在左腰，跟著左側下襬擺動
      flame(at) { const g = at(J.hem[1]); add(g, 'gold', box(0.052, 0.012, 0.01), [0.085, -0.028, 0.09], [0, 0.5, 0]); add(g, 'red', box(0.046, 0.115, 0.005), [0.088, -0.09, 0.098], [-0.1, 0.5, 0]); add(g, 'ember', cone(0.013, 0.05, 5), [0.09, -0.078, 0.103], [0, 0.5, 0], [1, 1, 0.25]); add(g, 'ember', box(0.03, 0.005, 0.004), [0.092, -0.12, 0.105], [-0.1, 0.5, 0]); },
      bell(at) { const g = at(J.hem[1]); add(g, 'teal', box(0.004, 0.06, 0.004), [0.085, -0.025, 0.084]); for (const [x, y] of [[0, 0], [0.03, 0.026]]) { add(g, 'gold', cyl(0.008, 0.021, 0.034, 10), [0.085 + x, -0.07 + y, 0.09 - x * 0.7]); add(g, 'gold', ball(0.006, 8, 6), [0.085 + x, -0.092 + y, 0.09 - x * 0.7]); add(g, 'teal', box(0.012, 0.05, 0.003), [0.085 + x, -0.122 + y, 0.09 - x * 0.7]); } },
    },
  };
  const built = new Map(); let triangles = 0, loadout = null;
  function show() { // 新模型的零件：本體一直都在，裝備看目前穿哪件；雙刀的左手要握拳
    for (const [name, meshes] of Object.entries(blocks)) {
      const cut = name.indexOf('_'), on = cut > 0 ? loadout[name.slice(0, cut)] === name.slice(cut + 1) : name === 'base' || name === (loadout.weapon === 'twin' ? 'fist' : 'palm');
      for (const m of meshes) m.visible = on; ghosts[name].visible = on && hiddenBehind;
    }
  }
  function equip(next) {
    loadout = cleanLoadout(next);
    for (const slot of Object.keys(SLOTS)) {
      const key = `${slot}:${loadout[slot]}`, make = BUILD[slot][loadout[slot]];
      if (make && !built.has(key)) { const parts = []; make(p => { const g = joint(p); parts.push(g); return g; }); triangles += flush(); built.set(key, parts); }
    }
    for (const [key, parts] of built) { const [slot, id] = key.split(':'); for (const g of parts) g.visible = loadout[slot] === id; }
    show();
  }
  equip();

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(height * 0.2, 32), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.45, depthWrite: false }));
  shadow.rotation.x = -PI / 2; scene.add(shadow, root); root.visible = shadow.visible = false;
  const all = [...Object.values(M), outline, mat, ink];
  return {
    // 某一件裝備的所有網格（要先穿上），整備畫面用來單獨顯示
    pieces(key) { const out = [...blocks[key.replace(':', '_')] ?? []]; for (const g of built.get(key) ?? []) g.traverse(o => { if (o.isMesh) out.push(o); }); return out; },
    root, j, shadow, equip, paint, ready, bones: B, blocks, get loadout() { return loadout; },
    get triangles() { let n = triangles; for (const [m] of Object.values(blocks)) if (m.visible) n += m.geometry.index.count / 3; return n; },
    set behind(v) { if (v !== hiddenBehind) { hiddenBehind = v; show(); } }, // 是否被 Boss 擋在後面
    setOpacity(o) { for (const m of all) { m.opacity = o; m.depthWrite = o > 0.9; } },
    // 不由姿勢直接控制的部分：手臂張開、下襬避開腿、圍巾與馬尾飄動。wind 0～1 是移動的快慢；grounded：腳要不要貼地
    set sway(v) { sway = v; }, // 往旁邊側倒，見 slipSway
    animate(dt, t, wind = 0, grounded = true) {
      { const q = 1 - Math.exp(-45 * dt); side += (sway.lean - side) * q; for (const i of [0, 1]) out[i] += (Math.asin(Math.min(0.66, sway.out[i] / (0.235 + 0.285 * Math.cos(Math.min(1.35, j.knee[i].rotation.x))))) - out[i]) * (1 - Math.exp(-90 * dt)); const tilt = -0.3 * side; B.body.rotation.z = tilt; B.chest.rotation.z = -0.36 * side; B.head.rotation.z = 0.42 * side; B.head.rotation.y = -0.4 * side; for (const i of [0, 1]) { const o = (i ? 1 : -1) * out[i]; j.leg[i].rotation.z = -tilt + o; j.foot[i].rotation.z = -o; } }
      const k = 1 - Math.exp(-9 * dt), ease = (o, x, z = 0) => { o.rotation.x += (x - o.rotation.x) * k; o.rotation.z += (z - o.rotation.z) * k; };
      const drop = grounded ? legDrop(j.leg, j.knee, j.foot, out) : 0; rig.position.y += (-drop * height - rig.position.y) * (1 - Math.exp(-30 * dt));
      const wide = Math.min(1, (out[0] + out[1]) / 0.15 + sway.low * 4); if (grounded && wide > 0.01) { // 橫跨時骨盆也側傾，直接量腳底的實際高度來貼地
        let low = Infinity; for (const o of j.foot) { o.updateWorldMatrix(true, false); for (const x of [-0.025, 0.025]) for (const z of [-0.022, 0.07]) low = Math.min(low, at.set(x, -0.05, z).applyMatrix4(o.matrixWorld).y); }
        rig.position.y -= (low - root.position.y) * wide;
      }
      for (const i of [0, 1]) {
        const s = i ? 1 : -1, w = j.weapon[i].rotation.x, up = Math.min(1, Math.abs(j.arm[i].rotation.x) / 1.4), [front, back] = skirtSwing(j.leg[i].rotation.x, j.knee[i].rotation.x), hand = B['hand' + i];
        hand.rotation.x = w * 0.55; B['weapon' + i].rotation.x = w * 0.45;
        const roll = i === 0 || loadout.weapon === 'twin' ? j.roll.rotation.x : 0, shaft = loadout.weapon === 'spear'; // 長槍是在手裡轉槍桿，刀劍是翻前臂與手腕
        j.elbow[i].rotation.y = shaft ? 0 : roll * 0.4; hand.rotation.y = shaft ? 0 : roll * 0.6; B['weapon' + i].rotation.z = shaft ? roll : 0;
        j.arm[i].rotation.z = s * (0.26 - 0.14 * up + 0.6 * Math.max(0, front - 0.5) + 0.3 * Math.abs(j.chest.rotation.y) + 0.42 * Math.max(0, s * side) + 0.12 * Math.max(0, -s * side) + 0.22 * sway.low); // 手垂在身旁、轉身、膝蓋抬高掀起下襬時往外張，手才不會插進布裡
        let tilt = 0; if (grounded && (i === 0 || loadout.weapon === 'twin')) { hand.updateWorldMatrix(true, false); tilt = tipTilt((at.setFromMatrixPosition(hand.matrixWorld).y - root.position.y) / height, Math.sin(j.body.rotation.x + j.chest.rotation.x + j.arm[i].rotation.x + j.elbow[i].rotation.x + w), REACH[loadout.weapon]); }
        hand.rotation.z += (s * tilt - hand.rotation.z) * (tilt ? 1 : k);
        const f = Math.sin(t * 1.7 + i * 2) * 0.012;
        B['hemF' + i].rotation.x = -front + f; B['hemB' + i].rotation.x = back + f + wind * 0.10; B['hemF' + i].rotation.z = B['hemB' + i].rotation.z = s * (0.01 + wind * 0.03 + out[i] * 0.88) + 0.3 * side * 0.8;
        ease(hem[i], j.leg[i].rotation.x * 0.62, s * (0.02 + wind * 0.05));
      }
      B.charm.rotation.x = B.hemF1.rotation.x * 0.9;
      const lean = j.chest.rotation.x + j.body.rotation.x;
      for (let i = 0; i < 3; i++) {
        ease(B['tail' + i], [0.02, 0.05, 0.05][i] + wind * [0.55, 0.15, -0.1][i] + (i ? 0 : 0.4 * Math.max(0, -lean)) + Math.sin(t * 2.2 - i * 0.9) * 0.04 + Math.sin(t * 9 - i) * 0.05 * wind, Math.sin(t * 1.6 - i * 0.8) * 0.05);
        for (const [n, s] of [['A', -1], ['B', 1]]) ease(B[`scarf${n}${i}`], wind * [0.5, 0.12, -0.1][i] + (i ? 0 : 0.5 * Math.max(0, -lean)) + Math.sin(t * 2 - i * 1.1 + s) * 0.05 + Math.sin(t * 11 - i * 1.3 + s) * 0.08 * wind, s * (i ? 0 : 0.03) + Math.sin(t * 1.7 - i + s * 2) * 0.04);
      }
      M.glow.color.set(FLAT.glow).multiplyScalar(0.9 + Math.sin(t * 3) * 0.1); U.uGlow.value.setScalar(0.92 + Math.sin(t * 3) * 0.08);
    },
  };
}

// ---- 動作：依武器不同。回傳 [姿勢, 胸口左右扭轉]；gait 是步伐相位，由實際移動速度累加 ----
// weapon 的角度：0 = 刃與前臂垂直，1.4 = 刃沿著手臂往前伸
const IDLE = {
  sword: { chest: 0.1, arm: [-0.45, -0.2], elbow: [-0.6, -0.5], weapon: 0.15, leg: [0.22, -0.22], knee: [0.12, 0.16], foot: [-0.3, 0.06] },
  twin: { chest: 0.18, arm: [-0.35, -0.6], elbow: [-1.0, -1.0], weapon: [0.6, 0.6], leg: [0.3, -0.35], knee: [0.25, 0.35], foot: [-0.45, 0] },
  spear: { chest: 0.1, arm: [0.1, -0.75], elbow: [-0.9, -0.75], weapon: 0.65, leg: [0.32, -0.3], knee: [0.18, 0.25], foot: [-0.4, 0.05] },
};
export const idlePose = (kind, t) => { const p = IDLE[kind], br = Math.sin(t * 2.1) * 0.025; return { ...p, chest: p.chest + br, head: -0.05 - br, arm: p.arm.map((a, i) => a + br * (i ? -1 : 1)) }; };
// 左右閃身：人還是面向 Boss，上半身往旁邊側倒、肩膀讓開；腳下橫跨一步：後腳踩著地把身體推出去、前腳提起來跨到旁邊踩穩，後腳再收回來
// lean 往左為正；low 是重心壓低的程度；out、lift 是 [右腳, 左腳] 往外跨的距離（身高的倍數）與提起的程度，踩著地的那隻腳跨多遠就等於身體走了多遠，才不會在地上滑；step：前腳踩下去了沒
const REACH_OUT = 0.34, TALL = 1.5; // 一隻腳最多往旁邊跨多遠（公尺）；分身身高
export const slipSway = a => {
  const dir = a.state === 'roll' ? { left: 1, right: -1 }[a.style] ?? 0 : 0; if (!dir) return { lean: 0, low: 0, out: [0, 0], lift: [0, 0], step: 0 };
  const D = BCFG.slip.dist, x = stepMoved(a.style, a.t), reach = REACH_OUT, land = D - reach, clamp = u => Math.min(1, Math.max(0, u)), ease = u => (u = clamp(u), u * u * (3 - 2 * u)), plant = d => Math.min(d, reach);
  const swing = clamp(x / land), gather = clamp((x - reach) / (D - reach)), lead = x < land ? [reach * ease(swing), Math.sin(Math.PI * swing)] : [plant(D - x), 0], trail = x < reach ? [plant(x), 0] : [reach * (1 - ease(gather)), Math.sin(Math.PI * gather)];
  const feet = dir > 0 ? [trail, lead] : [lead, trail];
  return { lean: dir * ease(a.t / 0.09) * (1 - ease((a.t - 0.2) / 0.24)), low: ease(a.t / 0.07) * (1 - ease((a.t - 0.26) / 0.18)), out: feet.map(f => f[0] / TALL), lift: feet.map(f => f[1]), step: x >= land ? 1 : 0 };
};
const HOP = BCFG.hop;
export function avatarPose(a, S, t, gait) {
  const w = Math.sin(gait), kind = S.kind;
  if (a.state === 'roll' && a.style && a.style !== 'roll') {
    if (a.style === 'left' || a.style === 'right') { // 維持架勢，只是壓低一點、肩膀轉開
      const p = idlePose(kind, t), { lean, lift, low } = slipSway(a), w = Math.min(1, Math.abs(lean)); return [{ ...p, chest: p.chest + 0.14 * w + 0.14 * low, knee: p.knee.map((k, i) => k * (1 - low) + 1.25 * low + 1.3 * lift[i]), leg: p.leg.map((l, i) => l * (1 - low) - 0.68 * low - 0.75 * lift[i]), foot: p.foot.map((f, i) => f * (1 - low) - 0.57 * low - 0.2 * lift[i]) }, (kind === 'sword' ? 0.15 : -0.3) * (1 - w) + 0.5 * lean];
    }
    const arm = kind === 'spear' ? [0.1, -0.7] : kind === 'twin' ? [0.55, 0.55] : [0.4, -0.5], weapon = kind === 'spear' ? 0.6 : 1.9;
    if (a.t >= HOP.to) return [{ chest: 0.48, head: -0.35, arm, elbow: [-0.8, -1], weapon, leg: [-0.95, 0.15], knee: [1.25, 1.05], foot: [-0.3, 0.1] }, 0]; // 落地：屈膝踩穩
    if (a.style === 'back') return [{ chest: 0.3, head: -0.25, arm, elbow: [-0.7, -0.8], weapon, leg: [-0.85, -0.2], knee: [0.6, 1.1], foot: [0.2, 0.3] }, 0.1];
    return [{ chest: 0.5, head: -0.4, arm, elbow: [-0.6, -0.8], weapon, leg: [-0.9, 0.75], knee: [0.95, 0.2], foot: [0.1, 0.6] }, 0]; // 騰空：前腳跨出去，後腳蹬直
  }
  if (a.state === 'down') return [{ arm: 0.2, chest: 0.1, weapon: 1.2 }, 0];
  if (a.state === 'roll') return [{ chest: 0.9, head: 0.6, arm: -1.2, elbow: -1, leg: -1.7, knee: 2, weapon: kind === 'spear' ? 2.2 : 1 }, 0];
  if (a.state === 'hurt') return [{ chest: -0.4, head: -0.3, arm: 0.5, elbow: -0.5, leg: [-0.3, 0.2] }, 0];
  if (a.state === 'attack') {
    const cut = a.t >= S.hitAt * 0.7, last = a.combo === S.combo.length - 1, side = a.combo % 2 ? -1 : 1, roll = -side * PI / 2, legs = { leg: [0.35, -0.55], knee: [0.2, 0.45], foot: [-0.4, 0.1] };
    if (kind === 'spear') return last
      ? [{ ...legs, chest: 0.25, arm: [-1.35, -0.9], elbow: [-0.15, -0.7], weapon: 1.45, roll: PI / 2 }, cut ? 1.3 : -1.4]
      : cut ? [{ ...legs, chest: 0.35, head: -0.25, arm: [-1.65, -1.2], elbow: [-0.05, -0.3], weapon: 1.4 }, 0.08] : [{ ...legs, chest: 0.05, arm: [0.75, -0.9], elbow: [-1.6, -0.6], weapon: 0.85 }, -0.6];
    if (last) return [{ ...legs, chest: cut ? 0.55 : -0.3, head: cut ? -0.3 : 0.1, arm: kind === 'twin' ? (cut ? -0.7 : -2.9) : [cut ? -0.7 : -3, 0.3], elbow: cut ? -0.1 : -0.5, weapon: cut ? 1.2 : 0.3 }, 0];
    if (kind === 'twin') { const on = a.combo % 2; return [{ ...legs, chest: 0.3, head: -0.15, arm: on ? [0.3, cut ? -1.5 : -1.1] : [cut ? -1.5 : -1.1, 0.3], elbow: on ? [-1.2, cut ? -0.1 : -1.2] : [cut ? -0.1 : -1.2, -1.2], weapon: 1.25, roll }, side * (cut ? 0.9 : -0.8)]; }
    return [{ ...legs, chest: 0.25, head: -0.15, arm: [-1.4, 0.4], elbow: [-0.1, -0.8], weapon: 1.3, roll }, side * (cut ? 1.15 : -1)];
  }
  if (a.moving) {
    const p = a.pace / S.speed, bend = [Math.max(0, Math.cos(gait)) * 1.25 * p + 0.15, Math.max(0, -Math.cos(gait)) * 1.25 * p + 0.15];
    const arm = kind === 'spear' ? [0.25 - w * 0.15, w * 0.8 * p] : kind === 'twin' ? [0.7 - w * 0.25, 0.7 + w * 0.25] : [0.45 - w * 0.3, w * 0.9 * p];
    return [{ chest: 0.28 * p, head: -0.18 * p, arm, elbow: kind === 'twin' ? -0.35 : [kind === 'spear' ? -0.95 : -0.5, -1], weapon: kind === 'spear' ? 0.6 : 2.3, leg: [w * 0.75 * p - 0.1, -w * 0.75 * p - 0.1], knee: bend, foot: [-w * 0.25, w * 0.25] }, -w * 0.18 * p];
  }
  return [idlePose(kind, t), kind === 'sword' ? 0.15 : -0.3];
}
