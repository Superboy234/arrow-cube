// 線框幾何背景與兩種極簡背景。只用 SVG 與 CSS 的 transform 動畫，交給合成器處理，不佔主執行緒。
import type { Theme } from '../themes.ts';

export const WALLS = ['geo', 'scene', 'dots', 'halo', 'off'] as const;
export type Wall = (typeof WALLS)[number];

/** 正多邊形頂點 */
const poly = (n: number, r: number, turn = -90) => Array.from({ length: n }, (_, i) => { const a = (turn + (i * 360) / n) * Math.PI / 180; return `${(100 + r * Math.cos(a)).toFixed(1)},${(100 + r * Math.sin(a)).toFixed(1)}`; }).join(' ');
const P = (pts: string, c: string, more = '') => `<polygon points="${pts}" class="${c}" ${more}/>`;
const cube = (r: number) => { const h = r * 0.866; return P(poly(6, r), 'a f') + `<path class="a" d="M${100 - h} ${100 - r / 2}L100 100L${100 + h} ${100 - r / 2}M100 100V${100 + r}"/>`; };
/** 每個 200×200。a／b／c 三種線色，f 帶淡填色，d 虛線 */
const SHAPES = [
  cube(84) + P(poly(6, 56), 'b d'),
  P(poly(3, 78), 'c f') + '<circle cx="100" cy="100" r="92" class="b d"/><circle cx="100" cy="100" r="40" class="a d"/>',
  P(poly(4, 82), 'c f') + P(poly(4, 54), 'a f'),
  // 遊戲自己的箭
  '<path class="a" d="M36 150V92a24 24 0 0 1 24-24h84M116 38l32 30-32 30"/><circle cx="36" cy="150" r="5" class="b s"/>',
  P(poly(3, 84), 'b f') + P(poly(3, 50), 'a d'),
  '<rect x="42" y="42" width="116" height="116" rx="14" class="b f"/><rect x="42" y="42" width="116" height="116" rx="14" class="a" transform="rotate(45 100 100)"/><circle cx="100" cy="100" r="24" class="c"/>',
  P(poly(8, 80, 22.5), 'b f') + P(poly(4, 52), 'a'),
  '<circle cx="100" cy="100" r="82" class="a d"/><circle cx="100" cy="100" r="52" class="c f"/><path class="b d" d="M18 100H182M100 18V182"/>',
  cube(66),
  P(poly(5, 78), 'a f') + P(poly(5, 48), 'c'),
];
/** 位置刻意繞開中央，方塊後面不放形狀，免得跟箭混在一起：[形狀, x%, y%, 大小, 動作, 秒] */
const PLACE: [number, number, number, number, string, number][] = [
  [0, 12, 11, 170, 'a', 34], [1, 90, 13, 190, 'spin', 60], [2, 3, 37, 130, 'b', 40], [3, 55, 20, 96, 'c', 36], [4, 98, 42, 140, 'c', 44],
  [5, 8, 84, 160, 'spin', 72], [6, 96, 73, 140, 'b', 46], [7, 60, 90, 170, 'spin', 80], [8, 30, 71, 96, 'c', 38], [9, 34, 97, 110, 'a', 42],
];

export class Geo {
  private el = document.createElement('div');
  constructor(host: HTMLElement) {
    this.el.className = 'geo'; host.append(this.el);
  }
  set(wall: Wall, t: Theme) {
    const s = this.el.style;
    // 主題的強調色加兩支箭色當線色，往底色靠一點，永遠比真正的箭安靜
    s.setProperty('--ga', t.dark ? t.accent : t.arrows[2]); s.setProperty('--gb', t.dark ? t.arrows[1] : t.arrows[3]); s.setProperty('--gc', t.dark ? t.arrows[4] : t.arrows[4]);
    this.el.classList.toggle('light', !t.dark);
    if (this.el.dataset.w === wall) return;
    this.el.dataset.w = wall;
    this.el.innerHTML = wall === 'geo'
      ? `<svg class="grid"><defs><pattern id="iso" width="72" height="72" patternUnits="userSpaceOnUse"><path class="a" d="M36 0L72 36L36 72L0 36Z"/><path class="b d" d="M0 0L72 72M72 0L0 72"/><circle cx="36" cy="36" r="1.500" class="c s"/></pattern></defs><rect width="100%" height="100%" fill="url(#iso)"/></svg>`.replace('1.500', '1.5')
        + PLACE.map(([k, x, y, w, m, d], i) => `<svg class="shape m-${m}" viewBox="0 0 200 200" style="left:${x}%;top:${y}%;width:${w}px;height:${w}px;margin:${-w / 2}px;animation-duration:${d}s;animation-delay:${-i * 7}s">${SHAPES[k]}</svg>`).join('')
      : wall === 'dots' || wall === 'halo' ? '<i></i>' : '';
  }
  /** 隨方塊視角輕輕反向移動 */
  setView(yaw: number, pitch: number) { this.el.style.transform = `translate3d(${(-Math.sin(yaw) * 14).toFixed(1)}px,${(Math.sin(pitch) * 10).toFixed(1)}px,0)`; }
  setProgress(p: number) { this.el.style.setProperty('--p', p.toFixed(3)); }
}
