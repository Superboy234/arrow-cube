// 主視覺、社群分享圖、影片封面。方塊與箭由 hero.py 光線追蹤；沒裝 bpy 時沿用上次算好的圖層（docs/art/）。
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { spawn } = require('node:child_process'), { model } = require('./model.cjs'), { open } = require('./shoot.cjs');
const ROOT = path.join(__dirname, '../..'), ART = path.join(ROOT, 'docs/art');
// [飛行方向, 飛了幾格]
const FLY = [['0,1,0', 4.5], ['0,0,1', 8.5], ['-1,0,0', 5.4], ['1,0,0', 17], ['0,-1,0', 4.2], ['0,1,0', 1.6], ['0,0,1', 2.2], ['1,0,0', 4.5], ['-1,0,0', 2.6]];
const PY = process.env.HERO_PYTHON || 'python3', SPP = process.env.SPP || '160';
const LOGO = require('./logo.cjs');
// base：底圖，已經定案，平常不重算（BASE=1 才重算）；lang、rows：片名用哪個語言、哪種排法；x、y、width 是片名左緣、中心高度、寬度，佔畫面的比例
const JOBS = [
  { name: 'banner', base: 'banner', lang: 'zh', rows: 'one', x: 0.052, y: 0.44, width: 0.365, w: 2400, h: 1004, out: 'docs/banner.jpg' },
  { name: 'banner-en', base: 'banner', lang: 'en', rows: 'one', x: 0.075, y: 0.47, width: 0.32, w: 2400, h: 1004, out: 'docs/banner-en.jpg' },
  { name: 'og', base: 'og', lang: 'zh', rows: 'two', x: 0.07, y: 0.47, width: 0.27, w: 1200, h: 630, out: 'public/og.png' },
];
const run = (cmd, a) => new Promise(ok => { const c = spawn(cmd, a, { stdio: ['ignore', 'ignore', 'pipe'] }); let e = ''; c.stderr.on('data', d => (e += d)); c.on('error', () => ok('沒有 ' + cmd)); c.on('close', k => ok(k ? e.slice(-400) || String(k) : '')); });
/** 底圖疊上光暈、暗角與立體片名 */
async function compose(b, url, j, layer, title, file) {
  const c = await b.newContext({ viewport: { width: j.w, height: j.h } }), p = await c.newPage(), u = j.h / 1000;
  await p.goto(url + 'tools/film/blank.html');
  await p.setContent(`<style>*{margin:0}body{width:${j.w}px;height:${j.h}px;overflow:hidden;position:relative;background:#0a0406}body>*{position:absolute;inset:0}
    .im,.bl{background:url(${layer}) center/100% 100%}.bl{filter:brightness(.72) contrast(1.9) blur(${34 * u}px);mix-blend-mode:screen;opacity:.34}
    .vig{background:radial-gradient(ellipse 80% 95% at 64% 48%,transparent 45%,rgba(4,1,2,.72)),linear-gradient(90deg,rgba(8,2,3,.5),transparent 48%)}
    .t,.tb{background:url(${title}) center/100% 100%}.t{filter:drop-shadow(0 ${8 * u}px ${14 * u}px rgba(0,0,0,.6))}.tb{filter:blur(${22 * u}px);mix-blend-mode:screen;opacity:.24}
  </style><div class="im"></div><div class="bl"></div><div class="vig"></div><div class="tb"></div><div class="t"></div>`);
  await p.waitForTimeout(900);
  if (file.endsWith('.png')) { // 分享圖：降到 256 色加抖色，檔案才小
    const raw = file + '.full.png'; await p.screenshot({ path: raw }); const e = await run(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', '-i', raw, '-vf', 'split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4', '-compression_level', '9', file]); fs.unlinkSync(raw); if (e) throw new Error(e);
  } else await p.screenshot({ path: file, type: 'jpeg', quality: 88 });
  await c.close();
}
async function art(b, url, { on, out, say }) {
  if (on('art')) {
    fs.mkdirSync(ART, { recursive: true }); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hero-')), only = process.env.ART;
    const cast = async (json, png, w, h, keep, what) => { // 算圖並轉成 WebP 留底；沒有 bpy 就沿用上次的
      const k = +(process.env.SCALE || 1), err = await run(PY, [path.join(__dirname, 'hero.py'), json, png, String(Math.round(w * k)), String(Math.round(h * k)), SPP]);
      if (fs.existsSync(png)) await run(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', '-i', png, '-c:v', 'libwebp', '-quality', '92', keep]); else say(`${what} 沒重算（${err.trim().split('\n').pop()}），沿用上次的`);
    }, data = f => 'data:image/webp;base64,' + fs.readFileSync(f).toString('base64');
    for (const j of JOBS) {
      if (only && !only.split(',').includes(j.name)) continue;
      const base = path.join(ART, j.base + '.webp'), title = path.join(ART, j.name + '-title.webp'), n = LOGO.NAMES[j.lang], r = LOGO.strokes(n[j.rows]);
      if (process.env.BASE || !fs.existsSync(base)) { const json = path.join(tmp, j.base + '.json'); await model(b, url, { ref: 'free-cube-2-q7-0', theme: 'harbor', fly: FLY }, json); await cast(json, path.join(tmp, j.base + '.png'), j.w, j.h, base, j.base); }
      const json = path.join(tmp, j.name + '-t.json'); fs.writeFileSync(json, JSON.stringify({ pos: [], col: [], idx: [], size: [6], only: 1, title: { ...r, x: j.x, y: j.y, width: j.width, colors: LOGO.HARBOR, size: LOGO.size(n.fat) } }));
      await cast(json, path.join(tmp, j.name + '-t.png'), j.w, j.h, title, j.name + ' 的片名');
      const file = out ? path.join(out, path.basename(j.out)) : path.join(ROOT, j.out); await compose(b, url, j, data(base), data(title), file); say(`${j.out}　${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
    }
  }
}
/** 影片封面：從剛拍好的影片裡挑核心戰打得正密的一格，播放鍵放正中央 */
async function poster(b, url, clip, sec, file) {
  const raw = file + '.full.png'; const e = await run(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', '-ss', String(sec), '-i', clip, '-frames:v', '1', raw]); if (e) throw new Error(e);
  const c = await b.newContext({ viewport: { width: 1600, height: 900 } }), p = await c.newPage(); await p.goto(url + 'tools/film/blank.html');
  await p.setContent(`<style>*{margin:0}body{width:1600px;height:900px;overflow:hidden;background:url(data:image/png;base64,${fs.readFileSync(raw).toString('base64')}) center/cover}svg{position:absolute;left:49.2%;top:52%;width:210px;transform:translate(-50%,-50%);filter:drop-shadow(0 6px 22px rgba(30,4,2,.45))}</style><svg viewBox="0 0 100 100"><path d="M33 22.5v55a5 5 0 0 0 7.6 4.3l45-27.5a5 5 0 0 0 0-8.6l-45-27.5a5 5 0 0 0-7.6 4.3z" fill="#fff"/></svg>`);
  await p.waitForTimeout(200); await p.screenshot({ path: file, type: 'jpeg', quality: 84 }); fs.unlinkSync(raw); await c.close();
}
module.exports = { art, poster };
