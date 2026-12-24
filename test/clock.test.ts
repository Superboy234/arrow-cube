// 譜面時鐘：聲音那邊再怎麼跳，畫面都不能瞬移，也不能倒退
import test from 'node:test';
import assert from 'node:assert/strict';
import { Follow } from '../src/core/clock.ts';

/** 以 fps 跑 secs 秒；heard 回傳那一刻聽到第幾秒 */
function play(fps: number, secs: number, heard: (t: number) => number) {
  const c = new Follow(), out: number[] = []; for (let i = 0; i < fps * secs; i++) { const t = 100 + i / fps, asked = t + (i % 3) * 0.012; out.push(c.step(heard(asked), asked, t)); } return out;
}
const steps = (a: number[]) => a.slice(1).map((x, i) => x - a[i]);

test('音訊時鐘一塊一塊跳、延遲忽大忽小，譜面照樣平順', () => {
  for (const fps of [22, 60]) {
    const a = play(fps, 12, t => Math.floor((t - 100) / 0.04) * 0.04 + (Math.floor(t * 3) % 2 ? 0.07 : 0)), d = steps(a);
    assert.ok(Math.max(...d) < 1.16 / fps && Math.min(...d) > 0.84 / fps, `${fps}: ${Math.min(...d)} ${Math.max(...d)}`); assert.ok(Math.abs(a[a.length - 1] - 12) < 0.12);
  }
});
test('聲音慢了十分之一秒，兩秒內追上，不會倒退', () => {
  const a = play(22, 6, t => t - 100 - (t > 102 ? 0.1 : 0)); assert.ok(Math.min(...steps(a)) > 0); assert.ok(Math.abs(a[Math.floor(22 * 4)] - 3.9) < 0.03, String(a[88]));
});
test('真的換了位置還是會跳過去', () => { const a = play(60, 5, t => t - 100 + (t > 102 ? 8 : 0)); assert.ok(Math.abs(a[a.length - 1] - 13) < 0.05); });
