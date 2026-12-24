// 文字特效與限時通知。
//
// 同一句話在時限內再出現，不會多跳一張，而是疊成 ×N 並重新倒數；疊得越高，字的特效越強。
// 位置都是固定的：通知在工具列上方，大字在方塊上緣。

/** 疊到幾次換下一級特效 */
const STEPS = [2, 4, 7, 12];
export const heat = (n: number, steps: readonly number[] = STEPS) => steps.filter(x => n >= x).length;
interface Card { el: HTMLElement; n: number; timer: number }
export interface Say { /** 留多久，毫秒 */ ms?: number; icon?: string; cls?: string; steps?: readonly number[]; /** 疊加的時限；大字早就收了，次數還記著 */ keep?: number }

export class Callouts {
  private notes = new Map<string, Card>(); private bigs = new Map<string, { n: number; at: number }>(); private host: HTMLElement; private stage: HTMLElement;
  constructor(host: HTMLElement, stage: HTMLElement) { this.host = host; this.stage = stage; }
  /** 限時通知：一行字，底線倒數；最多同時兩句，舊的先收 */
  note(key: string, text: string, { ms = 15000, icon = '', steps, cls = '' }: Say = {}) {
    let c = this.notes.get(key); const n = (c?.n ?? 0) + 1;
    if (!c) { while (this.notes.size > 1) this.drop(this.notes.keys().next().value!); const el = document.createElement('div'); this.slide(() => this.host.append(el)); c = { el, n, timer: 0 }; this.notes.set(key, c); }
    c.n = n; const k = heat(n, steps), up = k > heat(n - 1, steps); c.el.className = `note ${cls}${n > 1 ? ' again' : ''}`;
    c.el.innerHTML = `${icon}<span class="fx${k}${up ? ' up' : ''}" data-t=""></span>${n > 1 ? `<b class="fx${k}">×${n}</b>` : ''}<i style="--ms:${ms}ms;animation-duration:${ms}ms"></i>`; const s = c.el.querySelector('span')!; s.textContent = s.dataset.t = text;
    clearTimeout(c.timer); c.timer = window.setTimeout(() => this.drop(key), ms); return n;
  }
  drop(key: string) { const c = this.notes.get(key); if (!c) return; this.notes.delete(key); clearTimeout(c.timer); c.el.classList.add('out'); setTimeout(() => this.slide(() => c.el.remove()), 260); }
  /** 多一張或少一張時，其他幾張滑到新位置，不要跳 */
  private slide(change: () => void) {
    const all = [...this.host.children] as HTMLElement[], was = all.map(e => e.getBoundingClientRect().top); change(); if (document.body.classList.contains('calm')) return;
    all.forEach((e, i) => { const d = e.isConnected ? was[i] - e.getBoundingClientRect().top : 0; if (d) e.animate([{ translate: `0 ${d}px` }, { translate: '0 0' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.3,1)' }); });
  }
  /** 大字：短暫出現，次數在 keep 之內會一直往上疊；給 n 就用外面算好的次數 */
  big(key: string, text: string, { ms = 1100, keep = 15000, steps }: Say = {}, n?: number) {
    const now = performance.now(), b = this.bigs.get(key); n ??= b && now - b.at < keep ? b.n + 1 : 1; this.bigs.set(key, { n, at: now }); const k = heat(n, steps);
    // 每次換一個新元素，動畫自然從頭播；以前靠讀 offsetWidth 重播，每打中一個音就逼瀏覽器當場排版一次
    const old = this.stage.querySelector<HTMLElement>(`.big[data-k="${key}"]`), e = document.createElement('div'); e.className = old ? 'big more' : 'big'; e.dataset.k = key; e.style.animationDuration = `${ms}ms`; e.style.setProperty('--ms', `${ms}ms`);
    e.innerHTML = `<span class="fx${k}${k > heat(n - 1, steps) && k > 3 ? ' up' : ''}" data-t=""></span>${n > 1 ? `<b class="fx${k}">×${n}</b>` : ''}`; const s = e.querySelector('span')!; s.textContent = s.dataset.t = text;
    this.stage.querySelectorAll('.big').forEach(x => x.remove()); this.stage.append(e); setTimeout(() => e.remove(), ms); return n;
  }
  /** 收掉畫面上的大字，次數留著 */
  hush() { this.stage.querySelectorAll('.big').forEach(x => x.remove()); }
  reset(key?: string) { if (key) { this.bigs.delete(key); return; } this.bigs.clear(); for (const k of [...this.notes.keys()]) this.drop(k); this.stage.querySelectorAll('.big').forEach(x => x.remove()); }
}

/** 血條碎裂：沿著那一段灑出三角碎片，往外飛、往下掉。只動 transform 與 opacity */
export function burst(box: DOMRect, color: string, host: HTMLElement, n = 22) {
  for (let k = 0; k < n; k++) {
    const e = document.createElement('i'), w = 7 + Math.random() * 13, x = box.left + box.width * (k + Math.random()) / n, y = box.top + box.height * Math.random(), a = -Math.PI / 2 + (x - box.left - box.width / 2) / box.width * 2.2 + (Math.random() - 0.5) * 0.8, v = 50 + Math.random() * 130, dx = Math.cos(a) * v, dy = Math.sin(a) * v * 0.6, s = (Math.random() - 0.5) * 900;
    e.className = 'shard'; e.style.cssText = `left:${x - w / 2}px;top:${y - w / 2}px;width:${w}px;height:${w}px;background:${k % 4 ? color : '#fff'};clip-path:polygon(${Math.random() * 40}% 0,100% ${30 + Math.random() * 40}%,${Math.random() * 50}% 100%)`; host.append(e);
    e.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx * 0.8}px,${dy}px) rotate(${s * 0.5}deg)`, opacity: 1, offset: 0.4, easing: 'ease-in' }, { transform: `translate(${dx * 1.25}px,${dy + 150}px) rotate(${s}deg) scale(.5)`, opacity: 0 }], { duration: 620 + Math.random() * 380, easing: 'cubic-bezier(.1,.8,.4,1)' }).onfinish = () => e.remove();
  }
}
