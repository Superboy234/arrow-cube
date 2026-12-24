// 核心戰的譜面：把要播的小節乾跑一遍，聽到什麼就在哪一格放音符。純函式，同一首歌、同一級、同樣層數，結果永遠相同。
//
// 流程：arrange 選段 → listen 乾跑 → 每小節一種句型，挑音 → 排套路（交互、階梯、縱連…）→ 分手勢 → 雙押。
// 四個位置繞著核心：0 左下、1 左上、2 右上、3 右下；左邊兩個歸左拇指，右邊兩個歸右拇指。
// 套路聽旋律決定：往上走排階梯、兩音來回排交互、同音連彈排縱連；手來不及的階梯改成左右輪流的交互階梯。
// 換歌不用寫譜：只看 parts、form（或 phases）與編曲函式實際彈了什麼，這裡沒有任何曲名。

import { rng } from './rng.ts';

export type Mode = 0 | 1 | 2 | 3;
type Entry = [part: number, mode: Mode, up?: number];
interface Bar { c: number[]; b: number; m: [number, number][]; half?: { c: number[]; b: number } }
/** SONGS 裡一首歌用得到的欄位 */
export interface Tune {
  bpm: number; steps: number; seed: number; parts: Bar[][]; form: Entry[]; phases?: Entry[][];
  /** 放成品音檔的歌：每小節的鼓點（見 src/tracks/），以及核心戰取哪幾小節 [段落, 從, 到, 句型] */
  hits?: string[]; cut?: { lead: [number, number]; blocks: [Block['id'], number, number, string][] };
}
/** 一小節要播什麼；核心階段 sound.duel 就照這張表播，畫面、判定、聲音才會是同一份 */
export interface Play { part: number; mode: Mode; up: number; bar: number; ph: 0 | 1 | 2 }

export type Dir = 'L' | 'R' | 'U' | 'D';
/** 路線的一個點：第幾格、哪一軌；dir 是手指要往哪邊帶 */
export interface Turn { s: number; lane: number; dir?: 'L' | 'R' }
export interface Note {
  /** 從第一段開頭算的格數（一格 = 十六分音符） */
  s: number; kind: 'tap' | 'swipe' | 'hold'; /** 0 左下、1 左上、2 右上、3 右下 */ lane: number;
  /** 滑的方向 */ dir?: Dir;
  /** 按住：頭、每個彎、尾 */ path?: Turn[];
  /** 雙押的另一軌 */ twin?: number;
  /** 陪音：另一隻手正按著路線，沒打到不算漏 */ extra?: boolean;
  /** 重音：打中時多頂一下 */ heavy?: boolean;
  /** 收尾那一下 */ last?: boolean;
  /** 這一格主奏的音高；0 表示打在鼓或伴奏上 */ pitch: number;
}
/** 一段：從第幾小節開始；break 段的前兩小節是過場，沒有音符 */
export interface Block { id: 'probe' | 'clash' | 'press' | 'break' | 'climax' | 'finale'; from: number; bars: Play[]; pat: string }
export interface Level {
  /** 任兩個音、同一側兩個音、滑完到下一個音、路線兩個彎，各至少隔幾秒 */ gap: number; hand: number; flick: number; bend: number;
  /** 旋律以外的重音：0 只在正拍補、1 補到八分、2 也補弱拍 */ fill: 0 | 1 | 2; /** 雙押：0 沒有、1 句首、2 每半小節、3 再加陪音 */ pairs: 0 | 1 | 2 | 3;
  /** 每種句型一小節最多幾個音 */ most: Record<string, number>; /** 連續幾個點就要換成滑 */ row: number;
  /** 音符看得到幾秒 */ fall: number; /** 完美、不錯：前後幾秒 */ fine: number; ok: number;
  /** 漏幾個就挨打；一個完美退回幾個（不錯退一半） */ ring: number; heal: number; /** 太早按、滑錯邊都不罰 */ lax?: boolean; /** 不會再被震開（core/duel.ts 幫到滿級時） */ safe?: boolean;
}
/** 依序：輕鬆配慢、輕鬆、普通、困難、極限、極限配快。設定的「慢」用前一級，「快」用後一級 */
export const LEVELS: Level[] = [
  { gap: 0.29, hand: 0.29, flick: 0.32, bend: 0.40, fill: 1, pairs: 0, most: { Q: 3, E: 3, S: 4, G: 5, R: 5, K: 3, C: 2, X: 4, D: 2, W: 5, F: 4 }, row: 3, fall: 1.40, fine: 0.085, ok: 0.170, ring: 6, heal: 0.30, lax: true },
  { gap: 0.145, hand: 0.22, flick: 0.27, bend: 0.32, fill: 1, pairs: 0, most: { Q: 4, E: 4, S: 5, G: 6, R: 6, K: 4, C: 3, X: 5, D: 2, W: 6, F: 5 }, row: 4, fall: 1.15, fine: 0.065, ok: 0.140, ring: 6, heal: 0.26 },
  { gap: 0.145, hand: 0.18, flick: 0.21, bend: 0.22, fill: 2, pairs: 1, most: { Q: 6, E: 6, S: 8, G: 8, R: 9, K: 5, C: 3, X: 8, D: 3, W: 9, F: 8 }, row: 5, fall: 0.92, fine: 0.050, ok: 0.105, ring: 6, heal: 0.22 },
  { gap: 0.075, hand: 0.17, flick: 0.18, bend: 0.17, fill: 2, pairs: 2, most: { Q: 8, E: 7, S: 10, G: 10, R: 11, K: 6, C: 4, X: 10, D: 3, W: 11, F: 10 }, row: 7, fall: 0.80, fine: 0.045, ok: 0.095, ring: 6, heal: 0.18 },
  { gap: 0.075, hand: 0.145, flick: 0.16, bend: 0.15, fill: 2, pairs: 3, most: { Q: 10, E: 9, S: 12, G: 13, R: 14, K: 7, C: 4, X: 12, D: 3, W: 14, F: 12 }, row: 8, fall: 0.68, fine: 0.040, ok: 0.085, ring: 5, heal: 0.14 },
  { gap: 0.075, hand: 0.145, flick: 0.15, bend: 0.15, fill: 2, pairs: 3, most: { Q: 11, E: 10, S: 13, G: 14, R: 16, K: 8, C: 4, X: 13, D: 4, W: 16, F: 13 }, row: 9, fall: 0.58, fine: 0.036, ok: 0.078, ring: 5, heal: 0.12 },
];

// ── 選段 ──
/** 每首歌一本套路表，用曲子的種子挑。句型順序不同，聽起來、打起來都不一樣 */
const BOOKS = [
  { probe: 'QEQASEGA', clash: 'SGSBRGRA', press: 'GSRBSGRK', climax: 'WRSGWBRF', finale: 'WGRSWRRF' },
  { probe: 'QEGAQEXA', clash: 'RGXBRSGA', press: 'RXRBGSRK', climax: 'WGRXWBRF', finale: 'WRXGWRRF' },
  { probe: 'SQEAGEQA', clash: 'GRGBSRXA', press: 'SRGBXGRK', climax: 'WRXRWBGF', finale: 'WSRRWGRF' },
];
/** 主題 → 換一段正面衝突 →（歌太短才有的加壓段）→ 休息段：過場、長音、加速、停住 → 全曲最後也最高的一段 */
export function arrange({ bpm, steps, form, phases, seed, cut }: Tune, layers: number): { lead: Play[]; blocks: Block[]; barS: number } {
  if (cut) { // 段落寫死，跳接點都在小節線上
    const row = (a: number, z: number): Play[] => Array.from({ length: z - a }, (_, i) => ({ part: (a + i) >> 3, mode: 0, up: 0, bar: (a + i) & 7, ph: 2 })); let from = 0;
    return { lead: row(...cut.lead), blocks: cut.blocks.map(([id, a, z, pat]) => { const o = { id, from, bars: row(a, z), pat }; from += z - a; return o; }), barS: steps * 15 / bpm };
  }
  const barS = steps * 15 / bpm, all: { e: Entry; ph: 1 | 2 }[] = phases ? [...phases[1].map(e => ({ e, ph: 1 as const })), ...phases[2].map(e => ({ e, ph: 2 as const }))] : form.map(e => ({ e, ph: 2 as const }));
  const sung = all.filter(x => x.e[1] !== 2), first = sung[0], top = all.length ? sung[sung.length - 1] : first;
  const others = sung.filter(x => x.e[0] !== first.e[0] && x !== top), clash = others.find(x => x.e[1] === 1 && !x.e[2]) ?? others[0] ?? first;
  // 曲子備有還沒出場的段落就用它，同一句才不會聽兩次
  const unused = sung.find(x => ![first, clash, top].some(y => y.e[0] === x.e[0])), press = unused ?? sung.find(x => x.e[0] === first.e[0] && x !== first && x !== top) ?? first, rest = all.find(x => x.e[1] === 2) ?? { e: [first.e[0], 2] as Entry, ph: first.ph };
  const take = ({ e, ph }: { e: Entry; ph: 1 | 2 }, a: number, n: number): Play[] => Array.from({ length: n }, (_, i) => ({ part: e[0], mode: e[1], up: e[2] ?? 0, bar: a + i, ph }));
  // 目標 45 到 65 秒：主題、衝突、加壓、休息、高潮；歌短或 Boss 有三層就再推一段終曲，歌太長就少一段
  const tight = 38 * barS > 66, more = !tight && (layers > 2 || 38 * barS < 50);
  const book = BOOKS[seed % 5 % BOOKS.length], raw: Omit<Block, 'from'>[] = [{ id: 'probe', bars: take(first, 0, 8), pat: book.probe }, { id: 'clash', bars: take(clash, 0, 8), pat: book.clash }];
  // 歌只有兩段主題時，加壓與終曲各拿兩段的一半接起來，不會整段原樣再放一次
  const mix = (a: { e: Entry; ph: 1 | 2 }, b: { e: Entry; ph: 1 | 2 }) => [...take(a, 0, 4), ...take(b, 4, 4)];
  // 有終曲的時候，高潮先用倒數第二段，最高的留到最後
  const eve = sung[sung.length - 2], peak = unused && more && eve.e[0] !== top.e[0] ? eve : top;
  // 小節特別短的歌（快三拍）多一段衝突，才撐得到 45 秒
  if (46 * barS < 45) raw.push({ id: 'press', bars: take(clash, 0, 8), pat: book.clash });
  if (!tight) raw.push({ id: 'press', bars: unused ? take(press, 0, 8) : mix(clash, press), pat: book.press });
  else raw[1].pat = book.clash.slice(0, 7) + 'K';
  raw.push({ id: 'break', bars: take(rest, 2, 6), pat: 'VVCLXD' }, { id: 'climax', bars: take(peak, 0, 8), pat: more ? book.climax.slice(0, 7) + 'R' : book.climax });
  if (more) raw.push({ id: 'finale', bars: unused ? take(top, 0, 8) : mix({ e: [press.e[0], 1, top.e[2] ?? 0], ph: 2 }, top), pat: book.finale });
  let from = 0; const blocks = raw.map(b => { const o = { ...b, from }; from += b.bars.length; return o; });
  const n = 2 * barS >= 2.3 ? 2 : 4; return { lead: take(rest, 8 - n, n), blocks, barS };
}

// ── 乾跑 ──
/** 一格聽得到什麼：主奏音高（0 為沒有）、音長（格）、重音（0 沒聲音、0.3 只有伴奏、0.6 以上是鼓點、1 是銅鈸） */
export interface Cell { lead: number; dur: number; hit: number }
/** 鼓的方法名稱與「第幾個參數是力道、多大算一下」；其他樂器一律當伴奏 */
const DRUMS: Record<string, [arg: number, on: number]> = { kick: [1, 0.15], hard: [1, 0.15], tom: [2, 0.12], snare: [1, 0.05], crack: [1, 0.05], clap: [1, 0.05], gated: [1, 0.05], rim: [1, 0.05] };
const QUIET = new Set(['pad', 'oldPad', 'reese', 'nz', 'pump4', 'hat', 'shaker', 'openHat', 'ride2', 'osc', 'sub']);
/**
 * 把編曲函式接到不發聲的替身上，逐格記下它真的彈了什麼。收到排程資料的方法（drop、breaks 等）照跑，其餘只記錄。
 * 送進 deck.lead 的就是主奏，所以曲子在哪裡閉嘴、哪裡多一串音，譜面自動跟著。
 */
export function listen(id: string, tune: Tune, proto: object, plays: Play[]): Cell[] {
  if (tune.hits) return plays.flatMap(({ part, bar }) => { // 音檔聽不出音符，直接讀製作時留下的樂譜
    const { m } = tune.parts[part][bar], h = tune.hits![part * 8 + bar];
    return Array.from({ length: tune.steps }, (_, k): Cell => { const i = m.findIndex(x => x[0] === k), v = h[k] ?? '0'; return { lead: i < 0 ? 0 : m[i][1], dur: i < 0 ? 0 : (m[i + 1]?.[0] ?? tune.steps) - k, hit: v === 'A' ? 1 : v === '0' ? 0 : +v / 10 }; });
  });
  const P = proto as Record<string, unknown>, { steps: S, parts, seed } = tune, name = typeof P[id] === 'function' ? id : id.replace(/_r$/, '');
  if (typeof P[name] !== 'function') throw new Error(`沒有 ${id} 的編曲函式`);
  const LEAD = {}, hole: unknown = new Proxy(() => {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'lead' ? LEAD : k === 'amp' ? [hole, LEAD] : hole), apply: () => hole, set: () => true });
  let log: [string, unknown[]][] = [], q: object = {};
  const me: unknown = new Proxy({}, { get: (_, k: string) => { const f = P[k]; if (typeof f !== 'function') return hole; return (...a: unknown[]) => { if (a[0] === q) return (f as (...x: unknown[]) => unknown).apply(me, a); log.push([k, a]); return hole; }; } });
  // 私有欄位的 getter 會摸到音訊環境，替身不需要，所以只取方法
  return plays.flatMap(({ part, mode, up, bar, ph }, n) => {
    const src = parts[part][bar], lift = (c: number[]) => c.map(x => x + up), low = mode === 3 ? 12 : 0, half = src.half && { c: lift(src.half.c), b: src.half.b + up }, b: Bar = { c: lift(src.c), b: src.b + up, m: src.m.map(([k, p]) => [k, p + up]), ...(half && { half }) };
    const x = tune.phases ? [0.5, 0.75, 1][ph] * (mode === 2 ? 0.6 : 1) : [1, 1, 0.55, 0.7][mode] * (bar < 2 ? 0.88 : 1);
    return Array.from({ length: S }, (_, k): Cell => {
      const i = b.m.findIndex(m => m[0] === k), note = i < 0 ? 0 : b.m[i][1] - low, dur = i < 0 ? 0 : (b.m[i + 1]?.[0] ?? S) - k, now = half && k >= S / 2 ? { ...b, ...half } : b, s = n * S + k;
      log = []; q = { s, k, bar, t: 0, six: 0.1, x, b: now, c: now.c, r: rng(seed * 977 + s * 13), part, mode, note, dur: dur * 0.1, ph, rx: /_r$/.test(id) };
      (P[name] as (q: object) => void).call(me, q);
      const out: Cell = { lead: 0, dur: 0, hit: 0 };
      for (const [f, a] of log) {
        if (a.includes(LEAD)) { const p = note || a.find(v => typeof v === 'number' && v > 20); if (!out.lead && typeof p === 'number') { out.lead = p; out.dur = Math.max(1, dur); } } // 旋律、間奏的上衝音都算
        const d = DRUMS[f], v = d ? a[d[0]] : 0; if (f === 'crash') out.hit = 1; else if (d) { if (typeof v === 'number' && v >= d[1]) out.hit = Math.max(out.hit, 0.6 + Math.min(0.3, v)); } else if (!QUIET.has(f)) out.hit = Math.max(out.hit, 0.3);
      }
      return out;
    });
  });
}

// ── 句型 ──
/** 節奏骨架：依最短間隔分疏密四種，每種十六格、十二格各一份。哪一個最貼這一小節的旋律和鼓就用哪一個，剛用過的先讓開 */
const FIG: Record<number, number[][][]> = {
  16: [
    [[0, 2, 3, 4, 6, 8, 10, 11, 12, 14], [0, 2, 4, 6, 8, 9, 10, 12, 14], [0, 1, 2, 4, 6, 8, 10, 12, 13, 14], [0, 3, 4, 6, 8, 11, 12, 14], [0, 2, 4, 5, 6, 8, 10, 12, 13, 14], [0, 2, 3, 6, 8, 10, 11, 14]],
    [[0, 2, 4, 6, 8, 10, 12, 14], [0, 2, 4, 6, 8, 12, 14], [0, 4, 6, 8, 10, 12, 14], [0, 2, 4, 8, 10, 12], [0, 2, 6, 8, 10, 14], [0, 4, 6, 8, 10, 12], [0, 3, 6, 8, 10, 12], [0, 3, 6, 8, 11, 14], [0, 4, 7, 10, 12, 14], [0, 2, 4, 6, 10, 12]],
    [[0, 3, 6, 10, 13], [0, 4, 7, 10, 13], [0, 3, 6, 9, 12], [0, 3, 6, 12], [0, 3, 8, 12], [0, 4, 8, 12], [0, 3, 8, 11], [0, 6, 9, 12], [0, 4, 8, 11]],
    [[0, 4, 8, 12], [0, 6, 10], [0, 6, 12], [0, 4, 10], [0, 4, 8]],
  ],
  12: [[[0, 2, 3, 4, 6, 8, 9, 10], [0, 1, 2, 4, 6, 7, 8, 10], [0, 2, 4, 5, 6, 8, 10]], [[0, 2, 4, 6, 8, 10], [0, 2, 4, 8], [0, 4, 6, 8, 10], [0, 2, 4, 6, 8], [0, 4, 8, 10], [0, 3, 6, 8]], [[0, 3, 6, 9], [0, 4, 7], [0, 4, 8], [0, 3, 8], [0, 3, 6]], [[0, 4, 8], [0, 4], [0, 6], [0, 8]]],
};

// ── 譜面 ──
export interface Chart { id: string; level: Level; bpm: number; steps: number; /** 一格幾秒 */ six: number; lead: Play[]; blocks: Block[]; notes: Note[]; cells: Cell[]; /** 總格數，收尾那一下就在這一格 */ len: number; /** 過場的範圍（格） */ shield: [number, number] }
export const endOf = (n: Note) => (n.path ? n.path[n.path.length - 1].s : n.s);
const side = (lane: number) => (lane < 2 ? 0 : 1), FLIP = { L: 'R', R: 'L', U: 'D', D: 'U' } as const;

export function chart(id: string, tune: Tune, proto: object, level: number, layers: number): Chart {
  const T = LEVELS[level], { bpm, steps: S } = tune, six = 15 / bpm, { lead, blocks } = arrange(tune, layers), cells = listen(id, tune, proto, blocks.flatMap(b => b.bars)), pat = blocks.map(b => b.pat).join(''), len = pat.length * S;
  const st = (sec: number) => Math.max(1, Math.ceil(sec / six - 0.06)), GAP = st(T.gap), HAND = st(T.hand), FLICK = Math.max(GAP, st(T.flick)), BEND = st(T.bend), WIDE = Math.max(GAP, st(0.26)), H = S / 2, tail = S - 4, hot = blocks.find(b => b.id === 'climax')!.from * S, end = blocks[blocks.length - 1], peak = end.id === 'finale' ? end.from * S : 1e9;
  /** 挑好的音：w 只在挑選時用，swipe 是句型指定要滑 */
  interface Pick { s: number; swipe?: boolean; heavy?: boolean; twin?: boolean }
  const picks: Pick[] = [], holds: { s: number; nodes: number[]; sweep?: boolean }[] = [];
  const loud = (s: number) => cells[s].lead > 0 || cells[s].hit > 0, lastEnd = () => Math.max(picks.length ? picks[picks.length - 1].s : -99, holds.length ? holds[holds.length - 1].nodes[holds[holds.length - 1].nodes.length - 1] : -99);
  /** 在最短間隔與數量上限內，挑總分最高的一組格子 */
  const best = (w: number[], from: number, max: number, gap = GAP): number[] => {
    let top: [number, number[]] = [0, []]; const memo = new Map<string, [number, number[]]>();
    const go = (k: number, last: number, n: number): [number, number[]] => {
      if (k >= w.length || n >= max) return [0, []]; const key = `${k},${last},${n}`, hit = memo.get(key); if (hit) return hit;
      let o = go(k + 1, last, n); if (w[k] > 0 && k - last >= gap) { const r = go(k + 1, k, n + 1); if (r[0] + w[k] > o[0] + 1e-9) o = [r[0] + w[k], [k, ...r[1]]]; }
      memo.set(key, o); return o;
    };
    top = go(0, from, 0); return top[1];
  };
  /** 路線的彎：落在聽得到主奏的格子上；整段都沒有就挑最靠近中間、有聲音的一格 */
  const nodesOf = (a: number, z: number, max: number) => {
    const o = [a]; for (let s = a + 1; s < z && o.length <= max; s++) if (cells[s].lead && s - o[o.length - 1] >= BEND && z - s >= Math.max(2, BEND - 1)) o.push(s);
    if (o.length < 2) { const mid = (a + z) / 2, far = (s: number) => Math.abs(s - mid) + (cells[s].lead ? 0 : 2); let m = 0; for (let s = a + 2; s <= z - 2; s++) if (loud(s) && (!m || far(s) < far(m))) m = s; if (m) o.push(m); }
    return [...o, z];
  };
  let was: number[] = [];
  const used: number[][] = [], thin = GAP - 1 > 3 ? 3 : GAP - 1;
  for (let i = 0; i < pat.length; i++) {
    const p = pat[i], a = i * S, cell = (k: number) => cells[a + k], big = i * S >= hot, max = (T.most[p] ?? 0) + (big && level > 1 ? 1 : 0) + (i * S >= peak && level > 2 ? 1 : 0);
    if (p === 'V') continue;
    if (p === 'A' || p === 'L') { const two = p === 'L' && pat[i + 1] === 'L', z = a + (two ? S : 0) + tail; holds.push({ s: a, nodes: nodesOf(a, z, two ? 9 : 5) }); if (two) i++; continue; }
    // 旋律一定比鼓點優先；鼓點能不能補、補到多細由級數決定
    const w = Array.from({ length: S }, (_, k) => { const c = cell(k); if (!loud(a + k) || (k % 2 && !c.lead && c.hit < 0.6 && !(level > 2 && 'RXW'.includes(p)))) return 0; // 弱拍只放聽得清楚的：旋律或鼓點，不然會像亂點；困難以上的連打小節才整排填滿
      if (c.lead) return 1 + (k ? (k % 4 ? (k % 2 ? 0 : 0.1) : 0.3) : 0.5) + (c.hit >= 0.6 ? 0.15 : 0) + Math.min(6, c.dur) * 0.03; const on = k % 4 === 0 ? 0.42 : k % 2 === 0 || (S === 16 && k % 8 === 3) || k === 11 ? (T.fill ? 0.34 : 0) : T.fill > 1 ? 0.1 : 0; return on * (0.4 + c.hit); });
    const plus = (at: number[], v: number) => at.forEach(k => { if (k < S && w[k] > 0) w[k] += v; }), only = (f: (k: number) => boolean) => w.forEach((_, k) => { if (!f(k)) w[k] = 0; });
    let gap = GAP, flick: number[] = [], room = S - GAP;
    if (p === 'Q') only(k => k <= H); // 問：前半小節講完，後半留白
    else if (p === 'E') { plus(was, 3); only(k => k <= H + 2); } // 應：同樣的節奏換成滑
    else if (p === 'S') w.forEach((v, k) => { if (v && k) w[k] += k % 4 ? 0.45 : 0; }); // 切分：反拍加重，正拍照留
    else if (p === 'G' || p === 'R' || p === 'W') { // 噠噠甩、連打、高潮：骨架加分，骨架外只留旋律
      if (p === 'R' && !big) room = Math.min(room, tail);
      const fit = (f: number[]) => f.reduce((v, k) => { const c = cell(k); return v + (k > room ? 0 : c.lead ? 1 : c.hit >= 0.6 ? 0.75 : c.hit ? 0.4 : -0.5); }, 0) - (thin > 2 ? 2 : 0.6) * (used.lastIndexOf(f) + 1) / (used.length || 1) * (used.includes(f) ? 1 : 0) + (big && thin < 3 ? f.length * 0.25 : 0);
      const fig = FIG[S][thin].reduce((x, y) => (fit(y) > fit(x) + 1e-9 ? y : x)); used.push(fig); only(k => fig.includes(k) || cell(k).lead > 0); fig.forEach(k => { if (w[k] > 0) w[k] = Math.max(w[k], 0.3) + 1.2; });
      if (p === 'G') flick = fig.filter((k, j) => j > 0 && k + 4 <= (fig[j + 1] ?? S));
    }
    else if (p === 'K') { room = H; plus([0, H], 2); } // 重音收住，後半留給過場前的靜默
    else if (p === 'C') { room = H; plus([0, H], 2); } // 兩聲問句
    else if (p === 'X') { const g = GAP <= 2 ? (S > 12 ? (GAP < 2 ? [0, 4, 8, 10, 12, 13, 14, 15] : [0, 4, 8, 10, 12, 14]) : [0, 4, 6, 8, 10]) : GAP === 3 ? (S > 12 ? [0, 6, 10, 13] : [0, 4, 8]) : [0, H, tail]; only(k => g.includes(k)); plus(g, 2); if (T.most.X > 6) { gap = Math.min(GAP, 2); if (GAP < 2) plus([13, 15], 1.5); } } // 間隔一路縮短
    else if (p === 'D') only(k => k <= 4); // 點兩下，全停
    else if (p === 'F') { plus([0, H, tail], 1); }
    if (T.pairs) for (const c of p === 'W' ? (T.pairs > 1 ? [0, H] : [0]) : p === 'R' && big ? [0] : p === 'K' ? [H] : p === 'F' ? [H] : []) if (loud(a + c)) { w[c] += 3; w.forEach((_, k) => { if (k !== c && Math.abs(k - c) < WIDE) w[k] = 0; }); } // 雙押前後讓出空間
    if (T.pairs && 'WF'.includes(pat[i + 1] ?? '-')) room = Math.min(room, S - WIDE); // 後面是雙押，先空出來
    const from = Math.max(lastEnd() - a, -99), got = p === 'B' ? [] : best(w.map((v, k) => (k <= room && (k > from + GAP - 1) ? v : 0)), from, max, gap); was = got;
    got.forEach((k, j) => { const end = j === got.length - 1; picks.push({ s: a + k, swipe: flick.includes(k) || (p === 'E' && (j > 0 || got.length < 3)) || (p === 'S' && (k % 4 !== 0 || (end && k >= H))) || p === 'F' || (p === 'R' && end) || (p === 'C' && end) || (p === 'W' && end), heavy: (p === 'W' || p === 'F') && (k === 0 || k === H), twin: !k ? p === 'W' || (p === 'R' && big) : k === H ? p === 'K' || ((p === 'W' || p === 'F') && T.pairs > 1) || (p === 'F' && T.pairs > 0) : false }); });
    if (p === 'B') { // 兩下起手接路線；短到轉不了彎就從第一拍開始按
      const cut = Array.from({ length: S }, (_, k) => k).find(k => k >= S / 4 && k <= H && cell(k).lead) ?? H, way = (h: number) => nodesOf(a + h, a + Math.min(S - GAP, Math.max(tail, h + 6)), 4), h = way(cut).length > 2 ? cut : 0;
      best(w.map((v, k) => (k <= h - GAP && k > from + GAP - 1 ? v : 0)), from, 2).forEach(k => picks.push({ s: a + k })); holds.push({ s: a + h, nodes: way(h) });
    }
    // 抽空的那一拍：一筆劃過整排，尾巴正好落在高潮的第一拍
    if (p === 'D') { let h = a + S - 4; while (h > a + H && !loud(h)) h--; if (loud(h)) holds.push({ s: h, nodes: [h, a + S], sweep: true }); }
  }
  // ── 排軌：兩小節一個窗，音高越高越右；同一側太趕就換邊，連打自然左右輪流；兩側都趕就給休息比較久的那隻手 ──
  const rank = (s: number) => { const w = Math.floor(s / (2 * S)) * 2 * S, ps = [...new Set(cells.slice(w, w + 2 * S).map(c => c.lead).filter(Boolean))].sort((x, y) => x - y), i = ps.indexOf(cells[s]?.lead ?? 0); return i < 0 || ps.length < 2 ? -1 : i / (ps.length - 1) * 3; };
  const figure = new Map<number, number>(), book = tune.seed % 5 % 3; let lastFig = -1, spin = tune.seed % 2;
  for (let i = 0; i < pat.length; i++) {
    const q = picks.filter(p => p.s >= i * S && p.s < (i + 1) * S), n = q.length; if (n < 3) continue; spin ^= 1;
    const h = q.map(p => cells[p.s].lead), d = q.slice(1).map((p, j) => p.s - q[j].s), up = h.slice(1).filter((x, j) => x && h[j] && x > h[j]).length, down = h.slice(1).filter((x, j) => x && h[j] && x < h[j]).length, same = h.slice(1).filter((x, j) => x === h[j]).length, back = h.slice(2).filter((x, j) => x && x === h[j] && x !== h[j + 1]).length, slow = Math.min(...d) >= HAND;
    // 0 交互、1 順階梯、2 逆階梯、3 縱連、4 折返
    let f = back >= n * 0.4 ? 0 : up > down + n * 0.25 ? 1 : down > up + n * 0.25 ? 2 : same >= n * 0.45 && slow ? 3 : [[4, 0, 1, 2], [0, 2, 4, 1], [1, 4, 0, 2]][book][i % 4]; if (f === lastFig) f = [4, slow ? 2 : 0, slow ? 1 : 0, 0, 0][f]; lastFig = f;
    const seq = f === 0 ? (spin ? [0, 3] : [1, 2]) : f === 3 ? (spin ? [0, 0, 3, 3] : [2, 2, 1, 1]) : f === 4 ? (slow ? [0, 1, 2, 3, 2, 1] : [0, 3, 1, 2, 1, 3]) : slow ? (f === 1 ? [0, 1, 2, 3] : [3, 2, 1, 0]) : f === 1 ? [0, 3, 1, 2] : [2, 1, 3, 0];
    q.forEach((p, j) => figure.set(p.s, seq[j % seq.length]));
  }
  const notes: Note[] = [], sides = [-99, -99]; let lane = 1, turn = 0;
  for (const o of [...picks, ...holds].sort((x, y) => x.s - y.s)) {
    const want = rank(o.s), fig = figure.get(o.s), cost = (l: number) => (fig === undefined ? Math.abs((want < 0 ? 3 - lane : want) - l) : l === fig ? -3 : l === 3 - fig ? -1 : 0) + (o.s - sides[side(l)] < HAND ? 9 + 4 * (HAND - o.s + sides[side(l)]) : 0) + (l === lane && o.s - Math.max(...sides) < 5 ? 1.2 : 0); let l = [0, 1, 2, 3].sort((x, y) => cost(x) - cost(y) || x - y)[0];
    const n: Note = { s: o.s, kind: 'tap', lane: l, pitch: cells[o.s].lead };
    if ('nodes' in o) {
      n.kind = 'hold'; if (o.sweep) l = turn++ % 2 ? 3 : 0; n.lane = l; const path: Turn[] = [{ s: o.s, lane: l }]; let cur = l;
      o.nodes.slice(1).forEach((s, i, all) => {
        const end = i === all.length - 1; if (o.sweep) { path.push({ s, lane: 3 - l, dir: l ? 'L' : 'R' }); return; } if (end) { path.push({ s, lane: cur }); return; }
        const to = 3 - cur; path.push({ s, lane: to, dir: to > cur ? 'R' : 'L' }); cur = to;
      });
      n.path = path; l = path[path.length - 1].lane; n.heavy = o.sweep;
    }
    notes.push(n); lane = l; sides[side(l)] = endOf(n); const q = o as Pick;
    if (q.swipe) n.dir = 'U'; if (q.heavy) n.heavy = true; if (q.twin && T.pairs) n.twin = -1; // 先記著，間隔夠才成立
  }
  // ── 手勢 ──
  const next = (i: number) => notes[i + 1]?.s ?? len, prev = (i: number) => (i ? endOf(notes[i - 1]) : -99); let row = 0;
  notes.forEach((n, i) => {
    if (n.kind === 'hold') { row = 0; return; } const z = notes[i + 1], other = level > 1 && z && side(z.lane) !== side(n.lane) && n.twin === undefined && z.twin === undefined, wide = next(i) - n.s >= (other ? GAP : FLICK); // 普通以上換手接，另一側不用等手滑完
    if (n.dir && !wide) delete n.dir;
    if (!n.dir) { if (++row > T.row - 1 && wide && n.twin === undefined && pat[Math.floor(n.s / S)] !== 'X') n.dir = 'U'; }
    if (!n.dir) return; row = 0; n.kind = 'swipe';
    // 箭指向下一個音，滑完手就在它旁邊；同一軌就看旋律往上還是往下
    const d = z ? z.lane - n.lane : 0; n.dir = d > 0 ? 'R' : d < 0 ? 'L' : (z?.pitch ?? 99) >= n.pitch || level < 2 ? 'U' : 'D';
    const b = notes[i - 1]; if (b?.kind === 'swipe' && b.dir === n.dir && n.s - b.s <= FLICK + 1) n.dir = n.dir === 'U' || n.dir === 'D' ? (n.lane < 2 ? 'R' : 'L') : FLIP[n.dir];
  });
  // ── 雙押：左右對稱；前後要留得夠寬。困難以上，高潮以外的銅鈸也壓一下 ──
  notes.forEach((n, i) => {
    const crash = T.pairs > 1 && n.kind !== 'hold' && n.s % S === 0 && n.s > 0 && n.s < hot && cells[n.s].hit === 1; if (n.twin === undefined && !crash) return;
    if (n.kind === 'hold' || next(i) - n.s < (n.kind === 'swipe' ? FLICK : WIDE) || n.s - prev(i) < WIDE) { delete n.twin; return; }
    if (n.kind === 'swipe') n.dir = 'U'; n.twin = 3 - n.lane; n.heavy = true;
  });
  // 極限：一手跟路線，另一手打小鼓
  if (T.pairs > 2) for (const h of notes.filter(n => n.path && n.s >= blocks[1].from * S && endOf(n) - n.s > S / 2)) for (let s = h.s + 4; s < endOf(h) - 1; s += 8) if (cells[s].hit >= 0.6) { const at = h.path!.filter(p => p.s <= s).pop()!.lane; notes.push({ s, kind: 'tap', lane: at < 2 ? 3 : 0, pitch: 0, extra: true }); }
  // 收尾：下一小節第一拍，箭往核心射；雙押的級數兩手一起
  notes.push({ s: len, kind: 'swipe', dir: 'U', lane: 1, pitch: 0, heavy: true, last: true, ...(T.pairs && { twin: 2 }) });
  const b = blocks.find(x => x.id === 'break')!.from * S;
  return { id, level: T, bpm, steps: S, six, lead, blocks, notes: notes.sort((x, y) => x.s - y.s), cells, len, shield: [b, b + 2 * S] };
}
/** 左右對調：同一首歌換一關就換一邊 */
export const mirror = (c: Chart): Chart => ({ ...c, notes: c.notes.map(n => ({ ...n, lane: 3 - n.lane, ...(n.twin !== undefined && { twin: 3 - n.twin }), ...(n.dir && { dir: n.dir === 'L' || n.dir === 'R' ? FLIP[n.dir] : n.dir }), ...(n.path && { path: n.path.map(p => ({ s: p.s, lane: 3 - p.lane, ...(p.dir && { dir: FLIP[p.dir] }) })) }) })) });
/**
 * 自動對時：拿最近幾下（不含滑）按下的譜面秒數，跟所有音的位置滑動比對，找最貼的整體延遲。
 * 用比對而不是取平均，延遲超過半個音也不會對到隔壁。範圍 −60 到 +360 毫秒；離原值越遠要越有把握；整體貼得不夠緊（亂點）就維持原值。
 */
export function fit(taps: number[], on: number[], was: number): number {
  let best = was, top = -1, tight = 0;
  for (let d = -0.06; d <= 0.3601; d += 0.01) {
    let v = 0; for (const t of taps) { let m = 9; for (const o of on) m = Math.min(m, Math.abs(t - d - o)); v += Math.exp(-((m / 0.035) ** 2)); }
    const w = v - Math.abs(d - was) * 1.2; if (w > top) { top = w; best = d; tight = v / taps.length; }
  }
  return tight < 0.6 ? was : best;
}
