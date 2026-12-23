// 開局朝向：讓玩家一開場就看得到能走的箭。只決定鏡頭，不影響題目。
import type { Level } from './gen.ts';
import { DIRS } from './topo.ts';

/** 正方體的預設水平角；四個開場朝向都是它再轉幾個四分之一圈 */
export const YAW = -0.68;
/** 四個朝向各自看得到幾支現在就能走的箭 */
export function openings(level: Level, gone: ReadonlySet<number> = new Set()): number[] {
  const { arrows, rays, topo } = level, occ = new Set<number>(), n = [0, 0, 0, 0];
  arrows.forEach((a, i) => { if (!gone.has(i)) for (const c of a.cells) occ.add(c); });
  const left = (i: number) => i >= 0 && !gone.has(i), clear = (i: number) => !rays[i].some(c => occ.has(c));
  arrows.forEach((a, i) => {
    if (gone.has(i) || left(a.key) || level.need?.[i].some(left) || !clear(i) || (left(a.link) && !clear(a.link))) return;
    const d = DIRS[topo.nor[a.cells[a.cells.length - 1]]];
    for (let k = 0; k < 4; k++) { const y = YAW + k * Math.PI / 2; if (d[1] > 0 || d[2] * Math.cos(y) - d[0] * Math.sin(y) > 0.1) n[k]++; }
  });
  return n;
}
/** 要轉幾個四分之一圈，正面能走的箭才最多；一樣多就維持原本的朝向 */
export const bestSide = (level: Level, gone?: ReadonlySet<number>) => { const n = openings(level, gone); return n.indexOf(Math.max(...n)); };
