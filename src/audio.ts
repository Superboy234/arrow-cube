// 全程序化音訊：沒有任何音檔。
// 配樂分層隨清盤進度疊加；每支箭飛出去的音高沿著當下的和弦音往上爬，
// 所以連續解題時，玩家其實是在幫配樂彈主旋律。

import { rng } from './core/rng.ts';

export type TrackId = 'home' | 'flat' | 'pic' | 'cube' | 'fold';
/** 每小節：和弦、低音、旋律 [十六分音符位置, MIDI 音高] */
interface Bar { c: number[]; b: number; m: [number, number][] }
interface Song { bpm: number; bars: Bar[]; key: number; swing: number; seed: number }

// 主題：F–G–Em–Am / Dm–G7–C–E7，明亮但帶一點懸念，尾巴的 E7 把人推回開頭
const THEME: Bar[] = [
  { c: [53, 60, 64, 69], b: 41, m: [[0, 76], [3, 72], [6, 74], [8, 76], [12, 79]] },
  { c: [55, 59, 62, 65], b: 43, m: [[0, 74], [6, 71], [8, 74], [11, 76], [14, 74]] },
  { c: [52, 59, 62, 67], b: 40, m: [[0, 71], [4, 74], [6, 76], [10, 79], [12, 76]] },
  { c: [57, 60, 64, 67], b: 45, m: [[0, 72], [8, 69], [11, 71], [14, 72]] },
  { c: [50, 57, 60, 65], b: 38, m: [[0, 77], [3, 76], [6, 74], [8, 72], [12, 74]] },
  { c: [55, 59, 62, 65], b: 43, m: [[0, 71], [4, 74], [8, 77], [10, 76], [14, 74]] },
  { c: [48, 55, 59, 64], b: 36, m: [[0, 76], [6, 72], [8, 67], [12, 72]] },
  { c: [52, 56, 59, 62], b: 40, m: [[0, 74], [4, 71], [8, 68], [12, 71]] },
];
// 翻稜：D 小調，較緊
const FOLD: Bar[] = [
  { c: [50, 57, 60, 65], b: 38, m: [[0, 69], [3, 72], [6, 74], [10, 77], [14, 76]] },
  { c: [58, 62, 65, 69], b: 46, m: [[0, 74], [6, 70], [8, 74], [12, 72]] },
  { c: [53, 57, 60, 64], b: 41, m: [[0, 72], [3, 69], [6, 72], [8, 76], [12, 77]] },
  { c: [52, 55, 60, 67], b: 36, m: [[0, 76], [4, 72], [8, 67], [12, 72]] },
  { c: [55, 58, 62, 65], b: 43, m: [[0, 74], [3, 77], [6, 79], [8, 77], [12, 74]] },
  { c: [50, 57, 60, 65], b: 38, m: [[0, 77], [6, 74], [8, 69], [14, 72]] },
  { c: [58, 62, 65, 69], b: 46, m: [[0, 74], [4, 77], [8, 81], [12, 77]] },
  { c: [57, 61, 64, 67], b: 45, m: [[0, 76], [4, 73], [8, 69], [12, 73]] },
];
const SONGS: Record<TrackId, Song> = {
  home: { bpm: 74, bars: THEME, key: 0, swing: 0.2, seed: 5 },
  cube: { bpm: 86, bars: THEME, key: 0, swing: 0.2, seed: 47 },
  fold: { bpm: 94, bars: FOLD, key: 0, swing: 0.14, seed: 63 },
  flat: { bpm: 80, bars: THEME, key: -2, swing: 0.22, seed: 12 },
  pic: { bpm: 82, bars: THEME, key: 3, swing: 0.22, seed: 31 },
};
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export class Sound {
  ctx: BaseAudioContext | null = null;
  private master!: GainNode; private music!: GainNode; private sfx!: GainNode; private duck!: GainNode;
  private rev!: GainNode; private echo!: GainNode; private padLp!: BiquadFilterNode; private noise!: AudioBuffer;
  private song: Song = SONGS.home; private id: TrackId = 'home';
  private step = 0; private next = 0;
  private intensity = 0; private level = 0;
  private lead!: GainNode; private chord: number[] = THEME[0].c;
  musicVol = 0.7; sfxVol = 0.8;

  /** 必須在使用者手勢內呼叫 */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      try { this.attach(new AC({ latencyHint: 'interactive' })); } catch { return; }
      window.setInterval(() => this.pump(), 60);
    }
    const c = this.ctx as AudioContext;
    if (c.state !== 'running') void c.resume().catch(() => {});
  }
  suspend() { const c = this.ctx as AudioContext | null; if (c?.state === 'running') void c.suspend(); }
  resume() { const c = this.ctx as AudioContext | null; if (c && c.state !== 'running') void c.resume().catch(() => {}); }

  attach(ctx: BaseAudioContext) {
    this.ctx = ctx;
    const g = (v: number, to?: AudioNode) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -10; lim.ratio.value = 8; lim.attack.value = 0.004; lim.release.value = 0.18; lim.knee.value = 8;
    lim.connect(ctx.destination);
    this.master = g(0.9, lim);
    this.duck = g(1, this.master);
    this.music = g(this.musicVol * 0.62, this.duck);
    this.lead = g(1, this.music);
    this.sfx = g(this.sfxVol, this.master);

    const len = Math.floor(ctx.sampleRate * 2.6), ir = ctx.createBuffer(2, len, ctx.sampleRate), r = rng(9);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { const u = i / len; lp += (r() * 2 - 1 - lp) * (0.55 - u * 0.45); d[i] = lp * (1 - u) ** 3.2; } }
    const conv = ctx.createConvolver(); conv.buffer = ir; conv.connect(this.master);
    this.rev = g(0.42, conv);

    const dl = ctx.createDelay(1.5), fb = g(0.34), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 2400;
    dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(this.music); lp.connect(this.rev);
    dl.delayTime.value = 0.5;
    this.echo = g(0.26, dl); this.delay = dl;

    this.padLp = ctx.createBiquadFilter(); this.padLp.type = 'lowpass'; this.padLp.frequency.value = 700; this.padLp.Q.value = 0.4;
    this.padLp.connect(this.music); const pr = g(0.5, this.rev); this.padLp.connect(pr);

    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = r() * 2 - 1;
    this.next = ctx.currentTime + 0.12;
    this.compose();
  }
  private delay!: DelayNode;

  volumes(music: number, sfx: number) {
    this.musicVol = music; this.sfxVol = sfx;
    if (!this.ctx) return;
    this.music.gain.setTargetAtTime(music * 0.62, this.ctx.currentTime, 0.08);
    this.sfx.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.03);
  }
  play(id: TrackId) { if (id === this.id) return; this.id = id; this.song = SONGS[id]; this.step = 0; this.intensity = 0; this.compose(); if (this.ctx) this.next = Math.max(this.next, this.ctx.currentTime + 0.25); }
  setIntensity(v: number) { this.level = v; }

  private compose() {
    this.chord = this.song.bars[0].c.map(n => n + this.song.key);
    if (this.ctx) this.delay.delayTime.setTargetAtTime((60 / this.song.bpm) * 0.75, this.ctx.currentTime, 0.05);
  }
  /** 當下和弦的第 i 個和弦音，由低往上爬 */
  private tone(i: number) {
    const pc = [...new Set(this.chord.map(n => n % 12))].sort((x, y) => x - y), out: number[] = [];
    for (let m = 64; out.length <= i; m++) if (pc.includes(m % 12)) out.push(m);
    return out[i];
  }

  /** 往前排程；離線算圖測試時傳入結束時間 */
  pump(until?: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (until === undefined) { if ((this.ctx as AudioContext).state !== 'running') return; if (this.next < now - 0.3) this.next = now + 0.05; }
    const end = until ?? now + 0.22, six = 60 / this.song.bpm / 4;
    while (this.next < end) {
      this.intensity += (this.level - this.intensity) * 0.06;
      const t = this.next + (this.step % 2 ? six * this.song.swing : 0);
      if (this.musicVol > 0.001) this.tick(this.step, t, six);
      this.step++; this.next += six;
    }
  }

  private tick(s: number, t: number, six: number) {
    const { bars, key, seed } = this.song, bar = Math.floor(s / 16), k = s % 16, B = bars[bar % 8], pass = Math.floor(bar / 8) % 4;
    const x = this.intensity, home = this.id === 'home', r = rng(seed * 977 + s * 13), ch = B.c.map(n => n + key);
    if (k === 0) {
      this.chord = ch;
      this.padLp.frequency.setTargetAtTime(520 + x * 800, t, 1.4);
      ch.forEach((n, i) => this.pad(n, t + i * 0.03, six * 16));
    }
    // 電鋼琴切分伴奏
    const comp = home ? [0] : x < 0.35 ? [0, 10] : bar % 2 ? [0, 6, 10] : [0, 7, 12];
    if (comp.includes(k)) ch.forEach((n, i) => this.keys(n + (n < 55 ? 12 : 0), t + i * 0.012, (k ? 0.034 : 0.05) * (0.9 + r() * 0.2), six * (k ? 3 : 6), (i - 1.5) * 0.25));
    // 旋律：第三遍休息，讓耳朵喘口氣
    const hit = B.m.find(m => m[0] === k);
    if (hit && pass !== 2 && (!home || k % 4 === 0 || r() > 0.5)) this.kalimba(hit[1] + key - (pass === 3 ? 12 : 0), t + r() * 0.006, k % 4 ? 0.14 : 0.18, 0.12, this.lead, 0.45);
    // 分散和弦在後半段補滿空隙
    if ((x > 0.5 || pass === 2) && k % 2 === 0 && !hit) this.kalimba(ch[[0, 2, 1, 3][(k >> 1) % 4]] + 12, t, 0.045 + r() * 0.015, k % 4 ? -0.55 : 0.55, this.music, 0.5);
    if (!home && (k === 0 || k === 10 || (k === 7 && bar % 2))) this.bass(B.b + key + (k === 7 ? 12 : 0), t, six * (k === 0 ? 6 : 4), 0.17 + 0.06 * x);
    if (x > 0.2) { if (k === 0 || k === 8 || (k === 11 && bar % 2)) this.kick(t, 0.26); if (k === 4 || k === 12) this.snare(t, 0.05 + x * 0.04); }
    if (x > 0.4 && k % 2 === 0) this.hat(t, (k % 4 === 2 ? 0.036 : 0.016) * (0.7 + r() * 0.5));
    if (x > 0.75 && k % 4 === 3) this.hat(t, 0.012);
    if (x > 0.2 && bar % 8 === 7 && k >= 13) this.snare(t, 0.03 + (k - 13) * 0.014);
  }

  // ── 音色 ──
  private env(peak: number, t: number, a: number, d: number, to: AudioNode) {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    g.connect(to); return g;
  }
  private osc(type: OscillatorType, f: number, t: number, end: number, to: AudioNode | AudioParam) {
    const o = this.ctx!.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t);
    o.connect(to as AudioNode); o.start(t); o.stop(end); return o;
  }
  private panned(p: number, to: AudioNode) { const c = this.ctx!; if (!c.createStereoPanner) return to; const n = c.createStereoPanner(); n.pan.value = p; n.connect(to); return n; }
  private pad(m: number, t: number, len: number) {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.055, t + len * 0.35); g.gain.setValueAtTime(0.055, t + len * 0.75); g.gain.linearRampToValueAtTime(0.0001, t + len * 1.25);
    g.connect(this.padLp);
    this.osc('sawtooth', hz(m), t, t + len * 1.3, g).detune.value = -7;
    this.osc('triangle', hz(m), t, t + len * 1.3, g).detune.value = 6;
  }
  private kalimba(m: number, t: number, v: number, pan: number, to: AudioNode, echo = 0) {
    const f = hz(m), out = this.panned(pan, to), g = this.env(v, t, 0.003, 1.1, out);
    const send = this.ctx!.createGain(); send.gain.value = echo; g.connect(send); send.connect(this.echo);
    const rs = this.ctx!.createGain(); rs.gain.value = 0.35; g.connect(rs); rs.connect(this.rev);
    const o = this.osc('sine', f, t, t + 1.2, g);
    const mg = this.env(f * 1.1, t, 0.001, 0.09, o.frequency as unknown as AudioNode); this.osc('sine', f * 3.01, t, t + 0.14, mg);
    const h = this.env(v * 0.16, t, 0.002, 0.28, out); this.osc('sine', f * 5.4, t, t + 0.32, h);
  }
  private bass(m: number, t: number, d: number, v: number) { const g = this.env(v, t, 0.012, d, this.music); this.osc('sine', hz(m), t, t + d + 0.05, g); const h = this.env(v * 0.3, t, 0.01, d * 0.6, this.music); this.osc('triangle', hz(m + 12), t, t + d, h); }
  private keys(m: number, t: number, v: number, d: number, pan: number) {
    const f = hz(m), g = this.env(v, t, 0.006, d + 0.5, this.panned(pan, this.music)), o = this.osc('sine', f, t, t + d + 0.55, g);
    this.osc('sine', f, t, t + d + 0.55, this.env(f * 1.3, t, 0.002, 0.35, o.frequency as unknown as AudioNode));
    const s = this.ctx!.createGain(); s.gain.value = 0.3; g.connect(s); s.connect(this.rev);
  }
  private snare(t: number, v: number) { this.nz(t, 0.13, v, 'bandpass', 2300, 0.6, this.music); this.osc('triangle', 190, t, t + 0.09, this.env(v * 0.9, t, 0.001, 0.07, this.music)); }
  private kick(t: number, v: number) { const g = this.env(v, t, 0.002, 0.24, this.music), o = this.osc('sine', 118, t, t + 0.28, g); o.frequency.exponentialRampToValueAtTime(44, t + 0.12); }
  private nz(t: number, d: number, v: number, type: BiquadFilterType, f: number, q: number, to: AudioNode, a = 0.001) {
    const s = this.ctx!.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const b = this.ctx!.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, t); b.Q.value = q;
    s.connect(b); b.connect(this.env(v, t, a, d, to)); s.start(t, (t * 7.3) % 0.8); s.stop(t + a + d + 0.05); return b;
  }
  private hat(t: number, v: number) { this.nz(t, 0.045, v, 'highpass', 7800, 0.5, this.music); }

  // ── 音效 ──
  private get ok() { return !!this.ctx && this.sfxVol > 0.001; }
  private get now() { return this.ctx!.currentTime + 0.001; }
  press() { if (this.ok) this.nz(this.now, 0.018, 0.12, 'bandpass', 3200, 1.4, this.sfx); }
  ui() { if (this.ok) this.kalimba(this.tone(3), this.now, 0.12, 0, this.sfx); }
  fly(combo: number, long: number, pan = 0, t = this.ok ? this.now : 0) {
    if (!this.ok) return;
    const up = Math.min(combo - 1, 6) + (combo > 7 ? [1, 2, 1, 0][(combo - 8) % 4] : 0);
    this.kalimba(this.tone(up), t, 0.3, pan * 0.5, this.sfx, 0.6);
    if (combo >= 4) this.kalimba(this.tone(up - 2), t + 0.012, 0.12, -pan * 0.5, this.sfx, 0.4);
    // 玩家出手時配樂旋律退後，換玩家當主旋律
    this.lead.gain.cancelScheduledValues(t); this.lead.gain.setTargetAtTime(0.3, t, 0.03); this.lead.gain.setTargetAtTime(1, t + 0.7, 0.5);
    const d = 0.2 + Math.min(long, 12) * 0.025, b = this.nz(t, d, 0.13, 'bandpass', 700, 0.8, this.panned(pan, this.sfx), 0.05);
    b.frequency.exponentialRampToValueAtTime(5200, t + d);
  }
  hit() {
    if (!this.ok) return; const t = this.now;
    const o = this.osc('sine', 190, t, t + 0.3, this.env(0.5, t, 0.002, 0.24, this.sfx)); o.frequency.exponentialRampToValueAtTime(58, t + 0.14);
    this.nz(t, 0.07, 0.3, 'lowpass', 900, 0.8, this.sfx);
    this.osc('square', 98, t, t + 0.16, this.env(0.045, t, 0.002, 0.14, this.sfx));
    this.duck.gain.cancelScheduledValues(t); this.duck.gain.setTargetAtTime(0.35, t, 0.02); this.duck.gain.setTargetAtTime(1, t + 0.18, 0.35);
  }
  locked() { if (!this.ok) return; const t = this.now; for (const d of [0, 0.07]) this.osc('triangle', d ? 1180 : 1480, t + d, t + d + 0.07, this.env(0.12, t + d, 0.001, 0.05, this.sfx)); }
  unlockChime() { if (!this.ok) return; const t = this.now; [3, 5, 6].forEach((n, i) => this.kalimba(this.tone(n), t + 0.08 + i * 0.055, 0.13, 0, this.sfx, 0.4)); }
  win() { if (!this.ok) return; const t = this.now + 0.05; [0, 1, 2, 3, 4, 7].forEach((n, i) => this.kalimba(this.tone(n), t + i * 0.075, 0.24, (i / 5 - 0.5) * 0.8, this.sfx, 0.8)); this.nz(t, 0.9, 0.05, 'highpass', 6000, 0.4, this.sfx, 0.3); }
  star(i: number) { if (this.ok) this.kalimba(this.tone(3 + i), this.now, 0.24, (i - 1) * 0.4, this.sfx, 0.6); }
  lose() { if (!this.ok) return; const t = this.now; [5, 3, 1, 0].forEach((n, i) => this.kalimba(this.tone(n), t + i * 0.14, 0.2, 0, this.sfx, 0.6)); }
}
