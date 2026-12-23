// 地標與打卡：哪裡有墟、現在離多遠、哪些鎮過了。不碰畫面與定位裝置，可以單獨測試。
// 要加地標就在這裡加一行；座標可以在網址後面加 ?here，到現場按「尋找附近的墟」讀出來。
export const LANDMARKS = [
  { id: 'redhouse', name: '西門紅樓', lat: 25.042018, lon: 121.506853, boss: 'qin' },
  { id: 'northgate', name: '臺北府城北門', lat: 25.04772, lon: 121.51121, boss: 'qin' },
];
export const RADIUS = 80; // 公尺；走進這個範圍就算到了
const SLACK = 50, WEAK = 150; // 定位誤差最多幫忙放寬多少；誤差超過多少就不採信

export function meters(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}
// here：{ lat, lon, accuracy }。回傳最近的地標、距離、是不是到了
export function locate(here, list = LANDMARKS) {
  const [best] = list.map(p => ({ place: p, dist: meters(here, p) })).sort((a, b) => a.dist - b.dist);
  const weak = !(here.accuracy <= WEAK);
  return { ...best, weak, at: !weak && best.dist <= RADIUS + Math.min(here.accuracy, SLACK) };
}
export const howFar = d => d < 1000 ? `${Math.round(d / 10) * 10} 公尺` : `${(d / 1000).toFixed(1)} 公里`;
export const cleanVisited = x => Array.isArray(x) ? LANDMARKS.map(p => p.id).filter(id => x.includes(id)) : [];
