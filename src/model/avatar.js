// 分身：玩家派出的守護者。銀藍髮、赤色長圍巾是固定的識別，其餘外觀由裝備組成。
// 模型在 models/avatar.glb（tools/blender/avatar.py 產生）：本體是一塊，每件裝備各是一塊，共用同一副骨架。
// 關節依角色 SOP：成對固定 [右, 左]，面向 +Z，靜止旋轉為 0。尺寸以身高為 1 計算，最後整體放大成 height 公尺。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PI } from './toonKit.js';
import { cleanLoadout } from '../logic/gear.js';
import { BCFG, stepMoved } from '../logic/battleLogic.js';
import { skirtSwing, legDrop, tipTilt } from '../logic/avatarCloth.js';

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
const REACH = { sword: 0.53, qin: 0.67, twin: 0.42, spear: 0.895 }; // 手到刃尖的長度
const TAIL = { hat: [-0.040, -0.012, 0.35], helm: [-0.014, -0.004, 1] }; // 戴帽子時馬尾綁低一點、靠後一點，才不會從帽頂穿出來：[高低, 前後, 被風吹起的程度]

export function makeAvatar(scene, height = 1.7) {
  const root = new THREE.Group(), rig = new THREE.Group(); rig.scale.setScalar(height); root.add(rig);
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

  let loadout = null, tailLift = 1;
  function show() { // 本體一直都在，裝備看目前穿哪件；雙刀的左手要握拳
    for (const [name, meshes] of Object.entries(blocks)) {
      const cut = name.indexOf('_'), on = cut > 0 ? loadout[name.slice(0, cut)] === name.slice(cut + 1) : name === 'base' || name === (loadout.weapon === 'twin' ? 'fist' : 'palm');
      for (const m of meshes) m.visible = on; ghosts[name].visible = on && hiddenBehind;
    }
  }
  function equip(next) {
    loadout = cleanLoadout(next); const [y, z, lift] = TAIL[loadout.head] ?? [0, 0, 1]; tailLift = lift; B.tail0.position.set(pos.tail0[0] - pos.head[0], pos.tail0[1] - pos.head[1] + y, pos.tail0[2] - pos.head[2] + z); show();
  }
  equip();

  const shadow = new THREE.Mesh(new THREE.CircleGeometry(height * 0.2, 32), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.45, depthWrite: false }));
  shadow.rotation.x = -PI / 2; scene.add(shadow, root); root.visible = shadow.visible = false;
  const all = [mat, ink];
  return {
    // 某一件裝備的所有網格（要先穿上），整備畫面用來單獨顯示
    pieces: key => blocks[key.replace(':', '_')] ?? [],
    root, j, shadow, equip, paint, ready, bones: B, blocks, get loadout() { return loadout; },
    get triangles() { let n = 0; for (const [m] of Object.values(blocks)) if (m.visible) n += m.geometry.index.count / 3; return n; },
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
      }
      B.charm.rotation.x = B.hemF1.rotation.x; B.charm.rotation.z = B.hemF1.rotation.z;
      const lean = j.chest.rotation.x + j.body.rotation.x;
      for (let i = 0; i < 3; i++) {
        ease(B['tail' + i], [0.02, 0.05, 0.05][i] + tailLift * (wind * [0.55, 0.15, -0.1][i] + (i ? 0 : 0.4 * Math.max(0, -lean))) + Math.sin(t * 2.2 - i * 0.9) * 0.04 + Math.sin(t * 9 - i) * 0.05 * wind, Math.sin(t * 1.6 - i * 0.8) * 0.05);
        for (const [n, s] of [['A', -1], ['B', 1]]) ease(B[`scarf${n}${i}`], wind * [0.5, 0.12, -0.1][i] + (i ? 0 : 0.5 * Math.max(0, -lean)) + Math.sin(t * 2 - i * 1.1 + s) * 0.05 + Math.sin(t * 11 - i * 1.3 + s) * 0.08 * wind, s * (i ? 0 : 0.03) + Math.sin(t * 1.7 - i + s * 2) * 0.04);
      }
      U.uGlow.value.setScalar(0.92 + Math.sin(t * 3) * 0.08);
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
      const p = idlePose(kind, t), { lean, lift, low } = slipSway(a), w = Math.min(1, Math.abs(lean)); return [{ ...p, weapon: kind === 'spear' ? p.weapon - 0.2 * low : p.weapon, chest: p.chest + 0.14 * w + 0.14 * low, knee: p.knee.map((k, i) => k * (1 - low) + 1.25 * low + 1.3 * lift[i]), leg: p.leg.map((l, i) => l * (1 - low) - 0.68 * low - 0.75 * lift[i]), foot: p.foot.map((f, i) => f * (1 - low) - 0.57 * low - 0.2 * lift[i]) }, (kind === 'sword' ? 0.15 : -0.3) * (1 - w) + 0.5 * lean];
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
