# 音檔製作交接

這個資料夾可以整個搬走，不依賴遊戲的其他檔案。它用 Python 算出成品音檔，不需要 DAW，也不需要外掛。

## 現況

- 〈臨界〉：190 BPM，2 分 07 秒，原曲版。玩家試聽第二版的評語是「非常好」，只有開頭聽起來沒對到拍；目前的程式已修正開頭，還在等他確認。
- 還沒有 remix，也**還沒接進遊戲**。
- 之前用瀏覽器即時合成的 Boss 曲，玩家認為跟正規音遊有差距。之後的 Boss 曲都走這裡的離線製作。

## 在自己的電腦上重跑

需要 Python 3.11 以上（在 3.13 測過）和 ffmpeg（只有轉 MP3 用得到）。

```sh
cd studio
python -m venv .venv
source .venv/bin/activate        # Windows：.venv\Scripts\activate
pip install -r requirements.txt
python get_samples.py            # 第一次才要，約 300 MB
python critical.py               # 一分半左右，產生 out/critical.wav 與頻譜圖
python check_beat.py out/critical.wav
ffmpeg -i out/critical.wav -t 127 -b:a 256k out/critical.mp3
```

Windows 主控台若出現中文編碼錯誤，先設 `PYTHONUTF8=1`。亂數種子固定，同樣的套件版本會得到同樣的結果。

## 檔案

| 檔案 | 內容 |
|---|---|
| `critical.py` | 〈臨界〉：鼓組、樂器、樂譜、混音、母帶，由上到下依序執行 |
| `dsp.py` | 共用工具：鋸齒波、濾波、壓縮、殘響、限幅、讀取樣 |
| `check_beat.py` | 檢查正拍有沒有比反拍響 |
| `get_samples.py` | 下載素材並核對雜湊 |
| `samples/`、`out/` | 素材與輸出，不進 git |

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
- **取樣的起音有快有慢。** 斷奏弦樂和銅管要 30～60 毫秒才響，`lag`／`early` 會提早下。加新的取樣樂器也要這樣做。
- **不要只看取樣點的峰值。** 第一版轉 MP3 後真峰值到 +1.9 dBFS，會破音，所以 `limit` 先做四倍超取樣。
- **安靜段還可以再退。** 目前中段比高潮低約 4 dB，參考值是 6～9 dB，調 `critical.py` 裡的 `au`。

## 接進遊戲時要處理

- 128 kbps 的完整曲約 2 MB，只在 Boss 戰才下載，並確認離線版與預先快取清單。
- 核心戰的譜面目前從編曲函式乾跑出來（`src/core/chart.ts` 的 `listen`），讀不到音檔。這裡的旋律與鼓的格數要另外輸出成資料給它用。
- 漏拍時旋律要變悶（`Sound.leadTo`），所以主奏要另存一軌。
- 三個階段（外層、最後一層、核心）要決定各自循環哪一段。

## 授權

素材是 Versilian Studios Chamber Orchestra 2: Community Edition（VSCO 2 CE），CC0 1.0，經 npm 套件 `@minicut/music-samples-1`、`@minicut/music-samples-2` 取得。鼓與合成器由程式產生。旋律與和聲是原創。
