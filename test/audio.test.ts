// 重編包：樂譜跟音檔資料對得上、切段照順序、編碼延遲量得出來、授權標示齊全。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { cuts, onset, skew, type Score } from '../src/core/rearrange.ts';
import { ARRANGED } from '../src/tracks/rearrange.ts';
import { baseOf, BOSS_IDS, hasArr, SONG_IDS, SONGS, Sound } from '../src/audio.ts';
import { lanes } from '../src/core/lanes.ts';
import type { Tune } from '../src/core/chart.ts';
import { CREDITS } from '../src/credits.ts';
import { STASH_MB } from '../src/stash.ts';
const root = new URL('../', import.meta.url), read = (f: string) => JSON.parse(readFileSync(new URL(f, root), 'utf8')), score = (id: string) => read(`src/tracks/rearrange/${id}.json`) as Score, boss = (id: string) => (BOSS_IDS as readonly string[]).includes(id);
const tune = (id: string): Tune => { const s = score(id), { cut } = cuts(s, boss(id)); return { bpm: s.bpm, steps: s.steps, seed: 7, form: [[0, 0]], parts: Array.from({ length: Math.ceil(s.bars.length / 8) }, (_, p) => Array.from({ length: 8 }, (_, i) => { const [c, b, m] = s.bars[Math.min(p * 8 + i, s.bars.length - 1)]; return { c, b, m }; })), hits: s.bars.map(b => b[3]), cut }; };

test('重編包：二十首都在，速度、拍號、搖擺跟原版一樣，樂譜跟交付的資料一致', () => {
  assert.equal(ARRANGED.length, 20); assert.deepEqual(readdirSync(new URL('studio/deliver/rearrange', root)).filter(f => f.endsWith('.mp3')).map(f => f.slice(0, -4)).sort(), [...ARRANGED].sort()); assert.ok(!hasArr('critical') && !hasArr('stampede') && SONG_IDS.every(hasArr)); assert.equal(baseOf('noon_a'), 'noon');
  for (const id of ARRANGED) { const s = score(id), d = read(`studio/deliver/rearrange/${id}.json`), o = SONGS[id as 'noon'] as { bpm: number; steps: number; swing: number }; assert.deepEqual([s.bpm, s.steps, s.swing, s.bars.length, s.end], [o.bpm, o.steps, o.swing, d.bars, d.end], id); assert.equal(s.bars.reduce((v, b) => v + b[2].length, 0), d.lead.length, id); assert.ok(s.bars.every(b => b[3].length === s.steps && b[0].length > 2), id); assert.equal(SONGS[`${id}_a` as 'noon_a'], SONGS[id as 'noon'], `${id} 還沒下載好要照原版播`); }
});
test('先下載全部音樂：說明寫的大小跟檔案差不到 2 MB', () => {
  const sum = (d: string, re: RegExp) => readdirSync(new URL(d, root)).filter(f => re.test(f)).reduce((v, f) => v + readFileSync(new URL(d + f, root)).length, 0);
  const mb = (sum('studio/deliver/rearrange/', /mp3$/) + sum('src/tracks/rearrange/', /json$/) + sum('src/tracks/', /mp3$/)) / 1e6; assert.ok(Math.abs(mb - STASH_MB) < 2, `${mb}`);
});
test('重編包：Boss 照順序切三段，核心戰在半速段之後，約一分鐘', () => {
  for (const id of ARRANGED) { const s = score(id), { route, cut } = cuts(s, boss(id)), sec = cut.blocks.reduce((v, b) => v + b[2] - b[1], 0) * s.steps * 15 / s.bpm; assert.ok(cut.blocks.every(b => b[3].length === b[2] - b[1] && b[2] <= s.bars.length), id); assert.equal(cut.blocks.filter(b => b[0] === 'climax').length, 1, id); assert.equal(cut.blocks.filter(b => b[0] === 'break').length, 1, id);
    if (!boss(id)) { assert.deepEqual(route, [s.bars.map((_, i) => i)]); assert.ok(cut.blocks.every((b, i) => b[1] === (i ? cut.blocks[i - 1][2] : 0)), `${id} 要照原本的順序`); continue; }
    const half = s.sections.find(x => x[0] === 'brht')![1]; assert.deepEqual(route.flat(), s.bars.map((_, i) => i)); assert.equal(s.sections.find(x => x[0] === 'br')![1], route[1][0]); assert.equal(route[2][0], half); assert.ok(cut.blocks.every(b => b[1] > half) && cut.lead[0] > half); assert.ok(sec > 45 && sec < 68, `${id} ${sec.toFixed(0)} 秒`); }
});
test('重編包：譜面每級都排得出來，獨奏段的十六分音符有抽稀', () => {
  for (const id of ARRANGED) for (const l of [0, 3, 7]) { const c = lanes(id, tune(id), Sound.prototype, l), nps = c.notes.length / (c.len * c.six); assert.ok(nps > 0.6 && nps < [2.6, 7.5, 19][[0, 3, 7].indexOf(l)], `${id} ${l} 每秒 ${nps.toFixed(1)}`); for (const n of c.notes) assert.ok(n.s === c.len || c.cells[n.s].lead || c.cells[n.s].hit, id); }
});
test('重編包：瀏覽器沒裁掉編碼延遲時，量得出要跳過多少', () => {
  const s = score('drive'), sr = 44100, n = Math.round((s.end + 2.5) * sr), at = (lag: number, more = 0) => { const d = new Float32Array(n + lag + more); let r = 1; for (let i = 0; i < d.length; i++) d[i] = ((r = r * 16807 % 2147483647) / 2147483647 - 0.5) * 0.02; s.bars.forEach((b, i) => { for (let k = 0; k < s.steps; k++) if (b[3][k] >= '6') { const a = lag + Math.round((i * s.steps + k) * 15 / s.bpm * sr); for (let j = 0; j < 4000 && a + j < d.length; j++) d[a + j] += Math.sin(j * 0.011) * Math.exp(-j / 1200) * 0.7; } }); return d; };
  assert.equal(skew(at(0), sr, s), 0); for (const lag of [1105, 1681, 2257]) { const v = skew(at(lag, 900), sr, s) * 1000; assert.ok(Math.abs(v - lag / sr * 1000) < 5, `${lag} 量到 ${v.toFixed(1)} 毫秒`); } assert.ok(Math.abs(onset(at(0), sr, s)) < 5); assert.equal(skew(new Float32Array(n + 3000), sr, s), 1105 / sr);
});
test('授權標示：作者、授權與連結都在，兩種語言都有', () => {
  const lic = readFileSync(new URL('src/samples/LICENSE.txt', root), 'utf8'), urls = [...new Set(lic.match(/https:\/\/creativecommons\.org\/[\w./-]+\//g))]; assert.ok(urls.length >= 3);
  for (const x of Object.values(CREDITS)) { for (const u of urls) assert.ok(x.includes(u), u); for (const who of ['Versilian Studios Chamber Orchestra 2', 'Nicholaus P. Brosowsky', 'quartertone', 'Karoryfer', 'University of Iowa', 'CC BY 3.0', 'CC BY 4.0']) assert.ok(x.includes(who), who); }
});
test('每顆音都從靜音開始，不會爆一聲；音色檔載入失敗時的備用音照樣有聲音', () => {
  // 假的音訊環境：只記得每個增益的起始值、排程，還有接到哪裡
  type N = { kind: string; gain: P; to: N[] } & Record<string, unknown>; type P = { value: number; peak: number };
  const all: N[] = [], par = (v: number): P & Record<string, unknown> => { const p = { value: v, peak: 0 } as P & Record<string, unknown>; for (const k of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime']) p[k] = (x: number) => { p.peak = Math.max(p.peak, x); return p; }; return p; };
  const node = (kind: string) => () => { const n = { kind, to: [], gain: par(1), frequency: par(440), Q: par(1), pan: par(0), detune: par(0), playbackRate: par(1), start() {}, stop() {}, setPeriodicWave() {}, disconnect() {}, connect(x: N) { n.to.push(x); return x; } } as unknown as N; all.push(n); return n; };
  const ctx = { currentTime: 0, createGain: node('gain'), createOscillator: node('src'), createBufferSource: node('src'), createBiquadFilter: node('filter'), createStereoPanner: node('pan') }, out = node('out')();
  const s = Object.assign(new Sound(), { ctx, noise: {}, samples: new Map([['piano', Array.from({ length: 40 }, () => ({ duration: 3 }))]]), deck: { pad: out, dry: out, wet: out } }) as unknown as Record<string, (...a: unknown[]) => unknown>;
  // 從聲源走到輸出，經過的增益裡至少有一級起始是 0；每一級最後都打得開
  const paths = (n: N): N[][] => n === out ? [[]] : n.to.filter(x => x.to).flatMap(x => paths(x).map(p => [n, ...p]));
  const check = (what: string, f: () => void) => { all.length = 0; f(); const ps = all.filter(n => n.kind === 'src').flatMap(paths); assert.ok(ps.length, what); for (const p of ps) { const g = p.filter(n => n.kind === 'gain'); assert.ok(g.some(n => n.gain.value === 0), `${what} 會爆`); assert.ok(g.every(n => Math.max(n.gain.value, n.gain.peak) > 0.001), `${what} 沒聲音`); } };
  check('取樣', () => s.voice('piano', 60, 1, 0.3, 0.2, out)); check('取樣慢進', () => s.voice('piano', 60, 1, 0.3, 0, out, 1, 900, 0.1)); for (const v of ['bass', 'rhodes', 'strings', 'guitar', 'vibes']) check(`備用 ${v}`, () => s.voice(v, 60, 1, 0.3, 0, out, 1));
  check('雜訊', () => s.nz(1, 0.1, 0.2, 'bandpass', 900, 1, out)); check('鋪底', () => s.oldPad(60, 1, 2)); check('閘門小鼓', () => s.gated(1, 0.2));
});
