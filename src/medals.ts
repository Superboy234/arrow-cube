import type { Data } from './store.ts';
type D = Data & { streak: number };
export interface Medal { id: string; goal: number; now(d: D): number }
/** 名稱與說明在 i18n：a_<id>、a_<id>D */
export const MEDALS: Medal[] = [
  { id: 'first', goal: 1, now: d => d.total }, { id: 'k1', goal: 100, now: d => d.total }, { id: 'k2', goal: 1000, now: d => d.total },
  { id: 'clean', goal: 1, now: d => d.stats.flawless }, { id: 'clean10', goal: 10, now: d => d.stats.flawless },
  { id: 'combo', goal: 10, now: d => d.stats.combo }, { id: 'combo30', goal: 30, now: d => d.stats.combo },
  { id: 'face', goal: 50, now: d => d.stats.faces }, { id: 'pierce', goal: 5, now: d => d.stats.pierces },
  { id: 'pair', goal: 10, now: d => d.stats.pairs }, { id: 'bend', goal: 30, now: d => d.stats.bends }, { id: 'fuse', goal: 15, now: d => d.stats.fuses },
  { id: 'rush', goal: 80, now: d => d.stats.rush }, { id: 'rush2', goal: 200, now: d => d.stats.rush },
  { id: 'day', goal: 7, now: d => d.streak }, { id: 'far', goal: 31, now: d => d.next },
];
