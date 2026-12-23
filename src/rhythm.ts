// 核心戰：Boss 把曲子的旋律一顆顆射下來，用點、滑、跟、雙押打回去。
// 譜面在 core/chart.ts；這裡管時間、判定與畫面。畫在一張透明的 2D 畫布上，核心本身的反應由 scene.ts 做。
// 全程沒有文字：第一次由一根示範的手指帶著做，之後靠形狀、亮度與聲音。

import { endOf, fit, type Chart, type Note } from './core/chart.ts';

export type Part = 'tap' | 'swipe' | 'hold' | 'bend' | 'twin';
export interface Look { ink: string; accent: string; bad: string; soft: string; arrows: string[] }
export interface Io {
  /** 目前聽到第幾格 */ place(): { lead: number; body: number };
  /** 預備拍放完就開打 */ go(): void;
  /** 核心在畫面上的位置 */ core(): { x: number; y: number; r: number };
  hit(part: Part, perfect: boolean, n: Note, pan: number): void;
  /** 打回去的箭碰到核心 */ land(w: number): void;
  miss(): void; lash(): void; clang(): void; shield(on: boolean): void;
  block(k: number): void; finish(): void; taught(): void; beat(k: number): void;
}
export interface Opt { /** 從第幾段開始 */ from: number; teach: boolean; zen: boolean; calm: boolean }

interface Live { n: Note; t: number; end: number; /** 判定範圍，兩個音靠得很近時各分一半 */ w: number; /** 0 還沒、1 不錯、2 完美、-1 漏 */ got: number; /** 雙押還差幾下 */ need: number; path?: { t: number; lane: number; dir: number }[]; k: number; /** 按著它的手指 */ id: number; ax: number; far: number; dead: number }
interface Finger { x: number; y: number; t: number; /** 沒校正過的時刻 */ raw: number; hist: { x: number; y: number; t: number }[]; /** 剛滑過，停下來或轉向才能再滑 */ used: number | null }
interface Fx { k: 'burst' | 'shot' | 'beam' | 'drop' | 'slash'; t: number; x: number; y: number; lane: number; c: string; big: number; dir?: string; part?: Part }

const ANGLE: Record<string, number> = { R: 0, D: Math.PI / 2, L: Math.PI, U: -Math.PI / 2 };
const turnBy = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const LAG = 'arrow-cube-lag';
const KEYS: Record<string, number> = { KeyD: 0, KeyF: 1, KeyJ: 2, KeyK: 3 };
const ARROWS: Record<string, string> = { ArrowLeft: 'L', ArrowRight: 'R', ArrowUp: 'U', ArrowDown: 'D' };

export class Duel {
  on = false; /** 自動打：測試與拍片用 */ auto = false;
  perfect = 0; hits = 0; total = 0; block = 0; streak = 0;
  private g: CanvasRenderingContext2D; private W = 0; private H = 0; private dpr = 0;
  private c!: Chart; private o!: Opt; private live: Live[] = []; private fx: Fx[] = []; private fingers = new Map<number, Finger>();
  private ring = 0; private grace = -1; private undo = 0; private lag = 0; private taps: number[] = []; private moved = 0;
  private base = 0; private synced = false; private teach = -1; private lesson = -1; private beatAt = -99; private shut = false; private clangAt = -9; private from = 0;
  private flash = [0, 0, 0, 0]; private pulse = 0; private look!: Look; private io: Io; private el: HTMLCanvasElement; private drawn = false; private birth = 0;
  constructor(el: HTMLCanvasElement, io: Io) { this.el = el; this.io = io; this.g = el.getContext('2d')!; try { this.lag = Math.max(-0.06, Math.min(0.36, +(localStorage.getItem(LAG) ?? 0) || 0)); } catch { /* 沒有儲存空間就每次重新對時 */ } }

  start(c: Chart, look: Look, o: Opt) {
    this.c = c; this.look = look; this.o = o; this.on = true; this.block = o.from; this.ring = 0; this.grace = -1; this.synced = false; this.fx = []; this.fingers.clear(); this.beatAt = -99; this.taps = []; this.undo = 0; this.shut = false; this.birth = performance.now();
    if (!o.from) { this.perfect = this.hits = this.total = this.streak = 0; }
    this.from = c.blocks[o.from].from * c.steps; this.teach = o.teach ? 0 : -1; this.lesson = -1; this.live = [];
    if (this.teach < 0) { this.build(); this.io.go(); }
  }
  stop() { if (!this.on) return; this.on = false; if (this.shut) { this.shut = false; this.io.shield(false); } this.fingers.clear(); this.clear(); try { localStorage.setItem(LAG, this.lag.toFixed(3)); } catch { /* 同上 */ } }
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
    const six = this.c.six; return { n, t: (n.s - at) * six, end: (endOf(n) - at) * six, w, got: 0, need: n.twin === undefined ? 1 : 2, k: 1, id: -1, ax: 0, far: 0, dead: 0, ...(n.path && { path: n.path.map(p => ({ t: (p.s - at) * six, lane: p.lane, dir: p.dir === 'R' ? 1 : p.dir === 'L' ? -1 : 0 })) }) };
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
    if (!this.on) return false; const t = this.at(stamp); this.fingers.set(id, { x, y, t, raw: t + this.lag, hist: [{ x, y, t }], used: null }); this.flash[this.laneAt(x)] = 1; if (!this.shut) { this.taps.push(t + this.lag); this.learn(); }
    if (this.shut) { if (t - this.clangAt > 0.5) { this.clangAt = t; this.io.clang(); this.hurt(); } return false; }
    let best: Live | null = null, d = 9;
    for (const l of this.live) { if (l.t - t > 0.5) break; if (l.got || l.need < 1) continue; const e = Math.abs(l.t - t); if (l.n.last ? t > l.t - this.c.level.ok : e <= l.w) if (e < d) { best = l; d = e; } }
    if (best && best.n.kind !== 'swipe') { this.judge(best, best.n.last ? 0 : t - best.t, x); if (best.path) { best.id = id; best.ax = x; best.far = 0; } return true; }
    // 跟丟了，再按回去就接上
    const h = this.live.find(l => l.path && l.id < 0 && t > l.t - 0.02 && t < l.end); if (h) { h.id = id; h.ax = x; h.far = 0; return true; }
    if (best) return false; // 滑的音等手指動
    // 太早按：提早太多會漏掉那顆，所以亂點過不了
    if (this.o.zen || this.teach >= 0 || this.c.level === undefined || this.c.level.fill === 0) return false;
    const early = this.live.find(l => !l.got && l.n.kind === 'tap' && !l.n.extra && l.t - t > l.w && l.t - t < this.c.level.ok * 1.6 && l.t - t < l.w * 2); if (early) this.lose(early); return false;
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
    if (turnBy(ang, ANGLE[s.n.dir!]) > (this.c.level.pairs ? 0.96 : 1.2)) { if (!s.n.last && this.teach < 0 && this.c.level.fill > 0) this.lose(s); return false; }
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
    this.total++; this.streak = 0; const p = this.spot(lane, 1); this.fx.push({ k: 'drop', t: this.perf, x: p.x, y: p.y, lane, c: this.look.soft, big: 0, dir: n.dir }); this.io.miss();
    if (this.teach < 0) this.hurt();
  }
  /** 漏一個，核心外的圈長一格；滿了 Boss 就還手。開頭四小節不罰，順便對時 */
  private hurt() {
    if (this.o.zen || this.now < this.grace || this.now < 4 * this.c.steps * this.c.six) return; this.undo++;
    if (++this.ring < this.c.level.ring) return; this.ring = 0; this.undo = 0; this.grace = this.now + this.c.steps * this.c.six; this.io.lash();
  }
  /** 按住的箭：依序看每個彎與尾巴。彎只看手指有沒有往那邊帶，或本來就在那一軌 */
  private nodes(l: Live, t: number) {
    const w = this.c.level.ok, f = this.fingers.get(l.id);
    while (l.path && l.k < l.path.length) {
      const p = l.path[l.k], last = l.k === l.path.length - 1, held = l.id >= 0;
      if (p.dir && !last && t < p.t - w) { if (f) { l.ax = f.x; l.far = 0; } return; }
      if (!p.dir || last) { if (t < p.t - (last ? 0.02 : 0)) return; }
      const ok = held && (last || !p.dir || l.far >= 14 || (!!f && Math.abs(f.x - this.laneX(p.lane)) < this.gap() * 0.55 && t >= p.t - 0.04));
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
    if (done) { this.teach++; this.live = []; if (this.teach > 2) { this.teach = -1; this.io.taught(); this.synced = false; this.build(); this.io.go(); } return; }
    if (l && !done && this.now < l.end + 0.5) return;
    let cyc = Math.floor(this.now / six / L); while (((cyc + 0.5) * L) * six < this.now + 1.1) cyc++; if (cyc === this.lesson) return; this.lesson = cyc;
    const s = (cyc + 0.5) * L, n: Note = this.teach === 0 ? { s, kind: 'tap', lane: 1, pitch: 0 } : this.teach === 1 ? { s, kind: 'swipe', dir: 'R', lane: 1, pitch: 0 } : { s, kind: 'hold', lane: 1, pitch: 0, path: [{ s, lane: 1 }, { s: s + S * 0.5, lane: 2, dir: 'R' }, { s: s + S * 0.875, lane: 2 }] };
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
      const shut = s >= c.shield[0] && s < c.shield[1]; if (shut !== this.shut) { this.shut = shut; this.io.shield(shut); }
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
  private clear() { this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.clearRect(0, 0, this.el.width, this.el.height); this.drawn = false; }
  private size() { const W = innerWidth, H = innerHeight, d = Math.min(devicePixelRatio || 1, 3); if (W === this.W && H === this.H && d === this.dpr) return; this.W = W; this.H = H; this.dpr = d; this.el.width = Math.round(W * d); this.el.height = Math.round(H * d); }
  private gap() { return Math.min(this.W * 0.23, this.W > this.H ? 132 : 104); }
  private laneX(l: number) { return this.W / 2 + (l - 1.5) * this.gap(); }
  private laneAt(x: number) { return Math.max(0, Math.min(3, Math.round((x - this.W / 2) / this.gap() + 1.5))); }
  private floor() { return this.H * (this.W > this.H ? 0.84 : 0.775); }
  private pan(l: number) { return (l - 1.5) / 1.5 * 0.7; }
  /** 軌道上的一點：u 0 在核心、1 在判定線，越近走得越快 */
  private spot(l: number, u: number) { const o = this.o0, v = u < 0 ? 0 : u < 1 ? u ** 1.32 : 1 + (u - 1) * 1.32, x0 = o.x + (l - 1.5) * this.gap() * 0.2, y0 = o.y + o.r * 0.55; return { x: x0 + (this.laneX(l) - x0) * v, y: y0 + (this.floor() - y0) * v, k: 0.34 + 0.66 * Math.min(1.1, v) }; }
  private o0 = { x: 0, y: 0, r: 40 };
  private u(t: number) { return 1 - (t - this.now) / this.c.level.fall; }
  private pop(lane: number, n: Note, good: boolean, part: Part) {
    const p = this.spot(lane, 1), c = this.tint(n.kind), t = this.perf, hot = Math.min(1, this.streak / 60); this.flash[lane] = 1;
    this.fx.push({ k: 'burst', t, x: p.x, y: p.y, lane, c, big: (good ? 1 : 0.35) + hot * 0.5, part }, { k: 'beam', t, x: p.x, y: p.y, lane, c, big: good ? 1 : 0.4 });
    if (part !== 'bend') this.fx.push({ k: 'shot', t, x: p.x, y: p.y, lane, c, big: good ? 1 : 0.6, part });
    if (n.dir && part !== 'hold') this.fx.push({ k: 'slash', t, x: p.x, y: p.y, lane, c, big: good ? 1 : 0.5, dir: n.dir });
    if (this.fx.length > 48) this.fx.splice(0, this.fx.length - 48);
  }
  /** 手勢各有自己的顏色，一眼分得開 */
  private tint(k: Note['kind']) { const a = this.look.arrows; return k === 'tap' ? a[0] : k === 'swipe' ? a[2] : a[3]; }

  private draw(perf: number) {
    this.size(); this.drawn = true; const g = this.g, { W, H } = this, t = this.now, c = this.c, L = this.look, gap = this.gap(), fy = this.floor(), size = Math.max(38, Math.min(62, gap * 0.6)), calm = this.o.calm, hot = Math.min(1, this.streak / 50);
    this.o0 = this.io.core(); const o = this.o0, intro = Math.min(1, (perf - this.birth) / 450);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); g.clearRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round'; g.globalAlpha = 1;
    this.pulse *= 0.9; for (let k = 0; k < 4; k++) this.flash[k] *= 0.87;
    // 跑道：一塊往核心收的暗面，音符跟背景分得開
    { const a = this.spot(-0.52, 0), b = this.spot(3.52, 0), z = this.spot(3.52, 1.16), y = this.spot(-0.52, 1.16), q = g.createLinearGradient(0, a.y, 0, z.y); q.addColorStop(0, '#0000'); q.addColorStop(0.3, '#00000059'); q.addColorStop(0.84, '#00000094'); q.addColorStop(1, '#0000'); g.globalAlpha = intro; g.fillStyle = q; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(z.x, z.y); g.lineTo(y.x, y.y); g.closePath(); g.fill(); g.globalAlpha = (0.3 + hot * 0.4) * intro; g.strokeStyle = hot > 0.5 ? L.accent : L.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(y.x, y.y); g.moveTo(b.x, b.y); g.lineTo(z.x, z.y); g.stroke(); }
    // 小節線往下流，速度感靠它
    if (this.synced) for (let b = Math.ceil((t - 0.05) / (4 * c.six)); ; b++) { const u = this.u(b * 4 * c.six); if (u < 0.02) break; if (u > 1) continue; const a = this.spot(-0.35, u), z = this.spot(3.35, u); g.globalAlpha = (b % (c.steps / 4) ? 0.1 : 0.26) * u * intro; g.strokeStyle = L.ink; g.lineWidth = b % (c.steps / 4) ? 1 : 1.6; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(z.x, z.y); g.stroke(); }
    // 軌道與接收格
    for (let l = 0; l < 4; l++) {
      const a = this.spot(l, 0.03), z = this.spot(l, 1), f = this.flash[l], s = size * (1 + this.pulse * 0.05 + f * 0.1);
      g.globalAlpha = (this.shut ? 0.08 : 0.16 + f * 0.4) * intro; g.strokeStyle = f > 0.2 ? L.accent : L.ink; g.lineWidth = 1.4 + f * 1.6; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(z.x, z.y); g.stroke();
      // 開打前四拍由左到右亮起，不用倒數的數字
      const lead = this.teach < 0 ? t - this.from * c.six : -99, cue = lead < 0 && lead > -16 * c.six && lead >= (l - 4) * 4 * c.six ? 1 : 0;
      g.globalAlpha = (this.shut ? 0.2 : 0.7 + f * 0.3 + this.pulse * 0.12 + cue * 0.4 + hot * 0.15) * intro; g.strokeStyle = cue || f > 0.2 || hot >= 1 ? L.accent : L.ink; g.lineWidth = 3 + f * 1.5 + cue; this.tile(z.x, fy, s); g.stroke();
      if (f > 0.05 || cue) { g.globalAlpha = Math.max(f * 0.22, cue * 0.16) * intro; g.fillStyle = L.accent; g.fill(); }
    }
    // 判定線：一條橫貫的亮帶，跟著拍子呼吸；音符壓到這條線就是出手的時候
    { const a = this.spot(-0.52, 1).x, z = this.spot(3.52, 1).x, f = Math.max(...this.flash), w = z - a, gl = g.createLinearGradient(0, fy - 26, 0, fy + 26), col = this.shut ? L.bad : L.accent; gl.addColorStop(0, col + '00'); gl.addColorStop(0.5, col + '8c'); gl.addColorStop(1, col + '00'); g.globalAlpha = Math.min(1, 0.5 + this.pulse * 0.3 + f * 0.4) * intro; g.fillStyle = gl; g.fillRect(a, fy - 26, w, 52); g.globalAlpha = intro; g.strokeStyle = col; g.lineWidth = 7 + this.pulse * 2 + f * 2; g.beginPath(); g.moveTo(a, fy); g.lineTo(z, fy); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 2.6; g.stroke(); }
    this.guard(o, perf);
    // 音符：遠的先畫
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i], u = this.u(l.t); if (u < 0 || (l.got && !(l.path && !l.dead && l.k < l.path.length)) || (l.got < 0 && !l.path)) continue; if (this.u(l.end) > 1.4) continue;
      const col = this.tint(l.n.kind), v = l.n.last ? Math.min(1, u) : Math.min(1.25, u), p = this.spot(l.n.lane, v), s = size * p.k * (l.n.last && u >= 1 && !calm ? 1.12 + 0.1 * Math.sin(perf / 90) : 1); g.globalAlpha = Math.min(1, u * 6) * (u > 1 && !l.n.last ? Math.max(0, 1 - (u - 1) * 3) : 1) * (l.n.extra ? 0.6 : 1);
      if (l.path) { this.road(l, col, size); continue; }
      if (l.n.twin !== undefined) { const q = this.spot(l.n.twin, v); g.strokeStyle = L.accent; g.lineWidth = 4 * p.k; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); if (l.need > 0) this.note(q.x, q.y, s, col, l.n); if (l.need < 2) continue; }
      this.note(p.x, p.y, s * (l.n.extra ? 0.72 : 1), col, l.n);
    }
    this.sparks(perf, size); if (this.teach >= 0 && this.live[0]) this.hand(this.live[0], size, perf);
    g.globalAlpha = 1;
  }
  private tile(x: number, y: number, s: number) { const g = this.g, h = s / 2; g.beginPath(); g.roundRect(x - h, y - h, s, s, s * 0.27); }
  /** 點是方磚，滑是箭；都有一圈白邊，深淺背景都看得清楚 */
  private note(x: number, y: number, s: number, col: string, n: Note) {
    const g = this.g; g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.5, s * 0.06);
    if (n.kind === 'tap') { this.tile(x, y, s * 0.92); g.fill(); g.stroke(); const a = g.globalAlpha; g.globalAlpha = a * 0.9; g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, s * 0.13, 0, 7); g.fill(); g.globalAlpha = a; return; }
    g.save(); g.translate(x, y); g.rotate(ANGLE[n.dir!]); const h = s * 0.62; g.beginPath(); g.moveTo(-h, -h * 0.34); g.lineTo(h * 0.02, -h * 0.34); g.lineTo(h * 0.02, -h * 0.84); g.lineTo(h, 0); g.lineTo(h * 0.02, h * 0.84); g.lineTo(h * 0.02, h * 0.34); g.lineTo(-h, h * 0.34); g.closePath(); g.lineWidth = s * 0.2; g.strokeStyle = col; g.stroke(); g.fill(); g.lineWidth = Math.max(1.5, s * 0.055); g.strokeStyle = '#fff'; g.stroke(); g.restore();
  }
  /** 要跟著走的長箭：直角轉彎，跟盤面上的箭一樣；按住後從判定線往上收 */
  private road(l: Live, col: string, size: number) {
    const g = this.g, held = l.id >= 0 && l.got > 0, now = Math.max(l.t, l.got > 0 ? this.now : l.t), pts: { x: number; y: number; k: number }[] = []; let lane = l.path![0].lane, turn: { x: number; y: number; k: number; d: number }[] = [];
    if (this.now > l.end + 0.1) return;
    const put = (n: number, t: number) => pts.push(this.spot(n, Math.max(0, Math.min(1.2, this.u(t)))));
    for (const p of l.path!) { if (p.t <= now) { lane = p.lane; continue; } if (!pts.length) put(lane, now); put(lane, p.t); if (p.lane !== lane) { put(p.lane, p.t); const q = this.spot((lane + p.lane) / 2, Math.max(0, this.u(p.t))); if (this.u(p.t) > 0.05) turn.push({ ...q, d: p.dir }); lane = p.lane; } }
    if (!pts.length) put(lane, now); const a = g.globalAlpha, lost = l.got > 0 && !held && !this.auto;
    const line = (w: number, c: string, al: number) => { g.globalAlpha = a * al; g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); };
    line(size * 0.46, '#fff', lost ? 0.35 : 0.95); line(size * 0.36, col, lost ? 0.5 : 1); if (held) line(size * 0.12, '#fff', 0.55 + 0.35 * Math.sin(this.perf / 45));
    g.globalAlpha = a; g.strokeStyle = '#fff';
    for (const q of turn) { const r = size * 0.2 * q.k; g.lineWidth = 3.4 * q.k; g.beginPath(); g.moveTo(q.x - r * 0.5 * q.d, q.y - r); g.lineTo(q.x + r * 0.6 * q.d, q.y); g.lineTo(q.x - r * 0.5 * q.d, q.y + r); g.stroke(); }
    const h = pts[0], r = size * 0.44 * h.k * (held ? 1.12 : 1); g.fillStyle = col; g.lineWidth = 3; g.beginPath(); g.arc(h.x, h.y, r, 0, 7); g.fill(); g.stroke(); g.globalAlpha = a * (held ? 0.9 : 0.5); g.beginPath(); g.arc(h.x, h.y, r * 0.42, 0, 7); g.fillStyle = '#fff'; g.fill();
  }
  /** 核心外的圈：漏一個亮一格，滿了就挨打。張盾時整圈亮紅，判定線上出現暫停記號 */
  private guard(o: { x: number; y: number; r: number }, perf: number) {
    const g = this.g, n = this.c.level.ring, r = o.r * 1.42, L = this.look;
    if (!this.o.zen && this.teach < 0) for (let k = 0; k < n; k++) { const on = this.shut || k < Math.floor(this.ring + 0.001), a = -Math.PI / 2 + k * 2 * Math.PI / n + 0.09, last = this.ring >= n - 1.001; g.globalAlpha = on ? (last && !this.o.calm ? 0.7 + 0.3 * Math.sin(perf / 70) : 0.95) : 0.2; g.strokeStyle = on ? L.bad : L.ink; g.lineWidth = on ? 4 : 1.6; g.beginPath(); g.arc(o.x, o.y, r, a, a + 2 * Math.PI / n - 0.18); g.stroke(); }
    if (!this.shut) return; const x = this.W / 2, y = this.floor() - this.gap() * 0.95, s = 17; g.globalAlpha = 0.95; g.strokeStyle = L.bad; g.lineWidth = 3; g.beginPath(); g.arc(x, y, s * 1.75, 0, 7); g.stroke(); g.fillStyle = L.bad; for (const d of [-1, 1]) { g.beginPath(); g.roundRect(x + d * s * 0.42 - 4.5, y - s * 0.7, 9, s * 1.4, 3); g.fill(); }
  }
  private sparks(perf: number, size: number) {
    const g = this.g, o = this.o0, L = this.look;
    this.fx = this.fx.filter(f => {
      const a = (perf - f.t) / 1000;
      if (f.k === 'shot') { // 打回去的箭：一路射進核心
        const u = a / 0.12; if (u >= 1) { this.io.land(f.big * (f.part === 'twin' ? 1.5 : f.part === 'swipe' ? 1.2 : 1)); return false; }
        const p = this.spot(f.lane, 1 - u), q = this.spot(f.lane, Math.min(1, 1.28 - u)); g.globalAlpha = 0.95; g.strokeStyle = f.c; g.lineWidth = size * 0.26 * p.k; g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(p.x, p.y); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = size * 0.09 * p.k; g.stroke(); return true;
      }
      if (f.k === 'beam') { const u = a / 0.2; if (u >= 1) return false; const p = this.spot(f.lane, 1), q = this.spot(f.lane, 0.05), w = size * 0.42 * (1 - u) * f.big; g.globalAlpha = 0.3 * (1 - u); g.fillStyle = f.c; g.beginPath(); g.moveTo(p.x - w, p.y); g.lineTo(p.x + w, p.y); g.lineTo(q.x + w * 0.2, q.y); g.lineTo(q.x - w * 0.2, q.y); g.closePath(); g.fill(); return true; }
      if (this.o.calm) return a < 0.02;
      if (f.k === 'burst') {
        const life = f.part === 'bend' ? 0.24 : 0.4, u = a / life; if (u >= 1) return false; const e = 1 - (1 - u) ** 3;
        if (f.big >= 1 && u < 0.3) { g.globalAlpha = 0.75 * (1 - u / 0.3); g.fillStyle = '#fff'; this.tile(f.x, f.y, size * 1.08); g.fill(); }
        g.globalAlpha = 0.85 * (1 - u); g.strokeStyle = f.c; g.lineWidth = 3 * (1 - u) + 0.5; this.tile(f.x, f.y, size * (1 + e * (0.55 + 0.35 * f.big))); g.stroke();
        const n = f.part === 'bend' ? 5 : f.big >= 1 ? 10 : 5, R = size * (0.7 + e * (0.9 + 0.6 * f.big)); g.lineWidth = 3.2 * (1 - u) + 0.4; g.strokeStyle = f.big >= 1 ? L.accent : f.c;
        for (let k = 0; k < n; k++) { const an = k / n * 6.2832 + f.lane + 0.3, l = size * 0.3 * (1 - u); g.beginPath(); g.moveTo(f.x + Math.cos(an) * R, f.y + Math.sin(an) * R); g.lineTo(f.x + Math.cos(an) * (R + l), f.y + Math.sin(an) * (R + l)); g.stroke(); } return true;
      }
      if (f.k === 'slash') { const u = a / 0.26; if (u >= 1) return false; const e = 1 - (1 - u) ** 3, an = ANGLE[f.dir!], d = size * 2.4 * e; g.globalAlpha = 0.9 * (1 - u); g.strokeStyle = '#fff'; g.lineWidth = size * 0.16 * (1 - u); g.beginPath(); g.moveTo(f.x + Math.cos(an) * d * 0.45, f.y + Math.sin(an) * d * 0.45); g.lineTo(f.x + Math.cos(an) * d, f.y + Math.sin(an) * d); g.stroke(); return true; }
      const u = a / 0.38; if (u >= 1) return false; g.globalAlpha = 0.7 * (1 - u); g.fillStyle = f.c; // 漏掉：磚裂成兩半掉下去
      for (const d of [-1, 1]) { g.save(); g.translate(f.x + d * size * (0.2 + u * 0.35), f.y + size * (0.3 + u * u * 2.2)); g.rotate(d * u * 0.9); g.beginPath(); g.roundRect(-size * 0.2, -size * 0.42, size * 0.4, size * 0.84, 6); g.fill(); g.restore(); } return true;
    }); void o;
  }
  /** 示範的手指：提早靠過來、按下、照著做一遍 */
  private hand(l: Live, size: number, perf: number) {
    if (l.got > 0 && !l.path) return; const g = this.g, t = this.now - l.t, q = this.spot(l.n.lane, 1); let x = q.x, y = q.y, down = 0; if (t < -0.9 || t > l.end - l.t + 0.45) return;
    if (l.n.kind === 'tap') down = t > -0.04 && t < 0.14 ? 1 : 0;
    else if (l.n.kind === 'swipe') { down = t > -0.1 && t < 0.16 ? 1 : 0; const k = Math.max(0, Math.min(1, (t + 0.06) / 0.2)); x += Math.cos(ANGLE[l.n.dir!]) * size * 1.7 * k; y += Math.sin(ANGLE[l.n.dir!]) * size * 1.7 * k; }
    else { const b = l.path![1], k = Math.max(0, Math.min(1, (this.now - b.t + 0.1) / 0.2)); x = this.laneX(l.n.lane + (b.lane - l.n.lane) * k * k * (3 - 2 * k)); down = t > -0.04 && this.now < l.end ? 1 : 0; }
    const r = down ? 21 : 27 + (this.o.calm ? 0 : Math.sin(perf / 130) * 1.5); g.globalAlpha = Math.min(1, (t + 0.9) * 4) * 0.95; g.fillStyle = down ? '#ffffffcc' : '#ffffff55'; g.strokeStyle = this.look.ink; g.lineWidth = 3; g.beginPath(); g.arc(x, y + 6, r, 0, 7); g.fill(); g.stroke();
    if (down) { g.globalAlpha = 0.5; g.beginPath(); g.arc(x, y + 6, r + 10, 0, 7); g.stroke(); }
  }
}
