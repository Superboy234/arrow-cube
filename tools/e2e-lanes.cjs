// 音遊小遊戲（四軌與箭頭）：音符與長條真的有畫出來、改按鍵有效、真的按鍵與四指觸控打得到、暫停接得回來、離開後首頁照常。
// 用法同 e2e.cjs（URL 指到 ?debug）。ONLY=desk、touch、arrow、swipe、mouse、mute 可以分開平行跑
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
  // 忙的機器上，測試送出的那一下會晚到好幾十毫秒，遊戲判它不完美是對的。所以記下每一下真正到的時刻：手準時的才算數，晚到的重打一次；手準時而遊戲沒判完美，照樣算失敗
  await go(() => { window.hand = []; window.late = 0; for (const n of ['pointerdown', 'pointermove']) addEventListener(n, e => { if (e.buttons || e.pointerType === 'touch') { hand.push(e.timeStamp / 1000 + game.lanes.base); late = Math.max(late, performance.now() - e.timeStamp); } }, true); addEventListener('keydown', e => { if (!e.repeat) { hand.push(e.timeStamp / 1000 + game.lanes.base); late = Math.max(late, performance.now() - e.timeStamp); } }, true); });
  /** 打一下並回報：true 完美、false 手準時卻沒判完美、null 手晚到。滑看起手到最後一下有沒有跨過拍子；滑超過 0.18 秒才滑完也是手慢，遊戲只認最近 0.2 秒的軌跡 */
  const strike = async (n, move) => { await go(() => { hand.length = late = 0; }); await move(); return go(n => { const L = game.lanes, a = hand[0] - n.t, z = hand.at(-1) - n.t, off = !n.dir ? a : a <= 0 && z >= 0 ? 0 : z < 0 ? z : a, hit = L.live[n.i].got === 2; (window.hands ??= []).push(`${Math.round(off * 1000)}${n.dir ? `（${Math.round(a * 1000)} 到 ${Math.round(z * 1000)}）` : ''}${hit ? '' : `✗ 晚送到 ${Math.round(late)}`}`); return hit || (late < 100 && Math.abs(off) < L.r.fine - 0.012 && (!n.dir || (z < 0.14 && z - a < 0.18)) ? false : null); }, n); }; // 事件卡在佇列裡超過 LATE（0.1 秒）才送到，遊戲已經算漏，也不是判定的錯
  /** 打到有三下準時為止，最多十二下。非常慢的機器十二下裡沒幾下準時，所以準時的每一下都要判對，但不強求湊滿三下 */
  const three = async (kind, pick, move) => { let good = 0, bad = 0; for (let k = 0; k < 12 && good + bad < 3; k++) { const n = await go(pick, kind), r = await strike(n, () => move(n)); if (r) good++; else if (r === false) bad++; } return [!bad && good > 0, `${good}/3，誤差 ${(await go(() => hands.splice(0))).join(' ')} ms`]; };
  return { c, p, errs, go, nap, until, L, enter, at, three };
}
/** 某一軌在畫面上某個秒數的顏色跟底色差多少：直接讀畫布，不信任程式自己說有畫 */
const shade = ([lane, s]) => { const L = game.lanes, y = L.y1 - (s - L.now) / (L.r.fall / game.data.settings.lanes.speed) * (L.y1 - L.y0), g = L.el.getContext('2d'), px = (x, y) => [...g.getImageData(Math.round((x - L.left) * L.dpr), Math.round(y * L.dpr), 1, 1).data], w = L.fw / 4, x = L.x0 + (lane + 0.8) * w, a = px(x, y), b = px(L.x0 + (lane + 0.02) * w, y); return { diff: Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]), y, y0: L.y0, y1: L.y1 }; };
(async () => {
  const b = await chromium.launch({ args: ARGS });
  if (run('desk')) { // ── 桌機鍵盤 ──
    const { c, p, errs, go, nap, until, L, enter, at } = await page(b, { viewport: { width: 1000, height: 640 } }), launched = () => go(() => game.g.gone.size), hist = await go(() => history.length);
    await enter(); ok('從配樂選單進得去', await go(() => game.lanes.on && !document.querySelector('#lanes').hidden && !document.querySelector('#ui .sheet')));
    await until(() => getComputedStyle(document.querySelector('#field')).visibility === 'hidden'); const look = () => go(() => [game.g.gone.size, game.g.level.arrows.length, getComputedStyle(document.querySelector('#field')).visibility, game.lanes.on].join()), g0 = await look(); await nap(2500); const g9 = await look(); ok('首頁方塊停住了', g9 === g0 && /hidden,true$/.test(g9), `${g0} → ${g9}`);
    ok('每首歌、每個版本、八個級數都選得到', await go(() => document.querySelectorAll('[data-l^="song:"]').length === 61 && document.querySelectorAll('[data-l^="level:"]').length === 8));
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
    await p.keyboard.press(keys[first.lane]); let hit = await go(() => game.lanes.live[0].got > 0); for (let k = 0; k < 4 && !hit; k++) { const n = await next(false); await at(n.t, 15); await p.keyboard.press(keys[n.lane]); hit = await go(i => game.lanes.live[i].got > 0, n.i); } ok('新的鍵打得到', hit); // 慢的機器上，前一行的舊鍵測試會讓第一顆過時
    let fine = 0; for (let k = 0; k < 5; k++) { const n = await next(false); await at(n.t, 4); await p.keyboard.press(keys[n.lane]); if (await go(i => game.lanes.live[i].got === 2, n.i)) fine++; } ok('照拍子按鍵打得到完美', fine >= 4, `${fine}/5`);
    let h; for (let k = 0; k < 3; k++) { h = await next(true); await at(h.t, 4); await p.keyboard.down(keys[h.lane]); if (await go(i => game.lanes.live[i].got > 0, h.i)) break; await p.keyboard.up(keys[h.lane]); } const mid = (h.t + h.end) / 2, up = Math.min(h.end - 0.06, h.t + 0.7); await at(h.t + 0.15); const q = await go(shade, [h.lane, up]); ok('長條中間到尾巴都有畫出來', q.diff > 40 && q.y > q.y0, Math.round(q.diff));
    const st = await go(i => { const l = game.lanes.live[i]; return [l.grip, l.tail, l.late]; }, h.i); ok('按著長條有反應', st[0] && !st[1] || st[1] === 2, st.join()); /* 慢的機器檢查時可能已經按到底：尾巴完美代表中途沒斷過 */ await at(Math.max(mid, h.end), 4); await p.keyboard.up(keys[h.lane]); ok('準時放開，尾巴算完美', await go(i => game.lanes.live[i].tail === 2, h.i));
    const h2 = await next(true); await at(h2.t, 4); await p.keyboard.down(keys[h2.lane]); await at(h2.t + 0.2); await p.keyboard.up(keys[h2.lane]); ok('太早放開，尾巴算漏', await go(i => game.lanes.live[i].got > 0 && game.lanes.live[i].tail === -1, h2.i));
    // 暫停與切到背景
    await p.keyboard.press('Escape'); const t0 = await go(() => ({ now: game.lanes.now, n: game.lanes.perfect + game.lanes.good + game.lanes.miss })); await nap(1200); ok('暫停後時間與判定都不動', await go(t => game.lanes.screen === 'pause' && game.lanes.now === t.now && game.lanes.perfect + game.lanes.good + game.lanes.miss === t.n, t0));
    await L('resume'); ok('繼續時從暫停的小節接回來，前面有預備拍', await until(t => game.lanes.now > -5 && game.lanes.now < t - 0.5, t0.now) && await until(t => game.lanes.now > t, t0.now)); ok('接回來沒有多算漏', await go(n => game.lanes.perfect + game.lanes.good + game.lanes.miss <= n + 1, t0.n));
    await go(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; }); ok('切到背景自動暫停', await go(() => game.lanes.screen === 'pause')); await go(() => document.dispatchEvent(new Event('visibilitychange')));
    // 全部漏掉也不會提早結束
    await L('again'); await until(() => game.lanes.screen === 'play' && game.lanes.now > 9); ok('一直漏也不會強制結束', await go(() => game.lanes.miss > 5 && game.lanes.screen === 'play'));
    // 按著長音時暫停：繼續後的預備拍就先按住，不算漏；中間放開再按也可以
    if (await go(() => game.lanes.screen === 'pause')) { await L('resume'); await until(() => game.lanes.screen === 'play' && game.lanes.synced); }
    const held = await go(() => { const l = game.lanes; for (const n of l.live) if (!n.got && n.n.end !== undefined && !n.path.length && n.end - n.t > 0.4 && n.t > l.now + 0.5) { return { i: l.live.indexOf(n), t: n.t, end: n.end, lane: n.n.lane }; } });
    await until(t => game.lanes.now > t, held.t + 0.02); await go(h => { const l = game.lanes, n = l.live[h.i]; n.got = 2; n.grip = true; l.pause(); }, held); await L('resume'); await until(() => game.lanes.screen === 'play' && game.lanes.synced);
    const early = await go(async h => { const l = game.lanes, n = l.live[h.i], t = () => performance.now(); if (l.now >= l.stopAt) return 'late'; l.press(h.lane, 77, t()); const a = n.grip; l.lift(77, t()); const b = !n.grip && !n.tail && n.wait > 0; l.press(h.lane, 77, t()); return a && b && n.grip; }, held); await until(e => game.lanes.now > e + 0.4, held.end);
    ok('按著長音時暫停，預備拍先按住就接得回來 ' + early, early === true && await go(h => { game.lanes.lift(77, performance.now()); return game.lanes.live[h.i].tail === 2; }, held));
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
    await go(() => { const L = game.lanes; L.auto = true; const t = L.c.len * L.c.six - 1.2; L.live.forEach(l => { if (l.t < t) { if (!l.got) { l.got = 2; L.perfect++; } if (l.n.end !== undefined && l.end < t && !l.tail) l.tail = 2; } }); L.from += Math.round((t - L.now) / L.c.six); }); ok('打完會結算', await until(() => game.lanes.screen === 'end')); ok('自動打的不記成績', await go(() => !game.data.lanes['fall/boss:2']));
    await go(() => { game.lanes.auto = false; }); await L('again'); await until(() => game.lanes.now > -1.5); await go(() => { const L = game.lanes; L.live.forEach(l => { l.got = 2; if (l.n.end !== undefined) l.tail = 2; L.perfect++; }); L.top = 77; L.finish(); }); await L('pick'); ok('最佳成績記得住，選歌看得到', await go(() => game.data.lanes['fall/boss:2'].acc === 10000 && game.data.lanes['fall/boss:2'].full === 2 && /100%/.test(document.querySelector('[data-l="song:boss"]').textContent)));
    ok('手機沒有丟出錯誤', !errs.length, errs[0] ?? ''); await c.close();
  }
  /** 核心射出來的音符在畫面上某一點的顏色：讀會動的那張畫布，有東西才不透明 */
  const seen = ([lane, s]) => { const L = game.lanes, v = L.view, p = v.spot(lane, 1 - (s - L.now) / (L.r.fall / game.data.settings.lanes.speed)), d = L.g.getImageData(Math.round((p.x - L.left) * L.dpr), Math.round(p.y * L.dpr), 1, 1).data; return d[3]; };
  /** 下一個符合條件的音：前後都沒有別的音擠著 */
  const want = kind => { const L = game.lanes, i = L.live.findIndex((l, i) => { const k = l.n.end !== undefined ? 'hold' : l.n.dir ? 'swipe' : 'tap'; return !l.got && l.t > L.now + 0.5 && k === kind && (kind !== 'hold' || l.path.length) && L.live[i - 1]?.n.s !== l.n.s && L.live[i + 1]?.n.s !== l.n.s; }), l = L.live[i]; return l && { i, t: l.t, end: l.end, lane: l.n.lane, dir: l.n.dir, path: l.path }; };
  if (run('arrow')) { // ── 箭頭玩法：鍵盤 ──
    const { c, p, errs, go, nap, until, L, enter, at, three } = await page(b, { viewport: { width: 1000, height: 700 } }), KEY = { L: 'ArrowLeft', D: 'ArrowDown', U: 'ArrowUp', R: 'ArrowRight' }, keys = ['d', 'f', 'j', 'k']; await go(() => { game.data.lanes['fall/plane:1'] = { acc: 5000, combo: 3, full: 0 }; }); await enter(); await L('level:1'); await L('song:plane'); const four = await go(() => document.querySelector('[data-l="song:plane"] small').textContent);
    await L('mode:arrow'); ok('兩種玩法切得過去，成績分開記', four === '50.0%' && await go(() => game.data.settings.lanes.style === 'arrow' && document.querySelector('[data-l="song:plane"] small').textContent === '–')); ok('選單不等譜面，算好才補上音符數', await until(() => /個音符/.test(document.querySelector('.cta small').textContent)));
    await L('setup'); await L('key:4'); await p.keyboard.press('f'); ok('滑的鍵跟軌道的鍵重複會擋', await go(() => game.data.settings.lanes.dirs[0] === 'ArrowLeft' && /第 2 軌/.test(document.querySelector('.lnsay').textContent))); await p.keyboard.press('q'); KEY.L = 'q'; ok('滑的鍵可以改', await go(() => game.data.settings.lanes.dirs[0] === 'KeyQ')); await L('back'); await L('go');
    ok('音符會出現，不會卡在教學', await until(() => game.lanes.screen === 'play' && game.lanes.now > game.lanes.live[0].t - 0.4)); ok('音符真的畫在畫面上', await go(([f]) => { const l = game.lanes.live[0]; return new Function('a', `return (${f})(a)`)([l.n.lane, l.t]) > 200; }, [seen.toString()]));
    ok('四軌鍵點得到完美', ...await three('tap', want, async n => { await at(n.t, 4); await p.keyboard.press(keys[n.lane]); })); ok('方向鍵滑得到完美', ...await three('swipe', want, async n => { await at(n.t, 4); await p.keyboard.press(KEY[n.dir]); }));
    let h; for (let k = 0; k < 3; k++) { h = await go(want, 'hold'); await at(h.t, 4); await p.keyboard.down(keys[h.lane]); if (await go(i => game.lanes.live[i].got > 0, h.i)) break; await p.keyboard.up(keys[h.lane]); } // 慢的機器按下去會晚到，換下一條再試
    // 彎完到結束最短只有 74 毫秒，慢的機器看到時已經收尾了，所以完美收尾也算
    const last = h.path[h.path.length - 1], mid = Math.min(h.t + 0.6, h.path[0].t - 0.08); await nap(60); ok('長帶從頭畫到遠處', (await go(seen, [h.lane, mid])) > 200); await until(e => game.lanes.now > e - 0.05, last.t + 0.2); ok('按著長帶會跟著轉彎', await go(([i, k]) => { const l = game.lanes.live[i]; return l.k === k && (l.grip || l.tail === 2); }, [h.i, h.path.length])); await at(h.end, 4); await p.keyboard.up(keys[h.lane]); ok('長帶收尾算完美', await go(i => game.lanes.live[i].tail === 2, h.i));
    const w = await go(want, 'swipe'); await at(w.t, 4); await p.keyboard.press(Object.entries(KEY).find(([d]) => d !== w.dir)[1]); ok('按錯方向不算中', await go(i => game.lanes.live[i].got === 0, w.i));
    const sp = await go(want, 'swipe'); await at(sp.t, 4); await p.keyboard.press('Space'); ok('空白鍵打得中任何方向的滑', await go(i => game.lanes.live[i].got > 0, sp.i));
    await until(t => game.lanes.now > t, sp.t + 4); await p.keyboard.press('Escape'); ok('一直漏也不會被趕出去', await go(() => game.lanes.miss > 3 && game.lanes.screen === 'pause')); await L('resume'); ok('暫停接得回來', await until(() => game.lanes.screen === 'play' && game.lanes.now > game.lanes.stopAt)); ok('箭頭鍵盤沒有丟出錯誤', !errs.length, errs[0] ?? ''); await c.close();
  }
  if (run('swipe')) { // ── 箭頭玩法：手指 ──
    const { c, p, errs, go, nap, until, L, enter, at, three } = await page(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), cdp = await c.newCDPSession(p), touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] }), V = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] }, X = l => go(l => game.lanes.view.laneX(l), l);
    await enter(); await L('mode:arrow'); await L('level:0'); await L('song:plane'); await L('go'); ok('說明只提示一下，不擋著開打', await until(() => document.querySelector('.lnhint')) && await until(() => game.lanes.now > 1.6 && !document.querySelector('.lnhint')));
    ok('手指點得到完美', ...await three('tap', want, async n => { const x = await X(n.lane); await at(n.t, 5); await touch('touchStart', x, 700); await touch('touchEnd'); }));
    ok('手指滑得到完美', ...await three('swipe', want, async s => { const y = await X(s.lane), [dx, dy] = V[s.dir]; await at(s.t, 25); await touch('touchStart', y, 700); await touch('touchMove', y + dx * 14, 700 + dy * 14); await touch('touchMove', y + dx * 34, 700 + dy * 34); await touch('touchEnd'); }));
    ok('手指輕輕甩一下也算完美', ...await three('swipe', want, async s => { const y = await X(s.lane), [dx, dy] = V[s.dir]; await at(s.t, 20); await touch('touchStart', y, 700); for (const k of [6, 11, 16]) await touch('touchMove', y + dx * k, 700 + dy * k); await touch('touchEnd'); }));
    let round = null, slow = []; for (let k = 0; k < 8 && round === null; k++) { // 起手、每個彎、放手都準時的那一條才算
      const h = await go(want, 'hold'), xs = [await X(h.lane)]; for (const q of h.path) xs.push(await X(q.lane)); let worst = 0; await go(() => { hand.length = late = 0; }); const mark = async t => { worst = Math.max(worst, Math.abs(await go(t => hand.at(-1) - t, t))); };
      await at(h.t, 5); await touch('touchStart', xs[0], 700); await mark(h.t); for (const [k, q] of h.path.entries()) { await at(q.t, 5); await touch('touchMove', xs[k + 1], 700); await mark(q.t); } await at(h.end, 5); const z = await go(() => game.lanes.now + (performance.now() - game.lanes.perf) / 1000); await touch('touchEnd'); worst = Math.max(worst, Math.abs(z - h.end));
      const lag = await go(() => Math.round(late)), hit = await go(([i, k]) => game.lanes.live[i].k === k && game.lanes.live[i].tail === 2, [h.i, h.path.length]); slow.push(Math.round(worst * 1000) + (hit ? '' : `✗ 晚送到 ${lag}`)); round = hit || (worst < 0.05 && lag < 100 ? false : null); } ok('手指跟著長帶轉彎到底', round === true, `最多差 ${slow.join(' ')} ms`); const m = await go(() => game.lanes.miss);
    const h2 = await go(want, 'hold'); await at(h2.t, 5); await touch('touchStart', await X(h2.lane), 700); await until(t => game.lanes.now > t, h2.path[0].t + 0.3); await touch('touchEnd'); ok('手指沒跟過去，那個彎算漏', (await go(() => game.lanes.miss)) > m && await go(i => game.lanes.live[i].k > 0, h2.i)); ok('箭頭觸控沒有丟出錯誤', !errs.length, errs[0] ?? ''); await c.close();
  }
  if (run('mouse')) { // ── 箭頭玩法：滑鼠。按下當格就亮、滑到一半就判定，都不等放開 ──
    const { c, p, errs, go, until, L, enter, at, three } = await page(b, { viewport: { width: 1000, height: 700 } }), V = { L: [-1, 0], R: [1, 0], U: [0, -1], D: [0, 1] }, X = l => go(l => game.lanes.view.laneX(l), l); await enter(); await L('mode:arrow'); await L('level:1'); await L('song:plane'); await L('go'); await until(() => game.lanes.now > 0);
    await p.mouse.move(await X(1), 560); await go(() => { window.lit = null; addEventListener('pointerdown', () => { window.lit = game.lanes.glow[1]; }, { once: true }); }); await p.mouse.down(); ok('按下當下落點就亮，不等下一格', await go(() => lit === 1)); await p.mouse.up();
    ok('滑鼠按下就判定，還沒放開就算完美', ...await three('tap', want, async n => { await p.mouse.up(); await p.mouse.move(await X(n.lane), 560); await at(n.t, 4); await p.mouse.down(); if (!await go(() => game.lanes.held.some(h => h.size))) throw Error('滑鼠沒按住'); })); await p.mouse.up();
    ok('滑鼠滑到一半就判定，還沒放開就算完美', ...await three('swipe', want, async s => { const x = await X(s.lane), [dx, dy] = V[s.dir]; await p.mouse.up(); await p.mouse.move(x, 560); await at(s.t, 20); await p.mouse.down(); await p.mouse.move(x + dx * 12, 560 + dy * 12); await p.mouse.move(x + dx * 30, 560 + dy * 30); if (await go(() => game.lanes.fingers.size) !== 1) throw Error('滑鼠已經放開'); })); await p.mouse.up();
    ok('滑鼠沒有丟出錯誤', !errs.length, errs[0] ?? ''); await c.close();
  }
  if (run('mute')) { // ── 聽音樂校正：固定晚 80 毫秒點，量出來就該是 80 左右 ──
    const { c, go, until, L, enter } = await page(b, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, locale: 'en-US' }); await enter(); await L('setup'); await L('tap'); await until(() => game.lanes.screen === 'tap' && game.sound.place().lead > 1);
    await go(() => { game.data.settings.lanes.judge = 120; });
    await go(() => new Promise(r => { let last = -1; const T = 15 / 100 * 4, f = () => { if (game.lanes.screen !== 'tap') return r(); const x = game.sound.place().lead * 15 / 100 - 0.08, k = Math.floor(x / T); if (k > last && x > 0) { if (last >= 0) document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', key: 'd', bubbles: true })); last = k; } setTimeout(f, 2); }; setTimeout(f, 200); }));
    const lag = await go(() => game.data.settings.lanes.lag); ok('聽音樂校正量得準', Math.abs(lag - 80) <= 25, `${lag} ms`); ok('聽音樂校正後，之前的判定偏移歸零，不會算兩次', await go(() => game.data.settings.lanes.judge === 0)); await c.close();
  }
  if (run('mute')) { // ── 音訊起不來：照時鐘跑 ──
    const { c, p, errs, go, nap, until, L, enter, at } = await page(b, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }, () => { window.AudioContext = window.webkitAudioContext = class { constructor() { throw new Error('no audio'); } }; });
    await enter(); await L('go'); ok('沒有音訊也會動', await until(() => !game.sound.ctx && game.lanes.screen === 'play' && game.lanes.now > game.lanes.live[0].t));
    const m = await go(() => { const L = game.lanes, l = L.live.find(l => l.t > L.now + 0.4 && l.n.end === undefined); return { i: L.live.indexOf(l), t: l.t, lane: l.n.lane }; }); await at(m.t, 5); await p.touchscreen.tap(390 * (m.lane + 0.5) / 4, 740); ok('沒有音訊也打得到', await go(i => game.lanes.live[i].got > 0, m.i)); ok('沒有音訊時沒有丟出錯誤', !errs.length, errs[0] ?? ''); await c.close();
  }
  await b.close(); console.log(bad ? `${bad} 項失敗` : '全部通過'); process.exit(bad ? 1 : 0);
})();
