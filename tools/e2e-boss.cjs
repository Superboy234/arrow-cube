// 連擊與 Boss 戰的流程，跟 e2e.cjs 分開才能同時跑。
const { chromium } = require('playwright'); const U = process.env.URL || 'http://127.0.0.1:5200/?debug';
// 曲目清單直接讀原始碼，加曲子時不用改這裡
const BOSS = require('node:fs').readFileSync(__dirname + '/../src/audio.ts', 'utf8').match(/BOSS_IDS = \[(.*?)\]/)[1].match(/\w+/g).flatMap(x => [x, x + '_r']);
let bad = 0; const ok = (n, v) => { console.log(v ? 'ok  ' : 'FAIL', n); if (!v) bad++; };
(async () => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=user-gesture-required'] });
const c = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'zh-TW' }); const p = require('./pace.cjs')(await c.newPage()); const errs = []; p.on('pageerror', e => errs.push(e.stack));
const cdp = await c.newCDPSession(p), T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
await p.goto(U); await p.waitForTimeout(1500);
await p.evaluate(() => { for (const k of ['mboss', 'atkMark', 'atkGuard', 'atkOrbs', 'free_lock', 'free_guard', 'free_orb', 'knock']) game.data.seen[k] = 1; game.start(game.freeRef('cube', 1, 0, 77), true); }); await p.waitForTimeout(1800);
ok('連擊在進度條正下方', await p.evaluate(() => { for (let k = 0; k < 2; k++) game.tap(game.bestFree()); const b = document.querySelector('.bar').getBoundingClientRect(), c = document.querySelector('#cb span').getBoundingClientRect(), n = document.querySelector('.np span').getBoundingClientRect(); game.g.hits = 0; return c.top >= b.bottom && Math.abs(c.left + c.width / 2 - b.left - b.width / 2) < 4; }));
ok('連擊累加，撞到歸零', await p.evaluate(() => { const g = game.g; for (let k = 0; k < 6; k++) game.tap(game.bestFree()); const n = g.hits, shown = document.querySelector('#cb b')?.textContent; const i = g.level.arrows.findIndex((a, i) => !g.gone.has(i) && !game.isFree(i)); game.tap(i); return n === 6 && shown === '6' && g.hits === 0 && g.topHits === 6 && game.data.stats.hits >= 6; }));
await p.evaluate(() => { game.data.seen.duel = 1; game.start(game.freeRef('cube', 2, 32, 5), true); }); await p.waitForTimeout(2200);
ok('Boss：內層蓋著點不到，血條分層', await p.evaluate(() => { const L = game.g.level, i = L.layer.indexOf(1); return document.querySelectorAll('.hp b').length === 3 && game.stage.covered(i) && !game.isFree(i) && L.arrows.every((a, k) => { const q = game.stage.project(a.cells.at(-1)), h = q.front ? game.stage.pick(q.x, q.y) : -1; return h < 0 || L.layer[h] === 0; }); }));
ok('Boss：專屬配樂與場景', await p.evaluate(BOSS => { const lair = () => document.documentElement.style.getPropertyValue('--bg0') === '#2a0d12'; return BOSS.includes(game.sound.track) && lair(); }, BOSS));
ok('Boss：第一支箭之後才開始集氣', await p.evaluate(() => game.g.charge < 0));
// 困難的外層依序出：0 連著三支、1 翻稜、2 火球、3 護盾、4 連鎖、5 補箭、6 兩處
const arm = turn => p.evaluate(t => { game.g.stun = 0; game.g.atk = null; game.g.turn = t; game.g.charge = 0.999; }, turn), atk = () => p.waitForFunction(() => game.g.atk, null, { timeout: 8000 }), late = () => p.evaluate(() => { const a = game.g.atk; a.t = 99; }), done = () => p.waitForFunction(() => !game.g.atk, null, { timeout: 8000 });
// 從首頁進來的那一局帶著 .in 進場動畫，以前會把血條的抖動蓋掉
ok('Boss：扣血時血條會抖，剛從首頁進來也一樣', await p.evaluate(() => { const hp = document.querySelector('#hp'), hud = hp.closest('.hud'), had = hud.classList.contains('in'); hud.classList.add('in'); game.tap(game.bestFree()); const a = hp.getAnimations().find(a => !(a instanceof CSSAnimation)); if (a) a.currentTime = 52; const r = getComputedStyle(hp).translate; if (!had) hud.classList.remove('in'); return r === '-5px 2px'; })); await arm(0); await atk();
ok('Boss：鎖定的箭都排得出先後，照順序放得完', await p.evaluate(() => { const g = game.g, q = game.before(g.level, g.gone, g.atk.ids[0], 9); return g.atk.ids.length > 0 && !!q && q.at(-1) === g.atk.ids[0] && game.isFree(q[0]) && g.atk.due[0] > 1.5 * q.length * 0.8; }));
const n0 = await p.evaluate(() => { const g = game.g, q = game.before(g.level, g.gone, g.atk.ids[0], 9), n = g.gone.size + q.length; for (const i of q) game.tap(i); return n; }); await p.waitForFunction(n => !game.g.atk && game.g.gone.size > n, n0, { timeout: 9000 }).catch(async () => console.log('  當下', n0, await p.evaluate(() => JSON.stringify([game.g.gone.size, game.g.hearts, game.data.stats.counters, game.g.atk && [game.g.atk.kind, game.g.atk.t, game.g.atk.ids]]))));
ok('Boss：搶先放走就反擊，再震飛幾支', await p.evaluate(n => !game.g.atk && game.g.gone.size > n && game.g.hearts === 3 && game.data.stats.counters === 1, n0));
await arm(0); await atk(); await late(); await done(); ok('Boss：來不及就扣一顆心', await p.evaluate(() => game.g.hearts === 2));
await p.evaluate(() => { game.g.hearts = 3; delete game.data.seen.free_lock; delete game.data.seen.atkMark; }); await arm(0); await atk(); const said = await p.evaluate(() => document.querySelector('.coach')?.textContent ?? ''); await late(); await done(); const kept = await p.evaluate(() => game.g.hearts); await arm(0); await atk(); await late(); await done();
ok('Boss：這輩子第一次被鎖定會說明，沒擋下也不扣心，第二次才扣 ' + [said, kept], /圈起來/.test(said) && kept === 3 && await p.evaluate(() => game.g.hearts === 2));
await p.evaluate(() => { game.g.hearts = 3; }); await arm(2); await atk(); await p.waitForFunction(() => game.stage.orbiting, null, { timeout: 8000 });
ok('Boss：火球繞著的時候不會同時來限時的招', await p.evaluate(async () => { let bad = 0, seen = 0; for (let k = 0; k < 90; k++) { if (game.stage.orbiting) { seen++; if (game.g.atk?.ids.length) bad++; if (game.g.charge > 0) game.g.charge = 1; } await new Promise(r => setTimeout(r, 40)); } return seen > 20 && !bad; }));
ok('Boss：碰到火球少一顆心、箭不會飛', await p.evaluate(async () => { const c = document.querySelector('#c'), g = game.g, h = g.hearts, n = g.gone.size; for (let k = 0; k < 200; k++) { const o = game.stage.orbSpots().find(o => o.front); if (o) { for (const t of ['pointerdown', 'pointerup']) c.dispatchEvent(new PointerEvent(t, { pointerId: 7, pointerType: 'touch', clientX: o.x, clientY: o.y, bubbles: true, isPrimary: true })); break; } await new Promise(r => setTimeout(r, 40)); } return g.hearts === h - 1 && g.gone.size === n; }));
await p.evaluate(() => { game.stage.orbitEnd(); game.g.hearts = 1; game.g.charge = 0; });
await p.evaluate(() => { game.g.hearts = 2; }); await arm(3); await atk(); ok('Boss：護盾', await p.evaluate(() => game.g.atk.kind === 'guard' && document.querySelector('#halt') !== null));
ok('Boss：護盾張開時放箭會被彈回', await p.evaluate(() => { const n = game.g.gone.size; game.g.atk.t = 1; game.tap(game.bestFree()); return game.g.gone.size === n && game.g.hearts === 1; }));
await arm(3); await atk(); await late(); await done(); ok('Boss：停手就沒事', await p.evaluate(() => game.g.hearts === 1));
await p.evaluate(() => { game.g.hearts = 3; }); await arm(5); await atk(); const heal = await p.evaluate(() => [game.g.atk.kind, game.g.atk.grow?.length ?? 0, game.g.gone.size]); await late(); await done(); await p.waitForTimeout(500);
ok('Boss：補箭沒擋下來就長回去，不扣心', heal[0] !== 'heal' || await p.evaluate(h => game.g.gone.size === h[2] - h[1] && game.g.hearts === 3 && game.clears(game.g.level, game.g.gone).ok, heal));
await arm(1); await atk(); const turn = await p.evaluate(() => game.g.atk.kind); await late(); await done(); await p.waitForTimeout(400);
ok('Boss：改路之後仍然解得完，路標畫得出來', !['bend', 'fold'].includes(turn) || await p.evaluate(() => { const g = game.g; return g.level !== g.base && game.clears(g.level, g.gone).ok && !!game.stage.tiles; }));
await arm(0); ok('Boss：破一面不會把集氣歸零', await p.evaluate(() => { const g = game.g; g.charge = 0.6; g.stun = 9e9; g.atk = null; const L = g.level, k = () => g.faces.filter((n, f) => f < 6 && !n).length, was = k(); for (let i = 0; i < 99 && k() === was; i++) { const j = L.arrows.findIndex((a, x) => L.layer[x] === 0 && game.isFree(x)); if (j < 0) break; game.tap(j); } return k() > was && g.charge >= 0.6; }));
await arm(0); await atk(); ok('Boss：撞到背面會轉過去看，出招時不轉', await p.evaluate(() => { const g = game.g, L = g.level, s = game.stage, i = L.arrows.findIndex((a, i) => { const b = g.gone.has(i) || s.covered(i) ? null : game.blocker(i); return b && b.k < (L.own[i] ?? 1e9) && !s.facing(L.rays[i][b.k]); }); if (i < 0) return false;
  s.ev.onHit(i); const still = !s.turning; g.atk = null; s.ev.onHit(i); const turns = s.turning; g.failed.clear(); s.home(false); return still && turns; }));
await p.evaluate(() => { game.g.hearts = 3; game.g.stun = 9e9; });
const cross = await p.evaluate(() => { const g = game.g, L = g.level, out = i => L.layer[i] === 0;
  // 一支一支放外層的箭，直到出現「露出來、但被外層擋住」的內層箭
  for (let k = 0; k < 99; k++) { g.stun = 9e9; const c = L.arrows.findIndex((a, i) => L.layer[i] === 1 && !L.need[i].some(x => !g.gone.has(x)) && (game.blocker(i)?.k ?? -1) >= L.own[i]); if (c >= 0) return [c, game.blocker(c).by, L.layer[game.blocker(c).by]]; const f = L.arrows.findIndex((a, i) => out(i) && game.isFree(i)); if (f < 0) return null; game.tap(f); } });
await p.waitForTimeout(2500);
ok('Boss：打破的面會消失', await p.evaluate(() => game.stage.broken.size > 0 && game.stage.mats[0].uniforms.uGone.value.some(v => v)));
await p.evaluate(c => { game.g.stun = 9e9; game.g.atk = null; game.tap(c[0]); }, cross); await p.waitForTimeout(1200); const mild = await p.evaluate(() => game.g.hearts); await p.evaluate(c => { game.g.stun = 9e9; game.g.atk = null; game.tap(c[0]); }, cross); await p.waitForTimeout(1200);
ok('Boss：內層的箭撞上外殼，第一次只說明，第二次扣心', mild === 3 && !!cross && cross[2] === 0 && await p.evaluate(c => game.g.failed.has(c[0]) && game.g.hearts === 2, cross));
const mid = await p.evaluate(() => [game.g.gone.size, game.stage.broken.size]); await p.evaluate(() => game.act('home')); await p.waitForTimeout(900); await p.evaluate(() => game.act('play')); await p.waitForTimeout(1500);
ok('Boss：離開再回來接得上', await p.evaluate(m => game.g.gone.size === m[0] && game.stage.broken.size === m[1], mid));
await p.evaluate(() => { let k = 0; while (game.bestFree() >= 0 && k++ < 200) game.tap(game.bestFree()); }); await p.waitForTimeout(2600);
ok('Boss：最後一層整顆裂開', await p.evaluate(() => { const m = game.stage.mats; return m[m.length - 1].uniforms.uCrack.value > 0.9; }));
ok('Boss：核心現身，還沒過關', await p.evaluate(() => game.g.core === 3 && !game.g.over && game.data.stats.boss === 0));
await p.evaluate(() => game.act('home')); await p.waitForTimeout(900); await p.evaluate(() => game.act('play')); await p.waitForTimeout(3000);
ok('Boss：核心階段離開再回來', await p.evaluate(() => game.g.core === 3 && game.g.gone.size === game.g.level.arrows.length));
await p.waitForFunction(() => game.duel.on && game.duel.now > 0.5, null, { timeout: 40000 });
ok('核心戰：開打後收起工具列', await p.evaluate(() => document.body.classList.contains('duel') && getComputedStyle(document.querySelector('.tools')).pointerEvents === 'none'));
await p.waitForFunction(() => game.g.knocks === 1, null, { timeout: 90000 }); await p.waitForTimeout(1200);
ok('核心戰：一直漏就被震開，外殼長回一部分，不扣心', await p.evaluate(() => { const g = game.g, left = g.level.arrows.length - g.gone.size; return !g.core && left > 4 && left < 20 && g.hearts === 3 && !game.duel.on && game.clears(g.level, g.gone).ok; }));
await p.evaluate(() => { game.duel.auto = true; let k = 0; while (game.bestFree() >= 0 && k++ < 200) { game.g.stun = 9e9; game.g.atk = null; game.tap(game.bestFree()); } });
await p.waitForFunction(() => game.duel.on && game.duel.hits > 8, null, { timeout: 90000 }); const mark = await p.evaluate(() => [game.duel.perfect, game.duel.total]); ok('核心戰：記得震開幾次，下次再來一樣寬鬆', await p.evaluate(() => { const g = game.g, n = game.data.saves.free.eased, ring = game.duel.c.level.ring; return g.eased === g.knocks && n === g.eased && ring >= 6; })); ok('核心戰：準時打中算完美，血條跟著扣', mark[0] === mark[1] && await p.evaluate(() => game.duel.progress > 0 && +document.querySelector('.hp .core i').style.transform.match(/[\d.]+/)[0] < 1));
await p.evaluate(() => game.act('home')); await p.waitForTimeout(900); ok('核心戰：離開就停', await p.evaluate(() => !game.duel.on && !document.body.classList.contains('duel'))); await p.evaluate(() => game.act('play'));
await p.waitForFunction(() => game.data.stats.boss === 1 && document.querySelector('.sheet .res'), null, { timeout: 240000 }); ok('核心戰：打完整首就過關，被震開過最多兩星', await p.evaluate(() => document.querySelector('.stars').getAttribute('aria-label') === '2/3'));
await p.tap('.res [data-a=medals]'); await p.waitForTimeout(400); ok('結算可以看生涯紀錄', await p.locator('.car > div').count() === 12); await p.tap('.sheet [data-a=close]'); await p.waitForTimeout(300); ok('關掉後回到結算，有回首頁', await p.locator('.res [data-a=home]').count() === 1); await p.tap('.res [data-a=medals]'); await p.waitForTimeout(400); await p.keyboard.press('Escape'); await p.waitForTimeout(300); ok('按 Esc 也回到結算', await p.locator('.res [data-a=home]').count() === 1);
// 極限：核心第一次被打爆會復活，多長一層
await p.evaluate(() => { game.start(game.freeRef('cube', 3, 32, 7), true); }); await p.waitForTimeout(1800);
await p.evaluate(() => { let k = 0; while (game.bestFree() >= 0 && k++ < 400) { game.g.stun = 9e9; game.g.atk = null; game.tap(game.bestFree()); } }); await p.waitForFunction(() => game.duel.on, null, { timeout: 60000 }); await p.evaluate(() => { const s = game.duel; s.auto = true; s.io.finish(); });
await p.waitForFunction(() => game.g.round === 1 && !game.g.over, null, { timeout: 30000 }); ok('極限：打爆核心後復活，多一層殼', await p.evaluate(() => game.g.level.spec.nest.length === 1 && game.g.gone.size === 0 && document.querySelectorAll('.hp b').length === 2 && game.data.stats.boss3 === 0));
await p.evaluate(() => { game.tap(game.bestFree()); game.act('home'); }); await p.waitForTimeout(900); await p.evaluate(() => { const r = game.parseRef(game.data.saves.free.key); game.start(r); }); await p.waitForTimeout(1500); ok('極限：復活後離開再回來接得上', await p.evaluate(() => game.g.round === 1 && game.g.gone.size === 1));
await p.evaluate(() => { let k = 0; while (game.bestFree() >= 0 && k++ < 400) { game.g.stun = 9e9; game.g.atk = null; game.tap(game.bestFree()); } }); await p.waitForFunction(() => game.duel.on, null, { timeout: 60000 }); // 從中間接著打：音樂也要從那一段開始，不能從頭播、讓人空等
const lead = await p.waitForFunction(() => { const d = game.duel; return d.on && d.synced && d.now > -8 && d.live[0] && [d.live[0].t - d.now, d.from]; }, null, { timeout: 30000 }).then(h => h.jsonValue()); ok('極限：復活後接著打，不用從頭等 ' + lead[0].toFixed(1), lead[1] > 0 && lead[0] < 6);
await p.evaluate(() => { game.g.hurt = 1; game.g.hearts = 3; game.duel.io.finish(); });
await p.waitForFunction(() => game.data.stats.boss3 === 1 && document.querySelector('.sheet .res'), null, { timeout: 60000 }); ok('極限：第二次打爆才算贏', true); ok('掉過心就不說箭無虛發，結算寫出掉幾顆', await p.evaluate(() => !document.querySelector('.res h2').textContent.includes('箭無虛發') && /掉了 1 顆心/.test(document.querySelector('.res .note')?.textContent)));
await p.evaluate(() => { game.act('retry'); }); await p.waitForTimeout(600); await p.evaluate(() => game.act('home')); await p.waitForTimeout(900);
ok('離開 Boss 戰換回平常的配樂與場景', await p.evaluate(BOSS => !BOSS.includes(game.sound.track) && document.documentElement.style.getPropertyValue('--bg0') !== '#2a0d12', BOSS));
await p.evaluate(() => game.start(game.freeRef('fold', 1, 0, 5), true)); await p.waitForTimeout(1500);
ok('翻稜有路標，用完收掉', await p.evaluate(() => { const st = game.stage, F = st.folds, g = game.g, n = F.length; let k = 0; while (k++ < 200 && g.gone.size < g.level.arrows.length - 1) game.tap(game.bestFree()); return n > 0 && F.filter(f => f.users.some(u => u.size)).length < n && F.every(f => f.users.every(u => [...u].every(i => !g.gone.has(i)))); }));
await p.waitForSelector('.stamp', { state: 'attached', timeout: 5000 }); ok('清空一面印出文字', true);
// 外層留著轉彎磚就被打光：磚要跟著收掉，不能飄在半空中
await p.evaluate(() => { game.data.seen.mboss = 1; game.start(game.freeRef('cube', 1, 32, 5), true); }); await p.waitForTimeout(1800);
ok('Boss：外層打掉，上面的轉彎磚一起收', await p.evaluate(async () => {
  const w = ms => new Promise(r => setTimeout(r, ms)), G = () => game.g, lit = () => { const m = game.stage.tiles, a = m?.geometry.getAttribute('aOut'), id = m?.geometry.getAttribute('aId'); let n = 0; for (let i = 0; a && i < a.count; i++) if (id.getX(i) <= -100 && a.getX(i) > 1e8) n++; return n; };
  G().stun = 99; for (let k = 0; k < 14; k++) game.tap(game.bestFree());
  for (let k = 0; k < 40 && !lit(); k++) { const g = G(); g.hearts = 3; if (g.atk?.kind === 'bend') g.atk.t = 99; else { g.atk = null; g.stun = 0; g.turn = 1; g.charge = 1; } await w(250); }
  const had = lit(); let k = 0; while (G().level.layer.some((l, i) => l === 0 && !G().gone.has(i)) && k++ < 300) { G().atk = null; G().stun = 99; const i = G().level.layer.findIndex((l, i) => l === 0 && game.isFree(i)); game.tap(i >= 0 ? i : game.bestFree()); }
  return had > 0 && lit() === 0; }));
// 第一次遇到核心戰：每一課做對就換下一課，教完要真的開打、血條會掉（1.19.0 曾經卡在第一課出不去）
await p.evaluate(() => { game.data.seen.duel = 0; game.data.seen.mboss = 1; game.start(game.freeRef('cube', 0, 32, 7), true); }); await p.waitForTimeout(1800);
await p.evaluate(() => { let k = 0; while (game.bestFree() >= 0 && k++ < 400) { game.g.stun = 9e9; game.g.atk = null; game.tap(game.bestFree()); } const d = game.duel, done = d.io.taught; d.auto = true; d.io.taught = () => { d.io.taught = done; done(); d.auto = false; window.__taught = d.total; }; });
await p.waitForFunction(() => game.duel.on && game.duel.teach === 0, null, { timeout: 60000 }); ok('核心戰：第一次先示範', true);
// 1.27.0 以前，教完的那一格拿教學的時間去判正式的譜，三十個音當場算漏，一開打就被震開。自動打看不出來，所以教完先關掉
ok('核心戰：教完不會馬上被震開', await p.waitForFunction(() => window.__taught !== undefined, null, { timeout: 90000 }).then(() => p.waitForTimeout(500)).then(() => p.evaluate(() => { const r = game.duel.on && !game.g.knocks && game.duel.total === __taught; game.duel.auto = true; return r; }), () => false));
ok('核心戰：示範做對就會教完並開打，血條會掉', await p.waitForFunction(() => game.duel.on && game.duel.teach < 0 && game.duel.hits > 3 && +document.querySelector('.hp .core i').style.transform.match(/[\d.]+/)[0] < 1, null, { timeout: 90000 }).then(() => true, () => false));
// 這一局抽到〈臨界〉（種子 7）：要播成品音檔，不是合成器的替身
ok('核心戰：成品曲播的是音檔，漏拍只壓低主奏', await p.evaluate(() => { const s = game.sound, d = s.deck; if (s.track !== 'critical' || d.reel?.src.length !== 2) return false; const a = Math.abs(d.reel.at - s.next) < 1.4; s.leadTo(0.25); return a && d.out.gain.value > 0; }));
// 聲音被打斷：譜要照走，聲音回來要接回同一格
const cut = await p.evaluate(async () => { const s = game.sound, z = ms => new Promise(r => setTimeout(r, ms)), at = () => s.place().body, a = at(); await s.ctx.suspend(); let slow = true; const drag = () => { const t = performance.now(); while (performance.now() - t < 260); if (slow) requestAnimationFrame(drag); }; requestAnimationFrame(drag); /* 畫面很卡（一秒不到四格）也要接手 */ await z(1500); slow = false; const b = at(), own = !!s.script?.own; const t = performance.now(); await s.ctx.resume(); await z(1200); const c = at(), k = s.tune.bpm / 15, real = (performance.now() - t) / 1000; return { a, b, c, own, back: !s.script?.own, slip: Math.abs((c - b) / k - real), k }; });
ok('核心戰：聲音中斷時譜面照走，回來接得上 ' + JSON.stringify(cut), cut.own && cut.back && (cut.b - cut.a) / cut.k > 1 && cut.slip < 0.5);
await p.evaluate(() => { game.data.seen.duel = 1; }); await p.waitForFunction(() => document.body.classList.contains('cine'), null, { timeout: 90000 }).then(() => ok('核心戰：中段有過場', true), () => ok('核心戰：中段有過場', false));
await p.waitForTimeout(500); await p.evaluate(() => { const c = document.querySelector('#c'); for (const t of ['pointerdown', 'pointerup']) c.dispatchEvent(new PointerEvent(t, { pointerId: 9, pointerType: 'touch', clientX: 90, clientY: innerHeight * 0.8, bubbles: true, isPrimary: true })); }); await p.waitForTimeout(700);
ok('核心戰：過場點一下就跳過，音樂照走', await p.evaluate(() => !document.body.classList.contains('cine') && game.duel.on));
// 輸掉時看得出打到哪；補滿愛心後，倒數到一半的招作廢
await p.evaluate(() => { game.act('home'); }); await p.waitForTimeout(900); await p.evaluate(() => { game.start(game.freeRef('cube', 2, 32, 5), true); }); await p.waitForTimeout(2000);
await p.evaluate(() => game.tap(game.bestFree())); await arm(0); await atk(); await p.evaluate(() => { const g = game.g; game.data.seen.block = 1; g.hearts = 1; g.atk.t = 0; const i = g.level.arrows.findIndex((a, i) => !g.gone.has(i) && !game.stage.covered(i) && !game.isFree(i)); game.stage.ev.onHit(i); }); await p.waitForSelector('.res', { timeout: 20000 });
ok('Boss：輸了看得出打到哪一層、差多少、擋下幾招', await p.evaluate(() => document.querySelectorAll('.res .hpm b').length === 3 && /第 1 層/.test(document.querySelector('.res .note').textContent) && /0\/1/.test(document.querySelector('.res .nums').textContent)));
await p.evaluate(() => game.act('revive')); ok('Boss：補滿愛心後，剛才的鎖定作廢', await p.evaluate(() => !game.g.atk && game.g.stun > 1));
// 切到背景：倒數不走；核心戰停下，回來從這一段重來；段落有存；復活那幾秒不會弄丟進度
await p.evaluate(() => { window.hide = v => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }; }); await arm(0); await atk();
ok('Boss：切到背景倒數停住，回來先緩一下', await p.evaluate(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), a = game.g.atk; a.t = 0; hide(true); const t0 = a.t; await w(900); hide(false); await w(300); return a.t - t0 < 0.1 && game.g.atk === a; }));
await p.evaluate(() => { game.act('home'); }); await p.waitForTimeout(900); await p.evaluate(() => { game.start(game.freeRef('cube', 3, 32, 7), true); }); await p.waitForTimeout(1800); await p.evaluate(() => { let k = 0; while (game.bestFree() >= 0 && k++ < 400) { game.g.stun = 9e9; game.g.atk = null; game.tap(game.bestFree()); } }); await p.waitForFunction(() => game.duel.on, null, { timeout: 60000 });
ok('核心戰：滑鼠按哪邊都算、雙押按一下就好，滑在途中就判定，沒按著劃過去也算、連著同方向劃也算，劃錯不罰', await p.evaluate(() => {
  const d = game.duel, io = { ...d.io }, W = innerWidth, y = innerHeight * 0.7, lag = d.lag, auto = d.auto, c = d.c, pick = f => { const n = c.notes.find(n => !n.last && !n.extra && f(n)); return n && d.make(n, 0, 0.1); }; for (const k of ['hit', 'land', 'miss', 'lash', 'beat', 'block']) d.io[k] = () => {}; let miss = 0; d.auto = false; d.io.miss = () => miss++;
  const at = l => { d.live = [l]; d.io.place = () => ({ lead: l.n.s, body: l.n.s }); d.synced = false; d.lag = 0; const t = performance.now(); d.frame(t); return t; }, V = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] };
  const right = pick(n => n.kind === 'tap' && n.twin === undefined && n.lane > 1), twin = pick(n => n.kind === 'tap' && n.twin !== undefined), s1 = pick(n => n.kind === 'swipe'), s2 = pick(n => n.kind === 'swipe'), s3 = pick(n => n.kind === 'swipe'), s4 = pick(n => n.kind === 'swipe');
  let t = at(right); const a = d.down(1, W * 0.1, y, t, true) && right.got === 2; d.up(1, t); t = at(twin); d.down(1, W * 0.1, y, t, true); d.up(1, t); const b = twin.got === 2 && twin.need === 0;
  const go = (l, sign, press) => { const t = at(l), [dx, dy] = V[l.n.dir]; d.mouse = null; if (press) d.down(1, W / 2, y, t, true); for (let k = 0; k < 6 && !l.got; k++) d.move(1, W / 2 + sign * dx * k * 9, y + sign * dy * k * 9, t + k, true); const r = l.got; d.up(1, t + 9); return r; };
  const e = go(s1, 1, true) > 0, f = go(s2, 1, false) > 0, h = go(s3, -1, false) === 0 && miss === 0; // 剛劃過同方向、停一下再用力甩：第一步就很大，也要算新的一劃
  t = at(s4); { const [dx, dy] = V[s4.n.dir], x = W / 2; d.mouse = { x, y, seen: 0, on: false, hist: [{ x, y, t: d.at(t) - 0.2 }], used: Math.atan2(dy, dx) }; for (let k = 1; k < 6 && !s4.got; k++) d.move(1, x + dx * k * 20, y + dy * k * 20, t + k * 4, true); }
  const i = s4.got > 0; Object.assign(d.io, io); d.lag = lag; d.auto = auto; d.synced = false; d.live = []; return a && b && e && f && h && i || JSON.stringify([a, b, e, f, h, i]); }) === true);
ok('核心戰：切到背景當下就停，不會回來接著漏拍', await p.evaluate(() => { hide(true); const off = !game.duel.on; hide(false); return off; })); await p.waitForFunction(() => game.duel.on, null, { timeout: 60000 });
ok('核心戰：連續挨打，核心不會縮到看不見', await p.evaluate(async () => { const was = game.duel.auto; game.duel.auto = true; let low = 9; for (let k = 0; k < 200 && game.stage.gem.group.scale.x < 1.1; k++) await new Promise(r => setTimeout(r, 50)); for (let k = 0; k < 24; k++) { for (let m = 0; m < 3; m++) game.stage.struck(1.2); await new Promise(r => requestAnimationFrame(r)); low = Math.min(low, game.stage.gem.group.scale.x); } game.duel.auto = was; return low > 0.6; })); // 要有人打，不然測到一半就被震開、核心收走了
ok('核心戰：打過一段就存起來', await p.evaluate(() => { game.duel.io.block(2); return game.data.saves.free.block === 2; }));
ok('極限：復活那幾秒切到背景，進度還在', await p.evaluate(() => { game.duel.io.finish(); hide(true); const s = game.data.saves.free; hide(false); return s?.block === 2; }));
// 旅程的 Boss 照順序換歌，核心的樣子跟著換
const tour = await p.evaluate(async () => { const o = []; for (const n of [20, 40, 60, 80, 100, 120, 140, 160]) { game.start(game.journeyRef(n), true); await new Promise(r => setTimeout(r, 300)); o.push(game.sound.track.split('_')[0]); } return o; }); ok('旅程八場 Boss 是八首不同的歌 ' + tour, new Set(tour).size === 8);
// 核心戰中按兩下 R：以前新的一局會接著打舊的核心，一支箭都沒放就過關
await p.evaluate(() => { game.start(game.freeRef('cube', 0, 32, 5), true); }); await p.waitForTimeout(2200); await p.evaluate(() => { const t = setInterval(() => { if (game.g.core) { clearInterval(t); return; } const i = game.bestFree(); if (i >= 0) { game.g.atk = null; game.g.charge = 0; game.tap(i); } }, 60); });
await p.waitForFunction(() => game.g.core && game.duel.on && game.duel.now > 0.3, null, { timeout: 90000 }); await p.keyboard.press('r'); await p.waitForTimeout(300); await p.keyboard.press('r'); await p.waitForFunction(() => game.g.gone.size === 0, null, { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(1500);
ok('核心戰中重來，回到乾淨的外殼', await p.evaluate(() => !game.duel.on && !game.g.core && game.g.gone.size === 0 && !document.body.classList.contains('duel')));
await p.evaluate(() => { game.tap(game.bestFree()); }); await p.waitForTimeout(600); await p.evaluate(() => game.act('home')); await p.waitForTimeout(1500); ok('首頁寫得出沒打完的是 Boss 戰', /Boss/.test(await p.locator('.home .go span').first().textContent()));
ok('沒有例外 ' + errs.join('\n'), !errs.length); await b.close(); process.exit(bad ? 1 : 0); })();
