// 小遊戲的譜面，四軌與箭頭兩種玩法共用。純函式，同一首歌、同一級、同一種玩法，結果永遠相同。
//
// 流程：chart 乾跑並給出重點與長條 → 定這一級總共幾個音 → 分到每小節 → 挑格子 → 依旋律排配置、疊鍵 →（箭頭玩法）分手勢。
// 總數由最低級到最高級等比往上，所以相鄰兩級的差距一樣大；每小節有上限，不會有一秒突然爆密，後半段也不會比前半段多太多。
// 軌道由左到右是 0 1 2 3，左邊兩軌歸左手。所有音都落在聽得到的格子上（旋律、鼓點或伴奏）。
// build 是產生器：中途會讓出，畫面那邊一次跑幾毫秒，選歌時才不會頓一下。

import { chart, type Cell, type Chart, type Dir, type Play, type Tune } from './chart.ts';
import { rng } from './rng.ts';

/** lane 四軌：看哪一軌就按哪一軌；arrow 箭頭：點、滑、跟著路線按住 */
export type Style = 'lane' | 'arrow';
/** 一個音；有 end 的是長條，單位都是格（十六分音符）。dir 是要往哪邊滑；path 是長條中途要帶去的軌 */
export interface Fall { s: number; lane: number; end?: number; pitch: number; heavy?: boolean; dir?: Dir; path?: { s: number; lane: number; dir: 1 | -1 }[] }
export interface Lanes { id: string; level: number; style: Style; /** 一格幾秒 */ six: number; steps: number; lead: Play[]; body: Play[]; notes: Fall[]; cells: Cell[]; /** 總格數，最後一個音就在這一格 */ len: number }

export interface Rank {
  /** 音符從最上面落到判定線要幾秒（流速 1 倍時） */ fall: number; /** 完美、不錯：前後幾秒 */ fine: number; ok: number;
  /** 同一軌連打、同一隻手兩下、任兩下，各至少隔幾秒 */ jack: number; hand: number; gap: number; /** 一秒內最多幾個音 */ most: number; /** 疊鍵佔幾成 */ pair: number;
}
const rank = (fall: number, fine: number, ok: number, jack: number, hand: number, gap: number, most: number, pair: number): Rank => ({ fall, fine, ok, jack, hand, gap, most, pair });
/**
 * 四軌的八級照 osu!mania 4K 的星數排（tools/dan.mjs 會算）：0 到 3 級是 Easy、Normal、Hard，4 級一段上下，5 級三段，再往上更難。
 * 判定也照那邊的 OD：5 級的完美約是 OD 7。pair 是疊鍵的上限，歌夠快時用不到那麼多；慢歌的音少，靠疊鍵補。
 */
export const RANKS: Rank[] = [
  rank(1.60, 0.080, 0.150, 0.27, 0.27, 0.24, 4, 0), rank(1.38, 0.070, 0.140, 0.23, 0.20, 0.17, 6, 0.04), rank(1.18, 0.062, 0.130, 0.20, 0.17, 0.12, 9, 0.12), rank(1.00, 0.055, 0.120, 0.18, 0.13, 0.07, 12, 0.25),
  rank(0.84, 0.048, 0.110, 0.16, 0.07, 0.065, 16, 0.45), rank(0.70, 0.043, 0.100, 0.15, 0.065, 0.065, 20, 0.7), rank(0.62, 0.040, 0.094, 0.14, 0.065, 0.065, 23, 0.9), rank(0.55, 0.037, 0.088, 0.13, 0.065, 0.065, 27, 1.1),
];
/** 箭頭玩法多半用兩根拇指，密度跟四軌分開訂：同一隻手放寬，疊鍵也少 */
const ARROWS: Rank[] = [
  rank(1.60, 0.080, 0.150, 0.32, 0.32, 0.24, 4, 0), rank(1.42, 0.072, 0.142, 0.29, 0.29, 0.19, 5, 0), rank(1.26, 0.066, 0.134, 0.26, 0.26, 0.14, 6, 0.024), rank(1.12, 0.060, 0.126, 0.23, 0.23, 0.12, 7, 0.042),
  rank(0.99, 0.055, 0.118, 0.20, 0.20, 0.07, 8, 0.06), rank(0.87, 0.050, 0.110, 0.18, 0.18, 0.07, 9, 0.078), rank(0.76, 0.046, 0.102, 0.165, 0.165, 0.07, 9, 0.102), rank(0.66, 0.042, 0.095, 0.15, 0.15, 0.065, 9, 0.12),
];
export const rankOf = (level: number, style: Style): Rank => (style === 'lane' ? RANKS : ARROWS)[level];
/** 每一格平均最多疊幾個；慢歌兩下之間隔得開，疊得動更多 */
const stacked = (r: Rank, gap: number) => Math.min(1.5, r.pair * Math.max(1, gap / 0.1));
/** 慢歌的音不夠多，高的幾級會頂到一樣的上限：從最高級往下算，每一級都要少一點。最高級實際放得下的大約是算出來的九成 */
const rise = (cap: (level: number, r: Rank) => number, level: number) => { let v = Infinity; for (let l = 7; l >= level; l--) v = Math.min(cap(l, RANKS[l]), v * (l === 6 ? 0.83 : 0.92)); return v; };
/** 秒數對到格子：差不到半格的一小截就算剛好，不然某些速度的歌會整級變疏 */
export const snap = (r: Rank, six: number): Rank => { const f = (sec: number) => Math.min(sec, Math.max(1, Math.ceil(sec / six - 0.06)) * six); return { ...r, jack: f(r.jack), hand: f(r.hand), gap: f(r.gap) }; };
/** 平均每秒幾個音。四軌照星數一級一級訂；箭頭訂頭尾，中間等比 */
const DENSE = [2.1, 3.1, 4.6, 6.8, 9.8, 13.2, 15.8, 18.4], RATE = [1.6, 5.0];

const hand = (lane: number) => lane >> 1;
/** 六種經典配置，數字是軌道：交互、階梯上、階梯下、折返、交叉、縱連 */
const FORMS = { trill: [[0, 2], [1, 3], [1, 2], [0, 3]], up: [[0, 1, 2, 3]], down: [[3, 2, 1, 0]], turn: [[0, 1, 2, 3, 2, 1], [3, 2, 1, 0, 1, 2]], cross: [[0, 2, 1, 3], [3, 1, 2, 0]], jack: [[0, 0, 2, 2, 1, 1, 3, 3], [3, 3, 1, 1, 2, 2, 0, 0]] } as const;
export type Form = keyof typeof FORMS;
/** 沒有明顯走向的小節輪流用哪些配置；由曲子的種子挑一本，每首歌打起來不一樣 */
const BOOKS: Form[][] = [['trill', 'cross', 'turn', 'jack'], ['cross', 'turn', 'trill', 'up'], ['turn', 'jack', 'down', 'cross'], ['jack', 'trill', 'up', 'turn'], ['cross', 'down', 'jack', 'trill']];

/** 按不按得出來：同一軌、同一隻手、正按著長條的那隻手，還有一秒內的總數。done 不必照順序 */
export function fits(done: Iterable<Fall>, n: Fall, six: number, r: Rank): boolean {
  const e = 1e-6, a = n.s, b = n.end ?? n.s; let before = 1, after = 1;
  for (const o of done) {
    const z = o.end ?? o.s; if (o.s > b + 16 || z < a - 32) continue; const far = Math.abs(a - o.s) * six, apart = Math.max(a - z, o.s - b) * six;
    if (o.lane === n.lane) { if (apart < r.jack - e) return false; }
    else {
      if (o.s !== a && far < r.gap - e) return false;
      if (hand(o.lane) === hand(n.lane)) {
        if (o.s !== a && far < r.hand - e) return false;
        if ((o.end !== undefined || n.end !== undefined) && apart < r.hand - e) return false; // 一隻手按著長條時，同一隻手不接別的
      }
    }
    if (far < 1 - e) { if (o.s <= a) before++; if (o.s >= a) after++; }
  }
  return before <= r.most && after <= r.most;
}
/** 依格子放好的音，只翻附近的來比；整張譜掃一遍太慢 */
class Board {
  private at: Fall[][] = []; private holds: Fall[] = [];
  add(n: Fall) { if (n.end !== undefined) this.holds.push(n); else (this.at[n.s] ??= []).push(n); }
  *near(a: number, b: number): Generator<Fall> { yield* this.holds; for (let s = Math.max(0, a - 32); s <= b + 16; s++) if (this.at[s]) yield* this.at[s]; }
  held(s: number) { return this.holds.some(h => s >= h.s && s <= h.end!); }
  all() { return [...this.holds, ...this.at.flat()].sort((x, y) => x.s - y.s || x.lane - y.lane); }
}

export function* build(id: string, tune: Tune, proto: object, level: number, style: Style = 'lane'): Generator<void, Lanes> {
  const c: Chart = chart(id, tune, proto, Math.min(5, level), 3), { six, steps: S, cells, len } = c, r = snap(rankOf(level, style), six), arrow = style === 'arrow', st = (sec: number) => Math.max(1, Math.ceil(sec / six - 0.06)), pat = c.blocks.map(b => b.pat).join(''); yield;
  const rnd = rng(tune.seed * 31 + level), rush = (i: number) => 'WRXFGS'.includes(pat[i]), calm = (i: number) => 'VDC'.includes(pat[i]), GAP = st(r.gap), rest = Math.max(st(r.hand), st(0.2)); // 收尾那一下之前留點空檔

  // ── 長條：起手那一軌一路按著，尾巴要離下一條遠一點 ──
  const board = new Board(), was = new Set<number>(), swipes = new Set<number>(), bends = new Map<number, number[]>();
  for (const n of c.notes) {
    if (!n.path) { was.add(n.s); if (n.kind === 'swipe') swipes.add(n.s); continue; }
    const at = n.path.map(p => p.s), end = at[at.length - 1], h: Fall = { s: n.s, lane: n.lane, end, pitch: n.pitch, ...(n.heavy && { heavy: true }) }, lane = [n.lane, 3 - n.lane, n.lane ^ 1, 3 - (n.lane ^ 1)].find(l => fits(board.near(n.s, end), { ...h, lane: l }, six, r)); if (lane === undefined) { was.add(n.s); continue; }
    board.add({ ...h, lane }); if (arrow) bends.set(n.s, at.slice(1, -1)); else if (level) at.slice(1, -1).forEach(s => was.add(s)); // 四軌：原本的彎變成另一隻手的點
  }

  // ── 每一格值不值得放：旋律、鼓點、正拍、核心戰挑過的，依序加分；0 是聽不到或太碎 ──
  const worth = (s: number, l = level) => { const i = Math.floor(s / S), k = s % S, x = cells[s], clear = x.lead > 0 || x.hit >= 0.6; if (!clear && !x.hit) return 0; if (k % 2 && !clear && !(arrow ? l > 5 && rush(i) : l > 3 || (l > 2 && rush(i)))) return 0; return (x.lead ? 2 : x.hit >= 0.6 ? 1.3 : 0.5) + (k % 4 ? (k % 2 ? 0 : 0.4) : 1) + (k ? 0 : 0.5) + (was.has(s) ? 1.5 : 0); };
  /** 一小節在最短間隔下最多放得進幾個 */
  const room = (i: number, g: number, l: number) => { let n = 0, last = -99; for (let s = i * S; s < (i + 1) * S; s++) if (s - last >= g && worth(s, l) > 0) { n++; last = s; } return n * (board.held(i * S + S / 2) ? 0.6 : !arrow && level > 4 ? (calm(i) ? 0.7 : 1) : calm(i) ? 0.55 : rush(i) ? 1 : 0.85); };
  const sec = len * six, [lo, hi] = RATE, bars = [...pat].map((_, i) => i), full = bars.reduce((v, i) => v + room(i, st(rankOf(7, style).gap), 7), 0) * 1.12;
  const most = Math.min(hi * sec, full), least = Math.min(lo * sec, most / 1.9), rows = bars.reduce((v, i) => v + room(i, GAP, level), 0), /** 慢歌兩下之間隔得開，疊得動更多 */ stack = stacked(r, GAP * six), total = arrow ? least * (most / least) ** (level / 7) : rise((l, q) => Math.min(DENSE[l] * sec, bars.reduce((v, i) => v + room(i, st(q.gap), l), 0) * (l < 4 ? 1 + stacked(q, st(q.gap) * six) * 0.3 : 1 + stacked(q, st(q.gap) * six))), level);
  /** 疊鍵實際佔幾成：格子夠用就照級數給一點，不夠才往上加 */ const duo0 = arrow ? r.pair : Math.max(r.pair * 0.35, Math.min(stack, total / rows / 0.92 - 1)); yield;
  // 分配：容量大的小節多一點，但壓過差距，而且不超過平均的 1.25 倍
  const cap = bars.map(i => room(i, GAP, level) * (1 + duo0)), lid = total / bars.length * 1.25, share = (k: number) => cap.map(v => Math.min(v, lid, k * v ** 0.45)); let k0 = 0, k1 = 60; for (let t = 0; t < 30; t++) { const k = (k0 + k1) / 2; if (share(k).reduce((a, b) => a + b, 0) < total) k0 = k; else k1 = k; }
  const quota = share(k1), mid = bars.length / 2, part = (f: (i: number) => boolean) => quota.reduce((v, q, i) => v + (f(i) ? q : 0), 0), late = part(i => i >= mid) / part(i => i < mid); if (late > 1.12) quota.forEach((q, i) => { if (i >= mid) quota[i] = q * 1.12 / late; }); // 後半段只比前半段多一點
  /** 四軌開頭兩小節先熱身 */ const warm = (i: number) => (arrow || level < 3 || i > 1 ? 1 : i ? 0.8 : 0.6); quota.forEach((q, i) => { quota[i] = q * warm(i); });
  const pick: number[] = [], extra = new Set<number>(), tri = new Set<number>(), chosen = new Set(c.notes.filter(n => n.path).map(n => n.s)); let debt = 0;
  for (const i of bars) {
    const a = i * S, want = quota[i] + debt, duo = arrow ? want * r.pair : want * duo0 / (1 + duo0), n = Math.max(1, Math.round(want - duo)), q = Array.from({ length: S }, (_, k) => a + k).filter(s => worth(s) > 0 && !chosen.has(s)).sort((x, y) => worth(y) - worth(x) || x - y); let got = 0;
    for (const s of q) { if (got >= n) break; let ok = true; for (let d = 1; d < GAP && ok; d++) ok = !chosen.has(s - d) && !chosen.has(s + d); if (!ok || s > len - rest) continue; chosen.add(s); pick.push(s); got++; }
    debt = Math.max(-1, Math.min(1, want - duo - got)); // 四捨五入的零頭留給下一小節
  }
  pick.sort((a, b) => a - b); yield;
  // 四軌：前半放不滿額度的歌，後半會顯得太擠，先抽掉後半最不重要的
  const half = len / 2, tail = (l: number[]) => l.filter(s => s >= half).length;
  if (!arrow) { const cut = tail(pick) - Math.floor((pick.length - tail(pick)) * 1.15); if (cut > 0) { const out = new Set(pick.filter(s => s >= half).sort((x, y) => worth(x) - worth(y) || y - x).slice(0, cut)); pick.splice(0, pick.length, ...pick.filter(s => !out.has(s))); } }
  // 疊鍵：銅鈸與小節頭優先，彼此隔開
  const bold = (s: number) => (cells[s].hit === 1 ? 3 : 0) + (cells[s].hit >= 0.6 ? 1.5 : 0) + (s % S === 0 ? 1.2 : s % 8 === 0 ? 0.8 : s % 4 === 0 ? 0.4 : 0) + (cells[s].lead ? 0.3 : 0), rank = (l: number[]) => l.sort((x, y) => bold(y) - bold(x) || x - y);
  if (arrow) { const need = total * r.pair, far = st(level > 5 ? 0.3 : level > 3 ? 0.42 : 0.6); for (const s of rank(pick.filter(s => cells[s].hit >= 0.6 && s % 2 === 0))) { if (extra.size >= need) break; let ok = true; for (const o of extra) if (Math.abs(o - s) < far) { ok = false; break; } if (ok) extra.add(s); } }
  else {
    // 照小節分，每四小節鬆一口氣。兩個疊鍵要隔到同一根手指回得來，中間夾單音：連著疊的話，手按得出來的只剩兩組輪流
    const far = level > 3 ? Math.max(1, Math.ceil(r.jack / six - 0.06)) : st(0.36), hot = (i: number) => warm(i) * (calm(i) ? 0.7 : rush(i) ? 1.1 : 1) * (i % 4 === 3 ? 0.8 : 1), own = bars.map(i => pick.filter(s => Math.floor(s / S) === i)), sum = own.reduce((v, q, i) => v + q.length * hot(i), 0), need = total * duo0 / (1 + duo0); let left = 0;
    own.forEach((q, i) => {
      left = Math.min(2, left) + need * q.length * hot(i) / sum; const mine: number[] = [];
      for (const s of rank(q.filter(s => level > 3 || (level > 2 && six > 0.15) || (cells[s].hit >= 0.6 && s % 2 === 0)))) { if (left < 1) break; let ok = true; for (let d = 1; d < far && ok; d++) ok = !extra.has(s - d) && !extra.has(s + d); if (ok) { extra.add(s); mine.push(s); left--; } }
      if (level > 4) for (const s of mine) { if (left < 1) break; let ok = true; for (let d = 1; d < Math.max(3, far) && ok; d++) ok = !tri.has(s - d) && !tri.has(s + d); if (ok) { tri.add(s); left--; } } // 還不夠就從重音開始壓三軌
    });
  }

  // ── 排軌：半小節一種配置。旋律往上排上行階梯，往下排下行，來回排交互，同音排縱連，其餘照這首歌的本子輪 ──
  const book = BOOKS[tune.seed % BOOKS.length], recent: Fall[] = []; let turn = tune.seed % 4, last: Form | '' = '', p = 0; const load = (l: number) => recent.reduce((v, o) => v + (o.lane === l ? 1 : 0), 0), put = (n: Fall) => { board.add(n); recent.push(n); if (recent.length > 9) recent.shift(); if (seen.at(-1)?.[0] === n.s) seen.at(-1)![1] |= 1 << n.lane; else seen.push([n.s, 1 << n.lane]); };
  /** 每一格按了哪幾軌。同兩組輪流三次以上就要換，stale 是該避開的那一組 */ const seen: [number, number][] = [], stale = (back: number) => { const m = (k: number) => seen.at(-back - k)?.[1] ?? 0; return !arrow && level > 3 && m(0) && m(0) === m(2) && m(1) === m(3) && m(1) & (m(1) - 1) ? m(1) : 0; };
  for (let a = 0; a < len; a += S / 2) {
    const q: number[] = []; while (p < pick.length && pick[p] < a + S / 2) q.push(pick[p++]); if (!q.length) continue;
    const h = q.map(s => cells[s].lead).filter(Boolean), up = h.slice(1).filter((x, j) => x > h[j]).length, down = h.slice(1).filter((x, j) => x < h[j]).length, same = h.slice(1).filter((x, j) => x === h[j]).length, back = h.slice(2).filter((x, j) => x === h[j] && x !== h[j + 1]).length;
    let f: Form = back > 0 && back >= h.length - 3 ? 'trill' : up > down + 1 ? 'up' : down > up + 1 ? 'down' : same > 1 ? 'jack' : book[turn++ % book.length]; if (f === last) f = book[turn++ % book.length]; last = f;
    const seqs = FORMS[f], seq = seqs[Math.floor(rnd() * seqs.length)], from = f === 'turn' ? 0 : f === 'up' || f === 'down' ? (q.length < 4 ? Math.floor(rnd() * (5 - q.length)) : 0) : Math.floor(rnd() * seq.length / 2) * 2, flip = f === 'trill' && rnd() < 0.5;
    q.forEach((s, j) => {
      const x = cells[s], n: Fall = { s, lane: 0, pitch: x.lead, ...(x.hit === 1 && { heavy: true }) }, w = seq[(from + j) % seq.length], want = flip ? 3 - w : w, held = board.held(s);
      const slow = held ? { ...r, hand: Math.max(r.hand, level > (arrow ? 6 : 4) ? 0.11 : 0.14) } : r, free = (l: number, end?: number) => fits(board.near(s, end ?? s), { ...n, lane: l, ...(end && { end }) }, six, slow);
      const old = stale(1), cost = (l: number) => (old >> l & 1 ? 20 : 0) + (l === want ? -9 : load(l)), lane = [0, 1, 2, 3].sort((u, v) => cost(u) - cost(v) || Math.abs(u - want) - Math.abs(v - want)).find(l => free(l)); if (lane === undefined) return;
      // 拖長的旋律音改成長條，另一隻手繼續打
      const long = Math.min(x.dur - 1, 8), end = s + long; if (level > 1 && x.lead && long * six > 0.42 && long > 3 && !held && end < len - 2 && s % 4 === 0 && !extra.has(s) && rnd() < (arrow || level < 4 ? 0.2 + level * 0.06 : 0.3) && free(lane, end)) { put({ ...n, lane, end }); return; }
      put({ ...n, lane }); if (held || !extra.has(s)) return; // 最高一級的銅鈸壓三軌
      const also = [3 - lane, (lane + 2) % 4, lane ^ 1].filter(l => !arrow || hand(l) !== hand(lane)).sort((u, v) => load(u) - load(v)); let m = tri.has(s) ? 2 : 1; if (!arrow && level > 5) also.splice(0, 3, ...[0, 1, 2, 3].filter(l => l !== lane).sort((u, v) => load(u) - load(v))); for (const l of old ? also.sort((u, v) => (old >> u & 1) - (old >> v & 1)) : also) if (m && free(l)) { put({ ...n, lane: l }); m--; }
    });
    if (a % (4 * S) === 0) yield;
  }
  // 收尾：下一小節第一拍
  const fin: Fall = { s: len, lane: 1, pitch: 0, heavy: true }, done = [1, 0, 2, 3].filter(l => fits(board.near(len, len), { ...fin, lane: l }, six, { ...r, most: 99, gap: 0 })), one = done[0] ?? 1; board.add({ ...fin, lane: one }); if (r.pair && done.includes(3 - one)) board.add({ ...fin, lane: 3 - one });
  const notes = board.all(); if (arrow) gestures(notes, bends, swipes, cells, six, level); return { id, level, style, six, steps: S, lead: c.lead, body: c.blocks.flatMap(b => b.bars), notes, cells, len };
}
/** 滑完手指要回得來：同一隻手、任一手的下一個音各要隔幾秒；連續點幾下就換成滑 */
const FLICK = [0.42, 0.38, 0.34, 0.31, 0.28, 0.26, 0.24, 0.22], ROW = [3, 3, 4, 4, 5, 5, 6, 6];
/** 箭頭玩法：挑哪些點改成滑、往哪邊，長條的路線在哪裡轉 */
function gestures(notes: Fall[], bends: Map<number, number[]>, swipes: Set<number>, cells: Cell[], six: number, level: number) {
  const len = notes[notes.length - 1].s; let row = 0, prev: Fall | null = null;
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i], twin = notes[i + 1]?.s === n.s ? notes[i + 1] : null;
    if (n.end !== undefined) {
      const alone = !notes.some(o => o !== n && o.s > n.s - 4 && o.s <= n.end! + 2 || o !== n && o.end !== undefined && o.end > n.s - 4 && o.s < n.s), at = (bends.get(n.s) ?? []).filter(s => s < n.end! - 1); let cur = n.lane, was = n.pitch; // 沒有別的音時整排都走得到；另一隻手有事就只在自己那兩軌之間
      if (at.length) n.path = at.map(s => { const up = (cells[s].lead || was) >= was; let to = alone ? cur + (up ? 1 : -1) : cur ^ 1; if (to < 0 || to > 3) to = cur + (up ? -1 : 1); was = cells[s].lead || was; const dir = to > cur ? 1 : -1; cur = to; return { s, lane: to, dir }; });
      row = 0; continue;
    }
    const pair = twin && twin.end === undefined, next = notes.slice(i + (pair ? 2 : 1), i + 8), own = next.find(o => pair || hand(o.lane) === hand(n.lane)), any = next[0], flat = (o?: Fall) => (o ? (o.s - n.s) * six : 9), wide = !(twin && !pair) && flat(own) >= FLICK[level] && flat(any) >= Math.min(FLICK[level], 0.26 - level * 0.02);
    if (n.s === len || (wide && (swipes.has(n.s) || ++row >= ROW[level]))) {
      row = 0; const z = any, d = z ? z.lane - n.lane : 0; n.dir = pair || n.s === len ? 'U' : d > 0 ? 'R' : d < 0 ? 'L' : (z?.pitch ?? 99) >= n.pitch || level < 2 ? 'U' : 'D';
      if (!pair && prev?.dir === n.dir && n.s - prev.s <= 8) n.dir = n.dir === 'U' ? 'D' : n.dir === 'D' ? 'U' : 'U'; // 連著滑同一邊手會卡住
      if (pair) twin.dir = n.dir;
    }
    prev = n; if (pair) i++;
  }
}
/** 一次做完 */
export function lanes(id: string, tune: Tune, proto: object, level: number, style: Style = 'lane'): Lanes { const it = build(id, tune, proto, level, style); for (;;) { const x = it.next(); if (x.done) return x.value; } }
/** 一首歌要判定幾次：長條頭尾各一次，每個彎一次 */
export const count = (n: Fall[]) => n.reduce((v, x) => v + (x.end === undefined ? 1 : 2) + (x.path?.length ?? 0), 0);
