const { chromium } = require('playwright');
(async () => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.goto('http://127.0.0.1:5199/');
console.log(await p.evaluate(async () => { const { Sound } = await import('/src/audio.ts'); const out = [];
  for (const id of ['home', 'flat', 'pic', 'cube', 'fold']) for (const lv of id === 'home' ? [0] : [0.1, 1]) {
    const T = 16, c = new OfflineAudioContext(2, 44100 * T, 44100), s = new Sound(); s.play(id); s.attach(c); s.setIntensity(lv); s.intensity = lv; s.pump(T);
    if (lv === 1) for (let i = 0; i < 40; i++) s.fly(i % 14 + 1, 8, 0, 4 + i * 0.12);
    const B = await c.startRendering(), d = B.getChannelData(0); let pk = 0, sq = 0, clip = 0, nan = 0, dc = 0; for (const v of d) { if (v !== v) nan++; const a = Math.abs(v); if (a > pk) pk = a; if (a >= 1) clip++; sq += v * v; dc += v; }
    out.push(`${id} x${lv} peak ${pk.toFixed(2)} rms ${(10 * Math.log10(sq / d.length)).toFixed(1)}dB clip ${clip} nan ${nan} dc ${(dc / d.length).toFixed(4)}`);
  } return out.join('\n'); }));
// 幀成本
for (const r of ["freeRef('cube',3,5)", "freeRef('flat',3,777)"]) { await p.evaluate(`lixian.start(lixian.${r})`); await p.waitForTimeout(400);
 console.log(r, await p.evaluate(() => { const s = lixian.stage, r = s.renderer.render; s.renderer.render = () => {}; const L = lixian.g.level; s.load(L, new Set()); let m = 0, n = 0, t0 = performance.now(); for (let i = 0; i < 40; i++) { const t = performance.now(); s.frame(0.016); m = Math.max(m, performance.now() - t); n++; } const avg = (performance.now() - t0) / n; for (let i = 0; i < 200; i++) s.frame(0.016); const t = performance.now(); for (let i = 0; i < 100; i++) s.frame(0.016); const idle = (performance.now() - t) / 100; s.renderer.render = r; return `arrows ${L.arrows.length} verts ${s.pos.length / 3} intro avg ${avg.toFixed(2)}ms max ${m.toFixed(1)}ms idle ${idle.toFixed(3)}ms`; })); }
await b.close(); })();
