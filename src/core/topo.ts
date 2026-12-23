// 盤面拓撲。平面與長方體表面共用同一套「格子 + 方向 → 下一格 + 方向」的表，
// 所以生成器、求解器、動畫都不需要知道自己在平面還是立方體上。

export type V3 = [number, number, number];

/** 方向索引：+x -x +y -y +z -z；d ^ 1 為反向，d >> 1 為軸。 */
export const DIRS: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];

export type Shape =
  | { kind: 'flat'; w: number; h: number; mask?: string }
  | { kind: 'box'; a: number; b: number; c: number };

export interface Topo {
  shape: Shape;
  count: number;
  pos: V3[];
  /** 每格所在面的法線方向索引 */
  nor: number[];
  /** false = 圖形關卡的空洞：箭可以飛越，但不會放東西 */
  solid: boolean[];
  /** next[cell*6+dir] = cell*8+dir，或 -1 表示離開盤面 */
  next: Int32Array;
  solidCount: number;
  /** 彎道：-1 無；0／1 為兩種 Truchet 磚（兩段四分之一圓弧），進來的箭一律轉 90° */
  bend: Int8Array;
  /** 巢狀方塊每格屬於哪一層，0 為最外層；一般盤面沒有 */
  lay?: number[];
  /** 翻稜關開著的口：從哪一格往哪個方向（格*6+方向）翻得過去。沒列到的稜，箭就直接飛走 */
  gate?: Set<number>;
}

export type MaskFn = (x: number, y: number) => boolean;

/** walled：箭身不能跨過稜線，每一面各自獨立 */
export function makeTopo(shape: Shape, mask?: MaskFn, walled = false): Topo {
  const pos: V3[] = [], nor: number[] = [], solid: boolean[] = [];
  if (shape.kind === 'flat') {
    const { w, h } = shape;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      pos.push([x - (w - 1) / 2, (h - 1) / 2 - y, 0]);
      nor.push(4);
      solid.push(!mask || mask(((x + 0.5) / w) * 2 - 1, 1 - ((y + 0.5) / h) * 2));
    }
    const next = new Int32Array(w * h * 6).fill(-1);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (x + 1 < w) next[i * 6] = (i + 1) * 8;
      if (x > 0) next[i * 6 + 1] = (i - 1) * 8 + 1;
      if (y > 0) next[i * 6 + 2] = (i - w) * 8 + 2;
      if (y + 1 < h) next[i * 6 + 3] = (i + w) * 8 + 3;
    }
    return { shape, count: w * h, pos, nor, solid, next, solidCount: solid.filter(Boolean).length, bend: new Int8Array(w * h).fill(-1) };
  }

  const dim: V3 = [shape.a, shape.b, shape.c];
  const at = new Map<string, number>();
  const key = (p: V3, n: number) => `${p[0]},${p[1]},${p[2]},${n}`;
  for (let n = 0; n < 6; n++) {
    const ax = n >> 1, u = (ax + 1) % 3, v = (ax + 2) % 3;
    for (let i = 0; i < dim[u]; i++) for (let j = 0; j < dim[v]; j++) {
      const p: V3 = [0, 0, 0];
      p[ax] = (n & 1 ? -1 : 1) * dim[ax] / 2;
      p[u] = i - (dim[u] - 1) / 2;
      p[v] = j - (dim[v] - 1) / 2;
      at.set(key(p, n), pos.length);
      pos.push(p); nor.push(n); solid.push(true);
    }
  }
  const next = new Int32Array(pos.length * 6).fill(-1);
  for (let c = 0; c < pos.length; c++) {
    const n = nor[c], nax = n >> 1;
    for (let d = 0; d < 6; d++) {
      const ax = d >> 1;
      if (ax === nax) continue;
      const s = d & 1 ? -1 : 1;
      const q: V3 = [...pos[c]];
      q[ax] += s;
      if (Math.abs(q[ax]) < dim[ax] / 2) {
        next[c * 6 + d] = at.get(key(q, n))! * 8 + d;
      } else if (!walled) {
        // 翻過稜線：新面的法線就是原本的前進方向，前進方向變成「往下」
        q[ax] = s * dim[ax] / 2;
        q[nax] = (n & 1 ? -1 : 1) * (dim[nax] / 2 - 0.5);
        next[c * 6 + d] = at.get(key(q, d))! * 8 + (n ^ 1);
      }
    }
  }
  return { shape, count: pos.length, pos, nor, solid, next, solidCount: pos.length, bend: new Int8Array(pos.length).fill(-1) };
}

/** 前進一格並套用彎道；回傳 cell*8+dir，-1 為離開盤面 */
export function step(t: Topo, cell: number, dir: number): number {
  const e = t.next[cell * 6 + dir];
  if (e < 0) return e;
  const c = e >> 3, k = t.bend[c];
  if (k < 0) return e;
  // 磚 0：+u↔+v；磚 1：+u↔−v
  const d = e & 7, u = ((t.nor[c] >> 1) + 1) % 3, v = (u + 1) % 3;
  return c * 8 + ((d >> 1 === u ? v : u) * 2 + ((d & 1) ^ k));
}

/**
 * 箭頭從 cell 朝 dir 出發會經過的格子（不含自己）。wrap = 起飛前可翻過幾條稜。
 * 彎道可能把路線繞回自己走過的格子，這種路線視為無效，回傳 null。
 */
export function ray(t: Topo, cell: number, dir: number, wrap: number): number[] | null {
  const out: number[] = [], seen = new Set([cell]);
  let c = cell, d = dir, w = wrap;
  for (;;) {
    const e = step(t, c, d);
    if (e < 0) return out;
    const nc = e >> 3;
    if (t.nor[nc] !== t.nor[c] && (w-- <= 0 || (t.gate && !t.gate.has(c * 6 + d)))) return out;
    if (seen.has(nc)) return null;
    c = nc; d = e & 7;
    out.push(c); seen.add(c);
  }
}

/** 箭尾朝外的方向，也就是「掉頭」時起飛的方向 */
export function tailDir(t: Topo, cells: number[]): number {
  for (let d = 0; d < 6; d++) { const e = t.next[cells[1] * 6 + d]; if (e >= 0 && e >> 3 === cells[0]) return e & 7; }
  return -1;
}
/** 掉頭後的路線；會繞回或撞到自己時為 null */
export function backRay(t: Topo, cells: number[], wrap: number): number[] | null {
  const r = ray(t, cells[0], tailDir(t, cells), wrap);
  return r && !r.some(c => cells.includes(c)) ? r : null;
}
