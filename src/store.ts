import { VERSION } from './changelog.ts';
import { SONG_IDS } from './audio.ts';
/** 設定頁的新選項；預設值在 fresh() */
export interface Prefs {
  /** 換歌：每關、每三關、隨機、不換 */ tune: 'each' | 'three' | 'random' | 'keep';
  np: boolean; combo: boolean; clock: boolean; fps: boolean; faceText: boolean;
  /** 轉動靈敏度 0.5～2 */ sense: number; glide: boolean; /** 按住多久算預覽 */ hold: 'short' | 'mid' | 'long'; /** 點兩下才放箭 */ twice: boolean;
  /** 背面的箭有多明顯 */ glass: 'dim' | 'mid' | 'clear'; quality: 'auto' | 'save' | 'max'; awake: boolean;
  autoNext: boolean; autoTurn: boolean; askRestart: boolean; pace: 'slow' | 'mid' | 'fast';
}
/** 四軌音遊的設定：四個鍵（實體鍵位）、流速倍率、聲音延遲與判定偏移（毫秒）、上次選的歌與級數 */
export interface LanePrefs { keys: string[]; /** 箭頭玩法的左、下、上、右滑 */ dirs: string[]; /** 四軌或箭頭 */ style: 'lane' | 'arrow'; speed: number; lag: number; judge: number; song: string; level: number }
/** 四軌音遊的最佳成績：準度（萬分之幾）、最大連擊、1 全連 2 全完美 */
export interface LaneBest { acc: number; combo: number; full: number }
export const LANES: LanePrefs = { keys: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'], dirs: ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'], style: 'lane', speed: 1, lag: 0, judge: 0, song: 'soda', level: 1 };
export interface Settings extends Prefs { lanes: LanePrefs; /** 上次看到的系統「減少動態」 */ sys: boolean; music: number; sfx: number; haptic: boolean; theme: string; lang: 'zh' | 'en'; calm: boolean; zen: boolean; bg: 'geo' | 'scene' | 'dots' | 'halo' | 'off'; skin: string; /** 舊版的固定單曲；新版只用 auto，歌單在 songs */ song: string; pack: 'orig' | 'remix' | 'arr' | 'mix'; /** 進輪播的歌 */ songs: string[]; /** 歌單對應的曲目版本，換過曲目才知道要不要補新歌 */ set?: number; keys: Record<string, string> }
export interface Save { key: string; gone: number[]; failed: number[]; hearts: number; ms: number; hints: number; revived: boolean; gen?: number; energy?: number; tone?: number; combo?: number; gold?: number; /** 核心戰打到第幾段、被震回來幾次 */ block?: number; knocks?: number; eased?: number; /** 極限 Boss 復活後的那一輪、掉過幾顆心 */ round?: number; hurt?: number; /** 最後一次玩是什麼時候；舊存檔沒有 */ at?: number; /** 最長連擊、擋下幾招、被鎖定幾次 */ top?: number; won?: number; met?: number }
export interface Stats { /** 生涯：通關數、遊玩毫秒、最快打贏 Boss 的毫秒（0 為還沒有） */ clears: number; ms: number; bossMs: number; /** 最長連擊、打贏的 Boss、其中三層的 */ hits: number; boss: number; boss3: number; /** 核心戰最高的完美比例 0..100 */ perfect: number; /** 最長連續完美、反擊次數、沒被核心震開、沒掉心、三層沒掉心的場數 */ fine: number; counters: number; steady: number; pure: number; pure3: number; flawless: number; chain: number; faces: number; volley: number; reverses: number; keys: number; pairs: number; bends: number; rush: number; cubes: number; gold: number; /** 見過的稀客，每位一個位元 */ guests: number; logo: number; dizzy: number; /** 隱藏成就：解完標題方塊、解到最裡面、拉下選單、深夜與雪天過關、碰到火球、剩一顆心打贏、看它自己解完、剛好 3:14 */ home: number; doll: number; peek: number; owl: number; white: number; burn: number; last: number; lazy: number; pi: number }
export type SaveMode = 'journey' | 'daily' | 'free';
export interface Data {
  /** 看過更新紀錄的版本 */
  ver?: string;
  v: 1; next: number; stars: Record<string, number>;
  daily: Record<string, { stars: number; ms: number }>;
  /** 每種模式各留一局沒玩完的 */ saves: Partial<Record<SaveMode, Save>>; /** 旅程玩到一半又去玩別關：原本那局先收在這 */ aside?: Save; seen: Record<string, 1>; settings: Settings; /** 鍵是「曲目:級數」 */ lanes: Record<string, LaneBest>; total: number; stats: Stats; medals: Record<string, 1>;
}
const KEY = 'arrow-cube';
export const PREFS: Prefs = { tune: 'each', np: true, combo: true, clock: false, fps: false, faceText: true, sense: 1, glide: true, hold: 'mid', twice: false, glass: 'mid', quality: 'auto', awake: true, autoNext: false, autoTurn: true, askRestart: true, pace: 'mid' };
const fresh = (): Data => ({
  v: 1, next: 1, stars: {}, daily: {}, saves: {}, seen: {}, total: 0, medals: {}, lanes: {},
  stats: { flawless: 0, chain: 0, faces: 0, volley: 0, reverses: 0, keys: 0, pairs: 0, bends: 0, rush: 0, cubes: 0, gold: 0, guests: 0, logo: 0, dizzy: 0, home: 0, doll: 0, peek: 0, owl: 0, white: 0, burn: 0, last: 0, lazy: 0, pi: 0, hits: 0, boss: 0, boss3: 0, perfect: 0, fine: 0, counters: 0, steady: 0, pure: 0, pure3: 0, clears: 0, ms: 0, bossMs: 0 },
  settings: {
    ...PREFS, lanes: { ...LANES, keys: [...LANES.keys], dirs: [...LANES.dirs] }, sys: false, music: 0.7, sfx: 0.8, haptic: true, theme: 'auto', zen: false, bg: 'scene', skin: 'round', song: 'auto', pack: 'orig', songs: [...SONG_IDS], keys: {},
    lang: /^zh/i.test(navigator.language) ? 'zh' : 'en',
    calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
  },
});
type Obj = Record<string, unknown>;
const obj = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x), num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x), nums = (x: unknown) => Array.isArray(x) && x.every(num);
const same = (a: unknown, b: unknown) => (typeof b === 'number' ? num(a) : typeof a === typeof b && Array.isArray(a) === Array.isArray(b) && a !== null);
/** 型別對的才收，壞掉的欄位換回預設；不認得的欄位留著，新舊版混用才不會掉東西 */
const fill = <T extends object>(d: unknown, f: T): T => { const o = { ...(obj(d) ? d : {}) } as Obj; for (const [k, v] of Object.entries(f)) if (!same(o[k], v)) o[k] = v; return o as T; };
const keep = <T>(d: unknown, ok: (x: unknown) => boolean) => Object.fromEntries(Object.entries(obj(d) ? d : {}).filter(([, v]) => ok(v))) as Record<string, T>;
const isSave = (x: unknown) => obj(x) && typeof x.key === 'string' && nums(x.gone) && nums(x.failed) && num(x.hearts) && num(x.ms);
const four = (x: string[]) => x.length === 4 && new Set(x).size === 4 && x.every(k => typeof k === 'string' && k);
const isBest = (x: unknown) => obj(x) && num(x.acc) && num(x.combo) && num(x.full);
/** 兩份成績各項取好的 */
export const better = (a: LaneBest | undefined, b: LaneBest): LaneBest => (a ? { acc: Math.max(a.acc, b.acc), combo: Math.max(a.combo, b.combo), full: Math.max(a.full, b.full) } : b);
/** 任何來源的存檔都從這裡進來：舊格式搬成新的，壞的欄位換掉。整份認不得就回 null */
export function clean(d: unknown): Data | null {
  if (!obj(d) || d.v !== 1) return null;
  const f = fresh(), o = fill(d, f), set = { ...(obj(d.settings) ? d.settings : {}) }, st = { ...(obj(d.stats) ? d.stats : {}) };
  if (typeof set.bg === 'boolean') set.bg = set.bg ? 'scene' : 'off'; // 舊版只有開關
  o.settings = fill(set, f.settings); o.settings.songs = o.settings.songs.filter(x => typeof x === 'string');
  const ln = o.settings.lanes = fill(o.settings.lanes, f.settings.lanes), lim = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
  if (!four(ln.keys)) ln.keys = [...LANES.keys];
  if (!four(ln.dirs) || ln.dirs.some(k => ln.keys.includes(k))) ln.dirs = LANES.dirs.map((k, i) => (ln.keys.includes(k) ? ['Numpad4', 'Numpad2', 'Numpad8', 'Numpad6'][i] : k)); // 有人把方向鍵設成軌道，那幾個方向改用數字鍵盤
  if (ln.style !== 'arrow') ln.style = 'lane';
  ln.speed = lim(ln.speed, 0.5, 2); ln.lag = lim(ln.lag, -100, 400); ln.judge = lim(ln.judge, -150, 150); ln.level = lim(Math.round(ln.level), 0, 7);
  o.lanes = keep<LaneBest>(d.lanes, isBest);
  o.stars = keep(d.stars, num); o.daily = keep(d.daily, x => obj(x) && num(x.stars) && num(x.ms)); o.seen = keep(d.seen, Boolean); o.medals = keep(d.medals, Boolean);
  // 以前沒記通關數，用留下的星星回推
  if (obj(d.stats) && st.clears === undefined) st.clears = Object.keys(o.stars).length + Object.keys(o.daily).length + (num(st.boss) ? st.boss : 0);
  o.stats = fill(st, f.stats); o.next = Math.max(1, Math.floor(o.next)); o.saves = keep<Save>(d.saves, isSave);
  // 舊版只有一格
  const old = (d as Obj).save as Save; if (isSave(old)) { const m = old.key.split('-')[0] as SaveMode; if (['journey', 'daily', 'free'].includes(m)) o.saves[m] ??= old; }
  delete (o as unknown as Obj).save; if (isSave(d.aside)) o.aside = d.aside as Save; else delete o.aside;
  for (const s of [...Object.values(o.saves), o.aside]) if (s && s.at !== undefined && !num(s.at)) delete s.at; return o;
}
const read = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
/** 每寫一次加一，前半是世代：清除或還原時換新的，別的分頁看到世代不同就整份採用 */
const revOf = () => { try { return localStorage.getItem(KEY + '-rev') ?? ''; } catch { return ''; } };
let rev = revOf();
function load(): Data {
  const raw = read(); if (!raw) return { ...fresh(), ver: VERSION }; // 第一次來的人沒有「還沒看的更新」
  let d: Data | null = null; try { d = clean(JSON.parse(raw)); } catch { /* 下面處理 */ }
  if (!d) try { localStorage.setItem(KEY + '-bad', raw); } catch { /* 存不下就算了 */ } // 讀不懂的原文留一份，免得下次寫入就蓋掉
  return d ?? fresh();
}
export const data = load();
/** 存下（s）或刪掉（null）某一局。只動自己那局：別的旅程關卡玩到一半的先收到 aside，這局刪掉後再放回來 */
export function putSave(m: SaveMode, key: string, s: Save | null) {
  const old = data.saves[m];
  if (s) { if (m === 'journey' && old && old.key !== key) data.aside = old; data.saves[m] = s; if (data.aside?.key === key) delete data.aside; return; }
  if (old?.key === key) delete data.saves[m]; if (data.aside?.key === key) delete data.aside;
  if (data.aside && !data.saves.journey) { data.saves.journey = data.aside; delete data.aside; }
}
/** 要玩的正是收起來的那局：拿出來，跟現在那局對調 */
export function takeAside(key: string) { const a = data.aside; if (a?.key !== key) return; data.aside = data.saves.journey; if (!data.aside) delete data.aside; data.saves.journey = a; }
/** 這些裡面最近玩的；都沒有時間（舊存檔）就取排最前面的 */
export const newest = (list: (Save | null | undefined)[]) => list.reduce<Save | null>((a, b) => (b && (!a || (b.at ?? 0) > (a.at ?? 0)) ? b : a), null);
/** 上次跟別的分頁對過是什麼時候 */
let seenAt = Date.now();
/** 別的分頁寫過新進度就併進來：通關、星星、成就取好的那份，設定以這一頁為準。有併到才回 true */
export function sync(): boolean {
  const now = revOf(); if (now === rev) return false;
  let d: Data | null = null; try { d = clean(JSON.parse(read() ?? 'null')); } catch { /* 對方寫壞了就不理 */ }
  const other = now.split(':')[0] !== rev.split(':')[0]; rev = now; if (!d) return false;
  const since = seenAt; seenAt = Date.now();
  if (other) { delete data.aside; const set = Object.assign(data.settings, d.settings); Object.assign(data, d, { settings: set }); return true; } // 設定要留在同一個物件，外面都拿著它
  data.next = Math.max(data.next, d.next); data.total = Math.max(data.total, d.total);
  for (const k of Object.keys(data.stats) as (keyof Stats)[]) { const a = data.stats[k], b = d.stats[k]; data.stats[k] = k === 'bossMs' ? (a && b ? Math.min(a, b) : a || b) : Math.max(a, b); }
  for (const [k, v] of Object.entries(d.stars)) data.stars[k] = Math.max(v, data.stars[k] ?? 0);
  for (const [k, v] of Object.entries(d.daily)) { const a = data.daily[k]; if (!a || v.stars > a.stars || (v.stars === a.stars && v.ms < a.ms)) data.daily[k] = v; }
  for (const [k, v] of Object.entries(d.lanes)) data.lanes[k] = better(data.lanes[k], v);
  // 別的分頁在這之後才玩的那局比較新，留它的
  for (const [m, s] of Object.entries(d.saves) as [SaveMode, Save][]) if ((s.at ?? 0) > Math.max(since, data.saves[m]?.at ?? 0)) data.saves[m] = s;
  // 上次對過之後這頁沒再動的局，以磁碟為準：那邊過關了，這裡就不該還能續玩
  for (const [m, s] of Object.entries(data.saves) as [SaveMode, Save][]) if ((s.at ?? 0) <= since) { const o = d.saves[m]; if (o) data.saves[m] = o; else delete data.saves[m]; }
  if (data.aside && (data.aside.at ?? 0) <= since && ![d.aside?.key, d.saves.journey?.key].includes(data.aside.key)) delete data.aside;
  Object.assign(data.medals, d.medals); Object.assign(data.seen, d.seen); return true;
}
/** 瀏覽器不讓存檔（無痕模式、空間滿了） */
let stuck = false; export const noDisk = () => stuck;
try { localStorage.setItem(KEY + '-rev', rev); } catch { stuck = true; }
function write(era = rev.split(':')[0]) {
  try { const n = `${era}:${(+rev.split(':')[1] || 0) + 1}`; localStorage.setItem(KEY, JSON.stringify(data)); localStorage.setItem(KEY + '-rev', n); rev = n; stuck = false; } catch { stuck = true; /* 只留在記憶體，首頁會說 */ }
}
export function persist() { sync(); write(); }
const era = () => Math.random().toString(36).slice(2, 8);
/** 備份碼：整份存檔的 JSON */
export const backup = () => JSON.stringify(data);
/** 還原備份；格式不對或夾帶標籤字元就拒絕 */
export function restore(text: string): boolean {
  const ok = (x: unknown): boolean => typeof x === 'string' ? !/[<>&"'`]/.test(x) : x && typeof x === 'object' ? Object.entries(x).every(([k, v]) => ok(k) && ok(v)) : true;
  // 形狀要跟新存檔一樣：同一個欄位的型別不能變
  const like = (a: unknown, b: unknown) => a === undefined || same(a, b);
  try {
    const d = JSON.parse(text.trim()), f = fresh(), c = clean(d);
    if (!c || !ok(d) || !Object.entries(f).every(([k, v]) => like(d[k], v)) || !Object.entries(f.settings).every(([k, v]) => like(d.settings?.[k], v) || k === 'bg') || !Object.entries(f.stats).every(([k, v]) => like(d.stats?.[k], v))) return false;
    delete data.aside; Object.assign(data, c); write(era()); return true;
  } catch { return false; }
}
export function wipe() { delete data.aside; Object.assign(data, fresh(), { settings: data.settings }); write(era()); }
