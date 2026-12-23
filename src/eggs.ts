// 彩蛋：稀客、下雪、轉暈、標題的箭。只有外觀與聲音，不影響解題。清單見 HANDOFF.md。
import { THEMES } from './themes.ts';

/** 每局遇到的機率 */
export const GOLD_ODDS = 0.04, GUEST_ODDS = 0.06;

const bird = (x: number, y: number, k: number) => `<path class="l" d="M${x - 11 * k} ${y - 5 * k}Q${x - 4 * k} ${y - 8 * k} ${x} ${y}Q${x + 4 * k} ${y - 8 * k} ${x + 11 * k} ${y - 5 * k}"/>`;
/** 每個主題一位，順序同 THEMES：鯨魚、熱氣球、雁群、紙鶴、天燈 */
const GUESTS = [
  '<g transform="matrix(-1 0 0 1 128 4)"><path class="f" d="M6 44C8 22 32 13 56 17C78 21 88 36 99 33C101 25 97 19 90 15C101 14 108 20 110 27C114 20 120 18 127 20C123 30 116 40 106 44C95 60 70 66 43 64C21 62 6 56 6 44Z"/><path class="h" d="M12 52C28 58 48 58 62 52M44 54C46 62 52 68 60 68"/><circle class="e" cx="25" cy="41" r="2.6"/><path class="l" d="M40 9C40 3 36 0 31 1M40 9C40 3 44 0 49 1"/></g>',
  '<path class="f" d="M64 4C44 4 32 17 32 33C32 47 48 55 55 62H73C80 55 96 47 96 33C96 17 84 4 64 4Z"/><path class="h" d="M64 4C54 14 52 44 60 62M64 4C74 14 76 44 68 62"/><path class="l" d="M56 63L59 72M72 63L69 72"/><rect class="f" x="57" y="71" width="14" height="9" rx="2.5"/>',
  bird(100, 34, 1) + bird(80, 22, 0.85) + bird(78, 48, 0.85) + bird(58, 13, 0.72) + bird(55, 60, 0.72) + bird(36, 6, 0.6),
  '<path class="f" d="M62 48L26 8L78 34Z"/><path class="f" opacity=".75" d="M62 48L58 4L82 36Z"/><path class="f" d="M46 58L78 34L88 50L66 62Z"/><path class="f" d="M80 38L104 16L118 22L105 21L88 50Z"/><path class="f" d="M50 57L12 44L58 50Z"/>',
  '<path class="glow" d="M64 40m-38 0a38 38 0 1 0 76 0a38 38 0 1 0-76 0"/><path class="f" d="M46 14Q64 4 82 14L88 62Q64 70 40 62Z"/><path class="h" d="M56 10L53 65M72 10L75 65"/><ellipse class="e" cx="64" cy="60" rx="7" ry="4"/>',
];

export class Guest {
  private el: HTMLElement | null = null;
  private timer = 0;
  /** 目前這位的編號，-1 為沒有 */
  who = -1;
  constructor(private host: HTMLElement) {}
  /** 過一會兒路過 */
  invite(theme: string, wait = 5000 + Math.random() * 9000) {
    this.leave();
    this.timer = window.setTimeout(() => {
      this.who = Math.max(0, THEMES.findIndex(t => t.id === theme));
      const e = this.el = document.createElement('div'); e.className = 'guest';
      e.innerHTML = `<svg viewBox="0 0 128 84">${GUESTS[this.who]}</svg>`;
      e.addEventListener('animationend', ev => { if (ev.target === e) this.leave(); });
      this.host.append(e);
    }, wait);
  }
  leave() { clearTimeout(this.timer); this.el?.remove(); this.el = null; this.who = -1; }
  /** 點到了就打招呼，回傳編號 */
  hit(x: number, y: number): number {
    const r = this.el?.firstElementChild?.getBoundingClientRect(), pad = 14;
    if (!r || x < r.left - pad || x > r.right + pad || y < r.top - pad || y > r.bottom + pad) return -1;
    const e = this.el!, who = this.who; this.el = null; this.who = -1;
    e.classList.add('hi'); setTimeout(() => e.remove(), 1500);
    return who;
  }
}

/** 平安夜與聖誕節下雪 */
export function snow(host: HTMLElement, on = true, d = new Date()) {
  host.querySelector('.snow')?.remove();
  if (!on || d.getMonth() !== 11 || (d.getDate() !== 24 && d.getDate() !== 25)) return;
  const e = document.createElement('div'); e.className = 'snow';
  e.innerHTML = Array.from({ length: 28 }, (_, i) => `<i style="left:${(i * 37) % 100}%;--s:${3 + (i * 7) % 5}px;--x:${((i * 13) % 9 - 4) * 9}px;animation-duration:${9 + (i * 5) % 8}s;animation-delay:${-(i * 2.7) % 17}s"></i>`).join('');
  host.append(e);
}

/** 短時間內轉太多圈 */
export class Dizzy {
  private sum = 0; private yaw = NaN;
  reset() { this.sum = 0; this.yaw = NaN; }
  turn(yaw: number, dt: number): boolean {
    this.sum = this.sum * Math.exp(-dt / 4) + (Number.isNaN(this.yaw) ? 0 : Math.abs(yaw - this.yaw)); this.yaw = yaw;
    if (this.sum < 16) return false;
    this.sum = -30; return true;
  }
}

/** 睡在選單後面的那支箭 */
const SLEEPER = '<path class="f" d="M64 8C67 8 69 9 71 12L99 44C103 49 100 54 94 54H80V84H48V54H34C28 54 25 49 29 44L57 12C59 9 61 8 64 8Z"/><path class="h" d="M50 41Q54 45 58 41M70 41Q74 45 78 41"/><circle class="e" cx="54" cy="40" r="3.6"/><circle class="e" cx="74" cy="40" r="3.6"/>';
/** 首頁選單往下拉，後面躲著誰。第一次是那支箭，之後輪到稀客 */
export class Den {
  private nav: HTMLElement | null = null; private el: HTMLElement | null = null; private id = -1; private y0 = 0; private x0 = 0; private n = 0;
  /** 正在拉、剛拉完：這一下不算按到按鈕 */
  pulled = false;
  constructor(ui: HTMLElement, private io: { wake(): void; leave(n: number): void }) {
    ui.addEventListener('pointerdown', e => {
      const nav = (e.target as HTMLElement).closest<HTMLElement>('.home nav'); this.pulled = false; if (!nav || this.id >= 0 || (e.pointerType === 'mouse' && e.button)) return;
      this.nav = nav; this.id = e.pointerId; this.y0 = e.clientY; this.x0 = e.clientX;
    });
    addEventListener('pointermove', e => { if (e.pointerId === this.id) this.pull(e.clientX - this.x0, e.clientY - this.y0); });
    for (const k of ['pointerup', 'pointercancel']) addEventListener(k, e => { if ((e as PointerEvent).pointerId === this.id) this.drop(); });
    ui.addEventListener('click', e => { if (!this.pulled) return; this.pulled = false; e.stopImmediatePropagation(); e.preventDefault(); }, true);
  }
  private pull(dx: number, dy: number) {
    const nav = this.nav!; if (!this.pulled && (dy < 12 || dy < Math.abs(dx))) return;
    if (!nav.isConnected) { this.id = -1; return; }
    if (!this.el?.isConnected) {
      this.el = document.createElement('div'); this.el.className = 'den'; this.el.setAttribute('aria-hidden', 'true');
      this.el.innerHTML = `<svg viewBox="0 0 128 84">${this.n ? GUESTS[(this.n - 1) % GUESTS.length] : SLEEPER}</svg>`; nav.prepend(this.el);
    }
    this.pulled = true; nav.classList.add('pull'); const y = 120 * (1 - Math.exp(-Math.max(0, dy - 12) / 110)); nav.style.setProperty('--y', `${y.toFixed(1)}px`);
    const up = y > 78; if (up && !this.el.classList.contains('up')) this.io.wake(); this.el.classList.toggle('up', up);
  }
  private drop() {
    this.id = -1; const nav = this.nav, e = this.el; if (!this.pulled || !nav) return;
    setTimeout(() => (this.pulled = false), 60); nav.classList.remove('pull'); nav.style.setProperty('--y', '0px'); this.el = null; if (!e) return;
    if (!e.classList.contains('up')) { setTimeout(() => e.remove(), 320); return; }
    // 被發現了：跳起來飛走
    e.classList.add('off'); setTimeout(() => e.remove(), 1500); this.io.leave(this.n++);
  }
}
