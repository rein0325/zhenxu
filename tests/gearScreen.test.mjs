import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ITEMS, SLOTS } from '../src/logic/gear.js';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'), html = read('index.html');
test('標題字型的子集包含所有裝備與部位名稱，新增裝備時才不會有字變成別的字型', () => {
  const font = decodeURIComponent(html.match(/text=([^&]+)&amp;/)[1]), need = [...Object.values(SLOTS), ...Object.values(ITEMS).flatMap(l => Object.values(l).map(i => i.name)), '整備分身完成製作獲得新圖紙鎮墟萬古甦醒'].join('');
  assert.deepEqual([...new Set(need)].filter(c => !font.includes(c)), []);
});
test('整備畫面用到的元件在網頁裡都有', () => {
  const ids = new Set([...read('src/view/gearView.js').matchAll(/\$\('(\w+)'\)/g)].map(m => m[1])); for (const id of ids) assert.ok(html.includes(`id="${id}"`), id);
});
