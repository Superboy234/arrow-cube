// 連擊與 Boss 戰的流程，跟 e2e.cjs 分開才能同時跑。
const { chromium } = require('playwright'); const U = process.env.URL || 'http://127.0.0.1:5200/?debug';
let bad = 0; const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) bad++; };
(async () => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=user-gesture-required'] });
const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'zh-TW' }); const p = await c.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.stack));
const cdp = await c.newCDPSession(p), T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
await p.goto(U); await p.waitForTimeout(1500);
await p.evaluate(() => { game.data.seen.mboss = 1; game.start(game.freeRef('cube', 1, 0, 77), true); }); await p.waitForTimeout(1800);
ok('連擊累加，撞到歸零', await p.evaluate(() => { const g = game.g; for (let k = 0; k < 6; k++) game.tap(game.bestFree()); const n = g.hits, shown = document.querySelector('#cb b')?.textContent; const i = g.level.arrows.findIndex((a, i) => !g.gone.has(i) && !game.isFree(i)); game.tap(i); return n === 6 && shown === '6' && g.hits === 0 && g.topHits === 6 && game.data.stats.hits >= 6; }));
await p.evaluate(() => game.start(game.freeRef('cube', 2, 32, 5), true)); await p.waitForTimeout(2200);
ok('Boss：內層蓋著點不到，血條分層', await p.evaluate(() => { const L = game.g.level, i = L.layer.indexOf(1); return document.querySelectorAll('.hp b').length === 3 && game.stage.covered(i) && !game.isFree(i) && L.arrows.every((a, k) => { const q = game.stage.project(a.cells.at(-1)), h = q.front ? game.stage.pick(q.x, q.y) : -1; return h < 0 || L.layer[h] === 0; }); }));
ok('Boss：專屬配樂與場景', await p.evaluate(() => { const lair = () => getComputedStyle(document.documentElement).getPropertyValue('--bg0').trim() === '#2a0d12'; return ['boss', 'whitenight', 'overload'].includes(game.sound.track) && lair(); }));
ok('Boss：火環第一支箭之後才開始燒', await p.evaluate(() => game.g.charge < 0)); await p.evaluate(() => { game.tap(game.bestFree()); game.g.charge = 0.99; }); await p.waitForTimeout(700);
ok('Boss：火環燒滿扣一顆心並歸零', await p.evaluate(() => game.g.hearts === 2 && game.g.charge < 0.1 && game.g.stun > 0));
ok('Boss：放走箭壓回火環', await p.evaluate(() => { game.g.charge = 0.8; game.tap(game.bestFree()); return game.g.charge < 0.6; })); await p.evaluate(() => { game.g.hearts = 3; game.g.charge = 0; game.g.stun = 30; });
const cross = await p.evaluate(() => { const g = game.g, L = g.level, out = i => L.layer[i] === 0;
  // 一支一支放外層的箭，直到出現「露出來、但被外層擋住」的內層箭
  for (let k = 0; k < 99; k++) { const c = L.arrows.findIndex((a, i) => L.layer[i] === 1 && !L.need[i].some(x => !g.gone.has(x)) && (game.blocker(i)?.k ?? -1) >= L.own[i]); if (c >= 0) return [c, game.blocker(c).by, L.layer[game.blocker(c).by]]; const f = L.arrows.findIndex((a, i) => out(i) && game.isFree(i)); if (f < 0) return null; game.tap(f); } });
await p.waitForTimeout(2500);
ok('Boss：打破的面會消失', await p.evaluate(() => game.stage.broken.size > 0 && game.stage.mats[0].uniforms.uGone.value.some(v => v)));
await p.evaluate(c => game.tap(c[0]), cross); await p.waitForTimeout(1200);
ok('Boss：內層的箭撞上外牆', !!cross && cross[2] === 0 && await p.evaluate(c => game.g.failed.has(c[0]) && game.g.hearts === 2, cross));
const mid = await p.evaluate(() => [game.g.gone.size, game.stage.broken.size]); await p.evaluate(() => game.act('home')); await p.waitForTimeout(900); await p.evaluate(() => game.act('play')); await p.waitForTimeout(1500);
ok('Boss：離開再回來接得上', await p.evaluate(m => game.g.gone.size === m[0] && game.stage.broken.size === m[1], mid));
await p.evaluate(() => { let k = 0; while (game.bestFree() >= 0 && k++ < 200) game.tap(game.bestFree()); }); await p.waitForTimeout(2600);
ok('Boss：最後一層整顆裂開', await p.evaluate(() => { const m = game.stage.mats; return m[m.length - 1].uniforms.uCrack.value > 0.9; }));
ok('Boss：核心現身，還沒過關', await p.evaluate(() => game.g.core === 3 && !game.g.over && game.data.stats.boss === 0));
await p.evaluate(() => game.act('home')); await p.waitForTimeout(900); await p.evaluate(() => game.act('play')); await p.waitForTimeout(3000);
ok('Boss：核心階段離開再回來', await p.evaluate(() => game.g.core === 3 && game.g.gone.size === game.g.level.arrows.length));
// 拍位凍住再點，免得慢速機器上點下去時拍子已經跑掉
const hold = v => p.evaluate(v => Object.defineProperty(game.g, 'pos', { configurable: true, get: () => v, set() {} }), v), hitCore = async () => { const c = await p.evaluate(() => game.stage.worldToScreen([0, 0, 0])); await p.touchscreen.tap(c.x, c.y); await p.waitForTimeout(500); };
await hold(2); await hitCore(); ok('Boss：光圈沒貼上時點了不算', await p.evaluate(() => game.g.core === 3));
await hold(4.2); for (let k = 0; k < 3; k++) await hitCore();
await p.waitForTimeout(3500);
ok('Boss：點三下打爆核心過關', await p.evaluate(() => game.data.stats.boss === 1 && !!document.querySelector('.sheet .res')));
await p.tap('.res [data-a=medals]'); await p.waitForTimeout(400); ok('結算可以看生涯紀錄', await p.locator('.car > div').count() === 12); await p.tap('.sheet [data-a=close]'); await p.waitForTimeout(300); ok('關掉後回到結算，有回首頁', await p.locator('.res [data-a=home]').count() === 1);
await p.evaluate(() => { game.act('retry'); }); await p.waitForTimeout(600); await p.evaluate(() => game.act('home')); await p.waitForTimeout(900);
ok('離開 Boss 戰換回平常的配樂與場景', await p.evaluate(() => !['boss', 'whitenight', 'overload'].includes(game.sound.track) && getComputedStyle(document.documentElement).getPropertyValue('--bg0').trim() !== '#2a0d12'));
ok('沒有例外 ' + errs.join('\n'), !errs.length); await b.close(); process.exit(bad ? 1 : 0); })();
