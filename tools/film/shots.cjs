// 分鏡。這個檔同時給 Node（算時間）與遊戲頁面（實際演出）使用。
// 時間以小節與拍為單位，所以剪接點一定落在拍子上；換曲子只要改 SONGS。
(function (root) {
  const SONGS = { o: { id: 'orbit', bpm: 64, bars: 3 }, k: { id: 'skyline', bpm: 128, bars: 6 }, b: { id: 'boss', bpm: 174, bars: 12 }, c: { id: 'home', bpm: 74, bars: 0 } };
  const beatOf = k => 60 / SONGS[k].bpm, span = k => beatOf(k) * 4 * SONGS[k].bars, HUSH = 0.6; // HUSH：Boss 登場前全黑無聲的秒數
  const TK = span('o'), TX = TK + span('k'), TB = TX + HUSH, TC = TB + span('b'), END = TC + 5.2, beatB = beatOf('b');
  const at = (t0, k) => (bar, beat = 0) => t0 + (bar * 4 + beat) * beatOf(k), O = at(0, 'o'), K = at(TK, 'k'), B = at(TB, 'b');
  /** 每段配樂從哪裡開始：[開始秒數, 曲子]，畫面上的拍子也照這張表 */
  const PARTS = [[0, 'o'], [TK, 'k'], [TB, 'b'], [TC, 'c']];
  const beatAt = t => { let p = PARTS[0]; for (const x of PARTS) if (t >= x[0] - 1e-6) p = x; return { beat: (t - p[0]) / beatOf(p[1]), bpm: SONGS[p[1]].bpm }; };
  /** 換歌點、編曲層次（0..1）、音量 [秒, 配樂, 音效]：登場前與最後一擊之前把音樂抽掉，重拳才有重量 */
  const MUSIC = {
    cuts: [[0, 'o', 0.1], [TK, 'k', 0.55], [TB, 'b', 0.6], [TC, 'c', 0]],
    level: [[0, 0.1], [O(2), 0.3], [TK, 0.6], [K(2), 0.8], [K(4), 1], [TB, 0.6], [B(2), 0.85], [B(5), 1], [TC, 0]],
    volume: [[O(2, 3.4), 0], [TK - 0.1, 0.8], [TX - 0.05, 0, 0], [TB - 0.1, 0.8], [B(10, 1.5), 0], [TC, 0.7]],
  };
  /** 加重的重拳 [秒, 疊幾下]：用遊戲自己的撞擊音效 */
  MUSIC.hits = [[TB, 2], [B(11), 4]];
  // ── 以下在頁面裡執行 ──
  const mix = (a, b, u) => a + (b - a) * u, cl = u => Math.max(0, Math.min(1, u)), ease = u => { u = cl(u); return u * u * (3 - 2 * u); }, out = u => 1 - (1 - cl(u)) ** 3;
  const Y = -0.68, P = 0.56; // 遊戲預設視角
  const H = {
    sees: i => game.g.level.arrows[i].cells.every(c => game.stage.project(c).front),
    left: () => game.g.level.arrows.map((_, i) => i).filter(i => !game.g.gone.has(i)),
    /** 能走、整支看得到、靠近畫面中央的箭；沒有就用提示會選的那支 */
    nice() {
      const c = game.stage.worldToScreen([0, 0, 0]); let best = -1, bd = 1e9;
      for (const i of H.left()) if (game.isFree(i) && H.sees(i) && !H.keep?.includes(i)) { const a = game.g.level.arrows[i].cells, p = game.stage.project(a[a.length - 1]), d = Math.hypot(p.x - c.x, p.y - c.y) - a.length * 12; if (d < bd) { bd = d; best = i; } }
      return best < 0 ? game.bestFree() : best;
    },
    /** 特寫用：能走、而且箭頭最靠近畫面正中央的那支 */
    center() { const d = i => { const a = game.g.level.arrows[i].cells, p = game.stage.project(a[a.length - 1]); return p.front ? Math.hypot(p.x - innerWidth / 2, p.y - innerHeight / 2) : 1e9; }; return H.left().filter(i => game.isFree(i)).sort((a, b) => d(a) - d(b))[0]; },
    go(i = H.nice()) { if (i >= 0) game.tap(i); return i; },
    /** 一路放到剩 n 支，不播動畫也不出聲（開拍前的準備） */
    async trim(n) { film.mute = true; for (let k = 0; k < 400 && H.left().length > n; k++) { const i = game.bestFree(); if (i < 0) break; game.g.stun = 99; game.fire(i); } await film.warm(3.5); film.mute = false; game.g.hits = 0; },
    /** 要讓 ids 全部離開的出手順序（擋路的先走） */
    order(ids) {
      const g = game.g, L = g.level, sg = new Set(g.gone), so = g.occ.slice(), sf = g.faces.slice(), list = [];
      const drop = i => { g.gone.add(i); for (const c of L.arrows[i].cells) g.occ[c] = -1; for (const f of new Set(L.arrows[i].cells.map(c => (L.topo.lay?.[c] ?? 0) * 6 + L.topo.nor[c]))) g.faces[f]--; list.push(i); };
      const go = (i, d = 0) => { if (g.gone.has(i) || d > 60) return; for (const k of L.need?.[i] ?? []) go(k, d + 1); for (let b, n = 0; (b = game.blocker(i)) && n++ < 60 && b.by >= 0;) { if (g.gone.has(b.by)) break; go(b.by, d + 1); if (!g.gone.has(b.by)) break; } if (!game.blocker(i) && !g.gone.has(i)) drop(i); };
      ids.forEach(i => go(i));
      g.gone.clear(); sg.forEach(i => g.gone.add(i)); g.occ.set(so); sf.forEach((v, i) => (g.faces[i] = v)); return list;
    },
    /** 翻稜：挑翻過看得見的稜線、整條路線都在正面的箭 */
    folds(times) {
      const used = new Set(), pick = () => { const L = game.g.level, n = L.topo.nor; let best = -1, bs = -1e9; for (const i of H.left()) { if (used.has(i) || !game.isFree(i)) continue; const all = [...L.arrows[i].cells, ...L.rays[i]], seen = all.filter(c => game.stage.project(c).front), s = (new Set(seen.map(c => n[c])).size > 1 ? 20 : 0) + seen.length - (all.length - seen.length) * 4; if (s > bs) { bs = s; best = i; } } used.add(best); return best; };
      return times.map(t => [t, () => H.go(pick())]);
    },
    onFace: (f, lay = 0) => H.left().filter(i => game.g.level.arrows[i].cells.some(c => (game.g.level.topo.lay?.[c] ?? 0) === lay && game.g.level.topo.nor[c] === f)),
  };
  const boss = 'free-cube-2-2o-32';
  /*  id、起訖、主題、關卡。lens：特寫倍率，畫面仍是原生解析度；blur：上下景深
      set()：開拍前準備；cue：[秒（從鏡頭開始算）, 動作]；cam(t,u)：鏡頭；rate(t)：播放速度
      fade：[淡入秒數, 淡出秒數]；black：從第幾秒開始全黑 */
  const macro = (id, a, b, theme, ref, y0, y1, p0, p1, more = {}) => ({ id, at: a, to: b, theme, ref, hud: '', lens: 1.6, blur: 1, cam: (t, u) => ({ yaw: Y + mix(y0, y1, u), pitch: mix(p0, p1, u), zoom: 1.6 }), ...more });
  const quick = (id, k, theme, ref, dy) => ({ id, at: K(2, k * 2), to: K(2, k * 2 + 2), theme, ref, hud: '', cue: () => [[0.02, () => H.go(H.special(id))], [beatOf('k'), () => H.go()]],
    cam: (t, u) => id === 'pic' ? { zoom: 1.05 + 0.1 * u } : { yaw: Y + dy * (1 - u * 0.9), pitch: P - 0.1, zoom: 1.18 + 0.1 * u } });
  const q7 = 'free-cube-2-q7-0', lairSet = async () => { film.mute = true; while (H.left().length > 2) game.fire(game.bestFree()); await film.warm(3); H.order(H.left()).forEach(i => game.fire(i)); while (!game.g.core) await film.warm(1 / 60); film.mute = false; };
  const SHOTS = [
    // 一、安靜：貼著箭身慢慢滑過去，三個世界
    macro('m1', 0, O(1), 'harbor', q7, -0.5, -0.2, 0.1, 0.24, { fade: [1.6, 0.35] }),
    macro('m2', O(1), O(1, 2), 'ink', 'free-cube-1-e1-0', 0.62, 0.3, 0.5, 0.4, { fade: [0.35, 0.3] }),
    macro('m3', O(1, 2), O(2), 'persimmon', 'free-cube-1-c5-0', -0.45, -0.12, 0.16, 0.3, { fade: [0.35, 0.3] }),
    // 第一支箭：慢動作離開，畫面收黑
    macro('first', O(2), O(3), 'harbor', q7, 0.1, 0.24, 1.02, 0.86, { fade: [0.3, 0], black: O(2, 3.4) - O(2), lens: 1.25,
      cue: () => { const i = H.center(); return [[0.7, () => game.stage.setHold({ i, blocked: -1 })], [1.5, () => { game.stage.setHold(null); H.go(i); }], [O(2, 3.4) - O(2), () => game.sound.thud(1)]]; }, rate: t => t < 1.5 ? 1 : 0.3 }),
    // 二、動起來：撞上、讓路、翻稜，切得越來越快
    { id: 'block', at: K(0), to: K(1), theme: 'harbor', ref: q7, hud: '',
      set: async () => { film.mute = true; H.keep = H.stuck(); for (let k = 0; k < 3; k++) H.go(); await film.warm(2); film.mute = false; },
      cue: () => { const [i, j] = H.keep; return [[0.02, () => H.go(i)], [K(0, 2) - TK, () => H.go(j)], [K(0, 3) - TK, () => H.go(i)]]; }, cam: (t, u) => ({ yaw: Y + 0.14 - 0.2 * u, pitch: P - 0.02, zoom: 1.32 - 0.14 * out(u) }) },
    { id: 'fold', at: K(1), to: K(2), theme: 'market', ref: 'free-fold-1-mi-0', hud: '', cue: () => H.folds([0, 1, 2, 2.5, 3].map(b => Math.max(0.02, b * beatOf('k')))), cam: (t, u) => ({ yaw: Y + 0.2 - 0.3 * u, pitch: P - 0.06, zoom: 1.12 + 0.08 * u }) },
    quick('pair', 0, 'persimmon', 'free-cube-1-c5-2', 0.3), quick('turn', 1, 'morning', 'free-cube-1-d2-4', -0.3), quick('lock', 2, 'ink', 'free-cube-1-e1-1', 0.3), quick('pic', 3, 'morning', 'free-pic-3-a8-0', 0),
    { id: 'combo', at: K(4), to: TB, theme: 'market', ref: 'free-cube-2-n4-0', hud: 'cb', nostamp: 1, black: TX - K(4),
      cue: () => { const n = H.left().length, T = [], q = beatOf('k'); for (let b = 0; b < 4; b++) T.push(b * q); const r = n - 4; for (let k = 0; k < r; k++) T.push(mix(4 * q, 7.2 * q, (k / (r - 1)) ** 0.75)); return T.map(t => [Math.max(0.02, t), () => H.go()]); },
      cam: (t, u) => t > beatOf('k') * 7.3 ? null : ({ yaw: Y - 0.35 + 1.5 * u * u, pitch: P - 0.1 + 0.1 * Math.sin(u * 3), zoom: 1 + 0.16 * ease(u) }) },
    // 三、Boss
    { id: 'enter', at: B(0), to: B(2), theme: 'harbor', ref: boss, hud: '', fade: [0.9, 0], cue: () => [[0, () => game.sound.thud(1)]],
      cam: (t, u) => ({ yaw: Y - 0.55 + 0.45 * u, pitch: 0.06 + 0.3 * ease(u), zoom: mix(1.6, 1.06, ease(u)) }) },
    { id: 'smash', at: B(2), to: B(5), theme: 'harbor', ref: boss, hud: 'hp cb', nostamp: 1, calmBoss: 1,
      cue: () => { const T = [], one = H.order(H.onFace(4)), hit = B(1) - TB, put = (ids, a, b) => ids.forEach((i, k) => T.push([a + (b - a) * (ids.length > 1 ? k / (ids.length - 1) : 1), () => H.go(i)]));
        const two = H.order([...one, ...H.onFace(2)]).filter(i => !one.includes(i)); put(one, 0.02, hit - 0.42); put(two, hit + 0.12, B(2) - TB - 0.42); return T; },
      cam: (t, u) => ({ yaw: Y + 0.26 - 0.36 * u, pitch: P - 0.16 + 0.16 * u, zoom: 1.02 + 0.1 * u }) },
    { id: 'mark', room: 1, at: B(5), to: B(7), theme: 'harbor', ref: boss, hud: 'hp cb',
      set: async () => { film.mute = true; for (const i of H.order([...H.onFace(4), ...H.onFace(2)])) { game.g.stun = 99; game.fire(i); } await film.warm(3.5); film.mute = false; Object.assign(game.g, { stun: 0, turn: 0, hits: 0, charge: 0.9999 }); await film.warm(0.05); },
      cue: () => { const hit = B(1) - TB, a = game.g.atk; if (a) a.t = Math.max(0, a.dur - hit - 0.12); return [[hit, () => { const i = game.g.atk?.ids[0]; if (i !== undefined) H.go(i); }]]; },
      cam: (t, u) => ({ yaw: Y - 0.1 + 0.16 * u, pitch: P - 0.06, zoom: 1 + (t < B(1) - TB ? 0.12 * ease(t / (B(1) - TB)) : 0.12 - 0.1 * out((t - B(1) + TB) * 3)) }) },
    { id: 'crack', at: B(7), to: B(8), theme: 'harbor', ref: boss, hud: 'hp cb', calmBoss: 1, set: () => H.trim(11),
      cue: () => H.order(H.left()).slice(0, 9).map((i, k) => [0.02 + k * beatB / 2, () => H.go(i)]), cam: (t, u) => ({ yaw: Y + 0.3 - 0.4 * u, pitch: P, zoom: 1.1 + 0.2 * u }) },
    { id: 'core', at: B(8), to: B(12), theme: 'harbor', ref: boss, hud: 'hp', calmBoss: 1,
      set: async () => { await lairSet(); game.g.hits = 27; game.g.lastFly = performance.now(); document.querySelector('#cb').innerHTML = ''; },
      cue: () => [[0, () => { game.g.pos = 0; }], ...[1, 2, 3].map(b => [B(b) - TB, () => film.strike()])], fade: [0, 0.5],
      rate: t => t < B(3) - TB + 0.02 ? 1 : mix(0.3, 0.7, ease((t - B(3) + TB) / 1.3)),
      cam: (t, u) => t > B(1) - TB ? null : ({ yaw: Y + 0.1 * u, pitch: P - 0.1, zoom: 1.12 }) },
    // 片名落在日蝕正中央
    { id: 'title', at: TC, to: END, theme: 'harbor', ref: boss, hud: '', title: 1, fade: [0.8, 0], calmBoss: 1,
      set: async () => { await lairSet(); film.mute = true; for (let k = 0; k < 3; k++) { game.g.pos = 4; film.strike(); await film.warm(0.1); } await film.warm(4); film.mute = false; }, cam: () => null },
  ];
  /** 特殊玩法要示範的那支：連動挑有鎖鏈的、彎道挑會轉彎的、鑰匙挑帶鑰匙的 */
  H.special = id => {
    const g = game.g, L = g.level, ok = H.left().filter(i => game.isFree(i)), v = i => (H.sees(i) ? 10 : 0) + L.arrows[i].cells.length;
    const f = { pair: i => L.arrows[i].link >= 0 && H.sees(L.arrows[i].link), turn: i => L.rays[i].some(c => L.topo.bend[c] >= 0 && game.stage.project(c).front), lock: i => L.arrows.some(a => a.key === i) }[id];
    const c = f ? ok.filter(f) : []; return (c.length ? c : ok).sort((a, b) => v(b) - v(a))[0] ?? -1;
  };
  /** 被擋住、而擋路的那支現在就能走：示範規則用 */
  H.stuck = () => {
    let best = [-1, -1], bs = -1; const g = game.g, len = i => g.level.arrows[i].cells.length;
    for (const i of H.left()) { const b = game.blocker(i); if (!b || !H.sees(i) || !H.sees(b.by) || !game.isFree(b.by)) continue;
      if (g.level.rays[i].some(c => g.occ[c] >= 0 && g.occ[c] !== b.by && g.occ[c] !== i)) continue; // 還有第二支擋著
      const s = 10 - Math.abs(b.k - 1) * 2 + Math.min(6, len(i)); if (s > bs) { bs = s; best = [i, b.by]; } }
    return best;
  };
  const api = { SONGS, SHOTS, MUSIC, H, END, TB, TC, B, beatAt, beatB, ease, mix, out, Y, P };
  if (typeof module !== 'undefined') module.exports = api; else root.FILM = api;
})(typeof window === 'undefined' ? globalThis : window);
