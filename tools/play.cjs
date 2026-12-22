// 用真實觸控事件把關卡從頭玩到通關：驗證瞄準、阻擋、鎖、結算。
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://127.0.0.1:5199/?debug';
const jobs = (process.argv[2] || 'journey-1,journey-5,free-fold-1-abc,free-pic-2-xyz').split(',');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await Promise.all(jobs.map(async key => {
    const c = await b.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, locale: 'zh-TW' });
    const p = await c.newPage(); let err = 0; p.on('pageerror', e => { err++; console.log(key, 'PE', e.stack.slice(0, 300)); });
    await p.addInitScript(() => { window.vib = []; navigator.vibrate = v => (vib.push(v), true); window.sw = 0; });
    await p.goto(URL + '#' + key); await p.waitForTimeout(2600);
    await p.evaluate(() => document.querySelector('#sw').addEventListener('change', () => sw++));
    const total = await p.evaluate(() => lixian.g.level.arrows.length); let taps = 0, miss = 0;
    // 先故意撞一次
    const bad = await p.evaluate(() => { const L = lixian, g = L.g; for (let i = 0; i < g.level.arrows.length; i++) { if (g.level.arrows[i].lock || !L.blocker(i)) continue; for (const c of g.level.arrows[i].cells) { const q = L.stage.project(c); if (q.front && L.stage.pick(q.x, q.y) === i) return q; } } });
    await p.touchscreen.tap(bad.x, bad.y); await p.waitForTimeout(900);
    const h1 = await p.evaluate(() => lixian.g.hearts);
    for (let n = 0; n < total * 3; n++) {
      const q = await p.evaluate(() => { const L = lixian, g = L.g; if (g.over) return 'over'; const i = L.bestFree(); const cs = [...g.level.arrows[i].cells].reverse(); let any = 0;
        for (const c of cs) { const q = L.stage.project(c); if (q.front) { any = 1; if (L.stage.pick(q.x, q.y) === i) return { ...q, i }; } } L.stage.focus(i); return any ? 'occluded' : 'turn'; });
      if (q === 'over') break; if (typeof q === 'string') { if (q === 'occluded') miss++; await p.waitForTimeout(650); continue; }
      await p.touchscreen.tap(q.x, q.y); taps++; await p.waitForTimeout(30);
      if (!await p.evaluate(i => lixian.g.gone.has(i), q.i)) miss++;
    }
    await p.waitForTimeout(2800);
    const r = await p.evaluate(() => ({ res: document.querySelector('.res h2')?.textContent, hearts: lixian.g.hearts, gone: lixian.g.gone.size, sw, vib: vib.length }));
    console.log(key, JSON.stringify({ total, taps, miss, afterBump: h1, ...r, err }));
    if (process.env.OUT) await p.screenshot({ path: `${process.env.OUT}/win-${key}.png` });
  }));
  await b.close();
})();
