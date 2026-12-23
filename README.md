# 鎮墟：萬古甦醒

> 古蹟已醒，由我鎮之。

用手機鏡頭在雕像前召喚 Boss，派出分身應戰的 AR 網頁遊戲原型。目前的 Boss 是「始皇・地宮之主」。

## 怎麼玩

- **Android**：用 Chrome 開啟，按「用相機開始」，允許相機與 AR。Boss 會固定在現實的地面上。需要支援 Google Play 服務（AR 適用）的手機。
  支援深度功能的手機，角色會被真實的柱子、牆、路人擋住，亮度也會跟著現場調整。
- **iPhone**：按「用相機開始」，允許相機與動作感測器。iPhone 瀏覽器不支援完整 AR，Boss 只跟著手機的方向。
- 共通：用 HTTPS 網址開啟。
- 附近沒有雕像：按「不找雕像，直接在地上開戰」，始皇會從面前 8 公尺的地上出現。站在離雕像 8 到 10 公尺的平坦處，對準台座底部與頂部各點一次。
- **電腦**：按「電腦模擬」。
- 請站在原地玩，不要邊看手機邊走。

| 動作 | 手機 | 電腦 |
|---|---|---|
| 分身移動 | 左下搖桿 | WASD |
| 攻擊／翻滾 | 右下按鈕 | J／K |
| 治癒、附靈、束縛 | 技能按鈕 | 1、2、3 |
| 本體閃避（分身倒下時） | 拿著手機往左或往右側身 | A／D |
| 護盾／重新召喚 | 按鈕 | J／R |

網址後面加 `?all` 可以試穿全部裝備，不影響存檔。

## 在電腦上執行

需要 Python（開網頁）；跑測試另外需要 Node.js。不用安裝任何套件。

```
npm start
npm test
```

開啟 http://localhost:8123 。沒有網路時無法載入 Three.js 與標題字型。

## 資料夾

| 位置 | 內容 |
|---|---|
| `index.html` | 遊戲頁面 |
| `css/` | 樣式 |
| `src/main.js` | 主程式：流程、相機、陀螺儀、聲音 |
| `src/logic/` | 規則與數值，不碰畫面：Boss 進場、戰鬥、裝備、掉落強化、側身偵測 |
| `src/view/` | 畫面與操作：AR、戰鬥、整備、開始畫面 |
| `src/model/` | 3D 模型：分身、始皇、共用建模工具 |
| `tests/` | 自動測試 |
| `tools/boss.html` | 單獨檢視 Boss 模型 |

調整數字：戰鬥與魔力在 `src/logic/battleLogic.js`，裝備在 `src/logic/gear.js`，掉落與強化在 `src/logic/inventory.js`，側身靈敏度在 `src/logic/motion.js`。

## 使用的外部資源

- [Three.js](https://threejs.org/) 0.170（MIT），從 jsDelivr 載入
- [Noto Serif TC](https://fonts.google.com/noto/specimen/Noto+Serif+TC)（SIL OFL 1.1），從 Google Fonts 載入

模型、動作與音效都由程式產生。
