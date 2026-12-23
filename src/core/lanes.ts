// 四軌音遊的譜面：前六級借核心戰的 chart 排好的節奏，後兩級再照同一份乾跑結果加密。純函式，結果固定。
//
// 流程：chart 排譜 → 滑與彎都換成點，按住留成一條長條 → 過場那兩小節補音 → 高級數加密、分軌、疊鍵 → tidy 擋掉手按不出來的。
// 軌道由左到右是 0 1 2 3，左邊兩軌歸左手。所有音都落在聽得到的格子上（旋律、鼓點或伴奏）。

import { chart, type Cell, type Chart, type Play, type Tune } from './chart.ts';
import { rng } from './rng.ts';

/** 一個音；有 end 的是長條，單位都是格（十六分音符） */
export interface Fall { s: number; lane: number; end?: number; pitch: number; heavy?: boolean }
export interface Lanes { id: string; level: number; /** 一格幾秒 */ six: number; steps: number; lead: Play[]; body: Play[]; notes: Fall[]; cells: Cell[]; /** 總格數，最後一個音就在這一格 */ len: number }

export interface Rank {
  /** 音符從最上面落到判定線要幾秒（流速 1 倍時） */ fall: number; /** 完美、不錯：前後幾秒 */ fine: number; ok: number;
  /** 同一軌連打、同一隻手兩下、任兩下，各至少隔幾秒 */ jack: number; hand: number; gap: number; /** 一秒內最多幾個音 */ most: number;
}
/** 0 到 5 跟核心戰同一套密度，6、7 是這裡才有的 */
export const RANKS: Rank[] = [
  { fall: 1.60, fine: 0.080, ok: 0.150, jack: 0.27, hand: 0.27, gap: 0.27, most: 4 },
  { fall: 1.35, fine: 0.070, ok: 0.140, jack: 0.21, hand: 0.21, gap: 0.14, most: 6 },
  { fall: 1.15, fine: 0.060, ok: 0.125, jack: 0.17, hand: 0.17, gap: 0.14, most: 8 },
  { fall: 0.98, fine: 0.052, ok: 0.115, jack: 0.16, hand: 0.15, gap: 0.07, most: 9 },
  { fall: 0.86, fine: 0.048, ok: 0.105, jack: 0.14, hand: 0.13, gap: 0.07, most: 10 },
  { fall: 0.76, fine: 0.045, ok: 0.100, jack: 0.14, hand: 0.13, gap: 0.07, most: 11 },
  { fall: 0.66, fine: 0.042, ok: 0.095, jack: 0.14, hand: 0.08, gap: 0.07, most: 13 },
  { fall: 0.58, fine: 0.040, ok: 0.090, jack: 0.125, hand: 0.07, gap: 0.065, most: 17 },
];
const hand = (lane: number) => lane >> 1;
/** 六種經典配置，數字是軌道：交互、階梯上、階梯下、折返、交叉、縱連 */
const FORMS = { trill: [[0, 2], [1, 3], [1, 2], [0, 3]], up: [[0, 1, 2, 3]], down: [[3, 2, 1, 0]], turn: [[0, 1, 2, 3, 2, 1], [3, 2, 1, 0, 1, 2]], cross: [[0, 2, 1, 3], [3, 1, 2, 0]], jack: [[0, 0, 2, 2, 1, 1, 3, 3], [3, 3, 1, 1, 2, 2, 0, 0]] } as const;
export type Form = keyof typeof FORMS;
/** 沒有明顯走向的小節輪流用哪些配置；由曲子的種子挑一本，每首歌打起來不一樣 */
const BOOKS: Form[][] = [['trill', 'cross', 'turn', 'jack'], ['cross', 'turn', 'trill', 'up'], ['turn', 'jack', 'down', 'cross'], ['jack', 'trill', 'up', 'turn'], ['cross', 'down', 'jack', 'trill']];

/** 按不按得出來：同一軌、同一隻手、正按著長條的那隻手，還有一秒內的總數。done 不必照順序 */
export function fits(done: Fall[], n: Fall, six: number, r: Rank): boolean {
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
/** 照時間重放一遍：原來那軌不行就換最近的，全都不行就拿掉 */
function tidy(list: Fall[], six: number, r: Rank): Fall[] {
  const out: Fall[] = [];
  // 長條先佔位，同一格的點再找空的軌
  for (const n of [...list].sort((a, b) => a.s - b.s || (b.end ?? 0) - (a.end ?? 0) || a.lane - b.lane)) {
    const near = [0, 1, 2, 3].sort((a, b) => Math.abs(a - n.lane) - Math.abs(b - n.lane) || (hand(a) === hand(n.lane) ? -1 : 1)), lane = near.find(l => fits(out, { ...n, lane: l }, six, r)); if (lane !== undefined) out.push({ ...n, lane });
  }
  return out;
}

export function lanes(id: string, tune: Tune, proto: object, level: number): Lanes {
  const r = RANKS[level], c: Chart = chart(id, tune, proto, Math.min(5, level), 3), { six, steps: S, cells, len } = c, st = (sec: number) => Math.max(1, Math.ceil(sec / six - 0.06));
  const loud = (s: number) => cells[s]?.lead > 0 || cells[s]?.hit > 0, raw: Fall[] = [], pat = c.blocks.map(b => b.pat).join('');
  for (const n of c.notes) {
    const at = { s: n.s, lane: n.lane, pitch: n.pitch, ...(n.heavy && { heavy: true }) };
    if (!n.path) { raw.push(at); if (n.twin !== undefined) raw.push({ ...at, lane: n.twin }); continue; }
    // 長條留在起手那一軌；原本要轉彎的地方改成另一隻手點一下
    const path = n.path, end = path[path.length - 1].s, away = (k: number) => (hand(n.lane) ? k % 2 : 3 - k % 2); raw.push({ ...at, end });
    if (level) path.slice(1, -1).forEach((p, k) => raw.push({ s: p.s, lane: away(k), pitch: cells[p.s].lead }));
  }
  const rank = (s: number, from: number, n: number) => { const ps = [...new Set(cells.slice(from, from + n).map(x => x.lead).filter(Boolean))].sort((a, b) => a - b), i = ps.indexOf(cells[s].lead); return ps.length < 2 || i < 0 ? 1 + s % 2 : Math.round(i / (ps.length - 1) * 3); };
  // 核心戰在這兩小節演過場；這裡沒有過場，不能讓軌道空著
  for (let i = 0; i < pat.length; i++) if (pat[i] === 'V') {
    const g = Math.max(st(r.gap), level > 5 ? 2 : level > 2 ? 3 : 4); let last = -99;
    for (let s = i * S; s < (i + 1) * S; s++) if (loud(s) && s - last >= g && (cells[s].lead || s % 4 === 0)) { raw.push({ s, lane: rank(s, i * S, S), pitch: cells[s].lead }); last = s; }
  }
  const done = (notes: Fall[]): Lanes => ({ id, level, six, steps: S, lead: c.lead, body: c.blocks.flatMap(b => b.bars), notes: tidy(notes, six, r), cells, len });
  if (level < 4) return done(raw);

  // ── 加密（第四級起）：每小節先決定多密，再依旋律走向選配置，最後疊鍵 ──
  const more = level - 4, rnd = rng(tune.seed * 31 + level), was = new Set(raw.map(n => n.s)), book = BOOKS[tune.seed % BOOKS.length], pick = new Set<number>(), out: Fall[] = raw.filter(n => n.end !== undefined); let turn = tune.seed % 4, last: Form | '' = '';
  const held = (s: number) => out.some(h => h.end !== undefined && s >= h.s && s <= h.end);
  for (let i = 0; i < pat.length; i++) {
    const p = pat[i], a = i * S, rush = 'WRXFGS'.includes(p), calm = 'VDC'.includes(p);
    for (let s = a; s < a + S; s++) {
      if (!loud(s)) continue; const k = s - a, x = cells[s], clear = x.lead > 0 || x.hit >= 0.6;
      // 弱拍（奇數格）平常要聽得到旋律或鼓點；最高兩級的加壓小節才整排補滿
      if (was.has(s) || (calm ? k % 4 === 0 || (x.lead > 0 && more > 1) : k % 2 === 0 ? more > 0 || rush || clear : clear ? more > 1 || (rush && more > 0) : (rush && more > 1) || more > 2)) pick.add(s);
    }
  }
  pick.delete(len);
  for (let a = 0; a < len; a += S / 2) {
    // 半小節一種配置：旋律往上排上行階梯，往下排下行，來回排交互，同音排縱連，其餘照這首歌的本子輪
    const q = [...pick].filter(s => s >= a && s < a + S / 2 && !out.some(h => h.s === s)).sort((x, y) => x - y); if (!q.length) continue;
    const h = q.map(s => cells[s].lead).filter(Boolean), up = h.slice(1).filter((x, j) => x > h[j]).length, down = h.slice(1).filter((x, j) => x < h[j]).length, same = h.slice(1).filter((x, j) => x === h[j]).length, back = h.slice(2).filter((x, j) => x === h[j] && x !== h[j + 1]).length;
    let f: Form = back > 0 && back >= h.length - 3 ? 'trill' : up > down + 1 ? 'up' : down > up + 1 ? 'down' : same > 1 ? 'jack' : book[turn++ % book.length]; if (f === last) f = book[turn++ % book.length]; last = f;
    const seqs = FORMS[f], seq = seqs[Math.floor(rnd() * seqs.length)], from = f === 'turn' ? 0 : f === 'up' || f === 'down' ? (q.length < 4 ? Math.floor(rnd() * (5 - q.length)) : 0) : Math.floor(rnd() * seq.length / 2) * 2, flip = f === 'trill' && rnd() < 0.5;
    q.forEach((s, j) => {
      const x = cells[s], n: Fall = { s, lane: 0, pitch: x.lead, ...(x.hit === 1 && { heavy: true }) }, k = s % S, w = seq[(from + j) % seq.length], want = flip ? 3 - w : w, near = out.filter(o => o.s < s && o.s > s - 8), load = (l: number) => near.filter(o => o.lane === l).length;
      const slow = held(s) ? { ...r, hand: Math.max(r.hand, more > 2 ? 0.11 : 0.14) } : r, free = (l: number, end?: number) => fits(out, { ...n, lane: l, ...(end && { end }) }, six, slow);
      const lane = [0, 1, 2, 3].filter(l => free(l)).sort((u, v) => (u === want ? -9 : load(u)) - (v === want ? -9 : load(v)) || Math.abs(u - want) - Math.abs(v - want))[0]; if (lane === undefined) return;
      // 拖長的旋律音改成長條，另一隻手繼續打
      const long = Math.min(x.dur - 1, 8), end = s + long; if (x.lead && long * six > 0.42 && long > 3 && !held(s) && end < len - 2 && k % 4 === 0 && rnd() < 0.6 && free(lane, end)) { out.push({ ...n, lane, end }); return; }
      out.push({ ...n, lane }); if (held(s)) return;
      // 疊鍵：正拍的鼓點與銅鈸壓兩軌；最高兩級反拍也會壓，最後一級的銅鈸壓三軌
      const big = x.hit >= 0.6 && (k % 8 === 0 || (more > 0 && k % 4 === 0) || (more > 1 && k % 2 === 0 && x.lead > 0)), many = big ? (more > 2 && (x.hit === 1 || (x.lead > 0 && k === 0)) ? 2 : 1) : 0;
      for (const l of [3 - lane, (lane + 2) % 4, lane ^ 1].sort((u, v) => load(u) - load(v)).filter(l => free(l)).slice(0, many)) out.push({ ...n, lane: l });
    });
  }
  return done([...out, ...raw.filter(n => n.s === len)]);
}
/** 一首歌要判定幾次：長條頭尾各一次 */
export const count = (n: Fall[]) => n.reduce((v, x) => v + (x.end === undefined ? 1 : 2), 0);
