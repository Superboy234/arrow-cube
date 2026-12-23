# 音檔製作交接

這個資料夾可以整個搬走，不依賴遊戲的其他檔案。它用 Python 算出成品音檔，不需要 DAW，也不需要外掛。

## 現況

- 〈臨界〉：190 BPM，2 分 07 秒，原曲版。玩家的評語是「非常好」，開頭的拍子修正後也確認過了。
- 重編包 Rearrange（第三包）：20 首完成，玩家試聽後核准，成品在 `deliver/rearrange/`。見下面「重編包」。
- 〈臨界〉還沒有 remix。**接進遊戲由主代理負責**，這裡只管編曲與交付素材。
- 之前用瀏覽器即時合成的 Boss 曲，玩家認為跟正規音遊有差距。之後的 Boss 曲都走這裡的離線製作。

## 在自己的電腦上重跑

需要 Python 3.11 以上（在 3.13 測過）和 ffmpeg（只有轉 MP3 用得到）。

```sh
cd studio
python -m venv .venv
source .venv/bin/activate        # Windows：.venv\Scripts\activate
pip install -r requirements.txt
python get_samples.py            # 第一次才要，約 410 MB（解壓後）
python critical.py               # 一分半左右，產生 out/critical.wav 與頻譜圖
python check_beat.py out/critical.wav
ffmpeg -i out/critical.wav -t 127 -b:a 256k out/critical.mp3
python critical.py --stems       # 另外輸出分軌與音符資料
```

Windows 主控台若出現中文編碼錯誤，先設 `PYTHONUTF8=1`。亂數種子固定，同樣的套件版本會得到同樣的結果。

## 檔案

| 檔案 | 內容 |
|---|---|
| `critical.py` | 〈臨界〉：鼓組、樂器、樂譜、混音、母帶，由上到下依序執行 |
| `dsp.py` | 共用工具：鋸齒波、濾波、壓縮、殘響、限幅、讀取樣 |
| `check_beat.py` | 檢查正拍有沒有比反拍響 |
| `get_samples.py` | 下載素材並核對雜湊 |
| `deliver/critical/` | 給遊戲用的成品：`back.mp3` 伴奏、`lead.mp3` 主奏、`score.json` 音符資料 |
| `samples/`、`out/` | 素材與輸出，不進 git |

## 重編包

有 remix 的 22 首，每首都用真實樂器取樣與離線混音重新編曲。旋律與和弦照遊戲內的原曲。

玩家聽完初版的意見與處理：Boss 曲都要長版（已改成 3 分鐘上下）；〈白夜〉前奏太慢（縮成四小節，一開始就全速）；感覺有點破音（重做限幅，整體降約 2 dB）；〈假面舞會〉〈狂奔〉從原曲就封存，`rearrange.py` 的 `ARCHIVED` 預設不產生這兩首。第二版只剩〈午後〉被嫌低音質：原因是刻意加的磁帶效果（悶、沙沙聲、走音），已拿掉。**別再用 `tape=True`。**

```sh
python rearrange.py              # 全部，單核約 30 分鐘；也可以只給 id：python rearrange.py noon boss
python check_rearrange.py noon   # 檢查旋律有沒有被蓋住、單聲道損失
```

| 檔案 | 內容 |
|---|---|
| `rearrange.py` | 每首一個函式：段落、配器、節奏、混音設定 |
| `kit.py` | 共用樂器、鼓組、效果、混音與母帶 |
| `songs.json` | 從遊戲 `src/audio.ts` 匯出的原曲樂譜 |

輸出在 `out/rearrange/`：`id.wav`、`id.mp3`（160 kbps）與 `id.json`。JSON 的 `sections` 是各段起點秒數，`end` 是最後一小節的結尾，後面約 2.5 秒是餘音；`lead` 是主旋律 `[秒, 第幾格, MIDI 音高, 長度]`。

- 循環播放：在 `end` 那一刻開始播下一輪，讓上一輪的餘音疊過去。
- Boss 長版的段落：第一個 `br` 之前給外層；`br` 到獨奏（名稱帶 `sl`）結束給最後一層；`brht`（半速段）之後給核心。段名會重複出現，要照 `sections` 的順序切。
- 20 首共約 56 MB，要點到才下載，不要放進預先快取。

## 曲子怎麼排

時間用 `at(小節, 格)`，一小節 16 格。旋律是 `(第幾格, MIDI 音高)` 的清單。

| 小節 | 時間 | 段落 |
|---|---|---|
| 0–8 | 0:00 | 鋼琴直接唱主題，底下有正拍 |
| 8–24 | 0:10 | 碎拍、鋼琴跑句、合成器短句 |
| 24–32 | 0:30 | 堆疊，最後一拍抽空 |
| 32–48 | 0:40 | 主題完整唱一次（`drop(32, 0, False)`） |
| 48–64 | 1:01 | 鼓抽掉，弦樂與鋼琴 |
| 64–72 | 1:21 | 齊奏重音，再加速到斷掉 |
| 72–88 | 1:31 | 升小三度，全部樂器（`drop(72, 3, True)`） |
| 88–98 | 1:51 | 雙倍大鼓、收尾 |

寫新曲：複製 `critical.py`，改 `BPM`、`BARS`、和弦表 `CH`、旋律 `TH`／`RF`／`DM` 與段落。換調時 `SCALE` 也要改。

## 混音與母帶

- 每軌先調到固定的平均音量（`G`，單位 dB），再合成。要讓某個樂器大聲一點，改這張表最直接。
- 大鼓響的時候，低音、和弦、弦樂會讓開（`duck`）。
- 130 Hz 以下是單聲道。鋼琴、弦樂、銅管刻意收窄，否則手機單聲道播放會互相抵銷。
- 整體目標 −9 LUFS，用真峰值限幅，轉成 MP3 後要低於 0 dBFS。
- 跑完會印出各段響度、左右寬度、頻段分布、單聲道損失，以及旋律比鄰近音突出多少。**數字只能抓錯，好不好聽以玩家的耳朵為準。**

參考數值（專業電子曲約 −8～−10 LUFS、安靜段比高潮低 6～9 dB）來自 [Myloops 的母帶文章](https://www.myloops.net/mastering-an-uplifting-trance-track)。鋸齒波的失諧比例與混合公式來自 [Adam Szabo 的 Super Saw 論文](https://www.adamszabo.com/internet/adam_szabo_how_to_emulate_the_super_saw.pdf)。

## 地雷

- **開頭一定要有東西數正拍。** 主題是切分節奏。原本前四小節沒有鼓，後四小節的踩鈸又都敲反拍，音全在格子上，玩家還是聽成沒對到拍。
- **限幅器放開太快等於失真。** 初版 45 毫秒就放開，增益跟著低音波形抖，玩家聽得出破音。現在提早 6 毫秒收、0.22 秒才放開，各軌的飽和也調輕。鼓與主奏也先各自收尖峰，否則每次敲鼓整首歌都會被壓下去。報告裡的「超標」是最後限幅前超出的 dB，約 7 以下為目標。
- **長曲很吃記憶體。** 三分鐘的 Boss 曲一首約 5 GB，一次最多跑兩首。
- **連續拉弦起音要 0.15 秒以上。** 快歌的旋律會聽起來慢半拍，`kit.py` 的 `vln` 從已拉開處切入。
- **取樣的起音有快有慢。** 斷奏弦樂和銅管要 30～60 毫秒才響，`lag`／`early` 會提早下。加新的取樣樂器也要這樣做。
- **不要只看取樣點的峰值。** 第一版轉 MP3 後真峰值到 +1.9 dBFS，會破音，所以 `limit` 先做四倍超取樣。
- **安靜段還可以再退。** 目前中段比高潮低約 4 dB，參考值是 6～9 dB，調 `critical.py` 裡的 `au`。

## 交付給遊戲的素材

- `back.mp3` 加 `lead.mp3` 同時播放、音量都是 1，就等於完整成品。漏拍時只調低 `lead`。開場、中段的鋼琴旋律與第二次堆疊都在伴奏裡，主奏軌那幾段幾乎沒有聲音。
- MP3 檔頭有編碼延遲，各瀏覽器處理不同，播放前要用實際起音對齊。第 0 小節第 0 格有大鼓，可以當基準。
- `score.json`：`lead` 是 `[第幾格, MIDI 音高, 長度]`，格數從全曲開頭算；`hits` 是每一格的鼓點與力道；`bars` 是每小節的和弦 `c` 與低音 `b`；`sections` 是段落的起訖小節（不含結尾那一小節）。
- 第二次堆疊（64–72 小節）沒有旋律，請用 `hits` 的齊奏重音排音符。

## 授權

素材是 Versilian Studios Chamber Orchestra 2: Community Edition（VSCO 2 CE），CC0 1.0，經 npm 套件 `@minicut/music-samples-1`、`@minicut/music-samples-2` 取得。鼓與合成器由程式產生。旋律與和聲是原創。

重編包另外用了 tonejs-instruments（Nicholaus P. Brosowsky，樣本標示 CC BY 3.0，經 npm 套件 `tonejs-instrument-*-mp3` 取得，經過裁切、濾波、變調與混音）。公開發布時要標示作者。它列出的原始來源：

| 樂器 | 原始來源 | 來源的授權 |
|---|---|---|
| 長笛、豎琴、低音提琴、小號 | VSCO 2 CE | CC0 |
| 電吉他、電貝斯、薩克斯風 | Karoryfer | 官網寫免費音源庫都是 CC0 |
| 木吉他 | 愛荷華大學樂器取樣 | 官網寫可用於任何專案，沒有限制 |
| 尼龍吉他 | Freesound 使用者 quartertone 的 ClassicalGuitar-multisampled | CC BY 4.0（抽查兩個音），**要標示作者** |

同一套的單簧管沒有寫來源，所以沒有用。
