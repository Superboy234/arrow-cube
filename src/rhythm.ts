// 核心戰：音符從核心往外射，飛進位子的那一刻打回去。
// 點：方磚飛向四個角，左邊兩個歸左拇指、右邊的歸右拇指。滑：一支箭往它指的那一邊飛，飛到哪邊就往哪邊滑。
// 按住：長光帶一路流進角落，橫過去的那一段到了，手指就跟著橫過去。位子都圍著核心，拇指擱在螢幕下方兩角不會擋到。
// 下一個要打的，位子外面有一個框縮進來，貼上就是出手的時候。
// 譜面在 core/chart.ts；這裡管時間、判定與畫面，不碰遊戲的其他部分：要接到別處用，看 HANDOFF 的「核心戰的引擎」。
// 全程沒有文字：第一次由一根示範的手指帶著做，之後靠形狀、亮度與聲音。

import { endOf, fit, type Chart, type Note } from './core/chart.ts';
import { Follow } from './core/clock.ts';

export type Part = 'tap' | 'swipe' | 'hold' | 'bend' | 'twin';
export interface Look { ink: string; accent: string; bad: string; soft: string; arrows: string[]; /** 拍子圈與核心外圈的形狀：0 圓、1 六角、2 方、3 菱、4 刺；過場之後換成 next */ form: number; next: number }
export interface Io {
  /** 目前聽到第幾格 */ place(): { lead: number; body: number };
  /** 預備拍放完就開打 */ go(): void;
  /** 核心在畫面上的位置 */ core(): { x: number; y: number; r: number };
  /** 打中；x、y 是位子在核心的哪一邊（−1..1） */ hit(part: Part, perfect: boolean, n: Note, pan: number, x: number, y: number): void;
  /** 打回去的箭碰到核心 */ land(w: number): void;
  miss(): void; lash(): void; /** 過場開始（secs 秒）與結束；skip 是玩家點掉 */ scene(on: boolean, secs: number, skip: boolean): void;
  block(k: number): void; finish(): void; taught(): void; beat(k: number): void;
}
export interface Opt { /** 從第幾段開始 */ from: number; teach: boolean; zen: boolean; calm: boolean; /** 用滑鼠：示範的是游標，滑的時候不用按著 */ mouse?: boolean; /** 八個位子上印的鍵名：四角、再來左下上右；空的就不印 */ keys?: string[] }

interface Live { n: Note; t: number; end: number; /** 判定範圍，兩個音靠得很近時各分一半 */ w: number; /** 0 還沒、1 不錯、2 完美、-1 漏 */ got: number; /** 雙押還差幾下；先按的是哪一邊 */ need: number; side: number; path?: { t: number; lane: number; dir: number }[]; k: number; /** 按著它的手指 */ id: number; ax: number; far: number; dead: number }
interface Finger { x: number; y: number; t: number; /** 沒校正過的時刻 */ raw: number; hist: { x: number; y: number; t: number }[]; /** 剛滑過，停下來或轉向才能再滑 */ used: number | null; /** 按下時沒打中東西：這一下就是要滑 */ free: boolean }
/** 位子：從核心看出去的方向（橢圓半徑的倍數）；箭才有 dir */
interface Seat { x: number; y: number; dir?: string }
interface Fx { k: 'hit' | 'in' | 'away' | 'drop' | 'touch'; t: number; at: Seat; c: string; big: number; part?: Part; x: number; y: number }
/** 滑鼠：沒按著也看得到它，快速劃過去也算滑 */
interface Mouse { x: number; y: number; seen: number; on: boolean; hist: { x: number; y: number; t: number }[]; used: number | null }

export const ANGLE: Record<string, number> = { R: 0, D: Math.PI / 2, L: Math.PI, U: -Math.PI / 2 };
/** 點與按住的四個角：左下、左上、右上、右下；滑的四邊 */
const CORNER: Seat[] = [{ x: -0.74, y: 0.72 }, { x: -0.74, y: -0.72 }, { x: 0.74, y: -0.72 }, { x: 0.74, y: 0.72 }], EDGE: Record<string, Seat> = { R: { x: 1, y: 0, dir: 'R' }, L: { x: -1, y: 0, dir: 'L' }, U: { x: 0, y: -1, dir: 'U' }, D: { x: 0, y: 1, dir: 'D' } }, SEATS = [...CORNER, ...Object.values(EDGE)];
const TAU = Math.PI * 2;
const NONE = { x: 0, y: 0, w: 0, h: 0 };
/** 滑多遠才算：手指、按著滑鼠、沒按就劃過去。手機上輕輕一甩常常不到 20 像素，所以按下時沒打中東西的手指 flick 就算；打中點的手指會跟著滾一小段，要滑滿 touch 才不會誤觸 */
export const FLICK = { touch: 22, flick: 12, drag: 16, sweep: 36 };
/** 手指滑完還會往前帶一段。這麼久才動不到 7 像素，才算停下來；只看距離的話，更新率高的手機每次只回報幾像素，會被當成又滑了一次 */
export const SETTLE = 0.045;
/** 滑鼠停這麼久再動就是新的一劃；只看位移的話，停一下再用力甩，第一步就超過門檻，會一直當成上一劃 */
const REST = 0.06;
const left = (lane: number) => lane < 2;
export const turnBy = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const LAG = 'arrow-cube-lag';
/** 過了判定窗再等這麼久才算漏：畫面一卡，按下的事件會晚幾格才送到，準時按的人不能被判漏 */
const LATE = 0.1;

export class Duel {
  on = false; /** 自動打：測試與拍片用 */ auto = false;
  perfect = 0; hits = 0; total = 0; block = 0; streak = 0;
  private g: CanvasRenderingContext2D; private W = 0; private H = 0; private dpr = 0;
  private c!: Chart; private o!: Opt; private live: Live[] = []; private fx: Fx[] = []; private fingers = new Map<number, Finger>();
  private ring = 0; private grace = -1; private undo = 0; private lag = 0; private taps: number[] = []; private moved = 0;
  private base = 0; private synced = false; private teach = -1; private lesson = -1; private beatAt = -99; private shut = false; private skipped = false; private cutV = 0; private from = 0;
  private pulse = 0; private look!: Look; private io: Io; private el: HTMLCanvasElement; private drawn = false; private drew = 0; private birth = 0;
  constructor(el: HTMLCanvasElement, io: Io) { this.el = el; this.io = io; this.g = el.getContext('2d')!; new ResizeObserver(() => { this.resized = true; }).observe(el); addEventListener('resize', () => { this.resized = true; }); try { this.lag = Math.max(-0.06, Math.min(0.36, +(localStorage.getItem(LAG) ?? 0) || 0)); } catch { /* 沒有儲存空間就每次重新對時 */ } }

  start(c: Chart, look: Look, o: Opt) {
    this.resized = true; this.c = c; this.look = look; this.ink = this.inks(look.arrows); this.o = o; this.on = true; this.block = o.from; this.ring = 0; this.grace = -1; this.synced = false; this.fx = []; this.fingers.clear(); this.beatAt = -99; this.taps = []; this.undo = 0; this.shut = this.skipped = false; this.cutV = 0; this.cx = -1; this.mouse = null; this.wide = false; this.birth = performance.now();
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

  /** 判定窗最寬到跟隔壁的中間點，但只算會搞混的隔壁：同一隻手的點，或另一個滑。另一隻手的音本來就分得出來 */
  private build() {
    const { notes, six, level } = this.c, wide = this.o.calm ? 1.5 : 1, heads = notes.filter(n => !n.extra), hand = (n: Note) => (n.kind === 'swipe' ? 3 : n.twin !== undefined ? 2 : left(n.lane) ? 0 : 1), mix = (a: number, b: number) => a === b || (a < 3 && b < 3 && (a === 2 || b === 2));
    this.live = notes.filter(n => n.s >= this.from).map(n => {
      const h = hand(n), gap = heads.reduce((d, x) => (x !== n && x.s !== n.s && mix(h, hand(x)) ? Math.min(d, Math.abs(x.s - n.s)) : d), 999) * six / 2;
      return this.make(n, 0, n.last ? 9 : Math.max(0.05, Math.min(level.ok * wide, n.extra ? level.ok : gap)));
    });
  }
  private make(n: Note, at: number, w: number): Live {
    const six = this.c.six; return { n, t: (n.s - at) * six, end: (endOf(n) - at) * six, w, got: 0, need: n.twin === undefined ? 1 : 2, side: -1, k: 1, id: -1, ax: 0, far: 0, dead: 0, ...(n.path && { path: n.path.map(p => ({ t: (p.s - at) * six, lane: p.lane, dir: p.dir === 'R' ? 1 : p.dir === 'L' ? -1 : 0 })) }) };
  }

  // ── 時間 ──
  /** 小節表只從這一段開始播，所以 body 要加上這一段的起點。怎麼對準見 core/clock.ts */
  private clock = new Follow(); private now = 0; private perf = 0;
  private sync(perf: number) {
    const p = this.io.place(), raw = (this.teach >= 0 ? p.lead : p.body) * this.c.six;
    if (!Number.isFinite(raw)) { this.now = -9; this.synced = false; return; }
    if (!this.synced) this.clock.reset(); this.now = this.clock.step(raw + (this.teach >= 0 ? 0 : this.from * this.c.six), performance.now() / 1000, perf / 1000); this.base = this.clock.base; this.synced = true; this.perf = perf;
  }
  /** 按下的時刻換成譜面秒數。對時只動判定、不動畫面：畫面要是跟著挪，看著畫面打的人會跟著它越追越慢 */
  private at(stamp: number) { return (Math.abs(stamp - this.perf) < 1500 ? stamp / 1000 + this.base : this.now) - this.lag; }

  // ── 手指 ──
  /** solo：滑鼠這種只有一個點的，不分左右手，雙押按一下就算 */
  down(id: number, x: number, y: number, stamp: number, solo = false) {
    if (!this.on) return false; const t = this.at(stamp); this.expire(t); if (!this.on) return false; /* 收漏的那一下可能剛好被震開 */ this.hand0 = { x, y }; if (solo) this.track(x, y, t, true); this.fingers.set(id, { x, y, t, raw: t + this.lag, hist: [{ x, y, t }], used: null, free: true }); if (!solo) this.flash[x < this.W / 2 ? 0 : 1] = 1; if (!this.shut) { this.taps.push(t + this.lag); this.learn(); }
    this.fx.push({ k: 'touch', t: this.perf, at: CORNER[0], c: this.look.ink, big: 0.6, x, y });
    if (this.shut) { if (!this.skipped) { this.skipped = true; this.io.scene(false, 0, true); } return false; } // 過場點一下就跳掉
    // 普通以上要用對的那隻手；正中間一條兩邊都算
    const near = solo || Math.abs(x - this.W / 2) < this.W * 0.07, strict = !near && this.c.level.pairs > 0 && !this.o.zen && !this.o.calm && this.teach < 0, me = x < this.W / 2 ? 0 : 1, wrong = (l: Live) => l.n.kind !== 'swipe' && (l.need === 1 && l.side >= 0 ? !near && l.side === me : strict && l.n.twin === undefined && left(l.n.lane) !== (me === 0));
    let best: Live | null = null, d = 9;
    for (const l of this.live) { if (l.t - t > 0.5) break; if (l.got || l.need < 1 || wrong(l)) continue; const e = Math.abs(l.t - t); if (l.n.last ? t > l.t - this.c.level.ok : e <= l.w) if (e < d) { best = l; d = e; } }
    const f = this.fingers.get(id)!; if (best && best.n.kind !== 'swipe') { f.free = false; if (best.n.twin !== undefined) best.side = me; const e = best.n.last ? 0 : t - best.t; this.judge(best, e); if (solo && best.need > 0) this.judge(best, e); if (best.path) { best.id = id; best.ax = x; best.far = 0; } return true; }
    // 跟丟了，再按回去就接上
    const h = this.live.find(l => l.path && l.id < 0 && t > l.t - 0.02 && t < l.end); if (h) { f.free = false; h.id = id; h.ax = x; h.far = 0; return true; }
    if (best) return false; // 滑的音等手指動
    // 太早按：提早太多會漏掉那顆，所以亂點過不了
    if (this.o.zen || this.teach >= 0 || this.c.level.lax) return false;
    const early = this.live.find(l => !l.got && l.n.kind === 'tap' && !l.n.extra && !wrong(l) && l.t - t > l.w && l.t - t < this.c.level.ok * 1.6 && l.t - t < l.w * 2); if (early) this.lose(early); return false;
  }
  /** 滑鼠的位置與最近的軌跡 */
  private track(x: number, y: number, t: number, on: boolean) {
    const m = this.mouse ??= { x, y, seen: 0, on, hist: [], used: null }; if (t - (m.hist[m.hist.length - 1]?.t ?? t) > REST) m.used = null; m.x = x; m.y = y; m.on = on; m.seen = this.perf; m.hist.push({ x, y, t }); while (m.hist.length > 2 && t - m.hist[0].t > 0.09) m.hist.shift(); return m;
  }
  /** 沒按著的滑鼠劃過去：方向對、時間對就算，其他一律不罰 */
  private sweep(x: number, y: number, t: number) {
    const m = this.track(x, y, t, false), a = m.hist[0], dx = x - a.x, dy = y - a.y, dist = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    if (m.used !== null && (dist < 8 || turnBy(ang, m.used) > 1.2)) m.used = null; if (dist < FLICK.sweep || m.used !== null || this.shut) return false;
    const s = this.live.find(l => !l.got && l.need > 0 && l.n.kind === 'swipe' && (l.n.last ? t > l.t - this.c.level.ok : Math.abs(t - l.t) <= l.w) && turnBy(ang, ANGLE[l.n.dir!]) < 0.7); if (!s) return false;
    m.used = ang; this.hand0 = { x, y }; const e = s.n.last ? 0 : t - s.t; this.judge(s, e); if (s.need > 0) this.judge(s, e); return true;
  }
  move(id: number, x: number, y: number, stamp: number, solo = false) {
    if (!this.on) return false; const f = this.fingers.get(id), t = this.at(stamp); this.expire(t); if (!this.on) return false; if (!f) return solo && this.sweep(x, y, t); if (solo) { this.track(x, y, t, true); if (t - f.hist[f.hist.length - 1].t > REST) f.used = null; } f.x = x; f.y = y; f.hist.push({ x, y, t }); while (f.hist.length > 2 && t - f.hist[0].t > 0.12) f.hist.shift();
    for (const l of this.live) if (l.id === id && l.path) { const p = l.path[l.k]; if (p?.dir) l.far = Math.max(l.far, (x - l.ax) * p.dir); if (p?.dir && (x - l.ax) * p.dir < 0) l.ax = x; }
    return this.cut(f, t, solo, false);
  }
  /** 這根手指到現在為止算不算滑了一下。lift：手指離開了，短短一甩不會再變長 */
  private cut(f: Finger, t: number, solo: boolean, lift: boolean) {
    const { x, y } = f, a = f.hist[0], dx = x - a.x, dy = y - a.y, dist = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    if (f.used !== null && ((dist < 7 && (solo || t - a.t > SETTLE)) || (dist > 14 && turnBy(ang, f.used) > 1.2))) f.used = null;
    if (dist < (solo ? FLICK.drag : f.free ? FLICK.flick : FLICK.touch) || f.used !== null || this.shut) return false;
    const k = this.taps.indexOf(f.raw); if (k >= 0) this.taps.splice(k, 1); // 這一下是滑，起手的時間不準，不拿來對時
    const near = this.live.filter(l => !l.got && l.n.kind === 'swipe' && l.need > 0 && (l.n.last ? t > l.t - this.c.level.ok : a.t - l.t <= l.w && l.t - t <= l.w)), wide = this.c.level.pairs ? 0.96 : 1.2;
    // 兩手緊接著往不同方向滑時，窗裡有兩支箭：挑方向對、時間最近的，不要拿去對另一隻手那支
    const mine = near.filter(l => turnBy(ang, ANGLE[l.n.dir!]) <= wide).reduce<Live | undefined>((m, l) => (m && Math.abs(m.t - t) <= Math.abs(l.t - t) ? m : l), undefined), s = mine ?? near[0], off = !mine; if (!s) return false; if (!solo && (off ? !f.free || dist < FLICK.touch : !lift && dist < FLICK.touch && t < s.t - this.c.level.fine)) return false; // 點完手指滾掉的、剛起步方向還不準的，都不罰；還太早就等他滑完再算
    f.used = ang; f.hist = [{ x, y, t }]; f.free = false; // 同一根手指沒離開又滑，多半是收手，方向錯不罰
    if (off) { if (!s.n.last && this.teach < 0 && !this.c.level.lax) this.lose(s); return false; }
    this.hand0 = { x, y }; const e = s.n.last || (a.t <= s.t && t >= s.t) ? 0 : t < s.t ? t - s.t : a.t - s.t; this.judge(s, e); if (solo && s.need > 0) this.judge(s, e); return true;
  }
  up(id: number, stamp: number) { const t = this.at(stamp), f = this.fingers.get(id); if (this.on) this.expire(t); if (this.on && f?.free) this.cut(f, t, false, true); if (this.mouse) this.mouse.on = false; for (const l of this.live) if (l.id === id) { if (l.path && !l.dead && l.k === l.path.length - 1 && t >= l.end - this.c.level.ok) this.nodes(l, l.end); l.id = -1; } this.fingers.delete(id); }
  /** 鍵盤：四個位子的鍵是點與按住，四個方向的鍵是滑，玩家可以改。兩隻手擺在位子鍵上就沒手按方向了，所以空白鍵（拇指）哪個方向的箭都算 */
  binds = (): { keys: string[]; dirs: string[] } => ({ keys: ['KeyD', 'KeyF', 'KeyJ', 'KeyK'], dirs: ['ArrowLeft', 'ArrowDown', 'ArrowUp', 'ArrowRight'] });
  key(code: string, press: boolean, stamp: number): boolean {
    const { keys, dirs } = this.binds(), dir = 'LDUR'[dirs.indexOf(code)], at = keys.indexOf(code), thumb = code === 'Space' && at < 0 && !dir, lane = at >= 0 || dir ? at : code === 'Enter' ? 1 : -1;
    if (lane < 0 && !dir && !thumb) return false; this.mouse = null; const id = 900 + (dir ? 9 : lane);
    if (dir || thumb) { if (press) { const t = this.at(stamp); this.expire(t); if (!this.on) return true; const s = this.live.find(l => !l.got && l.n.kind === 'swipe' && (l.n.last ? t > l.t - this.c.level.ok : Math.abs(l.t - t) <= l.w)); if (s && (thumb || s.n.dir === dir || s.n.last)) { this.hand0 = null; const e = s.n.last ? 0 : t - s.t; this.judge(s, e); if (s.need > 0) this.judge(s, e); } for (const l of this.live) if (l.path && l.id >= 0 && dir && ANGLE[dir] % Math.PI === 0) l.far = 99; } return true; }
    if (press) { this.down(id, this.laneX(lane), this.H + 200, stamp); for (const l of this.live) if (l.id === id) l.far = 99; } else this.up(id, stamp); return true;
  }

  // ── 判定 ──
  /** t 以前過了判定窗的都算漏。事件照順序到：手指動作的時刻已經過了，就不用再等。不先收掉，這一下會被算到前一顆頭上 */
  private expire(t: number, late = 0) {
    for (const l of this.live) {
      if (l.t > t || !this.on) break;
      if (!l.got && !l.n.last && t > l.t + l.w + late && !(l.n.kind === 'swipe' && this.moving(l, t))) { if (l.dead) l.got = 1; else this.lose(l); }
      if (l.path && l.got && l.k < l.path.length) this.nodes(l, t, late);
    }
  }
  /** 拍點前就按下、正滑到一半的手指：等他滑完，不要在半路判漏 */
  private moving(l: Live, t: number) { for (const f of this.fingers.values()) if (f.free && f.used === null && f.t <= l.t && f.t > l.t - 0.12 && t < f.t + 0.16) return true; return false; }
  private judge(l: Live, err: number) {
    const good = Math.abs(err) <= this.c.level.fine * (this.o.calm ? 1.5 : 1), first = !l.got && l.need === (l.n.twin === undefined ? 1 : 2);
    l.need--; const twin = l.n.twin !== undefined, lane = twin && !first ? l.n.twin! : l.n.lane, part: Part = twin ? 'twin' : l.n.kind;
    if (!first) { this.strike(lane, l.n, true, part, l.n); l.got = 2; return; }
    if (!twin || l.n.last) l.got = good ? 2 : 1; else l.dead = 1; // 雙押先記一半，另一根手指還能補
    this.score(good); this.strike(lane, l.n, good, part, l.n);
    if (l.n.last) this.end();
  }
  private score(good: boolean) { this.total++; this.hits++; this.streak++; if (good) this.perfect++; this.ring = Math.max(0, this.ring - this.c.level.heal * (good ? 1 : 0.5)); }
  private lose(l: Live) { l.got = -1; if (l.n.extra) return; this.slip(l.n.lane, l.n); }
  private slip(lane: number, n: Note) {
    this.total++; this.streak = 0; this.fx.push({ k: 'drop', t: this.perf, at: this.seat(lane, n), c: this.look.soft, big: 0, x: 0, y: 0 }); this.io.miss();
    if (this.teach < 0) this.hurt();
  }
  /** 漏一個，核心外的圈長一格；滿了 Boss 就還手。開頭四小節不罰，順便對時 */
  private hurt() {
    if (this.o.zen || this.now < this.grace || this.now < 4 * this.c.steps * this.c.six) return; this.undo++;
    if (++this.ring < this.c.level.ring) return; if (this.c.level.safe) { this.ring = this.c.level.ring - 1; return; } this.ring = 0; this.undo = 0; this.grace = this.now + this.c.steps * this.c.six; this.io.lash();
  }
  /** 按住的箭：依序看每個彎與尾巴。彎只看手指有沒有往那邊帶，或本來就在那一軌 */
  private nodes(l: Live, t: number, late = 0) {
    const w = this.c.level.ok, f = this.fingers.get(l.id);
    while (l.path && l.k < l.path.length) {
      const p = l.path[l.k], last = l.k === l.path.length - 1, held = l.id >= 0;
      if (p.dir && !last && t < p.t - w) { if (f) { l.ax = f.x; l.far = 0; } return; }
      if (!p.dir || last) { if (t < p.t - (last ? 0.02 : 0)) return; }
      const ok = held && (last || !p.dir || l.far >= 14 || (!!f && (f.x < this.W / 2) === left(p.lane) && t >= p.t - 0.04));
      if (!ok && t <= p.t + w + late) return;
      if (ok) { this.score(true); const part = last ? 'hold' : 'bend'; this.strike(p.lane, l.n, true, part, { ...l.n, pitch: this.c.cells[Math.round(p.t / this.c.six)]?.lead ?? l.n.pitch }); }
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
  /** 收尾那一下打中了：晚一點點才結束，讓打中的亮光先出來 */
  private end() { const me = this.live; if (this.ended === me) return; this.ended = me; setTimeout(() => { if (this.on && this.live === me) { this.io.finish(); this.stop(); } }, 130); }
  private ended: Live[] | null = null;

  // ── 教學：一次一種，跟著示範的手指做對才換下一個 ──
  private coach() {
    const S = this.c.steps, six = this.c.six, L = this.c.lead.length * S, l = this.live[0], done = l && (l.path ? l.dead && l.got > 0 && l.k >= l.path.length : l.got > 0);
    if (done && this.now <= l.end + 0.25) return; // 做對了先等一下；少了這行，下一輪示範會把它蓋掉，永遠教不完
    if (done) { this.teach++; this.live = []; if (this.teach > 3) { this.teach = -1; this.io.taught(); this.synced = false; this.now = -9; this.base = -9 - this.perf / 1000; this.build(); this.io.go(); } return; }
    if (l && !done && this.now < l.end + 0.5) return;
    let cyc = Math.floor(this.now / six / L); while (((cyc + 0.5) * L) * six < this.now + 1.1) cyc++; if (cyc === this.lesson) return; this.lesson = cyc;
    const s = (cyc + 0.5) * L, n: Note = this.teach < 2 ? { s, kind: 'tap', lane: this.teach ? 2 : 1, pitch: 0 } : this.teach === 2 ? { s, kind: 'swipe', dir: 'R', lane: 2, pitch: 0 } : { s, kind: 'hold', lane: 1, pitch: 0, path: [{ s, lane: 1 }, { s: s + S * 0.5, lane: 2, dir: 'R' }, { s: s + S * 0.875, lane: 2 }] };
    this.live = [this.make(n, 0, 0.2)];
  }

  // ── 每一格 ──
  frame(perf: number) {
    if (!this.on) { if (this.drawn) this.clear(); return; }
    this.sync(perf); const t = this.now, c = this.c;
    if (this.teach >= 0) { this.coach(); if (this.teach < 0) return; } // 剛教完，這一格的時間還是教學的，拿去判正式的譜會整段算漏
    const beat = Math.floor(t / (4 * c.six)); if (beat !== this.beatAt && this.synced) { this.beatAt = beat; this.pulse = 1; this.io.beat(beat - this.from / 4); }
    if (this.teach < 0) {
      const s = t / c.six, k = c.blocks.reduce((v, b, i) => (s >= b.from * c.steps ? i : v), -1); if (k > this.block) { this.block = k; this.io.block(k); }
      const shut = s >= c.shield[0] && s < c.shield[1] - Math.max(1, Math.min(c.level.fall / c.six, c.steps * 0.6)); // 早一點收，下一顆飛過來時才看得到
      if (shut !== this.shut) { this.shut = shut; if (shut) this.skipped = false; if (shut || !this.skipped) this.io.scene(shut, (c.shield[1] - s) * c.six, false); }
    }
    const heard = this.auto ? t : t - this.lag;
    for (const l of this.live) {
      if (l.t - t > 0.3) break;
      if (this.auto && !l.got && !l.dead && t >= l.t - 0.008) { this.hand0 = null; this.judge(l, 0); if (l.need > 0) this.judge(l, 0); if (l.path) l.id = 990; }
      if (this.auto && l.id === 990) l.far = 99;
    }
    this.expire(heard, LATE); if (!this.on) return;
    const z = this.live[this.live.length - 1]; if (z?.n.last && z.got) this.end(); // 不管哪條路打中收尾的，都要結束；漏叫一次就永遠卡在空的核心前面
    this.draw(perf);
  }

  // ── 畫面 ──
  /** 打完就把畫布縮到最小：三倍螢幕的全螢幕畫布占 12 MB，不還回去會一直留著 */
  private clear() { this.el.width = this.el.height = 1; this.W = 0; this.box = NONE; this.dark = null; this.drawn = false; }
  /** 視窗大小只在變了之後才讀：每格讀 innerWidth，剛改過文字的那一格就會被迫當場排版 */
  private resized = true;
  /** 畫面跟不上時由外面壓低，平常不動 */ most = 3;
  private size() { const d = Math.min(devicePixelRatio || 1, this.most); if (!this.resized && d === this.dpr) return; this.resized = false; const W = innerWidth, H = innerHeight; if (W === this.W && H === this.H && d === this.dpr) return; this.W = W; this.H = H; this.dpr = d; this.box = NONE; }
  /** 畫布只蓋住盤面那一塊。鋪滿整個螢幕的話，瀏覽器每一格都要把一大片透明疊上去，沒有顯示卡加速時光這樣就掉到二十幾格 */
  box = NONE; private wide = false; private dark: { c: HTMLCanvasElement; a: number } | null = null;
  private crop() {
    const { W, H, cx, cy, S } = this, m = this.mouse, out = (x: number, y: number) => x < this.box.x + 24 || x > this.box.x + this.box.w - 24 || y < this.box.y + 24 || y > this.box.y + this.box.h - 24;
    if (!this.wide && this.box.w && (m && out(m.x, m.y) || [...this.fingers.values()].some(f => f.y < H && out(f.x, f.y)))) this.wide = true; // 游標或手指跑到外面，就整張都畫，免得軌跡被切掉
    const all = this.wide || this.teach >= 0, hw = Math.max(this.rx * 1.6, this.rx + S * 1.8), hh = Math.max(this.ry * 1.5, this.ry + S * 1.8), x0 = all ? 0 : Math.max(0, cx - hw), y0 = all ? 0 : Math.max(0, cy - hh), x1 = all ? W : Math.min(W, cx + hw), y1 = all ? H : Math.min(H, cy + hh), b = this.box;
    if (b.w && x0 >= b.x && y0 >= b.y && x1 <= b.x + b.w && y1 <= b.y + b.h && b.w * b.h < (x1 - x0) * (y1 - y0) * 1.3) return;
    const pad = all ? 0 : 16, x = Math.max(0, Math.floor(x0 - pad)), y = Math.max(0, Math.floor(y0 - pad)), w = Math.min(W, Math.ceil(x1 + pad)) - x, h = Math.min(H, Math.ceil(y1 + pad)) - y; this.box = { x, y, w, h }; this.dark = null;
    this.el.width = Math.round(w * this.dpr); this.el.height = Math.round(h * this.dpr); this.el.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
  }
  /** 墊一塊往外淡掉的暗面，音符跟背景分得開。先畫好一張，每一格整張蓋上去，順便當成清畫面 */
  private shadow() {
    const { box: b, dpr: d } = this, a = Math.round((1 - this.cutV) * Math.min(1, (this.perf - this.birth) / 450) * 8) / 8 * 0.62; if (this.dark?.a === a) return this.dark.c;
    const c = this.dark?.c ?? document.createElement('canvas'); c.width = this.el.width; c.height = this.el.height; const g = c.getContext('2d')!, X = this.rx * 1.6, Y = this.ry * 1.5; this.dark = { c, a };
    if (a) { g.setTransform(d * X, 0, 0, d * Y, d * (this.cx - b.x), d * (this.cy - b.y)); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, '#0000'); q.addColorStop(0.18, '#0000'); q.addColorStop(0.34, `rgb(0 0 0 / ${a})`); q.addColorStop(0.55, `rgb(0 0 0 / ${a})`); q.addColorStop(1, '#0000'); g.fillStyle = q; g.fillRect(-1, -1, 2, 2); }
    return c;
  }
  private gap() { return Math.min(this.W * 0.2, 200); }
  /** 四個位置在螢幕上大概的橫座標；鍵盤與示範的手指用 */
  private laneX(l: number) { return this.W / 2 + (l - 1.5) * this.gap(); }
  private pan(l: number) { return (l - 1.5) / 1.5 * 0.7; }
  // 版面：位子圍著核心排成橢圓，直式高、橫式寬。核心被打得晃動時位子不跟著晃，才對得準
  private cx = -1; private cy = 0; private rx = 140; private ry = 180; private R = 70; private S = 52; private unit = new Float32Array(72); private flash = [0, 0];
  /** 最近一次出手的地方；鍵盤與自動打沒有 */
  private hand0: { x: number; y: number } | null = null; private mouse: Mouse | null = null;
  private seatUp(calm: boolean) {
    const o = this.io.core(), { W, H } = this, land = W > H; if (this.cx < 0) { this.cx = o.x; this.cy = o.y; this.R = Math.max(34, o.r * 1.28); } const k = calm ? 1 : 0.08; this.cx += (o.x - this.cx) * k; this.cy += (o.y - this.cy) * k; this.R += (Math.max(34, o.r * 1.28) - this.R) * k;
    this.ry = land ? Math.min(H * (H < 480 ? 0.31 : 0.26), 270) : Math.min(H * 0.21, W * 0.47); this.rx = land ? Math.min(W * 0.3, this.ry * 1.5) : W * 0.37;
    if (H > 480) this.ry = Math.max(90, Math.min(this.ry, this.cy - 166)); // 上面的箭不碰到連擊數
    this.S = Math.max(38, Math.min(70, Math.min(this.rx, this.ry) * 0.345));
    this.crop();
  }
  private u(t: number) { return 1 - (t - this.now) / this.c.level.fall; }
  private seat(lane: number, n: Note): Seat { return n.kind === 'swipe' ? EDGE[n.dir!] : CORNER[lane]; }
  /** 從核心往位子的路上：u 0 剛離開核心外圈、1 正好在位子上；k 是大小 */
  private spot(q: Seat, u: number) { const X = q.x * this.rx, Y = q.y * this.ry, a = Math.min(0.6, this.R / Math.hypot(X, Y)), v = u <= 0 ? 0 : u < 1 ? u ** 1.18 : u, f = a + (1 - a) * v; return { x: this.cx + X * f, y: this.cy + Y * f, k: 0.36 + 0.64 * Math.min(1.1, v) ** 1.35 }; }
  /** 這一首的圈是什麼形狀：72 個方向各離中心多遠 */
  private shape(form: number, perf: number) {
    const spin = this.o.calm ? 0 : Math.sin(perf / 2600) * 0.16, poly = (a: number, n: number) => { const s = TAU / n, x = ((a % s) + s) % s - s / 2; return 1 / Math.cos(x); };
    for (let i = 0; i < 72; i++) {
      const a = i * TAU / 72; let v = 1;
      if (form === 1) v = 0.92 * poly(a + spin, 6) + 0.02; else if (form === 2) v = 0.3 + 0.62 * poly(a + Math.PI / 4 + spin * 0.6, 4);
      else if (form === 3) v = 0.42 + 0.6 / (Math.abs(Math.cos(a)) / 0.98 + Math.abs(Math.sin(a)) / 1.16); else if (form === 4) { const x = ((a + spin) / (TAU / 12)) % 1, k = 1 - Math.abs(((x + 1) % 1) * 2 - 1); v = 0.93 + 0.17 * k; }
      this.unit[i] = v;
    }
  }
  /** 核心外圈的一段 */
  private path(a: number, h: number, q: number) {
    const g = this.g, n = Math.max(2, Math.round(h * 2 / TAU * 48)); for (let k = 0; k <= n; k++) { const t = a - h + 2 * h * k / n, f = ((t / TAU * 72) % 72 + 72) % 72, i = Math.floor(f), w = f - i, v = q * (this.unit[i] * (1 - w) + this.unit[(i + 1) % 72] * w), x = this.cx + Math.cos(t) * v, y = this.cy + Math.sin(t) * v; if (k) g.lineTo(x, y); else g.moveTo(x, y); }
  }
  /** 打中：畫面、聲音、核心的反應同一刻發生 */
  private strike(lane: number, n: Note, good: boolean, part: Part, heard: Note) { const q = this.seat(lane, n); this.pop(lane, n, good, part); this.io.hit(part, good, heard, n.kind === 'swipe' ? q.x * 0.7 : this.pan(lane), q.x, q.y); }
  private pop(lane: number, n: Note, good: boolean, part: Part) {
    const at = this.seat(lane, n), c = this.tint(n.kind), hot = Math.min(1, this.streak / 60), h = this.hand0, z = { t: this.perf, at, c, x: 0, y: 0 };
    this.fx.push({ ...z, k: 'hit', big: (good ? 1 : 0.4) + hot * 0.4, part }); if (part !== 'bend') this.fx.push({ ...z, k: at.dir ? 'away' : 'in', big: good ? 1 : 0.6, part });
    if (h) this.fx.push({ ...z, k: 'touch', big: good ? 1.5 : 1, x: h.x, y: h.y }); // 出手的地方也炸一圈，游標、手指底下都有感覺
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

  /** 沿路徑畫一塊圓角方磚或一支箭；s 是邊長 */
  private form(q: Seat, x: number, y: number, s: number) {
    const g = this.g; g.beginPath(); if (!q.dir) { const h = s / 2; g.roundRect(x - h, y - h, s, s, s * 0.27); return; }
    const c = q.x, d = q.y, h = s * 0.6, p = (a: number, b: number, first = false) => { const X = x + a * h * c - b * h * d, Y = y + a * h * d + b * h * c; if (first) g.moveTo(X, Y); else g.lineTo(X, Y); };
    p(-0.5, -0.4, true); p(0, -0.4); p(0, -0.92); p(1, 0); p(0, 0.92); p(0, 0.4); p(-0.5, 0.4); g.closePath();
  }
  /** 一個音：實心、白邊，深淺背景都看得清楚。dim 是還沒輪到的：顏色壓暗、邊變細，跟下一個要打的分得開 */
  private chip(q: Seat, x: number, y: number, s: number, col: string, dim = false) {
    const g = this.g; this.form(q, x, y, s); if (dim) { g.strokeStyle = '#000'; g.lineWidth = s * 0.26; g.stroke(); g.strokeStyle = col; g.lineWidth = s * 0.15; g.stroke(); g.fillStyle = '#1b0b0d'; g.fill(); if (!q.dir) { g.fillStyle = col; g.beginPath(); g.arc(x, y, s * 0.15, 0, TAU); g.fill(); } return; }
    g.strokeStyle = '#fff'; g.lineWidth = s * 0.17; g.stroke(); g.fillStyle = col; g.strokeStyle = col; g.lineWidth = s * 0.05; g.stroke(); g.fill();
    if (!q.dir) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, s * 0.13, 0, TAU); g.fill(); }
  }
  private draw(perf: number) {
    this.size(); this.drawn = true; const dt = Math.min(0.25, Math.max(0, perf - this.drew) / 1000), fade = Math.exp(-dt * 9); this.drew = perf; const g = this.g, t = this.now, c = this.c, L = this.look, calm = this.o.calm, S = this.S;
    this.seatUp(calm); const past = t / c.six >= (c.shield[0] + c.shield[1]) / 2, intro = Math.min(1, (perf - this.birth) / 450);
    this.shape(past ? L.next : L.form, perf); this.cutV += ((this.shut && !this.skipped ? 1 : 0) - this.cutV) * (calm ? 1 : 1 - fade); if (this.cutV < 0.004) this.cutV = 0; const see = intro * (1 - this.cutV);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'copy'; g.drawImage(this.shadow(), 0, 0); g.globalCompositeOperation = 'source-over'; g.setTransform(this.dpr, 0, 0, this.dpr, -this.box.x * this.dpr, -this.box.y * this.dpr); g.lineCap = g.lineJoin = 'round'; g.globalAlpha = 1; this.pulse *= Math.exp(-dt * 6.3); for (const k of [0, 1]) this.flash[k] *= fade;
    if (see <= 0.01) return;
    // 每小節從核心盪出一圈細線，跟音符同速
    if (this.synced) for (let b = Math.ceil((t - 0.02) / (4 * c.six)); ; b++) { const u = this.u(b * 4 * c.six); if (u < 0) break; if (u > 1) continue; if (b % (c.steps / 4)) continue; g.globalAlpha = 0.24 * Math.min(1, u * 4) * see; g.strokeStyle = L.ink; g.lineWidth = 1.6; g.beginPath(); this.ripple(u); g.stroke(); }
    this.board(perf, see);
    // 下一個要打的：位子外的框縮進來
    let next = 0; for (const l of this.live) { if (l.got || l.n.extra || l.t < t - 0.02) continue; if (next && l.t > next + 0.01) break; next = l.t; const u = this.u(l.t), z = Math.min(1, (l.t - t) / Math.min(0.5, c.level.fall * 0.62)); if (z >= 1 || u <= 0) break; for (const q of this.seats(l)) { const p = this.spot(q, 1); g.globalAlpha = (1 - z) * 0.95 * see; g.strokeStyle = '#fff'; g.lineWidth = 2.6; this.form(q, p.x, p.y, S * (1.16 + 0.95 * z)); g.stroke(); } }
    // 音符：遠的先畫，近的壓在上面。每隻手的下一個都先實心，不用等另一隻手打完才看得出來
    const ahead = [0, 1].map(k => this.live.find(l => !l.got && !l.n.extra && !l.path && l.t >= t - 0.02 && (l.n.twin !== undefined || left(l.n.lane) === !k)));
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i], u = this.u(l.t); if (u < 0 || (l.got && !(l.path && !l.dead && l.k < l.path.length)) || (l.got < 0 && !l.path) || this.u(l.end) > 1.4) continue;
      const v = l.n.last ? Math.min(1, u) : u, col = this.tint(l.n.kind); g.globalAlpha = Math.min(1, u * 7) * (v > 1 && !l.path ? Math.max(0, 1 - (v - 1) * 4) : 1) * (l.n.extra ? 0.7 : 1) * see;
      if (l.path) { this.road(l, col); continue; }
      const wait = !!next && l.t > next + 0.01 && l !== ahead[left(l.n.lane) ? 0 : 1], qs = this.seats(l), beat = l.n.last ? (u >= 1 && !calm ? 1.35 + 0.1 * Math.sin(perf / 90) : 1.35) : l.n.extra ? 0.74 : l.n.heavy ? 1.12 : 1;
      if (qs.length > 1) { const a = this.spot(qs[0], v), b = this.spot(qs[1], v); g.strokeStyle = L.accent; g.lineWidth = 6 * a.k; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); }
      for (const q of qs) { const p = this.spot(q, v), s = S * p.k * beat; if (q.dir && l.n.twin !== undefined) for (const d of [-0.62, 0.62]) this.chip(q, p.x + d * s * Math.abs(q.y), p.y + d * s * Math.abs(q.x), s * 0.8, col, wait); else if (l.need > 1 || l.n.twin === undefined || (q.x < 0) !== (l.side === 0)) this.chip(q, p.x, p.y, s, col, wait); }
    }
    this.sparks(perf, see); this.trace(perf, see); if (this.teach >= 0 && this.live[0]) this.hand(this.live[0], perf); g.globalAlpha = 1;
  }
  /** 一個音佔哪幾個位子：雙押的點是左右兩個 */
  private seats(l: Live): Seat[] { return l.n.twin !== undefined && l.n.kind !== 'swipe' ? [CORNER[l.n.lane], CORNER[l.n.twin]] : [this.seat(l.n.lane, l.n)]; }
  /** 拍子圈：從核心外圈長到位子的橢圓，形狀跟著這一首 */
  private ripple(u: number) {
    const g = this.g, v = u ** 1.18; for (let k = 0; k <= 48; k++) { const a = k / 48 * TAU, i = Math.round(k * 1.5) % 72, m = this.unit[i], x = this.cx + Math.cos(a) * (this.R + (this.rx - this.R) * v) * m, y = this.cy + Math.sin(a) * (this.R + (this.ry - this.R) * v) * m; if (k) g.lineTo(x, y); else g.moveTo(x, y); }
  }
  /** 底盤：八條淡淡的路、八個位子，核心外圈是血量，漏一個紅一格，滿了就挨打。開打前四拍依序點亮 */
  private board(perf: number, see: number) {
    const g = this.g, L = this.look, c = this.c, n = c.level.ring, S = this.S, red = this.o.zen || this.teach >= 0 ? 0 : Math.floor(this.ring + 0.001), lead = this.teach < 0 ? this.now - this.from * c.six : 0, hot = Math.min(1, this.streak / 50);
    g.strokeStyle = L.ink; g.lineWidth = 1.3; g.globalAlpha = 0.1 * see; g.beginPath(); for (const q of SEATS) { const a = this.spot(q, 0), z = this.spot(q, 0.82); g.moveTo(a.x, a.y); g.lineTo(z.x, z.y); } g.stroke();
    // 四角是點的位子，四邊是滑的；四邊平常很淡，有箭要來才亮
    for (const k of [0, 1]) { const f = this.flash[k]; g.globalAlpha = (0.62 + this.pulse * 0.14 + f * 0.3) * see; g.strokeStyle = f > 0.25 || hot >= 1 ? L.accent : L.ink; g.lineWidth = 2.6 + f * 1.4; for (const q of k ? [CORNER[2], CORNER[3]] : [CORNER[0], CORNER[1]]) { const p = this.spot(q, 1); this.form(q, p.x, p.y, S * (1.1 + f * 0.06)); g.stroke(); } }
    g.strokeStyle = L.ink; g.lineWidth = 2; let come = ''; for (const l of this.live) { if (l.t > this.now + c.level.fall) break; if (!l.got && l.n.kind === 'swipe') come += l.n.dir; } for (const k in EDGE) { g.globalAlpha = (come.includes(k) ? 0.75 : 0.16) * see; const q = EDGE[k], p = this.spot(q, 1); this.form(q, p.x, p.y, S * 1.08); g.stroke(); }
    // 用電腦玩：開打前與頭幾秒把鍵名印在位子上，手找到位置就淡掉
    const cap = this.o.keys ?? [], show = this.teach >= 0 ? 1 : Math.min(1, Math.max(0, (9 - lead) / 2)); if (cap.length && show > 0) { g.fillStyle = L.ink; g.textAlign = 'center'; g.textBaseline = 'middle'; [...CORNER, EDGE.L, EDGE.D, EDGE.U, EDGE.R].forEach((q, i) => { const p = this.spot(q, 1), s = cap[i]; g.globalAlpha = show * 0.85 * see; g.font = `600 ${Math.round(S * (s.length > 2 ? 0.24 : 0.36))}px system-ui, sans-serif`; g.fillText(s, p.x, p.y, S); }); }
    for (let k = 0; k < n; k++) { const bad = k < red, a = -Math.PI / 2 + (k + 0.5) * TAU / n, dim = lead < 0 && lead < (k * 4 / n - 4) * 4 * c.six; g.globalAlpha = (dim ? 0.2 : bad ? (red === n - 1 && !this.o.calm ? 0.75 + 0.25 * Math.sin(perf / 70) : 1) : 0.55 + this.pulse * 0.3) * see; g.strokeStyle = bad ? L.bad : L.ink; g.lineWidth = bad ? 6 : 2.4; g.beginPath(); this.path(a, Math.PI / n - 0.09, this.R * (1 + this.pulse * 0.03)); g.stroke(); }
  }
  /** 按住：一條光帶從核心流進角落，換邊的地方整段橫過去，箭號指著要帶的方向 */
  private road(l: Live, col: string) {
    const g = this.g, S = this.S, held = l.id >= 0 && l.got > 0, lost = l.got !== 0 && !held && !this.auto, al = g.globalAlpha, P = l.path!, now = l.got ? Math.max(l.t, this.now) : l.t, pts: { x: number; y: number; k: number }[] = [], turn: { x: number; y: number; k: number; w: number; d: number }[] = [];
    if (this.now > l.end + 0.1) return; let lane = P[0].lane; const put = (n: number, t: number) => { const p = this.spot(CORNER[n], Math.max(0, Math.min(1, this.u(t)))); pts.push(p); return p; };
    for (const p of P) if (p.t <= now) lane = p.lane; let at = lane; put(at, now);
    for (const p of P) { if (p.t <= now) continue; const a = put(at, p.t); if (p.lane !== at) { const b = put(p.lane, p.t); if (this.u(p.t) > 0.12) turn.push({ x: (a.x + b.x) / 2, y: a.y, k: a.k, w: Math.abs(b.x - a.x), d: Math.sign(b.x - a.x) }); at = p.lane; } if (this.u(p.t) <= 0) break; }
    const line = (w: number, c: string, a: number) => { g.globalAlpha = al * a; g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); };
    line(S * 0.46, '#fff', lost ? 0.3 : 0.95); line(S * 0.34, col, lost ? 0.45 : 1); if (held) line(S * 0.12, '#fff', 0.6 + 0.35 * Math.sin(this.perf / 45));
    g.globalAlpha = al; g.strokeStyle = '#fff'; for (const q of turn) { const r = S * 0.2 * q.k; g.lineWidth = 4 * q.k; g.beginPath(); for (const o of q.w > S * 1.6 ? [-0.24, 0, 0.24] : [0]) { const x = q.x + o * q.w; g.moveTo(x - r * 0.5 * q.d, q.y - r); g.lineTo(x + r * 0.55 * q.d, q.y); g.lineTo(x - r * 0.5 * q.d, q.y + r); } g.stroke(); }
    const h = pts[0], f = held ? this.fingers.get(l.id) : undefined;
    if (f && this.mouse && f.y < this.H) { g.globalAlpha = al * 0.55; g.strokeStyle = col; g.lineWidth = 5; g.beginPath(); g.moveTo(h.x, h.y); g.lineTo(f.x, f.y); g.stroke(); } // 滑鼠按住：光帶牽著游標
    g.globalAlpha = al; this.chip(CORNER[lane], h.x, h.y, S * h.k * (held ? 1.08 : 1), col); if (held) { g.globalAlpha = al * 0.55; g.fillStyle = '#fff'; this.form(CORNER[lane], h.x, h.y, S); g.fill(); }
  }
  /** 手指與游標的軌跡，加上一圈游標：按下縮緊、有音可打時亮起來 */
  private trace(perf: number, see: number) {
    const g = this.g, m = this.mouse, L = this.look, tail = (h: { x: number; y: number; t: number }[]) => { const a = h[0], z = h[h.length - 1]; if (h.length < 3 || Math.hypot(z.x - a.x, z.y - a.y) < 14 || this.now - this.lag - z.t > 0.06) return; g.beginPath(); h.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); };
    g.globalAlpha = 0.5 * see; g.strokeStyle = '#fff'; g.lineWidth = 5; for (const f of this.fingers.values()) tail(f.hist); if (!m || perf - m.seen > 4000) return; if (!m.on) { g.globalAlpha = 0.3 * see; tail(m.hist); }
    const near = this.live.find(l => !l.got && Math.abs(l.t - this.now) < l.w), r = m.on ? 12 : 17; g.globalAlpha = (m.on ? 1 : 0.75) * see; g.strokeStyle = near ? L.accent : '#fff'; g.lineWidth = m.on ? 4 : 2.4; g.beginPath(); g.arc(m.x, m.y, r, 0, TAU); g.stroke();
  }
  private sparks(perf: number, see: number) {
    const g = this.g, L = this.look, calm = this.o.calm, S = this.S;
    this.fx = this.fx.filter(f => {
      const a = (perf - f.t) / 1000, p = this.spot(f.at, 1);
      if (f.k === 'touch') { const u = a / 0.26; if (u >= 1) return false; g.globalAlpha = 0.7 * Math.min(1, f.big) * (1 - u) * see; g.strokeStyle = f.c; g.lineWidth = 4 * f.big * (1 - u) + 0.5; g.beginPath(); g.arc(f.x, f.y, 18 + 26 * f.big * (1 - (1 - u) ** 3), 0, TAU); g.stroke(); return true; }
      const land = () => this.io.land(f.big * (f.part === 'twin' ? 1.5 : f.at.dir ? 1.2 : 1));
      if (f.k === 'in') { const u = a / 0.1; if (u >= 1) { land(); return false; } const b = this.spot(f.at, 1 - u), e = this.spot(f.at, Math.min(1, 1.4 - u)); g.globalAlpha = 0.95 * see; g.strokeStyle = f.c; g.lineWidth = S * 0.3 * b.k; g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(b.x, b.y); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = S * 0.1 * b.k; g.stroke(); return true; } // 點：打回核心
      if (f.k === 'away') { // 滑：箭順著方向衝出去
        const u = a / 0.24; if (a >= 0.1 && f.big > 0) { land(); f.big = 0; } if (u >= 1) return false; if (calm) return true; const e = u * (0.5 + 1.9 * u), x = p.x + f.at.x * S * 2.4 * e, y = p.y + f.at.y * S * 2.4 * e; g.globalAlpha = (1 - u) * see; g.strokeStyle = f.c; g.lineWidth = S * 0.3 * (1 - u); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(x, y); g.stroke(); this.chip(f.at, x, y, S * 1.05, f.c); return true;
      }
      if (calm) return a < 0.02;
      if (f.k === 'hit') {
        const u = a / (f.part === 'bend' ? 0.2 : 0.32); if (u >= 1) return false; const e = 1 - (1 - u) ** 3;
        if (a < 0.075) { g.globalAlpha = (f.big >= 1 ? 1 : 0.55) * see; g.fillStyle = '#fff'; this.form(f.at, p.x, p.y, S * 1.2); g.fill(); } // 頭幾格整塊閃白停住，打擊感靠它
        g.globalAlpha = 0.9 * (1 - u) * see; g.strokeStyle = f.c; g.lineWidth = 4 * (1 - u) + 0.5; this.form(f.at, p.x, p.y, S * (1.12 + e * (0.4 + 0.3 * f.big))); g.stroke();
        // 火花只往外側噴，不蓋到後面的音符
        const n = f.part === 'bend' ? 3 : f.big >= 1 ? 6 : 3, m = Math.atan2(f.at.y * this.ry, f.at.x * this.rx), R = S * (0.72 + e * (0.5 + 0.4 * f.big)); g.strokeStyle = f.big >= 1 ? L.accent : f.c; g.lineWidth = 3.4 * (1 - u) + 0.4; g.beginPath();
        for (let k = 0; k < n; k++) { const t = m + ((k + 0.5) / n * 2 - 1) * 1.25, z = R + S * 0.34 * (1 - u); g.moveTo(p.x + Math.cos(t) * R, p.y + Math.sin(t) * R); g.lineTo(p.x + Math.cos(t) * z, p.y + Math.sin(t) * z); } g.stroke(); return true;
      }
      const u = a / 0.3; if (u >= 1) return false; g.globalAlpha = 0.6 * (1 - u) * see; g.fillStyle = f.c; this.form(f.at, p.x + f.at.x * S * 0.5 * u, p.y + f.at.y * S * 0.5 * u + S * 0.5 * u * u, S * (1 - 0.45 * u)); g.fill(); return true; // 漏掉：灰掉、縮小、滑出去
    });
  }
  /** 示範的手指：擱在拇指的位置，提早靠過來、按下、照著做一遍 */
  private hand(l: Live, perf: number) {
    if (l.got > 0 && !l.path) return; const g = this.g, t = this.now - l.t, side = left(l.n.lane) ? -1 : 1, reach = Math.min(this.W * 0.28, 240); let x = this.W / 2 + side * reach, down = 0; const y = this.H * (this.W > this.H ? 0.74 : 0.8); if (t < -1 || t > l.end - l.t + 0.45) return;
    if (l.n.kind === 'tap') down = t > -0.04 && t < 0.14 ? 1 : 0;
    else if (l.n.kind === 'swipe') { down = t > -0.1 && t < 0.16 ? 1 : 0; const k = Math.max(0, Math.min(1, (t + 0.06) / 0.2)); x += -40 + 90 * k; }
    else { const b = l.path![1], k = Math.max(0, Math.min(1, (this.now - b.t + 0.1) / 0.2)); x += (b.dir * reach * 1.1) * k * k * (3 - 2 * k); down = t > -0.04 && this.now < l.end ? 1 : 0; }
    if (this.o.mouse) { this.cursor(l, x, y, down, t); return; }
    const r = down ? 23 : 29 + (this.o.calm ? 0 : Math.sin(perf / 130) * 1.5); g.globalAlpha = Math.min(1, (t + 1) * 4) * 0.95; g.fillStyle = down ? '#ffffffcc' : '#ffffff55'; g.strokeStyle = this.look.ink; g.lineWidth = 3; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.stroke();
    if (!down) return; g.globalAlpha = 0.5; g.beginPath(); g.arc(x, y, r + 11, 0, TAU); g.stroke();
    const p = this.spot(l.path && this.now > l.path[1].t ? CORNER[l.path[1].lane] : this.seat(l.n.lane, l.n), 1); g.globalAlpha = 0.4; g.lineWidth = 3; g.setLineDash([1, 10]); g.beginPath(); g.moveTo(x, y - r - 14); g.lineTo(p.x, p.y); g.stroke(); g.setLineDash([]); // 手指在下面、位子在上面，連起來才看得懂是同一件事
  }
  /** 滑鼠版的示範：一支游標。點與按住有按下的圈，滑只留下劃過去的軌跡，看得出不必按著 */
  private cursor(l: Live, x: number, y: number, down: number, t: number) {
    const g = this.g, flick = l.n.kind === 'swipe', cx = this.W / 2, by = Math.min(this.H - 60, this.cy + this.ry * 0.72); y = by; x = cx + (x - cx) * 0.55; let x0 = x;
    if (flick) { const d = EDGE[l.n.dir!], k = Math.max(0, Math.min(1, (t + 0.07) / 0.16)), e = k * k * (3 - 2 * k), w = this.rx * 0.95; x0 = cx - d.x * w / 2; x = x0 + d.x * w * e; g.globalAlpha = 0.85 * Math.min(1, k * 3) * Math.max(0, 1 - Math.max(0, t - 0.12) * 3); if (k > 0) { g.strokeStyle = this.tint('swipe'); g.lineWidth = 7; g.beginPath(); g.moveTo(x0, y); g.lineTo(x, y); g.stroke(); } }
    else if (down) { g.globalAlpha = 0.9; g.strokeStyle = this.look.accent; g.lineWidth = 4; g.beginPath(); g.arc(x, y, 19, 0, TAU); g.stroke(); }
    const z = down && !flick ? 0.86 : 1; g.globalAlpha = Math.min(1, (t + 1) * 4); g.beginPath(); [[0, 0], [0, 27], [6.5, 21], [11, 31], [16, 29], [11.5, 19], [20, 19]].forEach(([a, b], i) => (i ? g.lineTo(x + a * z, y + b * z) : g.moveTo(x, y))); g.closePath(); g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.stroke(); g.fill();
  }
}
