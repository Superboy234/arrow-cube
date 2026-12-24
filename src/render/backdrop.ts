import type { Theme } from '../themes.ts';

// 活的背景：低解析度 WebGL1 畫布，每個主題一支片段著色器，各畫一個地方。
// 座標 P：x 以畫面中線為 0、y 由下往上 0..1，單位都是畫面高；H 是半寬（直式手機約 .23，桌機約 .8）。

const HEAD = `
precision highp float;
uniform vec2 uR; uniform float uT, uP, uW, uHit, uFace, uA, uDark, uLim, uBend; uniform vec2 uV, uHole; uniform vec4 uZ;
uniform vec4 uL[3]; uniform vec3 uB0, uAc, uBad; uniform vec3 uK[5];
float H, E; // 半寬、柔邊寬度
// 自己寫：反向的 smoothstep 與負底數的 pow 在規格上都未定義
float S(float a, float b, float x){ x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); }
float sq(float x){ return x * x; }
float h1(float n){ n = fract(n * .1031); n *= n + 33.33; n *= n + n; return fract(n); }
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n1(float x){ float i = floor(x), f = fract(x); return mix(h1(i), h1(i + 1.), f * f * (3. - 2. * f)); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fb(vec2 p){ return n2(p) * .57 + n2(p * 2.03 + 7.1) * .29 + n2(p * 4.1 + 3.7) * .14; }
float rd(float x){ return n1(x) * .6 + n1(x * 2.1 + 5.) * .27 + n1(x * 4.7 + 9.) * .13; }
mat2 ro(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float sg(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
float fl(float d){ return S(E, -E, d); } // 距離場轉覆蓋率
vec2 par(vec2 p, float k){ return p + vec2(uV.x, -uV.y) * k; }
`;

const TAIL = `
void main(){
  H = .5 * uR.x / uR.y; E = 1.1 / uR.y;
  vec2 P = vec2((gl_FragCoord.x - .5 * uR.x) / uR.y, gl_FragCoord.y / uR.y), P0 = P;
  float lit = 0.;
  for (int i = 0; i < 3; i++) { vec4 l = uL[i]; if (l.w <= 0.) continue; vec2 d = P0 - l.xy; float r = length(d) + 1e-4, a = l.z;
    float k = l.w * exp(-a * 2.4), w = (r - a * .42) / (.035 + a * .06), g = exp(-w * w);
    P += d / r * g * w * k * .024 * uBend; lit += k * (g * .17 + .16 * exp(-r * r * 60. - a * 3.) * S(0., .06, a)); }
  vec3 c = scene(P);
  // 中央退成安靜的底，讓箭好認
  float R = min(H, .37); vec2 m = (P0 - vec2(0, .505)) * vec2(1, .92);
  c = mix(c, calm(P0), S(R * 1.25, R * .45, length(m)) * .62);
  // 光色取自主題底色的提亮，不會把背景洗濁
  vec3 li = uDark > .5 ? mix(uB0 / max(max(uB0.r, uB0.g), uB0.b), uAc, .35) : vec3(1., .99, .95);
  c += (uDark > .5 ? li : -(1. - uB0) * 1.3 - .16) * lit;
  if (uFace < 1.) { float sw = (P0.x + P0.y * .35) - mix(-H - .3, H + .65, uFace); // 換面：一道斜光掃過
  c += li * exp(-sw * sw * 60.) * .15 * S(0., .12, uFace) * S(1., .8, uFace); }
  c = mix(c, uDark > .5 ? c * 1.32 + li * .012 : c * 1.02, uW);
  if (uHit > 0.) { float vg = S(.1, .75, length((P0 - vec2(0, .5)) / vec2(H * 2., 1.)));
  c = mix(c * (1. - (uDark > .5 ? .2 : .05) * uHit), uBad, uHit * (uDark > .5 ? .06 + .26 * vg : .035 + .17 * vg)); }
  c = clamp(c, 0., 1.);
  // 上下文字區：把相對亮度壓在門檻內，對比由此保證，不靠運氣
  float z = max(S(uZ.y, uZ.x, 1. - P0.y), S(uZ.w, uZ.z, P0.y));
  if (z > 0.) { vec3 q = pow(c, vec3(2.2)); float L = dot(q, vec3(.2126, .7152, .0722));
  vec3 s = uDark > .5 ? q / sqrt(1. + L * L / (uLim * uLim)) : mix(q, vec3(1), clamp((uLim - L) / max(1. - L, 1e-4), 0., 1.));
  c = mix(c, pow(s, vec3(1. / 2.2)), z); }
  // 固定的抖色，不隨時間變，只為消色帶
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
  gl_FragColor = vec4(clamp(c, 0., 1.) * uA, uA);
}`;

const SCENES: Record<string, string> = {
  // Boss 巢穴：暗紅天色、繞著方塊的一圈火環、兩層山影、幾點火星；打得越深火環越亮
  lair: `
vec3 calm(vec2 P){ return mix(vec3(.098,.032,.044), vec3(.052,.024,.040), P.y); }
float ridge(float x, float w, float s){ x = x / w + s; float k = floor(x), f = fract(x); return mix(h1(k), h1(k + 1.), f); }
vec3 scene(vec2 P){
  float r = max(uP, uW), y = P.y;
  vec3 c = mix(vec3(.225,.050,.046), vec3(.044,.020,.036), S(.10, .92, y));
  // 火環的柔光；線本身是 main.ts 的反擊計時圈，兩者同一個圓
  vec2 o = par(P, .12) - vec2(0., uHole.x); float R = min(H * .94, H > .5 ? .39 : .35), a = length(o), d = a - R; vec2 dir = o / (a + 1e-4);
  d -= (fb(dir * 1.7 + vec2(uT * .10, -uT * .07)) - .5) * .020;
  float up = .62 + .38 * dir.y, k = (.26 + .74 * r) * up;
  c += vec3(.85,.20,.06) * (d > 0. ? exp(-d * 9.) : mix(exp(d * 60.), exp(d * 2.6), uHole.y)) * .34 * k;
  // 山影：兩側高、中間低
  vec2 p = par(P, .5); float t1 = .15 + ridge(p.x, .15, 4.) * .13 + ridge(p.x, .05, 2.) * .025;
  c = mix(c, mix(vec3(.175,.042,.042), vec3(.100,.028,.038), S(.0, .4, y)), S(.0025, -.0025, y - t1));
  p = par(P, .9); float t2 = .055 + ridge(p.x, .21, 9.) * .12 + ridge(p.x, .07, 5.) * .02;
  c = mix(c, vec3(.040,.017,.026), S(.0025, -.0025, y - t2));
  c += vec3(.42,.10,.03) * exp(-y * 13.) * (.12 + .30 * r);
  // 火星
  for (int i = 0; i < 2; i++) { float fi = float(i), z = .19 - .05 * fi; vec2 e = par(P, .8 - .2 * fi) / z + fi * 7.3; float bx = floor(e.x);
    e.y -= uT * (.22 + .25 * h1(bx + fi * 13.)); vec2 bi = floor(e), bf = fract(e) - .5; float bh = h2(bi + fi * 3.);
    bf += vec2(sin(uT * .9 + bh * 30.) * .12 + (h2(bi + 5.) - .5) * .4, 0.);
    c += vec3(1.,.48,.16) * step(.72 - .22 * r, bh) * S(.030, .008, length(bf)) * .8 * S(1., .2, y); }
  return c; }`,

  // 海港水下：光束、沙地焦散、沉船、棧橋樁、魚群；進度讓珊瑚亮起來
  harbor: `
vec3 calm(vec2 P){ return mix(vec3(.052,.17,.21), vec3(.085,.25,.30), P.y); }
float web(vec2 p){ p += .35 * vec2(sin(p.y * 1.7 + uT * .35), cos(p.x * 1.5 - uT * .3)); float a = abs(n2(p + uT * .12) - .5), b = abs(n2(p * 1.35 - uT * .1 + 9.) - .5); return S(.13, .0, a) * .6 + S(.13, .0, b) * .6 + S(.2, 0., a + b); }
float dune(float x, float s, float a){ return a * (rd(x * 2.3 + s) - .5) + a * .5 * sin(x * 3.1 + s); }
float fish(vec2 P, vec2 g, float dir, float R){ if (length(P - g) > R * 1.2 + .06) return 0.; vec2 q = (P - g) * vec2(dir, 1.) / .034; q.y += sin(q.x * .35 + uT * .5) * .5; vec2 i = floor(q), f = fract(q) - .5;
  float a = h2(i + dir * 7.), on = step(length((i + .5) * .034 * vec2(1., 2.1)), R * (.75 + .4 * a)); if (on < .5) return 0.; f += vec2(a - .5, h2(i + 3.3) - .5) * vec2(.3, .5);
  f.y += sin(uT * 3. + a * 20. + f.x * 5.) * .03 * S(.1, -.4, f.x); float s = .75 + .5 * a; f /= s;
  float b = length(f / vec2(.27, .10)) - 1., t = max(abs(f.y) - (-.18 - f.x) * .75 , max(-.38 - f.x, f.x + .16));
  return on * max(S(.35, -.2, b), S(.05, -.02, t)); }
vec3 scene(vec2 P){
  float r = max(uP, uW), y = P.y;
  vec3 c = mix(vec3(.036,.13,.165), vec3(.095,.285,.345), S(-.05, 1.1, y));
  // 光束從右上方水面放射
  vec2 o = par(P, .25) - vec2(H * .55 + .02, 1.32); float a = o.x / -o.y;
  float s = S(.18, .62, n1(a * 8. + uT * .05) * n1(a * 19. - uT * .08 + 3.)) + .35 * S(.3, .9, n1(a * 5. - uT * .03 + 8.));
  float glow = exp(-dot(o * vec2(1., .8), o * vec2(1., .8)) * 2.2);
  c += vec3(.17,.42,.43) * (s * S(.06, .66, y) * S(1.0, .64, y) * (.24 + .22 * r) + glow * (.14 + .16 * r));
  vec3 far = mix(c, vec3(.05,.17,.21), .55);
  // 左側棧橋樁與斜撐，越往上越融進光裡
  vec2 p = par(P, .35); float px = p.x + H * .98, k = floor(px / .115), u = (fract(px / .115) - .5) * .115;
  float on = step(-.5, k) * step(k, H > .4 ? 3.5 : 0.5), w = .0085 + .002 * n1(y * 30. + k * 9.);
  float po = fl(abs(u + (y - .5) * .02) - w) * on; float yy = fract(y / .3 + .1) * .3;
  if (px > .055 && px < .115 * (H > .4 ? 3.5 : .5)) po = max(po, .7 * max(fl(abs(yy - .15 - u * 1.9 * (mod(k, 2.) * 2. - 1.)) - .006), fl(abs(yy - .28) - .006)));
  c = mix(c, far * .8, po * S(1.02, .4, y) * .75);
  // 遠沙丘與沉船
  p = par(P, .5); float d1 = y > .36 ? .245 : .245 + dune(p.x, 3., .075); c = mix(c, mix(vec3(.052,.175,.21), vec3(.095,.285,.325) + .03 * r, S(.055, 0., d1 - y)), S(.007, -.007, y - d1) * .9);
  vec2 b = (p - vec2(H * .46, .222 + dune(H * .46, 3., .075))) * ro(-.22) / .088;
  if (abs(b.x) < 1.6 && b.y > -.8 && b.y < 2.) { float hull = max(max(b.y - .26 - .22 * b.x * b.x - .12 * b.x, -(b.y + .42 - .55 * pow(abs(b.x), 3.))), abs(b.x + .1 * b.y) - 1.12);
  hull = min(hull, max(abs(b.x - .12 - b.y * .05) - .035, abs(b.y - .75) - .85)); hull = min(hull, sg(b, vec2(.14, 1.15), vec2(.78, .78)) - .025);
  hull = min(hull, max(abs(b.x + .55) - .22, abs(b.y - .45) - .2)); hull = min(hull, sg(b, vec2(.14, 1.55), vec2(1.05, .5)) - .008);
  c = mix(c, vec3(.036,.125,.155), S(.05, -.05, hull) * .86); }
  // 魚群
  float L = 2. * H + .9;
  float f1 = fish(P, vec2(mod(uT * .013 + L * .30, L) - L * .5, .785 + .012 * sin(uT * .21)), 1., .085 + .035 * r), f2 = fish(P, vec2(L * .5 - mod(uT * .010 + L * .02, L), .285), -1., .06 + .05 * r);
  c = mix(c, vec3(.50,.76,.76), f1 * .5); c = mix(c, vec3(.42,.68,.70), f2 * .4);
  // 近沙地：透視焦散
  if (y < .45) { p = par(P, .9); float d2 = .185 + dune(p.x, 11., .05), g = S(.006, -.006, y - d2);
  vec3 sand = c; if (g > 0.) { sand = mix(vec3(.045,.155,.185), vec3(.10,.28,.30), S(.02, .2, y)); float pz = 1. / (.30 - min(y, .25));
  sand += vec3(.26,.42,.34) * web(vec2(p.x * pz * 2.6, pz * 1.9)) * S(.07, .2, y) * (.24 + .3 * r); }
  // 珊瑚：沿沙丘稜線，隨進度長高發亮
  float ci = floor(p.x / .043), cx = (ci + .5) * .043 + (h1(ci + 40.) - .5) * .018, ch = h1(ci + 7.); vec2 q = p - vec2(cx, .183 + dune(cx, 11., .05));
  float an = atan(q.x, q.y + .004), cr = (.010 + .012 * ch) * (.45 + .55 * r), co = length(q) - cr * (.72 + .28 * abs(sin(an * (3. + floor(ch * 3.)) + ch * 6.)));
  vec3 cc = ch < .33 ? uK[1] : ch < .66 ? uK[2] : uK[0]; float cg = step(.38, h1(ci + 21.)) * S(.0, .55, r - ch * .45);
  c = mix(c, mix(vec3(.05,.17,.2), cc * vec3(.75,.8,.8), .18 + .6 * cg), fl(co) * step(.38, h1(ci + 21.)) * .9); c += cc * cg * .16 * exp(-max(co, 0.) * 90.) * S(.5, .25, abs(fract(p.x / .043) - .5));
  c = mix(c, sand, g); }
  // 兩側海草
  p = par(P, 1.3); float kx = p.x / .046, ki = floor(kx), hh = h1(ki + 90.), side = S(.52, .95, abs((ki + .5) * .046) / H), top = (.12 + .34 * hh) * (.3 + .7 * side);
  if (side >= .01 && y < top) { float ks = (fract(kx) - .5) - (h1(ki + 5.) - .5) * .3 - sin(uT * .5 + ki * 1.7 + y * 11.) * .11 * S(.0, .35, y), kn = fract(y * (22. + 7. * hh) + step(0., ks) * .5 + ki * .3), kl = .055 + .16 * kn * sqrt(1. - kn) * 2.6 * (.35 + .65 * S(top, top * .3, y));
  c = mix(c, mix(vec3(.027,.105,.125), vec3(.045,.17,.18), S(.0, .4, y)), S(.05, -.05, (abs(ks) - kl) * .8) * step(.01, side) * S(top, top - .01, y) * .93); }
  // 氣泡
  for (int i = 0; i < 2; i++) { float z = i == 0 ? .13 : .08; vec2 e = par(P, .6) / z + float(i) * 5.5; float bx = floor(e.x), col = step(.52, h1(bx + 61. + float(i) * 9.)); e.y -= uT * (.10 + .10 * h1(bx + 3.)) / (z * 9.); vec2 bi = vec2(bx, floor(e.y)), bf = fract(e) - .5; float bh = h2(bi); if (y <= .1 || col < .5 || bh < .50 - .2 * r) continue;
    bf.x += sin(uT * .8 + bh * 30.) * .08 + (h2(bi + 5.) - .5) * .28; float br = .03 + .07 * h2(bi + 9.), bd = length(bf); float e2 = E / z;
    c += vec3(.5,.8,.78) * col * step(.50 - .2 * r, bh) * (S(br + e2, br - e2, bd) * .10 + S(e2 * 1.6, 0., abs(bd - br)) * .22 + S(.022, 0., length(bf - br * vec2(-.35, .4))) * .3) * S(.1, .3, y); }
  return c; }`,

  // 早晨雲海：遠山、茶園梯線、積雲、鳥；進度讓太陽透出來、熱氣球升空
  morning: `
vec3 calm(vec2 P){ return mix(vec3(.875,.925,.925), vec3(.845,.915,.925), P.y); }
float puff(float x, float s, float w){ x /= w; float i = floor(x), f = fract(x), m = 0.; for (int n = -1; n < 2; n++) { float k = float(n), r = .55 + .55 * h1(i + k + s), d = f - k - .5 - .3 * (h1(i + k + s + 40.) - .5); m = max(m, r * r - d * d); } return sqrt(max(m, 0.)) * w; }
// 積雲：幾顆圓疊在平底上；x 是覆蓋率，y 是受光
vec2 cloud(vec2 p, vec2 o, float s){ p = (p - o) / s; p += (vec2(fb(p * 2.4 + o * 9.), fb(p * 2.4 + 20.)) - .5) * .30;
  float d = length(p - vec2(0., .20)) - .42; d = min(d, length(p - vec2(.48, .06)) - .29); d = min(d, length(p - vec2(-.50, .04)) - .27); d = min(d, length(p - vec2(.86, -.04)) - .17); d = min(d, length(p - vec2(-.88, -.05)) - .15);
  d = max(d, -p.y - .17 - .03 * sin(p.x * 5.)); return vec2(S(.07, -.09, d), S(-.25, .5, p.y - p.x * .25)); }
float bird(vec2 p, float s, float f){ p /= s; float x = abs(p.x), w = p.y - (x * (.55 + f) - x * x * .75 * (1. + f)); return S(.24, .03, abs(w) + .14 * x) * S(1.05, .9, x); }
vec3 balloon(vec3 c, vec2 p, float s, vec3 k, float a){ p /= s; if (a <= 0. || abs(p.x) > 1.3 || p.y > 1.3 || p.y < -2.4) return c; float e = E / s, d = length(p) - 1.; float t = max(abs(p.x) - .80 * (1. - (-.55 - p.y) * .95), max(p.y + .45, -1.42 - p.y)); d = min(d, t);
  float st = S(-.45, .45, sin(asin(clamp(p.x / max(sqrt(max(1. - p.y * p.y * .8, .04)), .2), -1., 1.)) * 6.)); vec3 b = mix(k, vec3(.985,.975,.94), st * .8); b *= .90 + .14 * S(-.9, .9, p.y - p.x * .7);
  c = mix(c, b, S(e, -e, d) * a); float bk = max(abs(p.x) - .17, abs(p.y + 1.85) - .13); bk = min(bk, max(abs(abs(p.x) - .15 - (p.y + 1.72) * .1) - .012, abs(p.y + 1.6) - .18)); return mix(c, vec3(.42,.38,.36), S(e, -e, bk) * a * .85); }
vec3 scene(vec2 P){
  float r = max(uP, uW), y = P.y;
  vec3 c = mix(vec3(.985,.935,.865), vec3(.775,.885,.915), S(.26, .60, y)); c = mix(c, vec3(.925,.965,.968), S(.56, .87, y));
  vec2 sun = vec2(-H * .52, H > .4 ? .445 : .425) - vec2(uV.x, -uV.y) * .1; vec2 o = P - sun; float d = length(o);
  c = mix(c, vec3(1.,.955,.85), exp(-d * d * 14.) * (.35 + .5 * r)); c = mix(c, vec3(1.,.985,.93), S(.052, .046, d) * (.45 + .5 * r));
  float an = atan(o.y, o.x); c += vec3(.05,.04,.015) * r * S(.35, .8, n1(an * 7. + uT * .03) * .6 + n1(an * 15. - uT * .04) * .4) * exp(-d * 2.2) * S(.03, .10, d) * (1. + 1.4 * uW);
  // 高空的雲
  vec2 p = par(P, .3); float W = 2. * H + .9, dr = uT * .0035;
  #define CL(X, Y, Z, A) { vec2 o_ = vec2(mod(X * H + dr * (1. + Z * 3.) + W * .5, W) - W * .5, Y), d_ = abs(p - o_) / Z; if (d_.x < 1.4 && d_.y < 1.1) { vec2 k = cloud(p, vec2(mod(X * H + dr * (1. + Z * 3.) + W * .5, W) - W * .5, Y), Z); c = mix(c, mix(vec3(.80,.875,.905), vec3(.995,.995,.985), k.y), k.x * A); } }
  CL(.55, .80, .095, .9) CL(-.75, .735, .065, .7)
  if (H > .4) { CL(-.62, .655, .15, .85) CL(.86, .56, .12, .8) CL(.40, .915, .07, .6) }
  // 遠山
  if (y < .54) { p = par(P, .45); float m1 = .36 + .13 * (rd(p.x * 2.6 + 2.) - .4) + .05 * S(.3, 1., abs(p.x) / H);
  c = mix(c, mix(vec3(.945,.935,.90), vec3(.665,.80,.85), S(.20, .42, y)), fl(y - m1) * .8); }
  if (y < .40) { p = par(P, .65); float m2 = .275 + .11 * (rd(p.x * 3.4 + 14.) - .45); vec3 g2 = mix(vec3(.58,.745,.775), vec3(.52,.735,.70), r);
  c = mix(c, mix(vec3(.90,.945,.935), g2, S(.13, .31, y)), fl(y - m2) * .92); }
  // 前景茶山，等高的梯線
  if (y < .36) { p = par(P, .9); float m3 = .205 + .075 * (rd(p.x * 2.7 + 31.) - .4) + .045 * S(.2, 1., p.x / H), dd = m3 - y; vec3 g3 = mix(vec3(.45,.655,.665), vec3(.43,.68,.575), r);
  g3 += .055 * S(.2, .8, sin((dd + .010 * sin(p.x * 14.)) * 420.) * .5 + .5) * S(.0, .012, dd); g3 = mix(g3, vec3(.93,.965,.955), S(.015, .10, dd)); c = mix(c, g3, fl(-dd)); }
  // 雲海三層
  if (y < .32) for (int i = 0; i < 3; i++) { float k = float(i); p = par(P, .7 + .35 * k); float x = p.x + uT * (.0022 + .0016 * k) + k * 3.7, e = .185 - .05 * k + .02 * sin(x * 5. + k * 2.) + puff(x, k * 17., .075 + .02 * k) * .62 - .02, q = e - y;
    vec3 w = mix(vec3(.995,.99,.97), vec3(.855,.915,.925), S(.0, .055, q) * (1. - .28 * k)); w = mix(w, vec3(.945,.975,.972), S(.03, .11, q)); c = mix(c, w, S(.006, -.006, -q) * (.80 + .08 * k)); }
  // 熱氣球：每過一段就多一顆
  float bb = sin(uT * .25) * .006;
  c = balloon(c, par(P, .5) - vec2(H * .66, mix(.60, H > .4 ? .72 : .775, S(.0, .4, r)) + bb), .030, vec3(.90,.52,.34), S(.05, .3, r));
  c = balloon(c, par(P, .4) - vec2(-H * .30, mix(.62, H > .4 ? .83 : .83, S(.35, .7, r)) - bb), .017, vec3(.36,.66,.60), S(.38, .6, r));
  c = balloon(c, par(P, .6) - vec2(-H * .74, mix(.40, H > .4 ? .50 : .755, S(.6, 1., r)) + bb * 1.4), H > .4 ? .042 : .021, vec3(.93,.74,.36), S(.68, .9, r));
  // 鳥
  float fx = mod(uT * .011 + H * .9, 2. * H + .4) - H - .2, bi = 0.;
  if (y > .77 && y < .93) for (int i = 0; i < 5; i++) { float k = float(i), s = k - 2.; bi = max(bi, bird(par(P, .5) - vec2(fx - abs(s) * .030 + h1(k) * .008, .845 + s * .011 - k * .003 + .004 * sin(uT * .4 + k)), .0135, .32 * sin(uT * (3. + h1(k + 5.)) + k * 2.))); }
  c = mix(c, vec3(.30,.43,.48), bi * .7);
  return c; }`,

  // 柿子紅的黃昏：低垂的大太陽、疊嶂、左上一枝柿子、飄葉
  persimmon: `
vec3 calm(vec2 P){ return mix(vec3(.88,.42,.235), vec3(.80,.345,.18), P.y); }
vec3 kaki(vec3 c, vec2 p, float s, float on){ p.x += sin(uT * .6 + s * 90.) * .0015; vec2 q = p / s; q.y *= 1.12; float e = 1.8 * E / s, d = length(q) - 1. + .05 * cos(atan(q.x, q.y) * 4.) * .5;
  vec3 k = mix(vec3(.72,.22,.07), vec3(1.,.56,.18), S(-1.1, .9, q.y * .6 - q.x * .75)); k += vec3(.25,.22,.12) * S(.55, .0, length(q - vec2(-.38, .32))); k = mix(vec3(.66,.25,.09) + (k - .5) * .25, k, on);
  c = mix(c, k, S(e, -e, d)); float a = atan(q.x, q.y - .78), l = length((q - vec2(0., .80)) * vec2(1., 1.7)) - .42 - .16 * cos(a * 4.); return mix(c, vec3(.27,.085,.05), S(e, -e, l)); }
float leaf(vec2 p, float s){ p /= s; float w = .42 * (1. - p.x * p.x) * (1. + .35 * p.x); return S(.10, -.06, abs(p.y + .12 * p.x * p.x) - w) * step(abs(p.x), 1.); }
vec3 scene(vec2 P){
  float r = max(uP, uW), y = P.y;
  vec3 c = mix(vec3(1.,.70,.36), vec3(.885,.42,.225), S(.20, .52, y)); c = mix(c, vec3(.60,.18,.085), S(.45, .87, y));
  // 橫雲：長而薄的帶子
  vec2 p = par(P, .25); float s = y > .33 && y < .99 ? S(.50, .74, fb(vec2(p.x * 1.7 + uT * .004, y * 13.))) * S(.33, .5, y) * S(.99, .75, y) : 0.;
  c = mix(c, mix(vec3(1.,.62,.36), vec3(.70,.235,.12), S(.45, .85, y)), s * .42);
  // 太陽：上緣融進天色，下緣最亮
  vec2 su = vec2(H * (H > .4 ? .54 : .34), H > .4 ? .37 : .30), o = par(P, .15) - su; float R = H > .4 ? .185 : .125, d = length(o);
  c += vec3(.20,.10,.03) * exp(-max(d - R, 0.) * 11.) * (.45 + .45 * r); vec3 sc = mix(vec3(1.,.83,.49), vec3(1.,.64,.33), S(-R, R, o.y)); float slit = d < R + .02 ? S(.30, .50, fb(vec2(p.x * 3. + uT * .006, y * 34.))) : 0.;
  c = mix(c, sc + .05 * r, fl(d - R) * mix(1., slit, S(R * .2, -R, o.y) * .55));
  // 疊嶂：每層根部浮霧
  if (y < .53) for (int i = 0; i < 4; i++) { float k = float(i); p = par(P, .3 + .27 * k); float side = S(.25, 1.05, abs(p.x) / H);
    float h = .315 - .062 * k + (.15 - .012 * k) * (rd(p.x * (2.1 + .7 * k) + k * 13. + 4.) - .5) + side * (.075 - .012 * k), q = h - y;
    vec3 m = k < .5 ? vec3(.80,.335,.175) : k < 1.5 ? vec3(.655,.225,.115) : k < 2.5 ? vec3(.48,.145,.08) : vec3(.315,.09,.06);
    m = mix(m, mix(vec3(.98,.55,.29), m, .25 + .17 * k), S(.0, .14, q) * (.85 - .13 * k)); if (i == 3) { float tr = .010 * abs(fract(p.x * 58.) - .5) * h2(vec2(floor(p.x * 58.), 2.)) * 2.4; q += tr; }
    c = mix(c, m, fl(-q)); }
  // 柿枝：從左緣伸入
  float z = H > .4 ? 1.75 : 1.; p = (par(P, 1.1) - vec2(-H, H > .4 ? .80 : .815)) / z; p.y += p.x * p.x * .25 * sin(uT * .35) * .12;
  if (p.x < .30 && p.y > -.16 && p.y < .12) { vec3 bk = vec3(.255,.075,.05);
    float b = sg(p, vec2(-.10, .045), vec2(.055, .012)) - .0042; b = min(b, sg(p, vec2(.055, .012), vec2(.125, .018)) - .0030); b = min(b, sg(p, vec2(.125, .018), vec2(.195, .000)) - .0018);
    b = min(b, sg(p, vec2(.055, .012), vec2(.092, -.022)) - .0022); b = min(b, sg(p, vec2(.125, .018), vec2(.155, .038)) - .0014); b = min(b, sg(p, vec2(.030, .018), vec2(.026, -.018)) - .0016); b = min(b, sg(p, vec2(.158, .009), vec2(.156, -.012)) - .0013);
    c = mix(c, bk, S(E * 1.8 / z, -E * 1.8 / z, b));
    c = kaki(c, p - vec2(.026, -.034), .0205, 1.); c = kaki(c, p - vec2(.094, -.037), .0185, S(.15, .45, r)); c = kaki(c, p - vec2(.156, -.025), .0150, S(.5, .85, r));
    c = mix(c, vec3(.50,.13,.06), leaf((p - vec2(.074, .030)) * ro(.75), .019)); c = mix(c, vec3(.80,.34,.12), leaf((p - vec2(.170, .042)) * ro(.2), .016)); c = mix(c, vec3(.40,.11,.06), leaf((p - vec2(.207, -.010)) * ro(-.9), .015)); }
  // 飄葉
  if (y > .13 && y < .90) for (int i = 0; i < 2; i++) { float g = i == 0 ? .21 : .30; vec2 e = par(P, .7 + .5 * float(i)) / g + float(i) * 3.3; e.x -= uT * .018 / g; float cx = floor(e.x); e.y += uT * (.013 + .008 * h1(cx + 2.)) * (1. + uW) / g; vec2 id = vec2(cx, floor(e.y)), f = (fract(e) - .5) * g; float a = h2(id + 2.);
    f += vec2(sin(uT * .7 + a * 40.) * .022, 0.) + (vec2(h2(id + 4.), h2(id + 8.)) - .5) * g * .4; f = f * ro(a * 6. + sin(uT * .9 + a * 30.) * .9); f.y /= .45 + .55 * abs(cos(uT * .7 + a * 9.));
    c = mix(c, a < .72 ? vec3(1.,.77,.42) : vec3(.42,.11,.06), leaf(f, .008 + .006 * a) * step(.72 - .42 * r, h2(id + 6.)) * .85 * S(.13, .19, y) * S(.90, .84, y)); }
  return c; }`,

  // 水墨：宣紙、霧中奇峰、一筆朱日、慢慢暈開的墨、一葉扁舟；進度把日頭那一筆畫完
  ink: `
vec3 calm(vec2 P){ return vec3(.938,.944,.944); }
float peak(float x, float s){ float n = n1(x + s), m = n1(x * 2.3 + s * 1.7); return n * n * .85 + m * m * .30 + n1(x * 7. + s) * .085 + n1(x * 19. + s) * .030; }
vec3 scene(vec2 P){
  float r = max(uP, uW), y = P.y;
  float fi = n2(P * vec2(90., 420.)) * .5 + n2(P * vec2(330., 60.) + 5.) * .5; vec3 c = vec3(.952,.955,.950) - (fi - .5) * .016 - .02 * fb(P * 5.);
  // 朱日：飛白的圓筆，起筆在左下
  vec2 su = vec2(H * .46, H > .4 ? .735 : .795), o = par(P, .15) - su; float R = H > .4 ? .082 : .053, l = length(o) / R, an = fract(atan(o.x, -o.y) / 6.2832 + .06);
  if (l < 1.4) { float prog = mix(.34, 1.02, r), br = n2(vec2(l * 19. + an * 2., an * 7.)) * .7 + n2(vec2(l * 40., an * 16.)) * .3, dry = S(.12, .8, an), wd = (.215 - .10 * an) * (.86 + .28 * n1(an * 9. + 2.)) , rr = abs(l - .84 + .10 * (an - .4) + .03 * sin(an * 9.));
  float ring = S(wd, wd - .09, rr) * S(prog, prog - .05, an) * S(.0, .03, an + .02 * (br - .5)) * (1. - dry * .9 * S(.40, .60, br)); float wash = S(.95, .5, l) * (.10 + .16 * r) * (.4 + 1.1 * S(.25, .75, fb(o / R * 1.6 + 3.)));
  c = mix(c, vec3(.83,.30,.22), max(ring * .82, wash)); }
  // 群峰：墨色聚在稜線，往下化成霧
  for (int i = 0; i < 4; i++) { float k = float(i); vec2 p = par(P, .2 + .28 * k); float side = S(.12, 1.05, abs(p.x) / H);
    float a = (H > .4 ? .22 : .10) * (1. - .10 * k), h = .315 - .024 * k + a * (peak(p.x * (3.2 + .9 * k) + .4, k * 9. + 2.) - .30) + side * (H > .4 ? .13 : .05) * (1. - .14 * k), q = h - y;
    if (q < -.005) continue; float t = fb(vec2(p.x * 26. + q * 14., q * 7. + k * 4.)), body = exp(-max(q, 0.) * (H > .4 ? 10. : 17.)), v = (.20 + .15 * k) * (.75 + .25 * S(k * .22, k * .22 + .25, r + .25));
    float e = S(-.0022, .0035, q + (t - .5) * .004), edge = exp(-max(q, 0.) * 130.) * .20;
    float n = e * (body * (.55 + .75 * S(.35, .72, t)) + edge) * v; c = mix(c, vec3(.15,.175,.19), clamp(n, 0., .84)); c = mix(c, vec3(.952,.957,.953), S(.05, .20, q) * .55); }
  c = mix(c, vec3(.948,.953,.950), y > .30 ? 0. : y < .21 ? 1. : S(.285, .222, y + .02 * (fb(vec2(P.x * 5. + uT * .02, y * 14.)) - .5)));
  // 暈墨：兩滴輪流化開
  for (int i = 0; i < 2; i++) { float t = uT / 26. + float(i) * .5, id = floor(t) + float(i) * 50., f = fract(t); vec2 b = vec2((h1(id) * 1.7 - .85) * H, .66 + .17 * h1(id + 9.)); vec2 q = par(P, .4) - b;
    float R2 = (.030 + .040 * h1(id + 5.)) * sqrt(f), L_ = length(q * vec2(1., 1.15)); if (L_ > R2 * 1.02 + .04) continue; float d = L_ + (fb(q * ro(.6) * 40. + id * 1.3) - .5) * .060 * sqrt(f) + (n2(q * 160. + id) - .5) * .012 * f, core = S(R2, R2 * .1, d), rim = S(R2 * 1.02, R2 * .9, d) * S(R2 * .55, R2 * .95, d);
    c = mix(c, vec3(.23,.26,.28), (core * .26 * (1. - .5 * f) + rim * .15) * S(.0, .16, f) * S(1., .5, f)); }
  // 過關：彩墨滴進紙裡
  if (uW > .01) for (int i = 0; i < 4; i++) { float k = float(i); vec2 q = P - vec2((k - 1.5) * .52 * H, .70 + .10 * sin(k * 2.6 + 1.)); float R2 = (.085 + .035 * h1(k + 4.)) * (H > .4 ? 1.5 : 1.) * sqrt(uW), d = length(q) + (fb(q * 22. + k * 5.) - .5) * .085; vec3 m = k < .5 ? vec3(.86,.36,.26) : k < 1.5 ? vec3(.30,.52,.62) : k < 2.5 ? vec3(.90,.66,.28) : vec3(.42,.60,.45);
    c = mix(c, c * mix(vec3(1), m, .62), (S(R2, .0, d) * .55 + S(R2 * 1.02, R2 * .92, d) * S(R2 * .6, R2, d) * .4) * S(0., .5, uW)); }
  // 扁舟
  { float bx = H * (H > .4 ? -.34 : -.30) + .02 * sin(uT * .06); vec2 p = (par(P, .9) - vec2(bx, .196 + .0012 * sin(uT * .8))) / .036; float e = E / .036;
    if (abs(p.x) < 1.3 && p.y > -1. && p.y < 1.5) { float hu = max(p.y - .10 - .22 * p.x * p.x, -(p.y + .12 - .26 * p.x * p.x)); hu = max(hu, abs(p.x) - 1.1); float ma = min(length((p - vec2(.30, .42)) * vec2(1., .72)) - .13, length(p - vec2(.31, .66)) - .075); ma = min(ma, max(abs(p.x - .31) - .20 + (p.y - .70) * 1.1, abs(p.y - .76) - .055)); ma = min(ma, sg(p, vec2(.10, 1.25), vec2(.78, -.55)) - .012);
    c = mix(c, vec3(.13,.15,.165), S(e, -e, min(hu, ma)) * .82); float rf = S(.9, .2, abs(p.x)) * S(.0, -.14, p.y + .06) * S(-.75, -.1, p.y) * S(.25, .6, n2(vec2(p.x * 1.4, p.y * 9. - uT * .25))); c = mix(c, vec3(.45,.49,.51), rf * .30); }
    if (y > .15 && y < .225) { float wv = S(.55, .8, n2(vec2(P.x * 9. + uT * .05, y * 210.))) * S(.15, .18, y) * S(.225, .20, y); c = mix(c, vec3(.55,.59,.61), wv * .16); } }
  // 歸鳥
  if (y > .74 && y < .88) for (int i = 0; i < 4; i++) { float k = float(i); vec2 p = (par(P, .3) - vec2(-H * .62 + k * .027 + .01 * sin(uT * .1), .80 + .012 * sin(k * 2.4) + k * .005)) / .0115; float x = abs(p.x); c = mix(c, vec3(.18,.2,.22), S(.20, .03, abs(p.y - x * (.55 + .25 * sin(uT * 2.2 + k)) + x * x * .55) + x * .1) * S(1., .85, x) * .62); }
  return c; }`,

  // 夜市黃昏：廟脊與公寓剪影、兩串燈籠、攤棚、散景；進度一盞一盞點亮燈籠，過關放煙火
  market: `
vec3 calm(vec2 P){ return mix(vec3(.165,.115,.205), vec3(.135,.10,.19), P.y); }
vec3 warm(float h){ return h < .4 ? vec3(1.,.42,.22) : h < .7 ? vec3(1.,.68,.28) : h < .87 ? vec3(1.,.40,.52) : vec3(.36,.85,.75); }
vec3 lan(vec3 c, vec2 P, float y0, float sag, float st, float R, float sd, float bl, float r){
  float u = P.x / H, w = y0 - sag * (1. - u * u); if (P.y > y0 + 4. * R || P.y < y0 - sag - 8. * R) return c; c = mix(c, vec3(.07,.045,.10), S(E * 1.6 + bl * .3, 0., abs(P.y - w) - .0006) * .75);
  float i = floor(P.x / st), xc = (i + .5) * st, a = h1(i + sd), uc = xc / H; vec2 q = P - vec2(xc, y0 - sag * (1. - uc * uc) - R * 1.25); q.x += (q.y - R) * .12 * sin(uT * .7 + a * 9.);
  float on = S(a * .92, a * .92 + .07, r * .90 + .16), d = length(q * vec2(1., 1.16)) - R; vec3 k = a < .62 ? vec3(.98,.25,.13) : vec3(1.,.62,.20);
  vec3 b = mix(k * .20 + vec3(.04,.02,.06), mix(k * .82, vec3(1.,.80,.46), S(R, .1 * R, length(q * vec2(1., .85) + vec2(0., R * .22))) * .85), on); b *= 1. - .13 * on * S(.4, .9, abs(sin(q.x / R * 5.5)));
  float cap = max(abs(q.x) - R * .42, abs(abs(q.y) - R * .86) - R * .13), ts = max(abs(q.x) - R * .10, abs(q.y + R * 1.5) - R * .5);
  c += k * on * (.92 + .08 * sin(uT * 1.3 + a * 50.)) * .34 * exp(-max(d, 0.) / (R * .8)) * S(.5, .28, abs(P.x / st - i - .5)) * S(R * 4.5, R * 1.5, d); c = mix(c, b, S(E + bl, -E - bl, d)); return mix(c, mix(vec3(.11,.05,.08), vec3(.62,.30,.12), on), S(E + bl, -E - bl, min(cap, ts)) * .9); }
float bkh(vec2 f, float R, float s){ float d = length(f); return S(R, R - s, d) * (.62 + .38 * S(R * .5, R, d)); }
vec3 scene(vec2 P){
  float r = max(uP, uW), y = P.y;
  vec3 c = mix(vec3(.46,.215,.265), vec3(.235,.14,.275), S(.16, .46, y)); c = mix(c, vec3(.095,.07,.155), S(.42, 1., y)); c += vec3(.20,.085,.03) * exp(-sq((y - .20) * 7.)) * (.35 + .65 * r);
  // 過關煙火
  if (uW > .01) for (int i = 0; i < 3; i++) { float k = float(i), t = fract(uT * .42 + k * .37), id = floor(uT * .42 + k * .37) + k * 20.; vec2 q = P - vec2((h1(id) * 1.6 - .8) * H, .70 + .16 * h1(id + 4.)); float a = atan(q.y, q.x) / 6.2832 * 34., l = length(q) + .0; float ra = .115 * (1. - exp(-t * 5.)) * (.55 + .55 * h1(floor(a) + id + 30.)); q.y += t * t * .02;
    c += warm(h1(id + 8.)) * uW * S(.34, .05, abs(fract(a) - .5)) * (exp(-sq((l - ra) / .007)) + .55 * S(ra * .25, ra, l) * step(l, ra)) * (1. - t) * (1. - t) * 1.5; }
  // 遠處公寓：水塔與亮窗
  vec2 p = par(P, .35); float bi = floor(p.x / .062), bh = h1(bi + 60.), side = S(.1, 1., abs((bi + .5) * .062) / H), top = .255 + .10 * bh + side * (H > .4 ? .16 : .05), bu = (fract(p.x / .062) - .5) * .062;
  float bd = max(y - top, abs(bu) - .0315); bd = min(bd, max(abs(bu - .010 * (bh - .5)) - .007, abs(y - top - .009) - .009)); if (h1(bi + 3.) > .55) bd = min(bd, max(abs(bu + .014) - .0008, y - top - .042));
  c = mix(c, mix(vec3(.27,.135,.215), vec3(.135,.09,.18), S(.18, .42, y)), S(.0025, -.0025, bd) * .92);
  { vec2 q = vec2(bu / .0125, y / .021), i = floor(q + vec2(.5, 0.)); vec2 f = vec2(fract(q.x + .5) - .5, fract(q.y) - .5); float hh = h2(i + bi * 7.); c += vec3(.85,.52,.24) * step(.70 - .22 * r, hh) * S(.34, .22, abs(f.x)) * S(.30, .18, abs(f.y)) * step(y, top - .012) * step(abs(i.x), 1.5) * (.18 + .26 * h2(i + 31.)); }
  // 廟：燕尾脊
  p = par(P, .6) - vec2(H > .4 ? H * .60 : H * .50, H > .4 ? .335 : .265); float z = H > .4 ? .19 : .105; p /= z; float x = abs(p.x), e = E * 1.4 / z;
  if (x < 1.5 && p.y > -2.5 && p.y < 1.2) { float te = max(p.y - .10 - .30 * pow(x, 3.2), -(p.y + .30 - .02 * x - .20 * pow(x, 4.))); te = max(te, x - 1.04 - .12 * p.y); te = min(te, max(abs(p.y + .55) - .32, x - .72)); float ri = max(abs(p.y - .125 - .34 * pow(x, 3.2)) - .032, x - 1.10); te = min(te, ri);
  float lo = max(p.y + .42 - .13 * pow(x, 4.), -(p.y + .66 - .14 * pow(x, 4.))); lo = max(lo, x - 1.22); te = min(te, lo); te = min(te, max(x - .9, abs(p.y + 1.4) - .8)); te = min(te, length((p - vec2(0., .20)) * vec2(1., .8)) - .055);
  vec3 tc = mix(vec3(.20,.085,.13), vec3(.085,.05,.115), S(-.9, .3, p.y)); tc += vec3(.34,.15,.05) * S(.09, 0., abs(p.y + .72)) * S(1., .3, x) * (.35 + .65 * r); c = mix(c, tc, S(e, -e, te)); c += vec3(.95,.45,.18) * (.18 + .4 * r) * S(e * 2.5, 0., abs(ri)) * .5; }
  // 遠串與近串燈籠
  c = lan(c, par(P, .5), H > .4 ? .80 : .800, H > .4 ? .17 : .035, H > .4 ? .062 : .040, H > .4 ? .013 : .0088, 11., .0022, r);
  c = lan(c, par(P, .9) , H > .4 ? .885 : .888, H > .4 ? .10 : .045, H > .4 ? .105 : .066, H > .4 ? .026 : .0168, 29., .0008, r);
  // 攤棚：條紋布與棚下暖光
  p = par(P, 1.05); float ai = floor(p.x / .19 + .3), au = fract(p.x / .19 + .3) - .5, ah = h1(ai + 77.), ay = .178 + .022 * ah, sc = .006 * abs(sin(au * .19 * 330.)); float aw = max(max(y - ay - .024 , ay - .012 + sc - y), abs(au) - .47 + (y - ay) * .9);
  vec3 ac = mix(ah < .5 ? vec3(.50,.13,.15) : vec3(.12,.30,.32), vec3(.62,.46,.42), step(0., sin(au * .19 * 330.))) * mix(.45, .85, r); c = mix(c, mix(vec3(.40,.19,.12) * (.5 + .5 * r), vec3(.10,.055,.10), S(.17, .07, y)), fl(y - ay + .004)); c += vec3(.9,.5,.2) * (.10 + .20 * r) * exp(-sq((y - ay + .03) * 40.)) * S(.5, .2, abs(au)); c = mix(c, ac, fl(aw) * .9);
  // 逛夜市的人：棚下暖光前的頭與肩
  if (y < .22) for (int i = 0; i < 2; i++) { float k = float(i), w = .030 + .010 * k; vec2 q = par(P, 1.1 + .3 * k); q.x += uT * (k > .5 ? .0016 : -.0011) + k * 2.7; float id = floor(q.x / w), a = h1(id + 50. + k * 30.), hy = .150 - .022 * k + .014 * a; vec2 f = vec2((fract(q.x / w) - .5 - (a - .5) * .3) * w, q.y - hy - .0008 * sin(uT * 3. + a * 20.));
    float hs = w * .155, d = length(f * vec2(1.12, 1.)) - hs * 1.1; d = min(d, max(length((f + vec2(0., hs * 4.4)) * vec2(1., .9)) - hs * 2.9, abs(f.x) - hs * 2.5)); d = min(d, max(abs(f.x) - hs * 2.5, f.y + hs * 4.)); d = min(d, f.y + hs * (6. + 2. * a)); if (a < .28) d = f.y + hs * 7.;
    c = mix(c, mix(vec3(.085,.05,.09) * (1. - .28 * k), vec3(.06,.036,.066), S(.135, .095, y)), S(.0024, -.0024, d) * .94); }
  // 散景：近處的光失焦
  for (int i = 0; i < 2; i++) { float g = i == 0 ? .115 : .19; vec2 q = par(P, 1.2 + float(i)) / g + float(i) * 4.3; q += vec2(uT * .006, sin(uT * .05 + float(i)) * .2); vec2 id = floor(q); float a = h2(id + 3.); vec2 f = fract(q) - .5 + (vec2(h2(id + 6.), h2(id + 12.)) - .5) * .42; float R = .10 + .17 * h2(id + 15.);
    vec2 o = ((id + .5) - float(i) * 4.3) * g; float m = max(S(.36, .20, o.y) * S(.06, .16, o.y), S(.55, 1.05, abs(o.x) / H) * S(.72, .3, o.y) * (H > .4 ? .8 : .5)); if (m > 0.) c += warm(a) * bkh(f, R, .035) * step(.42 - .2 * r, h2(id + 21.)) * m * (.13 + .17 * r) * (.85 + .15 * sin(uT * .6 + a * 40.)); }
  return c; }`,
};

const U = ['uR', 'uT', 'uP', 'uW', 'uHit', 'uFace', 'uA', 'uDark', 'uLim', 'uBend', 'uHole', 'uV', 'uZ', 'uL', 'uB0', 'uAc', 'uBad', 'uK'] as const;
interface Prog { p: WebGLProgram; ok: boolean; u: Record<string, WebGLUniformLocation | null> }
interface Look { id: string; dark: number; lim: number; b0: number[]; ac: number[]; bad: number[]; k: Float32Array }

const rgb = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);
const lum = (h: string) => { const [r, g, b] = rgb(h).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const CONTRAST = 4.75, FADE = .5, FRAME = 1000 / 30;

/** 分兩格畫時，第一格畫下面多少：山、沙地、攤棚都在下半，比較花 */
const CUT = .45;
/** 解析度的檔位，從中間那檔起跳 */
const STEPS = [.25, .35, .5, .75, 1];
export class Backdrop {
  private gl: WebGLRenderingContext | null = null;
  private progs = new Map<string, Prog>();
  private ext: { COMPLETION_STATUS_KHR: number } | null = null;
  private cur: Look | null = null; private old: Look | null = null; private fade = 1;
  private yaw = 0; private pitch = 0; private vx = 0; private vy = 0;
  private goal = 0; private prog = 0;
  private rings: { x: number; y: number; s: number; t: number }[] = [];
  private hit = 0; private face = 1; private win = 0; private winT = 9;
  private calm = false; private paused = false; private dirty = true; private lost = false;
  private raf = 0; private last = 0; private prev = 0; private time = 40; private at = 2; private slow = 0; private count = 0;
  private w = 1; private h = 1;

  constructor(private canvas: HTMLCanvasElement) {}
  /** 開場先讓方塊出來，背景隨後才啟動；在那之前露出來的是 CSS 漸層 */
  start() {
    const canvas = this.canvas; if (this.gl) return;
    try { this.gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: 'low-power' }); } catch { /* 沒有 GL 就讓 CSS 漸層露出來 */ }
    if (!this.gl) return;
    canvas.style.opacity = '0'; this.init(); // 畫布不透明，合成少混一層；第一張畫好才由 CSS 淡入
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; canvas.style.opacity = '0'; this.progs.clear(); });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.init(); this.touch(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.touch(); });
    this.resize(); if (this.want) this.setTheme(...this.want);
  }
  private want: [string, Theme] | null = null;

  setTheme(id: string, t: Theme) {
    this.want = [id, t]; if (!this.gl || !SCENES[id] || this.cur?.id === id) return;
    const L = lum(t.soft), l2 = lum(t.ink);
    // 兩種字色取較嚴的門檻：深色主題是亮度上限，淺色主題是下限
    const lim = t.dark ? (Math.min(L, l2) + .05) / CONTRAST - .05 : Math.min(.97, (Math.max(L, l2) + .05) * CONTRAST - .05);
    if (this.cur && this.ready(this.cur.id) && (this.fade > .5 || !this.old)) this.old = this.cur;
    this.cur = { id, dark: +t.dark, lim, b0: rgb(t.bg[0]), ac: rgb(t.accent), bad: rgb(t.bad), k: new Float32Array(t.arrows.flatMap(rgb)) };
    this.fade = this.old ? 0 : 1; this.touch();
  }
  /** 弧度；正 yaw／pitch 的方向同 three 的 rotation.y／x，背景往反向退 */
  setView(yaw: number, pitch: number) { this.yaw = Math.sin(yaw); this.pitch = Math.sin(pitch); }
  setProgress(p: number) { p = Math.min(1, Math.max(0, p || 0)); if (p !== this.goal) { this.goal = p; this.touch(); } }
  pulse(kind: 'launch' | 'hit' | 'face' | 'win', strength: number, x = this.w / 2, y = this.h / 2) {
    if (!this.gl || this.calm || this.paused || this.held2) return;
    if (kind === 'launch') { this.rings.push({ x: (x - this.w / 2) / this.h, y: 1 - y / this.h, s: strength, t: 0 }); if (this.rings.length > 3) this.rings.shift(); }
    else if (kind === 'hit') this.hit = Math.max(this.hit, Math.min(1, strength));
    else if (kind === 'face') this.face = 0;
    else { this.winT = 0; this.win = Math.min(1, strength); }
  }
  setCalm(b: boolean) { this.calm = b; if (b) { this.rings = []; this.hit = 0; this.face = 1; this.winT = 9; } this.touch(); }
  setPaused(b: boolean) { this.paused = b; this.touch(); }
  /** 巢穴火環中間的暗洞：圓心高度（0 在最上面），以及打贏之後補成餘燼、不留一個黑洞 */
  setHole(y: number, open = false) { y = 1 - y; if (y === this.hole[0] && +open === this.hole[1]) return; this.hole = [y, +open]; this.touch(); }
  private hole = [.505, 0]; private at2 = [.505, 0];
  resize() {
    const c = this.canvas; if (!this.gl) return;
    this.w = c.clientWidth || innerWidth; this.h = c.clientHeight || innerHeight;
    // 大螢幕以總像素封頂
    const k = STEPS[this.at], s = Math.min(k, Math.sqrt(Math.min(6e5, 1.2e6 * k ** 2) / (this.w * this.h))), w = Math.max(2, Math.round(this.w * s)), h = Math.max(2, Math.round(this.h * s));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; const q = this.cur && !this.lost && this.ready(this.cur.id); if (q) this.draw(q); } // 改尺寸會清空畫布，立刻補一張免得閃
    this.touch();
  }

  private init() {
    const gl = this.gl!; this.job = null; this.ext = gl.getExtension('KHR_parallel_shader_compile');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
    // 拆兩格畫時暫存的那張，和把它貼上畫布的程式
    const copy = gl.createProgram()!; for (const [type, src] of [[gl.VERTEX_SHADER, 'attribute vec2 a; varying vec2 v; void main(){ v = a * .5 + .5; gl_Position = vec4(a, 0., 1.); }'], [gl.FRAGMENT_SHADER, 'precision highp float; varying vec2 v; uniform sampler2D t; void main(){ gl_FragColor = vec4(texture2D(t, v).rgb, 1.); }']] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(copy, s); }
    gl.bindAttribLocation(copy, 0, 'a'); gl.linkProgram(copy); const tex = gl.createTexture()!, fb = gl.createFramebuffer()!; gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    this.pad = { fb, tex, copy, w: 0, h: 0 };
  }
  /** 第一次用到才編譯；支援平行編譯時不卡主執行緒 */
  private ready(id: string): Prog | null {
    const gl = this.gl!; let q = this.progs.get(id);
    if (!q) {
      const p = gl.createProgram(); if (!p) return null;
      for (const [type, src] of [[gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }'], [gl.FRAGMENT_SHADER, HEAD + SCENES[id] + TAIL]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
      gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); this.progs.set(id, q = { p, ok: false, u: {} });
      if (this.ext) return null;
    }
    if (q.ok) return q;
    if (this.ext && !gl.getProgramParameter(q.p, this.ext.COMPLETION_STATUS_KHR)) return null;
    if (!gl.getProgramParameter(q.p, gl.LINK_STATUS)) {
      if (!gl.isContextLost()) { console.warn('backdrop', id, gl.getProgramInfoLog(q.p), ...(gl.getAttachedShaders(q.p) ?? []).map(s => gl.getShaderInfoLog(s))); this.gl = null; this.canvas.style.display = 'none'; }
      return null;
    }
    for (const n of U) q.u[n] = gl.getUniformLocation(q.p, n);
    q.ok = true; return q;
  }

  /** 畫到一半的那一張用到的程式。uniform 留在各自的程式裡，兩半看到的是同一瞬間 */
  private job: WebGLProgram[] | null = null;
  private pad: { fb: WebGLFramebuffer; tex: WebGLTexture; copy: WebGLProgram; w: number; h: number } | null = null;
  /** 動起來時，一張背景拆成上下兩半分在兩格算，忙的那格才不會特別重；湊齊了才一次換上去，不會看到接縫 */
  private half(q: Prog) {
    const gl = this.gl!, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, y = Math.round(h * CUT), first = !this.job;
    const d = this.pad!; if (d.w !== w || d.h !== h) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); d.w = w; d.h = h; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, d.fb); if (first) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, d.tex, 0);
    gl.viewport(0, 0, w, h); if (first) gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, first ? 0 : y, w, first ? y : h - y);
    if (first) this.job = this.layers(q); else for (const p of this.job!) { gl.useProgram(p); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (first) { gl.flush(); return; } // 現在就送出去，不然瀏覽器會把兩半湊在一起算
    this.job = null; gl.useProgram(d.copy); gl.drawArrays(gl.TRIANGLES, 0, 3); this.canvas.style.opacity = '';
  }

  /** 核心戰跟不上時停住 */
  set rest(b: boolean) { if (b !== this.held2) { this.held2 = b; this.fresh(); this.touch(); } } private held2 = false;
  private get still() { return this.calm || this.paused || this.stuck || this.held2; }
  private touch() { this.dirty = true; if (this.gl && !this.raf) { this.prev = 0; this.raf = 1; } }
  /** 由主迴圈呼叫，同一格只送一次畫面；idle 是靜止時一秒三十格 */
  tick = (now: number, idle = false) => {
    if (!this.raf) return; this.raf = 0; if (!this.gl || this.lost || document.hidden) return; // 回到前景時由 touch 重啟
    if (this.still && !this.dirty) return;
    this.raf = 1;
    if (this.prev && !this.still) { const d = now - this.prev; if (!idle || d >= 40) this.measure(d, now); } this.prev = now;
    if (this.job && !this.still) { this.half(this.progs.get(this.cur!.id)!); return; } // 上一格畫了一半，補完
    if (now - this.last < FRAME - 5 || !this.cur) return;
    const q = this.ready(this.cur.id); if (!q) return;
    const dt = Math.min(.1, (now - this.last) / 1000); this.last = now; this.step(dt); this.dirty = false; if (idle || this.still) this.draw(q); else this.half(q);
  };
  private best = 99; private was = 0; private free = 0; private hold = 0; private vain = 0; /** 升檔之後撐過幾輪；-1 是還沒升過，或已經退回去 */ private held = -1; private up = 0; private wait = 2e4; private eco = false; private stuck = false;
  /** 剛換關的三秒在準備盤面，掉格不算背景的 */
  fresh() { this.free = performance.now() + 3000; this.slow = this.count = this.was = 0; }
  /** 每 50 格看一次平均：跑得順就升一檔，變慢就退一檔、過一陣子再試；降了沒有變快代表不是背景的錯，還回去。降到底還是慢就停成靜止畫面，半分鐘後再試 */
  private measure(d: number, now: number) {
    if (d > 500 || now < this.free) return; this.slow += Math.min(d, 90); if (++this.count < 50) return; // 夾住單次的大卡頓，免得一格就拖垮平均
    if (this.held >= 0 && ++this.held > 36) { this.wait = 2e4; this.held = -1; } // 升上去撐過半分鐘，下次再慢就當成新的狀況
    const avg = this.slow / this.count, was = this.was, base = this.at <= 2; this.slow = this.count = this.was = 0; this.best = Math.min(this.best, avg);
    if (was && avg > was * .85) { this.hold = this.up = now + 6e4 * 4 ** Math.min(2, this.vain++); this.go(this.at + 1); return; }
    if (base ? avg >= 25 : avg > Math.min(18.5, this.best * 1.35 + 2) && avg > this.best * 1.1 + .4) { // 底線是 60 fps；跟這台裝置最順的時候比，才不會怪到只有 30 Hz 的螢幕
      if (base && now < this.hold) return;
      if (!this.at) { if (avg > 70) { this.stuck = true; setTimeout(() => { this.stuck = false; this.fresh(); this.touch(); }, 3e4); } return; }
      this.up = now + (base ? 1e4 : this.wait = Math.min(6e5, this.wait * 3)); if (base) this.was = avg; this.go(this.at - 1);
    } else if (now > this.up && this.at < (this.eco ? 2 : 4) && avg < Math.min(19, this.best * 1.15 + 1)) this.go(this.at + 1);
  }
  /** Boss 戰與衝刺中不往上調，調那一下會頓 */
  hush = false;
  private go(at: number) { if (at > this.at && this.hush) return; this.held = at > this.at ? 0 : -1; this.at = at; this.resize(); }
  /** 省電畫質：固定不超過一半 */
  setEco(on: boolean) { this.eco = on; if (on && this.at > 2) this.go(2); }
  /** 方塊那邊開始掉格時，先從背景讓起；有退到才回 true */
  ease() { if (this.at <= 2) return false; this.up = performance.now() + (this.wait = Math.min(9.6e5, Math.max(6e4, this.wait * 3))); this.go(2); return true; }
  private step(dt: number) {
    if (this.still) { this.fade = 1; this.old = null; this.prog = this.goal; this.at2 = [...this.hole]; if (this.calm) this.vx = this.vy = 0; return; }
    this.time += dt; const e = (r: number) => 1 - Math.exp(-dt * r);
    this.vx += (this.yaw - this.vx) * e(6); this.vy += (this.pitch - this.vy) * e(6); this.prog += (this.goal - this.prog) * e(2.2); for (const k of [0, 1]) this.at2[k] += (this.hole[k] - this.at2[k]) * e(5);
    this.fade = Math.min(1, this.fade + dt / FADE); if (this.fade >= 1) this.old = null;
    this.hit *= Math.exp(-dt * 4.5); if (this.hit < .004) this.hit = 0; this.face = Math.min(1, this.face + dt / .95); this.winT += dt;
    for (const r of this.rings) r.t += dt; this.rings = this.rings.filter(r => r.t < 2.2);
  }
  private draw(q: Prog) { const gl = this.gl!; this.job = null; gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.clear(gl.COLOR_BUFFER_BIT); this.layers(q); this.canvas.style.opacity = ''; }
  /** 換主題時兩張疊著淡過去；回傳用到的程式 */
  private layers(q: Prog) {
    const f = this.fade * this.fade * (3 - 2 * this.fade), o = this.old && this.ready(this.old.id);
    if (o && f < 1) { this.pass(o, this.old!, 1); this.pass(q, this.cur!, f); return [o.p, q.p]; }
    this.pass(q, this.cur!, 1); return [q.p];
  }
  private pass({ p, u }: Prog, l: Look, a: number) {
    const gl = this.gl!, w = this.winT, s = this.h; gl.useProgram(p);
    gl.uniform2f(u.uR, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform1f(u.uT, this.time); gl.uniform1f(u.uP, this.prog); gl.uniform1f(u.uA, a);
    gl.uniform1f(u.uW, w < 5 ? this.win * Math.min(1, w / .45) * Math.min(1, (5 - w) / 2.4) : 0); gl.uniform1f(u.uHit, this.hit); gl.uniform1f(u.uFace, this.face);
    gl.uniform2f(u.uHole, this.at2[0], this.at2[1]); gl.uniform1f(u.uDark, l.dark); gl.uniform1f(u.uLim, l.lim); gl.uniform1f(u.uBend, l.id === 'harbor' ? 1.6 : 1); gl.uniform2f(u.uV, this.vx * .035, this.vy * .025);
    // 文字區：上 104、下 122 px 全保護，含瀏海與首頁副標；橫向手機的工具列在側邊，整面保護
    if (s < 480) gl.uniform4f(u.uZ, 2, 3, 2, 3); else gl.uniform4f(u.uZ, 104 / s, 176 / s, 122 / s, 176 / s);
    const r = new Float32Array(12).fill(9); this.rings.forEach((k, i) => r.set([k.x, k.y, k.t, k.s], i * 4)); for (let i = this.rings.length; i < 3; i++) r[i * 4 + 3] = 0;
    gl.uniform4fv(u.uL, r); gl.uniform3fv(u.uB0, l.b0); gl.uniform3fv(u.uAc, l.ac); gl.uniform3fv(u.uBad, l.bad); gl.uniform3fv(u.uK, l.k);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
