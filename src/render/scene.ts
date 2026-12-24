import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, InstancedMesh, BufferGeometry, BufferAttribute, InstancedBufferGeometry,
  DynamicDrawUsage, ShaderMaterial, CircleGeometry, Color, Quaternion, Vector3, Vector4, Matrix4, Raycaster, Vector2,
  DoubleSide, BackSide, InstancedBufferAttribute, PlaneGeometry, IcosahedronGeometry, AdditiveBlending, NormalBlending, type Object3D,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DIRS, type Topo, type V3 } from '../core/topo.ts';
import type { Level } from '../core/gen.ts';
import { bestSide, YAW } from '../core/side.ts';
import type { Theme } from '../themes.ts';
import { SKINS, type Skin } from '../skins.ts';
import { Track, EDGE, TURN, type Frame } from './track.ts';
import { Arrows, COLOR_OUT, TIP, TAIL } from './arrows.ts';

/** 重來時箭飛回來：每支 T_BACK 秒，全部 REWIND 秒內到齊 */
const T_BACK = 0.34, REWIND = 0.6;
const PULL = 0.16, T_PULL = 0.06, V0 = 12, ACC = 150, VMAX = 50; // 起飛：先往後縮，再加速到上限（格/秒）
const GLIDE = 3.6, SLOW = 0.7; // 放手滑行的衰減率；打爆核心後慢動作幾秒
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

type Mode = 'rest' | 'wait' | 'flip' | 'fly' | 'bump' | 'gone' | 'intro' | 'back';
interface Item {
  track: Track; mode: Mode; t: number; delay: number;
  hitAt: number; hitDone: boolean; by: number; exited: boolean; streak: number; back?: { dir: number; ray: number[] };
  color: Color; failed: number; locked: boolean; lock: number; key: number; dim: number; dirty: boolean;
  flash: number; glow: number; shake: number; head: number;
  /** 被撞到：沿撞擊方向彈一下，外框亮起 */
  jolt: number; push: V3; wall?: V3;
  /** 後座力給過了 */
  kicked?: boolean;
  /** 掉過頭才飛走的；重來時從多遠的地方飛回來 */
  turned?: boolean; from?: number;
}

// 半透明外殼：箭先畫，外殼再蓋上去，所以背面的箭會隔著一層透出來；
// 外殼同時寫入深度，正面的影子才不會落到背面。
/** 複製一份材質，但燈仍然接在同一份上 */
const twin = (m: ShaderMaterial) => { const c = m.clone(); Object.assign(c.uniforms, rig); return c; };
/** 大片緩漸層加一點抖色，深色與淺色主題才不會出現一條條色帶 */
const DITHER = 'gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;';
/** 場景的燈；內外層外殼、底板與格片共用同一份，換主題只改這裡 */
const rig = { uLight: { value: new Vector3() }, uLit: { value: new Vector3() }, uShade: { value: new Vector3() }, uSky: { value: new Color() }, uGround: { value: new Color() }, uLine: { value: new Color() }, uLineK: { value: 0 }, uTube: { value: new Color() } };
const RIG = 'uniform vec3 uLight; uniform vec3 uLit; uniform vec3 uShade; uniform vec3 uSky; uniform vec3 uGround; uniform vec3 uLine; uniform float uLineK; uniform vec3 uTube;';
/** 外殼的圓角分幾段；一面有幾個頂點 */
const SHELL = 6, SIDE_N = (SHELL * 2 + 1) ** 2 * 6;
const boxMat = () => new ShaderMaterial({
  transparent: true, depthWrite: true,
  uniforms: { ...rig, uCol: { value: new Color() }, uAlpha: { value: 0.86 }, uGone: { value: [0, 0, 0, 0, 0, 0] }, uEdge: { value: 0 }, uCrack: { value: 0 }, uHit: { value: 0 }, uGuard: { value: 0 }, uBad: { value: new Color() }, uSweep: { value: [0, 0, 0, 0, 0, 0] }, uOpen: { value: [0, 0, 0, 0, 0, 0] }, uHot: { value: new Color() }, uHalf: { value: 1 } },
  // 每面的三角形連號，所以頂點的編號就知道是哪一面；打掉的面在這裡整面收掉，片段不用再判斷
  vertexShader: /* glsl */`
    uniform float uHalf; uniform float uGone[6]; uniform float uSweep[6]; uniform float uOpen[6]; flat varying int vF; flat varying vec2 vW;
    varying vec3 vO; varying vec3 vP; varying vec3 vN; varying vec3 vM; varying vec3 vB; varying vec3 vD; varying vec2 vQ;
    void main(){
      int f = gl_VertexID / ${SIDE_N}; vF = f; vW = vec2(uSweep[f], uOpen[f]);
      vO = normal; vP = position; vN = normalize(normalMatrix * normal);
      vec3 q = position / uHalf; vB = normalMatrix * (normal + 0.20 * (q - normal * dot(q, normal))); // 當作面微微鼓起，明暗才會在面內走動
      vec4 mv = modelViewMatrix * vec4(position, 1.0); vM = mv.xyz; float k = length(modelViewMatrix[0].xyz);
      vD = position + transpose(mat3(modelViewMatrix)) * modelViewMatrix[3].xyz / (k * k);           // 物件座標裡從鏡頭看過來的方向
      vQ = (mv.xy - modelViewMatrix[3].xy) / (k * uHalf); gl_Position = uGone[f] > 0.5 ? vec4(0.0, 0.0, 9.0, 1.0) : projectionMatrix * mv;
    }`,
  fragmentShader: /* glsl */`
    // 裂痕：三維的細胞邊界，跨過稜線也接得起來；uCrack 越大露出越多、越寬
    vec3 h3(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
    float crack(vec3 p, float k){ vec3 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; vec3 id = vec3(0.0);
      for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) { vec3 g = vec3(float(x), float(y), float(z)), h = h3(i + g); vec3 r = g + h - f; float d = dot(r, r); if (d < a) { b = a; a = d; id = h; } else if (d < b) b = d; }
      float e = sqrt(b) - sqrt(a), w = 0.012 + 0.05 * k * k; return smoothstep(w + fwidth(e), w * 0.4, e) * smoothstep(id.x - 0.02, id.x + 0.1, k * 1.12); }
    ${RIG} uniform vec3 uCol; uniform float uAlpha; uniform float uEdge; uniform float uCrack; uniform float uHit; uniform float uGuard; uniform vec3 uBad; flat varying int vF; flat varying vec2 vW; uniform vec3 uHot; uniform float uHalf;
    varying vec3 vN; varying vec3 vO; varying vec3 vP; varying vec3 vM; varying vec3 vB; varying vec3 vD; varying vec2 vQ;
    void main(){
      vec3 w = abs(vO); int f = vF; float t = vW.x, open = vW.y;
      if (!gl_FrontFacing) { gl_FragColor = vec4(uCol * 0.55 + uHot * uEdge * 0.05, 0.62);${COLOR_OUT} return; } // 外殼內壁
      vec3 p = vP / uHalf; vec2 q = f < 2 ? p.zy : f < 4 ? vec2(p.x, -p.z) : p.xy;
      float m = max(abs(q.x), abs(q.y));
      vec3 n = normalize(vN), b = normalize(vB), V = normalize(-vM); float d = dot(n, uLight), nv = clamp(dot(n, V), 0.0, 1.0);
      float fres = (1.0 - nv) * (1.0 - nv) * (1.0 - nv), rimE = smoothstep(0.86, 1.0, m), flat_ = max(w.x, max(w.y, w.z)); // flat_：1 是平面、0.707 是圓角正中央
      // 玻璃磚：三階明暗、上下環境光、斜向的反光，再加上看得到的背後稜線
      vec3 c = uCol * mix(uShade, uLit, smoothstep(-0.62, 0.95, dot(b, uLight)));
      c += mix(uGround, uSky, smoothstep(-0.75, 0.75, reflect(-V, b).y)) * (0.055 + 0.30 * fres);
      float s = dot(vQ, vec2(0.50, 0.86)) + dot(n.xy, vec2(1.6, -1.1));
      c += uLine * (smoothstep(-0.10, 0.02, s) * smoothstep(0.46, 0.30, s) + 0.7 * smoothstep(0.54, 0.58, s) * smoothstep(0.72, 0.68, s)) * 0.030 * smoothstep(0.80, 0.99, flat_);
      vec3 te = (sign(vD) * uHalf - vP) / vD; float tx = min(te.x, min(te.y, te.z)); vec3 h = abs(vP + vD * tx) / uHalf; float hi = max(h.x, max(h.y, h.z)), lo = min(h.x, min(h.y, h.z));
      c += uLine * smoothstep(0.955, 0.995, h.x + h.y + h.z - hi - lo) * smoothstep(0.10, 0.5, tx * length(vD) / uHalf) * 0.055;
      c += uCol * rimE * 0.14;
      c = mix(c, uLine, smoothstep(0.90, 0.735, flat_) * mix(0.18, 1.0, smoothstep(-0.5, 0.95, d)) * uLineK);
      // 清空一面：光從中心往外盪開，稜線跟著亮一下，之後這面留得更透
      float add = 0.0;
      if (t > 0.0 || uEdge > 0.0 || uCrack > 0.0) {
        float band = t > 0.0 ? exp(-pow((length(q) - t * 1.9) * 3.4, 2.0)) * (1.0 - t * 0.5) + (1.0 - t) * (1.0 - t) * 0.25 : 0.0;
        // 連擊：稜線中央一條白熱的芯，往面內漸淡
        float ek = max(uEdge, t > 0.0 ? sin(t * 3.14159) * 0.6 : 0.0);
        add = clamp(band * 0.62 + ek * (pow(smoothstep(0.52, 1.0, m), 2.6) * 0.50 + smoothstep(0.96, 0.74, flat_) * 0.55), 0.0, 0.92);
        if (uCrack > 0.0) add = max(add, crack(vP * 1.05 + 5.3, uCrack) * 0.95);
        c = mix(mix(c, uHot, add), uTube, smoothstep(0.86, 0.72, flat_) * ek * 0.85);
      }
      // 護盾：整顆罩上警戒色，邊緣最亮；挨打：閃一下白
      float gd = uGuard * clamp(0.15 + fres * 0.45 + smoothstep(0.62, 0.98, m) * 0.85, 0.0, 1.0);
      gl_FragColor = vec4(mix(mix(c, uBad, gd), vec3(1.0), uHit * 0.62), min(1.0, uAlpha - open * 0.13 + rimE * open * 0.12 + fres * 0.1 + add * 0.2 + uHit * 0.2));${COLOR_OUT}
      ${DITHER}
    }`,
});
const dotMat = (pit = 0) => new ShaderMaterial({
  uniforms: { uPop: { value: 1 }, uLight: rig.uLight, uPit: { value: pit }, uLo: { value: new Color() }, uCol: { value: new Color() }, uHot: { value: new Color() }, uTime: { value: 0 }, uRip: { value: Array.from({ length: 5 }, () => new Vector4(0, 0, 0, -9)) } },
  vertexShader: /* glsl */`
    uniform float uPop; uniform float uTime; uniform vec4 uRip[5]; uniform vec3 uLight; attribute float aShow; varying float vH; varying vec2 vQ;
    void main(){
      // 漣漪：箭離開後，空出來的格點由近到遠跳一下
      vec3 o = instanceMatrix[3].xyz; vH = 0.0;
      for (int i = 0; i < 5; i++) { float t = uTime - uRip[i].w, x = distance(o, uRip[i].xyz) - t * 11.0; vH += exp(-x * x * 0.9) * exp(-t * 2.0) * step(0.0, t); }
      vH = min(vH, 1.0); mat4 m = modelViewMatrix * instanceMatrix;
      vQ = vec2(length(position.xy) / 0.075, dot(normalize((m * vec4(position.xy, 0.0, 0.0)).xyz + 1e-6), uLight));
      float b = clamp((uTime - aShow) * 4.0, 0.0, 1.0); float pop = b * (1.0 + 0.7 * sin(b * 3.14159));
      gl_Position = projectionMatrix * m * vec4(position * pop * uPop * (1.0 + vH * 1.8), 1.0);
    }`,
  // 小凹窩：靠光那側暗、對側一道亮邊，像箭拔走後留下的插孔
  fragmentShader: /* glsl */`uniform vec3 uLo; uniform vec3 uCol; uniform vec3 uHot; uniform float uPit; varying float vH; varying vec2 vQ;
    void main(){ float k = uPit > 0.5 ? smoothstep(0.15, -0.95, vQ.y * vQ.x) * smoothstep(0.35, 0.85, vQ.x) : 1.0; gl_FragColor = vec4(mix(mix(uLo, uCol, k), uHot, vH), 1.0);${COLOR_OUT}}`,
});
/** 平面與圖形的底板：跟方塊同一種玻璃，沿著有箭的格子往外多留一圈，左上亮邊、右下暗邊，底下一層柔影 */
const ROWS = 40;
const plateMat = () => new ShaderMaterial({
  transparent: true, depthWrite: false, uniforms: { uLight: rig.uLight, uLine: rig.uLine, uCol: { value: new Color() }, uSh: { value: new Color() }, uA: { value: 0.84 }, uRow: { value: new Array(ROWS).fill(0) }, uSize: { value: new Vector2(1, 1) } },
  vertexShader: 'uniform vec2 uSize; varying vec2 vQ; void main(){ vQ = position.xy * (uSize + 2.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(vQ, 0.002, 1.0); }',
  fragmentShader: /* glsl */`
    uniform vec3 uCol; uniform vec3 uLine; uniform vec3 uSh; uniform vec3 uLight; uniform float uA; uniform int uRow[${ROWS}]; uniform vec2 uSize; varying vec2 vQ;
    float sd(vec2 p){
      ivec2 c = ivec2(floor(p + 0.5)); float d = 2.0;
      for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) {
        ivec2 q = c + ivec2(i, j); if (q.x < 0 || q.y < 0 || q.x >= int(uSize.x) || q.y >= int(uSize.y) || ((uRow[q.y] >> q.x) & 1) == 0) continue;
        vec2 a = abs(p - vec2(q)) - 0.5; d = min(d, length(max(a, 0.0)) + min(max(a.x, a.y), 0.0));
      }
      return d;
    }
    void main(){
      vec2 p = vQ + (uSize - 1.0) * 0.5, u = vQ / uSize; const float M = 0.26;
      float d = sd(p), w = fwidth(d) + 1e-4, l = dot(normalize(vec2(dFdx(d), dFdy(d)) + 1e-6), normalize(uLight.xy));
      vec3 c = uCol * mix(0.72, 1.02, clamp(0.5 + dot(u, vec2(-0.45, 0.80)), 0.0, 1.0)); float s = dot(u, vec2(0.55, 0.95));
      c += uLine * 0.025 * smoothstep(0.02, 0.10, s) * smoothstep(0.42, 0.30, s);
      c = mix(c, l > 0.0 ? uLine : uCol * 0.45, smoothstep(0.10, 0.20, d) * smoothstep(M + w, M - w, d) * (l > 0.0 ? 0.15 + 0.55 * l : -0.45 * l));
      float a = smoothstep(M + w, M - w, d) * uA, sh = 0.34 * smoothstep(0.85, 0.05, sd(p + vec2(-0.05, 0.16))) * (1.0 - a), all = a + sh; if (all < 0.004) discard;
      gl_FragColor = vec4(mix(uSh, c, a / all), all);${COLOR_OUT}
      ${DITHER}
    }`,
});

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Q = new Quaternion(), MAXP = 1.35, WHITE = new Color('#ffffff');

/** 只上傳前 n 個數字；後面的這一格不會畫到 */
const send = (n: number, ...l: BufferAttribute[]) => { for (const a of l) { a.clearUpdateRanges(); a.addUpdateRange(0, n); a.needsUpdate = true; } };

/** 翻稜磚的長（跨稜方向）與寬 */
const FOLD_L = 1, FOLD_W = 0.8;
/** 轉彎磚的編號從這裡往下數，跟路標（0 起）與「沒選」（-9）錯開 */
const BEND = -100;
/** 翻稜的位置：從格 a 翻到格 b；同一處可能兩個方向都有箭要走。users 為還會用到的箭 */
interface Fold { a: number; b: number; users: [Set<number>, Set<number>] }
function foldsOf(level: Level, gone: Set<number>): Map<string, Fold> {
  const t = level.topo, m = new Map<string, Fold>();
  if (level.spec.wrap || level.folds) level.arrows.forEach((ar, i) => {
    if (gone.has(i)) return;
    [ar.cells[ar.cells.length - 1], ...level.rays[i].slice(0, level.own?.[i])].forEach((c, k, all) => {
      const q = all[k - 1]; if (!k || t.nor[q] === t.nor[c]) return;
      const a = Math.min(q, c), b = Math.max(q, c), key = `${a}:${b}`;
      if (!m.has(key)) m.set(key, { a, b, users: [new Set(), new Set()] }); m.get(key)!.users[q === a ? 0 : 1].add(i);
    });
  });
  return m;
}
/** 轉彎磚還有哪些箭會走到；沒有人走就收掉。Boss 打掉一層之後，磚也才不會自己飄在半空中 */
function bendsOf(level: Level, gone: Set<number>): Map<number, Set<number>> {
  const t = level.topo, m = new Map<number, Set<number>>();
  t.bend.forEach((b, c) => { if (b >= 0) m.set(c, new Set()); });
  if (m.size) level.arrows.forEach((_, i) => { if (!gone.has(i)) for (const c of level.rays[i].slice(0, level.own?.[i])) m.get(c)?.add(i); });
  return m;
}
/**
 * 路標磚：彎道畫出箭實際會走的兩條彎線；翻稜的跨在稜上，箭號指向要翻過去的那一面。
 * 頂點貼著方塊的圓角走，稜邊上的磚才不會翹起來。
 */
function tileMesh(t: Topo, folds: Fold[], bends: Map<number, Set<number>>, sizes?: number[]): Mesh {
  const cut: number[] = []; let mit = [0, 0, 0, 0];
  /** 轉角那格的兩條稜都有路標時，兩塊各讓一半：在哪一側（u 的正負）要沿對角線切掉。順序是 a 面 −、＋，b 面 −、＋ */
  const mitre = (f: Fold, w: number[]) => [f.a, f.b].flatMap(c => [-1, 1].map(s => +folds.some(o => o !== f && (o.a === c || o.b === c) && DIRS[t.nor[o.a === c ? o.b : o.a]].reduce((n, x, i) => n + x * w[i], 0) * s > 0.5)));
  const pos: number[] = [], uv: number[] = [], out: number[] = [], id: number[] = [], nrm: number[] = [], idx: number[] = [];
  let half = t.shape.kind === 'box' ? [t.shape.a / 2, t.shape.b / 2, t.shape.c / 2] : null;
  /** Boss 的裡層比較小，磚要貼著自己那層的圓角 */
  const on = (c: number) => { if (sizes && t.lay) half = new Array(3).fill(sizes[t.lay[c]] / 2) as number[]; };
  /** 一個方向的取樣：平的地方幾格就夠，圓角上每 6 度一格。取樣太疏，兩點之間的直線會陷進圓角裡，磚就被方塊啃掉一塊 */
  const cuts = (len: number, corners: number[]) => {
    const v = new Set<number>(); for (let i = 0; i <= 8; i++) v.add(i / 8 - 0.5);
    for (const c of corners) for (let a = 0; a <= 45; a += 6) { const d = EDGE * (1 - Math.tan(a * Math.PI / 180)); for (const x of [(c - d) / len, (c + d) / len]) if (Math.abs(x) < 0.5) v.add(x); }
    return [...v].sort((a, b) => a - b).filter((x, i, l) => !i || x - l[i - 1] > 1e-4);
  };
  const grid = (us: number[], vs: number[], at: (u: number, v: number) => number[], n: V3 | null, w: (u: number, v: number) => [number, number], o: [number, number], k: number) => {
    const base = pos.length / 3, nu = us.length - 1, nv = vs.length - 1;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const p = at(us[i], vs[j]);
      if (half) {
        const inn = p.map((q, a) => Math.max(EDGE - half![a], Math.min(half![a] - EDGE, q))), dl = p.map((q, a) => q - inn[a]), l = Math.hypot(...dl) || 1;
        for (let a = 0; a < 3; a++) p[a] = inn[a] + dl[a] / l * (EDGE + 0.004);
        nrm.push(...dl.map(q => q / l));
      } else { for (let a = 0; a < 3; a++) p[a] += n![a] * 0.004; nrm.push(...n!); }
      pos.push(...p); uv.push(...w(us[i], vs[j])); out.push(...o); id.push(k); cut.push(...mit);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = base + i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  };
  for (let c = 0; c < t.count; c++) {
    const k = t.bend[c]; if (k < 0) continue; on(c);
    const ax = t.nor[c] >> 1, ua = (ax + 1) % 3, va = (ua + 1) % 3;
    const rim = (a: number) => (half ? [half[a] - t.pos[c][a], -half[a] - t.pos[c][a]] : []);
    grid(cuts(1, rim(ua)), cuts(1, rim(va)), (u, v) => { const p = [...t.pos[c]]; p[ua] += u; p[va] += v; return p; }, DIRS[t.nor[c]], (u, v) => [k ? u : -u, v], bends.get(c)?.size === 0 ? [-9, -9] : [1e9, 1e9], BEND - c); // 磚 0 是磚 1 的鏡像
  }
  folds.forEach((f, k) => {
    on(f.a); const na = DIRS[t.nor[f.a]], nb = DIRS[t.nor[f.b]], w = [na[1] * nb[2] - na[2] * nb[1], na[2] * nb[0] - na[0] * nb[2], na[0] * nb[1] - na[1] * nb[0]];
    const wa = w.findIndex(x => x), side = half ? [half[wa] - t.pos[f.a][wa], -half[wa] - t.pos[f.a][wa]].map(x => x * w[wa]) : []; mit = mitre(f, w);
    grid(cuts(FOLD_W, side), cuts(FOLD_L, [0]), (u, v) => { const y = v * FOLD_L; return [0, 1, 2].map(a => t.pos[f.a][a] + nb[a] * (0.5 + Math.min(y, 0)) - na[a] * Math.max(y, 0) + w[a] * u * FOLD_W); }, null, (u, v) => [u * FOLD_W, v * FOLD_L], [f.users[0].size ? 1e9 : -9, f.users[1].size ? 1e9 : -9], k);
  });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('aOut', new BufferAttribute(new Float32Array(out), 2)); g.setAttribute('aCut', new BufferAttribute(new Float32Array(cut), 4)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3)); g.setAttribute('aId', new BufferAttribute(new Float32Array(id), 1)); g.setIndex(idx);
  const m = new Mesh(g, tileMat());
  m.frustumCulled = false; m.renderOrder = 0.5;
  return m;
}
const tileMat = () => new ShaderMaterial({
    side: DoubleSide, transparent: true, depthWrite: false, uniforms: { uLo: { value: new Color() }, uHi: { value: new Color() }, uOn: { value: new Color() }, uSel: { value: -9 }, uTime: { value: 0 }, uInk: { value: new Color() }, uBorn: { value: -9 }, uPop: { value: 1 } },
    vertexShader: 'attribute vec4 aCut; varying vec4 vC; attribute vec2 aOut; attribute float aId; uniform float uTime; uniform float uSel; varying vec2 vU; varying vec2 vA; varying float vK; varying float vS; varying float vF; uniform float uBorn; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vF = dot(normalize(mat3(modelViewMatrix) * normal), normalize(-mv.xyz)); vU = uv; vC = aCut; vK = step(-0.5, aId); float q = uTime - uBorn - 0.5 - fract(aId * 0.618) * 0.4; vS = max(1.0 - step(0.5, abs(aId - uSel)), smoothstep(0.0, 0.1, q) * (1.0 - smoothstep(0.14, 0.55, q))); vA = mix(1.0 - smoothstep(0.0, 0.35, uTime - aOut), smoothstep(0.0, 0.35, uTime + aOut + 100.0), step(aOut, vec2(-50.0))); gl_Position = projectionMatrix * mv; }',
    fragmentShader: /* glsl */`varying vec4 vC; varying float vF; uniform float uPop; uniform vec3 uLo; uniform vec3 uHi; uniform vec3 uOn; uniform vec3 uInk; varying vec2 vU; varying vec2 vA; varying float vK; varying float vS;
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
          al = vA.x; plate = box(vU, vec2(0.47), 0.13); icon = cov(abs(r) - 0.088);
        } else {
          al = max(vA.x, vA.y); plate = box(vU, vec2(${(FOLD_W / 2 - 0.02).toFixed(3)}, ${(FOLD_L / 2 - 0.02).toFixed(3)}), 0.14);
          vec2 m = vU.y < 0.0 ? vC.xy : vC.zw; float on = vU.x < 0.0 ? m.x : m.y; // 隔壁那條稜也有路標：沿對角線讓開
          plate = mix(plate, max(plate, (abs(vU.y) + abs(vU.x) - 0.5) * 0.7071 + 0.035), on);
          // 粗箭跨過稜線：沒有箭要去的那一頭只留箭尾
          float stem = cov(box(vU, vec2(0.075, mix(0.3, 0.2, min(vA.x, vA.y))), 0.03));
          icon = max(stem, max(cov(head(vU)) * vA.x, cov(head(-vU)) * vA.y));
        }
        float pa = cov(plate), rim = pa * cov(-plate - 0.045) ; icon *= pa;
        float a = max(pa * 0.86, max(icon, rim * 0.9)) * al * mix(0.1, 1.0, smoothstep(-0.02, 0.12, vF)) * uPop; if (a < 0.01) discard;
        gl_FragColor = vec4(mix(mix(mix(uLo, uOn, vS), uHi, rim * 0.75), mix(uHi, uInk, vS), icon), a);${COLOR_OUT}
      }` });

/** 外殼的幾何依邊長共用，換關不必重建 */
const shells = new Map<string, BufferGeometry>();
const shell = (a: number, b = a, c = a) => { const k = `${a},${b},${c}`; let g = shells.get(k); if (!g) shells.set(k, g = new RoundedBoxGeometry(a, b, c, SHELL, EDGE)); return g; };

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
    this.mesh.visible = this.mesh.frustumCulled = false; this.mesh.renderOrder = 7;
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
    this.g.instanceCount = this.list.length; this.mesh.visible = this.list.length > 0;
    if (this.list.length) send(this.list.length * 4, this.aP, this.aV, this.aC);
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
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(36), 3); this.mesh.count = 0; this.mesh.visible = this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }
  get busy() { return this.list.length > 0 || this.mesh.count > 0; }
  clear() { this.list = []; this.mesh.count = 0; this.mesh.visible = false; }
  /** line：固定的線寬（大光圈用細線）；0 為粗到細 */
  add(p: V3, dir: V3, c: Color, size: number, line = 0) { if (this.list.length >= 12) this.list.shift(); this.list.push({ p: new Vector3(...p), q: new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(...dir)), t: 0, size, c, line }); }
  step(dt: number) {
    const m = new Matrix4(), s = new Vector3();
    this.list = this.list.filter(r => (r.t += dt * (r.line ? 1.5 : 2.1)) < 1);
    this.list.forEach((r, i) => { const k = r.size * (0.25 + 0.75 * (1 - (1 - r.t) ** 3)); this.mesh.setMatrixAt(i, m.compose(r.p, r.q, s.set(k, k, r.line || 1))); this.mesh.setColorAt(i, r.c); this.life.setX(i, r.t); });
    this.mesh.count = this.list.length; this.mesh.visible = this.mesh.count > 0; this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor!.needsUpdate = this.life.needsUpdate = true;
  }
}

// ── 環繞 Boss 的火球：不能碰。跟著鏡頭而不跟著方塊轉，繞到後面時會被方塊擋住 ──
const TAIL_N = 9, ORB = 0.5;
class Orbs {
  readonly mesh = new InstancedMesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uBad: { value: new Color() }, uT: { value: 0 } },
    // instanceMatrix 只當資料用：第一欄是大小、拖尾位置、亂數，第四欄是位置
    vertexShader: 'varying vec2 vU; varying vec3 vD; void main(){ vU = position.xy; vD = instanceMatrix[0].xyz; vec4 q = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0); q.xy += position.xy * vD.x * length(modelViewMatrix[0].xyz); gl_Position = projectionMatrix * q; }',
    fragmentShader: `uniform vec3 uBad; uniform float uT; varying vec2 vU; varying vec3 vD; void main(){
      float r = length(vU), a = atan(vU.y, vU.x); vec3 hot = vec3(1.0, 0.86, 0.45);
      if (vD.y > 0.0) { float k = 1.0 - vD.y; gl_FragColor = vec4(mix(uBad, hot, k * 0.55), smoothstep(1.0, 0.55, r) * k * 0.62);${COLOR_OUT} return; }
      float w = 0.07 * sin(a * 5.0 + uT * 9.0 + vD.z) + 0.05 * sin(a * 9.0 - uT * 13.0 + vD.z), e = 0.74 + w, aa = fwidth(r) * 1.2;
      vec3 c = mix(uBad, hot, smoothstep(0.62, 0.30, r)); c = mix(c, vec3(1.0), smoothstep(0.32, 0.16, r)); c = mix(c, vec3(1.0), smoothstep(aa, 0.0, abs(r - e + 0.05) - 0.035) * 0.9);
      gl_FragColor = vec4(c, max(smoothstep(e + aa, e - aa, r), 0.34 * smoothstep(1.0, 0.7, r)));${COLOR_OUT}
    }` }), 5 * TAIL_N);
  private list: { a: number; tilt: number; roll: number; t: number; out: number }[] = []; private R = 1; private w = 1; private left = 0; private t = 0; private m = new Matrix4();
  constructor() { this.mesh.count = 0; this.mesh.visible = this.mesh.frustumCulled = false; this.mesh.renderOrder = 8; }
  get busy() { return this.list.length > 0 || this.mesh.count > 0; }
  get on() { return this.list.some(o => o.out < 0); }
  tint(c: Color) { ((this.mesh.material as ShaderMaterial).uniforms.uBad.value as Color).copy(c); }
  /** n 顆、繞一圈幾秒、留幾秒、方塊邊長 */
  start(n: number, lap: number, secs: number, size: number) { this.R = size * 0.9 + 0.35; this.w = 6.2832 / lap; this.left = secs; this.list = Array.from({ length: n }, (_, k) => ({ a: -1.5708 + k * 6.2832 / n, tilt: [0.34, -0.34, 0.12, -0.55][k % 4], roll: [0.35, -0.35, 1.2, -1.2][k % 4], t: -k * 0.12, out: -1 })); }
  clear() { this.list = []; this.mesh.count = 0; this.mesh.visible = false; }
  /** 一起縮掉 */
  end() { for (const o of this.list) if (o.out < 0) o.out = 0; }
  drop(k: number) { const o = this.list[k]; if (o) o.out = 0.6; }
  /** 第 k 顆往回 back 弧度的位置；縮掉中或還沒長好就不能碰 */
  at(k: number, back = 0): Vector3 { const o = this.list[k], a = o.a - back, x = Math.cos(a), s = Math.sin(a), y = s * Math.sin(o.tilt), z = s * Math.cos(o.tilt), c = Math.cos(o.roll), d = Math.sin(o.roll); return new Vector3(x * c - y * d, x * d + y * c, z).multiplyScalar(this.R); }
  live(k: number) { const o = this.list[k]; return o.out < 0 && o.t > 0.7; }
  get n() { return this.list.length; }
  step(dt: number) {
    this.t += dt; if ((this.left -= dt) <= 0) this.end(); let i = 0; const e = this.m.elements; (this.mesh.material as ShaderMaterial).uniforms.uT.value = this.t % 62.832;
    for (const o of this.list) { o.t += dt; o.a += this.w * dt; if (o.out >= 0) o.out += dt * 3; }
    this.list.forEach((o, k) => {
      const s = Math.max(0, Math.min(1, o.t * 1.8)) * (o.out < 0 ? 1 : Math.max(0, 1 - o.out)); if (s <= 0) return;
      for (let j = TAIL_N - 1; j >= 0; j--) { const p = this.at(k, j * 0.075), u = j / TAIL_N; e[0] = ORB * s * (j ? 0.78 * (1 - u * 0.75) : 1); e[1] = j ? u : 0; e[2] = k * 2.1; e[12] = p.x; e[13] = p.y; e[14] = p.z; this.mesh.setMatrixAt(i++, this.m); }
    });
    this.list = this.list.filter(o => o.out < 1); this.mesh.count = i; this.mesh.visible = i > 0; this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ── Boss 的核心：一顆多面晶體，外殼每挨一下就裂開一點，露出裡面的光 ──
/** 全是三角面，稜線才不會多出對角線。面要成對平行，折射才找得到背後那一片 */
const FORMS: (() => V3[][])[] = [
  () => { const p = new IcosahedronGeometry(1, 0).attributes.position, o: V3[][] = []; for (let i = 0; i < p.count; i += 3) o.push([0, 1, 2].map(k => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)] as V3)); return o; },
  // 六角長晶
  () => Array.from({ length: 12 }, (_, i) => { const a = (k: number): V3 => [0.76 * Math.cos(k * Math.PI / 3), 0, 0.76 * Math.sin(k * Math.PI / 3)]; return [a(i), a(i + 1), [0, i < 6 ? 1.28 : -1.28, 0] as V3]; }),
  // 每面隆起的方塊
  () => [0, 1, 2].flatMap(x => [1, -1].flatMap(s => [0, 1, 2, 3].map(i => { const at = (k: number): V3 => { const v: V3 = [0, 0, 0]; v[x] = 0.66 * s; v[(x + 1) % 3] = 0.66 * [1, -1, -1, 1][k % 4]; v[(x + 2) % 3] = 0.66 * [1, 1, -1, -1][k % 4]; return v; }, top: V3 = [0, 0, 0]; top[x] = 1.06 * s; return [at(i), at(i + 1), top]; }))),
  // 八面稜石
  () => [0, 1, 2, 3, 4, 5, 6, 7].map(i => { const [a, b, c] = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]; return [[a * 0.98, 0, 0], [0, b * 1.22, 0], [0, 0, c * 0.98]] as V3[]; }),
  // 八角刺星：復活後的樣子
  () => [0, 1, 2, 3, 4, 5, 6, 7].flatMap(i => { const s = 0.72, q = [i & 1 ? s : -s, i & 2 ? s : -s, i & 4 ? s : -s] as V3, e = [[q[0], 0, 0], [0, q[1], 0], [0, 0, q[2]]] as V3[]; return [0, 1, 2].map(k => [e[k], e[(k + 1) % 3], q]); }),
];
interface Form { geo: BufferGeometry; planes: Vector4[]; count: number; inner: number }
const formOf = (() => { const made: Form[] = []; return (id: number): Form => made[id] ??= (() => {
  const pos: number[] = [], nor: number[] = [], planes: Vector4[] = []; let inner = 9;
  for (const f of FORMS[id]()) { let [a, b, c] = f.map(p => new Vector3(...p)); const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize(); if (n.dot(a) < 0) { n.negate(); [b, c] = [c, b]; } const d = n.dot(a); inner = Math.min(inner, d); for (const p of [a, b, c]) { pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); } if (!planes.some(q => Math.abs(q.x * n.x + q.y * n.y + q.z * n.z) > 0.999)) planes.push(new Vector4(n.x, n.y, n.z, d)); }
  const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geo.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); const count = planes.length; while (planes.length < 12) planes.push(new Vector4(1, 0, 0, 9)); return { geo, planes, count, inner };
})(); })();
class Core {
  readonly group = new Group();
  private u = { uCol: { value: new Color() }, uHot: { value: new Color() }, uGap: { value: 0 }, uBurst: { value: 0 }, uFlash: { value: 0 }, uAwake: { value: 0 }, uN: { value: formOf(0).planes }, uC: { value: formOf(0).count } }; private inner = 1;
  private burst = -1; private full = 1.25; private t = 0; private size = 0; private sizeV = 0; private gapT = 0; awake = false;
  constructor() {
    this.group.add(
      // 切割寶石：每一片用折射光線找到背後那一片，明暗在面內分格，隨著轉動流動。gl_VertexID 當重心座標，所以幾何不能有索引
      new Mesh(formOf(0).geo, new ShaderMaterial({
        uniforms: { ...this.u, uLight: rig.uLight }, side: DoubleSide,
        vertexShader: /* glsl */`
          uniform float uGap; uniform float uBurst; uniform vec3 uLight; varying vec3 vN; varying vec3 vP; varying vec3 vO; varying vec3 vNo; varying vec3 vD; varying vec3 vK; varying vec3 vB;
          void main(){
            vN = normalize(normalMatrix * normal); vO = position; vNo = normal; float k = length(modelViewMatrix[0].xyz); int c = gl_VertexID % 3; vB = vec3(equal(ivec3(c), ivec3(0, 1, 2)));
            vec3 p = position * (1.0 - uGap * 0.35); p = mix(p, normal * dot(position, normal), uBurst * uBurst) + normal * (uGap + 3.2 * (1.0 - (1.0 - uBurst) * (1.0 - uBurst)));
            vec4 q = modelViewMatrix * vec4(p, 1.0); vP = q.xyz; mat3 R = transpose(mat3(modelViewMatrix)); vD = R * q.xyz / (k * k); vK = R * uLight / k; gl_Position = projectionMatrix * q;
          }`,
        fragmentShader: /* glsl */`
          uniform vec3 uCol; uniform vec3 uHot; uniform float uFlash; uniform float uAwake; uniform vec4 uN[12]; uniform int uC; varying vec3 vN; varying vec3 vP; varying vec3 vO; varying vec3 vNo; varying vec3 vD; varying vec3 vK; varying vec3 vB;
          void main(){
            if (!gl_FrontFacing) { gl_FragColor = vec4(mix(uCol, uHot, 0.75), 1.0);${COLOR_OUT} return; }
            vec3 L = normalize(vK), no = normalize(vNo); float nv = clamp(dot(normalize(vN), normalize(-vP)), 0.0, 1.0);
            vec3 ro = vO, rd = refract(normalize(vD), no, 0.62), ne = no; float glow = 0.0, spark = 0.0;
            for (int b = 0; b < 2; b++) {
              float t = 9.0; for (int i = 0; i < uC; i++) { vec3 n = uN[i].xyz; float a = dot(n, rd), s = a < 0.0 ? -1.0 : 1.0, u = (uN[i].w - s * dot(n, ro)) / max(abs(a), 1e-4); if (u > 1e-3 && u < t) { t = u; ne = n * s; } } if (t > 8.9) break;
              ro += rd * t; rd = reflect(rd, ne); float k = dot(rd, L); glow += smoothstep(-0.5, 0.9, k) * (b == 0 ? 0.55 : 0.35); spark += smoothstep(0.90, 0.97, k) * (b == 0 ? 0.55 : 0.30);
            }
            float key = smoothstep(-0.45, 0.95, dot(no, L)), e = min(vB.x, min(vB.y, vB.z)), w = fwidth(e);
            vec3 c = pow(uCol, vec3(1.3)) * (0.26 + 0.42 * key + 0.80 * glow);                                       // 深處飽和，不是變灰
            c += uHot * (spark * 0.42 + pow(1.0 - nv, 3.0) * 0.22 + pow(nv, 5.0) * (0.10 + 0.10 * uAwake));          // 裡面的光從正對的面透出來
            c = mix(c, mix(uHot, vec3(1.0), 0.45), smoothstep(0.011 + w, 0.002, e) * (0.18 + 0.55 * key));           // 稜線一條細亮邊
            gl_FragColor = vec4(mix(c, uHot, clamp(uFlash * 0.7, 0.0, 1.0)), 1.0);${COLOR_OUT}
          }`,
      })),
      new Mesh(new IcosahedronGeometry(0.72, 3), new ShaderMaterial({ uniforms: this.u,
        vertexShader: 'varying vec3 vN; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vec4 q = modelViewMatrix * vec4(position, 1.0); vP = q.xyz; gl_Position = projectionMatrix * q; }',
        fragmentShader: `uniform vec3 uHot; varying vec3 vN; varying vec3 vP; void main(){ float f = abs(dot(normalize(vN), normalize(-vP))); gl_FragColor = vec4(mix(uHot, vec3(1.0), smoothstep(0.35, 1.0, f) * 0.75), 1.0);${COLOR_OUT}}` })),
    );
    this.group.visible = false;
  }
  tint(col: Color, hot: Color) { this.u.uCol.value.copy(col); this.u.uHot.value.copy(hot).lerp(WHITE, 0.3); }
  /** 還在殼裡時縮著，隔著半透明的殼隱約看得到 */
  reset(on: boolean, form = 0) { this.setForm(form); this.full = 1.25; this.squeeze = 0; this.burst = -1; this.u.uBurst.value = 0; this.group.children[1].scale.setScalar(this.inner); this.group.visible = on; this.awake = false; this.t = this.gapT = this.sizeV = 0; this.size = 0.5; this.group.scale.setScalar(0.5); this.u.uGap.value = this.u.uFlash.value = this.u.uAwake.value = 0; }
  /** 換一種形狀 */
  setForm(form: number) { const f = formOf(form); (this.group.children[0] as Mesh).geometry = f.geo; this.u.uN.value = f.planes; this.u.uC.value = f.count; this.inner = Math.min(1, f.inner * 0.9 / 0.72); this.group.children[1].scale.setScalar(this.inner); }
  /** 變形前縮緊多少 0..1，越緊轉越快 */
  squeeze = 0;
  burstOpen() { this.squeeze = 0; this.u.uFlash.value = 1; this.sizeV += 9; this.t = 0; }
  wake() { this.awake = true; this.t = 0; }
  crack(n: number) { this.gapT = n * 0.16; this.u.uFlash.value = 1; this.sizeV += 3.4; this.t = 0; }
  hit(w: number) { this.u.uFlash.value = Math.max(this.u.uFlash.value, Math.min(1, 0.45 + 0.4 * w)); this.sizeV -= 1.7 * w; this.t = 0; }
  beat(w: number) { this.sizeV += 0.75 * w; this.t = 0; }
  /** 最後一下：外殼的每一片往外滑開、縮到不見，裡面的光收掉 */
  blow() { this.awake = false; this.burst = 0; this.u.uFlash.value = 1; }
  get bursting() { return this.burst >= 0; }
  /** 散開之後重新凝聚：從一點長到 k 成大，再叫一次就再大一截 */
  gather(k: number) {
    if (this.burst >= 0 || !this.awake) { this.burst = -1; this.u.uBurst.value = this.u.uGap.value = this.gapT = this.size = this.sizeV = 0; this.group.children[1].scale.setScalar(this.inner); this.group.visible = this.awake = true; }
    this.full = 1.25 * k; this.u.uFlash.value = 1; this.t = 0;
  }
  /** 沒人碰就轉半分鐘後停下，不耗電 */
  get busy() { return this.group.visible && (this.burst >= 0 || (this.awake && this.t < 30)); }
  /** real：不設上限的經過時間。散開要跟聲音、結算面板同時結束，不能因為掉格就拖長 */
  step(dt: number, calm: boolean, real = dt) {
    this.t += dt; dt = Math.min(dt, 0.033);
    if (this.burst >= 0) {
      this.burst += real / (calm ? 0.35 : 0.85); this.u.uBurst.value = Math.min(1, this.burst); this.u.uFlash.value *= Math.exp(-dt * 3);
      this.group.children[1].scale.setScalar(this.inner * Math.max(0.001, 1 + this.burst * 1.2 - (this.burst * 2.4) ** 2)); if (this.burst >= 1) this.group.visible = false;
      return;
    }
    const u = this.u, goal = this.full * (1 - 0.62 * this.squeeze); if (this.squeeze) this.t = 0;
    this.sizeV += ((goal - this.size) * 90 - this.sizeV * (calm ? 19 : 9)) * dt;
    // 連續挨打又掉幀時，不能一路縮成一點：小到這裡就停住往回彈（剛現身時本來就比較小，從那裡往上長）
    const low = this.awake && !this.squeeze ? Math.min(this.size, 0.68) : 0; this.size += this.sizeV * dt; if (this.size < low) { this.size = low; this.sizeV = Math.max(0, this.sizeV); }
    this.group.scale.setScalar(this.size * (calm ? 1 : 1 + Math.sin(this.t * 3.2) * 0.025));
    if (!calm) { this.group.rotation.y += dt * (0.7 + this.gapT * 3 + this.squeeze * 16); this.group.rotation.x += dt * 0.35; }
    u.uGap.value += (this.gapT - u.uGap.value) * (1 - Math.exp(-dt * 12)); u.uFlash.value *= Math.exp(-dt * 5); u.uAwake.value += (1 - u.uAwake.value) * (1 - Math.exp(-dt * 4));
  }
}

// ── 揭開的外殼：打破一面時，格片由中央往外依序浮起、縮掉 ──
const DMAX = 128, LIFT = 0.42;
class Panels {
  readonly mesh: InstancedMesh; private list: { p: Vector3; n: Vector3; q: Quaternion; ax: Vector3; t: number; c: Color }[] = [];
  constructor() {
    this.mesh = new InstancedMesh(new RoundedBoxGeometry(0.94, 0.94, 0.07, 2, 0.034), new ShaderMaterial({
      uniforms: rig,
      vertexShader: 'varying vec3 vN; varying vec3 vC; void main(){ vC = instanceColor; vN = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: `${RIG} varying vec3 vN; varying vec3 vC; void main(){ vec3 n = normalize(vN); gl_FragColor = vec4(vC * mix(uShade, uLit, smoothstep(-0.62, 0.95, dot(n, uLight))) + mix(uGround, uSky, smoothstep(-0.75, 0.75, n.y)) * 0.08, 1.0);${COLOR_OUT}}`,
    }), DMAX);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(DMAX * 3), 3); this.mesh.count = 0; this.mesh.visible = this.mesh.frustumCulled = false;
  }
  get busy() { return this.list.length > 0 || this.mesh.count > 0; }
  clear() { this.list = []; this.mesh.count = 0; this.mesh.visible = false; }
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
    this.mesh.count = this.list.length; this.mesh.visible = this.mesh.count > 0; this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor!.needsUpdate = true;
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
    if (this.n) { send(this.n * TN * 6, this.aP); send(this.n * TN * 8, this.aC); }
  }
}

export interface SceneEvents { onExit(i: number, at: V3, heat: number): void; onHit(i: number, by: number): void; onIdle(): void }
export interface LaunchOpts { back?: { dir: number; ray: number[] }; delay?: number; streak?: number }

/** 還留在盤面上、可以點選的箭 */
const onBoard = (it: Item) => it.mode === 'rest' || it.mode === 'bump' || it.mode === 'intro' || it.mode === 'back';

const GOLD = '#ffb81f';
const SIDES = ['top', 'bottom', 'left', 'right'] as const;
/** 換主題時會變的東西：顏色與方向就地修改，只有單一數字的才放整個 uniform */
type Dye = Color | Vector3 | { value: number };
/** 轉場的一段轉動。to 就是當時的 viewT，視角被別人接手就作廢；still 為換關前的歸位，照真實時間走 */
interface Turn { to: { yaw: number; pitch: number }; yaw: number; pitch: number; t: number; sec: number; still: boolean; lift: number }
export class Stage {
  readonly renderer: WebGLRenderer;
  private scene = new Scene();
  private cam = new PerspectiveCamera(26, 1, 1, 400);
  private root = new Group();
  private spin = new Group();
  private arrows = new Arrows(this.spin); private boxes: Mesh[] = []; private dots?: InstancedMesh; private tiles?: Mesh; private folds: Fold[] = [];
  private bMat = boxMat(); private mats = [this.bMat]; private dMat = dotMat(1);
  private guide: InstancedMesh; private bits = new Bits(); private rings = new Rings(); private ripI = 0; private trails = new Trails();
  private items: Item[] = [];
  private theme!: Theme;
  level?: Level;
  ev: SceneEvents = { onExit() {}, onHit() {}, onIdle() {} };

  // 視角
  zoom = 1; private zoomT = 1; panX = 0; panY = 0; private panTX = 0; private panTY = 0;
  // 只存水平角與俯仰角：拖曳繞一圈回到原點，方塊也回到原姿態，不會累積滾轉
  private yaw = 0; private pitch = 0; private rot = new Quaternion(); private viewT: { yaw: number; pitch: number; soft?: boolean } | null = null;
  private velX = 0; private velY = 0; private tiltX = 0; private tiltY = 0; private tiltTX = 0; private tiltTY = 0;
  /** 自動轉向目前的角速度；手拖過門檻時欠著還沒轉的位移；俯仰滑行的衰減率 */
  private turnX = 0; private turnY = 0; private oweX = 0; private oweY = 0; private dampY = GLIDE;
  autoSpin = 0;
  private insets = { top: 90, bottom: 110, left: 0, right: 0 }; private insT = { ...this.insets }; private insV = { top: 0, bottom: 0, left: 0, right: 0 }; private insW = 14;
  /** 換關：大小從舊方塊接到新方塊、舊箭縮回去的進度（-1 為沒有）、格點與路標的大小、Boss 進場時抬起的高度 */
  private swell = 1; private swellV = 0; private outT = -1; private outSec = 1; private pop = 1; private lift = 0; private pace = 1;
  private tween: Turn | null = null; private spinV = 0; private fade: { t: number; list: { d: Dye; a: Dye; b: Dye }[] } | null = null;
  /** Boss 落定的那一刻 */
  onLand = () => {};
  private fit = 1; private W = 1; private H = 1; private unit = 1;
  private clock = 0; private wake = 0.5; private dpr = 1; private slow = 0; private frames = 0;
  /** 降解析度的試用期：剩幾幀、降之前與之後的平均幀時；沒有變快就還原，不再嘗試 */
  /** 掉格時先問問別人能不能讓，真的不行才降方塊的解析度 */
  relief = () => false;
  private trial = 0; private dtAvg = 0.016; private dtWas = 0;
  private hold: { i: number; blocked: number; k?: number; bad?: number; t: number } | null = null;
  private hint = -1;
  private dotOf = new Map<number, number>(); private show!: InstancedBufferAttribute;
  calm = false; private skin: Skin = SKINS[0];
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
  /** 打擊感：慢動作剩幾秒、震動的時鐘與方向、蓄力縮緊；定格剩幾秒、閃白、護盾目標與目前值 */
  private slowT = 0; private quakeT = 0; private quakeDir = new Vector3(1, 0, 0); private braceT = 0; private braceV = 0;
  private stopT = 0; private hitV = 0; private guardT = 0; private guardV = 0;
  private edgeT = 0; private edge = 0; private edgeHold = 0;
  /** 只有 Boss 戰用得到，用到才建 */
  private panels?: Panels; private gem?: Core; private orbs?: Orbs; /** 核心長哪個樣子：0 到 4，載入 Boss 盤面前設好 */ form = 0;
  private bossParts() { if (!this.gem) { this.gem = new Core(); this.panels = new Panels(); this.orbs = new Orbs(); this.spin.add(this.gem.group, this.panels.mesh); this.root.add(this.orbs.mesh); if (this.theme) this.dress(); } }
  private plate = new Mesh(new PlaneGeometry(1, 1), plateMat()); private glass = 0.86;
  /** 平面與圖形模式：照有箭的格子切出底板 */
  private slab(topo: Topo) {
    const s = topo.shape, on = s.kind === 'flat'; this.plate.visible = on; if (!on) return;
    const u = (this.plate.material as ShaderMaterial).uniforms, row = new Array(ROWS).fill(0);
    topo.solid.forEach((v, c) => { if (v) row[Math.round(topo.pos[c][1] + (s.h - 1) / 2)] |= 1 << Math.round(topo.pos[c][0] + (s.w - 1) / 2); });
    u.uRow.value = row; u.uSize.value.set(s.w, s.h); this.haze();
  }
  private haze() { const s = this.level?.topo.shape; for (const m of [this.bMat, ...this.mats]) m.uniforms.uAlpha.value = this.glass; if (s?.kind === 'flat') (this.plate.material as ShaderMaterial).uniforms.uA.value = Math.min(1, this.glass / 0.86 * (s.mask ? 0.84 : 0.7)); }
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
    this.guide.count = 0; this.guide.visible = this.guide.frustumCulled = false; this.guide.renderOrder = 5;
    // 核心光：清得越多越亮，隔著外殼透出來
    this.core = new Mesh(new CircleGeometry(1, 40), new ShaderMaterial({ // 圓片：方片的四個角全透明，白畫兩成
      transparent: true, depthWrite: false, depthTest: false, uniforms: { uCol: { value: new Color() }, uA: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uCol; uniform float uA; varying vec2 vU; void main(){ float r = length(vU), g = pow(max(0.0, 1.0 - r), 2.2); gl_FragColor = vec4(uCol, g * uA);
      #include <colorspace_fragment>
      }` }));
    this.core.renderOrder = -1; this.core.visible = false; this.core.frustumCulled = false;
    this.root.add(this.core);
    this.plate.visible = this.plate.frustumCulled = false;
    this.spin.add(this.plate, this.guide, this.rings.mesh, this.bits.mesh, this.trails.mesh);
    canvas.addEventListener('webglcontextrestored', () => this.poke(1));
    this.resize();
  }

  /**
   * 著色器在背景編譯：先編開場看得到的，編完才開始畫，主執行緒不必停下來等；
   * 其餘的隨後補上，第一次起飛、撞擊、遇到彎道或 Boss 時才不會頓一下。
   */
  private cold = false; private warmed = false; private spare = new Group();
  private async warm() {
    this.warmed = true;
    const r = this.renderer, wait = r.extensions.has('KHR_parallel_shader_compile'), go = (...l: Object3D[]) => Promise.all(l.map(o => (wait ? r.compileAsync(o, this.cam, this.scene) : r.compile(o, this.cam, this.scene))));
    r.debug.checkShaderErrors = import.meta.env.DEV; // 查錯誤會逼主執行緒等
    const pause = (ms: number) => new Promise(f => setTimeout(f, ms));
    this.cold = true; await Promise.race([go(this.core, ...this.boxes, this.dots!, ...this.arrows.still), pause(4000)]); this.cold = false; this.poke(1); // 真的等不到就直接畫
    await pause(500);
    const back = twin(this.bMat), quad = new PlaneGeometry(); back.side = BackSide; this.bossParts();
    this.spare.add(new Mesh(quad, tileMat()), new Mesh(quad, back)); await go(this.scene, this.spare);
    // 變數的位置要等第一次畫才會去查，一支好幾毫秒：趁現在一支一支查好，第一次起飛、第一顆火球才不會頓一下
    for (const p of [...r.info.programs ?? []]) { await pause(20); if (r.info.programs!.includes(p)) { p.getUniforms(); p.getAttributes(); } }
  }

  poke(s = 0.4) { this.wake = Math.max(this.wake, s); }
  get isBox() { return this.level?.topo.shape.kind === 'box'; }
  /** 一格在螢幕上約幾 px */
  get cellPx() { return this.unit * this.zoom; }

  /** 方塊滑到新的位置；還沒開場或安靜模式直接到位，視窗縮放由 resize 貼齊。w 越小滑得越慢 */
  setInsets(top: number, bottom: number, left = 0, right = 0, w = 14) { this.insT = { top, bottom, left, right }; this.insW = w; if (!this.level || this.calm) this.resize(); else this.poke(); }
  private tuck() { this.insets = { ...this.insT }; this.insV = { top: 0, bottom: 0, left: 0, right: 0 }; }
  /** 同上，核心戰進出時滑得慢一點 */
  slideTo(top: number, bottom: number, left = 0, right = 0) { this.setInsets(top, bottom, left, right, 9); }
  /** 核心戰：打中的那一刻核心就往反方向一頓；x、y 是從哪一邊打來的（y 往下） */
  knock(x: number, y: number, w: number) { if (this.calm || !this.gem?.awake) return; this.offV.x -= x * this.fit * 9 * w; this.offV.y += y * this.fit * 9 * w; this.punchV -= 1.1 * w; this.poke(0.4); }
  /** 核心戰：打回去的箭碰到核心，亮一下、縮一下、噴幾片碎光；w 為力道 */
  struck(w: number) {
    if (!this.gem?.awake) return; this.gem.hit(w); this.poke(0.5); if (this.calm) return;
    this.punchV -= 1.5 * w; if (w > 1.1) { this.quakeDir.set(1, 0, 0); this.quake = Math.max(this.quake, 0.16 * w); }
    const n = Math.round(4 + w * 5), c = new Color(this.theme.accent).lerp(WHITE, 0.35), q = this.spin.quaternion.clone().invert();
    for (let k = 0; k < n; k++) { const a = Math.random() * 6.2832, d = new Vector3(Math.cos(a), Math.sin(a), 0.3).applyQuaternion(q); this.bits.add({ p: d.clone().multiplyScalar(1.2), v: d.multiplyScalar(5 + Math.random() * 5 * w), t: 0, c, max: 0.34 + Math.random() * 0.2, size: 0.1 + 0.05 * w, long: 2.2, a: 0.95, drag: 4 }); }
  }
  /** 過場：鏡頭推近、核心縮緊，wait 秒後炸開換成新的形狀 */
  morph(form: number, wait: number) { this.cut = { t: 0, wait, form, done: false }; this.poke(wait * 2 + 1); }
  coreForm(form: number) { this.gem?.setForm(form); this.poke(1); }
  get filming() { return !!this.cut; }
  /** 還有箭正在長出來 */
  get arriving() { return this.items.some(it => it.mode === 'intro'); }
  /** 過場結束或被跳過；還沒變形就直接變 */
  morphEnd() { const c = this.cut; if (!c) return; if (!c.done) this.gem?.setForm(c.form); if (this.gem) this.gem.squeeze = 0; this.cut = null; this.poke(1); }
  private cut: { t: number; wait: number; form: number; done: boolean } | null = null; private cine = 0;
  private film(dt: number): boolean {
    const c = this.cut, to = c && !this.calm ? 1 : 0; if (this.cine !== to) { this.cine += (to - this.cine) * (1 - Math.exp(-dt * (to ? 3.4 : 7))); if (Math.abs(this.cine - to) < 0.004) this.cine = to; } if (!c) return this.cine > 0;
    c.t += dt; if (c.done || !this.gem) return true; this.gem.squeeze = Math.min(1, c.t / c.wait) ** 2; if (c.t < c.wait) return true;
    c.done = true; this.gem.setForm(c.form); this.gem.burstOpen(); if (this.calm) return true; this.halo(5.5); this.slam(0.08, 0, 0.7, 9);
    const col = new Color(this.theme.accent).lerp(WHITE, 0.35); for (let k = 0; k < 46; k++) { const v = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); this.bits.add({ p: v.clone().multiplyScalar(0.7), v: v.multiplyScalar(6 + Math.random() * 9), t: 0, c: col, max: 0.45 + Math.random() * 0.4, size: 0.12, long: 2.4, a: 0.95, drag: 3 }); }
    return true;
  }
  /** 火球環繞 */
  orbit(n: number, lap: number, secs: number) { this.orbs!.start(n, this.calm ? lap * 1.5 : lap, secs, this.spanT); this.poke(1); if (!this.calm) this.halo(this.spanT * 1.2, this.theme.bad); }
  orbitEnd() { this.orbs?.end(); this.poke(1); }
  get orbiting() { return !!this.orbs?.on; }
  /** 每顆火球在畫面上的位置；front 是在方塊前面、碰得到 */
  orbSpots() { this.sync(); const o = this.orbs, r = ORB * 0.78 * this.fit * this.H / this.worldH() * this.zoom; return Array.from({ length: o?.n ?? 0 }, (_, k) => { const p = o!.at(k), front = p.z > 0 && o!.live(k), v = p.applyMatrix4(this.root.matrixWorld).project(this.cam); return { x: (v.x + 1) / 2 * this.W, y: (1 - v.y) / 2 * this.H, r, front }; }); }
  orbAt(x: number, y: number) { return this.orbs?.n ? this.orbSpots().findIndex(o => o.front && Math.hypot(x - o.x, y - o.y) < o.r) : -1; }
  /** 碰到火球：炸開 */
  burnOrb(k: number) {
    const p = this.orbs!.at(k).applyQuaternion(this.spin.quaternion.clone().invert()), c = new Color(this.theme.bad).lerp(new Color('#ffd873'), 0.35); this.orbs!.drop(k); this.poke(1); if (this.calm) return;
    for (let i = 0; i < 22; i++) { const v = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(); this.bits.add({ p: p.clone(), v: v.multiplyScalar(4 + Math.random() * 7), t: 0, c, max: 0.35 + Math.random() * 0.25, size: 0.13, long: 2, a: 0.95, drag: 4 }); }
  }
  /** 核心跟著拍子縮放 */
  thump(w = 1) { if (this.calm || !this.gem?.awake) return; this.gem.beat(w); this.poke(0.3); }

  resize() {
    this.tuck();
    this.W = this.canvas.clientWidth || innerWidth; this.H = this.canvas.clientHeight || innerHeight;
    if (!this.dpr || this.fullDpr() !== this.lastFull) { this.lastFull = this.fullDpr(); this.dpr = this.quality === 'auto' ? this.steps()[this.tier] : this.lastFull; this.trial = 0; this.slow = 0; }
    this.applySize();
    this.refit();
  }
  /** 完整解析度：普通螢幕也多取樣，箭的邊緣才平滑；總像素設上限，大螢幕才跑得動 */
  private lastFull = 0;
  private fullDpr() { if (this.quality === 'save') return 1; if (this.quality === 'max') return Math.max(1, Math.min(Math.max(devicePixelRatio || 1, 2), 3, Math.sqrt(1.2e7 / (this.W * this.H)))); return Math.max(1, Math.min(Math.max(devicePixelRatio || 1, 1.5), 2.5, Math.sqrt(6.5e6 / (this.W * this.H)))); }
  private sized = '';
  /** 核心戰跟不上時由外面壓低，跟平常的檔位分開；下一次要畫之前才真的改，改了會清空畫布 */
  set cap(v: number) { if (v !== this.most) { this.most = v; this.recap = true; this.poke(); } } private most = 9; private recap = false;
  /** 只畫畫面上的這一塊，位置與大小都不變；null 是整張 */
  set part(b: { x: number; y: number; w: number; h: number } | null) { const k = b ? `${b.x},${b.y},${b.w},${b.h}` : ''; if (k !== this.partKey) { this.partKey = k; this.piece = b; this.recap = true; this.poke(); } } private piece: { x: number; y: number; w: number; h: number } | null = null; private partKey = '';
  /** 瀏覽器沒有用顯示卡，全部靠處理器畫 */
  get soft() { const gl = this.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return /swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER))); }
  private applySize() {
    const d = Math.min(this.dpr, this.most), b = this.piece, k = [this.W, this.H, d, this.partKey].join(); if (k !== this.sized) {
      this.sized = k; const s = this.renderer.domElement.style; this.renderer.setDrawingBufferSize(b?.w ?? this.W, b?.h ?? this.H, d); if (b) this.renderer.setViewport(-b.x, b.y + b.h - this.H, this.W, this.H);
      s.left = b ? b.x + 'px' : ''; s.top = b ? b.y + 'px' : ''; s.width = b ? b.w + 'px' : ''; s.height = b ? b.h + 'px' : '';
    } // 重設尺寸會清空並重配畫布，沒變就不要動
    this.cam.aspect = this.W / this.H; this.cam.updateProjectionMatrix();
    this.poke();
  }
  private worldH() { return 2 * 100 * Math.tan((this.cam.fov * Math.PI) / 360); }
  private refit() {
    const s = this.level?.topo.shape;
    if (!s) return;
    const px = this.worldH() / this.H;
    const aw = Math.min(this.W - this.insets.left - this.insets.right, Math.max(760, this.H * 0.92)) - 28, ah = Math.max(120, this.H - this.insets.top - this.insets.bottom - 16);
    let w: number, h: number;
    if (s.kind === 'flat') { w = s.w + 0.3; h = s.h + 0.3; }
    else { const d = this.level!.topo.lay ? this.span * Math.sqrt(3) : Math.hypot(s.a, s.b, s.c); w = d * 0.94; h = d * 0.97; }
    this.fit = Math.min((aw * px) / w, (ah * px) / h, Math.max(76, this.H * 0.096) * px); // 大螢幕上方塊跟著畫面高度長大
    this.unit = this.fit / px;
    this.poke();
  }

  setTheme(t: Theme, now = !this.theme || !this.level || this.calm) {
    const was = now ? null : this.dyes(); this.fade = null;
    this.theme = t;
    this.bMat.uniforms.uCol.value.set(t.face);
    if (t.dark) this.bMat.uniforms.uCol.value.lerp(new Color(t.dot), 0.3);
    const face = this.bMat.uniforms.uCol.value as Color, glow = new Color(t.glow);
    this.bMat.uniforms.uHot.value.copy(t.light.hot ? new Color(t.light.hot) : t.dark ? new Color(t.accent).lerp(WHITE, 0.25) : face.clone().lerp(glow, 0.7));
    const core = this.core.material as ShaderMaterial;
    core.uniforms.uCol.value.set(t.dark ? t.accent : t.arrows[1]); core.blending = t.dark ? AdditiveBlending : NormalBlending;
    this.arrows.setTheme(t, face);
    const l = t.light, glow2 = (u: { value: Color }, [c, k]: [string, number]) => u.value.set(c).multiplyScalar(k);
    rig.uLight.value.set(...l.key).normalize(); rig.uLit.value.set(...l.lit); rig.uShade.value.set(...l.shade);
    glow2(rig.uSky, l.sky); glow2(rig.uGround, l.ground); rig.uLine.value.set(l.edge[0]); rig.uLineK.value = l.edge[1];
    // 連擊的芯：深色場景燒到全白，淺色場景白的看不見，改成更濃的光色
    const hot = this.bMat.uniforms.uHot.value as Color; if (t.dark) rig.uTube.value.copy(WHITE); else rig.uTube.value.copy(hot).multiply(hot).multiplyScalar(0.92);
    const pu = (this.plate.material as ShaderMaterial).uniforms; pu.uCol.value.copy(face); if (t.dark) pu.uSh.value.set(t.face).multiplyScalar(0.12); else pu.uSh.value.set(t.ink);
    const dot = new Color(t.dot), du = this.dMat.uniforms; du.uHot.value.set(t.accent);
    du.uLo.value.copy(face).lerp(dot, t.dark ? 0.1 : 0.55).multiplyScalar(t.dark ? 0.5 : 0.86); du.uCol.value.copy(face).lerp(WHITE, t.dark ? 0.38 : 0.85);
    this.dress(); this.tint();
    (this.guide.material as ShaderMaterial).uniforms.uCol.value.set(t.ink);
    this.items.forEach((it, i) => { this.paint(it, i); it.dirty = true; });
    this.poke(); if (was) this.glideDye(was);
  }
  /** 換主題會動到的每一樣，與它現在的值 */
  private dyes() {
    const m = new Map<Dye, Dye>(), add = (...l: { value: unknown }[]) => { for (const u of l) if (typeof u.value === 'number') m.set(u as { value: number }, { value: u.value }); else m.set(u.value as Color, (u.value as Color).clone()); };
    const of = (o: { material: unknown }) => (o.material as ShaderMaterial).uniforms, p = of(this.plate), d = this.dMat.uniforms;
    add(...Object.values(rig), p.uCol, p.uSh, d.uHot, d.uLo, d.uCol, of(this.guide).uCol, of(this.core).uCol, ...this.arrows.dyes, ...this.items.map(it => ({ value: it.color })));
    for (const b of this.mats) add(b.uniforms.uCol, b.uniforms.uHot);
    if (this.tiles) { const t = of(this.tiles); add(t.uLo, t.uHi, t.uInk, t.uOn); }
    return m;
  }
  /** 從 was 滑到剛設好的新顏色，t 為已經滑了多久 */
  private glideDye(was: Map<Dye, Dye>, t = 0) {
    const list = [...this.dyes()].flatMap(([d, b]) => { const a = was.get(d); return a && !('value' in a ? a.value === (b as typeof a).value : a.equals(b as Color & Vector3)) ? [{ d, a, b }] : []; });
    this.fade = list.length ? { t, list } : null; this.dye();
  }
  private dye() {
    const f = this.fade; if (!f) return;
    const u = Math.min(1, f.t / 0.4), e = u * u * (3 - 2 * u);
    for (const { d, a, b } of f.list) { if ('value' in d) d.value = (a as typeof d).value + ((b as typeof d).value - (a as typeof d).value) * e; else if (d instanceof Color) d.lerpColors(a as Color, b as Color, e); else d.lerpVectors(a as Vector3, b as Vector3, e); }
    for (const it of this.items) it.dirty = true;
    if (u >= 1) this.fade = null;
  }
  /** 內層的外殼顏色跟外層拉開一點，越裡面越亮 */
  private dress() {
    this.orbs?.tint(new Color(this.theme.bad)); this.gem?.tint(new Color(this.theme.accent).lerp(new Color(this.theme.bad), 0.45), new Color(this.theme.accent));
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
  setSkin(id: string) { const k = SKINS.find(k => k.id === id) ?? SKINS[0]; if (k === this.skin && this.theme) return; this.skin = k; this.arrows.setSkin(this.skin); if (this.theme) this.setTheme(this.theme); }
  private paint(it: Item, i: number) { it.color.set(it.key === 3 ? GOLD : this.theme.arrows[this.level!.arrows[i].color]); }

  /** 可以翻過去換關：完整的一顆正方體。Boss 破過殼的不算 */
  get whole() { return this.isBox && !this.broken.size; }
  /** 換關前：箭縮回面裡、視角順到最近的等價姿態，sec 秒內停住，載入的卡頓就落在不動的那一刻 */
  leave(sec: number) {
    const q = Math.PI / 2; this.home(); this.setHold(null); this.setPick(null); this.hint = -1; this.autoSpin = 0; this.edgeHold = 0; this.guard(false); this.brace(false); this.orbs?.end();
    const to = this.viewT = { yaw: this.viewT!.yaw + Math.round((this.yaw - this.viewT!.yaw) / q) * q, pitch: this.viewT!.pitch };
    this.tween = { to, yaw: this.yaw, pitch: this.pitch, t: 0, sec, still: true, lift: 0 };
    if (this.outT < 0) this.outT = 0; this.outSec = sec;
    // 舊箭維持舊色，新關才換
    if (this.fade) { const own = new Set<Dye>(this.items.map(it => it.color)); this.fade.list = this.fade.list.filter(x => { if (!own.has(x.d)) return true; (x.d as Color).copy(x.a as Color); return false; }); }
    this.poke(1);
  }

  /** turn：換關時方塊翻的方向，1 往右、-1 往左；0 為開場，原地長出箭。pace：箭長出來的快慢 */
  load(level: Level, gone: Set<number>, intro = true, turn = 0, pace = 1) {
    // 正方體轉 90 度輪廓不變：記下舊方塊的大小與每面的透明度，新方塊從同樣的樣子接手
    const old = turn && !this.calm && this.whole ? { size: this.fit * this.zoom * this.swell * this.dims()[0], open: [...this.bMat.uniforms.uOpen.value as number[]], yaw: this.yaw, glow: this.edge } : null;
    const mid = this.fade && !this.calm ? { was: this.dyes(), t: this.fade.t } : null; if (this.fade) this.setTheme(this.theme, true);
    this.outT = -1; this.pop = turn && !this.calm ? 0 : 1; this.tween = null; this.lift = 0; this.pace = pace;
    this.level = level; this.settle = performance.now() + 3000; this.slow = 0; this.fresh = true; // 進場那三秒在準備盤面，掉幀不算
    for (const m of [...this.boxes, this.dots, this.tiles]) if (m) { this.spin.remove(m); if (!this.boxes.includes(m)) m.geometry.dispose(); if (m instanceof InstancedMesh) m.dispose(); }
    this.boxes = []; this.mats.slice(1).forEach(m => m.dispose()); this.mats = [this.bMat]; this.broken.clear(); this.panels?.clear(); if (level.spec.nest) this.bossParts(); this.stopT = this.guardT = 0; if (!old) this.hitV = this.guardV = this.bMat.uniforms.uHit.value = this.bMat.uniforms.uGuard.value = 0; this.gem?.reset(!!level.spec.nest, this.form); this.cut = null; this.cine = 0; this.orbs?.clear(); this.crackT = this.crackV = 0; this.bMat.uniforms.uCrack.value = 0; this.edge = this.edgeT = 0; this.tiles = undefined; this.guide.count = 0; this.guide.visible = false; this.hold = null; this.pair = []; this.hint = -1; this.picking = false; this.heat = 0;
    this.bits.clear(); this.rings.clear(); this.bMat.uniforms.uSweep.value.fill(0); this.bMat.uniforms.uGone.value.fill(0); this.bMat.uniforms.uEdge.value = 0;
    const { topo } = level;

    this.items = level.arrows.map((a, i) => {
      const own = level.own?.[i] ?? level.rays[i].length, track = new Track(topo, a.cells, a.dir, level.rays[i].slice(0, own));
      // 離開自己那面之後，每飛一格就穿過外面一層
      for (let k = own; k < level.rays[i].length; k++) track.ahead.push(track.exit + 1 + k - own);
      return {
        track, mode: gone.has(i) ? 'gone' : 'rest', t: 0, delay: 0, hitAt: 0, hitDone: false, by: -1, exited: false, streak: 1,
        color: new Color(), failed: 0, locked: false, lock: 0, key: 0, dim: 0, dirty: true, flash: 0, glow: 0, shake: 0, head: 1, jolt: 0, push: [0, 0, 0],
      } satisfies Item as Item;
    });
    this.arrows.load(this.items.map(it => it.track), gone);

    const sh = topo.shape;
    if (sh.kind === 'box') {
      this.sizes = level.spec.nest ?? [sh.a];
      this.sizes.forEach((n, l) => {
        const mat = l ? twin(this.bMat) : this.bMat; if (l) this.mats.push(mat);
        mat.uniforms.uHalf.value = n / 2;
        const geo = level.spec.nest ? shell(n) : shell(sh.a, sh.b, sh.c), box = new Mesh(geo, mat);
        box.renderOrder = -l; box.frustumCulled = false; this.boxes.push(box); this.spin.add(box);
        if (!level.spec.nest) return;
        // 內壁：打破一面之後，從洞口看得到外殼的厚度
        const back = new Mesh(geo, mat.clone()); (back.material as ShaderMaterial).uniforms = mat.uniforms; (back.material as ShaderMaterial).side = BackSide; (back.material as ShaderMaterial).depthWrite = false;
        back.renderOrder = -20 + l; this.boxes.push(back); this.spin.add(back);
      });
      if (this.theme) this.dress();
    } else this.sizes = [];
    this.slab(topo); this.arrows.half = sh.kind === 'box' && !topo.lay ? sh.a / 2 : 0;
    this.sweep = new Array(6 * Math.max(1, this.sizes.length)).fill(0); this.openT = [...this.sweep];
    this.core.visible = sh.kind === 'box'; this.core.scale.setScalar(sh.kind === 'box' ? sh.a * 0.62 : 1);
    this.folds = [...foldsOf(level, gone).values()]; this.bends = bendsOf(level, gone);
    if (this.folds.length || topo.bend.some(b => b >= 0)) { this.tiles = tileMesh(topo, this.folds, this.bends, level.spec.nest); if (this.theme) this.tint(); if (intro && !this.calm) (this.tiles.material as ShaderMaterial).uniforms.uBorn.value = this.clock; this.spin.add(this.tiles); }
    const solid = [...topo.solid.keys()].filter(c => topo.solid[c]);
    this.dots = new InstancedMesh(new CircleGeometry(0.075, 18), this.dMat, solid.length);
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
    this.side = this.isBox ? bestSide(level, gone) : 0; this.home(false); this.swell = 1; this.swellV = 0; if (!old && intro) this.tuck(); this.refit();
    if (intro && !this.calm) {
      const R = Math.max(...topo.pos.map(p => Math.hypot(...p)));
      this.items.forEach((it, i) => {
        if (it.mode === 'gone') return;
        const p = topo.pos[level.arrows[i].cells[0]];
        it.mode = 'intro'; it.t = 0; it.delay = ((Math.hypot(...p) / R) * 0.35 + (i % 5) * 0.02 - (turn && this.isBox ? 0.12 : 0)) / pace;
      });
      if (this.isBox && turn) {
        this.viewT = { yaw: this.yaw, pitch: this.pitch }; this.turn(-turn * Math.PI / 2, 0);
        this.tween = { to: this.viewT, yaw: this.yaw, pitch: this.pitch, t: 0, sec: (topo.lay ? 0.72 : 0.62) / pace, still: false, lift: topo.lay ? 0.13 : 0 };
        if (old) {
          this.swell = old.size / (this.fit * this.dims()[0]); for (const m of this.mats) m.uniforms.uEdge.value = this.edge = old.glow;
          const q = Math.round((old.yaw - this.yaw) / (Math.PI / 2)) & 3, o = this.bMat.uniforms.uOpen.value as number[];
          DIRS.forEach(([x, y, z], f) => { let a = x, c = z; for (let k = 0; k < (4 - q & 3); k++) [a, c] = [c, -a]; o[f] = old.open[DIRS.findIndex(d => d[0] === a && d[1] === y && d[2] === c)]; });
        }
      }
    }
    this.items.forEach((it, i) => this.paint(it, i));
    if (mid) this.glideDye(mid.was, mid.t);
    this.poke(1.5);
    if (!this.warmed) void this.warm();
  }

  /** 同一局裡換盤面（Boss 改路、補箭、長回外殼）：鏡頭留在原位，只有 grown 那幾支重新長出來 */
  remake(level: Level, gone: Set<number>, grown: number[] = []) {
    const { yaw, pitch, viewT, zoom, zoomT, panX, panY, panTX, panTY, span, side } = this, bad = this.items.map(it => it.failed), same = this.items.length === level.arrows.length;
    this.load(level, gone, false);
    Object.assign(this, { yaw, pitch, viewT, zoom, zoomT, panX, panY, panTX, panTY, span, side }); this.orient(); this.refit();
    if (same) bad.forEach((b, i) => { this.items[i].failed = b; });
    if (this.calm) return;
    grown.forEach((i, k) => { const it = this.items[i]; it.mode = 'intro'; it.t = 0; it.delay = 0.05 + k * 0.045; });
    this.hitV = 0.5; this.edge = 0.8; this.punchV += 2.4; this.poke(2);
  }
  /** 同一題重來：放走的箭沿原路滑回來，order 裡排前面的先到，REWIND 秒內全部歸位。視角與取景留在原地；square 時順便轉回正面 */
  rewind(level: Level, order: number[], square: boolean) {
    const { yaw, pitch, viewT, zoom, panX, panY, side, edge } = this, was = this.items, open = [...this.bMat.uniforms.uOpen.value as number[]];
    this.load(level, new Set(), false);
    Object.assign(this, { yaw, pitch, viewT, zoom, panX, panY, side }); this.orient(); this.bMat.uniforms.uOpen.value = open; this.bMat.uniforms.uEdge.value = this.edge = edge;
    if (square) this.home();
    order.forEach((i, k) => {
      const it = this.items[i], o = was[i], far = it.track.exit + 12, back = o.turned || !!o.back, air = o.mode === 'fly' || o.mode === 'wait';
      // 還在飛的從當下的位置折回來；掉頭走的不是從箭頭那邊離開，就在原地長回來
      it.mode = back ? 'intro' : 'back'; it.t = 0; it.delay = air ? 0 : k / order.length * (REWIND - T_BACK); it.from = air ? o.mode === 'fly' ? Math.min(far, Math.max(0, travel(o.t))) : 0 : far;
      if (!back) for (const c of level.arrows[i].cells) this.show.setX(this.dotOf.get(c)!, -9);
    });
    // 收掉的路標跟著浮回來
    if (this.tiles) {
      const all = new Set(order), at = this.tiles.geometry.getAttribute('aOut') as BufferAttribute, ids = this.tiles.geometry.getAttribute('aId'), born = -100 - this.clock, lost = (u: Set<number>) => u.size > 0 && [...u].every(i => all.has(i));
      for (let v = 0; v < ids.count; v++) { const k = ids.getX(v); if (k > BEND) this.folds[k]?.users.forEach((u, n) => { if (lost(u)) at.setComponent(v, n, born); }); else if (lost(this.bends.get(BEND - k) ?? new Set())) at.setXY(v, born, born); }
    }
    this.poke(1.5);
  }
  /** 這幾支箭的路變了：抖一下、亮一下 */
  stir(ids: number[]) { for (const i of ids) { this.items[i].shake = 1; this.items[i].flash = 1; this.items[i].dirty = true; } this.poke(1.2); }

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

  /** 開場朝向是哪一個四分之一圈；「回正」也回到這裡 */
  private side = 0;
  /** 回到預設視角；立方體為三面可見的等角姿態。here：擺正目前這一側，不轉回開場那面（開場那面最早清空） */
  home(smooth = true, here = false) {
    this.zoomT = 1; this.panTX = this.panTY = 0;
    const q = Math.PI / 2, y0 = YAW + this.side * q;
    const v = this.isBox ? { yaw: here ? y0 + Math.round((this.yaw - y0) / q) * q : this.near(y0), pitch: 0.56 } : { yaw: 0, pitch: 0 };
    if (smooth) this.viewT = { ...v, soft: true }; else { this.yaw = v.yaw; this.pitch = v.pitch; this.orient(); this.viewT = null; }
    this.velX = this.velY = 0;
    this.poke();
  }

  // ── 手勢 ──
  /** 設定：轉動靈敏度、放手後的滑行 */
  sense = 1; glide = true;
  /** 手指直接按在方塊上，轉得比手指快太多會覺得抓不住，所以比滑鼠慢一點 */
  grip = 1; /** 首頁沒人理的時候刻意只畫三十格，不能算成跟不上 */ doze = false;
  private quality: 'auto' | 'save' | 'max' = 'auto';
  setGlass(a: number) { this.glass = a; this.haze(); this.poke(); }
  setQuality(q: 'auto' | 'save' | 'max') { if (q === this.quality) return; this.quality = q; this.until = this.fails = 0; this.need = 8; this.trial = 0; this.slow = this.good = 0; if (this.W) this.resize(); }
  /** first：剛超過拖曳門檻的那一段，分幾格補上，才不會突然跳一下 */
  drag(dx: number, dy: number, first = false) {
    this.viewT = null; this.autoSpin = 0; this.velX = this.velY = 0;
    if (first && !this.calm) { this.oweX += dx; this.oweY += dy; } else this.shift(dx, dy);
    this.poke();
  }
  private shift(dx: number, dy: number) {
    if (this.isBox) {
      const k = this.sense * this.grip * 2.6 / (this.unit * this.zoom * Math.hypot(...this.dims()) * 0.5);
      this.turn(dx * k, dy * k);
    } else if (this.zoomT > 1.02) {
      const px = this.worldH() / this.H;
      this.panX = this.panTX += dx * px; this.panY = this.panTY -= dy * px; this.clampPan();
    } else {
      this.tiltTX = Math.max(-0.3, Math.min(0.3, this.tiltTX + dx * 0.0018));
      this.tiltTY = Math.max(-0.3, Math.min(0.3, this.tiltTY + dy * 0.0018));
    }
  }
  release(vx: number, vy: number) {
    this.tiltTX = this.tiltTY = 0;
    if (!this.glide) { this.velX = this.velY = 0; this.poke(); return; }
    if (this.isBox) {
      const k = this.sense * this.grip * 2.6 / (this.unit * this.zoom * Math.hypot(...this.dims()) * 0.5), c = (v: number) => Math.max(-14, Math.min(14, v * k));
      this.velX = c(vx); this.velY = c(vy);
      // 會甩過頭就煞得早一點，剛好滑到底，不會撞牆急停
      const room = Math.max(0.001, MAXP - Math.sign(this.velY) * this.pitch); this.dampY = this.calm ? GLIDE : Math.max(GLIDE, Math.abs(this.velY) / room);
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
    if (this.isBox) { const v = this.viewT ?? this.view; this.viewT = { yaw: v.yaw + x * Math.PI / 8, pitch: Math.max(-MAXP, Math.min(MAXP, v.pitch + y * 0.3)), soft: true }; this.velX = this.velY = 0; }
    else if (this.zoomT > 1.02) this.drag(-x * 60, -y * 60);
    this.poke();
  }
  /** snap：手指捏合要即時跟手；滾輪一格一格來，交給每格的緩動 */
  pinch(f: number, cx: number, cy: number, snap = true) {
    const old = this.zoomT;
    this.zoomT = Math.max(0.75, Math.min(this.maxZoom(), this.zoomT * f));
    if (!this.isBox) {
      const px = this.worldH() / this.H, k = this.zoomT / old;
      const x = (cx - this.W / 2) * px - this.baseX(), y = (this.H / 2 - cy) * px - this.baseY();
      this.panTX = x - (x - this.panTX) * k; this.panTY = y - (y - this.panTY) * k;
      this.clampPan(); if (snap) { this.panX = this.panTX; this.panY = this.panTY; }
    }
    if (snap) this.zoom = this.zoomT;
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
  /** 還在快速轉動：放手後的滑行，或按了提示、回正自己轉過去。這時點下去會打到剛好轉過來的那支 */
  get spinning() { const v = this.viewT; return Math.hypot(this.velX, this.velY) > 1.5 || (!!v && !this.tween && (v.soft && !this.calm ? Math.hypot(this.turnX, this.turnY) : 6 * Math.hypot(v.yaw - this.yaw, v.pitch - this.pitch)) > 0.6); }
  /** strict：只認直接點在箭身上的 */
  pick(x: number, y: number, strict = false): number {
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
      if (!hit) return strict ? -1 : this.nearest(x, y);
    }
    const tol = strict ? 0.3 : Math.max(0.6, Math.min(1.25, 26 / this.cellPx));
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
    return best >= 0 || strict ? best : this.nearest(x, y);
  }
  /** 手指偏一點點，點到走不了的箭：螢幕上差不到 3 px 就有一支走得了的，當成是要點那支。斜著的面上，手指偏 7 px 就是一整格 */
  forgive(x: number, y: number, i: number, ok: (i: number) => boolean): number {
    if (!this.isBox) return i; const own = this.near2(x, y, k => k === i, 40).d, o = this.near2(x, y, ok, 26); return o.i >= 0 && o.d <= own + 3 ? o.i : i;
  }
  /** 手指落在方塊外或稜線另一側：改用螢幕上的距離，26 px 內最近的那支 */
  private nearest(x: number, y: number): number { return this.isBox ? this.near2(x, y, () => true, 26).i : -1; }
  private near2(x: number, y: number, ok: (i: number) => boolean, far: number): { i: number; d: number } {
    const fr: Frame = { p: [0, 0, 0], t: [0, 0, 0], n: [0, 0, 0] }, v = new Vector3(), n = new Vector3(), eye = this.cam.position; let best = -1, bd = far;
    this.items.forEach((it, i) => {
      if (!onBoard(it) || this.covered(i) || !ok(i)) return;
      for (let s = -0.1; s <= it.track.body + TIP; s += 0.12) {
        it.track.at(s, fr); v.set(...fr.p).applyMatrix4(this.spin.matrixWorld);
        if (n.set(...fr.n).transformDirection(this.spin.matrixWorld).dot(v.clone().sub(eye).normalize()) > -0.12) continue; // 背對鏡頭
        v.project(this.cam); const q = Math.hypot((v.x + 1) / 2 * this.W - x, (1 - v.y) / 2 * this.H - y); if (q < bd) { bd = q; best = i; }
      }
    });
    return { i: best, d: bd };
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
    if (this.folds.length || this.bends.size) {
      // 沒有別的箭要從這裡翻過去、轉過去了，路標就收掉
      const at = this.tiles!.geometry.getAttribute('aOut') as BufferAttribute, ids = this.tiles!.geometry.getAttribute('aId');
      this.folds.forEach((f, k) => f.users.forEach((u, side) => { if (u.delete(i) && !u.size) for (let v = 0; v < ids.count; v++) if (ids.getX(v) === k) at.setComponent(v, side, t0 + 0.25); }));
      this.bends.forEach((u, c) => { if (u.delete(i) && !u.size) for (let v = 0; v < ids.count; v++) if (ids.getX(v) === BEND - c) at.setXY(v, t0 + 0.25, t0 + 0.25); }); at.needsUpdate = true;
    }
    if (this.hint === i) this.hint = -1;
    this.setHold(null); this.poke();
  }
  private liftoff(i: number) {
    this.items[i].mode = 'fly'; this.items[i].kicked = false; this.heat++;
    if (!this.calm && this.level?.topo.lay) this.hitV = Math.max(this.hitV, 0.16);
  }
  /** 後座力：箭往後縮完、彈出去的那一刻，方塊往反方向一頓；箭越長越重，連發時收斂 */
  private recoil(i: number) {
    if (this.calm) return;
    const w = Math.max(0.85, Math.min(1.35, Math.sqrt(this.items[i].track.body / 4))) / (1 + 0.4 * this.heat ** 2);
    this.offV.addScaledVector(this.exitDir(i), -this.fit * 7.8 * w); this.punchV -= 2.3 * w;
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
      const a = (k / 7 - 0.5) * 2.6 + (Math.random() - 0.5) * 0.25, sp = 9 + Math.random() * 5;
      this.bits.add({ p: p.clone(), v: side.clone().multiplyScalar(Math.sin(a) * sp).addScaledVector(t, -Math.cos(a) * sp * 0.7).addScaledVector(up, 1 + Math.random() * 1.5), c, max: 0.34 + Math.random() * 0.1, size: 0.075, long: 3.8, a: 1, drag: 9 });
    }
    // 整顆沿撞擊方向被頂開；正對鏡頭撞就左右震
    t.applyQuaternion(this.spin.quaternion); this.offV.addScaledVector(t, this.fit * 6); this.stopT = 0.07; this.quake = Math.max(this.quake, 0.5);
    this.quakeDir.set(t.x, t.y, 0); if (this.quakeDir.length() < 0.05) this.quakeDir.set(1, 0, 0); this.quakeDir.normalize();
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
    this.spanT = this.gem?.awake ? 3 : this.sizes[l < 0 ? this.sizes.length - 1 : l] ?? 1;
    if (l > 0) this.spanT += 0.6;
  }
  /** Boss 戰：這一面的外殼由中央往外一格格揭開，邊框亮一下 */
  private shatter(n: number) {
    if (this.broken.has(n)) return;
    const l = (n / 6) | 0, t = this.level!.topo, nr = DIRS[n % 6], col = this.mats[l].uniforms.uCol.value as Color, hot = this.bMat.uniforms.uHot.value as Color;
    this.vanish(n); this.aim(); this.poke(1.6);
    if (this.calm) return;
    const c = col.clone().lerp(hot, 0.025);
    t.nor.forEach((f, k) => { if (f === n % 6 && t.lay![k] === l) this.panels!.add(t.pos[k], nr, c); });
    this.edge = 0.8; this.slam(0.085, 0.85, 0.34, 3.4);
    this.offV.addScaledVector(new Vector3(...nr).applyQuaternion(this.spin.quaternion), -this.fit * 4.2);
  }
  /** 最後一層又少了幾支：裂痕加到 k（0..1） */
  crackShell(k: number) { this.crackT = k; this.poke(1); }
  /** 核心在畫面上的中心與半徑 */
  coreSpot() { const o = this.worldToScreen([0, 0, 0]); return { x: o.x, y: o.y, r: 1.25 * this.fit * this.H / this.worldH() * this.zoom }; }
  /** Boss 快出手了：先縮緊蓄力 */
  brace(on: boolean) { const k = on && !this.calm ? 1 : 0; if (k !== this.braceT) { this.braceT = k; this.poke(); } }
  /** Boss 反擊：整顆往前一頂 */
  lash() { this.poke(1); if (this.calm) return; this.halo(5.5, this.theme.bad); this.slam(0.07, 0, 0.8, 16); }
  /** 重擊：定格 stop 秒、閃白 hit、震動、往鏡頭一頂 */
  private slam(stop: number, hit: number, quake: number, punch: number) { this.stopT = stop; this.hitV = Math.max(this.hitV, hit); this.quakeDir.set(1, 0, 0); this.quake = Math.max(this.quake, quake); this.punchV += punch; }
  /** 反擊成功：Boss 整顆被打得一縮，盪開一圈光 */
  counter() { this.poke(1.2); if (this.calm) return; this.halo(this.spanT * 1.2); this.edge = 0.85; this.slam(0.11, 1, 0.4, -5); }
  /** 只震動 */
  quakeBy(w: number) { if (this.calm) return; this.quakeDir.set(1, 0, 0); this.quake = Math.max(this.quake, w); this.stopT = Math.max(this.stopT, 0.05 + w * 0.05); this.poke(1); }
  /** 改路：整顆喀地一扭 */
  counterless() { this.poke(1); if (this.calm) return; this.halo(this.spanT * 1.1); this.edge = 0.8; this.slam(0.06, 0.4, 0.25, 2.6); }
  /** Boss 張開護盾 */
  guard(on: boolean) { this.guardT = on ? 1 : 0; this.poke(1); if (on && !this.calm) this.punchV += 1.8; }
  /** 殼全破了，核心現身 */
  wakeCore() {
    const l = this.sizes.length - 1; for (let f = 0; f < 6; f++) this.shatter(l * 6 + f);
    this.gem!.wake(); this.spanT = 3; this.poke(2); if (this.calm) return; this.slam(0.09, 1, 0.4, -4);
    this.halo(3); this.punchV += 2;
  }
  /** 極限 Boss 復活：心跳一下，核心就長大一截 */
  gatherCore(k: number) { this.gem!.gather(k); this.poke(2); if (!this.calm) this.halo(1.5 + 2 * k); }
  /** 新的殼從核心往外撐開，不要一格就整顆冒出來 */
  burstShell() { if (this.calm) return; this.swell = 0.3; this.swellV = 0; this.poke(1.5); }
  /** 正對鏡頭盪開一圈細細的光 */
  private halo(R: number, col = this.theme.accent) { const v = new Vector3(0, 0, 1).applyQuaternion(this.spin.quaternion.clone().invert()); this.rings.add([0, 0, 0], [v.x, v.y, v.z], new Color(col), R, 0.035); }
  /** 點到核心了嗎；範圍放寬，手指好點 */
  hitCore(x: number, y: number) {
    if (!this.gem?.awake || !this.gem.group.visible) return false;
    const o = this.worldToScreen([0, 0, 0]), r = Math.max(44, 1.7 * this.fit * this.H / this.worldH() * this.zoom);
    return Math.hypot(x - o.x, y - o.y) < r;
  }
  /** 第 n 下：裂開一點；last 時整顆散開 */
  crackCore(n: number, last: boolean) {
    this.gem!.crack(n); if (last) this.gem!.blow(); this.poke(1.5);
    if (this.calm) return;
    this.halo(last ? 5.5 : 1.8 + n * 0.5); if (last) this.slowT = SLOW;
    this.slam(last ? 0.2 : 0.1, 0, last ? 0.6 : 0.36, last ? 6 : -4.5); if (!last) this.velX += 1.2;
  }
  /** 連擊：邊框隨連擊數一路變亮，每放一支再閃一下；sec 秒沒接上就暗掉；up 為剛升級，盪開一圈細光 */
  combo(glow: number, sec: number, up: boolean) {
    this.edgeT = 0.75 * glow; this.edgeHold = sec; if (glow && !this.calm) this.edge = Math.max(this.edge, this.edgeT + 0.12); this.poke(); // 倒數在 springs() 裡走，時間到會自己醒來淡出
    if (!up || this.calm) return;
    this.halo(this.isBox ? this.spanT * 1.15 : Math.max(...this.dims()) * 0.62); this.punchV += 0.9;
  }
  wiggle(i: number) { this.items[i].shake = 1; this.poke(0.8); }
  setHint(i: number) { this.hint = i; this.poke(); }
  private selFold(k: number) { return k < 0 ? -9 : k; }
  /** 連動的兩支一起亮；空的就是沒有 */
  private pair: number[] = [];
  private bends = new Map<number, Set<number>>();
  setPair(ids: number[]) { if (ids.join() === this.pair.join()) return; for (const i of [...this.pair, ...ids]) if (this.items[i]) this.items[i].dirty = true; this.pair = ids; this.poke(0.3); }
  /** bad：自己的路是通的，但另一支走不了，整條路線畫成紅的、那一支也亮紅 */
  get held() { return this.hold; }
  setHold(h: { i: number; blocked: number; k?: number; bad?: number } | null) {
    if (this.hold && this.hold.i !== h?.i) this.items[this.hold.i].dirty = true;
    this.hold = h ? { ...h, t: this.clock } : null;
    if (this.tiles) (this.tiles.material as ShaderMaterial).uniforms.uSel.value = this.selFold(h ? this.folds.findIndex(f => f.users.some(u => u.has(h.i))) : -1);
    this.guide.count = 0; this.guide.visible = false; this.poke();
  }
  /** 整顆清空：六面依序掃光，五色光點向外散成一圈，方塊緩緩轉半圈 */
  celebrate() {
    if (this.level?.topo.lay) return; // Boss 由核心散開收尾
    for (let n = 0; n < 6; n++) { this.sweep[n] = -0.09 * n - 0.001; this.openT[n] = 1; }
    if (this.tiles) { const at = this.tiles.geometry.getAttribute('aOut') as BufferAttribute, now = this.clock + 0.1; for (let v = 0; v < at.count; v++) at.setXY(v, Math.min(at.getX(v), now), Math.min(at.getY(v), now)); at.needsUpdate = true; } // 彎道的磚不留在清空的方塊上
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
  /** 正在自己轉到另一面 */
  get turning() { return !!this.viewT; }
  /** 這一格（轉完之後）會不會在正面 */
  facing(cell: number): boolean {
    if (!this.isBox) return true;
    const v = this.viewT ?? this.view, q = new Quaternion().setFromAxisAngle(X, v.pitch).multiply(new Quaternion().setFromAxisAngle(Y, v.yaw));
    return new Vector3(...DIRS[this.level!.topo.nor[cell]]).applyQuaternion(q).z > 0.25;
  }
  /** 把某支箭的箭頭轉到／移到畫面中央；給了格子就改看那一格 */
  focus(i: number, at?: number) {
    const t = this.level!.topo, a = this.level!.arrows[i], c = at ?? a.cells[a.cells.length - 1];
    if (this.isBox) {
      const n = new Vector3(...DIRS[t.nor[c]]).applyQuaternion(this.rot);
      if (n.z > 0.62) { this.fitIn(c, this.view); return; }
      const l = DIRS[t.nor[c]];
      if (l[1]) this.viewT = { yaw: this.yaw, pitch: l[1] * 1.0, soft: true };
      else { const a = -Math.atan2(l[0], l[2]), p = this.near(a + 0.35), q = this.near(a - 0.35); this.viewT = { yaw: Math.abs(p - this.yaw) < Math.abs(q - this.yaw) ? p : q, pitch: 0.42, soft: true }; }
      this.fitIn(c, this.viewT!); if (at !== undefined && this.calm) { this.yaw = this.viewT!.yaw; this.pitch = this.viewT!.pitch; this.orient(); this.viewT = null; } // 減少動態：直接換到那一面
      this.velX = this.velY = 0;
    } else if (this.zoomT > 1.02) {
      const f = this.fit * this.zoomT;
      this.panTX = -t.pos[c][0] * f; this.panTY = -t.pos[c][1] * f; this.clampPan();
    }
    this.poke(1);
  }
  /** 放大時，轉過去之後那一格還在畫面外，就縮回原來的大小 */
  private fitIn(c: number, v: { yaw: number; pitch: number }) {
    if (this.zoomT <= 1.02) return; const p = new Vector3(...this.level!.topo.pos[c]).applyQuaternion(new Quaternion().setFromAxisAngle(X, v.pitch).multiply(new Quaternion().setFromAxisAngle(Y, v.yaw))), k = this.fit * this.zoomT * this.H / this.worldH();
    if (Math.abs(p.x) * k > this.W / 2 - 20 || Math.abs(p.y) * k > (this.H - this.insT.top - this.insT.bottom) / 2 + 10) this.zoomT = 1;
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
    const f = this.fit * this.zoom * this.swell * (1 + this.lift);
    this.root.position.set(this.panX + this.baseX(), this.panY + this.baseY(), 0).add(this.off);
    if (this.quake > 0) this.root.position.addScaledVector(this.quakeDir, Math.sin(this.quakeT * 95) * this.quake * this.fit * 0.16);
    this.root.scale.setScalar(f * (1 + this.punch * 0.05 - this.braceV * 0.05) * (1 + 0.85 * this.cine));
    if (this.isBox) this.spin.quaternion.copy(this.rot);
    else this.spin.rotation.set(this.tiltY, this.tiltX, 0);
    this.root.updateMatrixWorld(true);
  }

  private fr: Frame = { p: [0, 0, 0], t: [0, 0, 0], n: [0, 0, 0] };
  /** 有實際畫出一幀才回傳 true；靜止時不耗電 */
  frame(dt: number): boolean {
    if (!this.level || !this.theme || this.cold) return false;
    const wall = dt; dt = Math.min(dt, 0.05);
    // 定格：重擊的瞬間方塊與箭停一下，火花、光環與被撞的箭照走（fdt），停住時才有東西可看
    const stop = this.stopT > 0, raw = dt; this.quakeT += dt;
    if (stop) { this.stopT -= dt; dt *= 0.04; }
    else if (this.slowT > 0) {
      // 核心爆開後放慢，再平滑回到正常速度；中途離開這一局就算了
      this.slowT = this.gem?.bursting ? this.slowT - Math.min(wall, 0.25) : 0;
      dt *= 0.28 + 0.72 * (1 - Math.max(0, this.slowT) / SLOW) ** 2;
    }
    const fdt = stop ? raw : dt, real = raw ? Math.min(wall, 0.25) * dt / raw : 0;
    this.clock += dt; this.wake -= dt;

    let busy = false;
    // 視角緩動
    const ease = 1 - Math.exp(-dt * 11);
    const lerp = (a: number, b: number) => (Math.abs(b - a) < 1e-4 ? b : a + (b - a) * ease);
    if (this.zoom !== this.zoomT || this.panX !== this.panTX || this.panY !== this.panTY) { this.zoom = lerp(this.zoom, this.zoomT); this.panX = lerp(this.panX, this.panTX); this.panY = lerp(this.panY, this.panTY); busy = true; }
    if (this.tiltX !== this.tiltTX || this.tiltY !== this.tiltTY) { this.tiltX = lerp(this.tiltX, this.tiltTX); this.tiltY = lerp(this.tiltY, this.tiltTY); busy = true; }
    if (this.tween && this.tween.to !== this.viewT) { this.tween = null; this.lift = 0; }
    if (this.tween) {
      // 歸位：快起慢停；翻面：從靜止起步，載入那一下的卡頓才不會看到跳格
      this.oweX = this.oweY = this.turnX = this.turnY = 0; const w = this.tween, u = Math.min(1, (w.t += w.still ? wall : dt) / w.sec), e = 1 - (1 - u) ** 3 * (w.still ? 1 : 1 + 3 * u);
      this.yaw = w.yaw + (w.to.yaw - w.yaw) * e; this.pitch = w.pitch + (w.to.pitch - w.pitch) * e; this.lift = w.lift * 4 * u * (1 - u); this.orient(); busy = true;
      if (u >= 1) { this.tween = this.viewT = null; if (w.lift) this.land(); }
    } else if (this.viewT) {
      const v = this.viewT; this.oweX = this.oweY = 0;
      if (v.soft && !this.calm) {
        // 臨界阻尼：從零起步、不過頭
        const w = 11, k = Math.exp(-w * dt), a = this.yaw - v.yaw, b = this.pitch - v.pitch, p = (this.turnX + w * a) * dt, q = (this.turnY + w * b) * dt;
        this.yaw = v.yaw + (a + p) * k; this.pitch = v.pitch + (b + q) * k; this.turnX = (this.turnX - w * p) * k; this.turnY = (this.turnY - w * q) * k;
      } else { const e = 1 - Math.exp(-dt * 6); this.yaw += (v.yaw - this.yaw) * e; this.pitch += (v.pitch - this.pitch) * e; }
      if (Math.abs(v.yaw - this.yaw) + Math.abs(v.pitch - this.pitch) < 0.002) { this.yaw = v.yaw; this.pitch = v.pitch; this.viewT = null; }
      this.orient(); busy = true;
    } else this.turnX = this.turnY = 0;
    if (this.oweX || this.oweY) {
      const e = Math.abs(this.oweX) + Math.abs(this.oweY) < 0.05 ? 1 : 1 - Math.exp(-dt * 24), x = this.oweX * e, y = this.oweY * e;
      this.oweX -= x; this.oweY -= y; this.shift(x, y); busy = true;
    }
    busy = this.springs(dt) || busy; if (this.cut || this.cine) busy = this.film(real) || busy;
    if (Math.abs(this.velX) + Math.abs(this.velY) > 0.02) { const k = Math.exp(-dt * this.dampY); this.turn(this.velX * dt, this.velY * (1 - k) / this.dampY); this.velX *= Math.exp(-dt * GLIDE); this.velY *= k; busy = true; }
    if (this.autoSpin && this.isBox && !this.viewT) { this.spinV += (this.autoSpin - this.spinV) * (1 - Math.exp(-dt * 3)); this.turn(this.spinV * dt, 0); busy = true; } else this.spinV = 0;
    if (this.fade) { this.fade.t += dt; this.dye(); busy = true; }
    let shrink = 1;
    if (this.outT >= 0) { this.outT += wall; const u = Math.min(1, this.outT / this.outSec); shrink = (1 - u) ** 1.5; this.pop = shrink; busy = true; }
    else if (this.pop < 1) { this.pop = Math.min(1, this.pop + dt * 3 * this.pace); busy = true; }
    this.dMat.uniforms.uPop.value = this.pop; if (this.tiles) (this.tiles.material as ShaderMaterial).uniforms.uPop.value = this.pop;

    // 箭
    this.trails.n = 0; this.arrows.begin();
    const view = Q.copy(this.spin.quaternion).invert(), eye = new Vector3(0, 0, 1).applyQuaternion(view);
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (it.mode === 'gone') { if (it.dirty) { this.arrows.hide(i); it.dirty = false; busy = true; } continue; }
      let shift = 0, scale = 1, side = 0;
      const beat = this.calm ? 0.5 : 0.5 + 0.5 * Math.sin(this.clock * 5);
      const target = this.hold?.i === i ? 0.75 : this.hold?.blocked === i || this.hold?.bad === i ? -0.75 : this.hint === i ? 0.3 + 0.6 * beat : this.picking && !it.dim ? 0.12 + 0.35 * beat : this.pair.includes(i) ? 0.55 : 0;
      if (it.glow !== target) { it.glow += (target - it.glow) * Math.min(1, dt * 20); if (Math.abs(it.glow - target) < 0.01) it.glow = target; it.dirty = true; }
      if (this.hold?.i === i || this.hint === i || (this.picking && !it.dim)) busy = true;
      if (it.flash > 0) { it.flash = Math.max(0, it.flash - dt * 3.2); it.dirty = true; }
      if (it.jolt > 0) { it.jolt = Math.max(0, it.jolt - fdt / T_BLOCK); it.dirty = true; }
      if (!it.locked && it.lock > 0) { it.lock = this.calm ? 0 : Math.max(0, it.lock - dt / T_LOCK); it.dirty = true; }
      if (it.shake > 0) { it.shake = Math.max(0, it.shake - dt * 2.6); side = Math.sin(it.shake * 26) * 0.09 * it.shake; it.dirty = true; }
      if (it.mode === 'intro') {
        // 還沒輪到的只在一開始縮起來一次，不必每幀重算
        if (it.t === 0 || it.t + dt > it.delay) it.dirty = true;
        it.t += dt;
        const u = Math.min(1, Math.max(0, (it.t - it.delay) * this.pace / 0.42)), e = 1 - (1 - u) ** 3;
        scale = Math.max(0.001, e * (1 + 0.18 * Math.sin(u * Math.PI)));
        if (u >= 1) it.mode = 'rest';
      } else if (it.mode === 'back') {
        busy = true; it.t += dt; if (it.t < it.delay) continue; // 還沒輪到的在畫面外
        const u = Math.min(1, (it.t - it.delay) / T_BACK); it.dirty = true;
        shift = it.from! * (1 - u) ** 3 - (u > 0.8 ? PULL * Math.sin((u - 0.8) * 5 * Math.PI) : 0);
        if (u >= 1) { it.mode = 'rest'; shift = 0; for (const c of this.level.arrows[i].cells) this.show.setX(this.dotOf.get(c)!, 1e9); this.show.needsUpdate = true; }
      } else if (it.mode === 'wait') {
        busy = true; it.t += dt;
        if (it.t >= it.delay) { it.t -= it.delay; if (it.back) it.mode = 'flip'; else this.liftoff(i); }
      } else if (it.mode === 'flip') {
        it.t += dt; it.dirty = true;
        const u = Math.min(1, it.t / T_FLIP);
        if (u >= 0.5 && it.back) { it.track = new Track(this.level!.topo, [...this.level!.arrows[i].cells].reverse(), it.back.dir, it.back.ray); this.arrows.lay(i, it.track); it.back = undefined; it.turned = true; }
        const v = Math.abs(u * 2 - 1); it.head = Math.max(0.001, u < 0.5 ? v * v : v * (1 + 0.5 * (1 - v)));
        if (u >= 1) { it.head = 1; it.t = 0; this.liftoff(i); }
      }
      if (it.mode === 'fly') {
        it.t += dt; it.dirty = true;
        if (!it.kicked && it.t >= T_PULL) { it.kicked = true; this.recoil(i); }
        shift = travel(it.t);
        if (!it.exited && it.track.body + shift > it.track.exit) { it.exited = true; it.track.at(it.track.exit, this.fr); const p: V3 = [...this.fr.p]; this.puff(p, [...this.fr.t], this.arrowColor(i)); this.ev.onExit(i, p, this.heat); }
        if (shift > it.track.exit + 19) { it.mode = 'gone'; continue; }
        if (!this.calm) {
          const k = Math.min(1, (it.streak - 1) / 6), dim = 1 / (1 + this.heat * 0.12), c = this.airy(it.color, 0.22 + 0.2 * k);
          this.trails.add(it, c, this.skin.w * (1.05 + 0.35 * k), this.skin.h * 0.5, 0.17 + 0.08 * k, (0.7 + 0.2 * k) * dim, eye, this.fr);
        }
      } else if (it.mode === 'bump') {
        it.t += dt; it.dirty = true;
        const tin = when(it.hitAt);
        if (it.t < tin) {
          shift = travel(it.t);
          if (!this.calm && it.t > T_PULL) this.trails.add(it, this.airy(it.color, 0.22), this.skin.w * 1.05, this.skin.h * 0.5, 0.17, 0.55, eye, this.fr);
        } else {
          // 退回剛碰到的那一刻，箭尖貼著對方才定格
          if (!it.hitDone) { it.hitDone = true; it.t = tin; this.impact(i); this.ev.onHit(i, it.by); }
          // 彈回原位，帶一點過衝
          const u = Math.min(1, (it.t - tin) / (0.3 + it.hitAt * 0.03));
          shift = it.hitAt * (1 - u) ** 2 * Math.cos(u * 4.2);
          if (u >= 1) { it.mode = 'rest'; shift = 0; }
        }
      }
      if (this.outT >= 0 && it.mode !== 'fly') { scale = Math.max(0.001, scale * shrink); it.dirty = true; }
      const g = it.jolt > 0 ? -Math.min(1, it.jolt * 2.2) : it.flash > Math.abs(it.glow) ? it.flash : it.glow;
      if (it.dirty) { this.arrows.pose(i, it, g, scale * (1 + Math.max(0, it.glow) * 0.1), shift, side, it.push, 0.15 * it.jolt ** 2 * Math.sin((1 - it.jolt) * 19)); it.dirty = false; busy = true; }
    }
    this.trails.end();

    if (this.hold && this.clock - this.hold.t > 0.07) { this.drawGuide(); busy = true; }
    const hurry = this.outT >= 0 ? 5 : 1; // 換關時碎片與光圈快點散掉，不會被硬切
    if (this.bits.busy) { this.bits.step(fdt * hurry); busy = true; }
    if (this.rings.busy) { this.rings.step(fdt * hurry); busy = true; }
    if (this.gem?.busy) { this.gem.step(dt, this.calm, real); busy = true; }
    if (this.panels?.busy) { this.panels.step(dt); busy = true; }
    if (this.orbs?.busy) { this.orbs.step(dt); busy = true; }

    if (!busy && this.wake <= 0) { this.slow = Math.max(0, this.slow - wall); return false; }
    if (this.recap) { this.recap = false; this.applySize(); }
    this.adapt(wall); // 要在畫之前：改尺寸會清空畫布，畫完才改那一格就是空的
    this.dMat.uniforms.uTime.value = this.clock; if (this.tiles) (this.tiles.material as ShaderMaterial).uniforms.uTime.value = this.clock;
    this.sync(); this.arrows.flush();
    this.renderer.render(this.scene, this.cam);
    return true;
  }

  /** Boss 落定：一沉、一震，盪開一圈細光 */
  private land() { this.punchV = -3.2; this.quake = Math.max(this.quake, 0.3); this.halo(this.spanT * 1.15); this.onLand(); }
  /** 臨界阻尼：靜止起步、約 0.4 秒到位、不過頭 */
  private damp(x: number, v: number, to: number, dt: number, w = 14): [number, number] { const y = x - to, k = Math.exp(-w * dt), q = (v + w * y) * dt; return [to + (y + q) * k, (v - w * q) * k]; }

  /** 後座力、縮放彈跳、震動、核心光、面光的衰減；全部靜止時回傳 false */
  private springs(dt: number): boolean {
    const st = 260, dp = 20;
    this.offV.addScaledVector(this.off, -st * dt).multiplyScalar(Math.exp(-dp * dt)); this.off.addScaledVector(this.offV, dt);
    this.punchV = (this.punchV - this.punch * 200 * dt) * Math.exp(-13 * dt); this.punch += this.punchV * dt * 4;
    if (this.braceV !== this.braceT) { this.braceV += (this.braceT - this.braceV) * (1 - Math.exp(-dt * (this.braceT ? 30 : 26))); if (Math.abs(this.braceT - this.braceV) < 0.004) this.braceV = this.braceT; }
    this.quake = Math.max(0, this.quake - dt * 3.2); this.heat *= Math.exp(-dt * 2.5);
    let on = this.quake > 0 || this.braceV !== this.braceT, slid = false;
    for (const k of SIDES) if (this.insets[k] !== this.insT[k]) { [this.insets[k], this.insV[k]] = this.damp(this.insets[k], this.insV[k], this.insT[k], dt, this.insW); if (Math.abs(this.insets[k] - this.insT[k]) < 0.25 && Math.abs(this.insV[k]) < 8) { this.insets[k] = this.insT[k]; this.insV[k] = 0; } slid = true; }
    if (slid) { this.refit(); on = true; }
    if (this.swell !== 1) { [this.swell, this.swellV] = this.damp(this.swell, this.swellV, 1, dt); if (Math.abs(this.swell - 1) < 0.001 && Math.abs(this.swellV) < 0.02) { this.swell = 1; this.swellV = 0; } on = true; }
    if (this.off.length() + this.offV.length() * 0.02 > this.fit * 0.003) on = true; else { this.off.set(0, 0, 0); this.offV.set(0, 0, 0); }
    if (Math.abs(this.punch) + Math.abs(this.punchV) * 0.05 > 0.004) on = true; else this.punch = this.punchV = 0;
    if (Math.abs(this.coreT - this.coreLv) > 0.003) { this.coreLv += (this.coreT - this.coreLv) * Math.min(1, dt * 5); on = true; }
    if (this.calm && this.span !== this.spanT) { this.span = this.spanT; this.refit(); on = true; } // 減少動態：直接到位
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
      if (this.sweep[k]) { this.sweep[k] += dt * (this.outT >= 0 ? 6 : 1) * (this.sweep[k] < 0 ? 0.6 : 1.35); if (this.sweep[k] >= 1) this.sweep[k] = 0; sw[i] = Math.max(0, this.sweep[k]); on = true; }
      if (op[i] !== this.openT[k]) { op[i] += Math.sign(this.openT[k] - op[i]) * Math.min(Math.abs(this.openT[k] - op[i]), dt * 1.4); on = true; }
    }
    (this.core.material as ShaderMaterial).uniforms.uA.value = (this.theme.dark ? 0.3 : 0.2) * this.coreLv; this.core.visible = this.isBox && this.coreLv > 0.003; // 透明度 0 就別畫，它是面積最大的一層
    return on;
  }

  private settle = 0; private until = 0; private good = 0; private need = 8; /** 連續幾次降了也沒變快；剛升上來，還不知道撐不撐得住 */ private fails = 0; private rose = false;
  /** 這台機器適合第幾段、升上去之前要順多久：由外面記著，下次開直接從這裡開始，不必每次都從最重的試起 */
  tier = 0; keep = (_tier: number, _need: number) => {};
  remember(tier: number, need: number) { this.tier = Math.min(2, Math.max(0, tier | 0)); this.need = Math.min(180, Math.max(8, need || 8)); }
  /** 等換關時再調到第幾段；-1 是沒有要調 */
  private owe = -1; private fresh = false;
  private steps() { const full = this.fullDpr(); return [full, full * 0.84, full * 0.7].map((v, i) => (i && v < 1.1 ? 1 : v)); }
  private size(i: number) { this.owe = -1; this.tier = i; this.dpr = this.steps()[i]; this.slow = this.good = 0; this.applySize(); this.keep(i, this.need); }
  /** 現在的解析度倍率，給 FPS 顯示用 */
  get res() { return Math.min(this.dpr, this.most); }
  /** 底線是 60 fps。slow 累計比 57 fps 多花掉的時間：背景先讓，還不夠才分兩段降到七成；順了 need 秒升一段，撐不住就隔三倍久再試，撐過 20 秒就重新從 8 秒算起。wall 是真實經過的秒數 */
  private adapt(wall: number) {
    // 改畫布大小那一格會頓一下：往上調只在剛換關、畫面本來就在換的時候做
    if (this.fresh) { this.fresh = false; if (this.owe >= 0 && this.quality === 'auto') { if (this.owe) { this.need = Math.min(600, this.need * 3); this.rose = true; } this.size(this.owe); } }
    const now = performance.now(); if (this.doze || this.quality !== 'auto' || wall > 0.25 || ++this.frames < 40 || now < this.settle) return;
    this.dtAvg += (wall - this.dtAvg) * 0.05;
    const step = this.steps(), at = step.findIndex(v => v <= this.dpr + 0.01), set = (i: number) => this.size(i);
    const next = step.findIndex(v => v < this.dpr - 0.01);
    if (this.trial > 0) {
      // 降一段沒變快可能只是還跨不過螢幕更新的門檻，再降一段看看；到底了還是沒用（省電模式、30 Hz），就把畫質還回去；先隔一分鐘再試，還是沒用就隔四分鐘、十六分鐘，免得一直來回跳
      if (--this.trial === 0 && this.dtAvg > this.dtWas * 0.93) { if (next > 0) { this.trial = 90; set(next); } else { this.until = now + 6e4 * 4 ** Math.min(2, this.fails++); this.owe = 0; this.slow = this.good = 0; } }
      return;
    }
    const lost = Math.min(0.05, Math.max(0, wall - 1 / 57)); this.slow = Math.max(0, this.slow + lost - wall * 0.05);
    this.good = lost > 0.004 ? Math.max(0, this.good - wall * 4) : this.good + wall;
    if (at > 0 && this.owe < 0 && this.good > this.need) this.owe = at - 1; else if (this.owe > 0 && this.slow > 0.15) this.owe = -1;
    if (this.rose && this.good > 20) { this.need = 8; this.rose = false; } // 撐得住，代表剛才的慢已經過去，下一段不必久等
    if (at <= 0 && this.good > 60) { this.need = 8; this.fails = 0; }
    if (now < this.until) { this.slow = 0; return; }
    if (this.slow > 0.15 && this.relief()) this.slow = 0;
    // 核心戰在打拍子，真的撐不住才動
    if (this.slow > (this.gem?.awake ? 1.2 : 0.4) && next > 0) { this.dtWas = this.dtAvg; this.trial = 90; this.rose = false; set(next); }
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
    this.guide.count = n; this.guide.visible = n > 0; this.guide.instanceMatrix.needsUpdate = true;
    const u = (this.guide.material as ShaderMaterial).uniforms;
    u.uCol.value.set(h.blocked >= 0 || h.bad !== undefined ? this.theme.bad : this.theme.ink);
  }
}
