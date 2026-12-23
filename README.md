# 箭頭方塊

轉動半透明的立方體，把六個面上的箭全部放走。手機瀏覽器直接玩，沒有廣告，可離線。

**[開始玩](https://superboy234.github.io/arrow-cube/)**

<p><img src="docs/home.png" width="24%" alt="首頁"> <img src="docs/cube.png" width="24%" alt="立方關卡"> <img src="docs/fold.png" width="24%" alt="翻稜關卡"> <img src="docs/flat.png" width="24%" alt="圖形關卡"></p>

## 玩法

箭會朝箭頭方向整條滑出去，前面有東西就會撞上，扣一顆愛心。清空盤面就過關。

| 盤面 | 規則 |
|---|---|
| 立方 | 箭身會繞過稜線，衝到所在面的邊緣就起飛 |
| 翻稜 | 箭會翻過一條稜，衝完下一面才起飛 |
| 平面 | 一路飛出邊界 |
| 圖形 | 愛心、貓、月亮等 12 種輪廓，箭可以飛越空洞 |

旅程以正方體為主，從第二章起每章穿插一關平面或圖形。立方體表面半透明，隱約看得到背面的箭。

- 按住箭可以預覽路線，按久一點再放開不會出手。
- 拖曳轉動立方體，雙指縮放。鍵盤：`H` 提示、`R` 重來、`0` 回正、方向鍵轉動。
- 褪色的箭上了鎖，要先放走指定數量的箭。
- 同一支箭撞再多次也只罰一次；愛心用完可以補滿接著解，但只剩一顆星。

## 做法

- **一定有解，也不會玩死。** 關卡從最後離開的箭開始倒著放，每支新箭放下時前方必須淨空。移走一支箭只會讓其他箭更自由，所以任何順序都走得完。見 `src/core/gen.ts`。
- **平面與立方體共用一套拓撲。** 每格存「往某方向走會到哪格、面向哪」，生成器、求解器與動畫都不必分辨盤面種類。見 `src/core/topo.ts`。
- **箭的動畫** 是在一條弧長參數化的軌道上移動視窗；所有箭合在一個緩衝區，靜止時停止繪製。
- **音樂沒有音檔**，全部用 Web Audio 即時合成。清得越多編曲越滿，箭飛出去的音高取自當下的和弦音，連發時會往上爬。
- **震動。** Android 用 Vibration API。iOS Safari 沒有這個 API，改用 `<input type="checkbox" switch>` 的系統觸感，只能有單次輕觸，而且必須是手指真的點到，所以畫布包在它的 `<label>` 裡。

## 開發

```sh
npm install
npm run dev
npm test          # 拓撲、可解性、軌道連續性
npm run build     # 輸出 dist/，含離線用的 service worker
```

改了介面文字後要重跑 `python3 tools/font.py`（需要 `fonttools`、`brotli`），重新產生字型子集。
`tools/play.cjs` 與 `tools/e2e.cjs` 用 Playwright 以觸控事件實際通關與檢查互動流程。

推到 `main` 會自動測試並部署到 GitHub Pages。

## 授權

程式碼採 MIT。字型為 [Huninn 粉圓體](https://github.com/justfont/Huninn) 的子集，採 SIL OFL 1.1，見 `src/huninn.LICENSE.txt`。
