// 配樂引擎：曲子即時編排，音色用取樣（src/samples，由 tools/samples.cjs 產生），鼓與風聲即時合成。
// 復古曲風與取樣載入失敗時，用舊引擎的即時合成音色。
// 每首歌各有自己的和聲、旋律、音色與鼓組，分層隨清盤進度疊加；另有一個 remix（代號加 _r）：原曲編曲照舊，再疊上新的聲部。
// 每支箭飛出去的音高沿著當下的和弦音往上爬，所以連續解題時，玩家其實是在幫配樂彈主旋律。

import type { Play, Tune } from './core/chart.ts';
import { rng } from './core/rng.ts';

/** 進輪播的歌，也是旅程換歌的順序 */
export const SONG_IDS = ['noon', 'soda', 'prism', 'edge', 'pixel', 'plane', 'skyline', 'drive', 'rain', 'shore', 'bazaar', 'wheat', 'orbit'] as const;
export type SongId = (typeof SONG_IDS)[number];
/** 只在 Boss 戰播，不進輪播 */
export const BOSS_IDS = ['boss', 'whitenight', 'overload', 'lantern', 'abyss', 'masquerade'] as const;
export type BossId = (typeof BOSS_IDS)[number];
/** Boss 戰的三個階段：外層、最後一層、核心 */
export type Phase = 0 | 1 | 2;
export type TrackId = SongId | BossId | `${SongId | BossId}_r`; // remix 的代號是原曲加 _r
/** 每小節：和弦、低音、旋律 [十六分音符位置, MIDI 音高] */
interface Bar { c: number[]; b: number; m: [number, number][]; /** 後半小節換的和弦與低音 */ half?: { c: number[]; b: number } }
/** 旋律處理：0 原樣、1 加和聲、2 休息（分散和弦接手）、3 低八度 */
type Mode = 0 | 1 | 2 | 3;
interface Song {
  bpm: number; steps: number; swing: number; seed: number;
  /** 各八小節的段落，以及演奏順序 [段落, 旋律處理, 升幾個半音] */
  parts: Bar[][]; form: [number, Mode, number?][];
  /** Boss 曲：三個階段各自的演奏順序與音量，取代 form 與 vol */
  phases?: [number, Mode, number?][][]; vols?: [number, number, number];
  /** 響度校正 [稀疏時, 全滿時]，由 tools/audio.cjs 量測後填入 */
  vol: [number, number];
  /** 旋律送進回音的量 */
  echo: number;
}
const B = (c: number[], b: number, ...m: [number, number][]): Bar => ({ c, b, m });
type Ch = [number[], number];

// Boss：D 小調，A 段原地逼近，第七小節借降二級更不安；B 段整個拉高
const BOSS_A = [
  B([50, 57, 62, 65], 38, [0, 74], [6, 77], [8, 76], [12, 74]),
  B([50, 57, 62, 65], 38, [0, 69], [6, 74], [8, 72], [12, 69]),
  B([50, 58, 62, 65], 34, [0, 70], [6, 74], [8, 77], [12, 74]),
  B([49, 57, 61, 64], 33, [0, 73], [6, 76], [8, 73], [12, 69]),
  B([50, 57, 62, 65], 38, [0, 74], [3, 74], [6, 77], [10, 81], [14, 79]),
  B([50, 55, 58, 62], 43, [0, 79], [6, 77], [8, 74], [12, 70]),
  B([51, 55, 58, 63], 39, [0, 75], [6, 79], [8, 75], [12, 70]),
  B([49, 57, 61, 64], 33, [0, 73], [4, 76], [8, 81], [12, 79]),
];
const BOSS_B = [
  B([50, 55, 58, 62], 43, [0, 82], [6, 81], [8, 79], [12, 74]),
  B([50, 57, 62, 65], 38, [0, 81], [6, 79], [8, 77], [12, 74]),
  B([50, 58, 62, 65], 34, [0, 77], [3, 79], [6, 81], [8, 82], [12, 77]),
  B([53, 57, 60, 65], 41, [0, 81], [6, 77], [8, 72], [12, 77]),
  B([50, 55, 58, 62], 43, [0, 79], [4, 82], [8, 86], [12, 82]),
  B([50, 57, 62, 65], 38, [0, 81], [6, 86], [8, 81], [12, 77]),
  B([51, 55, 58, 63], 39, [0, 79], [4, 75], [8, 82], [12, 79]),
  B([49, 57, 61, 64], 33, [0, 81], [4, 79], [8, 76], [12, 73]),
];
// 午後：F–G–Em–Am / Dm–G7–C–E7，明亮但帶一點懸念，尾巴的 E7 把人推回開頭
const NOON_A = [
  B([53, 60, 64, 69], 41, [0, 76], [3, 72], [6, 74], [8, 76], [12, 79]),
  B([55, 59, 62, 65], 43, [0, 74], [6, 71], [8, 74], [11, 76], [14, 74]),
  B([52, 59, 62, 67], 40, [0, 71], [4, 74], [6, 76], [10, 79], [12, 76]),
  B([57, 60, 64, 67], 45, [0, 72], [8, 69], [11, 71], [14, 72]),
  B([50, 57, 60, 65], 38, [0, 77], [3, 76], [6, 74], [8, 72], [12, 74]),
  B([55, 59, 62, 65], 43, [0, 71], [4, 74], [8, 77], [10, 76], [14, 74]),
  B([48, 55, 59, 64], 36, [0, 76], [6, 72], [8, 67], [12, 72]),
  B([52, 56, 59, 62], 40, [0, 74], [4, 71], [8, 68], [12, 71]),
];
// 副段：下行模進，第六小節借 Fm6 暗一下再亮回來
const NOON_B = [
  B([50, 57, 60, 65], 38, [0, 81], [6, 79], [8, 77], [12, 76]),
  B([55, 59, 62, 65], 43, [0, 79], [6, 77], [8, 74], [12, 71]),
  B([48, 55, 59, 64], 36, [0, 76], [6, 74], [8, 72], [12, 67]),
  B([57, 60, 64, 67], 45, [0, 69], [3, 72], [6, 74], [8, 76], [14, 79]),
  B([53, 60, 64, 69], 41, [0, 81], [6, 79], [8, 76], [12, 72]),
  B([53, 60, 62, 68], 41, [0, 80], [6, 77], [8, 74], [12, 72]),
  B([52, 59, 62, 67], 40, [0, 79], [4, 76], [8, 74], [12, 71]),
  B([52, 56, 59, 62], 40, [0, 71], [4, 74], [8, 76], [10, 74], [12, 68]),
];
// 稜線：D 小調，較緊；副段走五度圈
const EDGE_A = [
  B([50, 57, 60, 65], 38, [0, 69], [3, 72], [6, 74], [10, 77], [14, 76]),
  B([58, 62, 65, 69], 46, [0, 74], [6, 70], [8, 74], [12, 72]),
  B([53, 57, 60, 64], 41, [0, 72], [3, 69], [6, 72], [8, 76], [12, 77]),
  B([52, 55, 60, 67], 36, [0, 76], [4, 72], [8, 67], [12, 72]),
  B([55, 58, 62, 65], 43, [0, 74], [3, 77], [6, 79], [8, 77], [12, 74]),
  B([50, 57, 60, 65], 38, [0, 77], [6, 74], [8, 69], [14, 72]),
  B([58, 62, 65, 69], 46, [0, 74], [4, 77], [8, 81], [12, 77]),
  B([57, 61, 64, 67], 45, [0, 76], [4, 73], [8, 69], [12, 73]),
];
const EDGE_B = [
  B([55, 58, 62, 65], 43, [0, 79], [3, 77], [6, 74], [8, 82], [12, 79]),
  B([52, 58, 60, 67], 36, [0, 76], [3, 79], [6, 76], [8, 72], [12, 76]),
  B([53, 57, 60, 64], 41, [0, 77], [3, 76], [6, 72], [8, 81], [12, 77]),
  B([58, 62, 65, 69], 46, [0, 74], [3, 77], [6, 74], [8, 70], [12, 74]),
  B([52, 58, 62, 67], 40, [0, 79], [4, 76], [8, 82], [12, 79]),
  B([57, 61, 64, 67], 45, [0, 81], [4, 79], [8, 76], [12, 73]),
  B([50, 57, 60, 65], 38, [0, 74], [6, 77], [8, 81], [12, 77]),
  B([55, 58, 61, 64], 45, [0, 82], [4, 79], [8, 76], [12, 73]),
];
// 像素：D 大調，三連跳的上行動機；第六小節的 F#7 是亮點
const PIXEL_A = [
  B([50, 57, 62, 66], 38, [0, 78], [2, 81], [4, 86], [8, 81], [10, 78], [12, 81]),
  B([49, 57, 61, 64], 45, [0, 76], [2, 81], [4, 85], [8, 81], [10, 76], [12, 73]),
  B([50, 54, 59, 66], 47, [0, 74], [2, 78], [4, 83], [6, 85], [8, 86], [12, 83]),
  B([50, 55, 59, 67], 43, [0, 83], [2, 81], [4, 79], [8, 74], [10, 76], [12, 79]),
  B([50, 57, 62, 66], 38, [0, 78], [2, 81], [4, 86], [8, 81], [10, 78], [12, 81]),
  B([49, 54, 58, 64], 42, [0, 82], [2, 85], [4, 82], [8, 78], [12, 76]),
  B([50, 55, 59, 64], 40, [0, 79], [2, 78], [4, 76], [8, 79], [10, 81], [12, 83]),
  B([49, 55, 57, 64], 45, [0, 85], [4, 81], [8, 76], [10, 78], [12, 79], [14, 81]),
];
const PIXEL_B = [
  B([50, 55, 59, 66], 43, [0, 83], [6, 81], [8, 79], [12, 78]),
  B([49, 57, 61, 64], 45, [0, 76], [6, 78], [8, 81], [12, 85]),
  B([49, 54, 57, 64], 42, [0, 81], [6, 78], [8, 85], [12, 81]),
  B([50, 54, 59, 66], 47, [0, 83], [3, 81], [6, 78], [8, 74], [12, 78]),
  B([50, 55, 59, 64], 40, [0, 79], [3, 78], [6, 76], [8, 83], [12, 79]),
  B([49, 54, 58, 64], 42, [0, 82], [3, 78], [6, 82], [8, 85], [12, 82]),
  B([50, 55, 59, 66], 43, [0, 86], [4, 83], [8, 79], [12, 83]),
  B([49, 55, 57, 64], 45, [0, 81], [2, 79], [4, 76], [6, 79], [8, 85], [12, 88]),
];
// 夜行：C 小調，切分的同音動機
const DRIVE_A = [
  B([48, 55, 58, 63], 36, [0, 79], [3, 79], [6, 82], [10, 79], [12, 75]),
  B([48, 56, 60, 63], 44, [0, 80], [3, 79], [6, 75], [8, 72]),
  B([51, 55, 58, 63], 39, [0, 79], [3, 79], [6, 82], [10, 84], [12, 82]),
  B([50, 53, 58, 65], 46, [0, 77], [3, 75], [6, 74], [12, 70]),
  B([48, 55, 58, 63], 36, [0, 79], [3, 79], [6, 82], [10, 84], [12, 87]),
  B([48, 56, 60, 63], 44, [0, 84], [6, 82], [8, 80], [12, 75]),
  B([51, 53, 56, 60], 41, [0, 80], [3, 79], [6, 77], [8, 72], [12, 75]),
  B([50, 55, 59, 65], 43, [0, 74], [6, 77], [8, 79], [12, 83]),
];
const DRIVE_B = [
  B([51, 53, 56, 60], 41, [0, 84], [8, 80], [14, 79]),
  B([50, 53, 58, 65], 46, [0, 77], [8, 82], [14, 80]),
  B([51, 55, 58, 62], 39, [0, 79], [8, 86], [14, 84]),
  B([48, 55, 58, 63], 36, [0, 82], [8, 79], [12, 75]),
  B([48, 56, 60, 63], 44, [0, 80], [6, 84], [8, 87], [12, 84]),
  B([50, 53, 58, 65], 46, [0, 86], [6, 82], [8, 77], [12, 82]),
  B([50, 55, 59, 65], 43, [0, 83], [6, 79], [8, 77], [12, 74]),
  B([50, 55, 59, 65], 43, [0, 79], [4, 83], [8, 86], [10, 83], [12, 79]),
];
// 雨窗：G 小調／降 B 大調的三拍子，每小節十二格
const RAIN_A = [
  B([55, 58, 62, 65], 43, [0, 82], [4, 79], [8, 74]),
  B([51, 58, 62, 67], 39, [0, 79], [6, 77], [8, 75]),
  B([50, 58, 62, 65], 38, [0, 77], [4, 74], [8, 70]),
  B([53, 57, 60, 65], 41, [0, 72], [6, 74], [8, 77]),
  B([55, 58, 62, 65], 43, [0, 82], [4, 81], [6, 82], [8, 86]),
  B([48, 55, 58, 63], 36, [0, 84], [4, 82], [8, 79]),
  B([53, 58, 60, 63], 41, [0, 75], [6, 77], [8, 82]),
  B([50, 53, 57, 62], 46, [0, 81], [8, 74]),
];
const RAIN_B = [
  B([51, 58, 62, 67], 39, [0, 86], [6, 84], [8, 82]),
  B([50, 54, 57, 60], 38, [0, 81], [4, 78], [8, 74]),
  B([55, 58, 62, 65], 43, [0, 79], [6, 81], [8, 82]),
  B([52, 58, 60, 67], 40, [0, 79], [4, 76], [8, 72]),
  B([48, 55, 58, 63], 36, [0, 75], [4, 79], [8, 82]),
  B([51, 57, 60, 65], 41, [0, 81], [6, 79], [8, 77]),
  B([50, 53, 58, 65], 46, [0, 77], [4, 74], [8, 70]),
  B([50, 54, 57, 60], 38, [0, 72], [6, 74], [8, 78]),
];
// 夜市：F 大調五聲音階，短句一問一答
const BAZAAR_A = [
  B([53, 57, 60, 65], 41, [0, 81], [2, 81], [3, 79], [4, 77], [6, 79], [8, 81], [11, 84], [12, 81]),
  B([50, 57, 62, 65], 38, [0, 86], [2, 84], [4, 81], [6, 84], [8, 86], [12, 81]),
  B([53, 58, 62, 65], 46, [0, 77], [3, 79], [6, 81], [8, 77], [10, 74], [12, 77]),
  B([52, 55, 60, 67], 48, [0, 79], [3, 79], [6, 81], [8, 79], [10, 77], [12, 72]),
  B([53, 57, 60, 65], 41, [0, 81], [2, 81], [3, 79], [4, 77], [6, 79], [8, 81], [11, 84], [12, 81]),
  B([50, 57, 62, 65], 38, [0, 86], [2, 89], [4, 86], [6, 84], [8, 81], [10, 84], [12, 86]),
  B([50, 55, 58, 65], 43, [0, 79], [2, 81], [4, 79], [6, 77], [8, 74], [10, 77], [12, 79]),
  B([52, 58, 60, 67], 48, [0, 84], [4, 79], [6, 81], [8, 79], [12, 72]),
];
const BAZAAR_B = [
  B([50, 57, 62, 65], 38, [0, 74], [2, 77], [4, 81], [8, 86], [10, 84], [12, 81]),
  B([52, 57, 60, 67], 45, [0, 84], [3, 81], [6, 79], [8, 81], [12, 72]),
  B([53, 58, 62, 65], 46, [0, 74], [3, 77], [6, 79], [8, 86], [12, 77]),
  B([53, 57, 60, 65], 41, [0, 84], [3, 81], [6, 79], [8, 77], [12, 72]),
  B([50, 55, 58, 65], 43, [0, 74], [2, 77], [4, 79], [8, 82], [10, 81], [12, 79]),
  B([50, 57, 62, 65], 38, [0, 81], [3, 84], [6, 81], [8, 77], [12, 74]),
  B([52, 55, 60, 67], 48, [0, 79], [2, 81], [4, 84], [8, 79], [10, 81], [12, 84]),
  B([53, 57, 60, 65], 41, [0, 77], [4, 81], [6, 84], [8, 89], [12, 84]),
];
// 軌道：E 大調、常停在 A Lydian；副段借 C 與 D，像飄過另一顆星
const ORBIT_A = [
  B([57, 61, 64, 68], 45, [0, 80], [6, 83], [12, 88]),
  B([57, 59, 63, 66], 45, [0, 78], [8, 87]),
  B([56, 59, 64, 66], 44, [0, 83], [6, 80], [12, 76]),
  B([56, 59, 61, 64], 49, [0, 85], [8, 80]),
  B([54, 57, 64, 68], 42, [0, 81], [6, 80], [12, 76]),
  B([56, 59, 61, 64], 49, [0, 76], [8, 83]),
  B([57, 61, 64, 68], 45, [0, 85], [6, 83], [12, 80]),
  B([54, 59, 64, 66], 47, [0, 78], [8, 83]),
];
const ORBIT_B = [
  B([55, 60, 64, 71], 48, [0, 79], [8, 83], [12, 88]),
  B([57, 62, 64, 66], 50, [0, 81], [8, 90]),
  B([52, 59, 63, 68], 40, [0, 87], [8, 83]),
  B([56, 59, 61, 64], 49, [0, 80], [6, 83], [12, 85]),
  B([55, 60, 64, 71], 48, [0, 83], [8, 79]),
  B([57, 62, 64, 66], 50, [0, 78], [8, 86]),
  B([54, 57, 61, 64], 42, [0, 85], [6, 81], [12, 78]),
  B([54, 59, 64, 66], 47, [0, 83], [8, 78], [12, 76]),
];

// ── 原創新曲 ──
// 汽水：降 E 大調，IV–III7–vi 的放克走向；A 段切分短句，B 段每小節往下跳的副歌
const Ab7: Ch = [[56, 60, 63, 67], 44], G7: Ch = [[55, 59, 62, 65], 43], Cm7: Ch = [[55, 58, 60, 63], 36], Bbm: Ch = [[53, 56, 58, 61], 46], Eb7: Ch = [[55, 58, 61, 63], 39], Fm7: Ch = [[53, 56, 60, 63], 41], Bb7: Ch = [[53, 56, 58, 62], 46], EbM: Ch = [[55, 58, 62, 63], 39];
/** 旋律直接用格數寫的小節 */
const G = (a: Ch, h: Ch | null, ...m: [number, number][]): Bar => ({ c: a[0], b: a[1], m, ...(h && { half: { c: h[0], b: h[1] } }) });
const SODA_A = [
  G(Ab7, null, [0, 79], [3, 79], [6, 75], [8, 72], [11, 75], [14, 77]),
  G(G7, null, [0, 79], [6, 77], [8, 74], [12, 71]),
  G(Cm7, null, [0, 75], [3, 75], [6, 72], [8, 70], [11, 72], [14, 74]),
  G(Bbm, Eb7, [0, 73], [4, 77], [8, 79], [12, 75]),
  G(Ab7, null, [0, 79], [3, 79], [6, 82], [8, 84], [11, 82], [14, 79]),
  G(G7, null, [0, 83], [4, 79], [8, 77], [12, 74]),
  G(Cm7, null, [0, 75], [3, 79], [6, 84], [8, 82], [12, 79]),
  G(Bbm, Eb7, [0, 80], [3, 77], [6, 73], [8, 75], [11, 79], [14, 82]),
];
const SODA_B = [
  G(Fm7, null, [0, 84], [4, 82], [6, 80], [10, 77], [12, 80]),
  G(Bb7, null, [0, 82], [4, 80], [6, 77], [10, 74], [12, 77]),
  G(EbM, null, [0, 79], [3, 82], [6, 86], [10, 82], [12, 79]),
  G(Cm7, null, [0, 84], [6, 79], [8, 75], [12, 79]),
  G(Fm7, null, [0, 84], [4, 82], [6, 80], [10, 84], [12, 87]),
  G(Bb7, null, [0, 86], [4, 84], [6, 82], [10, 80], [12, 77]),
  G(EbM, null, [0, 79], [3, 75], [6, 79], [8, 82], [12, 87]),
  G(Ab7, G7, [0, 84], [4, 79], [8, 83], [12, 79]),
];
// 紙飛機：A 大調，三個音往上丟出去再滑下來
const Dj: Ch = [[57, 61, 62, 66], 38], Ea: Ch = [[56, 59, 64, 66], 40], Csm: Ch = [[56, 59, 61, 64], 37], Fm_: Ch = [[57, 61, 64, 66], 42], Bmin: Ch = [[57, 59, 62, 66], 47], Amaj: Ch = [[57, 61, 64, 69], 45];
const PLANE_A = [
  G(Dj, null, [0, 73], [2, 76], [4, 78], [8, 81], [12, 78], [14, 76]),
  G(Ea, null, [0, 76], [4, 71], [8, 80], [12, 78]),
  G(Csm, null, [0, 76], [2, 80], [4, 83], [8, 80], [12, 76], [14, 73]),
  G(Fm_, null, [0, 73], [8, 69], [12, 73], [14, 76]),
  G(Dj, null, [0, 78], [2, 81], [4, 85], [8, 81], [12, 78], [14, 81]),
  G(Ea, null, [0, 83], [4, 80], [8, 76], [12, 80], [14, 83]),
  G(Fm_, null, [0, 85], [4, 81], [6, 83], [8, 85], [12, 81]),
  G(Amaj, Ea, [0, 81], [4, 76], [8, 83], [12, 80]),
];
const PLANE_B = [
  G(Dj, null, [0, 85], [3, 83], [6, 81], [10, 78], [12, 81]),
  G(Ea, null, [0, 83], [3, 81], [6, 80], [10, 76], [12, 80]),
  G(Csm, null, [0, 80], [3, 83], [6, 88], [10, 85], [12, 83]),
  G(Fm_, null, [0, 81], [6, 85], [8, 88], [12, 85]),
  G(Bmin, null, [0, 86], [3, 85], [6, 83], [10, 78], [12, 83]),
  G(Csm, null, [0, 85], [3, 83], [6, 80], [10, 76], [12, 80]),
  G(Dj, null, [0, 78], [2, 81], [4, 85], [8, 86], [12, 85]),
  G(Ea, null, [0, 83], [4, 80], [8, 88], [12, 83], [14, 80]),
];
// 麥田：G 大調的六八拍，一長一短地晃（每小節十二格，兩大拍）
const wG: Ch = [[55, 59, 62, 67], 43], wD: Ch = [[57, 62, 66, 69], 38], wF: Ch = [[54, 57, 62, 66], 42], wE: Ch = [[55, 59, 62, 64], 40], wC: Ch = [[55, 60, 62, 64], 36], wA: Ch = [[57, 60, 64, 67], 45], wB: Ch = [[54, 59, 62, 66], 47];
const WHEAT_A = [
  G(wG, null, [0, 74], [4, 76], [6, 79], [10, 81]), G(wF, null, [0, 78], [4, 76], [6, 74]),
  G(wE, null, [0, 79], [4, 78], [6, 76], [10, 74]), G(wC, null, [0, 76], [6, 72]),
  G(wG, null, [0, 74], [4, 76], [6, 79], [10, 83]), G(wF, null, [0, 81], [4, 78], [6, 74], [10, 76]),
  G(wA, null, [0, 76], [4, 79], [6, 84], [10, 81]), G(wD, null, [0, 81], [6, 78], [10, 74]),
];
const WHEAT_B = [
  G(wC, null, [0, 84], [4, 83], [6, 79], [10, 76]), G(wD, null, [0, 81], [4, 79], [6, 78], [10, 74]),
  G(wB, null, [0, 78], [4, 81], [6, 86], [10, 83]), G(wE, null, [0, 83], [6, 79], [10, 76]),
  G(wC, null, [0, 84], [4, 86], [6, 88], [10, 84]), G(wD, null, [0, 86], [4, 81], [6, 78], [10, 81]),
  G(wG, null, [0, 83], [4, 81], [6, 79], [10, 74]), G(wD, null, [0, 78], [6, 81], [10, 78]),
];
// 潮汐：E 小調，3-3-4 的重複短句像浪一樣來回
const sC: Ch = [[55, 59, 60, 64], 36], sD: Ch = [[57, 62, 64, 66], 38], sE: Ch = [[55, 59, 62, 66], 40], sB: Ch = [[54, 57, 59, 62], 35], sA: Ch = [[55, 59, 60, 64], 45];
const SHORE_A = [
  G(sC, null, [0, 83], [3, 79], [6, 76], [10, 79], [12, 83]),
  G(sD, null, [0, 81], [3, 78], [6, 76], [10, 78], [12, 81]),
  G(sE, null, [0, 83], [3, 79], [6, 78], [10, 79], [12, 86]),
  G(sB, null, [0, 81], [6, 78], [12, 74]),
  G(sC, null, [0, 83], [3, 79], [6, 76], [10, 83], [12, 88]),
  G(sD, null, [0, 86], [3, 81], [6, 78], [10, 81], [12, 78]),
  G(sE, null, [0, 79], [3, 83], [6, 78], [10, 76], [12, 74]),
  G(sD, null, [0, 76], [6, 78], [8, 74]),
];
const SHORE_B = [
  G(sA, null, [0, 84], [8, 83], [12, 79]), G(sB, null, [0, 81], [8, 78], [12, 74]),
  G(sC, null, [0, 79], [8, 83], [12, 88]), G(sD, null, [0, 86], [8, 81]),
  G(sA, null, [0, 84], [6, 88], [8, 83], [12, 84]), G(sB, null, [0, 86], [8, 81], [12, 78]),
  G(sE, null, [0, 83], [8, 90], [12, 86]), G(sD, null, [0, 81], [6, 78], [8, 76], [12, 78]),
];
// 稜鏡：降 D 大調的 future bass，半速鼓上面是一大片會呼吸的和弦
const pGb: Ch = [[54, 58, 61, 65], 42], pAb: Ch = [[56, 60, 63, 68], 44], pFm: Ch = [[56, 60, 63, 65], 41], pBb: Ch = [[53, 56, 58, 61], 46], pDb: Ch = [[56, 60, 61, 65], 37], pF7: Ch = [[57, 60, 63, 65], 41];
const PRISM_A = [
  G(pGb, null, [0, 77], [3, 80], [6, 82], [10, 80], [14, 77]), G(pAb, null, [0, 75], [3, 77], [6, 80], [10, 84]),
  G(pFm, null, [0, 84], [3, 82], [6, 80], [10, 77], [14, 80]), G(pBb, null, [0, 77], [6, 73], [12, 75]),
  G(pGb, null, [0, 77], [3, 80], [6, 82], [10, 85], [14, 87]), G(pAb, null, [0, 87], [3, 84], [6, 80], [10, 82], [14, 84]),
  G(pDb, null, [0, 85], [6, 84], [10, 80], [14, 77]), G(pF7, null, [0, 81], [4, 77], [8, 75], [12, 72]),
];
const PRISM_B = [
  G(pGb, null, [0, 85], [2, 85], [6, 82], [8, 85], [11, 87], [14, 89]), G(pAb, null, [0, 87], [3, 84], [6, 80], [8, 84], [12, 87]),
  G(pFm, null, [0, 84], [2, 84], [6, 80], [8, 84], [11, 87], [14, 84]), G(pBb, null, [0, 82], [3, 80], [6, 77], [8, 80], [12, 82]),
  G(pGb, null, [0, 85], [2, 85], [6, 82], [8, 89], [11, 87], [14, 85]), G(pAb, null, [0, 87], [6, 84], [8, 80], [12, 84]),
  G(pDb, null, [0, 89], [3, 87], [6, 85], [8, 84], [12, 80]), G(pF7, null, [0, 81], [4, 84], [8, 87], [12, 89]),
];
// 天際線：G 小調的大場浩室，主歌往上爬，副歌是同音連打的短句
const kEb: Ch = [[55, 58, 62, 63], 39], kBb: Ch = [[53, 58, 62, 65], 46], kF: Ch = [[53, 57, 60, 65], 41], kG: Ch = [[55, 58, 62, 67], 43], kD: Ch = [[54, 57, 60, 62], 38];
const SKY_A = [
  G(kEb, null, [0, 79], [4, 82], [8, 87], [12, 86]), G(kBb, null, [0, 86], [6, 82], [8, 77], [12, 82]),
  G(kF, null, [0, 81], [4, 84], [8, 89], [12, 84]), G(kG, null, [0, 82], [6, 81], [8, 79], [12, 74]),
  G(kEb, null, [0, 79], [4, 82], [8, 87], [12, 91]), G(kBb, null, [0, 89], [6, 86], [8, 82], [12, 86]),
  G(kF, null, [0, 84], [4, 81], [8, 84], [12, 86]), G(kD, null, [0, 84], [6, 81], [8, 78], [12, 81]),
];
const SKY_B = [
  G(kEb, null, [0, 82], [3, 82], [6, 87], [8, 86], [11, 82], [14, 79]), G(kBb, null, [0, 82], [3, 82], [6, 86], [8, 86], [11, 84], [14, 82]),
  G(kF, null, [0, 81], [3, 81], [6, 84], [8, 84], [11, 81], [14, 77]), G(kG, null, [0, 79], [3, 79], [6, 82], [8, 86], [12, 82]),
  G(kEb, null, [0, 82], [3, 82], [6, 87], [8, 91], [11, 87], [14, 86]), G(kBb, null, [0, 86], [3, 86], [6, 89], [8, 86], [11, 84], [14, 82]),
  G(kF, null, [0, 84], [3, 84], [6, 81], [8, 89], [11, 86], [14, 84]), G(kD, null, [0, 81], [3, 81], [6, 78], [8, 84], [12, 90]),
];
// Boss・白夜：升 C 小調，弦樂旋律在鋼琴跑句上面飛
const nA: Ch = [[56, 57, 61, 64], 45], nB: Ch = [[54, 59, 63, 66], 47], nC: Ch = [[56, 59, 61, 64], 37], nG: Ch = [[54, 56, 59, 63], 44], nF: Ch = [[54, 57, 61, 64], 42], nG7: Ch = [[56, 60, 63, 66], 44];
const NIGHT_A = [
  G(nA, null, [0, 85], [6, 83], [12, 80]), G(nB, null, [0, 83], [6, 78], [8, 75], [12, 78]),
  G(nC, null, [0, 80], [6, 76], [8, 73], [12, 76], [14, 78]), G(nG, null, [0, 80], [8, 75], [12, 71]),
  G(nA, null, [0, 85], [6, 83], [12, 88]), G(nB, null, [0, 87], [6, 83], [8, 78], [12, 83]),
  G(nC, null, [0, 85], [4, 83], [8, 80], [12, 76]), G(nG7, null, [0, 84], [4, 80], [8, 78], [12, 75]),
];
const NIGHT_B = [
  G(nF, null, [0, 81], [3, 80], [6, 78], [8, 85], [12, 81]), G(nG, null, [0, 80], [3, 78], [6, 75], [8, 83], [12, 80]),
  G(nA, null, [0, 85], [3, 83], [6, 80], [8, 88], [12, 85]), G(nB, null, [0, 87], [6, 83], [8, 90], [12, 87]),
  G(nF, null, [0, 90], [6, 88], [8, 85], [12, 81]), G(nG, null, [0, 83], [6, 87], [8, 90], [12, 87]),
  G(nA, nB, [0, 88], [4, 85], [8, 87], [12, 90]), G(nG7, null, [0, 90], [4, 87], [8, 84], [12, 80]),
];
// Boss・過載：F 小調，A 段是 3-3-2 的電子短句，B 段突然開闊
const oF: Ch = [[56, 60, 63, 65], 41], oD: Ch = [[53, 56, 60, 61], 37], oE: Ch = [[55, 58, 63, 65], 39], oC7: Ch = [[55, 58, 60, 64], 36], oB: Ch = [[53, 56, 58, 61], 46], oG: Ch = [[54, 58, 61, 65], 42];
const OVER_A = [
  G(oF, null, [0, 77], [3, 77], [6, 80], [8, 84], [11, 80], [14, 77]), G(oF, null, [0, 84], [3, 82], [6, 80], [8, 75], [11, 77], [14, 80]),
  G(oD, null, [0, 80], [3, 80], [6, 84], [8, 85], [11, 84], [14, 80]), G(oC7, null, [0, 79], [3, 76], [6, 79], [8, 82], [11, 79], [14, 76]),
  G(oF, null, [0, 77], [3, 77], [6, 80], [8, 84], [11, 87], [14, 89]), G(oB, null, [0, 85], [3, 82], [6, 77], [8, 80], [11, 82], [14, 85]),
  G(oG, null, [0, 85], [3, 82], [6, 78], [8, 82], [11, 85], [14, 90]), G(oC7, null, [0, 88], [3, 84], [6, 82], [8, 79], [12, 76]),
];
const OVER_B = [
  G(oD, null, [0, 84], [4, 85], [6, 84], [10, 80]), G(oE, null, [0, 82], [4, 84], [6, 82], [10, 79]),
  G(Cm7, null, [0, 79], [4, 82], [6, 87], [10, 84]), G(oF, null, [0, 84], [8, 80], [12, 77]),
  G(oD, null, [0, 84], [4, 85], [6, 84], [10, 89]), G(oE, null, [0, 87], [4, 85], [6, 82], [10, 87]),
  G(oF, null, [0, 89], [6, 87], [8, 84], [12, 80]), G(oC7, null, [0, 88], [4, 84], [8, 82], [12, 79]),
];

// Boss・鬼燈：D 音上的都節音階（D 降E G A 降B），短促的顫音是它的口頭禪
const lD: Ch = [[50, 55, 57, 62], 38], lE: Ch = [[51, 55, 58, 62], 39], lG: Ch = [[50, 55, 58, 62], 43], lC: Ch = [[51, 55, 58, 60], 36];
const LANTERN_A = [
  G(lD, null, [0, 74], [3, 75], [4, 74], [6, 69], [8, 74], [12, 79]), G(lD, null, [0, 81], [3, 82], [4, 81], [6, 79], [8, 74], [12, 74], [14, 75]),
  G(lE, null, [0, 79], [4, 75], [6, 74], [8, 70], [12, 74]), G(lD, null, [0, 69], [3, 70], [6, 74], [8, 69]),
  G(lG, null, [0, 74], [3, 75], [4, 74], [6, 79], [8, 82], [12, 81]), G(lC, null, [0, 84], [3, 82], [6, 79], [8, 75], [12, 79]),
  G(lE, null, [0, 82], [3, 81], [4, 79], [6, 75], [8, 74], [12, 70]), G(lD, null, [0, 74], [4, 69], [8, 74], [12, 81]),
];
const LANTERN_B = [
  G(lG, null, [0, 86], [6, 82], [8, 79], [12, 82]), G(lE, null, [0, 87], [6, 86], [8, 82], [12, 79]),
  G(lC, null, [0, 84], [3, 82], [6, 79], [8, 84], [12, 87]), G(lD, null, [0, 86], [6, 81], [8, 79], [12, 74]),
  G(lG, null, [0, 86], [3, 87], [4, 86], [6, 82], [8, 79], [12, 86]), G(lE, null, [0, 91], [6, 87], [8, 86], [12, 82]),
  G(lC, null, [0, 84], [4, 87], [8, 91], [12, 87]), G(lD, null, [0, 86], [3, 87], [4, 86], [6, 81], [8, 79], [12, 81]),
];
// Boss・深淵：E 小調帶弗里吉安的降二級，旋律稀疏，主角是會咆哮的低音
const yE: Ch = [[52, 55, 59, 62], 40], yF: Ch = [[53, 57, 60, 64], 41], yA: Ch = [[55, 57, 60, 64], 45], yB: Ch = [[54, 57, 59, 63], 35], yC: Ch = [[52, 55, 59, 60], 36], yD: Ch = [[54, 57, 62, 66], 38];
const ABYSS_A = [
  G(yE, null, [0, 76], [10, 79], [12, 83]), G(yE, null, [0, 79], [6, 78], [8, 76]), G(yF, null, [0, 77], [10, 81], [12, 84]), G(yF, null, [0, 81], [6, 79], [8, 77]),
  G(yE, null, [0, 76], [6, 83], [8, 88], [14, 86]), G(yC, null, [0, 84], [6, 83], [8, 79], [12, 76]), G(yA, null, [0, 81], [6, 79], [8, 76], [12, 72]), G(yB, null, [0, 75], [6, 78], [8, 81], [12, 83]),
];
const ABYSS_B = [
  G(yC, null, [0, 88], [6, 86], [8, 84], [12, 83]), G(yD, null, [0, 86], [6, 84], [8, 81], [12, 78]), G(yE, null, [0, 83], [3, 86], [6, 88], [8, 91], [12, 88]), G(yE, null, [0, 86], [6, 83], [8, 79], [12, 83]),
  G(yC, null, [0, 88], [4, 84], [8, 79], [12, 84]), G(yD, null, [0, 90], [6, 88], [8, 86], [12, 81]), G(yF, null, [0, 89], [6, 88], [8, 84], [12, 81]), G(yB, null, [0, 83], [4, 87], [8, 90], [12, 87]),
];
// Boss・假面舞會：A 和聲小調的快三拍，每小節十二格
const qA: Ch = [[57, 60, 64, 69], 45], qE: Ch = [[56, 59, 62, 64], 40], qD: Ch = [[53, 57, 62, 69], 38], qF: Ch = [[53, 57, 60, 65], 41], qC: Ch = [[55, 60, 64, 67], 36], qG: Ch = [[56, 59, 62, 65], 44];
const MASK_A = [
  G(qA, null, [0, 81], [2, 80], [4, 81], [6, 84], [8, 88]), G(qA, null, [0, 88], [4, 84], [8, 81]), G(qE, null, [0, 80], [2, 81], [4, 83], [6, 86], [8, 83]), G(qA, null, [0, 84], [4, 81], [8, 76]),
  G(qD, null, [0, 77], [2, 76], [4, 77], [6, 81], [8, 86]), G(qA, null, [0, 84], [4, 81], [8, 84]), G(qE, null, [0, 83], [2, 84], [4, 83], [6, 80], [8, 76]), G(qA, null, [0, 81], [8, 76]),
];
const MASK_B = [
  G(qF, null, [0, 84], [4, 81], [8, 89]), G(qC, null, [0, 88], [4, 84], [8, 79]), G(qD, null, [0, 86], [4, 81], [8, 89]), G(qA, null, [0, 88], [4, 84], [8, 81]),
  G(qF, null, [0, 81], [2, 84], [4, 89], [8, 88]), G(qG, null, [0, 86], [4, 83], [8, 80]), G(qA, null, [0, 81], [2, 83], [4, 84], [6, 86], [8, 88]), G(qE, null, [0, 88], [4, 83], [8, 80]),
];

export const SONGS: Record<TrackId | 'home', Song> = {
  home: { bpm: 74, steps: 16, swing: 0.2, seed: 5, parts: [NOON_A, NOON_B], form: [[0, 0], [1, 0], [0, 3], [1, 0]], vol: [1.69, 1.69], echo: 0.45 },
  noon: { bpm: 86, steps: 16, swing: 0.2, seed: 47, parts: [NOON_A, NOON_B], form: [[0, 0], [0, 1], [1, 0], [0, 3], [1, 1], [0, 2]], vol: [1.48, 1.91], echo: 0.45 },
  edge: { bpm: 94, steps: 16, swing: 0.1, seed: 63, parts: [EDGE_A, EDGE_B], form: [[0, 0], [1, 0], [0, 1], [0, 2], [1, 1], [0, 3]], vol: [1.73, 1.95], echo: 0.4 },
  pixel: { bpm: 118, steps: 16, swing: 0, seed: 21, parts: [PIXEL_A, PIXEL_B], form: [[0, 0], [0, 1], [1, 0], [0, 1], [0, 2], [1, 1], [0, 3]], vol: [1.59, 1.75], echo: 0.22 },
  drive: { bpm: 100, steps: 16, swing: 0, seed: 84, parts: [DRIVE_A, DRIVE_B], form: [[0, 0], [0, 1], [1, 0], [0, 2], [1, 1], [0, 3]], vol: [0.84, 1.02], echo: 0.5 },
  rain: { bpm: 72, steps: 12, swing: 0, seed: 33, parts: [RAIN_A, RAIN_B], form: [[0, 0], [0, 1], [1, 0], [0, 3], [1, 1], [0, 2]], vol: [2.48, 2.45], echo: 0.15 },
  bazaar: { bpm: 108, steps: 16, swing: 0.12, seed: 88, parts: [BAZAAR_A, BAZAAR_B], form: [[0, 0], [0, 1], [1, 0], [0, 1], [0, 2], [1, 1], [0, 3]], vol: [1.74, 2.16], echo: 0.14 },
  orbit: { bpm: 64, steps: 16, swing: 0, seed: 10, parts: [ORBIT_A, ORBIT_B], form: [[0, 0], [1, 0], [0, 1], [1, 2], [0, 3], [1, 1]], vol: [2.07, 2.93], echo: 0.7 },

  soda: { bpm: 112, steps: 16, swing: 0.1, seed: 301, parts: [SODA_A, SODA_B], form: [[0, 0], [1, 0], [0, 1], [0, 2], [1, 1], [0, 3]], vol: [2.10, 2.34], echo: 0.25 },
  plane: { bpm: 134, steps: 16, swing: 0, seed: 303, parts: [PLANE_A, PLANE_B], form: [[0, 0], [1, 0], [0, 1], [0, 2], [1, 1], [1, 1, 2]], vol: [1.99, 1.93], echo: 0.2 },
  wheat: { bpm: 100, steps: 12, swing: 0, seed: 307, parts: [WHEAT_A, WHEAT_B], form: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 1]], vol: [3.45, 2.68], echo: 0.12 },
  shore: { bpm: 122, steps: 16, swing: 0.08, seed: 311, parts: [SHORE_A, SHORE_B], form: [[0, 0], [1, 0], [0, 1], [0, 2], [1, 1], [0, 1]], vol: [1.22, 1.69], echo: 0.75 },

  prism: { bpm: 150, steps: 16, swing: 0, seed: 313, parts: [PRISM_A, PRISM_B], form: [[0, 0], [1, 0], [0, 1], [0, 2], [1, 1], [1, 1, 2]], vol: [0.96, 1.27], echo: 0.4 },
  skyline: { bpm: 128, steps: 16, swing: 0, seed: 317, parts: [SKY_A, SKY_B], form: [[0, 0], [1, 0], [0, 1], [0, 2], [1, 1], [1, 1, 2]], vol: [1.25, 1.56], echo: 0.35 },

  // remix：速度、拍號、和聲都跟原曲一樣；一開始就是副歌的厚度，最後兩段升一個全音
  noon_r: { bpm: 86, steps: 16, swing: 0.2, seed: 147, parts: [NOON_A, NOON_B], form: [[0, 1], [1, 1], [0, 2], [0, 1], [1, 1, 2], [0, 1, 2]], vol: [1.29, 1.65], echo: 0.45 },
  edge_r: { bpm: 94, steps: 16, swing: 0.1, seed: 163, parts: [EDGE_A, EDGE_B], form: [[0, 1], [1, 1], [0, 2], [0, 1], [1, 1, 2], [0, 1, 2]], vol: [1.28, 1.57], echo: 0.4 },
  pixel_r: { bpm: 118, steps: 16, swing: 0, seed: 121, parts: [PIXEL_A, PIXEL_B], form: [[0, 1], [1, 1], [0, 1], [0, 2], [1, 1, 2], [0, 1, 2]], vol: [1.32, 1.56], echo: 0.22 },
  drive_r: { bpm: 100, steps: 16, swing: 0, seed: 184, parts: [DRIVE_A, DRIVE_B], form: [[0, 1], [1, 1], [0, 2], [0, 1], [1, 1, 2], [0, 1, 2]], vol: [0.88, 1.00], echo: 0.5 },
  rain_r: { bpm: 72, steps: 12, swing: 0, seed: 133, parts: [RAIN_A, RAIN_B], form: [[0, 1], [1, 1], [0, 0], [0, 2], [1, 1, 2], [0, 1, 2]], vol: [1.83, 1.71], echo: 0.15 },
  bazaar_r: { bpm: 108, steps: 16, swing: 0.12, seed: 188, parts: [BAZAAR_A, BAZAAR_B], form: [[0, 1], [1, 1], [0, 1], [0, 2], [1, 1, 2], [0, 1, 2]], vol: [1.33, 1.66], echo: 0.14 },
  orbit_r: { bpm: 64, steps: 16, swing: 0, seed: 110, parts: [ORBIT_A, ORBIT_B], form: [[0, 1], [1, 1], [0, 2], [1, 1], [0, 1, 2]], vol: [1.80, 2.03], echo: 0.7 },
  soda_r: { bpm: 112, steps: 16, swing: 0.1, seed: 1301, parts: [SODA_A, SODA_B], form: [[0, 1], [1, 1], [0, 2], [0, 1], [1, 1, 2], [0, 1, 2]], vol: [1.88, 2.02], echo: 0.25 },
  plane_r: { bpm: 134, steps: 16, swing: 0, seed: 1303, parts: [PLANE_A, PLANE_B], form: [[0, 1], [1, 1], [0, 2], [0, 1], [1, 1, 2], [1, 1, 2]], vol: [1.27, 1.61], echo: 0.2 },
  wheat_r: { bpm: 100, steps: 12, swing: 0, seed: 1307, parts: [WHEAT_A, WHEAT_B], form: [[0, 1], [1, 1], [0, 1], [0, 2], [1, 1, 2], [1, 1, 2]], vol: [2.04, 1.93], echo: 0.12 },
  shore_r: { bpm: 122, steps: 16, swing: 0.08, seed: 1311, parts: [SHORE_A, SHORE_B], form: [[0, 1], [1, 1], [0, 2], [0, 1], [1, 1, 2], [0, 1, 2]], vol: [1.12, 1.52], echo: 0.75 },
  prism_r: { bpm: 150, steps: 16, swing: 0, seed: 1313, parts: [PRISM_A, PRISM_B], form: [[0, 1], [1, 1], [0, 1], [0, 2], [1, 1, 2], [1, 1, 2]], vol: [0.87, 1.09], echo: 0.4 },
  skyline_r: { bpm: 128, steps: 16, swing: 0, seed: 1317, parts: [SKY_A, SKY_B], form: [[0, 1], [1, 1], [0, 1], [0, 2], [1, 1, 2], [1, 1, 2]], vol: [1.19, 1.45], echo: 0.35 },

  // Boss 曲：每首有原版與 remix，各三個階段；BPM 不變，換段落在小節線上
  boss: { bpm: 174, steps: 16, swing: 0, seed: 211, parts: [BOSS_A, BOSS_B], form: [[0, 0]], phases: [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 1], [1, 1], [0, 2], [1, 1]], [[1, 1, 2], [0, 1, 2], [1, 1, 2]]], vol: [1, 1], vols: [2.58, 1.72, 1.81], echo: 0.25 },
  boss_r: { bpm: 174, steps: 16, swing: 0, seed: 1211, parts: [BOSS_A, BOSS_B], form: [[0, 0]], phases: [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 1], [1, 1], [0, 2], [1, 1]], [[1, 1, 2], [0, 1, 2], [1, 1, 2]]], vol: [1, 1], vols: [2.20, 1.66, 1.78], echo: 0.25 },
  whitenight: { bpm: 184, steps: 16, swing: 0, seed: 223, parts: [NIGHT_A, NIGHT_B], form: [[0, 0]], phases: [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 1], [1, 1], [0, 2], [1, 1]], [[1, 1, 1], [0, 1, 1], [1, 1, 1]]], vol: [1, 1], vols: [2.11, 1.86, 2.11], echo: 0.3 },
  whitenight_r: { bpm: 184, steps: 16, swing: 0, seed: 1223, parts: [NIGHT_A, NIGHT_B], form: [[0, 0]], phases: [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 1], [1, 1], [0, 2], [1, 1]], [[1, 1, 1], [0, 1, 1], [1, 1, 1]]], vol: [1, 1], vols: [2.09, 1.82, 2.00], echo: 0.3 },
  overload: { bpm: 200, steps: 16, swing: 0, seed: 227, parts: [OVER_A, OVER_B], form: [[0, 0]], phases: [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 1], [1, 1], [0, 2], [1, 1]], [[1, 1, 2], [0, 1, 2], [1, 1, 2]]], vol: [1, 1], vols: [2.16, 2.03, 2.11], echo: 0.25 },
  overload_r: { bpm: 200, steps: 16, swing: 0, seed: 1227, parts: [OVER_A, OVER_B], form: [[0, 0]], phases: [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 1], [1, 1], [0, 2], [1, 1]], [[1, 1, 2], [0, 1, 2], [1, 1, 2]]], vol: [1, 1], vols: [1.99, 1.91, 2.09], echo: 0.25 },
  lantern: { bpm: 176, steps: 16, swing: 0, seed: 229, parts: [LANTERN_A, LANTERN_B], form: [[0, 0]], phases: [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 1], [1, 1], [0, 2], [1, 1]], [[1, 1, 2], [0, 1, 2], [1, 1, 2]]], vol: [1, 1], vols: [1.82, 1.82, 2.11], echo: 0.35 },
  lantern_r: { bpm: 176, steps: 16, swing: 0, seed: 1229, parts: [LANTERN_A, LANTERN_B], form: [[0, 0]], phases: [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 1], [1, 1], [0, 2], [1, 1]], [[1, 1, 2], [0, 1, 2], [1, 1, 2]]], vol: [1, 1], vols: [1.74, 1.80, 2.04], echo: 0.35 },
  abyss: { bpm: 172, steps: 16, swing: 0, seed: 233, parts: [ABYSS_A, ABYSS_B], form: [[0, 0]], phases: [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 1], [1, 1], [0, 2], [1, 1]], [[1, 1, 1], [0, 1, 1], [1, 1, 1]]], vol: [1, 1], vols: [2.08, 1.97, 2.04], echo: 0.45 },
  abyss_r: { bpm: 172, steps: 16, swing: 0, seed: 1233, parts: [ABYSS_A, ABYSS_B], form: [[0, 0]], phases: [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 1], [1, 1], [0, 2], [1, 1]], [[1, 1, 1], [0, 1, 1], [1, 1, 1]]], vol: [1, 1], vols: [1.83, 1.90, 1.99], echo: 0.45 },
  masquerade: { bpm: 196, steps: 12, swing: 0, seed: 239, parts: [MASK_A, MASK_B], form: [[0, 0]], phases: [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 1], [1, 1], [0, 2], [1, 1]], [[1, 1, 1], [0, 1, 1], [1, 1, 1]]], vol: [1, 1], vols: [2.66, 3.02, 2.19], echo: 0.2 },
  masquerade_r: { bpm: 196, steps: 12, swing: 0, seed: 1239, parts: [MASK_A, MASK_B], form: [[0, 0]], phases: [[[0, 0], [1, 0], [0, 1], [1, 1]], [[0, 1], [1, 1], [0, 2], [1, 1]], [[1, 1, 1], [0, 1, 1], [1, 1, 1]]], vol: [1, 1], vols: [2.54, 2.83, 1.95], echo: 0.2 },
};
/** 取樣庫：每個檔把音符依序放在等長的格子裡 */
interface Bank { url: string; len: number; notes: number[]; gain: number }
const BANKS = {
  piano: { url: new URL('./samples/piano.mp3', import.meta.url).href, len: 3.2, notes: [45, 49, 53, 57, 61, 65, 69, 73, 77, 81, 85], gain: 1.25 },
  guitar: { url: new URL('./samples/guitar.mp3', import.meta.url).href, len: 2.4, notes: [45, 49, 54, 59, 63, 68, 73.12, 76, 79], gain: 1.9 },
  strings: { url: new URL('./samples/strings.mp3', import.meta.url).href, len: 5.2, notes: [50, 53, 57, 60, 64, 67, 71], gain: 2.4 },
  kalimba: { url: new URL('./samples/kalimba.mp3', import.meta.url).href, len: 1.8, notes: [53, 57, 61, 65, 69, 73, 77, 81, 85, 89], gain: 1.25 },
  rhodes: { url: new URL('./samples/rhodes.mp3', import.meta.url).href, len: 2.6, notes: [52, 57, 62, 67, 72, 77, 82], gain: 1.45 },
  vibes: { url: new URL('./samples/vibes.mp3', import.meta.url).href, len: 2.8, notes: [68, 73, 78, 83, 88], gain: 1.1 },
  bass: { url: new URL('./samples/bass.mp3', import.meta.url).href, len: 2.2, notes: [33, 38, 43, 48], gain: 1.5 },
} satisfies Record<string, Bank>;
type Voice = keyof typeof BANKS;
/** 下載順序：首頁曲與音效用得到的排前面 */
const ORDER: Voice[] = ['kalimba', 'rhodes', 'bass', 'strings', 'vibes', 'guitar', 'piano'];
type Wave = OscillatorType | PeriodicWave;
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
/** 旋律下方至少小三度的和弦音，用來配第二部 */
const under = (m: number, c: number[]) => { let n = m - 3; while (!c.some(x => (x - n) % 12 === 0)) n--; return n; };

/** 一首歌一組匯流排；換歌時整組淡出後拆掉，殘音不會跟新歌打架 */
interface Deck { out: GainNode; rev: GainNode; dry: GainNode; wet: GainNode; lead: GainNode; pad: BiquadFilterNode; duck: GainNode; echo: DelayNode; bed: AudioBufferSourceNode | null; bedGain: GainNode | null; end: number; /** 破音音箱：[節奏吉他, 主奏] */ amp?: [GainNode, GainNode] }
/** 殘響與雜訊的內容只跟取樣率有關：開場後趁空檔一小塊一小塊算好，第一次點擊不必等 */
interface Room { ir: Float32Array<ArrayBuffer>[]; noise: Float32Array<ArrayBuffer> }
function* brew(sr: number): Generator<void, Room> {
  const full = Math.floor(sr * 2.6), len = Math.floor(sr * 1.8), end = sr * 0.05, r = rng(9), ir = [new Float32Array(len), new Float32Array(len)], noise = new Float32Array(sr * 2.3);
  for (const d of ir) { let lp = 0; for (let i = 0; i < len; i++) { if (!(i & 4095)) yield; const u = i / full; lp += (r() * 2 - 1 - lp) * (0.55 - u * 0.45); d[i] = lp * (1 - u) ** 3.2 * Math.min(1, (len - i) / end); } }
  for (let i = 0; i < noise.length; i++) { if (!(i & 4095)) yield; noise[i] = r() * 2 - 1; }
  return { ir, noise };
}
/** 排程當下的一格 */
interface Q { s: number; k: number; bar: number; t: number; six: number; x: number; b: Bar; c: number[]; r: () => number; part: number; mode: Mode; note: number; dur: number; /** Boss 曲的階段與是不是 remix */ ph: Phase; rx: boolean }

export class Sound {
  ctx: BaseAudioContext | null = null;
  private master!: GainNode; private music!: GainNode; private musicRev!: GainNode; private sfx!: GainNode; private sfxWet!: GainNode; private sfxDelay!: DelayNode;
  private duck!: GainNode; private sfxRev!: GainNode; private rev!: GainNode; private noise!: AudioBuffer;
  private pulse!: PeriodicWave; private square!: PeriodicWave; private felt!: PeriodicWave; private pipe!: PeriodicWave;
  private samples = new Map<Voice, AudioBuffer[]>(); private waitUntil = 0;
  /** 取樣載入完成（個別檔案失敗就用後備音色）；離線算圖要先等它 */
  ready: Promise<void> = Promise.resolve();
  private deck!: Deck; private dying: Deck[] = [];
  private id: TrackId | 'home' = 'home'; private song: Song = SONGS.home;
  private step = 0; private next = 0;
  /** Boss 曲：目前的階段、要換去的階段、這個階段從第幾格開始 */
  private phase: Phase = 0; private want: Phase = 0; private base = 0;
  private intensity = 0; private level = 0;
  /** 已排程的和弦時間軸，音效據此查「現在正在響」的和弦 */
  private chords: { t: number; c: number[] }[] = [];
  musicVol = 0.7; sfxVol = 0.8;

  private bytes = new Map<Voice, Promise<ArrayBuffer | null>>(); private full = false;
  /** 依 ORDER 一個接一個下載，首頁曲用到的先到；開場後就先抓，使用者第一次點擊時只剩解碼 */
  preload(): Promise<unknown> {
    let last: Promise<unknown> = Promise.resolve(); if (this.full) return last;
    for (const k of ORDER) { const go = last; let p = this.bytes.get(k); if (!p) this.bytes.set(k, p = go.then(() => fetch(BANKS[k].url, { priority: 'low' })).then(r => (r.ok ? r.arrayBuffer() : null)).catch(() => null)); last = p; }
    return last;
  }
  /** 到一個解一個，依格子切開；mp3 前端延遲各瀏覽器不同，所以從實際起音處切 */
  private async load(ctx: BaseAudioContext) {
    void this.preload();
    await Promise.all(ORDER.map(async k => {
      const data = await this.bytes.get(k); if (!data) return;
      try {
        const { len, notes } = BANKS[k], all = await ctx.decodeAudioData(data), d = all.getChannelData(0), sr = all.sampleRate;
        this.samples.set(k, notes.map((_, i) => {
          let a = Math.floor(i * len * sr); const limit = a + Math.floor(0.14 * sr);
          while (a < limit && Math.abs(d[a]) < 0.004) a++;
          const part = d.subarray(a, Math.max(a + 1, Math.min(d.length, Math.floor(((i + 1) * len - 0.02) * sr)))), b = ctx.createBuffer(1, part.length, sr);
          b.getChannelData(0).set(part); return b;
        }));
      } catch { /* 解不開就用後備音色 */ }
    }));
    this.full = true; this.bytes.clear(); this.waitUntil = 0;
  }

  /** 必須在使用者手勢內呼叫 */
  unlock() {
    if (!this.ctx) { try { this.open(this.early ??= this.make()); } catch { return; } } // 還沒準備好就點了，照舊當場建
    this.opened = true;
    const c = this.ctx as AudioContext;
    if (c.state !== 'running') void c.resume().catch(() => {});
  }
  private early?: AudioContext; private opened = false; private room?: Room; private brewing?: Generator<void, Room>;
  private make() { const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext; return new AC({ latencyHint: 'interactive' }); }
  private open(c: AudioContext) { if (this.ctx) return; this.attach(c); window.setInterval(() => this.pump(), 60); }
  /** 開場後趁空檔把音訊引擎建好，停在暫停狀態；手勢裡只剩 resume */
  prepare() {
    if (this.ctx || this.early) return;
    let c: AudioContext; try { c = this.early = this.make(); } catch { return; }
    void c.suspend().catch(() => {}); // 有的瀏覽器會放行自動播放，沒點之前一樣不出聲
    const it = this.brewing = brew(c.sampleRate);
    const go = () => { if (this.ctx) return; const t = performance.now(); while (!this.room && performance.now() - t < 3) { const x = it.next(); if (x.done) this.room = x.value; } setTimeout(this.room ? () => this.open(c) : go, 12); };
    go();
  }
  suspend() { const c = this.ctx as AudioContext | null; if (c?.state === 'running') void c.suspend(); }
  resume() { const c = this.ctx as AudioContext | null; if (c && this.opened && c.state !== 'running') void c.resume().catch(() => {}); }

  private gain(v: number, ...to: AudioNode[]) { const n = this.ctx!.createGain(); n.gain.value = v; for (const x of to) n.connect(x); return n; }
  private echo(beat: number, ...to: AudioNode[]) {
    const c = this.ctx!, dl = c.createDelay(1.5), lp = c.createBiquadFilter(), fb = this.gain(0.34, dl);
    lp.type = 'lowpass'; lp.frequency.value = 2400; dl.delayTime.value = Math.min(1.4, beat * 0.75);
    dl.connect(lp); lp.connect(fb); for (const x of to) lp.connect(x); return dl;
  }

  attach(ctx: BaseAudioContext) {
    this.ctx = ctx;
    const lim = ctx.createDynamicsCompressor();
    // 只當保險絲：平常碰不到，起伏才不會被壓平
    lim.threshold.value = -5; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.12; lim.knee.value = 2;
    // 壓縮器來不及擋的瞬間尖峰用軟削波收在 0.82 以內；0.55 以下完全線性
    const clip = ctx.createWaveShaper(), cv = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) { const x = i / 512 - 1, a = Math.abs(x); cv[i] = a < 0.55 ? x : Math.sign(x) * (0.55 + 0.27 * Math.tanh((a - 0.55) / 0.27)); }
    clip.curve = cv; lim.connect(clip); clip.connect(ctx.destination);
    this.master = this.gain(0.9, lim);
    this.duck = this.gain(1, this.master);
    // 平常走 air 直通；沒心時換成 sea 低通那一路，聲音像沉到水裡
    const bath = (to: AudioNode) => { const out = this.gain(1, to), lp = ctx.createBiquadFilter(), air = this.gain(1, out), sea = this.gain(0, out); lp.type = 'lowpass'; lp.frequency.value = 300; lp.Q.value = 0.5; lp.connect(sea); this.baths.push([air, sea]); return { out, air, lp }; };
    const dry = bath(this.duck); this.music = this.gain(this.musicVol * 0.62, dry.air, dry.lp);
    this.sfx = this.gain(this.sfxVol, this.master);
    this.scope = ctx.createAnalyser(); this.scope.fftSize = 2048; this.scope.smoothingTimeConstant = 0.52; /* 一秒取樣三十次，餘韻長度跟原本六十次 0.72 一樣 */ dry.out.connect(this.scope);

    const len = Math.floor(ctx.sampleRate * 1.8), ir = ctx.createBuffer(2, len, ctx.sampleRate), it = this.brewing ?? brew(ctx.sampleRate);
    while (!this.room) { const x = it.next(); if (x.done) this.room = x.value; }
    const room = this.room; this.room = this.brewing = undefined;
    room.ir.forEach((d, c) => ir.copyToChannel(d, c));
    const conv = ctx.createConvolver(); conv.buffer = ir; conv.connect(this.master);
    this.rev = this.gain(0.42 * Math.sqrt(2.6 / 1.8), conv);
    const wet = bath(this.rev); this.musicRev = this.gain(this.musicVol * 0.62, wet.air, wet.lp);
    this.sfxRev = this.gain(this.sfxVol * 1.25, this.rev);
    this.sfxDelay = this.echo(0.5, this.sfx, this.gain(0.4, this.sfxRev));
    this.sfxWet = this.gain(1, this.sfx, this.gain(0.35, this.sfxRev), this.gain(0.13, this.sfxDelay));

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2.3, ctx.sampleRate);
    this.noise.copyToChannel(room.noise, 0);
    // 自訂波形：高次諧波先削掉，一顆振盪器就有個性又不刺耳
    const wave = (n: number, f: (i: number) => number) => { const im = new Float32Array(n + 1); for (let i = 1; i <= n; i++) im[i] = f(i); return ctx.createPeriodicWave(new Float32Array(n + 1), im); };
    this.pulse = wave(12, i => Math.sin(i * Math.PI * 0.25) / i * (1 - i / 15));
    this.square = wave(9, i => i % 2 ? (1 - i / 12) / i : 0);
    this.pipe = wave(8, i => [1, 0.62, 0.3, 0.42, 0.06, 0.2, 0.03, 0.2][i - 1]);
    this.felt = wave(6, i => [1, 0.42, 0.2, 0.09, 0.05, 0.02][i - 1]);
    this.waitUntil = ctx.currentTime + 4; this.ready = this.load(ctx);
    this.start(ctx.currentTime + 0.12);
  }

  private scope?: AnalyserNode; private spec = new Float32Array(1024);
  /** 只看配樂的頻譜，由低到高寫進 out，0..1；已扣掉音量大小，沒聲音時全為 0 */
  spectrum(out: number[]) {
    const c = this.ctx as AudioContext | null;
    if (!c || !this.scope || c.state !== 'running' || this.musicVol < 0.005) { out.fill(0); return; }
    this.scope.getFloatFrequencyData(this.spec);
    const hz = c.sampleRate / 2048, up = -20 * Math.log10(this.musicVol);
    for (let i = 0; i < out.length; i++) {
      const lo = 70 * 45 ** (i / out.length), hi = 70 * 45 ** ((i + 1) / out.length), a = Math.max(1, Math.round(lo / hz)), b = Math.max(a + 1, Math.round(hi / hz));
      let m = -200; for (let k = a; k < b; k++) m = Math.max(m, this.spec[k]);
      // 高頻天生較弱，每高八度補一點
      out[i] = Math.max(0, Math.min(1, (m + up + Math.log2(lo / 70) * 4.2 + 70) / 46));
    }
  }
  volumes(music: number, sfx: number) {
    this.musicVol = music; this.sfxVol = sfx;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const n of [this.music, this.musicRev]) { n.gain.cancelScheduledValues(t); n.gain.setTargetAtTime(music * 0.62, t, 0.08); }
    this.sfx.gain.setTargetAtTime(sfx, t, 0.03); this.sfxWet.gain.setTargetAtTime(sfx > 0.001 ? 1 : 0, t, 0.03); this.sfxRev.gain.setTargetAtTime(sfx * 1.25, t, 0.03);
  }
  /** 換歌並交叉淡化；soft 為 true 時淡得更慢，且新歌接續目前的層次而不從頭堆疊 */
  play(id: TrackId | 'home', soft = false) {
    this.want = 0; if (id === this.id) return;
    this.phase = 0; this.id = id; this.song = SONGS[id]; if (!soft) this.intensity = 0;
    if (!this.ctx) return;
    const t = this.ctx.currentTime, d = this.deck, fade = soft ? 1.4 : 0.6;
    for (const g of [d.out.gain, d.rev.gain]) { g.cancelScheduledValues(t); g.setTargetAtTime(0, t, fade / 6); }
    d.end = t + fade + 0.1; d.bed?.stop(d.end); this.dying.push(d);
    this.start(t + 0.1); this.pump();
  }
  setIntensity(v: number) { this.level = v; }
  /** Boss 曲換階段：等到下一小節線才換，拍子不斷。非 Boss 曲沒有作用 */
  setPhase(n: Phase) { if (!this.song.phases) return; this.want = n; if (!this.step) this.phase = n; }
  /** Boss 曲目前要進的階段 */
  get stage() { return this.want; }
  // ── 核心戰：照譜面給的小節表播，不走 form ──
  private script: { lead: Play[]; body: Play[]; from: number; at: number; /** 沒有聲音可對時，自己數 */ own: number } | null = null;
  /** 從下一個小節線起重複播 lead；go 之後才進 body。body 播完又回到 lead */
  duel(lead: Play[], body: Play[]) {
    const S = this.song.steps, live = !!this.ctx && this.opened && (this.ctx as AudioContext).state === 'running';
    this.script = { lead, body, from: live ? Math.ceil(this.step / S) * S : 0, at: Infinity, own: live ? 0 : performance.now() }; this.leadTo(1);
  }
  /** 預備拍放完這一輪就開打，至少留 min 小節 */
  go(min = 1) { const q = this.script; if (!q) return; const L = q.lead.length * this.song.steps, now = q.own ? this.place().lead : this.step - q.from; q.at = q.from + Math.max(1, Math.ceil((now + min * this.song.steps) / L)) * L; }
  endDuel() { if (this.script) { this.script = null; this.leadTo(1); } }
  /** 現在聽到第幾格：lead 從預備拍開頭算，body 從譜面開頭算（還沒 go 是負無限大） */
  place() {
    const q = this.script; if (!q) return { lead: 0, body: -Infinity };
    const s = q.own ? (performance.now() - q.own) / 15000 * this.song.bpm : this.beats() * 4; return { lead: s - q.from, body: s - q.at };
  }
  /** 旋律是玩家打出來的：打中開到滿，漏掉就悶下去，直到下一次打中 */
  leadTo(v: number) { if (!this.ctx) return; const g = this.deck.lead.gain, t = this.ctx.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(v, t, 0.012); }
  get tune(): Tune { return this.song; }
  private baths: [GainNode, GainNode][] = [];
  /** 沉到水裡、浮上來：愛心用完時配樂變悶，續玩時一下子變亮 */
  sink(on: boolean) {
    if (!this.ctx) return; const t = this.now;
    for (const [air, sea] of this.baths) for (const [n, v] of [[air, on ? 0 : 1], [sea, on ? 1.35 : 0]] as const) { n.gain.cancelScheduledValues(t); n.gain.setTargetAtTime(v, t, on ? 0.16 : 0.07); }
  }
  /** 打爆核心的瞬間配樂全靜，過關旋律在安靜裡響完才從最輕的層次回來。放在總音量上，拍子照走 */
  hush() {
    if (!this.ctx) return; const t = this.now; this.level = this.intensity = 0;
    for (const n of [this.music, this.musicRev]) { n.gain.cancelScheduledValues(t); n.gain.setTargetAtTime(0, t, 0.015); n.gain.setTargetAtTime(this.musicVol * 0.62, t + 1.9, 0.5); }
  }
  /** 換關或回首頁：解除上面兩種狀態 */
  clear() { this.sink(false); this.volumes(this.musicVol, this.sfxVol); }
  /** 離「至少 min 毫秒後的下一拍」還有幾毫秒，再提早 lead；沒有聲音時回傳 null */
  toBeat(min: number, lead = 0) {
    if (!this.ctx || this.musicVol <= 0.001 || (this.ctx as AudioContext).state !== 'running') return null;
    const T = 60000 / this.song.bpm; let ms = (1 - this.beat()) * T - lead; while (ms < min) ms += T; return ms;
  }
  /** 正在播的曲子 */
  get track() { return this.id; }
  get bpm() { return this.song.bpm; }
  /** 這首歌開頭到現在的拍數（含小數），已扣掉輸出延遲；掉格也不會走鐘 */
  beats() { if (!this.ctx) return 0; const now = this.ctx.currentTime - ((this.ctx as AudioContext).outputLatency || 0); return this.step / 4 + (now - this.next) / (60 / this.song.bpm); }
  /** 目前拍子內的相位 0..1，給畫面跟拍 */
  beat() { const p = this.beats(); return p - Math.floor(p); }

  /** 建立新歌的匯流排，從 t 開始排程 */
  private start(t: number) {
    const c = this.ctx!, { bpm, echo, vol } = this.song, beat = 60 / bpm;
    const out = this.gain(vol[0] * 0.3, this.music), rev = this.gain(vol[0] * 0.3, this.musicRev), dl = this.echo(beat, out, rev);
    const duck = this.gain(1, out, this.gain(1.1, rev)), pad = c.createBiquadFilter();
    pad.type = 'lowpass'; pad.frequency.value = 700; pad.Q.value = 0.4; pad.connect(duck);
    const deck: Deck = { out, rev, duck, pad, echo: dl, end: 0, dry: this.gain(1, out), wet: this.gain(1, out, this.gain(0.7, rev)), lead: this.gain(1, out, this.gain(0.8, rev), this.gain(echo * 0.26, dl)), bed: null, bedGain: null };
    if (this.id === 'rain' || this.id === 'rain_r') {
      // 雨聲：很輕的濾波噪音底
      const s = c.createBufferSource(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter();
      s.buffer = this.noise; s.loop = true; s.playbackRate.value = 0.8; hp.type = 'highpass'; hp.frequency.value = 900; lp.type = 'lowpass'; lp.frequency.value = 4200;
      s.connect(hp); hp.connect(lp); lp.connect(deck.bedGain = this.gain(0.014, out)); s.start(t); deck.bed = s;
    }
    if (this.id === 'boss' || this.id === 'boss_r') {
      const cv = new Float32Array(1025); for (let i = 0; i < 1025; i++) cv[i] = Math.tanh((i / 512 - 1) * 3.2) * 0.5;
      const amp = (gain: number, cut: number, ...to: AudioNode[]) => { const ws = c.createWaveShaper(), hp = c.createBiquadFilter(), box = c.createBiquadFilter(); ws.curve = cv; ws.oversample = '2x'; hp.type = 'highpass'; hp.frequency.value = 90; box.type = 'lowpass'; box.frequency.value = cut; box.Q.value = 0.8; ws.connect(hp); hp.connect(box); for (const n of to) box.connect(n); return this.gain(gain, ws); };
      deck.amp = [amp(3, 2300, this.gain(0.2, deck.dry)), amp(4, 3200, this.gain(0.3, deck.lead))];
    }
    this.deck = deck; this.step = this.base = 0; this.next = t; this.script = null;
    this.sfxDelay.delayTime.setTargetAtTime(Math.min(1.4, beat * 0.75), t, 0.05);
    // 舊歌還沒響的和弦作廢
    this.chords = this.chords.filter(x => x.t < t); this.chords.push({ t: this.chords.length ? t : 0, c: this.song.parts[this.song.form[0][0]][0].c });
  }
  /** 時間 t 正在響的和弦的第 i 個和弦音，由低往上爬 */
  private tone(i: number, t = this.now) {
    let c = this.chords[0].c; for (const x of this.chords) if (x.t <= t) c = x.c;
    const pc = new Set(c.map(n => n % 12)), out: number[] = [];
    for (let m = 64; out.length <= i; m++) if (pc.has(m % 12)) out.push(m);
    return out[Math.max(0, i)];
  }

  /** 往前排程；離線算圖測試時傳入結束時間 */
  pump(until?: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (until === undefined) { if (!this.opened || (this.ctx as AudioContext).state !== 'running') return; if (this.next < now - 0.3) this.next = now + 0.05; }
    if (now < this.waitUntil) { this.next = Math.max(this.next, now + 0.08); return; }
    this.dying = this.dying.filter(d => { if (d.end > now) return true; d.out.disconnect(); d.rev.disconnect(); d.echo.disconnect(); return false; });
    while (this.chords.length > 1 && this.chords[1].t <= now) this.chords.shift();
    const end = until ?? now + 0.6, six = 60 / this.song.bpm / 4;
    while (this.next < end) {
      this.intensity += (this.level - this.intensity) * 0.06;
      this.tick(this.step, this.next + (this.step % 2 ? six * this.song.swing : 0), six);
      this.step++; this.next += six;
    }
  }

  private tick(s: number, t: number, six: number) {
    const { steps, parts, phases, vols, seed, vol } = this.song, k = s % steps, q0 = this.script, plan = q0 && s >= q0.from ? (s >= q0.at ? q0.body[(s - q0.at) / steps | 0] : undefined) ?? q0.lead[((s - q0.from) / steps | 0) % q0.lead.length] : null;
    if (plan) { this.phase = this.want = plan.ph; this.base = s - k; } // 核心戰：階段由小節表決定
    const up2 = this.want > this.phase, fresh = !k && this.want !== this.phase; if (fresh) { this.phase = this.want; this.base = s; }
    const ph = this.phase, form = phases?.[ph] ?? this.song.form, bars = Math.floor((s - this.base) / steps);
    const [part, mode, up = 0] = plan ? [plan.part, plan.mode, plan.up] : form[Math.floor(bars / 8) % form.length], bar = plan ? plan.bar : bars % 8, d = this.deck; let b = parts[part][bar];
    if (up) { const h = (c: number[]) => c.map(n => n + up); b = { c: h(b.c), b: b.b + up, m: b.m.map(([p, n]) => [p, n + up]), ...(b.half && { half: { c: h(b.half.c), b: b.half.b + up } }) }; }
    // 樂段起伏：旋律休息或降八度時，整個編曲跟著退一步；每八小節內也有呼吸
    const x = phases ? [0.3 + this.intensity * 0.2, 0.55 + this.intensity * 0.2, 0.85 + this.intensity * 0.15][ph] * (mode === 2 ? 0.6 : 1) : (this.id.endsWith('_r') ? 0.3 + this.intensity * 0.7 : this.intensity) * [1, 1, 0.55, 0.7][mode] * (bar < 2 ? 0.88 : 1), arc = [0.86, 0.92, 0.98, 1.02, 0.96, 1.04, 1.06, 0.84][bar];
    if (k === 0) {
      if (s) this.chords.push({ t, c: b.c });
      if (b.half) this.chords.push({ t: t + six * steps / 2, c: b.half.c });
      const v = vols ? vols[ph] * (0.9 + this.intensity * 0.1) : vol[0] + (vol[1] - vol[0]) * x;
      for (const g of [d.out.gain, d.rev.gain]) g.setTargetAtTime(v * arc, t, s && !fresh ? 0.7 : 0.08);
    }
    if (this.musicVol <= 0.001) return;
    const now = b.half && k >= steps / 2 ? { ...b, ...b.half } : b;
    const i = b.m.findIndex(m => m[0] === k), hit = i >= 0 && (mode !== 2 || !!plan); // 核心戰的休息段照樣有旋律可以打
    const q: Q = {
      s, k, bar, t, six, x, b: now, c: now.c, r: rng(seed * 977 + s * 13), part, mode,
      note: hit ? b.m[i][1] - (mode === 3 ? 12 : 0) : 0, dur: hit ? ((b.m[i + 1]?.[0] ?? steps) - k) * six : 0, ph, rx: this.id.endsWith('_r'),
    };
    if (phases) {
      if (up2 && !fresh && !plan && k >= steps - 4) { this.bridge(q); return; }
      if (fresh && ph) this.land(q);
      this[this.id.replace('_r', '') as BossId](q); return;
    }
    if (this.id === 'home') this.noon(q, true); else this[this.id as SongId | `${SongId}_r`](q);
  }

  // ── 編曲：每首歌一個函式，x 越高層次越多 ──
  private noon({ k, bar, t, six, x, b, c, r, mode, note, s }: Q, home = false) {
    const d = this.deck;
    if (k === 0) { d.pad.frequency.setTargetAtTime(520 + x * 800, t, 1.4); c.forEach((n, i) => this.pad(n, t + i * 0.03, six * 16)); }
    // 電鋼琴切分伴奏
    const comp = home ? [0] : x < 0.35 ? [0, 10] : bar % 2 ? [0, 6, 10] : [0, 7, 12];
    if (comp.includes(k)) c.forEach((n, i) => this.keys(n + (n < 55 ? 12 : 0), t + i * 0.012, (k ? 0.034 : 0.05) * (0.9 + r() * 0.2), six * (k ? 3 : 6), (i - 1.5) * 0.25));
    if (note && (!home || k % 4 === 0 || r() > 0.5)) {
      this.kalimba(note, t + r() * 0.006, k % 4 ? 0.14 : 0.18, 0.12, d.lead);
      if (mode === 1 && k % 8 === 0 && x > 0.3) this.kalimba(under(note, c), t + 0.02, 0.07, -0.3, d.lead);
    }
    // 分散和弦在後半段補滿空隙
    if ((x > 0.5 || mode === 2) && k % 2 === 0 && !note) this.kalimba(c[[0, 2, 1, 3][(k >> 1) % 4]] + 12, t, 0.045 + r() * 0.015, k % 4 ? -0.55 : 0.55, d.wet);
    if (home) return;
    if (k === 0 || k === 10 || (k === 7 && bar % 2)) this.bass(b.b + (k === 7 ? 12 : 0), t, six * (k === 0 ? 6 : 4), 0.17 + 0.06 * x);
    if (x > 0.2) { if (k === 0 || k === 8 || (k === 11 && bar % 2)) this.kick(t, 0.26); if (k === 4 || k === 12) this.snare(t, 0.05 + x * 0.04); }
    if (x > 0.4 && k % 2 === 0) this.hat(t, (k % 4 === 2 ? 0.036 : 0.016) * (0.7 + r() * 0.5));
    if (x > 0.6 && (k === 7 || k === 15) && r() > 0.6) this.snare(t, 0.018);
    if (x > 0.2 && bar === 7 && k >= 13) this.snare(t, 0.03 + (k - 13) * 0.014);
    if (x > 0.5 && bar === 0 && k === 0 && s) this.nz(t, 1.1, 0.02, 'highpass', 6500, 0.4, d.wet, 0.01);
  }

  private edge({ k, bar, t, six, x, b, c, r, mode, note, dur }: Q) {
    const d = this.deck, last = bar === 7;
    if (k === 0) { d.pad.frequency.setTargetAtTime(380 + x * 700 + (bar % 4) * 60, t, 1); c.slice(0, 3).forEach((n, i) => this.pad(n, t + i * 0.02, six * 16)); }
    // 撥弦頑固音型：一直往前走的時鐘
    if (k % 2 === 0 && (x > 0.5 || k % 8 !== 6)) this.pizz(c[[0, 2, 1, 2, 3, 2, 1, 2][k >> 1]] + (c[0] < 55 ? 12 : 0), t, (k % 8 ? 0.075 : 0.11) * (0.85 + r() * 0.3), k % 4 ? 0.35 : -0.35);
    if (note) {
      this.kalimba(note, t, k % 4 ? 0.13 : 0.17, 0.1, d.lead);
      if (x > 0.45 || mode === 3) this.blow(note - (mode === 3 ? 0 : 12), t, dur * 0.9, 0.045, d.lead);
      if (mode === 1 && k % 8 === 0) this.kalimba(under(note, c), t + 0.015, 0.08, -0.3, d.lead);
    }
    if ([0, 3, 6, 8, 11, 14].includes(k) && (x > 0.15 || k % 8 === 0)) this.synthBass(b.b + (k === 14 ? 12 : 0), t, six * 1.7, 0.13 + 0.05 * x, 420 + x * 260);
    if (x > 0.2) { if (k === 0 || k === 10 || (k === 3 && bar % 2)) this.kick(t, 0.22); if (k === 8) this.snare(t, 0.075 + x * 0.03); }
    // 滴、答
    if (x > 0.35 && k % 4 === 0) this.wood(t, k % 8 ? 1350 : 1800, 0.03);
    if (x > 0.5 && k % 2 === 0) this.hat(t, k % 4 ? 0.03 : 0.014);
    if (x > 0.25 && last && k >= 10 && k % 2 === 0) this.tom(t, 150 - (k - 10) * 12, 0.16);
  }

  private pixel({ k, bar, t, six, x, b, c, mode, note, dur, part }: Q) {
    const d = this.deck, full = x > 0.3;
    // 快速琶音就是晶片機的和弦
    if (full || k % 2 === 0) this.chip(this.square, c[(part ? [3, 2, 1, 0] : [0, 1, 2, 3])[(full ? k : k >> 1) % 4]] + 12 + (k % 8 > 3 && x > 0.6 ? 12 : 0), t, six * 0.8, 0.032 + x * 0.008, k % 2 ? 0.4 : -0.4, d.wet);
    if (note) {
      this.chip(this.pulse, note - 12, t, Math.min(dur * 0.85, six * 5), 0.115, 0, d.lead, dur >= six * 4);
      if (mode === 1) this.chip(this.square, under(note, c) - 12, t, Math.min(dur * 0.8, six * 4), 0.055, 0.3, d.lead);
      if (x > 0.7 && k % 8 === 0) this.chip(this.square, note, t, six * 1.5, 0.03, -0.3, d.lead);
    }
    // 三角波低音跳八度
    if (k % 2 === 0 && (full || k % 8 === 0 || k === 6)) this.oldTriBass(b.b + (k % 4 === 2 ? 12 : 0), t, six * (full ? 1.6 : 3), 0.13);
    if (k === 0 && x > 0.4) c.slice(1).forEach(n => this.oldPad(n, t, six * 16, 0.03));
    if (x > 0.2) {
      if (k === 0 || k === 8 || (k === 6 && bar % 2) || (k === 14 && bar % 4 === 1)) this.kick(t, 0.28, 170, 55, 0.14);
      if (k === 4 || k === 12) this.nz(t, 0.11, 0.09, 'bandpass', 1900, 0.5, d.dry);
    }
    if (x > 0.4 && k % 4 === 2) this.hat(t, 0.035);
    if (x > 0.7 && k % 2) this.hat(t, 0.011);
    if (x > 0.3 && bar === 7 && k >= 12) this.nz(t, 0.06, 0.04 + (k - 12) * 0.015, 'bandpass', 1400 + (k - 12) * 350, 0.6, d.dry);
    if (bar === 3 && k === 14) [0, 1, 2].forEach(i => this.chip(this.square, c[i + 1] + 24, t + i * six * 0.66, six * 0.6, 0.03, 0, d.lead));
  }

  private drive({ k, bar, t, six, x, b, c, mode, note, dur, part }: Q) {
    const d = this.deck;
    if (k === 0) { d.pad.frequency.setTargetAtTime(750 + x * 1300 + (part ? 300 : 0), t, 1.2); c.forEach(n => this.oldPad(n, t, six * 16, 0.05, true)); }
    // 八分音符低音：引擎一直在轉
    if (k % 2 === 0) this.oldSynthBass(b.b + (k === 14 && bar % 2 ? 12 : 0), t, six * 1.6, (k % 4 ? 0.12 : 0.15) + 0.04 * x, 480 + x * 700 + (k % 8 ? 0 : 200));
    if (note) {
      this.saw(note, t, dur * 0.92, 0.055, d.lead);
      if (mode === 1) this.saw(under(note, c), t, dur * 0.85, 0.028, d.lead);
    } else if (mode === 2 && k % 2 === 0) this.chip(this.square, c[[0, 2, 3, 2, 1, 2, 3, 1][k >> 1]] + 12, t, six * 1.5, 0.05, k % 4 ? 0.4 : -0.4, d.lead);
    if (x > 0.55) this.chip(this.pulse, c[[0, 1, 2, 3, 2, 1][k % 6]] + 12, t, six * 0.7, 0.017, k % 2 ? 0.6 : -0.6, d.wet);
    if (x > 0.2) {
      if (k === 0 || k === 8 || (x > 0.6 && k % 4 === 0) || (k === 10 && bar % 2)) this.kick(t, 0.32, 150, 48, 0.2);
      if (k === 4 || k === 12) this.gated(t, 0.075 + x * 0.045);
      // 側鏈：大鼓一下，和弦墊讓開
      if (k % 4 === 0) { d.duck.gain.setTargetAtTime(1 - x * 0.5, t, 0.012); d.duck.gain.setTargetAtTime(1, t + 0.09, 0.1); }
    }
    if (x > 0.4 && k % 4 === 2) this.hat(t, 0.04);
    if (x > 0.7 && k % 2) this.hat(t, 0.012);
    if (x > 0.25 && bar === 7 && [8, 10, 12, 13, 14].includes(k)) this.tom(t, 210 - (k - 8) * 17, 0.2);
    if (x > 0.3 && bar === 7 && k === 0) this.nz(t, six * 15, 0.03, 'bandpass', 900, 0.7, d.wet, six * 13).frequency.exponentialRampToValueAtTime(5000, t + six * 15);
  }

  private rain({ k, bar, t, six, x, b, c, r, mode, note, dur }: Q) {
    const d = this.deck, h = () => t + r() * 0.018;
    if (k === 0) d.bedGain!.gain.setTargetAtTime(0.011 + r() * 0.008, t, 1.5);
    // 左手：低音落在第一拍，二、三拍輕輕補和弦；層次高時改成流動的分解和弦
    if (k === 0) this.piano(b.b, h(), 0.17, 3.4, -0.3);
    else if (x > 0.35 ? k % 2 === 0 : k % 4 === 0) {
      if (x > 0.35) this.piano(c[[0, 1, 2, 3, 2, 1][k >> 1]], h(), 0.065 + r() * 0.015, 1.3, -0.15);
      else c.slice(1).forEach(n => this.piano(n, h(), 0.05, 1.8, -0.1));
    }
    if (note) {
      this.piano(note, h(), (k ? 0.15 : 0.2) * (0.92 + r() * 0.16), Math.max(1.8, dur * 2), 0.2, d.lead);
      if (mode === 1 && k === 0) this.piano(under(note, c), h(), 0.09, 1.6, 0.1, d.lead);
      if (x > 0.75 && k % 4 === 0) this.glass(note + (note < 80 ? 12 : 0), t + six * 2, 0.022, 1.2, -0.4, d.lead);
    } else if (mode === 2 && k % 4 === 0) this.piano(c[[3, 1, 2][k >> 2]] + 12, h(), 0.12, 1.6, 0.2, d.lead);
    if (k === 0) { d.pad.frequency.setTargetAtTime(450 + x * 650, t, 1.5); c.forEach(n => this.pad(n, t, six * 12, 0.022 + x * 0.028)); }
    if (x > 0.6 && k === 0) this.bass(b.b, t, six * 11, 0.1);
    if (x > 0.5 && (k === 4 || k === 8)) this.nz(t, 0.16, 0.02 + x * 0.012, 'bandpass', 3400, 0.5, d.wet, 0.05);
    // 零星雨滴，仍然落在和弦音上
    if (r() < 0.1 + (bar === 7 ? 0.1 : 0)) this.osc('sine', hz(c[Math.floor(r() * 4)] + 36), t, t + 0.12, this.env(0.012, t, 0.002, 0.09, this.panned(r() * 1.6 - 0.8, d.lead)));
  }

  private bazaar({ k, bar, t, six, x, b, c, r, mode, note, dur, s }: Q) {
    const d = this.deck, last = bar === 7;
    if (note) {
      this.marimba(note - 12, t, k % 4 ? 0.2 : 0.26, 0.1, d.lead);
      // 倚音與滾奏：夜市攤位的熱鬧感
      if (k === 0 && bar % 2 === 0) this.marimba(under(note, c) - 12, t - six * 0.38, 0.1, 0.1, d.lead);
      if (x > 0.45 && dur >= six * 4) this.marimba(note - 12, t + 3 * six, 0.07, 0.2, d.lead);
      if (mode === 1) this.marimba(under(note, c) - 12, t + 0.008, 0.12, -0.25, d.lead);
      if (x > 0.7 && k % 8 === 0) this.pluck(note, t, 0.05, 0.4, d.lead);
    } else if (mode === 2 && [0, 3, 6, 8, 10, 12].includes(k)) this.marimba(c[[0, 2, 3, 1, 2, 3][[0, 3, 6, 8, 10, 12].indexOf(k)]], t, 0.2, 0.1, d.lead);
    if (k % 4 === 2) c.slice(1).forEach((n, i) => this.pluck(n, t + i * 0.009, 0.05 + x * 0.015, -0.35));
    if ([0, 6, 8, 14].includes(k)) this.triBass(b.b + (k === 6 ? 7 : k === 14 ? 12 : 0), t, six * 1.8, k % 8 ? 0.11 : 0.15);
    // 手風琴般的簧片和弦，在後半拍喘氣
    if (x > 0.3 && (k === 0 || k === 8)) c.slice(1).forEach(n => this.blow(n, t, six * 6, 0.02 + x * 0.02, d.wet));
    // 木魚敲三二響棒，是這首歌的招牌
    if ((bar % 2 ? [2, 4, 8, 11, 14] : [0, 3, 6, 10, 12]).includes(k)) this.wood(t, k % 4 ? 1020 : 1280, 0.05 + x * 0.03);
    if (x > 0.2) {
      if (k === 0 || k === 8 || k === 11) this.tom(t, k === 11 ? 125 : 95, 0.14);
      if (k === 4 || k === 12 || (k === 7 && r() > 0.5)) { this.tom(t, 270, k === 7 ? 0.05 : 0.1, 0.09); this.nz(t, 0.05, 0.05, 'bandpass', 1500, 0.8, d.dry); }
    }
    if (x > 0.4 && k % 2 === 0) this.hat(t, (k % 4 === 2 ? 0.03 : 0.012) * (0.8 + r() * 0.4));
    if (x > 0.7 && (k === 4 || k === 12)) for (const e of [0, 0.011, 0.022]) this.nz(t + e, 0.05, 0.05, 'bandpass', 1250, 0.9, d.wet);
    if (x > 0.3 && last && k >= 8) this.tom(t, k % 2 ? 190 : 260, 0.05 + (k - 8) * 0.011, 0.09);
    if (x > 0.5 && s && bar === 0 && k === 0) { const o = this.osc('sine', 620, t, t + 0.75, this.env(0.05, t, 0.004, 0.7, d.wet)); o.frequency.exponentialRampToValueAtTime(700, t + 0.25); }
  }

  private orbit({ k, bar, t, six, x, b, c, r, mode, note, s }: Q) {
    const d = this.deck;
    if (k === 0) {
      d.pad.frequency.setTargetAtTime(700 + x * 700 + Math.sin(s / 41) * 260, t, 2.2);
      c.forEach((n, i) => this.pad(n, t + i * 0.12, six * 16, 0.06, true));
      this.bass(b.b, t, six * 17, 0.13, 0.5);
      if (bar % 4 === 0) this.nz(t, six * 16, 0.016, 'bandpass', 1500, 0.6, d.wet, six * 14).frequency.exponentialRampToValueAtTime(3800, t + six * 15);
    }
    if (note) {
      this.glass(note, t, 0.13, 2.6, k ? 0.3 : -0.2, d.lead);
      if (mode === 1) this.glass(under(note, c), t + six * 0.5, 0.06, 2, -0.4, d.lead);
    }
    // 高空的碎光
    if ((x > 0.3 || mode === 2) && k % 2 === 0 && !note && r() > (x > 0.7 ? 0.1 : 0.4)) this.glass(c[[2, 0, 3, 1][(k >> 1) % 4]] + 12, t, 0.022 + x * 0.016, 1.2, r() * 1.4 - 0.7, d.lead);
    // 心跳
    if (x > 0.5 && (k === 0 || k === 3)) this.kick(t, k ? 0.12 : 0.2, 95, 45, 0.3);
    if (x > 0.7 && k % 8 === 4) this.nz(t, 0.1, 0.014, 'highpass', 5200, 0.5, d.wet, 0.02);
  }

  // ── Remix：先原封不動演奏原曲的編曲，再往上疊新的聲部。節奏、速度與招牌音色都不換 ──
  /** 對位旋律：弦樂在主旋律底下走和弦的高音，前後半小節各一個長音 */
  private line({ k, bar, t, six, c }: Q, v: number, pan = -0.25) {
    const half = this.song.steps === 12 ? 6 : 8; if (k !== 0 && k !== half) return;
    const s = [...c].sort((a, b) => b - a), n = s[(bar % 2 ? 1 : 0) + (k ? 1 : 0)];
    this.voice('strings', n > 71 ? n - 12 : n, t, v, pan, this.deck.lead, six * half * 0.98, 3600, 0.16);
  }
  /** 段落銜接：副歌前往上推，進副歌落一聲鈸 */
  private turn({ k, bar, t, six, x, mode, s }: Q, v: number) {
    const { steps, form } = this.song, sec = Math.floor(s / steps / 8), to = form[(sec + 1) % form.length][1];
    if (bar === 7 && k === 0 && to === 1) this.nz(t, six * (steps - 1), v, 'bandpass', 800, 0.7, this.deck.wet, six * (steps - 2)).frequency.exponentialRampToValueAtTime(5500, t + six * (steps - 1));
    if (bar === 0 && k === 0 && s && mode === 1 && x > 0.3) this.crash(t, v * 1.3);
  }

  /** 午後：吉他切後半拍、鐵琴疊八度，沒有旋律的地方卡林巴接話 */
  private noon_r(q: Q) {
    this.noon(q); const { k, bar, t, six, x, b, c, r, mode, note, dur } = q, d = this.deck;
    if (k % 8 === 4 || (k === 14 && bar % 2)) c.slice(1).forEach((n, i) => this.pluck(n + (n < 58 ? 12 : 0), t + i * 0.008, 0.05 + x * 0.015, -0.45));
    if (note) { this.glass(note, t + 0.008, 0.06 + x * 0.03, Math.max(0.6, dur), 0.35, d.lead); if (mode === 1 && dur >= six * 3) this.keys(note - 12, t, 0.07, dur, -0.15, d.lead); }
    if (!note && bar % 4 === 3 && k >= 13) this.kalimba(c[k - 12] + 12, t, 0.09, 0.3, d.lead);
    if (x > 0.35) this.line(q, 0.055 + x * 0.03);
    if (k === 14) this.bass(b.b + (b.b < 40 ? 7 : -5), t, six * 1.6, 0.13);
    if (x > 0.3 && k % 2) this.shaker(t, 0.014 + r() * 0.008);
    if (x > 0.4) { if (k === 6 || (k === 14 && bar % 2)) this.kick(t, 0.13); if (k === 14) this.openHat(t, 0.018); if (k === 4 || k === 12) this.rim(t, 0.04); }
    this.turn(q, 0.02);
  }

  /** 稜線：撥弦時鐘加密成十六分，底下是大鼓群與鋼琴低八度 */
  private edge_r(q: Q) {
    this.edge(q); const { k, bar, t, six, x, b, c, r, mode, note, dur } = q, d = this.deck;
    if (k % 2 && x > 0.3) this.pizz(c[[1, 3, 2, 3, 1, 2, 3, 2][k >> 1]] + 12, t, 0.045 + r() * 0.015, k % 4 === 1 ? 0.55 : -0.55);
    if (k === 0 || k === 8) this.piano(b.b + (b.b < 40 ? 0 : -12) + (k && b.b < 40 ? 12 : 0), t, k ? 0.13 : 0.2, six * 8, -0.1);
    if (note) { this.piano(note, t, 0.09 + x * 0.05, Math.max(0.6, dur * 1.2), 0.2, d.lead); if (mode === 1) this.voice('strings', note - 12, t, 0.11, 0.3, d.lead, dur, 3800, 0.05); }
    if (x > 0.3) this.line(q, 0.06 + x * 0.045);
    if (x > 0.35 && [0, 3, 6, 11].includes(k)) this.tom(t, k ? 82 : 64, k ? 0.13 : 0.24, 0.4);
    if (x > 0.5 && k === 8) { this.clap(t, 0.05); this.nz(t, 0.22, 0.035, 'highpass', 2400, 0.5, d.wet); }
    if (x > 0.6 && k % 2) this.hat(t, 0.013);
    if (x > 0.4 && bar === 3 && k >= 12) this.tom(t, 210 - (k - 12) * 26, 0.15, 0.18);
    this.turn(q, 0.03);
  }

  /** 像素：晶片機多了幾個聲道——左右回聲主奏、十六分低音、高八度閃爍琶音 */
  private pixel_r(q: Q) {
    this.pixel(q); const { k, bar, t, six, x, b, c, mode, note, dur } = q, d = this.deck;
    if (note) {
      const l = Math.min(dur * 0.8, six * 3); this.chip(this.pulse, note - 12, t + six * 3, l, 0.034, 0.65, d.lead); this.chip(this.pulse, note - 12, t + six * 6, l, 0.016, -0.65, d.lead);
      this.chip(this.square, note, t, Math.min(dur * 0.7, six * 3), 0.022 + x * 0.014, 0.1, d.lead);
    }
    if (x > 0.3) this.chip(this.square, c[[3, 1, 2, 0, 2, 3, 1, 2][k % 8]] + 24, t, six * 0.45, 0.009 + x * 0.006, k % 2 ? -0.7 : 0.7, d.wet);
    if (k % 2) this.oldTriBass(b.b + (k % 8 === 7 ? 12 : 0), t, six * 0.8, 0.07);
    if (x > 0.35 && k % 8 === 4) c.slice(1).forEach(n => this.oldPad(n + 12, t, six * 5, 0.013));
    if (x > 0.3) { if (k === 10 || k === 3) this.kick(t, 0.17, 170, 55, 0.12); if (k === 4 || k === 12) this.clap(t, 0.05); if (k % 4 === 2) this.openHat(t, 0.02); if (k % 2) this.hat(t, 0.014); }
    // 過關般的上行音階
    if (mode !== 2 && bar === 7 && k >= 8) this.chip(this.square, c[k % 4] + 12 * (1 + ((k - 8) >> 2)), t, six * 0.7, 0.045, (k - 12) * 0.12, d.lead);
    this.turn(q, 0.025);
  }

  /** 夜行：引擎催到底——側鏈、十六分低音、切分和弦與高八度主奏 */
  private drive_r(q: Q) {
    this.drive(q); const { k, bar, t, six, x, b, c, mode, note, dur } = q, d = this.deck;
    if (k % 2) this.oldSynthBass(b.b + (k % 4 === 3 ? 12 : 0), t, six * 0.8, 0.055 + x * 0.025, 500 + x * 800);
    if (note) { this.glass(note, t, 0.06, Math.max(0.8, dur), 0.25, d.lead); if (note < 85) this.saw(note + 12, t, dur * 0.8, 0.011 + x * 0.007, d.lead); }
    if (x > 0.3 && [3, 6, 11, 14].includes(k)) c.slice(1).forEach((n, i) => this.stab(n + 12, t, six * 1.6, 0.019 + x * 0.007, 1700, (i - 1) * 0.6));
    if (x > 0.35) {
      if (k === 4 || k === 12) { this.clap(t, 0.07); this.kick(t, 0.2, 150, 48, 0.15); }
      if (k % 4 === 2) this.openHat(t, 0.03);
      if (k % 4 === 0) this.pump4(t, 0.4, 0.09);
    }
    if (x > 0.35 && !note && k % 2 === 0) this.chip(this.pulse, c[[3, 2, 1, 0][(k >> 1) % 4]] + 24, t, six * 1.2, 0.016, k % 4 ? 0.6 : -0.6, d.lead);
    if (mode === 1 && k === 0) this.line(q, 0.06);
    if (x > 0.35 && bar === 3 && k >= 12) this.tom(t, 230 - (k - 12) * 32, 0.19);
    this.turn(q, 0.035);
  }

  /** 雨窗：還是那架鋼琴和雨聲，加進大提琴、豎琴般的吉他與高處的水光 */
  private rain_r(q: Q) {
    this.rain(q); const { k, bar, t, six, x, b, c, r, mode, note, dur } = q, d = this.deck, h = t + r() * 0.015;
    this.line(q, 0.08 + x * 0.05);
    if (k % 2) this.pluck(c[[0, 2, 3, 1, 3, 2][k >> 1]] + 12, h, 0.026 + x * 0.014, k % 4 === 1 ? 0.5 : -0.5, d.lead);
    if (note) {
      if (k === 0) this.piano(note - 12, h, 0.1, Math.max(1.4, dur * 1.5), 0.05, d.lead);
      if (mode === 1) this.voice('strings', note - 12, t, 0.13, 0.25, d.lead, dur, 3800, 0.1);
      if (k === 0 && bar % 2 === 0) this.glass(note + (note < 80 ? 12 : 0), t + six * 4, 0.045, 1.8, 0.5, d.lead);
    }
    if (k === 0) this.bass(b.b, t, six * 10, 0.13);
    if (k === 10 && bar % 2) this.piano(b.b + 12, h, 0.09, 1, -0.3);
    if (x > 0.45 && (k === 4 || k === 8)) this.nz(t, 0.2, 0.022, 'bandpass', 3600, 0.5, d.wet, 0.06);
    if (x > 0.6 && k === 0) this.kick(t, 0.13, 85, 45, 0.25);
    if (bar === 7 && k >= 6) this.glass(c[(k - 6) % 4] + (k > 9 ? 24 : 12), t, 0.035, 1.6, (k - 9) * 0.15, d.lead);
  }

  /** 夜市：攤位更多了——馬林巴滾奏、手鼓十六分、撥弦對唱與拍手 */
  private bazaar_r(q: Q) {
    this.bazaar(q); const { k, bar, t, six, x, b, c, r, mode, note, dur } = q, d = this.deck;
    if (note) {
      this.kalimba(note, t, 0.07 + x * 0.03, 0.35, d.lead, 0.4);
      // 長音改成滾奏
      if (dur >= six * 3) for (let i = 1; i < Math.min(6, dur / six * 2); i++) this.kalimba(note - 12, t + i * six * 0.5, 0.045 + i * 0.005, i % 2 ? 0.35 : -0.1, d.lead, 0.1);
      if (mode === 1) this.glass(note, t, 0.05, 0.9, -0.35, d.lead);
    } else if (k % 2 && mode !== 2) this.pluck(c[[1, 3, 2, 3, 1, 2, 3, 2][k >> 1]] + 12, t, 0.038 + x * 0.02, 0.5, d.lead);
    if ([3, 10, 12].includes(k)) this.triBass(b.b + (k === 10 ? 7 : k === 12 ? 12 : 0), t, six * 1.5, 0.11);
    if (x > 0.3) {
      if ([2, 3, 6, 10, 11, 14, 15].includes(k)) this.tom(t, k % 4 === 2 ? 330 : 240, 0.065 + r() * 0.03, 0.08);
      if (k === 4 || k === 12) this.clap(t, 0.06); if (k % 4 === 0) this.kick(t, 0.16, 105, 50, 0.15);
      if (k % 2) this.shaker(t, 0.02); if (k === 14) this.openHat(t, 0.02);
    }
    if (x > 0.35) this.line(q, 0.05 + x * 0.025);
    if (bar === 7 && k >= 8) this.marimba(c[k % 4] + (k > 11 ? 12 : 0), t, 0.13, (k - 12) * 0.12, d.lead);
    this.turn(q, 0.02);
  }

  /** 軌道：同一片太空，星光變密，底下有緩慢的脈動，主旋律拖著長長的光 */
  private orbit_r(q: Q) {
    this.orbit(q); const { k, bar, t, six, x, b, c, r, mode, note, dur, s } = q, d = this.deck;
    if (k === 0) for (const n of [c[1], c[3]]) this.oldPad(n + 12, t, six * 16, 0.012 + x * 0.008, true);
    if (note) { this.keys(note, t, 0.055, Math.max(1.2, dur), -0.1, d.lead); this.saw(note - 12, t, dur * 0.95, 0.012 + x * 0.012, d.lead); this.glass(note, t + six * 3, 0.045, 2, 0.6, d.lead); }
    // 循環的分散和弦：強弱慢慢起伏，像行星繞過去
    this.kalimba(c[[0, 2, 1, 3, 2, 0, 3, 1][k % 8]] + 12 + (k % 16 > 7 ? 12 : 0), t, (0.026 + x * 0.018) * (1 + 0.5 * Math.sin(s / 9)) * (0.8 + r() * 0.4), Math.sin(s / 7) * 0.7, d.lead, 0.5);
    this.line(q, 0.06 + x * 0.04);
    if ([0, 6, 10].includes(k)) this.sub(b.b > 45 ? b.b - 12 : b.b, t, six * (k ? 2.5 : 4), 0.05 + x * 0.03);
    if (x > 0.4) { if (k === 0 || k === 8) this.kick(t, 0.2, 95, 45, 0.3); if (k === 4 || k === 12) this.nz(t, 0.25, 0.03, 'highpass', 3600, 0.5, d.wet, 0.01); if (k % 2) this.shaker(t, 0.011); }
    if (mode === 1 && bar % 2 && k >= 12) this.glass(c[k - 12] + 24, t, 0.03, 2, (k - 13.5) * 0.4, d.lead);
    this.turn(q, 0.025);
  }

  /** 汽水：吉他十六分切音、對唱的電子音與手鼓，低音多了滑音前的墊步 */
  private soda_r(q: Q) {
    this.soda(q); const { k, bar, t, six, x, b, c, r, mode, note, dur } = q, d = this.deck, low = b.b > 43 ? b.b - 12 : b.b;
    if (note) { if (note < 86) this.chip(this.pulse, note, t + six * 3, Math.min(dur * 0.6, six * 2), 0.028, 0.6, d.lead); if (mode === 1 && dur >= six * 3) this.saw(under(note, c) - 12, t, dur * 0.8, 0.024, d.lead); }
    // 沒有旋律的空檔，電子音接一句
    else if (mode !== 2 && bar % 2 && [5, 7, 9, 13, 15].includes(k)) this.chip(this.square, c[[1, 2, 3, 2, 3][[5, 7, 9, 13, 15].indexOf(k)]] + 12, t, six * 0.7, 0.04, -0.5, d.lead);
    if ([3, 7, 11, 14].includes(k)) c.slice(2).forEach(n => this.voice('guitar', n + 12, t, 0.055, -0.55, d.wet, 0.04, 3800));
    if (k === 5 || k === 11) this.bass((low < 33 ? low + 12 : low) + (k === 5 ? 7 : 10), t, six * 0.9, 0.12);
    if (x > 0.35) this.line(q, 0.06 + x * 0.03);
    if (x > 0.3) { if ([3, 6, 7, 11, 14].includes(k)) this.tom(t, k % 4 === 3 ? 290 : 220, 0.07 + r() * 0.02, 0.08); if (k % 2) this.shaker(t, 0.018); if (k === 10) this.kick(t, 0.15, 125, 48, 0.14); }
    if (bar === 7 && k >= 12) this.glass(c[k - 12] + 24, t, 0.055, 0.6, (k - 13.5) * 0.4, d.lead);
    this.turn(q, 0.025);
  }

  /** 紙飛機：旋律往上疊一個八度，吉他加密，句尾鋼琴一路飛上去 */
  private plane_r(q: Q) {
    this.plane(q); const { k, bar, t, six, x, b, c, r, mode, note, dur } = q, d = this.deck;
    if (note) { this.glass(note + (note < 78 ? 12 : 0), t, 0.05 + x * 0.02, Math.min(0.7, dur), 0.35, d.lead); }
    if (k % 2) this.voice('guitar', c[[2, 3, 1, 3, 2, 3, 1, 2][k >> 1]] + 12, t, 0.055 + x * 0.02, 0.55, d.wet, 0.03, 3400);
    if (k === 6 || k === 14) this.bass(b.b + (b.b < 40 ? 12 : 0), t, six * 1.2, 0.12);
    if (x > 0.3) { if (k === 3 || k === 14) this.kick(t, 0.15); if (k === 4 || k === 12) this.clap(t, 0.06); if (k === 14) this.openHat(t, 0.024); if (k % 2) this.shaker(t, 0.012 + r() * 0.006); }
    if (bar % 4 === 3 && k >= 10 && mode !== 2) this.piano(c[(k - 10) % 4] + (k > 13 ? 24 : 12), t, 0.095, 0.16, 0.3, d.lead);
    this.turn(q, 0.03);
  }

  /** 麥田：口哨跟著哼、大提琴在底下走，手鼓變成整圈人一起拍 */
  private wheat_r(q: Q) {
    this.wheat(q); const { k, bar, t, six, x, b, c, r, mode, note, dur } = q, d = this.deck;
    if (note) { if (note < 86 && mode !== 2) this.osc('sine', hz(note + 12), t, t + dur + 0.06, this.hold(0.022 + x * 0.012, t, 0.05, dur * 0.9, 0.06, this.panned(-0.2, d.lead))); }
    else if (k % 2 && mode !== 2) this.kalimba(c[[1, 2, 3, 2, 3, 1][k >> 1]] + 12, t + r() * 0.01, 0.045 + x * 0.02, 0.5, d.lead, 0.2);
    this.line(q, 0.07 + x * 0.045);
    if (k === 0 || k === 9) this.bass((b.b < 34 ? b.b + 12 : b.b) + (k ? (b.b < 40 ? 7 : -5) : 0), t, six * (k ? 2.5 : 5), 0.14);
    if (x > 0.3) {
      if ([3, 9, 11].includes(k)) this.tom(t, k % 6 === 3 ? 210 : 300, 0.06 + r() * 0.02, 0.09);
      if (k === 6) this.clap(t, 0.055); if (k % 2) this.shaker(t, 0.012); if (k === 0) this.kick(t, 0.13, 92, 50, 0.16);
    }
    if (bar === 7 && k >= 6) this.glass(c[(k - 6) % 4] + (k > 9 ? 24 : 12), t, 0.05, 0.45, (k - 9) * 0.2, d.lead);
    this.turn(q, 0.018);
  }

  /** 潮汐：十六分的波光、錯開的第二個短句，副歌多一道柔和的合成器主奏 */
  private shore_r(q: Q) {
    this.shore(q); const { k, bar, t, six, x, b, c, mode, note, dur, s } = q, d = this.deck, low = b.b > 43 ? b.b - 12 : b.b;
    this.chip(this.felt, c[[0, 2, 1, 3, 2, 3, 1, 2][k % 8]] + 12 + (bar % 2 ? 12 : 0), t, six * 0.7, (0.022 + x * 0.014) * (1 + 0.5 * Math.sin(s / 10)), Math.sin(s / 6) * 0.7, d.duck);
    if (note) { this.saw(note - 12, t, dur * 0.9, mode === 1 ? 0.034 : 0.016, d.lead); if (mode === 1 && k % 8 === 0) this.kalimba(under(note, c), t, 0.09, 0.4, d.lead, 0.5); }
    else if (mode !== 2 && bar % 2 && [7, 9, 14].includes(k)) this.kalimba(c[[3, 2, 1][[7, 9, 14].indexOf(k)]] + 12, t, 0.085, -0.5, d.lead, 0.4);
    this.line(q, 0.055 + x * 0.035);
    if (x > 0.3) { if (k === 8 || k === 13) this.sub(low + (k === 13 ? 7 : 0), t, six * 1.4, 0.075); if (k === 4 || k === 12) this.snare(t, 0.045); if (k % 4 === 3) this.hat(t, 0.022); if (k === 10) this.rim(t, 0.05); }
    if (bar === 7 && k >= 8) this.snare(t, 0.012 + (k - 8) * 0.006);
    this.turn(q, 0.03);
  }

  // ── 原創新曲 ──
  /** 汽水：跳八度的放克低音、電鋼琴切分和弦，亮亮的合成器唱旋律 */
  private soda({ k, bar, t, six, x, b, c, r, mode, note, dur, s }: Q) {
    const d = this.deck, odd = bar % 2, low = b.b > 43 ? b.b - 12 : b.b, turn = k === 0 || (k === 8 && b.half);
    if ((odd ? [0, 3, 7, 10] : [2, 6, 8, 11]).includes(k)) c.forEach((n, i) => this.keys(n, t + i * 0.004, k % 4 ? 0.06 : 0.075, six * 1.6, (i - 1.5) * 0.3));
    if (note) {
      this.saw(note - 12, t, Math.max(six, dur * 0.8), 0.042, d.lead); this.glass(note, t, 0.1, Math.max(0.35, dur), 0.2, d.lead);
      if (mode === 1 && k % 8 === 0) this.glass(under(note, c), t, 0.06, dur, -0.25, d.lead);
    } else if (mode === 2 && [0, 3, 6, 10, 12].includes(k)) this.glass(c[[3, 1, 2, 3, 2][[0, 3, 6, 10, 12].indexOf(k)]] + 12, t, 0.1, 0.5, 0.2, d.lead);
    const line: Record<number, number> = x < 0.18 ? { 0: 0, 8: 0 } : { 0: 0, 3: 12, 6: 0, 8: 0, 10: 12, 13: 7, 14: 12 };
    if (k in line) this.bass((low < 33 ? low + 12 : low) + line[k], t, six * (x < 0.18 ? 6 : 1.3), k % 8 ? 0.15 : 0.21);
    if (x > 0.35 && [1, 5, 9, 12, 15].includes(k)) c.slice(2).forEach(n => this.voice('guitar', n + 12, t, 0.045, 0.5, d.wet, 0.05, 3600));
    if (x > 0.18) {
      if (k % 4 === 0 && (x > 0.45 || k % 8 === 0)) this.kick(t, 0.27, 125, 48, 0.16);
      if (k === 4 || k === 12) this.clap(t, 0.075 + x * 0.02);
      if (k % 4 === 2) this.openHat(t, 0.024); else if (x > 0.4) this.hat(t, k % 2 ? 0.012 : 0.02);
      if (x > 0.5 && k === 15 && r() > 0.4) this.snare(t, 0.03);
      if (bar === 7 && k >= 12) this.snare(t, 0.05 + (k - 12) * 0.016);
    }
    if (x > 0.4 && turn) { d.pad.frequency.setTargetAtTime(1100 + x * 900, t, 0.8); c.slice(1).forEach(n => this.pad(n, t, six * (b.half ? 8 : 16), 0.034)); }
    // 開瓶的氣泡
    if (bar % 4 === 3 && k === 12) [0, 1, 2, 3].forEach(i => this.osc('sine', hz(c[i] + 24), t + i * six * 0.5, t + i * six * 0.5 + 0.1, this.env(0.022, t + i * six * 0.5, 0.002, 0.08, this.panned(i * 0.4 - 0.6, d.lead))));
    if (x > 0.4 && s && bar === 0 && k === 0) this.crash(t, 0.025);
  }

  /** 紙飛機：鋼琴帶頭往前跑，吉他刷八分，弦樂把副歌托起來 */
  private plane({ k, bar, t, six, x, b, c, r, mode, note, dur, s }: Q) {
    const d = this.deck, h = t + r() * 0.006, turn = k === 0 || (k === 8 && b.half);
    if (note) {
      this.piano(note, h, k % 8 ? 0.17 : 0.21, Math.max(0.5, dur * 1.1), 0.12, d.lead);
      if (mode === 1) { this.piano(note - 12, h, 0.09, Math.max(0.4, dur), 0, d.lead); if (dur >= six * 3) this.voice('strings', note - 12, t, 0.08 + x * 0.05, 0.3, d.lead, dur * 0.98, 4000, 0.06); }
    } else if (mode === 2 && k % 4 === 0) this.kalimba(c[[1, 3, 2, 0][k >> 2]] + 12, t, 0.12, 0.2, d.lead);
    if (k % 2 === 0) this.piano(c[[0, 2, 1, 3, 0, 2, 3, 1][k >> 1]], h, 0.055 + (k % 8 ? 0 : 0.03), 0.28, -0.3);
    if (x > 0.25 && [0, 3, 6, 8, 11, 14].includes(k)) c.slice(1).forEach((n, i) => this.voice('guitar', n, t + i * 0.007, k % 8 ? 0.068 : 0.105, 0.42, d.wet, six * 1.8, 2600));
    if (x < 0.2 ? turn : k % 2 === 0) this.bass(b.b < 34 ? b.b + 12 : b.b, t, six * (x < 0.2 ? 7 : 1.8), k % 8 ? 0.13 : 0.19);
    if (x > 0.35 && turn) { d.pad.frequency.setTargetAtTime(1000 + x * 1200, t, 0.8); c.slice(1).forEach(n => this.pad(n, t, six * (b.half ? 7 : 15), 0.04 + x * 0.014)); }
    if (x > 0.2) {
      if ([0, 7, 10].includes(k) || (k === 8 && x > 0.7)) this.kick(t, k ? 0.2 : 0.28);
      if (k === 4 || k === 12) { this.snare(t, 0.09 + x * 0.03); if (x > 0.6) this.clap(t, 0.04); }
      if (k % 2 === 0) this.hat(t, k % 4 ? 0.028 : 0.017);
      if (x > 0.5 && k % 2) this.shaker(t, 0.012);
      if (bar === 7 && k >= 8 && k % 2 === 0) this.tom(t, 230 - (k - 8) * 14, 0.15, 0.16);
      if (s && bar === 0 && k === 0) this.crash(t, 0.03);
    }
  }

  /** 麥田：六八拍的木吉他與手鼓，旋律像在哼歌 */
  private wheat({ k, bar, t, six, x, b, c, r, mode, note, dur }: Q) {
    const d = this.deck, h = t + r() * 0.01;
    // 一長一短的刷弦，長拍用低音弦
    if (k === 0 || k === 6) this.voice('guitar', b.b + (b.b < 40 ? 12 : 0) + (k && b.b >= 40 ? 7 : 0), h, 0.15, -0.2, d.wet, six * 5.5, 1900);
    if ([2, 4, 8, 10].includes(k)) c.slice(1).forEach((n, i) => this.voice('guitar', n, h + i * 0.009, k % 6 === 4 ? 0.07 : 0.05, -0.3, d.wet, six * 2, 2700));
    if (note) {
      this.voice('guitar', note, h, 0.19, 0.15, d.lead, Math.max(0.6, dur * 1.4), 3600); this.kalimba(note, h, 0.075, 0.2, d.lead, 0.7);
      if (mode === 1) { this.voice('guitar', under(note, c), h + 0.01, 0.1, -0.1, d.lead, Math.max(0.5, dur), 3000); this.voice('strings', note - 12, t, 0.07 + x * 0.04, 0.3, d.lead, dur * 0.98, 3600, 0.08); }
    } else if (mode === 2 && k % 2 === 0) this.kalimba(c[[0, 2, 3, 1, 3, 2][k >> 1]] + 12, h, 0.1, 0.25, d.lead);
    if (x > 0.2 && (k === 0 || (k === 6 && x > 0.45))) this.bass(b.b < 34 ? b.b + 12 : b.b, t, six * 5, 0.16);
    if (x > 0.25) {
      if (k === 0 || k === 10) this.kick(t, k ? 0.1 : 0.22, 92, 50, 0.16);
      if (k === 6) { this.nz(t, 0.08, 0.06 + x * 0.02, 'bandpass', 1400, 0.7, d.dry, 0.002); this.tom(t, 200, 0.07, 0.1); if (x > 0.65) this.clap(t, 0.045); }
      if (k % 2 === 0) this.shaker(t, k % 6 ? 0.016 : 0.028);
      if (bar === 7 && k >= 6) this.tom(t, 150 + (k - 6) * 14, 0.05 + (k - 6) * 0.01, 0.1);
    }
    if (x > 0.45 && k === 0) { d.pad.frequency.setTargetAtTime(900 + x * 900, t, 1); c.slice(1).forEach(n => this.pad(n, t, six * 11.5, 0.042)); }
    if (x > 0.6 && k === 0 && bar % 2 === 0) this.glass(c[3] + 12, t, 0.045, 0.9, -0.4, d.lead);
  }

  /** 潮汐：大鼓是心跳，和弦隨著它一呼一吸，卡林巴短句拖著長回音 */
  private shore({ k, bar, t, six, x, b, c, r, mode, note, dur, s }: Q) {
    const d = this.deck, low = b.b > 43 ? b.b - 12 : b.b, beat = x > 0.18;
    if (k === 0) { d.pad.frequency.setTargetAtTime(500 + x * 1500 + Math.sin(s / 60) * 200, t, 1.5); c.forEach(n => this.pad(n, t, six * 16, 0.05, true)); }
    if (beat && k % 4 === 0) { this.kick(t, 0.32, 120, 46, 0.2); this.pump4(t, 0.25 + 0.35 * x, 0.09); }
    if (note) {
      this.kalimba(note, t, 0.19, 0.1, d.lead, 0.8); this.glass(note, t, 0.055 + x * 0.03, Math.min(0.8, Math.max(0.5, dur)), -0.2, d.lead);
      if (mode === 1) this.kalimba(note - 12, t + six * 2, 0.07, -0.45, d.lead, 0.4);
    } else if (mode === 2 && [2, 5, 8, 11, 14].includes(k)) this.kalimba(c[[3, 2, 1, 2, 3][(k - 2) / 3]] + 12, t, 0.1, r() - 0.5, d.lead);
    if (x > 0.3 && [2, 6, 11, 14].includes(k)) c.slice(1).forEach((n, i) => this.stab(n, t, six * 2, 0.019 + x * 0.009, 700 + x * 1100, (i - 1) * 0.5));
    if (beat ? [0, 3, 6, 10, 14].includes(k) : k === 0) this.sub(low + (k === 14 ? 12 : 0), t, six * (beat ? 1.8 : 10), k ? 0.1 : 0.13);
    if (beat) {
      if (k % 4 === 2) this.openHat(t, 0.026);
      if (x > 0.35 && (k === 4 || k === 12)) this.clap(t, 0.07);
      if (x > 0.5 && k % 2) this.shaker(t, 0.013 + r() * 0.008);
      if (x > 0.6 && (k === 7 || k === 15)) this.rim(t, 0.04);
    }
    if (x > 0.55 && k % 2 === 0) this.chip(this.felt, c[(k >> 1) % 4] + 24, t, six, 0.016, k % 4 ? 0.6 : -0.6, d.lead);
    // 退潮、漲潮
    if (bar % 4 === 2 && k === 0) this.nz(t, six * 30, 0.02, 'bandpass', 500, 0.6, d.wet, six * 22).frequency.exponentialRampToValueAtTime(3200, t + six * 24);
  }

  // ── 電音 ──
  /** 一整片鋸齒波和弦：每個音兩顆失諧，共用一個濾波器；wob 是每秒開合幾次 */
  private wall(c: number[], t: number, d: number, v: number, cut: number, wob = 0) {
    const ctx = this.ctx!, end = t + d + 0.12, lp = this.low(cut, 0.9, this.deck.duck), out = ctx.createGain(), g = this.hold(v, t, 0.012, d, 0.1, out); out.connect(lp);
    if (wob) { const depth = ctx.createGain(); out.gain.value = 0.62; depth.gain.value = 0.38; depth.connect(out.gain); this.osc('sine', wob, t, end, depth); }
    const L = this.panned(-0.55, g), R = this.panned(0.55, g);
    for (const n of c) { this.osc('sawtooth', hz(n), t, end, L).detune.value = -10; this.osc('sawtooth', hz(n), t, end, R).detune.value = 10; }
  }
  /** 像人聲切片的主奏：每個音從下面滑上來 */
  private chop(m: number, t: number, d: number, v: number, pan: number) {
    const o = this.osc(this.felt, hz(m), t, t + d + 0.08, this.hold(v, t, 0.012, d, 0.06, this.panned(pan, this.deck.lead)));
    o.frequency.setValueAtTime(hz(m - 3), t); o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.05);
  }
  /** 堆疊：小鼓由疏到密，濾波噪音一路往上推，接到下一段的 drop */
  private build({ k, bar, t, six }: Q) {
    const d = this.deck, u = (bar * 16 + k) / 128;
    if (bar < 4 ? k % 4 === 0 : bar < 6 ? k % 2 === 0 : true) { this.snare(t, 0.07 + u * 0.12); this.nz(t, 0.05, 0.03 + u * 0.05, 'bandpass', 1200 + u * 3000, 0.6, d.dry); }
    if (bar === 4 && k === 0) this.nz(t, six * 60, 0.09, 'bandpass', 500, 0.8, d.wet, six * 58).frequency.exponentialRampToValueAtTime(7000, t + six * 58);
  }

  /** 稜鏡：會呼吸的鋸齒波和弦、滑音主奏與半速鼓 */
  private prism(q: Q) {
    const { k, bar, t, six, x, b, c, r, mode, note, dur, part, s } = q, d = this.deck, half = mode === 2, low = b.b > 43 ? b.b - 12 : b.b, open = 900 + x * x * 3600 + (part ? 1500 : 0);
    if (this.drop(q, (n, u, v) => this.chop(n - 12, u, six * 0.6, v * 0.22, 0))) return;
    if (half) {
      if (k === 0) this.wall(c, t, six * 15, 0.07 + bar * 0.004, 500 + bar * 480, 1 / (six * (bar < 4 ? 4 : bar < 6 ? 2 : 1.34)));
      if (k % 2 === 0) this.kalimba(c[[0, 2, 1, 3, 2, 3, 1, 2][k >> 1]] + 12, t, 0.1, k % 4 ? 0.4 : -0.4, d.lead, 0.25); if (bar < 6 && k % 8 === 0) this.kick(t, 0.24, 135, 46, 0.18);
      this.build(q); return;
    }
    // 副歌的和弦跟著旋律切，主歌則是整小節一開一合
    if (part) { const hits = [0, 3, 6, 8, 11, 14], i = hits.indexOf(k); if (i >= 0) this.wall(c, t, ((hits[i + 1] ?? 16) - k) * six * 0.82, 0.075 + x * 0.025, open, k === 8 ? 1 / (six * 1.34) : 0); }
    else if (k === 0) this.wall(c, t, six * 15, 0.048 + x * 0.004, open, 1 / (six * 2));
    if (note) {
      this.chop(note - 12, t, Math.min(dur * 0.8, six * 3.5), part ? 0.17 : 0.15, 0); this.glass(note, t, 0.06, Math.min(0.7, dur), 0.25, d.lead);
      if (part && x > 0.45) this.supersaw(note, t, dur * 0.8, 0.055, d.lead);
      if (mode === 1 && k % 8 === 0) this.chop(under(note, c), t, dur * 0.7, 0.045, -0.4);
    }
    if (part ? [0, 6, 11].includes(k) : k === 0 || (k === 10 && x > 0.2)) this.sub(low, t, six * (part ? 4 : 6), part ? 0.1 : 0.07);
    if (k === 0 || k === (bar % 2 ? 10 : 6)) { this.kick(t, part ? 0.27 : 0.19, 135, 46, 0.2); this.pump4(t, 0.4 + x * 0.2, 0.11); }
    if (k === 8) { this.snare(t, 0.13 + x * 0.04); this.clap(t, 0.08 + x * 0.03); this.pump4(t, 0.25, 0.07); }
    if (k % 2 === 0) this.hat(t, k % 4 ? 0.026 : 0.015); else if (x > 0.5) this.hat(t, 0.011);
    // 捲舌般的快速踩鈸
    if (x > 0.35 && bar % 2 && k >= 12) for (const e of [0, 1 / 3, 2 / 3]) this.hat(t + e * six, 0.012 + (k - 12) * 0.004);
    if (x > 0.6 && !note && k % 2) this.chip(this.square, c[k % 4] + 24, t, six * 0.6, 0.014, r() - 0.5, d.lead);
    if (bar === 7 && k >= 12) this.tom(t, 220 - (k - 12) * 30, 0.14, 0.16);
    if (s && bar === 0 && k === 0) this.crash(t, part ? 0.055 : 0.025);
  }

  /** 天際線：四拍大鼓、反拍低音與一整面鋸齒波，抽空之後全部一起回來 */
  private skyline(q: Q) {
    const { k, bar, t, six, x, b, c, mode, note, dur, part, s } = q, d = this.deck, half = mode === 2, low = b.b > 43 ? b.b - 12 : b.b, open = 900 + x * x * 3400 + (part ? 1600 : 0);
    if (this.drop(q, (n, u, v) => this.stab(n - 12, u, six * 0.9, v * 0.1, 2600, 0))) return;
    if (half) {
      if (k === 0) this.wall(c, t, six * 15, 0.07 + bar * 0.004, 450 + bar * 520);
      if ([0, 3, 6, 10, 12].includes(k)) this.stab(c[[0, 2, 3, 1, 2][[0, 3, 6, 10, 12].indexOf(k)]] + 12, t, six * 1.8, 0.12, 1000 + bar * 420, k % 4 ? 0.3 : -0.3);
      if (bar < 4 && k % 4 === 0) this.kick(t, 0.26, 130, 46, 0.18);
      this.build(q); return;
    }
    if (k % 4 === 0) { this.kick(t, part ? 0.25 : 0.17, 150, 48, 0.17); this.kick(t, 0.09, 900, 200, 0.03); this.pump4(t, 0.5 + x * 0.15, 0.085); }
    // 反拍低音：跟大鼓一人一下
    if (k % 4 === 2 || (x > 0.45 && k % 4 === 3)) { this.oldSynthBass(low, t, six * (k % 4 === 2 ? 1.5 : 0.8), (k % 4 === 2 ? 0.1 : 0.065) * (part ? 1 : 0.75), 500 + x * 700); if (k % 4 === 2) this.sub(low, t, six * 1.4, 0.05); }
    if (part ? [0, 3, 6, 8, 11, 14].includes(k) : k === 0) this.wall(c, t, six * (part ? 2.1 : 15), part ? 0.085 + x * 0.025 : 0.05, open);
    if (note) {
      if (part) this.supersaw(note, t, Math.min(dur * 0.85, six * 2.6), 0.075 + x * 0.03, d.lead); else this.stab(note, t, six * 3, 0.17, 1800 + x * 2200, -0.1);
      this.glass(note, t, 0.055, Math.min(0.6, dur), 0.25, d.lead);
      if (mode === 1 && (part ? k % 8 === 0 : true)) this.saw(note - 12, t, dur * 0.85, 0.028, d.lead);
    }
    // 十六分琶音在遠處閃
    if (x > 0.3 && !part) this.chip(this.pulse, c[[0, 1, 2, 3, 2, 1, 3, 2][k % 8]] + 12, t, six * 0.6, 0.026 + x * 0.014, k % 2 ? 0.6 : -0.6, d.duck);
    if (k === 4 || k === 12) this.clap(t, 0.075 + x * 0.035);
    if (k % 4 === 2) this.openHat(t, 0.03 + x * 0.008); else if (x > 0.35) this.hat(t, k % 2 ? 0.011 : 0.016);
    if (x > 0.6 && (k === 7 || k === 13)) this.rim(t, 0.045);
    if (bar === 7 && k >= 8) this.snare(t, 0.03 + (k - 8) * 0.012);
    if (s && bar === 0 && k === 0) this.crash(t, part ? 0.06 : 0.028);
  }

  /** 重擊：drop 第一拍底下的一記往下墜的低音 */
  private impact({ k, bar, t, s, part }: Q, v: number) {
    if (!part || k || bar % 8 || !s) return;
    this.osc('sine', 110, t, t + 1.1, this.env(v, t, 0.004, 1, this.deck.dry)).frequency.exponentialRampToValueAtTime(34, t + 0.7);
  }

  /** 稜鏡：主奏多一層高八度的切片，和弦底下墊粗低音，句尾用三連切片甩出去 */
  private prism_r(q: Q) {
    this.prism(q); const { k, bar, t, six, x, b, c, mode, note, dur, part } = q, d = this.deck, half = mode === 2, low = b.b > 43 ? b.b - 12 : b.b;
    if (half) { if (bar < 7 && k % 2) this.chop(c[[1, 3, 2, 3, 0, 2, 3, 1][k >> 1]] + 12, t, six * 0.8, 0.035 + bar * 0.007, k % 4 === 1 ? 0.55 : -0.55); if (bar < 7 && k === 0) this.line(q, 0.09); return; }
    this.impact(q, 0.3);
    if (note) { if (note < 87) this.chop(note, t + six * 0.04, Math.min(dur * 0.6, six * 2.2), 0.05 + x * 0.02, 0.45); if (!part) this.chop(note - 12, t + six * 3, Math.min(dur * 0.5, six * 1.6), 0.045, -0.6); }
    // 粗低音跟著和弦一起切
    if (part && (k === 0 || k === 6 || k === 11)) this.reese(low < 36 ? low + 12 : low, t, six * 3, 0.05 + x * 0.03, 500 + x * 700);
    else if (!part && k === 0) this.line(q, 0.07 + x * 0.04);
    if (!part && k % 2 === 0) this.stab(c[[0, 2, 3, 1, 2, 3, 1, 2][k >> 1]] + 12, t, six * 1.2, 0.036 + x * 0.014, 1500 + x * 1500, k % 4 ? 0.5 : -0.5);
    if (bar % 4 === 3 && k >= 12) for (const e of [0, 0.5]) this.chop(c[(k - 12 + (e ? 1 : 0)) % 4] + 12, t + e * six, six * 0.36, 0.075, (k - 13.5) * 0.35);
    if (k === 8) { this.nz(t, 0.16, 0.06, 'highpass', 2600, 0.5, d.wet); }
    if (k === 14 || (part && k === 3)) this.kick(t, 0.17, 135, 48, 0.14);
    if (k % 4 === 2) this.openHat(t, 0.02 + x * 0.01);
    this.turn(q, 0.04);
  }

  /** 天際線：主歌換上大鋼琴和弦，drop 的低音加密、主奏疊八度，後面有人在對唱 */
  private skyline_r(q: Q) {
    this.skyline(q); const { k, bar, t, six, x, b, c, mode, note, part } = q, d = this.deck, half = mode === 2, low = b.b > 43 ? b.b - 12 : b.b;
    if (half) { if (bar < 7 && k % 2) this.stab(c[(k >> 1) % 4] + 24, t, six * 0.6, 0.03 + bar * 0.008, 1800 + bar * 400, k % 4 === 1 ? 0.6 : -0.6); if (bar < 7 && k === 0) this.line(q, 0.1); return; }
    this.impact(q, 0.3);
    if (!part && [0, 3, 6, 10].includes(k)) for (const n of k % 4 ? [c[3]] : [c[1], c[3]]) this.piano(n + (n < 59 ? 12 : 0), t, (k ? 0.11 : 0.14) + x * 0.02, 0.12, -0.2);
    if (!part && k === 0 && bar < 7) this.line(q, 0.08 + x * 0.04);
    if (part && note) { if (note < 86) this.stab(note + 12, t, six * 1.6, 0.045 + x * 0.015, 4200, 0.35); if (k % 8 === 0) this.stab(under(note, c), t, six * 2.4, 0.06, 3400, -0.3); }
    // 主奏空著的格子，遠處接一句
    if (part && !note && bar % 2 && [5, 7, 10, 13].includes(k)) this.chip(this.square, c[k % 4] + 12, t, six * 0.8, 0.05, -0.5, d.lead);
    if (part && k % 4 === 1) this.osc('sawtooth', hz(low + 12), t, t + six * 0.8, this.env(0.05, t, 0.004, six * 0.7, this.low(700 + x * 900, 1, d.dry)));
    if (k === 4 || k === 12) this.nz(t, 0.08, 0.06, 'highpass', 2400, 0.5, d.wet);
    if (part && k % 4 === 0) this.nz(t, 0.14, 0.028, 'bandpass', 6600, 0.9, d.dry, 0.002);
    if (bar === 3 && k >= 12) this.tom(t, 230 - (k - 12) * 32, 0.16, 0.16);
    if (bar === 7 && k >= 12) this.nz(t, 0.04, 0.05 + (k - 12) * 0.015, 'bandpass', 1500, 0.7, d.dry);
    this.turn(q, 0.04);
  }

  // ── Boss ──（ph 是階段：0 外層、1 最後一層、2 核心；rx 是 remix 版。同一個函式管兩個版本，動機才不會走樣）
  /** 換階段前的過門：整團收掉，只剩越敲越密的鼓和一道往上衝的風 */
  private bridge({ k, t, six }: Q) {
    const i = k - this.song.steps + 4; if (i === 0) this.nz(t, six * 3.6, 0.08, 'bandpass', 900, 0.6, this.deck.wet, six * 3.4).frequency.exponentialRampToValueAtTime(6500, t + six * 3.6);
    this.snare(t, 0.09 + i * 0.03); this.snare(t + six / 2, 0.07 + i * 0.03); this.tom(t, 250 - i * 45, 0.16, 0.14);
  }
  /** 新階段落地的一擊 */
  private land({ t }: Q) { this.crash(t, 0.06); this.osc('sine', 105, t, t + 0.95, this.env(0.28, t, 0.004, 0.85, this.deck.dry)).frequency.exponentialRampToValueAtTime(36, t + 0.6); }
  /** 抽空：休息段最後一拍全停，只留一把往上衝的音，下一段才整個炸開。回傳 true 表示這一格不要再彈別的 */
  private drop({ k, bar, t, six, c, mode }: Q, hit: (n: number, t: number, v: number) => void, steps = 16) {
    const i = k - steps + 4; if (mode !== 2 || bar !== 7 || i < 0) return false;
    if (!i) this.nz(t, six * 3.6, 0.07, 'highpass', 1500, 0.5, this.deck.wet, six * 3.4);
    hit(c[i % 4] + 24, t, 0.6 + i * 0.13); return true;
  }
  /** 疊三顆的鋸齒波主奏，左右展開 */
  private supersaw(m: number, t: number, d: number, v: number, to: AudioNode) {
    const lp = this.low(5200, 0.6, to), g = this.hold(v, t, 0.008, d, 0.09, lp); lp.frequency.setValueAtTime(6500, t); lp.frequency.exponentialRampToValueAtTime(2600, t + Math.max(0.15, d));
    this.osc('sawtooth', hz(m), t, t + d + 0.1, g); for (const e of [-14, 14]) this.osc('sawtooth', hz(m), t, t + d + 0.1, this.panned(e / 20, g)).detune.value = e;
  }
  /** 硬派大鼓：開頭短促，尾巴帶一點破音 */
  private hard(t: number, v: number) { this.kick(t, v, 190, 47, 0.16); this.osc(this.square, 58, t + 0.012, t + 0.13, this.env(v * 0.22, t + 0.012, 0.004, 0.11, this.deck.dry)); }
  /** 重拍小鼓：鼓皮加一層高頻 */
  private crack(t: number, v: number) { this.snare(t, v); this.nz(t, 0.09, v * 0.36, 'highpass', 2700, 0.5, this.deck.dry); }
  /** 碎拍鼓組：每兩小節換一種切法 */
  private breaks({ k, bar, t, x, r }: Q, v: number) {
    const A = bar % 2;
    if ((A ? [0, 6, 10, 11] : [0, 2, 10]).includes(k)) this.kick(t, 0.3 * v, 145, 50, 0.13);
    if (k === 4 || k === 12 || (A && k === 15 && x > 0.6)) this.crack(t, 0.16 * v);
    if ([7, 9, 14].includes(k) && r() > 0.3) this.snare(t, 0.035 * v);
    if (k % 2 === 0 || x > 0.7) this.hat(t, (k % 4 === 2 ? 0.036 : 0.017) * v);
  }
  /** 會咆哮的低音：失諧鋸齒波，濾波器一張一合 */
  private growl(m: number, t: number, d: number, v: number, cut: number, rate: number) {
    const lp = this.low(cut, 3, this.deck.duck), g = this.hold(v, t, 0.008, d, 0.05, lp), a = this.ctx!.createGain(); a.gain.value = cut * 0.7; a.connect(lp.frequency); this.osc('sine', rate, t, t + d + 0.06, a);
    for (const e of [-16, 16]) this.osc('sawtooth', hz(m + 12), t, t + d + 0.06, g).detune.value = e;
    this.osc('sine', hz(m), t, t + d + 0.06, this.hold(v * 1.2, t, 0.008, d, 0.05, this.deck.dry));
  }
  /** 管風琴：一顆波形裡就有好幾排音管 */
  private pipes(m: number, t: number, d: number, v: number, pan: number, to: AudioNode) { this.osc(this.pipe, hz(m), t, t + d + 0.1, this.hold(v, t, 0.02, d, 0.09, this.panned(pan, to))); }

  /** 破殼：弦樂頑固音型與定音鼓。外層只有弦樂在逼近，內層鼓組與破音吉他進場，核心變成快一倍的重擊 */
  private boss(q: Q) {
    const { k, bar, t, six, x, b, c, r, mode, note, dur, ph, rx } = q, d = this.deck, [rhy, solo] = d.amp!, root = b.b > 42 ? b.b - 12 : b.b, half = mode === 2;
    if (this.drop(q, (n, u, v) => this.voice('strings', n - 12, u, v * 0.3, 0, d.lead, six * 0.8, 0, 0.01))) return;
    // 短促的弦樂頑固音型：3+3+2 的重音
    const acc = k % 8 === 0 || k % 8 === 3 || k % 8 === 6;
    if (k % 2 === 0 || acc) this.voice('strings', c[acc ? 0 : 1 + ((k >> 1) % 3)] + (acc ? 0 : 12), t, acc ? 0.17 : 0.085, k % 4 ? 0.35 : -0.35, d.dry, six * 0.7, acc ? 2600 : 2200, 0.012);
    if (rx && k % 2) this.chip(this.pulse, c[[1, 2, 3, 2, 1, 3, 2, 3][k >> 1]] + 12, t, six * 0.6, 0.022 + ph * 0.007, k % 4 === 1 ? 0.6 : -0.6, d.wet);
    if (ph ? k % 2 === 0 : acc) this.bass(root < 33 ? root + 12 : root, t, six * 1.4, k % 8 ? 0.15 : 0.2);
    if (k === 0 && ph) { d.pad.frequency.setTargetAtTime(600 + x * 900, t, 1); this.reese(root < 33 ? root + 12 : root, t, six * 13, 0.03 + x * 0.025, 260 + x * 300); }
    if (note) {
      this.voice('strings', note - (ph ? 0 : 12), t, 0.17, -0.12, d.lead, Math.max(0.2, dur), 0, 0.02);
      if (ph) this.voice('guitar', note, t, 0.2, 0, solo, Math.max(0.12, dur * 0.95), 0);
      if (rx) ph ? this.supersaw(note - (ph === 2 ? 0 : 12), t, dur * 0.8, 0.024 + ph * 0.006, d.lead) : this.piano(note, t, 0.13, Math.max(0.3, dur * 0.8), 0.25, d.lead);
      else if (ph !== 1) this.voice('strings', note - (ph ? 12 : 0), t, ph ? 0.13 : 0.09, 0.15, d.lead, Math.max(0.2, dur), 0, 0.02);
      if (ph === 2 && mode === 1) this.voice('guitar', under(note, c), t, 0.13, 0.4, d.lead, dur, 3600);
    }
    if (ph && !half && (acc || (ph === 2 && k % 2 === 0))) for (const n of acc ? [0, 7] : [0]) this.voice('guitar', root + 12 + n, t + r() * 0.004, acc ? 0.17 : 0.11, 0, rhy, acc ? six * 1.3 : 0.05, acc ? 0 : 1000);
    // 核心：鋼琴十六分跑句穿過去
    if (ph === 2 && !half && !(rx && k % 2)) this.piano(c[[0, 1, 2, 3, 2, 3, 1, 2][k % 8]] + (k > 7 ? 24 : 12), t, 0.055, 0.1, k % 2 ? 0.5 : -0.5);
    if (ph === 0 || half) {
      if (k === 0 || k === 3 || (k === 6 && bar % 2) || (bar % 4 === 3 && k >= 10)) this.tom(t, k ? 72 : 60, k ? 0.13 : 0.22, 0.35);
      if (rx && k % 2 === 0) this.tom(t, k % 8 === 4 ? 130 : 105, k % 8 === 4 ? 0.13 : 0.05, 0.1);
      if (k % 4 === 2) this.hat(t, 0.02);
    } else if (ph === 1) {
      // 奔馳的馬蹄節奏
      if ([0, 3, 6, 8, 11, 14].includes(k) && (rx || k % 8 !== 3)) this.kick(t, k % 8 ? 0.22 : 0.3, 140, 48, 0.13);
      if (k === 4 || k === 12) this.crack(t, 0.17); if (rx && k === 15 && bar % 2) this.snare(t, 0.09);
      if (k % 2 === 0) this.hat(t, k % 4 ? 0.034 : 0.016);
    } else {
      if (k % 4 === 0 || (rx && bar % 2 && k > 8)) this.hard(t, k % 4 ? 0.2 : 0.3); if (k % 4 === 2) this.crack(t, 0.14);
      if (rx && k % 4 === 0) this.ride2(t); else this.hat(t, k % 2 ? 0.014 : 0.03);
    }
    if (bar === 7 && k >= 8) this.snare(t, 0.04 + ph * 0.015 + (k - 8) * 0.012);
    if (k === 0 && bar % 4 === 0 && ph) this.crash(t, bar ? 0.03 : 0.05);
  }
  private ride2(t: number) { this.nz(t, 0.16, 0.034, 'bandpass', 6500, 0.9, this.deck.dry, 0.002); }

  /** 白夜：鋼琴十六分跑句。外層只有鋼琴和一把琴，內層碎拍切進來，核心換成鋸齒波主奏與四拍大鼓 */
  private whitenight(q: Q) {
    const { k, bar, t, six, x, b, c, mode, note, dur, ph, rx } = q, d = this.deck, half = mode === 2, low = b.b > 43 ? b.b - 12 : b.b;
    if (this.drop(q, (n, u, v) => { this.piano(n, u, v * 0.24, 0.5, 0, d.lead); this.piano(n - 12, u, v * 0.18, 0.5, 0, d.lead); })) return;
    // 右手跑句：先往上捲兩圈，再從高處灑下來；句尾換成三度交錯
    const s = [...c].sort((a, z) => a - z), run = bar % 4 === 3 ? [0, 2, 1, 3, 2, 4, 3, 5, 4, 6, 5, 7, 6, 5, 3, 1] : bar % 2 ? [7, 6, 5, 4, 6, 5, 4, 3, 5, 4, 3, 2, 4, 3, 2, 1] : [0, 1, 2, 3, 1, 2, 3, 4, 2, 3, 4, 5, 3, 4, 5, 6];
    const at = (i: number) => s[i % 4] + 12 * (i >> 2);
    if (!half || k % 2 === 0) this.piano(at(run[k]) + 12, t, (k % 4 ? 0.075 : 0.12) * (half ? 1.2 : ph ? 1.1 : 0.95), half ? 0.4 : ph ? 0.14 : 0.3, 0.3 - run[k] * 0.08);
    if (rx && ph && k % 4 === 2) this.glass(at(run[k]) + 24, t, 0.045, 0.3, 0.5, d.lead);
    if (k % 8 === 0) this.piano(low, t, 0.17, six * 6, -0.2);
    if (note) {
      this.voice('strings', note - 12, t, ph ? 0.18 : 0.15, -0.2, d.lead, dur, 0, 0.03);
      if (ph === 1) this.voice('strings', note, t, 0.13, 0.25, d.lead, dur, 0, 0.03);
      if (ph === 2) this.supersaw(note, t, dur * 0.88, 0.036, d.lead); else this.glass(note, t, 0.06, Math.min(0.8, Math.max(0.3, dur)), 0, d.lead);
      if (rx) ph ? this.saw(under(note, c), t, dur * 0.8, 0.022 + ph * 0.004, d.lead) : this.glass(note, t + six * 3, 0.04, 0.6, 0.6, d.lead);
    }
    if (k === 0) { d.pad.frequency.setTargetAtTime(700 + x * 1500, t, 0.8); for (const n of [c[1], c[3]]) this.pad(n, t, six * 14, 0.05); }
    if (half) { if (k % 8 === 0) this.tom(t, 62, 0.2, 0.4); if (bar > 3 && (bar > 5 || k % 2 === 0)) this.snare(t, 0.02 + (bar - 4) * 0.016 + k * 0.001); return; }
    if (ph === 0) {
      if (k === 0 || (k === 10 && bar % 2)) this.tom(t, 60, k ? 0.13 : 0.22, 0.35); if (k === 8) this.rim(t, 0.07); if (k % 4 === 2) this.hat(t, 0.018);
      // remix：遠處的行進小鼓
      if (rx && [2, 3, 6, 8, 10, 11, 12, 14].includes(k)) this.snare(t, k % 4 ? 0.02 : 0.045);
    } else {
      if (k === 0 || k === 10) this.reese(low < 33 ? low + 12 : low, t, six * (k ? 4 : 7), 0.045 + x * 0.025, 320 + x * 420);
      if (ph === 1 || rx) this.breaks(q, ph === 1 ? 1 : 0.8);
      if (ph === 2) { if (k % 4 === 0) { this.hard(t, 0.26); this.pump4(t, 0.3, 0.05); } if (!rx) { if (k % 8 === 4) this.crack(t, 0.17); this.hat(t, k % 4 === 2 ? 0.038 : 0.015); } }
      if (rx && ph === 1 && [0, 3, 6, 11].includes(k)) for (const n of [c[1], c[3]]) this.stab(n + 12, t, six * 1.4, 0.03, 2000, n % 2 ? 0.5 : -0.5);
    }
    if (bar === 7 && k >= 8 && ph) { this.snare(t, 0.06 + (k - 8) * 0.015); if (k % 2 === 0) this.tom(t, 240 - (k - 8) * 16, 0.17, 0.14); }
    if (k === 0 && bar % 4 === 0 && ph) this.crash(t, bar ? 0.028 : 0.05);
  }

  /** 過載：電子短句。外層是半速、斷斷續續的訊號，內層四拍硬鼓全開，核心整面鋸齒波 */
  private overload(q: Q) {
    const { k, bar, t, six, x, b, c, mode, note, dur, part, ph, rx } = q, d = this.deck, half = mode === 2, low = b.b > 43 ? b.b - 12 : b.b;
    if (this.drop(q, (n, u, v) => { this.chip(this.square, n, u, six * 0.5, v * 0.09, 0, d.lead); this.chip(this.square, n - 12, u + six / 2, six * 0.4, v * 0.07, 0, d.lead); })) return;
    // 停頓：第四小節第三拍整團閉嘴，只剩一聲木頭
    if (!half && !part && bar === 3 && k >= 12) { if (k === 12 || k === 14) this.rim(t, 0.13); if (rx && k > 12) this.chop(c[k - 12] + 12, t, six * 0.6, 0.12, 0); return; }
    // 高速琶音，每半小節掉頭；外層只露出一半
    const a = c[k < 8 ? k % 4 : 3 - (k % 4)] + 12 * (1 + (k % 8 > 3 ? 1 : 0));
    if (ph || half || k % 8 < 5) this.chip(this.square, a, t, six * 0.55, 0.026 + ph * 0.006, k % 2 ? 0.6 : -0.6, d.wet);
    if (ph === 2 && bar % 2 && k >= 12) this.chip(this.square, a + 12, t + six / 2, six * 0.35, 0.022, 0.2, d.wet);
    if (note) {
      if (ph === 2) { this.supersaw(note, t, dur * 0.9, 0.065, d.lead); if (mode === 1) rx ? this.supersaw(under(note, c), t, dur * 0.85, 0.034, d.lead) : this.saw(note - 12, t, dur * 0.85, 0.03, d.lead); }
      else { this.chip(this.pulse, note - (ph ? 0 : 12), t, Math.min(dur * 0.7, six * 2.4), 0.085, 0, d.lead); if (ph) this.supersaw(note - 12, t, Math.min(dur * 0.7, six * 2.4), 0.035, d.lead); }
      this.glass(note, t, 0.05, 0.4, 0.3, d.lead);
      if (rx && ph < 2) this.chop(note, t + six * (ph ? 0 : 3), Math.min(dur * 0.5, six * 1.8), 0.06 + ph * 0.02, ph ? -0.35 : 0.6);
    }
    if (half) {
      if (k === 0) { d.pad.frequency.setTargetAtTime(500 + bar * 260, t, 0.5); c.forEach(n => this.pad(n, t, six * 14, 0.05, true)); this.sub(low, t, six * 14, 0.11); }
      if (k % 8 === 0) this.kick(t, 0.24); if (bar > 3 && (bar > 5 || k % 2 === 0)) this.snare(t, 0.025 + (bar - 4) * 0.018 + k * 0.0012);
      return;
    }
    if (ph === 0) {
      if (k === 0) this.sub(low, t, six * 9, 0.13); if (rx && (k === 6 || k === 11)) this.growl(low, t, six * 1.8, 0.05, 700, 1 / (six * 2));
      if (k === 0 || k === 10) this.hard(t, 0.26); if (k === 8) { this.clap(t, 0.08); this.snare(t, 0.08); } if (k % 4 === 2) this.hat(t, 0.028);
    } else {
      if (k % 4 === 0) { this.hard(t, 0.3); this.pump4(t, 0.45, 0.045); } else if (bar % 4 === 3 && k > 8 && (ph === 2 || rx)) this.hard(t, 0.2);
      // 反拍低音，跟大鼓一人一下
      if (k % 4) this.oldSynthBass(low + (k % 4 === 3 ? 12 : 0), t, six * 0.8, k % 4 === 2 ? 0.14 : 0.085, 420 + x * 700);
      if (ph === 2 && [0, 3, 6, 10, 12].includes(k)) (rx ? c.slice(1) : [c[1], c[3]]).forEach((n, i) => this.stab(n + 12, t, six * 1.5, 0.028, 2400, (i - 1) * 0.6));
      if (k === 4 || k === 12) { this.clap(t, 0.09); this.snare(t, 0.09); }
      if (k % 4 === 2) this.openHat(t, 0.04); else if (ph === 2 || rx) this.hat(t, 0.015);
    }
    if (bar === 7 && k >= 8) this.snare(t, 0.06 + (k - 8) * 0.014);
    if (k === 0 && bar % 4 === 0 && ph) this.crash(t, bar ? 0.028 : 0.05);
  }

  /** 鬼燈：箏與太鼓。外層是祭典前的鼓聲，內層四拍電子鼓接手，核心箏與鋸齒波一起狂奔 */
  private lantern(q: Q) {
    const { k, bar, t, six, x, b, c, r, mode, note, dur, ph, rx } = q, d = this.deck, half = mode === 2, low = b.b > 43 ? b.b - 12 : b.b;
    const koto = (n: number, u: number, v: number, pan: number, len = six * 2.5) => this.voice('guitar', n, u, v, pan, d.lead, len, 4600);
    if (this.drop(q, (n, u, v) => koto(n - 12, u, v * 0.4, 0, six))) return;
    if (note) {
      // 每個長音前面先撥一下上面的鄰音
      if (dur >= six * 3) koto(note + 1, t - six * 0.32, 0.12, 0.1, 0.03);
      koto(note, t, 0.27, 0.1, Math.max(0.25, dur * 0.9)); if (ph ? ph === 1 || !rx : rx) koto(note - 12, t, 0.15, -0.2, Math.max(0.2, dur * 0.7));
      if (ph) this.supersaw(note - (ph === 2 ? 0 : 12), t, dur * 0.85, 0.022 + ph * 0.012, d.lead);
      if (rx && ph === 0) this.glass(note, t + six * 2, 0.05, 0.5, 0.5, d.lead);
      // 核心：長音改成輪指
      if (ph === 2 && dur >= six * 4) for (let i = 1; i < 6; i++) koto(note, t + i * six * 0.66, 0.1, i % 2 ? 0.4 : -0.3, 0.03);
    }
    if (!half && (ph === 2 || (ph === 1 && k % 2 === 0) || k % 8 === 5)) this.voice('guitar', c[[0, 1, 2, 3, 2, 1, 3, 2][k % 8]] + 12, t, ph ? 0.075 : 0.1, k % 2 ? 0.55 : -0.55, d.wet, 0.06, 4000);
    if (k === 0) { d.pad.frequency.setTargetAtTime(500 + x * 1100, t, 1); for (const n of [c[0], c[2]]) this.pad(n, t, six * 14, 0.045); }
    if (ph === 0 || half) {
      const hit = (bar % 2 ? [0, 3, 6, 8, 10, 12, 14] : [0, 6, 8, 14]).includes(k); if (hit) this.tom(t, k % 8 ? 92 : 64, k % 8 ? 0.17 : 0.32, k % 8 ? 0.18 : 0.38);
      if (k === 4 || k === 12) this.wood(t, 1150, 0.09); if (k === 0) this.sub(low, t, six * 12, 0.09);
      if (rx && k % 4 === 2) this.rim(t, 0.05); if (half && bar > 3) this.tom(t, 150 + bar * 8, 0.03 + (bar - 4) * 0.025 + k * 0.002, 0.08);
    } else {
      if (k % 4 === 0) { this.hard(t, 0.29); this.pump4(t, 0.35, 0.05); }
      if (ph === 1 ? k === 4 || k === 12 : k % 4 === 2) { this.crack(t, 0.14); if (k % 8 === 4) this.clap(t, 0.06); }
      if ([3, 6, 11, 14].includes(k)) this.tom(t, k > 8 ? 120 : 96, 0.13, 0.13);
      if (k % 4 && (ph === 1 || k % 4 !== 1)) this.oldSynthBass(low, t, six * 0.8, k % 4 === 2 ? 0.13 : 0.08, 420 + x * 600);
      if (rx && [0, 3, 6, 11].includes(k)) for (const n of [c[1], c[3]]) this.stab(n + 12, t, six * 1.1, 0.036, 2300, n % 2 ? 0.55 : -0.55);
      if (rx && ph === 2) { this.chip(this.square, c[3 - (k % 4)] + 24, t, six * 0.5, 0.03, k % 2 ? -0.6 : 0.6, d.wet); if ([7, 9, 15].includes(k)) this.snare(t, 0.07); if (bar % 2 && k > 12) this.hard(t, 0.18); }
      this.hat(t, k % 4 === 2 ? 0.034 : 0.012);
    }
    // 句尾的吆喝：一把往下滑的聲音
    if (bar % 4 === 3 && k === 14 && !half) { this.osc(this.felt, 620, t, t + 0.2, this.env(0.09, t, 0.01, 0.17, d.wet)).frequency.exponentialRampToValueAtTime(330, t + 0.17); if (r() > 0.5) this.wood(t, 900, 0.08); }
    if (k === 0 && bar % 4 === 0 && ph) this.crash(t, 0.035);
  }

  /** 深淵：低音當主角。外層幾乎只有心跳與水滴，內層半速重拍配咆哮低音，核心碎拍全開 */
  private abyss(q: Q) {
    const { k, bar, t, six, x, b, c, r, mode, note, dur, ph, rx } = q, d = this.deck, half = mode === 2, low = b.b > 43 ? b.b - 12 : b.b, root = low < 34 ? low + 12 : low;
    if (this.drop(q, (n, u, v) => this.stab(n - 24, u, six * 0.8, v * 0.13, 3000, 0))) return;
    if (note) {
      this.glass(note, t, ph ? 0.08 : 0.14, Math.min(1.2, Math.max(0.4, dur)), 0.15, d.lead);
      if (ph) this.saw(note - 12, t, dur * 0.85, ph === 1 ? 0.045 : 0.03, d.lead);
      if (ph === 2) this.supersaw(note, t, dur * 0.88, 0.045, d.lead);
      if (rx) ph ? this.chop(note, t + six * 0.05, Math.min(dur * 0.6, six * 3), 0.06, -0.3) : this.piano(note - 12, t, 0.15, 0.9, -0.2, d.lead);
    }
    if (k === 0) { d.pad.frequency.setTargetAtTime(380 + x * 900, t, 1.2); for (const n of [c[1], c[3]]) this.pad(n, t, six * 14, ph ? 0.045 : 0.065, true); }
    if (ph === 0 || half) {
      if (k === 0) this.sub(root - 12 < 28 ? root : root - 12, t, six * 13, 0.12);
      if (k === 0 || k === 3) this.kick(t, k ? 0.15 : 0.26, 85, 42, 0.24); // 心跳
      if ([2, 5, 7, 10, 13, 15].includes(k) && r() > 0.25) this.hat(t, 0.012 + r() * 0.016);
      if (k === 12 && bar % 2) this.chip(this.felt, c[3] + 24, t, six * 0.8, 0.05, r() - 0.5, d.lead); // 水滴
      if (rx) { if (k % 2 === 0) this.chip(this.square, c[(k >> 1) % 4] + 12, t, six * 0.7, 0.026, k % 4 ? 0.6 : -0.6, d.lead); if (k === 8) this.rim(t, 0.08); }
      if (half && bar > 3 && (bar > 5 || k % 2 === 0)) this.snare(t, 0.03 + (bar - 4) * 0.02);
      return;
    }
    // 低音自己問、自己答：前半句長，後半句切碎
    const say = (bar % 2 ? { 0: 2.6, 3: 2.6, 6: 1.6, 8: 1.4, 10: 1.4, 12: 1.4, 14: 1.6 } : { 0: 5.4, 6: 1.6, 10: 2.6, 13: 2.4 } as Record<number, number>)[k as 0];
    if (say) this.growl(root + (k === 13 || k === 14 ? 12 : k === 10 ? 7 : 0), t, six * say * 0.9, 0.085 + x * 0.02, 520 + x * 700, 1 / (six * (say > 3 ? 2 : 1.34)));
    if (ph === 1 && !rx) {
      if (k === 0 || k === 6 || (k === 10 && bar % 2)) this.hard(t, k ? 0.22 : 0.33); if (k === 8) { this.crack(t, 0.2); this.clap(t, 0.09); }
      if (k % 2 === 0) this.hat(t, k % 4 ? 0.03 : 0.016); if (bar % 2 && k > 12) this.hat(t + six / 2, 0.02);
    } else { this.breaks(q, ph === 2 ? 1.1 : 0.95); if (ph === 2 && k % 8 === 0) this.hard(t, 0.26); if (ph === 2 && rx && k % 4 === 0) this.ride2(t); }
    if (rx && k % 8 === 3) for (const n of [c[1], c[3]]) this.stab(n + 12, t, six * 2, 0.032, 1900, n % 2 ? 0.5 : -0.5);
    if (bar === 7 && k >= 8) this.snare(t, 0.05 + (k - 8) * 0.016);
    if (k === 0 && bar % 4 === 0) this.crash(t, bar ? 0.03 : 0.05);
  }

  /** 假面舞會：快三拍。外層是音樂盒與撥弦在轉圈，內層管風琴推門進來，核心變成停不下來的狂舞 */
  private masquerade(q: Q) {
    const { k, bar, t, six, b, c, mode, note, dur, ph, rx } = q, d = this.deck, half = mode === 2, low = b.b > 45 ? b.b - 12 : b.b;
    // 大鍵琴：吉他的頭加上方波的亮
    const harp = (n: number, u: number, v: number, pan: number, len: number) => { this.voice('guitar', n, u, v, pan, d.lead, len, 5200); this.chip(this.pulse, n, u, Math.min(len, 0.12), v * 0.16, pan, d.lead); };
    if (this.drop(q, (n, u, v) => harp(n - 12, u, v * 0.36, 0, six), 12)) return;
    if (note) {
      harp(note, t, ph ? 0.2 : 0.24, 0.12, Math.max(0.12, dur * 0.8));
      if (ph) this.pipes(note, t, dur * 0.9, 0.05 + ph * 0.008, -0.15, d.lead);
      if (ph === 2) this.voice('strings', note - 12, t, 0.16, 0.25, d.lead, dur, 0, 0.02);
      if (rx) ph ? this.supersaw(note - (ph === 1 ? 12 : 0), t, dur * 0.8, 0.02 + ph * 0.007, d.lead) : this.glass(note, t, 0.07, 0.5, -0.3, d.lead);
    } else if (half && k % 2 === 0) this.glass(c[[0, 2, 1, 3, 2, 1][k >> 1]] + 12, t, 0.09, 0.5, 0.2, d.lead);
    // 蹦、恰、恰
    if (k === 0) this.bass(low < 33 ? low + 12 : low, t, six * 3, 0.21); else if (k % 4 === 0) for (const n of [c[1], c[3]]) this.voice('guitar', n, t, 0.1, -0.35, d.wet, 0.08, 3000);
    if (k === 0 && ph && !half) c.slice(1).forEach((n, i) => this.pipes(n - (n > 62 ? 12 : 0), t, six * 11, 0.022 + ph * 0.006, (i - 1) * 0.5, d.duck));
    // 核心：十六分音階在兩手之間轉
    if (ph === 2 && !half) { const s = [...c].sort((a, z) => a - z), i = bar % 2 ? 11 - k : k; this.chip(this.square, s[i % 4] + 12 * (1 + (i >> 2 ? 1 : 0)), t, six * 0.6, 0.03, k % 2 ? 0.6 : -0.6, d.wet); }
    if (rx && ph < 2 && k % 2 === 0 && !half) this.wood(t, k % 4 ? 1500 : 1900, 0.035); // 走動的時鐘
    if (ph === 0 || half) {
      if (k === 0) this.tom(t, bar % 2 ? 74 : 62, 0.2, 0.3); if (k === 8 && bar % 2) this.rim(t, 0.05);
      if (half && bar > 3) this.snare(t, 0.02 + (bar - 4) * 0.018 + k * 0.001);
    } else if (ph === 1) {
      if (k === 0 || (rx && k === 6)) this.kick(t, k ? 0.2 : 0.32, 140, 48, 0.15); if (k === 4 || k === 8) this.crack(t, 0.11); if (k % 2 === 0) this.hat(t, k % 4 ? 0.03 : 0.015);
    } else {
      if (k % 4 === 0) { this.hard(t, 0.29); this.pump4(t, 0.3, 0.05); } if (k % 4 === 2) this.crack(t, 0.14); this.hat(t, k % 2 ? 0.014 : 0.026);
      if (rx && k % 4 === 3) this.oldSynthBass(low < 33 ? low + 12 : low, t, six * 0.8, 0.1, 900);
      if (k % 4 === 2) this.oldSynthBass(low < 33 ? low + 12 : low, t, six * 1.2, 0.12, 800);
    }
    if (bar === 7 && k >= 4) { this.snare(t, 0.03 + ph * 0.02 + (k - 4) * 0.01); if (k % 2 === 0) this.tom(t, 250 - k * 14, 0.13, 0.13); }
    if (k === 0 && bar % 4 === 0 && ph) this.crash(t, 0.035);
  }

  // ── 音色 ──
  private env(peak: number, t: number, a: number, d: number, to: AudioNode) {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    g.connect(to); return g;
  }
  /** 有持續段的包絡 */
  private hold(peak: number, t: number, a: number, len: number, rel: number, to: AudioNode) {
    const g = this.ctx!.createGain(), e = t + Math.max(a, len);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.linearRampToValueAtTime(peak * 0.7, e); g.gain.linearRampToValueAtTime(0.0001, e + rel);
    g.connect(to); return g;
  }
  private osc(type: Wave, f: number, t: number, end: number, to: AudioNode | AudioParam) {
    const o = this.ctx!.createOscillator(); if (typeof type === 'string') o.type = type as OscillatorType; else o.setPeriodicWave(type);
    o.frequency.setValueAtTime(f, t); o.connect(to as AudioNode); o.start(t); o.stop(end); return o;
  }
  private panned(p: number, to: AudioNode) { const c = this.ctx!; if (!p || !c.createStereoPanner) return to; const n = c.createStereoPanner(); n.pan.value = p; n.connect(to); return n; }
  private low(f: number, q: number, to: AudioNode) { const b = this.ctx!.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }
  /** 播一個取樣音；d 是按住的秒數（0 表示讓它自然衰減），cut 是柔化用的低通 */
  private voice(name: Voice, m: number, t: number, v: number, pan: number, to: AudioNode, d = 0, cut = 0, a = 0) {
    const ctx = this.ctx!, bank = BANKS[name], bufs = this.samples.get(name), g = ctx.createGain();
    let out = this.panned(pan, to); if (cut) out = this.low(cut, 0.4, out); g.connect(out);
    if (!bufs) { this.synth(name, m, t, v, d, g, a); return; }
    let i = 0; bank.notes.forEach((n, j) => { if (Math.abs(n - m) < Math.abs(bank.notes[i] - m)) i = j; });
    const s = ctx.createBufferSource(), rate = 2 ** ((m - bank.notes[i]) / 12);
    // 弦樂取樣開頭有四分之一秒的漸入，斷奏要跳過才咬得住拍子
    const skip = name === 'strings' && a && a <= 0.06 ? 0.24 : 0, whole = (bufs[i].duration - skip) / rate;
    s.buffer = bufs[i]; s.playbackRate.value = rate; s.connect(g);
    if (a) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * bank.gain, t + a); } else g.gain.setValueAtTime(v * bank.gain, t);
    s.start(t, skip);
    if (d && d < whole - 0.05) { const r = a > 0.06 ? Math.max(0.12, a * 0.6) : 0.07; g.gain.setTargetAtTime(0, t + Math.max(a, d), r); s.stop(Math.min(t + whole, t + Math.max(a, d) + r * (to === this.deck.pad ? 3 : 4.2))); } else s.stop(t + whole);
  }
  /** 後備：取樣載入失敗時，改用舊引擎的即時合成音色 */
  private synth(name: Voice, m: number, t: number, v: number, d: number, to: GainNode, a: number) {
    const f = hz(m), n = Math.min(d || 1.1, 3);
    if (name === 'strings') { const g = this.hold(v * 0.5, t, a || 0.4, d, 0.4, to); this.osc('sawtooth', f, t, t + Math.max(a || 0.4, d) + 0.42, g).detune.value = -7; this.osc('triangle', f, t, t + Math.max(a || 0.4, d) + 0.42, g).detune.value = 6; return; }
    const g = this.env(v * 0.6, t, a || 0.004, n, to), end = t + (a || 0.004) + n;
    if (name === 'piano') this.osc(this.felt, f, t, end, g);
    else if (name === 'guitar') this.osc(this.pulse, f, t, end, this.low(1800, 0.6, g));
    else if (name === 'bass') { this.osc('sine', f, t, end, g); this.osc('triangle', f * 2, t, end, this.env(v * 0.15, t, 0.01, n * 0.6, to)); }
    else {
      const o = this.osc('sine', f, t, end, g);
      if (name === 'vibes') this.osc('sine', f * 2.003, t, end, this.env(v * 0.18, t, 0.004, n * 0.5, to));
      else this.osc('sine', f * (name === 'rhodes' ? 1 : 3.01), t, t + 0.37, this.env(f * 1.1, t, 0.002, name === 'rhodes' ? 0.35 : 0.09, o.frequency as unknown as AudioNode));
    }
  }
  // 舊引擎的復古音色：〈像素〉〈夜行〉專用
  private oldPad(m: number, t: number, len: number, v = 0.055, wide = false) {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + len * 0.35); g.gain.setValueAtTime(v, t + len * 0.75); g.gain.linearRampToValueAtTime(0.0001, t + len * 1.25);
    g.connect(this.deck.pad);
    this.osc('sawtooth', hz(m), t, t + len * 1.26, wide ? this.panned(-0.8, g) : g).detune.value = wide ? -9 : -7;
    this.osc(wide ? 'sawtooth' : 'triangle', hz(m), t, t + len * 1.26, wide ? this.panned(0.8, g) : g).detune.value = wide ? 9 : 6;
  }
  private oldSynthBass(m: number, t: number, d: number, v: number, cut: number) {
    const lp = this.low(cut, 1.5, this.deck.dry), g = this.hold(v, t, 0.006, d * 0.7, d * 0.3, lp);
    lp.frequency.setValueAtTime(cut * 2.2, t); lp.frequency.exponentialRampToValueAtTime(cut, t + d * 0.6);
    this.osc('sawtooth', hz(m), t, t + d + 0.02, g); this.osc('square', hz(m), t, t + d + 0.02, g).detune.value = 5;
  }
  private oldTriBass(m: number, t: number, d: number, v: number) { this.osc('triangle', hz(m), t, t + d + 0.02, this.hold(v, t, 0.005, d * 0.7, d * 0.3, this.deck.dry)); this.osc(this.square, hz(m + 12), t, t + d, this.env(v * 0.3, t, 0.004, d * 0.95, this.deck.dry)); }
  /** 晶片音色；vib 給長音加抖音 */
  private chip(w: Wave, m: number, t: number, d: number, v: number, pan: number, to: AudioNode, vib = false) {
    const f = hz(m), o = this.osc(w, f, t, t + d + 0.05, this.hold(v, t, 0.004, d, 0.04, this.panned(pan, to)));
    if (vib) { const g = this.ctx!.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(f * 0.007, t + d * 0.6); g.connect(o.frequency); this.osc('sine', 6, t, t + d + 0.05, g); }
  }
  /** 合成器主奏：兩顆微失諧鋸齒波，濾掉尖端 */
  private saw(m: number, t: number, d: number, v: number, to: AudioNode) {
    const lp = this.low(2300, 0.7, to), g = this.hold(v, t, 0.02, d, 0.14, lp); lp.frequency.setValueAtTime(3400, t); lp.frequency.exponentialRampToValueAtTime(1700, t + Math.max(0.2, d));
    for (const e of [-6, 6]) this.osc('sawtooth', hz(m), t, t + d + 0.18, g).detune.value = e;
  }
  /** 閘門殘響小鼓：響滿一小段後突然收掉 */
  private gated(t: number, v: number) {
    const c = this.ctx!, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = 1500; b.Q.value = 0.4;
    g.gain.setValueAtTime(v, t); g.gain.linearRampToValueAtTime(v * 0.45, t + 0.05); g.gain.setValueAtTime(v * 0.45, t + 0.17); g.gain.linearRampToValueAtTime(0.0001, t + 0.2);
    s.connect(b); b.connect(g); g.connect(this.deck.dry); s.start(t, (t * 7.3) % 1.9); s.stop(t + 0.21);
    this.osc('triangle', 205, t, t + 0.12, this.env(v, t, 0.001, 0.1, this.deck.dry)).frequency.exponentialRampToValueAtTime(150, t + 0.08);
  }
  /** 弦樂鋪底：慢慢進、慢慢退，和下一小節重疊 */
  private pad(m: number, t: number, len: number, v = 0.055, wide = false) { this.voice('strings', m, t, v * 1.5, wide ? (m % 3 - 1) * 0.5 : 0, this.deck.pad, len, 0, Math.min(1.1, len * 0.35)); }
  private kalimba(m: number, t: number, v: number, pan: number, to: AudioNode, d = 0) { this.voice('kalimba', m, t, v * 1.6, pan, to, d); }
  /** 鐵琴：長音 */
  private glass(m: number, t: number, v: number, d: number, pan: number, to: AudioNode) { this.voice('vibes', m, t, v * 1.5, pan, to, d); }
  private bass(m: number, t: number, d: number, v: number, _bright = 0.3) { this.voice('bass', m, t, v * 1.5, 0, this.deck.dry, d * 0.8, 900); }
  private synthBass(m: number, t: number, d: number, v: number, cut: number) { this.voice('bass', m, t, v * 1.5, 0, this.deck.dry, d, Math.min(1000, cut + 200)); }
  private triBass(m: number, t: number, d: number, v: number) { this.voice('bass', m, t, v * 1.6, 0, this.deck.dry, d, 800); }
  private keys(m: number, t: number, v: number, d: number, pan: number, to: AudioNode = this.deck.wet) { this.voice('rhodes', m, t, v * 1.7, pan, to, d, 2600); }
  private piano(m: number, t: number, v: number, d: number, pan: number, to: AudioNode = this.deck.wet) { this.voice('piano', m, t, v * 1.7, pan, to, d, 900 + v * 9000); }
  private pizz(m: number, t: number, v: number, pan: number) { this.voice('guitar', m, t, v * 1.6, pan, this.deck.wet, 0.3, 2200); }
  private pluck(m: number, t: number, v: number, pan: number, to: AudioNode = this.deck.wet) { this.voice('guitar', m, t, v * 1.9, pan, to, 0.55, 2600); }
  private marimba(m: number, t: number, v: number, pan: number, to: AudioNode) { this.voice('kalimba', m, t, v * 1.3, pan, to, 0.35, 2400); }
  /** 柔和的持續音，墊在旋律底下 */
  private blow(m: number, t: number, d: number, v: number, to: AudioNode) { this.voice('rhodes', m, t, v * 1.8, 0, to, d, 1500, 0.05); }
  private snare(t: number, v: number) { this.nz(t, 0.15, v * 0.8, 'bandpass', 2000, 0.5, this.deck.dry, 0.012); this.osc('sine', 180, t, t + 0.09, this.env(v * 0.5, t, 0.003, 0.07, this.deck.dry)); }
  private kick(t: number, v: number, f = 118, to = 44, d = 0.24) { const o = this.osc('sine', f, t, t + d + 0.02, this.env(v, t, 0.002, d, this.deck.dry)); o.frequency.exponentialRampToValueAtTime(to, t + d / 2); this.osc('triangle', f * 2.4, t, t + 0.03, this.env(v * 0.2, t, 0.001, 0.025, this.deck.dry)); }
  private tom(t: number, f: number, v: number, d = 0.2) { const o = this.osc('sine', f * 1.35, t, t + d + 0.02, this.env(v, t, 0.002, d, this.deck.wet)); o.frequency.exponentialRampToValueAtTime(f, t + 0.06); this.osc('triangle', f * 2, t, t + 0.06, this.env(v * 0.25, t, 0.001, 0.05, this.deck.wet)); }
  private wood(t: number, f: number, v: number, to: AudioNode = this.deck.wet) { this.osc('sine', f, t, t + 0.07, this.env(v, t, 0.001, 0.06, to)); this.osc('triangle', f * 1.51, t, t + 0.03, this.env(v * 0.4, t, 0.001, 0.025, to)); }
  private nz(t: number, d: number, v: number, type: BiquadFilterType, f: number, q: number, to: AudioNode, a = 0.001) {
    const s = this.ctx!.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const b = this.ctx!.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, t); b.Q.value = q;
    s.connect(b); b.connect(this.env(v, t, a, d, to)); s.start(t, (t * 7.3) % 1.9); s.stop(t + a + d + 0.02); return b;
  }
  // remix 用的音色
  /** 沉低音：正弦波加一點泛音，手機喇叭才聽得到 */
  private sub(m: number, t: number, d: number, v: number) { this.osc('sine', hz(m), t, t + d + 0.08, this.hold(v, t, 0.008, d, 0.06, this.deck.dry)); this.osc(this.felt, hz(m + 12), t, t + d + 0.08, this.hold(v * 0.55, t, 0.006, d * 0.8, 0.06, this.deck.dry)); }
  /** 兩顆失諧鋸齒波互相擺動的低音 */
  private reese(m: number, t: number, d: number, v: number, cut: number) {
    const lp = this.low(cut, 1, this.deck.duck), g = this.hold(v, t, 0.02, d, 0.08, lp); lp.frequency.setValueAtTime(cut, t); lp.frequency.linearRampToValueAtTime(cut * 1.7, t + d);
    for (const e of [-11, 11]) this.osc('sawtooth', hz(m + 12), t, t + d + 0.1, g).detune.value = e;
    this.osc('sine', hz(m), t, t + d + 0.1, this.hold(v * 1.5, t, 0.012, d, 0.08, this.deck.dry));
  }
  /** 合成器短和弦：開口很快收掉 */
  private stab(m: number, t: number, d: number, v: number, cut: number, pan: number) {
    const lp = this.low(cut, 1.2, this.panned(pan, this.deck.duck)), g = this.env(v, t, 0.004, d, lp); lp.frequency.setValueAtTime(cut * 2, t); lp.frequency.exponentialRampToValueAtTime(cut * 0.5, t + d);
    for (const e of [-8, 8]) this.osc('sawtooth', hz(m), t, t + d + 0.02, g).detune.value = e;
  }
  private clap(t: number, v: number) { for (const [e, a] of [[0, 0.6], [0.012, 0.6], [0.024, 1]]) this.nz(t + e, a < 1 ? 0.02 : 0.13, v * a, 'bandpass', 1500, 0.7, this.deck.wet, 0.002); }
  private rim(t: number, v: number) { this.wood(t, 1680, v); this.nz(t, 0.02, v * 0.5, 'bandpass', 2600, 1, this.deck.dry); }
  private shaker(t: number, v: number) { this.nz(t, 0.05, v * 1.3, 'bandpass', 5600, 0.8, this.deck.dry, 0.022); }
  private openHat(t: number, v: number) { this.nz(t, 0.17, v * 1.2, 'bandpass', 6800, 0.6, this.deck.dry, 0.004); }
  private crash(t: number, v: number) { this.nz(t, 1.5, v, 'highpass', 4200, 0.4, this.deck.wet, 0.004); }
  /** 側鏈：大鼓一下，其他聲部讓開再回來 */
  private pump4(t: number, depth: number, back: number) { const g = this.deck.duck.gain; g.setTargetAtTime(1 - depth, t, 0.012); g.setTargetAtTime(1, t + 0.08, back); }

  private hat(t: number, v: number) { this.nz(t, 0.06, v * 1.4, 'bandpass', 6200, 0.6, this.deck.dry, 0.006); }

  // ── 音效 ──（音高一律取自正在響的和弦）
  private get ok() { return !!this.ctx && this.opened && this.sfxVol > 0.001; }
  private get now() { return this.ctx!.currentTime + 0.001; }
  /** 依序敲和弦音 [第幾個音, 延遲秒數] */
  private run(t: number, v: number, notes: [number, number][], spread = 0) { const n = notes.length; notes.forEach(([i, d], j) => this.kalimba(this.tone(i, t), t + d, v * 0.55, n > 1 ? (j / (n - 1) - 0.5) * spread : 0, this.sfxWet, 0.45)); }
  /** 玩家出手時配樂旋律退後，換玩家當主旋律 */
  private yield(t: number, hold = 0.7) { const g = this.deck.lead.gain; g.cancelScheduledValues(t); g.setTargetAtTime(0.62, t, 0.04); g.setTargetAtTime(1, t + hold * 0.6, 0.4); }
  private whoosh(t: number, out: number, pan: number, v = 0.075) { this.nz(t, 0.09, v, 'bandpass', 500, 0.8, this.panned(pan, this.sfx), out).frequency.exponentialRampToValueAtTime(3600, t + out); }
  private climb(combo: number) { return Math.min(Math.max(combo, 1) - 1, 6) + (combo > 7 ? [1, 2, 1, 0][(combo - 8) % 4] : 0); }
  press() { if (this.ok) this.nz(this.now, 0.018, 0.12, 'bandpass', 3200, 1.4, this.sfx); }
  ui() { if (this.ok) this.run(this.now, 0.12, [[3, 0]]); }
  fly(combo: number, long: number, pan = 0, t = this.ok ? this.now : 0) {
    if (!this.ok) return;
    const up = this.climb(combo);
    this.kalimba(this.tone(up, t), t, 0.13, pan * 0.5, this.sfxWet, 0.28);
    if (combo >= 4) this.kalimba(this.tone(up - 2, t), t + 0.012, 0.05, -pan * 0.5, this.sfxWet, 0.22);
    if (up < 3) this.kalimba(this.tone(up, t) + 12, t, 0.05, pan * 0.5, this.sfxWet, 0.2);
    this.yield(t); this.whoosh(t, 0.14 + Math.sqrt(Math.min(long, 16)) * 0.075, pan);
  }
  /** 連動箭一起離場：左右各一個音，合成雙音 */
  pair(combo: number) {
    if (!this.ok) return; const t = this.now, up = this.climb(combo);
    this.kalimba(this.tone(up, t), t, 0.11, -0.45, this.sfxWet, 0.3); this.kalimba(this.tone(up + 2, t), t + 0.018, 0.1, 0.45, this.sfxWet, 0.3);
    this.yield(t); this.whoosh(t, 0.36, 0);
  }
  /** 箭離開盤面：極輕的一聲「嗒」，接著起飛那個音往上；短時間內放越多支越小聲 */
  exit(combo: number, heat: number, pan: number) {
    if (!this.ok) return; const t = this.now, v = 0.07 / (1 + Math.max(0, heat - 0.5) * 0.7); if (v < 0.012) return;
    this.osc('sine', hz(this.tone(this.climb(combo) + 2, t) + 12), t, t + 0.06, this.env(v, t, 0.002, 0.035, this.panned(pan * 0.5, this.sfx)));
  }
  hit() {
    if (!this.ok) return; const t = this.now, k = 0.95 + Math.random() * 0.1;
    const o = this.osc('sine', 190 * k, t, t + 0.3, this.env(0.3, t, 0.004, 0.2, this.sfx)); o.frequency.exponentialRampToValueAtTime(58, t + 0.14);
    this.nz(t, 0.06, 0.18, 'lowpass', 900, 0.8, this.sfx);
    this.osc('triangle', 98, t, t + 0.16, this.env(0.08, t, 0.002, 0.14, this.sfx));
    this.knock(t, 0.38, 620 * k, 0.12); this.dip(t, 0.35, 0.18);
  }
  /** 配樂讓開一下：剩 to 倍，hold 秒後慢慢回來 */
  private dip(t: number, to: number, hold: number, back = 0.35) { const g = this.duck.gain; g.cancelScheduledValues(t); g.setTargetAtTime(to, t, 0.015); g.setTargetAtTime(1, t + hold, back); }
  /** 重擊的中頻「叩」：手機喇叭放不出 200 Hz 以下，少了這層就只剩悶聲 */
  private knock(t: number, v: number, f: number, d: number) {
    this.osc('triangle', f, t, t + d + 0.03, this.env(v, t, 0.001, d, this.sfx)).frequency.exponentialRampToValueAtTime(f * 0.42, t + d * 0.7);
    this.nz(t, 0.045, v * 1.1, 'bandpass', f * 3, 0.9, this.sfx);
  }
  /** 低頻重擊：打破外殼、反擊、打核心；w 為力道 0..1 */
  thud(w = 1) {
    if (!this.ok) return; const t = this.now;
    this.osc('sine', 150, t, t + 0.42, this.env(0.42 * w, t, 0.002, 0.3, this.sfx)).frequency.exponentialRampToValueAtTime(38, t + 0.16);
    this.nz(t, 0.05, 0.26 * w, 'lowpass', 1800, 0.7, this.sfx); if (w > 0.6) this.nz(t + 0.01, 0.16, 0.07 * w, 'bandpass', 2600, 0.8, this.sfxWet);
    this.knock(t, 0.4 * w, 520 * (0.95 + Math.random() * 0.1), 0.17); if (w > 0.5) this.dip(t, 0.45, 0.13, 0.22);
  }
  /**
   * 核心戰打中的那一下：短、準、有音高，跟著曲子正在唱的那個音。
   * 點是木琴敲擊、滑是刀出鞘、按住是撥弦、雙押多一記低頻；完美再疊一層亮光
   */
  strike(kind: 'tap' | 'swipe' | 'hold' | 'bend' | 'twin', perfect: boolean, pitch: number, pan = 0) {
    if (!this.ok) return; const t = this.now, n = pitch > 30 ? pitch + (pitch < 66 ? 12 : 0) : this.tone(3, t), f = hz(n), v = perfect ? 1 : 0.62, out = this.panned(pan * 0.5, this.sfx);
    if (kind !== 'bend') { // 共同的起音：手機喇叭聽得到的中頻「嗒」
      this.osc('triangle', 900, t, t + 0.05, this.env(0.24 * v, t, 0.001, 0.032, out)).frequency.exponentialRampToValueAtTime(300, t + 0.03);
      this.nz(t, 0.02, 0.2 * v, 'bandpass', 3400, 0.9, out);
    }
    if (kind === 'tap') { this.osc('triangle', f, t, t + 0.2, this.env(0.17 * v, t, 0.001, 0.15, this.sfxWet)); this.osc('sine', f * 3.93, t, t + 0.07, this.env(0.06 * v, t, 0.001, 0.045, out)); }
    else if (kind === 'swipe') {
      const b = this.nz(t, 0.05, 0.3 * v, 'bandpass', 1500, 1.6, this.sfxWet, 0.12); b.frequency.exponentialRampToValueAtTime(7800, t + 0.09);
      for (const [r, g] of [[2, 0.1], [2.997, 0.055]]) this.osc('triangle', f * r * 0.94, t, t + 0.26, this.env(g * v, t, 0.002, 0.2, this.sfxWet)).frequency.exponentialRampToValueAtTime(f * r, t + 0.035);
    }
    else if (kind === 'hold') { this.chip(this.pulse, n, t, 0.13 * v, 0.22, pan * 0.3, this.sfxWet); this.osc('sine', f / 2, t, t + 0.24, this.env(0.16 * v, t, 0.004, 0.2, this.sfx)); }
    else if (kind === 'bend') { this.chip(this.pulse, n, t, 0.09, 0.14, pan * 0.3, this.sfxWet); this.wood(t, f * 2, 0.07, this.sfx); }
    else { this.osc('sine', 170, t, t + 0.3, this.env(0.4 * v, t, 0.001, 0.2, this.sfx)).frequency.exponentialRampToValueAtTime(46, t + 0.12); for (const k of [0, 7]) this.osc('triangle', hz(n + k), t, t + 0.3, this.env(0.12 * v, t, 0.001, 0.24, this.sfxWet)); this.knock(t, 0.2 * v, 640, 0.1); }
    if (perfect && kind !== 'bend') this.glass(n + 12, t + 0.004, 0.075, 0.28, pan * 0.4, this.sfxWet);
  }
  /** 漏掉：悶悶的一下，不搶拍 */
  slip() { if (!this.ok) return; const t = this.now; this.osc('sine', 130, t, t + 0.14, this.env(0.2, t, 0.002, 0.1, this.sfx)).frequency.exponentialRampToValueAtTime(64, t + 0.09); this.nz(t, 0.05, 0.1, 'lowpass', 700, 0.7, this.sfx); }
  /** Boss 鎖定：兩聲往上的短哨，聽到就要搶快 */
  warn() { if (!this.ok) return; const t = this.now; [0, 0.1].forEach((d, i) => this.chip(this.pulse, this.tone(4 + i * 2, t) + 12, t + d, 0.06, 0.18, 0, this.sfxWet)); }
  /** Boss 張盾：音往下關起來，聽到就停手 */
  shield() {
    if (!this.ok) return; const t = this.now, lo = hz(this.tone(0, t));
    this.osc('triangle', hz(this.tone(3, t)), t, t + 0.6, this.env(0.26, t, 0.005, 0.55, this.sfxWet)).frequency.exponentialRampToValueAtTime(lo, t + 0.2);
    this.osc('triangle', hz(this.tone(1, t)), t, t + 0.55, this.env(0.26 * 0.6, t, 0.005, 0.5, this.sfxWet)).frequency.exponentialRampToValueAtTime(lo / 2, t + 0.2);
    this.nz(t, 0.28, 0.26 * 0.7, 'bandpass', 3200, 1, this.sfxWet, 0.006).frequency.exponentialRampToValueAtTime(500, t + 0.28);
  }
  /** 血條碎一段：玻璃炸開，底下墊一記重低音 */
  shatter(w = 1) {
    if (!this.ok) return; const t = this.now;
    this.osc('sine', 110, t, t + 0.6, this.env(0.5 * w, t, 0.002, 0.5, this.sfx)).frequency.exponentialRampToValueAtTime(30, t + 0.3);
    this.nz(t, 0.07, 0.42 * w, 'highpass', 2600, 0.6, this.sfx); this.nz(t + 0.03, 0.42, 0.13 * w, 'highpass', 5200, 0.5, this.sfxWet, 0.004);
    for (let k = 0; k < 9; k++) { const d = 0.012 + k * 0.026 + Math.random() * 0.03, f = 1700 + Math.random() * 4200; this.osc('triangle', f, t + d, t + d + 0.2, this.env(0.085 * w * (1 - k * 0.07), t + d, 0.001, 0.07 + Math.random() * 0.1, this.sfxWet)); }
    this.knock(t, 0.5 * w, 420, 0.2); this.dip(t, 0.5, 0.2, 0.3); this.yield(t);
  }
  /** 心跳：咚、咚 */
  heart() { if (!this.ok) return; const t = this.now; [[0, 1], [0.2, 0.72]].forEach(([d, g]) => { this.osc('sine', 78, t + d, t + d + 0.34, this.env(0.62 * g, t + d, 0.004, 0.26, this.sfx)).frequency.exponentialRampToValueAtTime(34, t + d + 0.16); this.knock(t + d, 0.18 * g, 190, 0.09); }); }
  /** 被核心震開：先往內吸，再一聲悶爆 */
  repel() {
    if (!this.ok) return; const t = this.now;
    this.nz(t, 0.16, 0.26, 'bandpass', 500, 0.9, this.sfx, 0.14).frequency.exponentialRampToValueAtTime(5200, t + 0.15);
    this.osc('sine', 190, t + 0.13, t + 0.95, this.env(0.62, t + 0.13, 0.002, 0.75, this.sfx)).frequency.exponentialRampToValueAtTime(27, t + 0.55);
    this.nz(t + 0.13, 0.5, 0.3, 'lowpass', 900, 0.7, this.sfxWet); this.dip(t, 0.7, 0.35, 0.6);
  }
  /** 箭長回來：一串往上接回去的木聲 */
  regrow(n = 3) { if (!this.ok) return; const t = this.now; for (let k = 0; k < Math.min(8, n + 1); k++) this.wood(t + 0.05 + k * 0.045, hz(this.tone(k, t)), 0.16, this.sfxWet); this.nz(t, 0.4, 0.08, 'bandpass', 700, 1.2, this.sfxWet, 0.2).frequency.exponentialRampToValueAtTime(2600, t + 0.36); }
  /** 改路：齒輪喀噠轉過去 */
  reroute() { if (!this.ok) return; const t = this.now; [0, 0.07, 0.14].forEach((d, k) => this.knock(t + d, 0.3, 700 + k * 260, 0.05)); this.osc('triangle', hz(this.tone(1, t)), t + 0.14, t + 0.5, this.env(0.2, t + 0.14, 0.002, 0.3, this.sfxWet)).frequency.exponentialRampToValueAtTime(hz(this.tone(4, t)), t + 0.24); }
  /** 打在護盾上：一聲金屬 */
  clang() {
    if (!this.ok) return; const t = this.now, f = hz(this.tone(2, t) + 12);
    for (const [r, g, d] of [[1, 1, 0.42], [1.48, 0.7, 0.3], [2.09, 0.5, 0.22], [2.76, 0.35, 0.14]]) this.osc('triangle', f * r, t, t + d + 0.05, this.env(0.16 * g, t, 0.001, d, this.sfxWet));
    this.nz(t, 0.03, 0.16 * 1.5, 'bandpass', 3600, 0.8, this.sfx);
  }
  locked() { if (!this.ok) return; const t = this.now; [5, 4].forEach((n, i) => this.osc('triangle', hz(this.tone(n, t) + 12), t + i * 0.07, t + i * 0.07 + 0.07, this.env(0.12, t + i * 0.07, 0.001, 0.05, this.sfx))); }
  unlockChime() { if (this.ok) this.run(this.now + 0.08, 0.13, [[3, 0], [5, 0.055], [6, 0.11]]); }
  /** 清空一整面：一把往上撒的亮光 */
  face() {
    if (!this.ok) return; const t = this.now;
    [2, 4, 5, 6, 8].forEach((n, i) => this.glass(this.tone(n, t), t + i * 0.05, 0.15, 0.8, (i - 2) * 0.3, this.sfxWet));
    this.nz(t, 0.5, 0.035, 'highpass', 6500, 0.4, this.sfxWet, 0.18); this.yield(t);
  }
  /** 倒數箭：left 越小越高、越響，剩 1 時連敲兩下 */
  fuse(left: number) {
    if (!this.ok) return; const t = this.now, u = Math.max(0, Math.min(1, (6 - left) / 5)), f = hz(this.tone(1 + Math.round(u * 4), t) + 12);
    this.wood(t, f, 0.1 + u * 0.12, this.sfx); if (left <= 2) this.wood(t + (left <= 1 ? 0.09 : 0.14), f, 0.08 + u * 0.08, this.sfx);
  }
  /** 倒數燒完：小小的嘶一聲再「啵」 */
  burn() {
    if (!this.ok) return; const t = this.now, f = hz(this.tone(1, t));
    this.nz(t, 0.24, 0.1, 'bandpass', 4200, 0.8, this.sfx, 0.02).frequency.exponentialRampToValueAtTime(900, t + 0.24);
    this.osc('sine', f, t + 0.14, t + 0.3, this.env(0.24, t + 0.14, 0.003, 0.14, this.sfxWet)).frequency.exponentialRampToValueAtTime(f / 2, t + 0.26);
  }
  /** 穿透充能完成 */
  pierceReady() {
    if (!this.ok) return; const t = this.now;
    this.osc('triangle', hz(this.tone(1, t)), t, t + 0.42, this.env(0.09, t, 0.26, 0.14, this.low(1600, 0.7, this.sfxWet)));
    [4, 6].forEach((n, i) => this.glass(this.tone(n, t), t + 0.22 + i * 0.07, 0.17, 0.6, i ? 0.3 : -0.3, this.sfxWet));
  }
  /** 穿透一切：一道掠過耳邊的風，帶兩個滑向和弦音的泛音 */
  pierce() {
    if (!this.ok) return; const t = this.now;
    const b = this.nz(t, 0.4, 0.16, 'bandpass', 600, 1.2, this.sfxWet, 0.12); b.frequency.exponentialRampToValueAtTime(6000, t + 0.28); b.frequency.exponentialRampToValueAtTime(2200, t + 0.52);
    for (const [a, z] of [[1, 5], [3, 7]]) this.osc('sine', hz(this.tone(a, t)), t, t + 0.56, this.env(0.09, t, 0.05, 0.5, this.sfxWet)).frequency.exponentialRampToValueAtTime(hz(this.tone(z, t)), t + 0.22);
    this.yield(t);
  }
  /** 最後十秒，每秒一聲；越接近零越高越響 */
  rushTick(left: number) {
    if (!this.ok) return; const t = this.now, u = Math.max(0, Math.min(1, (10 - left) / 9)), n = left <= 3 ? 5 : 3;
    this.wood(t, hz(this.tone(n, t) + 12), 0.1 + u * 0.1, this.sfx); if (left <= 3) this.kalimba(this.tone(n, t), t, 0.14, 0, this.sfxWet);
  }
  /** 限時賽換下一顆 */
  rushNext() { if (!this.ok) return; const t = this.now; this.run(t, 0.17, [[1, 0], [3, 0], [3, 0.08], [5, 0.08], [6, 0.16]], 0.8); this.whoosh(t, 0.3, 0); }
  /** 成就：短號角加一把光 */
  medal() {
    if (!this.ok) return; const t = this.now;
    [[0, 0, 0.1], [2, 0.11, 0.1], [4, 0.22, 0.55]].forEach(([n, d, l]) => { this.blow(this.tone(n, t), t + d, l, 0.13, this.sfxWet); this.kalimba(this.tone(n + 2, t), t + d, 0.13, 0, this.sfxWet); });
    [5, 7, 8].forEach((n, i) => this.glass(this.tone(n, t), t + 0.32 + i * 0.06, 0.09, 0.9, (i - 1) * 0.5, this.sfxWet)); this.yield(t, 1);
  }
  win() { if (!this.ok) return; const t = this.now + 0.05; this.run(t, 0.36, [[0, 0], [1, 0.075], [2, 0.15], [3, 0.225], [4, 0.3], [7, 0.375]], 0.8); this.dip(t, 0.5, 1.1, 0.5);
    this.kalimba(this.tone(0, t) - 12, t + 0.375, 0.26, 0, this.sfxWet, 1.4); [0, 2].forEach(n => this.blow(this.tone(n, t), t + 0.375, 0.7, 0.11, this.sfxWet)); this.nz(t, 0.9, 0.05, 'highpass', 6000, 0.4, this.sfx, 0.3); this.yield(t, 1); }
  /** full：第三顆落下時疊成完整的和弦，三星才聽得到 */
  star(i: number, full = false) { if (!this.ok) return; this.kalimba(this.tone(3 + i), this.now, 0.24, (i - 1) * 0.4, this.sfxWet); if (full) for (const k of [3, 4]) this.kalimba(this.tone(k), this.now, 0.12, k - 3.5, this.sfxWet); }
  lose() { if (this.ok) this.run(this.now, 0.2, [[5, 0], [3, 0.14], [1, 0.28], [0, 0.42]]); }
}
