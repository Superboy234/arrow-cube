/**
 * 譜面時鐘：用畫面時鐘走，再慢慢對準聽到的位置。
 * 音訊時鐘一塊一塊跳，輸出延遲也會忽大忽小，機器一忙差得更多；直接跟著它，整張譜會瞬移。
 * 所以先取最近幾次的中位數，再用有上限的速度追：最多快慢一成五，眼睛看得出在趕，但不會跳。
 */
const KEEP = 9, RATE = 0.15, FAR = 0.3, STAY = 0.35;
export class Follow {
  /** 譜面秒數 = 畫面時鐘 + base */ base = 0; synced = false;
  private seen: number[] = []; private last = 0; private far = 0;
  reset() { this.synced = false; this.seen = []; this.far = 0; }
  /** heard：現在聽到第幾秒；asked：問的那一刻；perf：這一格的時間。三個都是秒。忙的時候一格裡問得早晚差很多，要跟問的那一刻比 */
  step(heard: number, asked: number, perf: number) {
    const want = heard - asked, dt = Math.min(0.1, Math.max(0, perf - this.last)); this.last = perf;
    if (!this.synced) { this.synced = true; this.seen = [want]; this.far = 0; this.base = want; return perf + want; }
    this.seen.push(want); if (this.seen.length > KEEP) this.seen.shift();
    const off = [...this.seen].sort((a, b) => a - b)[this.seen.length >> 1] - this.base;
    // 真的換了位置（切回分頁、歌重來）才跳過去：要一直差很多，不是閃一下
    this.far = Math.abs(off) > FAR ? this.far + dt : 0; if (this.far > STAY) { this.base += off; this.far = 0; return perf + this.base; }
    const max = RATE * dt; this.base += Math.max(-max, Math.min(max, off * (1 - Math.exp(-dt * 5)))); return perf + this.base;
  }
}
