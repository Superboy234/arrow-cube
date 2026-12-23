// Boss 戰的巢狀方塊：每一層各自生成，再疊成一個盤面。
//
// 兩條跨層規則都只會隨著箭離開而放寬，所以單調性還在，不會玩死：
// 1. 內層某一面的箭，要等外面那層的同一面清空才露出來（need）。
// 2. 內層的箭離開自己那面後會直直飛出去，側面的外牆還沒打破就會撞牆（wall，撞擊點接在 ray 後面）。

import { solve, type Arrow, type Level, type Spec } from './gen.ts';
import { step, type Topo } from './topo.ts';

export function nest(spec: Spec, parts: Level[]): Level {
  const sizes = spec.nest!, topo: Topo = { shape: parts[0].topo.shape, count: 0, pos: [], nor: [], solid: [], next: new Int32Array(0), solidCount: 0, bend: new Int8Array(0), lay: [] };
  const next: number[] = [], from: number[] = [];
  parts.forEach((p, l) => {
    from.push(topo.count);
    for (const e of p.topo.next) next.push(e < 0 ? e : e + topo.count * 8);
    topo.pos.push(...p.topo.pos); topo.nor.push(...p.topo.nor); topo.solid.push(...p.topo.solid);
    for (let i = 0; i < p.topo.count; i++) topo.lay!.push(l);
    topo.count += p.topo.count; topo.solidCount += p.topo.solidCount;
  });
  topo.next = Int32Array.from(next); topo.bend = new Int8Array(topo.count).fill(-1);
  const at = new Map(topo.pos.map((p, c) => [`${topo.lay![c]}:${topo.nor[c]}:${p}`, c]));

  const arrows: Arrow[] = [], rays: number[][] = [], own: number[] = [], need: number[][] = [], wall: number[][] = [], gate: number[][] = [], layer: number[] = [];
  parts.forEach((p, l) => {
    const base = arrows.length;
    p.arrows.forEach((a, i) => {
      const cells = a.cells.map(c => c + from[l]), ray = p.rays[i].map(c => c + from[l]);
      let c = cells[cells.length - 1], d = a.dir;
      for (let k = 0; k < ray.length; k++) { const e = step(topo, c, d); c = e >> 3; d = e & 7; }
      own.push(ray.length); layer.push(l);
      const walls: number[] = [];
      // 穿過外面每一層：前進方向那一面、緊貼著內層高度的那一格
      for (let m = l - 1; m >= 0; m--) {
        const q = [...topo.pos[c]], n = topo.nor[c];
        q[d >> 1] = (d & 1 ? -1 : 1) * sizes[m] / 2; q[n >> 1] = (n & 1 ? -1 : 1) * (sizes[l] / 2 + 0.5);
        walls.push(m * 6 + d); ray.push(at.get(`${m}:${d}:${q}`)!);
      }
      const face = new Set(cells.map(x => topo.nor[x]));
      need.push(l ? arrows.map((_, k) => k).filter(k => layer[k] === l - 1 && arrows[k].cells.some(x => face.has(topo.nor[x]))) : []);
      wall.push(walls);
      gate.push([...need[need.length - 1], ...arrows.map((_, k) => k).filter(k => arrows[k].cells.some(x => walls.includes(topo.lay![x] * 6 + topo.nor[x])))]);
      arrows.push({ ...a, cells, key: a.key < 0 ? -1 : a.key + base, link: a.link < 0 ? -1 : a.link + base });
      rays.push(ray);
    });
  });
  const occ = new Int32Array(topo.count).fill(-1);
  arrows.forEach((a, i) => a.cells.forEach(c => (occ[c] = i)));
  const st = solve(arrows, rays, occ, gate);
  if (!st.ok) throw new Error('unsolvable nest');
  return { spec, topo, arrows, rays, own, need, wall, layer, stats: { ...st, fill: occ.filter(o => o >= 0).length / topo.solidCount } };
}
