export interface Settings { music: number; sfx: number; haptic: boolean; theme: string; lang: 'zh' | 'en'; calm: boolean; zen: boolean; bg: boolean; skin: string; song: string; keys: Record<string, string> }
export interface Save { key: string; gone: number[]; failed: number[]; hearts: number; ms: number; hints: number; revived: boolean; gen?: number; burnt?: number[]; charge?: number }
export interface Stats { flawless: number; combo: number; faces: number; pierces: number; pairs: number; bends: number; fuses: number; rush: number; cubes: number }
export interface Data {
  v: 1; next: number; stars: Record<string, number>;
  daily: Record<string, { stars: number; ms: number }>;
  save: Save | null; seen: Record<string, 1>; settings: Settings; total: number; stats: Stats; medals: Record<string, 1>;
}
const KEY = 'arrow-cube';
const fresh = (): Data => ({
  v: 1, next: 1, stars: {}, daily: {}, save: null, seen: {}, total: 0, medals: {},
  stats: { flawless: 0, combo: 0, faces: 0, pierces: 0, pairs: 0, bends: 0, fuses: 0, rush: 0, cubes: 0 },
  settings: {
    music: 0.7, sfx: 0.8, haptic: true, theme: 'auto', zen: false, bg: true, skin: 'round', song: 'auto', keys: {},
    lang: /^zh/i.test(navigator.language) ? 'zh' : 'en',
    calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  },
});
function load(): Data {
  const f = fresh();
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (d?.v === 1) return { ...f, ...d, settings: { ...f.settings, ...d.settings }, stats: { ...f.stats, ...d.stats } };
  } catch { /* 無痕模式或資料毀損：從頭開始 */ }
  return f;
}
export const data = load();
export function persist() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* 寫不進去就只留在記憶體 */ } }
export function wipe() { Object.assign(data, fresh(), { settings: data.settings }); persist(); }
