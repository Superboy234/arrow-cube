// Android：navigator.vibrate，可做出不同節奏。
// iOS Safari 沒有 Vibration API；17.4 起 <input type="checkbox" switch> 切換時系統會給一下觸感，
// 26.5 之後只認「真實手指點擊」，用程式 .click() 無效。所以畫布直接放在該 switch 的 <label> 裡：
// 點中箭 → 瀏覽器原生切換 switch → 觸感；沒點中時由 click handler preventDefault 取消。

/** iOS 的下載版：外殼 App 提供的震動 */
type Native = { postMessage(p: number[]): void };
const native = typeof window === 'undefined' ? undefined : (window as unknown as { webkit?: { messageHandlers?: { haptic?: Native } } }).webkit?.messageHandlers?.haptic;
const can = !!native || typeof navigator !== 'undefined' && 'vibrate' in navigator;
const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
export const hapticKind: 'full' | 'tick' | 'none' =
  can && coarse ? 'full' : typeof HTMLInputElement !== 'undefined' && 'switch' in HTMLInputElement.prototype && coarse ? 'tick' : 'none';

/** 目前這串震動到什麼時候結束 */
let until = 0;
export const haptics = {
  on: true,
  buzz(p: number | number[]) { until = performance.now() + [p].flat().reduce((a, b) => a + b, 0); if (this.on && can) try { if (native) native.postMessage([p].flat()); else navigator.vibrate(p); } catch { /* 部分 WebView 會丟錯 */ } },
  // 很多手機的馬達要十幾毫秒才轉得起來，太短的一下等於沒有
  peek() { this.buzz(14); },
  fly(combo: number) { this.buzz(combo >= 6 ? [22, 24, 30] : combo >= 3 ? [20, 24, 20] : 22); },
  /** 箭離開盤面：很輕的一下；新的震動會切斷舊的，前一串還沒結束就讓它 */
  exit() { if (performance.now() > until) this.buzz(16); },
  hit() { this.buzz([38, 34, 62]); },
  smash() { this.buzz([48, 22, 80]); },
  /** 核心戰：每種手勢一種震法，完美的那一下比較長 */
  strike(part: 'tap' | 'swipe' | 'hold' | 'bend' | 'twin', perfect: boolean) { this.buzz(part === 'twin' ? [34, 18, 46] : part === 'swipe' ? (perfect ? [16, 14, 34] : [14, 14, 18]) : part === 'bend' ? 20 : part === 'hold' ? 40 : perfect ? 30 : 18); },
  miss() { this.buzz([12, 22, 12]); },
  /** 開打前的預備拍 */
  count() { this.buzz(24); },
  locked() { this.buzz([18, 36, 18]); },
  unlock() { this.buzz([18, 32, 18, 32, 32]); },
  star() { this.buzz(26); },
  face() { this.buzz([26, 28, 40]); },
  win() { this.buzz([22, 60, 22, 60, 22, 70, 90]); },
  lose() { this.buzz([70, 60, 120]); },
};
