// 四軌音遊：音符與長條真的有畫出來、改按鍵有效、真的按鍵與四指觸控打得到、暫停接得回來、離開後首頁照常。
// 用法同 e2e.cjs（URL 指到 ?debug）。ONLY=desk、touch、mute 可以分開平行跑
const { chromium } = require('playwright'); const U = process.env.URL || 'http://127.0.0.1:5200/?debug'; let bad = 0; const ok = (n, c, x = '') => { console.log(c ? 'ok  ' : 'FAIL', n, x); if (!c) bad++; };
const run = k => !process.env.ONLY || process.env.ONLY === k;
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
async function page(b, o, init) {
  const c = await b.newContext({ locale: 'zh-TW', ...o }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.stack)); if (init) await p.addInitScript(init); await p.goto(U);
  const go = (f, a) => p.evaluate(f, a), nap = ms => p.waitForTimeout(ms), until = (f, a, ms = 25000) => p.waitForFunction(f, a, { timeout: ms }).then(() => true, () => false), L = a => p.locator(`#lanes [data-l="${a}"]`).click();
  await until(() => window.game && document.querySelector('.home') && game.stage.level === game.g.level); await nap(1500);
  const enter = async () => { await p.locator('[data-a=music]').click(); await p.locator('[data-a=lanes]').click(); await nap(300); };
  /** 等到某個時刻的前 ms 毫秒 */
  const at = (t, ms = 0) => go(([t, ms]) => new Promise(r => { const z = performance.now(), f = () => { if (performance.now() - z > 20000) return r(); const d = t - ms / 1000 - (game.lanes.now + (performance.now() - game.lanes.perf) / 1000); if (d < 0.001) r(); else setTimeout(f, d > 0.03 ? d * 500 : 0); }; f(); }), [t, ms]);
  return { c, p, errs, go, nap, until, L, enter, at };
}
/** 某一軌在畫面上某個秒數的顏色跟底色差多少：直接讀畫布，不信任程式自己說有畫 */
const shade = ([lane, s]) => { const L = game.lanes, y = L.y1 - (s - L.now) / (L.r.fall / game.data.settings.lanes.speed) * (L.y1 - L.y0), g = L.el.getContext('2d'), px = (x, y) => [...g.getImageData(Math.round(x * L.dpr), Math.round(y * L.dpr), 1, 1).data], w = L.fw / 4, x = L.x0 + (lane + 0.8) * w, a = px(x, y), b = px(L.x0 + (lane + 0.02) * w, y); return { diff: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), y, y0: L.y0, y1: L.y1 }; };
(async () => {
  const b = await chromium.launch({ args: ARGS });
  if (run('desk')) { // ── 桌機鍵盤 ──
    const { c, p, errs, go, nap, until, L, enter, at } = await page(b, { viewport: { width: 1000, height: 640 } }), launched = () => go(() => game.g.gone.size), hist = await go(() => history.length);
    await enter(); ok('從配樂選單進得去', await go(() => game.lanes.on && !document.querySelector('#lanes').hidden && !document.querySelector('#ui .sheet')));
    const g0 = await launched(); await nap(2500); ok('首頁方塊停住了', (await launched()) === g0 && await go(() => getComputedStyle(document.querySelector('#field')).visibility === 'hidden'));
    ok('每首歌、每個版本、八個級數都選得到', await go(() => document.querySelectorAll('[data-l^="song:"]').length === 44 && document.querySelectorAll('[data-l^="level:"]').length === 8));
    // 改按鍵：重複的擋下、改完立刻有效
    await L('setup'); await L('key:0'); await p.keyboard.press('j'); ok('重複的鍵會擋下來並說明', await go(() => game.data.settings.lanes.keys[0] === 'KeyD' && /第 3 軌/.test(document.querySelector('.lnsay').textContent)));
    await p.keyboard.press('a'); ok('改成別的鍵', await go(() => game.data.settings.lanes.keys[0] === 'KeyA' && JSON.parse(localStorage['arrow-cube']).settings.lanes.keys[0] === 'KeyA' && document.querySelector('[data-l="key:0"]').textContent === 'A'));
    await L('key:1'); await p.keyboard.press('Space'); await nap(100); ok('空白鍵也能綁，不會誤觸按鈕', await go(() => game.data.settings.lanes.keys[1] === 'Space' && !document.querySelector('#lanes .kb.wait'))); await L('key:1'); await p.keyboard.press('s');
    await p.locator('[data-v=speed]').fill('12'); ok('流速調得動', await go(() => game.data.settings.lanes.speed === 1.2)); await L('back');
    await L('level:0'); await L('song:plane'); await L('go');
    ok('音符會出現，不會卡在教學', await until(() => game.lanes.screen === 'play' && game.lanes.now > game.lanes.live[0].t - 0.6)); const first = await go(() => { const l = game.lanes.live[0]; return { t: l.t, lane: l.n.lane }; });
    const s1 = await go(shade, [first.lane, first.t]); ok('第一個音符真的畫在畫面上', s1.diff > 60 && s1.y > s1.y0 && s1.y < s1.y1, Math.round(s1.diff));
    // 真的按鍵：挑接下來的點與一條長條
    const keys = ['a', 's', 'j', 'k'], next = pick => go(pick => { const L = game.lanes, e = [...L.live].filter(l => !l.got && l.t > L.now + 0.35 && !L.live.some(o => o !== l && o.n.s === l.n.s)), l = e.find(l => (l.n.end !== undefined) === pick); return l && { i: L.live.indexOf(l), t: l.t, end: l.end, lane: l.n.lane }; }, pick);
    await at(first.t); await p.keyboard.down('d'); await p.keyboard.up('d'); if (first.lane === 0) ok('舊的鍵沒有作用', await go(() => game.lanes.perfect === 0));
    await p.keyboard.press(keys[first.lane]); ok('新的鍵打得到', await go(() => game.lanes.live[0].got > 0));
    let fine = 0; for (let k = 0; k < 5; k++) { const n = await next(false); await at(n.t, 4); await p.keyboard.press(keys[n.lane]); if (await go(i => game.lanes.live[i].got === 2, n.i)) fine++; } ok('照拍子按鍵打得到完美', fine >= 4, `${fine}/5`);
    const h = await next(true); await at(h.t, 4); await p.keyboard.down(keys[h.lane]); const mid = (h.t + h.end) / 2, up = Math.min(h.end, h.t + 0.7); await at(h.t + 0.15); const q = await go(shade, [h.lane, up]); ok('長條中間到尾巴都有畫出來', q.diff > 40 && q.y > q.y0, Math.round(q.diff));
    ok('按著長條有反應', await go(i => game.lanes.live[i].grip && !game.lanes.live[i].tail, h.i)); await at(Math.max(mid, h.end), 4); await p.keyboard.up(keys[h.lane]); ok('準時放開，尾巴算完美', await go(i => game.lanes.live[i].tail === 2, h.i));
    const h2 = await next(true); await at(h2.t, 4); await p.keyboard.down(keys[h2.lane]); await at(h2.t + 0.2); await p.keyboard.up(keys[h2.lane]); ok('太早放開，尾巴算漏', await go(i => game.lanes.live[i].got > 0 && game.lanes.live[i].tail === -1, h2.i));
    // 暫停與切到背景
    await p.keyboard.press('Escape'); const t0 = await go(() => ({ now: game.lanes.now, n: game.lanes.perfect + game.lanes.good + game.lanes.miss })); await nap(1200); ok('暫停後時間與判定都不動', await go(t => game.lanes.screen === 'pause' && game.lanes.now === t.now && game.lanes.perfect + game.lanes.good + game.lanes.miss === t.n, t0));
    await L('resume'); ok('繼續時從暫停的小節接回來，前面有預備拍', await until(t => game.lanes.now > -5 && game.lanes.now < t - 0.5, t0.now) && await until(t => game.lanes.now > t, t0.now)); ok('接回來沒有多算漏', await go(n => game.lanes.perfect + game.lanes.good + game.lanes.miss <= n + 1, t0.n));
    await go(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }); ok('切到背景自動暫停', await go(() => game.lanes.screen === 'pause')); await go(() => document.dispatchEvent(new Event('visibilitychange')));
    // 全部漏掉也不會提早結束
    await L('again'); await until(() => game.lanes.screen === 'play' && game.lanes.now > 9); ok('一直漏也不會強制結束', await go(() => game.lanes.miss > 5 && game.lanes.screen === 'play'));
    // 返回鍵：遊玩中先暫停，再退選歌，再回首頁
    await go(() => history.back()); await nap(400); const a = await go(() => game.lanes.screen); await go(() => history.back()); await nap(400); const d = await go(() => game.lanes.screen); await go(() => history.back()); ok('返回鍵一層一層退', a === 'pause' && d === 'pick' && await until(() => !game.lanes.on));
    ok('離開後首頁完整回來', await until(() => document.querySelector('.home') && !document.body.classList.contains('lanes') && game.g.demo && game.stage.level === game.g.level && ['home', 'noon'].includes(game.sound.track))); const g1 = await launched(); ok('方塊又開始自己解', await until(n => game.g.gone.size > n, g1)); ok('瀏覽紀錄沒有愈疊愈多', (await go(() => history.length)) <= hist + 1);
    await go(() => game.act('play')); ok('離開後照樣能開局', await until(() => !game.g.demo && game.stage.level === game.g.level)); ok('桌機沒有丟出錯誤', !errs.length, errs[0] ?? ''); await c.close();
  }
  if (run('touch')) { // ── 手機四指觸控 ──
    const { c, p, errs, go, nap, until, L, enter, at } = await page(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), cdp = await c.newCDPSession(p); await enter(); await L('level:2'); await L('song:boss'); await L('go'); await until(() => game.lanes.now > game.lanes.live[0].t - 0.6);
    const xy = n => ({ x: 390 * (n + 0.5) / 4, y: 740, id: n }), touch = (type, ls) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: ls.map(xy) });
    let fine = 0; for (let k = 0; k < 6; k++) { const n = await go(() => { const L = game.lanes, l = L.live.find(l => l.t > L.now + 0.35 && l.n.end === undefined && !L.live.some(o => o !== l && o.n.s === l.n.s)); return { i: L.live.indexOf(l), t: l.t, lane: l.n.lane }; }); await at(n.t, 5); await touch('touchStart', [n.lane]); await touch('touchEnd', []); if (await go(i => game.lanes.live[i].got === 2, n.i)) fine++; } ok('觸控打得到完美', fine >= 5, `${fine}/6`);
    await until(() => { const L = game.lanes, i = L.live.findIndex((l, i) => l.t > L.now + 0.3 && L.live[i + 1]?.n.s === l.n.s && l.n.end === undefined && L.live[i + 1].n.end === undefined); if (i < 0 || L.live[i].t > L.now + 0.9) return false; window.pair = i; return true; }, null, 60000);
    const w = await go(() => ({ i: pair, t: game.lanes.live[pair].t, ls: [game.lanes.live[pair].n.lane, game.lanes.live[pair + 1].n.lane] })); await at(w.t, 6); await touch('touchStart', w.ls); await touch('touchEnd', []); ok('雙押兩指一起打得到', await go(i => game.lanes.live[i].got > 0 && game.lanes.live[i + 1].got > 0, w.i));
    await touch('touchStart', [0, 1, 2, 3]); ok('四指同時都認得', await go(() => game.lanes.held.every(h => h.size === 1))); await touch('touchEnd', []); ok('放開後都收掉', await go(() => game.lanes.held.every(h => !h.size)));
    // 每首歌、每級都真的有音落下，到結算：把時間撥到最後
    await go(() => { const L = game.lanes; L.auto = true; const t = L.c.len * L.c.six - 1.2; L.live.forEach(l => { if (l.t < t) { if (!l.got) { l.got = 2; L.perfect++; } if (l.n.end !== undefined && l.end < t && !l.tail) l.tail = 2; } }); L.from += Math.round((t - L.now) / L.c.six); }); ok('打完會結算', await until(() => game.lanes.screen === 'end')); ok('自動打的不記成績', await go(() => !game.data.lanes['boss:2']));
    await go(() => { game.lanes.auto = false; }); await L('again'); await until(() => game.lanes.now > -1.5); await go(() => { const L = game.lanes; L.live.forEach(l => { l.got = 2; if (l.n.end !== undefined) l.tail = 2; L.perfect++; }); L.top = 77; L.finish(); }); await L('pick'); ok('最佳成績記得住，選歌看得到', await go(() => game.data.lanes['boss:2'].acc === 10000 && game.data.lanes['boss:2'].full === 2 && /100%/.test(document.querySelector('[data-l="song:boss"]').textContent)));
    ok('手機沒有丟出錯誤', !errs.length, errs[0] ?? ''); await c.close();
  }
  if (run('mute')) { // ── 聽音樂校正：固定晚 80 毫秒點，量出來就該是 80 左右 ──
    const { c, go, until, L, enter } = await page(b, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, locale: 'en-US' }); await enter(); await L('setup'); await L('tap'); await until(() => game.lanes.screen === 'tap' && game.sound.place().lead > 1);
    await go(() => new Promise(r => { let last = -1; const T = 15 / 100 * 4, f = () => { if (game.lanes.screen !== 'tap') return r(); const x = game.sound.place().lead * 15 / 100 - 0.08, k = Math.floor(x / T); if (k > last && x > 0) { if (last >= 0) document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', key: 'd', bubbles: true })); last = k; } setTimeout(f, 2); }; setTimeout(f, 200); }));
    const lag = await go(() => game.data.settings.lanes.lag); ok('聽音樂校正量得準', Math.abs(lag - 80) <= 25, `${lag} ms`); await c.close();
  }
  if (run('mute')) { // ── 音訊起不來：照時鐘跑 ──
    const { c, p, errs, go, nap, until, L, enter, at } = await page(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, () => { window.AudioContext = window.webkitAudioContext = class { constructor() { throw new Error('no audio'); } }; });
    await enter(); await L('go'); ok('沒有音訊也會動', await until(() => !game.sound.ctx && game.lanes.screen === 'play' && game.lanes.now > game.lanes.live[0].t));
    const m = await go(() => { const L = game.lanes, l = L.live.find(l => l.t > L.now + 0.4 && l.n.end === undefined); return { i: L.live.indexOf(l), t: l.t, lane: l.n.lane }; }); await at(m.t, 5); await p.touchscreen.tap(390 * (m.lane + 0.5) / 4, 740); ok('沒有音訊也打得到', await go(i => game.lanes.live[i].got > 0, m.i)); ok('沒有音訊時沒有丟出錯誤', !errs.length, errs[0] ?? ''); await c.close();
  }
  await b.close(); console.log(bad ? `${bad} 項失敗` : '全部通過'); process.exit(bad ? 1 : 0);
})();
