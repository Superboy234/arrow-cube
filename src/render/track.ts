// 箭的行進軌道：把「格子路徑」變成可用弧長取樣的平滑曲線。
// 面內轉彎與翻過稜線都用圓角處理，差別只在法線要不要跟著轉。

import { DIRS, step, type Topo, type V3 } from '../core/topo.ts';

/** 稜線圓角與面內圓角；格中心到稜線只有 0.5，兩者相加不得超過 */
export const EDGE = 0.21, TURN = 0.29;

interface Seg {
  s: number; len: number;
  p: V3; t: V3; n: V3; r: number;
  /** 弧段才有：轉向後的切線與法線 */
  t2?: V3; n2?: V3;
}
export interface Frame { p: V3; t: V3; n: V3 }

const add = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const same = (a: V3, b: V3) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

export class Track {
  segs: Seg[] = [];
  /** 靜止時箭頭所在格中心的弧長 */
  body = 0;
  /** 每個前方格子中心的弧長 */
  ahead: number[] = [];
  /** 離開盤面的弧長 */
  exit = 0;

  constructor(t: Topo, cells: number[], dir: number, path: number[]) {
    const all = [...cells, ...path];
    // 節點：格中心 + 稜線點；nOut 為離開該節點後的法線
    const pts: { p: V3; n: V3; cell: number }[] = [];
    all.forEach((c, i) => {
      const n = DIRS[t.nor[c]];
      if (i) {
        const q = all[i - 1];
        if (t.nor[q] !== t.nor[c]) pts.push({ p: add(t.pos[q], n, 0.5), n, cell: -1 });
      }
      pts.push({ p: t.pos[c], n, cell: i });
    });
    let last = dir;
    for (let i = 0, c = cells[cells.length - 1]; i < path.length; i++) { const e = step(t, c, last); c = e >> 3; last = e & 7; }

    let s = 0, from = pts[0].p, n = pts[0].n;
    const at: number[] = [0];
    for (let i = 1; i < pts.length; i++) {
      const cur = pts[i], len = dist(pts[i - 1].p, cur.p);
      const dirIn = add([0, 0, 0], [cur.p[0] - pts[i - 1].p[0], cur.p[1] - pts[i - 1].p[1], cur.p[2] - pts[i - 1].p[2]], 1 / len);
      const nx = pts[i + 1];
      const l2 = nx ? dist(cur.p, nx.p) : 1;
      const dirOut: V3 = nx ? add([0, 0, 0], [nx.p[0] - cur.p[0], nx.p[1] - cur.p[1], nx.p[2] - cur.p[2]], 1 / l2) : DIRS[last];
      if (same(dirIn, dirOut)) {
        const l = dist(from, cur.p);
        this.segs.push({ s, len: l, p: from, t: dirIn, n, r: 0 });
        s += l; from = cur.p;
        if (cur.cell >= 0) at[cur.cell] = s;
      } else {
        const r = cur.cell < 0 ? EDGE : TURN, a = add(cur.p, dirIn, -r), l = dist(from, a);
        this.segs.push({ s, len: l, p: from, t: dirIn, n, r: 0 });
        s += l;
        const arc = r * Math.PI / 2;
        this.segs.push({ s, len: arc, p: a, t: dirIn, n, r, t2: dirOut, n2: cur.n });
        if (cur.cell >= 0) at[cur.cell] = s + arc / 2;
        s += arc; from = add(cur.p, dirOut, r); n = cur.n;
      }
    }
    this.body = at[cells.length - 1];
    this.ahead = path.map((_, i) => at[cells.length + i]);
    this.segs.push({ s, len: 1e6, p: from, t: DIRS[last], n, r: 0 });
    this.exit = s + 0.5;
  }

  at(s: number, o: Frame): Frame {
    let i = 0;
    while (i < this.segs.length - 1 && s > this.segs[i].s + this.segs[i].len) i++;
    const g = this.segs[i], u = s - g.s;
    if (g.t2) {
      const a = Math.min(u / g.r, Math.PI / 2), c = Math.cos(a), k = Math.sin(a);
      const flip = g.n2 !== g.n && !same(g.n2!, g.n);
      for (let j = 0; j < 3; j++) {
        o.p[j] = g.p[j] + g.t[j] * g.r * k + g.t2[j] * g.r * (1 - c);
        o.t[j] = g.t[j] * c + g.t2[j] * k;
        o.n[j] = flip ? g.n[j] * c + g.n2![j] * k : g.n[j];
      }
    } else for (let j = 0; j < 3; j++) { o.p[j] = g.p[j] + g.t[j] * u; o.t[j] = g.t[j]; o.n[j] = g.n[j]; }
    return o;
  }
}
