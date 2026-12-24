// 小遊戲的譜面，四軌與箭頭都查：每首歌每一級都有音、踩在聽得到的格子上、手排得過來，而且一級比一級密。
import test from 'node:test';
import assert from 'node:assert/strict';
import { build, count, fits, lanes, rankOf, RANKS, snap, type Fall, type Lanes, type Style } from '../src/core/lanes.ts';
import type { Tune } from '../src/core/chart.ts';
import { BOSS_IDS, hasRemix, SONG_IDS, SONGS, Sound, type TrackId } from '../src/audio.ts';

const ids = [...SONG_IDS, ...BOSS_IDS].flatMap(x => hasRemix(x) ? [x, `${x}_r` as TrackId] : [x]), make = (id: TrackId, l: number, style: Style = 'lane') => lanes(id, SONGS[id] as unknown as Tune, Sound.prototype, l, style);
const four = ids.map(id => RANKS.map((_, l) => make(id, l))), arrow = ids.map(id => RANKS.map((_, l) => make(id, l, 'arrow'))), all = [...four, ...arrow];
const each = (f: (c: Lanes, l: number, at: string) => void) => all.forEach(x => x.forEach((c, l) => f(c, l, `${c.style} ${c.id} ${l}`)));
/** 每一格按下哪幾軌 */
const rows = (c: Lanes) => { const m = new Map<number, number[]>(); for (const n of c.notes) m.set(n.s, [...(m.get(n.s) ?? []), n.lane]); return [...m].sort((a, b) => a[0] - b[0]); };

test('四軌：音都落在聽得到的格子上，長條有頭有尾，中間不會空太久', () => each((c, _, at) => {
  for (const n of c.notes) { assert.ok(n.s === c.len || c.cells[n.s].lead > 0 || c.cells[n.s].hit > 0, `${at} 第 ${n.s} 格沒有聲音`); assert.ok(n.lane >= 0 && n.lane < 4 && Number.isInteger(n.lane), at); if (n.end !== undefined) assert.ok(n.end - n.s >= 2 && n.end <= c.len, `${at} 長條 ${n.s}-${n.end}`); }
  assert.ok(c.notes.some(n => n.end !== undefined), `${at} 沒有長條`); assert.ok(c.notes[0].s * c.six < 2.5, `${at} 開頭空太久`);
  const s = rows(c).map(r => r[0]), gap = Math.max(...s.map((x, i) => (i ? x - s[i - 1] : 0))) * c.six; assert.ok(gap < 4.2, `${at} 空了 ${gap.toFixed(1)} 秒`);
}));
test('四軌：同軌、同手、長條與每秒數量都在按得出來的範圍', () => each((c, l, at) => {
  const near = c.notes; near.forEach((n, i) => { const rest = near.filter((o, k) => k !== i && Math.abs(o.s - n.s) < 48); assert.ok(fits(rest, n, c.six, { ...snap(rankOf(l, c.style), c.six), most: 99 }), `${at} 第 ${n.s} 格第 ${n.lane} 軌按不出來`); });
}));
test('四軌：擋得住手按不出來的排法', () => {
  const r = RANKS[7], six = 0.1, n = (s: number, lane: number, end?: number): Fall => ({ s, lane, pitch: 0, ...(end && { end }) });
  assert.ok(!fits([n(0, 0)], n(1, 0), six, r)); assert.ok(fits([n(0, 0)], n(2, 0), six, r)); assert.ok(!fits([n(0, 0, 8)], n(4, 0), six, r)); assert.ok(!fits([n(0, 0, 8)], n(4, 1), six, r)); assert.ok(fits([n(0, 0, 8)], n(4, 2), six, r)); assert.ok(!fits([n(6, 0)], n(0, 0, 8), six, r)); assert.ok(!fits([n(0, 1)], n(0, 1), six, r));
});
test('難度：每級多得差不多，沒有突然爆密的一秒，後半段不比前半段密太多', () => {
  const mid = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1], rate = (c: Lanes) => c.notes.length / (c.len * c.six);
  for (const [name, set, top] of [['四軌', four, 28], ['箭頭', arrow, 9]] as const) for (let l = 0; l < 8; l++) {
    if (l) { const up = set.map(x => rate(x[l]) / rate(x[l - 1])); up.forEach((v, i) => assert.ok(name === '四軌' ? v > 0.98 && v < 1.95 : v > 1.01 && v < 1.32, `${name} ${set[i][l].id} 第 ${l} 級是前一級的 ${v.toFixed(2)} 倍`)); const m = mid(up); assert.ok(m > (name === '四軌' ? 1.05 : 1.08) && m < (name === '四軌' ? 1.5 : 1.25), `${name} 第 ${l} 級中位 ${m}`); }
    for (const x of set) { const c = x[l], n = c.notes, one = Math.max(...n.map(a => n.filter(b => b.s >= a.s && (b.s - a.s) * c.six < 1 - 1e-6).length)), half = n.filter(a => a.s < c.len / 2).length; assert.ok(one <= top && one <= rate(c) * 2.6 + 1, `${name} ${c.id} ${l} 有一秒 ${one} 個`); assert.ok((n.length - half) / half < 1.25, `${name} ${c.id} ${l} 後半是前半的 ${((n.length - half) / half).toFixed(2)} 倍`); }
  }
  RANKS.forEach((r, l) => { if (l) assert.ok(r.fall < RANKS[l - 1].fall && r.fine <= RANKS[l - 1].fine); }); assert.deepEqual(make('soda', 7), make('soda', 7));
});
test('四軌：開頭先熱身，不會一直是同兩組鍵輪流', () => {
  for (const x of four) for (const l of [4, 5, 6, 7]) {
    const c = x[l], q = rows(c).map(([s, l]) => [s, l.reduce((v, k) => v | 1 << k, 0)]), t = c.notes.map(n => n.s * c.six), head = t.filter(v => v < t[0] + 2).length / 2, rate = t.length / (c.len * c.six); let run = 0, top = 0;
    for (let i = 2; i < q.length; i++) { run = q[i][1] === q[i - 2][1] && q[i][1] !== q[i - 1][1] && (q[i][0] - q[i - 2][0]) * c.six < 0.45 ? run + 1 : 0; top = Math.max(top, run + 2); }
    assert.ok(top <= 10, `${c.id} ${l} 同兩組輪流 ${top} 次`); assert.ok(head < rate * 1.2, `${c.id} ${l} 開頭每秒 ${head}，平均 ${rate.toFixed(1)}`);
  }
});
test('四軌：Boss 快歌從「狂熱」起有三段的密度，「絕境」再往上', () => {
  for (const id of ['boss', 'whitenight', 'overload', 'lantern', 'comet'] as TrackId[]) { const nps = [5, 6, 7].map(l => { const c = make(id, l); return c.notes.length / (c.len * c.six); }); assert.ok(nps[0] > 12 && nps[1] > 13.5 && nps[2] > 14.5, `${id} ${nps.map(x => x.toFixed(1))}`); }
});
test('箭頭：點、滑、跟著走、雙押都有，四個方向都用到，彎在長條裡面', () => {
  for (const x of arrow) x.forEach((c, l) => {
    const at = `${c.id} ${l}`, dirs = new Set(c.notes.map(n => n.dir).filter(Boolean)), share = c.notes.filter(n => n.dir).length / c.notes.length; assert.ok(dirs.size >= 3 && share > 0.08 && share < 0.5, `${at} 滑 ${[...dirs]} ${share.toFixed(2)}`); assert.ok(c.notes.some(n => n.path?.length), `${at} 沒有要跟著走的`); if (l > 2) assert.ok(new Set(c.notes.map(n => n.s)).size < c.notes.length, `${at} 沒有雙押`);
    for (const n of c.notes) { if (n.dir) assert.ok(n.end === undefined, at); let lane = n.lane, s = n.s; for (const p of n.path ?? []) { assert.ok(p.s > s && p.s < n.end!, at); assert.equal(p.lane - lane, p.dir, `${at} 彎一次只走一軌`); assert.ok(p.lane >= 0 && p.lane < 4, at); lane = p.lane; s = p.s; } }
    assert.equal(count(c.notes), c.notes.reduce((v, n) => v + 1 + +(n.end !== undefined) + (n.path?.length ?? 0), 0));
  });
  for (const x of four) for (const c of x) assert.ok(c.notes.every(n => !n.dir && !n.path));
});
test('排譜：切成好幾段算，畫面有空檔', () => { let n = 0; const it = build('comet', SONGS.comet as unknown as Tune, Sound.prototype, 7); while (!it.next().done) n++; assert.ok(n > 6); });
test('四軌：高級數有交互、階梯、縱連、疊鍵，四軌平均，每首歌不同', () => {
  const seen = new Set<string>();
  for (const x of four) for (const l of [6, 7]) {
    const c = x[l], q = rows(c), has = (i: number, l: number) => q[i][1].includes(l); let trill = 0, stair = 0, jack = 0; // 疊鍵混在裡面也算，只要手指走得出那條線
    for (let i = 3; i < q.length; i++) { const run = (w: number[]) => w.every((l, k) => has(i - 3 + k, l)); if (run([0, 1, 2, 3]) || run([3, 2, 1, 0])) stair++; for (const x of [0, 1, 2, 3]) for (const y of [0, 1, 2, 3]) if (x < y && (run([x, y, x, y]) || run([y, x, y, x]))) trill++; }
    for (let i = 1; i < q.length; i++) if (q[i][1].some(l => q[i - 1][1].includes(l)) && q[i][0] - q[i - 1][0] <= 4) jack++;
    assert.ok(trill > 0 && stair > 0 && jack > 0 && q.some(r => r[1].length > 1), `${c.id} ${l} 交互 ${trill} 階梯 ${stair} 縱連 ${jack}`);
    for (let k = 0; k < 4; k++) { const n = c.notes.filter(y => y.lane === k).length / c.notes.length; assert.ok(n > 0.12 && n < 0.42, `${c.id} ${l} 第 ${k} 軌佔 ${n.toFixed(2)}`); }
    if (l === 7) seen.add(rows(c).slice(0, 60).map(r => r.join()).join());
  }
  assert.equal(seen.size, four.length);
});
