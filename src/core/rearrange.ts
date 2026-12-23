// 重編包：把整首成品音檔切成遊戲要用的段落。純函式。
// 樂譜由 tools/rearrange.py 產生。小節一律用「檔案裡的第幾小節」編號；段落名稱會重複，所以照出現的順序切。

import type { Block, Tune } from './chart.ts';

/** 每小節：和弦、低音、旋律 [第幾格, 音高]、每一格的鼓點（A 是銅鈸，6 以上是鼓，其餘是伴奏）、後半小節換的和弦 */
export type Bars = [c: number[], b: number, m: [number, number][], hits: string, half?: [number[], number]][];
export interface Score { bpm: number; steps: number; swing: number; /** 最後一小節的結尾（秒）；後面兩秒半是餘音 */ end: number; sections: [name: string, bar: number][]; bars: Bars }
/** 哪幾小節給哪個階段輪流播；譜面取哪幾段 */
export interface Cuts { route: number[][]; cut: NonNullable<Tune['cut']> }

const range = (a: number, z: number) => Array.from({ length: z - a }, (_, i) => a + i);
/** 句型：每種段落八小節；段落短就取前面幾個 */
const PAT: Record<Block['id'], string[]> = { probe: ['QEQASEGA', 'SQEAGEQA'], clash: ['SGSBRGRA', 'GRGBSRXA'], press: ['GSRBSGRK', 'SRGBXGRK'], break: ['VVCLXDQE'], climax: ['WRSGWBRR', 'WGRXWBRR'], finale: ['WGRSWRRF', 'WSRRWGRF'] };

export function cuts({ sections, bars }: Score, boss: boolean): Cuts {
  const end = (i: number) => sections[i + 1]?.[1] ?? bars.length, at = (name: string, from = 0) => sections.findIndex((s, i) => i >= from && s[0] === name), pat = (id: Block['id'], len: number, i: number) => PAT[id][i % PAT[id].length].slice(0, len);
  if (boss) {
    // 外層：第一個 br 之前。最後一層：br 到獨奏結束。核心：半速段之後
    const br = sections[at('br')][1], half = at('brht'), slow = sections[half][1], b2 = at('br', half + 1), up = b2 + 1, [c, c2, solo, last] = range(up + 1, up + 5).map(i => sections[i][1]), out = end(up + 4), rise = sections[up][1];
    // 核心戰：過門的最後兩小節當預備拍，接第一次高潮；中段換氣、再堆一次，跳到獨奏與最後的高潮。約一分鐘
    return { route: [range(0, br), range(br, slow), range(slow, bars.length)], cut: { lead: [c - 2, c], blocks: [['probe', c, c + 8, pat('probe', 8, 0)], ['clash', c2, c2 + 8, pat('clash', 8, 0)], ['break', sections[b2][1], sections[b2][1] + 6, 'VVCLXD'], ['press', rise, rise + 8, pat('press', 8, 0)], ['climax', solo, solo + 8, pat('climax', 8, 0)], ['finale', last, out, pat('finale', out - last, 0)]] } };
  }
  // 日常曲：整首照原本的順序打，尾奏的第一拍收尾
  const blocks: [Block['id'], number, number, string][] = [], stop = at('out'), gap = at('br') < 0 ? stop - 2 : at('br'); // 〈雨窗〉沒有間奏，拿高潮前那一段當換氣
  for (let i = 0; i < stop; i++) { const a = sections[i][1], z = end(i), id: Block['id'] = i === gap ? 'break' : i < 2 ? 'probe' : i < gap ? (i === 2 ? 'clash' : 'press') : i === gap + 1 ? 'climax' : 'finale'; blocks.push([id, a, z, pat(id, z - a, i)]); }
  return { route: [range(0, bars.length)], cut: { lead: [0, 2], blocks } };
}

/**
 * 音檔的起音比樂譜晚幾毫秒：把所有大鼓的時刻疊起來，看哪個偏移的音量上升最陡。先用平均當低通，踩鈸才不會搶戲。
 * count 是最多看幾下，lo、hi 是找的範圍（毫秒）
 */
export function onset(d: Float32Array, sr: number, s: Score, lo = -60, hi = 60, count = 400): number {
  const six = 15 / s.bpm, w = Math.max(1, Math.round(sr / 8000)), t: number[] = []; s.bars.forEach((b, i) => { for (let k = 0; k < s.steps && t.length < count; k += 4) if (b[3][k] >= '8') t.push((i * s.steps + k) * six); });
  const n = hi - lo + 14, sum = new Float64Array(n), peak = (ms: number) => { let m = 0; for (let k = 0; k < 8; k++) { const a = Math.round(ms * sr / 1000) + k * w; let v = 0; if (a >= 0 && a + w <= d.length) for (let i = 0; i < w; i++) v += d[a + i]; m = Math.max(m, Math.abs(v / w)); } return m; }; // 每毫秒一個峰值
  for (const x of t) { const e = Array.from({ length: n }, (_, i) => peak(x * 1000 + lo - 7 + i)), soft = e.map((_, i) => { let v = 0; for (let k = -3; k < 3; k++) v += e[Math.max(0, Math.min(n - 1, i + k))]; return Math.log(1e-3 + v / 6); }); for (let i = 0; i < n - 1; i++) sum[i] += Math.max(0, soft[i + 1] - soft[i]); }
  let best = 7; for (let i = 7; i <= hi - lo + 7; i++) if (sum[i] > sum[best]) best = i; return best + lo - 7;
}
/**
 * 解碼後的音檔要跳過開頭幾秒。多數瀏覽器會依檔頭把 MP3 的編碼延遲裁掉，長度剛好是 end 加 2.5 秒；不裁的長度會多出來，這時拿起音跟樂譜比對。
 * 編碼延遲至少 1105 個取樣，比出來更小就當作沒比準
 */
export function skew(d: Float32Array, sr: number, s: Score): number {
  if (d.length / sr - s.end - 2.5 < 0.012) return 0; const ms = onset(d, sr, s, 0, 80, 120); return ms > 15 ? ms / 1000 : 1105 / sr;
}
