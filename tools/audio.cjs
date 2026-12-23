// 配樂離線量測：響度、削波、同時發聲數、旋律對和弦，以及換歌殘音。
// 先開 vite（預設 5311，可用 PORT 改），再 node tools/audio.cjs
const { chromium } = require('playwright');
const URL = `http://127.0.0.1:${process.env.PORT ?? 5311}/`;

/** 瀏覽器內：每 0.2 秒停一次離線算圖，像真的遊戲那樣往前排程與觸發音效 */
async function render({ id, lv, T, spam, swap, solo }) {
  const { Sound, SONGS } = await import('/src/audio.ts');
  const SR = 44100, c = new OfflineAudioContext(2, SR * T, SR), s = new Sound(), spans = [], open = new Set();
  for (const f of ['createOscillator', 'createBufferSource']) {
    const make = c[f].bind(c);
    c[f] = () => { const n = make(), a = n.start.bind(n), z = n.stop.bind(n); let e; n.start = (t, ...r) => { spans.push(e = [t, Infinity]); open.add(e); a(t, ...r); }; n.stop = t => { e[1] = t; open.delete(e); z(t); }; return n; };
  }
  if (solo) s.musicVol = 0;
  s.play(id); s.attach(c); await s.ready; s.setIntensity(lv); s.intensity = lv; s.pump(0.3);
  const all = ['press', 'ui', 'hit', 'locked', 'unlockChime', 'win', 'lose', 'face', 'burn', 'pierceReady', 'pierce', 'rushNext', 'medal'];
  let n = 0, beatBad = 0;
  for (let t = 0.2; t < T - 0.05; t += 0.2) c.suspend(t).then(() => {
    n++; const b = s.beat(); if (!(b >= 0 && b < 1)) beatBad++;
    if (swap && Math.abs(t - swap[1]) < 0.01) { s.play(swap[0]); s.setIntensity(lv); s.intensity = lv; }
    if (spam && t > 3) { s.fly(n % 14 + 1, 8, 0); if (n % 4 === 0) s[all[(n >> 2) % all.length]](); if (n % 5 === 0) s.pair(n % 9 + 1); if (n % 7 === 0) { s.fuse(n % 5 + 1); s.rushTick(n % 10); s.star(n % 3); } }
    if (solo && t < 0.3) s[solo[0]](...solo.slice(1));
    s.pump(Math.min(T, t + 0.42)); c.resume();
  });
  const L = await c.startRendering(), d = L.getChannelData(0), e = L.getChannelData(1);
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
  return { id, lv, spam: !!spam, peak: +pk.toFixed(2), rms: db(sq / N), phone: db(ph / N), quiet, T, clip, nan, voices: max, unstopped: start, beatBad, bpm: SONGS[id].bpm, len: +len.toFixed(2) };
}

/** 旋律對和弦：強拍要是和弦音；其餘拍點不得比和弦音高半音（刺耳的小九度） */
async function theory() {
  const { SONGS, SONG_IDS } = await import('/src/audio.ts'), out = [];
  for (const id of SONG_IDS) SONGS[id].parts.forEach((part, p) => {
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
  const only = process.env.ONLY; // 例如 ONLY=home,rain 只量這幾首、不跑音效與換歌
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), ids = ['noon', 'edge', 'pixel', 'drive', 'rain', 'bazaar', 'orbit', 'joy', 'canon', 'gymno', 'minuet'];
  const T = +(process.env.T ?? 24), jobs = [{ id: 'home', lv: 0, T }];
  for (const id of ids) jobs.push({ id, lv: 0.1, T }, { id, lv: 1, T }, { id, lv: 0.1, T, spam: 1 }, { id, lv: 1, T, spam: 1 });
  ids.forEach((id, i) => jobs.push({ id, lv: 1, T: 8, swap: [ids[(i + 1) % ids.length], 4] }));
  const sfx = [['fly', 1, 8], ['fly', 7, 8], ['pair', 3], ['face'], ['fuse', 5], ['fuse', 1], ['burn'], ['pierceReady'], ['pierce'], ['rushTick', 9], ['rushTick', 1], ['rushNext'], ['medal'], ['win'], ['hit'], ['locked']];
  for (const solo of sfx) jobs.push({ id: 'noon', lv: 0, T: 4, solo });
  // FULL=1：整個曲式跑完一輪，涵蓋每種旋律處理與過門
  const FULL = { noon: 134, edge: 123, pixel: 114, drive: 116, rain: 120, bazaar: 125, orbit: 180, joy: 100, canon: 130, gymno: 100, minuet: 109 };
  if (process.env.FULL) for (const id of ids) jobs.push({ id, lv: 1, T: FULL[id] });
  if (only) { const keep = jobs.filter(j => !j.solo && !j.swap && !j.spam && only.split(',').includes(j.id)); jobs.length = 0; jobs.push(...keep); }
  const res = [], errors = []; let i = 0;
  await Promise.all([0, 1, 2, 3].map(async w => {
    const p = await (await b.newContext()).newPage(); p.on('pageerror', e => errors.push(e.message));
    await p.route(URL + 'blank', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html>' })); await p.goto(URL + 'blank');
    if (!w) console.log((await p.evaluate(theory)).join('\n') || '旋律檢查：無異常');
    while (i < jobs.length) { const j = i++; res[j] = { ...(await p.evaluate(render, jobs[j])), swap: jobs[j].swap?.[0], solo: jobs[j].solo?.join(' ') }; }
  }));
  for (const r of res) console.log(`${(r.solo ?? r.id + (r.swap ? '→' + r.swap : '')).padEnd(14)} ${String(r.T).padStart(3)}s x${r.lv}${r.spam ? ' 音效' : '     '} peak ${r.peak} rms ${r.rms} 手機 ${r.phone} 最靜 ${r.quiet} clip ${r.clip} nan ${r.nan} 發聲 ${r.voices} 未停 ${r.unstopped}${r.beatBad ? ' beat 錯' : ''}${r.solo ? ' 長 ' + (r.len - 0.2).toFixed(2) + 's' : ''}`);
  if (errors.length) console.log('錯誤', errors);
  await b.close();
})();
