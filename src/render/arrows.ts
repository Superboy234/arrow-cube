// 箭的繪製，形狀全部交給顯示晶片算。
// 靜止的箭：開局時把頂點烘好，之後只靠一張小貼圖（每支箭幾個數字）改縮放、顏色與狀態。
// 動起來的箭：大家共用一份樣板，頂點著色器照「軌道貼圖」把每一圈擺到位置上。
// 所以不管幾支箭同時在動，每幀都只上傳幾 KB，不用重算頂點。
import {
  BackSide, BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, DynamicDrawUsage, FloatType, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, RGBAFormat, ShaderMaterial, Vector3, type Object3D,
} from 'three';
import { SKINS, type Skin } from '../skins.ts';
import type { Theme } from '../themes.ts';
import type { V3 } from '../core/topo.ts';
import type { Track, Frame } from './track.ts';

/** 箭尖、箭尾相對格中心的位置 */
export const TIP = 0.37, TAIL = -0.17;
export const COLOR_OUT = '\n#include <colorspace_fragment>\n';

const K = 13;                  // 箭身每圈頂點數
const CAP = 6;                 // 尾端與前端圓頭各幾圈
const STEP = 10;               // 每個直角圓弧分幾段

// ── 箭頭造型：把圓角三角形往內縮成一圈圈，先倒角，再緩緩隆起到中脊 ──
const ARC = 9, SIDE = 2, LOOP = ARC * 3 + SIDE * 2 + 2, RINGS = 10, HV = LOOP * RINGS;
interface HeadShape { z: Float32Array; x: Float32Array; y: Float32Array; n: Float32Array }
type P2 = [number, number];
function headShape(k: Skin): HeadShape {
  const { hw, hl, hh, r, barb } = k, core: P2[] = [], nrm: P2[] = [], rad: number[] = [];
  // 箭尖圓角比兩翼小一些，方向才銳利
  const rn = r * 0.8, W: P2[] = [[r, hw - r], [r, r - hw]], N: P2 = [hl - rn, 0];
  const s = Math.PI / 2 - Math.atan2(N[0] - r, hw - r); // 斜邊外法線與前進方向的夾角
  const mix = (a: P2, b: P2, u: number): P2 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  const put = (c: P2, a: number, q: number) => { core.push(c); nrm.push([Math.cos(a), Math.sin(a)]); rad.push(q); };
  const arc = (c: P2, a0: number, a1: number, q: number) => { for (let i = 0; i < ARC; i++) put(c, a0 + (a1 - a0) * i / (ARC - 1), q); };
  put([r, 0], Math.PI, r);
  arc(W[0], Math.PI, s, r);
  for (let i = 1; i <= SIDE; i++) put(mix(W[0], N, i / (SIDE + 1)), s, r + (rn - r) * i / (SIDE + 1));
  arc(N, s, -s, rn);
  for (let i = 1; i <= SIDE; i++) put(mix(N, W[1], i / (SIDE + 1)), -s, rn + (r - rn) * i / (SIDE + 1));
  arc(W[1], -s, -Math.PI, r);
  put([r, 0], -Math.PI, r);
  const z = new Float32Array(HV), x = new Float32Array(HV), y = new Float32Array(HV), n = new Float32Array(HV * 3);
  // 圓潤款的倒角收在 62 度，斜率直接接上隆起的曲面，中間才不會有一道摺痕
  const TOP = k.facet ? 2 : 4, h1 = hh * k.bevel, B = RINGS - 1 - TOP, am = k.facet ? Math.PI / 2 : 1.08, cm = k.facet ? 0 : Math.cos(am), sm = Math.sin(am);
  for (let q = 0; q < RINGS; q++) for (let i = 0; i < LOOP; i++) {
    const v = q * LOOP + i, c = core[i], m = nrm[i];
    let p: P2;
    if (q <= B) {
      const a = (q / B) * am, d = q === B ? 0 : rad[i] * ((Math.cos(a) - cm) / (1 - cm)) ** k.box;
      p = [c[0] + m[0] * d, c[1] + m[1] * d]; y[v] = h1 * (Math.sin(a) / sm) ** k.box;
    } else {
      const u = (q - B) / TOP;
      // 折面款：兩個平整斜面，脊線從後緣降到箭尖；其餘：圓潤隆起
      if (k.facet) { p = mix(c, [c[0], 0], u); y[v] = h1 + (hh - h1) * u * (1 - (c[0] - r) / (N[0] - r)); }
      else { p = mix(c, [c[0] * 0.55 + hl * 0.18, 0], u); y[v] = h1 + (hh - h1) * (1 - (1 - u) ** 2); }
    }
    z[v] = p[0] - barb * Math.abs(p[1]) / hw; x[v] = p[1];
  }
  // 平滑法線：同一位置的頂點合併計算
  const acc = new Map<string, number[]>(), at = (v: number) => {
    const key = `${z[v].toFixed(4)},${Math.abs(x[v]) < 1e-5 ? 0 : x[v].toFixed(4)},${y[v].toFixed(4)}`;
    let o = acc.get(key); if (!o) acc.set(key, o = [0, 0, 0]); return o;
  };
  for (let q = 0; q < HEAD.length; q += 3) {
    const a = HEAD[q], b = HEAD[q + 1], c = HEAD[q + 2];
    const ax = x[b] - x[a], ay = y[b] - y[a], az = z[b] - z[a], bx = x[c] - x[a], by = y[c] - y[a], bz = z[c] - z[a];
    const f = [az * by - ay * bz, ax * bz - az * bx, ay * bx - ax * by];
    for (const v of [a, b, c]) { const o = at(v); for (let j = 0; j < 3; j++) o[j] += f[j]; }
  }
  for (let v = 0; v < HV; v++) {
    // 貼地那圈一律朝外，陰影與外框靠它往外推
    const o = v < LOOP ? [nrm[v][1], 0.05, nrm[v][0]] : at(v), l = (Math.hypot(o[0], o[1], o[2]) || 1) * (o[1] < 0 ? -1 : 1);
    for (let j = 0; j < 3; j++) n[v * 3 + j] = o[j] / l;
  }
  return { z, x, y, n };
}
/** 相鄰兩圈之間的三角形；cols 是要用到的欄 */
function strip(cols: number[]) { return cols.slice(1).flatMap((j, k) => { const i = cols[k]; return [i, K + i, j, j, K + i, K + j]; }); }
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const HEAD: number[] = [], HEAD_LOW: number[] = [];
for (let q = 0; q < RINGS - 1; q++) for (let i = 0; i < LOOP - 1; i++) { const a = q * LOOP + i, b = a + LOOP; HEAD.push(a, a + 1, b, a + 1, b + 1, b); }
// 影子是壓平的：中間的頂點都在同一個平面上，只留輪廓那兩圈與中脊，畫出來一模一樣
for (const [q, w] of [[0, 1], [1, RINGS - 1]]) for (let i = 0; i < LOOP - 1; i++) { const a = q * LOOP + i, b = w * LOOP + i; HEAD_LOW.push(a, a + 1, b, a + 1, b + 1, b); }
const RING = strip(range(K)), RING_LOW = strip([0, 1, K - 2, K - 1]), RING_FORK = strip([0, 1, (K - 1) / 2, K - 2, K - 1]); // 燕尾多一欄中線

// ── 樣板：一種箭樣式的截面。每個頂點 8 個數：橫向、高、往前、橫向 -1..1、法線、影子濃淡 ──
const RV = 8;
interface Mould { skin: Skin; head: HeadShape; tail: Float32Array[]; tailAt: number[]; mid: Float32Array; front: Float32Array[]; frontAt: number[]; a0: number; low: number[] }
function mould(skin: Skin): Mould {
  const { w: W, h: H, box, notch } = skin;
  const ring = (f: number, nz: number, soft: number, nv = 0) => {
    const o = new Float32Array(K * RV);
    for (let j = 0; j < K; j++) {
      const a = (j / (K - 1)) * Math.PI, c = Math.cos(a), q = Math.sin(a), ac = Math.abs(c), rim = j === 0 || j === K - 1;
      const nx = Math.sign(c) * ac ** (2 - box) / W, ny = q ** (2 - box) / H + (rim ? 0 : 0.3), l = Math.hypot(nx, ny), e = Math.sqrt(1 - nz * nz);
      o.set([Math.sign(c) * ac ** box * W * f, q ** box * H * f, nv * (1 - ac), c, nx / l * e, ny / l * e, nz, rim ? 0 : soft], j * RV);
    }
    return o;
  };
  const tail: Float32Array[] = [], tailAt: number[] = [], front: Float32Array[] = [], frontAt: number[] = [];
  for (let r = 0; r < CAP; r++) {
    if (notch) { const v = Math.max(0, 1 - r / (CAP - 1)); tail.push(ring(r ? 1 : 0.999, r ? 0 : -0.7, r ? 1 : 0, notch * v)); tailAt.push(notch * (1 - v)); }
    else { const a = ((r + 0.02) / CAP) * Math.PI / 2; tail.push(ring(Math.sin(a), -Math.cos(a), r ? 1 : 0)); tailAt.push(W * (1 - Math.cos(a))); }
    const a = ((r + 1) / CAP) * Math.PI / 2; front.push(ring(Math.max(0.01, Math.cos(a)), Math.sin(a), r === CAP - 1 ? 0 : 1)); frontAt.push(W * Math.sin(a));
  }
  return { skin, head: headShape(skin), tail, tailAt, mid: ring(1, 0, 1), front, frontAt, a0: notch || W, low: notch ? RING_FORK : RING_LOW };
}

// ── 著色器 ──
const PT = 6; // 參數貼圖每支箭幾格
/**
 * 參數貼圖（每支箭一列）：
 *   0 縮放、強調（正為選取、負為阻擋）、是否由靜止那批畫、橫移
 *   1 顏色、失誤　2 上鎖、記號、淡出、箭頭大小　3 被撞的位移、軌道位移
 *   4 軌道起點、最後一節、尾端與箭頭所在的節　5 箭身長、離面處、第一個圓弧刻度、圓弧數
 * 軌道貼圖：每節兩格，圓弧起點與弧長；前進方向、轉向後方向、法線（-1 為翻稜）、半徑
 */
const HEADER = /* glsl */`
attribute vec4 aO; attribute vec4 aQ; attribute vec4 aN; attribute vec3 aT; attribute vec4 aS; attribute float aId;
uniform highp sampler2D uPar; uniform highp sampler2D uPath; uniform int uMove; uniform vec2 uSk;
vec3 gP, gN, gT; vec4 gU, gS, gC, gF; float gH, gK, gE; bool gOff; // gE：離最近的翻稜多遠，貼著是 1、一格半外是 0。 位置、法線、前進方向、面法線與影子濃度、（弧長、橫向、影子濃淡、身 0..1 頭 1..2）、顏色與強調、狀態、離面高度、縮放
vec3 fP, fT, fN; float fE;
vec3 axis(float k){ float a = floor(k * 0.5); return vec3(equal(vec3(a), vec3(0.0, 1.0, 2.0))) * (1.0 + 4.0 * a - 2.0 * k); }
vec4 node(int j, int k){ j = j * 2 + k; return texelFetch(uPath, ivec2(j & 255, j >> 8), 0); }
// s 離第 j 節的翻稜多遠；那一節不是翻稜就當作很遠
float gap(int j, float s){ if (node(j, 1).z >= 0.0) return 9.0; float a = node(j, 0).w; return max(0.0, max(a - s, s - a - node(j, 1).w * 1.5707963268)); }
// 軌道上弧長 s 處的位置與方向；j 為不會超過的節，往後找到真正那一節
void at(float s, int j, int last){
  vec4 a = node(j, 0);
  for (int k = 0; k < 8; k++) { if (j >= last) break; vec4 b = node(j + 1, 0); if (b.w > s) break; a = b; j++; }
  vec4 d = node(j, 1); vec3 t = axis(d.x), v = axis(d.y); float r = d.w, u = s - a.w, L = r * 1.5707963268;
  fE = min(j > 0 ? gap(j - 1, s) : 9.0, min(gap(j, s), j < last ? gap(j + 1, s) : 9.0));
  bool fold = d.z < 0.0; vec3 n = fold ? -v : axis(d.z);
  if (r > 0.0 && u < L) { float c = cos(u / r), k = sin(u / r); fP = a.xyz + r * (t * k + v * (1.0 - c)); fT = t * c + v * k; fN = fold ? n * c + t * k : n; }
  else { fP = a.xyz + r * (t + v) + v * (u - L); fT = v; fN = fold ? t : n; }
}
void arrow(){
  int id = int((uMove > 0 ? aId : aS.w * 32767.0) + 0.5);
  vec4 A = texelFetch(uPar, ivec2(0, id), 0); gOff = uMove == 0 && A.z < 0.5;
  gP = gT = vec3(0.0); gN = vec3(0.0, 0.0, 1.0); gU = gS = gC = gF = vec4(0.0); gH = gE = 0.0; gK = A.x; if (gOff) return;
  vec4 B = texelFetch(uPar, ivec2(1, id), 0), C = texelFetch(uPar, ivec2(2, id), 0); float hs = C.w;
  if (uMove == 0) {
    gP = position + aO.xyz * A.x + aN.xyz * 0.012; gN = aQ.xyz; gT = aT; gU = vec4(aN.xyz, aO.w); gH = dot(aO.xyz, aN.xyz) * A.x + 0.012; gE = aN.w;
    gS = vec4(aS.x * 32.0, aS.y, aQ.w, aS.z * 2.0); hs = 1.0;
  } else {
    vec4 D = texelFetch(uPar, ivec2(3, id), 0), E = texelFetch(uPar, ivec2(4, id), 0), F = texelFetch(uPar, ivec2(5, id), 0);
    int type = int(position.x + 0.5), n0 = int(E.x + 0.5), last = n0 + int(E.y + 0.5), ja = n0 + int(E.z + 0.5), jb = n0 + int(E.w + 0.5), arcs = int(F.w + 0.5), j = jb;
    float tip = F.x + ${TIP}, base = tip - uSk.x, end = base + 0.06 + (F.x - (${TAIL}) - base - 0.06) * (1.0 - hs), s, k = A.x, u;
    if (type == 3) { s = tip - uSk.x * 0.55 + (position.y - uSk.x * 0.45) * hs; k *= hs; u = max(1.01, 1.0 + position.y / uSk.x); }
    else {
      if (type == 0) { s = ${TAIL} + position.y; j = ja; }
      else if (type == 1) s = end + position.y;
      else {
        // 截面只在圓弧上加密，而且固定在軌道上，移動時輪廓才不會抖
        int r = int(position.y + 0.5); float b = end + D.w, q;
        if (r == 0) { q = ${TAIL} + uSk.y + D.w; j = ja; }
        else {
          int m = int(F.z + 0.5) + r - 1, e = m - arcs * ${STEP + 1};
          if (e < 0) { j = n0 + 1 + m / ${STEP + 1}; q = node(j, 0).w + node(j, 1).w * 1.5707963268 * float(m % ${STEP + 1}) / ${STEP}.0; }
          else { j = last; q = F.y - 0.2 + (e < 5 ? 0.3 * float(e) : 1.2 + 0.9 * float(e - 4)); }
          if (q >= b) { q = b; j = jb; }
        }
        s = q - D.w;
      }
      u = clamp((s - (${TAIL})) / (base - (${TAIL})), 0.0, 1.0);
    }
    at(s + D.w, j, last);
    float over = s + D.w - F.y; k *= max(0.0, 1.0 - max(0.0, over) / 20.0);
    vec3 bi = cross(fT, fN); float up = max(0.0, over);
    gH = aO.y * k + 0.012 + up * up * 0.012; // 離面後微微上揚
    gP = fP + bi * (aO.x * k + A.w) + fN * gH + fT * position.z * k + D.xyz - fN * dot(D.xyz, fN); // 被撞的位移只留在面內
    gN = bi * aQ.x + fN * aQ.y + fT * aQ.z; gT = fT; gE = max(0.0, 1.0 - fE / 1.5);
    gU = vec4(fN, max(0.0, 1.0 - max(0.0, over + 0.2) * 1.1)); // 離開面之後沒有影子
    gS = vec4(s - (${TAIL}), aO.z, aQ.w, u);
  }
  // 尾深頭淺，方向一眼可辨
  float v = gS.w > 1.001 ? 0.85 + 0.2 * (gS.w - 1.0) : 0.75 * gS.w;
  gC = vec4(B.rgb * (1.0 + (0.18 * v - 0.14) * hs), A.y); gF = vec4(B.a, C.xyz);
}
`;
const OUT = 'if (gOff) { gl_Position = vec4(0.0, 0.0, 9.0, 1.0); return; }';
const arrowMat = () => new ShaderMaterial({
  side: DoubleSide,
  uniforms: { uSkin: { value: 0 }, uFaceC: { value: new Color() }, uLock: { value: new Color() }, uLight: { value: new Vector3() }, uGlint: { value: new Vector3(-0.24, 0.56, 0.80).normalize() }, uHalf: { value: 0 } },
  vertexShader: HEADER + /* glsl */`
    uniform vec3 uGlint; varying vec3 vL; vec3 ease(vec3 v){ return normalize(v * abs(v) + 1e-6); }
    varying vec3 vC; varying vec3 vN; varying float vG; varying float vH; varying vec4 vS; varying vec4 vF; varying vec3 vP; varying vec3 vT; varying vec4 vU; varying vec4 vO;
    void main(){
      arrow(); vC = gC.rgb; vG = gC.a; vH = gH; vS = gS; vF = gF;
      vN = normalize(normalMatrix * gN); vT = normalMatrix * gT; vU = vec4(normalMatrix * gU.xyz, gU.w);
      vO = vec4(gP, gE);
      vec4 mv = modelViewMatrix * vec4(gP, 1.0); vP = mv.xyz; ${OUT}
      // 高光在截面上的位置（橫向、朝外、沿管身）。照真正的方向算，直的一接上圓弧就突然開始轉，反光會折一角；平方過的方向進彎、出彎都是慢慢來
      vec3 T = normalize(normalMatrix * ease(gT)), U = normalize(normalMatrix * ease(gU.xyz)), H = normalize(uGlint + normalize(-vP)); vL = vec3(dot(H, cross(T, U)), dot(H, U), 0.08 * dot(H, T));
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uLight; uniform vec3 uFaceC; uniform vec3 uLock; uniform int uSkin; uniform float uHalf;
    varying vec3 vC; varying vec3 vN; varying float vG; varying float vH; varying vec4 vS; varying vec4 vF; varying vec3 vP; varying vec3 vT; varying vec4 vU; varying vec4 vO; varying vec3 vL; uniform mat4 modelViewMatrix;
    void main(){
      // 箭管底部沒有封口，所以兩面都要畫；但面朝鏡頭時，管子內側整片被外側蓋住，光影不必算。輪廓邊上會露出零星的取樣點，照算
      vec3 look = normalize(-vP); float face = dot(normalize(vU.xyz), look);
      if (!gl_FrontFacing && face > 0.1 && abs(dot(vN, look)) > 0.3) { gl_FragColor = vec4(sqrt(vC) * 0.88, 1.0); return; }
      vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
      vec3 base = vC;
      float s = vS.x, x = vS.y, u = vS.w, e = fwidth(s) + 0.004;
      bool head = u > 1.001;
      float len = s / max(min(u, 1.0), 0.001), scar = 0.0, along = 0.0, front = 0.0, lk = 0.0;

      // 上鎖：褪成石色、打斜紋；解鎖時顏色從尾端流回來
      if (vF.y > 0.0) {
        along = head ? 0.72 + 0.28 * (u - 1.0) : 0.72 * u; front = (1.0 - vF.y) * 1.3 - 0.15;
        lk = smoothstep(front - 0.02, front + 0.1, along + 0.0001);
      }
      float dk = dot(base, vec3(0.2126, 0.7152, 0.0722));
      // 失誤過：尾端一截燒黑加一道裂痕，其餘保留原色
      if (vF.x > 0.0) {
        float jag = abs(fract(x * 1.1 + 0.2) - 0.5) * 0.17;
        scar = vF.x * (1.0 - smoothstep(0.38 - e, 0.38 + e, s + jag));
        float crack = head ? 0.0 : vF.x * (1.0 - smoothstep(0.014, 0.014 + e * 1.4, abs(s + jag - 0.50)));
        base = mix(base, dk < 0.09 ? mix(base, vec3(0.62, 0.6, 0.6), 0.45) : base * 0.26, max(scar, crack * 0.85));
      }

      float back = uHalf > 0.0 ? smoothstep(0.02, -0.20, face) * smoothstep(0.2, 0.9, vU.w) : 0.0, veil = 1.0;
      // 背面的箭伸出方塊輪廓的那一截，視線沒有穿過殼。別的箭要淡掉，不然像沿著邊緣掛了一圈色屑；剛從正面翻過稜線的那支連著正面，照樣是實心的，往後才慢慢淡
      if (back > 0.0) {
        float k = length(modelViewMatrix[0].xyz); vec3 eye = -(transpose(mat3(modelViewMatrix)) * modelViewMatrix[3].xyz) / (k * k), vD = vO.xyz - eye, a = (-uHalf - eye) / vD, b = (uHalf - eye) / vD, near = min(a, b), far = max(a, b);
        veil = smoothstep(0.0, 0.45, (min(min(far.x, min(far.y, far.z)), 1.0) - max(near.x, max(near.y, near.z))) * length(vD)); back *= 1.0 - (1.0 - veil) * smoothstep(0.10, 0.60, vO.w);
      }
      bool plain = back >= 1.0 && uSkin != 1; // 隔著殼看的背面只留底色，光影不用算
      float d = 0.0, nz = 0.0, nh = 0.0, ground = 0.0, neck = 0.0, ao = 0.0, shade = 0.0;
      if (!plain || vF.y > 0.0 || vF.z > 0.5) {
        d = dot(n, uLight); nz = clamp(n.z, 0.0, 1.0);
        nh = max(dot(n, normalize(uLight + vec3(0.0, 0.0, 1.0))), 0.0);
        ground = smoothstep(0.0, 0.085, vH); neck = smoothstep(0.0, 0.13, head ? 1.0 : max(0.0, len - s));
        ao = mix(0.76, 1.0, ground) * mix(0.76, 1.0, neck);  // 貼地處與箭頭底下壓暗
        shade = 0.80 + 0.27 * smoothstep(-0.35, 1.0, d);
      }
      vec3 sky = mix(vec3(1.0), base, 0.35), c;
      if (plain) c = base;
      else if (uSkin == 1 && vF.z < 2.5) { // 糖果：斜紋糖衣
        float w = fract((s + x * 0.075) / 0.36), aw = e / 0.36;
        float st = head ? 0.0 : smoothstep(0.52 - aw, 0.52 + aw, w) * (1.0 - smoothstep(1.0 - 2.0 * aw, 1.0, w));
        base = mix(base, dk > 0.62 ? base * 0.72 : mix(base, vec3(1.0), 0.72), st * (1.0 - scar));
        c = base * shade * ao + sky * (smoothstep(0.972, 0.99, nh) * 0.5 + pow(nh, 18.0) * 0.10);
      } else if (uSkin == 2 && vF.z < 2.5) { // 摺紙：真實折面
        vec3 f = normalize(cross(dFdx(vP), dFdy(vP))); f *= sign(f.z);
        float t = smoothstep(-0.1, 1.0, dot(head ? f : n, uLight));
        c = base * (0.62 + 0.46 * t) * mix(0.8, 1.0, smoothstep(0.0, 0.03, vH)) * mix(0.7, 1.0, neck);
        c = mix(c, c * 1.12 + 0.02, (1.0 - smoothstep(0.0, 0.05 + fwidth(x), abs(x))) * 0.6);
      } else if (uSkin == 3 || vF.z > 2.5) { // 金屬；金箭一律用這個材質：天地反射加亮倒角
        float h = n.y * 0.75 - n.x * 0.35;
        float env = 0.42 + 0.34 * smoothstep(-0.25, 0.1, h) + 0.42 * smoothstep(0.32, 0.62, h) - 0.22 * smoothstep(0.7, 0.95, h);
        c = base * env * ao * 1.12 + mix(base, vec3(1.0), 0.65) * (pow(nh, 40.0) * 0.55 + smoothstep(0.55, 0.9, h) * (1.0 - nz) * 0.35);
      } else if (uSkin == 4) { // 琉璃：芯深邊亮、底部聚光
        c = mix(max(base * 1.12 - dk * 0.12, 0.0) * 0.60, base * 1.12 + 0.04, smoothstep(0.95, 0.2, nz) * 0.85 + 0.12) * mix(0.85, 1.0, neck);
        c += base * smoothstep(0.1, 0.9, 0.55 - d) * 0.35 * (1.0 - ground * 0.5);
        c += vec3(1.0) * (smoothstep(0.965, 0.985, nh) * 0.75 + pow(nh, 9.0) * 0.12);
      } else {                 // 圓潤：釉面。影面往更飽和走而不是變灰，高光沿著管身走
        vec3 T = normalize(vT), U = normalize(vU.xyz); float nv = clamp(dot(n, look), 0.0, 1.0);
        float crown = head ? smoothstep(0.130, 0.172, vH) : 0.0;                 // 箭頭頂面的兩塊斜板收成一個圓枕
        vec3 g = normalize(mix(n, U, 0.35 * crown));
        float na = max(dot(vec3(dot(g, cross(T, U)), dot(g, U), dot(g, T)), normalize(vL)), 0.0); // 沿管身那一項只留一點，朝哪個方向的箭都有同一條高光
        float form = smoothstep(-0.45, 0.95, dot(g, uLight)) * mix(0.80, 1.0, smoothstep(0.0, 0.60, nv));
        c = mix(pow(base, vec3(1.32)) * 0.80, base * 1.05, form) * ao;
        vec3 tone = mix(vec3(1.0), base / max(max(base.r, base.g), max(base.b, 0.02)), dk < 0.10 ? 0.60 : 0.30);
        c += tone * (0.32 + 0.68 * sqrt(dk)) * (smoothstep(0.962, 0.992, na) * 0.17 + pow(na, 14.0) * 0.07) * (1.0 - 0.65 * crown) * smoothstep(0.25, 0.65, nv) * (head ? 1.0 : smoothstep(0.08, 0.40, s)); // 尾端淡掉，不在圓頭前面切斷
      }
      // 隔著殼看的背面只留底色，高光碎點不會透過來搶戲
      c = mix(c, base, back);
      if (lk > 0.0) {
        float w = fract((s + x * 0.11) / 0.26), aw = e / 0.26, st = smoothstep(0.5 - aw, 0.5 + aw, w) * (1.0 - smoothstep(1.0 - 2.0 * aw, 1.0, w));
        vec3 l = mix(uLock, vC, 0.14) * (0.72 + 0.34 * smoothstep(-0.3, 1.0, d)) * ao * (head ? 1.12 : mix(1.08, 0.66, st));
        c = mix(c, l, lk);
        if (vF.y < 1.0) c = mix(c, vec3(1.0), exp(-pow((along - front) * 9.0, 2.0)) * 0.75);
      }
      // 帶鑰匙：箭身中段一枚金環
      if (vF.z > 0.5 && vF.z < 1.5 && !head) {
        float k = abs(s - len * 0.5);
        c = mix(c, vec3(0.10, 0.05, 0.01), (1.0 - smoothstep(0.115, 0.115 + e, k)) * 0.9);
        c = mix(c, vec3(1.0, 0.62, 0.10) * (0.55 + 0.55 * smoothstep(-0.2, 0.9, d)) + vec3(0.8, 0.7, 0.5) * smoothstep(0.93, 0.985, nh), 1.0 - smoothstep(0.075, 0.075 + e, k));
      }
      // 連動：箭身中段兩圈細環。平常只說「這支有伴」，伴是誰等碰到才連線
      if (vF.z > 1.5 && vF.z < 2.5 && !head) {
        float k = abs(abs(s - len * 0.5) - 0.105);
        c = mix(c, vec3(0.03, 0.05, 0.08), (1.0 - smoothstep(0.072, 0.072 + e, k)) * 0.8);
        c = mix(c, vec3(1.0) * (0.74 + 0.30 * smoothstep(-0.2, 0.9, d)), 1.0 - smoothstep(0.045, 0.045 + e, k));
      }
      c = mix(c, uFaceC, vF.w * 0.7);
      c = mix(c, c * 1.12 + mix(vC, vec3(1.0), 0.5) * 0.16, vG < 0.0 ? -vG * 0.45 : vG);
      float al = mix(1.0, mix(0.22, 1.0, veil), back);
      gl_FragColor = vec4(c, 1.0);${COLOR_OUT}
      gl_FragColor *= al;
    }`,
});
// 影子：同一份幾何壓平到面上，最外圈往外推成柔邊；被強調時變成外框
const shadowMat = () => new ShaderMaterial({
  uniforms: { uCol: { value: new Color() }, uA: { value: 0.3 }, uTint: { value: new Vector3() }, uGlow: { value: new Color() }, uBad: { value: new Color() } },
  vertexShader: HEADER + /* glsl */`
    varying vec3 vC; varying float vE; varying float vA; varying float vG;
    void main(){
      arrow(); vC = gC.rgb; vG = gC.a; float g = min(1.0, abs(vG) * 1.6);
      vE = gS.z; vA = gU.w * (1.0 - 0.6 * gF.w) * smoothstep(0.05, 0.7, gK); ${OUT} // 箭縮著的時候影子也淡掉
      vec3 o = gN - gU.xyz * dot(gN, gU.xyz); float ol = length(o); o = ol > 0.01 ? o / ol : vec3(0.0);
      vec3 p = gP - gU.xyz * (gH - 0.012 - 0.006 * g) + o * (1.0 - gS.z) * mix(0.12, 0.075, g);
      vec3 up = normalize(normalMatrix * gU.xyz);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vec3 l = vec3(0.35, -0.8, 0.0); l -= up * dot(l, up);
      mv.xyz += l * (1.0 - g) * 0.06 * length(modelViewMatrix[0].xyz);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uCol; uniform float uA; uniform vec3 uTint; uniform vec3 uGlow; uniform vec3 uBad;
    varying vec3 vC; varying float vE; varying float vA; varying float vG;
    void main(){
      float g = min(1.0, abs(vG) * 1.6), soft = vE * vE * (3.0 - 2.0 * vE);
      // 釉面彈回來的光把影子染上一點箭的顏色；貼著面的那一圈窄而深
      vec3 c = mix(mix(uCol, vC * vC * uTint.x, uTint.y), vG < 0.0 ? uBad : uGlow, g);
      float a = mix(uA * (0.70 * soft + uTint.z * pow(vE, 4.0)), smoothstep(0.0, 0.25, vE), g) * vA;
      if (a < 0.004) discard;
      gl_FragColor = vec4(c, a);${COLOR_OUT}
    }`,
  transparent: true, depthWrite: false, side: DoubleSide,
});
// 外框：把箭沿法線撐大、只畫背面；只畫被強調的箭
const outlineMat = () => new ShaderMaterial({
  side: BackSide, uniforms: { uGlow: { value: new Color() }, uBad: { value: new Color() } },
  vertexShader: HEADER + /* glsl */`
    varying float vG;
    void main(){
      arrow(); vG = gC.a; float g = min(1.0, abs(vG) * 1.6);
      gl_Position = g < 0.02 ? vec4(0.0, 0.0, 9.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(gP + gN * 0.07 * g, 1.0);
    }`,
  fragmentShader: `uniform vec3 uGlow; uniform vec3 uBad; varying float vG; void main(){ gl_FragColor = vec4(vG < 0.0 ? uBad : uGlow, 1.0);${COLOR_OUT}}`,
});

/** 一支箭這一幀的樣子 */
export interface Look { color: Color; failed: number; lock: number; key: number; dim: number; head: number }

const dirOf = (v: V3) => { const a = Math.abs(v[0]) > 0.5 ? 0 : Math.abs(v[1]) > 0.5 ? 1 : 2; return a * 2 + (v[a] < 0 ? 1 : 0); };
const i16 = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 32767);

export class Arrows {
  private mat = arrowMat(); private sMat = shadowMat(); private oMat = outlineMat();
  private moulds = new Map<string, Mould>(); private m!: Mould;
  private mesh: Mesh; private shadow: Mesh; private movers: Mesh; private moverShadow: Mesh; private outline: Mesh;
  private par = new Float32Array(0); private parTex!: DataTexture; private path = new Float32Array(0); private pathTex!: DataTexture;
  private ids!: InstancedBufferAttribute; private litIds!: InstancedBufferAttribute;
  private tracks: Track[] = []; private at: Float64Array[] = []; private used = 0; private rings = 0; private moving = 0; private span = 0; private fresh = true;
  private fr: Frame = { p: [0, 0, 0], t: [0, 0, 0], n: [0, 0, 0] };

  constructor(root: Object3D) {
    const tex = { uPar: { value: null as DataTexture | null }, uPath: { value: null as DataTexture | null }, uSk: { value: [0, 0] } };
    // 靜止與移動共用同一支著色器程式，只差 uMove，不必多編譯一份
    const pair = (mat: ShaderMaterial, order: number, parts: number[]) => parts.map(mv => {
      const m = mv === parts[0] ? mat : mat.clone(); m.uniforms = { ...mat.uniforms, ...tex, uMove: { value: mv } };
      const o = new Mesh(new BufferGeometry(), m); o.frustumCulled = false; o.renderOrder = order; o.visible = false; root.add(o); return o;
    });
    [this.shadow, this.moverShadow] = pair(this.sMat, 1, [0, 1]); [this.mesh, this.movers] = pair(this.mat, 2, [0, 1]); [this.outline] = pair(this.oMat, 3, [1]);
    this.pick(SKINS[0]);
  }
  private get tex() { return this.mat.uniforms; }
  /** 開場就看得到的兩個 */
  get still() { return [this.mesh, this.shadow]; }
  private pick(skin: Skin) { let m = this.moulds.get(skin.id); if (!m) this.moulds.set(skin.id, m = mould(skin)); this.m = m; this.tex.uSk.value = [skin.hl, m.a0]; this.tex.uSkin.value = SKINS.indexOf(skin); }

  setTheme(t: Theme, face: Color) {
    const glow = new Color(t.glow), bad = new Color(t.bad);
    this.tex.uFaceC.value.copy(face); this.tex.uLock.value.set(t.dot).lerp(new Color(t.face), 0.25);
    for (const u of [this.sMat.uniforms, this.oMat.uniforms]) { u.uGlow.value.copy(glow); u.uBad.value.copy(bad); }
    this.tex.uLight.value.set(t.light.key[0], t.light.key[1], 0.62).normalize(); this.sMat.uniforms.uTint.value.set(...(t.dark ? [0.10, 0.50, 0.55] : [0.55, 0.55, 0.75]) as [number, number, number]);
    this.sMat.uniforms.uCol.value.set(t.dark ? new Color(t.face).multiplyScalar(0.12) : new Color(t.ink)); this.sMat.uniforms.uA.value = t.dark ? 0.42 : 0.26;
  }
  /** 換主題會變的值，給場景慢慢滑過去 */
  get dyes() { const t = this.tex, s = this.sMat.uniforms, o = this.oMat.uniforms; return [t.uFaceC, t.uLock, t.uLight, s.uTint, s.uCol, s.uA, s.uGlow, s.uBad, o.uGlow, o.uBad]; }
  /** 方塊的半邊長，用來判斷背面的箭有沒有被殼蓋住；0 為不判斷 */
  set half(v: number) { this.tex.uHalf.value = v; }
  /** 換樣式要重烘一次靜止的頂點 */
  setSkin(skin: Skin) { if (this.m.skin === skin) return; this.pick(skin); this.baked = null; if (this.tracks.length) { this.bake(); this.template(this.rings); } }

  // ── 換關 ──
  load(tracks: Track[], gone: Set<number>) {
    const n = tracks.length, nodes = tracks.reduce((s, t) => s + t.segs.length, 0);
    this.tracks = []; this.gone = gone; this.at = []; this.used = 0;
    this.parTex?.dispose(); this.pathTex?.dispose();
    this.par = new Float32Array(n * PT * 4); this.parTex = new DataTexture(this.par, PT, n, RGBAFormat, FloatType); this.tex.uPar.value = this.parTex;
    this.room(nodes + 64);
    let most = 32; tracks.forEach((t, i) => { most = Math.max(most, this.lay(i, t)); });
    this.ids = new InstancedBufferAttribute(new Float32Array(n), 1).setUsage(DynamicDrawUsage); this.litIds = new InstancedBufferAttribute(new Float32Array(n), 1).setUsage(DynamicDrawUsage);
    // Boss 改路、補箭只動到路徑，留在盤面上的箭身沒變：頂點沿用，不然換盤那一格會頓一下
    const key = (t: Track) => `${t.body}|${Math.min(t.exit, t.body + TIP + 0.2)}|` + t.segs.filter(g => g.s < t.body + TIP + 0.01).map(g => [g.s, g.p, g.t, g.n, g.t2, g.n2, g.r].join()).join(';');
    const ks = tracks.map((t, i) => (gone.has(i) ? '' : key(t))), b = this.baked;
    if (b && b.m === this.m && b.k.length === n && ks.every((k, i) => !k || k === b.k[i])) this.mesh.visible = this.shadow.visible = ks.some(k => k); else { this.bake(); this.baked = { m: this.m, k: ks }; }
    this.template(Math.max(most, this.rings)); this.moving = 0; this.fresh = true;
  }
  /** 上次烘頂點時的樣式與每支箭的長相；當時不在場的是空字串 */
  private baked: { m: Mould; k: string[] } | null = null;
  private gone = new Set<number>();
  /** 軌道貼圖至少放得下 n 節 */
  private room(n: number) {
    const old = this.path.subarray(0, this.used * 8);
    this.path = new Float32Array(256 * Math.ceil(n / 128) * 4); this.path.set(old);
    this.pathTex?.dispose(); this.pathTex = new DataTexture(this.path, 256, this.path.length / 1024, RGBAFormat, FloatType); this.pathTex.needsUpdate = true; this.tex.uPath.value = this.pathTex;
  }
  /** 寫進一支箭的軌道，掉頭時也用它換成新的；回傳箭身最多需要幾圈截面 */
  lay(i: number, tk: Track) {
    const arcs = tk.segs.filter(g => g.t2), n = arcs.length + 1, o = this.used, s0 = tk.segs[0], at = new Float64Array(n * 2), q = i * PT * 4 + 16;
    if (o + n > this.path.length / 8) this.room((o + n) * 2);
    const put = (k: number, p: V3, s: number, t: V3, v: V3, nor: number, r: number) => { this.path.set([p[0], p[1], p[2], s, dirOf(t), dirOf(v), nor, r], (o + k) * 8); at[k] = s; at[n + k] = r * Math.PI / 2; };
    put(0, s0.p, 0, s0.t, s0.t, dirOf(s0.n), 0);
    arcs.forEach((g, k) => put(k + 1, g.p, g.s, g.t, g.t2!, dirOf(g.n) === dirOf(g.n2!) ? dirOf(g.n) : -1, g.r));
    this.used = o + n; this.at[i] = at; this.tracks[i] = tk; this.pathTex.needsUpdate = true;
    this.par.set([o, n - 1, 0, 0, tk.body, tk.exit, 0, n - 1], q); this.fresh = true;
    const most = arcs.length * (STEP + 1) + Math.ceil((tk.body + 1) / 0.9) + 9;
    if (this.rings && most > this.rings) this.template(most);
    return most;
  }
  /** 第一個大於 s 的刻度：每個圓弧 11 個，離面之後每隔一段一個 */
  private after(i: number, s: number) {
    const at = this.at[i], n = at.length / 2; let j = n - 1; while (j > 0 && at[j] > s) j--;
    if (j > 0) { const k = Math.floor((s - at[j]) / at[n + j] * STEP) + 1; if (k <= STEP) return (j - 1) * (STEP + 1) + k; }
    if (j < n - 1) return j * (STEP + 1);
    const d = s - this.tracks[i].exit + 0.2; return j * (STEP + 1) + (d < 0 ? 0 : d < 1.2 ? Math.floor(d / 0.3) + 1 : Math.floor((d - 1.2) / 0.9) + 5);
  }
  private knot(i: number, m: number) {
    const at = this.at[i], n = at.length / 2, j = Math.floor(m / (STEP + 1)) + 1, e = m - (n - 1) * (STEP + 1);
    return e < 0 ? at[j] + at[n + j] * (m % (STEP + 1)) / STEP : this.tracks[i].exit - 0.2 + (e < 5 ? 0.3 * e : 1.2 + 0.9 * (e - 4));
  }
  /** 靜止姿態的頂點：每支箭一段，之後不再重傳 */
  private bake() {
    const { skin, head, tail, tailAt, mid, front, frontAt, a0, low: LOW } = this.m, { hl, hw } = skin, fr = this.fr, list: { i: number; at: number[] }[] = [];
    let verts = 0;
    this.tracks.forEach((tk, i) => {
      if (this.gone.has(i)) return;
      const a = TAIL + a0, b = tk.body + TIP - hl + 0.06, at = [a]; for (let m = this.after(i, a + 1e-4); ; m++) { const s = this.knot(i, m); if (s >= b - 1e-4) break; if (s > at[at.length - 1] + 1e-4) at.push(s); } at.push(b);
      list.push({ i, at }); verts += (at.length + CAP * 2) * K + HV;
    });
    const P = new Float32Array(verts * 3), O = new Int16Array(verts * 4), Q = new Int16Array(verts * 4), N = new Int8Array(verts * 4), T = new Int8Array(verts * 4), S = new Int16Array(verts * 4);
    const rows = (verts - list.length * HV) / K - list.length, Big = verts > 65535 ? Uint32Array : Uint16Array, I = new Big(rows * RING.length + list.length * HEAD.length), J = new Big(rows * LOW.length + list.length * HEAD_LOW.length);
    let v = 0, a = 0, b = 0, near = 0; /** 離最近的翻稜多遠，跟著色器的 gE 同一個算法 */ const edge = (tk: Track, s: number) => { let d = 9; for (const g of tk.segs) if (g.n2 && dirOf(g.n) !== dirOf(g.n2)) d = Math.min(d, Math.max(0, g.s - s, s - g.s - g.len)); return Math.round(Math.max(0, 1 - d / 1.5) * 127); };
    const one = (s: number, x: number, y: number, dz: number, c: number, nx: number, ny: number, nz: number, soft: number, u: number, id: number, up: number) => {
      const { p, t, n } = fr, bx = t[1] * n[2] - t[2] * n[1], by = t[2] * n[0] - t[0] * n[2], bz = t[0] * n[1] - t[1] * n[0], q = v * 4;
      P[v * 3] = p[0]; P[v * 3 + 1] = p[1]; P[v * 3 + 2] = p[2];
      O[q] = i16(bx * x + n[0] * y + t[0] * dz); O[q + 1] = i16(by * x + n[1] * y + t[1] * dz); O[q + 2] = i16(bz * x + n[2] * y + t[2] * dz); O[q + 3] = i16(up);
      Q[q] = i16(bx * nx + n[0] * ny + t[0] * nz); Q[q + 1] = i16(by * nx + n[1] * ny + t[1] * nz); Q[q + 2] = i16(bz * nx + n[2] * ny + t[2] * nz); Q[q + 3] = i16(soft);
      N[q + 3] = near; for (let k = 0; k < 3; k++) { N[q + k] = Math.round(n[k] * 127); T[q + k] = Math.round(t[k] * 127); }
      S[q] = i16((s - TAIL) / 32); S[q + 1] = i16(c); S[q + 2] = i16(u / 2); S[q + 3] = id; v++;
    };
    for (const { i, at } of list) {
      const tk = this.tracks[i], tip = tk.body + TIP, len = tip - hl - TAIL, shade = (s: number) => Math.max(0, 1 - Math.max(0, s - tk.exit + 0.2) * 1.1);
      const ring = (s: number, r: Float32Array) => { tk.at(s, fr); near = edge(tk, s); const u = Math.min(1, Math.max(0, (s - TAIL) / len)), up = shade(s); for (let q = 0; q < r.length; q += RV) one(s, r[q], r[q + 1], r[q + 2], r[q + 3], r[q + 4], r[q + 5], r[q + 6], r[q + 7], u, i, up); };
      const o = v, rs = at.length + CAP * 2;
      tail.forEach((r, k) => ring(TAIL + tailAt[k], r)); for (const s of at) ring(s, mid); front.forEach((r, k) => ring(at[at.length - 1] + frontAt[k], r));
      for (let r = 0; r < rs - 1; r++) { const w = o + r * K; for (const x of RING) I[a++] = w + x; for (const x of LOW) J[b++] = w + x; }
      const h = v; for (const x of HEAD) I[a++] = h + x; for (const x of HEAD_LOW) J[b++] = h + x;
      for (let k = 0; k < HV; k++) { const s = tip - hl + head.z[k]; tk.at(s, fr); near = edge(tk, s); one(s, head.x[k], head.y[k], 0, head.x[k] / hw, head.n[k * 3], head.n[k * 3 + 1], head.n[k * 3 + 2], k < LOOP ? 0 : 1, Math.max(1.01, 1 + head.z[k] / hl), i, shade(s)); }
    }
    const g = new BufferGeometry(), low = new BufferGeometry();
    for (const [k, at] of [['position', new BufferAttribute(P, 3)], ['aO', new BufferAttribute(O, 4, true)], ['aQ', new BufferAttribute(Q, 4, true)], ['aN', new BufferAttribute(N, 4, true)], ['aT', new BufferAttribute(T, 4, true)], ['aS', new BufferAttribute(S, 4, true)]] as const) { g.setAttribute(k, at); low.setAttribute(k, at); }
    g.setIndex(new BufferAttribute(I, 1)); low.setIndex(new BufferAttribute(J, 1));
    this.mesh.geometry.dispose(); this.shadow.geometry.dispose(); this.mesh.geometry = g; this.shadow.geometry = low; this.mesh.visible = this.shadow.visible = list.length > 0;
  }
  /** 會動的箭共用的樣板：箭頭、兩端圓頭，最後才是箭身，要畫幾圈就截到哪 */
  private template(rings: number) {
    this.rings = rings = Math.ceil(rings / 16) * 16;
    const { head, tail, tailAt, mid, front, frontAt, low: LOW } = this.m, { hw } = this.m.skin, n = HV + (rings + CAP * 2 + 2) * K, P = new Float32Array(n * 3), O = new Float32Array(n * 4), Q = new Float32Array(n * 4), I = [...HEAD], J = [...HEAD_LOW];
    let v = 0; const one = (p: number[], o: number[], q: number[]) => { P.set(p, v * 3); O.set(o, v * 4); Q.set(q, v * 4); v++; };
    for (let k = 0; k < HV; k++) one([3, head.z[k], 0], [head.x[k], head.y[k], head.x[k] / hw, 0], [head.n[k * 3], head.n[k * 3 + 1], head.n[k * 3 + 2], k < LOOP ? 0 : 1]);
    const ring = (type: number, at: number, r: Float32Array, join: boolean) => {
      if (join) { const w = v - K; for (const x of RING) I.push(w + x); for (const x of LOW) J.push(w + x); }
      for (let q = 0; q < r.length; q += RV) one([type, at, r[q + 2]], [r[q], r[q + 1], r[q + 3], 0], [r[q + 4], r[q + 5], r[q + 6], r[q + 7]]);
    };
    tail.forEach((r, k) => ring(0, tailAt[k], r, k > 0)); ring(0, this.m.a0, mid, true);
    ring(1, 0, mid, false); front.forEach((r, k) => ring(1, frontAt[k], r, true));
    this.base = [I.length, J.length]; for (let r = 0; r < rings; r++) ring(2, r, mid, r > 0);
    const at = { position: new BufferAttribute(P, 3), aO: new BufferAttribute(O, 4), aQ: new BufferAttribute(Q, 4) }, full = new BufferAttribute(new Uint16Array(I), 1), low = new BufferAttribute(new Uint16Array(J), 1);
    for (const [m, ix, id] of [[this.movers, full, this.ids], [this.moverShadow, low, this.ids], [this.outline, full, this.litIds]] as const) {
      const g = new InstancedBufferGeometry(); for (const [k, a] of Object.entries(at)) g.setAttribute(k, a); g.setAttribute('aId', id); g.setIndex(ix); m.geometry.dispose(); m.geometry = g; m.visible = false;
    }
  }
  private base = [0, 0];

  // ── 每一幀 ──
  begin() { this.moving = this.span = 0; }
  /** 這一幀的姿態。shift：沿軌道的位移；side：橫移；push、w：被撞的方向與位移 */
  pose(i: number, l: Look, glow: number, scale: number, shift: number, side: number, push: V3, w: number) {
    const a = this.par, q = i * PT * 4, c = l.color, still = !shift && !side && !w && l.head === 1;
    a[q] = scale; a[q + 1] = glow; a[q + 2] = still ? 1 : 0; a[q + 3] = side; a[q + 4] = c.r; a[q + 5] = c.g; a[q + 6] = c.b; a[q + 7] = l.failed;
    a[q + 8] = l.lock; a[q + 9] = l.key; a[q + 10] = l.dim; a[q + 11] = l.head; a[q + 12] = push[0] * w; a[q + 13] = push[1] * w; a[q + 14] = push[2] * w; a[q + 15] = shift;
    this.fresh = true; if (still && !glow) return;
    // 告訴著色器從軌道的哪一節開始找，它就不必從頭掃
    const { hl } = this.m.skin, at = this.at[i], n = at.length / 2, base = this.tracks[i].body + TIP - hl, end = base + 0.06 + (hl - TIP - TAIL - 0.06) * (1 - l.head), on = (s: number) => { let j = n - 1; while (j > 0 && at[j] > s) j--; return j; };
    a[q + 18] = on(TAIL + shift); a[q + 19] = on(base - 0.25 + shift); const m = a[q + 22] = this.after(i, TAIL + this.m.a0 + shift + 1e-4);
    this.span = Math.max(this.span, this.after(i, end + shift - 1e-4) - m + 2);
    if (!still) this.ids.setX(this.moving++, i);
  }
  hide(i: number) { const q = i * PT * 4; this.par[q + 1] = this.par[q + 2] = 0; this.fresh = true; }
  /** 畫之前：把這一幀的參數送出去 */
  flush() {
    if (this.fresh) { this.parTex.needsUpdate = true; this.fresh = false; }
    let lit = 0; for (let i = 0; i < this.tracks.length; i++) if (this.par[i * PT * 4 + 1]) { this.litIds.setX(lit++, i); this.span = Math.max(this.span, this.par[i * PT * 4 + 2] ? this.need(i) : 0); }
    const set = (m: Mesh, n: number, low: number) => { m.visible = n > 0; if (!n) return; const g = m.geometry as InstancedBufferGeometry; g.instanceCount = n; g.setDrawRange(0, this.base[low] + (Math.min(this.span, this.rings) - 1) * (low ? this.m.low : RING).length); };
    set(this.movers, this.moving, 0); set(this.moverShadow, this.moving, 1); set(this.outline, lit, 0);
    if (this.moving) this.ids.needsUpdate = true; if (lit) this.litIds.needsUpdate = true;
  }
  /** 靜止但亮著外框的箭需要幾圈 */
  private need(i: number) { return this.after(i, this.tracks[i].body + TIP - this.m.skin.hl + 0.06) - this.par[i * PT * 4 + 22] + 2; }
}
