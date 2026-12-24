// Boss 戰的規則：出招永遠擋得下來、改路後永遠解得完、核心戰的譜面手按得出來。
import test from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../src/core/gen.ts';
import { freeRef, MOD, specFor } from '../src/core/levels.ts';
import { before, crosses, MOST, plan, ROWS, type Kind } from '../src/core/assault.ts';
import { clears } from '../src/core/twist.ts';
import { rng } from '../src/core/rng.ts';
import { chart, endOf, fit, LEVELS, mirror, type Tune } from '../src/core/chart.ts';
import { duelChart, help, rate, regrown, SAFE, spans, FLOOR, QUICK } from '../src/core/duel.ts';
import { BOSS_IDS, SONGS, Sound, hasRemix, type TrackId } from '../src/audio.ts';

test('出招：鎖定的箭照順序放得完，補箭與改路之後都還解得完', () => {
  const met = new Set<Kind>();
  for (let diff = 0; diff < 5; diff++) for (let s = 1; s <= 10; s++) {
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

test('平衡：大量種子、只看得到三面，每次鎖定最多三支、都看得到、解得開；復活那一輪也一樣', () => {
  const cams = [[2, 4, 0], [2, 4, 1], [2, 5, 0], [2, 5, 1], [3, 4, 0], [3, 5, 1]]; let locks = 0;
  for (let diff = 0; diff < 6; diff++) for (let s = 1; s <= 40; s++) {
    const spec = specFor(freeRef('cube', Math.min(4, diff), MOD.boss, s * 104729)), row = ROWS[Math.min(4, diff)], r = rng(s * 17 + diff), gone = new Set<number>(), id = `${diff}/${s}`; let l = generate(diff < 5 ? spec : { ...spec, nest: [5], seed: spec.seed + 777 });
    for (let turn = 0; gone.size < l.arrows.length; turn++) {
      const layer = Math.min(...l.arrows.map((_, i) => (gone.has(i) ? 99 : l.layer![i]))), cam = cams[Math.floor(r() * cams.length)], seq = layer ? row.inside : row.outer;
      const faces = cam.filter(f => l.arrows.some((a, i) => !gone.has(i) && l.layer![i] === layer && a.cells.some(c => l.topo.nor[c] === f))), seen = (i: number) => !l.need![i].some(k => !gone.has(k)) && l.arrows[i].cells.some(c => cam.includes(l.topo.nor[c]));
      const a = plan(l, gone, layer, seq[turn % seq.length], row, 1, seen, faces, r);
      if (a?.ids.length) {
        const all = new Set(a.ids.flatMap(i => before(l, gone, i, 99)!)); locks++;
        assert.ok(all.size <= ([...all].some(i => crosses(l, i)) ? 2 : MOST), `${id} 要拆 ${all.size} 支`); assert.ok([...all].every(seen), `${id} 要拆的有看不到的`); assert.ok(!a.shield && !a.level, `${id} 限時又不能碰`);
        for (const i of a.ids) for (const j of before(l, gone, i, 99)!) { assert.ok(clears(l, gone).free.has(j), `${id} 順序走不通`); gone.add(j); }
      }
      if (a?.level) l = a.level; for (let k = 0; k < 4; k++) { const f = [...clears(l, gone).free]; if (f.length) gone.add(f[Math.floor(r() * f.length)]); else assert.equal(gone.size, l.arrows.length, `${id} 卡死`); }
    }
  }
  assert.ok(locks > 700, String(locks));
});

test('難度曲線：每一級都比上一級緊，但沒有突然的牆', () => {
  for (let k = 1; k < ROWS.length; k++) for (const [what, of] of [['時限', (n: number) => (x: typeof ROWS[0]) => x.see + x.per * n], ['出招間隔', () => (x: typeof ROWS[0]) => x.rest]] as const) for (const n of [1, 2, 3]) {
    const q = of(n)(ROWS[k]) / of(n)(ROWS[k - 1]); assert.ok(q < 1 && q >= 0.7, `${what} 第 ${k} 級放 ${n} 支只剩 ${q.toFixed(2)}`);
  }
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

const ALL = (BOSS_IDS.flatMap(x => [x, `${x}_r`]) as (keyof typeof SONGS)[]).filter(k => k in SONGS);
test('核心戰後段：輕鬆與普通不會比開頭密太多，音樂與段落不動', () => {
  for (const id of ALL) for (const lv of [1, 2]) {
    const raw = chart(id, SONGS[id] as unknown as Tune, Sound.prototype, lv, 2), c = duelChart(id, SONGS[id] as unknown as Tune, Sound.prototype, lv, 2), all = spans(c), base = rate(c, all[0].a, all[0].z);
    assert.deepEqual(c.blocks, raw.blocks); assert.deepEqual(c.lead, raw.lead); assert.equal(c.len, raw.len); assert.ok(c.notes.every(n => raw.notes.some(x => x.s === n.s && x.lane === n.lane)), '只抽音，不多放'); assert.ok(c.notes.at(-1)!.last);
    for (const { id: b, a, z } of all) { const q = rate(c, a, z) / Math.max(base, FLOOR[lv]); assert.ok(q <= 1.34, `${id} ${lv} ${b} 是開頭的 ${q.toFixed(2)} 倍`); if (b !== 'break') assert.ok(rate(c, a, z) / base > 0.75, `${id} ${lv} ${b} 太空 ${q.toFixed(2)}`); }
  }
});

test('核心戰：每失敗一次只會更容易，最後一定過得去', () => {
  for (const id of ALL) for (let lv = 0; lv < LEVELS.length; lv++) {
    const L = lv > 3 ? 3 : 2, make = (f: number) => duelChart(id, SONGS[id] as unknown as Tune, Sound.prototype, lv, L, f); let was = make(0);
    for (let f = 1; f <= 2 * SAFE; f++) { const c = make(f), a = was.level, b = c.level; assert.ok(b.ok >= a.ok && b.fine >= a.fine && b.ring >= a.ring && b.heal >= a.heal && b.fall >= a.fall, `${id} ${lv} 第 ${f} 次`); assert.ok(c.notes.length <= was.notes.length, `${id} ${lv} 第 ${f} 次變多`); assert.ok(help(lv, f) >= help(lv, f - 1)); was = c; }
    assert.ok(was.level.safe, '幫到滿級不會再被震開'); assert.ok(!make(0).level.safe); if (lv === 1 || lv === 2) assert.ok(make(1).level.ok > make(0).level.ok, '第一次失敗就變寬');
  }
  for (const heal of [2, 5]) for (let k = 1; k < 9; k++) assert.ok(regrown(heal, k) <= regrown(heal, k - 1) && regrown(heal, k) >= 3);
});
test('核心戰：滑鼠一隻手指按得過來；困難的急促連點有上限；第一次被震開就開始幫忙', () => {
  for (const id of ALL) for (const lv of [2, 3, 4]) { const L = lv > 3 ? 3 : 2, make = (f: number, solo: boolean) => duelChart(id, SONGS[id] as unknown as Tune, Sound.prototype, lv, L, f, solo);
    const quick = (c: ReturnType<typeof make>) => { const h = c.notes.filter(n => !n.extra && !n.last); return h.filter((n, i) => i && (n.s - h[i - 1].s) * c.six < QUICK).length; };
    assert.ok(quick(make(0, true)) <= 2, `${id} ${lv} 滑鼠 ${quick(make(0, true))}`); if (lv === 3) assert.ok(quick(make(0, false)) <= 20, `${id} ${quick(make(0, false))}`); }
  for (const lv of [1, 2, 3, 4, 5]) assert.ok(help(lv, 1) === 1);
});
test('核心戰：煉獄的音明顯比極限多，但手按得過來；被震開一次就退回極限的份量', () => {
  for (const id of ALL) for (const solo of [false, true]) {
    const make = (lv: number, f = 0) => duelChart(id, SONGS[id] as unknown as Tune, Sound.prototype, lv, 3, f, solo), top = make(5), was = make(4), main = top.notes.filter(n => !n.extra && !n.last), T = top.level, name = `${id} ${solo ? '滑鼠' : '兩手'}`;
    assert.ok(top.notes.length >= was.notes.length * (solo ? 1.03 : 1.08), `${name} ${was.notes.length} → ${top.notes.length}`); assert.ok(make(5, 1).notes.length <= was.notes.length + 2, `${name} 被震開後 ${make(5, 1).notes.length}`);
    const peak = (l: typeof main, s: number) => l.filter(x => x.s >= s && (x.s - s) * top.six < 1 - 1e-6).length, old = was.notes.filter(n => !n.extra && !n.last), most = Math.max(...old.map(n => peak(old, n.s)));
    main.forEach((n, i) => {
      assert.ok(top.cells[n.s].lead || top.cells[n.s].hit, `${name} 第 ${n.s} 格沒聲音`); const w = peak(main, n.s); assert.ok(w <= Math.max(solo ? 8 : 10, most), `${name} 一秒 ${w} 個`);
      const next = main.slice(i + 1).find(x => solo || x.twin !== undefined || n.twin !== undefined || (x.lane < 2) === (n.lane < 2)); if (next) assert.ok((next.s - endOf(n)) * top.six >= Math.min(T.hand, solo ? QUICK : 1) - 0.02 || was.notes.some(x => x.s === n.s) && was.notes.some(x => x.s === next.s), `${name} 第 ${n.s} 格之後同一隻手太趕`);
    });
    const all = spans(top), first = rate(top, all[0].a, all[0].z), end = all[all.length - 1]; assert.ok(rate(top, end.a, end.z) <= Math.max(FLOOR[5], first) * 1.7, `${name} 後段是開頭的 ${(rate(top, end.a, end.z) / first).toFixed(2)} 倍`);
  }
});
