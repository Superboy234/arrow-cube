// 核心戰的難度：後段最多比開頭密多少、失敗後怎麼越來越容易。純函式，譜面本身仍由 chart.ts 排。
//
// 音樂與拍子完全不動，只是後段少放幾個最不重要的音。每被震開一次就多一級幫忙：判定變寬、可以多漏幾個、譜面換簡單的，
// 外殼也長回得更少。幫到滿級就不會再被震開，所以不管手多生，最後一定過得去。

import { chart, LEVELS, type Block, type Chart, type Level, type Note, type Tune } from './chart.ts';

/** 後段每秒的音數最多是開頭的幾倍；數字越後面的段落越大，越打越熱鬧的感覺還在 */
const EASY = { clash: 1.12, press: 1.18, climax: 1.25, finale: 1.3 }, HARD = { clash: 1.25, press: 1.3, climax: 1.38, finale: 1.45 };
type Cap = Partial<Record<Block['id'], number>>;
/** 幫到這一級就不會再被震開 */
export const SAFE = 5;
/** 第一次玩的寬鬆程度：輕鬆與普通本來就寬一點 */
const WIDE = [1, 1.1, 1.15, 1, 1, 1];

/** 失敗幾次換成第幾級幫忙。輕鬆與普通每次一級，困難以上兩次一級 */
export const help = (level: number, fails: number) => Math.min(SAFE, level > 2 ? Math.floor(fails / 2) : fails);
/** 被震開時外殼長回幾支：第一次最多，之後越來越少，不用一直重打外層 */
export const regrown = (heal: number, knocks: number) => Math.max(3, 5 + heal - 3 * knocks);

/** 一段的範圍（格）；休息段開頭的過場沒有音，不算 */
export const spans = (c: Chart) => c.blocks.map((b, i) => ({ id: b.id, a: b.from * c.steps + (b.id === 'break' ? 2 * c.steps : 0), z: c.blocks[i + 1] ? c.blocks[i + 1].from * c.steps : c.len }));
const inside = (c: Chart, a: number, z: number) => c.notes.filter(n => !n.extra && !n.last && n.s >= a && n.s < z);
/** 每秒幾個音 */
export const rate = (c: Chart, a: number, z: number) => inside(c, a, z).length / ((z - a) * c.six);

/** 把太密的段落抽稀：先抽弱拍、沒有旋律、又跟旁邊擠在一起的；長音、雙押、重音不動 */
function thin(c: Chart, cap: Cap): Chart {
  const all = spans(c), first = all[0], base = rate(c, first.a, first.z), out = new Set<Note>();
  for (const { id, a, z } of all) {
    const max = cap[id]; if (!max) continue; const most = Math.floor(base * max * (z - a) * c.six), left = inside(c, a, z);
    while (left.length > most) {
      let low = -1, worst = 1e9;
      left.forEach((n, i) => {
        if (n.kind === 'hold' || n.twin !== undefined || n.heavy) return; const near = Math.min(n.s - (left[i - 1]?.s ?? -9), (left[i + 1]?.s ?? 1e9) - n.s), v = (c.cells[n.s].lead ? 0.8 : 0) + c.cells[n.s].hit * 0.4 + (n.s % c.steps === 0 ? 1.2 : n.s % 4 === 0 ? 0.6 : n.s % 2 === 0 ? 0.25 : 0) + Math.min(6, near) * 0.3; if (v < worst) { worst = v; low = i; }
      });
      if (low < 0) break; out.add(left[low]); left.splice(low, 1);
    }
  }
  if (!out.size) return c; const notes = c.notes.filter(n => !out.has(n)).map(n => ({ ...n }));
  // 抽掉中間的音之後，滑的方向仍要指向下一個音；同一條路線上的陪音不算
  notes.forEach((n, i) => { if (n.dir !== 'L' && n.dir !== 'R') return; const to = notes.slice(i + 1).find(x => !x.extra); if (to && to.lane !== n.lane) n.dir = to.lane > n.lane ? 'R' : 'L'; });
  return { ...c, notes };
}
const soften = (l: Level, lv: number, k: number): Level => { const w = WIDE[lv] * (1 + 0.12 * k); return { ...l, ok: Math.min(0.2, l.ok * w), fine: Math.min(0.1, l.fine * w), ring: l.ring + k, heal: l.heal * (1 + 0.25 * k), lax: l.lax || lv < 2 || k > 1, safe: k >= SAFE }; };

/** Boss 用的譜：level 是原本的級數，fails 是這一局被震開幾次 */
export function duelChart(id: string, tune: Tune, proto: object, level: number, layers: number, fails = 0): Chart {
  const k = help(level, fails), lv = Math.max(0, level - Math.ceil(k / 2)), c = chart(id, tune, proto, lv, layers);
  return { ...thin(c, level > 2 && !k ? HARD : EASY), level: soften(LEVELS[lv], lv, k) };
}
