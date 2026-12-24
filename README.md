<div align="center">

<a href="https://superboy234.github.io/arrow-cube/">
  <img src="docs/banner.jpg" width="100%" alt="箭頭方塊：片名由一支支箭排成，旁邊是懸在日蝕前的半透明方塊，幾支箭正往外飛">
</a>

<h1>箭頭方塊</h1>

轉動半透明的方塊，把六個面上的箭全部放走。<br>
<sub>A browser puzzle game: tap the arrows to slide them off a translucent cube.</sub>

[![部署狀態](https://img.shields.io/github/actions/workflow/status/Superboy234/arrow-cube/pages.yml?branch=main&label=部署)](https://github.com/Superboy234/arrow-cube/actions/workflows/pages.yml)
[![版本](https://img.shields.io/github/package-json/v/Superboy234/arrow-cube?label=版本)](src/changelog.ts)
[![授權](https://img.shields.io/github/license/Superboy234/arrow-cube?label=授權)](LICENSE)
[![three.js](https://img.shields.io/github/package-json/dependency-version/Superboy234/arrow-cube/three?label=three.js)](https://threejs.org/)
[![TypeScript](https://img.shields.io/github/package-json/dependency-version/Superboy234/arrow-cube/dev/typescript?label=TypeScript)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/github/package-json/dependency-version/Superboy234/arrow-cube/dev/vite?label=Vite)](https://vite.dev/)

**[▶ 立即遊玩](https://superboy234.github.io/arrow-cube/)** · **[下載離線版](https://superboy234.github.io/arrow-cube/arrow-cube-offline.zip)**

[畫面](#畫面) · [怎麼玩](#怎麼玩) · [玩法](#玩法) · [Boss 戰](#boss-戰) · [操作](#操作) · [外觀與聲音](#外觀與聲音) · [支援與無障礙](#支援與無障礙) · [下載](#下載) · [開發](#開發) · [授權](#授權)

</div>

手機和電腦的瀏覽器都能玩，不用註冊，沒有廣告。開過一次之後，離線也能玩。

## 畫面

<table>
  <tr>
    <td width="33%"><img src="docs/loop-play.webp" width="100%" alt="按住箭先看路線，放手後它滑出方塊"></td>
    <td width="33%"><img src="docs/loop-fold.webp" width="100%" alt="箭翻過方塊的稜線，從另一面飛走"></td>
    <td width="33%"><img src="docs/loop-combo.webp" width="100%" alt="一支接一支放走，連擊數往上跳，方塊的邊框越來越亮"></td>
  </tr>
  <tr>
    <td align="center">放箭</td>
    <td align="center">翻稜</td>
    <td align="center">連擊</td>
  </tr>
</table>

<div align="center">

<a href="https://superboy234.github.io/arrow-cube/film/trailer.mp4"><img src="docs/trailer-poster.jpg" width="100%" alt="播放預告片：核心戰打到一半，光圈從四周收向核心"></a>

**[▶ 預告片](https://superboy234.github.io/arrow-cube/film/trailer.mp4)** · [直式版](https://superboy234.github.io/arrow-cube/film/trailer-vertical.mp4) · [English](https://superboy234.github.io/arrow-cube/film/trailer-en.mp4)（35 秒，有聲音）

<sub>預告片和動圖都是遊戲實際畫面，預告片另外加了黑邊與景深，配樂是遊戲裡的曲子。橫幅是拿其中一關重新打光算的。</sub>

</div>

## 怎麼玩

點一下箭，它會朝箭頭的方向整條滑出去。全部放走就過關。

- **撞到**：前面有東西就會撞上，扣一顆愛心。同一支箭撞再多次也只罰一次。
- **不會玩死**：用什麼順序放都解得完，差別只在會不會撞到。
- **連擊**：3 秒內接著放走就會累加，連越多，方塊的邊框越亮。撞到就歸零。
- **星星**：看剩幾顆愛心，最多三顆。用過提示最多兩顆，愛心用完補滿再解只有一顆。

## 玩法

### 模式

| 模式 | 內容 |
|---|---|
| 旅程 | 十關一章，一關一關往下走 |
| 每日一題 | 每天一題，記錄連續天數 |
| 限時衝刺 | 從 60 秒開始。放走箭、清空方塊會加時間，撞到扣 4 秒 |
| 自選 | 自己挑玩法、盤面和難度。難度有輕鬆、普通、困難、極限、煉獄。「Boss 音遊」跳過外殼，直接打核心，也能換成四軌下落或舊版箭頭 |
| 音遊 | 從配樂選單進去。遊戲裡的每首歌都能打，有四軌和箭頭兩種玩法、八個難度，四軌的高難度對照 osu!mania 三段以上，按鍵、流速、延遲都能調 |

旅程第一章全是經典玩法。第二章起，大約四關會有一關換成下表的特殊玩法，每二十關遇上一場 Boss，另外那些整十的關卡是特別挑過的難題。鑰匙、連動、彎道第一次出現固定在第 11、17、24 關的普通方塊上。玩法由關卡編號決定，重玩同一關不會變。

### 特殊玩法

一次只開一種，每種只多一條規則。

| 玩法 | 規則 |
|---|---|
| 經典 | 點一下，讓它飛走 |
| 鑰匙 | 先放走帶鑰匙的箭，才能打開鎖住的 |
| 連動 | 身上有兩圈細環的箭成對，兩支要同時飛走；滑過或按住就看得到另一支 |
| 彎道 | 箭經過彎道會轉 90 度 |
| 齊發 | 連放四支同色，換一次同色齊發 |
| 掉頭 | 有三次機會讓箭從尾巴飛走 |
| Boss 戰 | 方塊裡還有方塊，一層一層打到核心 |

### 盤面

Boss 戰固定用立方，其他玩法都能換盤面。

| 盤面 | 箭怎麼飛 |
|---|---|
| 立方 | 衝到所在面的邊緣就起飛 |
| 翻稜 | 稜上有路標的地方，箭會翻到下一面再飛走 |
| 平面 | 一路飛出邊界 |
| 圖形 | 愛心、貓、月亮等 12 種輪廓，可以飛越空洞 |

### Boss 戰

<table>
  <tr>
    <td width="50%"><img src="docs/loop-counter.webp" width="100%" alt="Boss 用紅圈鎖定一支箭，搶先放走它就能反擊"></td>
    <td width="50%"><img src="docs/loop-core.webp" width="100%" alt="核心戰：音符從核心射出來，飛進四周的位子時跟著曲子打回去"></td>
  </tr>
  <tr>
    <td align="center">反擊</td>
    <td align="center">核心戰</td>
  </tr>
</table>

1. 清空一面就打破那面外牆。內層的箭會撞上還沒打破的外牆，所以先拆哪一面有差。
2. 外圈集滿氣，Boss 就出招。**鎖定**：期限內放走被圈住的箭就能反擊，前面有擋路的要先搬開；來不及扣一顆心。**護盾**：張開時先停手，硬放會被彈回來扣心。它還會放彎道、打開稜線、把箭補回來。
3. 最後一層不會一面一面開，而是隨著箭變少，整顆越裂越多。
4. 箭全部清空後打核心戰，大約一分鐘：音符從核心射出來，飛進四周的位子時跟著曲子點、滑、按住，箭往哪飛就往哪滑。左右拇指各管一邊，用滑鼠不分左右。打到一半核心會變形。漏太多會被震開，外殼長回一部分，打過的段落不用重來。

難度越高、打得越深、破的面越多，出招越勤。自選的極限和煉獄有三層，其他難度兩層；這兩級的核心打爆一次還不算完。

## 操作

| 動作 | 觸控 | 滑鼠 | 鍵盤（預設） |
|---|---|---|---|
| 放走箭 | 點一下 | 點一下 | `A` `D` 選箭，空白鍵放走 |
| 先看路線 | 按住箭 | 按住箭 | 選到箭就會顯示 |
| 轉動方塊 | 拖曳 | 拖曳 | 方向鍵 |
| 縮放 | 雙指 | 滾輪 | `=` `-` |
| 核心戰的滑 | 往箭頭方向滑 | 按住往箭頭方向甩 | 空白鍵，不分方向 |

按住箭久一點再放開，只看路線，不會出手。

<details>
<summary>其他快捷鍵</summary>

| 按鍵 | 動作 |
|---|---|
| `H` | 提示 |
| `R` | 重來 |
| `0` | 回正 |
| `M` | 音樂開關 |
| `Q` | 齊發（齊發玩法） |
| `E` | 掉頭（掉頭玩法） |
| `Esc` | 關閉面板，遊玩中則回首頁 |

除了 `Esc`，所有快捷鍵都能在設定裡改。

</details>

## 外觀與聲音

- **配色**：深港、清晨、柿子、墨、夜市，也可以隨章節自動換。
- **箭的樣式**：圓潤、糖果、摺紙、金屬、琉璃。後三種用星星解鎖。
- **背景**：會隨進度變化的場景，另有線框幾何、網點、光暈與素面。
- **生涯紀錄**：箭數、通關、最長連擊、最快打贏 Boss 等 12 項，以及 52 個成就，其中 14 個是隱藏的。

### 配樂

輪播共 13 首原創曲，每首都有 remix，其中兩首是電音。Boss 戰另有八首戰鬥曲：破殼、白夜、過載、鬼燈、深淵、迴路、彗星、臨界，前七首各有原版與 remix，隨戰況分三個階段推進。

另有第三個音樂包 Rearrange：二十首用真實樂器取樣重新編曲，Boss 曲是三分鐘左右的長版。輪到才下載，還沒載好或離線時先播原版。取樣來源與授權列在 `src/samples/LICENSE.txt`，遊戲裡的更新紀錄最下面也看得到。

配樂選單可以試聽、換音樂包、挑選要輪播的歌。盤面清得越多，編曲越滿；箭飛出去的音高會跟著當下的和弦。

## 支援與無障礙

- **瀏覽器**：需要 WebGL。沒有開啟時會顯示說明。
- **離線**：第一次載入後，所有檔案都存進快取。可以加到主畫面，像 App 一樣開啟。
- **進度**：存在瀏覽器的 `localStorage`，沒有帳號，也不會跨裝置同步。清除網站資料就會一起刪掉。
- **語言**：中文與英文，預設跟著瀏覽器。
- **操作**：轉動靈敏度、按住預覽的時間、點兩下才放箭、重來前先確認。
- **看得清楚**：背面的箭可以調淡或調清楚，曲名、連擊、計時各自能開關。
- **Boss 出招節奏**：慢、標準、快。
- **換歌**：每關、每三關、隨機或不換。
- **備份與還原**：進度是一串文字，貼到另一台裝置就能接著玩。
- **減少動態**：預設跟著系統設定，也能自己開關。開啟後核心戰的譜比較簡單，判定也比較寬。
- **不扣愛心**：撞到不扣心，Boss 也不會出招，但每關最多一顆星。
- **鍵盤與螢幕閱讀器**：可以只用鍵盤操作。愛心數、提示訊息與成就會寫進即時朗讀區。
- **震動**：Android 支援完整震動。iPhone 的瀏覽器只開放點中箭時的單次輕觸感。

已知限制：還沒在實體手機上量過幀率、耗電與震動手感；主要配色沒有針對色弱調整，不過只有齊發玩法需要分辨顏色。

## 下載

線上版加到主畫面就能離線玩。想要檔案的話，到 [Releases](https://github.com/Superboy234/arrow-cube/releases/latest) 下載：

| 檔案 | 裝置 | 怎麼用 |
|---|---|---|
| `…-offline.html` | Windows、macOS、Linux、Android | 用瀏覽器打開 |
| `…-ios-unsigned.ipa` | iPhone、iPad（iOS 16.4 以上） | 沒有簽章，用 AltStore 或 Sideloadly 以自己的 Apple 帳號安裝 |

**iPhone 建議直接加到主畫面**：用 Safari 打開線上版，按分享，選「加入主畫面」。瀏覽器分頁連續七天沒開，系統會清掉進度，主畫面版不會。主畫面版從零開始，要接著玩就到設定的「備份與還原」把進度帶過去。免費 Apple 帳號簽的 App 七天到期，要重新簽。

下載版不會自動更新，進度也跟線上版分開存。

## 開發

### 快速開始

需要 Node.js 22.18 以上，因為測試會直接執行 TypeScript 檔。

```sh
git clone https://github.com/Superboy234/arrow-cube.git
cd arrow-cube
npm ci
npm run dev
```

| 指令 | 用途 |
|---|---|
| `npm run dev` | 開發伺服器 |
| `npm test` | 關卡產生器、求解器與版本號的測試 |
| `npm run check` | 只做型別檢查 |
| `npm run build` | 型別檢查，輸出到 `dist/`，再產生 service worker |
| `npm run build:offline` | 輸出單一 HTML 的離線版 |
| `npm run preview` | 預覽 `dist/` |

### 架構

沒有 UI 框架，也沒有後端。關卡由編號或種子算出來，同一關每次都一樣。

```mermaid
flowchart LR
  levels["core/levels.ts<br>編號、難度、玩法"] -->|規格| gen["core/gen.ts<br>產生器與求解器"]
  topo["core/topo.ts<br>盤面拓撲"] --> gen
  nest["core/nest.ts<br>Boss 的多層方塊"] --> gen
  gen -->|關卡| main["main.ts<br>流程、介面、輸入"]
  main --> scene["render/scene.ts<br>方塊、箭、特效"]
  main --> bg["render/backdrop.ts、geo.ts<br>背景"]
  main --> audio["audio.ts、music.ts<br>配樂與音效"]
  main <--> store["store.ts<br>localStorage"]
```

產生器從最後離開的箭倒著放，每放一支，前方都必須淨空。之後移走任何一支，只會讓其他箭更自由，所以盤面一定有解，也不會走到死局。

### 專案結構

```text
src/
  core/        關卡：拓撲、產生器、Boss 巢狀方塊、圖形輪廓、亂數
  render/      three.js 場景、箭的軌道、背景
  samples/     樂器取樣與授權說明
  main.ts      流程、介面、輸入、結算
  audio.ts     配樂引擎與音效
  music.ts     配樂選單與輪播
  i18n.ts      中英文字
  changelog.ts 版本號與更新紀錄
test/          單元測試
ios/           iOS 外殼 App 與編譯腳本
tools/         瀏覽器測試、截圖、字型與取樣工具
docs/          README 用的圖與影片
```

更多運作原理、設計決定和注意事項寫在 [HANDOFF.md](HANDOFF.md)。裡面有彩蛋清單，會爆雷。

### 瀏覽器測試

下面的腳本需要 Playwright。它沒有列在 `package.json`，要自己準備。

先建置並開啟預覽：

```sh
npm run build
npm run preview -- --port 5200 --strictPort --host 127.0.0.1
```

再開另一個終端機：

```sh
export URL='http://127.0.0.1:5200/?debug'
node tools/e2e.cjs       # 互動流程、續玩、離線
node tools/e2e-boss.cjs  # 連擊與 Boss 戰
node tools/e2e-settings.cjs  # 設定頁的每個選項
node tools/e2e-safe.cjs      # 存檔、返回鍵、鍵盤與朗讀
node tools/play.cjs      # 用觸控事件玩幾關，檢查瞄準與結算
```

<details>
<summary>其他工具</summary>

| 指令 | 用途 | 另外需要 |
|---|---|---|
| `node tools/audio.cjs` | 量配樂與音效的響度、破音和殘音 | Playwright，以及開在 5311 埠的開發伺服器 |
| `node tools/balance.ts` | 齊發玩法的平衡 | 無 |
| `node tools/stats.ts` | 列出各關的大小、箭數與填滿度 | 無 |
| `python3 tools/font.py` | 重新產生字型，只收錄用到的字。改過介面文字就要跑 | Python 套件 fontTools 與 brotli |
| `node tools/film.cjs` | 重拍影片、動圖與主視覺，[用法](tools/film/README.md) | Playwright 與 ffmpeg |
| `node tools/icons.cjs` | 從 `public/icon.svg` 產生各尺寸圖示 | Playwright |
| `node tools/samples.cjs <素材資料夾>` | 重新產生樂器取樣 | ffmpeg 與素材 |

</details>

### 部署與發行

推到 `main` 之後，[GitHub Actions](.github/workflows/pages.yml) 會跑測試、建置，再部署到 GitHub Pages。測試或建置失敗就不會上線。

推 `v` 開頭的標籤會[發行離線版](.github/workflows/release.yml)：產生 HTML，在 macOS 上編譯 iOS App，並在模擬器開兩次確認能玩、進度還在，通過才發行。

版本號寫在 `src/changelog.ts` 和 `package.json`，兩邊不一致時 `npm test` 會失敗。已經開著的頁面會在回到首頁時換上新版。

## 授權

程式碼採 [MIT](LICENSE) 授權。

| 素材 | 來源 | 授權 |
|---|---|---|
| 鋼琴、弦樂取樣 | VSCO 2 Community Edition | CC0 1.0 |
| 尼龍弦吉他取樣 | tonejs-instruments，Nicholaus P. Brosowsky（經裁切、濾波、調整音量與轉檔） | CC BY 3.0 |
| 卡林巴、電鋼琴、鐵琴、貝斯取樣 | 本專案的 `tools/samples.cjs` 產生 | MIT |
| 字型 jf open 粉圓（Huninn） | justfont，只收錄用到的字 | SIL OFL 1.1 |

完整說明見[取樣授權](src/samples/LICENSE.txt)與[字型授權](src/huninn.LICENSE.txt)。
