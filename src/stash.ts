// 先把要下載才有的音樂一次存好：重編包二十首，加上〈臨界〉的兩個音檔。存進跟 service worker 同一個快取（tools/precache.mjs），離線時由它拿出來。
import { SONGS } from './audio.ts';
import { ARRANGED, scoreUrl, tapeUrl } from './tracks/rearrange.ts';

const CACHE = 'arrow-tracks';
/** 全部幾 MB，`npm test` 會跟檔案比對 */
export const STASH_MB = 60;
/** 離線單檔版沒有重編包，也開不了快取 */
export const canStash = ARRANGED.length > 0 && 'caches' in globalThis && location.protocol.startsWith('http');
const list = () => [...ARRANGED.flatMap(x => [tapeUrl(x), scoreUrl(x)]), ...Object.values(SONGS).flatMap(s => (s.tape ? [s.tape.back, s.tape.lead] : []))];

export class Stash {
  /** 存好幾個；-1 是還沒數過 */
  have = -1; readonly all = canStash ? list().length : 0; state: '' | 'load' | 'fail' = '';
  onStep: () => void = () => {};
  private job: AbortController | null = null;
  get done() { return this.have === this.all; }
  async count() { if (!canStash) return; try { const c = await caches.open(CACHE), hit = await Promise.all(list().map(u => c.match(u))); if (this.state !== 'load') { this.have = hit.filter(Boolean).length; this.onStep(); } } catch { this.have = 0; } }
  /** 開始或停下。同時抓三個，抓過的跳過，斷了再按就從斷的地方接 */
  async toggle() {
    if (this.job) { this.job.abort(); return; }
    const job = this.job = new AbortController(); this.state = 'load'; this.onStep();
    try {
      void navigator.storage?.persist?.().catch(() => false); // 請瀏覽器空間不夠時別先清掉這些
      const c = await caches.open(CACHE), left: string[] = []; for (const u of list()) if (!await c.match(u)) left.push(u);
      this.have = this.all - left.length; this.onStep();
      const run = async () => { for (let u = left.shift(); u; u = left.shift()) { const r = await fetch(u, { signal: job.signal, priority: 'low' }); if (!r.ok) throw r.status; await c.put(u, r); this.have++; this.onStep(); } };
      await Promise.all([run(), run(), run()]); this.state = '';
    } catch { this.state = job.signal.aborted ? '' : 'fail'; job.abort(); }
    this.job = null; void this.count(); this.onStep();
  }
  async clear() { this.job?.abort(); try { await caches.delete(CACHE); } catch { /* 沒有就算了 */ } await this.count(); }
}
