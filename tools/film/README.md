# 重拍影片、動圖與主視覺

```sh
node tools/film.cjs                # 全部重拍，成品直接寫進 docs/ 與 public/og.png（四核心約 17 分鐘）
node tools/film.cjs wide           # 只拍橫式影片，連同封面
node tools/film.cjs tall loops     # 只拍直式影片與動圖
node tools/film.cjs art            # 只做主視覺與分享圖
DRAFT=1 node tools/film.cjs wide   # 低格率試片，放在 node_modules/.cache/film，不動 docs/
```

不用先建置，也不用另外開伺服器，工具會自己處理。

**需要**：Playwright 與 Chromium、ffmpeg（沒裝就 `pip install imageio-ffmpeg`，再用 `FFMPEG=` 指到它的執行檔）。

**主視覺的光線追蹤**要用 Blender 的 Python 套件：`pip install bpy`（Python 版本要對得上），再用 `HERO_PYTHON=` 指到那個 Python。沒裝也能跑，會沿用 `docs/art/` 裡上次算好的圖，只重疊光暈與片名。

| 環境變數 | 用途 |
|---|---|
| `JOBS` | 同時開幾個瀏覽器，預設等於 CPU 核心數，最多 6 |
| `SPP` | 光線追蹤的取樣數，預設 160；試構圖用 24 |
| `SCALE` | 光線追蹤的縮放，`0.5` 只算一半大小 |
| `ART` | 只做其中一張：`banner` 或 `og` |

## 檔案

| 檔案 | 內容 |
|---|---|
| `shots.cjs` | 分鏡：每個鏡頭的關卡、動作、運鏡，時間用小節與拍計算 |
| `loops.cjs` | README 的五段動圖 |
| `clock.cjs` | 接管頁面的時間、計時器、CSS 動畫與亂數，每次重拍結果都一樣 |
| `page.cjs` | 在頁面裡演出：載入關卡、構圖、執行動作 |
| `shoot.cjs` | 逐格截圖，送進 ffmpeg |
| `music.cjs` | 用遊戲的音訊引擎離線算配樂，再把錄到的音效疊回去 |
| `model.cjs`、`hero.py`、`art.cjs` | 匯出方塊與箭、打光、合成主視覺 |

## 改分鏡時留意

- 換曲子改 `shots.cjs` 的 `SONGS`，剪接點會跟著新的速度重算。音樂抽空的地方在 `MUSIC.volume`。
- 重拳要落在小節第一拍：打破一面在出手後約 0.23 秒才發生，所以最後一支箭提早這麼多放（`shots.cjs` 的 `EXIT`）。
- 核心戰由遊戲自己的自動模式照譜打。要剪哪幾小節寫在 `DUEL`，配樂會播同一份譜，兩邊一定對得上。
- 不放說明字卡，全片只有片名與網址。玩家退過對仗式的標語。
- 影片只拍遊戲裡真的有的畫面，另外疊的只有黑邊、暗角、特寫的景深與收黑。
- 特寫用 `lens`，它縮小視窗、提高像素倍率，所以放大後仍是原生解析度。

## GitHub 的限制（2026/12 實測）

- README 裡的動態 WebP 用相對路徑就能顯示。
- 倉庫裡的 mp4 沒有預覽，檔案再小也一樣，點了只會下載。想在網頁上直接播，要放到 GitHub Pages，而且不能放進 `public/`，那裡的檔案會被 service worker 全部預先下載。
