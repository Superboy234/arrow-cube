// README 的短循環：每段 3～5 秒，頭尾用一小段疊化接起來。鏡頭在頭尾要回到同一個角度。
(function (root) {
  const F = root.FILM ?? require('./shots.cjs'), { H, Y, P, ease, mix, out } = F, sway = u => Math.sin(u * 2 * Math.PI);
  const near = [0.03, 0.03], boss = 'free-cube-2-2o-32';
  const LOOPS = [
    { id: 'l-tap', file: 'play', len: 3.8, theme: 'harbor', ref: 'free-cube-1-q7-0', hud: '', plain: near,
      cue: () => [[0.25, () => { film.i = H.nice(); game.stage.setHold({ i: film.i, blocked: -1 }); }], [0.95, () => { game.stage.setHold(null); H.go(film.i); }], [1.75, H.go], [2.45, H.go]], cam: (t, u) => ({ yaw: Y + 0.06 * sway(u), pitch: P, zoom: 1 }) },
    { id: 'l-fold', file: 'fold', len: 3.8, theme: 'market', ref: 'free-fold-1-mi-0', hud: '', plain: near, cue: () => H.folds([0.4, 1.3, 2.1, 2.7]), cam: (t, u) => ({ yaw: Y + 0.06 * sway(u), pitch: P, zoom: 1 }) },
    { id: 'l-combo', file: 'combo', len: 4.4, theme: 'persimmon', ref: 'free-cube-1-n4-0', hud: 'cb', plain: [0.13, 0.03], set: () => { game.g.hits = 0; },
      cue: () => { const n = H.left().length; return H.left().map((_, k) => [0.35 + 3.1 * (k / n) ** 0.75, () => H.go()]); }, cam: (t, u) => t > 3.5 ? null : ({ yaw: Y + 0.5 * ease(t / 3.4), pitch: P, zoom: 1 }) },
    { id: 'l-boss', file: 'counter', len: 3.8, theme: 'harbor', ref: boss, hud: '', plain: [0.05, 0.05], set: F.SHOTS.find(s => s.id === 'mark').set,
      cue: () => { const a = game.g.atk; if (a) a.t = Math.max(0, a.dur - 1.9); return [[1.75, () => { const i = game.g.atk?.ids[0]; if (i !== undefined) H.go(i); }]]; }, cam: (t, u) => ({ yaw: Y - 0.05, pitch: P - 0.06, zoom: 1.02 + 0.06 * (t < 1.75 ? ease(t / 1.75) : 1 - out((t - 1.75) * 2)) }) },
    { id: 'l-core', file: 'core', len: 4.4, theme: 'harbor', ref: boss, hud: '', plain: [0.05, 0.05], bpm: 1, set: F.SHOTS.find(s => s.id === 'core').set,
      cue: () => [[0, () => { game.g.pos = 0; }], ...[1, 2, 3].map(b => [b * F.beatB * 4 * 0.8, () => film.strike()])], rate: t => t < 3.33 ? 1 : 0.7, cam: () => null },
  ];
  let at = 100; for (const l of LOOPS) { l.at = at; l.to = at + l.len; l.loop = 1; at += 10; F.SHOTS.push(l); }
  F.LOOPS = LOOPS; if (typeof module !== 'undefined') module.exports = F;
})(typeof window === 'undefined' ? { FILM: undefined } : window);
