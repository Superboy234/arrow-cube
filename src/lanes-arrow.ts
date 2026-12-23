// 小遊戲的箭頭玩法怎麼畫：音符從上面的核心射出來，沿著四條軌道飛到判定線，打中就射回去。
// 圓點是點、箭頭是往那邊滑、長帶是按住跟著走。畫面照 1.19 版的核心戰；核心改用 2D 畫，首頁的 3D 才能整個停住。
// 時間與判定在 lanes.ts，這裡只讀狀態。

import { ANGLE } from './rhythm.ts';
import type { Theme } from './themes.ts';
import type { Live } from './lanes.ts';

export interface Shot { t: number; lane: number; big: boolean; live: Live; part: string }
export interface Scene { now: number; perf: number; fall: number; live: Live[]; from: number; glow: number[]; fx: Shot[]; beat: number; bar: number; calm: boolean; th: Theme }
const TAU = Math.PI * 2;

export class ArrowView {
  W = 0; H = 0; gap = 90; floor = 600; size = 54; private o = { x: 0, y: 0, r: 40 }; private punch = 0; private seen = new WeakSet<Shot>();
  resize(W: number, H: number, top: number, bot: number) {
    const wide = W > H, low = H <= 480; this.W = W; this.H = H; this.gap = Math.min(W * 0.23, wide ? 132 : 104); this.floor = Math.round(wide ? H * 0.84 : (H - bot) * 0.8); this.size = Math.max(38, Math.min(62, this.gap * 0.6));
    const r = low ? 28 : Math.min(48, H * 0.055); this.o = { x: W / 2, y: low ? top + r + 14 : top + 78 + r, r };
  }
  laneX(l: number) { return this.W / 2 + (l - 1.5) * this.gap; }
  laneAt(x: number) { return Math.max(0, Math.min(3, Math.round((x - this.W / 2) / this.gap + 1.5))); }
  /** 連擊數字放哪 */
  get mid() { return this.o.y + (this.floor - this.o.y) * 0.4; }
  /** 軌道上的一點：u 0 在核心、1 在判定線，越近走得越快 */
  spot(l: number, u: number) { const o = this.o, v = u < 0 ? 0 : u < 1 ? u ** 1.32 : 1 + (u - 1) * 1.32, x0 = o.x + (l - 1.5) * this.gap * 0.2, y0 = o.y + o.r * 0.55; return { x: x0 + (this.laneX(l) - x0) * v, y: y0 + (this.floor - y0) * v, k: 0.34 + 0.66 * Math.min(1.1, v) }; }
  /** 手勢各有自己的顏色，一眼分得開 */
  private tint(th: Theme, l: Live) { return l.n.dir ? th.vivid[2] : l.n.end !== undefined ? th.vivid[3] : th.vivid[0]; }

  /** 不會動的部分只畫一次：跑道、軌道、判定線、接收格 */
  still(g: CanvasRenderingContext2D, th: Theme) {
    const a = this.spot(-0.52, 0), b = this.spot(3.52, 0), z = this.spot(3.52, 1.2), y = this.spot(-0.52, 1.2), q = g.createLinearGradient(0, a.y, 0, z.y); g.lineCap = g.lineJoin = 'round';
    q.addColorStop(0, '#0000'); q.addColorStop(0.3, '#00000066'); q.addColorStop(0.84, '#000000a6'); q.addColorStop(1, '#0000'); g.fillStyle = q; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(z.x, z.y); g.lineTo(y.x, y.y); g.closePath(); g.fill();
    g.strokeStyle = '#fff'; for (let l = 0; l < 4; l++) { const p = this.spot(l, 0.03), e = this.spot(l, 1); g.globalAlpha = 0.18; g.lineWidth = 1.5; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(e.x, e.y); g.stroke(); g.globalAlpha = 0.75; g.lineWidth = 3; this.tile(g, e.x, this.floor, this.size); g.stroke(); }
    const x0 = this.spot(-0.52, 1).x, x1 = this.spot(3.52, 1).x; g.globalAlpha = 1; g.strokeStyle = th.vivid[0]; g.lineWidth = 6; g.beginPath(); g.moveTo(x0, this.floor); g.lineTo(x1, this.floor); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 2.4; g.stroke();
  }
  private tile(g: CanvasRenderingContext2D, x: number, y: number, s: number) { g.beginPath(); g.roundRect(x - s / 2, y - s / 2, s, s, s * 0.27); }

  draw(g: CanvasRenderingContext2D, s: Scene, words: () => void) {
    const { now, th } = s, size = this.size, u = (t: number) => 1 - (t - now) / s.fall; g.lineCap = g.lineJoin = 'round';
    this.gem(g, s);
    // 小節線往外流，速度感靠它
    g.strokeStyle = '#fff'; g.lineWidth = 1.4; g.globalAlpha = 0.2; g.beginPath(); for (let b = Math.max(0, Math.ceil(now / s.bar)); b * s.bar < now + s.fall; b++) { const v = u(b * s.bar), a = this.spot(-0.4, v), z = this.spot(3.4, v); g.moveTo(a.x, a.y); g.lineTo(z.x, z.y); } g.stroke();
    for (let l = 0; l < 4; l++) if (s.glow[l] > 0.03) { g.globalAlpha = s.glow[l] * 0.35; g.fillStyle = '#fff'; this.tile(g, this.laneX(l), this.floor, size * (1 + s.glow[l] * 0.08)); g.fill(); }
    // 遠的先畫；長帶、字、連線、音符
    let to = s.from; while (to < s.live.length && s.live[to].t < now + s.fall) to++;
    for (let i = to - 1; i >= s.from; i--) { const l = s.live[i]; if (l.n.end !== undefined && l.tail === 0) this.road(g, l, s, u); }
    words();
    for (let i = to - 1; i >= s.from; i--) {
      const l = s.live[i]; if (l.got || l.n.end !== undefined) continue; const v = u(l.t); if (v > 1.33) continue; const p = this.spot(l.n.lane, v), a = Math.min(1, v * 6) * (v > 1 ? Math.max(0, 1 - (v - 1) * 3) : 1), o = s.live[i - 1];
      if (o && o.n.s === l.n.s && !o.got) { const q = this.spot(o.n.lane, v); g.globalAlpha = a * 0.9; g.strokeStyle = th.vivid[1]; g.lineWidth = 4 * p.k; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); }
      g.globalAlpha = a; this.note(g, p.x, p.y, size * p.k, this.tint(th, l), l.n.dir);
    }
    this.sparks(g, s); g.globalAlpha = 1;
  }
  /** 點是方磚，滑是箭；都有一圈白邊，深淺背景都看得清楚 */
  private note(g: CanvasRenderingContext2D, x: number, y: number, s: number, col: string, dir?: string) {
    g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.5, s * 0.06); if (!dir) { this.tile(g, x, y, s * 0.92); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, s * 0.13, 0, TAU); g.fill(); return; }
    const h = s * 0.62; g.save(); g.translate(x, y); g.rotate(ANGLE[dir]); g.beginPath(); g.moveTo(-h, -h * 0.34); g.lineTo(h * 0.02, -h * 0.34); g.lineTo(h * 0.02, -h * 0.84); g.lineTo(h, 0); g.lineTo(h * 0.02, h * 0.84); g.lineTo(h * 0.02, h * 0.34); g.lineTo(-h, h * 0.34); g.closePath(); g.lineWidth = s * 0.28; g.stroke(); g.strokeStyle = col; g.lineWidth = s * 0.17; g.stroke(); g.fill(); g.restore();
  }
  /** 要跟著走的長帶：直角轉彎；按住後從判定線往上收，頭跟著手指要去的那一軌 */
  private road(g: CanvasRenderingContext2D, l: Live, s: Scene, u: (t: number) => number) {
    const from = l.got ? Math.max(l.t, Math.min(s.now, l.end)) : l.t, live = l.grip || l.wait > 0, lost = l.got !== 0 && !live, col = this.tint(s.th, l), top = s.now + s.fall, pts: { x: number; y: number; k: number }[] = [], turn: { x: number; y: number; k: number; d: number }[] = []; if (u(from) > 1.3 || from >= top) return;
    let lane = l.n.lane; const put = (n: number, t: number) => pts.push(this.spot(n, Math.max(0, Math.min(1.2, u(t)))));
    l.path.forEach(p => { if (p.t <= from) { lane = p.lane; return; } if (!pts.length) put(lane, from); if (p.t > top) return; put(lane, p.t); put(p.lane, p.t); if (u(p.t) > 0.05) turn.push({ ...this.spot((lane + p.lane) / 2, u(p.t)), d: p.dir }); lane = p.lane; });
    if (!pts.length) put(lane, from); put(lane, Math.min(l.end, top));
    const w = this.size, line = (m: number, c: string, a: number) => { g.globalAlpha = a; g.strokeStyle = c; g.lineWidth = w * m; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y))); g.stroke(); };
    line(0.46, '#fff', lost ? 0.3 : 0.95); line(0.36, col, lost ? 0.45 : 1); if (l.grip) line(0.12, '#fff', s.calm ? 0.7 : 0.55 + 0.35 * Math.sin(s.perf / 60));
    g.globalAlpha = 1; g.strokeStyle = '#fff'; for (const q of turn) { const r = w * 0.2 * q.k; g.lineWidth = 3.4 * q.k; g.beginPath(); g.moveTo(q.x - r * 0.5 * q.d, q.y - r); g.lineTo(q.x + r * 0.6 * q.d, q.y); g.lineTo(q.x - r * 0.5 * q.d, q.y + r); g.stroke(); }
    const h = pts[0], r = w * 0.44 * h.k * (l.grip ? 1.12 : 1); g.globalAlpha = lost ? 0.5 : 1; g.fillStyle = col; g.lineWidth = 3; g.beginPath(); g.arc(h.x, h.y, r, 0, TAU); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(h.x, h.y, r * 0.4, 0, TAU); g.fill();
  }
  /** 核心：切成六面的寶石，跟著拍子脹一下，被射中就往後一縮 */
  private gem(g: CanvasRenderingContext2D, s: Scene) {
    this.punch *= 0.86; const { x, y } = this.o, k = s.calm ? 1 : 1 + (1 - s.beat) ** 3 * 0.06 - this.punch * 0.1, r = this.o.r * k, spin = s.calm ? 0.26 : s.perf / 5200, pt = (i: number, q: number) => { const a = spin + i * TAU / 6; return [x + Math.cos(a) * q, y + Math.sin(a) * q] as const; };
    for (let i = 0; i < 6; i++) { const lit = 0.5 + 0.5 * Math.cos(spin + (i + 0.5) * TAU / 6 + 2.2); g.globalAlpha = 1; g.fillStyle = s.th.accent; g.beginPath(); g.moveTo(x, y); g.lineTo(...pt(i, r)); g.lineTo(...pt(i + 1, r)); g.closePath(); g.fill(); g.globalAlpha = 0.12 + 0.45 * (1 - lit); g.fillStyle = '#10161d'; g.fill(); }
    g.globalAlpha = 0.9; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i < 6; i++) { g[i ? 'lineTo' : 'moveTo'](...pt(i, r)); } g.closePath(); for (let i = 0; i < 6; i++) { g.moveTo(...pt(i, r)); g.lineTo(...pt(i + 0.5, r * 0.45)); g.lineTo(...pt(i + 1, r)); } g.stroke(); if (this.punch > 0.05) { g.globalAlpha = this.punch * 0.5; g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 6; i++) g[i ? 'lineTo' : 'moveTo'](...pt(i, r)); g.closePath(); g.fill(); }
  }
  /** 打中：接收格往外擴、幾道短線，箭射回核心；滑的多一道往那邊的刀光 */
  private sparks(g: CanvasRenderingContext2D, s: Scene) {
    const size = this.size; for (const f of s.fx) {
      const a = (s.perf - f.t) / 1000, col = this.tint(s.th, f.live), x = this.laneX(f.lane), y = this.floor; if (f.part !== 'bend') { const v = a / 0.12; if (v < 1) { const p = this.spot(f.lane, 1 - v), q = this.spot(f.lane, Math.min(1, 1.28 - v)); g.globalAlpha = 0.95; g.strokeStyle = col; g.lineWidth = size * 0.26 * p.k; g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(p.x, p.y); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = size * 0.09 * p.k; g.stroke(); } else if (!this.seen.has(f)) { this.seen.add(f); this.punch = Math.min(1, this.punch + (f.big ? 0.8 : 0.4)); } }
      const v = a / 0.28; if (v >= 1 || s.calm) continue; const e = 1 - (1 - v) ** 3; g.globalAlpha = 0.85 * (1 - v); g.strokeStyle = col; g.lineWidth = 3 * (1 - v) + 0.5; this.tile(g, x, y, size * (1 + e * (f.big ? 0.8 : 0.5))); g.stroke();
      if (f.big) { const R = size * (0.7 + e * 0.9), d = size * 0.3 * (1 - v); g.strokeStyle = '#fff'; g.lineWidth = 2.6 * (1 - v) + 0.4; g.beginPath(); for (let k = 0; k < 8; k++) { const q = k / 8 * TAU + f.lane + 0.3, c = Math.cos(q), n = Math.sin(q); g.moveTo(x + c * R, y + n * R); g.lineTo(x + c * (R + d), y + n * (R + d)); } g.stroke(); }
      if (f.live.n.dir) { const q = ANGLE[f.live.n.dir], d = size * 2.4 * e; g.globalAlpha = 0.9 * (1 - v); g.strokeStyle = '#fff'; g.lineWidth = size * 0.16 * (1 - v); g.beginPath(); g.moveTo(x + Math.cos(q) * d * 0.45, y + Math.sin(q) * d * 0.45); g.lineTo(x + Math.cos(q) * d, y + Math.sin(q) * d); g.stroke(); }
    }
  }
}
