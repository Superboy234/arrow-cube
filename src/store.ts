import { SONG_IDS } from './audio.ts';
export interface Settings { music: number; sfx: number; haptic: boolean; theme: string; lang: 'zh' | 'en'; calm: boolean; zen: boolean; bg: 'geo' | 'scene' | 'dots' | 'halo' | 'off'; skin: string; /** 舊版的固定單曲；新版只用 auto，歌單在 songs */ song: string; pack: 'orig' | 'remix' | 'mix'; /** 進輪播的歌 */ songs: string[]; /** 歌單對應的曲目版本，換過曲目才知道要不要補新歌 */ set?: number; keys: Record<string, string> }
export interface Save { key: string; gone: number[]; failed: number[]; hearts: number; ms: number; hints: number; revived: boolean; gen?: number; energy?: number; tone?: number; combo?: number; gold?: number }
export interface Stats { /** 生涯：通關數、遊玩毫秒、最快打贏 Boss 的毫秒（0 為還沒有） */ clears: number; ms: number; bossMs: number; /** 最長連擊、打贏的 Boss、其中三層的 */ hits: number; boss: number; boss3: number; flawless: number; chain: number; faces: number; volley: number; reverses: number; keys: number; pairs: number; bends: number; rush: number; cubes: number; gold: number; /** 見過的稀客，每位一個位元 */ guests: number; logo: number; dizzy: number }
export interface Data {
  /** 看過更新紀錄的版本 */
  ver?: string;
  v: 1; next: number; stars: Record<string, number>;
  daily: Record<string, { stars: number; ms: number }>;
  save: Save | null; seen: Record<string, 1>; settings: Settings; total: number; stats: Stats; medals: Record<string, 1>;
}
const KEY = 'arrow-cube';
const fresh = (): Data => ({
  v: 1, next: 1, stars: {}, daily: {}, save: null, seen: {}, total: 0, medals: {},
  stats: { flawless: 0, chain: 0, faces: 0, volley: 0, reverses: 0, keys: 0, pairs: 0, bends: 0, rush: 0, cubes: 0, gold: 0, guests: 0, logo: 0, dizzy: 0, hits: 0, boss: 0, boss3: 0, clears: 0, ms: 0, bossMs: 0 },
  settings: {
    music: 0.7, sfx: 0.8, haptic: true, theme: 'auto', zen: false, bg: 'scene', skin: 'round', song: 'auto', pack: 'orig', songs: [...SONG_IDS], keys: {},
    lang: /^zh/i.test(navigator.language) ? 'zh' : 'en',
    calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  },
});
function load(): Data {
  const f = fresh();
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (typeof d?.settings?.bg === 'boolean') d.settings.bg = d.settings.bg ? 'scene' : 'off'; // 舊版只有開關
    // 以前沒記通關數，用留下的星星回推
    if (d?.stats && d.stats.clears === undefined) d.stats.clears = Object.keys(d.stars ?? {}).length + Object.keys(d.daily ?? {}).length + (d.stats.boss ?? 0);
    if (d?.v === 1) return { ...f, ...d, settings: { ...f.settings, ...d.settings }, stats: { ...f.stats, ...d.stats } };
  } catch { /* 無痕模式或資料毀損：從頭開始 */ }
  return f;
}
export const data = load();
export function persist() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* 寫不進去就只留在記憶體 */ } }
export function wipe() { Object.assign(data, fresh(), { settings: data.settings }); persist(); }
