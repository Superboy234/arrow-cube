// 反向建構生成器。
//
// 移除任何一支箭只會讓其他箭更自由（單調性），所以只要存在一個解，
// 玩家不管用什麼順序都不可能把盤面玩死。生成時從「最後離開的箭」開始往回放，
// 每支新箭放下的當下前方都必須淨空，可解性由此保證；最後再用求解器驗證一次。

import { backRay, makeTopo, ray, tailDir, type Shape, type Topo } from './topo.ts';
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
  /** 煉獄：做這麼多盤，挑「能走的最少」的那一盤 */ tries?: number;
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
  /** 箭身不跨稜的面數；沒給就依難度封一到兩面 */
  seal?: number;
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
  /** Boss 開過的翻稜，「面:面」兩個方向各一筆 */
  folds?: string[];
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

function grow(t: Topo, occ: Int32Array, head: number, dir: number, path: Set<number>, target: number, bend: number, r: Rng, shut: (a: number, b: number) => boolean): number[] | null {
  const body = [head];
  const used = new Set(body);
  let c = head, d = dir ^ 1;
  const free = (x: number) => t.solid[x] && occ[x] < 0 && !used.has(x) && !path.has(x);
  while (body.length < target) {
    let best = -1, bs = -1e9;
    for (let k = 0; k < 6; k++) {
      if (body.length === 1 && k !== d) continue; // 箭頭後面第一節必須是直的
      const e = t.next[c * 6 + k];
      if (e < 0 || !free(e >> 3) || shut(c, e >> 3)) continue;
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

/** 開場看得到的三面，要跟 scene 的預設視角一致 */
const FRONT = [0, 2, 4];
/** 放到第 p 成時，平均要檢查幾支才找得到能走的：開場好上手，中段最難，收尾一路暢通 */
const effort = (h: number, p: number) => {
  const a = 1.7 + 4.3 * h, b = 1.4 + 8.6 * h;
  return p < 0.45 ? a + (b - a) * Math.sin(p / 0.9 * Math.PI) : 1.1 + (b - 1.1) * Math.cos((p - 0.45) / 1.1 * Math.PI);
};
const FLIPS = 180;
/** 用得到這一關機關的路線：從開口翻過去，或經過轉彎磚 */
const over = (t: Topo, head: number, ray: number[]) => ray.some(c => t.bend[c] >= 0 || (!!t.gate && t.nor[c] !== t.nor[head]));

/** 頭尾對調：箭身一格都不動，只換哪一頭是箭鏃，用幾局模擬把找箭的難度曲線拉向目標。回傳品質分 */
function turn(spec: Spec, t: Topo, arrows: Arrow[], rays: number[][], occ: Int32Array, r: Rng): number {
  const N = arrows.length, box = t.shape.kind === 'box', h = spec.hard, last = N > 1 ? N - 1 : 1;
  const opt = arrows.map((a, i) => { const b = backRay(t, a.cells, spec.wrap); return [{ dir: a.dir, ray: rays[i], head: a.cells[a.cells.length - 1] }, b && { dir: tailDir(t, a.cells), ray: b, head: a.cells[0] }] as const; });
  const wait = opt.map((o, i) => o.map(x => (x ? new Set(x.ray.map(c => occ[c]).filter(k => k >= 0 && k !== i)) : null)));
  /** 第 j 支離開後，誰（i*2+方向）少一個擋路的 */
  const frees: number[][] = arrows.map(() => []); wait.forEach((o, i) => o.forEach((s, k) => s?.forEach(j => frees[j].push(i * 2 + k))));
  const face = opt.map(o => o.map(x => (x ? (box ? t.nor[x.head] : 0) : 0))), size = opt.map((_, i) => wait[i].map(s => s?.size ?? 0));
  /** 並排同向的箭鏃：[i*2+方向, j*2+方向] */
  const pairs: [number, number][] = []; { const at = new Map<number, number[]>(); opt.forEach((o, i) => o.forEach((x, k) => { if (x) at.set(x.head, [...at.get(x.head) ?? [], i * 2 + k]); })); opt.forEach((o, i) => o.forEach((x, k) => { if (x) for (let d = 0; d < 6; d++) { const e = t.next[x.head * 6 + d]; if (e >= 0 && d >> 1 !== x.dir >> 1) for (const q of at.get(e >> 3) ?? []) if (q >> 1 > i && opt[q >> 1][q & 1]!.dir === x.dir) pairs.push([i * 2 + k, q]); } })); }
  const goal = arrows.map((_, i) => Math.log(effort(h, i / last))), side = new Uint8Array(N), can = [...arrows.keys()].filter(i => opt[i][1]);
  const hops = opt.map(o => o.map(x => +(!!x && over(t, x.head, x.ray)))), need = (t.gate?.size || t.bend.reduce((n, b) => n + +(b >= 0), 0) * 1.6) * 0.9;
  const cnt = new Int32Array(N), list = Array.from({ length: 6 }, () => new Int32Array(N)), fn = new Int32Array(6), ln = new Int32Array(6);
  const judge = (): number => {
    let err = 0, x = 0x9e3779b9, seen = 0, rim = 0;
    const rand = () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return x >>> 0; };
    for (let i = 0; i < N; i++) if (!size[i][side[i]]) { if (!box || FRONT.includes(face[i][side[i]])) seen++; if (!opt[i][side[i]]!.ray.length) rim++; }
    for (let s = 0; s < 4; s++) {
      fn.fill(0); ln.fill(0);
      for (let i = 0; i < N; i++) { const f = face[i][side[i]]; ln[f]++; if (!(cnt[i] = size[i][side[i]])) list[f][fn[f]++] = i; }
      let a = 0, b = 2, c = 4, near = -1, k = 0;
      for (; k < N; k++) {
        // 一次看得到三面；都沒得放就轉到最近、有得放的角落
        let f = box ? fn[a] + fn[b] + fn[c] : fn[0], cost = ((box ? ln[a] + ln[b] + ln[c] : ln[0]) + 1) / (f + 1);
        if (!f) {
          if (!box) return -1e9;
          cost = ln[a] + ln[b] + ln[c]; const q = [a ^ 1, b ^ 1, c ^ 1].filter(y => fn[y]);
          if (!q.length) return -1e9;
          const y = q[rand() % q.length]; if (y >> 1 === 0) a = y; else if (y >> 1 === 1) b = y; else c = y;
          cost += (ln[y] + 1) / (fn[y] + 1); f = fn[y];
        }
        const d = Math.log(cost) - goal[k]; err += d > 0 ? d * d * 1.6 : d * d;
        // 習慣就近：放完一支先在同一面找
        let y = near; if (y < 0 || !fn[y] || (box && y !== a && y !== b && y !== c) || rand() % 10 > 6) { let q = rand() % f; y = box ? a : 0; if (box && q >= fn[a]) { q -= fn[a]; y = b; if (q >= fn[b]) y = c; } }
        const j = rand() % fn[y], i = list[y][j]; list[y][j] = list[y][--fn[y]]; ln[y]--; near = y;
        for (const e of frees[i]) if (side[e >> 1] === (e & 1) && !--cnt[e >> 1]) { const g = face[e >> 1][e & 1]; list[g][fn[g]++] = e >> 1; }
      }
    }
    let hop = 0; if (need) for (let i = 0; i < N; i++) hop += hops[i][side[i]]; // 口與轉彎磚都不多，每一個至少要有一兩支會用到
    let same = 0; for (const [p, q] of pairs) if (side[p >> 1] === (p & 1) && side[q >> 1] === (q & 1)) same++;
    return -err / (4 * N) * 10 - Math.max(0, 2 - seen) * 1.2 - Math.max(0, rim / N - (0.2 - 0.12 * h)) * 12 - same / N * 6 - Math.max(0, need - hop) * 1.5;
  };
  let cur = judge(), top = cur, best = side.slice();
  for (let k = 0; k < FLIPS && can.length; k++) {
    const i = can[(r() * can.length) | 0]; side[i] ^= 1; const s = judge();
    if (s >= cur || r() < Math.exp((s - cur) / (0.12 * (1 - k / FLIPS) + 1e-6))) { cur = s; if (s > top) { top = s; best = side.slice(); } } else side[i] ^= 1;
  }
  arrows.forEach((a, i) => { if (best[i]) { a.cells.reverse(); a.dir = opt[i][1]!.dir; rays[i] = opt[i][1]!.ray; } });
  return top;
}

/** 與擋路者同色的機率 */
const CHAIN = 0.8;
function build(spec: Spec, t: Topo, seed: number): Level & { score: number } {
  const r = rng(seed);
  const occ = new Int32Array(t.count).fill(-1);
  const arrows: Arrow[] = [], rays: number[][] = [];
  const [lo, hi] = spec.len;
  const maxRay = Math.max(...(t.shape.kind === 'flat' ? [t.shape.w, t.shape.h] : [t.shape.a, t.shape.b, t.shape.c])) * (1 + spec.wrap);

  // 一兩面的箭身不跨稜：那幾面自成一局，玩到兩三成就能先清空一面
  const seal = new Set<number>();
  if (t.shape.kind === 'box' && !spec.walled && t.shape.a > 2) {
    const q = rng(seed ^ 0x5ea1), n = spec.seal ?? (spec.hard < 0.5 || q() < 0.5 ? 2 : 1), a = (q() * 3) | 0;
    seal.add([0, 2, 4][a]); if (n > 1) seal.add([1, 3, 5][(q() * 3) | 0]); if (n > 2) seal.add([0, 2, 4][(a + 1) % 3]);
  }
  const shut = (a: number, b: number) => t.nor[a] !== t.nor[b] && (seal.has(t.nor[a]) || seal.has(t.nor[b]));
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
      const b = grow(t, occ, s >> 3, s & 7, new Set(p), target, spec.bend, r, shut);
      if (!b) continue;
      const hit = new Set<number>();
      for (const c of b) for (const a of onRay[c]) if (clear[a]) hit.add(a);
      const sc = (p.length / maxRay) * 2.4 + hit.size * spec.hard * 1.3 + Math.min(b.length / target, 1) * 1.4 + r() * 0.7 + (over(t, s >> 3, p) ? 2.5 : 0);
      if (sc > bs) { bs = sc; best = { b, d: s & 7, p }; }
    }
    if (!best) break;
    put(best.b, best.d, best.p);
  }

  // 只問「解不解得完、開局能走幾支」的求解器（解不完回 0）：數每支箭前面還壓著幾格，歸零就放走。結果跟 solve 一樣，不配置記憶體
  const thru: number[][] = onRay.map(a => [...a]), wait = new Int32Array(t.count), stack = new Int32Array(t.count);
  const peel = () => {
    let top = 0, gone = 0;
    const ready = (i: number) => { const b = arrows[i].link; if (b < 0) stack[top++] = i; else if (!wait[b]) { stack[top++] = i; stack[top++] = b; } };
    for (let i = 0; i < arrows.length; i++) { let w = 0; for (const c of rays[i]) if (occ[c] >= 0) w++; wait[i] = w; }
    for (let i = 0; i < arrows.length; i++) if (!wait[i] && arrows[i].link < i) ready(i);
    const first = top;
    while (top) { const i = stack[--top]; gone++; for (const c of arrows[i].cells) for (const a of thru[c]) if (!--wait[a]) ready(a); }
    return gone === arrows.length ? first : 0;
  };

  /** 補洞不准把開局塞到只剩一兩支能走；本來就少的，不准再少 */
  let open = peel();
  const fits = () => { const n = peel(); if (n < Math.max(1, Math.min(3, open))) return false; open = n; return true; };
  // 補洞：把剩下的空格接到鄰近箭的尾巴，或塞進兩格短箭；每一步都重新驗證可解
  const free = shuffle([...t.solid.keys()].filter(c => t.solid[c] && occ[c] < 0), r);
  for (let pass = 0; pass < 3; pass++) for (const c of free) {
    if (occ[c] >= 0) continue;
    let done = false;
    for (let d = 0; d < 6 && !done; d++) {
      const e = t.next[c * 6 + d];
      if (e < 0) continue;
      const n = e >> 3, a = occ[n];
      if (a < 0 || arrows[a].cells[0] !== n || arrows[a].cells.length > hi + 3 || rays[a].includes(c) || shut(c, n)) continue;
      occ[c] = a; arrows[a].cells.unshift(c);
      if (fits()) done = true;
      else { occ[c] = -1; arrows[a].cells.shift(); }
    }
    for (let d = 0; d < 6 && !done; d++) {
      const p = slotRay.get(c * 8 + d), e = t.next[c * 6 + (d ^ 1)];
      if (!p || e < 0 || !t.solid[e >> 3] || occ[e >> 3] >= 0 || p.includes(e >> 3) || shut(c, e >> 3)) continue;
      const id = arrows.length;
      arrows.push({ cells: [e >> 3, c], dir: d, color: 0, key: -1, link: -1 }); rays.push(p);
      occ[c] = occ[e >> 3] = id; for (const q of p) thru[q].push(id);
      if (fits()) done = true;
      else { arrows.pop(); rays.pop(); occ[c] = occ[e >> 3] = -1; for (const q of p) thru[q].pop(); }
    }
  }

  const score = turn(spec, t, arrows, rays, occ, rng(seed ^ 0x77));
  for (const a of thru) a.length = 0;
  rays.forEach((p, i) => p.forEach(c => thru[c].push(i)));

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
    if (peel()) k++; else arrows[a].link = arrows[b].link = -1;
  }

  // 上鎖：挑一支很早就能走的當鎖、晚一點才走的當鑰匙，鎖才真的擋得到人；每次都重解一遍，確定解得完、開局也有路。鑰匙與鎖盡量在不同面，逼你轉方塊
  if (spec.locks > 0) {
    const base = solve(arrows, rays, occ).order, side = (i: number) => t.nor[arrows[i].cells[0]], used = new Set<number>();
    let left = spec.locks;
    for (const at of shuffle([...base.keys()].filter(i => i < base.length * 0.4), r)) {
      if (!left) break;
      const id = base[at], ok = (k: number) => !used.has(k) && arrows[k].link < 0 && arrows[k].key < 0;
      if (!ok(id)) continue;
      const fits = (k: number) => { arrows[id].key = k; const s = solve(arrows, rays, occ); arrows[id].key = -1; return s.ok && s.open > 1; };
      const late = shuffle(base.slice(at + 1, Math.ceil(base.length * 0.75)).filter(ok), r), far = (k: number) => t.shape.kind === 'flat' || side(k) !== side(id);
      const k = late.find(k => far(k) && fits(k)) ?? late.find(fits); if (k === undefined) continue;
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
    for (let k = 0; k < hues; k++) { const s = Math.min(n[k], 3) * (spec.chain ? 0.9 : 9) + (total[k] / (done.size + 4)) * hues * 1.3 + r() * 1.2 - (k === heir ? 4 : 0); if (s < bs) { bs = s; best = k; } }
    arrows[i].color = best; total[best]++; done.add(i);
  }

  // 修補：還有同色貼在一起的就換色。只動顏色，箭身與編號不變
  if (!spec.chain) for (let k = 0; k < 6; k++) for (const i of order) {
    const n = [0, 0, 0, 0, 0], me = arrows[i].color, near = new Set<number>();
    for (const c of arrows[i].cells) for (let d = 0; d < 6; d++) { const e = t.next[c * 6 + d], a = e < 0 ? -1 : occ[e >> 3]; if (a >= 0 && a !== i) near.add(a); }
    for (const a of near) n[arrows[a].color]++;
    if (!n[me]) continue;
    total[me]--; let best = me, bs = 1e9;
    for (let c = 0; c < hues; c++) { const v = n[c] * 9 + (total[c] / arrows.length) * hues * 1.3 + r() * 1.2; if (v < bs) { bs = v; best = c; } }
    arrows[i].color = best; total[best]++;
  }
  for (const a of arrows) if (a.link >= 0) arrows[a.link].color = a.color;

  const st = solve(arrows, rays, occ);
  let filled = 0;
  for (const o of occ) if (o >= 0) filled++;
  return { spec, topo: t, arrows, rays, stats: { ...st, fill: filled / t.solidCount }, score: score + filled / t.solidCount * 10 };
}

/** 翻稜關只開兩到五個口：每條稜都能翻的話，得一直轉著看、一支一支記。前兩個開在一開局就看得到的稜上，口與口隔開，也不開在轉角 */
function gates(t: Topo, hard: number, seed: number): Set<number> {
  const r = rng(seed ^ 0x6a7e), n = t.shape.kind === 'box' ? t.shape.a : 0, want = 2 + Math.round(3 * hard), out = new Set<number>(), at: number[][] = [], all: { k: number; e: number; m: number[]; front: boolean }[] = [];
  for (let c = 0; c < t.count; c++) for (let d = 0; d < 6; d++) {
    const e = t.next[c * 6 + d]; if (e < 0 || t.nor[e >> 3] === t.nor[c] || e >> 3 < c) continue;
    const m = t.pos[c].map((x, i) => (x + t.pos[e >> 3][i]) / 2), side = m.filter(x => Math.abs(x) < n / 2 - 1).length;
    if (side || n < 4) all.push({ k: c * 6 + d, e: (e >> 3) * 6 + (t.nor[c]), m, front: FRONT.includes(t.nor[c]) && FRONT.includes(t.nor[e >> 3]) });
  }
  const pool = shuffle(all, r);
  for (const far of [n * 0.6, 2, 0]) for (const g of [...pool.filter(g => g.front), ...pool.filter(g => !g.front)]) {
    if (at.length >= want) return out;
    if ((g.front && at.length >= 2 && far) || at.some(m => Math.hypot(...m.map((x, i) => x - g.m[i])) < Math.max(far, 0.1))) continue;
    out.add(g.k).add(g.e); at.push(g.m);
  }
  return out;
}

/** 要看幾支才找得到一支能走的：照固定的亂數解兩遍，剩的支數除以能走的支數，取平均 */
export function search(l: Level): number {
  const A = l.arrows, r = rng(7); let sum = 0, n = 0;
  for (let s = 0; s < 2; s++) {
    const occ = new Int32Array(l.topo.count).fill(-1), left = new Set(A.keys()); A.forEach((a, i) => a.cells.forEach(c => (occ[c] = i)));
    while (left.size > 5) {
      const free = [...left].filter(i => l.rays[i].every(c => occ[c] < 0 || occ[c] === i)); if (!free.length) return 0;
      sum += left.size / free.length; n++; const i = free[(r() * free.length) | 0]; left.delete(i); for (const c of A[i].cells) occ[c] = -1;
    }
  }
  return n ? sum / n : 0;
}
export function generate(spec: Spec): Level {
  if (spec.nest) return nest(spec, spec.nest.map((n, l) => generate({ ...spec, nest: undefined, shape: { kind: 'box', a: n, b: n, c: n }, walled: l > 0, seal: 3, len: [2, Math.min(spec.len[1], n + 2)], seed: spec.seed + l * 101 })));
  const mask = spec.shape.kind === 'flat' && spec.shape.mask ? MASKS[spec.shape.mask] : undefined;
  const topo = makeTopo(spec.shape, mask, spec.walled);
  if (spec.wrap && !spec.nest) topo.gate = gates(topo, spec.hard, spec.seed);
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
  let best: ReturnType<typeof build> | null = null;
  // 三盤挑一盤；煉獄多做幾盤，改用真的解一遍的難度來挑；都太空就再多試幾盤
  for (let k = 0; k < (spec.tries ?? 3) || (k < 14 && !(best && best.stats.fill > 0.82)); k++) {
    const l = build(spec, topo, (spec.seed + k * 7919) >>> 0);
    if (l.stats.ok && (spec.tries && (l.score = search(l)), !best || l.score > best.score)) best = l;
  }
  if (!best) throw new Error('unsolvable level');
  return best;
}
