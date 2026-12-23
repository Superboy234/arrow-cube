// 在遊戲頁面裡演出一個鏡頭：載入關卡、佈置構圖、逐格執行動作與鏡頭。
(() => {
  const SFX = ['press', 'ui', 'fly', 'pair', 'hit', 'thud', 'locked', 'unlockChime', 'face', 'fuse', 'burn', 'pierceReady', 'pierce', 'rushTick', 'rushNext', 'medal', 'win', 'star', 'lose', 'strike', 'slip', 'warn', 'shield', 'shatter', 'heart', 'repel', 'regrow', 'reroute', 'clang', 'leadTo', 'ignite', 'rank', 'snap'];
  // 只影響配樂，錄影時不必理會；配樂的起伏由 shots.cjs 的 MUSIC 決定
  const SKIP = ['hush', 'sink', 'clear', 'volumes'];
  const CSS = `
    .film-off,.home nav,.home .acts,.ver,.coach,.medal,.finger,#live{display:none!important}
    body.film .hud .top,body.film .hud .bar,body.film .hud .cb,body.film .hud .np,body.film .hud .tools{visibility:hidden}
    body.f-hp .hud .bar,body.f-cb .hud .cb,body.f-np .hud .np,body.f-cb .hud .cb *{visibility:visible!important}
    body.film .home{display:none!important}
    body.nostamp .stamp.out{display:none}
    body.wide .hud .np{visibility:hidden!important}
    body.loopy .hud .cb{transform:scale(1.5) translateY(-46px);transform-origin:50% 0}
    body.wide .hud .cb{transform:scale(1.7);transform-origin:50% 0}
    .sheet,.veil,.notes,.big{display:none!important}
    #title{position:fixed;z-index:98;inset:0;width:100%;height:100%;pointer-events:none}
    #url{position:fixed;z-index:98;left:0;right:0;text-align:center;pointer-events:none;font:400 var(--us)/1 FilmHuninn,Huninn,sans-serif;letter-spacing:.08em;color:#e8b79c}
    #lens,#vig,#bar,#dark{position:fixed;inset:0;z-index:97;pointer-events:none}
    #vig{background:radial-gradient(ellipse 78% 82% at 50% 50%,transparent 52%,rgba(0,0,0,.62))}
    #lens{backdrop-filter:blur(calc(var(--v)*.011));-webkit-mask:linear-gradient(#000 12%,transparent 36%,transparent 62%,#000 90%);mask:linear-gradient(#000 12%,transparent 36%,transparent 62%,#000 90%)}
    #bar{z-index:99;border:solid #000;border-width:var(--bar) 0}#dark{z-index:100;background:#000}
    body.duel .hud{transform:none!important}
    body.wide .hud{transform:translateY(calc(var(--bar)*.72))}`;
  const { SHOTS, H, out, ease } = FILM;
  const film = window.film = {
    mute: false, log: [], t: 0, t0: 0, frame: 0, speed: 1,
    /** 快轉準備：不畫到螢幕，只有最後幾格照畫，開拍第一格才不會缺背景 */
    async warm(sec, see = 5) { const n = Math.round(sec * 60); for (let k = 0; k < n; k++) { __film.blind = k < n - see; await __film.step(1000 / 60); } __film.blind = false; },
    /** 照拍子打核心：用真的點擊，讓遊戲自己判定準不準 */
    strike() { const o = game.stage.coreSpot(), c = document.querySelector('#c'), e = t => c.dispatchEvent(new PointerEvent(t, { clientX: o.x, clientY: o.y, pointerId: 1, pointerType: 'touch', bubbles: true, button: 0 })); e('pointerdown'); e('pointerup'); },
    /** 背景在手機上用半解析度省電，錄影時畫清楚一點 */
    crisp(k) { const b = game.back; if (b && 'scale' in b) { b.scale = k; b.resize(); } },
    beat() { if (film.shot?.loop) return ((film.t - film.shot.at) / (FILM.beatB * 0.8) + 1e-6) % 1; return (FILM.beatAt(film.t).beat + 1e-6) % 1; },
    async open(id) {
      const s = film.shot = SHOTS.find(x => x.id === id), _ = film.lang = s.lang, snd = game.sound, d = game.data;
      const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
      const f = document.createElement('link'); f.rel = 'stylesheet'; f.href = '/node_modules/@fontsource/huninn/index.css'; document.head.append(f);
      for (let k = 0; k < 40 && !f.sheet; k++) await __film.real(50);
      const all = '箭頭方塊superboy234.github.io/arrow-cube';
      await Promise.race([document.fonts.load('40px Huninn', all), __film.real(8000)]);
      snd.unlock = () => {}; snd.beat = () => film.beat(); snd.play = () => {}; for (const k of SKIP) snd[k] = () => {};
      const { SONGS } = await import('/src/audio.ts'); Object.defineProperty(snd, 'track', { get: () => FILM.SONGS.b.id }); Object.defineProperty(snd, 'tune', { get: () => SONGS[FILM.SONGS.b.id] }); snd.toBeat = () => null; snd.go = () => {}; snd.place = () => ({ lead: film.place?.() ?? 0, body: film.place?.() ?? -Infinity });
      Object.defineProperty(snd, 'bpm', { get: () => film.shot.loop ? FILM.SONGS.b.bpm : FILM.beatAt(film.t).bpm });
      for (const k of SFX) if (typeof snd[k] === 'function') snd[k] = (...a) => { if (!film.mute) film.log.push([film.t, k, a]); };
      const { MEDALS } = await import('/src/medals.ts'); for (const m of MEDALS) d.medals[m.id] = 1; Object.assign(d.seen, { mboss: 1, duel: 1, marks: 9, twist: 1 });
      document.body.classList.add('film'); if (innerWidth > innerHeight) document.body.classList.add('wide'); for (const h of s.hud.split(' ')) if (h) document.body.classList.add('f-' + h);
      if (s.nostamp) document.body.classList.add('nostamp'); if (s.loop) document.body.classList.add('loopy'); const W = innerWidth, V = innerHeight, tall = V > W * 1.2, sq = !tall && W < V * 1.2, px = (k, v) => document.documentElement.style.setProperty(k, v + 'px');
      px('--us', tall ? W * 0.038 : V * 0.03); px('--v', V); px('--bar', tall ? 0 : V * (1 - 16 / 9 / 2.39) / 2);
      film.crisp(0.75); film.fmt = { tall, sq, W, V }; film.plain = s.plain ? [s.plain[0], s.plain[1], 0, 0] : null;
      await __film.step(16); await film.warm(0.5);
      if (s.ref) { const r = Math.random; let first = true; Math.random = () => 0.999; const { parseRef } = await import('/src/core/levels.ts'); game.start(parseRef(s.ref), true); Math.random = r; game.guest.leave(); }
      film.t = film.t0 = s.at;
      film.mute = true; await film.warm(s.live ? 0.22 : 2.6);
      film.frameIt(); if (!s.live) await film.warm(0.5); film.mute = false;
      film.cam(0); if (!s.live) await film.warm(0.05); if (s.set) await s.set(); film.frameIt(); film.cam(0);
      film.caps(); film.cues = (s.cue?.() ?? []).sort((a, b) => a[0] - b[0]); film.ms = 0; film.log = [];
      return { n: Math.round(s.to * 60) - Math.round(s.at * 60) };
    },
    /** 構圖：主體置中，橫式留出上下黑邊 */
    frameIt() {
      const { tall, W, V } = film.fmt, s = film.shot, g = game.stage;
      if (film.plain) { g.setInsets(...film.plain.map((x, i) => x * (i < 2 ? V : W))); return; }
      if (s.lens) { g.setInsets(-V * 0.4, -V * 0.4, -W * 0.4, -W * 0.4); return; }
      if (s.duel) return; /* 核心戰用遊戲自己的版面 */ if (tall) g.setInsets(V * 0.16, V * 0.16); else g.setInsets(V * (s.hud ? 0.19 : 0.12), V * (s.room ? 0.17 : s.hud ? 0.08 : 0.12));
    },
    cam(t) {
      const s = film.shot, dur = s.to - s.at, c = s.cam?.(t, t / dur), g = game.stage; if (!c) return;
      if (c.yaw !== undefined && g.isBox) {
        if (!film.k) { const a = g.view.yaw; g.drag(1, 0); film.k = g.view.yaw - a; } // 量出拖曳 1px 轉多少
        const v = g.view; g.autoSpin = 0; g.drag((c.yaw - v.yaw) / film.k, (c.pitch - v.pitch) / film.k); film.k = 0;
      }
      if (c.zoom && film.fmt.tall && !s.lens && !film.plain) c.zoom = Math.min(1.1, c.zoom * 0.92); // 直式兩側窄，別讓目標出鏡
      if (c.zoom) g.pinch(c.zoom / g.zoom, innerWidth / 2, innerHeight / 2);
    },
    /** 電影感：黑邊、暗角、特寫的景深、收黑，還有片名。都疊在遊戲畫面上，不改遊戲本身 */
    caps() {
      if (film.plain) return; const s = film.shot, add = (id, html = '') => { const e = document.createElement('div'); e.id = id; e.innerHTML = html; document.body.append(e); };
      if (s.blur) add('lens'); add('vig'); add('bar'); add('dark'); if (s.title) { const c = document.createElement('canvas'), d = devicePixelRatio; c.id = 'title'; c.width = innerWidth * d; c.height = innerHeight * d; document.body.append(c); add('url', 'superboy234.github.io/arrow-cube'); }
      document.body.style.background = '#000'; film.paint(0);
    },
    paint(t) {
      const s = film.shot, dur = s.to - s.at, d = document.querySelector('#dark'); if (!d) return;
      const [a, b] = s.fade ?? [0, 0], k = Math.max(a ? 1 - ease(t / a) : 0, b ? ease((t - dur + b) / b) : 0, s.black !== undefined && t >= s.black - 0.004 ? 1 : 0, s.title ? ease((t - dur + 0.6) / 0.55) : 0); d.style.opacity = k;
      const w = document.querySelector('#bar'); if (w && (s.full || s.wide)) w.style.borderWidth = `calc(var(--bar)*${s.full ? 0 : 1 - ease((t - s.wide[0]) / s.wide[1])}) 0`; /* 核心戰把黑邊撐開 */
      const h = document.querySelector('#title'); if (h) { // 片名：箭飛進來拼成字；直式排兩行
        const g = h.getContext('2d'), dp = devicePixelRatio, { tall, W, V } = film.fmt, n = LOGO.NAMES[film.lang ?? 'zh'], rows = tall ? n.two : n.one, size = tall ? W * 0.0165 * n.k2 : V * 0.0098 * n.k, y = V * (tall ? 0.45 : 0.46), half = LOGO.strokes(rows).h / 2;
        g.setTransform(dp, 0, 0, dp, 0, 0); g.clearRect(0, 0, W, V); LOGO.draw(g, { x: W / 2, y, size, rows, fat: n.fat, t: t - 0.25, colors: LOGO.LAIR });
        const e = document.querySelector('#url'); e.style.top = y + size * half + V * 0.055 + 'px'; e.style.opacity = ease((t - 1.75) / 0.6); }
    },
    /** 演出第 n 格 */
    async step(n) {
      const s = film.shot, f0 = Math.round(s.at * 60), t = (f0 + n) / 60 - s.at; film.t = s.at + t;
      if (s.calmBoss && !game.g.core) { game.g.stun = 99; }
      while (film.cues.length && film.cues[0][0] <= t + 0.004) film.cues.shift()[1]();
      film.cam(t);
      await __film.step(1000 / 60 * (s.rate?.(t) ?? 1)); film.paint(t);
    },
  };
})();
