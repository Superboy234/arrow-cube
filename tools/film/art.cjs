// 主視覺、社群分享圖、影片封面。方塊與箭由 hero.py 光線追蹤；沒裝 bpy 時沿用上次算好的圖層（docs/art/）。
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { spawn } = require('node:child_process'), { model } = require('./model.cjs'), { open } = require('./shoot.cjs');
const ROOT = path.join(__dirname, '../..'), ART = path.join(ROOT, 'docs/art');
// [飛行方向, 飛了幾格]
const FLY = [['0,1,0', 4.5], ['0,0,1', 8.5], ['-1,0,0', 5.4], ['1,0,0', 17], ['0,-1,0', 4.2], ['0,1,0', 1.6], ['0,0,1', 2.2], ['1,0,0', 4.5], ['-1,0,0', 2.6]];
const PY = process.env.HERO_PYTHON || 'python3', SPP = process.env.SPP || '160';
const JOBS = [{ name: 'banner', w: 2400, h: 1004, out: 'docs/banner.jpg' }, { name: 'og', w: 1200, h: 630, out: 'public/og.png' }];
const run = (cmd, a) => new Promise(ok => { const c = spawn(cmd, a, { stdio: ['ignore', 'ignore', 'pipe'] }); let e = ''; c.stderr.on('data', d => (e += d)); c.on('error', () => ok('沒有 ' + cmd)); c.on('close', k => ok(k ? e.slice(-400) || String(k) : '')); });
/** 疊上光暈、暗角與片名 */
async function compose(b, url, j, layer, file) {
  const c = await b.newContext({ viewport: { width: j.w, height: j.h } }), p = await c.newPage(), og = j.name === 'og', u = j.h / 1000, big = (og ? 150 : 168) * u;
  await p.goto(url + 'tools/film/blank.html');
  await p.setContent(`<link rel="stylesheet" href="${url}node_modules/@fontsource/huninn/index.css"><style>
    *{margin:0}body{width:${j.w}px;height:${j.h}px;overflow:hidden;position:relative;background:#0a0406}body>*{position:absolute;inset:0}
    .im,.bl{background:url(${layer}) center/100% 100%}.bl{filter:brightness(.72) contrast(1.9) blur(${34 * u}px);mix-blend-mode:screen;opacity:.34}
    .vig{background:radial-gradient(ellipse 80% 95% at 64% 48%,transparent 45%,rgba(4,1,2,.72)),linear-gradient(90deg,rgba(8,2,3,.5),transparent 48%)}
    h1{inset:auto;left:${og ? 6 : 5.6}%;top:50%;transform:translateY(-50%);font:400 ${big}px/1.42 Huninn;letter-spacing:.2em;color:#fff4ea;white-space:nowrap;text-shadow:0 0 ${70 * u}px rgba(255,120,50,.45)}
  </style><div class="im"></div><div class="bl"></div><div class="vig"></div><h1>${og ? '箭頭<br>方塊' : '箭頭方塊'}</h1>`);
  await p.evaluate(async () => { await document.fonts.load('40px Huninn', '箭頭方塊'); await document.fonts.ready; }); await p.waitForTimeout(500);
  if (file.endsWith('.png')) { // 分享圖：降到 256 色加抖色，檔案才小
    const raw = file + '.full.png'; await p.screenshot({ path: raw }); const e = await run(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', '-i', raw, '-vf', 'split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4', '-compression_level', '9', file]); fs.unlinkSync(raw); if (e) throw new Error(e);
  } else await p.screenshot({ path: file, type: 'jpeg', quality: 88 });
  await c.close();
}
async function art(b, url, { on, out, say }) {
  if (on('art')) {
    fs.mkdirSync(ART, { recursive: true }); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hero-')), only = process.env.ART;
    for (const j of JOBS) {
      if (only && !only.split(',').includes(j.name)) continue;
      const json = path.join(tmp, j.name + '.json'), png = path.join(tmp, j.name + '.png'), keep = path.join(ART, j.name + '.webp'), k = +(process.env.SCALE || 1);
      await model(b, url, { ref: 'free-cube-2-q7-0', theme: 'harbor', fly: FLY }, json);
      const err = await run(PY, [path.join(__dirname, 'hero.py'), json, png, String(Math.round(j.w * k)), String(Math.round(j.h * k)), SPP]);
      if (err && !fs.existsSync(png)) say(`${j.name} 沒重算光線追蹤（${err.trim().split('\n').pop()}），沿用上次的圖層`);
      else await run(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', '-i', png, '-c:v', 'libwebp', '-quality', '90', keep]);
      const file = out ? path.join(out, path.basename(j.out)) : path.join(ROOT, j.out);
      await compose(b, url, j, 'data:image/webp;base64,' + fs.readFileSync(keep).toString('base64'), file); say(`${j.out}　${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
    }
  }
}
/** 影片封面：從剛拍好的影片裡挑核心現身那一格，播放鍵疊在核心上 */
async function poster(b, url, clip, sec, file) {
  const raw = file + '.full.png'; const e = await run(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', '-ss', String(sec), '-i', clip, '-frames:v', '1', raw]); if (e) throw new Error(e);
  const c = await b.newContext({ viewport: { width: 1600, height: 670 } }), p = await c.newPage(); /* 裁掉上下黑邊 */ await p.goto(url + 'tools/film/blank.html');
  await p.setContent(`<style>*{margin:0}body{width:1600px;height:670px;overflow:hidden;background:url(data:image/png;base64,${fs.readFileSync(raw).toString('base64')}) center/cover}svg{position:absolute;left:49.1%;top:57.2%;width:190px;transform:translate(-50%,-50%);filter:drop-shadow(0 6px 22px rgba(30,4,2,.45))}</style><svg viewBox="0 0 100 100"><path d="M33 22.5v55a5 5 0 0 0 7.6 4.3l45-27.5a5 5 0 0 0 0-8.6l-45-27.5a5 5 0 0 0-7.6 4.3z" fill="#fff"/></svg>`);
  await p.waitForTimeout(200); await p.screenshot({ path: file, type: 'jpeg', quality: 84 }); fs.unlinkSync(raw); await c.close();
}
module.exports = { art, poster };
