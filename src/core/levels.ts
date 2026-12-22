import type { Spec } from './gen.ts';
import type { Shape } from './topo.ts';
import { MASKS } from './masks.ts';
import { hash, rng } from './rng.ts';

export type Kind = 'flat' | 'pic' | 'cube' | 'fold';
export const KINDS: Kind[] = ['flat', 'pic', 'cube', 'fold'];
export const CHAPTER = 10;

const SHAPES = Object.keys(MASKS);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** x：0 入門 .. 1 極限 */
export function makeSpec(kind: Kind, x: number, seed: number, locks = 0): Spec {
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
    const n = lerp(3, 8, x);
    const cut = r();
    const j = (k: number) => Math.max(3, Math.round(n * k));
    shape = cut < 0.58 || x < 0.12 ? { kind: 'box', a: j(1), b: j(1), c: j(1) }
      : cut < 0.8 ? { kind: 'box', a: j(0.78), b: j(1.3), c: j(0.78) }
      : { kind: 'box', a: j(1.14), b: j(0.7), c: j(1.14) };
    len = [2, Math.round(lerp(4, 11, x) + r() * 3)];
  }
  return { shape, wrap: kind === 'fold' ? 1 : 0, len, bend, hard, locks, seed };
}

export interface Ref { mode: 'journey' | 'daily' | 'free'; n: number; kind: Kind; diff: number; seed: number }

/** 旅程的曲線：每十關一章，章內鋸齒爬升，第 10 關是大關，下一章開頭放鬆。 */
export function journeyKind(n: number): Kind {
  if (n <= 4) return 'flat';
  const i = (n - 1) % CHAPTER, ch = Math.floor((n - 1) / CHAPTER);
  if (ch === 0) return (['flat', 'flat', 'flat', 'flat', 'cube', 'flat', 'cube', 'pic', 'flat', 'cube'] as Kind[])[i];
  if (ch === 1) return (['pic', 'cube', 'flat', 'cube', 'fold', 'pic', 'fold', 'cube', 'flat', 'fold'] as Kind[])[i];
  const seq: Kind[] = ['flat', 'cube', 'pic', 'fold', 'cube', 'flat', 'fold', 'pic', 'cube', ch % 2 ? 'fold' : 'cube'];
  return seq[i];
}

export function journeyX(n: number): number {
  const i = (n - 1) % CHAPTER, ch = Math.floor((n - 1) / CHAPTER);
  const base = 1 - Math.exp(-ch * 0.3);
  const saw = [0, 0.05, 0.09, 0.05, 0.13, 0.08, 0.17, 0.12, 0.2, 0.3][i];
  return Math.min(1, base * 0.74 + saw * (ch ? 1 : 0.9));
}

export function specFor(ref: Ref): Spec {
  if (ref.mode === 'journey') {
    if (ref.n === 1) return { shape: { kind: 'flat', w: 4, h: 4 }, wrap: 0, len: [2, 4], bend: 0.2, hard: 0.1, locks: 0, seed: 11 };
    const ch = Math.floor((ref.n - 1) / CHAPTER), i = (ref.n - 1) % CHAPTER;
    const locks = ch >= 2 && (i === 3 || i === 5 || i === 8) ? 0.12 : 0;
    return makeSpec(ref.kind, journeyX(ref.n), hash('journey' + ref.n), locks);
  }
  if (ref.mode === 'daily') return makeSpec(ref.kind, 0.62, ref.seed, 0.06);
  return makeSpec(ref.kind, [0.12, 0.38, 0.68, 1][ref.diff], ref.seed, ref.diff >= 2 ? 0.08 : 0);
}

export const journeyRef = (n: number): Ref => ({ mode: 'journey', n, kind: journeyKind(n), diff: 0, seed: 0 });

export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function dailyRef(key = dayKey()): Ref {
  const seed = hash('daily' + key);
  const [y, m, d] = key.split('-').map(Number);
  return { mode: 'daily', n: Number(key.replaceAll('-', '')), kind: KINDS[Math.floor(Date.UTC(y, m - 1, d) / 864e5) % 4], diff: 2, seed };
}
export const freeRef = (kind: Kind, diff: number, seed = (Math.random() * 2 ** 31) | 0): Ref => ({ mode: 'free', n: 0, kind, diff, seed });

export const refKey = (r: Ref) => (r.mode === 'free' ? `free-${r.kind}-${r.diff}-${r.seed.toString(36)}` : `${r.mode}-${r.n}`);
export function parseRef(s: string): Ref | null {
  const p = s.split('-');
  if (p[0] === 'journey' && +p[1] >= 1 && +p[1] < 1e6) return journeyRef(+p[1] | 0);
  if (p[0] === 'daily' && /^\d{8}$/.test(p[1] ?? '')) return dailyRef(`${p[1].slice(0, 4)}-${p[1].slice(4, 6)}-${p[1].slice(6)}`);
  if (p[0] === 'free' && KINDS.includes(p[1] as Kind) && /^[0-3]$/.test(p[2] ?? '') && /^[0-9a-z]{1,7}$/.test(p[3] ?? '')) return freeRef(p[1] as Kind, +p[2], parseInt(p[3], 36));
  return null;
}
