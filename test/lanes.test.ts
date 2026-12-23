// 四軌音遊的譜面：每首歌每一級都有音、踩在聽得到的格子上、手排得過來，而且一級比一級密。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fits, lanes, RANKS, type Fall, type Lanes } from '../src/core/lanes.ts';
import type { Tune } from '../src/core/chart.ts';
import { BOSS_IDS, hasRemix, SONG_IDS, SONGS, Sound, type TrackId } from '../src/audio.ts';

const ids = [...SONG_IDS, ...BOSS_IDS].flatMap(x => hasRemix(x) ? [x, `${x}_r` as TrackId] : [x]), make = (id: TrackId, l: number) => lanes(id, SONGS[id] as unknown as Tune, Sound.prototype, l);
const all = ids.map(id => RANKS.map((_, l) => make(id, l)));
const each = (f: (c: Lanes, l: number, at: string) => void) => all.forEach(x => x.forEach((c, l) => f(c, l, `${c.id} ${l}`)));
/** 每一格按下哪幾軌 */
const rows = (c: Lanes) => { const m = new Map<number, number[]>(); for (const n of c.notes) m.set(n.s, [...(m.get(n.s) ?? []), n.lane]); return [...m].sort((a, b) => a[0] - b[0]); };

test('四軌：音都落在聽得到的格子上，長條有頭有尾，中間不會空太久', () => each((c, _, at) => {
  for (const n of c.notes) { assert.ok(n.s === c.len || c.cells[n.s].lead > 0 || c.cells[n.s].hit > 0, `${at} 第 ${n.s} 格沒有聲音`); assert.ok(n.lane >= 0 && n.lane < 4 && Number.isInteger(n.lane), at); if (n.end !== undefined) assert.ok(n.end - n.s >= 2 && n.end <= c.len, `${at} 長條 ${n.s}-${n.end}`); }
  assert.ok(c.notes.some(n => n.end !== undefined), `${at} 沒有長條`); assert.ok(c.notes[0].s * c.six < 2.5, `${at} 開頭空太久`);
  const s = rows(c).map(r => r[0]), gap = Math.max(...s.map((x, i) => (i ? x - s[i - 1] : 0))) * c.six; assert.ok(gap < 4.2, `${at} 空了 ${gap.toFixed(1)} 秒`);
}));
test('四軌：同軌、同手、長條與每秒數量都在按得出來的範圍', () => each((c, l, at) => {
  const near = c.notes; near.forEach((n, i) => { const rest = near.filter((o, k) => k !== i && Math.abs(o.s - n.s) < 48); assert.ok(fits(rest, n, c.six, RANKS[l]), `${at} 第 ${n.s} 格第 ${n.lane} 軌按不出來`); });
}));
test('四軌：擋得住手按不出來的排法', () => {
  const r = RANKS[7], six = 0.1, n = (s: number, lane: number, end?: number): Fall => ({ s, lane, pitch: 0, ...(end && { end }) });
  assert.ok(!fits([n(0, 0)], n(1, 0), six, r)); assert.ok(fits([n(0, 0)], n(2, 0), six, r)); assert.ok(!fits([n(0, 0, 8)], n(4, 0), six, r)); assert.ok(!fits([n(0, 0, 8)], n(4, 1), six, r)); assert.ok(fits([n(0, 0, 8)], n(4, 2), six, r)); assert.ok(!fits([n(6, 0)], n(0, 0, 8), six, r)); assert.ok(!fits([n(0, 1)], n(0, 1), six, r));
});
test('四軌：越高級越密、越快，結果固定', () => {
  // 慢歌聽得到的格子有限，後幾級差不多密，容許幾個音的出入；全部加起來一定要逐級變多
  for (const x of all) x.forEach((c, l) => { if (l) assert.ok(c.notes.length >= x[l - 1].notes.length * 0.97, `${c.id} ${l} 比前一級少`); });
  const sum = RANKS.map((_, l) => all.reduce((v, x) => v + x[l].notes.length, 0)); sum.forEach((v, l) => { if (l) assert.ok(v > sum[l - 1] * 1.02, `第 ${l} 級 ${v}`); });
  RANKS.forEach((r, l) => { if (l) assert.ok(r.fall < RANKS[l - 1].fall && r.fine <= RANKS[l - 1].fine); }); assert.ok(sum[7] > sum[5] * 1.3);
  assert.deepEqual(make('soda', 7), make('soda', 7));
});
test('四軌：高級數有交互、階梯、縱連、疊鍵，四軌平均，每首歌不同', () => {
  const seen = new Set<string>();
  for (const x of all) for (const l of [6, 7]) {
    const c = x[l], q = rows(c), has = (i: number, l: number) => q[i][1].includes(l); let trill = 0, stair = 0, jack = 0; // 疊鍵混在裡面也算，只要手指走得出那條線
    for (let i = 3; i < q.length; i++) { const run = (w: number[]) => w.every((l, k) => has(i - 3 + k, l)); if (run([0, 1, 2, 3]) || run([3, 2, 1, 0])) stair++; for (const x of [0, 1, 2, 3]) for (const y of [0, 1, 2, 3]) if (x < y && (run([x, y, x, y]) || run([y, x, y, x]))) trill++; }
    for (let i = 1; i < q.length; i++) if (q[i][1].some(l => q[i - 1][1].includes(l)) && q[i][0] - q[i - 1][0] <= 4) jack++;
    assert.ok(trill > 0 && stair > 0 && jack > 0 && q.some(r => r[1].length > 1), `${c.id} ${l} 交互 ${trill} 階梯 ${stair} 縱連 ${jack}`);
    for (let k = 0; k < 4; k++) { const n = c.notes.filter(y => y.lane === k).length / c.notes.length; assert.ok(n > 0.12 && n < 0.42, `${c.id} ${l} 第 ${k} 軌佔 ${n.toFixed(2)}`); }
    if (l === 7) seen.add(rows(c).slice(0, 60).map(r => r.join()).join());
  }
  assert.equal(seen.size, all.length);
});
