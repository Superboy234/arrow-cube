// Boss 改路：在現在這一層放一塊彎道，或讓一條稜線變成可以翻過去，附近的箭就改走新的路。
//
// 反向建構保證的可解性在改路後不成立，所以每個候選都先把剩下的箭實際放完一遍，放得完才採用。
// 之後只要不再改路，箭只會越來越少，玩家怎麼放都不會玩死。

import type { Level } from './gen.ts';
import { makeTopo, ray, step, type Topo } from './topo.ts';
import type { Rng } from './rng.ts';

export type Bent = { kind: 'bend'; cell: number; tile: 0 | 1 } | { kind: 'fold'; /** 稜線兩側的面 */ a: number; b: number };
const layOf = (t: Topo, c: number) => t.lay?.[c] ?? 0;
const openings = (l: Level, i: number) => [...(l.need?.[i] ?? [])];

/** 剩下的箭放不放得完；順便回傳現在走得掉的 */
export function clears(l: Level, gone: ReadonlySet<number>): { ok: boolean; free: Set<number> } {
  const { topo: t, arrows, rays } = l, left = new Set(arrows.keys()), occ = new Int32Array(t.count).fill(-1), wallLeft = new Map<number, number>(), key = (c: number) => layOf(t, c) * 6 + t.nor[c];
  for (const i of gone) left.delete(i);
  const on = arrows.map(a => [...new Set(a.cells.map(key))]);
  for (const i of left) { for (const c of arrows[i].cells) occ[c] = i; for (const f of on[i]) wallLeft.set(f, (wallLeft.get(f) ?? 0) + 1); }
  const can = (i: number) => {
    const own = l.own?.[i] ?? rays[i].length;
    for (let k = 0; k < own; k++) { const o = occ[rays[i][k]]; if (o >= 0 && o !== i) return false; }
    return !(l.wall?.[i] ?? []).some(f => wallLeft.get(f)) && !openings(l, i).some(k => left.has(k));
  };
  const free = new Set([...left].filter(can));
  for (let moved = true; moved && left.size;) { moved = false; for (const i of left) if (can(i)) { left.delete(i); for (const c of arrows[i].cells) occ[c] = -1; for (const f of on[i]) wallLeft.set(f, wallLeft.get(f)! - 1); moved = true; } }
  return { ok: !left.size, free };
}

/** 挑位置要試十幾個，座標表與方塊的接法都一樣，算一次就好 */
const spots = new WeakMap<object, Map<string, number>>(), boxes = new Map<number, Topo>();
const where = (t: Topo) => { let m = spots.get(t.pos); if (!m) spots.set(t.pos, m = new Map(t.pos.map((p, c) => [`${t.lay![c]}:${t.nor[c]}:${p}`, c]))); return m; };
const boxOf = (n: number) => { let b = boxes.get(n); if (!b) boxes.set(n, b = makeTopo({ kind: 'box', a: n, b: n, c: n })); return b; };
/** 套用一個改法，回傳新的盤面；有箭會繞回自己走過的路就回 null。原本的盤面不動 */
export function apply(l: Level, layer: number, x: Bent): Level | null {
  const t = l.topo, sizes = l.spec.nest!, n = sizes[layer], topo: Topo = { ...t, next: t.next.slice(), bend: t.bend.slice(), solid: t.solid.slice() }, here = (c: number) => layOf(t, c) === layer;
  if (x.kind === 'bend') { topo.bend[x.cell] = x.tile; topo.solid[x.cell] = false; }
  // 翻稜：只開這一條，其餘跨面的連接都關掉
  const first = t.lay!.indexOf(layer), box = x.kind === 'fold' ? boxOf(n) : null, folds = [...(l.folds ?? []), ...(x.kind === 'fold' ? [`${x.a}:${x.b}`, `${x.b}:${x.a}`] : [])];
  for (let c = 0; c < t.count; c++) if (here(c)) for (let d = 0; d < 6; d++) {
    const k = c * 6 + d, e = box ? box.next[(c - first) * 6 + d] : topo.next[k]; if (e < 0) continue; const to = box ? (e >> 3) + first : e >> 3;
    if (t.nor[to] !== t.nor[c]) topo.next[k] = folds.includes(`${t.nor[c]}:${t.nor[to]}`) ? to * 8 + (e & 7) : -1;
  }
  const at = where(t), rays = l.rays.slice(), own = l.own!.slice(), wall = l.wall!.slice();
  for (let i = 0; i < l.arrows.length; i++) {
    if (l.layer![i] !== layer) continue; const a = l.arrows[i], r = ray(topo, a.cells[a.cells.length - 1], a.dir, 1); if (!r) return null;
    let c = a.cells[a.cells.length - 1], d = a.dir; for (let k = 0; k < r.length; k++) { const e = step(topo, c, d); c = e >> 3; d = e & 7; }
    own[i] = r.length; const w: number[] = [];
    for (let m = layer - 1; m >= 0; m--) { const q = [...t.pos[c]], f = t.nor[c]; q[d >> 1] = (d & 1 ? -1 : 1) * sizes[m] / 2; q[f >> 1] = (f & 1 ? -1 : 1) * (n / 2 + 0.5); w.push(m * 6 + d); r.push(at.get(`${m}:${d}:${q}`)!); }
    rays[i] = r; wall[i] = w;
  }
  return { ...l, topo, rays, own, wall, folds };
}

/** 挑一個改法：一定解得完、還有箭能走，改到路線的箭越多、把能走的箭擋下來越多越好 */
export function twist(l: Level, gone: ReadonlySet<number>, layer: number, kind: Bent['kind'], faces: number[], r: Rng, tries = 14): { level: Level; at: Bent; moved: number[] } | null {
  const t = l.topo, occ = new Set<number>(); l.arrows.forEach((a, i) => { if (!gone.has(i)) a.cells.forEach(c => occ.add(c)); });
  const alive = l.arrows.map((_, i) => i).filter(i => !gone.has(i) && l.layer![i] === layer), list: Bent[] = [];
  if (kind === 'bend') { const on = new Set(alive.flatMap(i => l.rays[i].slice(0, l.own![i]))); for (const c of on) if (!occ.has(c) && t.bend[c] < 0 && faces.includes(t.nor[c])) list.push({ kind, cell: c, tile: 0 }, { kind, cell: c, tile: 1 }); }
  else for (const a of faces) for (const b of faces) if (a < b && a >> 1 !== b >> 1 && !l.folds?.includes(`${a}:${b}`)) list.push({ kind, a, b });
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  const was = clears(l, gone).free; let best: { level: Level; at: Bent; moved: number[] } | null = null, top = 0;
  for (const at of list.slice(0, tries)) {
    const level = apply(l, layer, at); if (!level) continue; const moved = alive.filter(i => level.own![i] !== l.own![i] || level.rays[i].some((c, k) => c !== l.rays[i][k])); if (!moved.length) continue;
    const { ok, free } = clears(level, gone); if (!ok || !free.size) continue;
    const v = moved.length + 2 * moved.filter(i => was.has(i) && !free.has(i)).length; if (v > top) { top = v; best = { level, at, moved }; }
  }
  return best;
}
