import test from 'node:test';
import assert from 'node:assert/strict';
import { SpawnLogic, CFG } from '../src/logic/spawnLogic.js';

const DT = 1 / 60;
const start = (d = 6, top = 1.2) => {
  const log = []; const g = new SpawnLogic(s => log.push(s));
  assert.ok(g.placeBase({ x: 0, z: -d }).ok); assert.ok(g.placeTop(top).ok);
  return { g, log };
};
const until = (g, s, seen = true, max = 60) => {
  for (let t = 0; t < max; t += DT) { if (g.state === s) return true; g.update(DT, seen); }
  return false;
};

test('順序正確：先壓迫、後召喚分身', () => {
  const { g, log } = start(); assert.ok(until(g, 'faceoff')); assert.ok(g.summon()); assert.ok(until(g, 'ready'));
  assert.deepEqual(log, ['placeBase', 'placeTop', 'omen', 'emerge', 'lockon', 'leap', 'land', 'stalk', 'roar', 'faceoff', 'arrive', 'ready']);
});
test('對峙之前不能召喚', () => {
  const { g } = start();
  while (g.state !== 'faceoff') { assert.equal(g.summon(), false); g.update(DT, true); }
});
test('各種距離與高度：不穿過玩家、不入地、12 秒內可召喚', () => {
  for (const d of [5, 6, 9, 12]) for (const top of [0, 1.2, 5]) {
    const { g } = start(d, top);
    while (g.state !== 'faceoff') { g.update(DT, true); assert.ok(g.dist >= CFG.stopDist - 1e-9 && g.dist <= d + 1e-9); assert.ok(g.y >= -1e-9); }
    assert.equal(g.y, 0); assert.ok(g.elapsed < 12, `${d}m: ${g.elapsed}`);
    g.summon(); until(g, 'ready'); assert.ok(g.dist > g.avatar.dist);
  }
});
test('沒看著 Boss 時演出會等，回頭後繼續', () => {
  const { g } = start(); assert.equal(until(g, 'emerge', false, 20), false);
  assert.ok(g.waiting && g.waited > 19); assert.ok(until(g, 'faceoff'));
});
test('一直不召喚：反覆威嚇，不會卡住或判輸', () => {
  const { g } = start(); until(g, 'faceoff'); for (let t = 0; t < 30; t += DT) g.update(DT, true);
  assert.ok(g.feints >= 3); assert.ok(g.canSummon);
});
test('暫停時完全凍結', () => {
  const { g } = start(); until(g, 'leap'); g.setPaused(true); const b = JSON.stringify(g.boss);
  for (let i = 0; i < 300; i++) g.update(DT, true); assert.equal(JSON.stringify(g.boss), b);
  g.setPaused(false); assert.ok(until(g, 'faceoff'));
});
test('太近、太遠、太高會拒絕', () => {
  const g = new SpawnLogic();
  assert.equal(g.placeBase({ x: 0, z: -2 }).reason, 'near'); assert.equal(g.placeBase({ x: 0, z: -20 }).reason, 'far');
  g.placeBase({ x: 0, z: -6 }); assert.equal(g.placeTop(9).reason, 'high');
});
test('任何方向放置，Boss 都面向玩家', () => {
  for (let a = 0; a < 6.28; a += 0.5) {
    const g = new SpawnLogic(); g.placeBase({ x: Math.sin(a) * 6, z: Math.cos(a) * 6 }); const b = g.boss;
    assert.ok(Math.abs(Math.sin(b.yaw) + b.x / 6) < 1e-9 && Math.abs(Math.cos(b.yaw) + b.z / 6) < 1e-9);
  }
});
