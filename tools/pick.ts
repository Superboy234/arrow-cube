// 挑大關的種子：node tools/pick.ts，把最後一行貼回 src/core/levels.ts 的 PEAK
import { generate } from '../src/core/gen.ts';
import { makeSpec, journeyX } from '../src/core/levels.ts';
import { rng } from '../src/core/rng.ts';
/** 剩 n 支、能走 f 支時，要看幾支才找得到：隨機解三次平均 */
export function cost(spec: any) { const l = generate(spec), A = l.arrows, r = rng(7); let sum = 0, k = 0, thin = 0; if (!l.stats.ok) return { c: 0, thin: 0, N: 0 };
  for (let s = 0; s < 3; s++) { const occ = new Int32Array(l.topo.count).fill(-1); A.forEach((a, i) => a.cells.forEach(c => (occ[c] = i))); const left = new Set(A.keys());
    while (left.size) { const free = [...left].filter(i => l.rays[i].slice(0, l.own?.[i] ?? l.rays[i].length).every(c => occ[c] < 0 || occ[c] === i)); if (!free.length) return { c: 0, thin: 0, N: 0 }; if (left.size > 5) { sum += (left.size + 1) / (free.length + 1); k++; if (free.length <= 2) thin++; } const i = free[(r() * free.length) | 0]; left.delete(i); A[i].cells.forEach(c => (occ[c] = -1)); } }
  return { c: sum / k, thin: thin / 3, N: A.length }; }
const out: string[] = [];
for (let n = 30; n <= 390; n += 20) { const x = journeyX(n); const list = Array.from({ length: 80 }, (_, i) => { const seed = 1000 + n * 97 + i; return { seed, ...cost(makeSpec('cube', x, seed, 0, 0)) }; }).filter(o => o.N > 30 && o.N < 100).sort((a, b) => b.c - a.c);
  const want = 6 + Math.min(1, (n - 30) / 200) * 2.5, best = list.reduce((a, b) => (Math.abs(b.c - want) < Math.abs(a.c - want) ? b : a)); // 一關比一關難，但不挑最極端的
  out.push(`${n}: ${best.seed}`); console.log(n, 'x', x.toFixed(2), '想要', want.toFixed(1), '挑到', best.c.toFixed(2), 'N', best.N, '只剩兩支以下', best.thin.toFixed(0), '最高', list[0].c.toFixed(1), '中位', list[40]?.c.toFixed(1)); }
console.log(out.join(', '));
