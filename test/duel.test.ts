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
