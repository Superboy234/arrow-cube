// 核心戰：光圈踩著拍子往核心收，貼上判定圈的那一刻打回去。
// 左邊的弧歸左拇指、右邊的歸右拇指，兩邊一起亮就兩指一起；成排箭頭是往那邊滑，厚光帶是按住、換邊時手指跟過去。
// 音符上下都看得到，拇指擱在螢幕下方兩角不會擋到。圈的形狀跟著核心走。
// 譜面在 core/chart.ts；這裡管時間、判定與畫面。畫在一張透明的 2D 畫布上，核心本身的反應由 scene.ts 做。
// 全程沒有文字：第一次由一根示範的手指帶著做，之後靠形狀、亮度與聲音。

import { endOf, fit, type Chart, type Note } from './core/chart.ts';

export type Part = 'tap' | 'swipe' | 'hold' | 'bend' | 'twin';
export interface Look { ink: string; accent: string; bad: string; soft: string; arrows: string[]; /** 光圈的形狀：0 圓、1 六角、2 方、3 菱、4 刺；過場之後換成 next */ form: number; next: number }
export interface Io {
  /** 目前聽到第幾格 */ place(): { lead: number; body: number };
  /** 預備拍放完就開打 */ go(): void;
  /** 核心在畫面上的位置 */ core(): { x: number; y: number; r: number };
  hit(part: Part, perfect: boolean, n: Note, pan: number): void;
  /** 打回去的箭碰到核心 */ land(w: number): void;
  miss(): void; lash(): void; /** 過場開始（secs 秒）與結束；skip 是玩家點掉 */ scene(on: boolean, secs: number, skip: boolean): void;
  block(k: number): void; finish(): void; taught(): void; beat(k: number): void;
}
export interface Opt { /** 從第幾段開始 */ from: number; teach: boolean; zen: boolean; calm: boolean }

interface Live { n: Note; t: number; end: number; /** 判定範圍，兩個音靠得很近時各分一半 */ w: number; /** 0 還沒、1 不錯、2 完美、-1 漏 */ got: number; /** 雙押還差幾下；先按的是哪一邊 */ need: number; side: number; path?: { t: number; lane: number; dir: number }[]; k: number; /** 按著它的手指 */ id: number; ax: number; far: number; dead: number }
interface Finger { x: number; y: number; t: number; /** 沒校正過的時刻 */ raw: number; hist: { x: number; y: number; t: number }[]; /** 剛滑過，停下來或轉向才能再滑 */ used: number | null }
interface Fx { k: 'hit' | 'in' | 'slash' | 'drop' | 'touch'; t: number; /** 弧的中心角、半張角 */ a: number; h: number; c: string; big: number; dir?: string; part?: Part; x: number; y: number }

export const ANGLE: Record<string, number> = { R: 0, D: Math.PI / 2, L: Math.PI, U: -Math.PI / 2 };
/** 四個弧的中心角（y 往下）：左下、左上、右上、右下 */
const AT = [2.27, 4.01, 5.41, 0.87], SPAN = 0.66, TAU = Math.PI * 2;
const left = (lane: number) => lane < 2;
export const turnBy = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const LAG = 'arrow-cube-lag';
const KEYS: Record<string, number> = { KeyD: 0, KeyF: 1, KeyJ: 2, KeyK: 3 };
const ARROWS: Record<string, string> = { ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'U', ArrowDown: 'D' };

export class Duel {
  on = false; /** 自動打：測試與拍片用 */ auto = false;
  perfect = 0; hits = 0; total = 0; block = 0; streak = 0;
  private g: CanvasRenderingContext2D; private W = 0; private H = 0; private dpr = 0;
  private c!: Chart; private o!: Opt; private live: Live[] = []; private fx: Fx[] = []; private fingers = new Map<number, Finger>();
  private ring = 0; private grace = -1; private undo = 0; private lag = 0; private taps: number[] = []; private moved = 0;
  private base = 0; private synced = false; private teach = -1; private lesson = -1; private beatAt = -99; private shut = false; private skipped = false; private cutV = 0; private from = 0;
  private pulse = 0; private look!: Look; private io: Io; private el: HTMLCanvasElement; private drawn = false; private birth = 0;
  constructor(el: HTMLCanvasElement, io: Io) { this.el = el; this.io = io; this.g = el.getContext('2d')!; new ResizeObserver(() => { this.resized = true; }).observe(el); addEventListener('resize', () => { this.resized = true; }); try { this.lag = Math.max(-0.06, Math.min(0.36, +(localStorage.getItem(LAG) ?? 0) || 0)); } catch { /* 沒有儲存空間就每次重新對時 */ } }

  start(c: Chart, look: Look, o: Opt) {
    this.resized = true; this.c = c; this.look = look; this.ink = this.inks(look.arrows); this.o = o; this.on = true; this.block = o.from; this.ring = 0; this.grace = -1; this.synced = false; this.fx = []; this.fingers.clear(); this.beatAt = -99; this.taps = []; this.undo = 0; this.shut = this.skipped = false; this.cutV = 0; this.birth = performance.now();
    if (!o.from) { this.perfect = this.hits = this.total = this.streak = 0; }
    this.from = c.blocks[o.from].from * c.steps; this.teach = o.teach ? 0 : -1; this.lesson = -1; this.live = []; if (o.from) this.grace = (this.from + 2 * c.steps) * c.six; // 重來的頭兩小節不罰，讓手先跟上
    if (this.teach < 0) { this.build(); this.io.go(); }
  }
  stop() { if (!this.on) return; this.on = false; if (this.shut) { this.shut = false; this.io.scene(false, 0, false); } this.fingers.clear(); this.clear(); try { localStorage.setItem(LAG, this.lag.toFixed(3)); } catch { /* 同上 */ } }
  /** 換一張難度不同的譜，段落一樣 */
  swap(c: Chart) { this.c = c; }
  get teaching() { return this.teach >= 0; }
  /** 整首打到哪裡 0..1 */
  get progress() { return this.on && this.teach < 0 ? Math.max(0, Math.min(1, this.now / (this.c.len * this.c.six))) : 0; }

  private build() {
    const { notes, six, level } = this.c, wide = this.o.calm ? 1.5 : 1, heads = notes.filter(n => !n.extra).map(n => n.s);
    this.live = notes.filter(n => n.s >= this.from).map(n => {
      const i = heads.indexOf(n.s), gap = Math.min(n.s - (heads[i - 1] ?? -99), (heads[i + 1] ?? 9999) - n.s) * six / 2;
      return this.make(n, 0, n.last ? 9 : Math.max(0.05, Math.min(level.ok * wide, n.extra ? level.ok : gap)));
    });
  }
  private make(n: Note, at: number, w: number): Live {
    const six = this.c.six; return { n, t: (n.s - at) * six, end: (endOf(n) - at) * six, w, got: 0, need: n.twin === undefined ? 1 : 2, side: -1, k: 1, id: -1, ax: 0, far: 0, dead: 0, ...(n.path && { path: n.path.map(p => ({ t: (p.s - at) * six, lane: p.lane, dir: p.dir === 'R' ? 1 : p.dir === 'L' ? -1 : 0 })) }) };
  }

  // ── 時間 ──
  /** 音訊時鐘一塊一塊跳，用畫面時鐘接起來再慢慢對準；差太多才直接跳過去 */
  private now = 0; private perf = 0;
  private sync(perf: number) {
    const p = this.io.place(), raw = (this.teach >= 0 ? p.lead : p.body - this.from) * this.c.six;
    if (!Number.isFinite(raw)) { this.now = -9; this.synced = false; return; }
    const want = raw + (this.teach >= 0 ? 0 : this.from * this.c.six) - perf / 1000, off = want - this.base;
    if (!this.synced || Math.abs(off) > 0.06) { this.base = want; this.synced = true; } else this.base += off * 0.06;
    this.now = perf / 1000 + this.base; this.perf = perf;
  }
  /** 按下的時刻換成譜面秒數。對時只動判定、不動畫面：畫面要是跟著挪，看著畫面打的人會跟著它越追越慢 */
  private at(stamp: number) { return (Math.abs(stamp - this.perf) < 400 ? stamp / 1000 + this.base : this.now) - this.lag; }

  // ── 手指 ──
  down(id: number, x: number, y: number, stamp: number) {
    if (!this.on) return false; const t = this.at(stamp); this.fingers.set(id, { x, y, t, raw: t + this.lag, hist: [{ x, y, t }], used: null }); this.flash[x < this.W / 2 ? 0 : 1] = 1; if (!this.shut) { this.taps.push(t + this.lag); this.learn(); }
    this.fx.push({ k: 'touch', t: this.perf, a: 0, h: 0, c: this.look.ink, big: 1, x, y });
    if (this.shut) { if (!this.skipped) { this.skipped = true; this.io.scene(false, 0, true); } return false; } // 過場點一下就跳掉
    // 普通以上要用對的那隻手；正中間一條兩邊都算
    const near = Math.abs(x - this.W / 2) < this.W * 0.07, strict = !near && this.c.level.pairs > 0 && !this.o.zen && !this.o.calm && this.teach < 0, me = x < this.W / 2 ? 0 : 1, wrong = (l: Live) => l.n.kind !== 'swipe' && (l.need === 1 && l.side >= 0 ? !near && l.side === me : strict && l.n.twin === undefined && left(l.n.lane) !== (me === 0));
    let best: Live | null = null, d = 9;
    for (const l of this.live) { if (l.t - t > 0.5) break; if (l.got || l.need < 1 || wrong(l)) continue; const e = Math.abs(l.t - t); if (l.n.last ? t > l.t - this.c.level.ok : e <= l.w) if (e < d) { best = l; d = e; } }
    if (best && best.n.kind !== 'swipe') { if (best.n.twin !== undefined) best.side = me; this.judge(best, best.n.last ? 0 : t - best.t, x); if (best.path) { best.id = id; best.ax = x; best.far = 0; } return true; }
    // 跟丟了，再按回去就接上
    const h = this.live.find(l => l.path && l.id < 0 && t > l.t - 0.02 && t < l.end); if (h) { h.id = id; h.ax = x; h.far = 0; return true; }
    if (best) return false; // 滑的音等手指動
    // 太早按：提早太多會漏掉那顆，所以亂點過不了
    if (this.o.zen || this.teach >= 0 || this.c.level.lax) return false;
    const early = this.live.find(l => !l.got && l.n.kind === 'tap' && !l.n.extra && !wrong(l) && l.t - t > l.w && l.t - t < this.c.level.ok * 1.6 && l.t - t < l.w * 2); if (early) this.lose(early); return false;
  }
  move(id: number, x: number, y: number, stamp: number) {
    const f = this.fingers.get(id); if (!this.on || !f) return false; const t = this.at(stamp); f.x = x; f.y = y; f.hist.push({ x, y, t }); while (f.hist.length > 2 && t - f.hist[0].t > 0.12) f.hist.shift();
    for (const l of this.live) if (l.id === id && l.path) { const p = l.path[l.k]; if (p?.dir) l.far = Math.max(l.far, (x - l.ax) * p.dir); if (p?.dir && (x - l.ax) * p.dir < 0) l.ax = x; }
    const a = f.hist[0], dx = x - a.x, dy = y - a.y, dist = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    if (f.used !== null && (dist < 7 || (dist > 14 && turnBy(ang, f.used) > 1.2))) f.used = null;
    if (dist < 22 || f.used !== null || this.shut) return false;
    const k = this.taps.indexOf(f.raw); if (k >= 0) this.taps.splice(k, 1); // 這一下是滑，起手的時間不準，不拿來對時
    const s = this.live.find(l => !l.got && l.n.kind === 'swipe' && l.need > 0 && (l.n.last ? t > l.t - this.c.level.ok : a.t - l.t <= l.w && l.t - t <= l.w)); if (!s) return false;
    f.used = ang; f.hist = [{ x, y, t }];
    if (turnBy(ang, ANGLE[s.n.dir!]) > (this.c.level.pairs ? 0.96 : 1.2)) { if (!s.n.last && this.teach < 0 && !this.c.level.lax) this.lose(s); return false; }
    this.judge(s, s.n.last || (a.t <= s.t && t >= s.t) ? 0 : t < s.t ? t - s.t : a.t - s.t, x); return true;
  }
  up(id: number, stamp: number) { const t = this.at(stamp); for (const l of this.live) if (l.id === id) { if (l.path && !l.dead && l.k === l.path.length - 1 && t >= l.end - this.c.level.ok) this.nodes(l, l.end); l.id = -1; } this.fingers.delete(id); }
  /** 鍵盤：D F J K 或空白鍵是點與按住，方向鍵是滑 */
  key(code: string, press: boolean, stamp: number): boolean {
    const lane = KEYS[code] ?? (code === 'Space' || code === 'Enter' ? 1 : -1), dir = ARROWS[code];
    if (lane < 0 && !dir) return false; const id = 900 + (dir ? 9 : lane);
    if (dir) { if (press) { const t = this.at(stamp), s = this.live.find(l => !l.got && l.n.kind === 'swipe' && (l.n.last ? t > l.t - this.c.level.ok : Math.abs(l.t - t) <= l.w)); if (s && (s.n.dir === dir || s.n.last)) { s.need = 1; this.judge(s, s.n.last ? 0 : t - s.t, this.laneX(s.n.lane)); } for (const l of this.live) if (l.path && l.id >= 0 && ANGLE[dir] % Math.PI === 0) l.far = 99; } return true; }
    if (press) { this.down(id, this.laneX(lane), this.H * 0.8, stamp); for (const l of this.live) if (l.id === id) l.far = 99; } else this.up(id, stamp); return true;
  }

  // ── 判定 ──
  private judge(l: Live, err: number, x: number) {
    const good = Math.abs(err) <= this.c.level.fine * (this.o.calm ? 1.5 : 1), first = !l.got && l.need === (l.n.twin === undefined ? 1 : 2);
    l.need--; const twin = l.n.twin !== undefined, lane = twin && !first ? l.n.twin! : l.n.lane, part: Part = twin ? 'twin' : l.n.kind;
    if (!first) { this.pop(lane, l.n, true, part); this.io.hit(part, true, l.n, this.pan(lane)); l.got = 2; return; }
    if (!twin || l.n.last) l.got = good ? 2 : 1; else l.dead = 1; // 雙押先記一半，另一根手指還能補
    this.score(good); this.pop(lane, l.n, good, part); this.io.hit(part, good, l.n, this.pan(lane)); void x;
    if (l.n.last) this.end();
  }
  private score(good: boolean) { this.total++; this.hits++; this.streak++; if (good) this.perfect++; this.ring = Math.max(0, this.ring - this.c.level.heal * (good ? 1 : 0.5)); }
  private lose(l: Live) { l.got = -1; if (l.n.extra) return; this.slip(l.n.lane, l.n); }
  private slip(lane: number, n: Note) {
    this.total++; this.streak = 0; const [a, h] = this.arc(lane, n); this.fx.push({ k: 'drop', t: this.perf, a, h, c: this.look.soft, big: 0, x: 0, y: 0 }); this.io.miss();
    if (this.teach < 0) this.hurt();
  }
  /** 漏一個，核心外的圈長一格；滿了 Boss 就還手。開頭四小節不罰，順便對時 */
  private hurt() {
    if (this.o.zen || this.now < this.grace || this.now < 4 * this.c.steps * this.c.six) return; this.undo++;
    if (++this.ring < this.c.level.ring) return; if (this.c.level.safe) { this.ring = this.c.level.ring - 1; return; } this.ring = 0; this.undo = 0; this.grace = this.now + this.c.steps * this.c.six; this.io.lash();
  }
  /** 按住的箭：依序看每個彎與尾巴。彎只看手指有沒有往那邊帶，或本來就在那一軌 */
  private nodes(l: Live, t: number) {
    const w = this.c.level.ok, f = this.fingers.get(l.id);
    while (l.path && l.k < l.path.length) {
      const p = l.path[l.k], last = l.k === l.path.length - 1, held = l.id >= 0;
      if (p.dir && !last && t < p.t - w) { if (f) { l.ax = f.x; l.far = 0; } return; }
      if (!p.dir || last) { if (t < p.t - (last ? 0.02 : 0)) return; }
      const ok = held && (last || !p.dir || l.far >= 14 || (!!f && (f.x < this.W / 2) === left(p.lane) && t >= p.t - 0.04));
      if (!ok && t <= p.t + w) return;
      if (ok) { this.score(true); const part = last ? 'hold' : 'bend'; this.pop(p.lane, l.n, true, part); this.io.hit(part, true, { ...l.n, pitch: this.c.cells[Math.round(p.t / this.c.six)]?.lead ?? l.n.pitch }, this.pan(p.lane)); }
      else this.slip(p.lane, l.n);
      l.k++; l.far = 0; if (f) l.ax = f.x; if (l.k >= l.path.length) { l.dead = 1; l.id = -1; }
    }
  }
  /** 自動對時：最近幾下跟譜面比對，每次最多移 60 毫秒；移得多，之前算錯的漏就退回 */
  private learn() {
    if (this.auto || this.teach >= 0) return; if (this.taps.length > 14) this.taps.shift(); if (this.taps.length < 8) return;
    const a = this.taps[0] - 1, b = this.taps[this.taps.length - 1] + 1, on = this.live.filter(l => l.n.kind !== 'swipe' && l.t > a && l.t < b).map(l => l.t); if (!on.length) return;
    const d = Math.max(-0.06, Math.min(0.06, fit(this.taps, on, this.lag) - this.lag)); if (Math.abs(d) < 0.015) return;
    this.lag += d; this.moved += Math.abs(d); if (this.moved > 0.03) { this.ring = Math.max(0, this.ring - this.undo); this.undo = 0; this.moved = 0; }
  }
  private end() { const me = this.c; setTimeout(() => { if (this.on && this.c === me) { this.io.finish(); this.stop(); } }, 130); }

  // ── 教學：一次一種，跟著示範的手指做對才換下一個 ──
  private coach() {
    const S = this.c.steps, six = this.c.six, L = this.c.lead.length * S, l = this.live[0], done = l && (l.path ? l.dead && l.got > 0 && l.k >= l.path.length : l.got > 0);
    if (done && this.now <= l.end + 0.25) return; // 做對了先等一下；少了這行，下一輪示範會把它蓋掉，永遠教不完
    if (done) { this.teach++; this.live = []; if (this.teach > 3) { this.teach = -1; this.io.taught(); this.synced = false; this.build(); this.io.go(); } return; }
    if (l && !done && this.now < l.end + 0.5) return;
    let cyc = Math.floor(this.now / six / L); while (((cyc + 0.5) * L) * six < this.now + 1.1) cyc++; if (cyc === this.lesson) return; this.lesson = cyc;
    const s = (cyc + 0.5) * L, n: Note = this.teach < 2 ? { s, kind: 'tap', lane: this.teach ? 2 : 1, pitch: 0 } : this.teach === 2 ? { s, kind: 'swipe', dir: 'R', lane: 2, pitch: 0 } : { s, kind: 'hold', lane: 1, pitch: 0, path: [{ s, lane: 1 }, { s: s + S * 0.5, lane: 2, dir: 'R' }, { s: s + S * 0.875, lane: 2 }] };
    this.live = [this.make(n, 0, 0.2)];
  }

  // ── 每一格 ──
  frame(perf: number) {
    if (!this.on) { if (this.drawn) this.clear(); return; }
    this.sync(perf); const t = this.now, c = this.c;
    if (this.teach >= 0) this.coach();
    const beat = Math.floor(t / (4 * c.six)); if (beat !== this.beatAt && this.synced) { this.beatAt = beat; this.pulse = 1; this.io.beat(beat - this.from / 4); }
    if (this.teach < 0) {
      const s = t / c.six, k = c.blocks.reduce((v, b, i) => (s >= b.from * c.steps ? i : v), -1); if (k > this.block) { this.block = k; this.io.block(k); }
      const shut = s >= c.shield[0] && s < c.shield[1] - 1; if (shut !== this.shut) { this.shut = shut; if (shut) this.skipped = false; if (shut || !this.skipped) this.io.scene(shut, (c.shield[1] - s) * c.six, false); }
    }
    const heard = this.auto ? t : t - this.lag;
    for (const l of this.live) {
      if (l.t - t > 0.3) break;
      if (this.auto && !l.got && !l.dead && t >= l.t - 0.008) { this.judge(l, 0, 0); if (l.need > 0) this.judge(l, 0, 0); if (l.path) l.id = 990; }
      if (this.auto && l.id === 990) l.far = 99;
      if (!l.got && l.n.last) continue;
      if (!l.got && heard > l.t + l.w) { if (l.dead) l.got = 1; else { this.lose(l); } }
      if (l.path && l.got && l.k < l.path.length) this.nodes(l, heard);
    }
    this.draw(perf);
  }

  // ── 畫面 ──
  /** 打完就把畫布縮到最小：三倍螢幕的全螢幕畫布占 12 MB，不還回去會一直留著 */
  private clear() { this.el.width = this.el.height = 1; this.W = 0; this.drawn = false; }
  /** 視窗大小只在變了之後才讀：每格讀 innerWidth，剛改過文字的那一格就會被迫當場排版 */
  private resized = true;
  private size() { if (!this.resized) return; this.resized = false; const W = innerWidth, H = innerHeight, d = Math.min(devicePixelRatio || 1, 3); if (W === this.W && H === this.H && d === this.dpr) return; this.W = W; this.H = H; this.dpr = d; this.el.width = Math.round(W * d); this.el.height = Math.round(H * d); }
  private gap() { return Math.min(this.W * 0.2, 200); }
  /** 四個位置在螢幕上大概的橫座標；鍵盤與示範的手指用 */
  private laneX(l: number) { return this.W / 2 + (l - 1.5) * this.gap(); }
  private pan(l: number) { return (l - 1.5) / 1.5 * 0.7; }
  private o0 = { x: 0, y: 0, r: 40 }; private R = 80; private D = 280; private unit = new Float32Array(72); private flash = [0, 0];
  private u(t: number) { return 1 - (t - this.now) / this.c.level.fall; }
  /** 離判定圈多遠：1 貼上，過了就繼續往核心收 */
  private rad(u: number) { return u <= 1 ? this.R + (1 - u) * this.D : this.R * Math.max(0.3, 1 - (u - 1) * 1.6); }
  /** 一個音佔哪一段弧 */
  private arc(lane: number, n: Note): [number, number] { return n.kind === 'swipe' ? [ANGLE[n.dir!], 1.05] : [AT[lane], SPAN]; }
  /** 這一首的圈是什麼形狀：72 個方向各離中心多遠，貼上判定圈時每一點同時到 */
  private shape(form: number, perf: number) {
    const spin = this.o.calm ? 0 : Math.sin(perf / 2600) * 0.16, poly = (a: number, n: number) => { const s = TAU / n, x = ((a % s) + s) % s - s / 2; return 1 / Math.cos(x); };
    for (let i = 0; i < 72; i++) {
      const a = i * TAU / 72; let v = 1;
      if (form === 1) v = 0.92 * poly(a + spin, 6) + 0.02; else if (form === 2) v = 0.3 + 0.62 * poly(a + Math.PI / 4 + spin * 0.6, 4);
      else if (form === 3) v = 0.42 + 0.6 / (Math.abs(Math.cos(a)) / 0.98 + Math.abs(Math.sin(a)) / 1.16); else if (form === 4) { const x = ((a + spin) / (TAU / 12)) % 1, k = 1 - Math.abs(((x + 1) % 1) * 2 - 1); v = 0.93 + 0.17 * k; }
      this.unit[i] = v;
    }
  }
  /** 沿著形狀畫一段弧 */
  private path(a: number, h: number, q: number, back = false, move = true) {
    const g = this.g, o = this.o0, n = Math.max(2, Math.round(h * 2 / TAU * 72)), i0 = (a - h) / TAU * 72;
    for (let k = 0; k <= n; k++) { const f = i0 + (back ? n - k : k) * (h * 2 / TAU * 72) / n, i = Math.floor(f), w = f - i, b = ((i % 72) + 72) % 72, v = q * (this.unit[b] * (1 - w) + this.unit[(b + 1) % 72] * w), t = f / 72 * TAU, x = o.x + Math.cos(t) * v, y = o.y + Math.sin(t) * v; if (!k && move) g.moveTo(x, y); else g.lineTo(x, y); }
  }
  private band(a: number, h: number, q: number, w: number, col: string, rim: string | null = '#fff') { const g = this.g; g.beginPath(); this.path(a, h, q); if (rim) { g.strokeStyle = rim; g.lineWidth = w + 4.5; g.stroke(); } g.strokeStyle = col; g.lineWidth = w; g.stroke(); }
  /** 一排箭頭沿著弧排開，全都指同一邊 */
  private heads(dir: string, q: number, s: number, col: string, a = ANGLE[dir], h = 0.92, rim = true) {
    const g = this.g, o = this.o0, d = ANGLE[dir], cx = Math.cos(d), cy = Math.sin(d), n = 5; g.beginPath();
    for (let k = 0; k < n; k++) { const t = a + (k / (n - 1) * 2 - 1) * h, i = ((Math.round(t / TAU * 72) % 72) + 72) % 72, v = q * this.unit[i], x = o.x + Math.cos(t) * v, y = o.y + Math.sin(t) * v, z = s * (k === 2 ? 1.35 : 1); g.moveTo(x - cx * z * 0.5 - cy * z * 0.8, y - cy * z * 0.5 + cx * z * 0.8); g.lineTo(x + cx * z * 0.5, y + cy * z * 0.5); g.lineTo(x - cx * z * 0.5 + cy * z * 0.8, y - cy * z * 0.5 - cx * z * 0.8); }
    if (rim) { g.strokeStyle = '#fff'; g.lineWidth = s * 0.52 + 4.5; g.stroke(); } g.strokeStyle = col; g.lineWidth = s * 0.52; g.stroke();
  }
  private pop(lane: number, n: Note, good: boolean, part: Part) {
    const [a, h] = this.arc(lane, n), c = this.tint(n.kind), hot = Math.min(1, this.streak / 60), z = { t: this.perf, a, h, c, x: 0, y: 0 }; this.flash[left(lane) ? 0 : 1] = 1;
    this.fx.push({ ...z, k: 'hit', big: (good ? 1 : 0.4) + hot * 0.5, part }); if (part !== 'bend') this.fx.push({ ...z, k: 'in', big: good ? 1 : 0.6, part });
    if (n.dir && part !== 'hold') this.fx.push({ ...z, k: 'slash', big: good ? 1 : 0.5, dir: n.dir });
    if (this.fx.length > 48) this.fx.splice(0, this.fx.length - 48);
  }
  /** 手勢各有自己的顏色，一眼分得開 */
  private tint(k: Note['kind']) { return this.ink[k === 'tap' ? 0 : k === 'swipe' ? 1 : 2]; }
  /** 從主題的箭色裡挑三個色相離最遠的；太白太灰的跟白邊分不開，不用 */
  private ink: string[] = [];
  private inks(list: string[]) {
    const h = list.map(c => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255), m = Math.max(r, g, b), d = m - Math.min(r, g, b); return { c, s: m ? d / m : 0, h: !d ? 0 : (m === r ? ((g - b) / d + 6) % 6 : m === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6 }; }), ok = h.filter(x => x.s > 0.3), pool = ok.length > 2 ? ok : h, out = [pool[0]];
    while (out.length < 3) out.push(pool.filter(x => !out.includes(x)).reduce((a, b) => { const f = (x: typeof a) => Math.min(...out.map(o => { const d = Math.abs(o.h - x.h); return Math.min(d, 1 - d); })); return f(b) > f(a) ? b : a; })); return out.map(x => x.c);
  }

  private draw(perf: number) {
    this.size(); this.drawn = true; const g = this.g, { W, H } = this, t = this.now, c = this.c, L = this.look, calm = this.o.calm, hot = Math.min(1, this.streak / 50);
    const o = this.o0 = this.io.core(), past = t / c.six >= (c.shield[0] + c.shield[1]) / 2, intro = Math.min(1, (perf - this.birth) / 450); this.R = Math.max(66, o.r * 1.5); this.D = Math.max(230, Math.min(400, Math.max(W, H) * 0.36));
    this.shape(past ? L.next : L.form, perf); this.cutV += ((this.shut && !this.skipped ? 1 : 0) - this.cutV) * (calm ? 1 : 0.14); if (this.cutV < 0.004) this.cutV = 0; const see = intro * (1 - this.cutV);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round'; g.globalAlpha = 1; this.pulse *= 0.9; for (const k of [0, 1]) this.flash[k] *= 0.86;
    if (this.cutV) { const h = H * 0.12 * this.cutV; g.fillStyle = '#000'; if (!calm) { g.fillRect(0, 0, W, h); g.fillRect(0, H - h, W, h); } }
    if (see > 0.01) {
      // 拍子也往核心收：每拍一圈細線，小節頭亮一點，看得出音符踩在哪
      if (this.synced) for (let b = Math.ceil((t - 0.02) / (4 * c.six)); ; b++) { const u = this.u(b * 4 * c.six); if (u < 0) break; if (u > 1) continue; const bar = !(b % (c.steps / 4)); g.globalAlpha = (bar ? 0.34 : 0.15) * Math.min(1, u * 4) * see; g.strokeStyle = L.ink; g.lineWidth = bar ? 2 : 1.2; g.beginPath(); this.path(0, Math.PI, this.rad(u)); g.stroke(); }
      this.goal(perf, see, hot);
      // 音符：遠的先畫，近的壓在上面
      for (let i = this.live.length - 1; i >= 0; i--) {
        const l = this.live[i], u = this.u(l.t); if (u < 0 || (l.got && !(l.path && !l.dead && l.k < l.path.length)) || (l.got < 0 && !l.path) || this.u(l.end) > 1.4) continue;
        const v = l.n.last ? Math.min(1, u) : u, q = this.rad(v), k = 0.75 + 0.5 * Math.min(1, (q - this.R) / this.D), col = this.tint(l.n.kind); g.globalAlpha = Math.min(1, u * 5) * (v > 1 ? Math.max(0, 1 - (v - 1) * 3) : 1) * see;
        if (l.path) { this.road(l, col); continue; }
        const w = (l.n.extra ? 7 : l.n.heavy ? 14 : 11) * k, beat = l.n.last && u >= 1 && !calm ? 1.06 + 0.06 * Math.sin(perf / 90) : 1;
        if (l.n.kind === 'swipe') { if (l.n.last) this.band(0, Math.PI, q * beat, 6, L.accent); else if (l.n.twin !== undefined) this.band(0, Math.PI, q, 2.5, L.accent, null); this.heads(l.n.dir!, q * beat, (l.n.last ? 22 : 17) * k, col); continue; }
        if (l.n.twin !== undefined) { this.band(0, Math.PI, q, 3, L.accent, null); for (const m of [l.n.lane, l.n.twin]) if (l.need > 1 || left(m) !== (l.side === 0)) this.band(AT[m], SPAN, q, w * 1.15, L.accent); continue; }
        this.band(AT[l.n.lane], SPAN, q, w, col);
      }
      this.sparks(perf, see); if (this.teach >= 0 && this.live[0]) this.hand(this.live[0], perf);
    }
    // 上面是血條與連擊數，音符到那裡淡掉
    if (see > 0.01) { const y = W > H ? 84 : 132, q = g.createLinearGradient(0, y - 40, 0, y + 26); q.addColorStop(0, '#000000e0'); q.addColorStop(1, '#0000'); g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 1; g.fillStyle = q; g.fillRect(0, 0, W, y + 26); g.globalCompositeOperation = 'source-over'; }
    g.globalAlpha = 1;
  }
  /** 判定圈：也是血量圈，漏一個紅一格，滿了就挨打。開打前四拍依序點亮 */
  private goal(perf: number, see: number, hot: number) {
    const g = this.g, L = this.look, c = this.c, n = c.level.ring, R = this.R * (1 + this.pulse * 0.025), red = this.o.zen || this.teach >= 0 ? 0 : Math.floor(this.ring + 0.001), lead = this.teach < 0 ? this.now - this.from * c.six : 0;
    g.globalAlpha = (0.2 + this.pulse * 0.22 + hot * 0.12) * see; g.strokeStyle = L.accent; g.lineWidth = 17; g.beginPath(); this.path(0, Math.PI, R); g.stroke();
    for (let k = 0; k < n; k++) { const bad = k < red, a = -Math.PI / 2 + (k + 0.5) * TAU / n, dim = lead < 0 && lead < (k * 4 / n - 4) * 4 * c.six; g.globalAlpha = (dim ? 0.3 : bad && red === n - 1 && !this.o.calm ? 0.7 + 0.3 * Math.sin(perf / 70) : 1) * see; this.band(a, Math.PI / n - 0.07, R, bad ? 6 : 3.4, bad ? L.bad : '#fff', bad ? '#fff' : null); }
    for (const k of [0, 1]) if (this.flash[k] > 0.05) { g.globalAlpha = this.flash[k] * 0.8 * see; g.strokeStyle = L.accent; g.lineWidth = 6 + this.flash[k] * 6; g.beginPath(); this.path(k ? 0 : Math.PI, 1.35, R); g.stroke(); }
  }
  /** 按住：一條厚光帶從外面流進判定圈；換邊的地方有一排箭頭 */
  private road(l: Live, col: string) {
    const g = this.g, held = l.id >= 0 && l.got > 0, lost = l.got > 0 && !held && !this.auto, al = g.globalAlpha, P = l.path!, h = SPAN, lit = lost ? 0.12 : held ? 0.42 : 0.2;
    for (let k = P.length - 1; k > 0; k--) {
      const a = P[k - 1], b = P[k], u1 = this.u(b.t), u0 = Math.min(1, this.u(a.t)); if (u1 >= 1 || u0 < 0) continue; const near = this.rad(u0), far = this.rad(Math.max(0, u1)), c = AT[a.lane];
      g.beginPath(); this.path(c, h, near); this.path(c, h, far, true, false); g.closePath(); g.globalAlpha = al * lit; g.fillStyle = col; g.fill();
      // 兩條邊線加上往核心流的橫紋，看得出在動，也不會是一大塊色塊
      const o = this.o0; g.globalAlpha = al * (lost ? 0.35 : 1); g.strokeStyle = col; g.lineWidth = 5; g.beginPath(); for (const e of [c - h, c + h]) { const i = ((Math.round(e / TAU * 72) % 72) + 72) % 72, v = this.unit[i]; g.moveTo(o.x + Math.cos(e) * near * v, o.y + Math.sin(e) * near * v); g.lineTo(o.x + Math.cos(e) * far * v, o.y + Math.sin(e) * far * v); } g.stroke();
      g.lineWidth = held ? 4 : 2.5; g.globalAlpha = al * (lost ? 0.15 : held ? 0.9 : 0.5); for (let s = Math.ceil(Math.max(a.t, this.now) / (2 * this.c.six)); s * 2 * this.c.six < b.t; s++) { const u = this.u(s * 2 * this.c.six); if (u < 0) break; g.beginPath(); this.path(c, h, this.rad(u)); g.stroke(); }
      if (b.dir && u1 > 0.04) { g.globalAlpha = al; this.heads(b.dir > 0 ? 'R' : 'L', far, 15, col, AT[b.lane], SPAN * 0.8); }
    }
    if (!l.got) { g.globalAlpha = al; this.band(AT[l.n.lane], h, this.rad(this.u(l.t)), 12, col); }
    else if (held) { const at = P.filter(p => p.t <= this.now).pop() ?? P[0]; g.globalAlpha = al * (0.75 + 0.25 * Math.sin(this.perf / 45)); this.band(AT[at.lane], h, this.R, 12, '#fff', col); }
  }
  private sparks(perf: number, see: number) {
    const g = this.g, o = this.o0, L = this.look, calm = this.o.calm;
    this.fx = this.fx.filter(f => {
      const a = (perf - f.t) / 1000;
      if (f.k === 'in') { const u = a / 0.11; if (u >= 1) { this.io.land(f.big * (f.part === 'twin' ? 1.5 : f.part === 'swipe' ? 1.2 : 1)); return false; } g.globalAlpha = 0.95 * see; this.band(f.a, f.h * (1 - u * 0.5), this.R * (1 - 0.7 * u), 10 * (1 - u * 0.4) * f.big, f.c); return true; } // 打回去：弧收進核心
      if (f.k === 'touch') { const u = a / 0.28; if (u >= 1) return false; g.globalAlpha = 0.45 * (1 - u) * see; g.strokeStyle = f.c; g.lineWidth = 2.5 * (1 - u) + 0.5; g.beginPath(); g.arc(f.x, f.y, 24 + 26 * (1 - (1 - u) ** 2), 0, TAU); g.stroke(); return true; }
      if (calm) return a < 0.02;
      if (f.k === 'hit') {
        const u = a / (f.part === 'bend' ? 0.22 : 0.36); if (u >= 1) return false; const e = 1 - (1 - u) ** 3, R = this.R * (1 + e * (0.32 + 0.26 * f.big));
        if (f.big >= 1 && u < 0.3) { g.globalAlpha = 0.9 * (1 - u / 0.3) * see; this.band(f.a, f.h, this.R, 20 * (1 - u), '#fff', null); }
        g.globalAlpha = 0.9 * (1 - u) * see; this.band(f.a, f.h * (1 + e * 0.12), R, 7 * (1 - u) + 1, f.c, null);
        const n = f.part === 'bend' ? 4 : f.big >= 1 ? 9 : 5; g.strokeStyle = f.big >= 1 ? L.accent : f.c; g.lineWidth = 3.2 * (1 - u) + 0.4; g.beginPath();
        for (let k = 0; k < n; k++) { const t = f.a + ((k + 0.5) / n * 2 - 1) * f.h, q = R + 8 + 26 * e * f.big, z = q + 15 * (1 - u) * (1 + (k % 2) * 0.6); g.moveTo(o.x + Math.cos(t) * q, o.y + Math.sin(t) * q); g.lineTo(o.x + Math.cos(t) * z, o.y + Math.sin(t) * z); } g.stroke(); return true;
      }
      if (f.k === 'slash') { const u = a / 0.3; if (u >= 1) return false; const e = 1 - (1 - u) ** 3; g.globalAlpha = (1 - u) * see; this.heads(f.dir!, this.R * (1 + 1.1 * e), 18, f.c, ANGLE[f.dir!], 0.92 * (1 - e * 0.45)); return true; } // 滑：整排箭頭往那邊飛出去
      const u = a / 0.34; if (u >= 1) return false; g.globalAlpha = 0.8 * (1 - u) * see; for (const d of [-1, 1]) this.band(f.a + d * f.h * (0.55 + u * 0.35), f.h * 0.4, this.R * (1 - u * 0.45), 8 * (1 - u * 0.5), f.c, null); return true; // 漏掉：弧斷成兩截掉進去
    });
  }
  /** 示範的手指：擱在拇指的位置，提早靠過來、按下、照著做一遍 */
  private hand(l: Live, perf: number) {
    if (l.got > 0 && !l.path) return; const g = this.g, t = this.now - l.t, side = left(l.n.lane) ? -1 : 1, reach = Math.min(this.W * 0.28, 240); let x = this.W / 2 + side * reach, down = 0; const y = this.H * (this.W > this.H ? 0.74 : 0.8); if (t < -1 || t > l.end - l.t + 0.45) return;
    if (l.n.kind === 'tap') down = t > -0.04 && t < 0.14 ? 1 : 0;
    else if (l.n.kind === 'swipe') { down = t > -0.1 && t < 0.16 ? 1 : 0; const k = Math.max(0, Math.min(1, (t + 0.06) / 0.2)); x += -40 + 90 * k; }
    else { const b = l.path![1], k = Math.max(0, Math.min(1, (this.now - b.t + 0.1) / 0.2)); x += (b.dir * reach * 1.1) * k * k * (3 - 2 * k); down = t > -0.04 && this.now < l.end ? 1 : 0; }
    const r = down ? 23 : 29 + (this.o.calm ? 0 : Math.sin(perf / 130) * 1.5); g.globalAlpha = Math.min(1, (t + 1) * 4) * 0.95; g.fillStyle = down ? '#ffffffcc' : '#ffffff55'; g.strokeStyle = this.look.ink; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.stroke();
    if (down) { g.globalAlpha = 0.5; g.beginPath(); g.arc(x, y, r + 11, 0, TAU); g.stroke(); }
  }
}
