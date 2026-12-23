// 放著不動時耗多少：真的時鐘跑 SECS 秒，量主執行緒的 JS、排版與樣式重算時間、繪製指令次數、迴圈跑了幾次。
// 繪製指令只數不真的畫，軟體繪圖才不會拖慢迴圈。URL='A B' 可以一次比兩版。
const { chromium } = require('playwright'); const URLS = (process.env.URL || 'http://127.0.0.1:5200/?debug').split(' '), SECS = +(process.env.SECS || 10), ONLY = process.env.ONLY?.split(','), RATE = +(process.env.CPU || 1);
const SC = {
  首頁: '', 首頁減少動態: 'game.act("tog:calm")', 關卡: 'game.start(game.freeRef("cube", 2, 0, 7), true)', 關卡減少動態: 'game.act("tog:calm"); game.start(game.freeRef("cube", 2, 0, 7), true)',
  Boss外層: 'game.start(game.freeRef("cube", 2, 32, 5), true)', Boss減少動態: 'game.act("tog:calm"); game.start(game.freeRef("cube", 2, 32, 5), true)', Boss開設定: 'game.start(game.freeRef("cube", 2, 32, 5), true); setTimeout(() => game.act("settings"), 2500)',
  音遊選歌: 'game.act("lanes")', 音遊暫停: 'game.act("lanes"); setTimeout(() => game.lanes.act("go"), 400); setTimeout(() => game.lanes.pause(), 3000)',
};
function count() {
  localStorage.setItem('arrow-cube', JSON.stringify({ v: 1, ver: 'x', seen: Object.fromEntries(['mboss', 'mturn', 'cube', 'fold', 'zoom', 'hold', 'energy', 'block', 'hintStar', 'duel'].map(k => [k, 1])) }));
  const N = window.__n = { raf: 0, timer: 0, draw: 0, ink: 0 }; window.__skip = false; let on = false; window.__on = v => { on = v; for (const k in N) N[k] = 0; };
  const R = requestAnimationFrame.bind(window), T = setTimeout.bind(window), I = setInterval.bind(window); window.requestAnimationFrame = f => R(t => { if (on) N.raf++; f(t); }); window.setTimeout = (f, ms, ...a) => T(() => { if (on) N.timer++; f(...a); }, ms); window.setInterval = (f, ms, ...a) => I(() => { if (on) N.timer++; f(...a); }, ms);
  for (const P of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype]) for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) if (P[k]) { const f = P[k]; P[k] = function (...a) { if (on) N.draw++; if (!window.__skip) f.apply(this, a); }; }
  const G = CanvasRenderingContext2D.prototype; for (const k of ['stroke', 'fill', 'fillRect', 'drawImage']) { const f = G[k]; G[k] = function (...a) { if (on) N.ink++; return f.apply(this, a); }; }
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] }), rows = [];
  for (const [name, go] of Object.entries(SC)) { if (ONLY && !ONLY.includes(name)) continue; for (const [n, U] of URLS.entries()) {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'zh-TW', serviceWorkers: 'block' }), p = await c.newPage(), cdp = await c.newCDPSession(p); p.on('pageerror', e => console.log('ERR', name, e.message)); await p.addInitScript(count); await p.goto(U);
    await p.waitForFunction(() => window.game && !document.querySelector('#boot')); await p.evaluate(go => { window.__skip = true; new Function(go)(); }, go); await p.waitForTimeout(5500);
    await cdp.send('Performance.enable'); if (RATE > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE }); const M = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
    await p.evaluate(() => __on(true)); const a = await M(); await p.waitForTimeout(SECS * 1000); const z = await M(), k = await p.evaluate(() => ({ ...__n })), d = x => Math.round((z[x] - a[x]) * 1000);
    rows.push({ 場景: name, 版: 'AB'[n], JS毫秒: d('ScriptDuration'), 樣式毫秒: d('RecalcStyleDuration'), 排版毫秒: d('LayoutDuration'), 主執行緒毫秒: d('TaskDuration'), 樣式次數: z.RecalcStyleCount - a.RecalcStyleCount, 排版次數: z.LayoutCount - a.LayoutCount, 每秒幾格: Math.round(k.raf / SECS), 計時器: k.timer, 繪製: k.draw, '2D筆': k.ink }); await c.close();
  } }
  console.table(rows); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
