import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, InstancedMesh, BufferGeometry, BufferAttribute,
  DynamicDrawUsage, ShaderMaterial, CircleGeometry, Color, Quaternion, Vector3, Vector4, Matrix4, Raycaster, Vector2,
  DoubleSide, InstancedBufferAttribute,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DIRS, type V3 } from '../core/topo.ts';
import type { Level } from '../core/gen.ts';
import type { Theme } from '../themes.ts';
import { Track, EDGE, type Frame } from './track.ts';

const K = 7;            // 每圈截面頂點數
const HEAD = 6;         // 箭頭環數
const BODY_W = 0.145, BODY_H = 0.17;
const TIP = 0.36, HEAD_LEN = 0.5;
const V0 = 11, ACC = 70; // 起飛初速與加速度（格/秒）

type Mode = 'rest' | 'fly' | 'bump' | 'gone' | 'intro';
interface Item {
  track: Track; off: number; rings: number; mode: Mode; t: number; delay: number;
  hitAt: number; hitDone: boolean; exited: boolean;
  color: Color; flash: number; glow: number; failed: boolean; locked: boolean; shake: number; dirty: boolean;
}

const VERT_COMMON = /* glsl */`
uniform vec3 uLight;
`;
const arrowMat = () => new ShaderMaterial({
  uniforms: { uGlow: { value: new Color(1, 1, 1) }, uLight: { value: new Vector3(-0.35, 0.75, 0.95).normalize() } },
  vertexShader: VERT_COMMON + /* glsl */`
    attribute vec4 aColor;
    varying vec3 vC; varying vec3 vN; varying float vG;
    void main(){
      vC = aColor.rgb; vG = aColor.a;
      vN = normalize(normalMatrix * normal);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 uLight; uniform vec3 uGlow; varying vec3 vC; varying vec3 vN; varying float vG;
    void main(){
      vec3 n = normalize(vN);
      float d = dot(n, uLight);
      float shade = 0.80 + 0.24 * smoothstep(-0.5, 0.95, d);
      float spec = pow(max(dot(n, normalize(uLight + vec3(0.,0.,1.))), 0.0), 40.0) * 0.16;
      vec3 c = vC * shade + spec;
      c = mix(c, uGlow, vG * 0.8);
      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }`,
});
const shadowMat = () => new ShaderMaterial({
  uniforms: { uCol: { value: new Color() }, uA: { value: 0.3 } },
  vertexShader: /* glsl */`
    attribute vec3 aUp; attribute float aH;
    void main(){
      // 壓平到表面，再朝光源反方向推一點
      vec3 up = normalize(normalMatrix * aUp);
      vec4 mv = modelViewMatrix * vec4(position - aUp * (aH - 0.012), 1.0);
      vec3 l = vec3(0.35, -0.8, 0.0); l -= up * dot(l, up);
      mv.xyz += l * 0.085 * length(modelViewMatrix[0].xyz);
      gl_Position = aH < -0.5 ? vec4(0.0, 0.0, 9.0, 1.0) : projectionMatrix * mv;
    }`,
  fragmentShader: `uniform vec3 uCol; uniform float uA; void main(){ gl_FragColor = vec4(uCol, uA); 
      #include <colorspace_fragment>
    }`,
  transparent: true, depthWrite: false, side: DoubleSide,
});
// 半透明外殼：箭先畫，外殼再蓋上去，所以背面的箭會隔著一層透出來；
// 外殼同時寫入深度，正面的影子才不會落到背面。
const boxMat = () => new ShaderMaterial({
  transparent: true, depthWrite: true,
  uniforms: { uCol: { value: new Color() }, uLight: { value: new Vector3(-0.45, 0.85, 0.6).normalize() }, uAlpha: { value: 0.85 } },
  vertexShader: `varying vec3 vN; void main(){ vN = normalize(normalMatrix*normal); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
    uniform vec3 uCol; uniform vec3 uLight; uniform float uAlpha; varying vec3 vN;
    void main(){
      float d = dot(normalize(vN), uLight);
      gl_FragColor = vec4(uCol * mix(0.62, 1.1, smoothstep(0.05, 0.95, d)), uAlpha);
      #include <colorspace_fragment>
    }`,
});
const dotMat = () => new ShaderMaterial({
  uniforms: {
    uCol: { value: new Color() }, uHot: { value: new Color() }, uTime: { value: 0 }, uIn: { value: 1 },
    uRip: { value: [new Vector4(0, 0, 0, -9), new Vector4(0, 0, 0, -9), new Vector4(0, 0, 0, -9), new Vector4(0, 0, 0, -9), new Vector4(0, 0, 0, -9)] },
    uAmp: { value: [1, 1, 1, 1, 1] },
  },
  vertexShader: /* glsl */`
    uniform float uTime; uniform vec4 uRip[5]; uniform float uAmp[5]; uniform float uIn; attribute float aShow; varying float vH;
    void main(){
      float b = clamp((uTime - aShow) * 5.0, 0.0, 1.0); float pop = b * (1.0 + 1.6 * sin(b * 3.14159));
      vec3 o = instanceMatrix[3].xyz; float h = 0.0;
      for (int i = 0; i < 5; i++) {
        float t = uTime - uRip[i].w; float d = distance(o, uRip[i].xyz);
        float x = d - t * 11.0;
        h += exp(-x * x * 0.9) * exp(-t * 2.0) * step(0.0, t) * uAmp[i];
      }
      vH = min(h, 1.0);
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position * uIn * pop * (1.0 + vH * 1.9), 1.0);
    }`,
  fragmentShader: `uniform vec3 uCol; uniform vec3 uHot; varying float vH; void main(){ gl_FragColor = vec4(mix(uCol, uHot, vH), 1.0); 
      #include <colorspace_fragment>
    }`,
});

export interface SceneEvents { onExit(i: number, at: V3): void; onHit(i: number, by: number): void; onIdle(): void }

export class Stage {
  readonly renderer: WebGLRenderer;
  private scene = new Scene();
  private cam = new PerspectiveCamera(26, 1, 1, 400);
  private root = new Group();
  private spin = new Group();
  private mesh?: Mesh; private shadow?: Mesh; private box?: Mesh; private dots?: InstancedMesh;
  private aMat = arrowMat(); private sMat = shadowMat(); private bMat = boxMat(); private dMat = dotMat();
  private guide: InstancedMesh; private sparks: InstancedMesh;
  private sparkList: { p: Vector3; v: Vector3; life: number; max: number; size: number; c: Color }[] = [];
  private items: Item[] = [];
  private theme!: Theme;
  private pos!: Float32Array; private nor!: Float32Array; private up!: Float32Array; private hgt!: Float32Array; private col!: Float32Array;
  private ripI = 0;
  level?: Level;
  ev: SceneEvents = { onExit() {}, onHit() {}, onIdle() {} };

  // 視角
  zoom = 1; private zoomT = 1; panX = 0; panY = 0; private panTX = 0; private panTY = 0;
  private rot = new Quaternion(); private rotT: Quaternion | null = null;
  private velX = 0; private velY = 0; private tiltX = 0; private tiltY = 0; private tiltTX = 0; private tiltTY = 0;
  autoSpin = 0;
  private insets = { top: 90, bottom: 110, left: 0, right: 0 };
  private fit = 1; private W = 1; private H = 1; private unit = 1;
  private clock = 0; private wake = 0.5; private dpr = 1; private slow = 0; private frames = 0;
  private hold: { i: number; blocked: number; t: number } | null = null;
  private hint = -1;
  private dotOf = new Map<number, number>(); private show!: InstancedBufferAttribute;
  calm = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0, 0);
    this.cam.position.z = 100;
    this.scene.add(this.root); this.root.add(this.spin);
    const disc = new CircleGeometry(0.105, 14);
    disc.setAttribute('aShow', new InstancedBufferAttribute(new Float32Array(64).fill(-9), 1));
    this.guide = new InstancedMesh(disc, dotMat(), 64);
    this.guide.count = 0; this.guide.frustumCulled = false; this.guide.renderOrder = 5;
    const sm = dotMat(); sm.vertexShader = `varying vec3 vC; void main(){ vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.0); }`;
    sm.fragmentShader = `varying vec3 vC; void main(){ gl_FragColor = vec4(vC,1.0);
      #include <colorspace_fragment>
    }`;
    sm.side = DoubleSide;
    this.sparks = new InstancedMesh(new CircleGeometry(0.13, 10), sm, 260);
    this.sparks.instanceColor = new InstancedBufferAttribute(new Float32Array(260 * 3), 3);
    this.sparks.count = 0; this.sparks.frustumCulled = false;
    this.spin.add(this.guide); this.scene.add(this.sparks);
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
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.applySize();
    this.refit();
  }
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
    else { const d = Math.hypot(s.a, s.b, s.c); w = d * 0.94; h = d * 0.97; }
    this.fit = Math.min((aw * px) / w, (ah * px) / h, 76 * px);
    this.unit = this.fit / px;
    this.poke();
  }

  setTheme(t: Theme) {
    this.theme = t;
    this.bMat.uniforms.uCol.value.set(t.face);
    if (t.dark) this.bMat.uniforms.uCol.value.lerp(new Color(t.dot), 0.3);
    this.aMat.uniforms.uGlow.value.set(t.glow);
    this.dMat.uniforms.uCol.value.set(t.dot); this.dMat.uniforms.uHot.value.set(t.accent);
    const g = this.guide.material as ShaderMaterial;
    g.uniforms.uCol.value.set(t.ink); g.uniforms.uHot.value.set(t.ink);
    this.sMat.uniforms.uCol.value.set(t.dark ? '#000000' : t.ink); this.sMat.uniforms.uA.value = t.dark ? 0.26 : 0.17;
    this.items.forEach((it, i) => { this.paint(it, i); it.dirty = true; });
    this.poke();
  }

  private paint(it: Item, i: number) {
    const t = this.theme, a = this.level!.arrows[i];
    if (it.failed) it.color.set(t.bad);
    else if (it.locked) it.color.set(t.dot).lerp(new Color(t.face), 0.25);
    else it.color.set(t.arrows[a.color]);
  }

  load(level: Level, gone: Set<number>, intro = true) {
    this.level = level;
    for (const m of [this.mesh, this.shadow, this.box, this.dots]) if (m) { this.spin.remove(m); m.geometry.dispose(); if (m instanceof InstancedMesh) m.dispose(); }
    this.box = undefined; this.guide.count = 0; this.hold = null; this.hint = -1; this.sparkList = [];
    const { topo } = level;

    let verts = 0;
    this.items = level.arrows.map((a, i) => {
      const track = new Track(topo, a.cells, a.dir, level.rays[i]);
      const rings = Math.ceil(track.body / 0.075) + 5 + HEAD;
      const it: Item = {
        track, off: verts, rings, mode: gone.has(i) ? 'gone' : 'rest', t: 0, delay: 0, hitAt: 0, hitDone: false, exited: false,
        color: new Color(), flash: 0, glow: 0, failed: false, locked: false, shake: 0, dirty: true,
      };
      verts += rings * K;
      return it;
    });
    this.pos = new Float32Array(verts * 3); this.nor = new Float32Array(verts * 3); this.up = new Float32Array(verts * 3);
    this.hgt = new Float32Array(verts); this.col = new Float32Array(verts * 4);
    const idx = new Uint32Array(this.items.reduce((s, it) => s + (it.rings - 1) * (K - 1) * 6, 0));
    let q = 0;
    for (const it of this.items) for (let r = 0; r < it.rings - 1; r++) for (let k = 0; k < K - 1; k++) {
      const a = it.off + r * K + k, b = a + K;
      idx[q++] = a; idx[q++] = b; idx[q++] = a + 1; idx[q++] = a + 1; idx[q++] = b; idx[q++] = b + 1;
    }
    const g = new BufferGeometry();
    const dyn = (arr: Float32Array, n: number) => { const b = new BufferAttribute(arr, n); b.setUsage(DynamicDrawUsage); return b; };
    g.setAttribute('position', dyn(this.pos, 3)); g.setAttribute('normal', dyn(this.nor, 3)); g.setAttribute('aUp', dyn(this.up, 3));
    g.setAttribute('aH', dyn(this.hgt, 1)); g.setAttribute('aColor', dyn(this.col, 4));
    g.setIndex(new BufferAttribute(idx, 1));
    this.aMat.side = DoubleSide;
    this.mesh = new Mesh(g, this.aMat); this.shadow = new Mesh(g, this.sMat);
    this.mesh.frustumCulled = this.shadow.frustumCulled = false;
    this.shadow.renderOrder = 1; this.mesh.renderOrder = 2;
    this.spin.add(this.shadow, this.mesh);

    const sh = topo.shape;
    if (sh.kind === 'box') {
      this.box = new Mesh(new RoundedBoxGeometry(sh.a, sh.b, sh.c, 6, EDGE), this.bMat);
      this.spin.add(this.box);
    }
    const solid = [...topo.solid.keys()].filter(c => topo.solid[c]);
    this.dots = new InstancedMesh(new CircleGeometry(0.075, 12), this.dMat, solid.length);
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

    this.zoom = this.zoomT = 1; this.panX = this.panY = this.panTX = this.panTY = 0;
    this.tiltX = this.tiltY = this.tiltTX = this.tiltTY = 0; this.velX = this.velY = 0; this.rotT = null;
    this.home(false);
    if (intro && !this.calm) {
      const R = Math.max(...topo.pos.map(p => Math.hypot(...p)));
      this.items.forEach((it, i) => {
        if (it.mode === 'gone') return;
        const p = topo.pos[level.arrows[i].cells[0]];
        it.mode = 'intro'; it.t = 0; it.delay = (Math.hypot(...p) / R) * 0.35 + (i % 5) * 0.02;
      });
      if (this.isBox) { const q = this.rot.clone(); this.turn(-1.9, 0.25); this.rotT = q; }
    }
    this.items.forEach((it, i) => this.paint(it, i));
    this.refit(); this.poke(1.5);
  }

  setLocked(i: number, on: boolean) {
    const it = this.items[i];
    if (it.locked === on) return;
    it.locked = on; this.paint(it, i); it.dirty = true;
    if (!on) it.flash = 1;
    this.poke();
  }

  /** 回到預設視角；立方體為三面可見的等角姿態 */
  home(smooth = true) {
    this.zoomT = 1; this.panTX = this.panTY = 0;
    const q = this.isBox
      ? new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.56).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -0.68))
      : new Quaternion();
    if (smooth) this.rotT = q; else { this.rot.copy(q); this.rotT = null; }
    this.velX = this.velY = 0;
    this.poke();
  }

  // ── 手勢 ──
  drag(dx: number, dy: number) {
    this.rotT = null; this.autoSpin = 0;
    if (this.isBox) {
      const k = 2.6 / (this.unit * this.zoom * Math.hypot(...this.dims()) * 0.5);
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
    if (this.isBox) {
      const k = 2.6 / (this.unit * this.zoom * Math.hypot(...this.dims()) * 0.5), c = (v: number) => Math.max(-14, Math.min(14, v * k));
      this.velX = c(vx); this.velY = c(vy);
    }
    this.poke();
  }
  private dims(): V3 { const s = this.level!.topo.shape; return s.kind === 'box' ? [s.a, s.b, s.c] : [s.w, s.h, 0]; }
  private turn(ax: number, ay: number) {
    this.rot.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), ax)).premultiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), ay)).normalize();
  }
  roll(a: number) { if (this.isBox) { this.rot.premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), a)); this.poke(); } }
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
    let hit: Vector3 | null = null, face = 4;
    if (!this.isBox) hit = o.clone().addScaledVector(d, -o.z / d.z);
    else {
      const s = this.dims(); let tn = -1e9, tf = 1e9;
      for (let a = 0; a < 3; a++) {
        const oa = o.getComponent(a), da = d.getComponent(a) || 1e-9;
        let t1 = (-s[a] / 2 - oa) / da, t2 = (s[a] / 2 - oa) / da, f = a * 2 + 1;
        if (t1 > t2) { [t1, t2] = [t2, t1]; f = a * 2; }
        if (t1 > tn) { tn = t1; face = f; }
        tf = Math.min(tf, t2);
      }
      if (tn > tf) return -1;
      hit = o.clone().addScaledVector(d, tn);
    }
    const tol = Math.max(0.6, Math.min(1.25, 26 / this.cellPx));
    let best = -1, bd = tol;
    const fr: Frame = { p: [0, 0, 0], t: [0, 0, 0], n: [0, 0, 0] };
    const fn = DIRS[face];
    this.items.forEach((it, i) => {
      if (it.mode === 'gone' || it.mode === 'fly') return;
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
  launch(i: number) {
    const it = this.items[i];
    // 尾巴滑過去的那一刻，底下的格點才彈出來
    this.level!.arrows[i].cells.forEach((c, k) => this.show.setX(this.dotOf.get(c)!, this.clock + (Math.sqrt(V0 * V0 + 2 * ACC * (k + 0.4)) - V0) / ACC));
    this.show.needsUpdate = true;
    it.mode = 'fly'; it.t = 0; it.exited = false; it.failed = false; this.paint(it, i); if (this.hint === i) this.hint = -1; this.setHold(null); this.poke(); }
  bump(i: number, k: number, by: number) {
    const it = this.items[i];
    it.mode = 'bump'; it.t = 0; it.hitDone = false; it.hitAt = Math.max(0.12, (it.track.ahead[k] ?? it.track.body + 1) - it.track.body - 0.62);
    (it as Item & { by: number }).by = by;
    this.setHold(null); this.poke(1);
  }
  markFailed(i: number) { const it = this.items[i]; it.failed = true; this.paint(it, i); it.dirty = true; }
  wiggle(i: number) { this.items[i].shake = 1; this.poke(0.8); }
  setHint(i: number) { this.hint = i; this.poke(); }
  setHold(h: { i: number; blocked: number } | null) {
    if (this.hold && this.hold.i !== h?.i) this.items[this.hold.i].dirty = true;
    this.hold = h ? { ...h, t: this.clock } : null;
    this.guide.count = 0; this.poke();
  }
  ripple(p: V3, amp = 1) {
    const u = this.dMat.uniforms;
    u.uRip.value[this.ripI].set(p[0], p[1], p[2], this.clock); u.uAmp.value[this.ripI] = amp;
    this.ripI = (this.ripI + 1) % 5; this.poke(1.6);
  }
  burst(at: V3, color: string, n: number, speed = 7) {
    if (this.calm) return;
    const o = new Vector3(...at).applyMatrix4(this.spin.matrixWorld), f = this.fit * this.zoom;
    for (let i = 0; i < n && this.sparkList.length < 260; i++) {
      const v = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() * 0.6 - 0.1).normalize().multiplyScalar(speed * f * (0.35 + Math.random() * 0.8));
      this.sparkList.push({ p: o.clone(), v, life: 0, max: 0.45 + Math.random() * 0.5, size: f * (0.6 + Math.random() * 0.9), c: new Color(color) });
    }
    this.poke();
  }
  celebrate() {
    this.ripple([0, 0, 0], 1.2);
    for (const c of this.theme.arrows) this.burst([0, 0, 0], c, 26, 15);
    if (this.isBox && !this.calm) this.velX = 9;
  }
  arrowColor(i: number) { return this.theme.arrows[this.level!.arrows[i].color]; }

  /** 正面是否看得到任何還沒離開的箭頭 */
  anyVisible(): boolean {
    if (!this.isBox) return true;
    return this.items.some((it, i) => it.mode !== 'gone' && it.mode !== 'fly' && this.level!.arrows[i].cells.some(c => new Vector3(...DIRS[this.level!.topo.nor[c]]).applyQuaternion(this.rotT ?? this.rot).z > 0.25));
  }
  /** 把某支箭的箭頭轉到／移到畫面中央 */
  focus(i: number) {
    const t = this.level!.topo, a = this.level!.arrows[i], c = a.cells[a.cells.length - 1];
    if (this.isBox) {
      const n = new Vector3(...DIRS[t.nor[c]]).applyQuaternion(this.rot);
      if (n.z > 0.62) return;
      const goal = new Vector3(n.x * 0.3 + 0.28, n.y * 0.3 + 0.3, 1).normalize();
      this.rotT = new Quaternion().setFromUnitVectors(n, goal).multiply(this.rot).normalize();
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
    this.root.position.set(this.panX + this.baseX(), this.panY + this.baseY(), 0);
    this.root.scale.setScalar(f);
    if (this.isBox) this.spin.quaternion.copy(this.rot);
    else this.spin.rotation.set(this.tiltY, this.tiltX, 0);
    this.root.updateMatrixWorld(true);
  }

  private fr: Frame = { p: [0, 0, 0], t: [0, 0, 0], n: [0, 0, 0] };
  private build(it: Item, shift: number, scale: number, side: number) {
    const { track: tk, rings, off } = it, fr = this.fr;
    const L = tk.body, tip = L + TIP, base = tip - HEAD_LEN, tail = -0.17;
    const nBody = rings - HEAD;
    for (let r = 0; r < rings; r++) {
      let s: number, w: number, h: number, back = 0;
      if (r < 4) { const a = (r / 3) * (Math.PI / 2); s = tail + BODY_W * (1 - Math.cos(a)); w = BODY_W * Math.sin(a) + 0.001; h = BODY_H * (0.35 + 0.65 * Math.sin(a)); back = 1 - r / 3; }
      else if (r < nBody) { const s0 = tail + BODY_W; s = s0 + (base - s0) * ((r - 3) / (nBody - 4)); w = BODY_W; h = BODY_H; }
      else {
        const u = [0, 0.035, 0.1, 0.62, 0.93, 1][r - nBody];
        s = base + HEAD_LEN * u;
        w = [0.25, 0.32, 0.335, 0.155, 0.055, 0.002][r - nBody]; h = [0.12, 0.17, 0.19, 0.18, 0.13, 0.05][r - nBody];
        back = [1, 0.5, 0, 0, -0.4, -1][r - nBody];
      }
      const ws = s + shift;
      tk.at(ws, fr);
      const over = Math.max(0, ws - tk.exit), k = scale * Math.max(0, 1 - over / 16);
      const { p, t, n } = fr;
      const bx = t[1] * n[2] - t[2] * n[1], by = t[2] * n[0] - t[0] * n[2], bz = t[0] * n[1] - t[1] * n[0];
      const air = over > 0 && this.isBox; // 離開立方體後底下沒有面，不該有影子
      const lift = 0.012 + over * over * 0.012;
      for (let j = 0; j < K; j++) {
        const a = (j / (K - 1)) * Math.PI, c = Math.cos(a), q = Math.sin(a), hh = Math.pow(q, 0.75) * h * k;
        const x = c * w * k + side, y = hh + lift, v = (off + r * K + j) * 3;
        this.pos[v] = p[0] + bx * x + n[0] * y; this.pos[v + 1] = p[1] + by * x + n[1] * y; this.pos[v + 2] = p[2] + bz * x + n[2] * y;
        const nc = c * 1.05, nq = q + 0.12, bt = -back;
        this.nor[v] = bx * nc + n[0] * nq + t[0] * bt; this.nor[v + 1] = by * nc + n[1] * nq + t[1] * bt; this.nor[v + 2] = bz * nc + n[2] * nq + t[2] * bt;
        this.up[v] = n[0]; this.up[v + 1] = n[1]; this.up[v + 2] = n[2];
        this.hgt[off + r * K + j] = air ? -1 : y;
      }
    }
    const c = it.color, g = Math.min(1, Math.max(it.flash, it.glow));
    for (let v = off * 4, e = v + rings * K * 4; v < e; v += 4) { this.col[v] = c.r; this.col[v + 1] = c.g; this.col[v + 2] = c.b; this.col[v + 3] = g; }
  }
  private hide(it: Item) { this.pos.fill(0, it.off * 3, (it.off + it.rings * K) * 3); }

  /** 有實際畫出一幀才回傳 true；靜止時不耗電 */
  frame(dt: number): boolean {
    if (!this.level || !this.theme) return false;
    dt = Math.min(dt, 0.05);
    this.clock += dt; this.wake -= dt;

    let busy = false, touched = false;
    // 視角緩動
    const ease = 1 - Math.exp(-dt * 11);
    const lerp = (a: number, b: number) => (Math.abs(b - a) < 1e-4 ? b : a + (b - a) * ease);
    if (this.zoom !== this.zoomT || this.panX !== this.panTX || this.panY !== this.panTY) { this.zoom = lerp(this.zoom, this.zoomT); this.panX = lerp(this.panX, this.panTX); this.panY = lerp(this.panY, this.panTY); busy = true; }
    if (this.tiltX !== this.tiltTX || this.tiltY !== this.tiltTY) { this.tiltX = lerp(this.tiltX, this.tiltTX); this.tiltY = lerp(this.tiltY, this.tiltTY); busy = true; }
    if (this.rotT) { this.rot.slerp(this.rotT, 1 - Math.exp(-dt * 6)); if (this.rot.angleTo(this.rotT) < 0.002) { this.rot.copy(this.rotT); this.rotT = null; } busy = true; }
    if (Math.abs(this.velX) + Math.abs(this.velY) > 0.02) { this.turn(this.velX * dt, this.velY * dt); const k = Math.exp(-dt * 3.6); this.velX *= k; this.velY *= k; busy = true; }
    if (this.autoSpin && this.isBox) { this.turn(this.autoSpin * dt, 0); busy = true; }

    // 箭
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (it.mode === 'gone') { if (it.dirty) { this.hide(it); it.dirty = false; touched = true; } continue; }
      let shift = 0, scale = 1, side = 0;
      const held = this.hold?.i === i || this.hint === i;
      const gt = this.hold?.i === i ? 0.7 : this.hint === i ? 0.35 + 0.35 * Math.sin(this.clock * 6) : this.hold?.blocked === i ? 0.45 : 0;
      if (it.glow !== gt) { it.glow += (gt - it.glow) * Math.min(1, dt * 22); if (Math.abs(it.glow - gt) < 0.01) it.glow = gt; it.dirty = true; }
      if (held) busy = true;
      if (it.flash > 0) { it.flash = Math.max(0, it.flash - dt * 3.2); it.dirty = true; }
      if (it.shake > 0) { it.shake = Math.max(0, it.shake - dt * 2.6); side = Math.sin(it.shake * 26) * 0.09 * it.shake; it.dirty = true; }
      if (it.mode === 'intro') {
        it.t += dt; it.dirty = true;
        const u = Math.min(1, Math.max(0, (it.t - it.delay) / 0.42)), e = 1 - (1 - u) ** 3;
        scale = Math.max(0.001, e * (1 + 0.25 * Math.sin(u * Math.PI))); 
        if (u >= 1) it.mode = 'rest';
      } else if (it.mode === 'fly') {
        it.t += dt; it.dirty = true;
        shift = V0 * it.t + (ACC / 2) * it.t * it.t;
        if (!it.exited && it.track.body + shift > it.track.exit) { it.exited = true; this.ev.onExit(i, this.track(i, it.track.exit)); }
        if (shift > it.track.exit + 17) { it.mode = 'gone'; continue; }
      } else if (it.mode === 'bump') {
        it.t += dt; it.dirty = true;
        const tin = (Math.sqrt(V0 * V0 + 2 * ACC * it.hitAt) - V0) / ACC;
        if (it.t < tin) shift = V0 * it.t + (ACC / 2) * it.t * it.t;
        else {
          if (!it.hitDone) { it.hitDone = true; const by = (it as Item & { by: number }).by; it.flash = 1; if (by >= 0) { this.items[by].flash = 0.8; this.items[by].shake = 0.7; } this.ev.onHit(i, by); }
          const u = Math.min(1, (it.t - tin) / (0.22 + it.hitAt * 0.03));
          shift = it.hitAt * (1 - u) ** 2 * Math.cos(u * 3.4);
          if (u >= 1) { it.mode = 'rest'; shift = 0; }
        }
      }
      if (it.dirty) { this.build(it, shift, scale * (1 + it.glow * 0.3), side); it.dirty = false; touched = true; busy = true; }
    }
    if (touched) for (const k of ['position', 'normal', 'aUp', 'aH', 'aColor']) (this.mesh!.geometry.getAttribute(k) as BufferAttribute).needsUpdate = true;

    if (this.hold && this.clock - this.hold.t > 0.07) { this.drawGuide(); busy = true; }
    if (this.sparkList.length || this.sparks.count) { this.stepSparks(dt); busy = true; }

    if (!busy && this.wake <= 0) return false;
    this.dMat.uniforms.uTime.value = this.clock;
    this.sync();
    this.renderer.render(this.scene, this.cam);
    this.adapt(dt);
    return true;
  }

  /** 連續掉幀就降解析度，不犧牲流暢度 */
  private adapt(dt: number) {
    if (++this.frames < 40) return;
    this.slow += dt > 0.0235 ? 1 : -0.6;
    this.slow = Math.max(0, this.slow);
    if (this.slow > 45 && this.dpr > 1) { this.dpr = Math.max(1, this.dpr - 0.5); this.slow = 0; this.applySize(); }
  }
  private track(i: number, s: number): V3 { const f: Frame = { p: [0, 0, 0], t: [0, 0, 0], n: [0, 0, 0] }; this.items[i].track.at(s, f); return [...f.p]; }

  private drawGuide() {
    const h = this.hold!, it = this.items[h.i], tk = it.track;
    const k = h.blocked >= 0 ? this.level!.rays[h.i].findIndex(c => this.level!.arrows[h.blocked].cells.includes(c)) : tk.ahead.length;
    const end = h.blocked >= 0 ? tk.ahead[k] - 0.45 : tk.exit + 1.6;
    const m = new Matrix4(), q = new Quaternion(), z = new Vector3(0, 0, 1), sc = new Vector3();
    const phase = (this.clock * 3.2) % 0.5, grow = (this.clock - h.t - 0.07) * 40;
    let n = 0;
    for (let s = tk.body + 0.55 + phase; s < end && n < 64 && s - tk.body < grow; s += 0.5) {
      tk.at(s, this.fr);
      const nn = new Vector3(...this.fr.n), e = Math.min(1, (s - tk.body - 0.5) * 3, (end - s) * 3);
      this.guide.setMatrixAt(n++, m.compose(new Vector3(...this.fr.p).addScaledVector(nn, 0.2), q.setFromUnitVectors(z, nn), sc.setScalar(Math.max(0.01, e))));
    }
    this.guide.count = n; this.guide.instanceMatrix.needsUpdate = true;
    const u = (this.guide.material as ShaderMaterial).uniforms;
    u.uCol.value.set(h.blocked >= 0 ? this.theme.bad : this.theme.ink);
  }
  private stepSparks(dt: number) {
    const m = new Matrix4(), q = new Quaternion(), s = new Vector3();
    this.sparkList = this.sparkList.filter(k => (k.life += dt) < k.max);
    this.sparkList.forEach((k, i) => {
      k.v.multiplyScalar(Math.exp(-dt * 3.4)); k.p.addScaledVector(k.v, dt);
      const u = 1 - k.life / k.max;
      this.sparks.setMatrixAt(i, m.compose(k.p, q, s.setScalar(k.size * u)));
      this.sparks.setColorAt(i, k.c);
    });
    this.sparks.count = this.sparkList.length;
    this.sparks.instanceMatrix.needsUpdate = true; this.sparks.instanceColor!.needsUpdate = true;
  }
}
