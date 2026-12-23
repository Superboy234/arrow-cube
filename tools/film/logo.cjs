// 片名：用箭排成「箭頭方塊」。每支箭是一條折線，最後一點是箭尖；座標以字為單位，一個字 22 格寬、21 格高。
// 影片用 draw() 畫進場動畫，主視覺把 strokes() 交給 hero.py 做成立體的。
(function (root) {
  const W = 22, GAP = 4.2;
  /** 各語言的片名與排法：one 橫式、two 直式與分享圖。要加語言就在這裡加一行，再到 GLYPHS 補字形 */
  const NAMES = { zh: { one: ['箭頭方塊'], two: ['箭頭', '方塊'], k: 1, k2: 1, fat: 1 }, en: { one: ['ARROW', 'CUBE'], two: ['ARROW', 'CUBE'], k: 0.88, k2: 0.52, fat: 1.65 } };
  // [顏色, 折線, 有沒有箭頭]
  const GLYPHS = {
    箭: [[0, [[4.3, 0], [1.4, 4.6]]], [1, [[3, 2.2], [9.6, 2.2]]], [1, [[6.2, 2.2], [7.2, 5]]], [0, [[14.6, 0], [11.8, 4.6]]], [3, [[13.3, 2.2], [21.4, 2.2]], 1], [3, [[16.8, 2.2], [17.8, 5]]],
      [2, [[6.4, 6], [7.6, 8.2]]], [2, [[15.6, 6], [14.4, 8.2]]], [2, [[0.4, 9]  , [21.8, 9]], 1],
      [4, [[2.8, 21], [2.8, 11.8], [10.2, 11.8], [10.2, 20.8], [6.2, 20.8]], 1], [4, [[2.8, 14.7], [10.2, 14.7]]], [4, [[2.8, 17.6], [10.2, 17.6]]], [0, [[14.4, 12], [14.4, 17.6]]], [1, [[19.8, 11.4], [19.8, 20.8], [14.6, 20.8]], 1]],
    頭: [[1, [[0.4, 1.4], [9.6, 1.4]]], [0, [[2, 5], [8, 5], [8, 11], [2, 11], [2, 5]]], [3, [[3, 13.2], [3.8, 16]]], [3, [[7, 13.2], [6.2, 16]]], [2, [[0.2, 19], [10.2, 19]], 1],
      [4, [[11.6, 1.4], [22, 1.4]], 1], [4, [[17, 1.4], [16, 5]]], [2, [[12.6, 5], [20.6, 5], [20.6, 16], [12.6, 16], [12.6, 5]]], [2, [[12.6, 8.7], [20.6, 8.7]]], [2, [[12.6, 12.3], [20.6, 12.3]]], [3, [[14.8, 16], [12.2, 21]], 1], [0, [[18.4, 16], [21.4, 21]], 1]],
    方: [[3, [[11, 0], [11, 5]]], [2, [[0.6, 5], [21.6, 5]], 1], [0, [[9, 5], [9, 11.5], [2.4, 21]], 1], [4, [[9, 10.6], [18, 10.6], [18, 20.6], [12.4, 20.6]], 1]],
    塊: [[0, [[0.4, 7.4], [7.4, 7.4]]], [0, [[3.9, 1.6], [3.9, 17.4]]], [3, [[0, 19], [8, 16.6]], 1], [2, [[14.8, 0], [13.2, 3.4]]], [2, [[10, 3.6], [20.4, 3.6], [20.4, 11.8], [10, 11.8], [10, 3.6]]], [2, [[10, 7.7], [20.4, 7.7]]], [2, [[15.2, 3.6], [15.2, 11.8]]],
      [4, [[12.8, 11.8], [12.8, 15], [9, 21]], 1], [1, [[16, 11.8], [16, 20.6], [22, 20.6], [22, 16.6]], 1], [3, [[20.4, 13.4], [18.4, 17.2], [20, 17.2]]]],
  };
  /** 比 22 格窄的字 */
  const WIDE = { A: 15, R: 14.4, O: 16, W: 19, C: 14.4, U: 15, B: 15, E: 14.4 };
  Object.assign(GLYPHS, {
    A: [[0, [[0.4, 21], [7.5, 0.4], [14.6, 21]], 1], [3, [[3.6, 14], [11.4, 14]]]],
    R: [[1, [[1, 21], [1, 1], [13, 1], [13, 10.6], [1, 10.6]]], [2, [[6.4, 10.6], [13.8, 21]], 1]],
    O: [[2, [[1, 10], [1, 1], [15, 1], [15, 20], [1, 20], [1, 12.6]], 1]],
    W: [[4, [[0, 1], [4.8, 20.4], [9.5, 6.6], [14.2, 20.4], [19, 0.4]], 1]],
    C: [[3, [[13.6, 1], [1, 1], [1, 20], [14.4, 20]], 1]],
    U: [[1, [[1, 0.6], [1, 20], [14, 20], [14, 0.4]], 1]],
    B: [[0, [[1, 10.4], [1, 1], [12, 1], [12, 10.4], [1, 10.4]]], [0, [[1, 10.4], [1, 20], [14, 20], [14, 10.4], [10, 10.4]]]],
    E: [[4, [[13.4, 1], [1, 1], [1, 20], [14.4, 20]], 1], [3, [[1, 10.5], [12.2, 10.5]], 1]],
  });
  /** 轉角磨圓，回傳密集的點 */
  function smooth(p, r = 1) {
    const out = [p[0]], shut = p.length > 3 && p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1], to = (a, b, d) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [a[0] + (b[0] - a[0]) * d / l, a[1] + (b[1] - a[1]) * d / l]; };
    for (let i = 1; i < p.length - 1; i++) { const l = Math.min(Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]), Math.hypot(p[i][0] - p[i + 1][0], p[i][1] - p[i + 1][1])) / 2, d = Math.min(r, l), a = to(p[i], p[i - 1], d), b = to(p[i], p[i + 1], d); for (let k = 0; k <= 8; k++) { const u = k / 8, v = 1 - u; out.push([v * v * a[0] + 2 * u * v * p[i][0] + u * u * b[0], v * v * a[1] + 2 * u * v * p[i][1] + u * u * b[1]]); } }
    void shut; out.push(p[p.length - 1]); return out;
  }
  /** 全部的箭：{ c 顏色, p 折線, head }。rows 可以把四個字排成一行或兩行 */
  function strokes(rows = ['箭頭方塊'], gap = GAP) {
    const o = [], wide = c => WIDE[c] ?? W, len = r => [...r].reduce((a, c) => a + wide(c) + gap, -gap), w = Math.max(...rows.map(len)), line = rows.some(r => /[A-Z]/.test(r)) ? 27 : 21 + gap; let n = 0;
    rows.forEach((row, y) => { let x = (w - len(row)) / 2; for (const ch of row) { GLYPHS[ch].forEach(([c, p, h], k) => o.push({ c: row[row.indexOf(ch)] === ch && y === 0 && n > 0 && row[n - 1] === ch ? (c + 2) % 5 : c, /* 連續兩個一樣的字母換個顏色 */ head: !!h, ch: n, k, p: smooth(p.map(q => [q[0] + x, q[1] + y * line])) })); x += wide(ch) + gap; n++; } });
    return { list: o, w, h: (rows.length - 1) * line + 21 };
  }
  /** 箭身粗、箭頭長、箭頭半寬；筆畫少的字可以粗一點 */
  const size = fat => [1.45 * fat, 2.7 * fat ** 0.8, 1.75 * fat ** 0.85];
  /** 畫片名。t 是進場後的秒數：每支箭從自己的來向飛進來，卡在筆畫上 */
  function draw(g, { x, y, size: px, t = 99, colors, rows, gap, fat = 1 }) {
    const { list, w, h } = strokes(rows, gap), k = px, [T, HL, HW] = size(fat); g.save(); g.translate(x - w * k / 2, y - h * k / 2); g.scale(k, k); g.lineCap = g.lineJoin = 'round';
    list.forEach((s, i) => {
      const at = 0.04 * ((i * 7) % list.length) * 0.55, u = Math.max(0, Math.min(1, (t - at) / 0.62)); if (!u) return; const e = 1 - (1 - u) ** 3.2, p = s.p;
      // 起點往後接一段直線當跑道
      const q = p[1], d = Math.hypot(p[0][0] - q[0], p[0][1] - q[1]), dir = [(p[0][0] - q[0]) / d, (p[0][1] - q[1]) / d], RUN = 95, full = [[p[0][0] + dir[0] * RUN, p[0][1] + dir[1] * RUN], ...p], L = [0]; for (let n = 1; n < full.length; n++) L.push(L[n - 1] + Math.hypot(full[n][0] - full[n - 1][0], full[n][1] - full[n - 1][1]));
      const len = L[L.length - 1] - RUN, end = RUN * e + len, tip = end, a = end - len, pos = v => { let n = 1; while (n < full.length - 1 && L[n] < v) n++; const f = (v - L[n - 1]) / (L[n] - L[n - 1] || 1); return [full[n - 1][0] + (full[n][0] - full[n - 1][0]) * f, full[n - 1][1] + (full[n][1] - full[n - 1][1]) * f]; };
      const stop = s.head ? tip - HL * 0.7 : tip, body = () => { g.beginPath(); const b = pos(a); g.moveTo(...b); for (let n = 0; n < full.length; n++) if (L[n] > a && L[n] < stop) g.lineTo(...full[n]); g.lineTo(...pos(stop)); }, tp = pos(tip), bk = pos(tip - 0.6), ang = Math.atan2(tp[1] - bk[1], tp[0] - bk[0]);
      const head = (grow, dx = 0, dy = 0) => { if (!s.head) return; g.save(); g.translate(tp[0] + dx, tp[1] + dy); g.rotate(ang); g.beginPath(); g.moveTo(-0.35 + grow, 0); g.lineTo(-HL, HW + grow * 0.6); g.lineTo(-HL, -HW - grow * 0.6); g.closePath(); g.lineWidth = 0.7; g.stroke(); g.fill(); g.restore(); };
      const c = colors[s.c]; g.globalAlpha = Math.min(1, u * 5);
      g.save(); g.translate(0.14, 0.34); g.strokeStyle = g.fillStyle = 'rgba(0,0,0,.45)'; g.lineWidth = T; body(); g.stroke(); head(0); g.restore(); // 影子
      g.strokeStyle = g.fillStyle = shade(c, -0.3); g.lineWidth = T; body(); g.stroke(); head(0);
      g.save(); g.translate(-0.07, -0.12); g.strokeStyle = g.fillStyle = c; g.lineWidth = T * 0.8; body(); g.stroke(); head(-0.12); g.restore();
      g.save(); g.translate(-0.16, -0.28); g.strokeStyle = shade(c, 0.55); g.globalAlpha *= 0.75; g.lineWidth = T * 0.2; body(); g.stroke(); g.restore(); // 釉光
      if (u > 0.55 && u < 1) { g.globalAlpha = (1 - u) * 1.6; g.strokeStyle = '#fff'; g.lineWidth = T * 0.7; body(); g.stroke(); } g.globalAlpha = 1;
    });
    g.restore();
  }
  function shade(h, k) { const f = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).map(v => Math.round(k < 0 ? v * (1 + k) : v + (255 - v) * k)); return `rgb(${f})`; }
  const api = { NAMES, size, strokes, draw, HARBOR: ['#ffbe33', '#4fabff', '#f5f2e6', '#ff8658', '#4fd6a4'], LAIR: ['#ffb43d', '#7fdcff', '#f6ede2', '#ff8f6b', '#c6a2ff'] }; if (typeof module !== 'undefined') module.exports = api; else root.LOGO = api;
})(typeof window === 'undefined' ? globalThis : window);
