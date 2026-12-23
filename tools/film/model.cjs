// 把一局的箭與方塊做成模型（JSON），給 hero.py 打光算圖。
// 只讀關卡、軌道、配色與箭的尺寸，自己長出網格，所以遊戲怎麼改繪圖都不影響這裡。
const fs = require('node:fs'), { open } = require('./shoot.cjs');
/** fly：[飛行方向, 飛了幾格]，依序挑能走的箭 */
async function model(b, url, { ref, theme, fly = [] }, out) {
  const p = await open(b, url, theme, { w: 800, h: 800, s: 1 });
  const m = await p.evaluate(async ({ ref, theme, fly }) => {
    FILM.SHOTS.push({ id: 'x', at: 0, to: 9, ref, hud: '', plain: [0.05, 0.05], theme }); await film.open('x', 'wide'); film.mute = true;
    const [{ Track }, { SKINS }, { THEMES }] = await Promise.all(['/src/render/track.ts', '/src/skins.ts', '/src/themes.ts'].map(f => import(f)));
    const L = game.g.level, k = SKINS[0], th = THEMES.find(t => t.id === theme), shift = new Map(), TIP = 0.37, TAIL = -0.17;
    const lin = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const dirOf = i => { const r = [...L.arrows[i].cells, ...L.rays[i]], a = L.topo.pos[r[r.length - 1]], z = L.topo.pos[r[r.length - 2]] ?? a; return a.map((v, j) => Math.sign(Math.round((v - z[j]) * 2))).join(); };
    for (const [dir, d] of fly) { const i = FILM.H.left().filter(i => game.isFree(i) && dirOf(i) === dir).sort((a, b) => L.arrows[b].cells.length - L.arrows[a].cells.length)[0]; if (i !== undefined) { game.fire(i); shift.set(i, d); } }
    const pos = [], col = [], idx = [];
    // 箭頭輪廓：圓角三角形往內縮，先倒角再隆起到中脊（與遊戲同一套尺寸）
    const { hw, hl, hh, r, barb, w: W, h: HH, box } = k, rn = r * 0.8, nose = hl - rn, sl = Math.PI / 2 - Math.atan2(nose - r, hw - r), rim = [];
    const arc = (c, a0, a1, q) => { for (let i = 0; i <= 12; i++) { const a = a0 + (a1 - a0) * i / 12; rim.push([c, Math.cos(a), Math.sin(a), q]); } };
    arc([r, hw - r], Math.PI, sl, r); arc([nose, 0], sl, -sl, rn); arc([r, r - hw], -sl, -Math.PI, r);
    const rings = [], am = 1.08, cm = Math.cos(am), sm = Math.sin(am), h1 = hh * k.bevel, bend = q => q[0] - barb * Math.abs(q[1]) / hw;
    for (let q = 0; q <= 8; q++) { const a = q / 8 * am; rings.push(rim.map(([c, x, y, rad]) => { const d = q === 8 ? 0 : rad * ((Math.cos(a) - cm) / (1 - cm)) ** box, p = [c[0] + x * d, c[1] + y * d]; return [bend(p), p[1], h1 * (Math.sin(a) / sm) ** box]; })); }
    for (let q = 1; q <= 8; q++) { const u = q / 8; rings.push(rim.map(([c]) => { const p = [c[0] + (c[0] * 0.55 + hl * 0.18 - c[0]) * u, c[1] * (1 - u)]; return [bend(p), p[1], h1 + (hh - h1) * (1 - (1 - u) ** 2)]; })); }
    L.arrows.forEach((a, i) => {
      if (game.g.gone.has(i) && !shift.has(i)) return;
      const t = new Track(L.topo, a.cells, a.dir, L.rays[i]), sh = shift.get(i) ?? 0, c = lin(th.arrows[a.color]), f = { p: [0, 0, 0], t: [0, 0, 0], n: [0, 0, 0] };
      const put = (s, x, y) => { t.at(s + sh, f); const { p, t: d, n } = f, bx = [d[1] * n[2] - d[2] * n[1], d[2] * n[0] - d[0] * n[2], d[0] * n[1] - d[1] * n[0]]; const lift = y + 0.012 + Math.max(0, s + sh - t.exit) ** 2 * 0.012; for (let j = 0; j < 3; j++) pos.push(+(p[j] + bx[j] * x + n[j] * lift).toFixed(4)); col.push(...c); };
      const grid = (n, w, base, close) => { for (let r = 0; r < n - 1; r++) for (let j = 0; j < w - (close ? 0 : 1); j++) { const a = base + r * w + j, b = base + r * w + (j + 1) % w; idx.push([a, b, b + w, a + w]); } };
      const tip = t.body + TIP, end = tip - hl + 0.06, S = [], C = 9; // 箭身：截面沿軌道掃過去，兩端收成圓頭
      for (let q = 0; q < C; q++) { const a = (q + 0.05) / C * Math.PI / 2; S.push([TAIL + W * (1 - Math.cos(a)), Math.sin(a)]); }
      const n = Math.ceil((end - TAIL - W) / 0.045); for (let q = 0; q <= n; q++) S.push([TAIL + W + (end - TAIL - W) * q / n, 1]);
      for (let q = 1; q <= C; q++) { const a = q / C * Math.PI / 2; S.push([end + W * Math.sin(a) * 0.98, Math.max(0.02, Math.cos(a))]); }
      let base = pos.length / 3; const K = 25;
      for (const [s, g] of S) for (let j = 0; j < K; j++) { const a = j / (K - 1) * Math.PI, co = Math.cos(a), si = Math.sin(a); put(s, Math.sign(co) * Math.abs(co) ** box * W * g, si ** box * HH * g); }
      grid(S.length, K, base, true); // 連底面一起封起來
      base = pos.length / 3; for (const R of rings) for (const [z, x, y] of R) put(tip - hl + z, x, y); grid(rings.length, rim.length, base, true);
      idx.push(rim.map((_, j) => base + rim.length - 1 - j));
    });
    return { pos, col, idx, size: L.spec.nest ?? [L.spec.shape.a] };
  }, { ref, theme, fly });
  await p.context().close(); fs.writeFileSync(out, JSON.stringify(m)); return m;
}
module.exports = { model };
