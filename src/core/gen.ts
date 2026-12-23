// 反向建構生成器。
//
// 移除任何一支箭只會讓其他箭更自由（單調性），所以只要存在一個解，
// 玩家不管用什麼順序都不可能把盤面玩死。生成時從「最後離開的箭」開始往回放，
// 每支新箭放下的當下前方都必須淨空，可解性由此保證；最後再用求解器驗證一次。

import { makeTopo, ray, type Shape, type Topo } from './topo.ts';
import { MASKS } from './masks.ts';
import { rng, shuffle, type Rng } from './rng.ts';

export interface Arrow {
  /** 尾 → 頭 */
  cells: number[];
  dir: number;
  color: number;
  /** >0：要先離開這麼多支箭才解鎖 */
  lock: number;
  /** >0：離開的箭累計到這個數量之前必須放走它，否則燒掉一顆愛心 */
  fuse: number;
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
  /** 上鎖箭比例 */
  locks: number;
  fuses: number;
  /** 連動組數與彎道數 */
  links: number;
  turns: number;
  seed: number;
}

export interface Level {
  spec: Spec;
  topo: Topo;
  arrows: Arrow[];
  rays: number[][];
  stats: Solve & { fill: number };
}

export interface Solve { ok: boolean; order: number[]; rounds: number; open: number; avgOpen: number }

export function solve(arrows: Arrow[], rays: number[][], occ: Int32Array): Solve {
  const o = occ.slice();
  const left = new Set(arrows.keys());
  const order: number[] = [];
  let rounds = 0, open = 0, sum = 0;
  while (left.size) {
    const free: number[] = [];
    for (const i of left) {
      if (arrows[i].lock > order.length) continue;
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
    arrows.push({ cells, dir, color: 0, lock: 0, fuse: 0, link: -1 });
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
      arrows.push({ cells: [e >> 3, c], dir: d, color: 0, lock: 0, fuse: 0, link: -1 }); rays.push(p);
      occ[c] = occ[e >> 3] = id;
      if (solve(arrows, rays, occ).ok) done = true;
      else { arrows.pop(); rays.pop(); occ[c] = occ[e >> 3] = -1; }
    }
  }

  // 連動：兩支互不擋路，綁定後重新驗證
  for (let k = 0, tries = 0; k < spec.links && tries < 60; tries++) {
    const a = (r() * arrows.length) | 0, b = (r() * arrows.length) | 0;
    if (a === b || arrows[a].link >= 0 || arrows[b].link >= 0) continue;
    if (rays[a].some(c => occ[c] === b) || rays[b].some(c => occ[c] === a)) continue;
    // 路線共用格子會在空中對撞
    if (rays[a].some(c => rays[b].includes(c))) continue;
    arrows[a].link = b; arrows[b].link = a;
    if (solve(arrows, rays, occ).ok) k++; else arrows[a].link = arrows[b].link = -1;
  }

  // 上鎖：門檻永遠低於它在標準解中的順位，所以不會互相鎖死
  if (spec.locks > 0) {
    const base = solve(arrows, rays, occ).order;
    const want = Math.max(1, Math.round(arrows.length * spec.locks));
    const pick = shuffle(base.map((id, i) => ({ id, i })).filter(o => o.i >= 4 && o.i < base.length - 1 && arrows[o.id].link < 0), r).slice(0, want);
    for (const { id, i } of pick) arrows[id].lock = Math.min(99, Math.max(3, Math.floor(i * (0.55 + r() * 0.4))));
  }

  // 倒數：期限＝它在標準解中的順位再加緩衝，照標準解走一定來得及
  if (spec.fuses > 0) {
    const base = solve(arrows, rays, occ).order, want = Math.max(1, Math.round(arrows.length * spec.fuses));
    const pick = shuffle(base.map((id, i) => ({ id, i })).filter(o => o.i >= 3 && o.i < base.length * 0.7 && !arrows[o.id].lock && arrows[o.id].link < 0), r).slice(0, want);
    for (const { id, i } of pick) arrows[id].fuse = Math.min(99, i + 3 + Math.round(base.length * (0.06 + (1 - spec.hard) * 0.12)));
  }

  // 相鄰的箭盡量不同色
  for (let i = 0; i < arrows.length; i++) {
    const n = [0, 0, 0, 0, 0];
    for (const c of arrows[i].cells) for (let d = 0; d < 6; d++) {
      const e = t.next[c * 6 + d];
      if (e >= 0) { const a = occ[e >> 3]; if (a >= 0 && a < i) n[arrows[a].color]++; }
    }
    let best = 0, bs = 1e9;
    for (let k = 0; k < 5; k++) { const s = n[k] * 3 + r() * 2; if (s < bs) { bs = s; best = k; } }
    arrows[i].color = best;
  }

  for (const a of arrows) if (a.link >= 0) arrows[a.link].color = a.color;

  const st = solve(arrows, rays, occ);
  let filled = 0;
  for (const o of occ) if (o >= 0) filled++;
  return { spec, topo: t, arrows, rays, stats: { ...st, fill: filled / t.solidCount } };
}

export function generate(spec: Spec): Level {
  const mask = spec.shape.kind === 'flat' && spec.shape.mask ? MASKS[spec.shape.mask] : undefined;
  const topo = makeTopo(spec.shape, mask);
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
