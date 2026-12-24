// 不掉進度、不卡住、不靠眼睛也能玩。用法同 e2e.cjs（URL 指到 ?debug）
const { chromium } = require('playwright'); const U = process.env.URL || 'http://127.0.0.1:5200/?debug'; let bad = 0; const ok = (n, c) => { console.log(c ? 'ok  ' : 'FAIL', n); if (!c) bad++; };
(async () => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'zh-TW' }); const p = require('./pace.cjs')(await c.newPage()); const errs = []; p.on('pageerror', e => errs.push(e.stack));
const go = f => p.evaluate(f), nap = ms => p.waitForTimeout(ms), home = () => p.waitForFunction(() => document.querySelector('.home') && game.g.demo && game.stage.level === game.g.level, null, { timeout: 20000 }), play = () => p.waitForFunction(() => !game.g.demo && game.stage.level === game.g.level, null, { timeout: 20000 });
await p.goto(U); await home(); await go(() => { for (const k of ['cube', 'fold', 'zoom', 'hold', 'rush']) game.data.seen[k] = 1; for (const m of ['far']) game.data.medals[m] = 1; });
// 首頁面板與返回鍵
const n0 = await go(() => history.length); await go(() => game.act('settings')); await nap(300); await go(() => history.back()); await nap(500);
ok('首頁開著面板按返回，只關面板', await go(() => !document.querySelector('.sheet') && !!document.querySelector('.home')));
await go(() => { game.act('settings'); game.act('close'); game.act('settings'); }); await nap(500); ok('關掉再開，面板還在', await go(() => !!document.querySelector('.sheet') && history.state === 'sheet'));
await go(() => { game.act('close'); game.act('play'); }); await play(); await nap(600); ok('關面板後馬上開局，不會被退回首頁', await go(() => !game.g.demo && history.state === 'game'));
await go(() => history.back()); await home(); ok('遊玩中按返回回首頁，紀錄沒有愈疊愈多', (await go(() => history.length)) <= n0 + 1);
await go(() => { game.act('settings'); document.querySelector('.scroll').scrollTop = 200; game.act('keys'); }); await nap(400); await go(() => history.back()); await nap(500); const mid = await go(() => !!document.querySelector('.sheet [data-a=defaults]') && document.querySelector('.scroll').scrollTop > 150); await go(() => history.back()); await nap(500); ok('從設定進去的頁面，返回鍵先回設定，再按才關', mid && await go(() => !document.querySelector('#ui > .sheet') && !!document.querySelector('.home')));
// 照「按住看路線」的說明做，不能把箭放走
await go(() => { delete game.data.seen.hold; game.start(game.journeyRef(2), true); }); await play(); await nap(2200); const [hx, hy] = await go(() => { const P = game.stage.project(game.g.level.arrows[game.bestFree()].cells[0]); return [P.x, P.y]; }), hand = await p.context().newCDPSession(p);
await hand.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: hx, y: hy }] }); await nap(600); await hand.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await nap(500); ok('教按住時，按住半秒是看路線，不會放箭', await go(() => game.g.gone.size === 0 && !!game.data.seen.hold));
// 翻稜第一次撞到不扣心，換一支就扣
ok('翻稜第一次撞到不扣心，第二支才扣', await go(async () => { const nap = t => new Promise(r => setTimeout(r, t)); game.data.seen.block = 1; delete game.data.seen.free_fold; game.start(game.freeRef('fold', 1, 0, 5), true); await nap(3000); const g = game.g, L = g.level, nor = L.topo.nor, c = L.arrows.map((_, i) => i).filter(i => { const b = game.blocker(i); return b && L.rays[i].slice(0, b.k + 1).some(x => nor[x] !== nor[L.arrows[i].cells.at(-1)]); }); game.tap(c[0]); await nap(1500); const a = g.hearts; await nap(1000); game.tap(c[1]); await nap(1500); return a === 3 && g.hearts === 2; })); await go(() => game.act('home')); await home();
// 切開關後關面板，焦點回到原來的按鈕
await go(() => { document.querySelector('[data-a=settings]').focus(); game.act('settings'); game.act('tog:np'); game.act('tog:np'); game.act('close'); }); await nap(400); ok('改完設定，焦點回到設定按鈕', await go(() => document.activeElement?.dataset.a === 'settings'));
// 過了午夜
await go(() => { const D = Date; game.data.daily[new Date().toLocaleDateString('sv')] = { stars: 3, ms: 9000 }; game.act('settings'); game.act('close'); const T = D.now() + 864e5; window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(T); } static now() { return T; } }; document.dispatchEvent(new Event('visibilitychange')); window.Date = D; }); await home();
ok('過了午夜回來，每日換成新的一天', await go(() => !document.querySelector('[data-a=daily] small').textContent.includes('完成')));
// 沒心後關掉頁面
await go(() => game.start(game.freeRef('cube', 1, 0, 9), true)); await play(); await nap(900);
await go(() => { const g = game.g; game.data.seen.block = 1; game.tap(game.bestFree()); g.level.arrows.map((_, i) => i).filter(i => !g.gone.has(i) && !game.isFree(i)).slice(0, 3).forEach(i => game.tap(i)); }); await p.waitForFunction(() => game.g.over, null, { timeout: 20000 });
ok('沒心時關掉頁面，進度還留著', await go(() => { const s = game.data.saves.free; return s?.gone.length > 0 && s.hearts === 3 && s.revived; }));
await p.reload(); await home(); await go(() => game.act('play')); await play(); ok('重新開啟接得回來', await go(() => game.g.gone.size > 0 && game.g.hearts === 3 && game.g.revived)); await go(() => game.act('home')); await home();
// 接最近玩的那一局；看一眼別關不會弄丟進度
const two = () => go(() => { for (let k = 0; k < 2; k++) game.tap(game.bestFree()); });
await go(() => { game.data.next = 6; game.start(game.journeyRef(6), true); }); await play(); await nap(900); await two(); await go(() => game.act('home')); await home();
await go(() => game.start(game.freeRef('cube', 0, 0, 21), true)); await play(); await nap(900); await two(); await go(() => game.act('home')); await home();
await go(() => game.act('play')); await play(); ok('首頁接最近玩的那一局，不是旅程', await go(() => game.g.ref.mode === 'free' && game.g.gone.size >= 2)); await go(() => game.act('home')); await home();
await go(() => game.act('free')); ok('自選有「繼續」可以接回上一局', await p.locator('.sheet [data-a=fback]').count() === 1); await go(() => game.act('close')); await nap(400);
await go(() => game.start(game.journeyRef(2))); await play(); await nap(600); await two(); await go(() => game.act('home')); await home(); await go(() => game.start(game.journeyRef(6))); await play(); ok('旅程玩到一半去玩別關，原本那局還在', await go(() => game.g.gone.size >= 2)); await go(() => game.act('home')); await home();
// 面板裡的說明是普通的置中文字，沒有通知的底影
await go(() => game.act('free')); ok('面板的說明字沒有套到通知的樣式', await go(() => getComputedStyle(document.querySelector('.sheet .note')).textShadow === 'none')); await go(() => game.act('close')); await nap(400);
// 切到背景：連擊與衝刺的時限順延、音效不排
await go(() => { window.hide = v => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }; game.act('rush'); }); await play(); await nap(1500); await go(() => game.tap(game.bestFree()));
const away = await go(async () => { const w = ms => new Promise(r => setTimeout(r, ms)); const f = game.g.lastFly, l = game.rush.left; hide(true); const quiet = game.sound.away; await w(1500); hide(false); return { quiet, back: !game.sound.away, comb: game.g.lastFly - f, left: l - game.rush.left, hold: game.rush.hold - performance.now() }; });
ok('切到背景：衝刺停住、連擊順延、回來才又有聲音 ' + JSON.stringify(away), away.quiet && away.back && away.comb >= 1400 && away.left < 100 && away.hold > 400); await go(() => game.act('home')); await home();
// 從連結贏了很後面的關卡
await go(() => { game.data.next = 4; game.start(game.journeyRef(30), true); }); await play(); await nap(900); await go(() => { const t = setInterval(() => { const i = game.bestFree(); if (i >= 0) game.tap(i); if (!game.g || game.g.gone.size === game.g.level.arrows.length) clearInterval(t); }, 60); });
await p.waitForFunction(() => document.querySelector('.res'), null, { timeout: 60000 }); ok('贏了遠方的關卡，旅程不會跳過去', await go(() => game.data.next === 4 && game.data.stars[30] > 0 && document.querySelector('.res .cta').dataset.a === 'home'));
ok('結算面板有名稱可以朗讀', await go(() => !!document.getElementById(document.querySelector('.sheet').getAttribute('aria-labelledby'))?.textContent)); await go(() => game.act('home')); await home();
// 來電或 Siri：畫面還在，聲音被系統停住
await p.mouse.click(5, 400); await p.waitForFunction(() => game.sound.ctx?.state === 'running', null, { timeout: 9000 }).catch(() => {});
ok('聲音被打斷時不累積音效，恢復後照常', await go(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), s = game.sound, a = s.ok; await s.ctx.suspend(); await w(500); const b = s.ok; s.resume(); await w(300); return a && !b && s.ok && s.ctx.state === 'running'; }));
// 衝刺中途離開
await go(() => { game.data.stats.rush = 0; game.act('rush'); }); await play(); await nap(900); const score = await go(() => { game.tap(game.bestFree()); game.tap(game.bestFree()); return game.rush.score; }); ok('衝刺倒數可以朗讀', await go(() => /秒/.test(document.querySelector('#hearts').getAttribute('aria-label')))); await go(() => game.act('home')); await home(); ok('衝刺中途離開，分數也算', score > 0 && (await go(() => game.data.stats.rush)) >= score);
// 鍵盤選箭：Boss 外殼底下的箭選不到；每支都有朗讀
await go(() => game.start(game.freeRef('cube', 1, 32, 5), true)); await play(); await nap(900);
const k = await go(() => { const bad = [], say = new Set(); for (let i = 0; i < 24; i++) { document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', key: 'd', bubbles: true })); const s = game.sel; if (s < 0 || game.stage.covered(s)) bad.push(s); say.add(document.querySelector('[aria-live]').textContent); } return { bad, n: say.size, one: [...say][0], boss: !!game.g.level.layer }; });
await p.setViewportSize({ width: 844, height: 390 }); await nap(400); ok('手機橫式的 Boss 戰，曲名貼在左下角', await go(() => { const r = document.querySelector('.np span').getBoundingClientRect(); return innerHeight - r.bottom < 40; })); await p.setViewportSize({ width: 390, height: 844 }); await nap(400);
ok('連擊字變大時，不壓到曲名', await go(async () => { const g = game.g; g.hits = 62; g.lastFly = performance.now(); g.stun = 9e9; game.tap(game.bestFree()); await new Promise(f => setTimeout(f, 700)); return document.querySelector('.np span').getBoundingClientRect().top >= document.querySelector('#cb span').getBoundingClientRect().bottom + 2; }));
for (const w of [300, 320]) { await p.setViewportSize({ width: w, height: 560 }); await nap(400); ok(`寬 ${w}：Boss 標題不貼愛心，連擊不壓曲名`, await go(async () => { const g = game.g, r = document.createRange(); r.selectNodeContents(document.querySelector('.top .mid')); const gap = document.querySelector('#hearts svg').getBoundingClientRect().left - r.getBoundingClientRect().right; const done = () => getComputedStyle(document.querySelector('.np')).opacity === '0' && !!document.querySelector('#cb .t4'); for (let k = 0; k < 3 && !done(); k++) { g.hits = 62; g.lastFly = performance.now(); g.stun = 9e9; game.tap(game.bestFree()); for (let i = 0; i < 20 && !done(); i++) await new Promise(f => setTimeout(f, 100)); } return gap >= 8 && done() || JSON.stringify([gap, getComputedStyle(document.querySelector('.np')).opacity, document.querySelector('#cb').innerHTML, document.querySelector('.hud').className, game.bestFree()]); }).then(x => (x === true || console.log(x), x === true))); } // 曲名是淡出的，慢的機器要多等一下
await p.setViewportSize({ width: 390, height: 844 }); await nap(400);
ok('鍵盤只選得到打得到的箭 ' + k.one, k.boss && !k.bad.length && k.n > 3 && /第 \d+ 支/.test(k.one)); await go(() => game.act('home')); await home();
// 系統後來才打開減少動態
await p.emulateMedia({ reducedMotion: 'reduce' }); await nap(300); ok('系統打開減少動態，遊戲跟著變', await go(() => game.data.settings.calm && document.body.classList.contains('calm')));
await go(() => { game.data.settings.calm = false; document.dispatchEvent(new Event('visibilitychange')); }); ok('系統沒變時，尊重自己的開關', await go(() => !game.data.settings.calm)); await p.emulateMedia({ reducedMotion: 'no-preference' }); await nap(300);
// 畫面被收走
await go(() => { window.lose = document.querySelector('#c').getContext('webgl2').getExtension('WEBGL_lose_context'); lose.loseContext(); }); await p.waitForFunction(() => document.querySelector('[data-k=lost]'), null, { timeout: 20000 }).catch(() => {}); ok('畫面中斷會說明並給重新載入', await p.locator('[data-k=lost] [data-a=reload]').count() === 1);
await go(() => lose.restoreContext()); await nap(1500); ok('畫面回來就自動收掉', await p.locator('[data-k=lost]').count() === 0);
// 存不進去、存檔壞掉
await p.addInitScript(() => { if (sessionStorage.full) { const f = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (this === localStorage) throw new Error('full'); f.call(this, k, v); }; } });
await go(() => (sessionStorage.full = 1)); await p.reload(); await home(); ok('存不進去時首頁會說', await go(() => document.querySelector('.home header p').textContent.includes('存檔')));
await go(() => { delete sessionStorage.full; }); await p.reload(); await home(); await go(() => { Storage.prototype.setItem.call(localStorage, 'arrow-cube', '{"v":1,"next":9,"stars":null,"stats":{"clears":"x"},"settings":{"skin":5,"theme":{}},"saves":{"journey":{"key":"journey-9"}}}'); Storage.prototype.setItem = () => {}; }); await p.reload(); await home(); ok('存檔壞了一部分，照樣開得起來', await go(() => game.data.next === 9 && game.data.stats.clears === 0));
ok('沒有例外 ' + errs.join().slice(0, 300), !errs.length); await b.close(); process.exit(bad ? 1 : 0); })().catch(e => { console.log('FAIL', e.message.slice(0, 400)); process.exit(1); });
