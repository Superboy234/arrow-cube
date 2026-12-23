// 一鍵重拍 README 的影片、動圖與主視覺。用法見 tools/film/README.md。
//   node tools/film.cjs                 全部重拍
//   node tools/film.cjs wide tall       只拍橫式與直式影片（loops 動圖、art 主視覺與分享圖、poster 影片封面）
//   SHOTS=combo,title node tools/film.cjs wide  只補拍這幾個鏡頭，其他用上次的
//   OUT=資料夾 node tools/film.cjs wide         成品放到別的地方，不動 docs/
//   DRAFT=1 node tools/film.cjs wide    低格率試片，存在暫存資料夾，不動 docs/
const { chromium } = require('playwright'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), { spawnSync } = require('node:child_process');
const FILM = require('./film/loops.cjs'), { ARGS, FMT, shoot } = require('./film/shoot.cjs'), { render } = require('./film/music.cjs');
const ROOT = path.join(__dirname, '..'), DOCS = path.join(ROOT, 'docs'), TMP = process.env.TMP_DIR || path.join(ROOT, 'node_modules/.cache/film'), DRAFT = !!process.env.DRAFT, FF = process.env.FFMPEG || 'ffmpeg';
const want = process.argv.slice(2), on = k => !want.length || want.includes(k), JOBS = +(process.env.JOBS || Math.max(1, Math.min(6, os.cpus().length)));
const OUT = process.env.OUT || (DRAFT ? TMP : DOCS), T0 = Date.now(), say = s => console.log(`[${((Date.now() - T0) / 1000).toFixed(0).padStart(4)}s] ${s}`);
const ff = (...a) => { const r = spawnSync(FF, ['-v', 'error', '-y', ...a], { encoding: 'utf8', maxBuffer: 1e8 }); if (r.status) throw new Error('ffmpeg：' + r.stderr); return r.stderr; };
const mb = f => (fs.statSync(f).size / 1048576).toFixed(2) + ' MB';

async function main() {
  fs.mkdirSync(TMP, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
  const { serve } = await import('./film/server.mjs'), site = await serve(), url = site.url, kids = await Promise.all(Array.from({ length: JOBS }, () => chromium.launch({ args: ARGS })));
  const main = FILM.SHOTS.filter(s => !s.loop), every = DRAFT ? 4 : 1; let queue = [];
  try {
    const logs = { wide: {}, tall: {} };
    for (const fmt of ['wide', 'tall']) if (on(fmt)) for (const s of main) queue.push({ s, fmt, out: path.join(TMP, `${fmt}-${s.id}.mp4`) });
    if (on('loops')) for (const s of FILM.LOOPS) queue.push({ s, fmt: 'loop', out: path.join(TMP, `loop-${s.file}.mp4`) });
    queue.sort((a, b) => (b.s.to - b.s.at) * (b.fmt === 'loop' ? 0.3 : 1) - (a.s.to - a.s.at) * (a.fmt === 'loop' ? 0.3 : 1)); // 長的先拍，才不會最後都在等它
    const total = queue.length; let n = 0;
    await Promise.all(kids.map(async b => { for (let q; (q = queue.shift());) { const only = process.env.SHOTS?.split(','), keep = only && !only.includes(q.s.id) && fs.existsSync(q.out), side = q.out + '.json';
      let log; if (keep && fs.existsSync(side)) log = JSON.parse(fs.readFileSync(side, 'utf8'));
      else { log = (await shoot(b, url, q.s, q.fmt, q.out, { every, only: keep ? [Math.round((q.s.to - q.s.at) * 60) - 2] : undefined })).log; fs.writeFileSync(side, JSON.stringify(log)); }
      if (logs[q.fmt]) logs[q.fmt][q.s.id] = log; say(`${++n}/${total} ${q.fmt} ${q.s.id}`); } }));
    for (const fmt of ['wide', 'tall']) if (on(fmt)) for (const lang of ['zh', 'en']) await film(kids[0], url, fmt, main.filter(s => !s.lang).map(s => main.find(x => x.id === s.id + '-' + lang) ?? s), logs[fmt], lang);
    if (on('loops')) for (const l of FILM.LOOPS) loop(l);
    if (on('poster') || on('wide')) { const f = path.join(TMP, 'wide-duel3.mp4'); if (fs.existsSync(f)) { await require('./film/art.cjs').poster(kids[0], url, f, 1.6, path.join(OUT, 'trailer-poster.jpg')); say('trailer-poster.jpg'); } }
    if (on('art')) await require('./film/art.cjs').art(kids[0], url, { on, out: process.env.OUT || (DRAFT ? TMP : null), say });
  } finally { await Promise.all(kids.map(b => b.close())); await site.close(); }
  say('完成');
}
/** 把鏡頭接起來，配上音樂與錄到的音效 */
async function film(b, url, fmt, shots, log, lang) {
  const list = path.join(TMP, fmt + '.txt'), pcm = path.join(TMP, fmt + '.pcm'), out = path.join(OUT, (fmt === 'wide' ? 'trailer' : 'trailer-vertical') + (lang === 'zh' ? '' : '-' + lang) + '.mp4');
  fs.writeFileSync(list, shots.map(s => `file '${path.join(TMP, `${fmt}-${s.id}.mp4`)}'`).join('\n'));
  await render(b, url, FILM, { log: shots.flatMap(s => log[s.id] ?? []).sort((a, b) => a[0] - b[0]), wav: pcm }); const raw = ['-f', 's16le', '-ar', '44100', '-ac', '2', '-i', pcm];
  const I = +spawnSync(FF, [...raw, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.match(/I:\s+(-?[\d.]+) LUFS(?![\s\S]*I:)/)[1], end = FILM.END;
  ff('-f', 'concat', '-safe', '0', '-i', list, ...raw, '-vf', `fade=t=in:d=0.5,fade=t=out:st=${end - 0.6}:d=0.6`, '-af', `volume=${(-14.5 - I).toFixed(2)}dB,alimiter=limit=0.84:level=0,afade=t=out:st=${end - 1.6}:d=1.6`,
    '-c:v', 'libx264', '-preset', DRAFT ? 'veryfast' : 'slow', '-crf', fmt === 'wide' ? '21' : '22', '-maxrate', '9M', '-bufsize', '18M', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-t', String(end), out);
  const size = spawnSync(FF, ['-i', out], { encoding: 'utf8' }).stderr.match(/Video:.*?(\d{3,5}x\d{3,5})/)?.[1], need = FMT[fmt].w * FMT[fmt].s + 'x' + FMT[fmt].h * FMT[fmt].s;
  if (size !== need) throw new Error(`解析度不對：${size}，應該是 ${need}`);
  say(`${path.basename(out)}　${size}　${mb(out)}`);
}
/** 頭尾疊化成無縫循環，再壓到上限以內 */
function loop(l) {
  const src = path.join(TMP, `loop-${l.file}.mp4`), out = path.join(OUT, `loop-${l.file}.webp`), X = 0.4, D = l.len;
  for (const q of [88, 80, 72, 62, 52, 42, 34]) {
    ff('-i', src, '-filter_complex', `[0]fps=30,split[a][b];[a]trim=${X}:${D},setpts=PTS-STARTPTS[m];[b]trim=0:${X},setpts=PTS-STARTPTS[h];[m][h]xfade=transition=fade:duration=${X}:offset=${(D - 2 * X).toFixed(3)}`, '-c:v', 'libwebp_anim', '-quality', String(q), '-compression_level', '4', '-loop', '0', '-an', out);
    if (fs.statSync(out).size < 1.95 * 1048576) { say(`${path.basename(out)}　${mb(out)}（品質 ${q}）`); return; }
  }
  say(`${path.basename(out)} 壓不進 2 MB：${mb(out)}`);
}
main().catch(e => { console.error(e); process.exit(1); });
