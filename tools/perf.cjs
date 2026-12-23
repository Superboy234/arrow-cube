// 效能量測：固定步長手動推進畫面，分開量 CPU（遊戲邏輯與送指令）與 GPU（軟體繪圖，只能拿來前後比較）。
// 用法：URL 指到 ?debug；JSON=檔名 會存成 JSON，BASE=檔名 會跟那份並排。CPU=4 模擬四倍慢的手機。
const { chromium } = require('playwright'), fs = require('fs');
const U = process.env.URL || 'http://127.0.0.1:5200/?debug', SLOW = +(process.env.CPU || 4), W = +(process.env.W || 390), H = +(process.env.H || 780), DPR = +(process.env.DPR || 1);
const ONLY = (process.env.ONLY || 'load,frames,leak').split(',');
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * p))] : 0; }, r = (x, d = 2) => +x.toFixed(d);
const T0 = Date.now(), log = k => process.env.V && console.log(`[${((Date.now() - T0) / 1000).toFixed(1)}s] ${k}`);
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] }), out = {};
  const open = async () => { const c = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, hasTouch: true, isMobile: true, locale: 'zh-TW' }); const p = await c.newPage(); p.on('pageerror', e => console.log('ERR', e.stack.slice(0, 300))); return p; };
  const seen = () => { localStorage.setItem('arrow-cube', JSON.stringify({ v: 1, ver: 'x', seen: Object.fromEntries(['mboss', 'mturn', 'mvolley', 'mlock', 'mpair', 'cube', 'fold', 'zoom', 'hold', 'energy', 'block', 'hintStar'].map(k => [k, 1])) })); };
  if (ONLY.includes('load')) {
    const p = await open(), cdp = await p.context().newCDPSession(p); await p.addInitScript(seen);
    await p.addInitScript(() => { window.__long = []; new PerformanceObserver(l => l.getEntries().forEach(e => __long.push(e.duration))).observe({ type: 'longtask', buffered: true }); });
    await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 7.5e5 / 8 }); await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW });
    let bytes = 0; cdp.on('Network.dataReceived', e => (bytes += e.encodedDataLength || e.dataLength)); const t0 = Date.now();
    await p.goto(U, { waitUntil: 'commit' }); await p.waitForFunction(() => window.game && document.querySelector('.home,.hud'), null, { timeout: 60000 }); const ready = Date.now() - t0, atReady = bytes; await p.waitForTimeout(2500);
    out.load = await p.evaluate(() => { const f = performance.getEntriesByName('first-contentful-paint')[0]; return { fcp: Math.round(f?.startTime ?? -1), longTasks: __long.length, longest: Math.round(Math.max(0, ...__long)), blocking: Math.round(__long.reduce((a, d) => a + Math.max(0, d - 50), 0)) }; });
    Object.assign(out.load, { ready, kbAtReady: Math.round(atReady / 1024), kbTotal: Math.round(bytes / 1024) }); await p.context().close(); log('load');
  }
  if (ONLY.includes('frames')) {
    const p = await open(), cdp = await p.context().newCDPSession(p); await p.addInitScript(seen); await p.goto(U); await p.waitForFunction(() => window.game); await p.waitForTimeout(800);
    await p.evaluate(() => {
      const s = game.stage, gl = s.renderer.getContext(), px = new Uint8Array(4); let up = 0;
      for (const k of ['bufferData', 'bufferSubData', 'texImage2D', 'texSubImage2D']) { const f = gl[k].bind(gl); gl[k] = (...a) => { const v = a.find(x => ArrayBuffer.isView(x)); if (v) up += k === 'bufferSubData' && a[4] ? a[4] * v.BYTES_PER_ELEMENT : v.byteLength; return f(...a); }; }
      window.__warm = n => { for (let i = 0; i < n; i++) s.frame(0.05); };
      window.__run = (n, each) => { const cpu = [], gpu = [], tri = [], call = [], ups = []; for (let i = 0; i < n; i++) { each?.(i); up = 0; const a = performance.now(), d = s.frame(1 / 60), c = performance.now(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const e = performance.now(); if (!d) continue; cpu.push(c - a); gpu.push(e - c); tri.push(s.renderer.info.render.triangles); call.push(s.renderer.info.render.calls); ups.push(up / 1024); } return { cpu, gpu, tri, call, ups, n }; };
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOW });
    // 每個場景：[名稱, 關卡, 準備到第幾幀, 量幾幀, 每幀動作]
    const SC = [
      ['進場', ['cube', 3, 0, 7], 0, 40, ''], ['轉動', ['cube', 3, 0, 7], 30, 16, 'game.stage.drag(9, 3)'], ['靜止', ['cube', 3, 0, 7], 120, 60, ''],
      ['連放', ['cube', 2, 0, 7], 30, 40, 'if (i % 5 === 0) game.tap(game.bestFree())'], ['一口氣全放', ['cube', 3, 0, 7], 30, 40, 'if (i === 0) for (let k = 0; k < 24; k++) game.tap(game.bestFree())'],
      ['Boss 進場', ['cube', 3, 32, 7], 0, 40, ''], ['Boss 連放', ['cube', 3, 32, 7], 30, 40, 'game.g.stun = 9e9; if (i % 4 === 0) game.tap(game.bestFree())'],
    ];
    out.frames = {};
    for (const [name, ref, warm, n, act] of SC) {
      const x = await p.evaluate(async ([ref, warm, n, act]) => {
        const t = performance.now(); game.start(game.freeRef(...ref), true); await new Promise(r => setTimeout(r, 60)); for (let w = 0; w < 80 && game.stage.level !== game.g.level; w++) await new Promise(r => setTimeout(r, 20)); const f = new Function('i', act); __warm(warm); return __run(n, f);
      }, [ref, warm, n, act]);
      log(name); const v = out.frames[name] = { drawn: x.cpu.length, cpu50: r(q(x.cpu, .5)), cpu95: r(q(x.cpu, .95)), cpuMax: r(Math.max(0, ...x.cpu)), gpu50: r(q(x.gpu, .5), 1), calls: Math.max(0, ...x.call), ktri: r(Math.max(0, ...x.tri) / 1000, 1), upKB: r(q(x.ups, .5), 0), upMax: r(Math.max(0, ...x.ups), 0) };
    }
    // 關卡產生時間（卡住主執行緒多久）
    out.gen = await p.evaluate(() => Object.fromEntries([['平面極限', ['flat', 3, 0]], ['立方普通', ['cube', 1, 0]], ['立方極限', ['cube', 3, 0]], ['翻稜極限', ['fold', 3, 0]], ['Boss 極限', ['cube', 3, 32]]].map(([k, a]) => { const t = []; for (let i = 0; i < 6; i++) { const s = performance.now(); game.start(game.freeRef(...a, 50 + i), true); t.push(performance.now() - s); } t.sort((x, y) => x - y); return [k, { ms50: Math.round(t[3]), max: Math.round(t[5]) }]; })));
    log('frames');
    await p.context().close();
  }
  if (ONLY.includes('leak')) {
    const p = await open(); await p.addInitScript(seen); await p.goto(U); await p.waitForFunction(() => window.game); await p.waitForTimeout(800);
    out.leak = await p.evaluate(async () => { const s = game.stage, at = async n => { for (let i = 0; i < n; i++) { game.start(game.freeRef(['cube', 'fold', 'flat', 'cube'][i % 4], i % 3, i % 8 === 7 ? 32 : 0, i), true); for (let w = 0; w < 60 && s.level !== game.g.level; w++) await new Promise(r => setTimeout(r, 30)); for (let k = 0; k < 4; k++) game.tap(game.bestFree()); s.frame(1 / 60); } gc?.(); await new Promise(r => setTimeout(r, 300)); gc?.(); return { heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), geo: s.renderer.info.memory.geometries, tex: s.renderer.info.memory.textures, prog: s.renderer.info.programs.length, dom: document.querySelectorAll('*').length }; }; const a = await at(12), b = await at(28); return { after12: a, after40: b }; });
    await p.context().close();
  }
  await b.close();
  const base = process.env.BASE && fs.existsSync(process.env.BASE) ? JSON.parse(fs.readFileSync(process.env.BASE, 'utf8')) : null;
  const show = (o, z, pad = '') => { for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object') { console.log(pad + k + '：' + Object.entries(v).filter(([, x]) => typeof x !== 'object').map(([n, x]) => `${n} ${x}${z?.[k]?.[n] !== undefined && z[k][n] !== x ? `（原 ${z[k][n]}）` : ''}`).join('　')); show(Object.fromEntries(Object.entries(v).filter(([, x]) => x && typeof x === 'object')), z?.[k], pad + '  '); } };
  show(out, base); if (process.env.JSON) fs.writeFileSync(process.env.JSON, JSON.stringify(out, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
