// 分鏡。這個檔同時給 Node（算時間）與遊戲頁面（實際演出）使用。
// 時間以小節與拍為單位，所以剪接點一定落在拍子上；換曲子只要改 SONGS。
(function (root) {
  const SONGS = { a: { id: 'skyline', bpm: 128, bars: 12 }, b: { id: 'boss', bpm: 174, bars: 12 }, c: { id: 'home', bpm: 74, bars: 0 } };
  const beatA = 60 / SONGS.a.bpm, beatB = 60 / SONGS.b.bpm, TB = beatA * 4 * SONGS.a.bars, TC = TB + beatB * 4 * SONGS.b.bars, END = TC + 5.6;
  const A = (bar, beat = 0) => (bar * 4 + beat) * beatA, B = (bar, beat = 0) => TB + (bar * 4 + beat) * beatB;
  /** 配樂的換歌點與編曲層次 [時間, 0..1]：由疏到滿 */
  const MUSIC = {
    cuts: [[0, 'a', 0.02], [TB, 'b', 0.55], [TC, 'c', 0]],
    level: [[0, 0.02], [A(2), 0.22], [A(4), 0.45], [A(6), 0.62], [A(8), 0.8], [A(10), 1], [TB, 0.55], [B(2), 0.8], [B(5), 0.9], [B(7), 1], [TC, 0]],
  };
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
  /*  id、起訖、主題、關卡；still 是正方形／直式構圖時方塊佔位；
      set()：開拍前準備；cue：[秒（從鏡頭開始算）, 動作]；cam(t,u)：鏡頭；rate(t)：播放速度；cap：字卡 */
  const SHOTS = [
    { id: 'open', at: 0, to: A(1, 2), theme: 'harbor', ref: 'free-cube-2-q7-0', hud: '', cap: [['六個面，', 0.3], ['都是箭。', A(0, 2)]], close: 1,
      cam: (t, u) => ({ yaw: Y - 0.42 + 0.34 * u, pitch: 0.3 + 0.12 * u, zoom: 1.6 - 0.1 * u }) },
    { id: 'tap', at: A(1, 2), to: A(3), theme: 'harbor', ref: 'free-cube-2-q7-0', hud: '', cap: [['點一下，', 0.05], ['它就飛走。', A(0, 2)]],
      cue: () => { H.keep = H.stuck(); const i = H.nice(); return [[0.05, () => game.stage.setHold({ i, blocked: -1 })], [A(0, 2), () => { game.stage.setHold(null); H.go(i); }], [A(0, 4), () => H.go()], [A(0, 5), () => H.go()]]; },
      cam: (t, u) => ({ yaw: Y - 0.08 + 0.12 * ease(u), pitch: P - 0.14 + 0.14 * out(u * 1.4), zoom: mix(1.32, 1.04, out(u * 1.3)) }) },
    { id: 'block', at: A(3), to: A(4, 2), theme: 'harbor', ref: 'free-cube-2-q7-0', hud: '', cap: [['被擋住了，', 0.05], ['先放前面的。', A(0, 2)]],
      set: async () => { film.mute = true; H.keep = H.stuck(); for (let k = 0; k < 3; k++) H.go(); await film.warm(2); film.mute = false; }, // 接續上一個鏡頭放走的三支
      cue: () => { const [i, j] = H.keep; return [[0.02, () => H.go(i)], [A(0, 2), () => H.go(j)], [A(0, 4), () => H.go(i)]]; },
      cam: (t, u) => ({ yaw: Y + 0.04 + 0.08 * u, pitch: P, zoom: 1.04 + 0.08 * ease(u) }) },
    { id: 'fold', at: A(4, 2), to: A(6), theme: 'market', ref: 'free-fold-1-mi-0', hud: '', cap: [['碰到邊，', 0.05], ['就翻過去。', A(0, 2)]],
      cue: () => H.folds([0, 2, 3, 4, 5].map(b => Math.max(0.02, A(0, b)))),
      cam: (t, u) => ({ yaw: Y + 0.1 - 0.22 * u, pitch: P + 0.02, zoom: 1.12 - 0.06 * u }) },
    ...[['pair', 'persimmon', 'free-cube-1-c5-2', '連動'], ['turn', 'morning', 'free-cube-1-d2-4', '彎道'], ['lock', 'ink', 'free-cube-1-e1-1', '鑰匙'], ['pic', 'morning', 'free-pic-3-a8-0', '圖形']].map(([id, theme, ref, name], k) => ({
      id, at: A(6, k * 2), to: A(6, k * 2 + 2), theme, ref, hud: '', cap: [[name, 0]], tag: 1,
      cue: () => [[0.02, () => H.go(H.special(id))], [A(0, 1), H.go]], cam: (t, u) => id === 'pic' ? { zoom: 1 + 0.05 * u } : { yaw: Y + (k % 2 ? 0.18 : -0.18) * (1 - u * 0.8), pitch: P, zoom: 1.02 + 0.05 * u } })),
    { id: 'combo', mid: 1, nostamp: 1, at: A(8), to: A(12), theme: 'market', ref: 'free-cube-2-n4-0', hud: 'cb np', cap: [['接得越快，', 0.05], ['方塊越亮。', A(1)]], capTo: A(2) - 0.1,
      cue: () => { const n = H.left().length, T = []; // 每拍一支，再每半拍，最後一口氣清空
        for (let b = 0; b < 4; b++) T.push(A(0, b)); for (let b = 4; b < 8; b += 0.5) T.push(A(0, b)); const rest = Math.max(0, n - T.length); for (let k = 0; k < rest; k++) T.push(mix(A(2), A(3, 3.2), (k / (rest - 1)) ** 0.8)); return T.map(t => [Math.max(0.02, t), () => H.go()]); },
      cam: (t, u) => t > A(3, 3.3) ? null : ({ yaw: Y - 0.3 + 1.5 * u * u, pitch: P - 0.06 + 0.1 * Math.sin(u * 3), zoom: 1 + 0.12 * ease(u) }) },
    { id: 'enter', mid: 1, at: B(0), to: B(2), theme: 'harbor', ref: boss, hud: 'hp', live: 1, cap: [['方塊裡，', B(0, 2) - TB], ['還有方塊。', B(1) - TB]],
      cam: (t, u) => ({ yaw: Y - 0.5 + 0.42 * out(u), pitch: 0.2 + 0.2 * u, zoom: mix(1.45, 1.04, out(u * 1.2)) }) },
    { id: 'smash', mid: 1, at: B(2), to: B(5), theme: 'harbor', ref: boss, hud: 'hp cb', calmBoss: 1,
      set: async () => { H.plan = [4, 2].map(f => f); },
      cue: () => { const T = [], one = H.order(H.onFace(4)); let t0 = 0.02; const hit = B(1) - TB, put = (ids, a, b) => ids.forEach((i, k) => T.push([a + (b - a) * (ids.length > 1 ? k / (ids.length - 1) : 1), () => H.go(i)]));
        put(one, t0, hit - 0.42); const two = H.order([...one, ...H.onFace(2)]).filter(i => !one.includes(i)); put(two, hit + 0.12, B(2) - TB - 0.42); return T; },
      cam: (t, u) => ({ yaw: Y + 0.22 - 0.3 * u, pitch: P - 0.12 + 0.12 * u, zoom: 1.02 + 0.06 * u }) },
    { id: 'mark', mid: 1, at: B(5), to: B(7), theme: 'harbor', ref: boss, hud: 'hp cb', cap: [['它出手前，', 0.02], ['先拆招。', B(0, 2) - TB]],
      set: async () => { film.mute = true; for (const i of H.order([...H.onFace(4), ...H.onFace(2)])) { game.g.stun = 99; game.fire(i); } await film.warm(3.5); film.mute = false; Object.assign(game.g, { stun: 0, turn: 0, hits: 0, charge: 0.9999 }); await film.warm(0.05); },
      cue: () => { const hit = B(1) - TB, a = game.g.atk; if (a) a.t = Math.max(0, a.dur - hit - 0.12); return [[hit, () => { const i = game.g.atk?.ids[0]; if (i !== undefined) H.go(i); }]]; },
      cam: (t, u) => ({ yaw: Y - 0.1 + 0.16 * u, pitch: P - 0.06, zoom: 1.04 + (t < B(1) - TB ? 0.1 * ease(t / (B(1) - TB)) : 0.1 - 0.08 * out((t - B(1) + TB) * 3)) }) },
    { id: 'crack', mid: 1, at: B(7), to: B(8), theme: 'harbor', ref: boss, hud: 'hp cb', calmBoss: 1, set: () => H.trim(11),
      cue: () => { const ids = H.order(H.left()).slice(0, 9); return ids.map((i, k) => [0.02 + k * beatB / 2, () => H.go(i)]); },
      cam: (t, u) => ({ yaw: Y + 0.3 - 0.4 * u, pitch: P, zoom: 1 + 0.1 * u }) },
    { id: 'core', mid: 1, at: B(8), to: B(12), theme: 'harbor', ref: boss, hud: 'hp cb', calmBoss: 1, cap: [['跟著拍子打。', 0.35]], capTo: B(2) - TB,
      set: async () => { film.mute = true; while (H.left().length > 2) game.fire(game.bestFree()); await film.warm(3); const l = H.order(H.left()); l.forEach(i => game.fire(i)); while (!game.g.core) await film.warm(1 / 60); film.mute = false; game.g.pos = 0; game.g.hits = 27; game.g.lastFly = performance.now(); document.querySelector('#cb').innerHTML = ''; },
      cue: () => [[0, () => { game.g.pos = 0; }], ...[1, 2, 3].map(b => [B(b) - TB, () => film.strike()])],
      rate: t => t < B(3) - TB + 0.02 ? 1 : mix(0.42, 0.8, ease((t - B(3) + TB) / 1.3)),
      cam: (t, u) => t > B(1) - TB ? null : ({ yaw: Y + 0.1 * u, pitch: P - 0.1, zoom: 1.12 }) },
    { id: 'title', at: TC, to: END, theme: 'harbor', ref: 'free-cube-2-q7-0', hud: '', title: 1,
      cue: () => [0.7, 1.6, 2.6, 3.7].map(t => [t, () => H.go(H.away())]),
      cam: (t, u) => ({ yaw: Y - 0.3 + 0.36 * out(u * 1.1), pitch: P - 0.08, zoom: mix(0.94, 1, out(u * 1.5)) }) },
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
  /** 往畫面右邊或上面飛走的箭，不會穿過左邊的字 */
  H.away = () => {
    const L = game.g.level, q = c => game.stage.project(c); let best = -1, bs = -1e9;
    for (const i of H.left()) { if (!game.isFree(i)) continue; const r = [...L.arrows[i].cells, ...L.rays[i]], a = q(r[r.length - 2]), z = q(r[r.length - 1]), dx = z.x - a.x, dy = z.y - a.y; if (dx < 2) continue; const s = dx - Math.max(0, dy) + (H.sees(i) ? 30 : 0); if (s > bs) { bs = s; best = i; } }
    return best;
  };
  const api = { SONGS, SHOTS, MUSIC, H, END, TB, TC, A, B, beatA, beatB, ease, mix, out, Y, P };
  if (typeof module !== 'undefined') module.exports = api; else root.FILM = api;
})(typeof window === 'undefined' ? globalThis : window);
