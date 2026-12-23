// 配樂引擎：曲子即時編排，音色用取樣（src/samples，由 tools/samples.cjs 產生），鼓與風聲即時合成。
// 復古曲風與取樣載入失敗時，用舊引擎的即時合成音色。
// 每首歌各有自己的和聲、旋律、音色與鼓組，分層隨清盤進度疊加；另有一個 remix（代號加 _r）：原曲編曲照舊，再疊上新的聲部。
// 每支箭飛出去的音高沿著當下的和弦音往上爬，所以連續解題時，玩家其實是在幫配樂彈主旋律。

import { rng } from './core/rng.ts';

export const SONG_IDS = ['noon', 'edge', 'pixel', 'drive', 'rain', 'bazaar', 'orbit', 'joy', 'canon', 'gymno', 'minuet'] as const;
export type SongId = (typeof SONG_IDS)[number];
/** 一首歌有原版與 remix 兩個版本，remix 的代號是原曲加 _r */
export type TrackId = SongId | `${SongId}_r` | 'boss'; // boss 只在 Boss 戰播，不進歌單
/** 每小節：和弦、低音、旋律 [十六分音符位置, MIDI 音高] */
interface Bar { c: number[]; b: number; m: [number, number][]; /** 後半小節換的和弦與低音 */ half?: { c: number[]; b: number } }
/** 旋律處理：0 原樣、1 加和聲、2 休息（分散和弦接手）、3 低八度 */
type Mode = 0 | 1 | 2 | 3;
interface Song {
  bpm: number; steps: number; swing: number; seed: number;
  /** 各八小節的段落，以及演奏順序 [段落, 旋律處理, 升幾個半音] */
  parts: Bar[][]; form: [number, Mode, number?][];
  /** 響度校正 [稀疏時, 全滿時]，由 tools/audio.cjs 量測後填入 */
  vol: [number, number];
  /** 旋律送進回音的量 */
  echo: number;
}
const B = (c: number[], b: number, ...m: [number, number][]): Bar => ({ c, b, m });
type Ch = [number[], number];
/** 用和弦名組小節，h 是後半小節的和弦；旋律寫成 [拍, 音高] */
const P = (a: Ch, h: Ch | null, ...m: [number, number][]): Bar => ({ c: a[0], b: a[1], m: m.map(([p, n]) => [p * 4, n]), ...(h && { half: { c: h[0], b: h[1] } }) });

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

// ── 經典改編：原曲皆為公有領域 ──
const D_: Ch = [[57, 62, 66, 69], 38], A_: Ch = [[57, 61, 64, 69], 45], Bm: Ch = [[54, 59, 62, 69], 35], Fsm: Ch = [[57, 61, 64, 66], 42], G_: Ch = [[55, 59, 62, 66], 43], Em: Ch = [[55, 59, 62, 64], 40], DF: Ch = [[57, 62, 64, 66], 42], Fs7: Ch = [[58, 61, 64, 66], 42], A7: Ch = [[55, 57, 61, 64], 45];
// 貝多芬《快樂頌》：日系流行的 IV–V–iii–vi 走向
const JOY_A = [
  P(G_, null, [0, 78], [1, 78], [2, 79], [3, 81]),
  P(A_, null, [0, 81], [1, 79], [2, 78], [3, 76]),
  P(DF, null, [0, 74], [1, 74], [2, 76], [3, 78]),
  P(Bm, null, [0, 78], [1.5, 76], [2, 76]),
  P(G_, null, [0, 78], [1, 78], [2, 79], [3, 81]),
  P(A_, null, [0, 81], [1, 79], [2, 78], [3, 76]),
  P(DF, Bm, [0, 74], [1, 74], [2, 76], [3, 78]),
  P(Em, A7, [0, 76], [1.5, 74], [2, 74]),
];
const JOY_B = [
  P(Em, DF, [0, 76], [1, 76], [2, 78], [3, 74]),
  P(Em, Bm, [0, 76], [1, 78], [1.5, 79], [2, 78], [3, 74]),
  P(A_, Fs7, [0, 76], [1, 78], [1.5, 79], [2, 78], [3, 76]),
  P(Bm, A_, [0, 74], [1, 76], [2, 69], [3.5, 78]),
  P(G_, null, [1, 78], [2, 79], [3, 81]),
  P(A_, null, [0, 81], [1, 79], [2, 78], [3, 76]),
  P(DF, Bm, [0, 74], [1, 74], [2, 76], [3, 78]),
  P(Em, A7, [0, 76], [1.5, 74], [2, 74]),
];
// 帕海貝爾《卡農》：前段半拍走一個和弦，後段放慢一倍唱最有名的那句
const CANON_A = [
  P(D_, A_, [0, 78], [2, 76]),
  P(Bm, Fsm, [0, 74], [2, 73]),
  P(G_, D_, [0, 71], [2, 69]),
  P(G_, A7, [0, 71], [2, 73]),
  P(D_, A_, [0, 74], [1, 78], [2, 73], [3, 76]),
  P(Bm, Fsm, [0, 71], [1, 74], [2, 69], [3, 73]),
  P(G_, D_, [0, 67], [1, 71], [2, 66], [3, 69]),
  P(G_, A7, [0, 67], [1, 71], [2, 69], [3, 76]),
];
const CANON_B = [
  P(D_, null, [0, 81], [1, 78], [1.5, 79], [2, 81], [3, 78], [3.5, 79]),
  P(A_, null, [0, 81], [0.5, 69], [1, 71], [1.5, 73], [2, 74], [2.5, 76], [3, 78], [3.5, 79]),
  P(Bm, null, [0, 78], [1, 74], [1.5, 76], [2, 78], [3, 66], [3.5, 67]),
  P(Fsm, null, [0, 69], [0.5, 71], [1, 69], [1.5, 67], [2, 69], [2.5, 66], [3, 67], [3.5, 69]),
  P(G_, null, [0, 67], [1, 71], [1.5, 69], [2, 67], [3, 66], [3.5, 64]),
  P(D_, null, [0, 66], [0.5, 64], [1, 62], [1.5, 64], [2, 66], [2.5, 67], [3, 69], [3.5, 71]),
  P(G_, null, [0, 67], [1, 71], [1.5, 69], [2, 71], [3, 73], [3.5, 74]),
  P(A7, null, [0, 69], [0.5, 71], [1, 73], [1.5, 74], [2, 76], [2.5, 78], [3, 79], [3.5, 81]),
];
// 薩提《吉姆諾佩第一號》
const GJ: Ch = [[59, 62, 66, 69], 43], DJ: Ch = [[57, 61, 62, 66], 38], FJ: Ch = [[57, 61, 64, 66], 42], BJ: Ch = [[59, 62, 66, 69], 47], EJ: Ch = [[55, 59, 62, 64], 40], AJ: Ch = [[55, 59, 61, 64], 45];
const GYMNO_A = [
  P(GJ, null, [1, 78], [2, 81]),
  P(DJ, null, [0, 79], [1, 78], [2, 73]),
  P(GJ, null, [0, 71], [1, 73], [2, 74]),
  P(DJ, null, [0, 69]),
  P(GJ, null, [0, 66]),
  P(DJ, null),
  P(GJ, null),
  P(DJ, null),
];
const GYMNO_B = [
  P(GJ, null, [1, 78], [2, 81]),
  P(DJ, null, [0, 79], [1, 78], [2, 73]),
  P(GJ, null, [0, 71], [1, 73], [2, 74]),
  P(DJ, null, [0, 69]),
  P(FJ, null, [0, 73]),
  P(BJ, null, [0, 78]),
  P(EJ, null, [0, 76]),
  P(AJ, null),
];
// 佩措德《G 大調小步舞曲》（《安娜・瑪格達萊娜曲集》，常被當成巴哈）
const mG: Ch = [[59, 62, 67, 71], 43], mGb: Ch = [[59, 62, 67, 71], 47], mC: Ch = [[60, 64, 67, 72], 48], mAm: Ch = [[57, 60, 64, 69], 45], mD: Ch = [[57, 62, 66, 69], 38], mD7: Ch = [[60, 62, 66, 69], 50], mEm: Ch = [[59, 64, 67, 71], 40], mA: Ch = [[57, 61, 64, 69], 45];
const MINUET_A = [
  P(mG, null, [0, 74], [1, 67], [1.5, 69], [2, 71], [2.5, 72]),
  P(mGb, null, [0, 74], [1, 67], [2, 67]),
  P(mC, null, [0, 76], [1, 72], [1.5, 74], [2, 76], [2.5, 78]),
  P(mGb, null, [0, 79], [1, 67], [2, 67]),
  P(mAm, null, [0, 72], [1, 74], [1.5, 72], [2, 71], [2.5, 69]),
  P(mG, null, [0, 71], [1, 72], [1.5, 71], [2, 69], [2.5, 67]),
  P(mD, null, [0, 66], [1, 67], [1.5, 69], [2, 71], [2.5, 67]),
  P(mD7, null, [0, 69]),
];
const MINUET_B = [
  P(mG, null, [0, 74], [1, 67], [1.5, 69], [2, 71], [2.5, 72]),
  P(mGb, null, [0, 74], [1, 67], [2, 67]),
  P(mC, null, [0, 76], [1, 72], [1.5, 74], [2, 76], [2.5, 78]),
  P(mGb, null, [0, 79], [1, 67], [2, 67]),
  P(mAm, null, [0, 72], [1, 74], [1.5, 72], [2, 71], [2.5, 69]),
  P(mG, null, [0, 71], [1, 72], [1.5, 71], [2, 69], [2.5, 67]),
  P(mD7, null, [0, 69], [1, 71], [1.5, 69], [2, 67], [2.5, 66]),
  P(mG, null, [0, 67]),
];
const MINUET_C = [
  P(mG, null, [0, 83], [1, 79], [1.5, 81], [2, 83], [2.5, 79]),
  P(mD, null, [0, 81], [1, 74], [1.5, 76], [2, 78], [2.5, 74]),
  P(mEm, null, [0, 79], [1, 76], [1.5, 78], [2, 79], [2.5, 74]),
  P(mA, null, [0, 73], [1, 71], [1.5, 73], [2, 69]),
  P(mA, null, [0, 69], [0.5, 71], [1, 73], [1.5, 74], [2, 76], [2.5, 78]),
  P(mEm, null, [0, 79], [1, 78], [2, 76]),
  P(mA, null, [0, 78], [1, 69], [2, 73]),
  P(mD, null, [0, 74]),
];
const MINUET_D = [
  P(mG, null, [0, 74], [1, 67], [1.5, 66], [2, 67]),
  P(mC, null, [0, 76], [1, 67], [1.5, 66], [2, 67]),
  P(mGb, null, [0, 74], [1, 72], [2, 71]),
  P(mD, null, [0, 69], [0.5, 67], [1, 66], [1.5, 67], [2, 69]),
  P(mD7, null, [0, 62], [0.5, 64], [1, 66], [1.5, 67], [2, 69], [2.5, 71]),
  P(mAm, null, [0, 72], [1, 71], [2, 69]),
  P(mGb, null, [0, 71], [0.5, 74], [1, 67], [2, 66]),
  P(mG, null, [0, 67]),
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
  joy: { bpm: 118, steps: 16, swing: 0, seed: 17, parts: [JOY_A, JOY_B], form: [[0, 0], [1, 0], [0, 1], [0, 2], [1, 1], [0, 3]], vol: [2.17, 1.91], echo: 0.25 },
  canon: { bpm: 90, steps: 16, swing: 0.12, seed: 29, parts: [CANON_A, CANON_B], form: [[0, 0], [1, 0], [0, 1], [1, 3], [0, 2], [1, 1]], vol: [2.43, 2.38], echo: 0.35 },
  gymno: { bpm: 88, steps: 12, swing: 0, seed: 41, parts: [GYMNO_A, GYMNO_B], form: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 3]], vol: [3.52, 2.58], echo: 0.3 },
  minuet: { bpm: 108, steps: 12, swing: 0, seed: 53, parts: [MINUET_A, MINUET_B, MINUET_C, MINUET_D], form: [[0, 0], [1, 0], [2, 0], [3, 0], [0, 1], [1, 1], [2, 1], [3, 0]], vol: [2.27, 2.92], echo: 0.15 },

  // remix：速度、拍號、和聲都跟原曲一樣；一開始就是副歌的厚度，最後兩段升一個全音
  noon_r: { bpm: 86, steps: 16, swing: 0.2, seed: 147, parts: [NOON_A, NOON_B], form: [[0, 1], [1, 1], [0, 2], [0, 1], [1, 1, 2], [0, 1, 2]], vol: [1.29, 1.65], echo: 0.45 },
  edge_r: { bpm: 94, steps: 16, swing: 0.1, seed: 163, parts: [EDGE_A, EDGE_B], form: [[0, 1], [1, 1], [0, 2], [0, 1], [1, 1, 2], [0, 1, 2]], vol: [1.28, 1.57], echo: 0.4 },
  pixel_r: { bpm: 118, steps: 16, swing: 0, seed: 121, parts: [PIXEL_A, PIXEL_B], form: [[0, 1], [1, 1], [0, 1], [0, 2], [1, 1, 2], [0, 1, 2]], vol: [1.34, 1.58], echo: 0.22 },
  drive_r: { bpm: 100, steps: 16, swing: 0, seed: 184, parts: [DRIVE_A, DRIVE_B], form: [[0, 1], [1, 1], [0, 2], [0, 1], [1, 1, 2], [0, 1, 2]], vol: [0.88, 1.00], echo: 0.5 },
  rain_r: { bpm: 72, steps: 12, swing: 0, seed: 133, parts: [RAIN_A, RAIN_B], form: [[0, 1], [1, 1], [0, 0], [0, 2], [1, 1, 2], [0, 1, 2]], vol: [1.85, 1.73], echo: 0.15 },
  bazaar_r: { bpm: 108, steps: 16, swing: 0.12, seed: 188, parts: [BAZAAR_A, BAZAAR_B], form: [[0, 1], [1, 1], [0, 1], [0, 2], [1, 1, 2], [0, 1, 2]], vol: [1.33, 1.66], echo: 0.14 },
  orbit_r: { bpm: 64, steps: 16, swing: 0, seed: 110, parts: [ORBIT_A, ORBIT_B], form: [[0, 1], [1, 1], [0, 2], [1, 1], [0, 1, 2]], vol: [1.80, 2.03], echo: 0.7 },
  joy_r: { bpm: 118, steps: 16, swing: 0, seed: 117, parts: [JOY_A, JOY_B], form: [[0, 1], [1, 1], [0, 2], [0, 1], [1, 1, 2], [0, 1, 2]], vol: [1.31, 1.56], echo: 0.25 },
  canon_r: { bpm: 90, steps: 16, swing: 0.12, seed: 129, parts: [CANON_A, CANON_B], form: [[0, 1], [1, 1], [0, 1], [0, 2], [1, 1, 2], [0, 1, 2]], vol: [1.55, 1.77], echo: 0.35 },
  gymno_r: { bpm: 88, steps: 12, swing: 0, seed: 141, parts: [GYMNO_A, GYMNO_B], form: [[0, 1], [1, 1], [0, 0], [0, 2], [1, 1, 2]], vol: [2.14, 1.93], echo: 0.3 },
  minuet_r: { bpm: 108, steps: 12, swing: 0, seed: 153, parts: [MINUET_A, MINUET_B, MINUET_C, MINUET_D], form: [[0, 1], [1, 1], [2, 1], [3, 1], [0, 2], [1, 1], [2, 1, 2], [3, 1, 2]], vol: [1.71, 2.05], echo: 0.15 },
  boss: { bpm: 156, steps: 16, swing: 0, seed: 211, parts: [BOSS_A, BOSS_B], form: [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2], [1, 0]], vol: [1.9, 1.35], echo: 0.25 },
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
type Wave = OscillatorType | PeriodicWave;
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
/** 旋律下方至少小三度的和弦音，用來配第二部 */
const under = (m: number, c: number[]) => { let n = m - 3; while (!c.some(x => (x - n) % 12 === 0)) n--; return n; };

/** 一首歌一組匯流排；換歌時整組淡出後拆掉，殘音不會跟新歌打架 */
interface Deck { out: GainNode; rev: GainNode; dry: GainNode; wet: GainNode; lead: GainNode; pad: BiquadFilterNode; duck: GainNode; echo: DelayNode; bed: AudioBufferSourceNode | null; bedGain: GainNode | null; end: number; /** 破音音箱：[節奏吉他, 主奏] */ amp?: [GainNode, GainNode] }
/** 排程當下的一格 */
interface Q { s: number; k: number; bar: number; t: number; six: number; x: number; b: Bar; c: number[]; r: () => number; part: number; mode: Mode; note: number; dur: number }

export class Sound {
  ctx: BaseAudioContext | null = null;
  private master!: GainNode; private music!: GainNode; private musicRev!: GainNode; private sfx!: GainNode; private sfxWet!: GainNode; private sfxDelay!: DelayNode;
  private duck!: GainNode; private rev!: GainNode; private noise!: AudioBuffer;
  private pulse!: PeriodicWave; private square!: PeriodicWave; private felt!: PeriodicWave;
  private samples = new Map<Voice, AudioBuffer[]>(); private waitUntil = 0;
  private bytes?: Promise<[Voice, ArrayBuffer | null][]>;
  /** 取樣載入完成（個別檔案失敗就用後備音色）；離線算圖要先等它 */
  ready: Promise<void> = Promise.resolve();
  private deck!: Deck; private dying: Deck[] = [];
  private id: TrackId | 'home' = 'home'; private song: Song = SONGS.home;
  private step = 0; private next = 0;
  private intensity = 0; private level = 0;
  /** 已排程的和弦時間軸，音效據此查「現在正在響」的和弦 */
  private chords: { t: number; c: number[] }[] = [];
  musicVol = 0.7; sfxVol = 0.8;

  /** 先把取樣抓下來，等使用者第一次點擊時只剩解碼 */
  constructor() { if (typeof window !== 'undefined') void this.fetchAll(); }
  private fetchAll() {
    return this.bytes ??= Promise.all((Object.keys(BANKS) as Voice[]).map(async (k): Promise<[Voice, ArrayBuffer | null]> => {
      try { const r = await fetch(BANKS[k].url); return [k, r.ok ? await r.arrayBuffer() : null]; } catch { return [k, null]; }
    }));
  }
  /** 解碼後依格子切開；mp3 前端延遲各瀏覽器不同，所以從實際起音處切 */
  private async load(ctx: BaseAudioContext) {
    await Promise.all((await this.fetchAll()).map(async ([k, data]) => {
      if (!data) return;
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
    this.bytes = undefined; this.waitUntil = 0;
  }

  /** 必須在使用者手勢內呼叫 */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try { this.attach(new AC({ latencyHint: 'interactive' })); } catch { return; }
      window.setInterval(() => this.pump(), 60);
    }
    const c = this.ctx as AudioContext;
    if (c.state !== 'running') void c.resume().catch(() => {});
  }
  suspend() { const c = this.ctx as AudioContext | null; if (c?.state === 'running') void c.suspend(); }
  resume() { const c = this.ctx as AudioContext | null; if (c && c.state !== 'running') void c.resume().catch(() => {}); }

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
    this.music = this.gain(this.musicVol * 0.62, this.duck);
    this.sfx = this.gain(this.sfxVol, this.master);
    this.scope = ctx.createAnalyser(); this.scope.fftSize = 2048; this.scope.smoothingTimeConstant = 0.72; this.music.connect(this.scope);

    const len = Math.floor(ctx.sampleRate * 2.6), ir = ctx.createBuffer(2, len, ctx.sampleRate), r = rng(9);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { const u = i / len; lp += (r() * 2 - 1 - lp) * (0.55 - u * 0.45); d[i] = lp * (1 - u) ** 3.2; } }
    const conv = ctx.createConvolver(); conv.buffer = ir; conv.connect(this.master);
    this.rev = this.gain(0.42, conv);
    this.musicRev = this.gain(this.musicVol * 0.62, this.rev);
    this.sfxDelay = this.echo(0.5, this.sfx, this.gain(0.4, this.rev));
    this.sfxWet = this.gain(1, this.sfx, this.gain(0.35, this.rev), this.gain(0.13, this.sfxDelay));

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2.3, ctx.sampleRate);
    const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = r() * 2 - 1;
    // 自訂波形：高次諧波先削掉，一顆振盪器就有個性又不刺耳
    const wave = (n: number, f: (i: number) => number) => { const im = new Float32Array(n + 1); for (let i = 1; i <= n; i++) im[i] = f(i); return ctx.createPeriodicWave(new Float32Array(n + 1), im); };
    this.pulse = wave(12, i => Math.sin(i * Math.PI * 0.25) / i * (1 - i / 15));
    this.square = wave(9, i => i % 2 ? (1 - i / 12) / i : 0);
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
    this.music.gain.setTargetAtTime(music * 0.62, t, 0.08); this.musicRev.gain.setTargetAtTime(music * 0.62, t, 0.08);
    this.sfx.gain.setTargetAtTime(sfx, t, 0.03); this.sfxWet.gain.setTargetAtTime(sfx > 0.001 ? 1 : 0, t, 0.03);
  }
  /** 換歌並交叉淡化；soft 為 true 時淡得更慢，且新歌接續目前的層次而不從頭堆疊 */
  play(id: TrackId | 'home', soft = false) {
    if (id === this.id) return;
    this.id = id; this.song = SONGS[id]; if (!soft) this.intensity = 0;
    if (!this.ctx) return;
    const t = this.ctx.currentTime, d = this.deck, fade = soft ? 1.4 : 0.6;
    for (const g of [d.out.gain, d.rev.gain]) { g.cancelScheduledValues(t); g.setTargetAtTime(0, t, fade / 6); }
    d.end = t + fade + 0.1; d.bed?.stop(d.end); this.dying.push(d);
    this.start(t + 0.1);
  }
  setIntensity(v: number) { this.level = v; }
  /** 正在播的曲子 */
  get track() { return this.id; }
  get bpm() { return this.song.bpm; }
  /** 目前拍子內的相位 0..1，已扣掉輸出延遲，給畫面跟拍 */
  beat() {
    if (!this.ctx) return 0;
    const now = this.ctx.currentTime - ((this.ctx as AudioContext).outputLatency || 0);
    const p = this.step / 4 + (now - this.next) / (60 / this.song.bpm);
    return p - Math.floor(p);
  }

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
    if (this.id === 'boss') {
      const cv = new Float32Array(1025); for (let i = 0; i < 1025; i++) cv[i] = Math.tanh((i / 512 - 1) * 3.2) * 0.5;
      const amp = (gain: number, cut: number, ...to: AudioNode[]) => { const ws = c.createWaveShaper(), hp = c.createBiquadFilter(), box = c.createBiquadFilter(); ws.curve = cv; ws.oversample = '2x'; hp.type = 'highpass'; hp.frequency.value = 90; box.type = 'lowpass'; box.frequency.value = cut; box.Q.value = 0.8; ws.connect(hp); hp.connect(box); for (const n of to) box.connect(n); return this.gain(gain, ws); };
      deck.amp = [amp(3, 2300, this.gain(0.2, deck.dry)), amp(4, 3200, this.gain(0.3, deck.lead))];
    }
    this.deck = deck; this.step = 0; this.next = t;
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
    if (until === undefined) { if ((this.ctx as AudioContext).state !== 'running') return; if (this.next < now - 0.3) this.next = now + 0.05; }
    if (now < this.waitUntil) { this.next = Math.max(this.next, now + 0.08); return; }
    this.dying = this.dying.filter(d => { if (d.end > now) return true; d.out.disconnect(); d.rev.disconnect(); d.echo.disconnect(); return false; });
    while (this.chords.length > 1 && this.chords[1].t <= now) this.chords.shift();
    const end = until ?? now + 0.22, six = 60 / this.song.bpm / 4;
    while (this.next < end) {
      this.intensity += (this.level - this.intensity) * 0.06;
      this.tick(this.step, this.next + (this.step % 2 ? six * this.song.swing : 0), six);
      this.step++; this.next += six;
    }
  }

  private tick(s: number, t: number, six: number) {
    const { steps, parts, form, seed, vol } = this.song, k = s % steps, bars = Math.floor(s / steps), bar = bars % 8;
    const [part, mode, up = 0] = form[Math.floor(bars / 8) % form.length], d = this.deck; let b = parts[part][bar];
    if (up) { const h = (c: number[]) => c.map(n => n + up); b = { c: h(b.c), b: b.b + up, m: b.m.map(([p, n]) => [p, n + up]), ...(b.half && { half: { c: h(b.half.c), b: b.half.b + up } }) }; }
    // 樂段起伏：旋律休息或降八度時，整個編曲跟著退一步；每八小節內也有呼吸
    const x = (this.id.endsWith('_r') ? 0.3 + this.intensity * 0.7 : this.intensity) * [1, 1, 0.55, 0.7][mode] * (bar < 2 ? 0.88 : 1), arc = [0.86, 0.92, 0.98, 1.02, 0.96, 1.04, 1.06, 0.84][bar];
    if (k === 0) {
      if (s) this.chords.push({ t, c: b.c });
      if (b.half) this.chords.push({ t: t + six * steps / 2, c: b.half.c });
      const v = vol[0] + (vol[1] - vol[0]) * x;
      for (const g of [d.out.gain, d.rev.gain]) g.setTargetAtTime(v * arc, t, s ? 0.7 : 0.12);
    }
    if (this.musicVol <= 0.001) return;
    const now = b.half && k >= steps / 2 ? { ...b, ...b.half } : b;
    const i = b.m.findIndex(m => m[0] === k), hit = i >= 0 && mode !== 2;
    const q: Q = {
      s, k, bar, t, six, x, b: now, c: now.c, r: rng(seed * 977 + s * 13), part, mode,
      note: hit ? b.m[i][1] - (mode === 3 ? 12 : 0) : 0, dur: hit ? ((b.m[i + 1]?.[0] ?? steps) - k) * six : 0,
    };
    if (this.id === 'home') this.noon(q, true); else this[this.id](q);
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

  /** 快樂頌：鋼琴主唱、吉他刷和弦，滿檔時是整團 */
  private joy({ k, bar, t, six, x, b, c, r, mode, note, dur }: Q) {
    const d = this.deck, h = () => t + r() * 0.01, turn = k === 0 || (k === 8 && !!b.half);
    if (turn) { d.pad.frequency.setTargetAtTime(900 + x * 1300, t, 0.8); if (x > 0.25) c.forEach(n => this.pad(n, t, six * (b.half ? 8 : 16), 0.035 + x * 0.02)); }
    if (note) {
      this.piano(note, h(), k % 8 ? 0.16 : 0.2, Math.max(0.9, dur * 1.2), 0.1, d.lead);
      if (mode === 1 && k % 8 === 0) this.glass(note, t + 0.012, 0.05, 1.6, -0.3, d.lead);
    }
    if (mode === 2 && k % 4 === 0) this.piano(c[[0, 2, 3, 1][k >> 2]] + 12, h(), 0.11, 1, 0.15, d.lead);
    const comp = x < 0.3 ? turn : [0, 6, 10, 14].includes(k);
    if (comp) c.forEach((n, i) => this.pluck(n, t + i * (x < 0.3 ? 0.024 : 0.012), k ? 0.05 : 0.07, -0.28));
    if (x < 0.3 ? turn : [0, 2, 6, 8, 12, 14].includes(k)) this.bass(b.b, t, six * (x < 0.3 ? 7 : 2.4), k % 8 ? 0.14 : 0.19);
    if (x > 0.35) {
      if (k === 0 || k === (bar % 2 ? 10 : 8) || (x > 0.7 && bar % 2 && k === 6)) this.kick(t, 0.24);
      if (k === 4 || k === 12) this.snare(t, 0.06 + x * 0.03);
    }
    if (x > 0.5 && k % 4 === 2) this.hat(t, 0.026);
    if (x > 0.4 && bar === 7 && k >= 12 && k % 2 === 0) this.snare(t, 0.035 + (k - 12) * 0.012);
  }

  /** 卡農：吉他分解和弦打底，電鋼琴唱旋律，鼓很後面才進來 */
  private canon({ k, bar, t, six, x, b, c, r, mode, note, dur, part }: Q) {
    const d = this.deck, turn = k === 0 || (k === 8 && !!b.half);
    if (turn) { d.pad.frequency.setTargetAtTime(700 + x * 800, t, 1); if (x > 0.2) c.forEach(n => this.pad(n, t, six * (b.half ? 8 : 16), 0.035 + x * 0.015)); this.bass(b.b, t, six * (b.half ? 7 : 9), 0.18); }
    if (!b.half && k === 11 && x > 0.3) this.bass(b.b + (b.b < 40 ? 7 : -5), t, six * 4, 0.1);
    if (note) {
      this.keys(note, t + r() * 0.01, k % 4 ? 0.095 : 0.125, Math.max(0.5, dur * 1.1), 0.1, d.lead);
      if (mode === 1 && k % 8 === 0) this.kalimba(under(note, c), t + 0.015, 0.06, -0.3, d.lead);
    }
    // 旋律密的時候吉他只刷和弦，疏的時候才分解
    if (part && mode !== 2) { if (k === 0 || (k === 11 && x > 0.3)) c.forEach((n, i) => this.pluck(n, t + i * 0.016, k ? 0.045 : 0.065, -0.25)); }
    else if (k % 2 === 0) this.pluck(c[[0, 1, 2, 3][(k >> 1) % 4]] + (mode === 2 ? 12 : 0), t, (k % 8 ? 0.055 : 0.075) * (0.9 + r() * 0.2), -0.25);
    if (x > 0.35) { if (k === 0 || k === 11) this.kick(t, k ? 0.1 : 0.22); if (k === 4 || k === 12) this.snare(t, 0.035 + x * 0.025); }
    if (x > 0.55 && k % 4 === 2) this.hat(t, 0.018 * (0.8 + r() * 0.4));
    if (x > 0.5 && bar === 7 && k === 14) this.snare(t, 0.03);
  }

  /** 吉姆諾佩：左手低音、和弦，右手慢慢唱；層次只加弦樂與鐵琴，幾乎沒有鼓 */
  private gymno({ k, t, six, x, b, c, r, mode, note, dur, part }: Q) {
    const d = this.deck, h = () => t + r() * 0.015;
    if (k === 0) { this.piano(b.b, h(), 0.15, 3, -0.2); d.pad.frequency.setTargetAtTime(500 + x * 800, t, 1.5); if (x > 0.2) c.forEach(n => this.pad(n, t, six * 12, 0.025 + x * 0.03)); if (x > 0.5) this.bass(b.b, t, six * 11, 0.1); }
    if (k === 4) c.slice(0, 3).forEach((n, i) => this.piano(n, h() + i * 0.01, 0.06, 2.2, -0.12));
    if (note) {
      this.piano(note, h(), 0.17, Math.max(1.6, dur * 1.5), 0.15, d.lead);
      if ((mode === 1 || x > 0.75) && k === 0) this.glass(note + (note < 76 ? 12 : 0), t + 0.02, 0.04, 2.4, 0.35, d.lead);
    } else if (mode === 2 && k % 4 === 0) this.glass(c[[3, 1, 2][k >> 2]] + 12, h(), 0.06, 2, 0.2, d.lead);
    if (x > 0.6 && (k === 4 || k === 8)) this.nz(t, 0.18, 0.014 + part * 0.004, 'bandpass', 3400, 0.5, d.wet, 0.05);
  }

  /** 小步舞曲：舊引擎的晶片音色 */
  private minuet({ k, bar, t, six, x, b, c, mode, note, dur }: Q) {
    const d = this.deck;
    if (note) {
      this.chip(this.pulse, note, t, dur * 0.8, 0.09, 0.05, d.lead, dur >= six * 8);
      if (mode === 1 && k % 4 === 0) this.chip(this.square, under(note, c), t, dur * 0.7, 0.035, 0.3, d.lead);
    }
    if (k % 4 === 0) this.oldTriBass(b.b + (k ? 12 : 0), t, six * (k ? 1.8 : 3.2), k ? 0.1 : 0.15);
    if (x > 0.3 && k % 2 === 0) this.chip(this.square, c[(k >> 1) % 3] + 12, t, six * 1.2, 0.022 + x * 0.008, -0.35, d.wet);
    if (x > 0.45) { if (k === 0) this.kick(t, 0.24, 150, 55, 0.14); if (k === 4 || k === 8) this.nz(t, 0.09, 0.05, 'bandpass', 1900, 0.5, d.dry); }
    if (x > 0.65 && k % 4 === 2) this.hat(t, 0.022);
    if (x > 0.45 && bar === 7 && k > 5 && k % 2 === 0) this.nz(t, 0.06, 0.05, 'bandpass', 1400 + k * 120, 0.6, d.dry);
  }

  // ── Remix：先原封不動演奏原曲的編曲，再往上疊新的聲部。節奏、速度與招牌音色都不換 ──
  /** 對位旋律：弦樂在主旋律底下走和弦的高音，前後半小節各一個長音 */
  private line({ k, bar, t, six, c }: Q, v: number, pan = -0.25) {
    const half = this.song.steps === 12 ? 6 : 8; if (k !== 0 && k !== half) return;
    const s = [...c].sort((a, b) => b - a), n = s[(bar % 2 ? 1 : 0) + (k ? 1 : 0)];
    this.voice('strings', n > 71 ? n - 12 : n, t, v, pan, this.deck.lead, six * half * 0.98, 3600, 0.16);
  }
  /** 這一段升了幾個半音 */
  private up() { const { steps, form } = this.song; return form[Math.floor(this.step / steps / 8) % form.length][2] ?? 0; }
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
    if (x > 0.3 && [3, 6, 11, 14].includes(k)) c.forEach((n, i) => this.stab(n + 12, t, six * 1.8, 0.016 + x * 0.006, 1700, (i - 1.5) * 0.45));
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
      this.kalimba(note, t, 0.07 + x * 0.03, 0.35, d.lead);
      // 長音改成滾奏
      if (dur >= six * 3) for (let i = 1; i < Math.min(6, dur / six * 2); i++) this.marimba(note - 12, t + i * six * 0.5, 0.05 + i * 0.006, i % 2 ? 0.35 : -0.1, d.lead);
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
    if (k === 0) c.forEach((n, i) => this.oldPad(n + (i === 0 ? 0 : 12), t, six * 16, 0.009 + x * 0.006, true));
    if (note) { this.keys(note, t, 0.055, Math.max(1.2, dur), -0.1, d.lead); this.saw(note - 12, t, dur * 0.95, 0.012 + x * 0.012, d.lead); this.glass(note, t + six * 3, 0.045, 2, 0.6, d.lead); }
    // 循環的分散和弦：強弱慢慢起伏，像行星繞過去
    this.kalimba(c[[0, 2, 1, 3, 2, 0, 3, 1][k % 8]] + 12 + (k % 16 > 7 ? 12 : 0), t, (0.026 + x * 0.018) * (1 + 0.5 * Math.sin(s / 9)) * (0.8 + r() * 0.4), Math.sin(s / 7) * 0.7, d.lead, 0.5);
    this.line(q, 0.06 + x * 0.04);
    if ([0, 6, 10].includes(k)) this.sub(b.b > 45 ? b.b - 12 : b.b, t, six * (k ? 2.5 : 4), 0.05 + x * 0.03);
    if (x > 0.4) { if (k === 0 || k === 8) this.kick(t, 0.2, 95, 45, 0.3); if (k === 4 || k === 12) this.nz(t, 0.25, 0.03, 'highpass', 3600, 0.5, d.wet, 0.01); if (k % 2) this.shaker(t, 0.011); }
    if (mode === 1 && bar % 2 && k >= 12) this.glass(c[k - 12] + 24, t, 0.03, 2, (k - 13.5) * 0.4, d.lead);
    this.turn(q, 0.025);
  }

  /** 快樂頌：同一團樂手，請來弦樂與拍手合唱團 */
  private joy_r(q: Q) {
    this.joy(q); const { k, bar, t, six, x, b, c, r, mode, note, dur } = q, d = this.deck;
    if (note) {
      this.piano(note - 12, t, 0.1 + x * 0.03, Math.max(0.6, dur), 0, d.lead);
      this.voice('strings', note - 12, t, 0.06 + x * 0.05, 0.3, d.lead, dur * 0.98, 4000, 0.04);
      if (mode === 1) { this.glass(note + (note < 78 ? 12 : 0), t, 0.05, 1.2, -0.35, d.lead); this.voice('strings', under(note, c) - 12, t, 0.08, -0.4, d.lead, dur * 0.98, 3600, 0.05); }
    }
    if (k % 2 === 0) c.slice(1).forEach(n => this.piano(n, t + r() * 0.006, (k % 8 ? 0.028 : 0.045) + x * 0.012, 0.32, -0.35));
    if (x > 0.3 && k % 2 === 0 && [4, 10].includes(k)) this.bass(b.b + (k === 10 ? (b.b < 40 ? 7 : -5) : 0), t, six * 1.8, 0.14);
    if (x > 0.3) {
      if (k === 4 || k === 12) this.clap(t, 0.085); if (k % 2 === 0) this.shaker(t, k % 4 ? 0.034 : 0.018); else if (x > 0.6) this.shaker(t, 0.012);
      if (k === 10 || k === 0) this.kick(t, 0.15); if (k === 14 && bar % 2) this.openHat(t, 0.026);
      if (bar % 4 === 3 && k >= 12) this.tom(t, 230 - (k - 12) * 30, 0.13, 0.15);
    }
    // 句尾往上跑的鋼琴
    if (bar === 7 && k >= 10) this.piano(c[(k - 10) % 4] + (k > 13 ? 24 : 12), t, 0.1, 0.5, 0.3, d.lead);
    this.turn(q, 0.03);
  }

  /** 卡農：真的輪唱起來——弦樂晚四小節唱同一段旋律，吉他加密，鼓組跟上 */
  private canon_r(q: Q) {
    this.canon(q); const { k, bar, t, six, x, b, c, mode, note, dur, part } = q, d = this.deck;
    if (!part && bar > 3) {
      const m = this.song.parts[0][bar - 4].m, i = m.findIndex(y => y[0] === k), up = this.up();
      if (i >= 0) this.voice('strings', m[i][1] - 12 + up, t, 0.13 + x * 0.05, -0.4, d.lead, ((m[i + 1]?.[0] ?? 16) - k) * six, 4000, 0.06);
    } else this.line(q, 0.07 + x * 0.04, -0.4);
    if (note) { this.piano(note, t, 0.07 + x * 0.04, Math.max(0.6, dur * 1.2), 0.25, d.lead); if (mode === 1) this.glass(note + (note < 78 ? 12 : 0), t, 0.045, 1.2, 0.4, d.lead); }
    if (k % 2) this.pluck(c[[2, 3, 1, 3, 2, 3, 1, 2][k >> 1]] + 12, t, 0.028 + x * 0.018, 0.5);
    if (x > 0.3) {
      if (k === 8 || k === 14) this.bass(b.b + (k === 14 ? 12 : 0), t, six * (k === 8 ? 5 : 1.6), 0.13);
      if (k === 0 || k === 6 || k === 10) this.kick(t, k ? 0.13 : 0.2); if (k === 4 || k === 12) { this.snare(t, 0.05); this.clap(t, 0.035); }
      if (k % 2 === 0) this.shaker(t, k % 4 ? 0.028 : 0.015);
      if (bar === 7 && k >= 12) this.tom(t, 220 - (k - 12) * 28, 0.12, 0.16);
    }
    this.turn(q, 0.025);
  }

  /** 吉姆諾佩：仍然是那架慢慢走的鋼琴，周圍長出豎琴、弦樂與水面的倒影 */
  private gymno_r(q: Q) {
    this.gymno(q); const { k, bar, t, six, x, b, c, r, mode, note, dur } = q, d = this.deck, h = t + r() * 0.015;
    if (k % 2 === 0) this.pluck(c[[0, 1, 2, 3, 2, 1][k >> 1]] + (bar % 4 > 1 ? 12 : 0), h, 0.032 + x * 0.018, k % 4 ? 0.5 : -0.5, d.lead);
    this.line(q, 0.07 + x * 0.05);
    if (note) {
      this.glass(note, t + six * 6, 0.04 + x * 0.015, 2.4, 0.55, d.lead);
      this.piano(under(note, c), h, 0.06 + x * 0.03, Math.max(1.4, dur * 1.2), -0.05, d.lead);
      if (mode === 1) this.voice('strings', note - 12, t, 0.13, 0.25, d.lead, dur, 3800, 0.12);
    } else if (bar > 4 && k % 4 === 0 && mode !== 2) this.glass(c[[1, 2, 3][k >> 2]] + 12, h, 0.055, 2.2, 0.3, d.lead); // 原曲留白的小節，鐵琴輕輕接下去
    if (k === 0) this.sub(b.b > 42 ? b.b - 12 : b.b, t, six * 9, 0.04 + x * 0.025);
    if (x > 0.45) { if (k === 0) this.kick(t, 0.12, 85, 45, 0.28); if (k === 4 || k === 8) this.nz(t, 0.22, 0.02, 'bandpass', 3600, 0.5, d.wet, 0.05); if (k === 10) this.shaker(t, 0.014); }
  }

  /** 小步舞曲：還是晶片音色，多一個對唱的聲部、裝飾音與會走路的低音 */
  private minuet_r(q: Q) {
    this.minuet(q); const { k, bar, t, six, x, b, c, mode, note, dur } = q, d = this.deck;
    if (note) {
      this.chip(this.pulse, note, t + six * 3, Math.min(dur * 0.7, six * 3), 0.026, 0.65, d.lead);
      this.chip(this.square, note - 12, t, dur * 0.75, 0.032 + x * 0.012, -0.2, d.lead);
      // 長音的開頭加顫音
      if (k === 0 && dur >= six * 4 && bar % 2) [2, 0, 2].forEach((e, i) => this.chip(this.square, note + e, t + i * six * 0.4, six * 0.35, 0.03, 0.2, d.lead));
    }
    // 對唱：在主旋律的空隙往下走
    const s = [...c].sort((a, z) => z - a); if (k === 2 || k === 6 || k === 10) this.chip(this.square, s[(k - 2) >> 2], t, six * 1.8, 0.034 + x * 0.014, -0.55, d.lead);
    if (x > 0.35) this.chip(this.square, c[[0, 1, 2, 3][k % 4]] + 24, t, six * 0.5, 0.008 + x * 0.005, k % 2 ? 0.7 : -0.7, d.wet);
    if (k === 6 || k === 10) this.oldTriBass(b.b + (k === 6 ? (b.b < 42 ? 7 : -5) : 12), t, six * 1.6, 0.09);
    if (x > 0.35 && k === 0) c.slice(1).forEach(n => this.oldPad(n, t, six * 12, 0.02));
    if (x > 0.3) { if (k === 0 || k === 6) this.kick(t, k ? 0.13 : 0.24, 150, 55, 0.14); if (k === 4 || k === 8) this.nz(t, 0.09, 0.05, 'bandpass', 1900, 0.5, d.dry); if (k % 2 === 0) this.hat(t, k % 4 ? 0.024 : 0.012); }
    if (mode !== 2 && bar === 7 && k >= 6) this.chip(this.square, c[k % 4] + (k > 8 ? 24 : 12), t, six * 0.7, 0.035, (k - 9) * 0.2, d.lead);
    this.turn(q, 0.02);
  }

  /** Boss：弦樂與低音不停往前趕，定音鼓壓拍；打得越深，破音吉他與鼓越兇 */
  private boss({ k, bar, t, six, x, b, c, r, mode, note, dur }: Q) {
    const d = this.deck, [rhy, solo] = d.amp!, root = b.b > 42 ? b.b - 12 : b.b, loud = x > 0.5, half = mode === 2;
    // 短促的弦樂頑固音型：3+3+2 的重音
    const acc = k % 8 === 0 || k % 8 === 3 || k % 8 === 6;
    if (k % 2 === 0 || acc) this.voice('strings', c[acc ? 0 : 1 + ((k >> 1) % 3)] + (acc ? 0 : 12), t, acc ? 0.17 : 0.085, k % 4 ? 0.35 : -0.35, d.dry, six * 0.9, acc ? 2600 : 2000, 0.012);
    if (k % 2 === 0) this.bass(root < 33 ? root + 12 : root, t, six * 1.6, k % 8 ? 0.15 : 0.2);
    if (k === 0) { d.pad.frequency.setTargetAtTime(600 + x * 900, t, 1); this.reese(root < 33 ? root + 12 : root, t, six * 14, 0.03 + x * 0.025, 260 + x * 300); if (x > 0.6) c.forEach(n => this.pad(n + 12, t, six * 16, 0.035, true)); }
    if (note) {
      this.voice('strings', note, t, 0.17, -0.12, d.lead, Math.max(0.2, dur), 0, 0.03);
      this.voice('strings', note - 12, t, 0.13, 0.15, d.lead, Math.max(0.2, dur), 0, 0.03);
      if (loud) this.voice('guitar', note, t, 0.2, 0, solo, Math.max(0.12, dur * 0.95), 0);
      if (mode === 1 && k % 8 === 0) this.piano(note + 12, t, 0.09, 0.8, 0.3, d.lead);
    }
    if (loud && (acc || x > 0.75) && !half) for (const n of acc ? [0, 7, 12] : [0]) this.voice('guitar', root + 12 + n, t + r() * 0.004, acc ? 0.17 : 0.11, 0, rhy, acc ? six * 1.6 : 0.05, acc ? 0 : 1000);
    // 定音鼓：一開始只有它
    if (k === 0 || k === 3 || (k === 6 && bar % 2) || (bar % 4 === 3 && k >= 10)) this.tom(t, k ? 72 : 60, k ? 0.17 : 0.3, 0.42);
    if (x > 0.3 && !half) {
      if (k % 4 === 0 || (k === 14 && bar % 2)) { this.kick(t, 0.32, 140, 48, 0.15); }
      if (k === 4 || k === 12) { this.snare(t, 0.13 + x * 0.05); this.nz(t, 0.1, 0.045, 'highpass', 2600, 0.5, d.wet); }
      if (k % 2 === 0) this.hat(t, k % 4 ? 0.032 : 0.016);
    } else if (k % 4 === 2) this.hat(t, 0.02);
    if (bar === 7 && k >= 8) this.snare(t, 0.04 + (k - 8) * 0.013);
    if (k === 0 && bar % 4 === 0 && x > 0.3) this.crash(t, 0.045);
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
    const s = ctx.createBufferSource(), rate = 2 ** ((m - bank.notes[i]) / 12), whole = bufs[i].duration / rate;
    s.buffer = bufs[i]; s.playbackRate.value = rate; s.connect(g);
    if (a) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * bank.gain, t + a); } else g.gain.setValueAtTime(v * bank.gain, t);
    s.start(t);
    if (d && d < whole - 0.05) { const r = a ? Math.max(0.12, a * 0.6) : 0.07; g.gain.setTargetAtTime(0, t + Math.max(a, d), r); s.stop(Math.min(t + whole, t + Math.max(a, d) + r * 6)); } else s.stop(t + whole);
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
  private get ok() { return !!this.ctx && this.sfxVol > 0.001; }
  private get now() { return this.ctx!.currentTime + 0.001; }
  /** 依序敲和弦音 [第幾個音, 延遲秒數] */
  private run(t: number, v: number, notes: [number, number][], spread = 0) { const n = notes.length; notes.forEach(([i, d], j) => this.kalimba(this.tone(i, t), t + d, v * 0.55, n > 1 ? (j / (n - 1) - 0.5) * spread : 0, this.sfxWet, 0.45)); }
  /** 玩家出手時配樂旋律退後，換玩家當主旋律 */
  private yield(t: number, hold = 0.7) { const g = this.deck.lead.gain; g.cancelScheduledValues(t); g.setTargetAtTime(0.62, t, 0.04); g.setTargetAtTime(1, t + hold * 0.6, 0.4); }
  private whoosh(t: number, long: number, pan: number, v = 0.13) { const d = 0.14 + Math.min(long, 12) * 0.012; this.nz(t, d, v * 0.45, 'bandpass', 600, 0.8, this.panned(pan, this.sfx), 0.05).frequency.exponentialRampToValueAtTime(2800, t + d); }
  private climb(combo: number) { return Math.min(Math.max(combo, 1) - 1, 6) + (combo > 7 ? [1, 2, 1, 0][(combo - 8) % 4] : 0); }
  press() { if (this.ok) this.nz(this.now, 0.018, 0.12, 'bandpass', 3200, 1.4, this.sfx); }
  ui() { if (this.ok) this.run(this.now, 0.12, [[3, 0]]); }
  fly(combo: number, long: number, pan = 0, t = this.ok ? this.now : 0) {
    if (!this.ok) return;
    const up = this.climb(combo);
    this.kalimba(this.tone(up, t), t, 0.13, pan * 0.5, this.sfxWet, 0.28);
    if (combo >= 4) this.kalimba(this.tone(up - 2, t), t + 0.012, 0.05, -pan * 0.5, this.sfxWet, 0.22);
    this.yield(t); this.whoosh(t, long, pan);
  }
  /** 連動箭一起離場：左右各一個音，合成雙音 */
  pair(combo: number) {
    if (!this.ok) return; const t = this.now, up = this.climb(combo);
    this.kalimba(this.tone(up, t), t, 0.11, -0.45, this.sfxWet, 0.3); this.kalimba(this.tone(up + 2, t), t + 0.018, 0.1, 0.45, this.sfxWet, 0.3);
    this.yield(t); this.whoosh(t, 8, 0);
  }
  hit() {
    if (!this.ok) return; const t = this.now;
    const o = this.osc('sine', 190, t, t + 0.3, this.env(0.3, t, 0.004, 0.2, this.sfx)); o.frequency.exponentialRampToValueAtTime(58, t + 0.14);
    this.nz(t, 0.06, 0.18, 'lowpass', 900, 0.8, this.sfx);
    this.osc('triangle', 98, t, t + 0.16, this.env(0.08, t, 0.002, 0.14, this.sfx));
    this.duck.gain.cancelScheduledValues(t); this.duck.gain.setTargetAtTime(0.35, t, 0.02); this.duck.gain.setTargetAtTime(1, t + 0.18, 0.35);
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
  rushNext() { if (!this.ok) return; const t = this.now; this.run(t, 0.17, [[1, 0], [3, 0], [3, 0.08], [5, 0.08], [6, 0.16]], 0.8); this.whoosh(t, 6, 0, 0.1); }
  /** 成就：短號角加一把光 */
  medal() {
    if (!this.ok) return; const t = this.now;
    [[0, 0, 0.1], [2, 0.11, 0.1], [4, 0.22, 0.55]].forEach(([n, d, l]) => { this.blow(this.tone(n, t), t + d, l, 0.13, this.sfxWet); this.kalimba(this.tone(n + 2, t), t + d, 0.13, 0, this.sfxWet); });
    [5, 7, 8].forEach((n, i) => this.glass(this.tone(n, t), t + 0.32 + i * 0.06, 0.09, 0.9, (i - 1) * 0.5, this.sfxWet)); this.yield(t, 1);
  }
  win() { if (!this.ok) return; const t = this.now + 0.05; this.run(t, 0.23, [[0, 0], [1, 0.075], [2, 0.15], [3, 0.225], [4, 0.3], [7, 0.375]], 0.8); this.nz(t, 0.9, 0.05, 'highpass', 6000, 0.4, this.sfx, 0.3); this.yield(t, 1); }
  star(i: number) { if (this.ok) this.kalimba(this.tone(3 + i), this.now, 0.24, (i - 1) * 0.4, this.sfxWet); }
  lose() { if (this.ok) this.run(this.now, 0.2, [[5, 0], [3, 0.14], [1, 0.28], [0, 0.42]]); }
}
