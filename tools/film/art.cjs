// 主視覺、社群分享圖、影片封面。方塊與箭由 hero.py 光線追蹤；沒裝 bpy 時沿用上次算好的圖層（docs/art/）。
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { spawn } = require('node:child_process'), { model } = require('./model.cjs'), { open } = require('./shoot.cjs');
const ROOT = path.join(__dirname, '../..'), ART = path.join(ROOT, 'docs/art');
const FLY = [['0,1,0', 3.4], ['0,0,1', 4.8], ['-1,0,0', 5.2], ['1,0,0', 5], ['0,-1,0', 3.2], ['0,1,0', 1.6], ['0,0,1', 1.4]]; // [方向, 飛了幾格]
const PY = process.env.HERO_PYTHON || 'python3', SPP = process.env.SPP || '160';
const JOBS = [
  { name: 'banner-dark', style: 'harbor', w: 2400, h: 1000, out: 'docs/banner-dark.jpg', q: 86 },
  { name: 'banner-light', style: 'morning', w: 2400, h: 1000, out: 'docs/banner-light.jpg', q: 86 },
  { name: 'og', style: 'harbor', w: 1200, h: 630, out: 'public/og.png' },
];
const run = (cmd, a) => new Promise(ok => { const c = spawn(cmd, a, { stdio: ['ignore', 'ignore', 'pipe'] }); let e = ''; c.stderr.on('data', d => (e += d)); c.on('error', () => ok('沒有 ' + cmd)); c.on('close', k => ok(k ? e.slice(-400) || String(k) : '')); });
/** 遊戲裡的場景，不含方塊與介面 */
async function plate(b, url, theme, w, h) {
  const s = w > 1500 ? 2 : 1, p = await open(b, url, theme, { w: w / s, h: h / s, s });
  await p.evaluate(async () => { const g = document.createElement('style'); g.textContent = 'body>*:not(#b):not(#bg){visibility:hidden!important}#b{visibility:visible!important}'; document.head.append(g); film.crisp(2); await film.warm(1.2); await __film.step(40); await __film.step(40); });
  const d = await p.screenshot({ type: 'png' }); await p.context().close(); return d.toString('base64');
}
async function compose(b, url, j, layer, bg, file) {
  const c = await b.newContext({ viewport: { width: j.w, height: j.h } }), p = await c.newPage(), u = j.h / 1000, og = j.name === 'og', dark = j.style === 'harbor', k = og ? 1.5 : 1;
  await p.goto(url + 'tools/film/blank.html');
  await p.setContent(`<link rel="stylesheet" href="${url}node_modules/@fontsource/huninn/index.css"><style>
    *{margin:0;box-sizing:border-box}body{width:${j.w}px;height:${j.h}px;overflow:hidden;position:relative;background:${dark ? '#0b252e' : '#e6f1f2'};font-family:Huninn}
    body>*{position:absolute;inset:0}.bg{background:url(data:image/png;base64,${bg}) center/cover;filter:${dark ? 'brightness(1.12) saturate(1.1)' : 'saturate(1.1)'} blur(${2 * u}px);transform:scale(1.02)}
    .glow{background:radial-gradient(${900 * u}px ${640 * u}px at 72% 46%,${dark ? 'rgba(120,225,235,.42),rgba(60,160,175,.14) 45%' : 'rgba(255,255,255,.95),rgba(255,255,255,.4) 45%'},transparent 72%)}
    .sh{background:radial-gradient(${520 * u}px ${70 * u}px at 72% 97%,${dark ? 'rgba(2,14,19,.6)' : 'rgba(60,95,105,.34)'},transparent 70%)}
    .cube{background:url(${layer}) center/100% 100%;filter:drop-shadow(0 ${26 * u}px ${44 * u}px ${dark ? 'rgba(2,16,22,.45)' : 'rgba(70,110,120,.22)'})}
    .vig{background:${dark ? 'linear-gradient(90deg,rgba(5,24,31,.55),transparent 52%),radial-gradient(120% 130% at 60% 45%,transparent 55%,rgba(3,16,21,.6))' : 'linear-gradient(90deg,rgba(255,255,255,.35),transparent 45%)'}}
    .t{color:${dark ? '#f4fbf9' : '#17313f'};left:${og ? 6.4 : 6.2}%;top:0;display:flex;flex-direction:column;justify-content:center;padding-bottom:${20 * u}px}
    h1{font-weight:400;font-size:${(og ? 172 : 214) * u}px;line-height:1.08;letter-spacing:.015em;white-space:nowrap;${dark ? `text-shadow:0 ${6 * u}px ${40 * u}px rgba(2,20,27,.55)` : ''}}
    p{font-size:${(og ? 50 : 50) * u}px;margin-top:${34 * u}px;letter-spacing:.04em;color:${dark ? '#bfe0e3' : '#4c6a74'}}
  </style><div class="bg"></div><div class="glow"></div><div class="sh"></div><div class="cube"></div><div class="vig"></div><div class="t" style="right:auto"><h1>${og ? '箭頭<br>方塊' : '箭頭方塊'}</h1><p>把六個面上的箭，全部放走。</p></div>`);
  await p.evaluate(async () => { await document.fonts.load('40px Huninn', '箭頭方塊把六個面上的，全部放走。'); await document.fonts.ready; }); await p.waitForTimeout(300);
  if (file.endsWith('.png')) { // 分享圖：降到 256 色加抖色，檔案才小
    const raw = file + '.full.png'; await p.screenshot({ path: raw }); const e = await run(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', '-i', raw, '-vf', 'split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4', '-compression_level', '9', file]); fs.unlinkSync(raw); if (e) throw new Error(e);
  } else await p.screenshot({ path: file, type: 'jpeg', quality: j.q });
  await c.close();
}
async function art(b, url, { on, out, say }) {
  if (on('art')) {
    fs.mkdirSync(ART, { recursive: true }); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hero-')), only = process.env.ART;
    for (const j of JOBS) {
      if (only && !only.split(',').includes(j.name)) continue;
      const json = path.join(tmp, j.name + '.json'), png = path.join(tmp, j.name + '.png'), keep = path.join(ART, j.name + '.webp'), k = +(process.env.SCALE || 1);
      await model(b, url, { ref: 'free-cube-2-q7-0', theme: j.style, fly: FLY }, json);
      const err = await run(PY, [path.join(__dirname, 'hero.py'), json, j.style, png, String(j.w * k), String(j.h * k), SPP]);
      if (err && !fs.existsSync(png)) say(`${j.name} 沒重算光線追蹤（${err.trim().split('\n').pop()}），沿用上次的圖層`);
      else await run(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', '-i', png, '-c:v', 'libwebp', '-quality', '90', '-pix_fmt', 'yuva420p', keep]);
      const file = out ? path.join(out, path.basename(j.out)) : path.join(ROOT, j.out);
      await compose(b, url, j, 'data:image/webp;base64,' + fs.readFileSync(keep).toString('base64'), await plate(b, url, j.style, j.w, j.h), file); say(`${j.out}　${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
    }
  }
}
/** 影片封面：從剛拍好的影片裡挑核心現身那一格，播放鍵疊在核心上 */
async function poster(b, url, clip, sec, file) {
  const raw = file + '.full.png'; const e = await run(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', '-ss', String(sec), '-i', clip, '-frames:v', '1', raw]); if (e) throw new Error(e);
  const c = await b.newContext({ viewport: { width: 1600, height: 900 } }), p = await c.newPage(); await p.goto(url + 'tools/film/blank.html');
  await p.setContent(`<style>*{margin:0}body{width:1600px;height:900px;background:url(data:image/png;base64,${fs.readFileSync(raw).toString('base64')}) center/cover}svg{position:absolute;left:50%;top:50%;width:190px;transform:translate(-50%,-50%);filter:drop-shadow(0 6px 22px rgba(30,4,2,.45))}</style><svg viewBox="0 0 100 100"><path d="M33 22.5v55a5 5 0 0 0 7.6 4.3l45-27.5a5 5 0 0 0 0-8.6l-45-27.5a5 5 0 0 0-7.6 4.3z" fill="#fff"/></svg>`);
  await p.waitForTimeout(200); await p.screenshot({ path: file, type: 'jpeg', quality: 84 }); fs.unlinkSync(raw); await c.close();
}
module.exports = { art, poster };
