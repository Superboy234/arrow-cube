// 注入遊戲頁面最前面：時間、計時器、requestAnimationFrame、CSS 動畫與亂數全部改由外面控制。
// 外面呼叫 __film.step(毫秒) 前進一格，跟電腦快慢無關，每次重拍的結果都一樣。
(() => {
  const real = { setTimeout: window.setTimeout.bind(window) };
  // 截圖會暫時把像素倍率改成 1，遊戲若剛好重算大小，畫面就變糊；一開始就固定住
  const DPR = window.devicePixelRatio; Object.defineProperty(window, 'devicePixelRatio', { get: () => DPR });
  const T0 = Date.UTC(2026, 4, 20, 4, 0, 0); // 固定日期，避開彩蛋的下雪日
  let now = 0, id = 1, rafs = [], seed = 20260520;
  const timers = new Map(), anims = new WeakMap();
  const D = Date;
  class FakeDate extends D { constructor(...a) { if (a.length) super(...a); else super(T0 + now); } static now() { return T0 + now; } }
  window.Date = FakeDate;
  performance.now = () => now;
  Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const add = (f, ms, every, a) => { const k = id++; timers.set(k, { f, at: now + Math.max(0, +ms || 0), every, a }); return k; };
  window.setTimeout = (f, ms, ...a) => add(f, ms, 0, a);
  window.setInterval = (f, ms, ...a) => add(f, ms, Math.max(4, +ms || 4), a);
  window.clearTimeout = window.clearInterval = k => { timers.delete(k); };
  window.requestAnimationFrame = f => { const k = id++; rafs.push([k, f]); return k; };
  window.cancelAnimationFrame = k => { rafs = rafs.filter(r => r[0] !== k); };
  // 讓 await 之後的程式先跑完，再往下走
  const settle = async () => { for (let i = 0; i < 6; i++) await null; };
  const css = () => {
    for (const a of document.getAnimations()) {
      let at = anims.get(a);
      if (at === undefined) { anims.set(a, at = now); a.pause(); }
      const end = a.effect?.getComputedTiming().endTime ?? Infinity, t = now - at;
      if (t >= end) a.finish(); else a.currentTime = t;
    }
  };
  // 準備階段不必真的畫到螢幕，省下大半時間；畫到貼圖的（例如先算好的背景）照畫
  for (const G of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) if (G) {
    const q = G.prototype, ext = q.getExtension; q.getExtension = function (n) { return n === 'KHR_parallel_shader_compile' ? null : ext.call(this, n); }; // 著色器同步編譯，快轉時背景才不會缺席
    const bind = q.bindFramebuffer; q.bindFramebuffer = function (t, f) { this.__off = !!f; return bind.call(this, t, f); };
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) if (q[k]) { const f = q[k]; q[k] = function (...a) { if (!window.__film.blind || this.__off) f.apply(this, a); }; }
  }
  window.__film = {
    blind: false,
    get now() { return now; },
    seed(n) { seed = n; },
    async step(ms) {
      const to = now + ms;
      for (;;) {
        let k = 0, best = null;
        for (const [i, t] of timers) if (t.at <= to && (!best || t.at < best.at)) { best = t; k = i; }
        if (!best) break;
        now = Math.max(now, best.at);
        if (best.every) best.at = now + best.every; else timers.delete(k);
        if (typeof best.f === 'function') best.f(...best.a);
        await settle();
      }
      now = to;
      const q = rafs; rafs = [];
      for (const [, f] of q) f(now);
      await settle(); css();
    },
    /** 等真實時間，給載入檔案用 */
    real: ms => new Promise(r => real.setTimeout(r, ms)),
  };
})();
