import type { Spec } from './gen.ts';
import type { Shape } from './topo.ts';
import { MASKS } from './masks.ts';
import { hash, rng } from './rng.ts';

export type Kind = 'flat' | 'pic' | 'cube' | 'fold';
export const KINDS: Kind[] = ['cube', 'fold', 'flat', 'pic'];
export const CHAPTER = 10;
/** 旅程每隔這麼多關一場 Boss */
export const BOSS_EVERY = 20;

const SHAPES = Object.keys(MASKS);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 玩法變化。一局只開一種，每種只有一條規則；每日與衝刺都是經典玩法，旅程第二章起偶爾抽到一種 */
export const MOD = { lock: 1, pair: 2, turn: 4, volley: 8, reverse: 16, boss: 32 } as const;
export type Mod = keyof typeof MOD;
export const MODS = Object.keys(MOD) as Mod[];
/** 關卡內容改版時，下面三個數字一起換成沒用過的：舊存檔的箭編號對不上，必須作廢 */
export const GEN = 6;
/** 9：翻稜改成只開幾個口，旅程、每日與衝刺也少排了，這些題目整個換過。10：旅程每二十關一場 Boss，第四章起起伏拉大。11：第 10、15、17 關換了題目。12：鑰匙的鎖真的擋得到人，轉彎磚少掉沒用的 */
export const genOf = (r: { mods: number; mode?: string; kind?: Kind; n?: number }) => (r.mods & (MOD.lock | MOD.turn) ? 12 : r.mode === 'journey' && [10, 15, 17].includes(r.n!) ? 11 : r.mode === 'journey' && (r.n! > 3 * CHAPTER || (r.n! > CHAPTER && r.n! % CHAPTER === 0)) ? 10 : r.kind === 'fold' || r.mode === 'daily' || (r.mode === 'journey' && r.n! > CHAPTER && [4, 7, 9].includes((r.n! - 1) % CHAPTER)) ? 9 : r.mode === 'journey' && r.mods ? 8 : r.mods & MOD.pair ? 7 : GEN);

/** 關卡的性格：一般四成，其餘是長蛇、直條、迴紋、短鏢。只換箭的長相，不加規則 */
const STYLES = 5;
const styleOf = (seed: number) => { const q = rng(seed ^ 0x57a1)(); return q < 0.4 ? 0 : 1 + Math.floor((q - 0.4) / 0.15) % (STYLES - 1); };
const journeySeed = (n: number) => hash('journey' + n);
/** 旅程不連著兩關同一種 */
const journeyStyle = (n: number) => { const s = styleOf(journeySeed(n)); return n > 1 && s === styleOf(journeySeed(n - 1)) ? 0 : s; };
/** 前幾關挑過的種子：開場正面就有三、四支能走，一直點到第一次沒得走，剛好學轉動；第 13 關頭一次翻稜，正面就看得到箭翻過去；第 17 關頭一次連動，正面看得到三對，一對能走、一對只有一邊能走；第 11 關頭一次上鎖，鎖與鑰匙都在正面，鎖著的那支前面是空的；第 24 關頭一次轉彎，正面看得到五塊磚，有兩支現在就會過彎；第 10、15 關是箭數跟前後接得上的。改了產生器要重挑 */
const FIRST: Record<number, number> = { 1: 1370, 2: 1403, 3: 1426, 4: 412, 10: 2034, 11: 2320, 13: 1106, 15: 2463, 17: 2755, 24: 3407 };
/** 沒有 Boss 的大關也是挑過的：剩下的箭裡能走的特別少，而且一章比一章難（`tools/pick.ts`）。改了產生器要重挑 */
const PEAK: Record<number, number> = { 30: 3917, 50: 5884, 70: 7798, 90: 9748, 110: 11737, 130: 13645, 150: 15590, 170: 17563, 190: 19438, 210: 21381, 230: 23360, 250: 25257, 270: 27205, 290: 29198, 310: 31113, 330: 33088, 350: 34968, 370: 36895, 390: 38894 };
/** 每種玩法第一次出現的關卡：都在普通方塊上，由簡單的開始。其餘照抽籤 */
const DEBUT: Record<number, number> = { 11: MOD.lock, 17: MOD.pair, 24: MOD.turn };

/** Boss 由外到內每層的邊長 */
export const bossSizes = (x: number) => (x > 1 ? [7, 5, 3] : x < 0.25 ? [4, 2] : x < 0.5 ? [5, 3] : x < 0.8 ? [6, 4] : [6, 4, 2]);
/** 自選的五級難度各是多少 x */
export const DIFFS = [0.12, 0.38, 0.68, 1, 1.25];
/** x：0 入門 .. 1 極限；只有自選的煉獄超過 1 */
export function makeSpec(kind: Kind, x: number, seed: number, mods = 0, style = styleOf(seed)): Spec {
  const r = rng(seed ^ 0x9e3779b9);
  const hard = Math.min(1, lerp(0.2, 1, x) + (r() - 0.5) * 0.12);
  let bend = 0.25 + r() * 0.45;
  let shape: Shape, len: [number, number];
  if (kind === 'flat' || kind === 'pic') {
    const w = Math.round(lerp(5, 15, x)), tall = kind === 'pic' ? 1.05 : 1.28 + r() * 0.24;
    shape = { kind: 'flat', w, h: Math.round(w * tall) };
    if (kind === 'pic') {
      shape.w = Math.max(9, w + 2);
      shape.h = Math.round(shape.w * 1.06);
      shape.mask = SHAPES[(r() * SHAPES.length) | 0];
    }
    len = [2, Math.round(lerp(4, 11, x) + r() * 3)];
  } else {
    const n = Math.round(lerp(3, 8, x));
    shape = { kind: 'box', a: n, b: n, c: n };
    len = [2, Math.round(lerp(4, 11, x) + r() * 3)];
    const hi = len[1];
    if (kind === 'cube' && !mods && n > 3) {
      if (style === 1) { len = [5, Math.round(hi * 1.9)]; bend = 0.3; }
      if (style === 2) bend = 0.04;
      if (style === 3) { len = [4, hi + 4]; bend = 0.92; }
      if (style === 4 && n < 7) { len = [2, 4]; bend = 0.35; } // 邊長再大，箭就多到超過 Boss 了
    }
  }
  if (mods & MOD.boss) {
    const sizes = bossSizes(x), n = sizes[0];
    return { shape: { kind: 'box', a: n, b: n, c: n }, nest: sizes, wrap: 0, len, bend, hard, seed, locks: 0, links: 0, turns: 0 };
  }
  const cells = shape.kind === 'box' ? 6 * shape.a * shape.a : shape.w * shape.h;
  return {
    shape, wrap: kind === 'fold' ? 1 : 0, len, bend, hard, seed,
    locks: mods & MOD.lock ? (x > 0.45 ? 2 : 1) : 0,
    links: mods & MOD.pair ? Math.min(9, Math.max(3, Math.round(cells * 0.035))) : 0, turns: mods & MOD.turn ? Math.max(3, Math.round(cells * 0.03)) : 0, chain: !!(mods & MOD.volley),
  };
}

export interface Ref { mode: 'journey' | 'daily' | 'free' | 'rush'; n: number; kind: Kind; diff: number; seed: number; mods: number }

/** 旅程的曲線：每十關一章，章內鋸齒爬升，第 10 關是大關，下一章開頭放鬆。愈後面起伏愈大：起點停在六格左右，終點到八格，不然五十關以後每關都差不多 */
export function journeyKind(n: number): Kind {
  const i = (n - 1) % CHAPTER, ch = Math.floor((n - 1) / CHAPTER);
  if (ch === 0) return 'cube';
  // 主角永遠是正方體；翻稜與平面每章各一關，換換口味就好
  return (['cube', 'cube', 'fold', 'cube', 'cube', ch % 2 ? 'pic' : 'flat', 'cube', 'cube', 'cube', 'cube'] as Kind[])[i];
}

export function journeyX(n: number): number {
  const i = (n - 1) % CHAPTER, ch = Math.floor((n - 1) / CHAPTER);
  const base = 1 - Math.exp(-ch * 0.3);
  const saw = [0, 0.05, 0.09, 0.05, 0.13, 0.08, 0.17, 0.12, 0.2, 0.3][i];
  if (ch < 3) return base * 0.74 + saw * (ch ? 1 : 0.9);
  const lo = Math.min(base * 0.74, 0.46), hi = Math.min(1, base * 0.74 + 0.3);
  return lo + (hi - lo) * [0, 0.35, 0.5, 0.3, 0.65, 0.45, 0.8, 0.55, 0.9, 1][i];
}

/** 旅程的 Boss：前三場一場比一場大，之後固定兩層，每逢一百關才是三層 */
export const journeyBoss = (n: number) => (n % 100 === 0 ? 1 : [0.12, 0.38, 0.68][Math.min(2, n / BOSS_EVERY - 1)]);

export function specFor(ref: Ref): Spec {
  if (ref.mode === 'journey') {
    if (ref.mods === MOD.boss) return makeSpec('cube', journeyBoss(ref.n), journeySeed(ref.n), ref.mods);
    if (ref.n === 1) return { shape: { kind: 'box', a: 2, b: 2, c: 2 }, wrap: 0, len: [2, 4], bend: 0.2, hard: 0.1, locks: 0, links: 0, turns: 0, seed: FIRST[1] };
    const pick = FIRST[ref.n] ?? PEAK[ref.n]; return pick ? makeSpec(ref.kind, journeyX(ref.n), pick, ref.mods, 0) : makeSpec(ref.kind, journeyX(ref.n), journeySeed(ref.n), ref.mods, journeyStyle(ref.n));
  }
  if (ref.mode === 'daily') return makeSpec(ref.kind, 0.62, ref.seed, ref.mods);
  if (ref.mode === 'rush') return makeSpec(ref.kind, Math.min(0.5, ref.n * 0.045), hash(`rush${ref.seed}-${ref.n}`), ref.mods);
  if (coreOnly(ref)) return { ...makeSpec('cube', 0, ref.seed, ref.mods), shape: { kind: 'box', a: 3, b: 3, c: 3 }, nest: [3] };
  const s = makeSpec(ref.kind, DIFFS[ref.diff], ref.seed, ref.mods); return ref.diff > 3 && !s.nest ? { ...s, tries: 10 } : s;
}

/** 旅程第 n 關的玩法：由關卡編號抽，同一關每次都一樣。第一章全是經典；之後約四分之一有變化，大關一半是 Boss，另一半是挑過的難題 */
export function journeyMods(n: number): number {
  if (n <= CHAPTER) return 0;
  if (DEBUT[n]) return DEBUT[n];
  const roll = rng(hash('mode' + n)), a = roll();
  if (n % CHAPTER === 0) return n % BOSS_EVERY ? 0 : MOD.boss;
  return a < 0.27 ? [MOD.lock, MOD.pair, MOD.turn, MOD.volley, MOD.reverse][(roll() * 5) | 0] : 0;
}
export const journeyRef = (n: number): Ref => { const mods = journeyMods(n); return { mode: 'journey', n, kind: mods === MOD.boss ? 'cube' : journeyKind(n), diff: 0, seed: 0, mods }; };
/** 限時衝刺的第 n 顆方塊（0 起算） */
export const rushRef = (seed: number, n: number): Ref => ({ mode: 'rush', n, seed, diff: 0, kind: n > 3 && n % 6 === 0 ? 'fold' : 'cube', mods: 0 });

export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dailyRef(key = dayKey()): Ref {
  const seed = hash('daily' + key);
  const [y, m, d] = key.split('-').map(Number);
  return { mode: 'daily', n: Number(key.replaceAll('-', '')), kind: Math.floor(Date.UTC(y, m - 1, d) / 864e5) % 4 === 1 ? 'fold' : 'cube', diff: 2, seed, mods: 0 };
}
export const freeRef = (kind: Kind, diff: number, mods = 0, seed = (Math.random() * 2 ** 31) | 0): Ref => ({ mode: 'free', n: 0, kind, diff, seed, mods });

/** 只打核心：跳過外殼的 Boss，自選才有。借 n 記，連結與存檔最後多一段 c */
export const coreRef = (diff: number, seed: number): Ref => ({ ...freeRef('cube', diff, MOD.boss, seed), n: 1 });
export const coreOnly = (r: Ref) => r.mode === 'free' && r.n === 1;
export const refKey = (r: Ref) => (r.mode === 'free' ? `free-${r.kind}-${r.diff}-${r.seed.toString(36)}-${r.mods}${r.n ? '-c' : ''}` : `${r.mode}-${r.n}`);
export function parseRef(s: string): Ref | null {
  const p = s.split('-');
  if (p[0] === 'journey' && +p[1] >= 1 && +p[1] < 1e6) return journeyRef(+p[1] | 0);
  if (p[0] === 'daily' && /^\d{8}$/.test(p[1] ?? '')) return dailyRef(`${p[1].slice(0, 4)}-${p[1].slice(4, 6)}-${p[1].slice(6)}`);
  if (p[0] === 'free' && KINDS.includes(p[1] as Kind) && /^[0-4]$/.test(p[2] ?? '') && /^[0-9a-z]{1,7}$/.test(p[3] ?? '') && /^\d{0,2}$/.test(p[4] ?? '')) return p[5] === 'c' ? coreRef(+p[2], parseInt(p[3], 36)) : freeRef(p[1] as Kind, +p[2], +(p[4] ?? 0) & 63, parseInt(p[3], 36));
  return null;
}
