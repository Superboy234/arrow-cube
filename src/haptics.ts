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
  peek() { this.buzz(6); },
  fly(combo: number) { this.buzz(combo >= 6 ? [14, 26, 20] : combo >= 3 ? [12, 24, 12] : 14); },
  /** 箭離開盤面：很輕的一下；新的震動會切斷舊的，前一串還沒結束就讓它 */
  exit() { if (performance.now() > until) this.buzz(8); },
  hit() { this.buzz([38, 34, 62]); },
  smash() { this.buzz([48, 22, 80]); },
  locked() { this.buzz([9, 40, 9]); },
  unlock() { this.buzz([10, 36, 10, 36, 22]); },
  star() { this.buzz(18); },
  face() { this.buzz([16, 30, 26]); },
  win() { this.buzz([22, 60, 22, 60, 22, 70, 90]); },
  lose() { this.buzz([70, 60, 120]); },
};
