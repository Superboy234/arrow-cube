// 反向建構生成器。
//
// 移除任何一支箭只會讓其他箭更自由（單調性），所以只要存在一個解，
// 玩家不管用什麼順序都不可能把盤面玩死。生成時從「最後離開的箭」開始往回放，
// 每支新箭放下的當下前方都必須淨空，可解性由此保證；最後再用求解器驗證一次。

import { makeTopo, ray, type Shape, type Topo } from './topo.ts';
import { MASKS } from './masks.ts';
import { nest } from './nest.ts';
import { rng, shuffle, type Rng } from './rng.ts';

export interface Arrow {
  /** 尾 → 頭 */
  cells: number[];
  dir: number;
  color: number;
  /** 上鎖的箭：帶著鑰匙的那支的索引，-1 為沒上鎖 */
  key: number;
  /** 連動夥伴的索引，-1 為無；兩支要同時暢通，一起離開 */
  link: number;
}

export interface Spec {
  shape: Shape;
  wrap: 0 | 1;
  /** 箭身長度範圍 */
  len: [number, number];
  /** 轉彎傾向 0..1 */
  bend: number;
  /** 0 鬆散 .. 1 層層相扣 */
  hard: number;
  /** 鎖、連動組數與彎道數 */
  locks: number;
  links: number;
  turns: number;
  /** 顏色有意義的模式：相依的箭盡量同色，連發才接得起來 */
  chain?: boolean;
  /** 巢狀方塊由外到內的邊長，相鄰兩層差 2 */
  nest?: number[];
  walled?: boolean;
  seed: number;
}

export interface Level {
  spec: Spec;
  topo: Topo;
  arrows: Arrow[];
  rays: number[][];
  /** 巢狀方塊才有：路線中屬於自己那層的格數、所在層、露出來之前必須先離開的箭 */
  own?: number[]; layer?: number[]; need?: number[][];
  /** 起飛後依序要穿過的外牆，以 層*6+面 編號；牆上還有箭就還沒打破 */
  wall?: number[][];
  stats: Solve & { fill: number };
}

export interface Solve { ok: boolean; order: number[]; rounds: number; open: number; avgOpen: number }

export function solve(arrows: Arrow[], rays: number[][], occ: Int32Array, need?: number[][]): Solve { // need：每支箭要等哪些箭先離開
  const o = occ.slice();
  const left = new Set(arrows.keys());
  const order: number[] = [];
  let rounds = 0, open = 0, sum = 0;
  while (left.size) {
    const free: number[] = [];
    for (const i of left) {
      if (left.has(arrows[i].key) || need?.[i].some(k => left.has(k))) continue;
      if (rays[i].every(c => o[c] < 0 || o[c] === i)) free.push(i);
    }
    // 連動的兩支要都能走才算數
    const ok = new Set(free);
    free.splice(0, free.length, ...free.filter(i => arrows[i].link < 0 || ok.has(arrows[i].link)));
    if (!free.length) return { ok: false, order, rounds, open, avgOpen: 0 };
    if (!rounds) open = free.length;
    sum += free.length / left.size;
    rounds++;
    for (const i of free) {
      left.delete(i);
      order.push(i);
      for (const c of arrows[i].cells) o[c] = -1;
    }
  }
  return { ok: true, order, rounds, open, avgOpen: rounds ? sum / rounds : 1 };
}

function grow(t: Topo, occ: Int32Array, head: number, dir: number, path: Set<number>, target: number, bend: number, r: Rng): number[] | null {
  const body = [head];
  const used = new Set(body);
  let c = head, d = dir ^ 1;
  const free = (x: number) => t.solid[x] && occ[x] < 0 && !used.has(x) && !path.has(x);
  while (body.length < target) {
    let best = -1, bs = -1e9;
    for (let k = 0; k < 6; k++) {
      if (body.length === 1 && k !== d) continue; // 箭頭後面第一節必須是直的
      const e = t.next[c * 6 + k];
      if (e < 0 || !free(e >> 3)) continue;
      let deg = 0;
      for (let m = 0; m < 6; m++) { const f = t.next[(e >> 3) * 6 + m]; if (f >= 0 && free(f >> 3)) deg++; }
      // 優先鑽進死角，減少填不滿的孤格
      const s = (k === d ? 1 - bend : bend) * 2.2 - deg * 0.55 + r() * 1.6;
      if (s > bs) { bs = s; best = e; }
    }
    if (best < 0) break;
    c = best >> 3; d = best & 7;
    used.add(c); body.push(c);
  }
  return body.length >= 2 ? body.reverse() : null;
}

/** 與擋路者同色的機率 */
const CHAIN = 0.8;
function build(spec: Spec, t: Topo, seed: number): Level {
  const r = rng(seed);
  const occ = new Int32Array(t.count).fill(-1);
  const arrows: Arrow[] = [], rays: number[][] = [];
  const [lo, hi] = spec.len;
  const maxRay = Math.max(...(t.shape.kind === 'flat' ? [t.shape.w, t.shape.h] : [t.shape.a, t.shape.b, t.shape.c])) * (1 + spec.wrap);

  const slots: number[] = [];
  for (let c = 0; c < t.count; c++) if (t.solid[c]) for (let d = 0; d < 6; d++) if (d >> 1 !== t.nor[c] >> 1) slots.push(c * 8 + d);
  const slotRay = new Map<number, number[]>();
  for (const s of slots) { const p = ray(t, s >> 3, s & 7, spec.wrap); if (p) slotRay.set(s, p); }
  let live = slots.filter(s => slotRay.has(s));
  /** 目前前方淨空的箭 → 新箭身壓住它們就能增加依賴 */
  const onRay: number[][] = Array.from({ length: t.count }, () => []);
  const clear: boolean[] = [];

  const put = (cells: number[], dir: number, path: number[]) => {
    const id = arrows.length;
    for (const c of cells) {
      occ[c] = id;
      for (const a of onRay[c]) clear[a] = false;
    }
    arrows.push({ cells, dir, color: 0, key: -1, link: -1 });
    rays.push(path);
    clear.push(path.every(c => occ[c] < 0));
    for (const c of path) onRay[c].push(id);
  };

  for (;;) {
    live = live.filter(s => {
      const c = s >> 3;
      if (occ[c] >= 0) return false;
      const e = t.next[c * 6 + ((s & 7) ^ 1)];
      if (e < 0 || !t.solid[e >> 3] || occ[e >> 3] >= 0) return false;
      return slotRay.get(s)!.every(q => occ[q] < 0);
    });
    if (!live.length) break;
    let best: { b: number[]; d: number; p: number[] } | null = null, bs = -1e9;
    const tries = Math.min(live.length, 14);
    for (let k = 0; k < tries; k++) {
      const s = live[(r() * live.length) | 0], p = slotRay.get(s)!;
      const target = lo + ((r() ** 1.35 * (hi - lo + 1)) | 0);
      const b = grow(t, occ, s >> 3, s & 7, new Set(p), target, spec.bend, r);
      if (!b) continue;
      const hit = new Set<number>();
      for (const c of b) for (const a of onRay[c]) if (clear[a]) hit.add(a);
      const sc = (p.length / maxRay) * 2.4 + hit.size * spec.hard * 1.3 + Math.min(b.length / target, 1) * 1.4 + r() * 0.7;
      if (sc > bs) { bs = sc; best = { b, d: s & 7, p }; }
    }
    if (!best) break;
    put(best.b, best.d, best.p);
  }

  // 補洞：把剩下的空格接到鄰近箭的尾巴，或塞進兩格短箭；每一步都重新驗證可解
  const free = shuffle([...t.solid.keys()].filter(c => t.solid[c] && occ[c] < 0), r);
  for (let pass = 0; pass < 3; pass++) for (const c of free) {
    if (occ[c] >= 0) continue;
    let done = false;
    for (let d = 0; d < 6 && !done; d++) {
      const e = t.next[c * 6 + d];
      if (e < 0) continue;
      const n = e >> 3, a = occ[n];
      if (a < 0 || arrows[a].cells[0] !== n || arrows[a].cells.length > hi + 3 || rays[a].includes(c)) continue;
      occ[c] = a; arrows[a].cells.unshift(c);
      if (solve(arrows, rays, occ).ok) done = true;
      else { occ[c] = -1; arrows[a].cells.shift(); }
    }
    for (let d = 0; d < 6 && !done; d++) {
      const p = slotRay.get(c * 8 + d), e = t.next[c * 6 + (d ^ 1)];
      if (!p || e < 0 || !t.solid[e >> 3] || occ[e >> 3] >= 0 || p.includes(e >> 3)) continue;
      const id = arrows.length;
      arrows.push({ cells: [e >> 3, c], dir: d, color: 0, key: -1, link: -1 }); rays.push(p);
      occ[c] = occ[e >> 3] = id;
      if (solve(arrows, rays, occ).ok) done = true;
      else { arrows.pop(); rays.pop(); occ[c] = occ[e >> 3] = -1; }
    }
  }

  // 連動：兩支互不擋路，綁定後重新驗證
  const mid = (i: number) => t.pos[arrows[i].cells[arrows[i].cells.length >> 1]], sh = t.shape, reach = 0.62 * (sh.kind === 'flat' ? Math.max(sh.w, sh.h) : Math.max(sh.a, sh.b, sh.c));
  for (let k = 0, tries = 0; k < spec.links && tries < 400; tries++) {
    const a = (r() * arrows.length) | 0, b = (r() * arrows.length) | 0;
    if (a === b || arrows[a].link >= 0 || arrows[b].link >= 0) continue;
    // 盡量挑近的，鎖鏈才看得到兩頭
    if (tries < 300 && Math.hypot(...mid(a).map((v, n) => v - mid(b)[n])) > reach) continue;
    if (rays[a].some(c => occ[c] === b) || rays[b].some(c => occ[c] === a)) continue;
    // 路線共用格子會在空中對撞
    if (rays[a].some(c => rays[b].includes(c))) continue;
    arrows[a].link = b; arrows[b].link = a;
    if (solve(arrows, rays, occ).ok) k++; else arrows[a].link = arrows[b].link = -1;
  }

  // 上鎖：鑰匙在標準解中排得比較早，所以不會互相鎖死；鑰匙與鎖盡量在不同面，逼你轉方塊
  if (spec.locks > 0) {
    const base = solve(arrows, rays, occ).order, side = (i: number) => t.nor[arrows[i].cells[0]], used = new Set<number>();
    let left = spec.locks;
    for (const at of shuffle([...base.keys()].filter(i => i >= base.length * 0.35 && i < base.length * 0.85), r)) {
      if (!left) break;
      const id = base[at], ok = (k: number) => !used.has(k) && arrows[k].link < 0 && arrows[k].key < 0;
      if (!ok(id)) continue;
      const early = base.slice(Math.floor(at * 0.25), at).filter(k => ok(k) && !rays[id].some(c => occ[c] === k));
      const far = early.filter(k => t.shape.kind === 'flat' || side(k) !== side(id)), from = far.length ? far : early;
      if (!from.length) continue;
      const k = from[(r() * from.length) | 0];
      arrows[id].key = k; used.add(id).add(k); left--;
    }
  }

  // 顏色有意義時，小盤面用少一點顏色；相鄰的箭盡量不同色
  const hues = !spec.chain ? 5 : arrows.length < 12 ? 3 : arrows.length < 26 ? 4 : 5;
  // 沿著解題順序上色，並偏好跟「最後擋住它的那支」同色：放走一支就會露出下一支同色的，連發與齊發才接得起來。
  const order = solve(arrows, rays, occ).order, rank = new Map(order.map((id, k) => [id, k])), done = new Set<number>(), total = [0, 0, 0, 0, 0];
  for (const i of order) {
    const n = [0, 0, 0, 0, 0];
    for (const c of arrows[i].cells) for (let d = 0; d < 6; d++) {
      const e = t.next[c * 6 + d];
      if (e >= 0) { const a = occ[e >> 3]; if (a !== i && done.has(a)) n[arrows[a].color]++; }
    }
    let last = -1;
    for (const c of rays[i]) { const a = occ[c]; if (a >= 0 && a !== i && (last < 0 || rank.get(a)! > rank.get(last)!)) last = a; }
    const heir = spec.chain && last >= 0 && r() < CHAIN ? arrows[last].color : -1;
    let best = 0, bs = 1e9;
    for (let k = 0; k < hues; k++) { const s = Math.min(n[k], 3) * 0.9 + (total[k] / (done.size + 4)) * hues * 1.3 + r() * 1.2 - (k === heir ? 4 : 0); if (s < bs) { bs = s; best = k; } }
    arrows[i].color = best; total[best]++; done.add(i);
  }

  for (const a of arrows) if (a.link >= 0) arrows[a.link].color = a.color;

  const st = solve(arrows, rays, occ);
  let filled = 0;
  for (const o of occ) if (o >= 0) filled++;
  return { spec, topo: t, arrows, rays, stats: { ...st, fill: filled / t.solidCount } };
}

export function generate(spec: Spec): Level {
  if (spec.nest) return nest(spec, spec.nest.map((n, l) => generate({ ...spec, nest: undefined, shape: { kind: 'box', a: n, b: n, c: n }, walled: l > 0, len: [2, Math.min(spec.len[1], n + 2)], seed: spec.seed + l * 101 })));
  const mask = spec.shape.kind === 'flat' && spec.shape.mask ? MASKS[spec.shape.mask] : undefined;
  const topo = makeTopo(spec.shape, mask, spec.walled);
  if (spec.turns) {
    const r = rng(spec.seed ^ 0x51ed27);
    let left = spec.turns;
    for (const c of shuffle([...topo.solid.keys()].filter(i => topo.solid[i]), r)) {
      if (!left) break;
      // 彼此不相鄰，也不貼著盤面空洞
      if ([0, 1, 2, 3, 4, 5].some(d => { const e = topo.next[c * 6 + d]; return e < 0 ? d >> 1 !== topo.nor[c] >> 1 : topo.bend[e >> 3] >= 0 || !topo.solid[e >> 3]; })) continue;
      topo.bend[c] = r() < 0.5 ? 0 : 1; topo.solid[c] = false; topo.solidCount--; left--;
    }
  }
  const goal = 0.5 - spec.hard * 0.42;
  let best: Level | null = null, bs = -1e9;
  const n = topo.solidCount > 260 ? 4 : 7;
  for (let k = 0; k < n; k++) {
    const l = build(spec, topo, (spec.seed + k * 7919) >>> 0);
    if (!l.stats.ok) continue;
    const s = l.stats.fill * 5 - Math.abs(l.stats.avgOpen - goal) * 3 + Math.min(l.stats.rounds / 14, 1) * spec.hard * 2;
    if (s > bs) { bs = s; best = l; }
  }
  if (!best) throw new Error('unsolvable level');
  return best;
}
