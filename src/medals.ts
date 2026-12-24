import type { Data } from './store.ts';
type D = Data & { streak: number };
export interface Medal { id: string; icon: 'go' | 'star' | 'volley' | 'reverse' | 'cube' | 'key' | 'link' | 'bend' | 'clock' | 'bolt' | 'gem' | 'day' | 'flag' | 'gold'; goal: number; now(d: D): number; /** 達成前只顯示問號 */ secret?: boolean; /** 難度：2 金、3 傳說，外觀不同 */ tier?: 2 | 3 }
const bits = (n: number) => { let k = 0; for (; n; n &= n - 1) k++; return k; };
/** 名稱與說明在 i18n：a_<id>、a_<id>D */
export const MEDALS: Medal[] = [
  { id: 'free', icon: 'gold', goal: 1, now: d => d.seen.free ?? 0 }, // 放置遊戲的老梗：第一個升級不用錢，打開成就頁就送
  { id: 'first', icon: 'go', goal: 1, now: d => d.total }, { id: 'k1', icon: 'go', goal: 100, now: d => d.total }, { id: 'k2', icon: 'go', goal: 1000, now: d => d.total },
  { id: 'clean', icon: 'star', goal: 1, now: d => d.stats.flawless }, { id: 'clean10', icon: 'star', goal: 10, now: d => d.stats.flawless },
  { id: 'chain', icon: 'volley', goal: 8, now: d => d.stats.chain }, { id: 'chain2', icon: 'volley', goal: 15, now: d => d.stats.chain, tier: 2 },
  { id: 'volley', icon: 'volley', goal: 6, now: d => d.stats.volley }, { id: 'rev', icon: 'reverse', goal: 10, now: d => d.stats.reverses },
  { id: 'face', icon: 'cube', goal: 50, now: d => d.stats.faces }, { id: 'key', icon: 'key', goal: 10, now: d => d.stats.keys },
  { id: 'pair', icon: 'link', goal: 10, now: d => d.stats.pairs }, { id: 'bend', icon: 'bend', goal: 30, now: d => d.stats.bends },
  { id: 'rush', icon: 'clock', goal: 80, now: d => d.stats.rush }, { id: 'rush2', icon: 'clock', goal: 200, now: d => d.stats.rush, tier: 2 },
  { id: 'hits', icon: 'bolt', goal: 10, now: d => d.stats.hits }, { id: 'hits2', icon: 'bolt', goal: 30, now: d => d.stats.hits },
  { id: 'boss', icon: 'gem', goal: 1, now: d => d.stats.boss }, { id: 'boss3', icon: 'gem', goal: 1, now: d => d.stats.boss3, tier: 2 },
  { id: 'day', icon: 'day', goal: 7, now: d => d.streak }, { id: 'far', icon: 'flag', goal: 31, now: d => d.next },
  { id: 'counter', icon: 'bolt', goal: 20, now: d => d.stats.counters }, { id: 'boss10', icon: 'gem', goal: 10, now: d => d.stats.boss, tier: 2 },
  { id: 'steady', icon: 'gem', goal: 1, now: d => d.stats.steady, tier: 2 }, { id: 'pure', icon: 'star', goal: 1, now: d => d.stats.pure, tier: 2 },
  { id: 'fine', icon: 'star', goal: 50, now: d => d.stats.fine, tier: 2 }, { id: 'hits3', icon: 'bolt', goal: 100, now: d => d.stats.hits, tier: 2 },
  { id: 'k3', icon: 'go', goal: 10000, now: d => d.total, tier: 2 }, { id: 'clean50', icon: 'star', goal: 50, now: d => d.stats.flawless, tier: 2 }, { id: 'far2', icon: 'flag', goal: 101, now: d => d.next, tier: 2 }, { id: 'far3', icon: 'flag', goal: 201, now: d => d.next, tier: 3 },
  { id: 'fine2', icon: 'star', goal: 150, now: d => d.stats.fine, tier: 3 }, { id: 'perf', icon: 'gem', goal: 95, now: d => d.stats.perfect, tier: 3 }, { id: 'hits4', icon: 'bolt', goal: 300, now: d => d.stats.hits, tier: 3 },
  { id: 'pure3', icon: 'gem', goal: 1, now: d => d.stats.pure3, tier: 3 }, { id: 'rush3', icon: 'clock', goal: 400, now: d => d.stats.rush, tier: 3 }, { id: 'day2', icon: 'day', goal: 30, now: d => d.streak, tier: 3 },
  { id: 'gold', icon: 'gold', goal: 1, now: d => d.stats.gold, secret: true }, { id: 'guest', icon: 'gold', goal: 1, now: d => bits(d.stats.guests), secret: true },
  { id: 'guests', icon: 'gold', goal: 5, now: d => bits(d.stats.guests), secret: true }, { id: 'logo', icon: 'gold', goal: 1, now: d => d.stats.logo, secret: true },
  { id: 'dizzy', icon: 'gold', goal: 1, now: d => d.stats.dizzy, secret: true },
  { id: 'home', icon: 'gold', goal: 1, now: d => d.stats.home, secret: true },
  { id: 'doll', icon: 'gold', goal: 1, now: d => d.stats.doll, secret: true },
  { id: 'peek', icon: 'gold', goal: 1, now: d => d.stats.peek, secret: true },
  { id: 'owl', icon: 'gold', goal: 1, now: d => d.stats.owl, secret: true },
  { id: 'white', icon: 'gold', goal: 1, now: d => d.stats.white, secret: true },
  { id: 'burn', icon: 'gold', goal: 10, now: d => d.stats.burn, secret: true },
  { id: 'last', icon: 'gold', goal: 1, now: d => d.stats.last, secret: true },
  { id: 'lazy', icon: 'gold', goal: 3, now: d => d.stats.lazy, secret: true },
  { id: 'pi', icon: 'gold', goal: 1, now: d => d.stats.pi, secret: true },
];
