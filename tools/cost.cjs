// 每幀成本：把時鐘、亂數與計時器都換成假的，一格一格推，兩個版本才會畫到同一瞬間。
// 量 JS 時間（CPU 節流）、draw call、上傳量、uniform 次數、2D 畫布的筆劃與新配置的記憶體。軟體繪圖的時間只能拿來前後比較。
// 用法：URL='A網址 B網址' 會交錯量（ROUNDS 輪）；CPU=4；ONLY=首頁,核心戰；THEME、SKIN 指定配色與箭的樣式；SHOT=資料夾 只存兩個畫布的逐格畫面（給 same.cjs 比對）
const { chromium } = require('playwright'), fs = require('fs');
const URLS = (process.env.URL || 'http://127.0.0.1:5200/?debug').split(' '), RATE = +(process.env.CPU || 4), DPR = +(process.env.DPR || 1), SHOT = process.env.SHOT, ROUNDS = SHOT ? 1 : +(process.env.ROUNDS || 3), W = +(process.env.W || 390), H = +(process.env.H || 844), THEME = process.env.THEME, SKIN = process.env.SKIN, SHOTS = +(process.env.SHOTS || 6);
const mid = a => [...a].sort((x, y) => x - y)[a.length >> 1] ?? 0, q95 = a => [...a].sort((x, y) => x - y)[Math.floor(a.length * .95)] ?? 0, r = (x, d = 2) => +x.toFixed(d);
const CLEAR = 'let k = 0; while (game.bestFree() >= 0 && k++ < 400) { game.g.stun = 9e9; game.g.atk = null; game.tap(game.bestFree()); }';
// 名稱：[開局, 暖身幾格, 量幾格, 每格做的事]
const SC = {
  首頁: ['', 60, 90, ''],
  靜止: ["game.start(game.freeRef('cube', 2, 0, 7), true)", 200, 60, ''],
  轉動: ["game.start(game.freeRef('cube', 2, 0, 7), true)", 90, 60, 'game.stage.drag(9, i % 20 < 10 ? 3 : -3)'],
  連放: ["game.start(game.freeRef('cube', 3, 0, 7), true)", 90, 60, 'if (i % 8 === 0) game.tap(game.bestFree())'],
  平面: ["game.start(game.freeRef('flat', 2, 0, 7), true)", 90, 60, 'if (i % 8 === 0) game.tap(game.bestFree())'],
  Boss火球: ["game.start(game.freeRef('cube', 3, 32, 7), true)", 90, 60, "game.g.stun = 9e9; if (i === 0) game.stage.orbit(3, 5, 60); if (i % 20 === 5) game.tap(game.bestFree())"],
  Boss出招: ["game.start(game.freeRef('cube', 2, 32, 5), true)", 90, 60, "if (i === 0) { game.tap(game.bestFree()); game.g.stun = 0; game.g.turn = 0; game.g.charge = 0.999; }"],
  破殼: ["game.start(game.freeRef('cube', 1, 32, 7), true)", 90, 150, 'game.g.stun = 9e9; game.g.atk = null; if (i % 2 === 0 && game.bestFree() >= 0) game.tap(game.bestFree()); if (i === 60) game.stage.guard(true)'],
  清空: ["game.start(game.freeRef('fold', 0, 0, 7), true)", 90, 90, 'if (i % 3 === 0 && game.bestFree() >= 0) game.tap(game.bestFree()); if (i === 40) game.stage.markFailed(game.g.level.arrows.findIndex((a, k) => !game.g.gone.has(k)))'],
  核心戰: ["game.data.seen.duel = 1; game.start(game.freeRef('cube', 3, 32, 7), true)", 90, 90, 'game.duel.auto = true', CLEAR],
  音遊四軌: ["Object.assign(game.data.settings.lanes, { style: 'lane', level: 6 }); game.act('lanes'); game.lanes.auto = true; setTimeout(() => game.lanes.act('go'), 200)", 900, 120, ''],
  音遊箭頭: ["Object.assign(game.data.settings.lanes, { style: 'arrow', level: 6 }); game.act('lanes'); game.lanes.auto = true; setTimeout(() => game.lanes.act('go'), 200)", 900, 120, ''],
  過場: ["game.data.seen.duel = 1; game.start(game.freeRef('cube', 3, 32, 7), true)", 90, 90, 'game.duel.auto = true', CLEAR, true],
};
function fake({ theme, skin }) {
  localStorage.setItem('arrow-cube', JSON.stringify({ v: 1, ver: 'x', settings: { ...(theme && { theme }), ...(skin && { skin }) }, seen: Object.fromEntries(['mboss', 'mturn', 'mvolley', 'mlock', 'mpair', 'cube', 'fold', 'zoom', 'hold', 'energy', 'block', 'hintStar', 'duel'].map(k => [k, 1])) }));
  const real = performance.now.bind(performance), st = window.setTimeout.bind(window); let t = 1000, id = 1, seed = 7, frames = new Map(), timers = new Map();
  Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  performance.now = () => t; const d0 = 1.76e12; Date.now = () => d0 + t;
  window.requestAnimationFrame = f => (frames.set(++id, f), id); window.cancelAnimationFrame = i => frames.delete(i);
  window.setTimeout = (f, ms = 0, ...a) => (timers.set(++id, { at: t + (+ms || 0), f: () => f(...a) }), id); window.clearTimeout = window.clearInterval = i => timers.delete(i);
  window.setInterval = (f, ms, ...a) => { const me = ++id, go = () => { timers.set(me, { at: t + ms, f: go }); f(...a); }; timers.set(me, { at: t + ms, f: go }); return me; };
  const N = window.__n = { raf: 0, draw: 0, up: 0, uni: 0, path: 0, ink: 0 }, gls = window.__gl = [];
  const GC = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, o) { const c = GC.call(this, k, /webgl/.test(k) ? { ...o, preserveDrawingBuffer: !!window.__shot } : o); if (c && /webgl/.test(k) && !gls.includes(c)) gls.push(c); return c; };
  for (const P of [WebGL2RenderingContext.prototype, WebGLRenderingContext.prototype]) {
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) if (P[k]) { const f = P[k]; P[k] = function (...a) { N.draw++; if (!window.__skip) return f.apply(this, a); }; }
    for (const k of ['bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D']) { const f = P[k]; P[k] = function (...a) { const v = a.find(x => ArrayBuffer.isView(x)); if (v) N.up += k === 'bufferSubData' && a[4] ? a[4] * v.BYTES_PER_ELEMENT : v.byteLength; return f.apply(this, a); }; }
    for (const k of Object.getOwnPropertyNames(P)) if (/^uniform[1-4M]/.test(k)) { const f = P[k]; P[k] = function (...a) { N.uni++; return f.apply(this, a); }; }
  }
  const G = CanvasRenderingContext2D.prototype; for (const k of ['lineTo', 'moveTo']) { const f = G[k]; G[k] = function (x, y) { N.path++; f.call(this, x, y); }; } for (const k of ['stroke', 'fill', 'fillRect']) { const f = G[k]; G[k] = function (...a) { N.ink++; return f.apply(this, a); }; }
  window.__real = real; window.__sleep = ms => new Promise(f => st(f, ms));
  /** 推進一格，回傳 JS 花的時間；raf 平均超過 1 就是有兩條迴圈同時在跑 */
  window.__step = () => { t += 1000 / 60; const a = real(); for (const [k, v] of [...timers]) if (v.at <= t && timers.has(k)) { timers.delete(k); v.f(); } const l = [...frames.values()]; N.raf += l.length; frames.clear(); for (const f of l) f(t); return real() - a; };
}
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] }), all = {};
  for (let k = 0; k < ROUNDS; k++) for (const [n, U] of (k & 1 ? [...URLS.entries()].reverse() : URLS.entries())) {
    const c = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, hasTouch: true, isMobile: true, locale: 'zh-TW', serviceWorkers: 'block' });
    for (const [name, [go, warm, len, act, then, cut]] of Object.entries(SC)) {
      if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) continue;
      const p = await c.newPage(), cdp = await c.newCDPSession(p); p.on('pageerror', e => console.log('ERR', name, e.stack.slice(0, 300))); if (SHOT) await p.addInitScript(() => { window.__shot = 1; }); await p.addInitScript(fake, { theme: THEME, skin: SKIN });
      const T = Date.now(), lap = k => process.env.V && console.log('  ', k, Date.now() - T); await p.goto(U); await p.waitForFunction(() => window.game, null, { polling: 50 }); lap('載入');
      await p.evaluate(async ([go, warm, then, cut]) => {
        const run = async n => { for (let i = 0; i < n; i++) { __step(); if (i % 8 === 0) await __sleep(1); } }, s = game.stage;
        for (let i = 0; i < 400 && (!s.level || s.cold || document.querySelector('#boot')); i++) { __step(); await __sleep(8); } window.__skip = true; for (let i = 0; i < 90; i++) { __step(); if (i % 4 === 0) await __sleep(1); }
        s.relief = () => false; s.adapt = () => {}; game.back.measure = () => {};
        // 譜面的時間跟著假時鐘走
        let t0 = 0; const six = () => (game.lanes?.on ? game.lanes : game.duel).c?.six ?? 0.1, sg = game.sound.go.bind(game.sound); game.sound.go = (...a) => { sg(...a); if (game.lanes?.on) t0 = performance.now(); }; game.sound.place = () => ({ lead: 0, body: t0 ? (performance.now() - t0) / 1000 / six() - 16 : NaN }); const st = game.duel.start.bind(game.duel); game.duel.start = (...a) => { st(...a); t0 = performance.now(); };
        window.__skip = true; /* 暖身只跑邏輯不真的畫，軟體繪圖才不會等半天 */ if (go) { new Function(go)(); for (let i = 0; i < 200 && (game.lanes?.on ? game.lanes.screen !== 'play' : s.level !== game.g.level || game.g.demo); i++) { __step(); await __sleep(10); } }
        await run(warm); if (then) { new Function(then)(); for (let i = 0; i < 900 && !game.duel.on; i++) { __step(); if (i % 8 === 0) await __sleep(1); } game.duel.auto = true; await run(cut ? 60 : 480); if (cut) { const d = game.duel; t0 = performance.now() - (d.c.shield[0] + 16) * six() * 1000 + 100; d.live = d.live.filter(l => l.t > d.c.shield[0] * six()); } } window.__skip = false; if (!window.__shot) for (let i = 0; i < 3; i++) __step();
      }, [go, warm, then, !!cut]);
      lap('暖身'); if (SHOT) {
        const dir = `${SHOT}/${n}`; fs.mkdirSync(dir, { recursive: true });
        for (let f = 0; f < SHOTS; f++) { const l = await p.evaluate(([f, len, act, SHOTS]) => { const go = new Function('i', act), m = Math.floor(len / SHOTS); for (let i = f * m; i < (f + 1) * m; i++) { window.__skip = i < (f + 1) * m - 4; go(i); __step(); } return ['#b', '#c', '#duel'].map(k => document.querySelector(k)).concat(game.lanes?.on ? game.lanes.el : []).map(c => c.toDataURL('image/png')); }, [f, len, act, SHOTS]); l.forEach((d, i) => fs.writeFileSync(`${dir}/${name}-${f}-${'bcde'[i]}.png`, Buffer.from(d.split(',')[1], 'base64'))); }
        await p.close(); continue;
      }
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
      const x = await p.evaluate(([len, act, GPU]) => {
        const go = new Function('i', act), px = new Uint8Array(4), sync = () => { for (const g of __gl) g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); }, js = [], gpu = []; let heap = 0; sync(); gc(); let h = performance.memory.usedJSHeapSize; const n0 = { ...__n }; let drawn = 0;
        window.__skip = true; for (let i = 0; i < len; i++) { go(i); const d = __n.draw + __n.ink; js.push(__step()); if (__n.draw + __n.ink > d) drawn++; const e = performance.memory.usedJSHeapSize; if (e > h) heap += e - h; h = e; }
        const o = { js, gpu, drawn: drawn / len, kbHeap: heap / len / 1024 }; for (const k in __n) o[k] = (__n[k] - n0[k]) / len; o.up /= 1024; window.__skip = false; for (let i = 0; i < GPU; i++) { go(len + i); __step(); const a = __real(); sync(); gpu.push(__real() - a); } return o;
      }, [len, act, +(process.env.GPU ?? 8)]);
      if (process.env.V) console.log(name, n, Math.round(performance.now() / 1000)); const o = ((all[name] ??= {})[n] ??= []); o.push(x); await p.close();
    }
    await c.close();
  }
  await b.close(); if (SHOT) return;
  const out = {}; console.log(`CPU ${RATE}x，DPR ${DPR}，${ROUNDS} 輪交錯\n| 場景 | 版 | JS 中位 ms | JS p95 | JS 最大 | 軟體繪圖 ms | 有畫的格 | 每格迴圈 | draw | 上傳 KB | uniform | 2D 點 | 2D 筆 | 新配置 KB |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|`);
  for (const [name, v] of Object.entries(all)) for (const [n, l] of Object.entries(v)) { const m = k => mid(l.map(x => x[k])), o = { js: r(mid(l.map(x => mid(x.js)))), p95: r(mid(l.map(x => q95(x.js)))), max: r(mid(l.map(x => Math.max(...x.js)))), gpu: r(mid(l.map(x => mid(x.gpu))), 1), drawn: r(m('drawn')), raf: r(m('raf')), draw: r(m('draw'), 1), up: r(m('up'), 1), uni: r(m('uni'), 0), path: r(m('path'), 0), ink: r(m('ink'), 1), heap: r(m('kbHeap'), 1) }; (out[name] ??= {})[n] = o; console.log(`| ${name} | ${'ABCD'[n]} | ${Object.values(o).join(' | ')} |`); }
  if (process.env.JSON) fs.writeFileSync(process.env.JSON, JSON.stringify(out, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
