import type { Spec } from './gen.ts';
import type { Shape } from './topo.ts';
import { MASKS } from './masks.ts';
import { hash, rng } from './rng.ts';

export type Kind = 'flat' | 'pic' | 'cube' | 'fold';
export const KINDS: Kind[] = ['cube', 'fold', 'flat', 'pic'];
export const CHAPTER = 10;

const SHAPES = Object.keys(MASKS);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 玩法變化。一局只開一種，每種只有一條規則；每日與衝刺都是經典玩法，旅程第二章起偶爾抽到一種 */
export const MOD = { lock: 1, pair: 2, turn: 4, volley: 8, reverse: 16, boss: 32 } as const;
export type Mod = keyof typeof MOD;
export const MODS = Object.keys(MOD) as Mod[];
/** 關卡內容改版時加一：舊存檔的箭編號對不上，必須作廢 */
export const GEN = 3;
/** 前幾關挑過的種子：開場正面就有三、四支能走，一直點到第一次沒得走，剛好學轉動。改了產生器要重挑 */
const FIRST: Record<number, number> = { 1: 29, 2: 524, 3: 463, 4: 1042 };
/** 每種玩法第一次出現的關卡：都在普通方塊上，由簡單的開始。其餘照抽籤 */
const DEBUT: Record<number, number> = { 11: MOD.lock, 17: MOD.pair, 24: MOD.turn };
/** 連動的配對方式後來改過，旅程又改過幾關；只有內容真的變了的關卡，玩到一半的舊進度才作廢 */
export const genOf = (r: { mods: number; mode?: string; n?: number }) => (r.mode === 'journey' && (FIRST[r.n!] || DEBUT[r.n!]) ? 6 : r.mode === 'journey' && r.mods ? 5 : r.mods & MOD.pair ? 4 : GEN);

/** x：0 入門 .. 1 極限 */
export function makeSpec(kind: Kind, x: number, seed: number, mods = 0): Spec {
  const r = rng(seed ^ 0x9e3779b9);
  const hard = Math.min(1, lerp(0.2, 1, x) + (r() - 0.5) * 0.12);
  const bend = 0.25 + r() * 0.45;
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
  }
  if (mods & MOD.boss) {
    const sizes = x < 0.25 ? [4, 2] : x < 0.5 ? [5, 3] : x < 0.8 ? [6, 4] : [6, 4, 2], n = sizes[0];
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

/** 旅程的曲線：每十關一章，章內鋸齒爬升，第 10 關是大關，下一章開頭放鬆。 */
export function journeyKind(n: number): Kind {
  const i = (n - 1) % CHAPTER, ch = Math.floor((n - 1) / CHAPTER);
  if (ch === 0) return 'cube';
  // 主角永遠是正方體；每章只有一關平面當喘息
  return (['cube', 'cube', 'fold', 'cube', 'fold', ch % 2 ? 'pic' : 'flat', 'cube', 'fold', 'cube', 'fold'] as Kind[])[i];
}

export function journeyX(n: number): number {
  const i = (n - 1) % CHAPTER, ch = Math.floor((n - 1) / CHAPTER);
  const base = 1 - Math.exp(-ch * 0.3);
  const saw = [0, 0.05, 0.09, 0.05, 0.13, 0.08, 0.17, 0.12, 0.2, 0.3][i];
  return Math.min(1, base * 0.74 + saw * (ch ? 1 : 0.9));
}

export function specFor(ref: Ref): Spec {
  if (ref.mode === 'journey') {
    if (ref.n === 1) return { shape: { kind: 'box', a: 2, b: 2, c: 2 }, wrap: 0, len: [2, 4], bend: 0.2, hard: 0.1, locks: 0, links: 0, turns: 0, seed: FIRST[1] };
    return makeSpec(ref.kind, journeyX(ref.n), FIRST[ref.n] ?? hash('journey' + ref.n), ref.mods);
  }
  if (ref.mode === 'daily') return makeSpec(ref.kind, 0.62, ref.seed, ref.mods);
  if (ref.mode === 'rush') return makeSpec(ref.kind, Math.min(0.5, ref.n * 0.045), hash(`rush${ref.seed}-${ref.n}`), ref.mods);
  return makeSpec(ref.kind, [0.12, 0.38, 0.68, 1][ref.diff], ref.seed, ref.mods);
}

/** 旅程第 n 關的玩法：由關卡編號抽，同一關每次都一樣。第一章全是經典；之後約四分之一有變化，大關一半是 Boss */
export function journeyMods(n: number): number {
  if (n <= CHAPTER) return 0;
  if (DEBUT[n]) return DEBUT[n];
  const roll = rng(hash('mode' + n)), a = roll();
  if (n % CHAPTER === 0) return a < 0.5 ? MOD.boss : 0;
  return a < 0.27 ? [MOD.lock, MOD.pair, MOD.turn, MOD.volley, MOD.reverse][(roll() * 5) | 0] : 0;
}
export const journeyRef = (n: number): Ref => { const mods = journeyMods(n); return { mode: 'journey', n, kind: mods === MOD.boss ? 'cube' : journeyKind(n), diff: 0, seed: 0, mods }; };
/** 限時衝刺的第 n 顆方塊（0 起算） */
export const rushRef = (seed: number, n: number): Ref => ({ mode: 'rush', n, seed, diff: 0, kind: n > 3 && n % 3 === 0 ? 'fold' : 'cube', mods: 0 });

export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dailyRef(key = dayKey()): Ref {
  const seed = hash('daily' + key);
  const [y, m, d] = key.split('-').map(Number);
  return { mode: 'daily', n: Number(key.replaceAll('-', '')), kind: KINDS[Math.floor(Date.UTC(y, m - 1, d) / 864e5) % 2], diff: 2, seed, mods: 0 };
}
export const freeRef = (kind: Kind, diff: number, mods = 0, seed = (Math.random() * 2 ** 31) | 0): Ref => ({ mode: 'free', n: 0, kind, diff, seed, mods });

export const refKey = (r: Ref) => (r.mode === 'free' ? `free-${r.kind}-${r.diff}-${r.seed.toString(36)}-${r.mods}` : `${r.mode}-${r.n}`);
export function parseRef(s: string): Ref | null {
  const p = s.split('-');
  if (p[0] === 'journey' && +p[1] >= 1 && +p[1] < 1e6) return journeyRef(+p[1] | 0);
  if (p[0] === 'daily' && /^\d{8}$/.test(p[1] ?? '')) return dailyRef(`${p[1].slice(0, 4)}-${p[1].slice(4, 6)}-${p[1].slice(6)}`);
  if (p[0] === 'free' && KINDS.includes(p[1] as Kind) && /^[0-3]$/.test(p[2] ?? '') && /^[0-9a-z]{1,7}$/.test(p[3] ?? '') && /^\d{0,2}$/.test(p[4] ?? '')) return freeRef(p[1] as Kind, +p[2], +(p[4] ?? 0) & 63, parseInt(p[3], 36));
  return null;
}
