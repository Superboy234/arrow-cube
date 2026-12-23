// Boss 戰的規則：出招永遠擋得下來、改路後永遠解得完、核心戰的譜面手按得出來。
import test from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../src/core/gen.ts';
import { freeRef, MOD, specFor } from '../src/core/levels.ts';
import { before, crosses, MOST, plan, ROWS, type Kind } from '../src/core/assault.ts';
import { clears } from '../src/core/twist.ts';
import { rng } from '../src/core/rng.ts';
import { chart, endOf, fit, LEVELS, mirror, type Tune } from '../src/core/chart.ts';
import { BOSS_IDS, SONGS, Sound, hasRemix, type TrackId } from '../src/audio.ts';

test('出招：鎖定的箭照順序放得完，補箭與改路之後都還解得完', () => {
  const met = new Set<Kind>();
  for (let diff = 0; diff < 4; diff++) for (let s = 1; s <= 10; s++) {
    let l = generate(specFor(freeRef('cube', diff, MOD.boss, s * 7919))); const r = rng(s * 13 + diff), gone = new Set<number>(), row = ROWS[diff];
    for (let turn = 0; gone.size < l.arrows.length; turn++) {
      const layer = Math.min(...l.arrows.map((_, i) => (gone.has(i) ? 99 : l.layer![i]))), seq = [...row.outer, ...row.inside], faces = [0, 1, 2, 3, 4, 5].filter(f => l.arrows.some((a, i) => !gone.has(i) && l.layer![i] === layer && a.cells.some(c => l.topo.nor[c] === f)));
      const covered = (i: number) => l.need![i].some(k => !gone.has(k)), a = plan(l, gone, layer, seq[turn % seq.length], row, 1, i => !covered(i), faces, r); assert.ok(a, '一定出得了招'); met.add(a.kind);
      a.ids.forEach((i, k) => { const q = before(l, gone, i, 99); assert.ok(q, '排得出順序'); const g2 = new Set(gone); for (const j of q) { assert.ok(clears(l, g2).free.has(j)); g2.add(j); } assert.ok(a.due[k] >= row.see + row.per * q.length - 1e-9, '時間夠'); });
      const all = new Set(a.ids.flatMap(i => before(l, gone, i, 99)!)); assert.ok(all.size <= MOST, '一次鎖定不能要拆太多支'); if ([...all].some(i => crosses(l, i))) assert.ok(all.size <= 2, '跨稜的更少'); assert.ok(!a.shield || !a.ids.length, '不能碰和限時不疊');
      if (a.grow) { for (const i of a.grow) { assert.ok(gone.has(i)); gone.delete(i); } assert.ok(clears(l, gone).ok); }
      if (a.level) { l = a.level; assert.ok(a.moved!.length); assert.ok(clears(l, gone).ok); }
      for (let k = 0; k < 7; k++) { const f = [...clears(l, gone).free]; if (f.length) gone.add(f[Math.floor(r() * f.length)]); }
      assert.ok(turn < 400);
    }
  }
  assert.equal(met.size, 9, [...met].join());
});

test('核心戰的譜：間隔按得到、打在有聲音的地方、結果固定', () => {
  for (const id of BOSS_IDS.flatMap((x): TrackId[] => (hasRemix(x) ? [x, `${x}_r`] : [x]))) for (let lv = 0; lv < LEVELS.length; lv++) {
    const make = () => chart(id, SONGS[id] as unknown as Tune, Sound.prototype, lv, lv > 3 ? 3 : 2), c = make(), T = c.level, main = c.notes.filter(n => !n.extra), sec = c.len * c.six;
    assert.deepEqual(make().notes, c.notes); assert.ok(sec > 45 && sec < 70, `${id} ${sec}`);
    main.forEach((n, i) => {
      if (i) assert.ok((n.s - main[i - 1].s) * c.six >= T.gap - 0.01, `${id} ${lv} 太近`); if (!n.last) assert.ok(c.cells[n.s].lead || c.cells[n.s].hit, '有聲音');
      assert.ok(n.lane >= 0 && n.lane < 4 && endOf(n) <= c.len && !(n.s >= c.shield[0] && n.s < c.shield[1])); if (n.kind === 'swipe') assert.ok(n.dir);
    });
    assert.ok(new Set(main.map(n => n.kind)).size === 3 && (lv < 2 || main.some(n => n.twin !== undefined))); assert.deepEqual(mirror(mirror(c)).notes, c.notes);
  }
});

test('自動對時：晚多少就補多少，亂點不會被帶跑', () => {
  const c = chart('boss', SONGS.boss as unknown as Tune, Sound.prototype, 2, 2), r = rng(5), on = c.notes.filter(n => n.kind !== 'swipe').map(n => n.s * c.six);
  for (const L of [0, 0.08, 0.12, 0.2, 0.3]) { let lag = 0; const taps: number[] = []; for (const t of on) { taps.push(t + L + (r() - 0.5) * 0.05); if (taps.length > 14) taps.shift(); if (taps.length >= 8) { const near = on.filter(x => x > taps[0] - 1 && x < taps[taps.length - 1] + 1); lag += Math.max(-0.06, Math.min(0.06, fit(taps, near, lag) - lag)); } } assert.ok(Math.abs(lag - L) < 0.03, `${L} → ${lag}`); }
  let lag = 0, far = 0; const taps: number[] = []; for (let k = 0; k < 220; k++) { const t = k * 0.22 + r() * 0.1; taps.push(t); if (taps.length > 14) taps.shift(); if (taps.length >= 8) { const near = on.filter(x => x > taps[0] - 1 && x < t + 1); if (near.length) lag = fit(taps, near, lag); far = Math.max(far, Math.abs(lag)); } } assert.ok(far <= 0.13, `亂點帶跑 ${far}`);
});
