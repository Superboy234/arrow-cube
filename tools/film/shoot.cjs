// 錄影：開一個頁面演一個鏡頭，一格一格截圖，直接送進 ffmpeg。
const { spawn } = require('node:child_process'), path = require('node:path');
const FMT = { wide: { w: 1280, h: 720, s: 1.5 }, tall: { w: 432, h: 768, s: 2.5 }, loop: { w: 480, h: 480, s: 1.25 } };
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars'];
const save = (theme, more = {}) => JSON.stringify({ v: 1, ver: 'x', next: 24, total: 412, medals: {}, seen: Object.fromEntries(['tap', 'hold', 'spin', 'block', 'cube', 'fold', 'zoom', 'energy', 'hintStar', 'mlock', 'mpair', 'mturn', 'mvolley', 'mreverse', 'mboss'].map(k => [k, 1])), settings: { theme, songs: ['skyline'], tune: 'keep', autoTurn: false, faceText: true, lang: 'zh', calm: false, quality: 'auto', ...more } });
async function open(b, url, theme, fmt, lang = 'zh') {
  const f = typeof fmt === 'string' ? FMT[fmt] : fmt, c = await b.newContext({ viewport: { width: f.w, height: f.h }, deviceScaleFactor: f.s, locale: 'zh-TW', reducedMotion: 'no-preference' });
  const p = await c.newPage(); p.on('pageerror', e => { if (!/vite|WebSocket/i.test(e.message)) console.error('頁面錯誤', e.message); });
  await p.addInitScript(s => localStorage.setItem('arrow-cube', s), save(theme, { lang })); await p.addInitScript({ path: path.join(__dirname, 'clock.cjs') });
  await p.goto(url); await p.waitForFunction(() => window.game, null, { polling: 100 });
  await p.addScriptTag({ path: path.join(__dirname, 'shots.cjs') }); await p.addScriptTag({ path: path.join(__dirname, 'loops.cjs') }); await p.addScriptTag({ path: path.join(__dirname, 'logo.cjs') }); await p.addScriptTag({ path: path.join(__dirname, 'page.cjs') });
  p.cdp = await c.newCDPSession(p); p.clip = { x: 0, y: 0, width: f.w, height: f.h, scale: f.s }; return p; // 不給 scale 的話，截出來會是縮小版
}
const snap = async (p, q = 95) => Buffer.from((await p.cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: q, optimizeForSpeed: true, clip: p.clip })).data, 'base64');
/** 接收 JPEG、輸出影片的 ffmpeg */
function pipe(args) {
  const f = spawn(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((ok, no) => f.on('close', k => (k ? no(new Error('ffmpeg ' + k)) : ok())));
  return { put: b => new Promise(r => (f.stdin.write(b) ? r() : f.stdin.once('drain', r))), end: () => (f.stdin.end(), done) };
}
/** 錄一個鏡頭；only 給格號陣列就只截那幾格（預覽用） */
async function shoot(b, url, shot, fmt, out, { only, every = 1 } = {}) {
  const f = FMT[fmt], z = fmt === 'wide' ? shot.lens ?? 1 : 1, /* 直式本來就窄，特寫不必再縮視窗 */ p = await open(b, url, shot.theme, shot.size ? { w: shot.size, h: shot.size, s: f.w * f.s / shot.size } : { w: Math.round(f.w / z / 2) * 2, h: Math.round(f.h / z / 2) * 2, s: f.s * z }, shot.lang), { n } = await p.evaluate(id => film.open(id), shot.id);
  const enc = only ? null : pipe(['-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(60 / every), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p', out]), stills = [];
  for (let i = 0; i < n; i++) {
    await p.evaluate(([k, b]) => { __film.blind = b; return film.step(k); }, [i, only ? !only.some(o => o >= i && o - i < 3) : i % every !== 0]);
    if (only) { if (only.includes(i)) stills.push(await snap(p, 88)); if (i >= Math.max(...only)) break; } else if (i % every === 0) await enc.put(await snap(p));
  }
  const log = await p.evaluate(() => film.log); if (enc) await enc.end(); await p.context().close(); return { log, stills, n };
}
module.exports = { FMT, ARGS, open, snap, pipe, shoot };
