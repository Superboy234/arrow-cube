// 音遊：從配樂選單進來的獨立小遊戲，兩種玩法共用選歌、設定、時間與成績。
// 四軌（lane）：音符從上面落下，碰到判定線時按下那一軌。箭頭（arrow）：核心射出音符，用點、滑、跟著路線按住打回去，畫面在 lanes-arrow.ts。
// 譜面在 core/lanes.ts，切成小段算，不擋畫面。自己的畫布、自己的迴圈，不碰首頁的方塊；不會動的部分另外一張畫布，只畫一次。
//
// 時間只有一個來源：sound.place() 告訴我們聽到第幾格，用畫面時鐘接起來。沒有聲音時 place() 自己會數，照樣能玩。
// 暫停不是凍結音訊，而是從暫停的那一小節重新接：前面多放一段預備拍，手才來得及擺好。

import './lanes.css';
import { build, count, lanes, rankOf, type Fall, type Lanes, type Rank, type Style } from './core/lanes.ts';
import { Follow } from './core/clock.ts';
import { ArrowView, type Shot } from './lanes-arrow.ts';
import { ANGLE, FLICK, SETTLE, turnBy } from './rhythm.ts';
import { baseOf, BOSS_IDS, hasArr, hasRemix, SONG_IDS, SONGS, Sound, type BossId, type SongId, type TrackId } from './audio.ts';
import { better, data, LANES, persist } from './store.ts';
import { bindable, label } from './keys.ts';
import { haptics } from './haptics.ts';
import { songName, t, type Key } from './i18n.ts';
import type { Theme } from './themes.ts';

interface Host { ic(d: string): string; sound: Sound; theme(): Theme; /** 收掉小遊戲，回到首頁 */ leave(): void }
export interface Live { n: Fall; t: number; end: number; /** 頭：0 還沒、1 不錯、2 完美、-1 漏；tail 同，只有長條用 */ got: number; tail: number; /** 手指還按著 */ grip: boolean; /** 頭漏了或暫停過才接上的 */ late: boolean; /** 暫停時正按著：在這個時刻以前接回去都不算漏 */ wait: number; /** 箭頭玩法：路線的每個彎、判到第幾個、哪根手指按著 */ path: { t: number; lane: number; dir: number }[]; k: number; by: number }
/** 箭頭玩法要看手指怎麼動。used 是剛滑過的方向，停下來或轉向才能再滑；ax、far 是跟著路線時帶了多遠 */
interface Finger { x: number; y: number; hist: { x: number; y: number; t: number }[]; used: number | null; ax: number; far: number; /** 按下時沒打中東西 */ free: boolean }
type Screen = 'pick' | 'setup' | 'tap' | 'play' | 'pause' | 'end';

const S = data.settings, DIRS = ['L', 'D', 'U', 'R'] as const;
const LEVEL: Key[] = ['ln0', 'd0', 'd1', 'd2', 'd3', 'ln5', 'ln6', 'ln7'];
const I = { pause: 'M8.5 5.5v13M15.5 5.5v13', gear: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5', x: 'M6 6l12 12M18 6 6 18', back: 'M15 5l-7 7 7 7', redo: 'M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4 4.5v4.2h4.2', note: 'M9 18V5.5l11-2V16M9 18a2.75 2.75 0 1 1-5.5 0A2.75 2.75 0 0 1 9 18zM20 16a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 0 1 5.5 0z' };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms)), clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const pct = (acc: number) => (acc / 100).toFixed(acc === 10000 ? 0 : 1) + '%';
/** 校正用的歌：每一拍都有大鼓 */
const DRUM: TrackId = 'drive', TAPS = 16;
/** 畫面卡住時，觸控事件會晚幾十毫秒才送到。多等這麼久才宣告漏掉，免得有按到卻先被判漏；按得準不準仍看事件自己的時間 */
const LATE = 0.1;
/** 成績的鍵；四軌沿用原本的「曲目:級數」 */
/** 四軌在 1.32 換過整套譜，成績另外記；沒有前綴的是舊譜的成績，留在存檔裡不刪 */
const bestKey = (id: string, level: number, style: Style) => (style === 'arrow' ? 'arrow/' : 'fall/') + `${id}:${level}`;
const slot = () => new Promise<void>(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

export class LaneGame {
  on = false; screen: Screen = 'pick'; /** 自動打：拍片與截圖用 */ auto = false;
  perfect = 0; good = 0; miss = 0; combo = 0; top = 0; live: Live[] = []; now = -9;
  c!: Lanes; private r!: Rank; private h: Host; private root: HTMLElement; private el: HTMLCanvasElement; private g: CanvasRenderingContext2D; private box: HTMLElement;
  private raf = 0; private base = 0; private synced = false; private perf = 0; private from = 0; private swing = 0; private clocked = false; private run = 0; private stopAt = 0;
  private held: Set<number>[] = [new Set(), new Set(), new Set(), new Set()]; private glow = [0, 0, 0, 0]; private fx: Shot[] = []; private first = 0; private fingers = new Map<number, Finger>(); private view = new ArrowView(); private under: HTMLCanvasElement; private word = { k: 0, t: -9e9, side: 0 }; private errs: number[] = [];
  private wait4 = -1; private taps: number[] = []; private typed = false; private count = 0; private said = ''; private saidT = 0; private to: Screen = 'pick'; private memo = new Map<string, Lanes>(); private making = new Map<string, Promise<Lanes>>();

  constructor(h: Host) {
    this.h = h; this.root = document.createElement('div'); this.root.id = 'lanes'; this.root.hidden = true; this.root.innerHTML = '<canvas aria-hidden="true"></canvas><div class="lnpad" aria-hidden="true"></div><div class="lnui"></div>';
    this.el = this.root.querySelector('canvas')!; this.under = document.createElement('canvas'); const pad = this.root.querySelector<HTMLElement>('.lnpad')!; /* 畫布只有軌道那麼寬，手勢另外由鋪滿的透明墊子接 */ this.box = this.root.querySelector('.lnui')!; this.g = this.el.getContext('2d')!; document.body.append(this.root);
    this.root.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-l]'); if (b) this.act(b.dataset.l!); });
    this.root.addEventListener('input', e => { const x = e.target as HTMLInputElement, k = x.dataset.v as 'speed' | 'lag' | 'judge' | undefined; if (!k) return; S.lanes[k] = k === 'speed' ? +x.value / 10 : +x.value; x.style.setProperty('--v', this.fill(x)); x.closest('.row')!.querySelector('output')!.textContent = this.say(k); });
    this.root.addEventListener('change', () => persist());
    pad.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button) return; e.preventDefault(); if (this.screen === 'tap') { this.beat(e.timeStamp); return; } if (this.screen !== 'play') return; try { pad.setPointerCapture(e.pointerId); } catch { /* 合成事件沒有真實 pointer */ } this.press(this.laneAt(e.clientX), e.pointerId, e.timeStamp, e.clientX, e.clientY); });
    pad.addEventListener('touchstart', e => { if (e.cancelable) e.preventDefault(); }, { passive: false }); // iPhone：點一下馬上再按住會跳放大鏡，從邊緣滑會變成上一頁
    pad.addEventListener('pointermove', e => { if (this.arrow && this.screen === 'play') this.move(e.pointerId, e.clientX, e.clientY, e.timeStamp); });
    for (const n of ['pointerup', 'pointercancel'] as const) pad.addEventListener(n, e => this.lift(e.pointerId, e.timeStamp));
    addEventListener('keydown', e => this.key(e), true); addEventListener('keyup', e => { if (!this.on) return; const l = S.lanes.keys.indexOf(e.code); if (l >= 0) this.lift(-1 - l, e.timeStamp); if (this.eat === e.code) { this.eat = ''; e.preventDefault(); } }, true);
    addEventListener('blur', () => { if (this.on) this.pause(); }); document.addEventListener('visibilitychange', () => { if (this.on && document.hidden) this.pause(); });
    addEventListener('resize', () => { if (this.on) { this.size(); if (this.screen === 'pause') this.draw(performance.now()); else if (this.screen !== 'play') this.clear(); } });
  }

  // ── 進出 ──
  /** 給了 go 就直接開打，不先選歌 */
  open(go?: { song: string; level: number; style: Style }) {
    if (this.on) return; this.on = true; this.root.hidden = false; document.body.classList.add('lanes'); this.size();
    if (!this.all().includes(S.lanes.song as TrackId)) S.lanes.song = LANES.song;
    if (go) { S.lanes.style = go.style; S.lanes.level = go.level; if (baseOf(S.lanes.song) !== go.song) S.lanes.song = go.song; persist(); this.show('pick'); this.act('go'); return; }
    this.show('pick'); this.seek(); this.audition();
  }
  /** 捲到目前選的歌 */
  private seek() { this.box.querySelector('.tr.on')?.scrollIntoView({ block: 'center' }); }
  /** 按返回：遊玩中先暫停，子畫面退一層；回傳 true 表示還留在小遊戲裡 */
  back(): boolean { if (this.screen === 'play') { this.pause(); return true; } if (this.screen === 'setup' || this.screen === 'tap') { this.act('back'); return true; } if (this.screen === 'pause' || this.screen === 'end') { this.act('pick'); return true; } this.close(); return false; }
  close() { if (!this.on) return; this.halt(); this.h.sound.sink(false); this.clear(); this.on = false; this.root.hidden = true; this.box.innerHTML = ''; document.body.classList.remove('lanes'); persist(); this.h.leave(); }
  /** 正在打（螢幕不要自動變暗） */
  get busy() { return this.on && this.screen === 'play'; }
  private halt() { this.run++; cancelAnimationFrame(this.raf); this.raf = 0; this.h.sound.endDuel(); for (const s of this.held) s.clear(); this.fingers.clear(); }
  private all(): TrackId[] { return [...SONG_IDS, ...BOSS_IDS].flatMap(x => [x, ...(hasRemix(x) ? [`${x}_r` as const] : []), ...(hasArr(x) ? [`${x}_a` as const] : [])]); }
  private audition() { this.h.sound.play(S.lanes.song as TrackId, false, true); this.h.sound.setIntensity(0.8); }
  /** 目前打的是箭頭玩法 */
  private get arrow() { return this.c?.style === 'arrow'; }
  /** 備好一張譜。每次最多算 4 毫秒就讓出，選單照樣順；已經有的直接給 */
  private async chart(song = S.lanes.song): Promise<Lanes> {
    const s = this.h.sound; if (song.endsWith('_a') && !(s.track === song && await s.settle(15000) && s.track === song)) return this.chart(baseOf(song)); // 重編版要等音檔；等不到就改打原版，成績也記在原版
    const { level, style } = S.lanes, key = bestKey(song, level, style), ready = this.memo.get(key); if (ready) return ready;
    let p = this.making.get(key); if (!p) this.making.set(key, p = (async () => {
      const it = build(song, song.endsWith('_a') ? s.tune : SONGS[song as TrackId], Sound.prototype, level, style); let c: Lanes | undefined; while (!c) { await slot(); const t = performance.now(); do { const x = it.next(); if (x.done) c = x.value; } while (!c && performance.now() - t < 4); }
      this.making.delete(key); if (this.memo.size > 11) this.memo.delete(this.memo.keys().next().value!); this.memo.set(key, c); return c;
    })()); return p;
  }

  // ── 按鈕 ──
  private act(a: string) {
    const [k, v] = a.split(':'), s = this.h.sound; s.ui(k === 'close' || k === 'back' ? 'close' : 'tap'); haptics.peek();
    if (k !== 'key') this.wait4 = -1;
    if (k === 'close') { if (history.state === 'lanes') history.back(); else this.close(); }
    else if (k === 'song') { this.run++; S.lanes.song = v; this.audition(); this.mark(); }
    else if (k === 'level') { this.run++; S.lanes.level = +v; this.mark(); }
    else if (k === 'mode') { this.run++; S.lanes.style = v as Style; this.mark(); }
    else if (k === 'go' || k === 'again') void this.start(0, true);
    else if (k === 'resume') void this.start(Math.max(0, Math.floor(this.stopAt / this.c.six / this.c.steps)), false);
    else if (k === 'pause') this.pause();
    else if (k === 'pick') { this.halt(); s.sink(false); this.clear(); this.show('pick'); this.seek(); this.audition(); }
    else if (k === 'setup') { this.run++; this.to = this.screen; this.show('setup'); }
    else if (k === 'back') { if (this.screen === 'tap') { this.halt(); this.clear(); this.show('setup'); if (this.to === 'pick') this.audition(); } else { this.show(this.to); if (this.to === 'pick') this.seek(); } }
    else if (k === 'key') { this.wait4 = this.wait4 === +v ? -1 : +v; this.redraw(); }
    else if (k === 'reset') { S.lanes.keys = [...LANES.keys]; S.lanes.dirs = [...LANES.dirs]; persist(); this.redraw(); }
    else if (k === 'tap') void this.listen();
    else if (k === 'fix') { S.lanes.judge = clamp(Math.round(S.lanes.judge + this.mean() * 1000), -150, 150); persist(); const b = this.box.querySelector<HTMLButtonElement>('[data-l=fix]')!; b.textContent = t('ln_fixed'); b.disabled = true; this.last = this.box.innerHTML; }
  }
  private eat = '';
  private key(e: KeyboardEvent) {
    if (!this.on) return; const { keys, dirs } = S.lanes;
    if (this.wait4 >= 0) {
      e.preventDefault(); e.stopPropagation(); if (e.repeat) return; this.eat = e.code;
      if (e.code === 'Escape') { this.wait4 = -1; this.redraw(); return; }
      if (!bindable(e.code)) { this.note(t('ln_cant')); return; }
      const o = [...keys, ...dirs].indexOf(e.code); if (o >= 0 && o !== this.wait4) { this.note(t('ln_used', { n: this.named(o) })); return; } // 重複的鍵擋下來，等玩家再按一個
      if (this.wait4 < 4) keys[this.wait4] = e.code; else dirs[this.wait4 - 4] = e.code; this.wait4 = -1; persist(); this.redraw(); return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (this.screen === 'pick') this.act('close'); else if (this.screen === 'pause') this.act('resume'); else this.back(); return; }
    if (this.screen === 'tap') { if (e.key !== 'Tab' && !(e.target as HTMLElement).matches('button:focus-visible')) { e.preventDefault(); if (!e.repeat) this.beat(e.timeStamp); } return; }
    if (this.screen === 'play') { const l = keys.indexOf(e.code); if (l >= 0) { e.preventDefault(); e.stopPropagation(); this.typed = true; if (!e.repeat) this.press(l, -1 - l, e.timeStamp); return; } const d = this.arrow ? dirs.indexOf(e.code) : -1; if (d >= 0) { e.preventDefault(); e.stopPropagation(); this.typed = true; if (!e.repeat) this.flick(DIRS[d], e.timeStamp); } else if (this.arrow && e.code === 'Space') { e.preventDefault(); e.stopPropagation(); this.typed = true; if (!e.repeat) this.flick('', e.timeStamp); } return; }
    if (e.key === 'Tab') { const f = [...this.box.querySelectorAll<HTMLElement>('button:not([disabled]),input')], a = f.indexOf(document.activeElement as HTMLElement); if (f.length && (e.shiftKey ? a <= 0 : a < 0 || a === f.length - 1)) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
  }
  private note(s: string) { this.said = s; const n = this.box.querySelector('.lnsay'); if (n) n.textContent = s; clearTimeout(this.saidT); this.saidT = window.setTimeout(() => { this.said = ''; const m = this.box.querySelector('.lnsay'); if (m) m.textContent = ''; }, 3500); }

  /** 第幾個可改的鍵叫什麼：前四個是軌道，後四個是滑的方向 */
  private named(i: number) { return i < 4 ? t('ln_lane', { n: i + 1 }) : t(`ln_dir${i - 4}` as Key); }

  // ── 畫面：選歌、設定、暫停、結算 ──
  /** 選歌、換級數、換玩法：只改有變的地方。整張重畫在手機上會頓一下 */
  private mark() {
    persist(); const L = S.lanes, q = <T extends HTMLElement>(s: string) => this.box.querySelectorAll<T>(s), on = (b: HTMLElement, v: boolean) => b.setAttribute('aria-pressed', String(v));
    for (const b of q('[data-l^="song:"]')) { const id = b.dataset.l!.slice(5), r = this.best(id), s = b.querySelector('small')!; on(b, id === L.song); b.parentElement!.classList.toggle('on', baseOf(L.song) === baseOf(id)); if (s.textContent !== r) s.textContent = r; }
    for (const b of q('[data-l^="level:"]')) on(b, +b.dataset.l!.slice(6) === L.level); for (const b of q('[data-l^="mode:"]')) on(b, b.dataset.l!.slice(5) === L.style); this.tell();
  }
  private best(id: string) { const b = data.lanes[bestKey(id, S.lanes.level, S.lanes.style)]; return b ? pct(b.acc) + (b.full ? ' ★' : '') : '–'; }
  /** 開始鍵下面那行：幾個音、多長。譜還沒算好就先只寫曲名 */
  private tell() { const el = this.box.querySelector('.cta small'), key = bestKey(S.lanes.song, S.lanes.level, S.lanes.style); if (!el) return; const song = S.lanes.song, slow = song.endsWith('_a'); el.textContent = this.title() + (slow && !(this.h.sound.track === song && this.h.sound.arranged) ? ` · ${t('arrLoad')}…` : ''); void this.chart().then(c => { const sec = Math.round(c.len * c.six); if (slow && c.id !== song) { if (el.isConnected && S.lanes.song === song) el.textContent = t('arrFail'); return; } if (el.isConnected && key === bestKey(S.lanes.song, S.lanes.level, S.lanes.style)) el.textContent = `${this.title()} · ${t('ln_n', { n: c.notes.length })} · ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; }); }
  private redraw() { const y = this.box.querySelector('.scroll')?.scrollTop ?? 0, a = (document.activeElement as HTMLElement)?.dataset?.l; this.show(this.screen); this.box.querySelector<HTMLElement>('.sheet')?.style.setProperty('animation', 'none'); const s = this.box.querySelector('.scroll'); if (s) s.scrollTop = y; if (a) this.box.querySelector<HTMLElement>(`[data-l="${a}"]`)?.focus({ preventScroll: true }); }
  private fill(x: HTMLInputElement) { return (+x.value - +x.min) / (+x.max - +x.min) * 100 + '%'; }
  private say(k: 'speed' | 'lag' | 'judge') { return k === 'speed' ? `${S.lanes.speed.toFixed(1)}×` : t('ln_ms', { n: S.lanes[k] }); }
  private range(k: 'speed' | 'lag' | 'judge', lo: number, hi: number, step: number, d?: Key) { const v = k === 'speed' ? Math.round(S.lanes.speed * 10) : S.lanes[k]; return `<label class="row lnr"><span>${t(`ln_${k}`)}<output>${this.say(k)}</output>${d ? `<small>${t(d)}</small>` : ''}</span><input type="range" min="${lo}" max="${hi}" step="${step}" value="${v}" style="--v:${(v - lo) / (hi - lo) * 100}%" data-v="${k}"></label>`; }
  private title(id = S.lanes.song) { return songName(id); }
  private show(s: Screen) {
    this.screen = s; const { ic } = this.h, btn = (a: string, i: string, k: Key) => `<button class="round" data-l="${a}" aria-label="${t(k)}">${ic(i)}</button>`, L = S.lanes;
    const sheet = (k: string, html: string) => { this.box.innerHTML = `<section class="sheet" data-s="${k}" role="dialog" aria-modal="true" aria-labelledby="ln-h" tabindex="-1">${html}</section>`; this.box.querySelector<HTMLElement>('.sheet')!.focus({ preventScroll: true }); };
    if (s === 'pick') {
      const rows = (ids: readonly (SongId | BossId)[]) => ids.map(x => { const me = baseOf(L.song) === x; const one = (id: string, w: Key) => `<button class="chip" aria-pressed="${L.song === id}" aria-label="${songName(id)}" data-l="song:${id}"><span>${t(w)}</span><small>${this.best(id)}</small></button>`; return `<div class="tr${me ? ' on' : ''}"><span class="ck">${t(x)}</span>${one(x, 'v_orig')}${hasRemix(x) ? one(`${x}_r`, 'p_remix') : ''}${hasArr(x) ? one(`${x}_a`, 'v_arr') : ''}</div>`; }).join('');
      sheet('pick', `<header>${btn('close', I.back, 'back')}<h2 id="ln-h">${t('ln')}</h2>${btn('setup', I.gear, 'settings')}</header>
        <div class="lnmode" role="group">${(['lane', 'arrow'] as const).map(m => `<button class="chip" aria-pressed="${L.style === m}" data-l="mode:${m}">${t(`ln_${m}M`)}</button>`).join('')}</div>
        <div class="scroll"><h3>${t('ln_song')}</h3><div class="trs">${rows(SONG_IDS)}</div><h3>${t('bossSongs')}</h3><div class="trs">${rows(BOSS_IDS)}</div></div>
        <footer><div class="lnlv" role="group">${LEVEL.map((k, i) => `<button class="chip" aria-pressed="${L.level === i}" data-l="level:${i}">${t(k)}</button>`).join('')}</div>
        <button class="cta" data-l="go">${t('play')}<small></small></button></footer>`); this.tell();
    } else if (s === 'setup') {
      sheet('setup', `<header>${btn('back', I.back, 'back')}<h2 id="ln-h">${t('settings')}</h2><span></span></header><div class="scroll">${this.range('speed', 5, 20, 1)}
        <h3 class="kbo">${t('ln_keys')}</h3><p class="note kbo">${t('ln_keysD')}${L.style === 'arrow' && ![...L.keys, ...L.dirs].includes('Space') ? `<br>${t('thumbD')}` : ''}</p><div class="lnkeys kbo">${[...L.keys, ...(L.style === 'arrow' ? L.dirs : [])].map((k, i) => `${i > 3 ? `<span>${this.named(i)}` : ''}<button class="kb ${this.wait4 === i ? 'wait' : ''}" aria-label="${this.named(i)} ${label(k)}" data-l="key:${i}">${this.wait4 === i ? '…' : label(k)}</button>${i > 3 ? '</span>' : ''}`).join('')}</div><p class="lnsay" role="status">${this.said}</p>
        ${this.range('lag', -100, 400, 5, 'ln_lagD')}${this.range('judge', -150, 150, 5, 'ln_judgeD')}
        <div class="pair"><button class="cta alt" data-l="tap">${t('ln_tap')}</button><button class="cta alt kbo" data-l="reset">${t('ln_keys')}${S.lang === 'zh' ? '' : ': '}${t('keyReset')}</button></div></div>`);
    } else if (s === 'tap') this.box.innerHTML = `<div class="lnbar">${btn('back', I.back, 'back')}</div><div class="lntap"><h2>${t('ln_tapD')}</h2><div class="dots">${'<i></i>'.repeat(TAPS)}</div></div>`;
    else if (s === 'play') this.box.innerHTML = `<div class="lnbar">${btn('pause', I.pause, 'ln_paused')}<span>${this.title(this.c.id)}<small>${t(LEVEL[this.c.level])}</small></span><output></output></div>${this.arrow && !Object.keys(data.lanes).some(k => k.startsWith('arrow/')) ? `<p class="lnhint">${t('ln_how')}</p>` : ''}`;
    else if (s === 'end') { this.box.innerHTML = this.last; this.box.querySelector<HTMLElement>('.sheet')!.focus({ preventScroll: true }); }
    else if (s === 'pause') sheet('pause', `<div class="res"><h2 id="ln-h">${t('ln_paused')}</h2><p class="note">${this.title(this.c.id)} · ${t(LEVEL[this.c.level])}</p></div>${this.range('speed', 5, 20, 1)}<button class="cta" data-l="resume">${t('resume')}</button><div class="pair"><button class="cta alt" data-l="again">${t('restart')}</button><button class="cta alt" data-l="pick">${t('ln_pick')}</button></div>`);
  }
  private acc() { const n = this.perfect + this.good + this.miss; return n ? Math.floor((this.perfect + this.good * 0.5) / n * 10000) : 0; }
  private mean() { const e = [...this.errs].sort((a, b) => a - b); return e.length ? e[e.length >> 1] : 0; }
  private finish() {
    this.halt(); this.clear(); const s = this.h.sound, id = bestKey(this.c.id, this.c.level, this.c.style), was = data.lanes[id], acc = this.acc(), full = this.miss ? 0 : this.good ? 1 : 2, rec = !this.auto && acc > (was?.acc ?? 0), off = Math.round(this.mean() * 1000), num = (v: number, k: Key) => `<div>${v}<small>${t(k)}</small></div>`;
    if (!this.auto) { data.lanes[id] = better(was, { acc, combo: this.top, full }); persist(); } s.win(); haptics.win();
    this.last = `<section class="sheet" data-s="end" role="dialog" aria-modal="true" aria-labelledby="ln-h" tabindex="-1"><div class="res${rec ? ' rec' : ''}"><h2 id="ln-h">${full ? t(full > 1 ? 'ln_ap' : 'ln_full') : rec ? t('newBest') : this.title(this.c.id)}</h2><div class="nums huge"><div>${pct(acc)}<small>${t('ln_acc')}</small></div></div>
      <p class="note">${this.title(this.c.id)} · ${t(LEVEL[this.c.level])} · ${t('bestIs', { n: pct(Math.max(acc, was?.acc ?? 0)) })}</p><div class="nums">${num(this.perfect, 'fine')}${num(this.good, 'good')}${num(this.miss, 'ln_miss')}${num(this.top, 'ln_max')}</div>
      ${Math.abs(off) >= 12 && this.errs.length > 20 ? `<p class="note lnoff">${t(off < 0 ? 'ln_avgE' : 'ln_avgL', { n: Math.abs(off) })}<button class="chip" data-l="fix">${t('ln_fix')}</button></p>` : ''}</div>
      <button class="cta" data-l="again">${t('again')}</button><div class="pair"><button class="cta alt" data-l="pick">${t('ln_pick')}</button><button class="cta alt" data-l="setup">${t('settings')}</button></div></section>`;
    this.show('end');
  }
  private last = '';

  // ── 開始、暫停 ──
  /** 音訊被系統暫停時先叫醒；叫不醒就照自己的時鐘跑 */
  private async wake() { const live = () => (this.h.sound.ctx as AudioContext | null)?.state === 'running'; if (this.h.sound.ctx && !live() && !document.hidden) { this.h.sound.resume(); for (let k = 0; k < 10 && !live(); k++) await wait(50); } this.clocked = live(); }
  /** 從第 bar 小節開始；fresh 是整首重來，否則接著暫停的地方，已經判定的不重算 */
  private async start(bar: number, fresh: boolean) {
    this.halt(); const me = this.run, s = this.h.sound; if (fresh) { this.live = []; s.play(S.lanes.song as TrackId, false, true); const c = await this.chart(); if (me !== this.run || !this.on) return; this.c = c; this.r = rankOf(c.level, c.style); this.reset(); this.size(); }
    const c = this.c; this.show('play'); this.still(); s.sink(false); s.play(c.id as TrackId); s.setIntensity(1);
    await this.wake(); if (me !== this.run || !this.on) return; if (document.hidden) { this.pause(); return; }
    this.from = bar * c.steps; s.duel(c.lead, c.body.slice(bar)); s.go(); this.synced = false; this.now = -9; this.count = 0; this.paint(); this.tick();
  }
  private reset() {
    const c = this.c; this.swing = (SONGS[c.id as TrackId] as { swing?: number }).swing ?? 0; const at = (x: number) => (x + (x % 2 ? this.swing : 0)) * c.six; // 搖擺的歌，弱拍會晚一點才響
    this.perfect = this.good = this.miss = this.combo = this.top = 0; this.errs = []; this.fx = []; this.word.t = this.pop = -9e9; this.stopAt = 0; this.first = 0;
    this.live = c.notes.map(n => ({ n, t: at(n.s), end: at(n.end ?? n.s), got: 0, tail: 0, grip: false, late: false, wait: 0, path: (n.path ?? []).map(p => ({ t: at(p.s), lane: p.lane, dir: p.dir })), k: 0, by: 0 }));
  }
  pause() {
    if (this.screen === 'tap') { this.act('back'); return; } if (this.screen !== 'play') return;
    if (this.synced) this.stopAt = Math.max(this.stopAt, this.now); // 預備拍裡又按暫停，還是接原來的地方
    for (const l of this.live) if (l.grip || l.wait) { l.grip = false; l.wait = this.stopAt + 0.35; }
    this.halt(); this.h.sound.sink(true); this.show('pause'); this.now = this.stopAt; this.draw(performance.now());
  }
  private tick = () => { this.raf = requestAnimationFrame(this.tick); this.frame(performance.now()); };

  // ── 時間 ──
  private clock = new Follow();
  private sync(perf: number) {
    const raw = (this.h.sound.place().body + this.from) * this.c.six - S.lanes.lag / 1000; this.perf = perf; if (!Number.isFinite(raw)) { this.synced = false; return; }
    if (!this.synced) this.clock.reset(); this.now = this.clock.step(raw, performance.now() / 1000, perf / 1000); this.base = this.clock.base; this.synced = true;
  }
  /** 按下的時刻換成譜面秒數，用事件自己的時間，掉格也不會算晚 */
  private at(stamp: number) { return (Math.abs(stamp - this.perf) < 1500 ? stamp / 1000 + this.base : this.now) - S.lanes.judge / 1000; }

  // ── 判定 ──
  private press(lane: number, id: number, stamp: number, x = 0, y = 0) {
    this.held[lane].add(id); this.glow[lane] = 1; if (!this.synced) return; const j = this.at(stamp), { ok } = this.r;
    if (this.arrow) { this.fingers.set(id, { x, y, hist: [{ x, y, t: j }], used: null, ax: x, far: 0, free: true }); this.catch(lane, id, j); return; }
    const w = this.waits(j).find(l => l.n.lane === lane); if (w) { w.grip = true; w.wait = 0; return; }
    for (let i = this.first; i < this.live.length; i++) { const l = this.live[i];
      if (l.t - j > ok) break; if (l.n.lane !== lane) continue;
      if (!l.got && l.t - j >= -ok) { this.strike(l, j - l.t, id); return; }
      if (l.n.end !== undefined && l.got && !l.tail && !l.grip && j < l.end) { l.grip = true; if (l.wait) l.wait = 0; else l.late = true; return; } // 頭漏了也能中途接上，尾巴最多算不錯
    }
  }
  /** 暫停時正按著的長音：繼續後的預備拍就能先按住等 */
  private waits(j: number) { return this.live.filter(l => l.wait && !l.grip && !l.tail && j < l.end); }
  /** 預備拍裡又放開：不算漏，再等他按 */
  private rewait(j: number, mine: (l: Live) => boolean) { if (j < this.stopAt) for (const l of this.live) if (l.grip && mine(l)) { l.grip = false; l.wait = this.stopAt + 0.35; } }
  private strike(l: Live, e: number, id: number) { const p = Math.abs(e) <= this.r.fine; l.got = p ? 2 : 1; this.errs.push(e); if (l.n.end !== undefined) { l.grip = true; l.by = id; } this.hit(l, p, e, l.n.dir ? 'swipe' : l.n.end !== undefined ? 'hold' : l.n.heavy ? 'twin' : 'tap'); }
  /** 箭頭玩法按下：按哪裡都算，同一軌的優先，其次挑時間最近的；滑的音要等手指動。跟丟的長帶再按就接上 */
  private catch(lane: number, id: number, j: number) {
    let best: Live | null = null, d = 9, lost: Live | null = this.waits(j)[0] ?? null; for (let i = this.first; i < this.live.length; i++) { const l = this.live[i]; if (l.t - j > this.r.ok) break; const e = Math.abs(l.t - j) + (l.n.lane === lane ? 0 : 0.03); if (!l.got && !l.n.dir && Math.abs(l.t - j) <= this.r.ok && e < d) { best = l; d = e; } if (l.n.end !== undefined && l.got && !l.tail && !l.grip && j < l.end) lost ??= l; }
    const f = this.fingers.get(id); if (f && (best || lost)) f.free = false; if (best) this.strike(best, j - best.t, id); else if (lost) { lost.grip = true; lost.by = id; if (lost.wait) lost.wait = 0; else lost.late = true; }
  }
  /** 鍵盤的方向鍵：雙押的兩支箭一下就算兩邊 */
  /** 給空字串是空白鍵：哪個方向都算 */
  private flick(dir: string, stamp: number) { if (!this.synced) return; const j = this.at(stamp); let s = -1; for (let i = this.first; i < this.live.length; i++) { const l = this.live[i]; if (l.t - j > this.r.ok) break; if (!l.got && l.n.dir && (!dir || l.n.dir === dir) && j - l.t <= this.r.ok && (s < 0 || l.n.s === s)) { s = l.n.s; this.strike(l, j - l.t, 0); } } }
  /** 手指移動：帶著長帶轉彎，或是滑。起手到滑完那段時間蓋到拍點就算準 */
  private move(id: number, x: number, y: number, stamp: number) {
    const f = this.fingers.get(id); if (!f || !this.synced) return; const j = this.at(stamp); f.x = x; f.y = y; f.hist.push({ x, y, t: j }); while (f.hist.length > 2 && j - f.hist[0].t > 0.2) f.hist.shift(); // 手機忙的時候事件很疏，窗太短會把起點丟掉
    for (let i = this.first; i < this.live.length && this.live[i].t <= j + 1; i++) { const l = this.live[i], p = l.path[l.k]; if (l.grip && l.by === id && p) { f.far = Math.max(f.far, (x - f.ax) * p.dir); if ((x - f.ax) * p.dir < 0) f.ax = x; } }
    this.cut(f, id, j, false);
  }
  /** 這根手指算不算滑了一下，跟核心戰的 cut 同一套 */
  private cut(f: Finger, id: number, j: number, lift: boolean) {
    const { x, y } = f, a = f.hist[0], dx = x - a.x, dy = y - a.y, dist = Math.hypot(dx, dy), way = Math.atan2(dy, dx); if (f.used !== null && ((dist < 7 && j - a.t > SETTLE) || (dist > 14 && turnBy(way, f.used) > 1.2))) f.used = null; if (dist < (f.free ? FLICK.flick : FLICK.touch) || f.used !== null) return;
    let wrong: Live | null = null; for (let i = this.first; i < this.live.length; i++) { const l = this.live[i]; if (l.t - j > this.r.ok) break; if (l.got || !l.n.dir || a.t - l.t > this.r.ok) continue; if (turnBy(way, ANGLE[l.n.dir]) > (this.c.level > 2 ? 0.96 : 1.2)) { wrong ??= l; continue; } if (!lift && dist < FLICK.touch && j < l.t - this.r.fine) return; f.used = way; f.free = false; f.hist = [{ x, y, t: j }]; this.strike(l, a.t <= l.t && j >= l.t ? 0 : j < l.t ? j - l.t : a.t - l.t, id); return; }
    if (wrong && f.free && dist >= FLICK.touch) { f.used = way; f.free = false; f.hist = [{ x, y, t: j }]; if (this.c.level > 3) this.lose(wrong, false); } // 前四級滑錯邊不算，還可以再滑一次
  }
  /** 長帶的彎：手指往那邊帶，或已經在那一軌，就過；用鍵盤只要按著 */
  private bend(l: Live, j: number) {
    const f = this.fingers.get(l.by), { ok } = this.r; while (l.k < l.path.length) {
      const p = l.path[l.k]; if (j < p.t - ok) { if (f) { f.ax = f.x; f.far = 0; } return; } const pass = l.grip && (this.auto || l.by < 0 ? j >= p.t : f ? f.far >= 14 || (j >= p.t - 0.04 && this.laneAt(f.x) === p.lane) : false);
      if (pass) { l.k++; if (f) { f.ax = f.x; f.far = 0; } this.hit(l, true, 0, 'bend', p.lane); } else if (j > p.t + ok + LATE) { l.k++; this.slip(); } else return;
    }
  }
  private lift(id: number, stamp: number) {
    if (this.arrow) { const j = this.at(stamp), f = this.fingers.get(id); if (f?.free && this.synced && this.screen === 'play') this.cut(f, id, j, true); for (const h of this.held) h.delete(id); if (this.synced && this.screen === 'play') this.rewait(j, l => l.by === id); if (this.synced && this.screen === 'play') for (let i = this.first; i < this.live.length && this.live[i].t <= j + 1; i++) { const l = this.live[i]; if (l.grip && l.by === id) { if (j >= l.end - this.r.ok && l.k === l.path.length) this.tail(l, !l.late); else l.grip = false; } } this.fingers.delete(id); return; }
    this.held.forEach((h, lane) => {
      if (!h.delete(id) || h.size || !this.synced || this.screen !== 'play') return; const j = this.at(stamp); this.rewait(j, l => l.n.lane === lane);
      for (const l of this.live) if (l.grip && l.n.lane === lane) { l.grip = false; const e = j - l.end; if (e < -this.r.ok) this.lose(l, true); else this.tail(l, e >= -this.r.fine * 1.6 && !l.late); }
    });
  }
  private tail(l: Live, p: boolean) { l.tail = p ? 2 : 1; l.grip = false; this.hit(l, p, 0, 'bend'); }
  private hit(l: Live, p: boolean, e: number, part: 'tap' | 'hold' | 'bend' | 'twin' | 'swipe', lane = l.path.length && part === 'bend' ? l.path[l.path.length - 1].lane : l.n.lane) {
    if (p) this.perfect++; else this.good++; this.top = Math.max(this.top, ++this.combo); this.fx.push({ t: this.perf, lane, big: p, live: l, part }); if (this.fx.length > 24) this.fx.shift(); this.pop = this.perf; if (!p || !this.dense || this.word.k > 1 || this.perf - this.word.t > 600) this.word = { k: p ? 2 : 1, t: this.perf, side: p || part === 'bend' ? 0 : Math.sign(e) }; this.glow[lane] = 1;
    this.h.sound.strike(part, p, l.n.pitch, (lane - 1.5) * 0.4); this.h.sound.leadTo(1.1); if (part !== 'tap' && part !== 'bend') haptics.strike(part, p); else haptics.peek(); this.paint();
  }
  /** 漏掉：斷連擊、主旋律悶一下，不扣血也不會提早結束 */
  private lose(l: Live, tail: boolean) { if (tail) l.tail = -1; else l.got = -1; this.slip(); }
  /** 四軌的高級數：音符很密，字會擋譜。完美不寫字，連擊調淡；早了、晚了、漏了才寫，而且留到看得清楚，不被下一個完美蓋掉 */
  private get dense() { return !this.arrow && this.c.level > 3; } private pop = -9e9;
  private slip() { this.miss++; if (this.combo > 9) this.h.sound.slip(); this.combo = 0; this.word = { k: -1, t: this.perf, side: 0 }; this.h.sound.leadTo(0.4); haptics.miss(); this.paint(); }
  private paint() { const o = this.box.querySelector('.lnbar output'); if (o) o.textContent = this.perfect + this.good + this.miss ? pct(this.acc()) : ''; }

  private frame(perf: number) {
    const ctx = this.h.sound.ctx as AudioContext | null; if (this.screen === 'play' && !!ctx && (ctx.state === 'running') !== this.clocked) { this.pause(); return; } // 來電或耳機切換把聲音停掉，或聲音這時才開始
    this.sync(perf); if (this.synced) {
      const now = this.now, j = now - S.lanes.judge / 1000, ok = this.r.ok;
      while (this.first < this.live.length && (this.live[this.first].tail || (this.live[this.first].got && this.live[this.first].n.end === undefined))) this.first++; // 判完的不再看
      for (let i = this.first; i < this.live.length; i++) {
        const l = this.live[i]; if (l.t - j > 0.3) break; if (l.tail || (l.got && l.n.end === undefined)) continue;
        if (this.auto && !l.got && now >= l.t - 0.004) { l.got = 2; if (l.n.end !== undefined) l.grip = true; this.hit(l, true, 0, l.n.dir ? 'swipe' : l.n.end !== undefined ? 'hold' : 'tap'); }
        if (!l.got && j > l.t + ok + LATE) this.lose(l, false);
        if (l.n.end === undefined || !l.got) continue;
        if (l.k < l.path.length) { this.bend(l, j); if (l.k < l.path.length) continue; }
        if (l.grip) { if (j >= l.end) this.tail(l, !l.late); } else if (l.wait ? j > Math.min(l.wait, l.end) : j > l.end) this.lose(l, true); // 一直按到底也算放開
      }
      // 預備拍最後四下，數給玩家聽
      const left = Math.ceil((this.from * this.c.six - now) / this.c.six / 4), n = left > 0 && left <= 4 ? left : 0; if (n !== this.count) { this.count = n; if (n) this.h.sound.fuse(n); }
      if (now > 1 && now < 1.5) this.box.querySelector('.lnhint')?.remove();
      if (now > this.c.len * this.c.six + 1.1) { this.finish(); return; }
    }
    this.draw(perf);
  }

  // ── 聽音樂校正：跟著大鼓點，拿每一下離最近那拍多遠的中位數 ──
  private async listen() {
    this.halt(); const me = this.run, s = this.h.sound, c = lanes(DRUM, SONGS[DRUM], Sound.prototype, 1); s.sink(false); await this.wake(); if (me !== this.run || !this.on) return;
    if (!this.clocked || S.music < 0.01) { this.note(t('ln_tapMute')); return; }
    s.play(DRUM); s.setIntensity(1); this.taps = []; this.show('tap'); s.duel(c.body.slice(8, 16), c.body.slice(8, 16));
  }
  private beat(stamp: number) {
    const six = 15 / SONGS[DRUM].bpm, T = six * 4, x = (this.h.sound.place().lead * six - (performance.now() - stamp) / 1000), d = ((x + 0.15) % T + T) % T - 0.15; if (x < 0) return; this.taps.push(d);
    const dots = this.box.querySelectorAll('.dots i'); dots[this.taps.length - 1]?.classList.add('on'); haptics.peek(); if (this.taps.length < TAPS) return;
    const q = this.taps.slice(4).sort((a, b) => a - b), m = q[q.length >> 1], off = q.map(v => Math.abs(v - m)).sort((a, b) => a - b)[q.length >> 1], fine = off < 0.045; // 前四下還在找拍子，不算
    if (fine) { S.lanes.lag = clamp(Math.round(m * 200) * 5, -100, 400); S.lanes.judge = 0; persist(); } // 結算那邊校正過的已經含在這次裡面，不歸零會算兩次
    this.act('back'); this.note(fine ? t('ln_tapOk', { n: S.lanes.lag }) : t('ln_tapBad'));
  }

  // ── 繪圖 ──
  private W = 0; private H = 0; private dpr = 1; private fw = 0; private x0 = 0; private y0 = 0; private y1 = 0; private nh = 20; private grad: CanvasGradient[] = []; private font = ''; private touch = false; private ink = new Map<string, HTMLCanvasElement>();
  private size() {
    const W = this.W = innerWidth, H = this.H = innerHeight, d = this.dpr = Math.min(devicePixelRatio || 1, 3), low = H <= 480 && W > H, css = getComputedStyle(this.root), top = parseFloat(css.paddingTop) || 0, bot = parseFloat(css.paddingBottom) || 0;
    this.fw = low ? Math.min(W * 0.6, 560) : Math.min(W, W > 700 ? 460 : 560); this.x0 = (W - this.fw) / 2; this.y0 = low ? 0 : top + 62; this.y1 = Math.round(H - bot - (low ? 66 : clamp(H * 0.17, 92, 150))); this.nh = low ? 18 : W < 700 ? 24 : 22; this.font = getComputedStyle(document.body).fontFamily; this.touch = matchMedia('(pointer: coarse)').matches; this.ink.clear();
    this.view.resize(W, H, low ? 0 : top, bot); const half = this.arrow ? this.view.gap * 3 : this.fw / 2 + 48, x = this.left = Math.max(0, Math.floor(W / 2 - half)), w = Math.min(W, Math.ceil(W / 2 + half)) - x; this.el.style.cssText = `left:${x}px;width:${w}px`; for (const c of [this.under, this.el]) { c.width = Math.round(w * d); c.height = Math.round(H * d); }
    if (this.screen === 'play' || this.screen === 'pause') this.still();
  }
  /** 畫布的左邊在畫面上的哪裡 */ private left = 0;
  /** 畫面上的橫座標是哪一軌；軌道外面算最靠近的那一軌，拇指擱在邊緣也按得到 */
  private laneAt(x: number) { return this.arrow ? this.view.laneAt(x) : clamp(Math.floor((x - this.x0) / this.fw * 4), 0, 3); }
  private clear() { for (const c of [this.under, this.el]) { const g = c.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); } }
  /** 用主題的箭色，外側兩軌一色、內側兩軌一色 */
  private tint(lane: number) { const th = this.h.theme(); return th.vivid[lane === 1 || lane === 2 ? 1 : th.panel ? 3 : 0]; } // 底色另外指定的主題（柿子）第一色太暗，換亮的
  /** 軌道的底色 */
  private get floor() { const th = this.h.theme(); return th.panel ?? th.bg[1]; }
  private slab(x: number, y: number, w: number, h: number, r: number, g = this.g) { g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2)); }
  /** 不會動的部分：軌道、判定線、落點、鍵名。開打、改尺寸、第一次按鍵盤時各畫一次 */
  private still() {
    this.clear(); const g = this.under.getContext('2d')!, { H, fw, x0, y0, y1, nh } = this, th = this.h.theme(), ink = th.ink, lw = fw / 4, span = y1 - y0; g.setTransform(this.dpr, 0, 0, this.dpr, -this.left * this.dpr, 0); g.globalAlpha = 1; g.lineCap = 'round';
    if (this.arrow) this.view.still(g, th); else {
      const f = g.createLinearGradient(0, 0, 0, H); f.addColorStop(0, this.floor + '00'); f.addColorStop(Math.max(0.12, (y0 + 30) / H), this.floor + 'd9'); f.addColorStop(1, this.floor + 'f2'); g.fillStyle = f; g.fillRect(x0, 0, fw, H);
      g.strokeStyle = ink; g.lineWidth = 1; for (let l = 0; l < 5; l++) { g.globalAlpha = l % 4 ? 0.14 : 0.3; g.beginPath(); g.moveTo(x0 + l * lw, y0); g.lineTo(x0 + l * lw, H); g.stroke(); }
      g.globalAlpha = 0.95; g.lineWidth = 3; g.beginPath(); g.moveTo(x0 + 2, y1); g.lineTo(x0 + fw - 2, y1); g.stroke(); g.globalAlpha = 0.4; g.lineWidth = 2; for (const l of [0, 1, 2, 3]) { g.strokeStyle = this.tint(l); this.slab(x0 + l * lw + 5, y1 - nh / 2 - 3, lw - 10, nh + 6, 10, g); g.stroke(); }
      this.grad = [0, 1, 2, 3].map(l => { const q = this.g.createLinearGradient(0, y1 - span * 0.55, 0, y1); q.addColorStop(0, this.tint(l) + '00'); q.addColorStop(1, this.tint(l) + '66'); return q; });
    }
    // 目前的鍵；純觸控的裝置沒按過鍵盤就不佔位置
    if (this.typed || !this.touch) { const v = this.view, w = this.arrow ? v.gap : lw, y = this.arrow ? v.floor + v.size * 0.5 + 6 + Math.min(20, (H - v.floor) * 0.2) : y1 + Math.min(44, (H - y1) * 0.55); g.fillStyle = this.arrow ? '#fff' : ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.globalAlpha = 0.8; g.font = `${Math.min(24, w * 0.24)}px ${this.font}`; for (const l of [0, 1, 2, 3]) g.fillText(label(S.lanes.keys[l]), this.arrow ? v.laneX(l) : x0 + (l + 0.5) * lw, y, w - 12); }
    g.globalAlpha = 1;
  }
  private draw(perf: number) {
    if (this.typed && !this.shown) { this.shown = true; this.still(); }
    const g = this.g, { H, fw, x0, y0, y1, nh } = this, th = this.h.theme(), ink = th.ink, lw = fw / 4, calm = S.calm, fall = this.r.fall / S.lanes.speed, now = this.now, span = y1 - y0, y = (s: number) => y1 - (s - now) / fall * span, pad = 5, bar = this.c.steps * this.c.six, end = this.c.len * this.c.six;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'copy'; g.drawImage(this.under, 0, 0); g.globalCompositeOperation = 'source-over'; g.setTransform(this.dpr, 0, 0, this.dpr, -this.left * this.dpr, 0); for (const l of [0, 1, 2, 3]) this.glow[l] = this.held[l].size ? 1 : this.glow[l] * 0.84;
    while (this.fx.length && perf - this.fx[0].t > 300) this.fx.shift();
    const top = this.arrow ? this.y0 : y0; g.globalAlpha = 0.9; g.fillStyle = th.accent; g.fillRect(x0, top - 3, fw * clamp(now / end, 0, 1), 3);
    let from = this.first; while (from > 0 && this.live[from - 1].t > now - 0.4) from--;
    if (this.arrow) { const b = now / this.c.six / 4; this.view.draw(g, { now, perf, fall, live: this.live, from, glow: this.glow, fx: this.fx, beat: b - Math.floor(b), bar, calm, th }, () => this.words(perf, this.view.mid)); return; }
    // 按著的軌亮起來
    for (const l of [0, 1, 2, 3]) { if (this.glow[l] < 0.02) continue; const x = x0 + l * lw; g.globalAlpha = this.glow[l] * 0.8; g.fillStyle = this.grad[l]; g.fillRect(x, y1 - span * 0.55, lw, span * 0.55); g.globalAlpha = this.glow[l]; g.strokeStyle = this.tint(l); g.lineWidth = 2; this.slab(x + pad, y1 - nh / 2 - 3, lw - pad * 2, nh + 6, 10); g.stroke(); }
    // 小節線跟著落，看得出拍子
    g.strokeStyle = ink; g.lineWidth = 1; g.globalAlpha = 0.16; g.beginPath(); for (let b = Math.max(0, Math.ceil(now / bar)); b * bar < now + fall && b * bar <= end; b++) { g.moveTo(x0, y(b * bar)); g.lineTo(x0 + fw, y(b * bar)); } g.stroke();
    let to = from; while (to < this.live.length && this.live[to].t < now + fall) to++; const fade = (py: number) => clamp((py - y0) / 40, 0, 1);
    // 先畫長條的身體，再畫字、雙押連線，最後是頭
    for (let i = from; i < to; i++) {
      const l = this.live[i]; if (l.n.end === undefined || l.tail > 0 || l.end < now - 0.25) continue; const x = x0 + l.n.lane * lw + pad + 5, w = lw - pad * 2 - 10, dead = l.tail < 0 || (l.got !== 0 && !l.grip && !l.wait), low = l.grip || l.wait ? y1 : Math.min(H, y(l.t)), up = Math.max(y0, y(l.end)); if (low <= up) continue;
      g.fillStyle = g.strokeStyle = this.tint(l.n.lane); g.globalAlpha = dead ? 0.2 : l.grip ? 0.78 : 0.5; this.slab(x, up, w, low - up, up > y0 ? 9 : 0); g.fill(); g.globalAlpha = dead ? 0.25 : 1; g.lineWidth = 2; g.stroke();
      if (!dead && y(l.end) > y0) { this.slab(x, up, w, 7, 4); g.fill(); } // 尾端一條實線，看得出放開的時刻
      if (l.grip) { g.globalAlpha = calm ? 0.5 : 0.45 + Math.sin(perf / 70) * 0.15; g.fillStyle = '#fff'; this.slab(x, y1 - nh / 2, w, nh, 9); g.fill(); }
    }
    this.words(perf, y0 + span * 0.36);
    for (let i = from; i < to; i++) { const a = this.live[i]; if (a.got) continue; let b = a; for (let k = i + 1; k < to && this.live[k].n.s === a.n.s; k++) if (!this.live[k].got) b = this.live[i = k]; if (b === a) continue; const py = y(a.t), l = Math.min(a.n.lane, b.n.lane), r = Math.max(a.n.lane, b.n.lane); g.globalAlpha = 0.5 * fade(py); g.strokeStyle = ink; g.lineWidth = 3; g.beginPath(); g.moveTo(x0 + (l + 0.5) * lw, py); g.lineTo(x0 + (r + 0.5) * lw, py); g.stroke(); }
    for (let i = from; i < to; i++) { const l = this.live[i]; if (l.got > 0 || l.tail) continue; const py = y(l.t); if (py > H + nh || py < y0) continue; const x = x0 + l.n.lane * lw + pad; g.globalAlpha = l.got < 0 ? 0.25 : fade(py); g.fillStyle = this.tint(l.n.lane); this.slab(x, py - nh / 2, lw - pad * 2, nh, 9); g.fill(); g.fillStyle = '#fff'; g.globalAlpha *= 0.55; g.fillRect(x + 7, py - nh / 2 + 4, lw - pad * 2 - 14, 3); }
    // 打中：落點往外擴一圈細框
    for (const f of this.fx) { const k = (perf - f.t) / 220; if (k >= 1) continue; const o = calm ? 0 : k * (f.big ? 9 : 5); g.globalAlpha = (1 - k) * (f.big ? 1 : 0.6); g.strokeStyle = f.big ? ink : this.tint(f.lane); g.lineWidth = 2; this.slab(x0 + f.lane * lw + pad - o, y1 - nh / 2 - 3 - o, lw - pad * 2 + o * 2, nh + 6 + o * 2, 10 + o); g.stroke(); }
    g.globalAlpha = 1;
  }
  private shown = false;
  /** 把字畫成小圖留著用：每一格重新描字，在手機上比畫音符還貴 */
  private glyph(s: string, px: number, col: string) {
    const key = `${s}|${px}|${col}`; let c = this.ink.get(key); if (c) return c; if (this.ink.size > 60) this.ink.clear(); c = document.createElement('canvas'); const g = c.getContext('2d')!, font = `${px}px ${this.font}`; g.font = font; const w = Math.ceil(g.measureText(s).width) + 8, h = Math.ceil(px * 1.4);
    c.width = Math.ceil(w * this.dpr); c.height = Math.ceil(h * this.dpr); g.scale(this.dpr, this.dpr); g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = this.arrow ? '#10161d' : this.floor; g.fillStyle = col; g.strokeText(s, w / 2, h / 2); g.fillText(s, w / 2, h / 2); this.ink.set(key, c); return c;
  }
  /** 一排小圖置中畫出來；數字拆成一個一個，連擊再高也只有十張 */
  private put(parts: string[], y: number, px: number, col: string, k = 1) { const g = this.g, q = parts.map(s => this.glyph(s, px, col)), w = (c: HTMLCanvasElement) => (c.width / this.dpr - 8) * k; let x = this.W / 2 - q.reduce((v, c) => v + w(c), 0) / 2; for (const c of q) { const h = c.height / this.dpr * k; g.drawImage(c, x - 4 * k, y - h / 2, c.width / this.dpr * k, h); x += w(c); } }
  /** 連擊、判定與預備拍的倒數；位置固定，蓋在長條上、壓在音符底下 */
  private words(perf: number, cy: number) {
    const g = this.g, th = this.h.theme(), big = Math.round(Math.min(64, this.H * 0.1)), age = perf - this.word.t, w = this.word, dense = this.dense, ink = this.arrow ? '#fff' : th.ink;
    if (this.count) { g.globalAlpha = 0.9; this.put([String(this.count)], cy, Math.round(big * 1.3), ink); return; }
    if (this.combo > 2) { g.globalAlpha = dense ? 0.32 : 0.62; this.put([...String(this.combo)], cy, big, ink, S.calm ? 1 : 1 + Math.max(0, 1 - (perf - this.pop) / 110) * 0.07); }
    if (age < 600 && !(dense && w.k > 1)) { g.globalAlpha = Math.min(1, (1 - age / 600) * 2.4); this.put([t(w.k === 2 ? 'fine' : w.k === 1 ? 'good' : 'ln_miss') + (w.side ? ` ${t(w.side < 0 ? 'ln_early' : 'ln_late')}` : '')], cy + big * 0.86, Math.round(big * 0.42), w.k === 2 ? (this.arrow ? (th.dark && !th.panel ? th.vivid[0] : '#ffd98a') : th.accent) : w.k === 1 ? ink : this.arrow ? '#c9d3d6' : th.soft); }
  }
  /** 總判定數；測試用 */
  get total() { return count(this.c.notes); }
}
