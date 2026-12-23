// 分鏡。這個檔同時給 Node（算時間）與遊戲頁面（實際演出）使用。
// 時間以小節與拍為單位，所以剪接點一定落在拍子上；換曲子只要改 SONGS。
(function (root) {
  const SONGS = { o: { id: 'orbit', bpm: 64, bars: 1.375 }, k: { id: 'skyline', bpm: 128, bars: 4 }, b: { id: 'circuit', bpm: 174, bars: 10 }, c: { id: 'home', bpm: 74, bars: 0 } };
  const beatOf = k => 60 / SONGS[k].bpm, span = k => beatOf(k) * 4 * SONGS[k].bars, HUSH = 0.6; // HUSH：Boss 登場前全黑無聲的秒數
  const TK = span('o'), TX = TK + span('k'), TB = TX + HUSH, TD = TB + span('b'), TC = TD + 3.75, END = TC + 3.9, beatB = beatOf('b');
  const at = (t0, k) => (bar, beat = 0) => t0 + (bar * 4 + beat) * beatOf(k), O = at(0, 'o'), K = at(TK, 'k'), B = at(TB, 'b');
  /** 每段配樂從哪裡開始：[開始秒數, 曲子]，畫面上的拍子也照這張表 */
  const PARTS = [[0, 'o'], [TK, 'k'], [TB, 'b'], [TC, 'c']];
  /** 核心戰要剪進來的小節：[譜面的段落, 從第幾小節, 幾小節]。畫面照譜面演，配樂播同一份譜，兩邊一定對得上；最後一段要停在全曲最後一小節 */
  const DUEL = [['clash', 4, 2], ['break', 1, 1], ['finale', 6, 2]], DUEL_BAR = 5, DUEL_LEVEL = [4, 3];
  const beatAt = t => { let p = PARTS[0]; for (const x of PARTS) if (t >= x[0] - 1e-6) p = x; return { beat: (t - p[0]) / beatOf(p[1]), bpm: SONGS[p[1]].bpm }; };
  /** 換歌點、編曲層次（0..1）、音量 [秒, 配樂, 音效]：登場前與最後一擊之前把音樂抽掉，重拳才有重量 */
  const MUSIC = {
    cuts: [[0, 'o', 0.1], [TK, 'k', 0.55], [TB, 'b', 0.6], [TC, 'c', 0]],
    level: [[0, 0.1], [O(0, 3), 0.3], [TK, 0.65], [K(1), 0.8], [K(2, 2), 1], [TB, 0.6], [B(2), 0.9], [B(4), 1], [TC, 0]],
    volume: [[O(1, 0.9), 0], [TK - 0.1, 0.8], [TX - 0.05, 0, 0], [TB - 0.1, 0.8], [TD, 0], [TC, 0.75]],
  };
  /** 加重的重拳 [秒, 疊幾下]：用遊戲自己的撞擊音效 */
  MUSIC.hits = [[TB, 2], [TD, 3], [TC, 3]];
  // ── 以下在頁面裡執行 ──
  const mix = (a, b, u) => a + (b - a) * u, cl = u => Math.max(0, Math.min(1, u)), ease = u => { u = cl(u); return u * u * (3 - 2 * u); }, out = u => 1 - (1 - cl(u)) ** 3;
  const Y = -0.68, P = 0.56; // 遊戲預設視角
  const H = {
    sees: i => game.g.level.arrows[i].cells.every(c => game.stage.project(c).front),
    left: () => game.g.level.arrows.map((_, i) => i).filter(i => !game.g.gone.has(i)),
    /** 能走、整支看得到、靠近畫面中央的箭；沒有就用提示會選的那支 */
    nice() {
      const c = game.stage.worldToScreen([0, 0, 0]); let best = -1, bd = 1e9;
      for (const i of H.left()) if (game.isFree(i) && H.sees(i)) { const a = game.g.level.arrows[i].cells, p = game.stage.project(a[a.length - 1]), d = Math.hypot(p.x - c.x, p.y - c.y) - a.length * 12; if (d < bd) { bd = d; best = i; } }
      return best < 0 ? game.bestFree() : best;
    },
    /** 特寫用：能走、而且箭頭最靠近畫面正中央的那支 */
    center() { const d = i => { const a = game.g.level.arrows[i].cells, p = game.stage.project(a[a.length - 1]); return p.front ? Math.hypot(p.x - innerWidth / 2, p.y - innerHeight / 2) : 1e9; }; return H.left().filter(i => game.isFree(i)).sort((a, b) => d(a) - d(b))[0]; },
    go(i = H.nice()) { if (i >= 0) game.tap(i); return i; },
    /** 要讓 ids 全部離開的出手順序（擋路的先走） */
    order(ids) {
      const g = game.g, L = g.level, sg = new Set(g.gone), so = g.occ.slice(), sf = g.faces.slice(), list = [];
      const drop = i => { g.gone.add(i); for (const c of L.arrows[i].cells) g.occ[c] = -1; for (const f of new Set(L.arrows[i].cells.map(c => (L.topo.lay?.[c] ?? 0) * 6 + L.topo.nor[c]))) g.faces[f]--; list.push(i); };
      const go = (i, d = 0) => { if (g.gone.has(i) || d > 60) return; for (const k of L.need?.[i] ?? []) go(k, d + 1); for (let b, n = 0; (b = game.blocker(i)) && n++ < 60 && b.by >= 0;) { if (g.gone.has(b.by)) break; go(b.by, d + 1); if (!g.gone.has(b.by)) break; } if (!game.blocker(i) && !g.gone.has(i)) drop(i); };
      ids.forEach(i => go(i));
      g.gone.clear(); sg.forEach(i => g.gone.add(i)); g.occ.set(so); sf.forEach((v, i) => (g.faces[i] = v)); return list;
    },
    /** 翻稜：挑翻過看得見的稜線、整條路線都在正面的箭 */
    /** 滑鼠移到這支箭上；連動的連線要指到才看得見 */
    point(i) { const c = game.g.level.arrows[i]?.cells; if (!c) return; const p = game.stage.project(c[c.length >> 1]); document.querySelector('#c').dispatchEvent(new PointerEvent('pointermove', { clientX: p.x, clientY: p.y, pointerId: 7, pointerType: 'mouse', bubbles: true })); },
    folds(times) {
      const used = new Set(), pick = () => { const L = game.g.level, n = L.topo.nor; let best = -1, bs = -1e9; for (const i of H.left()) { if (used.has(i) || !game.isFree(i)) continue; const all = [...L.arrows[i].cells, ...L.rays[i]], seen = all.filter(c => game.stage.project(c).front), s = (new Set(seen.map(c => n[c])).size > 1 ? 20 : 0) + seen.length - (all.length - seen.length) * 4; if (s > bs) { bs = s; best = i; } } used.add(best); return best; };
      return times.map(t => [t, () => H.go(pick())]);
    },
    onFace: (f, lay = 0) => H.left().filter(i => game.g.level.arrows[i].cells.some(c => (game.g.level.topo.lay?.[c] ?? 0) === lay && game.g.level.topo.nor[c] === f)),
  };
  const boss = 'free-cube-2-2o-32', extreme = 'free-cube-3-2o-32';
  /*  id、起訖、主題、關卡。lens：特寫倍率，畫面仍是原生解析度；blur：上下景深
      set()：開拍前準備；cue：[秒（從鏡頭開始算）, 動作]；cam(t,u)：鏡頭；rate(t)：播放速度
      fade：[淡入秒數, 淡出秒數]；black：從第幾秒開始全黑 */
  const macro = (id, a, b, theme, ref, y0, y1, p0, p1, more = {}) => ({ id, at: a, to: b, theme, ref, hud: '', lens: 1.6, blur: 1, cam: (t, u) => ({ yaw: Y + mix(y0, y1, u), pitch: mix(p0, p1, u), zoom: 1.6 }), ...more });
  const quick = (id, k, theme, ref, dy) => ({ id, at: K(1, k * 2), to: K(1, k * 2 + 2), theme, ref, hud: '', cue: () => { const i = H.special(id); return id === 'pair' ? [[0, () => H.point(i)], [beatOf('k') * 0.9, () => H.go(i)]] : [[0.02, () => H.go(i)], [beatOf('k'), () => H.go()]]; },
    cam: (t, u) => id === 'pic' ? { zoom: 1.05 + 0.1 * u } : { yaw: Y + dy * (1 - u * 0.9), pitch: P - 0.1, zoom: 1.18 + 0.1 * u } });
  /** 出手到「這面破掉」要多久 */
  const EXIT = 0.23;
  const q7 = 'free-cube-2-q7-0', lairSet = async () => { film.mute = true; while (H.left().length > 2) game.fire(game.bestFree()); await film.warm(3); H.order(H.left()).forEach(i => game.fire(i)); while (!game.g.core) await film.warm(1 / 60); film.mute = false; };
  const SHOTS = [
    // 一、安靜：貼著箭身慢慢滑過去，三個世界
    macro('m1', 0, O(0, 2.5), 'harbor', q7, -0.5, -0.2, 0.1, 0.24, { fade: [1, 0.3] }),
    // 第一支箭：慢動作離開，畫面收黑
    macro('first', O(0, 2.5), TK, 'harbor', q7, 0.1, 0.24, 1.02, 0.86, { fade: [0.3, 0], black: O(1, 0.9) - O(0, 2.5), lens: 1.25,
      cue: () => { const i = H.center(); return [[0.35, () => game.stage.setHold({ i, blocked: -1 })], [1, () => { game.stage.setHold(null); H.go(i); }], [O(1, 0.9) - O(0, 2.5), () => game.sound.thud(1)]]; }, rate: t => t < 1 ? 1 : 0.32 }),
    // 二、動起來：翻稜、連動、彎道、圖形，切得越來越快
    { id: 'fold', at: K(0), to: K(1), theme: 'market', ref: 'free-fold-1-mi-0', hud: '', cue: () => H.folds([0, 1, 2, 2.5, 3].map(b => Math.max(0.02, b * beatOf('k')))), cam: (t, u) => ({ yaw: Y + 0.2 - 0.3 * u, pitch: P - 0.06, zoom: 1.12 + 0.08 * u }) },
    quick('pair', 0, 'persimmon', 'free-cube-1-p18-2', 0.3), quick('turn', 1, 'morning', 'free-cube-1-d2-4', -0.3), quick('pic', 2, 'morning', 'free-pic-3-a8-0', 0),
    { id: 'combo', at: K(2, 2), to: TB, theme: 'market', ref: 'free-cube-2-n4-0', hud: 'cb', nostamp: 1, black: TX - K(2, 2),
      cue: () => { const n = H.left().length, T = [], q = beatOf('k'); for (let b = 0; b < 2; b++) T.push(b * q); const r = n - 2; for (let k = 0; k < r; k++) T.push(mix(2 * q, 5.2 * q, (k / (r - 1)) ** 0.75)); return T.map(t => [Math.max(0.02, t), () => H.go()]); },
      cam: (t, u) => t > beatOf('k') * 5.3 ? null : ({ yaw: Y - 0.35 + 1.5 * u * u, pitch: P - 0.1 + 0.1 * Math.sin(u * 3), zoom: 1 + 0.16 * ease(u) }) },
    // 三、Boss
    { id: 'enter', at: B(0), to: B(2), theme: 'harbor', ref: boss, hud: '', fade: [0.9, 0], cue: () => [[0, () => game.sound.thud(1)], [B(1) - TB, () => { game.stage.orbit(3, 5.2, 9); game.sound.ignite(); game.sound.thud(0.7); }]], // 火球點燃，繞著方塊飛
      cam: (t, u) => ({ yaw: Y - 0.55 + 0.45 * u, pitch: 0.06 + 0.3 * ease(u), zoom: mix(1.6, 1.06, ease(u)) }) },
    { id: 'smash', at: B(2), to: B(4), theme: 'harbor', ref: boss, hud: 'hp cb', nostamp: 1, calmBoss: 1,
      cue: () => { const T = [], one = H.order(H.onFace(4)), hit = B(1) - TB, put = (ids, a, b) => ids.forEach((i, k) => T.push([a + (b - a) * (ids.length > 1 ? k / (ids.length - 1) : 1), () => H.go(i)]));
        const two = H.order([...one, ...H.onFace(2)]).filter(i => !one.includes(i)); put(one, 0.02, hit - EXIT); put(two, hit + 0.06, B(1, 3) - TB - EXIT); return T; },
      cam: (t, u) => ({ yaw: Y + 0.26 - 0.36 * u, pitch: P - 0.16 + 0.16 * u, zoom: 1.02 + 0.1 * u }) },
    // 裂痕爬滿，外殼炸開，核心現身；畫面同時從寬銀幕撐滿
    { id: 'core', at: B(4), to: B(5), theme: 'harbor', ref: boss, hud: 'hp', calmBoss: 1, wide: [0.05, 0.6], set: async () => { await lairSet(); }, cam: (t, u) => ({ yaw: Y + 0.12 * u, pitch: P - 0.1, zoom: 1.12 }) },
    // 核心戰：照譜面自動打，越後面越密
    ...DUEL.map((d, k) => ({ id: 'duel' + (k + 1), at: B(DUEL_BAR + DUEL.slice(0, k).reduce((a, x) => a + x[2], 0)), to: k < DUEL.length - 1 ? B(DUEL_BAR + DUEL.slice(0, k + 1).reduce((a, x) => a + x[2], 0)) : TC, theme: 'harbor', ref: extreme, hud: 'hp cb', duel: d, full: 1, calmBoss: 1,
      set: () => H.duel(d), cam: () => null, ...(k === DUEL.length - 1 && { // 最後一擊：全場安靜，心跳兩下，核心復活，切片名
        rate: t => { const u = t - (TD - B(8)); return u < 0 ? 1 : u < 0.8 ? 0.5 : u < 2.55 ? 1.5 : 1; }, black: TC - B(8) - 0.1 }) })),
    // 片名：一支支箭飛進日蝕，拼成四個字
    { id: 'title', at: TC, to: END, theme: 'harbor', ref: boss, hud: '', title: 1, fade: [0.8, 0], calmBoss: 1,
      set: async () => { game.back.setProgress(1); await film.warm(3); document.querySelector('#c').style.visibility = 'hidden'; document.querySelector('#ring').style.display = 'none'; },
      cue: () => [...Array.from({ length: 10 }, (_, k) => [0.3 + k * 0.095, () => game.sound.fly(1 + k, 6, (k % 2 ? 1 : -1) * 0.5)]), [1.35, () => game.sound.face()]], cam: () => null },
  ];
  /** 特殊玩法要示範的那支：連動挑有鎖鏈的、彎道挑會轉彎的、鑰匙挑帶鑰匙的 */
  H.special = id => {
    const g = game.g, L = g.level, ok = H.left().filter(i => game.isFree(i)), v = i => (H.sees(i) ? 10 : 0) + L.arrows[i].cells.length;
    const f = { pair: i => L.arrows[i].link >= 0 && H.sees(i) && H.sees(L.arrows[i].link), turn: i => L.rays[i].some(c => L.topo.bend[c] >= 0 && game.stage.project(c).front), lock: i => L.arrows.some(a => a.key === i) }[id];
    const c = f ? ok.filter(f) : []; return (c.length ? c : ok).sort((a, b) => v(b) - v(a))[0] ?? -1;
  };
  /** 打到指定的那一段譜：先在背景快轉過去，開拍那一格剛好落在小節線上 */
  H.duel = async ([id, bar]) => {
    film.mute = true; await lairSet(); film.mute = true; game.data.seen.duel = 1; const n = beatAt(TB).bpm / 15000; let p0 = -32, t0 = performance.now(); film.place = () => p0 + (performance.now() - t0) * n;
    const key = game.g; key.block = 0; for (let k = 0; k < 300 && !game.duel.on; k++) await film.warm(1 / 60, 0); game.duel.auto = true;
    const c = game.duel.c, b = c.blocks.find(x => x.id === id) ?? c.blocks[c.blocks.length - 1], goal = (b.from + bar) * c.steps, k = c.blocks.indexOf(b); key.block = k;
    game.duel.start(c, game.duel.look, { ...game.duel.o, from: k });
    const cut = c.blocks.findIndex(x => x.id === 'break'); if (k > cut) { game.stage.morph?.(game.duel.look.next, 0.01); await film.warm(0.1, 0); game.stage.morphEnd?.(); } // 過場之後核心已經換了樣子 p0 = b.from * c.steps - 24; t0 = performance.now();
    while (film.place() < goal - 0.4) await film.warm(1 / 60, goal - film.place() < 1.6 ? 1 : 0); p0 = goal; t0 = performance.now(); film.mute = false;
  };
  /** 被鎖定的準備，動圖用 */
  H.lock = async () => { film.mute = true; for (const i of H.order([...H.onFace(4), ...H.onFace(2)])) { game.g.stun = 99; game.fire(i); } await film.warm(3.5); film.mute = false; Object.assign(game.g, { stun: 0, turn: 0, hits: 0, charge: 0.9999 }); await film.warm(0.05); };
  /** 畫面上有字的鏡頭與片名，每種語言各拍一份，其他共用。代號後面加 -en */
  for (const id of ['combo', 'smash', ...DUEL.map((_, k) => 'duel' + (k + 1)), 'title']) SHOTS.push({ ...SHOTS.find(s => s.id === id), id: id + '-en', lang: 'en' });
  const api = { DUEL, BOSS_PHASE: 1, DUEL_AT: B(DUEL_BAR), DUEL_LEVEL, SONGS, SHOTS, MUSIC, H, END, TB, TC, B, beatAt, beatB, ease, mix, out, Y, P };
  if (typeof module !== 'undefined') module.exports = api; else root.FILM = api;
})(typeof window === 'undefined' ? globalThis : window);
