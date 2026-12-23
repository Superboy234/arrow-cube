import './style.css';
import { Stage } from './render/scene.ts';
import { generate, type Level } from './core/gen.ts';
import { CHAPTER, GEN, KINDS, MOD, MODS, dailyRef, dayKey, freeRef, journeyKind, journeyRef, parseRef, refKey, rushRef, specFor, type Kind, type Ref } from './core/levels.ts';
import { THEMES } from './themes.ts';
import { SONG_IDS, Sound, type SongId } from './audio.ts';
import { Backdrop } from './render/backdrop.ts';
import { SKINS } from './skins.ts';
import { ACTIONS, actionOf, bind, bindable, keyOf, label, type Action } from './keys.ts';
import { MEDALS } from './medals.ts';
import { haptics, hapticKind } from './haptics.ts';
import { data, persist, wipe } from './store.ts';
import { t, type Key } from './i18n.ts';

const $ = <T extends HTMLElement = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s)!;
const ui = $('#ui'), canvas = $<HTMLCanvasElement>('#c'), field = $<HTMLLabelElement>('#field'), badges = $('#badges'), live = $('#live');
const S = data.settings;
const sound = new Sound();
const back = new Backdrop($<HTMLCanvasElement>('#b'));
const fx = $('#fx'), vig = $('#vig');
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

let stage: Stage;
try { stage = new Stage(canvas); } catch (e) { ui.innerHTML = `<p style="padding:30vh 24px;text-align:center;font-size:19px">${t('noGl')}</p>`; throw e; }

// ── 圖示 ──
const ic = (d: string, c = 'ic') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const I = {
  gear: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5', go: 'M5 12h13M12 5.5 18.5 12 12 18.5', back: 'M15 5l-7 7 7 7', x: 'M6 6l12 12M18 6 6 18',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5.9 1.1.9 1.7h5.4c0-.6.3-1.2.9-1.7A6 6 0 0 0 12 3z', view: 'M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4M12 12h.01',
  redo: 'M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4 4.5v4.2h4.2', heart: 'M12 20.3C5.2 15.6 3 12.4 3 8.9 3 6.2 5.1 4.2 7.6 4.2c1.8 0 3.4 1 4.4 2.6 1-1.6 2.6-2.6 4.4-2.6 2.5 0 4.6 2 4.6 4.7 0 3.5-2.2 6.7-9 11.4z',
  star: 'M12 3.4l2.6 5.5 6 .8-4.4 4.2 1.1 6L12 17l-5.3 2.9 1.1-6L3.4 9.7l6-.8z',
  pierce: 'M3 12h17M15 6.5 20.5 12 15 17.5M8 5v4M8 15v4M12 7v2M12 15v2', cup: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3.4 4M17 6h3a3 3 0 0 1-3.4 4M12 14v4M8.5 20h7', link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  flat: 'M4 5h16v14H4zM8 15v-5h7M12.5 7.5 15 10l-2.5 2.5', pic: `M12 20.3C5.2 15.6 3 12.4 3 8.9 3 6.2 5.1 4.2 7.6 4.2c1.8 0 3.4 1 4.4 2.6 1-1.6 2.6-2.6 4.4-2.6 2.5 0 4.6 2 4.6 4.7 0 3.5-2.2 6.7-9 11.4zM12 16v-5M9.8 12.8 12 10.6l2.2 2.2`,
  cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9M6.5 13.5l3 1.7', fold: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9M6.5 14.5l5.5 3 5-2.8M15 14.6l2.2-.1-.8 2',
};
const star = (on: boolean, i = 0) => `<svg class="star ${on ? 'yes' : 'no'}" style="animation-delay:${0.25 + i * 0.22}s" viewBox="0 0 24 24"><path d="${I.star}"/></svg>`;
const clock = (ms: number) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// ── 主題 ──
function applyTheme(chapter: number) {
  const th = THEMES.find(x => x.id === S.theme) ?? THEMES[chapter % THEMES.length];
  const r = document.documentElement.style;
  const v: Record<string, string> = { bg0: th.bg[0], bg1: th.bg[1], face: th.face, dot: th.dot, ink: th.ink, soft: th.soft, accent: th.accent, on: th.onAccent, bad: th.bad, heart: th.id === 'persimmon' ? '#fff4e0' : th.bad, star: th.dark ? th.accent : '#eba417' };
  for (const k in v) r.setProperty('--' + k, v[k]);
  r.colorScheme = th.dark ? 'dark' : 'light';
  $<HTMLMetaElement>('meta[name=theme-color]').content = th.bg[0];
  stage.setTheme(th); back.setTheme(th.id, th);
}
const chapterOf = (r: Ref) => (r.mode === 'journey' ? Math.floor((r.n - 1) / CHAPTER) : r.mode === 'daily' || r.mode === 'rush' ? r.n % 5 : KINDS.indexOf(r.kind));
function applySettings() {
  sound.volumes(S.music, S.sfx); haptics.on = S.haptic; stage.calm = S.calm; stage.setSkin(S.skin);
  back.setCalm(S.calm); back.setPaused(!S.bg); $('#b').style.display = S.bg ? '' : 'none';
  document.body.classList.toggle('calm', S.calm);
  document.documentElement.lang = S.lang === 'zh' ? 'zh-Hant' : 'en';
  if (S.haptic) field.htmlFor = 'sw'; else field.htmlFor = 'none';
}

// ── 對局狀態 ──
interface Game {
  ref: Ref; level: Level; demo: boolean;
  occ: Int32Array; gone: Set<number>; failed: Set<number>;
  hearts: number; ms: number; hints: number; revived: boolean;
  burnt: Set<number>; charge: number; pierce: boolean; faces: number[];
  combo: number; best: number; lastFly: number; over: boolean;
}
let g: Game;
/** 限時衝刺：跨多顆方塊的狀態 */
let rush: { seed: number; left: number; score: number; cubes: number; best: number; hold: number; tick: number } | null = null;
const starSum = () => Object.values(data.stars).reduce((a, b) => a + b, 0);
/** 配樂：自動時每三關換一首；翻稜有自己的調性 */
function songFor(r: Ref): SongId {
  if ((SONG_IDS as readonly string[]).includes(S.song)) return S.song as SongId;
  if (r.mode === 'rush') return 'pixel';
  if (r.mode === 'daily') return 'bazaar';
  if (r.mode === 'free') return SONG_IDS[Math.abs(r.seed) % SONG_IDS.length];
  return SONG_IDS[Math.floor((r.n - 1) / 3) % SONG_IDS.length];
}
function floater(text: string, x: number, y: number, cls = '') {
  const e = document.createElement('b'); e.textContent = text; e.className = cls; e.style.left = Math.max(50, Math.min(innerWidth - 50, x)) + 'px'; e.style.top = Math.max(110, y) + 'px';
  fx.append(e); setTimeout(() => e.remove(), 1000);
  while (fx.childElementCount > 8) fx.firstElementChild!.remove();
}
let sheetOpen = false, coach: string | null = null, coachCell = -1, coachTimer = 0, busySwap = 0;

function setup(ref: Ref, level: Level, demo: boolean): Game {
  const occ = new Int32Array(level.topo.count).fill(-1);
  level.arrows.forEach((a, i) => a.cells.forEach(c => (occ[c] = i)));
  const faces = [0, 0, 0, 0, 0, 0];
  if (level.topo.shape.kind === 'box') level.arrows.forEach((_, i) => facesOf(level, i).forEach(n => faces[n]++));
  return { ref, level, demo, occ, faces, burnt: new Set(), charge: 0, pierce: false, gone: new Set(), failed: new Set(), hearts: 3, ms: 0, hints: 0, revived: false, combo: 0, best: 0, lastFly: -9e9, over: false };
}
const facesOf = (l: Level, i: number) => new Set(l.arrows[i].cells.map(c => l.topo.nor[c]));
function blocker(i: number): { k: number; by: number } | null {
  const r = g.level.rays[i];
  for (let k = 0; k < r.length; k++) { const o = g.occ[r[k]]; if (o >= 0 && o !== i) return { k, by: o }; }
  return null;
}
const lockLeft = (i: number) => Math.max(0, g.level.arrows[i].lock - g.gone.size);
const mate = (i: number) => g.level.arrows[i].link;
const isFree = (i: number) => !g.gone.has(i) && !lockLeft(i) && !blocker(i) && (mate(i) < 0 || !blocker(mate(i)));
const fuseLeft = (i: number) => g.level.arrows[i].fuse - g.gone.size;

function store() {
  if (g.demo || rush) { persist(); return; }
  data.save = g.over || (!g.gone.size && g.hearts === 3) ? null
    : { key: refKey(g.ref), gone: [...g.gone], failed: [...g.failed], hearts: g.hearts, ms: g.ms, hints: g.hints, revived: g.revived, gen: GEN, burnt: [...g.burnt], charge: g.charge };
  persist();
}

async function swap(fn: () => void) {
  const me = ++busySwap;
  canvas.classList.add('dim'); badges.innerHTML = ''; badgeEls = [];
  await wait(S.calm ? 0 : 170);
  if (me !== busySwap) return;
  fn();
  canvas.classList.remove('dim');
}

function insets() {
  const land = innerHeight <= 480 && innerWidth > innerHeight, safe = safeArea();
  if (g?.demo) {
    if (land) stage.setInsets(8, 8, innerWidth * 0.17, Math.min(380, innerWidth * 0.44) + 24);
    else if ($('[data-k=look]', ui) && innerWidth < 620) stage.setInsets(14 + safe.t, $('.sheet', ui).offsetHeight + 6);
    else stage.setInsets(138 + safe.t, 236 + safe.b);
    return;
  }
  const res = $('.sheet .res', ui)?.closest<HTMLElement>('.sheet');
  if (res && !land && innerWidth < 620) stage.setInsets(84 + safe.t, res.offsetHeight + 6);
  else if (land) stage.setInsets(58 + safe.t, 8 + safe.b);
  else stage.setInsets(84 + safe.t, 104 + safe.b);
}
function safeArea() {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';
  document.body.append(d); const c = getComputedStyle(d), r = { t: parseFloat(c.paddingTop) || 0, b: parseFloat(c.paddingBottom) || 0 }; d.remove(); return r;
}

// ── 首頁 ──
let demoAt = 0;
function streak() {
  let n = 0; const d = new Date();
  if (!data.daily[dayKey(d)]) d.setDate(d.getDate() - 1);
  while (data.daily[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function loadDemo() {
  g = setup(freeRef('cube', 0), generate({ shape: { kind: 'box', a: 5, b: 5, c: 5 }, wrap: 0, len: [3, 8], bend: 0.5, hard: 0.3, locks: 0, fuses: 0, links: 0, turns: 4, seed: (Math.random() * 1e9) | 0 }), true);
  insets(); stage.load(g.level, g.gone); stage.autoSpin = S.calm ? 0 : 0.28; demoAt = performance.now() + 1800;
}
function goHome() {
  closeSheet(); setCoach(null); rush = null; award(); fx.innerHTML = ''; sound.play(S.song === 'auto' ? 'home' : S.song as SongId); sound.setIntensity(0); back.setProgress(0.6);
  const s = data.save?.gen === GEN ? data.save : null, r = s && parseRef(s.key), today = data.daily[dayKey()], k = streak();
  const mainRef = r ?? journeyRef(data.next);
  const label = mainRef.mode === 'journey' ? t('level', { n: mainRef.n }) : mainRef.mode === 'daily' ? t('daily') : t(mainRef.kind);
  ui.innerHTML = `<main class="home"><header><div><h1 class="logo">箭頭方塊${ic('M4 20V9a4 4 0 0 1 4-4h11M14 .8 19.5 5 14 9.4')}</h1><p>${t('tagline')}</p></div>
    <button class="round" data-a="settings" aria-label="${t('settings')}">${ic(I.gear)}</button></header>
    <nav><button class="go" data-a="play"><span>${label}<small>${s ? t('resume') : t(mainRef.kind)}</small></span>${ic(I.go)}</button>
    <div class="tri"><button data-a="daily">${t('daily')}<small>${today ? t('done') : k ? t('streak', { n: k }) : t(dailyRef().kind)}</small></button>
    <button data-a="rush">${t('rush')}<small>${data.stats.rush ? t('rushD', { n: data.stats.rush }) : t('rush0')}</small></button><button data-a="free">${t('free')}<small>∞</small></button>
    <button data-a="levels">${t('levels')}<small>★ ${starSum()}</small></button><button data-a="look">${t('look')}<small>${t(S.skin as Key)}</small></button>
    <button data-a="medals">${t('medals')}<small>${Object.keys(data.medals).length}/${MEDALS.length}</small></button></div></nav></main>`;
  applyTheme(Math.floor((data.next - 1) / CHAPTER));
  void swap(loadDemo);
}

// ── 開局 ──
function start(ref: Ref, fresh = false) {
  closeSheet(); setCoach(null); fx.innerHTML = '';
  if (ref.mode !== 'rush') rush = null;
  const level = generate(specFor(ref)), save = data.save;
  const wasHome = !g || g.demo;
  g = setup(ref, level, false); sel = -1;
  if (!fresh && save?.gen === GEN && save.key === refKey(ref)) {
    save.burnt?.forEach(i => g.burnt.add(i)); g.charge = save.charge ?? 0;
    save.gone.forEach(i => { if (level.arrows[i]) { g.gone.add(i); facesOf(level, i).forEach(n => g.faces[n]--); level.arrows[i].cells.forEach(c => (g.occ[c] = -1)); } });
    save.failed.forEach(i => g.failed.add(i));
    g.hearts = save.hearts > 0 ? save.hearts : 3; g.ms = save.ms; g.hints = save.hints; g.revived = save.revived;
  } else if (!rush) { data.save = null; persist(); }
  if (wasHome && history.state !== 'game') history.pushState('game', '');
  const title = ref.mode === 'journey' ? t('level', { n: ref.n }) : ref.mode === 'daily' ? t('daily') : ref.mode === 'rush' ? t('rush') : `${t(ref.kind)}・${t(('d' + ref.diff) as Key)}`;
  const tool = (a: string, i: string, k: Key) => `<button data-a="${a}"><span class="round">${ic(i)}</span>${t(k)}</button>`;
  ui.innerHTML = `<div class="hud"><div class="top"><button class="round" data-a="home" aria-label="${t('home')}">${ic(I.back)}</button><div class="mid">${title}<small id="left"></small></div><div class="hearts" id="hearts" role="img"></div></div>
    <div class="bar"><i id="prog"></i></div><div class="combo" id="combo"></div>
    <div class="tools">${tool('restart', I.redo, 'restart')}${tool('hint', I.bulb, 'hint')}${tool('pierce', I.pierce, 'pierce')}${tool('view', I.view, 'view')}</div></div>`;
  applyTheme(chapterOf(ref));
  sound.play(songFor(ref)); paintHud(); paintCharge();
  const game = g;
  void swap(() => {
    insets(); stage.autoSpin = 0; stage.load(level, g.gone);
    g.failed.forEach(i => { if (!g.gone.has(i)) stage.markFailed(i); });
    g.burnt.forEach(i => { if (!g.gone.has(i)) stage.markBurnt(i); });
    stage.setProgress(g.gone.size / level.arrows.length);
    if (rush) rush.hold = performance.now() + (S.calm ? 100 : 700);
    makeBadges(); 
    setTimeout(() => { if (g === game) intro(); }, S.calm ? 50 : 800);
  });
}
function paintHud(pop = false) {
  const n = g.level.arrows.length, left = n - g.gone.size;
  $('#left').textContent = rush ? `${t('score')} ${rush.score}` : t('left', { n: left });
  const h = $('#hearts');
  h.setAttribute('aria-label', S.zen ? '∞' : t('hearts', { n: g.hearts }));
  if (rush) { h.innerHTML = '<span id="clock"></span>'; paintClock(); } else h.innerHTML = S.zen ? `<span style="color:var(--soft);font-size:24px;padding-right:8px">∞</span>` : [0, 1, 2].map(i => `<svg viewBox="0 0 24 24" class="${i < g.hearts ? '' : 'off'} ${pop && i === g.hearts ? 'pop' : ''}"><path d="${I.heart}"/></svg>`).join('');
  $('#prog').style.transform = `scaleX(${g.gone.size / n})`;
  sound.setIntensity(rush ? 0.75 : 0.08 + (g.gone.size / n) * 0.92);
  stage.setProgress(g.gone.size / n); back.setProgress(g.gone.size / n);
}
function paintClock() { const c = $('#clock', ui); if (c && rush) { c.textContent = (Math.max(0, rush.left) / 1000).toFixed(rush.left < 10000 ? 1 : 0); c.classList.toggle('hurry', rush.left < 10000); } }
function paintCharge() {
  const b = $('[data-a=pierce]', ui); if (!b) return;
  b.style.setProperty('--c', String(Math.min(1, g.charge))); b.classList.toggle('full', g.charge >= 1); b.classList.toggle('on', g.pierce);
}
function charge(v: number) {
  const was = g.charge; g.charge = Math.min(1, g.charge + v); paintCharge();
  if (was < 1 && g.charge >= 1) { sound.pierceReady(); haptics.unlock(); if (once('pierce')) setCoach('pierce', 'c11', -1, 5000); }
}
/** 失誤的代價：一般扣愛心，衝刺扣時間 */
function penalty() {
  vig.classList.remove('on'); void vig.offsetWidth; vig.classList.add('on');
  if (rush) { rush.left -= 4000; floater('−4', innerWidth - 60, 120, 'bad'); paintClock(); return; }
  if (S.zen) { store(); return; }
  g.hearts--; paintHud(true); live.textContent = t('hearts', { n: g.hearts });
  if (g.hearts <= 0) { g.over = true; store(); setTimeout(lose, 620); } else store();
}

// ── 鎖的數字 ──
type Badge = { el: HTMLElement; i: number; k: 'lock' | 'fuse' | 'link' };
let badgeEls: Badge[] = [];
function makeBadges() {
  badges.innerHTML = ''; badgeEls = [];
  const add = (i: number, k: Badge['k'], html: string) => { const el = document.createElement('i'); el.className = k; el.innerHTML = html; badges.append(el); badgeEls.push({ el, i, k }); };
  g.level.arrows.forEach((a, i) => {
    if (g.gone.has(i)) return;
    if (a.lock) { const n = lockLeft(i); stage.setLocked(i, n > 0); if (n) add(i, 'lock', String(n)); }
    if (a.fuse && !g.burnt.has(i)) add(i, 'fuse', String(fuseLeft(i)));
    if (a.link >= 0) add(i, 'link', ic(I.link));
  });
}
function refreshBadges() {
  let opened = false, urgent = 99;
  badgeEls = badgeEls.filter(({ el, i, k }) => {
    if (g.gone.has(i)) { el.remove(); return false; }
    if (k === 'lock') { const n = lockLeft(i); if (n) { el.textContent = String(n); return true; } el.remove(); stage.setLocked(i, false); opened = true; return false; }
    if (k === 'fuse') {
      const n = fuseLeft(i);
      if (n > 0) { el.textContent = String(n); el.classList.toggle('hot', n <= 3); urgent = Math.min(urgent, n); return true; }
      el.remove(); g.burnt.add(i); stage.markBurnt(i); sound.burn(); haptics.burn(); back.pulse('hit', 0.7);
      const c = g.level.arrows[i].cells, p = stage.project(c[c.length - 1]); floater(t('burnt'), p.x, p.y, 'bad');
      penalty(); return false;
    }
    return true;
  });
  if (urgent <= 3) sound.fuse(urgent);
  if (opened) { sound.unlockChime(); setTimeout(() => haptics.unlock(), 90); }
}
function placeBadges() {
  for (const { el, i, k } of badgeEls) {
    const c = g.level.arrows[i].cells, p = stage.project(k === 'link' ? c[0] : c[Math.max(0, c.length - 2)]);
    el.style.transform = `translate(${p.x}px,${p.y}px) scale(${Math.min(1.2, Math.max(0.72, stage.cellPx / 30))})`;
    el.style.opacity = p.front ? '1' : '0';
  }
  const f = $('.finger', ui);
  if (f && coachCell >= 0) { const p = stage.project(coachCell); f.style.transform = `translate(${p.x}px,${p.y}px)`; f.style.visibility = p.front ? '' : 'hidden'; }
}

// ── 教學 ──
function setCoach(id: string | null, key?: Key, cell = -1, ttl = 0) {
  clearTimeout(coachTimer);
  coach = id; coachCell = cell;
  ui.querySelectorAll('.coach,.finger').forEach(e => e.remove());
  if (!id || !key) return;
  $('.hud', ui)?.insertAdjacentHTML('beforeend', `<div class="coach">${t(key)}</div>`);
  if (cell >= 0) ui.insertAdjacentHTML('beforeend', '<div class="finger"></div>');
  live.textContent = t(key);
  if (ttl) coachTimer = window.setTimeout(() => setCoach(null), ttl);
  stage.poke();
}
const once = (k: string) => { if (data.seen[k]) return false; data.seen[k] = 1; persist(); return true; };
const headCell = (i: number) => { const c = g.level.arrows[i].cells; return c[c.length - 1]; };
function intro() {
  if (g.over || g.demo) return;
  const { ref } = g;
  if (ref.kind === 'cube' && once('cube')) setCoach('spin', 'c4');
  else if (ref.mode === 'journey' && ref.n === 1 && !g.gone.size) { const i = bestFree(); if (i >= 0) setCoach('tap', 'c1', headCell(i)); }
  else if (ref.mode === 'journey' && ref.n === 2 && once('hold')) setCoach('hold', 'c3', headCell(bestFree()));
  else if (ref.kind === 'fold' && once('fold')) setCoach('fold', 'c5', -1, 6500);
  else if (g.level.topo.bend.some(b => b >= 0) && once('turn')) setCoach('turn', 'c8', -1, 6500);
  else if (badgeEls.some(b => b.k === 'link') && once('pair')) setCoach('pair', 'c9', -1, 6500);
  else if (badgeEls.some(b => b.k === 'fuse') && once('fuse')) setCoach('fuse', 'c10', -1, 6500);
  else if (badgeEls.some(b => b.k === 'lock') && once('lock')) setCoach('lock', 'c6', -1, 6500);
  else if (stage.cellPx < 25 && hapticKind !== 'none' && once('zoom')) setCoach('zoom', 'c7', -1, 4500);
}

/** 能走的箭裡，放走後能解放最多其他箭的那一支 */
function bestFree(): number {
  let best = -1, bs = -1;
  for (let i = 0; i < g.level.arrows.length; i++) {
    if (!isFree(i)) continue;
    const cs = g.level.arrows[i].cells;
    let s = 0;
    for (let j = 0; j < g.level.arrows.length; j++) if (j !== i && !g.gone.has(j) && blocker(j)?.by === i) s++;
    const fu = g.level.arrows[i].fuse; if (fu && !g.burnt.has(i) && fuseLeft(i) <= 4) s += 20 - fuseLeft(i); // 快燒完的優先
    if (stage.isBox && stage.project(cs[cs.length - 1]).front) s += 0.5;
    if (s > bs) { bs = s; best = i; }
  }
  return best;
}

// ── 出手 ──
function tap(i: number) {
  if (g.over || g.gone.has(i)) return;
  if (g.pierce) { fire(i, true); return; }
  const lk = lockLeft(i);
  if (lk) { stage.wiggle(i); sound.locked(); haptics.locked(); toast(t('lockT', { n: lk })); return; }
  // 連動：任一邊被擋，就由被擋的那支去撞
  const j = !blocker(i) && mate(i) >= 0 && blocker(mate(i)) ? mate(i) : i, b = blocker(j);
  if (b) { stage.bump(j, b.k, b.by); if (j !== i) stage.wiggle(i); g.combo = 0; return; }
  fire(i, false);
}
function fire(i: number, phantom: boolean) {
  const { level } = g, ids = mate(i) >= 0 && !g.gone.has(mate(i)) ? [i, mate(i)] : [i], now = performance.now();
  g.combo = now - g.lastFly < 1700 ? g.combo + 1 : 1; g.lastFly = now; g.best = Math.max(g.best, g.combo);
  const cells = level.arrows[i].cells, at = stage.project(cells[cells.length - 1]), cleared: number[] = [];
  for (const k of ids) {
    if (level.arrows[k].fuse && !g.burnt.has(k)) data.stats.fuses++;
    if (level.rays[k].some(c => level.topo.bend[c] >= 0)) data.stats.bends++;
    g.gone.add(k); for (const c of level.arrows[k].cells) g.occ[c] = -1;
    stage.launch(k);
    if (stage.isBox) for (const n of facesOf(level, k)) if (!--g.faces[n]) cleared.push(n);
  }
  if (phantom) { g.pierce = false; g.charge = 0; data.stats.pierces++; stage.setPierce(false); sound.pierce(); paintCharge(); setCoach(null); }
  if (ids.length > 1) { sound.pair(g.combo); data.stats.pairs++; } // pair 本身已含起飛聲
  else sound.fly(g.combo, level.rays[i].length + cells.length, (at.x / innerWidth) * 1.6 - 0.8);
  haptics.fly(g.combo); back.pulse('launch', Math.min(1, 0.35 + g.combo * 0.06), at.x, at.y);
  if (g.demo) return;
  data.total += ids.length; data.stats.combo = Math.max(data.stats.combo, g.combo);
  if (g.combo >= 3) {
    const c = $('#combo'), w = ({ 5: 'w5', 10: 'w10', 20: 'w20', 30: 'w30' } as Record<number, Key>)[g.combo];
    c.textContent = '×' + g.combo + (w ? ' ' + t(w) : ''); c.style.fontSize = Math.min(52, 30 + g.combo) + 'px'; c.classList.remove('on'); void c.offsetWidth; c.classList.add('on');
  }
  if (rush) { const pts = ids.length * (1 + Math.floor(g.combo / 5)); rush.score += pts; rush.left += 700 * ids.length; rush.best = Math.max(rush.best, g.combo); floater('+' + pts, at.x, at.y - 26); }
  if (!phantom) charge((g.combo >= 3 ? 0.1 : 0.06) * ids.length);
  const done = g.gone.size === level.arrows.length;
  if (!done) { refreshBadges(); cleared.forEach((n, k) => { const me = g; setTimeout(() => { if (g === me) faceDone(n); }, 260 + k * 160); }); }
  if (stage.isBox) data.stats.faces += cleared.length;
  if (g.over) return; // 倒數燒掉最後一顆愛心
  paintHud(); award();
  if (coach === 'tap' || coach === 'hold' || coach === 'spin') { if (g.ref.n === 1 && once('block')) setCoach('block', 'c2', -1, 5500); else setCoach(null); }
  if (done) { g.over = true; badges.innerHTML = ''; badgeEls = []; store(); if (rush) nextCube(); else void win(); return; }
  store();
  if (stage.isBox) { const me = g; setTimeout(() => { if (g === me && !g.over && !stage.anyVisible()) { const n = bestFree(); if (n >= 0) stage.focus(n); } }, 420); }
}
function faceDone(n: number) {
  stage.faceClear(n); sound.face(); haptics.face(); back.pulse('face', 1);
  const c = g.level.topo.nor.indexOf(n), p = stage.project(c), h = (g.level.topo.shape as { a: number }).a / 2, q = stage.worldToScreen([0, 1, 2].map(a => (n >> 1 === a ? (n & 1 ? -h : h) : 0)) as [number, number, number]);
  if (p.front) floater(t('faceClr'), q.x, q.y, 'big');
}
let medalQ = 0;
function award() {
  for (const m of MEDALS) if (!data.medals[m.id] && m.now({ ...data, streak: streak() }) >= m.goal) {
    data.medals[m.id] = 1; persist();
    const at = Math.max(performance.now(), medalQ); medalQ = at + 2600;
    setTimeout(() => { const e = document.createElement('div'); e.className = 'medal'; e.innerHTML = `${ic(I.cup)}<span>${t('gotMedal', { n: t(('a_' + m.id) as Key) })}</span>`; document.body.append(e); sound.medal(); haptics.star(); live.textContent = e.textContent; setTimeout(() => e.remove(), 2500); }, at - performance.now() + 500);
  }
}

// ── 限時衝刺 ──
function startRush() { rush = { seed: (Math.random() * 1e9) | 0, left: 60000, score: 0, cubes: 0, best: 0, hold: Infinity, tick: 11 }; start(rushRef(rush.seed, 0)); }
function nextCube() {
  const r = rush!, me = g, ch = g.charge, co = g.combo, lf = g.lastFly;
  r.cubes++; r.left += 6000; r.hold = Infinity; sound.rushNext(); haptics.face(); back.pulse('face', 1); stage.celebrate(); floater('+6', innerWidth - 60, 120, 'big');
  setTimeout(() => { if (rush !== r || g !== me) return; start(rushRef(r.seed, r.cubes)); g.charge = ch; g.combo = co; g.lastFly = lf + 1700; paintCharge(); }, 620);
}
function endRush() {
  const r = rush!; g.over = true; r.left = 0; paintClock(); setCoach(null); stage.setPierce(false);
  const rec = r.score > data.stats.rush; data.stats.rush = Math.max(data.stats.rush, r.score); data.stats.cubes = Math.max(data.stats.cubes, r.cubes); award(); persist();
  if (rec) { sound.win(); haptics.win(); back.pulse('win', 1); } else { sound.lose(); haptics.lose(); }
  sheet(`<div class="res"><h2>${t(rec ? 'newBest' : 'timeUp')}</h2><div class="nums huge"><div>${r.score}<small>${t('score')}</small></div></div><div class="nums"><div>${r.cubes}<small>${t('cubes')}</small></div><div>×${r.best}<small>${t('combo')}</small></div><div>${data.stats.rush}<small>${t('bestIs', { n: '' }).trim()}</small></div></div>
    <button class="cta" data-a="rush">${t('again')}</button><button class="cta alt" style="margin-top:10px" data-a="home">${t('home')}</button></div>`, false);
}
stage.ev = {
  onExit(i, at) { stage.ripple(at, 0.9); stage.burst(at, stage.arrowColor(i), 7 + Math.min(g.combo, 8) * 2); },
  onHit(i) {
    sound.hit(); haptics.hit(); back.pulse('hit', 1);
    if (g.demo || g.over || stage.level !== g.level) return; // 換關淡出期間，舊盤面的碰撞不算
    if (coach === 'tap') setCoach('block', 'c2', -1, 5500);
    if (g.failed.has(i)) return; // 同一支箭只罰一次
    g.failed.add(i); stage.markFailed(i); penalty();
  },
  onIdle() {},
};

let toastTimer = 0;
function toast(s: string) {
  if (!$('.hud', ui) && !$('.sheet', ui)) return;
  ui.querySelectorAll('.coach').forEach(e => e.remove());
  ui.insertAdjacentHTML('beforeend', `<div class="coach">${s}</div>`); live.textContent = s;
  clearTimeout(toastTimer); toastTimer = window.setTimeout(() => ui.querySelectorAll('.coach').forEach(e => e.remove()), 1900);
}

async function win() {
  const me = g;
  const stars = S.zen || g.revived ? 1 : Math.max(1, Math.min(g.hearts, g.hints ? 2 : 3));
  const { ref } = g;
  if (ref.mode === 'journey') { data.stars[ref.n] = Math.max(data.stars[ref.n] ?? 0, stars); if (ref.n >= data.next) data.next = ref.n + 1; }
  if (ref.mode === 'daily') { const k = String(ref.n).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3'), o = data.daily[k]; data.daily[k] = { stars: Math.max(o?.stars ?? 0, stars), ms: o ? Math.min(o.ms, g.ms) : g.ms }; }
  if (stars === 3) data.stats.flawless++;
  data.save = null; award(); persist(); setCoach(null);
  await wait(430); if (g !== me) return;
  stage.celebrate(); back.pulse('win', 1); sound.win(); haptics.win();
  await wait(S.calm ? 300 : 950); if (g !== me) return;
  const nextA = ref.mode === 'journey' ? ['next', t('next')] : ref.mode === 'free' ? ['another', t('another')] : ['home', t('home')];
  sheet(`<div class="res"><div class="stars" role="img" aria-label="${stars}/3">${[0, 1, 2].map(i => star(i < stars, i)).join('')}</div><h2>${t(('win' + stars) as Key)}</h2>
    <div class="nums"><div>${clock(g.ms)}<small>${t('time')}</small></div><div>${g.level.arrows.length}<small>${t('arrows')}</small></div><div>×${g.best}<small>${t('combo')}</small></div></div>
    <button class="cta" data-a="${nextA[0]}">${nextA[1]}</button><div class="pair"><button class="cta alt" data-a="retry">${t('again')}</button><button class="cta alt" data-a="share">${t('share')}</button></div></div>`, false);
  for (let i = 0; i < stars; i++) setTimeout(() => { if (g === me) { sound.star(i); haptics.star(); } }, 330 + i * 220);
}
function lose() {
  sound.lose(); haptics.lose(); setCoach(null);
  sheet(`<div class="res"><h2>${t('loseT')}</h2><p class="note">${t('loseD', { n: g.level.arrows.length - g.gone.size })}</p>
    <button class="cta" data-a="revive">${t('revive')}</button><div class="pair"><button class="cta alt" data-a="retry">${t('restart')}</button><button class="cta alt" data-a="home">${t('home')}</button></div></div>`, false);
}

// ── 面板 ──
let backTo: HTMLElement | null = null;
function sheet(html: string, dismiss = true) {
  closeSheet(false); sheetOpen = true; backTo = document.activeElement as HTMLElement;
  ui.insertAdjacentHTML('beforeend', `<div class="veil" ${dismiss ? 'data-a="close"' : ''}></div><section class="sheet" role="dialog" aria-modal="true" tabindex="-1">${html}</section>`);
  $('.sheet', ui).focus({ preventScroll: true });
  if (!g.demo) insets();
}
function closeSheet(refocus = true) { if (!sheetOpen) return; const look = !!$('[data-k=look]', ui); ui.querySelectorAll('.veil,.sheet').forEach(e => e.remove()); sheetOpen = false; if (look) { insets(); if (S.song !== 'auto') sound.setIntensity(0.1); } if (refocus && backTo?.isConnected) backTo.focus({ preventScroll: true }); }
const head = (k: Key) => `<header><h2>${t(k)}</h2><button class="round" data-a="close" aria-label="${t('close')}">${ic(I.x)}</button></header>`;

function settingsSheet() {
  const range = (k: 'music' | 'sfx') => `<label class="row"><span>${t(k)}</span><input type="range" min="0" max="100" value="${S[k] * 100}" style="--v:${S[k] * 100}%" data-r="${k}"></label>`;
  const tog = (k: 'haptic' | 'zen' | 'calm' | 'bg', d?: Key) => `<button class="row" role="switch" aria-checked="${S[k]}" data-a="tog:${k}"><span>${t(k)}${d ? `<small>${t(d)}</small>` : ''}</span><span class="tog"><i></i></span></button>`;
  sheet(`${head('settings')}<div class="scroll">${range('music')}${range('sfx')}${hapticKind === 'tick' ? `<p class="note" style="margin:0">${t('silent')}</p>` : ''}${tog('haptic', hapticKind === 'tick' ? 'hTick' : hapticKind === 'none' ? 'hNone' : undefined)}
    ${tog('zen', 'zenD')}${tog('bg')}${tog('calm')}<button class="row" data-a="keys"><span>${t('keys')}</span><span class="more">${ic(I.go)}</span></button>
    <div class="row">${t('lang')}<div class="chips" style="margin:0"><button class="chip" aria-pressed="${S.lang === 'zh'}" data-a="lang:zh">中文</button><button class="chip" aria-pressed="${S.lang === 'en'}" data-a="lang:en">English</button></div></div>
    <button class="row danger" data-a="wipe">${t('wipe')}</button></div>`);
}
function lookSheet() {
  const n = starSum(), th = ['auto', ...THEMES.map(x => x.id)].map(id => { const x = THEMES.find(y => y.id === id); return `<button class="chip" aria-pressed="${S.theme === id}" data-a="theme:${id}">${x ? `<b style="background:${x.arrows[0]};border-color:${x.bg[0]}"></b>` : ''}${t(id as Key)}</button>`; }).join('');
  sheet(`${head('look')}<div class="scroll" data-k="look"><h3>${t('skin')}</h3><div class="chips">${SKINS.map(k => `<button class="chip ${n < k.need ? 'lockd' : ''}" aria-pressed="${S.skin === k.id}" data-a="skin:${k.id}">${t(k.id as Key)}${n < k.need ? `<small>★${k.need}</small>` : ''}</button>`).join('')}</div>
    <h3>${t('theme')}</h3><div class="chips">${th}</div><h3>${t('song')}</h3><div class="chips">${['auto', ...SONG_IDS].map(id => `<button class="chip" aria-pressed="${S.song === id}" data-a="song:${id}">${t(id === 'auto' ? 'songAuto' : id as Key)}</button>`).join('')}</div></div>`);
  insets();
}
function medalSheet() {
  const d = { ...data, streak: streak() };
  sheet(`${head('medals')}<div class="scroll">${MEDALS.map(m => { const v = Math.min(m.goal, m.now(d)), ok = data.medals[m.id]; return `<div class="md ${ok ? 'got' : ''}"><span class="round">${ic(I.cup)}</span><div>${t(('a_' + m.id) as Key)}<small>${t(('a_' + m.id + 'D') as Key)}</small>${ok ? '' : `<div class="mb"><i style="width:${(v / m.goal) * 100}%"></i></div>`}</div><em>${ok ? '' : `${v}/${m.goal}`}</em></div>`; }).join('')}</div>`);
}
let waiting: Action | null = null;
function keySheet() {
  sheet(`${head('keys')}<div class="scroll"><p class="note">${t('keysD')}</p>${ACTIONS.map(a => `<div class="row"><span>${t(('k_' + a) as Key)}</span><button class="kb ${waiting === a ? 'wait' : ''}" data-a="bind:${a}">${waiting === a ? t('press') : label(keyOf(a))}</button></div>`).join('')}<button class="cta alt" style="margin-top:10px" data-a="keyreset">${t('keyReset')}</button></div>`);
}
/** 鍵盤選箭：在看得到的箭之間循環 */
let sel = -1, musicWas = 0.7;
function choose(d: number) {
  const seen = g.level.arrows.map((_, i) => i).filter(i => !g.gone.has(i) && stage.project(headCell(i)).front);
  if (!seen.length) return;
  const k = seen.indexOf(sel); sel = seen[k < 0 ? (d > 0 ? 0 : seen.length - 1) : (k + d + seen.length) % seen.length];
  stage.setHold({ i: sel, blocked: blocker(sel)?.by ?? -1 }); haptics.peek(); sound.press();
}
function hotkey(a: Action) {
  switch (a) {
    case 'left': stage.nudge(-1, 0); break; case 'right': stage.nudge(1, 0); break;
    case 'up': stage.nudge(0, -1); break; case 'down': stage.nudge(0, 1); break;
    case 'in': stage.pinch(1.18, innerWidth / 2, innerHeight / 2); break; case 'out': stage.pinch(1 / 1.18, innerWidth / 2, innerHeight / 2); stage.endPinch(); break;
    case 'prev': choose(-1); break; case 'next': choose(1); break;
    case 'fire': if (sel >= 0 && !g.gone.has(sel)) { const i = sel; tap(i); if (g.gone.has(i)) sel = -1; } break;
    case 'mute': if (S.music > 0) { musicWas = S.music; S.music = 0; } else S.music = musicWas; persist(); applySettings(); break;
    default: act(a);
  }
}
let fk: Kind = 'cube', fd = 1, fm = 0;
function freeSheet() {
  sheet(`${head('free')}<div class="scroll"><div class="kinds">${KINDS.map(k => `<button class="kind" aria-pressed="${k === fk}" data-a="fk:${k}">${ic(I[k])}${t(k)}<small>${t((k + 'D') as Key)}</small></button>`).join('')}</div>
    <div class="chips">${[0, 1, 2, 3].map(d => `<button class="chip" aria-pressed="${d === fd}" data-a="fd:${d}">${t(('d' + d) as Key)}</button>`).join('')}</div><h3>${t('mods')}</h3><div class="chips">${MODS.map(m => `<button class="chip" aria-pressed="${!!(fm & MOD[m])}" data-a="fm:${m}">${t(('m' + m) as Key)}</button>`).join('')}</div></div><button class="cta" data-a="fgo">${t('play')}</button>`);
}
function levelSheet() {
  const chs = Math.floor((data.next - 1) / CHAPTER) + 1;
  let h = '';
  for (let c = 0; c < chs; c++) {
    h += `<div class="chap"><h3>${t('chapter', { n: c + 1 })}</h3><div class="lv">`;
    for (let i = 1; i <= CHAPTER; i++) { const n = c * CHAPTER + i, s = data.stars[n] ?? 0; h += `<button data-a="lv:${n}" ${n > data.next ? 'disabled' : ''} class="${n === data.next ? 'now' : ''}" aria-label="${t('level', { n })} ${t(journeyKind(n))} ${s}/3">${n}<span>${n < data.next ? [0, 1, 2].map(k => star(k < s)).join('') : ''}</span></button>`; }
    h += '</div></div>';
  }
  sheet(`${head('levels')}<div class="scroll">${h}</div>`);
  $('.now', ui)?.scrollIntoView({ block: 'center' });
}
/** 重畫面板但保留捲動位置與焦點 */
function redraw(fn: () => void) { const y = $('.scroll', ui)?.scrollTop ?? 0, a = (document.activeElement as HTMLElement)?.dataset?.a; fn(); $('.sheet', ui).style.animation = 'none'; $('.veil', ui).style.animation = 'none'; $('.scroll', ui).scrollTop = y; if (a) $(`[data-a="${a}"]`, ui)?.focus({ preventScroll: true }); }

async function share() {
  const url = location.origin + location.pathname + '#' + refKey(g.ref);
  const l = g.ref.mode === 'journey' ? t('level', { n: g.ref.n }) : g.ref.mode === 'daily' ? t('daily') : t(g.ref.kind);
  const text = t('shareTxt', { l, s: '★'.repeat($('.stars', ui)?.querySelectorAll('.yes').length ?? 0), t: clock(g.ms) });
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: '箭頭方塊', text, url });
    else { await navigator.clipboard.writeText(`${text} ${url}`); toast(t('copied')); }
  } catch { /* 使用者取消分享 */ }
}

let wipeArm = false;
function act(a: string) {
  const [k, v] = a.split(':');
  if (k !== 'close') sound.ui();
  haptics.peek();
  if (k !== 'wipe') wipeArm = false;
  switch (k) {
    case 'play': { const r = data.save?.gen === GEN ? parseRef(data.save.key) : null; start(r ?? journeyRef(data.next)); break; }
    case 'daily': start(dailyRef()); break;
    case 'free': freeSheet(); break;
    case 'levels': levelSheet(); break;
    case 'settings': settingsSheet(); break;
    case 'close': closeSheet(); break;
    case 'home': if (history.state === 'game') history.back(); else goHome(); break;
    case 'fk': fk = v as Kind; redraw(freeSheet); break;
    case 'fm': fm ^= MOD[v as keyof typeof MOD]; redraw(freeSheet); break;
    case 'rush': startRush(); break;
    case 'keys': waiting = null; keySheet(); break;
    case 'bind': waiting = waiting === v ? null : v as Action; redraw(keySheet); break;
    case 'keyreset': S.keys = {}; waiting = null; persist(); redraw(keySheet); break;
    case 'look': lookSheet(); break;
    case 'medals': medalSheet(); break;
    case 'skin': { const k = SKINS.find(x => x.id === v)!, need = k.need - starSum(); if (need > 0) { toast(t('needStar', { n: need })); break; } S.skin = v; persist(); stage.setSkin(v); redraw(lookSheet); break; }
    case 'song': S.song = v; persist(); sound.play(v === 'auto' ? 'home' : v as SongId); sound.setIntensity(v === 'auto' ? 0 : 0.7); redraw(lookSheet); break;
    case 'pierce': if (g.over) break; if (g.charge < 1) { toast(t('pierceNo')); break; } g.pierce = !g.pierce; stage.setPierce(g.pierce); paintCharge(); setCoach(null); if (g.pierce) toast(t('pierceOn')); break;
    case 'fd': fd = +v; redraw(freeSheet); break;
    case 'fgo': start(freeRef(fk, fd, fm), true); break;
    case 'lv': start(journeyRef(+v)); break;
    case 'next': start(journeyRef(g.ref.n + 1)); break;
    case 'another': start(freeRef(g.ref.kind, g.ref.diff, g.ref.mods), true); break;
    case 'restart': case 'retry': if (rush) startRush(); else start(g.ref, true); break;
    case 'revive': g.over = false; g.hearts = 3; g.revived = true; closeSheet(); insets(); paintHud(); refreshBadges(); store(); break;
    case 'share': void share(); break;
    case 'view': stage.home(); break;
    case 'hint': {
      if (g.over) break;
      const i = bestFree(); if (i < 0) break;
      if (!g.hints && !S.zen && once('hintStar')) toast(t('hintStar'));
      g.hints++; stage.setHint(i); stage.focus(i); store(); break;
    }
    case 'tog': { const s = v as 'haptic' | 'zen' | 'calm' | 'bg'; S[s] = !S[s]; persist(); applySettings(); if (s === 'haptic' && S.haptic) haptics.fly(3); if (s === 'calm' && g.demo) stage.autoSpin = S.calm ? 0 : 0.28; redraw(settingsSheet); break; }
    case 'theme': S.theme = v; persist(); applyTheme(g.demo ? Math.floor((data.next - 1) / CHAPTER) : chapterOf(g.ref)); redraw(lookSheet); break;
    case 'lang': S.lang = v as 'zh' | 'en'; persist(); applySettings(); goHome(); settingsSheet(); break;
    case 'wipe': if (!wipeArm) { wipeArm = true; $('[data-a=wipe]', ui).textContent = t('wipeQ'); } else { wipeArm = false; wipe(); goHome(); } break;
  }
}
ui.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (b) act(b.dataset.a!); });
ui.addEventListener('input', e => {
  const r = e.target as HTMLInputElement, k = r.dataset.r as 'music' | 'sfx' | undefined;
  if (!k) return;
  S[k] = +r.value / 100; r.style.setProperty('--v', r.value + '%'); applySettings();
});
ui.addEventListener('change', e => { if ((e.target as HTMLElement).dataset.r === 'sfx') sound.fly(1, 4); persist(); });
addEventListener('popstate', () => {
  const to = parseRef(location.hash.slice(1)); // 在已開啟的分頁貼上分享連結
  if (to) { history.replaceState(null, '', location.pathname + location.search); goHome(); start(to); return; }
  if (g.demo) { closeSheet(); return; }
  if (sheetOpen && !g.over) { closeSheet(); history.pushState('game', ''); return; }
  goHome();
});

// ── 觸控：點、按住預覽、拖曳、雙指 ──
const pts = new Map<number, { x: number; y: number }>();
let down: { x: number; y: number; t: number; i: number; moved: boolean; peek: number; multi: boolean } | null = null;
let hist: { x: number; y: number; t: number }[] = [];
let hitTap = false, pinchD = 0;
const slop = (e: PointerEvent) => (e.pointerType === 'mouse' ? 5 : 11);

canvas.addEventListener('pointerdown', e => {
  if (sheetOpen || (e.pointerType === 'mouse' && e.button !== 0)) return;
  try { canvas.setPointerCapture(e.pointerId); } catch { /* 合成事件沒有真實 pointer */ }
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 1) {
    const i = g.over || stage.level !== g.level ? -1 : stage.pick(e.clientX, e.clientY);
    down = { x: e.clientX, y: e.clientY, t: performance.now(), i, moved: false, peek: 0, multi: false };
    sel = -1; hist = []; hitTap = false; stage.release(0, 0);
    if (i >= 0) { stage.setHold({ i, blocked: lockLeft(i) ? -1 : blocker(i)?.by ?? -1 }); down.peek = window.setTimeout(() => { if (down && !down.moved) haptics.peek(); }, 380); }
  } else if (pts.size === 2 && down) {
    down.multi = down.moved = true; clearTimeout(down.peek); stage.setHold(null);
    const [a, b] = [...pts.values()]; pinchD = Math.hypot(a.x - b.x, a.y - b.y); 
  }
});
canvas.addEventListener('pointermove', e => {
  const p = pts.get(e.pointerId);
  if (!p || !down) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (pts.size === 1) {
    if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) > slop(e)) { down.moved = true; clearTimeout(down.peek); stage.setHold(null); if (coach === 'spin' && !g.demo) { setCoach(null); if (g.ref.n === 1) coachTimer = window.setTimeout(intro, 900); } }
    if (down.moved) { stage.drag(dx, dy); hist.push({ x: e.clientX, y: e.clientY, t: performance.now() }); if (hist.length > 6) hist.shift(); p.x = e.clientX; p.y = e.clientY; }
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
  if (!pts.delete(e.pointerId) || !down) return;
  if (pts.size) { hist = []; return; }
  const d = down; down = null; clearTimeout(d.peek); stage.setHold(null);
  if (d.multi) { stage.endPinch(); stage.release(0, 0); return; }
  if (d.moved) {
    const a = hist[0], b = hist[hist.length - 1], now = performance.now();
    if (a && b && b.t > a.t && now - b.t < 60) stage.release((b.x - a.x) / ((b.t - a.t) / 1000), (b.y - a.y) / ((b.t - a.t) / 1000)); else stage.release(0, 0);
    if (g.demo) setTimeout(() => { if (g.demo && !down) stage.autoSpin = S.calm ? 0 : 0.28; }, 2200);
    return;
  }
  // 按超過 0.38 秒視為只看路線，放開不會出手
  if (!cancel && d.i >= 0 && performance.now() - d.t < 380) { hitTap = true; tap(d.i); if (g.demo) demoAt = performance.now() + 2500; }
  else if (d.i >= 0 && coach === 'hold') setCoach(null);
};
canvas.addEventListener('pointerup', e => up(e, false));
canvas.addEventListener('pointercancel', e => up(e, true));
canvas.addEventListener('contextmenu', e => e.preventDefault());
// 只有真的點中箭才讓 label 切換 switch（= iOS 的觸感）
canvas.addEventListener('click', e => { if (!hitTap) e.preventDefault(); hitTap = false; });
canvas.addEventListener('wheel', e => { e.preventDefault(); if (sheetOpen) return; stage.pinch(Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY); clearTimeout(wheelT); wheelT = window.setTimeout(() => stage.endPinch(), 260); }, { passive: false });
let wheelT = 0;
for (const n of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(n, e => e.preventDefault());

// 瀏覽器只在手勢內允許啟動音訊；iOS 只認 touchend / click
for (const n of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click']) document.addEventListener(n, () => sound.unlock(), { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (document.hidden) { sound.suspend(); if (g) store(); } else { sound.resume(); stage.poke(1); } });

addEventListener('keydown', e => {
  if (waiting && $('.kb', ui)) {
    e.preventDefault(); e.stopPropagation();
    if (e.code === 'Escape') { waiting = null; redraw(keySheet); return; }
    if (!bindable(e.code)) return;
    const o = bind(waiting, e.code); waiting = null; persist(); redraw(keySheet);
    if (o) toast(t('swapped', { n: t(('k_' + o) as Key) }));
    return;
  }
  if (e.key === 'Tab' && sheetOpen) {
    const f = [...$('.sheet', ui).querySelectorAll<HTMLElement>('button:not([disabled]),input')], a = document.activeElement;
    if (!f.length) return;
    if (e.shiftKey && (a === f[0] || a === $('.sheet', ui))) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).tagName === 'INPUT') return;
  if (e.key === 'Escape') { if (sheetOpen) { if ($('.veil[data-a]', ui)) closeSheet(); } else if (!g.demo) act('home'); return; }
  if (sheetOpen || g.demo) return;
  const a = actionOf(e.code);
  if (!a || (e.repeat && !['left', 'right', 'up', 'down', 'in', 'out', 'prev', 'next'].includes(a))) return;
  // 焦點在按鈕上時，空白鍵留給按鈕
  if (e.code === 'Space' && (e.target as HTMLElement).matches('button:focus-visible') && sel < 0) return;
  e.preventDefault(); hotkey(a);
});
const onSize = () => { insets(); stage.resize(); back.resize(); };
new ResizeObserver(onSize).observe(field);

// ── 主迴圈 ──
let last = performance.now();
function loop(now: number) {
  requestAnimationFrame(loop);
  const dt = (now - last) / 1000; last = now;
  if (!g) return;
  if (!g.demo && !g.over && !sheetOpen && !document.hidden && dt < 1) g.ms += dt * 1000;
  if (g.demo && !sheetOpen && now > demoAt && !down) {
    const f = g.level.arrows.map((_, i) => i).filter(isFree);
    if (f.length) { const i = f[(Math.random() * f.length) | 0]; const cs = g.level.arrows[i].cells; g.gone.add(i); cs.forEach(c => (g.occ[c] = -1)); stage.launch(i); { const p = stage.project(cs[cs.length - 1]); back.pulse('launch', 0.4, p.x, p.y); } demoAt = now + 950; }
    else if (g.gone.size === g.level.arrows.length) { demoAt = now + 1e6; void swap(() => { if (g.demo) loadDemo(); }); }
  }
  if (rush && !g.over && !sheetOpen && !document.hidden && now > rush.hold) {
    rush.left -= Math.min(dt, 0.25) * 1000; paintClock();
    const s = Math.ceil(rush.left / 1000); if (s <= 10 && s < rush.tick && s > 0) sound.rushTick(s); rush.tick = s;
    if (rush.left <= 0) endRush();
  }
  if (stage.frame(dt)) { placeBadges(); const v = stage.view; back.setView(v.yaw, v.pitch); }
}

applySettings();
if (history.state === 'game') history.replaceState(null, '');
const link = parseRef(location.hash.slice(1));
goHome();
if (link) { history.replaceState(null, '', location.pathname + location.search); start(link); }
requestAnimationFrame(loop);

if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) Object.assign(window, { game: { get g() { return g; }, stage, tap, blocker, isFree, bestFree, start, journeyRef, freeRef, dailyRef, data, sound, act, get rush() { return rush; }, fire, back, get sel() { return sel; } } });
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => void navigator.serviceWorker.register('./sw.js').catch(() => {}));
