import test from 'node:test';
import assert from 'node:assert/strict';
import { LANDMARKS, RADIUS, meters, locate, howFar, cleanVisited } from '../src/logic/places.js';

const [red, north] = LANDMARKS, near = (p, m, accuracy = 10) => ({ lat: p.lat + m / 111195, lon: p.lon, accuracy });
test('距離算得對：紅樓到北門大約 770 公尺', () => { const d = meters(red, north); assert.ok(d > 720 && d < 820, `${d}`); assert.ok(Math.abs(meters(red, near(red, 100)) - 100) < 1); });
test('走進範圍才算到，定位誤差只放寬一點', () => {
  assert.ok(locate(near(red, 30)).at); assert.equal(locate(near(red, 30)).place.id, 'redhouse'); assert.ok(locate(near(north, 20)).at && locate(near(north, 20)).place.id === 'northgate');
  assert.equal(locate(near(red, -(RADIUS + 30), 5)).at, false); assert.ok(locate(near(red, -(RADIUS + 30), 40)).at); assert.equal(locate(near(red, -(RADIUS + 60), 120)).at, false);
});
test('定位太不準或沒有精度時不採信', () => { for (const accuracy of [500, undefined, NaN]) { const r = locate(near(red, 0, accuracy)); if (accuracy !== undefined) assert.ok(r.weak && !r.at); else assert.equal(locate({ lat: red.lat, lon: red.lon }).at, false); } });
test('距離的寫法、紀錄壞掉時清乾淨', () => {
  assert.equal(howFar(124), '120 公尺'); assert.equal(howFar(2345), '2.3 公里');
  for (const x of [null, 5, 'redhouse', {}]) assert.deepEqual(cleanVisited(x), []); assert.deepEqual(cleanVisited(['northgate', 'x', 'northgate']), ['northgate']);
});
