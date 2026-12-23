// Android：navigator.vibrate，可做出不同節奏。
// iOS Safari 沒有 Vibration API；17.4 起 <input type="checkbox" switch> 切換時系統會給一下觸感，
// 26.5 之後只認「真實手指點擊」，用程式 .click() 無效。所以畫布直接放在該 switch 的 <label> 裡：
// 點中箭 → 瀏覽器原生切換 switch → 觸感；沒點中時由 click handler preventDefault 取消。

const can = typeof navigator !== 'undefined' && 'vibrate' in navigator;
const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
export const hapticKind: 'full' | 'tick' | 'none' =
  can && coarse ? 'full' : typeof HTMLInputElement !== 'undefined' && 'switch' in HTMLInputElement.prototype && coarse ? 'tick' : 'none';

export const haptics = {
  on: true,
  buzz(p: number | number[]) { if (this.on && can) try { navigator.vibrate(p); } catch { /* 部分 WebView 會丟錯 */ } },
  peek() { this.buzz(6); },
  fly(combo: number) { this.buzz(combo >= 6 ? [14, 26, 20] : combo >= 3 ? [12, 24, 12] : 14); },
  hit() { this.buzz([38, 34, 62]); },
  locked() { this.buzz([9, 40, 9]); },
  unlock() { this.buzz([10, 36, 10, 36, 22]); },
  star() { this.buzz(18); },
  face() { this.buzz([16, 30, 26]); },
  burn() { this.buzz([24, 30, 24, 30, 50]); },
  win() { this.buzz([22, 60, 22, 60, 22, 70, 90]); },
  lose() { this.buzz([70, 60, 120]); },
};
