import { VERSION } from './changelog.ts';
import { SONG_IDS } from './audio.ts';
/** 設定頁的新選項；預設值在 fresh() */
export interface Prefs {
  /** 換歌：每關、每三關、隨機、不換 */ tune: 'each' | 'three' | 'random' | 'keep';
  np: boolean; combo: boolean; clock: boolean; faceText: boolean;
  /** 轉動靈敏度 0.5～2 */ sense: number; glide: boolean; /** 按住多久算預覽 */ hold: 'short' | 'mid' | 'long'; /** 點兩下才放箭 */ twice: boolean;
  /** 背面的箭有多明顯 */ glass: 'dim' | 'mid' | 'clear'; quality: 'auto' | 'save' | 'max'; awake: boolean;
  autoNext: boolean; autoTurn: boolean; askRestart: boolean; pace: 'slow' | 'mid' | 'fast';
}
export interface Settings extends Prefs { music: number; sfx: number; haptic: boolean; theme: string; lang: 'zh' | 'en'; calm: boolean; zen: boolean; bg: 'geo' | 'scene' | 'dots' | 'halo' | 'off'; skin: string; /** 舊版的固定單曲；新版只用 auto，歌單在 songs */ song: string; pack: 'orig' | 'remix' | 'mix'; /** 進輪播的歌 */ songs: string[]; /** 歌單對應的曲目版本，換過曲目才知道要不要補新歌 */ set?: number; keys: Record<string, string> }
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
export const PREFS: Prefs = { tune: 'each', np: true, combo: true, clock: false, faceText: true, sense: 1, glide: true, hold: 'mid', twice: false, glass: 'mid', quality: 'auto', awake: true, autoNext: false, autoTurn: true, askRestart: true, pace: 'mid' };
const fresh = (): Data => ({
  v: 1, next: 1, stars: {}, daily: {}, save: null, seen: {}, total: 0, medals: {},
  stats: { flawless: 0, chain: 0, faces: 0, volley: 0, reverses: 0, keys: 0, pairs: 0, bends: 0, rush: 0, cubes: 0, gold: 0, guests: 0, logo: 0, dizzy: 0, hits: 0, boss: 0, boss3: 0, clears: 0, ms: 0, bossMs: 0 },
  settings: {
    ...PREFS, music: 0.7, sfx: 0.8, haptic: true, theme: 'auto', zen: false, bg: 'scene', skin: 'round', song: 'auto', pack: 'orig', songs: [...SONG_IDS], keys: {},
    lang: /^zh/i.test(navigator.language) ? 'zh' : 'en',
    calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  },
});
function load(): Data {
  const f = fresh();
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!d) return { ...f, ver: VERSION }; // 第一次來的人沒有「還沒看的更新」
    if (typeof d?.settings?.bg === 'boolean') d.settings.bg = d.settings.bg ? 'scene' : 'off'; // 舊版只有開關
    // 以前沒記通關數，用留下的星星回推
    if (d?.stats && d.stats.clears === undefined) d.stats.clears = Object.keys(d.stars ?? {}).length + Object.keys(d.daily ?? {}).length + (d.stats.boss ?? 0);
    if (d?.v === 1) return { ...f, ...d, settings: { ...f.settings, ...d.settings }, stats: { ...f.stats, ...d.stats } };
  } catch { /* 無痕模式或資料毀損：從頭開始 */ }
  return f;
}
export const data = load();
/** 備份碼：整份存檔的 JSON */
export const backup = () => JSON.stringify(data);
/** 還原備份；格式不對或夾帶標籤字元就拒絕 */
export function restore(text: string): boolean {
  const ok = (x: unknown): boolean => typeof x === 'string' ? !/[<>&"'`]/.test(x) : x && typeof x === 'object' ? Object.entries(x).every(([k, v]) => ok(k) && ok(v)) : true;
  // 形狀要跟新存檔一樣：同一個欄位的型別不能變
  const like = (a: unknown, b: unknown) => a === undefined || b === null || (typeof a === typeof b && Array.isArray(a) === Array.isArray(b) && (a !== null));
  try {
    const d = JSON.parse(text.trim()), f = fresh();
    if (d?.v !== 1 || !ok(d) || !Object.entries(f).every(([k, v]) => like(d[k], v)) || !Object.entries(f.settings).every(([k, v]) => like(d.settings?.[k], v)) || !Object.entries(f.stats).every(([k, v]) => like(d.stats?.[k], v))) return false;
    Object.assign(data, { ...f, ...d, settings: { ...f.settings, ...d.settings }, stats: { ...f.stats, ...d.stats } }); persist(); return true;
  } catch { return false; }
}
export function persist() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* 寫不進去就只留在記憶體 */ } }
export function wipe() { Object.assign(data, fresh(), { settings: data.settings }); persist(); }
