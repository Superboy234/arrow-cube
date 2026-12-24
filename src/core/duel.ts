// 核心戰的難度：後段最多比開頭密多少、失敗後怎麼越來越容易。純函式，譜面本身仍由 chart.ts 排。
//
// 音樂與拍子完全不動，只是後段少放幾個最不重要的音。每被震開一次就多一級幫忙：判定變寬、可以多漏幾個、譜面換簡單的，
// 外殼也長回得更少。幫到滿級就不會再被震開，所以不管手多生，最後一定過得去。

import { chart, endOf, LEVELS, type Block, type Chart, type Level, type Note, type Tune } from './chart.ts';

/** 後段每秒的音數最多是開頭的幾倍；數字越後面的段落越大，越打越熱鬧的感覺還在 */
const EASY = { clash: 1.12, press: 1.18, climax: 1.25, finale: 1.3 }, HARD = { clash: 1.25, press: 1.3, climax: 1.38, finale: 1.45 };
type Cap = Partial<Record<Block['id'], number>>;
/** 幫到這一級就不會再被震開 */
export const SAFE = 5;
/** 第一次玩的寬鬆程度：輕鬆與普通本來就寬一點 */
const WIDE = [1, 1.1, 1.15, 1, 1, 1];

/** 失敗幾次換成第幾級幫忙。輕鬆與普通每次一級，困難以上第一次就幫，之後兩次一級 */
export const help = (level: number, fails: number) => Math.min(SAFE, level > 2 ? Math.floor((fails + 1) / 2) : fails);
/** 被震開時外殼長回幾支：第一次最多，之後越來越少，不用一直重打外層 */
export const regrown = (heal: number, knocks: number) => Math.max(3, 5 + heal - 3 * knocks);

/** 一段的範圍（格）；休息段開頭的過場沒有音，不算 */
export const spans = (c: Chart) => c.blocks.map((b, i) => ({ id: b.id, a: b.from * c.steps + (b.id === 'break' ? 2 * c.steps : 0), z: c.blocks[i + 1] ? c.blocks[i + 1].from * c.steps : c.len }));
const inside = (c: Chart, a: number, z: number) => c.notes.filter(n => !n.extra && !n.last && n.s >= a && n.s < z);
/** 每秒幾個音 */
export const rate = (c: Chart, a: number, z: number) => inside(c, a, z).length / ((z - a) * c.six);

/** 開頭很空的曲子，後段的上限至少從這個密度（每秒幾個）算起，不然整首都被壓得太稀 */
export const FLOOR = [0, 0, 2.9, 3.4, 3.4, 3.4];
/** 一個音有多重要：抽稀時先抽小的。長音、雙押、重音、收尾不抽 */
const weight = (c: Chart, n: Note) => (n.kind === 'hold' || n.twin !== undefined || n.heavy || n.last ? Infinity : (c.cells[n.s].lead ? 0.8 : 0) + c.cells[n.s].hit * 0.4 + (n.s % c.steps === 0 ? 1.2 : n.s % 4 === 0 ? 0.6 : n.s % 2 === 0 ? 0.25 : 0));
/** 把太密的段落抽稀：先抽弱拍、沒有旋律、又跟旁邊擠在一起的 */
function thin(c: Chart, cap: Cap, floor: number): Chart {
  const all = spans(c), first = all[0], base = Math.max(floor, rate(c, first.a, first.z)), out = new Set<Note>();
  for (const { id, a, z } of all) {
    const max = cap[id]; if (!max) continue; const most = Math.floor(base * max * (z - a) * c.six), left = inside(c, a, z);
    while (left.length > most) {
      let low = -1, worst = 1e9;
      left.forEach((n, i) => {
        const near = Math.min(n.s - (left[i - 1]?.s ?? -9), (left[i + 1]?.s ?? 1e9) - n.s), v = weight(c, n) + Math.min(6, near) * 0.3; if (v < worst) { worst = v; low = i; }
      });
      if (low < 0) break; out.add(left[low]); left.splice(low, 1);
    }
  }
  return drop(c, out);
}
/** 靠得比這更近的兩個音，一隻手指按不過來（秒） */
export const QUICK = 0.12;
/** 一樣間隔的音連續超過這麼多個，就抽掉一個，讓手喘口氣、節奏有變化 */
const RUN = 12;
/** 急促的連點最多留 most 對，太長的等距連打也斷開；先抽最不重要的 */
function breathe(c: Chart, most: number): Chart {
  const left = c.notes.filter(n => !n.extra && !n.last), out = new Set<Note>(), cut = (from: number[]) => { let low = -1, worst = Infinity; for (const i of from) { const v = weight(c, left[i]); if (v < worst) { worst = v; low = i; } } if (low >= 0) { out.add(left[low]); left.splice(low, 1); } return low >= 0; };
  for (;;) { const pair: number[] = []; let n = 0; for (let i = 1; i < left.length; i++) if ((left[i].s - left[i - 1].s) * c.six < QUICK) { n++; pair.push(i - 1, i); } if (n <= most || !cut(pair)) break; }
  for (let i = 2, run = 1; i < left.length; i++) { run = left[i].s - left[i - 1].s === left[i - 1].s - left[i - 2].s ? run + 1 : 1; if (run >= RUN) { if (cut([i - 5, i - 4, i - 3, i - 2])) i -= 2; run = 1; } }
  return drop(c, out);
}
function drop(c: Chart, out: Set<Note>): Chart {
  return out.size ? aim(c, c.notes.filter(n => !out.has(n))) : c;
}
/** 音變了之後，滑的方向仍要指向下一個音；同一條路線上的陪音不算 */
function aim(c: Chart, list: Note[]): Chart {
  const notes = list.map(n => ({ ...n }));
  notes.forEach((n, i) => { if (n.dir !== 'L' && n.dir !== 'R') return; const to = notes.slice(i + 1).find(x => !x.extra); if (to && to.lane !== n.lane) n.dir = to.lane > n.lane ? 'R' : 'L'; });
  return { ...c, notes };
}
/** 煉獄多放的音：補滿到原本的幾倍、任何一秒最多幾個（兩隻手／滑鼠） */
const CROWD = { more: 1.34, sec: [9, 7] };
/** 煉獄：把旋律與鼓點裡還沒排到的補上。句型挑的音已經到頂，級數再往上調也不會變多，所以另外補。
 * 只補聽得到的；同一隻手來得及才放；按著路線時不補；兩隻手的每四小節留一小節照舊，讓手喘口氣（滑鼠一次只能按一下，本來就補不了多少） */
function crowd(c: Chart, solo: boolean): Chart {
  const st = (sec: number) => Math.max(1, Math.ceil(sec / c.six - 0.06)), HAND = st(solo ? QUICK : c.level.hand), SLIDE = st(c.level.flick), PAIR = st(0.26), S = c.steps, main = c.notes.filter(n => !n.extra), all = spans(c).filter(b => b.id !== 'break');
  /** 放在 s、用第 h 隻手，離前後的音夠不夠遠 */
  const fits = (s: number, h: number) => main.every(n => {
    const a = n.s, z = endOf(n), d = s < a ? a - s : s - z; if (n.path && d < Math.max(2, HAND)) return false; if (d < (solo ? HAND : 1)) return false; if (n.twin !== undefined && d < PAIR) return false;
    return !(solo || (n.lane < 2 ? 0 : 1) === h) || d >= (n.kind === 'swipe' && s > a ? Math.max(SLIDE, HAND) : HAND);
  });
  const crush = (s: number) => { const w = Math.round(1 / c.six), t = main.filter(n => Math.abs(n.s - s) < w).map(n => n.s).concat(s); return t.some(a => t.filter(x => x >= a && x < a + w).length > CROWD.sec[+solo]); };
  for (const { a, z } of all) {
    let room = Math.floor(inside(c, a, z).length * (CROWD.more - 1));
    const list = Array.from({ length: z - a }, (_, k) => a + k).filter(s => (solo || Math.floor((s - a) / S) % 4 !== 3) && c.cells[s] && (c.cells[s].lead || c.cells[s].hit >= 0.3) && !main.some(n => n.s === s)).map(s => ({ s, v: weight(c, { s, kind: 'tap', lane: 0, pitch: 0 }) })).sort((x, y) => y.v - x.v || x.s - y.s);
    for (const { s } of list) {
      if (room < 1) break; const near = main.filter(n => n.s < s).pop(), first = near && near.lane < 2 ? 1 : 0, h = [first, 1 - first].find(k => fits(s, k)); if (h === undefined || crush(s)) continue;
      // 同一隻手的兩軌輪流用，不要一直按同一格
      const last = main.filter(n => n.s < s && (n.lane < 2 ? 0 : 1) === h).pop(), lane = h ? (last?.lane === 3 ? 2 : 3) : last?.lane === 0 ? 1 : 0;
      main.push({ s, kind: 'tap', lane, pitch: c.cells[s].lead }); main.sort((x, y) => x.s - y.s); room--;
    }
  }
  return aim(c, [...main, ...c.notes.filter(n => n.extra)].sort((x, y) => x.s - y.s));
}
const soften = (l: Level, lv: number, k: number): Level => { const w = WIDE[lv] * (1 + 0.12 * k); return { ...l, ok: Math.min(0.2, l.ok * w), fine: Math.min(0.1, l.fine * w), ring: l.ring + k, heal: l.heal * (1 + 0.25 * k), lax: l.lax || lv < 2 || k > 1, safe: k >= SAFE }; };

/** 困難最多留幾對急促的連點；極限不限，這是兩級之間最大的差別 */
const BURST = 20;
/** Boss 用的譜：level 是原本的級數，fails 是這一局被震開幾次，solo 是只有一個點能按（滑鼠） */
export function duelChart(id: string, tune: Tune, proto: object, level: number, layers: number, fails = 0, solo = false): Chart {
  const k = help(level, fails), lv = Math.max(0, level - Math.ceil(k / 2)), c = chart(id, tune, proto, lv, layers);
  const most = solo ? 0 : level < 4 || k ? BURST : Infinity, o = breathe(thin(c, level > 2 && !k ? HARD : EASY, FLOOR[lv]), most);
  return { ...(lv > 4 && !k ? breathe(crowd(o, solo), most) : o), level: soften(LEVELS[lv], lv, k) };
}
