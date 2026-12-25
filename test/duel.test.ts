// 核心戰的判定：漏掉一個滑之後，準時的下一個滑要算給自己，不能被前一個吃掉。
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOSS_IDS, SONGS, Sound } from '../src/audio.ts';
import { duelChart } from '../src/core/duel.ts';
import type { Tune } from '../src/core/chart.ts';

let NOW = 0; const G = globalThis as unknown as Record<string, unknown>;
const ctx = new Proxy({}, { get: (_, k) => k === 'measureText' ? () => ({ width: 1 }) : () => new Proxy({}, { get: () => () => 0 }), set: () => true });
G.ResizeObserver = class { observe() {} }; G.addEventListener = () => {}; G.innerWidth = 390; G.innerHeight = 844; G.devicePixelRatio = 1; G.localStorage ??= { getItem: () => null, setItem() {} };
G.document = { createElement: () => ({ getContext: () => ctx, style: {} }), documentElement: { style: {} } }; Object.defineProperty(performance, 'now', { value: () => NOW });
const { Duel } = await import('../src/rhythm.ts');
const DIR: Record<string, [number, number]> = { R: [1, 0], L: [-1, 0], U: [0, -1], D: [0, 1] };

test('漏掉一個滑，準時的下一個照樣算', () => {
  let tried = 0;
  for (const id of BOSS_IDS) for (const lv of [2, 3, 4]) {
    const c = duelChart(id, SONGS[id] as unknown as Tune, Sound.prototype, lv, lv > 3 ? 3 : 2, 0, false), all = c.notes.filter(n => n.kind === 'swipe' && !n.last && n.twin === undefined);
    const near = all.slice(1).map((z, i) => [all[i], z] as const).filter(([a, z]) => (z.s - a.s) * c.six < 0.4).slice(0, 4);
    for (const [a, z] of near) for (const early of [0.05, 0.09]) {
      tried++; NOW = 0; const got: number[] = [], T0 = 3000, no = () => {};
      const io = { place: () => ({ lead: 0, body: (NOW - T0) / 1000 / c.six }), go: no, core: () => ({ x: 195, y: 360, r: 60 }), hit: (_: string, __: boolean, n: { s: number }) => { got.push(n.s); }, land: no, miss: no, lash: no, scene: no, block: no, finish: no, taught: no, beat: no };
      const d = new Duel({ getContext: () => ctx, width: 0, height: 0, style: {}, clientWidth: 390, clientHeight: 844 } as never, io as never) as unknown as { start: (...a: unknown[]) => void; draw: () => void; learn: () => void; W: number; H: number; frame: (p: number) => void; down: (...a: number[]) => void; move: (...a: number[]) => void };
      d.start({ ...c, notes: [a, z, c.notes.at(-1)], len: z.s + 16 }, { ink: '#fff', soft: '#888', accent: '#0ff', bad: '#f00', arrows: ['#f00', '#0f0', '#00f', '#ff0', '#0ff'], form: 0, next: 1 }, { from: 0, teach: false, zen: false, calm: false }); d.draw = d.learn = no; d.W = 390; d.H = 844;
      const t = z.s * c.six, x = z.lane < 2 ? 90 : 300, [dx, dy] = DIR[z.dir!], ev = [{ t: t - early, f: () => d.down(1, x, 650, NOW) }, ...[1, 2, 3, 4, 5].map(k => ({ t: t - 0.03 + 0.012 * k, f: () => d.move(1, x + dx * 10 * k, 650 + dy * 10 * k, NOW) }))];
      for (let s = -1, i = 0; s < t + 0.6; s += 1 / 60) { while (i < ev.length && ev[i].t <= s) { NOW = T0 + ev[i].t * 1000; ev[i++].f(); } NOW = T0 + s * 1000; d.frame(NOW); }
      assert.ok(got.includes(z.s), `${id} ${lv} 提早 ${early}：第 ${z.s} 格沒算到，算到 ${got}`); assert.ok(!got.includes(a.s));
    }
  }
  assert.ok(tried > 40, String(tried));
});

test('手機的拇指：滑得短、點的時候手指滾掉一點，都不會被判漏', () => {
  let seed = 7; const R = () => (seed = seed * 48271 % 2147483647) / 2147483647, N = () => Math.sqrt(-2 * Math.log(R())) * Math.cos(6.2832 * R());
  /** flick：滑多長；roll：點的時候最多滾多遠（像素）。每個音都在 0.018 秒左右的誤差內，回傳漏了幾成的滑、幾成的點 */
  const play = (lv: number, flick: number, roll: number) => {
    const sum = { swipe: 0, tap: 0 }, lost = { swipe: 0, tap: 0 };
    for (const id of BOSS_IDS.slice(0, 5)) {
      const c = duelChart(id, SONGS[id] as unknown as Tune, Sound.prototype, lv, 2, 0, false), T0 = 3000, no = () => {}; NOW = 0;
      const io = { place: () => ({ lead: 0, body: (NOW - T0) / 1000 / c.six }), go: no, core: () => ({ x: 195, y: 360, r: 60 }), hit: no, land: no, miss: no, lash: no, scene: no, block: no, finish: no, taught: no, beat: no };
      const d = new Duel({ getContext: () => ctx, width: 0, height: 0, style: {}, clientWidth: 390, clientHeight: 844 } as never, io as never) as unknown as { start: (...a: unknown[]) => void; draw: () => void; slip: (l: number, n: { kind: 'swipe' | 'tap' | 'hold' }) => void; W: number; H: number; frame: (p: number) => void; down: (...a: number[]) => void; move: (...a: number[]) => void; up: (...a: number[]) => void };
      const notes = c.notes.filter(n => !n.extra && n.kind !== 'hold' && n.twin === undefined); d.start({ ...c, notes: [...notes, ...c.notes.filter(n => n.last)] }, { ink: '#fff', soft: '#888', accent: '#0ff', bad: '#f00', arrows: ['#f00', '#0f0', '#00f', '#ff0', '#0ff'], form: 0, next: 1 }, { from: 0, teach: false, zen: true, calm: false }); d.draw = no; d.W = 390; d.H = 844;
      const slip = d.slip.bind(d); d.slip = (l, n) => { if (n.kind !== 'hold') lost[n.kind]++; slip(l, n); };
      const ev: { t: number; f: () => void }[] = []; let k = 0;
      for (const n of notes) {
        if (n.kind === 'hold') continue; sum[n.kind]++; const p = ++k, x = n.lane < 2 ? 100 : 290, swipe = n.kind === 'swipe', t = n.s * c.six + N() * 0.018 - (swipe ? 0.04 : 0), a = swipe ? Math.atan2(DIR[n.dir!][1], DIR[n.dir!][0]) + N() * 0.26 : R() * 6.28, far = swipe ? flick : R() * roll, sec = swipe ? 0.09 : 0.06;
        ev.push({ t, f: () => d.down(p, x, 640, NOW) }); for (let i = 1; i < 13; i++) ev.push({ t: t + sec * i / 12, f: () => d.move(p, x + Math.cos(a) * far * i / 12, 640 + Math.sin(a) * far * i / 12, NOW) }); ev.push({ t: t + sec + 0.01, f: () => d.up(p, NOW) });
      }
      ev.sort((a, b) => a.t - b.t); for (let s = -1, i = 0; s < c.len * c.six - 0.2; s += 1 / 60) { while (i < ev.length && ev[i].t <= s) { NOW = T0 + ev[i].t * 1000; ev[i++].f(); } NOW = T0 + s * 1000; d.frame(NOW); }
    }
    return { swipe: lost.swipe / sum.swipe, tap: lost.tap / sum.tap };
  };
  for (const lv of [2, 4, 5]) for (const [flick, roll] of [[15, 8], [20, 14], [60, 40]]) { const v = play(lv, flick, roll), at = `第 ${lv} 級，滑 ${flick}、滾 ${roll}：滑漏 ${(v.swipe * 100).toFixed(1)}%、點漏 ${(v.tap * 100).toFixed(1)}%`; assert.ok(v.swipe < 0.04 && v.tap < 0.02, at); }
});
