// 齊發模式的平衡：貪心地接同色的玩家，能連多長、拿到幾格能量；掉頭與齊發平均有多少目標。
import { generate } from '../src/core/gen.ts';
import { backRay } from '../src/core/topo.ts';
import { MOD, freeRef, specFor, type Ref } from '../src/core/levels.ts';
const rows: [string, Ref[]][] = [...[0, 1, 2, 3].map(d => ['立方難度 ' + d, [1, 2, 3, 4, 5].map(s => freeRef('cube', d, MOD.volley, s * 991))] as [string, Ref[]])];
for (const [name, refs] of rows) {
  const out = refs.map(r => {
    const l = generate(specFor(r)), A = l.arrows, occ = new Int32Array(l.topo.count).fill(-1); A.forEach((a, i) => a.cells.forEach(c => (occ[c] = i)));
    const left = new Set(A.keys()), clear = (p: number[]) => p.every(c => occ[c] < 0), ok = (i: number) => left.has(i) && !left.has(A[i].key) && clear(l.rays[i]);
    const sim = (smart: boolean) => {
      left.clear(); A.forEach((a, i) => { left.add(i); a.cells.forEach(c => (occ[c] = i)); });
      let tone = -1, run = 0, max = 0, en = 0, vol = 0, rev = 0, steps = 0;
      while (left.size) {
        const free = [...left].filter(i => ok(i) && (A[i].link < 0 || ok(A[i].link)));
        const by = [0, 0, 0, 0, 0]; free.forEach(i => by[A[i].color]++); 
        // 齊發含連鎖：挑最賺的顏色，算總共放走幾支
        vol += Math.max(...[0, 1, 2, 3, 4].map(c => { const L = new Set(left), o = occ.slice(); let n = 0; for (;;) { const f = [...L].filter(i => A[i].color === c && !L.has(A[i].key) && l.rays[i].every(q => o[q] < 0)); const g = f.filter(i => A[i].link < 0 || f.includes(A[i].link)); if (!g.length) return n; n += g.length; for (const i of g) { L.delete(i); A[i].cells.forEach(q => (o[q] = -1)); } } }));
        rev += [...left].filter(i => !ok(i) && !left.has(A[i].key) && A[i].link < 0 && (p => p && clear(p))(backRay(l.topo, A[i].cells, l.spec.wrap))).length; steps++;
        const same = free.filter(i => A[i].color === tone), best = by.indexOf(Math.max(...by));
        const i = smart ? (same[0] ?? free.find(k => A[k].color === best)!) : free[(Math.random() * free.length) | 0];
        for (const k of A[i].link >= 0 ? [i, A[i].link] : [i]) { left.delete(k); A[k].cells.forEach(c => (occ[c] = -1)); if (A[k].color === tone) run++; else { tone = A[k].color; run = 1; } if (run % 4 === 0) en++; }
        max = Math.max(max, run);
      }
      return { n: A.length, en, max, vol: vol / steps, rev: rev / steps };
    };
    return [sim(true), sim(false)];
  });
  const avg = (k: 'n' | 'en' | 'max' | 'vol' | 'rev', w: 0 | 1) => (out.reduce((s, o) => s + o[w][k], 0) / out.length).toFixed(1);
  console.log(name.padEnd(8), `箭 ${avg('n', 0)}  能量 接色 ${avg('en', 0)}／亂按 ${avg('en', 1)}  最長 ${avg('max', 0)}／${avg('max', 1)}  齊發目標 ${avg('vol', 0)}  掉頭目標 ${avg('rev', 0)}`);
}
