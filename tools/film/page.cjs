// 在遊戲頁面裡演出一個鏡頭：載入關卡、佈置構圖、逐格執行動作與鏡頭。
(() => {
  const SFX = ['press', 'ui', 'fly', 'pair', 'hit', 'thud', 'locked', 'unlockChime', 'face', 'fuse', 'burn', 'pierceReady', 'pierce', 'rushTick', 'rushNext', 'medal', 'win', 'star', 'lose'];
  const CSS = `
    .film-off,.home nav,.home .acts,.ver,.coach,.medal,.finger,#live{display:none!important}
    body.film .hud .top,body.film .hud .bar,body.film .hud .cb,body.film .hud .np,body.film .hud .tools{visibility:hidden}
    body.f-hp .hud .bar,body.f-cb .hud .cb,body.f-np .hud .np,body.f-cb .hud .cb *{visibility:visible!important}
    body.film .home{display:none!important}
    body.nostamp .stamp.out{display:none}
    body.wide .hud .np{visibility:hidden!important}
    body.loopy .hud .cb{transform:scale(1.5) translateY(-46px);transform-origin:50% 0}
    body.wide .hud .cb{transform:scale(1.7);transform-origin:50% 0}
    #cap{position:fixed;z-index:99;left:var(--cx);top:var(--cy);font:400 var(--cs)/1.28 FilmHuninn,Huninn,sans-serif;color:var(--ink);letter-spacing:.02em;pointer-events:none;white-space:nowrap}
    #cap span{display:block;overflow:hidden}#cap i{display:block;font-style:normal;transform:translateY(105%)}
    #cap.tag{left:0;right:0;text-align:center}
    #title{position:fixed;z-index:99;inset:0;color:var(--ink);font-family:FilmHuninn,Huninn,sans-serif;pointer-events:none}
    #title>div{position:absolute;left:var(--tx);top:var(--ty)}
    #title h1{margin:0;font-weight:400;font-size:var(--ts);line-height:1.1;letter-spacing:.02em;white-space:nowrap}#title p{margin:.7em 0 0;font-size:var(--ps);color:var(--soft)}#title b{display:inline-block;margin-top:.9em;font-weight:400;font-size:var(--us);color:var(--accent);letter-spacing:.01em}`;
  const { SHOTS, H, out, ease } = FILM;
  const film = window.film = {
    mute: false, log: [], t: 0, t0: 0, frame: 0, speed: 1,
    async warm(sec) { const n = Math.round(sec * 60); __film.blind = true; for (let k = 0; k < n; k++) await __film.step(1000 / 60); __film.blind = false; },
    /** 照拍子打核心：用真的點擊，讓遊戲自己判定準不準 */
    strike() { const o = game.stage.coreSpot(), c = document.querySelector('#c'), e = t => c.dispatchEvent(new PointerEvent(t, { clientX: o.x, clientY: o.y, pointerId: 1, pointerType: 'touch', bubbles: true, button: 0 })); e('pointerdown'); e('pointerup'); },
    /** 背景在手機上用半解析度省電，錄影時畫清楚一點 */
    crisp(k) { const b = game.back; if (b && 'scale' in b) { b.scale = k; b.resize(); } },
    beat() { if (film.shot?.loop) return ((film.t - film.shot.at) / (FILM.beatB * 0.8) + 1e-6) % 1; const t = film.t, { TB, TC, beatA, beatB } = FILM, b = t < TB ? t / beatA : t < TC ? (t - TB) / beatB : (t - TC) / (60 / 74); return (b + 1e-6) % 1; },
    async open(id, fmt, spec) {
      const s = film.shot = SHOTS.find(x => x.id === id), snd = game.sound, d = game.data;
      const st = document.createElement('style'); st.textContent = CSS; document.head.append(st);
      const f = document.createElement('link'); f.rel = 'stylesheet'; f.href = '/node_modules/@fontsource/huninn/index.css'; document.head.append(f);
      for (let k = 0; k < 40 && !f.sheet; k++) await __film.real(50);
      const all = SHOTS.flatMap(x => x.cap ?? []).map(c => c[0]).join('') + '箭頭方塊把六個面上的箭全部放走superboy234.github.io/arrow-cube';
      await Promise.race([document.fonts.load('40px Huninn', all), __film.real(8000)]);
      snd.unlock = () => {}; snd.beat = () => film.beat(); snd.play = () => {};
      Object.defineProperty(snd, 'bpm', { get: () => film.t < FILM.TB && !film.shot.loop ? FILM.SONGS.a.bpm : FILM.SONGS.b.bpm });
      for (const k of SFX) if (typeof snd[k] === 'function') snd[k] = (...a) => { if (!film.mute) film.log.push([film.t, k, a]); };
      film.spec = spec; snd.spectrum = o => { const r = film.spec?.[Math.round(film.t * 60)]; for (let i = 0; i < o.length; i++) o[i] = r?.[i] ?? 0; };
      const { MEDALS } = await import('/src/medals.ts'); for (const m of MEDALS) d.medals[m.id] = 1;
      document.body.classList.add('film'); if (innerWidth > innerHeight) document.body.classList.add('wide'); for (const h of s.hud.split(' ')) if (h) document.body.classList.add('f-' + h);
      if (s.nostamp) document.body.classList.add('nostamp'); if (s.loop) document.body.classList.add('loopy'); const W = innerWidth, V = innerHeight, tall = V > W * 1.2, sq = !tall && W < V * 1.2, px = (k, v) => document.documentElement.style.setProperty(k, v + 'px');
      px('--cs', tall ? W * (s.mid ? 0.1 : 0.118) : s.mid ? V * 0.07 : V * 0.092); px('--cx', tall ? W * 0.09 : s.mid ? W * 0.038 : W * 0.075); px('--cy', tall ? V * (s.mid ? 0.82 : 0.125) : V * 0.38);
      px('--tx', tall ? W * 0.09 : W * 0.085); px('--ty', tall ? V * 0.13 : V * 0.3); px('--ts', tall ? W * 0.19 : V * 0.17); px('--ps', tall ? W * 0.056 : V * 0.042); px('--us', tall ? W * 0.05 : V * 0.04);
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
    /** 構圖：橫式把方塊放右邊、字放左邊；直式字在上、方塊在下 */
    frameIt() {
      const { tall, sq, W, V } = film.fmt, s = film.shot, g = game.stage, text = s.cap && !s.tag && !film.plain;
      if (film.plain) { const p = film.plain; g.setInsets(...p.map((x, i) => x * (i < 2 ? V : W))); return; }
      if (s.close) { tall ? g.setInsets(V * 0.42, -V * 0.3, -W * 0.5, -W * 0.7) : g.setInsets(-V * 0.35, -V * 0.35, W * 0.52, -W * 0.24); return; }
      if (s.tag) { tall ? g.setInsets(V * 0.14, V * 0.2) : g.setInsets(V * 0.05, V * 0.16); return; }
      if (s.title) { tall ? g.setInsets(V * 0.36, V * 0.1) : g.setInsets(V * 0.1, V * 0.1, W * 0.46, W * 0.02); return; }
      if (!tall && s.id === 'combo') { g.setInsets(V * 0.21, V * 0.04); return; } if (tall) s.mid ? g.setInsets(V * 0.17, V * 0.18) : g.setInsets(V * 0.27, V * 0.12); else g.setInsets(V * 0.11, V * 0.07, text && !s.mid ? W * 0.3 : 0, 0);
    },
    cam(t) {
      const s = film.shot, dur = s.to - s.at, c = s.cam?.(t, t / dur), g = game.stage; if (!c) return;
      if (c.yaw !== undefined && g.isBox) {
        if (!film.k) { const a = g.view.yaw; g.drag(1, 0); film.k = g.view.yaw - a; } // 量出拖曳 1px 轉多少
        const v = g.view; g.autoSpin = 0; g.drag((c.yaw - v.yaw) / film.k, (c.pitch - v.pitch) / film.k); film.k = 0;
      }
      if (c.zoom && film.fmt.tall && s.mid) c.zoom = Math.min(1.1, c.zoom * 0.92); // 直式兩側窄，別讓目標出鏡
      if (c.zoom) g.pinch(c.zoom / g.zoom, innerWidth / 2, innerHeight / 2);
    },
    caps() {
      const s = film.shot; document.querySelector('#cap')?.remove(); if (film.plain) return;
      if (s.cap) { const e = document.createElement('div'); e.id = 'cap'; e.className = s.tag ? 'tag' : ''; e.innerHTML = s.cap.map(() => '<span><i></i></span>').join(''); s.cap.forEach((c, i) => (e.querySelectorAll('i')[i].textContent = c[0])); document.body.append(e);
        if (s.tag) e.style.top = innerHeight * (film.fmt.tall ? 0.83 : 0.86) + 'px'; }
      if (s.title) { const e = document.createElement('div'); e.id = 'title'; e.innerHTML = '<div><h1>箭頭方塊</h1><p>把六個面上的箭全部放走</p><b>superboy234.github.io/arrow-cube</b></div>'; document.body.append(e); }
    },
    paint(t) {
      const s = film.shot, dur = s.to - s.at;
      document.querySelectorAll('#cap i').forEach((e, i) => {
        const [, at] = s.cap[i], end = s.capTo ?? dur, o = s.capTo || !s.tag && dur > 3 ? ease((t - end + 0.32) / 0.3) : 0;
        e.style.transform = s.tag ? 'none' : `translateY(${(1 - out((t - at) / 0.5)) * 105}%)`; e.style.opacity = 1 - o;
      });
      const h = document.querySelector('#title'); if (h) [...h.firstChild.children].forEach((e, i) => { const u = out((t - 0.25 - i * 0.32) / 0.9); e.style.opacity = u; e.style.transform = `translateY(${(1 - u) * 26}px)`; });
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
