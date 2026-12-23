// 外觀檢視頁：直接驅動 Stage，用固定時步產生可重現的畫面，再拼成一張對照圖。配合 tools/look.cjs 使用。
import { Stage } from '../src/render/scene.ts';
import { generate, type Level } from '../src/core/gen.ts';
import { makeSpec, MOD } from '../src/core/levels.ts';
import { backRay, tailDir } from '../src/core/topo.ts';
import { THEMES } from '../src/themes.ts';
import { SKINS } from '../src/skins.ts';

const canvas = document.querySelector<HTMLCanvasElement>('#c')!;
const size = (w: number, h: number) => { canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; };
size(390, 390);
const stage = new Stage(canvas);
stage.setInsets(0, 0); // 只看方塊
const levels = new Map<string, Level>();
const level = (n: number, mods = 0, seed = 7) => {
  const k = `${n}-${mods}-${seed}`; let l = levels.get(k);
  if (!l) { const x = (n - 3) / 5; l = generate({ ...makeSpec('cube', x, seed, mods), shape: { kind: 'box', a: n, b: n, c: n }, turns: mods & 4 ? 9 : 0 }); levels.set(k, l); }
  return l;
};
let theme = THEMES[0];
/** 推進 t 秒；最後一步一定有畫面 */
const run = (t: number, dt = 1 / 60) => { for (; t > 1e-6; t -= dt) { if (t <= dt * 1.5) stage.poke(0.1); stage.frame(Math.min(t, dt)); } };
/** 目前畫面連同主題底色 */
const snap = (w: number, h: number, crop?: [number, number, number, number]) => {
  stage.poke(0.2); stage.frame(1e-5);
  const o = document.createElement('canvas'); o.width = w; o.height = h; const g = o.getContext('2d')!;
  const b = g.createLinearGradient(0, 0, 0, h); b.addColorStop(0, theme.bg[0]); b.addColorStop(1, theme.bg[1]); g.fillStyle = b; g.fillRect(0, 0, w, h);
  const [x, y, cw, ch] = crop ?? [0, 0, 1, 1], W = canvas.width, H = canvas.height;
  g.drawImage(canvas, x * W, y * H, cw * W, ch * H, 0, 0, w, h);
  return o;
};
const grid = (cs: HTMLCanvasElement[], cols: number) => {
  const w = cs[0].width, h = cs[0].height, o = document.createElement('canvas'); o.width = w * cols; o.height = h * Math.ceil(cs.length / cols);
  const g = o.getContext('2d')!; cs.forEach((c, i) => g.drawImage(c, (i % cols) * w, Math.floor(i / cols) * h)); return o.toDataURL('image/png');
};
const setup = (th: string, skin: string, l: Level, gone = new Set<number>()) => {
  theme = THEMES.find(t => t.id === th)!; stage.setTheme(theme); stage.setSkin(skin); stage.load(l, gone); run(1.3, 1 / 60);
};
Object.assign(window, { stage, level, run, snap, grid, setup, size, THEMES, SKINS, MOD, backRay, tailDir });
/** 盤面查詢：可直接起飛的、以及會撞到別人的 */
const scan = (l: Level, gone = new Set<number>()) => {
  const occ = new Map<number, number>(); l.arrows.forEach((a, i) => { if (!gone.has(i)) a.cells.forEach(c => occ.set(c, i)); });
  const seen = (i: number) => stage.project(l.arrows[i].cells.at(-1)!).front, hits = l.rays.map((r, i) => { const k = r.findIndex(c => occ.has(c) && occ.get(c) !== i); return { i, k, by: k < 0 ? -1 : occ.get(r[k])! }; }).filter(h => !gone.has(h.i) && seen(h.i));
  return { free: hits.filter(h => h.k < 0).map(h => h.i), hit: hits.filter(h => h.k >= 0 && seen(h.by)) };
};
Object.assign(window, { scan });
