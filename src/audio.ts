// 全程序化音訊：沒有任何音檔。
// 配樂分層隨清盤進度疊加；每支箭離弦的音高沿著當下和弦所屬的五聲音階往上爬，
// 所以連續解題時，玩家其實是在幫配樂彈主旋律。

import { rng } from './core/rng.ts';

export type TrackId = 'home' | 'flat' | 'pic' | 'cube' | 'fold';
interface Song { bpm: number; chords: number[][]; bass: number[]; scale: number[]; root: number; swing: number; seed: number }

const MAJ = [0, 2, 4, 7, 9], MIN = [0, 3, 5, 7, 10];
const SONGS: Record<TrackId, Song> = {
  home: { bpm: 72, chords: [[53, 60, 64, 67], [52, 59, 62, 67], [50, 57, 60, 65], [48, 55, 59, 64]], bass: [41, 40, 38, 36], scale: MAJ, root: 60, swing: 0.12, seed: 5 },
  flat: { bpm: 80, chords: [[53, 60, 64, 67], [55, 59, 62, 69], [52, 59, 62, 67], [57, 60, 64, 67]], bass: [41, 43, 40, 45], scale: MAJ, root: 60, swing: 0.14, seed: 12 },
  pic: { bpm: 84, chords: [[55, 59, 62, 66], [52, 59, 62, 66], [48, 55, 59, 64], [50, 57, 60, 66]], bass: [43, 40, 36, 38], scale: MAJ, root: 55, swing: 0.16, seed: 31 },
  cube: { bpm: 90, chords: [[51, 58, 62, 65], [48, 55, 58, 62], [56, 60, 63, 67], [53, 58, 62, 65]], bass: [39, 36, 44, 46], scale: MAJ, root: 63, swing: 0.1, seed: 47 },
  fold: { bpm: 96, chords: [[50, 57, 60, 64], [55, 59, 62, 65], [58, 62, 65, 69], [57, 60, 64, 67]], bass: [38, 43, 46, 45], scale: MIN, root: 62, swing: 0.08, seed: 63 },
};
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export class Sound {
  ctx: BaseAudioContext | null = null;
  private master!: GainNode; private music!: GainNode; private sfx!: GainNode; private duck!: GainNode;
  private rev!: GainNode; private echo!: GainNode; private padLp!: BiquadFilterNode; private noise!: AudioBuffer;
  private song: Song = SONGS.home; private id: TrackId = 'home';
  private step = 0; private next = 0;
  private intensity = 0; private level = 0;
  private motif: (number | null)[] = [];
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
    const r = rng(this.song.seed + Math.floor(this.step / 128) * 101);
    const line = (dens: number) => {
      let deg = 5 + ((r() * 3) | 0);
      return Array.from({ length: 16 }, (_, i) => {
        const strong = i % 4 === 0 ? 0.35 : i % 2 === 0 ? 0.12 : -0.22;
        if (r() > dens + strong) return null;
        deg = Math.max(3, Math.min(11, deg + (((r() * 5) | 0) - 2)));
        return deg;
      });
    };
    const a = line(0.4), b = line(0.5), c = line(0.34);
    this.motif = [...a, ...b, ...a, ...c];
    if (this.ctx) this.delay.delayTime.setTargetAtTime((60 / this.song.bpm) * 0.75, this.ctx.currentTime, 0.05);
  }
  private note(deg: number) { const { scale, root } = this.song; return root + 12 * Math.floor(deg / 5) + scale[((deg % 5) + 5) % 5] - 12; }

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
      if (this.step % 128 === 0) this.compose();
    }
  }

  private tick(s: number, t: number, six: number) {
    const bar = Math.floor(s / 16), k = s % 16, ci = bar % 4, x = this.intensity, home = this.id === 'home';
    const r = rng(this.song.seed * 977 + s * 13);
    if (k === 0) {
      this.padLp.frequency.setTargetAtTime(560 + x * 900 + (bar % 8) * 40, t, 1.4);
      this.song.chords[ci].forEach((n, i) => this.pad(n + (i === 0 ? 0 : 0), t + i * 0.03, six * 16));
    }
    const deg = this.motif[s % 64];
    if (deg !== null && deg !== undefined && (home ? k % 2 === 0 : true)) this.kalimba(this.note(deg), t + r() * 0.008, 0.1 + (k % 4 === 0 ? 0.05 : 0) + r() * 0.025, (r() - 0.5) * 0.7, this.music, 0.5);
    if (x > 0.12 && (k === 0 || k === 10 || (k === 7 && r() > 0.5))) this.bass(this.song.bass[ci] + (k === 7 ? 12 : 0), t, six * (k === 0 ? 7 : 4), 0.2 * Math.min(1, 0.5 + x));
    if (x > 0.3) { if (k === 0 || k === 8 || (k === 11 && bar % 2)) this.kick(t, 0.3); if (k === 4 || k === 12) this.rim(t, 0.09); }
    if (x > 0.45 && k % 2 === 0) this.hat(t, (k % 4 === 2 ? 0.05 : 0.024) * (0.7 + r() * 0.5));
    if (x > 0.62 && k % 4 === 2) { const c = this.song.chords[ci]; this.kalimba(c[(s >> 2) % 4] + 24, t, 0.05, k < 8 ? -0.6 : 0.6, this.music, 0.8); }
    if (x > 0.8 && k % 2 === 1) this.hat(t, 0.014);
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
  private kick(t: number, v: number) { const g = this.env(v, t, 0.002, 0.24, this.music), o = this.osc('sine', 118, t, t + 0.28, g); o.frequency.exponentialRampToValueAtTime(44, t + 0.12); }
  private nz(t: number, d: number, v: number, type: BiquadFilterType, f: number, q: number, to: AudioNode, a = 0.001) {
    const s = this.ctx!.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const b = this.ctx!.createBiquadFilter(); b.type = type; b.frequency.setValueAtTime(f, t); b.Q.value = q;
    s.connect(b); b.connect(this.env(v, t, a, d, to)); s.start(t, (t * 7.3) % 0.8); s.stop(t + a + d + 0.05); return b;
  }
  private hat(t: number, v: number) { this.nz(t, 0.045, v, 'highpass', 7800, 0.5, this.music); }
  private rim(t: number, v: number) { this.nz(t, 0.05, v, 'bandpass', 1900, 2.5, this.music); this.osc('triangle', 420, t, t + 0.05, this.env(v * 0.7, t, 0.001, 0.04, this.music)); }

  // ── 音效 ──
  private get ok() { return !!this.ctx && this.sfxVol > 0.001; }
  private get now() { return this.ctx!.currentTime + 0.001; }
  press() { if (this.ok) this.nz(this.now, 0.018, 0.12, 'bandpass', 3200, 1.4, this.sfx); }
  ui() { if (this.ok) this.kalimba(this.note(7), this.now, 0.12, 0, this.sfx); }
  fly(combo: number, long: number, pan = 0, t = this.ok ? this.now : 0) {
    if (!this.ok) return;
    const up = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 9, 8, 10][Math.min(combo - 1, 10) + (combo > 11 ? (combo - 11) % 4 : 0)];
    this.kalimba(this.note(6 + up), t, 0.32, pan * 0.5, this.sfx, 0.7);
    if (combo >= 4) this.kalimba(this.note(6 + up - 2), t + 0.012, 0.13, -pan * 0.5, this.sfx, 0.5);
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
  unlockChime() { if (!this.ok) return; const t = this.now; [8, 10, 12].forEach((n, i) => this.kalimba(this.note(n), t + 0.08 + i * 0.055, 0.13, 0, this.sfx, 0.4)); }
  win() { if (!this.ok) return; const t = this.now + 0.05; [3, 5, 7, 8, 10, 13].forEach((n, i) => this.kalimba(this.note(n), t + i * 0.075, 0.24, (i / 5 - 0.5) * 0.8, this.sfx, 0.8)); this.nz(t, 0.9, 0.05, 'highpass', 6000, 0.4, this.sfx, 0.3); }
  star(i: number) { if (this.ok) this.kalimba(this.note(8 + i * 2), this.now, 0.24, (i - 1) * 0.4, this.sfx, 0.6); }
  lose() { if (!this.ok) return; const t = this.now; [6, 4, 2, 0].forEach((n, i) => this.kalimba(this.note(n), t + i * 0.14, 0.2, 0, this.sfx, 0.6)); }
}
