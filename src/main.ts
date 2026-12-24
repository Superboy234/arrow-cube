import './style.css';
import { Stage } from './render/scene.ts';
import { mirror, type Chart } from './core/chart.ts';
import { duelChart, regrown } from './core/duel.ts';
import { Duel } from './rhythm.ts';
import { before, ORBIT, plan, ROWS, type Attack } from './core/assault.ts';
import { burst, Callouts } from './callout.ts';
import { clears } from './core/twist.ts';
import { generate, type Level, type Spec } from './core/gen.ts';
import { backRay, tailDir } from './core/topo.ts';
import { BOSS_EVERY, CHAPTER, coreOnly, coreRef, genOf, KINDS, MOD, MODS, dailyRef, dayKey, freeRef, journeyKind, journeyRef, parseRef, refKey, rushRef, specFor, type Kind, type Ref } from './core/levels.ts';
import { LAIR, THEMES } from './themes.ts';
import { LOG, VERSION } from './changelog.ts';
import { CREDITS } from './credits.ts';
import { BOSS_IDS, Sound, type BossId, type TrackId } from './audio.ts';
import { Music } from './music.ts';
import { LaneGame } from './lanes.ts';
import { onset } from './core/rearrange.ts';
import { Backdrop } from './render/backdrop.ts';
import { Geo, WALLS } from './render/geo.ts';
import { SKINS } from './skins.ts';
import { ACTIONS, actionOf, bind, bindable, keyOf, label, type Action } from './keys.ts';
import { MEDALS } from './medals.ts';
import { Dizzy, GOLD_ODDS, GUEST_ODDS, Guest, snow, Den } from './eggs.ts';
import { haptics, hapticKind } from './haptics.ts';
import { data, noDisk, persist, sync, wipe, backup, restore, LANES, PREFS, newest, putSave, takeAside, type SaveMode } from './store.ts';
import { songName, t, type Key } from './i18n.ts';
import { isReady, prepare, take } from './maker.ts';

const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s)!;
const ui = $('#ui'), canvas = $<HTMLCanvasElement>('#c'), field = $<HTMLLabelElement>('#field'), badges = $('#badges'), live = $('#live'), fpsEl = $('#fps'), swEl = $('#sw');
let raf = 0, nap = 0, idle = false;
const S = data.settings;
const sound = new Sound();
const back = new Backdrop($<HTMLCanvasElement>('#b'));
const geo = new Geo($('#bg')), guest = new Guest($('#bg')), dizzy = new Dizzy();
const fx = $('#fx');
const calls = new Callouts($('#calls .notes'), $('#calls'));
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

let stage: Stage;
try { stage = new Stage(canvas); } catch (e) { document.body.classList.remove('boot'); $('#boot').remove(); ui.innerHTML = `<p style="padding:30vh 24px;text-align:center;font-size:19px">${t('noGl')}</p>`; throw e; }

// ── 圖示 ──
const ic = (d: string, c = 'ic') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  share: 'M12 15V4M8 7.8 12 3.8l4 4M5 12.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6.5', home: 'M4 11.5 12 4.5l8 7M6.5 9.8V19.5h11V9.8', bend: 'M6 20V11a5 5 0 0 1 5-5h7M14 2.2 18.2 6 14 9.8', clock: 'M12 7.5V12l3 2M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16z',
  bolt: 'M13 3.5 6.5 13.5H11L10.5 20.5 17.5 10.5H13z', day: 'M5 6.5h14V20H5zM5 11h14M8.5 4v4M15.5 4v4', flag: 'M6.5 21V4.5h11L14.8 8.6l2.7 4.1h-11', gem: 'M12 3.5 19.5 12 12 20.5 4.5 12zM12 8.5 15.2 12 12 15.5 8.8 12z',
  gear: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5', go: 'M5 12h13M12 5.5 18.5 12 12 18.5', back: 'M15 5l-7 7 7 7', x: 'M6 6l12 12M18 6 6 18',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5.9 1.1.9 1.7h5.4c0-.6.3-1.2.9-1.7A6 6 0 0 0 12 3z', view: 'M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4M12 12h.01',
  redo: 'M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4 4.5v4.2h4.2', heart: 'M12 20.3C5.2 15.6 3 12.4 3 8.9 3 6.2 5.1 4.2 7.6 4.2c1.8 0 3.4 1 4.4 2.6 1-1.6 2.6-2.6 4.4-2.6 2.5 0 4.6 2 4.6 4.7 0 3.5-2.2 6.7-9 11.4z',
  star: 'M12 3.4l2.6 5.5 6 .8-4.4 4.2 1.1 6L12 17l-5.3 2.9 1.1-6L3.4 9.7l6-.8z',
  volley: 'M4 6h11M12 3l3 3-3 3M7 12h13M17 9l3 3-3 3M4 18h11M12 15l3 3-3 3', reverse: 'M20 17H9a5 5 0 0 1 0-10h7M13 3.5 16.5 7 13 10.5', gold: 'M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6z', lock: 'M6.5 11h11v8.5h-11zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', key: 'M12 12.5h8.5M17 12.5V16M20.5 12.5V15M12 12.5a4 4 0 1 1-8 0 4 4 0 0 1 8 0', cup: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3.4 4M17 6h3a3 3 0 0 1-3.4 4M12 14v4M8.5 20h7', link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  flat: 'M4 5h16v14H4zM8 15v-5h7M12.5 7.5 15 10l-2.5 2.5', pic: `M12 20.3C5.2 15.6 3 12.4 3 8.9 3 6.2 5.1 4.2 7.6 4.2c1.8 0 3.4 1 4.4 2.6 1-1.6 2.6-2.6 4.4-2.6 2.5 0 4.6 2 4.6 4.7 0 3.5-2.2 6.7-9 11.4zM12 16v-5M9.8 12.8 12 10.6l2.2 2.2`,
  cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9M6.5 13.5l3 1.7', fold: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9M6.5 14.5l5.5 3 5-2.8M15 14.6l2.2-.1-.8 2',
};
const star = (on: boolean, i = 0) => `<svg class="star ${on ? 'yes' : 'no'}" style="animation-delay:${0.25 + i * 0.22}s" viewBox="0 0 24 24"><path d="${I.star}"/></svg>`;
const clock = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// ── 主題 ──
let theme = THEMES[0];
/** 首頁那顆方塊一邊幾格，開場線框照它畫 */
let lookN = 0;
const homeSize = () => { const r = homeRef(), s = r && specFor(r).shape; return s?.kind === 'box' ? s.a : 5; };
/** 下次開場 HTML 一出來就套用的樣子 */
function keepLook() {
  try { localStorage.setItem('arrow-cube-look', JSON.stringify({ t: t('tagline'), n: lookN = homeSize(), v: Object.fromEntries(['--bg0', '--bg1', '--ink', '--soft', '--accent', '--on', '--face', '--dot', '--disc', '--glow', '--shade', '--empty', '--boot', 'color-scheme'].map(k => [k, document.documentElement.style.getPropertyValue(k)])) })); } catch { /* 下次開場用預設色 */ }
}
function applyTheme(chapter: number, lair = !!g && !g.demo && g.ref.mods === MOD.boss) {
  const base = lair ? LAIR : THEMES.find(x => x.id === S.theme) ?? THEMES[chapter % THEMES.length];
  const r0 = g && !g.demo && !leaving ? g.ref : homeRef(), th = theme = r0?.mods === MOD.volley ? { ...base, arrows: base.vivid } : base;
  const r = document.documentElement.style;
  const v: Record<string, string> = { bg0: th.bg[0], bg1: th.bg[1], face: th.panel ?? th.face, dot: th.dot, ink: th.ink, soft: th.soft, accent: th.accent, on: th.onAccent, bad: th.bad, heart: th.id === 'persimmon' ? '#fff4e0' : th.id === 'harbor' ? '#ff6378' : th.bad, star: th.dark ? th.accent : '#eba417',
    // 別改用 light-dark()：建置時會被改寫成吃不到這裡設的 color-scheme
    glow: th.dark ? th.accent : 'transparent', // 亮色主題的強調色很深，拿來發光會變成一團灰
    shade: th.panel ? `color-mix(in srgb, ${th.panel} 80%, transparent)` : 'transparent', // 柿子的底色偏亮，上下兩條字的後面壓深一點
    danger: th.dark ? 'color-mix(in srgb, var(--bad) 26%, var(--ink))' : th.bad, disc: th.dark ? 'color-mix(in srgb, var(--ink) 13%, var(--face))' : 'var(--face)',
    // 沒拿到的星星、用完的心：亮色主題要往深處混，不然會化在天空裡
    empty: th.dark ? 'color-mix(in srgb, var(--dot) 70%, var(--face))' : 'color-mix(in srgb, var(--dot) 84%, var(--ink))' };
  for (const k in v) r.setProperty('--' + k, v[k]);
  r.colorScheme = th.dark ? 'dark' : 'light';
  $<HTMLMetaElement>('meta[name=theme-color]').content = th.bg[0];
  stage.setTheme(th); back.setTheme(th.id, th); geo.set(S.bg, th);
  keepLook();
}
const chapterOf = (r: Ref) => (r.mode === 'journey' ? Math.floor((r.n - 1) / CHAPTER) : r.mode === 'daily' || r.mode === 'rush' ? r.n % 5 : KINDS.indexOf(r.kind));
/** iPhone 的瀏覽器分頁：連續七天沒開，系統會清掉網站的存檔；加到主畫面的版本不會，但兩邊的進度不相通 */
const wiped = (navigator as { standalone?: boolean }).standalone === false && navigator.maxTouchPoints > 1 && location.protocol.startsWith('http');
/** 遊玩時不讓螢幕自動關掉 */
let wake: WakeLockSentinel | null = null, waking = false;
async function keepAwake() {
  const want = () => S.awake && !!g && (!g.demo || lanes.on) && !document.hidden;
  if (!want()) { void wake?.release(); wake = null; return; }
  if (wake || waking || !navigator.wakeLock) return;
  waking = true; try { const w = await navigator.wakeLock.request('screen'); w.addEventListener('release', () => { if (wake === w) wake = null; }); if (want()) wake = w; else void w.release(); } catch { /* 省電模式會拒絕 */ } waking = false;
}
const still = matchMedia('(prefers-reduced-motion: reduce)');
/** 系統的「減少動態」變了就跟著變；沒變就尊重玩家自己的開關 */
function followSystem() { if (still.matches === S.sys) return; S.sys = S.calm = still.matches; applySettings(); persist(); }
still.addEventListener('change', followSystem);
function applySettings() {
  stage.sense = S.sense; stage.glide = S.glide; stage.setGlass({ dim: 0.94, mid: 0.86, clear: 0.72 }[S.glass] ?? 0.86); stage.setQuality(S.quality); keepAwake();
  for (const [c, on] of [['no-np', !S.np], ['no-cb', !S.combo]] as const) document.body.classList.toggle(c, on);
  sound.volumes(S.music, S.sfx); haptics.on = S.haptic; stage.calm = S.calm; stage.setSkin(S.skin);
  fpsEl.hidden = !S.fps; wakeUp(); back.setEco(S.quality === 'save'); back.setCalm(S.calm); back.setPaused(S.bg !== 'scene'); $('#b').style.display = S.bg === 'scene' ? '' : 'none';
  document.body.classList.toggle('calm', S.calm); document.documentElement.style.setProperty('--boot', S.calm ? 'none' : 'boot'); keepLook();
  document.documentElement.lang = S.lang === 'zh' ? 'zh-Hant' : 'en'; document.title = t('title');
  if (S.haptic && hapticKind === 'tick') field.htmlFor = 'sw'; else field.htmlFor = 'none';
}

// ── 對局狀態 ──
interface Game {
  ref: Ref; level: Level; demo: boolean;
  occ: Int32Array; gone: Set<number>; failed: Set<number>;
  hearts: number; ms: number; hints: number; revived: boolean;
  /** 技能能量 0..MAX_EN；skill：正在等玩家選目標的技能 */
  energy: number; skill: Skill | null; pick: number[]; faces: number[];
  /** 掉頭路線，-1 向或 null 為不能掉頭 */
  backs: { dir: number; ray: number[] | null }[];
  /** tone：目前連發的顏色；combo：同色連發數 */
  /** 這一局的金箭，-1 為沒有 */
  gold: number;
  /** 核心戰：打到第幾段、完美的比例、核心戰失敗幾次（越多越寬鬆，core/duel.ts） */
  block: number; perfect: number; eased: number;
  /** 原本的盤面（Boss 會改路）、被核心震回來幾次、這一局擊破幾面 */
  base: Level; knocks: number; broke: number;
  /** 極限 Boss 復活後是 1；掉過幾顆心、反擊幾次 */
  round: number; hurt: number; /** 這一局被鎖定幾次、擋下幾次 */ met: number; won: number; /** 核心復活的那幾秒：還沒贏，存檔要留著 */ limbo: boolean; /** 復活前那幾層的箭數 */ extra: number;
  /** quick：短時間內連續出手，只影響音高 */
  quick: number; lastFly: number;
  /** 連擊：COMBO_S 秒內接著放走就累加，撞到歸零 */
  hits: number; topHits: number;
  /** Boss 核心還要打幾下；0 表示還沒現身 */
  core: number;
  /** Boss 出招：集氣（0..1，-1 為還沒開打）、喘息剩幾秒、進行中的招、第幾招、這一局說明過的招 */
  charge: number; stun: number; atk: Attack | null; turn: number; told: Record<string, boolean>;
  /** 核心階段的拍位，每四拍光圈貼上一次 */
  tone: number; combo: number; best: number; over: boolean;
}
type Skill = 'volley' | 'reverse';
/** 每連發 RUN 支同色換一格能量 */
const MAX_EN = 3, RUN = 4;
let g: Game;
/** 限時衝刺：跨多顆方塊的狀態 */
let rush: { seed: number; left: number; score: number; cubes: number; hold: number; tick: number; /** 開始前的最佳；玩的時候最佳會跟著存，結束時要跟這個比 */ was: number } | null = null;
const starSum = () => Object.values(data.stars).reduce((a, b) => a + b, 0);
/** 下載版：單一檔案，沒有自動更新，分享連結指向線上版 */
const OFFLINE = import.meta.env.MODE === 'offline';
/** 配樂：依設定每關、每三關、隨機換一首，或不換；同一局重來不換歌，Boss 戰有自己的曲子 */
let tune: { key: string; id: TrackId } | null = null;
function songFor(r: Ref): TrackId {
  if (r.mods === MOD.boss) return music.boss(r.mode === 'journey' ? r.n / BOSS_EVERY - 1 : r.seed + r.diff); // 旅程照順序一首一首輪
  const key = [refKey(r), S.tune, S.pack, S.songs].join(); if (tune?.key === key) return tune.id;
  tune = ahead?.key === key ? ahead : { key, id: draw(r, tune?.id) }; ahead = null; return tune.id;
}
/** 先抽好的下一首；重編版要趁這一局快結束時先下載 */
let ahead: { key: string; id: TrackId } | null = null;
function draw(r: Ref, was?: TrackId): TrackId {
  const n = r.mode === 'free' ? r.seed : r.mode === 'journey' ? (S.tune === 'three' ? Math.floor((r.n - 1) / 3) : r.n - 1) : r.n;
  let id = music.pick(S.tune === 'random' ? Math.floor(Math.random() * 997) : S.tune === 'keep' ? 0 : n);
  if (S.tune === 'random' || S.tune === 'each') for (let k = 1; id === was && k < 9; k++) id = music.pick(n + k); // 不連播同一首
  return id;
}
/** 這一局解到六成：把下一關的歌先抓回來。Boss 戰與衝刺也算進去，同一首就不用抓 */
function cue() { if (rush || tuned === g) return; tuned = g; const r = nextRef(g.ref); if (r.mods === MOD.boss) { void sound.queue(songFor(r)); return; } ahead = { key: [refKey(r), S.tune, S.pack, S.songs].join(), id: draw(r, sound.track as TrackId) }; void sound.queue(ahead.id); }
let tuned: Game | null = null;
function floater(text: string, x: number, y: number, cls = '', min = 110) {
  const e = document.createElement('b'); e.textContent = text; e.className = cls; e.style.left = Math.max(50, Math.min(W - 50, x)) + 'px'; e.style.top = Math.max(min, y) + 'px';
  fx.append(e); setTimeout(() => e.remove(), 1000);
  while (fx.childElementCount > 8) fx.firstElementChild!.remove();
}
/** 清空一面：字印在那一面上，跟著方塊轉。Boss 的裡層還有箭，看不到的面也一樣，改放在方塊上方 */
let stamps: { el: HTMLElement; n: number }[] = [];
function stamp(n: number, boss: boolean) {
  if (boss) { calls.big('face', t('faceBrk'), { keep: 1e9, steps: [2, 4, 6, 9] }, g.broke); return; }
  const e = document.createElement('div'); e.className = 'stamp'; e.innerHTML = `<span>${t(boss ? 'faceBrk' : 'faceClr')}</span>`;
  const m = boss ? null : stage.faceMatrix(n);
  // 字寬約佔這一面的七成
  if (m) { (e.firstElementChild as HTMLElement).style.fontSize = Math.min(110, (g.level.topo.shape as { a: number }).a * 70 / (S.lang === 'zh' ? 4.4 : 7.6)) + 'px'; e.style.transform = m; stamps.push({ el: e, n }); }
  else { if (fx.querySelector('.stamp')) return; e.classList.add('out'); e.style.top = Math.max(H < 480 ? 96 : 150, stage.topY() - 20) + 'px'; }
  fx.append(e); setTimeout(() => { e.remove(); stamps = stamps.filter(s => s.el !== e); }, 1300);
}
let sheetOpen = false, coach: string | null = null, coachCell = -1, coachTimer = 0, busySwap = 0;

function setup(ref: Ref, level: Level, demo: boolean): Game {
  const occ = new Int32Array(level.topo.count).fill(-1);
  level.arrows.forEach((a, i) => a.cells.forEach(c => (occ[c] = i)));
  const faces: number[] = new Array(6 * (level.spec.nest?.length ?? 1)).fill(0);
  if (level.topo.shape.kind === 'box') level.arrows.forEach((_, i) => facesOf(level, i).forEach(n => faces[n]++));
  return { ref, level, demo, occ, faces, gold: -1, energy: 0, quick: 0, lastFly: -9e9, hits: 0, topHits: 0, core: 0, charge: -1, stun: 0, atk: null, turn: 0, told: {}, block: 0, perfect: 0, eased: 0, base: level, knocks: 0, broke: 0, round: 0, hurt: 0, met: 0, won: 0, limbo: false, extra: 0, skill: null, pick: [], tone: -1,
    backs: level.arrows.map(a => ({ dir: tailDir(level.topo, a.cells), ray: backRay(level.topo, a.cells, level.spec.wrap) })), gone: new Set(), failed: new Set(), hearts: 3, ms: 0, hints: 0, revived: false, combo: 0, best: 0, over: false };
}
/** 箭壓著哪些面；巢狀方塊以 層*6+面 編號 */
const facesOf = (l: Level, i: number) => new Set(l.arrows[i].cells.map(c => (l.topo.lay?.[c] ?? 0) * 6 + l.topo.nor[c]));
/** 還被外層的殼蓋著 */
const covered = (i: number) => !!g.level.need?.[i].some(k => !g.gone.has(k));
function blocker(i: number): { k: number; by: number } | null {
  const r = g.level.rays[i];
  const own = g.level.own?.[i] ?? r.length;
  for (let k = 0; k < own; k++) { const o = g.occ[r[k]]; if (o >= 0 && o !== i) return { k, by: o }; }
  // Boss 戰：外牆還沒破就撞牆；指出牆上離撞擊點最近的箭，提醒該先拆誰
  const { topo, wall, arrows } = g.level;
  if (wall) for (let k = own; k < r.length; k++) {
    const f = wall[i][k - own]; if (!g.faces[f]) continue;
    const p = topo.pos[r[k]]; let by = -1, bd = 1e9;
    arrows.forEach((a, j) => { if (!g.gone.has(j)) for (const c of a.cells) if (topo.lay![c] * 6 + topo.nor[c] === f) { const d = Math.hypot(topo.pos[c][0] - p[0], topo.pos[c][1] - p[1], topo.pos[c][2] - p[2]); if (d < bd) { bd = d; by = j; } } });
    return { k, by };
  }
  return null;
}
const locked = (i: number) => { const k = g.level.arrows[i].key; return k >= 0 && !g.gone.has(k); };
const mate = (i: number) => g.level.arrows[i].link;
const isFree = (i: number) => !g.gone.has(i) && !covered(i) && !locked(i) && !blocker(i) && (mate(i) < 0 || !blocker(mate(i)));
/** 按住看路線：會撞到誰。連動的那一支走不了，也要先說，不然看起來是通的、點下去卻扣愛心 */
const route = (i: number) => { const b = blocker(i), j = mate(i); return { i, blocked: locked(i) ? -1 : b?.by ?? -1, k: b?.k, ...(!b && j >= 0 && blocker(j) && { bad: j }) }; };
/** 掉頭：尾巴那邊暢通、而且本來飛不出去的箭 */
const canReverse = (i: number) => !g.gone.has(i) && !locked(i) && mate(i) < 0 && !isFree(i) && !!g.backs[i].ray?.every(c => g.occ[c] < 0);

/** 昨天的每日一題玩到一半過了午夜：還能接著解完，算昨天的 */
const late = (key: string) => { const y = new Date(); y.setDate(y.getDate() - 1); const k = dayKey(y); return !data.daily[k] && key === refKey(dailyRef(k)); };
/** 還能續玩的進度；產生器改版後的舊進度不算 */
const saved = (m: SaveMode) => { const s = data.saves[m], r = s && parseRef(s.key); return s && r && s.gen === genOf(r) && (m !== 'daily' || s.key === refKey(dailyRef()) || late(s.key)) ? s : null; };
/** 首頁主按鈕要接的那一局：最近玩的那個 */
const resumable = () => { const s = newest([saved('journey'), saved('daily'), saved('free')]); return s && parseRef(s.key); };
function store() {
  if (g.demo || rush) { bankRush(); persist(); return; }
  if (g.limbo) { persist(); return; } // 上一次存的還算數
  const m = g.ref.mode as SaveMode, key = refKey(g.ref);
  const out = g.over && g.hearts <= 0; // 沒心時關掉頁面，回來就當作選了補滿愛心
  if ((g.over && !out) || (!g.gone.size && g.hearts === 3 && !g.round)) putSave(m, key, null);
  else putSave(m, key, { key, at: Date.now(), gone: [...g.gone], failed: [...g.failed], hearts: out ? 3 : g.hearts, ms: g.ms, hints: g.hints, revived: g.revived || out, gen: genOf(g.ref), gold: g.gold, energy: g.energy, tone: g.tone, combo: g.combo, ...(g.block && { block: g.block }), ...(g.knocks && { knocks: g.knocks }), ...(g.round && { round: g.round }), ...(g.hurt && { hurt: g.hurt }), ...(g.eased && { eased: g.eased }), ...(g.topHits && { top: g.topHits }), ...(g.met && { met: g.met, won: g.won }) });
  persist();
  if (homeSize() !== lookN) keepLook();
}

/** 按下首頁到首頁的方塊換上之間，g 還是上一局；延後執行的事都要先問一聲「還在這一局嗎」 */
let leaving = false, swapping = false;
const here = (x: Game) => g === x && !leaving;
/** 換場的收尾期間，畫面上還是上一關，這時不能出手也不能要提示 */
const ready = () => stage.level === g.level && !leaving && !swapping;
/** 換場。方塊到方塊：箭縮回去、轉到定位，再翻到新的那一面；換到平面、從平面來或 Boss 破了殼才淡出淡入。fn 收到方塊要翻的方向，0 為開場 */
async function swap(fn: (turn: number) => void, box = true, turn = 1, sec = 0.15) {
  const me = ++busySwap; swapping = true;
  badges.innerHTML = ''; badgeEls = []; chains = [];
  // 第一次沒有東西要收，讓首頁先畫出來就好；線框淡掉時方塊才現身
  if (!stage.level) { await new Promise(r => requestAnimationFrame(() => setTimeout(r))); if (me === busySwap) { swapping = false; fn(0); } return; }
  const flip = !S.calm && box && stage.whole;
  if (flip) stage.leave(sec); else canvas.classList.add('dim');
  await wait(S.calm ? 0 : flip ? sec * 1000 + 15 : 170);
  if (me !== busySwap) return;
  swapping = false; fn(turn);
  if (!splash) canvas.classList.remove('dim');
}

// ── 退場 ──
/** 等動畫真的播完再刪：畫面卡住時動畫會晚點才開始，照時間刪會被切掉。最多留一秒 */
const gone = (box: Element, l: Animation[]) => { const off = () => box.remove(); void Promise.all(l.map(a => a.finished)).then(off, off); setTimeout(off, 1000); };
/** 要離開的元素搬到介面外的圖層播完再刪；流程與焦點當下就算離開了 */
function bye(...els: (Element | null)[]) {
  const l = els.filter(e => !!e) as HTMLElement[]; if (S.calm) for (const e of l) e.remove(); if (S.calm || !l.length) return;
  // 面板的位置有些只在 #ui 裡、首頁在的時候才成立，搬出去就會跳到預設的正中間：先把算好的釘在身上
  const pin = l.filter(e => e.matches('.sheet,.veil')).map(e => { const c = getComputedStyle(e); return [e, (['left', 'top', 'width', 'height', 'maxWidth', 'maxHeight', 'margin', 'translate', 'borderRadius', 'background'] as const).map(k => [k, c[k]] as const)] as const; });
  pin.forEach(([e, s]) => { e.style.right = e.style.bottom = 'auto'; s.forEach(([k, v]) => (e.style[k] = v)); });
  const at = l.flatMap(e => [e, ...e.querySelectorAll('.scroll')]).map(e => [e, e.scrollTop] as const), box = document.createElement('div');
  box.className = 'bye'; box.inert = true; box.setAttribute('aria-hidden', 'true'); box.append(...l);
  l.forEach(e => { e.style.animation = ''; e.classList.remove('in', 're', 'swap'); }); box.querySelectorAll('[id]').forEach(e => e.removeAttribute('id'));
  document.body.append(box); at.forEach(([e, y]) => (e.scrollTop = y)); gone(box, l.flatMap(e => e.getAnimations()));
}
/** 按鈕上的箭真的飛出去：往後縮一點，再往右衝出畫面，方塊接著往同一邊翻 */
function shoot(a: string) {
  const s = ui.querySelector<SVGElement>(`[data-a="${a}"] .ic`); if (!s || S.calm) return;
  const q = s.getBoundingClientRect(), e = s.cloneNode(true) as SVGElement, box = document.createElement('div'), c = getComputedStyle(document.documentElement).getPropertyValue('--accent'), x = innerWidth - q.left + 20;
  box.className = 'bye shot'; box.setAttribute('aria-hidden', 'true'); e.style.cssText = `position:absolute;left:${q.left}px;top:${q.top}px;width:${q.width}px;height:${q.height}px;color:${getComputedStyle(s).color}`; box.append(e); document.body.append(box); s.style.visibility = 'hidden';
  const fly = e.animate([{ transform: 'none', easing: 'ease-out' }, { transform: 'translateX(-9px)', offset: 0.2, easing: 'cubic-bezier(.5,0,.9,.6)' }, { offset: 0.35 }, { color: c, offset: 0.55 }, { transform: `translateX(${x}px) scaleX(1.7)`, color: c }], { duration: 360, fill: 'forwards' });
  sound.fly(1, 4, 0.5); gone(box, [fly]);
}

function insets(glide = false) {
  const wide = innerWidth > innerHeight, land = innerHeight <= 480 && wide, safe = safeArea(), s = $('.sheet', ui), res = s && $('.res', s);
  const desk = g?.demo && wide && innerWidth >= 760 && !land; // 桌機首頁：面板落在選單那一欄，方塊不用動
  // 結算與外觀：面板在旁邊或下面，方塊讓到剩下空間的正中央。用 offset 量，進場動畫的位移才不會算進去
  if (s && !desk && (res || $('[data-k=look]', s))) {
    const k = land ? 12 : 60;
    if (land || wide && innerWidth >= 700) { stage.setInsets(k + safe.t, k + safe.b, 0, innerWidth - s.offsetLeft + 10); return; }
    if (!wide) { stage.setInsets((!res ? 24 : innerHeight > 760 ? 76 : 50) + safe.t, innerHeight - s.offsetTop + ($('.stars,.hearts3,.cup', s) ? 50 : 10)); return; }
  }
  // 核心戰：核心在中間偏上，光圈從四周收進來，拇指擱在下面兩角
  if (g?.core && !g.over && duel.on || glide && document.body.classList.contains('duel')) { const h = innerHeight, mid = h * (land ? 0.52 : wide ? 0.545 : 0.43), half = Math.min(h * (land ? 0.3 : 0.17), innerWidth * 0.24); back.setHole(mid / h); stage.slideTo(mid - half, h - mid - half); return; }
  if (!document.body.classList.contains('won')) back.setHole(0.495);
  if (g?.demo) {
    // 桌機首頁：選單在右欄（400＋左右留白），方塊佔左邊；數字跟 style.css 最後一段對著
    const m = Math.max(0, (innerWidth - 1240) / 2);
    if (land) stage.setInsets(60 + safe.t, 8 + safe.b, Math.max(innerWidth * 0.19, safe.l + 90), Math.min(380, innerWidth * 0.44) + 24 + safe.r); // 上面讓給標題
    else if (desk) stage.setInsets(56, 56, m + 24, m + 72 + Math.min(400, innerWidth * 0.44));
    else stage.setInsets(138 + safe.t, 236 + safe.b);
  } else { const set = (a: number, b: number) => (glide ? stage.slideTo(a, b) : stage.setInsets(a, b)); if (land) { const k = g?.level.layer ? 30 : 8; set(k + safe.t, k + safe.b); } else set((g?.level.topo.shape.kind === 'flat' ? 106 : 84) + safe.t, ($('.run', ui) ? 144 : 104) + safe.b); } // 齊發的曲名在工具列上方，多讓一行
}
function safeArea() {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom);padding-left:env(safe-area-inset-left);padding-right:env(safe-area-inset-right)';
  document.body.append(d); const c = getComputedStyle(d), r = { t: parseFloat(c.paddingTop) || 0, b: parseFloat(c.paddingBottom) || 0, l: parseFloat(c.paddingLeft) || 0, r: parseFloat(c.paddingRight) || 0 }; d.remove(); return r;
}

// ── 首頁 ──
let demoAt = 0;
function streak() {
  let n = 0; const d = new Date();
  if (!data.daily[dayKey(d)]) d.setDate(d.getDate() - 1);
  while (data.daily[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
const demoSpec = (): Spec => ({ shape: { kind: 'box', a: 5, b: 5, c: 5 }, wrap: 0, len: [3, 8], bend: 0.5, hard: 0.3, locks: 0, links: 0, turns: 0, seed: (Math.random() * 1e9) | 0 });
let demo = demoSpec(); prepare(demo);
/** 標題方塊：玩家自己點掉幾支、目前拆到第幾層（0 是平常那顆）、連續幾顆是它自己解完的 */
let mine = 0, doll = 0, alone = 0;
const DOLLS = [0, 3, 2];
function loadDemo(turn = 0, inner = 0) {
  const r = inner || titled ? null : homeRef(); if (r) { loadHeld(r, turn); return; }
  held = false;
  doll = inner; mine = 0; leaving = false; const n = DOLLS[inner];
  g = setup(freeRef('cube', 0), n ? generate({ ...demoSpec(), shape: { kind: 'box', a: n, b: n, c: n }, len: [2, n + 1], hard: 0.2 }) : take(demo), true); if (!n) prepare(demo = demoSpec());
  insets(); stage.load(g.level, g.gone, true, turn); if (n) g.level.arrows.forEach((_, i) => stage.setMark(i, 3));
  stage.autoSpin = S.calm ? 0 : 0.28; demoAt = performance.now() + (n ? 25000 : 1800);
}
/** 標題方塊空了。自己解的，裡面還有一顆；放著讓它解的，換一顆新的 */
function demoClear() {
  const own = mine >= g.level.arrows.length * 0.4, me = g; demoAt = performance.now() + 1e6; alone = mine ? 0 : alone + 1; data.stats.lazy = Math.max(data.stats.lazy, alone);
  if (!own) { award(); void swap(turn => { if (g === me) loadDemo(turn); }); return; }
  if (!doll) data.stats.home++; else if (doll === DOLLS.length - 1) data.stats.doll++;
  persist(); setTimeout(() => {
    if (g !== me || leaving) return; stage.celebrate(); sound.win(); haptics.win(); back.pulse('win', 1); award();
    if (doll === DOLLS.length - 1) calls.note('doll', t('dollEnd'));
    setTimeout(() => { if (g === me && !leaving) void swap(turn => { if (g === me) loadDemo(turn, (doll + 1) % DOLLS.length); }); }, S.calm ? 500 : 1500);
  }, 700);
}
/** 把存檔套回剛建好的這一局 */
function unpack(save: NonNullable<ReturnType<typeof saved>>) {
  const { ref, level } = g;
  g.gold = save.gold ?? -1; g.energy = save.energy ?? g.energy; g.tone = save.tone ?? -1; g.combo = save.combo ?? 0;
  save.gone.forEach(i => { if (level.arrows[i]) { g.gone.add(i); facesOf(level, i).forEach(n => g.faces[n]--); level.arrows[i].cells.forEach(c => (g.occ[c] = -1)); } });
  save.failed.forEach(i => g.failed.add(i));
  g.hearts = save.hearts > 0 ? save.hearts : 3; g.ms = save.ms; g.hints = save.hints; g.revived = save.revived; g.block = save.block ?? 0; g.knocks = save.knocks ?? 0; g.round = save.round ?? 0; if (g.round) g.extra = take(specFor(ref)).arrows.length; g.hurt = save.hurt ?? 0; g.eased = save.eased ?? save.knocks ?? 0; g.topHits = save.top ?? 0; g.met = save.met ?? 0; g.won = save.won ?? 0;
}
/** 首頁擺的是玩家沒解完的那一顆：不自己放箭，點它就接著玩 */
let held = false;
/** 標題的箭被點飛了：這次停在首頁期間改擺標題方塊，裡面那兩顆才有機會被發現；離開首頁再回來又是沒解完的那顆 */
let titled = false;
/** 首頁要擺哪一題：有沒解完的正方體就擺它；Boss、平面與圖形照舊用標題方塊 */
const homeRef = () => { const r = resumable(); return r && (r.kind === 'cube' || r.kind === 'fold') && r.mods !== MOD.boss ? r : null; };
const homeChapter = () => { const r = homeRef(); return r ? chapterOf(r) : Math.floor((data.next - 1) / CHAPTER); };
/** 畫面上這顆就是 r 那一題，而且箭也一支不差：首頁與遊玩之間不必換場 */
const onStage = (r: Ref, gone: number[]) => ready() && !rush && refKey(g.ref) === refKey(r) && g.gone.size === gone.length && gone.every(i => g.gone.has(i));
/** 擺上沒解完的那一顆；stay 為它已經在畫面上 */
function loadHeld(r: Ref, turn: number, stay = false) {
  held = true; doll = mine = alone = 0; leaving = false; const level = stay ? g.level : take(specFor(r));
  g = setup(r, level, true); unpack(saved(r.mode as SaveMode)!); insets();
  if (stay) { stage.setPick(null); stage.setHold(null); stage.setHint(-1); stage.combo(0, 0, false); stage.home(!S.calm); }
  else { stage.load(level, g.gone, true, turn); g.failed.forEach(i => { if (!g.gone.has(i)) stage.markFailed(i); }); makeBadges(); }
  stage.setProgress(g.gone.size / level.arrows.length); stage.autoSpin = S.calm ? 0 : 0.28;
}
/** 首頁畫的是哪一天的每日 */
let homeDay = '';
/** 新版已經就緒，等回首頁時換上 */
let stale = false;
function goHome() {
  if (g && !g.demo && !g.over && !leaving && !rush) store(); // 核心戰的段落、時間不一定存過
  if (stale) { location.reload(); return; }
  document.body.classList.remove('won');
  const kept = homeRef(), stay = !!g && !!kept && onStage(kept, saved(kept.mode as SaveMode)!.gone);
  leaving = true; titled = false;
  homeDay = dayKey(); closeSheet(); setCoach(null); sound.clear(); sound.pinned = false; bankRush(); rush = null; guest.leave(); snow($('#bg'), !S.calm); award(); fx.innerHTML = ''; calls.reset(); music.home(); back.setProgress(0.6); geo.setProgress(0.6);
  const r = resumable(), today = data.daily[dayKey()], k = streak();
  const mainRef = r ?? journeyRef(data.next);
  const label = mainRef.mode === 'journey' ? t('level', { n: mainRef.n }) : mainRef.mode === 'daily' ? t('daily') : t(nameOf(mainRef));
  const from = $('.hud', ui); bye(from);
  ui.innerHTML = `<main class="home ${from ? 'in' : ''}"><header><div><h1 class="logo">${t('name')}${ic('M4 20V9a4 4 0 0 1 4-4h11M14 .8 19.5 5 14 9.4')}</h1><p>${t(noDisk() ? 'noSave' : 'tagline')}</p><button class="ver" data-a="log" aria-label="${t('log')} v${VERSION}">v${VERSION}${data.ver === VERSION ? '' : '<i></i>'}</button></div>
    <div class="acts"><button class="round" data-a="music" aria-label="${t('musicMenu')}">${ic(Music.icon)}</button><button class="round" data-a="settings" aria-label="${t('settings')}">${ic(I.gear)}</button></div></header>
    <nav><button class="go" data-a="play"><span>${label}<small>${r ? t('resume') : t(nameOf(mainRef))}</small></span>${ic(I.go)}</button>
    <div class="tri"><button data-a="daily">${t('daily')}<small>${saved('daily')?.key === refKey(dailyRef()) ? t('resume') : today ? t('done') : k ? t('streak', { n: k }) : t(dailyRef().kind)}</small></button>
    <button data-a="rush">${t('rush')}<small>${data.stats.rush ? t('rushD', { n: data.stats.rush }) : t('rush0')}</small></button><button data-a="free">${t('free')}<small>${t('freeD')}</small></button>
    <button data-a="levels">${t('levels')}<small>★ ${starSum()}</small></button><button data-a="look">${t('look')}<small>${t(S.skin as Key)}</small></button>
    <button data-a="medals">${t('career')}<small>${t('medals')} ${MEDALS.filter(m => data.medals[m.id]).length}/${MEDALS.length}</small></button></div></nav></main>`;
  applyTheme(homeChapter(), false); // 這時 g 還是上一局
  if (stay) { busySwap++; loadHeld(kept, 0, true); } else void swap(loadDemo, true, -1); for (const r of [mainRef, dailyRef()]) prepare(specFor(r));
}

const nameOf = (r: Ref): Key => (coreOnly(r) ? 'mcore' : r.mods ? modKey(r.mods) : r.kind);
const modKey = (m: number) => (m ? 'm' + (MODS.find(k => MOD[k] === m) ?? '0') : 'm0') as Key;

// ── 開局 ──
/** 自選的下一題：先抽好種子才能先備題；用掉就換新的 */
let dealt: Ref | null = null;
const deal = (kind: Kind, diff: number, mods: number) => { if (!dealt || coreOnly(dealt) || dealt.kind !== kind || dealt.diff !== diff || dealt.mods !== mods) dealt = freeRef(kind, diff, mods); return dealt; };
/** 只打核心的下一局：挑了曲子就固定那一首，不然隨機。種子決定哪一首（songFor） */
const dealCore = (diff: number) => { if (dealt && coreOnly(dealt) && dealt.diff === diff && (fs < 0 || (dealt.seed + diff) % BOSS_IDS.length === fs)) return dealt; const n = BOSS_IDS.length, k = Math.floor(Math.random() * 1e8) * n; return dealt = coreRef(diff, fs < 0 ? k + Math.floor(Math.random() * n) : k + ((fs - diff) % n + n) % n); };
const nextRef = (r: Ref) => (r.mode === 'journey' ? journeyRef(r.n + 1) : r.mode === 'rush' ? rushRef(r.seed, r.n + 1) : r.mode === 'free' ? (coreOnly(r) ? dealCore(r.diff) : deal(r.kind, r.diff, r.mods)) : journeyRef(data.next));
function start(ref: Ref, fresh = false) {
  fine = 0; document.body.classList.remove('won'); if (duel.on) stopDuel(); // 核心戰中按 R 重來：不停掉的話，新的一局會直接接著打舊的核心
  closeSheet(); setCoach(null); fx.innerHTML = ''; calls.reset(); sound.clear();
  if (ref.mode !== 'rush') rush = null;
  if (dealt?.seed === ref.seed) dealt = null;
  if (ref.mode === 'journey') takeAside(refKey(ref));
  result = ''; const save = ref.mode === 'rush' ? null : saved(ref.mode), back2 = !fresh && save?.key === refKey(ref) && !!save.round;
  // 同一題重來，而且放走過箭：不換場，讓箭沿原路飛回來
  const again = fresh && !!g && !g.demo && ref.mode !== 'rush' && !g.level.layer && !S.calm && g.gone.size > 0 && ready() && refKey(g.ref) === refKey(ref), order = again ? [...g.gone].reverse() : [], won = again && order.length === g.level.arrows.length;
  // 首頁擺著的就是這一題：原地接手，不換場
  const stay = !fresh && !!g && g.demo && held && !!save && onStage(ref, save.gone);
  const level = again || stay ? g.level : take(back2 ? roundSpec(ref) : specFor(ref));
  const wasHome = !g || g.demo;
  leaving = false; g = setup(ref, level, false); g.energy = ref.mods === MOD.reverse ? MAX_EN : ref.mods === MOD.volley ? 1 : 0; sel = -1;
  if (!fresh && save && save.key === refKey(ref)) {
    unpack(save);
  } else if (!rush) {
    putSave(ref.mode as SaveMode, refKey(ref), null); persist(); // 別局的進度等這局真的動手才換掉
    if (coreOnly(ref)) level.arrows.forEach((_, i) => g.gone.add(i));
    if (!ref.mods && Math.random() < GOLD_ODDS) g.gold = (Math.random() * level.arrows.length) | 0;
  }
  if (wasHome && history.state !== 'game' && !popping) history[history.state === 'sheet' ? 'replaceState' : 'pushState']('game', '');
  const title = ref.mode === 'journey' ? t('level', { n: ref.n }) + (ref.mods ? `${dot()}${t(modKey(ref.mods))}` : ref.kind !== 'cube' ? `${dot()}${t(ref.kind)}` : '') : ref.mode === 'daily' ? t('daily') : ref.mode === 'rush' ? t('rush') : `${t(nameOf(ref))}${dot()}${t(('d' + ref.diff) as Key)}`;
  const tool = (a: string, i: string, k: Key) => `<button data-a="${a}"><span class="round">${ic(i)}</span>${t(k)}</button>`;
  const from = $('.home', ui), same = $('.hud .mid', ui)?.firstChild?.textContent === title; bye(from); // 同一個標題（重來、衝刺換題）就不淡入，免得像閃一下
  ui.innerHTML = `<div class="hud ${from ? 'in' : same ? '' : 're'}"><div class="top"><button class="round" data-a="home" aria-label="${t('home')}">${ic(I.back)}</button><div class="mid">${title}<small id="left"></small></div><div class="hearts" id="hearts" role="img"></div></div>
    ${level.spec.nest ? `<div class="bar hp${coreOnly(ref) ? ' only' : ''}" id="hp" role="img">${hpBar(level)}</div>` : '<div class="bar"><i id="prog"></i></div>'}<div class="cb" id="cb" aria-hidden="true"></div><div class="np"><span>${songName(songFor(ref))}</span><div aria-hidden="true">${'<i></i>'.repeat(BARS)}</div></div>${ref.mods === MOD.volley ? '<div class="run" id="run"></div>' : ''}
    <div class="tools">${tool('restart', I.redo, 'restart')}${tool('hint', I.bulb, 'hint')}${ref.mods === MOD.volley || ref.mods === MOD.reverse ? `<div class="skills">${ref.mods === MOD.volley ? tool('volley', I.volley, 'volley') : tool('reverse', I.reverse, 'reverse')}<div class="en" id="en" role="img"></div></div>` : tool('view', I.view, 'view')}</div></div>`;
  applyTheme(chapterOf(ref)); dizzy.reset(); guest.leave();
  if (!rush && !level.layer && Math.random() < GUEST_ODDS) guest.invite(theme.id);
  sound.pinned = false; sound.play(songFor(ref)); armed = -1; keepAwake(); if (again) { const b = $('#prog', ui); b.style.transform = `scaleX(${order.length / level.arrows.length})`; void b.offsetWidth; } paintHud(); paintRun(); paintEnergy();
  const game = g;
  const seat = (load: () => void) => {
    insets(); stage.autoSpin = 0; stage.form = formNow()[0]; load(); back.fresh(); back.hush = !!rush || !!(ref.mods & MOD.boss); held = false; if (ref.mods & MOD.boss) warm();
    g.failed.forEach(i => { if (!g.gone.has(i)) stage.markFailed(i); });
    stage.setProgress(g.gone.size / level.arrows.length);
    if (rush) rush.hold = performance.now() + (S.calm ? 100 : 700);
    if (!stay) makeBadges(); live.textContent = `${title}${dot()}${rush ? t('rushTip') : t('left', { n: level.arrows.length - g.gone.size })}`;
    setTimeout(() => { if (here(game)) prepare(specFor(nextRef(ref))); }, 1500);
    setTimeout(() => { if (!here(game)) return; if (level.layer && g.gone.size === level.arrows.length) showCore(); else intro(); }, S.calm ? 50 : 800);
  };
  badges.classList.toggle('late', again);
  if (again) { busySwap++; seat(() => stage.rewind(level, order, won)); sound.rewind(order.length); }
  else if (stay) { busySwap++; seat(() => stage.home(!S.calm)); }
  else void swap(turn => seat(() => stage.load(level, g.gone, true, turn, rush ? 1.5 : 1)), level.topo.shape.kind === 'box', 1, rush ? 0.1 : 0.15);
}
const hpBar = (l: Level) => l.spec.nest!.map(() => '<b><u></u><i></i></b>').join('') + '<b class="core"><u></u><i></i></b>';
let leftShown = '';
/** 剩幾支；開了計時就接在後面 */
function paintLeft() {
  const el = $('#left', ui); if (!el) return;
  const s = (rush ? `${t('score')} ${rush.score}` : g.core || (g.level.layer && g.gone.size === g.level.arrows.length) ? t('core') : t('left', { n: g.level.arrows.length - g.gone.size })) + (S.clock && !rush ? `${dot()}${clock(g.ms)}` : '');
  if (s !== leftShown || !el.textContent) el.textContent = leftShown = s;
}
/** 目前畫的是哪幾顆心；每放一支箭都會來，沒變就不重建 */
let heartsNow = '';
function paintHud(pop = false) {
  const n = g.level.arrows.length, left = n - g.gone.size;
  paintLeft();
  const h = $('#hearts');
  if (!rush) h.setAttribute('aria-label', S.zen ? '∞' : t('hearts', { n: g.hearts }));
  if (rush) { h.innerHTML = '<span id="clock"></span>'; paintClock(); } else { const html = S.zen ? `<span style="color:var(--soft);font-size:24px;padding-right:8px">∞</span>` : [0, 1, 2].map(i => `<svg viewBox="0 0 24 24" class="${i < g.hearts ? '' : 'off'} ${pop && i === g.hearts ? 'pop' : ''}"><path d="${I.heart}"/></svg>`).join(''); if (pop || !h.firstChild || html !== heartsNow) h.innerHTML = heartsNow = html; }
  const hp = $('#hp', ui);
  if (hp) {
    // 每層一段血條，由外層開始扣
    const L = g.level.layer!, all: number[] = [], rest: number[] = []; L.forEach((l, i) => { all[l] = (all[l] ?? 0) + 1; rest[l] = (rest[l] ?? 0) + (g.gone.has(i) ? 0 : 1); });
    [...hp.children].forEach((e, l) => { const w = `scaleX(${l < all.length ? rest[l] / all[l] : coreLeft()})`; for (const x of e.children) (x as HTMLElement).style.transform = w; segment(e as HTMLElement, l < all.length ? rest[l] / all[l] : coreLeft(), l, all.length ? rest.findIndex(x => x > 0) : 0, l === all.length); }); hp.setAttribute('aria-label', t('left', { n: left }));
  } else $('#prog').style.transform = `scaleX(${g.gone.size / n})`;
  if (g.level.layer) sound.setPhase(phase());
  sound.setIntensity(rush ? 0.75 : g.core ? 1 : g.level.layer ? 0.38 + (g.gone.size / n) * 0.6 : 0.08 + (g.gone.size / n) * 0.92);
  if (g.gone.size > n * 0.6) cue(); stage.setProgress(g.gone.size / n); back.setProgress(g.gone.size / n); geo.setProgress(g.gone.size / n);
}
/** 血條一段：變短就震一下，歸零那一刻整段炸開 */
const hpWas = new WeakMap<Element, number>();
/** 血條一抖。用 animate 重播，不必像換 class 那樣逼瀏覽器當場排版：連放時每支箭都會扣一次。換 class 還會被進場動畫的樣式蓋住，從首頁進來的那一局就不抖 */
const SHAKE = ['none', '-5px 2px', '5px -2px', '-3px 1px', 'none'].map((translate, i) => ({ translate, offset: [0, 0.2, 0.45, 0.7, 1][i] })); let shaken: Animation | null = null;
function segment(e: HTMLElement, v: number, l: number, at: number, core: boolean) {
  const was = hpWas.get(e); hpWas.set(e, v); e.classList.toggle('broke', !v); e.classList.toggle('now', core ? g.core > 0 : l === at); e.classList.toggle('low', !!v && v < 0.3 && !core);
  if (was === undefined || was === v) return; if (!v && !core) { sound.shatter(1); stage.quakeBy(0.7); haptics.smash(); } if (S.calm) return;
  const hp = e.parentElement!, kick = (ms: number, n: number) => { shaken?.cancel(); shaken = hp.animate(SHAKE, { duration: ms, iterations: n }); };
  if (v > was) { e.classList.remove('grow'); void e.offsetWidth; e.classList.add('grow'); return; }
  if (v) { kick(260, 1); return; }
  kick(130, 4); burst(e.getBoundingClientRect(), core ? theme.accent : theme.bad, fx, core ? 34 : 24);
}
function paintClock() { const c = $('#clock', ui); if (c && rush) { const n = Math.ceil(rush.left / 1000), l = t('secs', { n: n > 30 ? 60 : n > 10 ? 30 : n > 5 ? 10 : 5 }), h = $('#hearts'); if (h.getAttribute('aria-label') !== l) h.setAttribute('aria-label', l); c.textContent = (Math.max(0, rush.left) / 1000).toFixed(rush.left < 10000 ? 1 : 0); c.classList.toggle('hurry', rush.left < 10000); } }
function paintEnergy(pop = false) {
  const e = $('#en', ui); if (!e) return;
  e.innerHTML = Array.from({ length: MAX_EN }, (_, i) => `<i class="${i < g.energy ? 'yes' : ''} ${pop && i === g.energy - 1 ? 'new' : ''}"></i>`).join('');
  e.setAttribute('aria-label', `${t('energy')} ${g.energy}/${MAX_EN}`);
  { const k = g.ref.mods === MOD.volley ? 'volley' : 'reverse', b = $(`[data-a=${k}]`, ui); b.classList.toggle('dry', !g.energy); b.classList.toggle('on', g.skill === k); b.setAttribute('aria-pressed', String(g.skill === k)); }
}
/** 同色連發：目前的顏色與離下一格能量還差幾支 */
function paintRun(pop = false) {
  const e = $('#run', ui); if (!e) return;
  const n = g.combo ? ((g.combo - 1) % RUN) + 1 : 0;
  if (g.tone >= 0) e.style.setProperty('--t', theme.arrows[g.tone]);
  e.innerHTML = Array.from({ length: RUN }, (_, i) => `<i class="${i < n ? 'yes' : ''} ${pop && i === n - 1 ? 'new' : ''}"></i>`).join('') + (g.combo > 1 ? `<b>×${g.combo}</b>` : '');
}
function earn() {
  if (g.energy >= MAX_EN) return;
  g.energy++; paintEnergy(true); sound.pierceReady(); haptics.unlock();
  if (once('energy')) setCoach('skill', 'c11', -1, 5200, true);
}
// ── 連擊：數字固定在進度條正下方，曲名往下讓，方塊邊框跟著變亮 ──
const COMBO_S = 3, TIERS = [5, 10, 20, 35];
const tier = (n: number) => TIERS.filter(x => n >= x).length;
let hotT = 0;
/** 核心戰的長音與休息段比較久，連擊等得也久 */
const hold = () => (g.core ? 7 : COMBO_S);
function hot(on: boolean) { clearTimeout(hotT); const h = $('.hud', ui); h?.classList.toggle('hot', on); if (on) hotT = window.setTimeout(() => h?.classList.remove('hot'), hold() * 1000 + 100); }
function hitCombo(n: number) {
  const was = tier(g.hits); g.hits += n; g.topHits = Math.max(g.topHits, g.hits); data.stats.hits = Math.max(data.stats.hits, g.hits);
  const k = tier(g.hits), up = k > was, el = $('#cb', ui);
  stage.combo(g.hits < 2 ? 0 : Math.min(1, 0.12 + g.hits / 35), hold(), up);
  if (up) { sound.rank(k); haptics.face(); }
  hot(g.hits > 1);
  if (el) el.innerHTML = g.hits > 1 ? `<span class="t${k} ${up ? 'up' : ''}"><b class="fx${k}" data-t="${g.hits}">${g.hits}</b>${t('hits')}<i style="animation-duration:${hold()}s"></i></span>` : '';
}
function breakCombo() { if (g.demo) return; sound.snap(g.hits); g.hits = g.quick = 0; stage.combo(0, 0, false); const el = $('#cb span', ui); if (el) el.className = 'cut'; hot(false); }
/** 衝刺加減的秒數印在時鐘旁邊：直的在底下，橫的在左邊（右下是工具列） */
function byClock(text: string, cls: string) { const r = $('#clock', ui)?.getBoundingClientRect(); if (!r) return; const land = H <= 480 && W > H; floater(text, land ? r.left - 34 : r.left + r.width / 2, land ? r.top + r.height / 2 : r.bottom + 52, cls, 0); }
/** 失誤的代價：一般扣愛心，衝刺扣時間 */
function penalty() {
  if (rush) { rush.left -= 4000; byClock('−4', 'bad'); paintClock(); return; }
  if (S.zen) { store(); return; }
  g.hearts--; g.hurt++; paintHud(true); live.textContent = t('hearts', { n: g.hearts });
  if (g.hearts <= 0) { const me = g; g.over = true; stage.orbitEnd(); store(); setTimeout(() => { if (here(me)) lose(); }, 900); } else store();
}

// ── 鎖、鑰匙、鎖鏈的標記 ──
type Badge = { el: HTMLElement; i: number; k: 'lock' | 'key' | 'gold' };
let badgeEls: Badge[] = [];
/** 連線：連動的兩支、鎖與它的鑰匙。畫在畫面上的曲線，兩頭跟著箭走 */
let chains: { el: SVGGElement; a: number; b: number }[] = [];
function chainMark(i: number, cls: 'on' | 'bad', on = true) {
  const c = chains.find(c => c.a === i || c.b === i); if (!c) return;
  c.el.classList.remove(cls); if (cls === 'on') stage.setPair(on ? [c.a, c.b] : []); if (!on) return;
  void c.el.getBoundingClientRect(); c.el.classList.add(cls);
  if (cls === 'bad') setTimeout(() => c.el.classList.remove('bad'), 900);
}
/** 連線只給正在指著的那一對：滑鼠滑過、手指按著、鍵盤選到 */
let paired = -1;
function pairUp(i: number) {
  if (i >= 0 && !chains.some(c => c.a === i || c.b === i)) i = -1; if (i === paired) return;
  if (paired >= 0) { chainMark(paired, 'on', false); stage.setPair([]); } if ((paired = i) >= 0) chainMark(i, 'on');
}
function makeBadges() {
  badges.innerHTML = '<svg id="chains"></svg>'; badgeEls = []; chains = []; paired = -1;
  const tie = (a: number, b: number) => { const el = document.createElementNS('http://www.w3.org/2000/svg', 'g'); el.innerHTML = '<path/><path/>'; $('#chains').append(el); chains.push({ el, a, b }); };
  const add = (i: number, k: Badge['k'], set = 0) => { const el = document.createElement('i'); el.className = `${k} s${set}`; el.innerHTML = ic(I[k]); badges.append(el); badgeEls.push({ el, i, k }); };
  let set = 0;
  g.level.arrows.forEach((a, i) => {
    if (i === g.gold && !g.gone.has(i)) { stage.setMark(i, 3); add(i, 'gold'); }
    if (a.link >= 0 && !g.gone.has(i)) {
      stage.setMark(i, 2);
      if (a.link > i) tie(i, a.link);
    }
    if (a.key < 0) return;
    const on = locked(i); stage.setLocked(i, on);
    if (on) { stage.setMark(a.key, 1); add(i, 'lock', set); add(a.key, 'key', set); tie(i, a.key); }
    set++;
  });
}
function refreshBadges() {
  chains = chains.filter(c => { if (!g.gone.has(c.a) && !g.gone.has(c.b)) return true; if (paired === c.a || paired === c.b) { paired = -1; stage.setPair([]); } c.el.remove(); return false; });
  let opened = false;
  badgeEls = badgeEls.filter(({ el, i, k }) => {
    if (g.gone.has(i)) { el.remove(); return false; }
    if (k !== 'lock' || locked(i)) return true;
    el.classList.add('open'); setTimeout(() => el.remove(), 420); stage.setLocked(i, false); opened = true; data.stats.keys++;
    return false;
  });
  if (opened) { sound.unlockChime(); setTimeout(() => haptics.unlock(), 90); }
}
function placeBadges() {
  // 跨過稜線的箭：標記掛在看得見、又最靠近中間的那一格
  const seen = new Map<number, boolean>(), nor = g.level.topo.nor;
  const anchor = (i: number) => {
    const c = g.level.arrows[i].cells, m = c.length >> 1; let best = -1;
    c.forEach((id, k) => {
      if (!seen.has(nor[id])) seen.set(nor[id], stage.project(id).front);
      if (seen.get(nor[id]) && (best < 0 || Math.abs(k - m) < Math.abs(best - m))) best = k;
    });
    return stage.project(c[best < 0 ? m : best]);
  };
  for (const { el, a, b } of chains) {
    const p = anchor(a), q = anchor(b), d = `M${p.x.toFixed(1)} ${p.y.toFixed(1)}Q${((p.x + q.x) / 2).toFixed(1)} ${((p.y + q.y) / 2 + Math.hypot(p.x - q.x, p.y - q.y) * 0.16).toFixed(1)} ${q.x.toFixed(1)} ${q.y.toFixed(1)}`;
    el.children[0].setAttribute('d', d); el.children[1].setAttribute('d', d);
  }
  for (const { el, i, k } of badgeEls) {
    const c = g.level.arrows[i].cells, at = stage.project(k === 'lock' ? c[Math.max(0, c.length - 2)] : c[0]), p = at.front ? at : anchor(i); // 那一格在背面時，鎖頭與鑰匙改掛在看得見的那一段
    el.style.translate = `${p.x}px ${p.y}px`; el.style.scale = `${Math.min(1.2, Math.max(0.72, stage.cellPx / 30))}`; // 動畫用 scale，寫在 transform 裡位置會被一起縮放
    el.style.opacity = p.front ? '1' : '0';
  }
  const f = $('.finger', ui);
  if (f && coachCell >= 0) { const p = stage.project(coachCell); f.style.translate = `${p.x}px ${p.y}px`; f.style.visibility = p.front ? '' : 'hidden'; }
}

// ── 教學 ──
function setCoach(id: string | null, key?: Key, cell = -1, ttl = 0, up = false) {
  clearTimeout(coachTimer); clearTimeout(toastTimer);
  coach = id; coachCell = cell;
  ui.querySelectorAll('.coach,.finger').forEach(e => e.remove());
  if (!id || !key) return;
  $('.hud', ui)?.insertAdjacentHTML('beforeend', `<div class="coach ${up ? 'up' : ''}">${t(key)}</div>`);
  if (cell >= 0) ui.insertAdjacentHTML('beforeend', `<div class="finger ${id}"></div>`);
  live.textContent = t(key);
  if (ttl) coachTimer = window.setTimeout(() => setCoach(null), ttl);
  stage.poke();
}
/** 標題裡的間隔點：全形的只給中文用 */
const dot = () => (S.lang === 'zh' ? '・' : ' · ');
const once = (k: string) => { if (data.seen[k]) return false; data.seen[k] = 1; persist(); return true; };
const headCell = (i: number) => { const c = g.level.arrows[i].cells; return c[c.length - 1]; };
function intro() {
  if (g.over || g.demo) return;
  const { ref } = g;
  // 說明提到的按鈕要同時看得到，所以齊發與掉頭放在工具列上方
  if (ref.mods && once(modKey(ref.mods))) setCoach('mode', ref.mods === MOD.boss ? 'mbossC' : (modKey(ref.mods) + 'D') as Key, -1, 6500, ref.mods === MOD.volley || ref.mods === MOD.reverse);
  // 先教點，等正面沒得走了再教轉（在 fire 裡）
  else if (ref.mode === 'journey' && ref.n === 1 && !data.stars[1]) { if (!g.gone.size) setCoach('tap', 'c1', headCell(bestFree(true))); }
  else if (ref.mode === 'journey' && ref.n > 1 && ref.n < 5 && !data.seen.hold && !g.gone.size) setCoach('hold', 'c3', headCell(bestFree(true)));
  else if (rush && !rush.cubes && once('rush')) setCoach('rush', 'rushTip', -1, 4000, true);
  else if (ref.kind === 'cube' && once('cube')) setCoach('spin', 'c4');
  else if (ref.kind === 'fold' && once('fold')) setCoach('fold', 'c5', -1, 6500);
  else if (stage.cellPx < 25 && hapticKind !== 'none' && once('zoom')) setCoach('zoom', 'c7', -1, 4500);
}

/** 能走的箭裡，放走後能解放最多其他箭的那一支；front：正面有就只挑正面的 */
function bestFree(front = false): number {
  let best = -1, bs = -1;
  for (let i = 0; i < g.level.arrows.length; i++) {
    if (!isFree(i)) continue;
    const cs = g.level.arrows[i].cells;
    let s = 0;
    for (let j = 0; j < g.level.arrows.length; j++) if (j !== i && !g.gone.has(j) && blocker(j)?.by === i) s++;
    if (g.ref.mods === MOD.volley && g.level.arrows[i].color === g.tone) s += 1.6; // 順著目前的連發
    if (stage.isBox && (front ? stage.facing(cs[cs.length - 1]) : stage.project(cs[cs.length - 1]).front)) s += front ? 99 : 0.5;
    if (s > bs) { bs = s; best = i; }
  }
  return best;
}

// ── 出手 ──
/** at：手指放開的時刻。畫面卡住時事件會晚到，時限都跟它比 */
function tap(i: number, at = performance.now()) {
  if (!ready() || g.over || g.gone.has(i)) return; // 換場前按下、換場中才放開的也算在這裡
  if (shut()) { stage.wiggle(i); lashOut(true); return; }
  if (g.skill) {
    if (!g.pick.includes(i)) { stage.wiggle(i); sound.locked(); haptics.locked(); return; }
    const k = g.skill; g.energy--; arm(null); fire(i, k); return;
  }
  if (locked(i)) {
    const k = g.level.arrows[i].key; stage.wiggle(i); sound.locked(); haptics.locked(); toast(t('lockT'));
    // 鑰匙自己也走不了時不能亮成提示，玩家照著點會扣愛心：改成畫出它被誰擋住
    if (isFree(k)) stage.setHint(k); else { stage.setHold(route(k)); const h = stage.held; setTimeout(() => { if (stage.held === h) stage.setHold(null); }, 1600); }
    if (!stage.project(headCell(k)).front) stage.focus(k); return;
  }
  // 連動：任一邊被擋，就由被擋的那支去撞
  const j = !blocker(i) && mate(i) >= 0 && blocker(mate(i)) ? mate(i) : i, b = blocker(j);
  if (b) { tapped.set(j, at); breakCombo(); stage.bump(j, b.k, b.by); if (b.k >= (g.level.own?.[j] ?? 1e9)) toast(t('wallT')); if (j !== i) { stage.wiggle(i); toast(t('pairStuck')); } if (mate(i) >= 0) chainMark(i, 'bad'); if (!g.demo) { g.combo = 0; g.tone = -1; paintRun(); } return; }
  fire(i, 'tap', at);
}
/** 選技能：亮起可以選的箭；再按一次取消 */
function arm(k: Skill | null) {
  if (k && !g.energy) { toast(t(k === 'volley' ? 'noEnergy' : 'noTurns')); return; }
  const pick = k ? g.level.arrows.map((_, i) => i).filter(k === 'volley' ? isFree : canReverse) : [];
  if (k && !pick.length) { toast(t('noReverse')); return; }
  g.skill = k; g.pick = pick; stage.setPick(k ? pick : null); paintEnergy();
  const n = k ? Number(data.seen['on' + k] ?? 0) : 0; if (k && n < 3) (data.seen as Record<string, number>)['on' + k] = n + 1; // 說明只在前三次出現，之後看亮起來的箭就懂
  if (k) { sound.press(); if (n < 3) setCoach('skill', k === 'volley' ? 'volleyOn' : 'reverseOn', -1, 0, true); else setCoach(null); if (stage.isBox && !pick.some(i => stage.project(headCell(i)).front)) stage.focus(pick[0]); }
  else setCoach(null);
}
/** 等第 i 支箭離開盤面，再過 ms 毫秒做事；late 是它晚幾毫秒起飛。最多多等 0.7 秒，畫面停了也不會卡住 */
const flying = new Set<{ i: number; go(): void }>();
function afterExit(i: number, ms: number, late: number, f: () => void) {
  const w = { i, go() { if (flying.delete(w)) { if (ms) setTimeout(f, ms); else f(); } } };
  flying.add(w); setTimeout(w.go, 700 + late);
}
/** 下一面最早什麼時候亮：同時清掉兩面就錯開 */
let faceAt = 0;
/** 最後一支離開：進度條的尖端也跟著往前衝出去 */
function tip() { const b = $('#prog', ui)?.parentElement; if (b && !S.calm) { b.classList.add('out'); setTimeout(() => b.classList.remove('out'), 420); } }
function fire(i: number, how: Skill | 'tap' = 'tap', when = performance.now()) {
  const { level } = g, { arrows } = level, color = arrows[i].color, cleared: [number, number][] = [], was = g.combo, flown = new Map<number, number>(); let struck = false;
  const cells = arrows[i].cells, at = stage.project(cells[how === 'reverse' ? 0 : cells.length - 1]);
  const since = when - g.lastFly; if (since > COMBO_S * 1000) g.hits = 0;
  g.quick = since < COMBO_S * 1000 ? g.quick + 1 : 1; g.lastFly = performance.now();
  let n = 0;
  const go = (k: number, delay: number) => {
    if (how !== 'reverse' && level.rays[k].some(c => level.topo.bend[c] >= 0)) data.stats.bends++;
    if (k === g.gold) { data.stats.gold++; stage.sparkle(k); [0, 1, 2].forEach(m => setTimeout(() => sound.star(m), 90 + m * 110)); }
    g.gone.add(k); flown.set(k, delay + (how === 'reverse' ? 260 : 0)); for (const c of arrows[k].cells) g.occ[c] = -1;
    const b = g.backs[k];
    stage.launch(k, { delay, streak: ++n && Math.min(8, g.ref.mods === MOD.volley ? (color === g.tone ? was : 0) + n : g.quick), back: how === 'reverse' ? { dir: b.dir, ray: b.ray! } : undefined });
    if (stage.isBox) for (const f of facesOf(level, k)) if (!--g.faces[f]) cleared.push([f, k]);
  };
  if (how === 'volley') {
    // 一波走完讓出路來，同色的下一波接著走
    for (let wave = 0, at0 = 0; ; wave++) {
      const ids = arrows.map((_, k) => k).filter(k => arrows[k].color === color && isFree(k));
      if (!ids.length) break;
      ids.forEach((k, m) => { const d = at0 + m * 70; go(k, d); const c = n, me = g; if (ids.length < 15 || m % 2 === 0) setTimeout(() => { if (g === me) sound.fly(c, arrows[k].cells.length, 0); }, d); }); at0 += ids.length * 70 + 240;
    }
    data.stats.volley = Math.max(data.stats.volley, n); haptics.fly(6);
  } else {
    go(i, 0); if (how === 'tap' && mate(i) >= 0 && !g.gone.has(mate(i))) go(mate(i), 0);
  }
  g.combo = color === g.tone ? was + n : n; g.tone = color; g.best = Math.max(g.best, g.combo);
  if (how === 'reverse') { sound.pierce(); data.stats.reverses++; haptics.fly(3); }
  else if (how === 'tap') {
    if (n > 1) { sound.pair(g.quick); data.stats.pairs++; } // pair 本身已含起飛聲
    else sound.fly(g.quick, level.rays[i].length + cells.length, (at.x / W) * 1.6 - 0.8, undefined, tier(g.hits));
    haptics.fly(g.quick);
  }
  back.pulse('launch', Math.min(0.8, 0.3 + n * 0.08), at.x, at.y);
  if (g.demo) return;
  hitCombo(n);
  if (level.layer) {
    if (g.charge < 0) g.charge = data.seen.atkMark || data.seen.atkGuard || data.seen.atkOrbs ? 0.5 : 0; // 第一場多給半圈，先看完外殼的規則
    const a = g.atk; if (a?.ids.length) { a.due = a.due.filter((_, k) => !g.gone.has(a.ids[k])); a.ids = a.ids.filter(k => !g.gone.has(k)); if (!a.ids.length) { counter(i, a.kind); struck = true; } }
    if (g.gone.size === arrows.length) endAttack(0);
    sound.thud(0.4);
    const k = level.spec.nest!.length - 1; if (level.layer[i] === k) { const all = level.layer.filter(x => x === k).length; stage.crackShell(level.layer.filter((x, j) => x === k && g.gone.has(j)).length / all); }
  }
  data.total += n; if (g.ref.mods === MOD.volley) data.stats.chain = Math.max(data.stats.chain, g.combo);
  paintRun(true); paintEnergy();
  if (rush) { rush.score += n; rush.left += Math.max(300, 700 - 25 * Math.max(0, rush.cubes - 8)) * n; } // 第八顆之後補的時間一顆比一顆少，不然手快的人永遠打不完
  const clear = g.gone.size === arrows.length, done = clear && !level.layer; // Boss 還有核心要打
  if (coach === 'tap' || coach === 'hold' || coach === 'spin' || (coachCell >= 0 && g.occ[coachCell] < 0)) setCoach(null); // 圈著的箭飛走了也收
  if (!done) {
    // 技能放走的不再換能量，免得無限循環
    if (g.ref.mods === MOD.volley && how === 'tap' && Math.floor(g.combo / RUN) > Math.floor((g.combo - n) / RUN)) earn();
    refreshBadges(); const me = g, show = (f: number) => { if (here(me)) { if (level.layer) g.broke++; stage.faceClear(f); if (S.faceText) if (!level.layer || Math.floor(f / 6) < level.spec.nest!.length - 1) stamp(f, !!level.layer); sound.face(); if (level.layer) { sound.thud(0.85); haptics.smash(); } else haptics.face(); back.pulse('face', 1); } };
    // 反擊先打完，牆再破
    for (const [f, k] of cleared) afterExit(k, struck ? 230 : 50, flown.get(k)!, () => { const now = performance.now(), d = Math.max(0, faceAt - now); faceAt = now + d + 180; if (d) setTimeout(show, d, f); else show(f); });
  }
  if (stage.isBox) data.stats.faces += cleared.length;
  // Boss：整層打完，換下一層登場
  if (clear && !done) { const me = g; setTimeout(() => { if (here(me)) showCore(); }, 700 + cleared.length * 180); }
  else if (g.level.layer && !done) { const L = g.level.layer, l = L[i], me = g; if (!L.some((x, k) => x === l && !g.gone.has(k))) setTimeout(() => { if (here(me)) { live.textContent = t(L.includes(l + 2) ? 'layerNext' : 'layerLast'); sound.pierceReady(); sound.thud(1); haptics.unlock(); back.pulse('win', 1); } }, 700); }
  paintHud(); award();
  if (done) { g.over = true; badges.innerHTML = ''; badgeEls = []; chains = []; store(); let rest = flown.size; for (const [k, late] of flown) afterExit(k, 0, late, () => { if (!--rest) tip(); });
    if (rush) nextCube(); else void win(0, flown); return; }
  store();
  // 正面頭一回沒得走，這時才教轉動
  if (stage.isBox && !data.seen.cube && !arrows.some((_, k) => isFree(k) && stage.facing(headCell(k))) && once('cube')) setCoach('spin', 'c4');
  if (stage.isBox) { const me = g; setTimeout(() => { if (here(me) && !g.over && S.autoTurn && !stage.anyVisible()) { const k = bestFree(); if (k >= 0) stage.focus(k); } }, 420); }
}
// ── Boss 出招：外圈集滿氣就來一招（core/assault.ts 決定出什麼）。鎖定要搶先放走，護盾要停手；接住就反擊，震飛兩支箭 ──
const ring = document.querySelector<SVGSVGElement>('#ring')!, [track, burn] = [...ring.children] as SVGCircleElement[], marks = document.querySelector<SVGSVGElement>('#mark')!, halt = document.querySelector<SVGSVGElement>('#halt')!;
/** 配樂的三個階段：外層、裡層、核心 */
const phase = () => (g.core ? 2 : g.round ? 1 : g.level.layer!.some((l, i) => !l && !g.gone.has(i)) ? 0 : 1);
/** 設定裡的出招節奏 */
const PACE = { slow: 1.5, mid: 1, fast: 0.75 };
/** 出題時的層數與邊長；復活後的盤面只有一層，難度仍照原本的 */
const shells = () => specFor(g.ref).nest!;
/** 極限 Boss 復活時多長出來的那一層 */
const roundSpec = (ref: Ref): Spec => { const s = specFor(ref); return { ...s, nest: [5], seed: s.seed + 777 }; };
const row = () => { const n = shells(); return ROWS[n.length > 2 ? (n[0] > 6 ? 4 : 3) : Math.max(0, Math.min(2, n[0] - 4))]; };
const slow = () => Math.max(S.calm ? 1.5 : 1, PACE[S.pace] ?? 1);
/** 正在打第幾層 */
const layerNow = () => { let m = 99; g.level.layer!.forEach((l, i) => { if (l < m && !g.gone.has(i)) m = l; }); return m; };
/** 集滿一次氣要幾秒：每往裡一層、每破一面都更快 */
const pace = () => { const l = layerNow(), open = g.faces.slice(l * 6, l * 6 + 6).filter(n => !n).length; return row().rest * row().inner ** l * Math.max(0.55, 1 - 0.08 * open) * (S.calm ? Math.max(1.5, PACE[S.pace]) : PACE[S.pace] ?? 1); };
/** 護盾剛張開的這幾秒還不算，免得手指已經按下去了 */
const GRACE = 0.5;
const shut = () => { const a = g.atk; return !!a?.shield && a.t > a.shield[0] + GRACE && a.t < a.shield[1]; };
const inShield = (a: Attack | null) => !!a?.shield && a.t >= a.shield[0] && a.t < a.shield[1];
/** 火球是哪一層放的；那一層打完就散掉 */
let orbLayer = 0;
/** 碰到火球：炸掉那一顆，少一顆心 */
function burned(k: number) { data.stats.burn++; stage.burnOrb(k); sound.burn(); sound.thud(0.9); haptics.smash(); breakCombo(); back.pulse('hit', 1); stage.quakeBy(0.6); if (!forgiven('orb')) penalty(); }
/** 核心與光圈的樣子跟著曲子走，過場之後換成第二個；極限 Boss 復活後長出刺 */
const formNow = (): [number, number] => { if (g.round) return [4, 4]; const i = Math.max(0, BOSS_IDS.indexOf(songFor(g.ref) as BossId)), a = i % 4; return [a, (a + 1 + (i >> 2) % 3) % 4]; };
/** 每一招這輩子第一次出現時才講一句；第一次沒擋下也只解釋、不扣心，跟第一次撞到箭一樣 */
const teach = (k: 'atkMark' | 'atkGuard' | 'atkOrbs') => { if (once(k)) setCoach('atk', k, -1, 6000); else live.textContent = t(k); };
const forgiven = (k: string) => !S.zen && once('free_' + k);
function attack() {
  const l = layerNow(), k = g.turn++, w = row(), seq = l ? w.inside : w.outer, { topo, arrows } = g.level, cell = new Map<number, number>();
  topo.nor.forEach((f, c) => { if (topo.lay![c] === l && !cell.has(f)) cell.set(f, c); });
  const faces = [...cell].filter(([f, c]) => g.faces[l * 6 + f] > 0 && stage.project(c).front).map(([f]) => f), look = new Map<number, boolean>();
  const seen = (i: number) => { let v = look.get(i); if (v === undefined) look.set(i, v = !covered(i) && arrows[i].cells.some(c => { const q = stage.project(c); return q.front && stage.pick(q.x, q.y) === i; })); return v; };
  const a = plan(g.level, g.gone, l, seq[k % seq.length], w, slow(), seen, faces, Math.random); if (!a) { g.charge = 0.8; return; }
  g.atk = a; g.charge = 0; if (a.ids.length) g.met++; if (a.kind === 'orbs') { orbLayer = l; stage.orbit(w.orbs, w.spin * slow(), ORBIT); sound.ignite(); haptics.unlock(); teach('atkOrbs'); return; } a.ids.forEach(i => stage.wiggle(i)); haptics.locked();
  if (a.kind === 'guard') { stage.guard(true); sound.shield(); teach('atkGuard'); } else if (a.level) sound.fuse(2); else { sound.warn(); teach('atkMark'); }
}
function endAttack(rest: number) { if (coach === 'atk') setCoach(null); g.atk = null; g.charge = 0; g.stun = rest; stage.guard(false); }
/** 接住了：這支箭衝出去的那一刻重重打回去，再震飛幾支箭 */
function counter(i: number, kind: Attack['kind']) {
  endAttack(1); g.won++; const me = g; afterExit(i, 0, 0, () => { if (here(me) && !g.over) strikeBack(kind === 'lock' ? 1 : 2); });
}
function strikeBack(n = 2) {
  stage.counter(); sound.thud(1); sound.pierce(); haptics.smash(); calls.big('counter', t('counter')); data.stats.counters++;
  const me = g; [170, 300].slice(0, n).forEach(ms => setTimeout(() => { if (!here(me) || g.over || sheetOpen) return; const k = bestFree(); if (k >= 0) fire(k); }, ms));
}
function lashOut(shield = false) { const a = g.atk; endAttack(1.4); breakCombo(); calls.reset('counter'); stage.lash(); if (shield) { sound.clang(); sound.thud(0.6); } else { sound.burn(); sound.thud(0.9); } haptics.smash(); back.pulse('hit', 1); if (a?.grow && !shield) { regrow(a.grow.filter(i => g.gone.has(i) && facesOf(g.level, i).size && [...facesOf(g.level, i)].every(f => g.faces[f] > 0))); return; } if (!forgiven(shield ? 'guard' : 'lock')) penalty(); }
/** 補回這幾支箭；盤面的可解性在出招時就驗過了 */
function regrow(ids: number[]) {
  if (!ids.length) return; for (const i of ids) { g.gone.delete(i); g.failed.delete(i); facesOf(g.level, i).forEach(n => g.faces[n]++); for (const c of g.level.arrows[i].cells) g.occ[c] = i; }
  stage.remake(g.level, g.gone, ids); makeBadges(); sound.regrow(ids.length); paintHud(); store();
}
/** 路線改好了，換上新的盤面 */
function reroute(a: Attack) { g.level = a.level!; endAttack(0.6); stage.remake(g.level, g.gone); stage.stir(a.moved!.filter(i => !g.gone.has(i))); stage.counterless(); sound.reroute(); haptics.unlock(); back.pulse('hit', 0.6); }
/** 核心戰漏太多：Boss 把人震開，外殼長回一部分，要再打破一次；打過的段落不用重來 */
function repelled() {
  if (coreOnly(g.ref)) { // 沒有外殼可以長回來：震一下，從這一段再打
    g.knocks++; g.eased++; stopDuel(); coreAt = performance.now() + 1500; stage.lash(); stage.quakeBy(1); sound.repel(); haptics.smash(); back.pulse('hit', 1); breakCombo(); calls.big('knock', t('again3'), { ms: 1400 }); store(); return;
  }
  const L = g.base.layer!, top = g.base.spec.nest!.length - 1, all = L.map((_, i) => i).filter(i => L[i] === top), n = Math.min(all.length, regrown(row().heal, g.knocks)), me = g; g.knocks++; g.eased++; g.core = 0; g.level = g.base;
  // 每一面都長一些回來，不會全擠在同一面
  const by = [0, 1, 2, 3, 4, 5].map(f => all.filter(i => g.base.topo.nor[g.base.arrows[i].cells[0]] === f).sort(() => Math.random() - 0.5)), ids: number[] = []; for (let k = 0; ids.length < n && k < 99; k++) { const q = by[k % 6].pop(); if (q !== undefined) ids.push(q); }
  stopDuel(); stage.lash(); stage.quakeBy(1); sound.repel(); haptics.smash(); back.pulse('hit', 1); breakCombo(); calls.big('knock', t('knock'), { ms: 1400 }); insets(true); if (once('knock')) setCoach('mode', 'knockD', -1, 7000);
  setTimeout(() => { if (!here(me) || g.over) return; regrow(ids); g.charge = 0.2; g.stun = 1.2; paintHud(true); }, S.calm ? 60 : 330);
}
/** 鎖定的準星：外圈往箭頭縮，貼上就來不及了；要先放別支的，從那支拉一條虛線過來並圈起來。補箭的那種是綠色加號 */
function paintMarks() {
  const a = g.atk, ids = a ? a.ids : [], hint = row().hint || (data.seen.marks as number) < 4;
  while (marks.children.length > ids.length) marks.lastElementChild!.remove();
  while (marks.children.length < ids.length) marks.insertAdjacentHTML('beforeend', '<g><path/><circle/><circle/><path/><circle/></g>');
  const soon = Math.min(...(a?.due ?? [])) + 0.01; // 倒數的紅圈只給最急的那支，不然三支擠在一起全是圈
  ids.forEach((i, k) => {
    const q = stage.project(headCell(i)), r = Math.max(17, stage.cellPx * 0.62), el = marks.children[k] as SVGGElement, [line, dot, ring2, plus, go] = [...el.children] as [SVGPathElement, SVGCircleElement, SVGCircleElement, SVGPathElement, SVGCircleElement]; el.classList.toggle('heal', a!.kind === 'heal');
    put(dot, q.x, q.y, r); put(ring2, q.x, q.y, a!.kind === 'heal' || a!.due[k] <= soon ? r * (1 + 2.4 * (1 - Math.min(1, a!.t / a!.due[k]))) : 0); if (a!.kind === 'heal') plus.setAttribute('d', `M${q.x - 8} ${q.y - r - 16}h16m-8 -8v16`);
    const c = hint ? before(g.level, g.gone, i, 9) : null, f = c?.[0] ?? i, p = f === i ? q : stage.project(headCell(f)); line.setAttribute('d', f === i ? '' : `M${p.x.toFixed(1)} ${p.y.toFixed(1)}L${q.x.toFixed(1)} ${q.y.toFixed(1)}`);
    go.setAttribute('class', 'go'); put(go, p.x, p.y, hint ? r * (0.72 + (S.calm ? 0 : 0.14 * Math.sin(performance.now() / 110))) : 0); el.style.opacity = q.front ? '1' : '.45';
  });
}
const drawn = new WeakMap<SVGCircleElement, [string, string, string]>();
/** 沒變就不寫，省下每格的排版與重繪 */
function put(c: SVGCircleElement, x: number, y: number, r: number) {
  const v: [string, string, string] = [x.toFixed(1), y.toFixed(1), Math.max(0, r).toFixed(1)], o = drawn.get(c);
  if (o?.[0] !== v[0]) c.setAttribute('cx', v[0]); if (o?.[1] !== v[1]) c.setAttribute('cy', v[1]); if (o?.[2] !== v[2]) c.setAttribute('r', v[2]);
  drawn.set(c, v);
}
/** 視窗大小記在這，每格讀 innerWidth 會逼瀏覽器當場重算樣式 */
let W = innerWidth, H = innerHeight, lastDash = '';
function bossLoop(dt: number) {
  const on = !!g.level.layer && !g.demo && !g.over && !leaving; stage.brace(on && !sheetOpen && !!g.atk && !inShield(g.atk) && Math.min(g.atk.dur, ...g.atk.due) - g.atk.t < 0.26); halt.classList.toggle('on', on && !g.core && inShield(g.atk)); ring.classList.toggle('on', on && !g.core && !S.zen); if (!on) { if (marks.firstChild) marks.replaceChildren(); if (duel.on) stopDuel(); return; }
  const live = !sheetOpen && !document.hidden && performance.now() > backAt;
  if (g.core) { if (marks.firstChild) marks.replaceChildren(); coreLoop(live); return; }
  const r = Math.min(W * 0.47, H * (W > H ? H <= 480 ? 0.46 : 0.39 : 0.35)); for (const c of [track, burn]) put(c, W / 2, H * 0.495, r);
  if (stage.orbiting && layerNow() !== orbLayer) stage.orbitEnd();
  const a = g.atk;
  if (live && !S.zen && g.gone.size < g.level.arrows.length) {
    if (a) {
      a.t += Math.min(dt, 0.25); const now = inShield(a), end = Math.min(a.dur, ...a.due);
      const n = Math.ceil((1 - a.t / end) * 6); if (a.ids.length && !now && n && n < 5 && n !== a.n && !S.calm) sound.fuse(a.n = n);
      // 卡住時點擊會晚兩三格才送到，鎖定的結算跟著等一下；順的時候只差 0.04 秒
      if (a.t >= end + (a.ids.length && !a.level ? Math.min(0.35, dt * 2.5) : 0)) { if (a.level) { if (!flying.size || a.t > end + 1) reroute(a); } else if (a.ids.length) lashOut(); else { endAttack(0.6); if (a.kind === 'guard') sound.unlockChime(); } }
    } else if (g.stun > 0) g.stun -= dt;
    else if (g.charge >= 0) { g.charge += Math.min(dt, 0.25) / pace(); if (stage.orbiting) g.charge = Math.min(g.charge, 0.7); else if (g.charge >= 1 && (!stage.turning || g.charge > 1.2)) attack(); } // 火球還在繞就先不出招：又要閃又要趕時間太煩 // 還在轉就等它轉完，才不會鎖到正要轉走的箭
  }
  // 出招時外圈變紅、倒著收，收完就結算
  const k = g.atk ? Math.max(0, 1 - g.atk.t / Math.min(g.atk.dur, ...g.atk.due)) : Math.max(0, g.charge); burn.style.opacity = ''; const dash = `${(k * 6.2832 * r).toFixed(1)} 9999`; if (dash !== lastDash) burn.style.strokeDasharray = lastDash = dash; ring.classList.toggle('hot', !!g.atk); ring.classList.toggle('mend', g.atk?.kind === 'heal'); ring.classList.toggle('turn', !!g.atk?.level); paintMarks();
}
// ── 核心戰：殼全破之後，把曲子的旋律一顆顆打回去（規則與畫面在 rhythm.ts）──
/** 血條上核心那一格算幾份 */
const CORE = 3;
/** 難度跟著外殼大小走，設定的出招節奏再往上或往下一級 */
const duelLevel = () => { const n = shells(); return Math.max(0, Math.min(5, (coreOnly(g.ref) ? g.ref.diff + 1 : n.length > 2 ? (n[0] > 6 ? 5 : 4) : n[0] - 3) + (S.pace === 'slow' ? -1 : S.pace === 'fast' ? 1 : 0) - (S.calm || S.zen ? 1 : 0))); };
let score: { key: string; c: Chart } | null = null;
/** 譜的長短跟著外殼有幾層；只打核心時照難度給 */
const layers = () => (coreOnly(g.ref) ? (g.ref.diff > 2 ? 3 : 2) : shells().length);
/** 只有滑鼠一個點能按：急促的連點要抽稀。上次用鍵盤打就照兩隻手排；開打時決定，打到一半不換 */
let solo = false;
function chartNow() {
  const id = sound.arranged ? sound.track : sound.track.replace(/_a$/, ''), lv = duelLevel(), // 重編版還沒下載到就照原版排；拿重編的代號去找編曲函式會找不到，核心戰永遠開不了
    key = [id, sound.arranged, lv, g.eased, layers(), g.ref.seed % 2, solo].join(); if (score?.key === key) return score.c;
  const c = duelChart(id, sound.tune, Sound.prototype, lv, layers(), g.eased, solo); score = { key, c: g.ref.seed % 2 ? mirror(c) : c }; return score.c;
}
const mouseOnly = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
/** 核心戰的譜面先排好：等到核心出來才排，那一格會頓一下 */
function warm() { const me = g; setTimeout(() => { const go = () => { if (here(me) && !g.demo && !duel.on) { solo = mouseOnly() && !data.seen.duelKey; chartNow(); } }; if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 3000 }); else go(); }, 1800); }
/** 連續幾個完美 */
let fine = 0;
const duel = new Duel($('#duel'), {
  place: () => sound.place(), go: () => sound.go(), core: () => stage.coreSpot(),
  hit(part, perfect, n, pan, x, y) {
    stage.knock(x, y, part === 'bend' ? 0.4 : perfect ? 1 : 0.6); // 跟打擊聲同一格
    if (perfect) data.stats.fine = Math.max(data.stats.fine, fine + 1); if (perfect) calls.big('fine', t('fine'), { ms: 620, steps: [10, 25, 50, 90] }, ++fine); else { fine = 0; calls.big('good', t('good'), { ms: 420 }, 1); } sound.strike(part, perfect, n.pitch, pan); sound.leadTo(perfect ? 1.2 : 1); haptics.strike(part, perfect); hitCombo(1); g.lastFly = performance.now();
    if (n.heavy || part === 'twin') { sound.thud(0.45); back.pulse('hit', 0.5); } coreBar();
  },
  land: w => stage.struck(w), miss() { fine = 0; breakCombo(); sound.slip(); sound.leadTo(0.25); haptics.miss(); },
  lash() { repelled(); },
  // 換氣那兩小節的過場：鏡頭推近，核心在第二小節的第一拍變形，後半場的光圈跟著換樣子；點一下跳過
  scene(on, secs, skip) {
    document.body.classList.toggle('cine', on && !S.calm); if (!on) { stage.morphEnd(); if (skip) haptics.unlock(); return; }
    const wait = Math.max(0.05, secs / 2), me = g; stage.morph(formNow()[1], wait); sound.shield(); setTimeout(() => { if (!here(me) || !duel.on || !stage.filming) return; sound.ignite(); sound.thud(1); sound.pierce(); haptics.smash(); back.pulse('win', 1); }, wait * 1000);
  },
  block(k) { clipOff = performance.now() + 1100; clipCore(); g.block = k; store(); const n = duelBlocks(); stage.crackCore(Math.min(2.6, k * 3 / n), false); sound.pierce(); sound.thud(0.8); haptics.smash(); back.pulse('win', 0.6); },
  beat(k) { stage.thump(k < 0 ? 1.4 : 1); if (k < 0 && k >= -4) { sound.fuse(-k); haptics.count(); } },
  taught() { data.seen.duel = 1; persist(); sound.unlockChime(); haptics.unlock(); },
  finish() {
    calls.hush(); // 位置是跟著核心戰的版面走的，不收掉會跳到曲名上
    if (shells().length > 2 && !g.round) { revive(); return; }
    g.over = true; data.stats.perfect = Math.max(data.stats.perfect, Math.round(duel.perfect / Math.max(1, duel.total) * 100)); g.perfect = duel.perfect / Math.max(1, duel.total);
    hitCombo(1); stage.crackCore(3, true); sound.shatter(1.2); sound.thud(1); sound.pierce(); sound.star(6); haptics.smash(); document.body.classList.add('won'); back.setHole(innerWidth > innerHeight ? 0.52 : 0.43, true); stopDuel(); g.core = 0; paintHud(); sound.hush(); store(); void win(120); // 一定要在 paintHud 之後，它會把配樂強度設回來
  },
});
const duelBlocks = () => score!.c.blocks.length;
/** 核心還剩多少：打爆才歸零；打到哪算哪，被震開就退回這一段的開頭 */
let coreAtHit = 0;
function coreLeft() {
  if (g.over && !g.core && (g.hearts > 0 || S.zen)) return 0; if (!g.block && !duel.on) return 1;
  const c = chartNow(), f = from0(), p = duel.on ? Math.max(coreAtHit, f) : c.blocks[Math.max(first(), Math.min(g.block, c.blocks.length - 1))].from * c.steps / c.len; return Math.max(0.02, 1 - Math.max(0, p - f) / (1 - f));
}
/** 每打中一下就扣一點，不重畫整條 */
function coreBar() { coreAtHit = duel.progress; const e = $('#hp .core', ui), w = `scaleX(${coreLeft().toFixed(4)})`; if (e) for (const x of e.children) (x as HTMLElement).style.transform = w; }
/** 復活後的核心戰只打最後兩段 */
const first = () => (g.round ? Math.max(0, chartNow().blocks.findIndex(b => b.id === 'climax')) : 0);
const from0 = () => { const c = chartNow(); return c.blocks[first()].from * c.steps / c.len; };
function showCore() {
  if (g.core || g.over) return; g.core = CORE; sound.pinned = true; stage.orbitEnd(); stage.wakeCore(); if (!g.knocks) sound.shatter(1); if (shells().length > 2 && !g.round) prepare(roundSpec(g.ref)); sound.pierceReady(); haptics.unlock(); back.pulse('win', 0.8); live.textContent = t('coreUp');
  if (g.hearts < 3 && !S.zen && !g.knocks && !g.round) { g.hearts++; sound.star(1); } paintHud(true); store();
}
/** 極限 Boss：第一次打爆核心是假的。碎光散開、全場安靜、兩下心跳，核心重新凝聚，外面多長一層殼 */
function revive() {
  const me = g; g.over = g.limbo = true; stage.crackCore(3, true); sound.shatter(1.2); sound.thud(1); sound.pierce(); haptics.smash(); stopDuel(); g.core = 0; paintHud(); sound.hush(); prepare(roundSpec(g.ref));
  [1700, 2450].forEach((ms, k) => setTimeout(() => { if (!here(me)) return; stage.gatherCore(k ? 1 : 0.45); sound.heart(); haptics.smash(); back.pulse('hit', 0.8); stage.quakeBy(0.3); }, ms));
  setTimeout(() => {
    if (!here(me)) return; const level = take(roundSpec(g.ref)), n = setup(g.ref, level, false);
    Object.assign(g, { extra: g.level.arrows.length, level, base: level, occ: n.occ, faces: n.faces, backs: n.backs, gone: n.gone, failed: n.failed, round: 1, block: 0, core: 0, over: false, limbo: false, charge: 0, stun: 2, atk: null, turn: 0, broke: 0, hearts: S.zen ? g.hearts : Math.min(3, g.hearts + 1) });
    const hp = $('#hp', ui); hp.innerHTML = hpBar(level); insets(); stage.form = formNow()[0]; stage.load(level, g.gone); stage.burstShell(); makeBadges(); calls.big('revive', t('again2'), { ms: 1700 }); sound.repel(); sound.regrow(7); haptics.smash(); back.pulse('win', 1); live.textContent = t('again2'); paintHud(true); store();
  }, 3200);
}
let coreAt = 0;
/** 核心戰時 3D 那一層也只露出盤面那一塊；碎光會噴很遠的那一秒，和打完之後，整張都露出來 */
let clipOff = 0, clipped = '';
function clipCore() {
  const b = duel.box, on = duel.on && !lite && b.w > 0 && performance.now() > clipOff && !document.body.classList.contains('cine'), v = on ? `inset(${b.y}px ${Math.max(0, W - b.x - b.w)}px ${Math.max(0, H - b.y - b.h)}px ${b.x}px)` : '';
  if (v !== clipped) canvas.style.clipPath = clipped = v;
}
/** 核心戰要跟著拍子，掉到 50 fps 以下就一段一段讓：3D 只算盤面那一塊（看不出差別）、背景停住、盤面與核心用一倍解析度、收掉背景圖。畫質設成「最高」只做第一段，再提醒一句 */
const soft = stage.soft; let lite = soft ? 1 : 0, liteT = 0, liteN = 0;
function lighten(dt: number) {
  const end = S.quality === 'max' ? 1 : 4; if (!duel.on) { liteT = liteN = 0; return; } if (duel.teaching || document.hidden || dt > 0.25) return;
  if (lite) stage.part = duel.box.w ? duel.box : null; liteT += dt; if (++liteN < 45) return;
  const slow = liteT / liteN > 0.02; liteT = liteN = 0; if (!slow) return;
  if (lite && !data.seen.lite) { data.seen.lite = 1; calls.note('lite', t(soft ? 'liteSoft' : end < 2 ? 'liteMax' : 'liteD')); } if (lite < end) { lite++; setLite(); }
}
/** 只在核心戰裡讓；離開就全部還回去，下一場直接從上次的程度開始 */
function setLite() { const n = duel.on ? Math.min(lite, S.quality === 'max' ? 1 : 4) : 0; back.rest = n > 1; duel.most = n > 2 ? 1 : 3; stage.cap = n > 2 ? 1 : 9; if (!n) stage.part = null; document.body.classList.toggle('plain', n > 3); }
/** 開面板、切到別的分頁就停；回來從這一段的開頭重來，前面有預備拍 */
function coreLoop(live: boolean) {
  const now = performance.now();
  if (!live || !ready()) { if (duel.on) stopDuel(); coreAt = now + 350; return; }
  if (duel.on && !sound.scripted) stopDuel(); // 中途換了歌，小節表沒了：重新開這一段
  if (!duel.on) {
    coreAtHit = 0; if (!coreAt) coreAt = now + 900; if (now < coreAt) return;
    const mouse = mouseOnly(); solo = mouse && !data.seen.duelKey;
    const c = chartNow(), th = theme; document.body.classList.add('duel'); insets(true); const from = Math.min(Math.max(first(), g.block), c.blocks.length - 1); sound.duel(c.lead, c.blocks.slice(from).flatMap(b => b.bars)); // 只播這一段以後的，不然要從頭聽到這裡才有音符
    stage.coreForm(formNow()[c.blocks[from].from * c.steps >= c.shield[1] ? 1 : 0]); // 從過場之後接著打，核心要已經是第二種樣子
    duel.start(c, { ink: getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#fff', soft: th.soft, accent: th.accent, bad: th.bad, arrows: th.vivid, form: formNow()[0], next: formNow()[1] }, { from, teach: !data.seen.duel, zen: S.zen, calm: S.calm, mouse, keys: mouse || document.body.classList.contains('typed') ? seatKeys() : [] }); setLite();
  }
}
function stopDuel() { duel.stop(); setLite(); clipCore(); sound.endDuel(); coreAt = 0; if (document.body.classList.contains('duel')) { document.body.classList.remove('duel'); if (g?.core && !g.over) insets(true); } }
let medalQ = 0;
function award() {
  const d = { ...data, streak: streak() }; // 只算一次，天天玩的人這一項最花時間
  for (const m of MEDALS) if (!data.medals[m.id] && m.now(d) >= m.goal) {
    data.medals[m.id] = 1; persist();
    const at = Math.max(performance.now() + (g?.over && !leaving ? 2600 : 0), medalQ); medalQ = at + 2600; // 過關時等星星落完
    const show = () => { if (coach && performance.now() < at + 9000) { setTimeout(show, 400); return; } /* 教學還在就先讓它講完 */ const s = t('gotMedal', { n: t(('a_' + m.id) as Key) }); calls.note(`medal ${m.id}`, s, { icon: ic(I[m.icon]), cls: m.tier ? `t${m.tier}` : '' }); sound.medal(); if (m.tier) sound.star(6, true); haptics.star(); live.textContent = s; };
    setTimeout(show, at - performance.now() + 500);
  }
}

// ── 限時衝刺 ──
/** 衝刺中途離開，打到的分數也算 */
function bankRush() { if (rush) { data.stats.rush = Math.max(data.stats.rush, rush.score); data.stats.cubes = Math.max(data.stats.cubes, rush.cubes); } }
function startRush() { bankRush(); rush = { seed: (Math.random() * 1e9) | 0, left: 60000, score: 0, cubes: 0, hold: Infinity, tick: 11, was: data.stats.rush }; start(rushRef(rush.seed, 0)); }
function nextCube() {
  const r = rush!, me = g, q = g.quick, h = g.hits;
  r.cubes++; r.left += 6000; r.hold = Infinity; sound.rushNext(); haptics.face(); back.pulse('face', 1); stage.celebrate(); byClock('+6', 'big');
  setTimeout(() => { if (rush !== r || !here(me)) return; start(rushRef(r.seed, r.cubes)); g.quick = q; g.hits = h; g.lastFly = performance.now(); }, 620);
}
function endRush() {
  const r = rush!; g.over = true; r.left = 0; paintClock(); arm(null);
  const { was } = r, rec = r.score > was; bankRush(); award(); persist();
  if (rec) { sound.win(); haptics.win(); back.pulse('win', 1); } else { sound.lose(); haptics.lose(); }
  sheet(`<div class="res ${rec ? 'rec' : ''}">${rec ? `<span class="round cup">${ic(I.cup)}</span>` : ''}<h2>${t(rec ? 'newBest' : 'timeUp')}</h2><div class="nums huge"><div>${r.score}<small>${t('score')}</small></div></div><div class="nums"><div>${r.cubes}<small>${t('cubes')}</small></div><div>${rec ? was : data.stats.rush}<small>${rec ? t('oldBest') : t('bestIs', { n: '' }).trim()}</small></div></div>
    <button class="cta" data-a="rush">${t('again')}</button><button class="cta alt" style="margin-top:10px" data-a="home">${t('home')}</button></div>`, false);
}
stage.relief = () => back.ease(); duel.binds = () => S.lanes;
try { const [i, need] = (localStorage.getItem('arrow-cube-res') ?? '').split(',').map(Number); if (need) stage.remember(i, need); } catch { /* 讀不到就從頭試 */ }
stage.keep = (i, need) => { try { localStorage.setItem('arrow-cube-res', `${i},${need}`); } catch { /* 存不下就算了 */ } };
stage.onLand = () => { sound.thud(0.8); haptics.smash(); };
// 顯示晶片把畫面收走：先存檔，在前景等三秒還沒回來才請玩家重開
let lostT = 0;
canvas.addEventListener('webglcontextlost', () => {
  if (g) store(); clearInterval(lostT); let n = 0;
  lostT = window.setInterval(() => { if (document.hidden || ++n < 3) return; clearInterval(lostT); sheet(`<div class="res" data-k="lost"><h2>${t('glLost')}</h2><p class="note">${t('glLostD')}</p><button class="cta" data-a="reload">${t('reload')}</button></div>`, false); }, 1000);
});
canvas.addEventListener('webglcontextrestored', () => { clearInterval(lostT); if ($('[data-k=lost]', ui)) closeSheet(); });
/** 第一次撞到的寬限到什麼時候；還在連點就往後延。比的是點下去的時刻：動畫在慢的手機上走得慢，用撞到的時刻比會誤扣 */
let mercy = 0;
/** 新規則剛放過的那一支：手抖再點一下也不扣 */
let spared = -1;
/** 每支箭最後一次被點的時刻 */
const tapped = new Map<number, number>();
stage.ev = {
  onExit(i, at, heat) {
    if (!g.demo && stage.level === g.level) { sound.exit(g.quick, heat, stage.worldToScreen(at).x / W * 1.6 - 0.8); haptics.exit(); }
    for (const w of flying) if (w.i === i) w.go();
  },
  onHit(i) {
    sound.hit(); haptics.hit(); back.pulse('hit', 0.45);
    if (g.demo || g.over || !ready()) return; // 換關淡出期間，舊盤面的碰撞不算
    const b = blocker(i), wall = !!b && b.k >= (g.level.own?.[i] ?? 1e9);
    if (b && !wall && S.autoTurn && !rush && !g.atk && !down?.moved && !stage.facing(g.level.rays[i][b.k])) stage.focus(b.by, g.level.rays[i][b.k]); // 擋路的在背面：轉過去看；Boss 出招時不轉，免得鎖定的箭跑到背面
    // 這輩子第一次撞到只解釋，不扣愛心，接著一秒內的連點也不扣；擋路的能走就圈出來
    const now = performance.now(), first = !wall && once('block');
    if (first || ((!wall || i === spared) && (tapped.get(i) ?? now) < mercy)) { mercy = now + 1000; if (first) setCoach('block', 'c2', b && isFree(b.by) ? headCell(b.by) : -1, 5500); return; }
    // 新規則第一次撞到也只解釋：外殼、連動、翻稜、轉彎各一次
    const { rays, topo, arrows } = g.level, path = b ? rays[i].slice(0, b.k + 1) : rays[i], side = topo.nor[headCell(i)];
    if (wall ? forgiven('wall') : arrows[i].link >= 0 ? forgiven('pair') : path.some(c => topo.nor[c] !== side) ? forgiven('fold') : path.some(c => topo.bend[c] >= 0) && forgiven('bend')) { spared = i; mercy = now + 1000; return; }
    if (g.failed.has(i)) return; // 同一支箭只罰一次
    g.failed.add(i); stage.markFailed(i); penalty();
  },
  onIdle() {},
};

let toastTimer = 0;
/** 面板開著就照舊貼在面板上；遊戲中是限時通知，同一句疊成 ×N */
function toast(s: string, ms?: number) {
  if (!$('.hud', ui) && !$('.sheet', ui)) return; live.textContent = s;
  if ($('.sheet', ui)) {
    ui.querySelectorAll('.coach,.finger').forEach(e => e.remove()); ui.insertAdjacentHTML('beforeend', `<div class="coach">${s}</div>`);
    clearTimeout(coachTimer); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => ui.querySelectorAll('.coach').forEach(e => e.remove()), Math.max(1900, 700 + s.length * (S.lang === 'zh' ? 170 : 55))); // 長句停久一點，看得完
  } else calls.note(s, s, { ms });
}

/** 結算畫面：從生涯紀錄關回來時還原 */
let result = '';
async function win(extra = 0, flown?: Map<number, number>) {
  const me = g;
  const stars = S.zen || g.revived ? 1 : Math.max(1, Math.min(g.hearts, g.hints || g.knocks ? 2 : 3));
  const { ref } = g;
  if (ref.mode === 'journey') { data.stars[ref.n] = Math.max(data.stars[ref.n] ?? 0, stars); if (ref.n === data.next) data.next++; }
  if (ref.mode === 'daily') { const k = String(ref.n).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3'), o = data.daily[k]; data.daily[k] = { stars: Math.max(o?.stars ?? 0, stars), ms: o ? Math.min(o.ms, g.ms) : g.ms }; }
  data.stats.clears++; { const d = new Date(), h = d.getHours(); if (h >= 2 && h < 5) data.stats.owl++; if (d.getMonth() === 11 && (d.getDate() === 24 || d.getDate() === 25)) data.stats.white++; if (Math.floor(g.ms / 1000) === 194) data.stats.pi++; if (ref.mods === MOD.boss && !coreOnly(ref) && g.hearts === 1 && !g.revived && !S.zen) data.stats.last++; }
  if (stars === 3) data.stats.flawless++;
  if (ref.mods === MOD.boss && !coreOnly(ref)) { data.stats.boss++; data.stats.bossMs = Math.min(data.stats.bossMs || Infinity, Math.round(g.ms)); if (shells().length > 2) { data.stats.boss3++; if (!g.hurt && !g.revived && !S.zen) data.stats.pure3++; } if (!S.zen && !g.revived) { if (!g.hurt) data.stats.pure++; if (!g.knocks) data.stats.steady++; } }
  putSave(ref.mode as SaveMode, refKey(ref), null); award(); persist(); setCoach(null);
  if (!/Firefox/.test(navigator.userAgent)) void navigator.storage?.persist?.().catch(() => {}); // 請瀏覽器別清掉進度；Firefox 會跳詢問，就不問了
  // 最後一支真的離開盤面才慶祝
  await (flown ? Promise.all([...flown].map(([k, late]) => new Promise<void>(r => afterExit(k, 90, late, r)))) : wait(430 + extra)); if (!here(me)) return;
  stage.celebrate(); back.pulse('win', 1); sound.win(); haptics.win();
  await wait(S.calm ? 300 : 950); if (!here(me)) return;
  const nextA = ref.mode === 'journey' && ref.n < data.next ? ['next', t('next')] : ref.mode === 'free' ? ['another', t(coreOnly(ref) ? 'anotherS' : 'another')] : ['home', t('home')];
  sheet(`<div class="res"><div class="stars" role="img" aria-label="${stars}/3">${[0, 1, 2].map(i => star(i < stars, i)).join('')}</div><h2>${t((stars === 3 && g.hurt ? 'win2' : 'win' + stars) as Key)}</h2>${g.level.layer && !S.zen ? `<p class="note">${g.hurt || g.knocks ? [g.hurt && t('bHurt', { n: g.hurt }), g.knocks && t('bKnock', { n: g.knocks })].filter(Boolean).join(S.lang === 'zh' ? '，' : ', ') : t('bClean')}</p>` : ''}
    <div class="nums"><div>${clock(g.ms)}<small>${t('time')}</small></div>${g.perfect ? `<div>${Math.round(g.perfect * 100)}%<small>${t('fine')}</small></div>` : `<div>${g.level.arrows.length + g.extra}<small>${t('arrows')}</small></div>`}${ref.mods === MOD.volley ? `<div>×${g.best}<small>${t('combo')}</small></div>` : g.topHits > 1 ? `<div>${g.topHits}<small>${t('topHits')}</small></div>` : ''}${g.met ? `<div>${g.won}/${g.met}<small>${t('parry')}</small></div>` : ''}</div>
    <button class="cta" data-a="${nextA[0]}">${nextA[1]}</button><div class="quad">${([['retry', I.redo, 'again'], ['share', I.share, 'share'], ['home', I.home, 'home'], ['medals', I.cup, 'career']] as const).filter(x => x[0] !== nextA[0]).map(([k, i, n]) => `<button data-a="${k}"><span class="round">${ic(i)}</span>${t(n)}</button>`).join('')}</div></div>`, false);
  if (nextA[0] !== 'home') $(`.cta[data-a=${nextA[0]}]`, ui).insertAdjacentHTML('beforeend', ic(I.go)); // 按下去會飛走的那支箭
  if (S.autoNext && nextA[0] !== 'home') { const b = $(`.cta[data-a=${nextA[0]}]`, ui); b.classList.add('soon'); setTimeout(() => { if (ui.contains(b) && here(me)) act(nextA[0]); }, 2600); }
  result = $('.sheet', ui).innerHTML;
  // 音符跟著星星自己的動畫走，畫面慢了也對得上：開始後 160 毫秒縮到定位（style.css 的 starhit）；安靜模式星星直接出現
  const won = [...ui.querySelectorAll('.res .stars .yes')];
  won.forEach((e, i) => e.addEventListener('animationstart', () => setTimeout(() => {
    if (!here(me)) return; sound.star(i, i === 2); haptics.star();
    if (i === 2 && !S.calm) won.slice(0, 2).forEach((x, k) => x.animate([{ translate: '0 0' }, { translate: '0 -10px' }, { translate: '0 0' }], { duration: 280, delay: 60 - k * 40, easing: 'ease-out' })); // 第三顆落下，前兩顆被震得跳一下
  }, S.calm ? 0 : 160)));
}
/** 續玩：配樂浮上來，三顆心由左到右補滿；箭當下就能點，不用等 */
function refill() {
  sound.sink(false); const me = g, h = [...ui.querySelectorAll('#hearts svg')]; heartsNow = '';
  if (S.calm) { sound.star(2); return; }
  h.forEach((e, i) => { e.classList.add('off'); setTimeout(() => { if (!here(me)) return; e.classList.remove('off'); e.classList.add('pop'); sound.star(i); haptics.star(); }, 40 + i * 120); });
}
/** 輸給 Boss：打到哪一層、離核心還差多少，血條照抄一份 */
function bossLost() {
  const L = g.level.layer!, l = layerNow(), top = g.level.spec.nest!.length, rest = (k: number) => L.filter((x, i) => x === k && !g.gone.has(i)).length, n = rest(l), m = top - l - 1;
  return `<div class="hpm" aria-hidden="true">${g.level.spec.nest!.map((_, k) => `<b class="${k === l ? 'now' : ''}"><i style="width:${rest(k) / L.filter(x => x === k).length * 100}%"></i></b>`).join('')}<b class="core"><i style="width:100%"></i></b></div>
    <p class="note">${g.round ? t('bRound', { n }) : m ? t('bAt', { k: l + 1, n, m }) : t('bLast', { n })}</p><div class="nums"><div>${clock(g.ms)}<small>${t('time')}</small></div>${g.met ? `<div>${g.won}/${g.met}<small>${t('parry')}</small></div>` : ''}<div>${g.topHits}<small>${t('topHits')}</small></div></div>`;
}
function lose() {
  sound.sink(true); sound.lose(); haptics.lose(); setCoach(null);
  sheet(`<div class="res"><div class="hearts3" aria-hidden="true">${ic(I.heart, '').repeat(3)}</div><h2>${t('loseT')}</h2>${g.level.layer ? bossLost() : `<p class="note">${t('loseD', { n: g.level.arrows.length - g.gone.size })}</p>`}
    <button class="cta" data-a="revive">${t('revive')}<small>${t('oneStar')}</small></button><div class="pair"><button class="cta alt" data-a="retry">${t('restart')}</button><button class="cta alt" data-a="home">${t('home')}</button></div></div>`, false);
}

// ── 面板 ──
/** 正在收回首頁面板那一筆瀏覽紀錄 */
let popping = false;
let backTo: HTMLElement | null = null;
function sheet(html: string, dismiss = true) {
  const old = sheetOpen ? $('.sheet', ui) : null, look = !!$('[data-k=look]', ui);
  if (g.demo && !popping && history.state !== 'sheet') history.pushState('sheet', ''); // 首頁開面板時，手機的返回鍵先關面板
  if (old) {
    // 面板換面板：外框留著，只換內容，高度滑過去
    const h = old.offsetHeight; $('.veil', ui).toggleAttribute('data-a', dismiss); if (dismiss) $('.veil', ui).dataset.a = 'close';
    old.classList.add('swap'); old.innerHTML = html; const k = old.offsetHeight;
    if (!S.calm && Math.abs(k - h) > 2) queueMicrotask(() => old.animate([{ height: `${h}px` }, { height: `${k}px` }], { duration: 240, easing: 'cubic-bezier(.2,.9,.25,1)' }));
  } else {
    sheetOpen = true; backTo = document.activeElement as HTMLElement;
    ui.insertAdjacentHTML('beforeend', `<div class="veil" ${dismiss ? 'data-a="close"' : ''}></div><section class="sheet" role="dialog" aria-modal="true" tabindex="-1">${html}</section>`);
  }
  const h2 = $('.sheet h2', ui); if (h2) { h2.id = 'sheet-h'; $('.sheet', ui).setAttribute('aria-labelledby', 'sheet-h'); }
  $('.sheet', ui).focus({ preventScroll: true });
  if (!g.demo || look) insets();
}
/** 從設定點進來的那幾頁，關掉要回到設定原本捲到的地方 */
let under: number | null = null;
const nest = () => { under = $('.sheet [data-a=defaults]', ui) ? $('.scroll', ui).scrollTop : null; };
const unnest = () => { const y = under!; settingsSheet(); $('.scroll', ui).scrollTop = y; under = null; };
function closeSheet(refocus = true) { under = null; if (!sheetOpen) return; const look = !!$('[data-k=look]', ui); bye(...ui.querySelectorAll('.veil,.sheet')); sheetOpen = false; if (look) insets(); if (refocus) music.closed(); if (refocus) (backTo?.isConnected ? backTo : backTo?.dataset?.a ? $(`[data-a="${backTo.dataset.a}"]`, ui) : null)?.focus({ preventScroll: true }); }
const head = (k: Key) => `<header><h2>${t(k)}</h2><button class="round" data-a="close" aria-label="${t('close')}">${ic(I.x)}</button></header>`;

const OPTS = { tune: ['each', 'three', 'random', 'keep'], hold: ['short', 'mid', 'long'], glass: ['dim', 'mid', 'clear'], quality: ['save', 'auto', 'max'], pace: ['slow', 'mid', 'fast'] } as const;
type Opt = keyof typeof OPTS;
type Tog = 'haptic' | 'zen' | 'calm' | 'np' | 'combo' | 'clock' | 'fps' | 'faceText' | 'glide' | 'twice' | 'awake' | 'autoNext' | 'autoTurn' | 'askRestart';
function settingsSheet() {
  resetArm = wipeArm = false;
  const range = (k: 'music' | 'sfx' | 'sense', lo = 0, hi = 100) => `<label class="row"><span>${t(k)}</span><input type="range" min="${lo}" max="${hi}" value="${S[k] * 100}" style="--v:${(S[k] * 100 - lo) / (hi - lo) * 100}%" data-r="${k}"></label>`;
  const tog = (k: Tog, d?: Key) => `<button class="row" role="switch" aria-checked="${S[k]}" data-a="tog:${k}"><span>${t(k === 'combo' ? 'cbShow' : k as Key)}${d ? `<small>${t(d)}</small>` : ''}</span><span class="tog"><i></i></span></button>`;
  const opt = (k: Opt) => `<div class="row wrap"><span>${t(`o_${k}`)}</span><div class="chips">${OPTS[k].map(x => `<button class="chip" aria-pressed="${S[k] === x}" data-a="opt:${k}:${x}">${t(`${k}_${x}` as Key)}</button>`).join('')}</div></div>`;
  const go = (a: string, k: Key, d = '') => `<button class="row" data-a="${a}"><span>${t(k)}${d ? `<small>${d}</small>` : ''}</span><span class="more">${ic(I.go)}</span></button>`, sec = (k: Key) => `<h3 class="sec">${t(k)}</h3>`;
  sheet(`${head('settings')}<div class="scroll">
    ${sec('s_sound')}${range('music')}${range('sfx')}${hapticKind === 'tick' ? `<p class="note" style="margin:0">${t('silent')}</p>` : ''}${opt('tune')}${tog('np')}${tog('haptic', hapticKind === 'tick' ? 'hTick' : hapticKind === 'none' ? 'hNone' : undefined)}
    ${sec('s_ctrl')}${range('sense', 50, 200)}${tog('glide')}${opt('hold')}${tog('twice', 'twiceD')}${tog('askRestart')}${go('keys', 'keys').replace('class="row"', 'class="row kbo"')}
    ${sec('s_play')}${opt('pace')}${tog('autoTurn', 'autoTurnD')}${tog('autoNext')}${tog('zen', 'zenD')}
    ${sec('s_view')}${opt('glass')}${tog('combo')}${tog('faceText')}${tog('clock')}${tog('fps', soft ? 'softD' : 'fpsD')}${tog('calm')}${opt('quality')}${navigator.wakeLock ? tog('awake') : ''}${document.fullscreenEnabled ? go('full', 'full') : ''}
    ${sec('s_more')}<div class="row">${t('lang')}<div class="chips" style="margin:0"><button class="chip" aria-pressed="${S.lang === 'zh'}" data-a="lang:zh">中文</button><button class="chip" aria-pressed="${S.lang === 'en'}" data-a="lang:en">English</button></div></div>
    ${go('backup', 'backup', wiped ? t('wipeS') : undefined)}${go('log', 'log', `v${VERSION}`)}
    <button class="row" data-a="defaults">${t('defaults')}</button><button class="row danger" data-a="wipe">${t('wipe')}</button></div>`);
}
function backupSheet() {
  sheet(`${head('backup')}<p class="note">${t('backupD')}</p>${wiped ? `<p class="note">${t('wipeD')}</p>` : ''}<textarea class="code" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="${t('backup')}"></textarea><div class="pair"><button class="cta alt" data-a="copy">${t('copy')}</button><button class="cta alt" data-a="restore">${t('restore')}</button></div>`);
  $<HTMLTextAreaElement>('.code', ui).value = backup();
}
function logSheet() {
  data.ver = VERSION; persist(); $('.ver i', ui)?.remove();
  sheet(`${head('log')}<div class="scroll log" tabindex="0">${LOG.map((r, i) => `<h3>v${r.v}${i ? '' : `<b>${t('current')}</b>`}<time>${r.date.replaceAll('-', '/')}</time></h3><ul>${r[S.lang].map(x => `<li>${x}</li>`).join('')}</ul>`).join('')}<details class="cred"><summary>${t('credits')}</summary>${CREDITS[S.lang]}</details></div>`);
}
function lookSheet() {
  const n = starSum(), th = ['auto', ...THEMES.map(x => x.id)].map(id => { const x = THEMES.find(y => y.id === id); return `<button class="chip" aria-pressed="${S.theme === id}" data-a="theme:${id}">${x ? `<b style="background:${x.arrows[0]};border-color:${x.bg[0]}"></b>` : ''}${t(id as Key)}</button>`; }).join('');
  sheet(`${head('look')}<div class="scroll" data-k="look"><h3>${t('skin')}</h3><div class="chips">${SKINS.map(k => `<button class="chip ${n < k.need ? 'lockd' : ''}" aria-pressed="${S.skin === k.id}" data-a="skin:${k.id}">${t(k.id as Key)}${n < k.need ? `<small>★${k.need}</small>` : ''}</button>`).join('')}</div>
    <h3>${t('theme')}</h3><div class="chips">${th}</div><h3>${t('bg')}</h3><div class="chips">${WALLS.map(b => `<button class="chip" aria-pressed="${S.bg === b}" data-a="bg:${b}">${t(('bg_' + b) as Key)}</button>`).join('')}</div></div>`);
  insets();
}
function medalSheet() {
  if (once('free')) award(); // 第一個永遠免費
  const d = { ...data, streak: streak() };
  const st = data.stats, min = Math.floor(st.ms / 60000), won = MEDALS.filter(m => data.medals[m.id]).length;
  const nums: [Key, string | number][] = [['c_arrows', data.total], ['c_clears', st.clears], ['c_stars', starSum()], ['c_time', min < 60 ? t('c_min', { n: min }) : t('c_hour', { n: (min / 60).toFixed(1) })],
    ['c_hits', st.hits], ['c_clean', st.flawless], ['c_faces', st.faces], ['c_day', d.streak], ['c_rush', st.rush], ['c_boss', st.boss], ['c_fast', st.bossMs ? clock(st.bossMs) : '–'], ['c_next', data.next]];
  sheet(`${head('career')}<div class="scroll" tabindex="0"><div class="car">${nums.map(([k, v]) => `<div>${v}<small>${t(k)}</small></div>`).join('')}</div><h3>${t('medals')} ${won}/${MEDALS.length}</h3>${MEDALS.map(m => { const v = Math.min(m.goal, m.now(d)), ok = data.medals[m.id]; if (m.secret && !ok) return `<div class="md"><span class="round">${ic(I.cup)}</span><div>？？？<small>${t('secretD')}</small></div><em></em></div>`; return `<div class="md ${ok ? 'got' : ''} ${m.tier ? `t${m.tier}` : ''}"><span class="round">${ic(I[m.icon])}</span><div>${t(('a_' + m.id) as Key)}<small>${t(('a_' + m.id + 'D') as Key)}</small>${ok ? '' : `<div class="mb"><i style="width:${(v / m.goal) * 100}%"></i></div>`}</div><em>${ok ? '' : `${v}/${m.goal}`}</em></div>`; }).join('')}</div>`);
}
const music = new Music(sound, { ic, head, sheet, redraw, toast, bars: () => BARS });
/** 四軌音遊：開著的時候首頁的迴圈整個停住，離開時照平常回首頁那樣重來 */
const lanes = new LaneGame({ ic, sound, theme: () => theme, leave() { last = performance.now(); goHome(); wakeUp(); void keepAwake(); } });
function openLanes(go?: Parameters<LaneGame['open']>[0]) { history[history.state === 'sheet' ? 'replaceState' : 'pushState']('lanes', ''); closeSheet(false); clearTimeout(nap); cancelAnimationFrame(raf); raf = 0; lanes.open(go); void keepAwake(); }
let waiting: Action | null = null; /** 正在改核心戰的第幾個鍵：前四個是位子，後四個是滑的方向；跟音遊共用一組 */ let waitCore = -1;
const coreKeys = () => [...S.lanes.keys, ...S.lanes.dirs];
/** 印在位子上的鍵名：空白鍵沒被拿去用時，四個方向都印空白鍵 */
const seatKeys = () => coreKeys().map((k, i) => label(i > 3 && !coreKeys().includes('Space') ? 'Space' : k));
const bindCore = (i: number, code: string) => { const k = coreKeys(), o = k.indexOf(code); if (o >= 0) k[o] = k[i]; k[i] = code; S.lanes.keys = k.slice(0, 4); S.lanes.dirs = k.slice(4); };
function keySheet() {
  sheet(`${head('keys')}<div class="scroll"><p class="note">${t('keysD')}</p>${ACTIONS.map(a => `<div class="row"><span>${t(('k_' + a) as Key)}</span><button class="kb ${waiting === a ? 'wait' : ''}" data-a="bind:${a}">${waiting === a ? t('press') : label(keyOf(a))}</button></div>`).join('')}<h3>${t('coreKeys')}</h3>${coreKeys().includes('Space') ? '' : `<p class="note">${t('thumbD')}</p>`}${coreKeys().map((k, i) => `<div class="row"><span>${i < 4 ? t(`ck${i}` as Key) : t(`ln_dir${i - 4}` as Key)}</span><button class="kb ${waitCore === i ? 'wait' : ''}" data-a="cbind:${i}">${waitCore === i ? t('press') : label(k)}</button></div>`).join('')}<button class="cta alt" style="margin-top:10px" data-a="keyreset">${t('keyReset')}</button></div>`);
}
/** 鍵盤選箭：在看得到的箭之間循環 */
let sel = -1, musicWas = 0.7;
/** 上一支用鍵盤放走的箭在哪，下一次從它旁邊接著選 */
let lastAt: { x: number; y: number } | null = null;
function choose(d: number) {
  const at = (i: number) => stage.project(headCell(i)), row = Math.min(W, H) / 12;
  let seen = g.level.arrows.map((_, i) => i).filter(i => !g.gone.has(i) && !covered(i) && (!g.skill || g.pick.includes(i)) && at(i).front);
  if (!seen.length) return;
  // 由上到下、由左到右；被鎖定的箭排最前面，才來得及放
  const key = new Map(seen.map(i => { const p = at(i); return [i, (g.atk?.ids.includes(i) ? 0 : 1e6) + Math.round(p.y / row) * 1e4 + p.x]; }));
  seen = seen.sort((a, b) => key.get(a)! - key.get(b)!);
  let k = seen.indexOf(sel);
  if (k >= 0) k = (k + d + seen.length) % seen.length;
  else if (lastAt && !g.atk) { const o = lastAt, far = (i: number) => { const p = at(i); return Math.hypot(p.x - o.x, p.y - o.y); }; k = seen.reduce((b, i, n) => (far(i) < far(seen[b]) ? n : b), 0); }
  else k = d > 0 ? 0 : seen.length - 1;
  sel = seen[k]; lastAt = null;
  const c = g.level.arrows[sel].cells, h = at(sel), n = stage.project(c[c.length - 2] ?? c[0]);
  const dir = ((Math.round(Math.atan2(h.y - n.y, h.x - n.x) / (Math.PI / 4)) + 8) % 8) as 0;
  live.textContent = t('selAt', { n: k + 1, m: seen.length, d: t(`dir${dir}`), s: t(locked(sel) ? 'selLock' : isFree(sel) ? 'selFree' : 'selStop') });
  stage.setHold(route(sel)); pairUp(sel); haptics.peek(); sound.press();
}
function hotkey(a: Action) {
  if (!ready() && ['prev', 'next', 'fire'].includes(a)) return;
  switch (a) {
    case 'left': stage.nudge(-1, 0); break; case 'right': stage.nudge(1, 0); break;
    case 'up': stage.nudge(0, -1); break; case 'down': stage.nudge(0, 1); break;
    case 'in': stage.pinch(1.18, innerWidth / 2, innerHeight / 2); break; case 'out': stage.pinch(1 / 1.18, innerWidth / 2, innerHeight / 2); stage.endPinch(); break;
    case 'prev': choose(-1); break; case 'next': choose(1); break;
    case 'fire': if (sel >= 0 && !g.gone.has(sel)) { const i = sel, p = stage.project(headCell(i)); tap(i); if (g.gone.has(i)) { sel = -1; lastAt = p; live.textContent = t('left', { n: g.level.arrows.length - g.gone.size }); } } break;
    case 'mute': if (S.music > 0) { musicWas = S.music; S.music = 0; } else S.music = musicWas; persist(); applySettings(); break;
    default: act(a);
  }
}
/** 自選：形狀、難度、玩法（CORE_ONLY 是直接打核心）、核心戰的版本、曲子（-1 隨機） */
const CORE_ONLY = -1; let fk: Kind = 'cube', fd = 1, fm = 0, fv = 0, fs = -1; // fv：0 新版 1 舊版箭頭 2 四軌下落
const MODE_ICON: Record<number, string> = { 0: I.go, [MOD.lock]: I.key, [MOD.pair]: I.link, [MOD.turn]: I.bend, [MOD.volley]: I.volley, [MOD.reverse]: I.reverse, [MOD.boss]: I.cube, [CORE_ONLY]: I.gem };
const freePick = () => (fm === CORE_ONLY ? dealCore(fd) : deal(fm === MOD.boss ? 'cube' : fk, fd, fm));
const bars5 = (d: number) => `<svg viewBox="0 0 30 22" aria-hidden="true">${[0, 1, 2, 3, 4].map(k => `<rect x="${k * 6 + 0.75}" y="${17 - k * 3.7}" width="4.5" height="${5 + k * 3.7}" rx="1.6" class="${k <= d ? 'on' : ''}"/>`).join('')}</svg>`;
function freeSheet() {
  const core = fm === CORE_ONLY, kept = saved('free'), old = kept && parseRef(kept.key); if (!core) prepare(specFor(freePick()));
  const chip = (a: string, on: boolean, label: string, icon = '') => `<button class="chip" aria-pressed="${on}" data-a="${a}">${icon && ic(icon)}${label}</button>`;
  sheet(`${head('free')}<div class="scroll" data-k="free"><div class="modes" role="group" aria-label="${t('mods')}">${[0, ...MODS.map(m => MOD[m]), CORE_ONLY].map(m => `<button class="mode" aria-pressed="${fm === m}" data-a="fm:${m}">${ic(MODE_ICON[m])}<span>${t(m === CORE_ONLY ? 'mcore' : modKey(m))}</span></button>`).join('')}</div>
    <p class="note">${t(core ? (['mcoreD', 'mcoreO', 'mcoreF'] as const)[fv] : (modKey(fm) + 'D') as Key)}</p>
    ${core ? `<div class="chips three" role="group">${chip('fv:0', fv === 0, t('coreNew'))}${chip('fv:2', fv === 2, t('coreFall'))}${chip('fv:1', fv === 1, t('coreOld'))}</div><div class="chips songs" role="group" aria-label="${t('bossSongs')}">${[-1, ...BOSS_IDS.keys()].map(k => chip(`fs:${k}`, fs === k, t(k < 0 ? 'anySong' : BOSS_IDS[k]))).join('')}</div>`
    : fm === MOD.boss ? '' : `<div class="chips shapes" role="group">${KINDS.map(k => chip(`fk:${k}`, k === fk, t(k), I[k])).join('')}</div><p class="note">${t((fk + 'D') as Key)}</p>`}</div>
    <div class="diffs" role="group" aria-label="${t('level5')}">${[0, 1, 2, 3, 4].map(d => `<button data-a="fd:${d}" aria-pressed="${d === fd}">${bars5(d)}<span>${t(('d' + d) as Key)}</span></button>`).join('')}</div>
    ${old ? `<div class="pair"><button class="cta alt" data-a="fback">${t('resume')}<small>${t(nameOf(old))}${dot()}${t(('d' + old.diff) as Key)}</small></button><button class="cta" data-a="fgo">${t('play')}</button></div>` : `<button class="cta" data-a="fgo">${t('play')}</button>`}`);
}
function levelSheet() {
  const chs = Math.floor((data.next - 1) / CHAPTER) + 1;
  let h = '';
  for (let c = 0; c < chs; c++) {
    h += `<div class="chap"><h3>${t('chapter', { n: c + 1 })}</h3><div class="lv">`;
    for (let i = 1; i <= CHAPTER; i++) { const n = c * CHAPTER + i, s = data.stars[n] ?? 0; h += `<button data-a="lv:${n}" ${n > data.next ? 'disabled' : ''} class="${n === data.next ? 'now' : ''}" aria-label="${t('level', { n })} ${t(journeyKind(n))} ${s}/3">${n}<span>${n < data.next ? `<i class="st s${s}"></i>` : ''}</span></button>`; }
    h += '</div></div>';
  }
  sheet(`${head('levels')}<div class="scroll">${h}</div>`);
  $('.now', ui)?.scrollIntoView({ block: 'center' });
}
/** 多選一的晶片：只換選取狀態，不重畫面板，過渡動畫與焦點才留得住 */
const choice = (group: string, a: string) => ui.querySelectorAll<HTMLElement>(`[data-a^="${group}"]`).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.a === a)));
/** 要按兩次的列：按了別的就改回原本的字 */
function unask(k: 'wipe' | 'defaults') { const b = $(`[data-a=${k}]`, ui); if (b) b.textContent = t(k); }
/** 重畫面板但保留捲動位置與焦點 */
function redraw(fn: () => void) { const y = $('.scroll', ui)?.scrollTop ?? 0, a = (document.activeElement as HTMLElement)?.dataset?.a; fn(); $('.sheet', ui).classList.remove('swap'); $('.sheet', ui).style.animation = 'none'; $('.veil', ui).style.animation = 'none'; $('.scroll', ui).scrollTop = y; if (a) $(`[data-a="${a}"]`, ui)?.focus({ preventScroll: true }); }

async function share() {
  const url = (OFFLINE ? 'https://superboy234.github.io/arrow-cube/' : location.origin + location.pathname) + '#' + refKey(g.ref);
  const l = g.ref.mode === 'journey' ? t('level', { n: g.ref.n }) : g.ref.mode === 'daily' ? t('daily') : t(g.ref.kind);
  const text = t('shareTxt', { l, s: '★'.repeat($('.stars', ui)?.querySelectorAll('.yes').length ?? 0), t: clock(g.ms) });
  const shell = (window as unknown as { webkit?: { messageHandlers?: { share?: { postMessage(s: string): void } } } }).webkit?.messageHandlers?.share;
  if (shell) { shell.postMessage(`${text} ${url}`); return; } // iOS 下載版的分享選單
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: t('name'), text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); toast(t('copied')); }
  } catch (e) { if ((e as Error).name !== 'AbortError') prompt(t('copyBad'), url); } // 自己取消的就安靜，其他情況把連結攤開
}

let wipeArm = false, resetArm = false, askT = -9e9;
function act(a: string) {
  const [k, v] = a.split(':');
  sound.ui(k === 'close' ? 'close' : k === 'tog' ? (S[v as Tog] ? 'off' : 'on') : 'tap');
  haptics.peek();
  if (k !== 'wipe' && wipeArm) { wipeArm = false; unask('wipe'); }
  if (k !== 'defaults' && resetArm) { resetArm = false; unask('defaults'); }
  if (!ready() && ['hint', 'volley', 'reverse', 'view'].includes(k)) return;
  switch (k) {
    case 'play': shoot(a); start(resumable() ?? journeyRef(data.next)); break;
    case 'daily': start(dailyRef()); break;
    case 'free': freeSheet(); break;
    case 'levels': levelSheet(); break;
    case 'settings': settingsSheet(); break;
    case 'close': if (g.over && !g.demo && result) sheet(result, false); else if (under !== null) { unnest(); break; } else closeSheet(); if (g.demo && history.state === 'sheet') { popping = true; history.back(); } break;
    case 'log': nest(); logSheet(); break;
    case 'reload': location.reload(); break;
    case 'home': if (history.state === 'game') history.back(); else goHome(); break;
    case 'fk': fk = v as Kind; redraw(freeSheet); break;
    case 'fm': fm = +v; redraw(freeSheet); break;
    case 'rush': startRush(); break;
    case 'keys': waiting = null; waitCore = -1; nest(); keySheet(); break;
    case 'bind': waitCore = -1; waiting = waiting === v ? null : v as Action; redraw(keySheet); break;
    case 'cbind': waiting = null; waitCore = waitCore === +v ? -1 : +v; redraw(keySheet); break;
    case 'keyreset': S.keys = {}; S.lanes.keys = [...LANES.keys]; S.lanes.dirs = [...LANES.dirs]; waiting = null; waitCore = -1; persist(); redraw(keySheet); break;
    case 'look': lookSheet(); break;
    case 'medals': medalSheet(); break;
    case 'skin': { const k = SKINS.find(x => x.id === v)!, need = k.need - starSum(); if (need > 0) { toast(t('needStar', { n: need })); break; } S.skin = v; persist(); stage.setSkin(v); choice('skin:', a); const tile = $('.home [data-a=look] small', ui); if (tile) tile.textContent = t(v as Key); break; }
    case 'bg': S.bg = v as typeof S.bg; persist(); applySettings(); applyTheme(g.demo ? homeChapter() : chapterOf(g.ref)); choice('bg:', a); break;
    case 'music': music.act(a.slice(6)); break;
    case 'lanes': if (g.demo) openLanes(); break;
    case 'volley': case 'reverse': if (!g.over && !g.demo && g.ref.mods === MOD[k]) arm(g.skill === k ? null : k); break;
    case 'fd': fd = +v; redraw(freeSheet); break;
    case 'fv': fv = +v; redraw(freeSheet); break;
    case 'fs': fs = +v; redraw(freeSheet); break;
    case 'fgo': if (fm === CORE_ONLY && fv) { openLanes({ song: BOSS_IDS[fs < 0 ? Math.floor(Math.random() * BOSS_IDS.length) : fs], level: fd + 1, style: fv === 2 ? 'lane' : 'arrow' }); break; } start(freePick(), true); break;
    case 'fback': { const s = saved('free'), r = s && parseRef(s.key); if (r) start(r); break; }
    case 'lv': start(journeyRef(+v)); break;
    case 'next': shoot(a); start(journeyRef(g.ref.n + 1)); break;
    case 'another': shoot(a); start(nextRef(g.ref), true); break;
    case 'restart':
      // 已經走了一段才再確認一次，免得誤觸
      if (S.askRestart && !rush && !g.over && g.gone.size > 4 && performance.now() - askT > 2600) { askT = performance.now(); toast(t('askAgain'), 3000); break; }
      askT = -9e9;
    // eslint-disable-next-line no-fallthrough
    case 'retry': if (rush) startRush(); else start(g.ref, true); break;
    case 'revive': if (g.core) g.eased++; g.over = false; g.hearts = 3; g.revived = true; if (g.atk || g.charge >= 0) endAttack(1.6); /* 倒數到一半的招作廢，不然補完心馬上又中 */ closeSheet(); insets(); paintHud(); refill(); refreshBadges(); store(); break;
    case 'share': void share(); break;
    case 'view': stage.home(true, true); break;
    case 'hint': {
      if (g.over) break;
      if (g.skill) arm(null);
      const i = bestFree(); if (i < 0) break;
      if (rush) penalty(); // 衝刺沒有星星可扣，不收時間的話一路按提示最快
      else if (!S.zen && once('hintStar')) setCoach('hint', 'hintStar', -1, 4500, true); else g.hints++; // 頭一次不算，順便講清楚
      stage.setHint(i); stage.focus(i); store(); break;
    }
    case 'tog': { const s = v as Tog; S[s] = !S[s]; if (s === 'awake') void keepAwake(); persist(); applySettings(); if (s === 'haptic' && S.haptic) haptics.smash(); if (s === 'calm' && g.demo) stage.autoSpin = S.calm ? 0 : 0.28; $(`[data-a="${a}"]`, ui)?.setAttribute('aria-checked', String(S[s])); break; }
    case 'opt': { const [k, x] = a.split(':').slice(1), o = OPTS[k as Opt]; if (o && (o as readonly string[]).includes(x)) { (S as unknown as Record<string, string>)[k] = x; persist(); applySettings(); choice(`opt:${k}:`, a); } break; }
    case 'full': if (document.fullscreenElement) void document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); break;
    case 'backup': nest(); backupSheet(); break;
    case 'copy': { const x = $<HTMLTextAreaElement>('.code', ui), old = () => { x.select(); return document.execCommand('copy'); }; (navigator.clipboard?.writeText(x.value).then(() => true) ?? Promise.reject()).catch(old).then(ok => toast(t(ok ? 'codeCopied' : 'copyBadCode'))); break; }
    case 'restore': if (restore($<HTMLTextAreaElement>('.code', ui).value)) location.reload(); else toast(t('codeBad')); break;
    case 'defaults': if (!resetArm) { resetArm = true; $('[data-a=defaults]', ui).textContent = t('defaultsQ'); } else { Object.assign(S, PREFS, { music: 0.7, sfx: 0.8, haptic: true, zen: false }); persist(); applySettings(); settingsSheet(); } break;
    case 'theme': S.theme = v; persist(); applyTheme(g.demo ? homeChapter() : chapterOf(g.ref)); paintRun(); choice('theme:', a); break;
    case 'lang': S.lang = v as 'zh' | 'en'; persist(); applySettings(); redraw(() => { goHome(); settingsSheet(); }); document.querySelectorAll('.bye').forEach(e => e.remove()); break;
    case 'wipe': if (!wipeArm) { wipeArm = true; $('[data-a=wipe]', ui).textContent = t('wipeQ'); } else { wipeArm = false; wipe(); goHome(); } break;
  }
}
ui.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (!b) return; if (e.detail && b.closest('.tools')) b.blur(); act(b.dataset.a!); }); // 滑鼠點過的工具鈕不留焦點，不然空白鍵會再按一次、核心戰的鍵盤會被它吃掉
ui.addEventListener('input', e => {
  const r = e.target as HTMLInputElement, k = r.dataset.r as 'music' | 'sfx' | 'sense' | undefined;
  if (!k) return;
  S[k] = +r.value / 100; r.style.setProperty('--v', (+r.value - +r.min) / (+r.max - +r.min) * 100 + '%'); if (k === 'sense') stage.sense = S.sense; else sound.volumes(S.music, S.sfx);
});
// 捲設定頁時手指經過滑桿：系統收走這一指就還原，不改到音量
let was: { r: HTMLInputElement; v: string } | null = null;
ui.addEventListener('pointerdown', e => { const r = e.target as HTMLInputElement; was = r.dataset.r ? { r, v: r.value } : null; }, true);
ui.addEventListener('pointercancel', () => { if (was) { was.r.value = was.v; was.r.dispatchEvent(new Event('input', { bubbles: true })); was = null; } }, true);
// 選單往下拉，後面躲著誰
new Den(ui, { wake() { sound.press(); haptics.peek(); }, leave(n) { sound.fly(4 + n % 4, 4); haptics.fly(4); data.stats.peek++; award(); persist(); } });
// 標題的箭：連點七下就飛走
let logoN = 0, logoT = 0;
ui.addEventListener('click', e => {
  const el = (e.target as HTMLElement).closest('.logo'), a = el?.querySelector('svg'); if (!a || a.classList.contains('away')) return;
  clearTimeout(logoT); logoT = window.setTimeout(() => (logoN = 0), 1500);
  sound.fly(++logoN, 4); a.classList.remove('nudge'); void a.getBoundingClientRect(); a.classList.add(logoN < 7 ? 'nudge' : 'away');
  if (logoN < 7) return;
  logoN = 0; data.stats.logo++; haptics.fly(6); award(); persist(); setTimeout(() => a.classList.remove('away'), 2600);
  if (held && g.demo && ready()) { titled = true; void swap(loadDemo); }
});
ui.addEventListener('change', e => { if ((e.target as HTMLElement).dataset.r === 'sfx') sound.fly(1, 4); persist(); });
addEventListener('popstate', () => {
  if (popping) { popping = false; if (!g.demo) history.pushState('game', ''); else if (sheetOpen) history.pushState('sheet', ''); return; }
  const to = parseRef(location.hash.slice(1)); // 在已開啟的分頁貼上分享連結
  if (lanes.on) { if (to) lanes.close(); else { if (lanes.back()) history.pushState('lanes', ''); return; } }
  if (to) { history.replaceState(null, '', location.pathname + location.search); goHome(); start(to); return; }
  if (sheetOpen && under !== null) { unnest(); if (!g.demo) history.pushState('game', ''); return; }
  if (g.demo) { closeSheet(); return; }
  if (sheetOpen && !g.over) { closeSheet(); history.pushState('game', ''); return; }
  goHome();
});

// ── 觸控：點、按住預覽、拖曳、雙指 ──
const pts = new Map<number, { x: number; y: number }>();
interface Press { id: number; x: number; y: number; t: number; i: number; moved: boolean; peek: number; multi: boolean; struck?: boolean; /** 按到第幾顆火球 */ orb?: number }
/** two：兩根拇指輪流點，第二指落下時第一指還沒放開。兩指都沒移動就各算各的一下，有一指移動才當成捏合 */
let down: Press | null = null, two: Press | null = null;
/** 上一支放走的箭點在哪：手抖多點的一下，不要打到旁邊那支 */
let shot: { x: number; y: number; t: number } | null = null;
let hist: { x: number; y: number; t: number }[] = [];
let hitTap = false, pinchD = 0;
/** 還沒教過按住看路線之前，按久一點仍然算點 */
const holdMs = () => coach !== 'hold' && !data.seen.hold && data.next < 3 && S.hold === 'mid' ? 900 : ({ short: 250, mid: 380, long: 600 })[S.hold] ?? 380; // 正在教按住時照一般的算，不然照著做反而放箭
let armed = -1;
const slop = (e: PointerEvent) => (e.pointerType === 'mouse' ? 5 : 11);

field.addEventListener('pointerdown', e => {
  if (g.core && !g.demo) { if (!sheetOpen && (e.pointerType !== 'mouse' || e.button === 0)) { if (e.pointerType === 'mouse' && duel.on) delete data.seen.duelKey; try { field.setPointerCapture(e.pointerId); } catch { /* 同下 */ } if (duel.down(e.pointerId, e.clientX, e.clientY, e.timeStamp, e.pointerType === 'mouse')) hitTap = true; } return; }
  if (sheetOpen || (e.pointerType === 'mouse' && e.button !== 0) || pts.size > 1) return; // 第三指不理
  const press = (i: number): Press => ({ id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, i, moved: false, peek: 0, multi: false });
  const show = (i: number) => stage.setHold(route(i));
  // 用手指時：點到走不了的，旁邊幾乎一樣近就有走得了的，算那支
  const pick = (strict = false) => { const i = stage.pick(e.clientX, e.clientY, strict); return i < 0 || strict || g.skill || e.pointerType === 'mouse' || isFree(i) ? i : stage.forgive(e.clientX, e.clientY, i, isFree); };
  try { field.setPointerCapture(e.pointerId); } catch { /* 合成事件沒有真實 pointer */ }
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 1) {
    stage.grip = e.pointerType === 'mouse' ? 1 : 0.8; const halt = stage.spinning, again = !!shot && e.timeStamp - shot.t < 350 && Math.hypot(e.clientX - shot.x, e.clientY - shot.y) < 14;
    let i = g.over || !ready() ? -1 : pick(again); if (halt && i >= 0 && (e.pointerType === 'mouse' || g.skill || !isFree(i))) i = -1;
    down = press(i); two = null; down.struck = halt && i < 0; if (!halt && !g.over && ready() && (down.orb = stage.orbAt(e.clientX, e.clientY)) >= 0) down.i = -1; // 方塊還在滑，這一下先停住；手指剛好點在走得了的箭上就照樣放，點錯不會扣，不必再點一次
    sel = -1; hist = []; hitTap = false; stage.release(0, 0);
    pairUp(down.i); if (down.i >= 0) { show(i); down.peek = window.setTimeout(() => { if (down && !down.moved) haptics.peek(); }, holdMs()); }
  } else if (pts.size === 2 && down && !down.multi && !g.core) { // 一指還在轉方塊時也一樣，第二指先當成點
    two = press(g.over || !ready() ? -1 : pick()); if (!g.over && (two.orb = stage.orbAt(e.clientX, e.clientY)) >= 0) two.i = -1;
    if (!down.moved && two.t - down.t < 60 && down.i >= 0 && two.i >= 0 && !(isFree(down.i) && isFree(two.i))) { down.i = two.i = -1; stage.setHold(null); pairUp(-1); } // 兩指同時落下、又有一支走不了：是要縮放，不是點箭
    if (two.i >= 0) show(two.i);
  } else if (pts.size === 2 && down) {
    down.multi = down.moved = true; clearTimeout(down.peek); stage.setHold(null);
    const [a, b] = [...pts.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); 
  }
});
field.addEventListener('pointerleave', () => { if (!pts.size) pairUp(-1); });
/** 滑鼠移到箭上換游標，看得出會點到哪支；只換游標，不重畫 */
let hoverF = 0;
function hover(x: number, y: number) {
  if (hoverF || !g) return;
  hoverF = requestAnimationFrame(() => { hoverF = 0; if (!pts.size) { const off = (g.over && !g.demo) || sheetOpen || !ready(), i = off || g.core ? -1 : stage.pick(x, y); canvas.style.cursor = off ? '' : i >= 0 || (g.demo && held && onCube(x, y)) ? 'pointer' : 'grab'; if (!g.demo) pairUp(i); } });
}
field.addEventListener('pointermove', e => {
  if (duel.on) { if (duel.move(e.pointerId, e.clientX, e.clientY, e.timeStamp, e.pointerType === 'mouse')) hitTap = true; return; }
  const p = pts.get(e.pointerId);
  if (!p || !down) { if (e.pointerType === 'mouse') hover(e.clientX, e.clientY); return; }
  if (down.moved) canvas.style.cursor = 'grabbing';
  const spin = !!two && down.moved && e.pointerId === down.id; // 第一指繼續轉，第二指還沒動
  if (two && !spin) {
    const o = e.pointerId === two.id ? two : down; if (Math.hypot(e.clientX - o.x, e.clientY - o.y) <= slop(e)) return;
    two = null; down.multi = down.moved = true; clearTimeout(down.peek); pairUp(-1); stage.setHold(null);
    p.x = e.clientX; p.y = e.clientY; const [a, b] = [...pts.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); return;
  }
  const dx = e.clientX - p.x, dy = e.clientY - p.y, first = !down.moved;
  if (pts.size === 1 || spin) {
    if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) > slop(e)) { down.moved = true; clearTimeout(down.peek); pairUp(-1); stage.setHold(null); if (coach === 'spin' && !g.demo) setCoach(null); }
    if (down.moved) { stage.drag(dx, dy, first); hist.push({ x: e.clientX, y: e.clientY, t: e.timeStamp }); if (hist.length > 6) hist.shift(); p.x = e.clientX; p.y = e.clientY; }
    return;
  }
  p.x = e.clientX; p.y = e.clientY;
  if (pts.size === 2) {
    const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    stage.pinch(d / Math.max(20, pinchD), (a.x + b.x) / 2, (a.y + b.y) / 2);
    if (stage.isBox) stage.drag(dx / 2, dy / 2); // 雙指平移也能轉
    if (!stage.isBox && stage.zoom > 1.02) stage.drag(dx / 2, dy / 2);
    pinchD = d;
  }
});
const up = (e: PointerEvent, cancel: boolean) => {
  if (duel.on) duel.up(e.pointerId, e.timeStamp);
  if (!pts.delete(e.pointerId) || !down) return;
  if (two) { // 先抬起來的那指算一下，留著的那指接手
    const o = e.pointerId === two.id ? two : down, first = o === down;
    if (first) { clearTimeout(down.peek); pairUp(-1); down = two; }
    two = null; if (first && o.moved) { hist = []; stage.release(0, 0); return; } // 轉方塊的那指先放開
    if (!first && down.moved) stage.setHold(null); if (o.i >= 0) click(o, e, cancel); return;
  }
  if (pts.size) { hist = []; return; }
  const d = down; down = null; clearTimeout(d.peek); pairUp(-1); stage.setHold(null);
  if (d.multi) { stage.endPinch(); stage.release(0, 0); return; }
  if (d.moved) {
    const a = hist[0], b = hist[hist.length - 1], now = e.timeStamp, far = Math.min(1, Math.max(0, (Math.hypot(e.clientX - d.x, e.clientY - d.y) - 20) / 50)); // 點的時候滑一小段不算甩，不然方塊會自己轉走
   
    if (a && b && b.t > a.t && now - b.t < 60) stage.release(far * (b.x - a.x) / ((b.t - a.t) / 1000), far * (b.y - a.y) / ((b.t - a.t) / 1000)); else stage.release(0, 0);
    if (stage.isBox && !g.demo && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 60) once('cube'); // 自己會轉了，不用再教
    if (g.demo) setTimeout(() => { if (g.demo && !down) stage.autoSpin = S.calm ? 0 : 0.28; }, 2200);
    return;
  }
  if (d.struck) return; // 只是把方塊停住
  click(d, e, cancel);
};
const onCube = (x: number, y: number) => { const c = stage.worldToScreen([0, 0, 0]), s = g.level.topo.shape; return s.kind === 'box' && Math.hypot(x - c.x, y - c.y) < s.a * stage.cellPx * 0.7; };
const click = (d: Press, e: PointerEvent, cancel: boolean) => {
  if ((d.orb ?? -1) >= 0) { if (!cancel && ready() && !g.over && !sheetOpen) { hitTap = true; burned(d.orb!); } return; }
  // 按太久視為只看路線，放開不會出手。用事件自己的時間，畫面卡住時快點一下才不會被當成長按
  if (held && g.demo && !cancel && !sheetOpen && ready() && e.timeStamp - d.t < holdMs() && (d.i >= 0 || onCube(d.x, d.y))) { hitTap = true; sound.ui(); start(g.ref); return; } // 首頁那顆沒解完的：點了就接著玩
  if (!cancel && d.i >= 0 && e.timeStamp - d.t < holdMs()) {
    // 點兩下才放：第一下只選取並亮出路線
    if (S.twice && !g.demo && !g.skill && armed !== d.i) { armed = d.i; stage.setHold(route(d.i)); hitTap = true; sound.press(); return; }
    armed = -1; hitTap = true; tap(d.i, Math.max(e.timeStamp, performance.now() - 600)); if (g.gone.has(d.i)) shot = { x: d.x, y: d.y, t: e.timeStamp }; if (g.demo) { const all = g.gone.size === g.level.arrows.length; if (g.gone.has(d.i)) mine++; demoAt = performance.now() + (all ? 0 : doll ? 25000 : mine > 2 ? 9000 : 2500); } }
  else if (d.i >= 0) { if (!cancel) once('hold'); if (coach === 'hold') setCoach(null); } // 真的按住看過路線才算學會
  else if (!cancel && d.i < 0) {
    const who = guest.hit(e.clientX, e.clientY);
    if (who >= 0) { data.stats.guests |= 1 << who; [0, 2, 4].forEach((n, k) => setTimeout(() => sound.star(n), k * 120)); haptics.star(); award(); persist(); }
  }
};
field.addEventListener('pointerup', e => up(e, false));
field.addEventListener('pointercancel', e => up(e, true));
field.addEventListener('contextmenu', e => e.preventDefault());
/** iPhone 的系統手勢只能在 touchstart 擋：從左右邊緣滑會變成上一頁；核心戰點一下馬上再按住會跳放大鏡。擋了就沒有輕觸感，所以其他時候不擋 */
let touchAt = 0;
field.addEventListener('touchstart', e => { const x = e.changedTouches[0].clientX, again = e.timeStamp - touchAt < 500; touchAt = e.timeStamp; if (e.cancelable && (x < 20 || x > innerWidth - 20 || (duel.on && again))) e.preventDefault(); }, { passive: false });
// 只有真的點中箭才讓 label 切換 switch（= iOS 的觸感）
field.addEventListener('click', e => { if (e.target === swEl) return; /* 標籤轉過去的那一下 */ if (!hitTap) e.preventDefault(); hitTap = false; });
field.addEventListener('wheel', e => { e.preventDefault(); if (sheetOpen) return; stage.pinch(e.ctrlKey ? Math.max(0.8, Math.min(1.25, Math.exp(-e.deltaY * 0.01))) : Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY, false); /* 觸控板捏合會帶 ctrlKey，數值小很多 */ clearTimeout(wheelT); wheelT = window.setTimeout(() => stage.endPinch(), 260); }, { passive: false });
let wheelT = 0;
for (const n of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(n, e => e.preventDefault());

// 瀏覽器只在手勢內允許啟動音訊；iOS 只認 touchend / click
for (const n of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) document.addEventListener(n, () => sound.unlock(), { capture: true, passive: true });
/** 切到背景、鎖屏、來電：畫面那邊每格的迴圈會整個停掉，所以這裡直接停。回來給一點時間看清楚，倒數才接著走 */
let hidAt = 0, backAt = 0;
function away(on: boolean) {
  const now = performance.now(), bar = $('#cb', ui)?.getAnimations?.({ subtree: true }) ?? [];
  if (on) { hidAt = now; if (duel.on) stopDuel(); clearTimeout(hotT); bar.forEach(a => a.pause()); return; }
  if (!hidAt || !g) return; g.lastFly += now - hidAt; hidAt = 0; backAt = now + 800; if (rush) rush.hold = Math.max(rush.hold, now + 700); // 連擊的時限也一起順延
  bar.forEach(a => a.play()); if (!g.demo) hot(g.hits > 1);
}
document.addEventListener('visibilitychange', () => { away(document.hidden); if (document.hidden) { sound.suspend(); if (g) store(); } else { sound.resume(); stage.poke(1); followSystem(); if ((sync() || homeDay !== dayKey()) && g?.demo && !sheetOpen && !lanes.on) goHome(); } void keepAwake(); });

addEventListener('keydown', () => document.body.classList.add('typed'), { capture: true, once: true }); // 按過實體鍵，手機平板也顯示鍵盤設定
addEventListener('keydown', e => {
  if ((waiting || waitCore >= 0) && $('.kb', ui)) {
    e.preventDefault(); e.stopPropagation();
    if (e.code === 'Escape') { waiting = null; waitCore = -1; redraw(keySheet); return; }
    if (!bindable(e.code)) return;
    if (!waiting) { bindCore(waitCore, e.code); waitCore = -1; persist(); redraw(keySheet); return; }
    const o = bind(waiting, e.code); waiting = null; persist(); redraw(keySheet);
    if (o) toast(t('swapped', { n: t(('k_' + o) as Key) }));
    return;
  }
  if (e.key === 'Tab' && sheetOpen) {
    const f = [...$('.sheet', ui).querySelectorAll<HTMLElement>('button:not([disabled]),input,textarea,summary,[tabindex="0"]')], a = document.activeElement;
    if (!f.length) return;
    if (e.shiftKey && (a === f[0] || a === $('.sheet', ui))) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === 'Escape') { if (sheetOpen) { if ($('.veil[data-a]', ui)) act('close'); } else if (!g.demo) act('home'); return; }
  if ((e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === 'Enter' && !e.repeat && sheetOpen && document.activeElement === $('.sheet', ui)) { $<HTMLElement>('.sheet .res .cta', ui)?.click(); return; } // 結算：不用先按 Tab
  if (sheetOpen || g.demo) return;
  if (duel.on && !e.repeat && !(e.target as HTMLElement).matches('button:focus-visible') && duel.key(e.code, true, e.timeStamp)) { data.seen.duelKey = 1; e.preventDefault(); return; }
  const a = actionOf(e.code);
  if (!a || (e.repeat && !['left', 'right', 'up', 'down', 'in', 'out', 'prev', 'next'].includes(a))) return;
  // 焦點在按鈕上時，空白鍵留給按鈕
  if (e.code === 'Space' && (e.target as HTMLElement).matches('button:focus-visible') && sel < 0) return;
  e.preventDefault(); hotkey(a);
});
addEventListener('keyup', e => { if (duel.on) duel.key(e.code, false, e.timeStamp); });
const onSize = () => { W = innerWidth; H = innerHeight; insets(); stage.resize(); back.resize(); };
new ResizeObserver(onSize).observe(field);

// ── 主迴圈 ──
let last = performance.now();
/** 曲名旁的長條圖；減少動態時停在固定高度 */
const BARS = 14, bands: number[] = new Array(BARS).fill(0);
let npShown = '', barsAt = 0, npEl: Element | null = null;
function paintBars() {
  if (!S.np && !sheetOpen || document.hidden) return;
  const now = performance.now(); if (now - barsAt < 28) return; barsAt = now;
  if (!npEl?.isConnected) npEl = ui.querySelector('.np > div'); const el = npEl; if (!el) return;
  if (S.calm) bands.fill(S.music > 0 ? 0.35 : 0); else sound.spectrum(bands);
  const key = bands.map(b => Math.round(b * 24)).join(), kids = el.children as HTMLCollectionOf<HTMLElement>;
  if (key === npShown && kids[0].style.transform) return;
  npShown = key; bands.forEach((b, i) => { kids[i].style.transform = `scaleY(${(0.12 + 0.88 * b).toFixed(3)})`; });
}

/** 開場的線框草稿：真的方塊畫出第一格就淡掉，接著才啟動背景、下載音色，不跟方塊搶 */
let splash: HTMLElement | null = $('#boot');
function unveil() {
  const e = splash!; splash = null; canvas.classList.remove('dim'); e.classList.add('off'); setTimeout(() => e.remove(), 500); demoAt = performance.now() + 1800;
  document.fonts.forEach(f => void f.load().catch(() => {}));
  setTimeout(() => back.start(), 30);
  setTimeout(() => void Promise.race([sound.preload(), wait(9000)]).then(install), 500);
  if (S.music || S.sfx) setTimeout(() => sound.prepare(), 1500);
}
/** 有東西在動就每格跑；靜止時、或 Boss 與衝刺因為開著面板而暫停時，一秒三十次，跟背景同一拍 */
function wakeUp() { clearTimeout(nap); if (!raf && !lanes.on) raf = requestAnimationFrame(loop); }
/** 每半秒算一次；打開時迴圈不降速，看到的就是這台裝置真正的幀率 */
let fpsN = 0, fpsAt = 0;
function paintFps(now: number) {
  if (!S.fps) return; const d = now - fpsAt; fpsN++;
  if (d < 500) return; if (d < 2000) fpsEl.textContent = `${Math.round(fpsN * 1000 / d)} fps · ${+stage.res.toFixed(2)}×${soft ? ` · ${t('fpsSoft')}` : ''}`; fpsAt = now; fpsN = 0;
}
for (const n of ['pointerdown', 'keydown', 'wheel']) addEventListener(n, () => { touched = performance.now(); wakeUp(); }, { capture: true, passive: true });
/** 手機省電：螢幕一秒更新 120 次時，方塊自己在動的畫面每兩格畫一次（六十格），少一半的工作；手指正在轉、放手還在滑，或核心戰的音符，照螢幕的速度畫 */
const phone = matchMedia('(pointer: coarse)').matches; let touched = 0;
const spare = (now: number) => phone && S.quality !== 'max' && now > last && now - last < 10.5 && !down?.moved && !stage.spinning;
/** 首頁的方塊開著面板、或二十秒沒人碰時，一秒三十格就夠 */
const dozing = (now: number) => phone && !S.fps && S.quality !== 'max' && !!g?.demo && !down && !splash && (sheetOpen || now - touched > 2e4);
function loop(now: number) {
  if (spare(now)) { raf = 0; try { if (duel.on) { paintFps(now); duel.frame(now); } back.tick(now, idle); } finally { wakeUp(); } return; }
  raf = 0; idle = false; stage.doze = dozing(now);
  paintFps(now);
  try { idle = !((run(now) && !stage.doze) || S.fps || splash || !sheetOpen && (g?.level.layer || rush)); back.tick(now, idle); }
  finally { if (idle) nap = window.setTimeout(wakeUp, 20); else wakeUp(); } // 丟例外也要排下一格
}
/** 做完這一格，回傳 3D 有沒有在動 */
function run(now: number): boolean {
  const dt = (now - last) / 1000; last = now;
  if (!g) return false;
  if (!g.demo && !g.over && !sheetOpen && !document.hidden && dt < 1) { g.ms += dt * 1000; data.stats.ms += dt * 1000; }
  if (g.demo && !held && !sheetOpen && now > demoAt && !down) {
    const f = g.level.arrows.map((_, i) => i).filter(isFree);
    if (f.length) { const i = f[(Math.random() * f.length) | 0]; const cs = g.level.arrows[i].cells; g.gone.add(i); cs.forEach(c => (g.occ[c] = -1)); stage.launch(i); { const p = stage.project(cs[cs.length - 1]); back.pulse('launch', 0.4, p.x, p.y); } demoAt = now + (sound.toBeat(750, 75) ?? 950); } // 有音樂時踩著拍子放
    else if (g.gone.size === g.level.arrows.length) demoClear();
  }
  if (rush && !g.over && !sheetOpen && !document.hidden && now > rush.hold && (now > rush.hold + 1500 || !stage.arriving)) {
    rush.left -= Math.min(dt, 0.25) * 1000; paintClock();
    const s = Math.ceil(rush.left / 1000); if (s <= 10 && s < rush.tick && s > 0) sound.rushTick(s); rush.tick = s;
    if (rush.left <= 0) endRush();
  }
  if (S.clock && !g.demo) paintLeft();
  paintBars(); bossLoop(dt); duel.frame(now); clipCore(); lighten(dt);
  const moved = stage.frame(dt);
  if (moved) {
    if (splash) unveil();
    placeBadges(); for (const s of stamps) { const m = stage.faceMatrix(s.n); s.el.style.visibility = m ? '' : 'hidden'; if (m) s.el.style.transform = m; } const v = stage.view;
    if (!g.demo && !g.over && !rush && stage.isBox && dizzy.turn(v.yaw, dt)) {
      const p = stage.worldToScreen([0, 0, 0]), el = document.createElement('div'); el.className = 'dizzy'; el.style.cssText = `left:${p.x}px;top:${p.y}px`;
      el.innerHTML = [0, 1, 2, 3, 4].map(n => `<i style="animation-delay:${-n * 0.36}s">★</i>`).join(''); fx.append(el); setTimeout(() => el.remove(), 2700);
      stage.release(0, 0); stage.home(); toast(t('dizzyT')); sound.lose(); data.stats.dizzy++; award(); persist();
    }
    if (S.bg === 'scene') back.setView(v.yaw, v.pitch); else geo.setView(v.yaw, v.pitch); }
  return moved;
}

if (!SKINS.some(k => k.id === S.skin)) S.skin = SKINS[0].id;
applySettings(); followSystem();
if (history.state) history.replaceState(null, '');
const link = parseRef(location.hash.slice(1));
try { goHome(); } catch (e) { // 存檔裡有救不回來的東西：別讓人永遠卡在空白畫面
  const raw = backup(), code = document.createElement('textarea'), p = document.createElement('p'), b = document.createElement('button'); document.body.classList.remove('boot'); $('#boot')?.remove();
  code.className = 'code'; code.readOnly = true; code.value = raw; p.textContent = t('bootBad'); b.className = 'cta'; b.textContent = t('bootWipe'); b.onclick = () => { localStorage.removeItem('arrow-cube'); location.reload(); };
  const box = document.createElement('div'); box.style.cssText = 'padding:22vh 24px 0;max-width:460px;margin:auto;pointer-events:auto;text-align:center'; box.append(p, code, b); ui.replaceChildren(box); throw e;
}
// 字型到了才亮出介面，免得先閃一下別的字型；網路慢就不等
void Promise.race([document.fonts.load('20px Huninn', '第關').catch(() => {}), wait(300)]).then(() => document.body.classList.remove('boot'));
if (link) { history.replaceState(null, '', location.pathname + location.search); start(link); }
wakeUp(); // 套用設定時可能已經排了一格；直接再排會變成兩條迴圈，每格都做兩次

if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) Object.assign(window, { game: { get g() { return g; }, stage, tap, blocker, route, isFree, bestFree, canReverse, locked, start, journeyRef, freeRef, dailyRef, data, sound, act, duel, lanes, onset, haptics, get rush() { return rush; }, fire, back, guest, snow, get chains() { return chains; }, pairUp, get sel() { return sel; }, before, clears, parseRef, calls, ready, prepare, isReady, specFor, generate } });
// 更新：新版下載好就換上。在首頁直接重新整理，遊玩中等回到首頁再換，不打斷這一局
const WORKER = import.meta.env.PROD && !OFFLINE && 'serviceWorker' in navigator;
/** 快取整個遊戲；等畫面與音色都到了才做，不跟它們搶網路 */
function install() { if (WORKER) void navigator.serviceWorker.register('./sw.js').catch(() => {}); }
if (WORKER) {
  const sw = navigator.serviceWorker, mine = import.meta.url.split('/').pop()!;
  const check = () => void sw.getRegistration().then(r => r?.update()).catch(() => {});
  sw.addEventListener('controllerchange', async () => {
    // 剛接手的瞬間可能還讀到舊快取，隔一秒再確認；一直都是自己就代表這一頁已經是新版
    for (let k = 0; ; k++) {
      const html = await fetch('./', { cache: 'no-store' }).then(r => (r.ok ? r.text() : mine)).catch(() => mine);
      if (!html.includes(mine)) break;
      if (k === 3) return;
      await wait(1000);
    }
    stale = true;
    if ($('.home', ui) && !sheetOpen && !lanes.on) location.reload();
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
}
