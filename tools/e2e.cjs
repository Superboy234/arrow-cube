// 對正式建置檔跑互動流程：失敗續命、續玩、拖曳、雙指、返回、離線。
const { chromium } = require('playwright'); const U = process.env.URL || 'http://127.0.0.1:5200/?debug';
let bad = 0; const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) bad++; };
(async () => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=user-gesture-required'] });
const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'zh-TW' }); const p = require('./pace.cjs')(await c.newPage()); const errs = []; p.on('pageerror', e => errs.push(e.stack));
const cdp = await c.newCDPSession(p), T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
await p.goto(U); await p.waitForTimeout(1500); await p.tap('[data-a=play]'); await p.waitForTimeout(1500);
ok('音訊在手勢後啟動', await p.evaluate(() => game.sound.ctx?.state === 'running'));
await p.goBack(); await p.waitForTimeout(600); ok('返回鍵回首頁', await p.locator('.home').count() === 1);
await p.evaluate(() => game.start(game.freeRef('cube', 2, 0, 42), true)); await p.waitForTimeout(1800);
const R = () => p.evaluate(() => game.stage.rot.toArray().join()); let r0 = await R();
await T('touchStart', [[120, 420]]); for (let i = 1; i <= 8; i++) await T('touchMove', [[120 + i * 14, 420 + i * 4]]); await T('touchEnd', []); await p.waitForTimeout(100);
ok('拖曳轉動且不誤觸', await R() !== r0 && await p.evaluate(() => game.g.gone.size === 0 && game.g.hearts === 3));
await T('touchStart', [[150, 420], [240, 420]]); for (let i = 1; i <= 8; i++) await T('touchMove', [[150 - i * 8, 420], [240 + i * 8, 420]]); await T('touchEnd', []);
ok('雙指放大且不誤觸', await p.evaluate(() => game.stage.zoom > 1.2 && game.g.gone.size === 0 && game.g.hearts === 3));
await p.evaluate(() => game.act('view')); await p.waitForTimeout(900); ok('回正', await p.evaluate(() => Math.abs(game.stage.zoom - 1) < .01));
await p.evaluate(() => { for (let i = 0; i < 6; i++) game.tap(game.bestFree()); }); await p.waitForTimeout(300);
await p.reload(); await p.waitForTimeout(1200); await p.tap('[data-a=play]'); await p.waitForTimeout(1500);
await p.waitForFunction(() => game.ready()); ok('重新載入後續玩', await p.evaluate(() => game.g.gone.size === 6 && game.g.ref.seed === 42));
const before = await p.evaluate(() => { const g = game.g, a = []; for (let i = 0; i < g.level.arrows.length && a.length < 3; i++) if (!g.gone.has(i) && !game.locked(i) && g.level.arrows[i].link < 0 && game.blocker(i)) a.push(i); return a; });
// 撞到之後半秒再點：點的時候還在寬限內，慢的手機上撞到時已經過了一秒（這裡把第二下延後 0.7 秒），也不能扣
await p.evaluate(i => new Promise(r => { const ev = game.stage.ev, hit = ev.onHit; let n = 0; ev.onHit = k => { if (++n === 1) { hit(k); setTimeout(() => game.tap(i), 500); } else { ev.onHit = hit; setTimeout(() => { hit(k); r(); }, 700); } }; game.tap(i); setTimeout(() => { ev.onHit = hit; r(); }, 20000); }), before[0]);
const bumped = await p.evaluate(() => [game.g.hearts, game.data.seen.block]); ok('第一次撞到只解釋，連點也不扣' + (bumped[0] === 3 && bumped[1] ? '' : ' ' + bumped), bumped[0] === 3 && !!bumped[1]);
await p.waitForTimeout(1200); for (let k = 0; k < 2; k++) { await p.evaluate(i => game.tap(i), before[0]); await p.waitForTimeout(700); } ok('同一支只罰一次', await p.evaluate(() => game.g.hearts === 2));
await p.evaluate(a => { game.tap(a[1]); game.tap(a[2]); }, before); await p.waitForTimeout(1600);
ok('三次失誤跳出面板', await p.locator('[data-a=revive]').count() === 1); await p.tap('[data-a=revive]'); await p.waitForTimeout(300);
ok('續命', await p.evaluate(() => game.g.hearts === 3 && !game.g.over)); await p.tap('[data-a=hint]'); await p.waitForTimeout(500);
ok('提示指向可走的箭', await p.evaluate(() => game.isFree(game.stage.hint)));
// 換關瞬間的碰撞不得扣到新關
await p.evaluate(() => { const g = game.g; for (let i = 0; i < g.level.arrows.length; i++) if (!g.gone.has(i) && !g.failed.has(i) && !game.locked(i) && g.level.arrows[i].link < 0 && game.blocker(i)) { game.tap(i); break; } game.start(game.journeyRef(3), true); }); await p.waitForTimeout(1500);
ok('換關不連坐', await p.evaluate(() => game.g.hearts === 3 && game.g.failed.size === 0));
// 淡出期間畫面上還是上一關，按提示或選箭都不能出錯
ok('換關淡出時按提示沒事', await p.evaluate(async () => { game.start(game.freeRef('cube', 0, 0, 5), true); if (game.ready()) return false; game.act('hint'); for (const code of ['KeyD', 'Space']) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', code, bubbles: true })); const quiet = game.g.hints === 0; await new Promise(r => setTimeout(r, 900)); return quiet && game.ready(); }));
// 背景備好的題目要跟當場出的一模一樣
ok('下一題在背景備好', await p.evaluate(async () => { const s = game.specFor(game.freeRef('fold', 3, 0, 4242)), wait = ms => new Promise(r => setTimeout(r, ms)); if (game.isReady(s)) return false; game.prepare(s); for (let n = 0; n < 120 && !game.isReady(s); n++) await wait(50); if (!game.isReady(s)) return false; game.start(game.freeRef('fold', 3, 0, 4242), true); const pick = l => JSON.stringify([l.arrows, l.rays, [...l.topo.next], l.stats]); const same = pick(game.g.level) === pick(game.generate(s)); game.start(game.journeyRef(3), true); await wait(1500); return same; }));
await p.waitForTimeout(2600); const f0 = await p.evaluate(() => game.stage.renderer.info.render.frame); // 等遊戲時間走完進場，機器忙的時候真實時間不準 await p.waitForTimeout(1500);
ok('靜止時停止繪製', await p.evaluate(f => game.stage.renderer.info.render.frame - f, f0) <= 2);
await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500); await c.setOffline(true); await p.reload(); await p.waitForTimeout(1500);
ok('離線可開', await p.locator('.home nav').count() === 1 && await p.evaluate(() => document.fonts.check('20px Huninn', '箭關鎖'))); await c.setOffline(false);
await p.evaluate(() => { location.hash = 'free-pic-1-abc'; }); await p.waitForTimeout(1200); ok('貼上連結直接開局', await p.evaluate(() => game.g.ref.kind === 'pic' && !game.g.demo));
// 繞圈拖曳回到原點，姿態必須完全還原（不得累積滾轉）
await p.evaluate(() => game.start(game.freeRef('cube', 1, 0, 9), true)); await p.waitForTimeout(2500);
const V = () => p.evaluate(() => game.stage.view); const v0 = await V();
await T('touchStart', [[195, 420]]); for (let i = 1; i <= 24; i++) { const a = i / 24 * 6.2832; await T('touchMove', [[195 + 50 * Math.sin(a), 420 + 50 * (1 - Math.cos(a)) * .5]]); } await p.waitForTimeout(150); await T('touchEnd', []);
const v1 = await V(); ok('繞圈不歪', Math.abs(v0.yaw - v1.yaw) + Math.abs(v0.pitch - v1.pitch) < 0.05);
// 手感：點的時候手指滑一小段，方塊不能自己轉走；一指轉、一指點；兩指同時落在走不了的箭上不扣愛心
{ const free = want => p.evaluate(want => { const g = game.g; for (let i = 0; i < g.level.arrows.length; i++) if (!g.gone.has(i) && game.isFree(i) === want) for (const c of g.level.arrows[i].cells) { const q = game.stage.project(c); if (q.front && game.stage.pick(q.x, q.y) === i && q.x > 60 && q.x < innerWidth - 60) return [q.x, q.y]; } }, want), look = () => p.evaluate(() => ({ yaw: game.stage.yaw, gone: game.g.gone.size, h: game.g.hearts }));
  await p.evaluate(() => game.start(game.freeRef('cube', 2, 0, 5), true)); await p.waitForFunction(() => game.ready()); await p.waitForTimeout(1500);
  const a = await free(true), s0 = await look(); await T('touchStart', [a]); for (let k = 1; k <= 4; k++) await T('touchMove', [[a[0] + 4 * k, a[1]]]); await T('touchEnd', []); await p.waitForTimeout(900); const s1 = await look(); ok('點的時候滑 16 px 方塊不會自己轉走 ' + (s1.yaw - s0.yaw).toFixed(2), Math.abs(s1.yaw - s0.yaw) < 0.4 && s1.h === s0.h);
  const d = [40, 640]; await T('touchStart', [d]); for (let k = 1; k <= 5; k++) await T('touchMove', [[d[0] + 6 * k, d[1]]]); const m = [d[0] + 30, d[1]]; await p.waitForTimeout(400); const b1 = await free(true); await p.evaluate(([x, y]) => { const c = document.querySelector('#c'); for (const n of ['pointerdown', 'pointerup']) c.dispatchEvent(new PointerEvent(n, { pointerId: 77, pointerType: 'touch', clientX: x, clientY: y, bubbles: true })); }, b1); await p.waitForTimeout(300); const s2 = await look(); ok('一指轉、一指點', s2.gone === s1.gone + 1); await T('touchEnd', []); await p.waitForTimeout(700);
  ok('連動的另一支走不了，按住就看得出來', await p.evaluate(async () => { for (let s = 1; s < 30; s++) { game.start(game.freeRef('cube', 2, 2, s), true); await new Promise(r => setTimeout(r, 60)); const L = game.g.level.arrows, i = L.findIndex((a, i) => a.link >= 0 && !game.blocker(i) && game.blocker(a.link)); if (i >= 0) return game.route(i).bad === L[i].link; } return false; }));
}
{ await p.evaluate(() => game.start(game.freeRef('cube', 2, 0, 5), true)); await p.waitForFunction(() => game.ready()); await p.waitForTimeout(1200); ok('自己轉過去的途中不接受點擊', await p.evaluate(async () => { const s = game.stage; s.yaw += 1.6; s.home(true, false); let hit = false; for (let k = 0; k < 40 && !hit; k++) { await new Promise(requestAnimationFrame); hit = s.spinning; } return hit; })); await p.waitForTimeout(900); }
// 快捷鍵：改綁、對調、輸入法狀態
await p.evaluate(() => { game.data.settings.keys = {}; game.act('settings'); game.act('keys'); }); await p.click('[data-a="bind:hint"]'); await p.keyboard.press('KeyE');
ok('改鍵並對調', await p.evaluate(() => game.data.settings.keys.hint === 'KeyE' && game.data.settings.keys.reverse === 'KeyH')); await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); // 先回設定，再關掉
await p.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'Process', code: 'KeyE' }))); ok('輸入法開著也能用', await p.evaluate(() => game.stage.hint >= 0));
await p.evaluate(() => { for (let n = 0; n < 80 && (game.sel < 0 || !game.isFree(game.sel)); n++) dispatchEvent(new KeyboardEvent('keydown', { key: 'd', code: 'KeyD' })); }); await p.keyboard.press('Space'); ok('純鍵盤放箭', await p.evaluate(() => game.g.gone.size === 1));
// 轉場：翻面落在預設姿態、退場的圖層會清掉、視角被接手就停、關面板後方塊滑回原位
ok('換關翻面落在定位', await p.evaluate(async () => { const s = game.stage, nap = ms => new Promise(r => setTimeout(r, ms)); game.start(game.freeRef('cube', 0, 0, 5), true); const quiet = !game.ready(), left = s.outT >= 0; for (let n = 0; n < 200 && (s.viewT || !game.ready()); n++) await nap(30); const v = s.view, m = (v.yaw + 0.68) / (2 * Math.PI); return quiet && left && Math.abs(m - Math.round(m)) < 1e-3 && Math.abs(v.pitch - 0.56) < 1e-3 && !document.querySelector('.bye'); }));
ok('重來時標題不閃，換場途中點箭不算也不出錯', await p.evaluate(async () => { const nap = ms => new Promise(r => setTimeout(r, ms)); game.act('retry'); const i = game.bestFree(), hud = document.querySelector('.hud'), still = getComputedStyle(hud.querySelector('.mid')).animationName === 'none'; game.tap(i); const quiet = !game.ready() && !game.g.gone.size; for (let n = 0; n < 200 && !game.ready(); n++) await nap(30); const clean = !game.g.gone.size; game.tap(i); return still && quiet && clean && game.g.gone.size === 1; }));
ok('重來是倒帶：視角不動，放走的箭都回到自己的格子', await p.evaluate(async () => { const nap = ms => new Promise(r => setTimeout(r, ms)), s = game.stage, L = game.g.level; for (let k = 0; k < 4; k++) game.tap(game.bestFree()); await nap(900); for (let n = 0; n < 200 && s.turning; n++) await nap(30); const v = s.view, out = [...game.g.gone].reverse(); game.act('retry'); const now = game.ready() && !game.g.gone.size && game.g.level === L && out.length >= 4 && out.every(i => s.items[i].mode === 'back') && s.items[out[0]].delay === 0; for (let n = 0; n < 200 && s.items.some(x => x.mode !== 'rest'); n++) await nap(30); const w = s.view; return now && s.items.every(x => x.mode === 'rest') && [...s.show.array].filter(x => x > 1e8).length === L.arrows.reduce((a, b) => a + b.cells.length, 0) && Math.abs(v.yaw - w.yaw) + Math.abs(v.pitch - w.pitch) < 1e-6; }));
// 沒解完的方塊在首頁等著：回首頁、點它接著玩，都是同一顆，不換場
ok('回首頁還是同一顆，進度不會動', await p.evaluate(async () => { const nap = ms => new Promise(r => setTimeout(r, ms)); game.start(game.freeRef('cube', 1, 0, 9), true); for (let n = 0; n < 200 && !game.ready(); n++) await nap(30); for (let k = 0; k < 3; k++) game.tap(game.bestFree()); window.__L = game.stage.level; game.act('home'); await nap(3200); return game.g.demo && game.stage.level === __L && game.g.gone.size === 3 && !!document.querySelector('.home') && game.data.saves.free.gone.length === 3; }));
{ const c = await p.evaluate(() => game.stage.worldToScreen([0, 0, 0])); await p.touchscreen.tap(c.x, c.y); await p.waitForTimeout(1200); }
ok('點首頁那顆就原地接著玩', await p.evaluate(() => !game.g.demo && game.ready() && game.stage.level === __L && game.g.gone.size === 3 && !!document.querySelector('.hud') && !document.querySelector('.home') && game.stage.autoSpin === 0));
ok('點飛標題的箭會換出標題方塊，進度還在，按繼續接得回來', await p.evaluate(async () => { const nap = ms => new Promise(r => setTimeout(r, ms)), settle = async () => { for (let n = 0; n < 200 && !game.ready(); n++) await nap(30); }; game.act('home'); await nap(900); const same = game.stage.level === __L; for (let k = 0; k < 7; k++) document.querySelector('.logo').click(); await nap(60); await settle(); const swapped = game.g.demo && game.stage.level !== __L && game.stage.level.topo.shape.a === 5 && !game.g.gone.size && game.data.saves.free.gone.length === 3; game.act('play'); await nap(60); await settle(); return same && swapped && !game.g.demo && game.g.gone.size === 3 && game.g.ref.kind === 'cube'; }));
// 玩法
ok('主玩法沒有技能列', await p.evaluate(() => !document.querySelector('.skills') && !document.querySelector('#run')));
await p.evaluate(() => game.start(game.freeRef('cube', 1, 1, 77), true)); await p.waitForTimeout(1500);
ok('鑰匙開鎖', await p.evaluate(() => { const g = game.g, i = g.level.arrows.findIndex(a => a.key >= 0), k = g.level.arrows[i].key, h = g.hearts; game.tap(i); const kept = !g.gone.has(i) && g.hearts === h && game.locked(i); let n = 0; while (!g.gone.has(k) && n++ < 90) game.tap(game.isFree(k) ? k : game.bestFree()); return kept && !game.locked(i); }));
await p.evaluate(() => game.start(game.freeRef('cube', 2, 1, 77), true)); await p.waitForTimeout(1500);
ok('鎖和鑰匙有連線，平常藏著，指到任一頭才出現', await p.evaluate(() => { const A = game.g.level.arrows, i = A.findIndex(a => a.key >= 0), c = game.chains.find(c => c.a === i && c.b === A[i].key), on = () => c.el.classList.contains('on'); if (!c || on() || getComputedStyle(c.el).opacity !== '0') return false; const r = []; for (const k of [i, A[i].key]) { game.pairUp(k); r.push(on()); game.pairUp(-1); r.push(!on()); } return r.every(Boolean); }));
ok('鑰匙飛走，連線跟著收掉', await p.evaluate(() => { const g = game.g, A = g.level.arrows, i = A.findIndex(a => a.key >= 0), k = A[i].key; let n = 0; while (!g.gone.has(k) && n++ < 120) game.tap(game.isFree(k) ? k : game.bestFree()); return g.gone.has(k) && !g.gone.has(i) && !game.chains.some(c => c.a === i && c.b === k); }));
await p.evaluate(() => game.start(game.freeRef('cube', 2, 2, 5), true)); await p.waitForTimeout(1500);
ok('連動一起走', await p.evaluate(() => { const g = game.g, i = g.level.arrows.findIndex(a => a.link >= 0), m = g.level.arrows[i].link; let n = 0; while (!g.gone.has(i) && n++ < 90) game.tap(game.isFree(i) ? i : game.bestFree()); return g.gone.has(m); }));
await p.evaluate(() => game.start(game.freeRef('cube', 2, 2, 5), true)); await p.waitForTimeout(1500);
ok('鎖鏈畫出來且隨配對消失', await p.evaluate(() => { const g = game.g, n = game.chains.length, pairs = g.level.arrows.filter(a => a.link >= 0).length / 2, d = game.chains[0].el.children[0].getAttribute('d'); let k = 0; while (game.chains.length === n && k++ < 90) game.tap(game.bestFree()); return n === pairs && /^M[\d.-]+ /.test(d) && game.chains.length === n - 1; }));
await p.evaluate(() => game.start(game.freeRef('cube', 2, 8, 8), true)); await p.waitForTimeout(1500);
ok('同色四連換能量，換色重算', await p.evaluate(() => { const g = game.g, A = g.level.arrows, f = c => A.findIndex((a, i) => (c < 0 || a.color === c) && game.isFree(i)), e = g.energy; let n = 0; while (g.energy === e && n++ < 60) { const i = f(g.tone); game.tap(i >= 0 ? i : f(-1)); } const up = g.energy === e + 1 && g.combo % 4 === 0; const o = A.findIndex((a, i) => a.color !== g.tone && game.isFree(i)); game.tap(o); return up && g.combo === 1; }));
await p.click('[data-a=volley]'); await p.waitForTimeout(300); const on = await p.evaluate(() => game.g.skill); await p.click('[data-a=volley]'); ok('技能可以取消且不耗能', on === 'volley' && await p.evaluate(() => !game.g.skill && game.g.energy === 2));
ok('齊發清掉同色能飛的', await p.evaluate(() => { const g = game.g, e = g.energy, h = g.hearts, n = g.gone.size; game.act('volley'); const i = g.pick[0], c = g.level.arrows[i].color; game.tap(i); return g.gone.size > n && !g.level.arrows.some((a, k) => a.color === c && game.isFree(k)) && g.energy === e - 1 && g.hearts === h; }));
ok('沒能量不能用', await p.evaluate(() => { game.g.energy = 0; game.act('volley'); return !game.g.skill; }));
await p.evaluate(() => game.start(game.freeRef('cube', 2, 16, 8), true)); await p.waitForTimeout(1500);
ok('掉頭飛走', await p.evaluate(() => { const g = game.g, e = g.energy, h = g.hearts; game.act('reverse'); const i = g.pick[0]; if (i === undefined) return false; const was = game.isFree(i); game.tap(i); return !was && g.gone.has(i) && g.energy === e - 1 && g.hearts === h; }));
for (const w of ['geo', 'dots', 'halo', 'off', 'scene']) { await p.evaluate(w => game.act('bg:' + w), w); ok('背景 ' + w, await p.evaluate(w => document.querySelector('.geo').dataset.w === w && (document.querySelector('#b').style.display !== 'none') === (w === 'scene'), w)); }
// 彩蛋
await p.evaluate(() => { game.data.saves = {}; const R = Math.random; Math.random = () => 0.01; game.start(game.freeRef('cube', 1, 0, 31), true); Math.random = R; }); await p.waitForTimeout(1500);
ok('金箭', await p.evaluate(() => { const g = game.g, i = g.gold, was = game.data.stats.gold; console.log('金箭 ' + i + ' 先前 ' + was); if (i < 0 || !document.querySelector('#badges .gold')) return false; let n = 0; while (!g.gone.has(i) && n++ < 90) game.tap(game.isFree(i) ? i : game.bestFree()); return game.data.stats.gold === was + 1; }));
await p.evaluate(() => { game.start(game.freeRef('cube', 1, 0, 32), true); game.guest.invite('harbor', 0); }); await p.waitForFunction(() => { const e = document.querySelector('.guest'), r = e?.querySelector('svg').getBoundingClientRect(); return r && r.x > 0 && (e.style.animationPlayState = 'paused'); }, null, { timeout: 60000 }); // 停在畫面裡再點，機器慢也不會走掉
const gp = await p.evaluate(() => { const r = document.querySelector('.guest svg').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); await p.touchscreen.tap(...gp); await p.waitForTimeout(200);
ok('稀客', await p.evaluate(() => game.data.stats.guests === 1 && game.g.hearts === 3));
await p.evaluate(async () => { for (let k = 0; k < 40 && !game.data.stats.dizzy; k++) { game.stage.turn(3, 0); game.stage.poke(); await new Promise(requestAnimationFrame); } });
await p.waitForTimeout(400); ok('轉暈', await p.evaluate(() => game.data.stats.dizzy === 1));
ok('只有平安夜與聖誕節下雪', await p.evaluate(() => { const b = document.querySelector('#bg'), f = d => (game.snow(b, true, new Date(2026, 11, d)), !!b.querySelector('.snow')); return f(24) && f(25) && !f(26) && !f(23); }));
await p.evaluate(() => game.act('home')); await p.waitForTimeout(900); const lb = await p.locator('.logo').boundingBox(), logo0 = await p.evaluate(() => game.data.stats.logo); await p.touchscreen.tap(lb.x + 40, lb.y + lb.height / 2); await p.evaluate(([x, y]) => { for (let k = 0; k < 6; k++) document.elementFromPoint(x, y).click(); }, [lb.x + 40, lb.y + lb.height / 2]); /* 其餘六下一次點完，不受機器快慢影響 */ ok('標題的箭', await p.evaluate(n => game.data.stats.logo === n + 1, logo0));
// 曲名與長條圖
await p.evaluate(() => { game.data.settings.song = 'plane'; game.start(game.freeRef('cube', 0, 0, 3), true); }); await p.waitForTimeout(3500);
ok('曲名與長條圖', await p.evaluate(async () => { const h = () => [...document.querySelectorAll('.np i')].map(e => +e.style.transform.slice(7, -1)), seen = new Set(); let top = 0; for (let k = 0; k < 12; k++) { const b = h(); seen.add(b.join()); top = Math.max(top, ...b); await new Promise(r => setTimeout(r, 120)); } return document.querySelector('.np span').textContent.length > 0 && seen.size > 3 && top > 0.4; }));
await p.evaluate(() => { game.data.settings.song = 'auto'; game.act('home'); }); await p.waitForTimeout(900);
// 版本號與更新紀錄
await p.locator('.ver').tap(); await p.waitForTimeout(500);
ok('版本號打開更新紀錄', await p.evaluate(() => { const v = document.querySelector('.ver').textContent; return /^v\d+\.\d+\.\d+$/.test(v) && document.querySelector('.log h3').textContent.startsWith(v) && !document.querySelector('.ver i') && game.data.ver === v.slice(1); }));
await p.evaluate(() => game.act('close')); await p.waitForTimeout(300);
// 衝刺
await p.evaluate(() => game.act('rush')); await p.waitForTimeout(2200);
ok('衝刺換方塊並計分', await p.evaluate(async () => { const g = game.g; while (!g.over) game.tap(game.bestFree()); await new Promise(r => setTimeout(r, 2200)); return game.rush.cubes === 1 && game.rush.score >= 8 && game.g !== g && !game.g.over; }));
ok('衝刺按提示扣四秒，不講星星的事', await p.evaluate(() => { delete game.data.seen.hintStar; const a = game.rush.left; game.act('hint'); return a - game.rush.left >= 4000 && a - game.rush.left < 4200 && game.stage.hint >= 0 && !game.data.seen.hintStar; }));
await p.evaluate(() => { game.rush.left = 300; }); await p.waitForTimeout(1500); ok('時間到結算', await p.locator('.sheet [data-a=rush]').count() === 1 && await p.evaluate(() => game.data.stats.rush > 0)); ok('衝刺破紀錄會說', await p.locator('.res.rec .cup').count() === 1);
await p.goBack(); await p.waitForTimeout(800); ok('衝刺後回首頁', await p.locator('.home').count() === 1 && await p.evaluate(() => game.rush === null));
// 配樂選單
await p.tap('[data-a=music]'); await p.waitForTimeout(500); const M = () => p.evaluate(() => ({ track: game.sound.track, name: document.querySelector('.now span')?.firstChild.textContent, on: [...document.querySelectorAll('.tr [aria-pressed=true]')].map(e => e.dataset.a).join(), songs: game.data.settings.songs.join(), pack: game.data.settings.pack, checked: document.querySelectorAll('.ck[aria-checked=true]').length }));
await p.locator('[data-a="music:try:rain_r"]').tap(); await p.waitForTimeout(300); let m = await M(); ok('試聽並標出正在播的', m.track === 'rain_r' && m.name === '雨窗 Remix' && m.on === 'music:try:rain_r');
await p.locator('[data-a="music:pack:orig"]').tap(); await p.waitForTimeout(200); m = await M(); ok('換回原版包', m.track === 'rain' && m.pack === 'orig');
await p.locator('[data-a="music:all"]').tap(); await p.waitForTimeout(200); m = await M(); ok('只留一首', m.songs === 'rain' && m.checked === 1);
await p.locator('[data-a="music:use:rain"]').tap(); await p.waitForTimeout(200); m = await M(); ok('最後一首取消不掉', m.songs === 'rain' && m.checked === 1);
await p.locator('[data-a="music:use:plane"]').tap(); await p.locator('[data-a="music:pack:remix"]').tap(); await p.locator('.sheet [data-a=close]').tap(); await p.waitForTimeout(300);
ok('關閉後回到歌單', await p.evaluate(() => game.sound.track === 'plane_r'));
const names = await p.evaluate(async () => { const out = []; game.data.settings.tune = 'three'; for (const pack of ['remix', 'orig', 'arr', 'mix']) { game.data.settings.pack = pack; for (const n of [1, 4, 7, 10]) { game.start(game.journeyRef(n), true); out.push(document.querySelector('.np span').textContent); } } return out.join(); });
ok('輪播只播勾選的歌，曲名標出版本 ' + names, names === '紙飛機 Remix,雨窗 Remix,紙飛機 Remix,雨窗 Remix,紙飛機,雨窗,紙飛機,雨窗,紙飛機 Rearrange,雨窗 Rearrange,紙飛機 Rearrange,雨窗 Rearrange,紙飛機,雨窗 Remix,紙飛機 Remix,雨窗 Rearrange');
// 1.6.0 的存檔固定播某一首，而且沒有歌單欄位
await p.evaluate(() => { const d = JSON.parse(localStorage['arrow-cube']); delete d.settings.songs; delete d.settings.pack; delete d.settings.set; d.settings.song = 'rain'; d.saves = {}; Storage.prototype.setItem = () => {}; localStorage['arrow-cube'] = JSON.stringify(d); });
await p.reload(); await p.waitForTimeout(1200); ok('舊存檔的固定單曲', await p.evaluate(() => { const s = game.data.settings; return s.songs.join() === 'rain' && s.pack === 'orig' && game.sound.track === 'rain'; }));
// 換過曲目：被拿掉的歌要清掉，歌單變空就回全部，原本勾好幾首的補上新歌
for (const [was, want] of [[['canon'], 13], [['joy', 'gymno'], 6], [['noon', 'edge', 'joy'], 8], [['noon', 'edge', 'pixel', 'drive', 'rain', 'bazaar', 'orbit', 'joy', 'canon', 'gymno', 'minuet'], 13]]) {
  await p.evaluate(w => { const d = JSON.parse(localStorage['arrow-cube']); delete d.settings.set; d.settings.song = 'auto'; d.settings.songs = w; Storage.prototype.setItem = () => {}; localStorage['arrow-cube'] = JSON.stringify(d); }, was); await p.reload(); await p.waitForTimeout(900);
  ok('舊歌單 ' + was.join(), await p.evaluate(([w, n]) => { const s = game.data.settings.songs; return s.length === n && !s.some(x => ['joy', 'canon', 'gymno', 'minuet'].includes(x)) && w.every(x => !['noon', 'edge'].includes(x) || s.includes(x)); }, [was, want]));
}
await p.tap('[data-a=music]'); await p.waitForTimeout(400); await p.locator('[data-a="music:try:overload"]').tap(); await p.waitForTimeout(200);
ok('Boss 曲可以試聽，不進輪播', await p.evaluate(() => game.sound.track === 'overload' && document.querySelector('.now span').textContent === '過載' && !document.querySelector('[data-a="music:use:overload"]') && document.querySelectorAll('[data-a^="music:try:"]').length === 61));
await p.evaluate(() => { game.sound.volumes(0.7, 0.8); }); await p.locator('[data-a="music:phase:2"]').tap(); await p.waitForTimeout(1900);
ok('Boss 曲的階段可以分開試聽，換版本時留在同一階段', await p.evaluate(() => { const on = () => document.querySelector('[data-a^="music:phase"][aria-pressed=true]').dataset.a, a = on() === 'music:phase:2' && game.sound.stage === 2; game.act('music:try:overload_r'); return a && on() === 'music:phase:2' && game.sound.track === 'overload_r'; })); await p.evaluate(() => game.act('music:try:overload'));
await p.locator('[data-a="music:pack:remix"]').tap(); await p.locator('[data-a="music:all"]').tap(); await p.waitForTimeout(200);
ok('試聽 Boss 曲時換包、只留一首都不會出錯', await p.evaluate(() => { const s = game.data.settings; return game.sound.track === 'overload' && s.songs.length === 1 && s.songs[0] === 'noon'; })); await p.evaluate(() => game.act('close'));
ok('Boss 曲版本跟著音樂包', await p.evaluate(() => { const S = game.data.settings, is = pack => { S.pack = pack; game.start(game.freeRef('cube', 0, 32, 5), true); return game.sound.track; }; const r = is('remix'), o = is('orig'); return r === o + '_r'; }));
ok('Boss 曲八首都會出現，同一局固定', await p.evaluate(() => { const seen = new Set(); for (const n of [5, 6, 7, 8, 9, 10, 11, 12]) { const t = () => { game.start(game.freeRef('cube', 0, 32, n), true); return game.sound.track; }; const a = t(); if (a !== t()) return false; seen.add(a); } return seen.size === 8; }));
await p.evaluate(() => game.act('look')); ok('外觀面板不再有配樂', await p.locator('.sheet [data-a^="song"]').count() === 0);
ok('面板換過內容再關閉，一樣有退場', await p.evaluate(async () => { const nap = () => new Promise(r => setTimeout(r, 400)); game.act('close'); await nap(); game.act('settings'); await nap(); game.act('keys'); await nap(); game.act('close'); await nap(); game.act('close'); const e = document.querySelector('.bye .sheet'); return !!e && getComputedStyle(e).animationName === 'down'; }));
  // 線框的 CSS 與 Stage 的 insets、refit 是兩份算式，改了一邊「線框疊在方塊上」會擋
  const mark = () => addEventListener('DOMContentLoaded', () => { window.__boot = [...document.querySelectorAll('#boot p')].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }); });
  const fits = () => { const s = game.stage, h = s.level.topo.shape.a / 2; s.autoSpin = 0; s.side = 0; s.home(false); s.off.set(0, 0, 0); s.punch = s.quake = 0; const F = [[[1, 1, 1], [-1, 1, 1], [1, -1, 1], [-1, -1, 1]], [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1]], [[1, 1, 1], [-1, 1, 1], [1, 1, -1], [-1, 1, -1]]]; return window.__boot.length === 3 && F.every((f, k) => { const p = f.map(v => s.worldToScreen(v.map(x => x * h))), X = p.map(a => a.x), Y = p.map(a => a.y), q = window.__boot[k]; return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)].every((v, i) => Math.abs(v - q[i]) < 5); }); };
{ // 開場圖案會收掉；著色器開場後就全部編好，之後玩什麼都不該再編新的
  const q = require('./pace.cjs')(await c.newPage()); q.on('pageerror', e => errs.push(e.stack)); await q.addInitScript(mark); await q.goto(U); await q.waitForFunction(() => window.game?.stage.level); await q.waitForTimeout(3500);
  ok('開場線框疊在方塊上', await q.evaluate(fits));
  ok('開場圖案收掉', await q.evaluate(() => !document.querySelector('#boot') && !document.body.classList.contains('boot')));
  ok('之後不再編著色器', await q.evaluate(async () => { const s = game.stage, n = () => s.renderer.info.programs.length, a = n(), wait = ms => new Promise(r => setTimeout(r, ms)); for (const [k, m] of [['fold', 0], ['cube', 32], ['flat', 4]]) { game.start(game.freeRef(k, 0, m, 9), true); await wait(1200); game.tap(game.bestFree()); await wait(700); } return a > 8 && n() === a; })); await q.close();
  // 標題一開始就在最後的位置，選單出現時不能跳
  for (const [w, h] of [[390, 844], [844, 390], [1280, 720], [1920, 1080]]) { const r = await c.newPage(); await r.setViewportSize({ width: w, height: h }); await r.addInitScript(() => { window.__at = () => { const a = document.querySelector('.logo').getBoundingClientRect(), b = document.querySelector('.home p').getBoundingClientRect(); return [a.left, a.top, b.top]; }; addEventListener('DOMContentLoaded', () => { window.__was = __at(); }); }); await r.goto(U); await r.waitForFunction(() => window.game?.stage.level && !document.body.classList.contains('boot')); ok(`開場標題不會跳 ${w}x${h}`, await r.evaluate(() => __at().every((v, i) => Math.abs(v - __was[i]) < 1.5))); await r.close(); }
  // 分享連結直接進關卡：線框要照關卡的位置與格數排；平面沒有立方體線框
  const at = async (hash, w, h) => { const r = await c.newPage(); r.on('pageerror', e => errs.push(e.stack)); await r.setViewportSize({ width: w, height: h }); await r.addInitScript(mark); await r.goto(U + hash); await r.waitForFunction(() => window.game?.stage.level); const v = await r.evaluate(fits); await r.close(); return v; };
  for (const [hash, w, h] of [['#free-cube-1-5-0', 390, 844], ['#free-cube-0-5-32', 844, 390], ['#journey-2', 1440, 900], ['', 844, 390]]) ok(`線框疊在方塊上 ${hash || '首頁'} ${w}x${h}`, await at(hash, w, h));
  { const r = await c.newPage(); await r.addInitScript(() => addEventListener('DOMContentLoaded', () => { window.__line = getComputedStyle(document.querySelector('#boot p')).boxShadow; })); await r.goto(U + '#free-pic-1-5-0'); await r.waitForFunction(() => window.game); ok('圖形關卡開場不畫立方體線框', await r.evaluate(() => window.__line === 'none')); await r.close(); }
}
ok('沒有例外 ' + errs.join('\n'), !errs.length); await b.close(); process.exit(bad ? 1 : 0); })();
