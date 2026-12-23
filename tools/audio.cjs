// 配樂離線量測：響度、削波、同時發聲數、旋律對和弦，以及換歌殘音。
// 先開 vite（預設 5311，可用 PORT 改），再 node tools/audio.cjs
// SET=orig、remix、new、boss、sfx 只跑其中一組，可以分開平行跑；ONLY=home,rain 只量這幾首；LV=0.3,0.5 換層次；FULL=1 加跑完整曲式（FULL=only 只跑這個）；WAV=資料夾 另存音檔
const { chromium } = require('playwright'), { writeFileSync } = require('node:fs');
const URL = `http://127.0.0.1:${process.env.PORT ?? 5311}/`;

/** 瀏覽器內：每 0.2 秒停一次離線算圖，像真的遊戲那樣往前排程與觸發音效 */
async function render({ id, lv, T, spam, swap, solo, wav, ph: stage, climb }) {
  const { Sound, SONGS } = await import('/src/audio.ts');
  const SR = 44100, c = new OfflineAudioContext(2, SR * T, SR), s = Object.assign(new Sound(), { opened: true }), spans = [], open = new Set();
  for (const f of ['createOscillator', 'createBufferSource']) {
    const make = c[f].bind(c);
    c[f] = () => { const n = make(), a = n.start.bind(n), z = n.stop.bind(n); let e; n.start = (t, ...r) => { spans.push(e = [t, Infinity]); open.add(e); a(t, ...r); }; n.stop = t => { e[1] = t; open.delete(e); z(t); }; return n; };
  }
  if (solo) s.musicVol = 0;
  s.play(id); if (stage) s.setPhase(stage); s.attach(c); await s.ready; s.setIntensity(lv); s.intensity = lv; s.pump(0.3);
  const all = ['press', 'ui', 'hit', 'locked', 'unlockChime', 'win', 'lose', 'face', 'burn', 'pierceReady', 'pierce', 'rushNext', 'medal', 'thud'];
  let n = 0, beatBad = 0, was = null;
  for (let t = 0.2; t < T - 0.05; t += 0.2) c.suspend(t).then(() => {
    n++; const b = s.beat(); if (!(b >= 0 && b < 1)) beatBad++;
    // 換階段時拍子不能斷：每 0.2 秒該走的拍數要對
    if (climb) { const step = 0.2 * SONGS[id].bpm / 60, d = was === null ? 0 : Math.abs(((b - was - step) % 1 + 1.5) % 1 - 0.5); if (d > 0.02) beatBad++; was = b; climb.forEach((at, i) => { if (Math.abs(t - at) < 0.01) s.setPhase(i + 1); }); }
    if (swap && Math.abs(t - swap[1]) < 0.01) { s.play(swap[0]); s.setIntensity(lv); s.intensity = lv; }
    if (spam && t > 3) { s.fly(n % 14 + 1, 8, 0); if (n % 4 === 0) s[all[(n >> 2) % all.length]](); if (n % 5 === 0) s.pair(n % 9 + 1); if (n % 7 === 0) { s.fuse(n % 5 + 1); s.rushTick(n % 10); s.star(n % 3); } }
    if (solo && t < 0.3) s[solo[0]](...solo.slice(1));
    s.pump(Math.min(T, t + 0.42)); c.resume();
  });
  const L = await c.startRendering(), d = L.getChannelData(0), e = L.getChannelData(1);
  let file; if (wav) { const o = new Int16Array(d.length * 2); for (let i = 0; i < d.length; i++) { o[i * 2] = d[i] * 32767; o[i * 2 + 1] = e[i] * 32767; } const u = new Uint8Array(o.buffer); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); file = btoa(t); }
  let pk = 0, sq = 0, clip = 0, nan = 0, ph = 0, lp = 0, len = 0; const from = solo ? 0 : SR, win = [];
  const k = 1 - Math.exp(-2 * Math.PI * 250 / SR);
  for (let i = from; i < d.length; i++) {
    for (const v of [d[i], e[i]]) { if (v !== v) nan++; const a = Math.abs(v); if (a > pk) pk = a; if (a >= 1) clip++; if (a > 0.003) len = i / SR; }
    const p = (d[i] * d[i] + e[i] * e[i]) / 2; sq += p; const w = Math.floor(i / SR / 0.25); win[w] = (win[w] ?? 0) + p;
    const m = (d[i] + e[i]) / 2; lp += (m - lp) * k; ph += (m - lp) ** 2;
  }
  let max = 0, on = 0; for (const [, v] of spans.flatMap(x => [[x[0], 1], [x[1], -1]]).sort((x, y) => x[0] - y[0] || x[1] - y[1])) max = Math.max(max, on += v);
  const db = v => +(10 * Math.log10(v + 1e-12)).toFixed(1), N = d.length - from;
  const start = [...open].filter(x => x[0] < T).length, quiet = Math.min(...win.filter(v => v !== undefined).map(v => db(v / (SR / 4))));
  return { id, lv, ph: stage, climb: !!climb, spam: !!spam, peak: +pk.toFixed(2), rms: db(sq / N), phone: db(ph / N), quiet, T, clip, nan, voices: max, unstopped: start, beatBad, bpm: SONGS[id].bpm, len: +len.toFixed(2), file };
}

/** 旋律對和弦：強拍要是和弦音；其餘拍點不得比和弦音高半音（刺耳的小九度） */
async function theory() {
  const { SONGS } = await import('/src/audio.ts'), out = [];
  for (const id of Object.keys(SONGS)) SONGS[id].parts.forEach((part, p) => {
    if (part.length !== 8) out.push(`${id} 段落${p} 不是八小節`);
    part.forEach((b, i) => {
      const st = SONGS[id].steps; let last = -1;
      if (b.c.length !== 4) out.push(`${id} ${p}:${i} 和弦不是四音`);
      for (const [k, n] of b.m) {
        const h = b.half && k >= st / 2 ? b.half : b, pc = new Set([...h.c, h.b].map(x => x % 12));
        const at = `${id} ${'ABCD'[p]}${i + 1} 第${k}格 音${n}`, on = pc.has(n % 12);
        if (k <= last || k >= st) out.push(at + ' 位置錯'); last = k;
        if (n < 62 || n > 91) out.push(at + ' 超出音域');
        if (!on && (k === 0 || (st === 16 && k === 8))) out.push(at + ' 強拍非和弦音');
        else if (!on && k % 4 === 0) out.push(at + (pc.has((n + 11) % 12) ? ' 拍點小九度' : ' 延伸音（可）'));
      }
    });
  });
  return out;
}

(async () => {
  const only = process.env.ONLY, set = process.env.SET, wav = process.env.WAV;
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), olds = ['noon', 'edge', 'pixel', 'drive', 'rain', 'bazaar', 'orbit'], fresh = ['soda', 'plane', 'wheat', 'shore'], edm = ['prism', 'skyline'], bosses = ['boss', 'whitenight', 'overload', 'lantern', 'abyss', 'masquerade', 'stampede', 'circuit', 'comet'].flatMap(x => [x, x + '_r']), ids = [...olds, ...[...olds, ...fresh, ...edm].map(x => x + '_r'), ...fresh, ...edm, ...bosses];
  const T = +(process.env.T ?? 24), jobs = [{ id: 'home', lv: 0, T }];
  // Boss 曲：每個階段各量一次，再量一次由外層一路打到核心
  for (const id of bosses) { for (const ph of [0, 1, 2]) jobs.push({ id, lv: 0.7, T: 16, ph }, { id, lv: 1, T: 16, ph, spam: 1 }); jobs.push({ id, lv: 0.7, T: 36, climb: [12, 24] }); }
  for (const id of ids.filter(x => !bosses.includes(x))) if (process.env.LV) jobs.push(...process.env.LV.split(',').map(v => ({ id, lv: +v, T }))); else jobs.push({ id, lv: 0.1, T }, { id, lv: 1, T }, { id, lv: 0.1, T, spam: 1 }, { id, lv: 1, T, spam: 1 });
  ids.forEach((id, i) => jobs.push({ id, lv: 1, T: 8, swap: [ids[(i + 1) % ids.length], 4] }));
  const sfx = [['fly', 1, 8], ['fly', 7, 8], ['pair', 3], ['face'], ['fuse', 5], ['fuse', 1], ['burn'], ['pierceReady'], ['pierce'], ['rushTick', 9], ['rushTick', 1], ['rushNext'], ['medal'], ['win'], ['hit'], ['locked'], ['press'], ['ui', 'tap'], ['ui', 'close'], ['ui', 'on'], ['fly', 9, 16, 0, undefined, 2], ['fly', 12, 8, 0, undefined, 4], ['rank', 1], ['rank', 4], ['snap', 40], ['unwind', 1], ['unwind', 12], ['star', 2, true],
    ...['tap', 'swipe', 'hold', 'bend', 'twin'].map(k => ['strike', k, true, 64]), ['slip'], ['thud', 1], ['shatter', 1.2], ['heart'], ['repel'], ['regrow', 5], ['reroute'], ['warn'], ['shield'], ['clang']];
  for (const solo of sfx) jobs.push({ id: 'noon', lv: 0, T: 4, solo });
  // 整個曲式跑完一輪，涵蓋每種旋律處理與過門
  const FULL = { noon: 134, edge: 123, pixel: 114, drive: 116, rain: 120, bazaar: 125, orbit: 180, noon_r: 134, edge_r: 123, pixel_r: 98, drive_r: 116, rain_r: 120, bazaar_r: 107, orbit_r: 150, soda: 103, plane: 86, wheat: 87, shore: 95, soda_r: 103, plane_r: 86, wheat_r: 87, shore_r: 95, prism_r: 80, skyline_r: 92, prism: 80, skyline: 92 };
  if (process.env.FULL === 'only') jobs.length = 0;
  if (process.env.FULL) for (const id of ids) if (FULL[id]) jobs.push({ id, lv: 1, T: FULL[id] });
  if (set) { const keep = jobs.filter(j => (j.solo ? 'sfx' : bosses.includes(j.id) ? 'boss' : j.id.endsWith('_r') ? 'remix' : [...fresh, ...edm].includes(j.id) ? 'new' : 'orig') === set); jobs.length = 0; jobs.push(...keep); }
  if (only) { const keep = jobs.filter(j => !j.solo && !j.swap && !j.spam && only.split(',').includes(j.id)); jobs.length = 0; jobs.push(...keep); }
  const res = [], errors = []; let i = 0;
  await Promise.all([0, 1, 2, 3].map(async w => {
    const p = await (await b.newContext()).newPage(); p.on('pageerror', e => errors.push(e.message));
    await p.route(URL + 'blank', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await p.goto(URL + 'blank');
    if (!w && set !== 'sfx') console.log((await p.evaluate(theory)).join('\n') || '旋律檢查：無異常');
    while (i < jobs.length) { const j = i++; res[j] = { ...(await p.evaluate(render, { ...jobs[j], wav: !!wav })), swap: jobs[j].swap?.[0], solo: jobs[j].solo?.join(' ') }; if (wav) { const h = Buffer.alloc(44), b = Buffer.from(res[j].file, 'base64'); h.write('RIFF', 0); h.writeUInt32LE(36 + b.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(44100, 24); h.writeUInt32LE(176400, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(b.length, 40); writeFileSync(`${wav}/${j}-${jobs[j].id}-${jobs[j].climb ? 'climb' : jobs[j].lv}.wav`, Buffer.concat([h, b])); delete res[j].file; } }
  }));
  for (const r of res) console.log(`${(r.solo ?? r.id + (r.swap ? '→' + r.swap : '')).padEnd(14)} ${String(r.T).padStart(3)}s x${r.lv}${r.climb ? ' 三階段' : r.ph === undefined ? '' : ' 階段' + r.ph}${r.spam ? ' 音效' : '     '} peak ${r.peak} rms ${r.rms} 手機 ${r.phone} 最靜 ${r.quiet} clip ${r.clip} nan ${r.nan} 發聲 ${r.voices} 未停 ${r.unstopped}${r.beatBad ? ' beat 錯' : ''}${r.solo ? ' 長 ' + (r.len - 0.2).toFixed(2) + 's' : ''}`);
  if (errors.length) console.log('錯誤', errors);
  await b.close();
})();
