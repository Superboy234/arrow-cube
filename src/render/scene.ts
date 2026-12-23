import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, InstancedMesh, BufferGeometry, BufferAttribute, InstancedBufferGeometry,
  DynamicDrawUsage, ShaderMaterial, CircleGeometry, Color, Quaternion, Vector3, Vector4, Matrix4, Raycaster, Vector2,
  DoubleSide, BackSide, InstancedBufferAttribute, PlaneGeometry, IcosahedronGeometry, AdditiveBlending, NormalBlending,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DIRS, type Topo, type V3 } from '../core/topo.ts';
import type { Level } from '../core/gen.ts';
import type { Theme } from '../themes.ts';
import { SKINS, type Skin } from '../skins.ts';
import { Track, EDGE, TURN, type Frame } from './track.ts';

const K = 13;                  // 箭身每圈頂點數
const CAP = 6;                 // 尾端與前端圓頭各幾圈
const TIP = 0.37, TAIL = -0.17; // 箭尖、箭尾相對格中心的位置
const PULL = 0.13, T_PULL = 0.075, V0 = 3, ACC = 105, VMAX = 46; // 起飛：先往後縮，再加速到上限（格/秒）
const T_FLIP = 0.26, T_LOCK = 0.55, T_BLOCK = 0.62;

/** 起飛後 t 秒的位移 */
function travel(t: number) {
  if (t <= 0) return 0;
  if (t < T_PULL) return -PULL * Math.sin((t / T_PULL) * Math.PI / 2);
  const u = t - T_PULL, tm = (VMAX - V0) / ACC;
  return -PULL + (u < tm ? V0 * u + (ACC / 2) * u * u : V0 * tm + (ACC / 2) * tm * tm + VMAX * (u - tm));
}
/** 位移達到 d 的時刻 */
function when(d: number) {
  let a = T_PULL, b = 3;
  for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (travel(m) < d) a = m; else b = m; }
  return b;
}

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
  headTris((a, b, c) => {
    const ax = x[b] - x[a], ay = y[b] - y[a], az = z[b] - z[a], bx = x[c] - x[a], by = y[c] - y[a], bz = z[c] - z[a];
    const f = [az * by - ay * bz, ax * bz - az * bx, ay * bx - ax * by];
    for (const v of [a, b, c]) { const o = at(v); for (let j = 0; j < 3; j++) o[j] += f[j]; }
  });
  for (let v = 0; v < HV; v++) {
    // 貼地那圈一律朝外，陰影與外框靠它往外推
    const o = v < LOOP ? [nrm[v][1], 0.05, nrm[v][0]] : at(v), l = (Math.hypot(o[0], o[1], o[2]) || 1) * (o[1] < 0 ? -1 : 1);
    for (let j = 0; j < 3; j++) n[v * 3 + j] = o[j] / l;
  }
  return { z, x, y, n };
}
function headTris(f: (a: number, b: number, c: number) => void) {
  for (let q = 0; q < RINGS - 1; q++) for (let i = 0; i < LOOP - 1; i++) { const a = q * LOOP + i, b = a + LOOP; f(a, a + 1, b); f(a + 1, b + 1, b); }
}
const HEAD_TRI = (RINGS - 1) * (LOOP - 1) * 2;

type Mode = 'rest' | 'wait' | 'flip' | 'fly' | 'bump' | 'gone' | 'intro';
interface Item {
  track: Track; off: number; rings: number; mode: Mode; t: number; delay: number;
  hitAt: number; hitDone: boolean; by: number; exited: boolean; streak: number; back?: { dir: number; ray: number[] };
  color: Color; failed: number; locked: boolean; lock: number; key: number; dim: number; dirty: boolean;
  flash: number; glow: number; shake: number; head: number;
  /** 被撞到：沿撞擊方向彈一下，外框亮起 */
  jolt: number; push: V3; wall?: V3;
}

const COLOR_OUT = '\n#include <colorspace_fragment>\n';
const ATTR = /* glsl */`
attribute vec4 aUp;     // 面法線；w：影子濃度
attribute float aH;     // 離面高度
attribute vec4 aS;      // x：距尾端弧長 y：橫向 -1..1 z：0 為最外圈 w：0..1 箭身、1..2 箭頭
attribute vec4 aColor;  // a：強調，正為選取、負為阻擋
attribute vec4 aF;      // 失誤、上鎖、鑰匙、淡出
`;
const arrowMat = () => new ShaderMaterial({
  side: DoubleSide,
  uniforms: { uSkin: { value: 0 }, uFaceC: { value: new Color() }, uLock: { value: new Color() }, uLight: { value: new Vector3(-0.38, 0.78, 0.9).normalize() } },
  vertexShader: ATTR + /* glsl */`
    varying vec3 vC; varying vec3 vN; varying float vG; varying float vH; varying vec4 vS; varying vec4 vF; varying vec3 vP;
    void main(){
      vC = aColor.rgb; vG = aColor.a; vH = aH; vS = aS; vF = aF;
      vN = normalize(normalMatrix * normal);
      vec4 mv = modelViewMatrix * vec4(position, 1.0); vP = mv.xyz;
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uLight; uniform vec3 uFaceC; uniform vec3 uLock; uniform int uSkin;
    varying vec3 vC; varying vec3 vN; varying float vG; varying float vH; varying vec4 vS; varying vec4 vF; varying vec3 vP;
    void main(){
      vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
      vec3 base = vC;
      float s = vS.x, x = vS.y, u = vS.w, e = fwidth(s) + 0.004;
      bool head = u > 1.001;
      float len = s / max(min(u, 1.0), 0.001), toHead = head ? 1.0 : max(0.0, len - s);
      float along = head ? 0.72 + 0.28 * (u - 1.0) : 0.72 * u;

      // 上鎖：褪成石色、打斜紋；解鎖時顏色從尾端流回來
      float front = (1.0 - vF.y) * 1.3 - 0.15;
      float lk = vF.y <= 0.0 ? 0.0 : smoothstep(front - 0.02, front + 0.1, along + 0.0001);
      // 失誤過：尾端一截燒黑加一道裂痕，其餘保留原色
      float jag = abs(fract(x * 1.1 + 0.2) - 0.5) * 0.17;
      float scar = vF.x * (1.0 - smoothstep(0.38 - e, 0.38 + e, s + jag));
      float crack = head ? 0.0 : vF.x * (1.0 - smoothstep(0.014, 0.014 + e * 1.4, abs(s + jag - 0.50)));
      float dk = dot(base, vec3(0.2126, 0.7152, 0.0722));
      base = mix(base, dk < 0.09 ? mix(base, vec3(0.62, 0.6, 0.6), 0.45) : base * 0.26, max(scar, crack * 0.85));

      float d = dot(n, uLight), nz = clamp(n.z, 0.0, 1.0);
      float nh = max(dot(n, normalize(uLight + vec3(0.0, 0.0, 1.0))), 0.0), rim = pow(1.0 - nz, 3.0);
      float ground = smoothstep(0.0, 0.085, vH), neck = smoothstep(0.0, 0.13, toHead);
      float ao = mix(0.76, 1.0, ground) * mix(0.76, 1.0, neck);  // 貼地處與箭頭底下壓暗
      float shade = 0.80 + 0.27 * smoothstep(-0.35, 1.0, d);
      vec3 sky = mix(vec3(1.0), base, 0.35), c;
      if (uSkin == 1 && vF.z < 2.5) { // 糖果：斜紋糖衣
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
      } else {                 // 圓潤：啞光釉，柔和主光、窄高光、天光邊
        c = base * shade * ao;
        c += sky * (pow(nh, 14.0) * 0.07 + smoothstep(0.94, 1.0, nh) * 0.17);
        c += base * rim * 0.22 * smoothstep(-0.2, 0.7, n.y + 0.3);
      }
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
      // 連動：箭身中線一排鏈節
      if (vF.z > 1.5 && vF.z < 2.5 && !head) {
        float m = abs(fract(s / 0.42) - 0.5) * 0.42, y = abs(x), ay = fwidth(x) + 0.01;
        float rim2 = (1.0 - smoothstep(0.155, 0.155 + e, m)) * (1.0 - smoothstep(0.62, 0.62 + ay, y));
        float core = (1.0 - smoothstep(0.115, 0.115 + e, m)) * (1.0 - smoothstep(0.42, 0.42 + ay, y));
        bool pale = dk > 0.5;
        c = mix(c, pale ? vec3(1.0) : vec3(0.02, 0.03, 0.05), rim2 * 0.85);
        c = mix(c, pale ? vec3(0.02, 0.03, 0.05) : vec3(1.0), core);
      }
      c = mix(c, uFaceC, vF.w * 0.7);
      c = mix(c, c * 1.12 + mix(vC, vec3(1.0), 0.5) * 0.16, vG < 0.0 ? -vG * 0.45 : vG);
      gl_FragColor = vec4(c, 1.0);${COLOR_OUT}
    }`,
});
// 影子：同一份幾何壓平到面上，最外圈往外推成柔邊；被強調時變成外框
const shadowMat = () => new ShaderMaterial({
  uniforms: { uCol: { value: new Color() }, uA: { value: 0.3 }, uGlow: { value: new Color() }, uBad: { value: new Color() } },
  vertexShader: ATTR + /* glsl */`
    varying float vE; varying float vA; varying float vG;
    void main(){
      vG = aColor.a; float g = min(1.0, abs(vG) * 1.6);
      vE = aS.z; vA = aUp.w * (1.0 - 0.6 * aF.w);
      vec3 o = normal - aUp.xyz * dot(normal, aUp.xyz); float ol = length(o); o = ol > 0.01 ? o / ol : vec3(0.0);
      vec3 p = position - aUp.xyz * (aH - 0.012 - 0.006 * g) + o * (1.0 - aS.z) * mix(0.12, 0.075, g);
      vec3 up = normalize(normalMatrix * aUp.xyz);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vec3 l = vec3(0.35, -0.8, 0.0); l -= up * dot(l, up);
      mv.xyz += l * (1.0 - g) * 0.06 * length(modelViewMatrix[0].xyz);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uCol; uniform float uA; uniform vec3 uGlow; uniform vec3 uBad;
    varying float vE; varying float vA; varying float vG;
    void main(){
      float g = min(1.0, abs(vG) * 1.6), soft = vE * vE * (3.0 - 2.0 * vE);
      vec3 c = mix(uCol, vG < 0.0 ? uBad : uGlow, g);
      float a = mix(uA * soft, smoothstep(0.0, 0.25, vE), g) * vA;
      if (a < 0.004) discard;
      gl_FragColor = vec4(c, a);${COLOR_OUT}
    }`,
  transparent: true, depthWrite: false, side: DoubleSide,
});
// 外框：把箭沿法線撐大、只畫背面；只有被強調的箭才會出現
const outlineMat = () => new ShaderMaterial({
  side: BackSide, uniforms: { uGlow: { value: new Color() }, uBad: { value: new Color() } },
  vertexShader: ATTR + /* glsl */`
    varying float vG;
    void main(){
      vG = aColor.a; float g = min(1.0, abs(vG) * 1.6);
      gl_Position = g < 0.02 ? vec4(0.0, 0.0, 9.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(position + normal * 0.07 * g, 1.0);
    }`,
  fragmentShader: `uniform vec3 uGlow; uniform vec3 uBad; varying float vG; void main(){ gl_FragColor = vec4(vG < 0.0 ? uBad : uGlow, 1.0);${COLOR_OUT}}`,
});
// 半透明外殼：箭先畫，外殼再蓋上去，所以背面的箭會隔著一層透出來；
// 外殼同時寫入深度，正面的影子才不會落到背面。
const boxMat = () => new ShaderMaterial({
  transparent: true, depthWrite: true,
  uniforms: { uCol: { value: new Color() }, uLight: { value: new Vector3(-0.45, 0.85, 0.6).normalize() }, uAlpha: { value: 0.86 }, uGone: { value: [0, 0, 0, 0, 0, 0] }, uEdge: { value: 0 }, uCrack: { value: 0 }, uHit: { value: 0 }, uGuard: { value: 0 }, uBad: { value: new Color() }, uSweep: { value: [0, 0, 0, 0, 0, 0] }, uOpen: { value: [0, 0, 0, 0, 0, 0] }, uHot: { value: new Color() }, uHalf: { value: 1 } },
  vertexShader: `varying vec3 vN; varying vec3 vO; varying vec3 vP; void main(){ vO = normal; vP = position; vN = normalize(normalMatrix*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
    // 裂痕：三維的細胞邊界，跨過稜線也接得起來；uCrack 越大露出越多、越寬
    vec3 h3(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
    float crack(vec3 p, float k){ vec3 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; vec3 id = vec3(0.0);
      for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) { vec3 g = vec3(float(x), float(y), float(z)), h = h3(i + g); vec3 r = g + h - f; float d = dot(r, r); if (d < a) { b = a; a = d; id = h; } else if (d < b) b = d; }
      float e = sqrt(b) - sqrt(a), w = 0.012 + 0.05 * k * k; return smoothstep(w + fwidth(e), w * 0.4, e) * smoothstep(id.x - 0.02, id.x + 0.1, k * 1.12); }
    uniform vec3 uCol; uniform vec3 uLight; uniform float uAlpha; uniform float uEdge; uniform float uCrack; uniform float uHit; uniform float uGuard; uniform vec3 uBad; uniform float uGone[6]; uniform float uSweep[6]; uniform float uOpen[6]; uniform vec3 uHot; uniform float uHalf; varying vec3 vN; varying vec3 vO; varying vec3 vP;
    void main(){
      vec3 n = normalize(vN); float d = dot(n, uLight);
      vec3 w = abs(vO); int f = w.x > w.y && w.x > w.z ? (vO.x > 0. ? 0 : 1) : w.y > w.z ? (vO.y > 0. ? 2 : 3) : (vO.z > 0. ? 4 : 5);
      float t = 0.0, open = 0.0; for (int i = 0; i < 6; i++) if (i == f) { if (uGone[i] > 0.5) discard; t = uSweep[i]; open = uOpen[i]; }
      vec3 p = vP / uHalf; vec2 q = f < 2 ? p.zy : f < 4 ? vec2(p.x, -p.z) : p.xy;
      float m = max(abs(q.x), abs(q.y));
      float fres = pow(1.0 - abs(n.z), 3.0), rimE = smoothstep(0.86, 1.0, m); // 玻璃邊緣
      vec3 c = uCol * mix(0.62, 1.1, smoothstep(0.05, 0.95, d));
      c += uCol * (rimE * 0.10 + fres * 0.25);
      // 清空一面：光從中心往外盪開，邊框跟著亮一下，之後這面留得更透
      float band = t > 0.0 ? exp(-pow((length(q) - t * 1.9) * 3.4, 2.0)) * (1.0 - t * 0.5) + (1.0 - t) * (1.0 - t) * 0.25 : 0.0;
      float glow = t > 0.0 ? sin(t * 3.14159) * smoothstep(0.90, 0.985, m) : 0.0;
      float add = clamp(band * 0.62 + glow * 0.6 + smoothstep(0.90, 0.985, m) * uEdge, 0.0, 0.85);
      if (uCrack > 0.0) add = max(add, crack(vP * 1.05 + 5.3, uCrack) * 0.95);
      // 護盾：整顆罩上警戒色，邊緣最亮；挨打：閃一下白
      float gd = uGuard * clamp(0.15 + fres * 0.45 + smoothstep(0.62, 0.98, m) * 0.85, 0.0, 1.0);
      if (!gl_FrontFacing) { gl_FragColor = vec4(uCol * 0.55 + uHot * uEdge * 0.05, 0.62);${COLOR_OUT} return; } // 外殼內壁
      gl_FragColor = vec4(mix(mix(mix(c, uHot, add), uBad, gd), vec3(1.0), uHit * 0.62), min(1.0, uAlpha - open * 0.13 + rimE * open * 0.12 + fres * 0.1 + add * 0.2 + uHit * 0.2));${COLOR_OUT}
    }`,
});
const dotMat = () => new ShaderMaterial({
  uniforms: { uCol: { value: new Color() }, uHot: { value: new Color() }, uTime: { value: 0 }, uRip: { value: Array.from({ length: 5 }, () => new Vector4(0, 0, 0, -9)) } },
  vertexShader: /* glsl */`
    uniform float uTime; uniform vec4 uRip[5]; attribute float aShow; varying float vH;
    void main(){
      // 漣漪：箭離開後，空出來的格點由近到遠跳一下
      vec3 o = instanceMatrix[3].xyz; vH = 0.0;
      for (int i = 0; i < 5; i++) { float t = uTime - uRip[i].w, x = distance(o, uRip[i].xyz) - t * 11.0; vH += exp(-x * x * 0.9) * exp(-t * 2.0) * step(0.0, t); }
      vH = min(vH, 1.0);
      float b = clamp((uTime - aShow) * 4.0, 0.0, 1.0); float pop = b * (1.0 + 0.7 * sin(b * 3.14159));
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position * pop * (1.0 + vH * 1.8), 1.0);
    }`,
  fragmentShader: `uniform vec3 uCol; uniform vec3 uHot; varying float vH; void main(){ gl_FragColor = vec4(mix(uCol, uHot, vH), 1.0);${COLOR_OUT}}`,
});

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Q = new Quaternion(), MAXP = 1.35, WHITE = new Color('#ffffff');

/** 翻稜磚的長（跨稜方向）與寬 */
const FOLD_L = 1, FOLD_W = 0.8;
/** 翻稜的位置：從格 a 翻到格 b；同一處可能兩個方向都有箭要走。users 為還會用到的箭 */
interface Fold { a: number; b: number; users: [Set<number>, Set<number>] }
function foldsOf(level: Level, gone: Set<number>): Map<string, Fold> {
  const t = level.topo, m = new Map<string, Fold>();
  if (level.spec.wrap) level.arrows.forEach((ar, i) => {
    if (gone.has(i)) return;
    [ar.cells[ar.cells.length - 1], ...level.rays[i]].forEach((c, k, all) => {
      const q = all[k - 1]; if (!k || t.nor[q] === t.nor[c]) return;
      const a = Math.min(q, c), b = Math.max(q, c), key = `${a}:${b}`;
      if (!m.has(key)) m.set(key, { a, b, users: [new Set(), new Set()] }); m.get(key)!.users[q === a ? 0 : 1].add(i);
    });
  });
  return m;
}
/**
 * 路標磚：彎道畫出箭實際會走的兩條彎線；翻稜的跨在稜上，箭號指向要翻過去的那一面。
 * 頂點貼著方塊的圓角走，稜邊上的磚才不會翹起來。
 */
function tileMesh(t: Topo, folds: Fold[]): Mesh {
  const pos: number[] = [], uv: number[] = [], out: number[] = [], id: number[] = [], nrm: number[] = [], idx: number[] = [], N = 8;
  const half = t.shape.kind === 'box' ? [t.shape.a / 2, t.shape.b / 2, t.shape.c / 2] : null;
  const grid = (nu: number, nv: number, at: (u: number, v: number) => number[], n: V3 | null, w: (u: number, v: number) => [number, number], o: [number, number], k: number) => {
    const base = pos.length / 3;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const p = at(i / nu - 0.5, j / nv - 0.5);
      if (half) {
        const inn = p.map((q, a) => Math.max(EDGE - half[a], Math.min(half[a] - EDGE, q))), dl = p.map((q, a) => q - inn[a]), l = Math.hypot(...dl) || 1;
        for (let a = 0; a < 3; a++) p[a] = inn[a] + dl[a] / l * (EDGE + 0.004);
        nrm.push(...dl.map(q => q / l));
      } else { for (let a = 0; a < 3; a++) p[a] += n![a] * 0.004; nrm.push(...n!); }
      pos.push(...p); uv.push(...w(i / nu - 0.5, j / nv - 0.5)); out.push(...o); id.push(k);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = base + i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  };
  for (let c = 0; c < t.count; c++) {
    const k = t.bend[c]; if (k < 0) continue;
    const ax = t.nor[c] >> 1, ua = (ax + 1) % 3, va = (ua + 1) % 3;
    grid(N, N, (u, v) => { const p = [...t.pos[c]]; p[ua] += u; p[va] += v; return p; }, DIRS[t.nor[c]], (u, v) => [k ? u : -u, v], [1e9, 1e9], -1); // 磚 0 是磚 1 的鏡像
  }
  folds.forEach((f, k) => {
    const na = DIRS[t.nor[f.a]], nb = DIRS[t.nor[f.b]], w = [na[1] * nb[2] - na[2] * nb[1], na[2] * nb[0] - na[0] * nb[2], na[0] * nb[1] - na[1] * nb[0]];
    grid(2, 20, (u, v) => { const y = v * FOLD_L; return [0, 1, 2].map(a => t.pos[f.a][a] + nb[a] * (0.5 + Math.min(y, 0)) - na[a] * Math.max(y, 0) + w[a] * u * FOLD_W); }, null, (u, v) => [u * FOLD_W, v * FOLD_L], [f.users[0].size ? 1e9 : -9, f.users[1].size ? 1e9 : -9], k);
  });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('aOut', new BufferAttribute(new Float32Array(out), 2)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3)); g.setAttribute('aId', new BufferAttribute(new Float32Array(id), 1)); g.setIndex(idx);
  const m = new Mesh(g, new ShaderMaterial({
    side: DoubleSide, transparent: true, depthWrite: false, uniforms: { uLo: { value: new Color() }, uHi: { value: new Color() }, uOn: { value: new Color() }, uSel: { value: -9 }, uTime: { value: 0 }, uInk: { value: new Color() }, uBorn: { value: -9 } },
    vertexShader: 'attribute vec2 aOut; attribute float aId; uniform float uTime; uniform float uSel; varying vec2 vU; varying vec2 vA; varying float vK; varying float vS; varying float vF; uniform float uBorn; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vF = dot(normalize(mat3(modelViewMatrix) * normal), normalize(-mv.xyz)); vU = uv; vK = step(-0.5, aId); float q = uTime - uBorn - 0.5 - fract(aId * 0.618) * 0.4; vS = max(1.0 - step(0.5, abs(aId - uSel)), smoothstep(0.0, 0.1, q) * (1.0 - smoothstep(0.14, 0.55, q))); vA = 1.0 - smoothstep(0.0, 0.35, uTime - aOut); gl_Position = projectionMatrix * mv; }',
    fragmentShader: /* glsl */`varying float vF; uniform vec3 uLo; uniform vec3 uHi; uniform vec3 uOn; uniform vec3 uInk; varying vec2 vU; varying vec2 vA; varying float vK; varying float vS;
      float cov(float d){ float w = fwidth(d) * 0.75 + 0.002; return 1.0 - smoothstep(-w, w, d); }
      float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
      // 實心箭頭：尖端在 0.41，底邊在 0.13。遠看時實心比線條好認得多
      float head(vec2 p){ return max(dot(vec2(abs(p.x), p.y - 0.39), vec2(0.8, 0.6)), 0.15 - p.y) - 0.02; }
      void main(){
        float plate, icon, al = 1.0;
        if (vK < 0.5) {
          // 跟箭的軌跡同一條線：直走到格子中間，圓角半徑 TURN
          vec2 q = vU.x + vU.y < 0.0 ? vU + 0.5 : 0.5 - vU, e = q - ${(0.5 - TURN).toFixed(3)};
          float r = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - ${TURN.toFixed(3)};
          plate = box(vU, vec2(0.47), 0.13); icon = cov(abs(r) - 0.088);
        } else {
          al = max(vA.x, vA.y); plate = box(vU, vec2(${(FOLD_W / 2 - 0.02).toFixed(3)}, ${(FOLD_L / 2 - 0.02).toFixed(3)}), 0.14);
          // 粗箭跨過稜線：沒有箭要去的那一頭只留箭尾
          float stem = cov(box(vU, vec2(0.075, mix(0.3, 0.2, min(vA.x, vA.y))), 0.03));
          icon = max(stem, max(cov(head(vU)) * vA.x, cov(head(-vU)) * vA.y));
        }
        float pa = cov(plate), rim = pa * cov(-plate - 0.045) ; icon *= pa;
        float a = max(pa * 0.86, max(icon, rim * 0.9)) * al * mix(0.1, 1.0, smoothstep(-0.02, 0.12, vF)); if (a < 0.01) discard;
        gl_FragColor = vec4(mix(mix(mix(uLo, uOn, vS), uHi, rim * 0.75), mix(uHi, uInk, vS), icon), a);${COLOR_OUT}
      }` }));
  m.frustumCulled = false; m.renderOrder = 0.5;
  return m;
}

// ── 粒子：柔邊光點與拉長的火花，兩種共用一批 ──
const PMAX = 360;
interface Bit { p: Vector3; v: Vector3; t: number; max: number; size: number; grow: number; long: number; a: number; drag: number; c: Color; /** 箭鏃形碎片，邊緣銳利 */ shard: boolean }
class Bits {
  readonly mesh: Mesh; private g = new InstancedBufferGeometry(); private list: Bit[] = [];
  private aP: InstancedBufferAttribute; private aV: InstancedBufferAttribute; private aC: InstancedBufferAttribute;
  constructor() {
    this.g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); this.g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = (k: string) => { const b = new InstancedBufferAttribute(new Float32Array(PMAX * 4), 4); b.setUsage(DynamicDrawUsage); this.g.setAttribute(k, b); return b; };
    this.aP = mk('aP'); this.aV = mk('aV'); this.aC = mk('aC');
    this.g.instanceCount = 0;
    this.mesh = new Mesh(this.g, new ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: /* glsl */`attribute vec4 aP; attribute vec4 aV; attribute vec4 aC; varying vec2 vU; varying vec4 vC; varying float vL;
        void main(){
          vU = position.xy; vC = aC; vL = aV.w;
          float k = length(modelViewMatrix[0].xyz); vec4 mv = modelViewMatrix * vec4(aP.xyz, 1.0);
          vec2 d = (modelViewMatrix * vec4(aV.xyz, 0.0)).xy; float l = length(d); d = l > 0.001 ? d / l : vec2(1.0, 0.0);
          vec2 q = position.xy * aP.w * k; q.x *= 1.0 + max(aV.w, 0.0);
          mv.xy += d * q.x + vec2(-d.y, d.x) * q.y;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */`varying vec2 vU; varying vec4 vC; varying float vL;
        void main(){
          float r = length(vU), a = vL > 0.0 ? smoothstep(1.0, 0.1, abs(vU.y)) * smoothstep(1.0, 0.0, abs(vU.x)) : pow(max(0.0, 1.0 - r * r), 1.6);
          if (vL < 0.0) { float y = abs(vU.y), k = min(0.65 * (1.0 - vU.x) / 1.6 - y, (vU.x + 0.25 + 0.54 * y) * 0.88), w = fwidth(k); a = smoothstep(-w, w, k); }
          if (a * vC.a < 0.004) discard;
          gl_FragColor = vec4(vC.rgb, vC.a * a);${COLOR_OUT}
        }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7;
  }
  get busy() { return this.list.length > 0 || this.g.instanceCount > 0; }
  clear() { this.list = []; }
  add(b: Partial<Bit> & { p: Vector3; c: Color }) { if (this.list.length < PMAX) this.list.push({ v: new Vector3(), t: 0, max: 0.4, size: 0.2, grow: 0, long: 0, a: 0.5, drag: 5, shard: false, ...b }); }
  step(dt: number) {
    this.list = this.list.filter(b => (b.t += dt) < b.max);
    this.list.forEach((b, i) => {
      if (b.t > 0) { b.v.multiplyScalar(Math.exp(-dt * b.drag)); b.p.addScaledVector(b.v, dt); }
      const u = Math.max(0, b.t / b.max), sp = b.long ? Math.min(1, b.v.length() / 5) : 0;
      this.aP.setXYZW(i, b.p.x, b.p.y, b.p.z, b.size * (b.shard ? 1 - u ** 2 : b.long ? 1 - u * 0.6 : 1 + b.grow * (1 - (1 - u) ** 2)));
      this.aV.setXYZW(i, b.v.x, b.v.y, b.v.z, b.shard ? -1 : b.long * (0.25 + sp));
      this.aC.setXYZW(i, b.c.r, b.c.g, b.c.b, b.t < 0 ? 0 : b.shard ? 1 : b.a * (1 - u) ** 1.4 * Math.min(1, u * 12 + 0.3));
    });
    this.g.instanceCount = this.list.length;
    this.aP.needsUpdate = this.aV.needsUpdate = this.aC.needsUpdate = true;
  }
}

// ── 起飛的光環：穿出邊緣那一刻套在箭身外擴開 ──
class Rings {
  readonly mesh: InstancedMesh; private list: { p: Vector3; q: Quaternion; t: number; size: number; c: Color; line: number }[] = []; private life = new InstancedBufferAttribute(new Float32Array(12), 1);
  constructor() {
    const g = new PlaneGeometry(2, 2); g.setAttribute('aLife', this.life);
    this.mesh = new InstancedMesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: 'attribute float aLife; varying float vL; varying vec2 vU; varying vec3 vC; varying float vK; void main(){ vL = aLife; vU = position.xy; vC = instanceColor; float x = max(0.01, length(instanceMatrix[0].xyz)), z = length(instanceMatrix[2].xyz); vK = z < 0.9 ? -z / x : min(1.0, 1.3 / x); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying float vL; varying vec2 vU; varying vec3 vC; varying float vK; void main(){ float r = length(vU), w = vK < 0.0 ? max(-vK, fwidth(r) * 1.5) : (0.17 * (1.0 - vL) + 0.012) * vK, a = smoothstep(w, 0.0, abs(r - 0.82)) * (1.0 - vL); if (a < 0.01) discard; gl_FragColor = vec4(vC, a);${COLOR_OUT}}`,
    }), 12);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(36), 3); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }
  get busy() { return this.list.length > 0 || this.mesh.count > 0; }
  clear() { this.list = []; this.mesh.count = 0; }
  /** line：固定的線寬（大光圈用細線）；0 為粗到細 */
  add(p: V3, dir: V3, c: Color, size: number, line = 0) { if (this.list.length >= 12) this.list.shift(); this.list.push({ p: new Vector3(...p), q: new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(...dir)), t: 0, size, c, line }); }
  step(dt: number) {
    const m = new Matrix4(), s = new Vector3();
    this.list = this.list.filter(r => (r.t += dt * (r.line ? 1.5 : 2.1)) < 1);
    this.list.forEach((r, i) => { const k = r.size * (0.25 + 0.75 * (1 - (1 - r.t) ** 3)); this.mesh.setMatrixAt(i, m.compose(r.p, r.q, s.set(k, k, r.line || 1))); this.mesh.setColorAt(i, r.c); this.life.setX(i, r.t); });
    this.mesh.count = this.list.length; this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor!.needsUpdate = this.life.needsUpdate = true;
  }
}

// ── Boss 的核心：一顆多面晶體，外殼每挨一下就裂開一點，露出裡面的光 ──
class Core {
  readonly group = new Group();
  private u = { uCol: { value: new Color() }, uHot: { value: new Color() }, uGap: { value: 0 }, uBurst: { value: 0 }, uFlash: { value: 0 }, uAwake: { value: 0 } };
  private burst = -1; private t = 0; private size = 0; private sizeV = 0; private gapT = 0; awake = false;
  constructor() {
    const vert = (push: string) => `uniform float uGap; uniform float uBurst; varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vec3 p = position${push}; vec4 q = modelViewMatrix * vec4(p, 1.0); vP = q.xyz; gl_Position = projectionMatrix * q; }`;
    const head = 'uniform vec3 uCol; uniform vec3 uHot; uniform float uGap; uniform float uFlash; uniform float uAwake; varying vec3 vN; varying vec3 vP;';
    this.group.add(
      new Mesh(new IcosahedronGeometry(1, 0), new ShaderMaterial({ uniforms: this.u, side: DoubleSide, vertexShader: vert(' * (1.0 - uGap * 0.35); p = mix(p, normal * 0.79, uBurst * uBurst) + normal * (uGap + 3.2 * (1.0 - (1.0 - uBurst) * (1.0 - uBurst)))'),
        fragmentShader: `${head} void main(){ vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0); float d = dot(n, normalize(vec3(-0.45, 0.85, 0.6))), rim = pow(1.0 - abs(dot(n, normalize(-vP))), 2.0); vec3 c = uCol * mix(0.55, 1.15, smoothstep(-0.5, 0.95, d)); c = mix(c, uHot, clamp(rim * 0.38 + uFlash * 0.7 + uAwake * 0.05, 0.0, 1.0)); if (!gl_FrontFacing) c = mix(uCol, uHot, 0.75); gl_FragColor = vec4(c, 1.0);${COLOR_OUT}}` })),
      new Mesh(new IcosahedronGeometry(0.72, 3), new ShaderMaterial({ uniforms: this.u, vertexShader: vert(''),
        fragmentShader: `${head} void main(){ float f = abs(dot(normalize(vN), normalize(-vP))); gl_FragColor = vec4(mix(uHot, vec3(1.0), smoothstep(0.35, 1.0, f) * 0.75), 1.0);${COLOR_OUT}}` })),
    );
    this.group.visible = false;
  }
  tint(col: Color, hot: Color) { this.u.uCol.value.copy(col); this.u.uHot.value.copy(hot).lerp(WHITE, 0.3); }
  /** 還在殼裡時縮著，隔著半透明的殼隱約看得到 */
  reset(on: boolean) { this.burst = -1; this.u.uBurst.value = 0; this.group.children[1].scale.setScalar(1); this.group.visible = on; this.awake = false; this.t = this.gapT = this.sizeV = 0; this.size = 0.5; this.group.scale.setScalar(0.5); this.u.uGap.value = this.u.uFlash.value = this.u.uAwake.value = 0; }
  wake() { this.awake = true; this.t = 0; }
  crack(n: number) { this.gapT = n * 0.16; this.u.uFlash.value = 1; this.sizeV += 3.4; this.t = 0; }
  /** 最後一下：外殼的每一片往外滑開、縮到不見，裡面的光收掉 */
  blow() { this.awake = false; this.burst = 0; this.u.uFlash.value = 1; }
  /** 沒人碰就轉半分鐘後停下，不耗電 */
  get busy() { return this.group.visible && (this.burst >= 0 || (this.awake && this.t < 30)); }
  step(dt: number, calm: boolean) {
    this.t += dt; dt = Math.min(dt, 0.033);
    if (this.burst >= 0) {
      this.burst += dt / (calm ? 0.35 : 0.85); this.u.uBurst.value = Math.min(1, this.burst); this.u.uFlash.value *= Math.exp(-dt * 3);
      this.group.children[1].scale.setScalar(Math.max(0.001, 1 + this.burst * 1.2 - (this.burst * 2.4) ** 2)); if (this.burst >= 1) this.group.visible = false;
      return;
    }
    const u = this.u, goal = 1.25;
    this.sizeV += ((goal - this.size) * 90 - this.sizeV * (calm ? 19 : 9)) * dt; this.size += this.sizeV * dt;
    this.group.scale.setScalar(this.size * (calm ? 1 : 1 + Math.sin(this.t * 3.2) * 0.025));
    if (!calm) { this.group.rotation.y += dt * (0.7 + this.gapT * 3); this.group.rotation.x += dt * 0.35; }
    u.uGap.value += (this.gapT - u.uGap.value) * (1 - Math.exp(-dt * 12)); u.uFlash.value *= Math.exp(-dt * 5); u.uAwake.value += (1 - u.uAwake.value) * (1 - Math.exp(-dt * 4));
  }
}

// ── 揭開的外殼：打破一面時，格片由中央往外依序浮起、縮掉 ──
const DMAX = 128, LIFT = 0.42;
class Panels {
  readonly mesh: InstancedMesh; private list: { p: Vector3; n: Vector3; q: Quaternion; ax: Vector3; t: number; c: Color }[] = [];
  constructor() {
    this.mesh = new InstancedMesh(new RoundedBoxGeometry(0.94, 0.94, 0.07, 2, 0.034), new ShaderMaterial({
      vertexShader: 'varying vec3 vN; varying vec3 vC; void main(){ vC = instanceColor; vN = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vN; varying vec3 vC; void main(){ float d = dot(normalize(vN), normalize(vec3(-0.45, 0.85, 0.6))); gl_FragColor = vec4(vC * mix(0.7, 1.15, smoothstep(-0.2, 0.95, d)), 1.0);${COLOR_OUT}}`,
    }), DMAX);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(DMAX * 3), 3); this.mesh.count = 0; this.mesh.frustumCulled = false;
  }
  get busy() { return this.list.length > 0 || this.mesh.count > 0; }
  clear() { this.list = []; this.mesh.count = 0; }
  add(at: V3, dir: V3, c: Color) {
    if (this.list.length >= DMAX) this.list.shift();
    const n = new Vector3(...dir), out = new Vector3(...at).addScaledVector(n, -new Vector3(...at).dot(n)), far = out.length();
    this.list.push({ p: new Vector3(...at), n, q: new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), n), ax: far > 0.1 ? n.clone().cross(out).normalize() : new Vector3(n.y, n.z, n.x), t: -far * 0.07, c });
  }
  step(dt: number) {
    const m = new Matrix4(), s = new Vector3(), p = new Vector3(), r = new Quaternion();
    this.list = this.list.filter(b => (b.t += dt) < LIFT);
    this.list.forEach((b, i) => {
      const u = Math.max(0, b.t / LIFT), e = 1 - (1 - u) ** 2;
      this.mesh.setMatrixAt(i, m.compose(p.copy(b.p).addScaledVector(b.n, e * 1.1), r.setFromAxisAngle(b.ax, e * 0.7).multiply(b.q), s.setScalar(1 - u ** 2))); this.mesh.setColorAt(i, b.c);
    });
    this.mesh.count = this.list.length; this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor!.needsUpdate = true;
  }
}

// ── 光尾：尾端剛才經過的軌跡，越舊越細越淡 ──
const TMAX = 14, TN = 14;
class Trails {
  readonly mesh: Mesh; n = 0; private g = new BufferGeometry(); private pos = new Float32Array(TMAX * TN * 6); private col = new Float32Array(TMAX * TN * 8);
  private aP: BufferAttribute; private aC: BufferAttribute;
  constructor() {
    const idx: number[] = [];
    for (let i = 0; i < TMAX; i++) for (let k = 0; k < TN - 1; k++) { const a = (i * TN + k) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    this.aP = new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage); this.aC = new BufferAttribute(this.col, 4).setUsage(DynamicDrawUsage);
    this.g.setAttribute('position', this.aP); this.g.setAttribute('aC', this.aC);
    this.g.setAttribute('aX', new BufferAttribute(Float32Array.from({ length: TMAX * TN * 2 }, (_, i) => (i & 1 ? 1 : -1)), 1)); this.g.setIndex(idx);
    this.mesh = new Mesh(this.g, new ShaderMaterial({
      transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: 'attribute vec4 aC; attribute float aX; varying vec4 vC; varying float vX; void main(){ vC = aC; vX = aX; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec4 vC; varying float vX; void main(){ gl_FragColor = vec4(vC.rgb, vC.a * (1.0 - vX * vX));${COLOR_OUT}}`,
    }));
    this.mesh.visible = false; this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }
  /** view：鏡頭方向（方塊座標），讓光帶永遠正對鏡頭 */
  add(it: Item, c: Color, w: number, h: number, dur: number, a: number, view: Vector3, fr: Frame) {
    if (this.n >= TMAX) return;
    const o = this.n++ * TN;
    for (let k = 0; k < TN; k++) {
      const u = k / (TN - 1), s = TAIL + 0.1 + travel(Math.max(T_PULL, it.t - u * dur)), over = Math.max(0, s - it.track.exit);
      it.track.at(s, fr);
      const { p, t, n } = fr, bx = t[1] * view.z - t[2] * view.y, by = t[2] * view.x - t[0] * view.z, bz = t[0] * view.y - t[1] * view.x, l = Math.hypot(bx, by, bz);
      const ww = l > 0.05 ? w * (1 - u) ** 0.8 * Math.max(0, 1 - over / 20) / l : 0, y = h + over * over * 0.012;
      for (let e = 0; e < 2; e++) {
        const g = e ? ww : -ww, v = ((o + k) * 2 + e) * 3, q = ((o + k) * 2 + e) * 4;
        this.pos[v] = p[0] + n[0] * y + bx * g; this.pos[v + 1] = p[1] + n[1] * y + by * g; this.pos[v + 2] = p[2] + n[2] * y + bz * g;
        this.col[q] = c.r; this.col[q + 1] = c.g; this.col[q + 2] = c.b; this.col[q + 3] = a * (1 - u) ** 1.5;
      }
    }
  }
  end() {
    this.g.setDrawRange(0, this.n * (TN - 1) * 6); this.mesh.visible = this.n > 0;
    if (this.n) this.aP.needsUpdate = this.aC.needsUpdate = true;
  }
}

export interface SceneEvents { onExit(i: number, at: V3): void; onHit(i: number, by: number): void; onIdle(): void }
export interface LaunchOpts { back?: { dir: number; ray: number[] }; delay?: number; streak?: number }

/** 還留在盤面上、可以點選的箭 */
const onBoard = (it: Item) => it.mode === 'rest' || it.mode === 'bump' || it.mode === 'intro';

const GOLD = '#ffb81f';
const STEP = 10; // 每個直角圓弧分幾段
const MAXR = 600, knot = new Float64Array(MAXR);
/** 箭身在弧長 a..b 之間該放截面的位置：只在圓弧上加密，而且固定在軌道上，移動時輪廓不會抖 */
function knots(tk: Track, a: number, b: number): number {
  let n = 0; knot[n++] = a;
  const add = (s: number) => { if (s > knot[n - 1] + 1e-4 && s < b - 1e-4 && n < MAXR - 1) knot[n++] = s; };
  for (const g of tk.segs) {
    if (g.s > b) break;
    if (g.t2 && g.s + g.len > a) for (let k = 0; k <= STEP; k++) add(g.s + g.len * k / STEP);
  }
  if (b > tk.exit - 0.2) for (let s = tk.exit - 0.2, k = 0; s < b && k < 60; s += k < 4 ? 0.3 : 0.9, k++) add(s);
  knot[n++] = b;
  return n;
}
/** 整段飛行過程最多同時會用到幾圈截面；另留餘裕給掉頭後的路線 */
function ringBudget(tk: Track, cells: number): number {
  let m = 0;
  for (let s = 0; s < tk.exit + 1; s += 0.25) m = Math.max(m, knots(tk, s - 0.3, s + tk.body + 0.3));
  return Math.max(m, 8 + Math.ceil(cells / 0.9)) + STEP * 2 + 4;
}

export class Stage {
  readonly renderer: WebGLRenderer;
  private scene = new Scene();
  private cam = new PerspectiveCamera(26, 1, 1, 400);
  private root = new Group();
  private spin = new Group();
  private mesh?: Mesh; private shadow?: Mesh; private outline?: Mesh; private boxes: Mesh[] = []; private dots?: InstancedMesh; private tiles?: Mesh; private folds: Fold[] = [];
  private aMat = arrowMat(); private sMat = shadowMat(); private oMat = outlineMat(); private bMat = boxMat(); private mats = [this.bMat]; private dMat = dotMat();
  private guide: InstancedMesh; private bits = new Bits(); private rings = new Rings(); private ripI = 0; private trails = new Trails();
  private items: Item[] = [];
  private theme!: Theme;
  private pos!: Float32Array; private nor!: Float32Array; private up!: Float32Array; private hgt!: Float32Array; private col!: Float32Array; private arc!: Float32Array; private flag!: Float32Array;
  level?: Level;
  ev: SceneEvents = { onExit() {}, onHit() {}, onIdle() {} };

  // 視角
  zoom = 1; private zoomT = 1; panX = 0; panY = 0; private panTX = 0; private panTY = 0;
  // 只存水平角與俯仰角：拖曳繞一圈回到原點，方塊也回到原姿態，不會累積滾轉
  private yaw = 0; private pitch = 0; private rot = new Quaternion(); private viewT: { yaw: number; pitch: number } | null = null;
  private velX = 0; private velY = 0; private tiltX = 0; private tiltY = 0; private tiltTX = 0; private tiltTY = 0;
  autoSpin = 0;
  private insets = { top: 90, bottom: 110, left: 0, right: 0 };
  private fit = 1; private W = 1; private H = 1; private unit = 1;
  private clock = 0; private wake = 0.5; private dpr = 1; private slow = 0; private frames = 0;
  /** 降解析度的試用期：剩幾幀、降之前與之後的平均幀時；沒有變快就還原，不再嘗試 */
  private trial = 0; private dtAvg = 0.016; private dtWas = 0; private keepRes = false;
  private hold: { i: number; blocked: number; k?: number; t: number } | null = null;
  private hint = -1;
  private dotOf = new Map<number, number>(); private show!: InstancedBufferAttribute;
  calm = false; private skin: Skin = SKINS[0]; private head = headShape(SKINS[0]);
  private core: Mesh; private coreLv = 0; private coreT = 0;
  /** 技能選目標中；熱度：短時間內起飛越多支，特效越收斂 */
  private picking = false; private heat = 0;
  /** 每面的掃光進度（負值為延遲）與透明度目標 */
  private sweep = [0, 0, 0, 0, 0, 0]; private openT = [0, 0, 0, 0, 0, 0];
  /** Boss 戰：由外到內的邊長、已經打破的面（層*6+面）、鏡頭對準的邊長 */
  private sizes: number[] = []; private broken = new Set<number>(); private span = 1; private spanT = 1;
  /** 連擊的邊框光：目標、目前值 */
  /** 最後一層的裂痕：目標與目前值 */
  private crackT = 0; private crackV = 0;
  /** 打擊感：定格剩幾秒、閃白、護盾目標與目前值 */
  private stopT = 0; private hitV = 0; private guardT = 0; private guardV = 0;
  private edgeT = 0; private edge = 0; private edgeHold = 0;
  private panels = new Panels(); private gem = new Core();
  private off = new Vector3(); private offV = new Vector3(); private punch = 0; private punchV = 0; private quake = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0, 0);
    this.cam.position.z = 100;
    this.scene.add(this.root); this.root.add(this.spin);
    // 路線預覽：一串指著前進方向的小箭號
    const disc = new BufferGeometry(); disc.setAttribute('position', new BufferAttribute(new Float32Array([0, 0.16, 0, -0.15, -0.12, 0, 0, -0.05, 0, 0.15, -0.12, 0]), 3)); disc.setIndex([0, 1, 2, 0, 2, 3]);
    disc.setAttribute('aShow', new InstancedBufferAttribute(new Float32Array(64).fill(-9), 1));
    this.guide = new InstancedMesh(disc, dotMat(), 64);
    this.guide.count = 0; this.guide.frustumCulled = false; this.guide.renderOrder = 5;
    // 核心光：清得越多越亮，隔著外殼透出來
    this.core = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, uniforms: { uCol: { value: new Color() }, uA: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uCol; uniform float uA; varying vec2 vU; void main(){ float r = length(vU), g = pow(max(0.0, 1.0 - r), 2.2); gl_FragColor = vec4(uCol, g * uA);
      #include <colorspace_fragment>
      }` }));
    this.core.renderOrder = -1; this.core.visible = false; this.core.frustumCulled = false;
    this.root.add(this.core);
    this.spin.add(this.guide, this.gem.group, this.panels.mesh, this.rings.mesh, this.bits.mesh, this.trails.mesh);
    canvas.addEventListener('webglcontextrestored', () => this.poke(1));
    this.resize();
  }

  poke(s = 0.4) { this.wake = Math.max(this.wake, s); }
  get isBox() { return this.level?.topo.shape.kind === 'box'; }
  /** 一格在螢幕上約幾 px */
  get cellPx() { return this.unit * this.zoom; }

  setInsets(top: number, bottom: number, left = 0, right = 0) { this.insets = { top, bottom, left, right }; this.resize(); }

  resize() {
    this.W = this.canvas.clientWidth || innerWidth; this.H = this.canvas.clientHeight || innerHeight;
    if (!this.dpr || this.fullDpr() !== this.lastFull) { this.dpr = this.lastFull = this.fullDpr(); this.trial = 0; this.slow = 0; }
    this.applySize();
    this.refit();
  }
  /** 完整解析度：普通螢幕也多取樣，箭的邊緣才平滑；總像素設上限，大螢幕才跑得動 */
  private lastFull = 0;
  private fullDpr() { if (this.quality === 'save') return 1; if (this.quality === 'max') return Math.max(1, Math.min(Math.max(devicePixelRatio || 1, 2), 3, Math.sqrt(1.2e7 / (this.W * this.H)))); return Math.max(1, Math.min(Math.max(devicePixelRatio || 1, 1.5), 2.5, Math.sqrt(6.5e6 / (this.W * this.H)))); }
  private applySize() {
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.W, this.H, false);
    this.cam.aspect = this.W / this.H; this.cam.updateProjectionMatrix();
    this.poke();
  }
  private worldH() { return 2 * 100 * Math.tan((this.cam.fov * Math.PI) / 360); }
  private refit() {
    const s = this.level?.topo.shape;
    if (!s) return;
    const px = this.worldH() / this.H;
    const aw = Math.min(this.W - this.insets.left - this.insets.right, 760) - 28, ah = Math.max(120, this.H - this.insets.top - this.insets.bottom - 16);
    let w: number, h: number;
    if (s.kind === 'flat') { w = s.w + 0.3; h = s.h + 0.3; }
    else { const d = this.level!.topo.lay ? this.span * Math.sqrt(3) : Math.hypot(s.a, s.b, s.c); w = d * 0.94; h = d * 0.97; }
    this.fit = Math.min((aw * px) / w, (ah * px) / h, 76 * px);
    this.unit = this.fit / px;
    this.poke();
  }

  setTheme(t: Theme) {
    this.theme = t;
    this.bMat.uniforms.uCol.value.set(t.face);
    if (t.dark) this.bMat.uniforms.uCol.value.lerp(new Color(t.dot), 0.3);
    const face = this.bMat.uniforms.uCol.value as Color, glow = new Color(t.glow), bad = new Color(t.bad);
    this.bMat.uniforms.uHot.value.copy(t.dark ? new Color(t.accent).lerp(WHITE, 0.25) : face.clone().lerp(glow, 0.7));
    const core = this.core.material as ShaderMaterial;
    core.uniforms.uCol.value.set(t.dark ? t.accent : t.arrows[1]); core.blending = t.dark ? AdditiveBlending : NormalBlending;
    const a = this.aMat.uniforms; a.uFaceC.value.copy(face); a.uLock.value.set(t.dot).lerp(new Color(t.face), 0.25);
    for (const u of [this.sMat.uniforms, this.oMat.uniforms]) { u.uGlow.value.copy(glow); u.uBad.value.copy(bad); }
    this.dress(); this.tint(); this.dMat.uniforms.uCol.value.set(t.dot); this.dMat.uniforms.uHot.value.set(t.accent);
    (this.guide.material as ShaderMaterial).uniforms.uCol.value.set(t.ink);
    this.sMat.uniforms.uCol.value.set(t.dark ? new Color(t.face).multiplyScalar(0.12) : new Color(t.ink)); this.sMat.uniforms.uA.value = t.dark ? 0.42 : 0.26;
    this.aMat.uniforms.uSkin.value = SKINS.indexOf(this.skin);
    this.items.forEach((it, i) => { this.paint(it, i); it.dirty = true; });
    this.poke();
  }
  /** 內層的外殼顏色跟外層拉開一點，越裡面越亮 */
  private dress() {
    this.gem.tint(new Color(this.theme.accent).lerp(new Color(this.theme.bad), 0.45), new Color(this.theme.accent));
    this.mats.forEach((m, l) => { if (!l) return; m.uniforms.uCol.value.copy(this.bMat.uniforms.uCol.value).lerp(new Color(this.theme.dot), (this.theme.dark ? 0.34 : 0.22) * l); m.uniforms.uHot.value.copy(this.bMat.uniforms.uHot.value); });
  }
  private tint() {
    if (!this.tiles) return;
    const u = (this.tiles.material as ShaderMaterial).uniforms, t = this.theme, f = new Color(t.face);
    // glow 跟該主題每一種箭色都分得開：深色主題拿它畫圖案，淺色主題拿它當底
    if (t.dark) { u.uLo.value.copy(f).multiplyScalar(0.32); u.uHi.value.set(t.glow); } else { u.uLo.value.set(t.glow); u.uHi.value.copy(f); }
    u.uInk.value.set(t.onAccent);
    u.uOn.value.set(t.accent);
  }
  setSkin(id: string) { this.skin = SKINS.find(k => k.id === id) ?? SKINS[0]; this.head = headShape(this.skin); if (this.theme) this.setTheme(this.theme); }
  private paint(it: Item, i: number) { it.color.set(it.key === 3 ? GOLD : this.theme.arrows[this.level!.arrows[i].color]); }

  load(level: Level, gone: Set<number>, intro = true) {
    this.level = level;
    for (const m of [this.shadow, this.outline, ...this.boxes, this.dots, this.tiles, this.mesh]) if (m) { this.spin.remove(m); m.geometry.dispose(); if (m instanceof InstancedMesh) m.dispose(); }
    this.boxes = []; this.mats.slice(1).forEach(m => m.dispose()); this.mats = [this.bMat]; this.broken.clear(); this.panels.clear(); this.stopT = this.hitV = this.guardT = this.guardV = 0; this.gem.reset(!!level.spec.nest); this.crackT = this.crackV = 0; this.bMat.uniforms.uCrack.value = 0; this.edge = this.edgeT = 0; this.tiles = undefined; this.guide.count = 0; this.hold = null; this.hint = -1; this.picking = false; this.heat = 0;
    this.bits.clear(); this.rings.clear(); this.bMat.uniforms.uSweep.value.fill(0); this.bMat.uniforms.uGone.value.fill(0); this.bMat.uniforms.uEdge.value = 0;
    const { topo } = level;

    let verts = 0;
    this.items = level.arrows.map((a, i) => {
      const own = level.own?.[i] ?? level.rays[i].length, track = new Track(topo, a.cells, a.dir, level.rays[i].slice(0, own));
      // 離開自己那面之後，每飛一格就穿過外面一層
      for (let k = own; k < level.rays[i].length; k++) track.ahead.push(track.exit + 1 + k - own);
      const rings = ringBudget(track, a.cells.length) + CAP * 2;
      const it: Item = {
        track, off: verts, rings, mode: gone.has(i) ? 'gone' : 'rest', t: 0, delay: 0, hitAt: 0, hitDone: false, by: -1, exited: false, streak: 1,
        color: new Color(), failed: 0, locked: false, lock: 0, key: 0, dim: 0, dirty: true, flash: 0, glow: 0, shake: 0, head: 1, jolt: 0, push: [0, 0, 0],
      };
      verts += rings * K + HV;
      return it;
    });
    this.pos = new Float32Array(verts * 3); this.nor = new Float32Array(verts * 3); this.up = new Float32Array(verts * 4);
    this.hgt = new Float32Array(verts); this.arc = new Float32Array(verts * 4); this.col = new Float32Array(verts * 4); this.flag = new Float32Array(verts * 4);
    const idx = new Uint32Array(this.items.reduce((s, it) => s + (it.rings - 1) * (K - 1) * 6 + HEAD_TRI * 3, 0));
    let q = 0;
    for (const it of this.items) {
      for (let r = 0; r < it.rings - 1; r++) for (let k = 0; k < K - 1; k++) {
        const a = it.off + r * K + k, b = a + K;
        idx[q++] = a; idx[q++] = b; idx[q++] = a + 1; idx[q++] = a + 1; idx[q++] = b; idx[q++] = b + 1;
      }
      const h = it.off + it.rings * K;
      headTris((a, b, c) => { idx[q++] = h + a; idx[q++] = h + b; idx[q++] = h + c; });
    }
    const g = new BufferGeometry();
    const dyn = (arr: Float32Array, n: number) => { const b = new BufferAttribute(arr, n); b.setUsage(DynamicDrawUsage); return b; };
    g.setAttribute('position', dyn(this.pos, 3)); g.setAttribute('normal', dyn(this.nor, 3)); g.setAttribute('aUp', dyn(this.up, 4));
    g.setAttribute('aH', dyn(this.hgt, 1)); g.setAttribute('aS', dyn(this.arc, 4)); g.setAttribute('aColor', dyn(this.col, 4)); g.setAttribute('aF', dyn(this.flag, 4));
    g.setIndex(new BufferAttribute(idx, 1));
    this.mesh = new Mesh(g, this.aMat); this.shadow = new Mesh(g, this.sMat); this.outline = new Mesh(g, this.oMat);
    this.mesh.frustumCulled = this.shadow.frustumCulled = this.outline.frustumCulled = false; this.outline.visible = false;
    this.shadow.renderOrder = 1; this.mesh.renderOrder = 2; this.outline.renderOrder = 3;
    this.spin.add(this.shadow, this.mesh, this.outline);

    const sh = topo.shape;
    if (sh.kind === 'box') {
      this.sizes = level.spec.nest ?? [sh.a];
      this.sizes.forEach((n, l) => {
        const mat = l ? this.bMat.clone() : this.bMat; if (l) this.mats.push(mat);
        mat.uniforms.uHalf.value = n / 2;
        const geo = level.spec.nest ? new RoundedBoxGeometry(n, n, n, 6, EDGE) : new RoundedBoxGeometry(sh.a, sh.b, sh.c, 6, EDGE), box = new Mesh(geo, mat);
        box.renderOrder = -l; this.boxes.push(box); this.spin.add(box);
        if (!level.spec.nest) return;
        // 內壁：打破一面之後，從洞口看得到外殼的厚度
        const back = new Mesh(geo, mat.clone()); (back.material as ShaderMaterial).uniforms = mat.uniforms; (back.material as ShaderMaterial).side = BackSide; (back.material as ShaderMaterial).depthWrite = false;
        back.renderOrder = -20 + l; this.boxes.push(back); this.spin.add(back);
      });
      if (this.theme) this.dress();
    } else this.sizes = [];
    this.sweep = new Array(6 * Math.max(1, this.sizes.length)).fill(0); this.openT = [...this.sweep];
    this.core.visible = sh.kind === 'box'; this.core.scale.setScalar(sh.kind === 'box' ? sh.a * 0.62 : 1);
    this.folds = [...foldsOf(level, gone).values()];
    if (this.folds.length || topo.bend.some(b => b >= 0)) { this.tiles = tileMesh(topo, this.folds); if (this.theme) this.tint(); if (intro && !this.calm) (this.tiles.material as ShaderMaterial).uniforms.uBorn.value = this.clock; this.spin.add(this.tiles); }
    const solid = [...topo.solid.keys()].filter(c => topo.solid[c]);
    this.dots = new InstancedMesh(new CircleGeometry(0.06, 16), this.dMat, solid.length);
    this.dots.frustumCulled = false;
    this.show = new InstancedBufferAttribute(new Float32Array(solid.length).fill(-9), 1);
    this.dots.geometry.setAttribute('aShow', this.show);
    this.dotOf = new Map(solid.map((c, i) => [c, i]));
    level.arrows.forEach((a, i) => { if (!gone.has(i)) for (const c of a.cells) this.show.setX(this.dotOf.get(c)!, 1e9); });
    const m = new Matrix4(), qn = new Quaternion(), z = new Vector3(0, 0, 1), one = new Vector3(1, 1, 1);
    solid.forEach((c, i) => {
      const n = new Vector3(...DIRS[topo.nor[c]]);
      this.dots!.setMatrixAt(i, m.compose(new Vector3(...topo.pos[c]).addScaledVector(n, 0.006), qn.setFromUnitVectors(z, n), one));
    });
    this.spin.add(this.dots);

    const left = new Set<number>(); level.arrows.forEach((a, i) => { if (!gone.has(i)) for (const c of a.cells) left.add((topo.lay?.[c] ?? 0) * 6 + topo.nor[c]); });
    for (let n = 0; n < this.openT.length; n++) {
      const open = sh.kind === 'box' && !left.has(n), l = (n / 6) | 0;
      this.openT[n] = this.mats[l].uniforms.uOpen.value[n % 6] = open ? 1 : 0;
      if (open && topo.lay && (l < this.sizes.length - 1 || gone.size === level.arrows.length)) this.vanish(n);
    }
    if (topo.lay) { const k = this.sizes.length - 1, L = level.layer!, all = L.filter(x => x === k).length; this.crackT = this.crackV = [...gone].filter(i => L[i] === k).length / all; this.mats[k].uniforms.uCrack.value = this.crackV; }
    this.aim(); this.span = this.spanT;

    this.zoom = this.zoomT = 1; this.panX = this.panY = this.panTX = this.panTY = 0;
    this.tiltX = this.tiltY = this.tiltTX = this.tiltTY = 0; this.velX = this.velY = 0; this.viewT = null;
    this.off.set(0, 0, 0); this.offV.set(0, 0, 0); this.punch = this.punchV = this.quake = 0;
    this.home(false);
    if (intro && !this.calm) {
      const R = Math.max(...topo.pos.map(p => Math.hypot(...p)));
      this.items.forEach((it, i) => {
        if (it.mode === 'gone') return;
        const p = topo.pos[level.arrows[i].cells[0]];
        it.mode = 'intro'; it.t = 0; it.delay = (Math.hypot(...p) / R) * 0.35 + (i % 5) * 0.02;
      });
      if (this.isBox) { this.viewT = { yaw: this.yaw, pitch: this.pitch }; this.turn(-1.9, 0.25); this.punch = -0.5; }
    }
    this.items.forEach((it, i) => this.paint(it, i));
    this.refit(); this.poke(1.5);
  }

  setLocked(i: number, on: boolean) {
    const it = this.items[i];
    if (it.locked === on) return;
    it.locked = on; it.dirty = true;
    if (on) it.lock = 1; else it.shake = Math.max(it.shake, 0.4); // 解鎖後由 frame() 把 lock 收到 0
    this.poke();
  }
  /** 箭身記號：1 帶著鑰匙（金環）、2 連動（鏈節）、3 金箭 */
  setMark(i: number, m: 0 | 1 | 2 | 3) { const it = this.items[i]; it.key = m; this.paint(it, i); it.dirty = true; this.poke(); }
  /** 金箭離開：一圈金色火花 */
  sparkle(i: number) {
    const cs = this.level!.arrows[i].cells, topo = this.level!.topo, c = new Color(GOLD).lerp(WHITE, 0.25);
    cs.forEach((id, k) => { for (let m = 0; m < (this.calm ? 1 : 6); m++) {
      const n = new Vector3(...DIRS[topo.nor[id]]), v = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(5).addScaledVector(n, 3);
      this.bits.add({ p: new Vector3(...topo.pos[id]).addScaledVector(n, 0.2), v, t: -k * 0.03, c, max: 0.7 + Math.random() * 0.4, size: 0.1, long: m % 2 ? 2.4 : 0, a: 1, drag: 3 });
    } });
    this.poke(1.5);
  }
  /** 技能選目標：清單內的箭輕輕呼吸，其餘淡出；null 結束 */
  setPick(ids: number[] | null) {
    this.picking = !!ids;
    this.items.forEach((it, i) => { it.dim = ids && !ids.includes(i) ? 1 : 0; it.dirty = true; });
    this.poke();
  }

  /** 回到預設視角；立方體為三面可見的等角姿態 */
  home(smooth = true) {
    this.zoomT = 1; this.panTX = this.panTY = 0;
    const v = this.isBox ? { yaw: this.near(-0.68), pitch: 0.56 } : { yaw: 0, pitch: 0 };
    if (smooth) this.viewT = v; else { this.yaw = v.yaw; this.pitch = v.pitch; this.orient(); this.viewT = null; }
    this.velX = this.velY = 0;
    this.poke();
  }

  // ── 手勢 ──
  /** 設定：轉動靈敏度、放手後的滑行 */
  sense = 1; glide = true;
  private quality: 'auto' | 'save' | 'max' = 'auto';
  setGlass(a: number) { for (const m of [this.bMat, ...this.mats]) m.uniforms.uAlpha.value = a; this.poke(); }
  setQuality(q: 'auto' | 'save' | 'max') { if (q === this.quality) return; this.quality = q; this.keepRes = false; this.trial = 0; this.slow = 0; if (this.W) this.resize(); }
  drag(dx: number, dy: number) {
    this.viewT = null; this.autoSpin = 0;
    if (this.isBox) {
      const k = this.sense * 2.6 / (this.unit * this.zoom * Math.hypot(...this.dims()) * 0.5);
      this.turn(dx * k, dy * k);
      this.velX = 0; this.velY = 0;
    } else if (this.zoomT > 1.02) {
      const px = this.worldH() / this.H;
      this.panX = this.panTX += dx * px; this.panY = this.panTY -= dy * px; this.clampPan();
    } else {
      this.tiltTX = Math.max(-0.3, Math.min(0.3, this.tiltTX + dx * 0.0018));
      this.tiltTY = Math.max(-0.3, Math.min(0.3, this.tiltTY + dy * 0.0018));
    }
    this.poke();
  }
  release(vx: number, vy: number) {
    this.tiltTX = this.tiltTY = 0;
    if (!this.glide) { this.velX = this.velY = 0; this.poke(); return; }
    if (this.isBox) {
      const k = this.sense * 2.6 / (this.unit * this.zoom * Math.hypot(...this.dims()) * 0.5), c = (v: number) => Math.max(-14, Math.min(14, v * k));
      this.velX = c(vx); this.velY = c(vy);
    }
    this.poke();
  }
  private dims(): V3 { const s = this.level!.topo.shape; return s.kind === 'box' ? [s.a, s.b, s.c] : [s.w, s.h, 0]; }
  private orient() { this.rot.setFromAxisAngle(X, this.pitch).multiply(Q.setFromAxisAngle(Y, this.yaw)); }
  private turn(ax: number, ay: number) {
    this.yaw += ax; this.pitch += ay;
    if (Math.abs(this.pitch) > MAXP) { this.pitch = Math.sign(this.pitch) * MAXP; this.velY = 0; }
    this.orient();
  }
  /** 跟目前水平角最接近的等價角度，避免轉回去時多繞幾圈 */
  private near(a: number) { return a + Math.round((this.yaw - a) / (2 * Math.PI)) * 2 * Math.PI; }
  get view() { return { yaw: this.yaw, pitch: this.pitch }; }
  /** 鍵盤轉動：以固定角度平滑轉過去；平面放大時改為平移 */
  nudge(x: number, y: number) {
    if (this.isBox) { const v = this.viewT ?? this.view; this.viewT = { yaw: v.yaw + x * Math.PI / 8, pitch: Math.max(-MAXP, Math.min(MAXP, v.pitch + y * 0.3)) }; this.velX = this.velY = 0; }
    else if (this.zoomT > 1.02) this.drag(-x * 60, -y * 60);
    this.poke();
  }
  pinch(f: number, cx: number, cy: number) {
    const old = this.zoomT;
    this.zoomT = Math.max(0.75, Math.min(this.maxZoom(), this.zoomT * f));
    if (!this.isBox) {
      const px = this.worldH() / this.H, k = this.zoomT / old;
      const x = (cx - this.W / 2) * px - this.baseX(), y = (this.H / 2 - cy) * px - this.baseY();
      this.panTX = x - (x - this.panTX) * k; this.panTY = y - (y - this.panTY) * k;
      this.clampPan(); this.panX = this.panTX; this.panY = this.panTY;
    }
    this.zoom = this.zoomT;
    this.poke();
  }
  endPinch() { if (this.zoomT < 1) { this.zoomT = 1; this.panTX = this.panTY = 0; } this.poke(); }
  private maxZoom() { return Math.max(1.6, 78 / this.unit); }
  private baseX() { return ((this.insets.left - this.insets.right) / 2) * (this.worldH() / this.H); }
  private baseY() { return ((this.insets.bottom - this.insets.top) / 2) * (this.worldH() / this.H); }
  private clampPan() {
    const [w, h] = this.dims(), f = this.fit * this.zoomT;
    const px = this.worldH() / this.H;
    const mx = Math.max(0, (w * f - this.W * px) / 2 + f * 1.5), my = Math.max(0, (h * f - (this.H - this.insets.top - this.insets.bottom) * px) / 2 + f * 1.5);
    this.panTX = Math.max(-mx, Math.min(mx, this.panTX)); this.panTY = Math.max(-my, Math.min(my, this.panTY));
    this.panX = Math.max(-mx, Math.min(mx, this.panX)); this.panY = Math.max(-my, Math.min(my, this.panY));
  }

  /** 螢幕座標 → 最近的箭。容許手指偏差約 26px，直接命中永遠優先。 */
  pick(x: number, y: number): number {
    if (!this.level) return -1;
    this.sync();
    const rc = new Raycaster();
    rc.setFromCamera(new Vector2((x / this.W) * 2 - 1, 1 - (y / this.H) * 2), this.cam);
    const inv = this.spin.matrixWorld.clone().invert();
    const o = rc.ray.origin.clone().applyMatrix4(inv), d = rc.ray.direction.clone().transformDirection(inv);
    const topo = this.level.topo;
    let hit: Vector3 | null = null, face = 4, lay = 0;
    if (!this.isBox) hit = o.clone().addScaledVector(d, -o.z / d.z);
    else {
      // 由外往內找：打破的面讓手指穿過去，點到裡面那層
      for (let l = 0; l < this.sizes.length && !hit; l++) {
        const s = topo.lay ? [this.sizes[l], this.sizes[l], this.sizes[l]] : this.dims(); let tn = -1e9, tf = 1e9, f0 = 4;
        for (let a = 0; a < 3; a++) {
          const oa = o.getComponent(a), da = d.getComponent(a) || 1e-9;
          let t1 = (-s[a] / 2 - oa) / da, t2 = (s[a] / 2 - oa) / da, f = a * 2 + 1;
          if (t1 > t2) { [t1, t2] = [t2, t1]; f = a * 2; }
          if (t1 > tn) { tn = t1; f0 = f; }
          tf = Math.min(tf, t2);
        }
        if (tn > tf || this.broken.has(l * 6 + f0)) continue;
        hit = o.clone().addScaledVector(d, tn); face = f0; lay = l;
      }
      if (!hit) return -1;
    }
    const tol = Math.max(0.6, Math.min(1.25, 26 / this.cellPx));
    let best = -1, bd = tol;
    const fr: Frame = { p: [0, 0, 0], t: [0, 0, 0], n: [0, 0, 0] };
    const fn = DIRS[face];
    this.items.forEach((it, i) => {
      if (!onBoard(it) || (this.level!.layer?.[i] ?? 0) !== lay) return;
      const cells = this.level!.arrows[i].cells;
      if (!cells.some(c => topo.nor[c] === face && Math.hypot(topo.pos[c][0] - hit!.x, topo.pos[c][1] - hit!.y, topo.pos[c][2] - hit!.z) < 2.2)) return;
      for (let s = -0.1; s <= it.track.body + TIP; s += 0.12) {
        it.track.at(s, fr);
        if (fr.n[0] * fn[0] + fr.n[1] * fn[1] + fr.n[2] * fn[2] < 0.6) continue;
        const q = Math.hypot(fr.p[0] - hit!.x, fr.p[1] - hit!.y, fr.p[2] - hit!.z) - (s > it.track.body - 0.15 ? 0.1 : 0);
        if (q < bd) { bd = q; best = i; }
      }
    });
    return best;
  }

  // ── 棋局動作 ──
  /**
   * 起飛。delay：連發時的等待毫秒；streak：同色連發數，光尾略強；
   * back：掉頭，箭頭先換到另一端，再沿 ray 離開。
   */
  launch(i: number, o: LaunchOpts = {}) {
    const it = this.items[i], cells = this.level!.arrows[i].cells, wait = (o.delay ?? 0) / 1000, seq = o.back ? [...cells].reverse() : cells;
    // 尾巴滑過去的那一刻，底下的格點才浮出來
    const t0 = this.clock + wait + (o.back ? T_FLIP : 0);
    seq.forEach((c, k) => this.show.setX(this.dotOf.get(c)!, t0 + when(k + 0.4)));
    this.show.needsUpdate = true;
    it.back = o.back; it.streak = o.streak ?? 1; it.exited = false; it.dim = 0; it.t = 0; it.delay = wait; it.mode = 'wait'; it.dirty = true;
    if (this.folds.length) {
      // 沒有別的箭要從這裡翻過去了，路標就收掉
      const at = this.tiles!.geometry.getAttribute('aOut') as BufferAttribute, ids = this.tiles!.geometry.getAttribute('aId');
      this.folds.forEach((f, k) => f.users.forEach((u, side) => { if (u.delete(i) && !u.size) for (let v = 0; v < ids.count; v++) if (ids.getX(v) === k) at.setComponent(v, side, t0 + 0.25); })); at.needsUpdate = true;
    }
    if (this.hint === i) this.hint = -1;
    this.setHold(null); this.poke();
  }
  private liftoff(i: number) {
    this.items[i].mode = 'fly'; this.heat++;
    // 後座力：方塊往反方向輕輕一頓；連發時收斂
    if (!this.calm) { this.offV.addScaledVector(this.exitDir(i), -this.fit * 2.7 / (1 + this.heat * 0.4)); this.punchV += 1.1 / (1 + this.heat * 0.6); if (this.level?.topo.lay) this.hitV = Math.max(this.hitV, 0.16); }
  }
  private exitDir(i: number) { const f: Frame = { p: [0, 0, 0], t: [0, 0, 0], n: [0, 0, 0] }; this.items[i].track.at(this.items[i].track.exit + 1, f); return new Vector3(...f.t).applyQuaternion(this.spin.quaternion); }
  bump(i: number, k: number, by: number) {
    const it = this.items[i];
    const cells = by >= 0 ? this.level!.arrows[by].cells : [], c = this.level!.rays[i][k];
    // 箭尖剛好碰到對方：對方若是箭頭那格比較寬
    const reach = c === cells[cells.length - 1] ? 0.26 : 0.15;
    it.wall = k >= (this.level!.own?.[i] ?? 1e9) ? DIRS[this.level!.topo.nor[c]] : undefined;
    it.mode = 'bump'; it.t = 0; it.hitDone = false; it.by = by; it.hitAt = Math.max(0.08, (it.track.ahead[k] ?? it.track.body + 1) - it.track.body - TIP - reach);
    this.setHold(null); this.poke(1);
  }
  /** 撞擊：接觸點一小撮火花，被撞的箭沿撞擊方向彈一下並亮起外框 */
  private impact(i: number) {
    const it = this.items[i], f: Frame = { p: [0, 0, 0], t: [0, 0, 0], n: [0, 0, 0] };
    it.track.at(it.track.body + it.hitAt + TIP, f);
    if (it.by >= 0) { const b = this.items[it.by]; b.jolt = 1; b.push = [...f.t]; }
    const p = new Vector3(...f.p).addScaledVector(new Vector3(...f.n), 0.2), t = new Vector3(...f.t), side = new Vector3(...f.n).cross(t), up = new Vector3(...f.n);
    const c = this.airy(it.color, 0.55);
    if (it.wall) this.rings.add([p.x, p.y, p.z], it.wall, new Color(this.theme.bad), 1.5);
    this.bits.add({ p: p.clone(), c: new Color(this.arrowColor(i)).lerp(WHITE, 0.75), max: 0.16, size: 0.24, grow: 0.6, a: 1 });
    if (this.calm) return;
    for (let k = 0; k < 8; k++) {
      const a = (k / 7 - 0.5) * 2.6 + (Math.random() - 0.5) * 0.25, sp = 5.5 + Math.random() * 3;
      this.bits.add({ p: p.clone(), v: side.clone().multiplyScalar(Math.sin(a) * sp).addScaledVector(t, -Math.cos(a) * sp * 0.7).addScaledVector(up, 1 + Math.random() * 1.5), c, max: 0.26 + Math.random() * 0.1, size: 0.06, long: 3.8, a: 1, drag: 9 });
    }
    this.offV.addScaledVector(t.applyQuaternion(this.spin.quaternion), this.fit * 2.2); this.stopT = 0.045; this.quake = Math.max(this.quake, 0.28);
  }
  /** 光尾與煙的顏色：深色主題上的亮箭往白提亮，深色的箭保持原色才看得見 */
  private airy(c: Color, k: number) { return c.clone().lerp(WHITE, this.theme.dark && c.g * 0.7 + c.r * 0.25 > 0.12 ? k : 0.05); }
  private ripple(p: V3) { (this.dMat.uniforms.uRip.value as Vector4[])[this.ripI].set(...p, this.clock); this.ripI = (this.ripI + 1) % 5; this.poke(1.4); }
  /** 離開盤面：光環、碎片，加一小團同色輕煙 */
  private puff(at: V3, dir: V3, color: string) {
    if (this.calm) return;
    const n = Math.max(1, Math.round(6 / (1 + this.heat * 0.35))), d = new Vector3(...dir), u = new Vector3(...this.fr.n), w = u.clone().cross(d), c = this.airy(new Color(color), 0.3);
    this.rings.add(at, dir, new Color(color), 1.5 / (1 + this.heat * 0.08)); this.ripple(at);
    // 箭鏃碎片：沿離開方向散開
    for (let k = 0, m = Math.max(3, Math.round(11 / (1 + this.heat * 0.22))); k < m; k++) {
      const a = (k / m) * Math.PI * 2 + Math.random() * 0.8, sp = 3.2 + Math.random() * 3.4;
      this.bits.add({ p: new Vector3(...at).addScaledVector(u, 0.12), v: w.clone().multiplyScalar(Math.cos(a) * sp).addScaledVector(u, Math.sin(a) * sp).addScaledVector(d, 1.5 + Math.random() * 4), c: new Color(color), max: 0.45 + Math.random() * 0.35, size: 0.13 + Math.random() * 0.1, drag: 2.6, shard: true });
    }
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + Math.random();
      this.bits.add({ p: new Vector3(...at).addScaledVector(u, 0.1), v: w.clone().multiplyScalar(Math.cos(a) * 2.2).addScaledVector(u, Math.sin(a) * 1.4 + 0.5).addScaledVector(d, 1.2 + Math.random()), c, max: 0.42 + Math.random() * 0.12, size: 0.13 + Math.random() * 0.07, grow: 1.1, a: 0.42, drag: 5 });
    }
  }
  /** 失誤過：原色保留，尾端多一截裂痕 */
  markFailed(i: number) { const it = this.items[i]; it.failed = 1; it.dirty = true; this.poke(); }
  setProgress(p: number) { this.coreT = p; this.poke(); }
  /** 清空一面：一道光掃過，之後這面留得更透 */
  faceClear(n: number) {
    if (this.level?.topo.lay) {
      // 最後一層不會一面一面開：整顆越裂越多，清光才一起揭開
      if (((n / 6) | 0) < this.sizes.length - 1) this.shatter(n); else { this.edge = 0.8; this.poke(1); }
      return;
    }
    this.sweep[n] = 0.001; this.openT[n] = 1; if (!this.calm) this.punchV += 1.6; this.poke(1);
  }
  /** 某一面的外殼與格點直接消失 */
  private vanish(n: number) {
    const l = (n / 6) | 0, t = this.level!.topo; this.broken.add(n); this.mats[l].uniforms.uGone.value[n % 6] = 1;
    t.nor.forEach((f, c) => { if (f === n % 6 && t.lay![c] === l) this.show.setX(this.dotOf.get(c)!, 1e9); });
    this.show.needsUpdate = true;
  }
  /** 鏡頭對準還沒打完的最外層 */
  private aim() {
    const l = this.sizes.findIndex((_, k) => [0, 1, 2, 3, 4, 5].some(f => !this.broken.has(k * 6 + f)));
    // 外層剩的箭還要看得到，所以只有整層打完才靠近
    this.spanT = this.sizes[l < 0 ? this.sizes.length - 1 : l] ?? 1;
    if (l > 0) this.spanT += 0.6;
  }
  /** Boss 戰：這一面的外殼由中央往外一格格揭開，邊框亮一下 */
  private shatter(n: number) {
    if (this.broken.has(n)) return;
    const l = (n / 6) | 0, t = this.level!.topo, nr = DIRS[n % 6], col = this.mats[l].uniforms.uCol.value as Color, hot = this.bMat.uniforms.uHot.value as Color;
    this.vanish(n); this.aim(); this.poke(1.6);
    if (this.calm) return;
    const c = col.clone().lerp(hot, 0.025);
    t.nor.forEach((f, k) => { if (f === n % 6 && t.lay![k] === l) this.panels.add(t.pos[k], nr, c); });
    this.edge = 0.8; this.slam(0.085, 0.85, 0.34, 3.4);
    this.offV.addScaledVector(new Vector3(...nr).applyQuaternion(this.spin.quaternion), -this.fit * 4.2);
  }
  /** 最後一層又少了幾支：裂痕加到 k（0..1） */
  crackShell(k: number) { this.crackT = k; this.poke(1); }
  /** 核心在畫面上的中心與半徑 */
  coreSpot() { const o = this.worldToScreen([0, 0, 0]); return { x: o.x, y: o.y, r: 1.25 * this.fit * this.H / this.worldH() * this.zoom }; }
  /** Boss 反擊：整顆往前一頂 */
  lash() { this.poke(1); if (this.calm) return; this.halo(5.5, this.theme.bad); this.slam(0.07, 0, 0.6, 6); }
  /** 重擊：定格 stop 秒、閃白 hit、震動、往鏡頭一頂 */
  private slam(stop: number, hit: number, quake: number, punch: number) { this.stopT = stop; this.hitV = Math.max(this.hitV, hit); this.quake = Math.max(this.quake, quake); this.punchV += punch; }
  /** 反擊成功：Boss 整顆被打得一縮，盪開一圈光 */
  counter() { this.poke(1.2); if (this.calm) return; this.halo(this.spanT * 1.2); this.edge = 0.85; this.slam(0.11, 1, 0.4, -5); }
  /** Boss 張開護盾 */
  guard(on: boolean) { this.guardT = on ? 1 : 0; this.poke(1); if (on && !this.calm) this.punchV += 1.8; }
  /** 殼全破了，核心現身 */
  wakeCore() {
    const l = this.sizes.length - 1; for (let f = 0; f < 6; f++) this.shatter(l * 6 + f);
    this.gem.wake(); this.spanT = 3; this.poke(2); if (this.calm) return;
    this.halo(3); this.punchV += 2;
  }
  /** 正對鏡頭盪開一圈細細的光 */
  private halo(R: number, col = this.theme.accent) { const v = new Vector3(0, 0, 1).applyQuaternion(this.spin.quaternion.clone().invert()); this.rings.add([0, 0, 0], [v.x, v.y, v.z], new Color(col), R, 0.035); }
  /** 點到核心了嗎；範圍放寬，手指好點 */
  hitCore(x: number, y: number) {
    if (!this.gem.awake || !this.gem.group.visible) return false;
    const o = this.worldToScreen([0, 0, 0]), r = Math.max(44, 1.7 * this.fit * this.H / this.worldH() * this.zoom);
    return Math.hypot(x - o.x, y - o.y) < r;
  }
  /** 第 n 下：裂開一點；last 時整顆散開 */
  crackCore(n: number, last: boolean) {
    this.gem.crack(n); if (last) this.gem.blow(); this.poke(1.5);
    if (this.calm) return;
    this.halo(last ? 5.5 : 1.8 + n * 0.5);
    this.slam(last ? 0.2 : 0.1, 0, last ? 0.6 : 0.36, last ? 6 : -4.5); if (!last) this.velX += 1.2;
  }
  /** 連擊：邊框隨連擊數一路變亮，每放一支再閃一下；sec 秒沒接上就暗掉；up 為剛升級，盪開一圈細光 */
  combo(glow: number, sec: number, up: boolean) {
    this.edgeT = 0.75 * glow; this.edgeHold = sec; if (glow && !this.calm) this.edge = Math.max(this.edge, this.edgeT + 0.12); this.poke(sec);
    if (!up || this.calm) return;
    this.halo(this.isBox ? this.spanT * 1.15 : Math.max(...this.dims()) * 0.62); this.punchV += 0.9;
  }
  wiggle(i: number) { this.items[i].shake = 1; this.poke(0.8); }
  setHint(i: number) { this.hint = i; this.poke(); }
  private selFold(k: number) { return k < 0 ? -9 : k; }
  setHold(h: { i: number; blocked: number; k?: number } | null) {
    if (this.hold && this.hold.i !== h?.i) this.items[this.hold.i].dirty = true;
    this.hold = h ? { ...h, t: this.clock } : null;
    if (this.tiles) (this.tiles.material as ShaderMaterial).uniforms.uSel.value = this.selFold(h ? this.folds.findIndex(f => f.users.some(u => u.has(h.i))) : -1);
    this.guide.count = 0; this.poke();
  }
  /** 整顆清空：六面依序掃光，五色光點向外散成一圈，方塊緩緩轉半圈 */
  celebrate() {
    if (this.level?.topo.lay) return; // Boss 由核心散開收尾
    for (let n = 0; n < 6; n++) { this.sweep[n] = -0.09 * n - 0.001; this.openT[n] = 1; }
    this.poke(1.5);
    if (this.calm) return;
    const R = Math.max(...this.dims()) * 0.5, N = 130, th = this.theme;
    this.ripple([0, 0, 0]);
    for (let k = 0; k < N; k++) {
      const y = 1 - (k + 0.5) / N * 2, r = Math.sqrt(1 - y * y), a = k * 2.39996, d = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
      const c = new Color(th.arrows[k % 5]);
      this.bits.add({ p: d.clone().multiplyScalar(R * (this.isBox ? 1.15 : 0.6)), v: d.multiplyScalar(R * (3.4 + (k % 3) * 0.7)), t: -0.12 - (k % 4) * 0.03, c, max: 1.0 + (k % 5) * 0.1, size: k % 4 ? 0.2 : 0.11, long: k % 4 ? 0 : 2.6, a: 0.95, drag: 2.4, shard: k % 4 > 0 });
    }
    if (this.isBox) { this.velX = 5; this.punchV += 3; }
  }
  worldToScreen(p: V3) { this.sync(); const v = new Vector3(...p).applyMatrix4(this.spin.matrixWorld).project(this.cam); return { x: (v.x + 1) / 2 * this.W, y: (1 - v.y) / 2 * this.H }; }
  /** 把字印在某一面上的 CSS 矩陣（1px 為一格的 1/100），隨方塊轉；面背對鏡頭時為 null */
  faceMatrix(n: number): string | null {
    const f = n % 6, ax = f >> 1, h = (this.sizes[(n / 6) | 0] ?? 1) / 2, at = (a: number, k: number) => { const p: V3 = [0, 0, 0]; p[ax] = f & 1 ? -h : h; p[a] += k; return p; };
    this.sync();
    const o = new Vector3(...at(ax, 0)).applyMatrix4(this.spin.matrixWorld), nn = new Vector3(...DIRS[f]).transformDirection(this.spin.matrixWorld);
    if (nn.dot(this.cam.position.clone().sub(o).normalize()) < 0.2) return null;
    const c = this.worldToScreen(at(ax, 0)), ax2 = [(ax + 1) % 3, (ax + 2) % 3];
    // 四種擺法挑最接近水平的，另一軸取不鏡像的那邊
    let u = { x: -1e9, y: 0 }, ua = 0;
    ax2.forEach((a, i) => { for (const k of [1, -1]) { const q = this.worldToScreen(at(a, k)), d = { x: q.x - c.x, y: q.y - c.y }; if (d.x - Math.abs(d.y) * 0.5 > u.x - Math.abs(u.y) * 0.5) { u = d; ua = i; } } });
    const q = this.worldToScreen(at(ax2[1 - ua], 1)), v = { x: q.x - c.x, y: q.y - c.y }, s = (u.x * v.y - u.y * v.x > 0 ? 1 : -1) / 100;
    return `matrix(${u.x / 100},${u.y / 100},${v.x * s},${v.y * s},${c.x},${c.y})`;
  }
  /** 方塊上緣的螢幕高度 */
  topY() { const h = (this.sizes[0] ?? 1) / 2; return Math.min(...[0, 1, 2, 3, 4, 5, 6, 7].map(k => this.worldToScreen([k & 1 ? h : -h, k & 2 ? h : -h, k & 4 ? h : -h]).y)); }
  arrowColor(i: number) { return this.items[i].key === 3 ? GOLD : this.theme.arrows[this.level!.arrows[i].color]; }

  /** 還被外層蓋著 */
  covered(i: number) { return !!this.level!.need?.[i].some(k => onBoard(this.items[k])); }
  /** 正面是否看得到任何還沒離開的箭頭 */
  anyVisible(): boolean {
    if (!this.isBox) return true;
    const v = this.viewT ?? this.view, q = new Quaternion().setFromAxisAngle(X, v.pitch).multiply(new Quaternion().setFromAxisAngle(Y, v.yaw));
    return this.items.some((it, i) => onBoard(it) && !this.covered(i) && this.level!.arrows[i].cells.some(c => new Vector3(...DIRS[this.level!.topo.nor[c]]).applyQuaternion(q).z > 0.25));
  }
  /** 把某支箭的箭頭轉到／移到畫面中央 */
  focus(i: number) {
    const t = this.level!.topo, a = this.level!.arrows[i], c = a.cells[a.cells.length - 1];
    if (this.isBox) {
      const n = new Vector3(...DIRS[t.nor[c]]).applyQuaternion(this.rot);
      if (n.z > 0.62) return;
      const l = DIRS[t.nor[c]];
      if (l[1]) this.viewT = { yaw: this.yaw, pitch: l[1] * 1.0 };
      else { const a = -Math.atan2(l[0], l[2]), p = this.near(a + 0.35), q = this.near(a - 0.35); this.viewT = { yaw: Math.abs(p - this.yaw) < Math.abs(q - this.yaw) ? p : q, pitch: 0.42 }; }
      this.velX = this.velY = 0;
    } else if (this.zoomT > 1.02) {
      const f = this.fit * this.zoomT;
      this.panTX = -t.pos[c][0] * f; this.panTY = -t.pos[c][1] * f; this.clampPan();
    }
    this.poke(1);
  }
  /** 格子的螢幕座標（教學手指與鎖的數字用）；front=false 表示背對鏡頭 */
  project(cell: number): { x: number; y: number; front: boolean } {
    this.sync();
    const t = this.level!.topo, n = new Vector3(...DIRS[t.nor[cell]]);
    const v = new Vector3(...t.pos[cell]).addScaledVector(n, 0.15).applyMatrix4(this.spin.matrixWorld);
    const front = !this.isBox || n.transformDirection(this.spin.matrixWorld).dot(this.cam.position.clone().sub(v).normalize()) > 0.12;
    v.project(this.cam);
    return { x: (v.x + 1) / 2 * this.W, y: (1 - v.y) / 2 * this.H, front };
  }

  private sync() {
    const f = this.fit * this.zoom;
    this.root.position.set(this.panX + this.baseX(), this.panY + this.baseY(), 0).add(this.off);
    if (this.quake > 0) this.root.position.x += Math.sin(this.clock * 95) * this.quake * this.fit * 0.16;
    this.root.scale.setScalar(f * (1 + this.punch * 0.05));
    if (this.isBox) this.spin.quaternion.copy(this.rot);
    else this.spin.rotation.set(this.tiltY, this.tiltX, 0);
    this.root.updateMatrixWorld(true);
  }

  private fr: Frame = { p: [0, 0, 0], t: [0, 0, 0], n: [0, 0, 0] };
  private vert(v: number, x: number, y: number, dz: number, nx: number, ny: number, nz: number, over: number, soft: number, s: number, c: number, u: number, shade: number, it: Item, g: number) {
    const { p, t, n } = this.fr, a = v * 3, q = v * 4;
    const bx = t[1] * n[2] - t[2] * n[1], by = t[2] * n[0] - t[0] * n[2], bz = t[0] * n[1] - t[1] * n[0];
    const h = y + 0.012 + Math.max(0, over) ** 2 * 0.012, w = 0.15 * it.jolt ** 2 * Math.sin((1 - it.jolt) * 19), ps = it.push, pn = ps[0] * n[0] + ps[1] * n[1] + ps[2] * n[2]; // 離面後微微上揚；被撞的位移只留在面內
    this.pos[a] = p[0] + bx * x + n[0] * h + t[0] * dz + (ps[0] - n[0] * pn) * w; this.pos[a + 1] = p[1] + by * x + n[1] * h + t[1] * dz + (ps[1] - n[1] * pn) * w; this.pos[a + 2] = p[2] + bz * x + n[2] * h + t[2] * dz + (ps[2] - n[2] * pn) * w;
    this.nor[a] = bx * nx + n[0] * ny + t[0] * nz; this.nor[a + 1] = by * nx + n[1] * ny + t[1] * nz; this.nor[a + 2] = bz * nx + n[2] * ny + t[2] * nz;
    this.up[q] = n[0]; this.up[q + 1] = n[1]; this.up[q + 2] = n[2]; this.up[q + 3] = Math.max(0, 1 - Math.max(0, over + 0.2) * 1.1); // 離開面之後沒有影子
    this.hgt[v] = h;
    this.arc[q] = s; this.arc[q + 1] = c; this.arc[q + 2] = soft; this.arc[q + 3] = u;
    const k = it.color;
    this.col[q] = k.r * shade; this.col[q + 1] = k.g * shade; this.col[q + 2] = k.b * shade; this.col[q + 3] = g;
    this.flag[q] = it.failed; this.flag[q + 1] = it.lock; this.flag[q + 2] = it.key; this.flag[q + 3] = it.dim;
  }
  /** 依目前位移重算一支箭的頂點。head：箭頭大小，掉頭時會縮到 0 再從另一端長出來 */
  private build(it: Item, shift: number, scale: number, side: number, glow: number) {
    const { track: tk, rings, off } = it, fr = this.fr, { w: W, h: H, box, hl, notch } = this.skin, hs = it.head;
    const tip = tk.body + TIP, base = tip - hl, len = base - TAIL;
    // 箭頭縮起來時，箭身前端補成圓頭
    const end = base + 0.06 + (tk.body - TAIL - base - 0.06) * (1 - hs), zoom = (s: number) => scale * Math.max(0, 1 - Math.max(0, s - tk.exit) / 20);
    // 尾深頭淺，方向一眼可辨
    const tone = (u: number) => 1 + (0.86 + 0.18 * u - 1) * hs;
    const ring = (r: number, s: number, f: number, nz: number, soft: number, dz: (c: number) => number) => {
      tk.at(s + shift, fr);
      const over = s + shift - tk.exit, k = zoom(s + shift), u = Math.min(1, Math.max(0, (s - TAIL) / len));
      for (let j = 0; j < K; j++) {
        const a = (j / (K - 1)) * Math.PI, c = Math.cos(a), q = Math.sin(a), ac = Math.abs(c);
        const x = Math.sign(c) * ac ** box * W, y = q ** box * H;
        let nx = Math.sign(c) * ac ** (2 - box) / W, ny = q ** (2 - box) / H + (j === 0 || j === K - 1 ? 0 : 0.3); const l = Math.hypot(nx, ny), e = Math.sqrt(1 - nz * nz);
        nx = nx / l * e; ny = ny / l * e;
        this.vert(off + r * K + j, x * f * k + side, y * f * k, dz(c) * k, nx, ny, nz, over, j === 0 || j === K - 1 ? 0 : soft, s - TAIL, c, u, tone(0.75 * u), it, glow);
      }
    };
    const none = () => 0;
    for (let r = 0; r < CAP; r++) {
      if (notch) { const v = Math.max(0, 1 - r / (CAP - 1)); ring(r, TAIL + notch * (1 - v), r ? 1 : 0.999, r ? 0 : -0.7, r ? 1 : 0, c => notch * v * (1 - Math.abs(c))); }
      else { const a = ((r + 0.02) / CAP) * Math.PI / 2; ring(r, TAIL + W * (1 - Math.cos(a)), Math.sin(a), -Math.cos(a), r ? 1 : 0, none); }
    }
    const a0 = TAIL + (notch || W), n = knots(tk, a0 + shift, end + shift), nb = rings - CAP * 2;
    for (let r = 0; r < nb; r++) ring(CAP + r, (n <= nb ? knot[Math.min(r, n - 1)] : knot[Math.round(r * (n - 1) / (nb - 1))]) - shift, 1, 0, 1, none);
    for (let r = 0; r < CAP; r++) { const a = ((r + 1) / CAP) * Math.PI / 2; ring(rings - CAP + r, end + W * Math.sin(a), Math.max(0.01, Math.cos(a)), Math.sin(a), r === CAP - 1 ? 0 : 1, none); }

    const m = this.head, o = off + rings * K;
    for (let v = 0; v < HV; v++) {
      const s = tip - hl * 0.55 + (m.z[v] - hl * 0.45) * hs;
      tk.at(s + shift, fr);
      const u = m.z[v] / hl, k = hs * zoom(s + shift);
      this.vert(o + v, m.x[v] * k + side, m.y[v] * k, 0, m.n[v * 3], m.n[v * 3 + 1], m.n[v * 3 + 2], s + shift - tk.exit, v < LOOP ? 0 : 1, s - TAIL, m.x[v] / this.skin.hw, Math.max(1.01, 1 + u), tone(0.85 + 0.2 * u), it, glow);
    }
    this.upload(it);
  }
  /** 只上傳有動到的那一段 */
  private upload(it: Item) {
    const g = this.mesh!.geometry, n = it.rings * K + HV;
    for (const k of ['position', 'normal', 'aUp', 'aH', 'aS', 'aColor', 'aF']) { const a = g.getAttribute(k) as BufferAttribute; a.addUpdateRange(it.off * a.itemSize, n * a.itemSize); a.needsUpdate = true; }
  }
  private hide(it: Item) { this.pos.fill(0, it.off * 3, (it.off + it.rings * K + HV) * 3); this.upload(it); }

  /** 有實際畫出一幀才回傳 true；靜止時不耗電 */
  frame(dt: number): boolean {
    if (!this.level || !this.theme) return false;
    dt = Math.min(dt, 0.05);
    if (this.stopT > 0) { this.stopT -= dt; dt *= 0.04; } // 定格：重擊的瞬間整個場景停一下
    this.clock += dt; this.wake -= dt;

    let busy = false;
    // 視角緩動
    const ease = 1 - Math.exp(-dt * 11);
    const lerp = (a: number, b: number) => (Math.abs(b - a) < 1e-4 ? b : a + (b - a) * ease);
    if (this.zoom !== this.zoomT || this.panX !== this.panTX || this.panY !== this.panTY) { this.zoom = lerp(this.zoom, this.zoomT); this.panX = lerp(this.panX, this.panTX); this.panY = lerp(this.panY, this.panTY); busy = true; }
    if (this.tiltX !== this.tiltTX || this.tiltY !== this.tiltTY) { this.tiltX = lerp(this.tiltX, this.tiltTX); this.tiltY = lerp(this.tiltY, this.tiltTY); busy = true; }
    if (this.viewT) {
      const e = 1 - Math.exp(-dt * 6), v = this.viewT;
      this.yaw += (v.yaw - this.yaw) * e; this.pitch += (v.pitch - this.pitch) * e;
      if (Math.abs(v.yaw - this.yaw) + Math.abs(v.pitch - this.pitch) < 0.002) { this.yaw = v.yaw; this.pitch = v.pitch; this.viewT = null; }
      this.orient(); busy = true;
    }
    busy = this.springs(dt) || busy;
    if (Math.abs(this.velX) + Math.abs(this.velY) > 0.02) { this.turn(this.velX * dt, this.velY * dt); const k = Math.exp(-dt * 3.6); this.velX *= k; this.velY *= k; busy = true; }
    if (this.autoSpin && this.isBox) { this.turn(this.autoSpin * dt, 0); busy = true; }

    // 箭
    let lit = false; this.trails.n = 0;
    const view = Q.copy(this.spin.quaternion).invert(), eye = new Vector3(0, 0, 1).applyQuaternion(view);
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (it.mode === 'gone') { if (it.dirty) { this.hide(it); it.dirty = false; busy = true; } continue; }
      let shift = 0, scale = 1, side = 0;
      const beat = this.calm ? 0.5 : 0.5 + 0.5 * Math.sin(this.clock * 5);
      const target = this.hold?.i === i ? 0.75 : this.hold?.blocked === i ? -0.75 : this.hint === i ? 0.3 + 0.6 * beat : this.picking && !it.dim ? 0.12 + 0.35 * beat : 0;
      if (it.glow !== target) { it.glow += (target - it.glow) * Math.min(1, dt * 20); if (Math.abs(it.glow - target) < 0.01) it.glow = target; it.dirty = true; }
      if (this.hold?.i === i || this.hint === i || (this.picking && !it.dim)) busy = true;
      if (it.flash > 0) { it.flash = Math.max(0, it.flash - dt * 3.2); it.dirty = true; }
      if (it.jolt > 0) { it.jolt = Math.max(0, it.jolt - dt / T_BLOCK); it.dirty = true; }
      if (!it.locked && it.lock > 0) { it.lock = this.calm ? 0 : Math.max(0, it.lock - dt / T_LOCK); it.dirty = true; }
      if (it.shake > 0) { it.shake = Math.max(0, it.shake - dt * 2.6); side = Math.sin(it.shake * 26) * 0.09 * it.shake; it.dirty = true; }
      if (it.mode === 'intro') {
        // 還沒輪到的只在一開始縮起來一次，不必每幀重算
        if (it.t === 0 || it.t + dt > it.delay) it.dirty = true;
        it.t += dt;
        const u = Math.min(1, Math.max(0, (it.t - it.delay) / 0.42)), e = 1 - (1 - u) ** 3;
        scale = Math.max(0.001, e * (1 + 0.18 * Math.sin(u * Math.PI)));
        if (u >= 1) it.mode = 'rest';
      } else if (it.mode === 'wait') {
        busy = true; it.t += dt;
        if (it.t >= it.delay) { it.t -= it.delay; if (it.back) it.mode = 'flip'; else this.liftoff(i); }
      } else if (it.mode === 'flip') {
        it.t += dt; it.dirty = true;
        const u = Math.min(1, it.t / T_FLIP);
        if (u >= 0.5 && it.back) { it.track = new Track(this.level!.topo, [...this.level!.arrows[i].cells].reverse(), it.back.dir, it.back.ray); it.back = undefined; }
        const v = Math.abs(u * 2 - 1); it.head = Math.max(0.001, u < 0.5 ? v * v : v * (1 + 0.5 * (1 - v)));
        if (u >= 1) { it.head = 1; it.t = 0; this.liftoff(i); }
      }
      if (it.mode === 'fly') {
        it.t += dt; it.dirty = true;
        shift = travel(it.t);
        if (!it.exited && it.track.body + shift > it.track.exit) { it.exited = true; it.track.at(it.track.exit, this.fr); const p: V3 = [...this.fr.p]; this.puff(p, [...this.fr.t], this.arrowColor(i)); this.ev.onExit(i, p); }
        if (shift > it.track.exit + 19) { it.mode = 'gone'; continue; }
        if (!this.calm) {
          const k = Math.min(1, (it.streak - 1) / 6), dim = 1 / (1 + this.heat * 0.12), c = this.airy(it.color, 0.22 + 0.2 * k);
          this.trails.add(it, c, this.skin.w * (1.05 + 0.35 * k), this.skin.h * 0.5, 0.17 + 0.08 * k, (0.7 + 0.2 * k) * dim, eye, this.fr);
        }
      } else if (it.mode === 'bump') {
        it.t += dt; it.dirty = true;
        const tin = when(it.hitAt);
        if (it.t < tin) shift = travel(it.t);
        else {
          if (!it.hitDone) { it.hitDone = true; this.impact(i); this.ev.onHit(i, it.by); }
          // 彈回原位，帶一點過衝
          const u = Math.min(1, (it.t - tin) / (0.3 + it.hitAt * 0.03));
          shift = it.hitAt * (1 - u) ** 2 * Math.cos(u * 4.2);
          if (u >= 1) { it.mode = 'rest'; shift = 0; }
        }
      }
      const g = it.jolt > 0 ? -Math.min(1, it.jolt * 2.2) : it.flash > Math.abs(it.glow) ? it.flash : it.glow;
      if (g) lit = true;
      if (it.dirty) { this.build(it, shift, scale * (1 + Math.max(0, it.glow) * 0.1), side, g); it.dirty = false; busy = true; }
    }
    this.outline!.visible = lit;
    this.trails.end();

    if (this.hold && this.clock - this.hold.t > 0.07) { this.drawGuide(); busy = true; }
    if (this.bits.busy) { this.bits.step(dt); busy = true; }
    if (this.rings.busy) { this.rings.step(dt); busy = true; }
    if (this.gem.busy) { this.gem.step(dt, this.calm); busy = true; }
    if (this.panels.busy) { this.panels.step(dt); busy = true; }

    if (!busy && this.wake <= 0) return false;
    this.dMat.uniforms.uTime.value = this.clock; if (this.tiles) (this.tiles.material as ShaderMaterial).uniforms.uTime.value = this.clock;
    this.sync();
    this.renderer.render(this.scene, this.cam);
    this.adapt(dt);
    return true;
  }

  /** 後座力、縮放彈跳、震動、核心光、面光的衰減；全部靜止時回傳 false */
  private springs(dt: number): boolean {
    const st = 260, dp = 20;
    this.offV.addScaledVector(this.off, -st * dt).multiplyScalar(Math.exp(-dp * dt)); this.off.addScaledVector(this.offV, dt);
    this.punchV = (this.punchV - this.punch * 200 * dt) * Math.exp(-13 * dt); this.punch += this.punchV * dt * 4;
    this.quake = Math.max(0, this.quake - dt * 3.2); this.heat *= Math.exp(-dt * 2.5);
    let on = this.quake > 0;
    if (this.off.length() + this.offV.length() * 0.02 > this.fit * 0.003) on = true; else { this.off.set(0, 0, 0); this.offV.set(0, 0, 0); }
    if (Math.abs(this.punch) + Math.abs(this.punchV) * 0.05 > 0.004) on = true; else this.punch = this.punchV = 0;
    if (Math.abs(this.coreT - this.coreLv) > 0.003) { this.coreLv += (this.coreT - this.coreLv) * Math.min(1, dt * 5); on = true; }
    if (this.span !== this.spanT) { this.span += (this.spanT - this.span) * (1 - Math.exp(-dt * 3.2)); if (Math.abs(this.span - this.spanT) < 0.004) this.span = this.spanT; this.refit(); on = true; }
    if (this.hitV > 0 || this.guardV !== this.guardT) {
      this.hitV *= Math.exp(-dt * 11); if (this.hitV < 0.01) this.hitV = 0;
      this.guardV += (this.guardT - this.guardV) * (1 - Math.exp(-dt * 14)); if (Math.abs(this.guardV - this.guardT) < 0.004) this.guardV = this.guardT;
      for (const m of this.mats) { m.uniforms.uHit.value = this.hitV; m.uniforms.uGuard.value = this.guardV; m.uniforms.uBad.value.set(this.theme.bad); } on = true;
    }
    if (this.crackV !== this.crackT) { this.crackV += (this.crackT - this.crackV) * (1 - Math.exp(-dt * 9)); if (Math.abs(this.crackV - this.crackT) < 0.002) this.crackV = this.crackT; this.mats[this.mats.length - 1].uniforms.uCrack.value = this.crackV; on = true; }
    if (this.edgeHold > 0) this.edgeHold -= dt; else this.edgeT = 0;
    if (this.edge !== this.edgeT) { this.edge += (this.edgeT - this.edge) * (1 - Math.exp(-dt * (this.edgeT > this.edge ? 14 : 4))); if (Math.abs(this.edge - this.edgeT) < 0.005) this.edge = this.edgeT; for (const m of this.mats) m.uniforms.uEdge.value = this.edge; on = true; }
    for (let k = 0; k < this.sweep.length; k++) {
      const u = this.mats[(k / 6) | 0].uniforms, sw = u.uSweep.value as number[], op = u.uOpen.value as number[], i = k % 6;
      if (this.sweep[k]) { this.sweep[k] += dt * (this.sweep[k] < 0 ? 0.6 : 1.35); if (this.sweep[k] >= 1) this.sweep[k] = 0; sw[i] = Math.max(0, this.sweep[k]); on = true; }
      if (op[i] !== this.openT[k]) { op[i] += Math.sign(this.openT[k] - op[i]) * Math.min(Math.abs(this.openT[k] - op[i]), dt * 1.4); on = true; }
    }
    (this.core.material as ShaderMaterial).uniforms.uA.value = (this.theme.dark ? 0.3 : 0.2) * this.coreLv;
    return on;
  }

  /** 連續掉幀就降解析度，不犧牲流暢度 */
  private adapt(dt: number) {
    if (this.quality !== 'auto' || ++this.frames < 40) return;
    this.dtAvg += (dt - this.dtAvg) * 0.05;
    if (this.trial > 0) {
      // 省電模式或 30 Hz 螢幕降了也不會變快，那就把畫質還回去
      if (--this.trial === 0 && this.dtAvg > this.dtWas * 0.85) { this.keepRes = true; this.dpr = this.fullDpr(); this.applySize(); }
      return;
    }
    if (this.keepRes) return;
    this.slow += dt > 0.0235 ? 1 : -0.6;
    this.slow = Math.max(0, this.slow);
    const low = Math.max(1, this.fullDpr() * 0.7);
    if (this.slow > 60 && this.dpr > low) { this.dpr = low; this.slow = 0; this.dtWas = this.dtAvg; this.trial = 90; this.applySize(); }
  }
  private drawGuide() {
    const h = this.hold!, it = this.items[h.i], tk = it.track;
    const k = h.blocked >= 0 ? h.k ?? this.level!.rays[h.i].findIndex(c => this.level!.arrows[h.blocked].cells.includes(c)) : tk.ahead.length;
    const end = h.blocked >= 0 ? tk.ahead[k] - 0.45 : tk.exit + 1.6;
    const m = new Matrix4(), rot = new Matrix4(), q = new Quaternion(), tt = new Vector3(), side = new Vector3(), sc = new Vector3();
    const phase = (this.clock * 3.2) % 0.5, grow = (this.clock - h.t - 0.07) * 40;
    let n = 0;
    for (let s = tk.body + 0.55 + phase; s < end && n < 64 && s - tk.body < grow; s += 0.5) {
      tk.at(s, this.fr);
      const nn = new Vector3(...this.fr.n), e = Math.min(1, (s - tk.body - 0.5) * 3, (end - s) * 3);
      this.guide.setMatrixAt(n++, m.compose(new Vector3(...this.fr.p).addScaledVector(nn, 0.2), q.setFromRotationMatrix(rot.makeBasis(side.crossVectors(tt.set(...this.fr.t), nn), tt, nn)), sc.setScalar(Math.max(0.01, e))));
    }
    this.guide.count = n; this.guide.instanceMatrix.needsUpdate = true;
    const u = (this.guide.material as ShaderMaterial).uniforms;
    u.uCol.value.set(h.blocked >= 0 ? this.theme.bad : this.theme.ink);
  }
}
