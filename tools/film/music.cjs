// 配樂：用遊戲自己的引擎離線算，再把錄影時記下的音效照原時間疊進去。
const fs = require('node:fs');
async function render(b, base, FILM, { log = [], wav }) {
  // 全黑那一段連音效也不出，過關的勝利音效才不會掉進來
  const quiet = FILM.SHOTS.filter(s => s.black !== undefined).map(s => [s.at + s.black, s.to]); log = log.filter(([t, k]) => k === 'thud' || !quiet.some(([a, b]) => t >= a && t < b));
  // 畫面一格 16.7 毫秒，打擊音會差一點點；貼回譜面的格線
  const six = 15 / FILM.SONGS.b.bpm; log = log.map(([t, k, a]) => [k === 'strike' && t < FILM.TC ? FILM.TB + Math.round((t - FILM.TB) / six) * six : t, k, a]);
  const p = await b.newPage(); await p.goto(base + 'tools/film/blank.html');
  const r = await p.evaluate(async ({ duel, cuts, level, volume, hits, songs, END, log }) => {
    const { Sound, SONGS } = await import('/src/audio.ts');
    const SR = 44100, LEAD = 0.12, c = new OfflineAudioContext(2, Math.ceil(SR * (END + LEAD)), SR), s = new Sound();
    s.opened = true; /* 遊戲要等玩家碰過才出聲，離線直接當作開了 */ s.musicVol = 0.8; s.sfxVol = 0.55; s.play(songs[cuts[0][1]].id); s.attach(c); await s.ready; s.setIntensity(cuts[0][2]); s.intensity = cuts[0][2];
    const at = new Map(), add = (t, f) => { const k = Math.max(1, Math.round((t + LEAD) * SR / 128)); (at.get(k) ?? at.set(k, []).get(k)).push(f); };
    for (let t = 0; t < END; t += 0.1) add(t, () => s.pump(Math.min(END + LEAD, t + LEAD + 0.3)));
    // 換歌：引擎會在呼叫後 0.1 秒開始新歌，所以提早 0.1 秒
    for (const [t, k, v] of cuts.slice(1)) add(t - 0.1, () => { s.play(songs[k].id); if (songs[k].id === duel.song) s.setPhase?.(duel.phase); s.setIntensity(v); s.intensity = v; });
    // 核心戰：從譜面抽出要剪的小節，照順序播
    const { chart } = await import('/src/core/chart.ts'), C = chart(duel.song, SONGS[duel.song], Sound.prototype, ...duel.level), bars = duel.pick.flatMap(([id, a, n]) => { const b = C.blocks.find(x => x.id === id) ?? C.blocks[C.blocks.length - 1]; return b.bars.slice(a, a + n); });
    const from = Math.round((duel.at - duel.t0) / (60 / SONGS[duel.song].bpm / 4)); add(duel.at - 0.5, () => { s.setPhase?.(2); s.script = { lead: bars, body: bars, from, at: from, own: 0 }; });
    for (const [t, v] of level) add(t, () => s.setIntensity(v));
    for (const [t, v, fx = 0.55] of volume) add(t, () => s.volumes(v, fx));
    for (const [t, n] of hits) add(t, () => { for (let i = 0; i < n; i++) s.thud(1); });
    for (const [t, k, a] of log) add(t, () => s[k]?.(...a));
    for (const [k, fs] of at) if (k * 128 < c.length) c.suspend(k * 128 / SR).then(() => { fs.forEach(f => f()); c.resume(); });
    if (log.length && !s.ok) throw new Error('音效沒開，成品會沒有聲音');
    s.pump(0.4);
    const L = await c.startRendering(), d = L.getChannelData(0), e = L.getChannelData(1), o = new Int16Array((d.length - Math.round(LEAD * SR)) * 2), z = Math.round(LEAD * SR);
    for (let i = 0; i < o.length / 2; i++) { o[i * 2] = Math.max(-1, Math.min(1, d[i + z])) * 32767; o[i * 2 + 1] = Math.max(-1, Math.min(1, e[i + z])) * 32767; }
    const u = new Uint8Array(o.buffer); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768));
    return btoa(t);
  }, { duel: { phase: FILM.BOSS_PHASE, song: FILM.SONGS.b.id, at: FILM.DUEL_AT, t0: FILM.TB, pick: FILM.DUEL, level: FILM.DUEL_LEVEL }, ...FILM.MUSIC, songs: FILM.SONGS, END: FILM.END, log });
  await p.close(); if (wav) fs.writeFileSync(wav, Buffer.from(r, 'base64'));
}
module.exports = { render };
