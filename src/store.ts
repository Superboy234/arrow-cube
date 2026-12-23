export interface Settings { music: number; sfx: number; haptic: boolean; theme: string; lang: 'zh' | 'en'; calm: boolean; zen: boolean }
export interface Save { key: string; gone: number[]; failed: number[]; hearts: number; ms: number; hints: number; revived: boolean }
export interface Data {
  v: 1; next: number; stars: Record<string, number>;
  daily: Record<string, { stars: number; ms: number }>;
  save: Save | null; seen: Record<string, 1>; settings: Settings; total: number;
}
const KEY = 'arrow-cube';
const fresh = (): Data => ({
  v: 1, next: 1, stars: {}, daily: {}, save: null, seen: {}, total: 0,
  settings: {
    music: 0.7, sfx: 0.8, haptic: true, theme: 'auto', zen: false,
    lang: /^zh/i.test(navigator.language) ? 'zh' : 'en',
    calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  },
});
function load(): Data {
  const f = fresh();
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (d?.v === 1) return { ...f, ...d, settings: { ...f.settings, ...d.settings } };
  } catch { /* 無痕模式或資料毀損：從頭開始 */ }
  return f;
}
export const data = load();
export function persist() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* 寫不進去就只留在記憶體 */ } }
export function wipe() { Object.assign(data, fresh(), { settings: data.settings }); persist(); }
