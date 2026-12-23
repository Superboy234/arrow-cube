// 四軌音遊：從配樂選單進來的獨立小遊戲。音符從上面落下，碰到判定線時按下那一軌。
// 譜面在 core/lanes.ts；這裡管選歌、設定、時間、判定與畫面。自己一張畫布、自己的迴圈，不碰首頁的方塊。
//
// 時間只有一個來源：sound.place() 告訴我們聽到第幾格，用畫面時鐘接起來。沒有聲音時 place() 自己會數，照樣能玩。
// 暫停不是凍結音訊，而是從暫停的那一小節重新接：前面多放一段預備拍，手才來得及擺好。

import './lanes.css';
import { count, lanes, RANKS, type Fall, type Lanes, type Rank } from './core/lanes.ts';
import { BOSS_IDS, hasRemix, SONG_IDS, SONGS, Sound, type BossId, type SongId, type TrackId } from './audio.ts';
import { better, data, LANES, persist } from './store.ts';
import { bindable, label } from './keys.ts';
import { haptics } from './haptics.ts';
import { t, type Key } from './i18n.ts';
import type { Theme } from './themes.ts';

interface Host { ic(d: string): string; sound: Sound; theme(): Theme; /** 收掉小遊戲，回到首頁 */ leave(): void }
interface Live { n: Fall; t: number; end: number; /** 頭：0 還沒、1 不錯、2 完美、-1 漏；tail 同，只有長條用 */ got: number; tail: number; /** 手指還按著 */ grip: boolean; /** 頭漏了或暫停過才接上的 */ late: boolean; /** 暫停時正按著：在這個時刻以前接回去都不算漏 */ wait: number }
type Screen = 'pick' | 'setup' | 'tap' | 'play' | 'pause' | 'end';

const S = data.settings;
const LEVEL: Key[] = ['ln0', 'd0', 'd1', 'd2', 'd3', 'ln5', 'ln6', 'ln7'];
const I = { pause: 'M8.5 5.5v13M15.5 5.5v13', gear: 'M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5', x: 'M6 6l12 12M18 6 6 18', back: 'M15 5l-7 7 7 7', redo: 'M4.5 12a7.5 7.5 0 1 0 2.4-5.5M4 4.5v4.2h4.2', note: 'M9 18V5.5l11-2V16M9 18a2.75 2.75 0 1 1-5.5 0A2.75 2.75 0 0 1 9 18zM20 16a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 0 1 5.5 0z' };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms)), clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const pct = (acc: number) => (acc / 100).toFixed(acc === 10000 ? 0 : 1) + '%';
/** 校正用的歌：每一拍都有大鼓 */
const DRUM: TrackId = 'drive', TAPS = 16;

export class LaneGame {
  on = false; screen: Screen = 'pick'; /** 自動打：拍片與截圖用 */ auto = false;
  perfect = 0; good = 0; miss = 0; combo = 0; top = 0; live: Live[] = []; now = -9;
  c!: Lanes; private r!: Rank; private h: Host; private root: HTMLElement; private el: HTMLCanvasElement; private g: CanvasRenderingContext2D; private box: HTMLElement;
  private raf = 0; private base = 0; private synced = false; private perf = 0; private from = 0; private swing = 0; private clocked = false; private run = 0; private stopAt = 0;
  private held: Set<number>[] = [new Set(), new Set(), new Set(), new Set()]; private glow = [0, 0, 0, 0]; private fx: { t: number; lane: number; big: boolean }[] = []; private word = { k: 0, t: -9e9, side: 0 }; private errs: number[] = [];
  private wait4 = -1; private taps: number[] = []; private typed = false; private count = 0; private said = ''; private saidT = 0; private to: Screen = 'pick'; private memo: { key: string; c: Lanes } | null = null;

  constructor(h: Host) {
    this.h = h; this.root = document.createElement('div'); this.root.id = 'lanes'; this.root.hidden = true; this.root.innerHTML = '<canvas aria-hidden="true"></canvas><div class="lnui"></div>';
    this.el = this.root.querySelector('canvas')!; this.box = this.root.querySelector('.lnui')!; this.g = this.el.getContext('2d')!; document.body.append(this.root);
    this.root.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-l]'); if (b) this.act(b.dataset.l!); });
    this.root.addEventListener('input', e => { const x = e.target as HTMLInputElement, k = x.dataset.v as 'speed' | 'lag' | 'judge' | undefined; if (!k) return; S.lanes[k] = k === 'speed' ? +x.value / 10 : +x.value; x.style.setProperty('--v', this.fill(x)); x.closest('.row')!.querySelector('output')!.textContent = this.say(k); });
    this.root.addEventListener('change', () => persist());
    this.el.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button) return; e.preventDefault(); if (this.screen === 'tap') { this.beat(e.timeStamp); return; } if (this.screen !== 'play') return; try { this.el.setPointerCapture(e.pointerId); } catch { /* 合成事件沒有真實 pointer */ } this.press(this.laneAt(e.clientX), e.pointerId, e.timeStamp); });
    for (const n of ['pointerup', 'pointercancel'] as const) this.el.addEventListener(n, e => this.lift(e.pointerId, e.timeStamp));
    addEventListener('keydown', e => this.key(e), true); addEventListener('keyup', e => { if (!this.on) return; const l = S.lanes.keys.indexOf(e.code); if (l >= 0) this.lift(-1 - l, e.timeStamp); if (this.eat === e.code) { this.eat = ''; e.preventDefault(); } }, true);
    addEventListener('blur', () => { if (this.on) this.pause(); }); document.addEventListener('visibilitychange', () => { if (this.on && document.hidden) this.pause(); });
    addEventListener('resize', () => { if (this.on) { this.size(); if (this.screen === 'pause') this.draw(performance.now()); } });
  }

  // ── 進出 ──
  open() {
    if (this.on) return; this.on = true; this.root.hidden = false; document.body.classList.add('lanes'); this.size();
    if (!this.all().includes(S.lanes.song as TrackId)) S.lanes.song = LANES.song;
    this.show('pick'); this.seek(); this.audition();
  }
  /** 捲到目前選的歌 */
  private seek() { this.box.querySelector('.tr.on')?.scrollIntoView({ block: 'center' }); }
  /** 按返回：遊玩中先暫停，子畫面退一層；回傳 true 表示還留在小遊戲裡 */
  back(): boolean { if (this.screen === 'play') { this.pause(); return true; } if (this.screen === 'setup' || this.screen === 'tap') { this.act('back'); return true; } if (this.screen === 'pause' || this.screen === 'end') { this.act('pick'); return true; } this.close(); return false; }
  close() { if (!this.on) return; this.halt(); this.h.sound.sink(false); this.clear(); this.on = false; this.root.hidden = true; this.box.innerHTML = ''; document.body.classList.remove('lanes'); persist(); this.h.leave(); }
  /** 正在打（螢幕不要自動變暗） */
  get busy() { return this.on && this.screen === 'play'; }
  private halt() { this.run++; cancelAnimationFrame(this.raf); this.raf = 0; this.h.sound.endDuel(); for (const s of this.held) s.clear(); }
  private all(): TrackId[] { return [...SONG_IDS, ...BOSS_IDS].flatMap(x => hasRemix(x) ? [x, `${x}_r` as TrackId] : [x]); }
  private audition() { this.h.sound.play(S.lanes.song as TrackId); this.h.sound.setIntensity(0.8); }
  private chart(): Lanes { const { song, level } = S.lanes, key = `${song}:${level}`; if (this.memo?.key !== key) this.memo = { key, c: lanes(song, SONGS[song as TrackId], Sound.prototype, level) }; return this.memo.c; }

  // ── 按鈕 ──
  private act(a: string) {
    const [k, v] = a.split(':'), s = this.h.sound; s.ui(k === 'close' || k === 'back' ? 'close' : 'tap'); haptics.peek();
    if (k !== 'key') this.wait4 = -1;
    if (k === 'close') { if (history.state === 'lanes') history.back(); else this.close(); }
    else if (k === 'song') { S.lanes.song = v; persist(); this.redraw(); this.audition(); }
    else if (k === 'level') { S.lanes.level = +v; persist(); this.redraw(); }
    else if (k === 'go' || k === 'again') void this.start(0, true);
    else if (k === 'resume') void this.start(Math.max(0, Math.floor(this.stopAt / this.c.six / this.c.steps)), false);
    else if (k === 'pause') this.pause();
    else if (k === 'pick') { this.halt(); s.sink(false); this.clear(); this.show('pick'); this.seek(); this.audition(); }
    else if (k === 'setup') { this.to = this.screen; this.show('setup'); }
    else if (k === 'back') { if (this.screen === 'tap') { this.halt(); this.clear(); this.show('setup'); if (this.to === 'pick') this.audition(); } else { this.show(this.to); if (this.to === 'pick') this.seek(); } }
    else if (k === 'key') { this.wait4 = this.wait4 === +v ? -1 : +v; this.redraw(); }
    else if (k === 'reset') { S.lanes.keys = [...LANES.keys]; persist(); this.redraw(); }
    else if (k === 'tap') void this.listen();
    else if (k === 'fix') { S.lanes.judge = clamp(Math.round(S.lanes.judge + this.mean() * 1000), -150, 150); persist(); const b = this.box.querySelector<HTMLButtonElement>('[data-l=fix]')!; b.textContent = t('ln_fixed'); b.disabled = true; this.last = this.box.innerHTML; }
  }
  private eat = '';
  private key(e: KeyboardEvent) {
    if (!this.on) return; const { keys } = S.lanes;
    if (this.wait4 >= 0) {
      e.preventDefault(); e.stopPropagation(); if (e.repeat) return; this.eat = e.code;
      if (e.code === 'Escape') { this.wait4 = -1; this.redraw(); return; }
      if (!bindable(e.code)) { this.note(t('ln_cant')); return; }
      const o = keys.indexOf(e.code); if (o >= 0 && o !== this.wait4) { this.note(t('ln_used', { n: o + 1 })); return; } // 重複的鍵擋下來，等玩家再按一個
      keys[this.wait4] = e.code; this.wait4 = -1; persist(); this.redraw(); return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (this.screen === 'pick') this.act('close'); else if (this.screen === 'pause') this.act('resume'); else this.back(); return; }
    if (this.screen === 'tap') { if (e.key !== 'Tab' && !(e.target as HTMLElement).matches('button:focus-visible')) { e.preventDefault(); if (!e.repeat) this.beat(e.timeStamp); } return; }
    if (this.screen === 'play') { const l = keys.indexOf(e.code); if (l >= 0) { e.preventDefault(); e.stopPropagation(); this.typed = true; if (!e.repeat) this.press(l, -1 - l, e.timeStamp); } return; }
    if (e.key === 'Tab') { const f = [...this.box.querySelectorAll<HTMLElement>('button:not([disabled]),input')], a = f.indexOf(document.activeElement as HTMLElement); if (f.length && (e.shiftKey ? a <= 0 : a < 0 || a === f.length - 1)) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
  }
  private note(s: string) { this.said = s; const n = this.box.querySelector('.lnsay'); if (n) n.textContent = s; clearTimeout(this.saidT); this.saidT = window.setTimeout(() => { this.said = ''; const m = this.box.querySelector('.lnsay'); if (m) m.textContent = ''; }, 3500); }

  // ── 畫面：選歌、設定、暫停、結算 ──
  private redraw() { const y = this.box.querySelector('.scroll')?.scrollTop ?? 0, a = (document.activeElement as HTMLElement)?.dataset?.l; this.show(this.screen); this.box.querySelector<HTMLElement>('.sheet')?.style.setProperty('animation', 'none'); const s = this.box.querySelector('.scroll'); if (s) s.scrollTop = y; if (a) this.box.querySelector<HTMLElement>(`[data-l="${a}"]`)?.focus({ preventScroll: true }); }
  private fill(x: HTMLInputElement) { return (+x.value - +x.min) / (+x.max - +x.min) * 100 + '%'; }
  private say(k: 'speed' | 'lag' | 'judge') { return k === 'speed' ? `${S.lanes.speed.toFixed(1)}×` : t('ln_ms', { n: S.lanes[k] }); }
  private range(k: 'speed' | 'lag' | 'judge', lo: number, hi: number, step: number, d?: Key) { const v = k === 'speed' ? Math.round(S.lanes.speed * 10) : S.lanes[k]; return `<label class="row lnr"><span>${t(`ln_${k}`)}<output>${this.say(k)}</output>${d ? `<small>${t(d)}</small>` : ''}</span><input type="range" min="${lo}" max="${hi}" step="${step}" value="${v}" style="--v:${(v - lo) / (hi - lo) * 100}%" data-v="${k}"></label>`; }
  private title(id = S.lanes.song) { return t(id as Key); }
  private show(s: Screen) {
    this.screen = s; const { ic } = this.h, btn = (a: string, i: string, k: Key) => `<button class="round" data-l="${a}" aria-label="${t(k)}">${ic(i)}</button>`, L = S.lanes;
    const sheet = (k: string, html: string) => { this.box.innerHTML = `<section class="sheet" data-s="${k}" role="dialog" aria-modal="true" aria-labelledby="ln-h" tabindex="-1">${html}</section>`; this.box.querySelector<HTMLElement>('.sheet')!.focus({ preventScroll: true }); };
    if (s === 'pick') {
      const c = this.chart(), rows = (ids: readonly (SongId | BossId)[]) => ids.map(x => { const me = L.song === x || L.song === `${x}_r`; const one = (id: string, w: Key) => { const b = data.lanes[`${id}:${L.level}`]; return `<button class="chip" aria-pressed="${L.song === id}" aria-label="${t(id as Key)}" data-l="song:${id}"><span>${t(w)}</span><small>${b ? pct(b.acc) + (b.full ? ' ★' : '') : '–'}</small></button>`; }; return `<div class="tr${me ? ' on' : ''}"><span class="ck">${t(x)}</span>${one(x, 'v_orig')}${hasRemix(x) ? one(`${x}_r`, 'p_remix') : ''}</div>`; }).join('');
      sheet('pick', `<header>${btn('close', I.back, 'back')}<h2 id="ln-h">${t('ln')}</h2>${btn('setup', I.gear, 'settings')}</header>
        <div class="scroll"><h3>${t('ln_song')}</h3><div class="trs">${rows(SONG_IDS)}</div><h3>${t('bossSongs')}</h3><div class="trs">${rows(BOSS_IDS)}</div></div>
        <footer><div class="lnlv" role="group">${LEVEL.map((k, i) => `<button class="chip" aria-pressed="${L.level === i}" data-l="level:${i}">${t(k)}</button>`).join('')}</div>
        <button class="cta" data-l="go">${t('play')}<small>${this.title()} · ${t('ln_n', { n: c.notes.length })} · ${Math.floor(c.len * c.six / 60)}:${String(Math.round(c.len * c.six) % 60).padStart(2, '0')}</small></button></footer>`);
    } else if (s === 'setup') {
      sheet('setup', `<header>${btn('back', I.back, 'back')}<h2 id="ln-h">${t('settings')}</h2><span></span></header><div class="scroll">${this.range('speed', 5, 20, 1)}
        <h3>${t('ln_keys')}</h3><p class="note">${t('ln_keysD')}</p><div class="lnkeys">${L.keys.map((k, i) => `<button class="kb ${this.wait4 === i ? 'wait' : ''}" aria-label="${t('ln_lane', { n: i + 1 })} ${label(k)}" data-l="key:${i}">${this.wait4 === i ? '…' : label(k)}</button>`).join('')}</div><p class="lnsay" role="status">${this.said}</p>
        ${this.range('lag', -100, 400, 5, 'ln_lagD')}${this.range('judge', -150, 150, 5, 'ln_judgeD')}
        <div class="pair"><button class="cta alt" data-l="tap">${t('ln_tap')}</button><button class="cta alt" data-l="reset">${t('ln_keys')}${S.lang === 'zh' ? '' : ': '}${t('keyReset')}</button></div></div>`);
    } else if (s === 'tap') this.box.innerHTML = `<div class="lnbar">${btn('back', I.back, 'back')}</div><div class="lntap"><h2>${t('ln_tapD')}</h2><div class="dots">${'<i></i>'.repeat(TAPS)}</div></div>`;
    else if (s === 'play') this.box.innerHTML = `<div class="lnbar">${btn('pause', I.pause, 'ln_paused')}<span>${this.title()}<small>${t(LEVEL[this.c.level])}</small></span><output></output></div>`;
    else if (s === 'end') { this.box.innerHTML = this.last; this.box.querySelector<HTMLElement>('.sheet')!.focus({ preventScroll: true }); }
    else if (s === 'pause') sheet('pause', `<div class="res"><h2 id="ln-h">${t('ln_paused')}</h2><p class="note">${this.title()} · ${t(LEVEL[this.c.level])}</p></div>${this.range('speed', 5, 20, 1)}<button class="cta" data-l="resume">${t('resume')}</button><div class="pair"><button class="cta alt" data-l="again">${t('restart')}</button><button class="cta alt" data-l="pick">${t('ln_pick')}</button></div>`);
  }
  private acc() { const n = this.perfect + this.good + this.miss; return n ? Math.floor((this.perfect + this.good * 0.5) / n * 10000) : 0; }
  private mean() { const e = [...this.errs].sort((a, b) => a - b); return e.length ? e[e.length >> 1] : 0; }
  private finish() {
    this.halt(); this.clear(); const s = this.h.sound, id = `${this.c.id}:${this.c.level}`, was = data.lanes[id], acc = this.acc(), full = this.miss ? 0 : this.good ? 1 : 2, rec = !this.auto && acc > (was?.acc ?? 0), off = Math.round(this.mean() * 1000), num = (v: number, k: Key) => `<div>${v}<small>${t(k)}</small></div>`;
    if (!this.auto) { data.lanes[id] = better(was, { acc, combo: this.top, full }); persist(); } s.win(); haptics.win();
    this.last = `<section class="sheet" data-s="end" role="dialog" aria-modal="true" aria-labelledby="ln-h" tabindex="-1"><div class="res${rec ? ' rec' : ''}"><h2 id="ln-h">${full ? t(full > 1 ? 'ln_ap' : 'ln_full') : rec ? t('newBest') : this.title()}</h2><div class="nums huge"><div>${pct(acc)}<small>${t('ln_acc')}</small></div></div>
      <p class="note">${this.title()} · ${t(LEVEL[this.c.level])} · ${t('bestIs', { n: pct(Math.max(acc, was?.acc ?? 0)) })}</p><div class="nums">${num(this.perfect, 'fine')}${num(this.good, 'good')}${num(this.miss, 'ln_miss')}${num(this.top, 'ln_max')}</div>
      ${Math.abs(off) >= 12 && this.errs.length > 20 ? `<p class="note lnoff">${t(off < 0 ? 'ln_avgE' : 'ln_avgL', { n: Math.abs(off) })}<button class="chip" data-l="fix">${t('ln_fix')}</button></p>` : ''}</div>
      <button class="cta" data-l="again">${t('again')}</button><div class="pair"><button class="cta alt" data-l="pick">${t('ln_pick')}</button><button class="cta alt" data-l="setup">${t('settings')}</button></div></section>`;
    this.show('end');
  }
  private last = '';

  // ── 開始、暫停 ──
  /** 音訊被系統暫停時先叫醒；叫不醒就照自己的時鐘跑 */
  private async wake() { const live = () => (this.h.sound.ctx as AudioContext | null)?.state === 'running'; if (this.h.sound.ctx && !live()) { this.h.sound.resume(); for (let k = 0; k < 10 && !live(); k++) await wait(50); } this.clocked = live(); }
  /** 從第 bar 小節開始；fresh 是整首重來，否則接著暫停的地方，已經判定的不重算 */
  private async start(bar: number, fresh: boolean) {
    this.halt(); const me = this.run, s = this.h.sound; if (fresh) { this.c = this.chart(); this.r = RANKS[this.c.level]; }
    const c = this.c; this.show('play'); if (fresh) this.reset(); s.sink(false); s.play(c.id as TrackId); s.setIntensity(1);
    await this.wake(); if (me !== this.run || !this.on) return; if (document.hidden) { this.pause(); return; }
    this.from = bar * c.steps; s.duel(c.lead, c.body.slice(bar)); s.go(); this.synced = false; this.now = -9; this.count = 0; this.paint(); this.tick();
  }
  private reset() {
    const c = this.c; this.swing = (SONGS[c.id as TrackId] as { swing?: number }).swing ?? 0; const at = (x: number) => (x + (x % 2 ? this.swing : 0)) * c.six; // 搖擺的歌，弱拍會晚一點才響
    this.perfect = this.good = this.miss = this.combo = this.top = 0; this.errs = []; this.fx = []; this.word.t = -9e9; this.stopAt = 0;
    this.live = c.notes.map(n => ({ n, t: at(n.s), end: at(n.end ?? n.s), got: 0, tail: 0, grip: false, late: false, wait: 0 }));
  }
  pause() {
    if (this.screen === 'tap') { this.act('back'); return; } if (this.screen !== 'play') return;
    if (this.synced) this.stopAt = Math.max(this.stopAt, this.now); // 預備拍裡又按暫停，還是接原來的地方
    for (const l of this.live) if (l.grip || l.wait) { l.grip = false; l.wait = this.stopAt + 0.35; }
    this.halt(); this.h.sound.sink(true); this.show('pause'); this.now = this.stopAt; this.draw(performance.now());
  }
  private tick = () => { this.raf = requestAnimationFrame(this.tick); this.frame(performance.now()); };

  // ── 時間 ──
  /** 音訊時鐘一塊一塊跳，用畫面時鐘接起來再慢慢對準；差太多才直接跳過去 */
  private sync(perf: number) {
    const raw = (this.h.sound.place().body + this.from) * this.c.six - S.lanes.lag / 1000; this.perf = perf; if (!Number.isFinite(raw)) { this.synced = false; return; }
    const want = raw - perf / 1000, off = want - this.base; if (!this.synced || Math.abs(off) > 0.06) { this.base = want; this.synced = true; } else this.base += off * 0.06;
    this.now = perf / 1000 + this.base;
  }
  /** 按下的時刻換成譜面秒數，用事件自己的時間，掉格也不會算晚 */
  private at(stamp: number) { return (Math.abs(stamp - this.perf) < 400 ? stamp / 1000 + this.base : this.now) - S.lanes.judge / 1000; }

  // ── 判定 ──
  private press(lane: number, id: number, stamp: number) {
    this.held[lane].add(id); this.glow[lane] = 1; if (!this.synced) return; const j = this.at(stamp), { ok, fine } = this.r;
    for (const l of this.live) {
      if (l.t - j > ok) break; if (l.n.lane !== lane) continue;
      if (!l.got && l.t - j >= -ok) { const e = j - l.t, p = Math.abs(e) <= fine; l.got = p ? 2 : 1; this.errs.push(e); if (l.n.end !== undefined) l.grip = true; this.hit(l, p, e, l.n.end !== undefined ? 'hold' : l.n.heavy ? 'twin' : 'tap'); return; }
      if (l.n.end !== undefined && l.got && !l.tail && !l.grip && j < l.end) { l.grip = true; if (l.wait) l.wait = 0; else l.late = true; return; } // 頭漏了也能中途接上，尾巴最多算不錯
    }
  }
  private lift(id: number, stamp: number) {
    this.held.forEach((h, lane) => {
      if (!h.delete(id) || h.size || !this.synced || this.screen !== 'play') return; const j = this.at(stamp);
      for (const l of this.live) if (l.grip && l.n.lane === lane) { l.grip = false; const e = j - l.end; if (e < -this.r.ok) this.lose(l, true); else this.tail(l, e >= -this.r.fine * 1.6 && !l.late); }
    });
  }
  private tail(l: Live, p: boolean) { l.tail = p ? 2 : 1; l.grip = false; this.hit(l, p, 0, 'bend'); }
  private hit(l: Live, p: boolean, e: number, part: 'tap' | 'hold' | 'bend' | 'twin') {
    if (p) this.perfect++; else this.good++; this.top = Math.max(this.top, ++this.combo); this.fx.push({ t: this.perf, lane: l.n.lane, big: p }); if (this.fx.length > 24) this.fx.shift(); this.word = { k: p ? 2 : 1, t: this.perf, side: p || part === 'bend' ? 0 : Math.sign(e) }; this.glow[l.n.lane] = 1;
    this.h.sound.strike(part, p, l.n.pitch, (l.n.lane - 1.5) * 0.4); this.h.sound.leadTo(1.1); if (part === 'twin' || part === 'hold') haptics.strike(part, p); else haptics.peek(); this.paint();
  }
  /** 漏掉：斷連擊、主旋律悶一下，不扣血也不會提早結束 */
  private lose(l: Live, tail: boolean) { if (tail) l.tail = -1; else l.got = -1; this.miss++; if (this.combo > 9) this.h.sound.slip(); this.combo = 0; this.word = { k: -1, t: this.perf, side: 0 }; this.h.sound.leadTo(0.4); haptics.miss(); this.paint(); }
  private paint() { const o = this.box.querySelector('.lnbar output'); if (o) o.textContent = this.perfect + this.good + this.miss ? pct(this.acc()) : ''; }

  private frame(perf: number) {
    const ctx = this.h.sound.ctx as AudioContext | null; if (this.screen === 'play' && !!ctx && (ctx.state === 'running') !== this.clocked) { this.pause(); return; } // 來電或耳機切換把聲音停掉，或聲音這時才開始
    this.sync(perf); if (this.synced) {
      const now = this.now, j = now - S.lanes.judge / 1000, ok = this.r.ok;
      for (const l of this.live) {
        if (l.t - j > 0.3) break; if (l.tail || (l.got && l.n.end === undefined)) continue;
        if (this.auto && !l.got && now >= l.t - 0.004) { l.got = 2; if (l.n.end !== undefined) l.grip = true; this.hit(l, true, 0, l.n.end !== undefined ? 'hold' : 'tap'); }
        if (!l.got && j > l.t + ok) this.lose(l, false);
        if (l.n.end === undefined || !l.got) continue;
        if (l.grip) { if (j >= l.end) this.tail(l, !l.late); } else if (l.wait ? j > Math.min(l.wait, l.end) : j > l.end) this.lose(l, true); // 一直按到底也算放開
      }
      // 預備拍最後四下，數給玩家聽
      const left = Math.ceil((this.from * this.c.six - now) / this.c.six / 4), n = left > 0 && left <= 4 ? left : 0; if (n !== this.count) { this.count = n; if (n) this.h.sound.fuse(n); }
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
    if (fine) { S.lanes.lag = clamp(Math.round(m * 200) * 5, -100, 400); persist(); }
    this.act('back'); this.note(fine ? t('ln_tapOk', { n: S.lanes.lag }) : t('ln_tapBad'));
  }

  // ── 繪圖 ──
  private W = 0; private H = 0; private dpr = 1; private fw = 0; private x0 = 0; private y0 = 0; private y1 = 0; private nh = 20; private grad: CanvasGradient[] = []; private font = ''; private touch = false;
  private size() {
    const W = this.W = innerWidth, H = this.H = innerHeight, d = this.dpr = Math.min(devicePixelRatio || 1, 3), low = H <= 480 && W > H, css = getComputedStyle(this.root), top = parseFloat(css.paddingTop) || 0, bot = parseFloat(css.paddingBottom) || 0;
    this.el.width = Math.round(W * d); this.el.height = Math.round(H * d); this.fw = low ? Math.min(W * 0.6, 560) : Math.min(W, W > 700 ? 460 : 560); this.x0 = (W - this.fw) / 2; this.y0 = low ? 0 : top + 62; this.y1 = Math.round(H - bot - (low ? 66 : clamp(H * 0.17, 92, 150))); this.nh = low ? 18 : W < 700 ? 24 : 22; this.font = getComputedStyle(document.body).fontFamily; this.grad = []; this.touch = matchMedia('(pointer: coarse)').matches;
  }
  /** 畫面上的橫座標是哪一軌；軌道外面算最靠近的那一軌，拇指擱在邊緣也按得到 */
  private laneAt(x: number) { return clamp(Math.floor((x - this.x0) / this.fw * 4), 0, 3); }
  private clear() { this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.clearRect(0, 0, this.el.width, this.el.height); }
  /** 用主題的箭色，外側兩軌一色、內側兩軌一色 */
  private tint(lane: number) { const th = this.h.theme(); return th.vivid[lane === 1 || lane === 2 ? 1 : th.panel ? 3 : 0]; } // 底色另外指定的主題（柿子）第一色太暗，換亮的
  /** 軌道的底色 */
  private get floor() { const th = this.h.theme(); return th.panel ?? th.bg[1]; }
  private slab(x: number, y: number, w: number, h: number, r: number) { const g = this.g; g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2)); }
  private draw(perf: number) {
    const g = this.g, { W, H, fw, x0, y0, y1, nh } = this, th = this.h.theme(), ink = th.ink, lw = fw / 4, calm = S.calm, fall = this.r.fall / S.lanes.speed, now = this.now, span = y1 - y0, y = (s: number) => y1 - (s - now) / fall * span, pad = 5;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, W, H); g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (!this.grad.length) { const f = g.createLinearGradient(0, 0, 0, H); f.addColorStop(0, this.floor + '00'); f.addColorStop(Math.max(0.12, (y0 + 30) / H), this.floor + 'd9'); f.addColorStop(1, this.floor + 'f2'); this.grad.push(f); for (const l of [0, 1, 2, 3]) { const q = g.createLinearGradient(0, y1 - span * 0.55, 0, y1); q.addColorStop(0, this.tint(l) + '00'); q.addColorStop(1, this.tint(l) + '66'); this.grad.push(q); } }
    g.fillStyle = this.grad[0]; g.fillRect(x0, 0, fw, H);
    // 按著的軌亮起來
    for (const l of [0, 1, 2, 3]) { const on = this.held[l].size > 0; this.glow[l] = on ? 1 : this.glow[l] * 0.84; if (this.glow[l] < 0.02) continue; g.globalAlpha = this.glow[l] * 0.8; g.fillStyle = this.grad[l + 1]; g.fillRect(x0 + l * lw, y1 - span * 0.55, lw, span * 0.55); }
    g.strokeStyle = ink; g.lineWidth = 1; for (let l = 0; l < 5; l++) { g.globalAlpha = l % 4 ? 0.14 : 0.3; g.beginPath(); g.moveTo(x0 + l * lw, y0); g.lineTo(x0 + l * lw, H); g.stroke(); }
    // 小節線跟著落，看得出拍子
    const bar = this.c.steps * this.c.six; g.globalAlpha = 0.16; g.beginPath(); for (let b = Math.ceil(now / bar); b * bar < now + fall && b * bar <= this.c.len * this.c.six; b++) if (b >= 0) { g.moveTo(x0, y(b * bar)); g.lineTo(x0 + fw, y(b * bar)); } g.stroke();
    // 判定線與四個落點
    g.globalAlpha = 0.95; g.strokeStyle = ink; g.lineWidth = 3; g.beginPath(); g.moveTo(x0 + 2, y1); g.lineTo(x0 + fw - 2, y1); g.stroke();
    for (const l of [0, 1, 2, 3]) { const x = x0 + l * lw; g.globalAlpha = 0.35 + this.glow[l] * 0.6; g.strokeStyle = this.tint(l); g.lineWidth = 2; this.slab(x + pad, y1 - nh / 2 - 3, lw - pad * 2, nh + 6, 10); g.stroke(); }
    // 音符：先畫長條的身體，再畫雙押連線，最後是頭
    const vis = this.live.filter(l => l.t < now + fall && (l.end > now - 0.25 || l.t > now - 0.25)), fade = (py: number) => clamp((py - y0) / 40, 0, 1);
    g.save(); g.beginPath(); g.rect(x0, y0, fw, H - y0); g.clip();
    for (const l of vis) {
      if (l.n.end === undefined || (l.tail && l.tail > 0)) continue; const x = x0 + l.n.lane * lw + pad + 5, w = lw - pad * 2 - 10, dead = l.tail < 0 || (l.got !== 0 && !l.grip && !l.wait), low = l.grip || l.wait ? y1 : Math.min(H, y(l.t)), up = Math.max(y0 - 20, y(l.end)); if (low <= up) continue;
      g.fillStyle = this.tint(l.n.lane); g.globalAlpha = dead ? 0.2 : l.grip ? 0.78 : 0.5; this.slab(x, up, w, low - up, 9); g.fill(); g.globalAlpha = dead ? 0.25 : 1; g.lineWidth = 2; g.strokeStyle = this.tint(l.n.lane); g.stroke();
      if (!dead && y(l.end) > y0) { g.fillStyle = this.tint(l.n.lane); this.slab(x, up, w, 7, 4); g.fill(); } // 尾端一條實線，看得出放開的時刻
      if (l.grip) { g.globalAlpha = calm ? 0.5 : 0.45 + Math.sin(perf / 70) * 0.15; g.fillStyle = '#fff'; this.slab(x, y1 - nh / 2, w, nh, 9); g.fill(); }
    }
    this.words(perf);
    for (let i = 0; i < vis.length; i++) { const a = vis[i]; if (a.got) continue; let b = a; for (let k = i + 1; k < vis.length && vis[k].n.s === a.n.s; k++) if (!vis[k].got) b = vis[i = k]; if (b === a) continue; const py = y(a.t), l = Math.min(a.n.lane, b.n.lane), r = Math.max(a.n.lane, b.n.lane); g.globalAlpha = 0.5 * fade(py); g.strokeStyle = ink; g.lineWidth = 3; g.beginPath(); g.moveTo(x0 + (l + 0.5) * lw, py); g.lineTo(x0 + (r + 0.5) * lw, py); g.stroke(); }
    for (const l of vis) { if (l.got > 0 || l.tail) continue; const py = y(l.t); if (py > H + nh) continue; const x = x0 + l.n.lane * lw + pad; g.globalAlpha = l.got < 0 ? 0.25 : fade(py); g.fillStyle = this.tint(l.n.lane); this.slab(x, py - nh / 2, lw - pad * 2, nh, 9); g.fill(); g.fillStyle = '#fff'; g.globalAlpha *= 0.55; this.slab(x + 5, py - nh / 2 + 4, lw - pad * 2 - 10, 3, 2); g.fill(); }
    g.restore();
    // 打中：落點往外擴一圈細框
    this.fx = this.fx.filter(f => perf - f.t < 220); for (const f of this.fx) { const k = (perf - f.t) / 220, o = calm ? 0 : k * (f.big ? 9 : 5); g.globalAlpha = (1 - k) * (f.big ? 1 : 0.6); g.strokeStyle = f.big ? ink : this.tint(f.lane); g.lineWidth = 2; this.slab(x0 + f.lane * lw + pad - o, y1 - nh / 2 - 3 - o, lw - pad * 2 + o * 2, nh + 6 + o * 2, 10 + o); g.stroke(); }
    // 目前的鍵；純觸控的裝置沒按過鍵盤就不佔位置
    if (this.typed || !this.touch) { g.fillStyle = ink; g.font = `${Math.min(24, lw * 0.26)}px ${this.font}`; for (const l of [0, 1, 2, 3]) { g.globalAlpha = 0.6 + this.glow[l] * 0.4; g.fillText(label(S.lanes.keys[l]), x0 + (l + 0.5) * lw, y1 + Math.min(44, (H - y1) * 0.55), lw - 12); } }
    const p = clamp(now / (this.c.len * this.c.six), 0, 1); g.globalAlpha = 0.9; g.fillStyle = th.accent; g.fillRect(x0, y0 - 3, fw * p, 3); g.globalAlpha = 1;
  }
  /** 連擊、判定與預備拍的倒數；位置固定，蓋在長條上、壓在音符底下 */
  private words(perf: number) {
    const g = this.g, th = this.h.theme(), cx = this.W / 2, cy = this.y0 + (this.y1 - this.y0) * 0.36, big = Math.min(64, this.H * 0.1), put = (s: string, y: number) => { g.strokeText(s, cx, y); g.fillText(s, cx, y); }; g.fillStyle = th.ink; g.strokeStyle = this.floor; g.lineJoin = 'round'; g.lineWidth = 5;
    if (this.count) { g.globalAlpha = 0.9; g.font = `${big * 1.3}px ${this.font}`; put(String(this.count), cy); return; }
    const k = (perf - this.word.t) / 600; if (this.combo > 2) { const q = S.calm ? 0 : Math.max(0, 1 - (perf - this.word.t) / 110); g.globalAlpha = 0.62; g.font = `${big * (1 + q * 0.07)}px ${this.font}`; put(String(this.combo), cy); }
    if (k < 1) { const w = this.word, s = big * 0.42; g.globalAlpha = Math.min(1, (1 - k) * 2.4); g.font = `${s}px ${this.font}`; g.fillStyle = w.k === 2 ? th.accent : w.k === 1 ? th.ink : th.soft; put(t(w.k === 2 ? 'fine' : w.k === 1 ? 'good' : 'ln_miss') + (w.side ? ` ${t(w.side < 0 ? 'ln_early' : 'ln_late')}` : ''), cy + big * 0.86); }
  }
  /** 總判定數；測試用 */
  get total() { return count(this.c.notes); }
}
