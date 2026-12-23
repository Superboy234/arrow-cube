import type { Data } from './store.ts';
type D = Data & { streak: number };
export interface Medal { id: string; icon: 'go' | 'star' | 'volley' | 'reverse' | 'cube' | 'key' | 'link' | 'bend' | 'clock' | 'bolt' | 'gem' | 'day' | 'flag' | 'gold'; goal: number; now(d: D): number; /** 達成前只顯示問號 */ secret?: boolean }
const bits = (n: number) => { let k = 0; for (; n; n &= n - 1) k++; return k; };
/** 名稱與說明在 i18n：a_<id>、a_<id>D */
export const MEDALS: Medal[] = [
  { id: 'first', icon: 'go', goal: 1, now: d => d.total }, { id: 'k1', icon: 'go', goal: 100, now: d => d.total }, { id: 'k2', icon: 'go', goal: 1000, now: d => d.total },
  { id: 'clean', icon: 'star', goal: 1, now: d => d.stats.flawless }, { id: 'clean10', icon: 'star', goal: 10, now: d => d.stats.flawless },
  { id: 'chain', icon: 'volley', goal: 8, now: d => d.stats.chain }, { id: 'chain2', icon: 'volley', goal: 15, now: d => d.stats.chain },
  { id: 'volley', icon: 'volley', goal: 6, now: d => d.stats.volley }, { id: 'rev', icon: 'reverse', goal: 10, now: d => d.stats.reverses },
  { id: 'face', icon: 'cube', goal: 50, now: d => d.stats.faces }, { id: 'key', icon: 'key', goal: 10, now: d => d.stats.keys },
  { id: 'pair', icon: 'link', goal: 10, now: d => d.stats.pairs }, { id: 'bend', icon: 'bend', goal: 30, now: d => d.stats.bends },
  { id: 'rush', icon: 'clock', goal: 80, now: d => d.stats.rush }, { id: 'rush2', icon: 'clock', goal: 200, now: d => d.stats.rush },
  { id: 'hits', icon: 'bolt', goal: 10, now: d => d.stats.hits }, { id: 'hits2', icon: 'bolt', goal: 30, now: d => d.stats.hits },
  { id: 'boss', icon: 'gem', goal: 1, now: d => d.stats.boss }, { id: 'boss3', icon: 'gem', goal: 1, now: d => d.stats.boss3 },
  { id: 'day', icon: 'day', goal: 7, now: d => d.streak }, { id: 'far', icon: 'flag', goal: 31, now: d => d.next },
  { id: 'gold', icon: 'gold', goal: 1, now: d => d.stats.gold, secret: true }, { id: 'guest', icon: 'gold', goal: 1, now: d => bits(d.stats.guests), secret: true },
  { id: 'guests', icon: 'gold', goal: 5, now: d => bits(d.stats.guests), secret: true }, { id: 'logo', icon: 'gold', goal: 1, now: d => d.stats.logo, secret: true },
  { id: 'dizzy', icon: 'gold', goal: 1, now: d => d.stats.dizzy, secret: true },
];
