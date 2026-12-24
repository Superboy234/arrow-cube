// Boss 解題階段出什麼招：純函式，只看盤面與難度，不碰畫面。
//
// 鎖定的那支不一定走得掉，要先放擋路的，所以玩家得真的看懂順序；每一次鎖定都先算好整串順序，時限照支數給。
// 一次鎖定總共最多放 MOST 支；路線會跨到別面的比較難看懂，最多兩支、時間也多給。不能碰的招（張盾、火球）和限時的招不會疊在一起。

import type { Level } from './gen.ts';
import type { Rng } from './rng.ts';
import { clears, twist } from './twist.ts';

/** lock 單鎖、deep 要先搬開擋路的、chain 整串都鎖、twin 兩處、guard 張盾、orbs 火球環繞、heal 補箭、bend 放彎道、fold 開翻稜 */
export type Kind = 'lock' | 'deep' | 'chain' | 'twin' | 'guard' | 'orbs' | 'heal' | 'bend' | 'fold';
export interface Row {
  /** 集滿氣要幾秒；每往裡一層乘 inner，每破一面再快 8% */ rest: number; inner: number;
  /** 看懂要幾秒、每放一支給幾秒 */ see: number; per: number;
  /** 最多要先搬開幾支 */ deep: number; /** 圈出第一支要放的 */ hint: boolean; guard: number; /** 一次補幾支 */ heal: number; /** 火球幾顆、繞一圈幾秒 */ orbs: number; spin: number;
  outer: Kind[]; inside: Kind[];
}
export const ROWS: Row[] = [
  { rest: 5.6, inner: 0.85, see: 2.5, per: 1.5, deep: 1, hint: true, guard: 1.7, heal: 2, orbs: 1, spin: 7, outer: ['lock', 'guard', 'deep', 'bend'], inside: ['orbs', 'heal', 'chain', 'guard', 'fold'] },
  { rest: 4.2, inner: 0.85, see: 1.9, per: 1.15, deep: 2, hint: true, guard: 1.8, heal: 3, orbs: 2, spin: 6, outer: ['lock', 'bend', 'orbs', 'deep', 'guard', 'heal'], inside: ['fold', 'orbs', 'deep', 'guard', 'twin', 'heal'] },
  { rest: 3.4, inner: 0.85, see: 1.4, per: 0.85, deep: 2, hint: false, guard: 1.9, heal: 4, orbs: 3, spin: 5.2, outer: ['deep', 'fold', 'orbs', 'guard', 'chain', 'heal', 'twin'], inside: ['orbs', 'twin', 'bend', 'heal', 'guard', 'fold', 'chain'] },
  { rest: 3.0, inner: 0.85, see: 1.2, per: 0.75, deep: 2, hint: false, guard: 2.0, heal: 5, orbs: 4, spin: 4.6, outer: ['deep', 'orbs', 'fold', 'twin', 'guard', 'heal'], inside: ['orbs', 'twin', 'bend', 'heal', 'chain', 'orbs', 'fold', 'guard'] },
  { rest: 2.6, inner: 0.85, see: 1.15, per: 0.72, deep: 2, hint: false, guard: 2.1, heal: 6, orbs: 5, spin: 4.3, outer: ['deep', 'orbs', 'fold', 'twin', 'guard', 'heal', 'chain'], inside: ['orbs', 'twin', 'bend', 'heal', 'chain', 'orbs', 'fold', 'guard'] },
];
/** 一次鎖定總共最多放幾支 */
export const MOST = 3;
/** 火球繞幾秒 */
export const ORBIT = 9;
export interface Attack {
  kind: Kind; t: number; dur: number;
  /** 還沒放走的目標與各自的期限 */ ids: number[]; due: number[];
  /** 這幾秒之間張盾 */ shield?: [number, number];
  /** 沒擋下來就長回哪幾支 */ grow?: number[];
  /** 改好路的盤面與受影響的箭 */ level?: Level; moved?: number[];
  /** 倒數敲到第幾下 */ n?: number;
}

/** 放走 i 之前非走不可的箭，依可以走的先後排好，最後一個是 i；太長或要先破牆就是 null */
export function before(l: Level, gone: ReadonlySet<number>, i: number, max: number): number[] | null {
  const occ = new Map<number, number>(), wallUp = new Set<number>(), out: number[] = [], { topo: t } = l;
  l.arrows.forEach((a, k) => { if (!gone.has(k)) for (const c of a.cells) { occ.set(c, k); wallUp.add((t.lay?.[c] ?? 0) * 6 + t.nor[c]); } });
  const open = new Set<number>(), go = (j: number): boolean => {
    if (out.includes(j)) return true; if (open.has(j) || out.length > max || l.need?.[j].some(k => !gone.has(k)) || l.wall?.[j].some(f => wallUp.has(f))) return false; open.add(j);
    for (const c of l.rays[j].slice(0, l.own?.[j])) { const o = occ.get(c); if (o !== undefined && o !== j && !go(o)) return false; }
    out.push(j); return true;
  };
  return go(i) && out.length <= max + 1 ? out : null;
}

/** 路線會不會跨到別的面 */
export const crosses = (l: Level, i: number) => { const { topo: t, rays, own } = l, a = l.arrows[i].cells, f = t.nor[a[a.length - 1]]; return rays[i].slice(0, own?.[i]).some(c => t.nor[c] !== f); };

/** 出一招。seen：現在畫面上點得到；faces：現在看得到、還沒破的面。湊不出想要的就退回單鎖，連單鎖都沒有就回 null */
export function plan(l: Level, gone: ReadonlySet<number>, layer: number, want: Kind, row: Row, slow: number, seen: (i: number) => boolean, faces: number[], r: Rng): Attack | null {
  const far = l.arrows.map((_, i) => !gone.has(i) && crosses(l, i)), T = (ids: Iterable<number>) => { const q = [...ids], x = q.filter(i => far[i]).length; return (row.see * (x ? 1.35 : 1) + row.per * (q.length + x * 0.8)) * slow; }, any = <X>(a: X[]) => a[Math.floor(r() * a.length)], mk = (kind: Kind, ids: number[], due: number[], o: Partial<Attack> = {}): Attack => ({ kind, t: 0, ids, due, dur: Math.max(0, ...due), ...o });
  if (want === 'guard') return mk('guard', [], [], { dur: row.guard, shield: [0, row.guard] });
  if (want === 'bend' || want === 'fold') { const q = twist(l, gone, layer, want, faces, r) ?? twist(l, gone, layer, want === 'bend' ? 'fold' : 'bend', faces, r); if (q) return mk(q.at.kind, [], [], { dur: 1.15, level: q.level, moved: q.moved }); }
  if (want === 'orbs') return mk('orbs', [], [], { dur: 0.7 });
  const pool = l.arrows.map((_, i) => i).filter(i => !gone.has(i) && seen(i)).map(i => ({ i, c: before(l, gone, i, row.deep)! })).filter(x => x.c?.every(seen) && x.c.length <= (x.c.some(i => far[i]) ? 2 : MOST)), easy = pool.filter(x => x.c.length === 1), hard = pool.filter(x => x.c.length > 1);
  if (!pool.length) return null;
  if (want === 'heal') {
    const t = l.topo, grow = l.arrows.map((_, i) => i).filter(i => gone.has(i) && l.layer![i] === layer && l.arrows[i].cells.every(c => faces.includes(t.nor[c]) && t.bend[c] < 0)); for (let i = grow.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [grow[i], grow[j]] = [grow[j], grow[i]]; }
    grow.length = Math.min(grow.length, row.heal); const next = new Set(gone); grow.forEach(i => next.delete(i));
    if (grow.length && clears(l, next).ok) { const x = any(hard.length && row.deep > 1 ? hard : pool); return mk('heal', [x.i], [T(x.c)], { grow }); }
  }
  if (want !== 'lock' && hard.length) {
    const x = any(hard);
    if (want === 'chain') return mk('chain', [...x.c], x.c.map((_, k) => T(x.c.slice(0, k + 1))));
    if (want === 'twin') { const both = (q: number[]) => new Set([...q, ...x.c]), y = pool.filter(q => !x.c.includes(q.i) && !q.c.includes(x.i) && both(q.c).size <= ([...both(q.c)].some(i => far[i]) ? 2 : MOST)); if (y.length) { const z = any(y); return mk('twin', [z.i, x.i], [T(z.c), T(both(z.c))]); } }
    return mk('deep', [x.i], [T(x.c)]);
  }
  const x = any(easy.length ? easy : pool); return mk('lock', [x.i], [T(x.c)]);
}
