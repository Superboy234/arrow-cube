// 逐主題截圖並量測文字區對比：node tools/backdrop.cjs [輸出目錄] [主題,主題] [狀態,狀態]；需先開 vite（URL 可覆寫）。
const { chromium } = require('playwright'); const out = process.argv[2] || '/tmp', U = process.env.URL || 'http://127.0.0.1:5322/';
const ids = (process.argv[3] || 'harbor,morning,persimmon,ink,market').split(','), states = (process.argv[4] || 'p0,p1,launch').split(','), sizes = { m: [390, 844], d: [1440, 900] }, only = process.env.SIZE;
(async () => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [k, [width, height]] of Object.entries(sizes)) { if (only && only !== k) continue; const p = await b.newPage({ viewport: { width, height } }); p.on('console', m => m.type() !== 'debug' && !/vite|GPU stall/.test(m.text()) && console.log(m.text())); p.on('pageerror', e => console.log('PE', e.message));
  await p.route(U + '__bd', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><style>*{margin:0}canvas{position:fixed;inset:0;width:100%;height:100%}</style><canvas id=v></canvas>' })); await p.goto(U + '__bd');
  await p.evaluate(async () => { const [{ Backdrop }, { THEMES }] = await Promise.all([import('/src/render/backdrop.ts'), import('/src/themes.ts')]); const b = window.b = new Backdrop(document.querySelector('#v')); b.measure = () => {}; window.T = THEMES; b.tick = () => {}; });
  for (const id of ids) for (const st of states) { // 手動推進時間，截圖才可重現
    const r = await p.evaluate(async ([id, st, cube]) => { const t = T.find(x => x.id === id), gl = b.gl; b.setTheme(id, t); let q; while (!(q = b.ready(id))) await new Promise(r => setTimeout(r, 20));
      b.time = 40; b.setProgress(st === 'p0' ? 0 : st === 'p1' || st === 'win' ? 1 : .5); b.prog = b.goal; b.rings = []; b.hit = 0; b.face = 1; b.winT = 9; b.fade = 1; b.old = null;
      if (st === 'launch') { b.pulse('launch', 1, innerWidth * .3, innerHeight * .74); b.step(.4); } if (st === 'hit') b.pulse('hit', 1); if (st === 'face') { b.pulse('face', 1); b.step(.45); } if (st === 'win') { b.pulse('win', 1); b.step(1); }
      b.draw(q); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const f = v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4, L = (r, g, b) => .2126 * f(r) + .7152 * f(g) + .0722 * f(b), hx = s => L(...[1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)));
      const S = hx(t.soft), I = hx(t.ink), C = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05); let cs = 99, ci = 99; const tp = Math.ceil(80 / innerHeight * h), bt = Math.ceil(110 / innerHeight * h);
      for (let y = 0; y < h; y++) if (y < bt || y >= h - tp) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, l = L(px[i], px[i + 1], px[i + 2]); cs = Math.min(cs, C(S, l)); ci = Math.min(ci, C(I, l)); }
      b.draw(q); return `${id} ${st} soft ${cs.toFixed(2)} ink ${ci.toFixed(2)}`; }, [id, st]);
    await p.screenshot({ path: `${out}/${id}-${k}-${st}.png` }); console.log(k, r); }
  await p.close(); } await b.close(); })();
