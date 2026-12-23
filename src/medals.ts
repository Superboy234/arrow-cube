import type { Data } from './store.ts';
type D = Data & { streak: number };
export interface Medal { id: string; goal: number; now(d: D): number; /** 達成前只顯示問號 */ secret?: boolean }
const bits = (n: number) => { let k = 0; for (; n; n &= n - 1) k++; return k; };
/** 名稱與說明在 i18n：a_<id>、a_<id>D */
export const MEDALS: Medal[] = [
  { id: 'first', goal: 1, now: d => d.total }, { id: 'k1', goal: 100, now: d => d.total }, { id: 'k2', goal: 1000, now: d => d.total },
  { id: 'clean', goal: 1, now: d => d.stats.flawless }, { id: 'clean10', goal: 10, now: d => d.stats.flawless },
  { id: 'chain', goal: 8, now: d => d.stats.chain }, { id: 'chain2', goal: 15, now: d => d.stats.chain },
  { id: 'volley', goal: 6, now: d => d.stats.volley }, { id: 'rev', goal: 10, now: d => d.stats.reverses },
  { id: 'face', goal: 50, now: d => d.stats.faces }, { id: 'key', goal: 10, now: d => d.stats.keys },
  { id: 'pair', goal: 10, now: d => d.stats.pairs }, { id: 'bend', goal: 30, now: d => d.stats.bends },
  { id: 'rush', goal: 80, now: d => d.stats.rush }, { id: 'rush2', goal: 200, now: d => d.stats.rush },
  { id: 'hits', goal: 10, now: d => d.stats.hits }, { id: 'hits2', goal: 30, now: d => d.stats.hits },
  { id: 'boss', goal: 1, now: d => d.stats.boss }, { id: 'boss3', goal: 1, now: d => d.stats.boss3 },
  { id: 'day', goal: 7, now: d => d.streak }, { id: 'far', goal: 31, now: d => d.next },
  { id: 'gold', goal: 1, now: d => d.stats.gold, secret: true }, { id: 'guest', goal: 1, now: d => bits(d.stats.guests), secret: true },
  { id: 'guests', goal: 5, now: d => bits(d.stats.guests), secret: true }, { id: 'logo', goal: 1, now: d => d.stats.logo, secret: true },
  { id: 'dizzy', goal: 1, now: d => d.stats.dizzy, secret: true },
];
