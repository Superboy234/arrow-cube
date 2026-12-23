// 出題：先在背景執行緒把接下來會玩到的關卡備好，按下去就能直接開始，不會頓一下。
// 沒備到的、或瀏覽器不給背景執行緒，就照舊當場出題，結果一模一樣。
import { generate, type Level, type Spec } from './core/gen.ts';
import Maker from './maker.worker.ts?worker&inline';

/** 留著最近幾關：重來同一關也不必重出 */
const KEEP = 6, ready = new Map<string, Level>(), asked = new Set<string>();
let worker: Worker | null | undefined;
const keyOf = (s: Spec) => JSON.stringify(s);
const keep = (key: string, l: Level) => { ready.delete(key); ready.set(key, l); while (ready.size > KEEP) ready.delete(ready.keys().next().value!); };

function open() {
  try {
    worker = new Maker();
    worker.onmessage = (e: MessageEvent<{ key: string; level: Level | null }>) => { asked.delete(e.data.key); if (e.data.level) keep(e.data.key, e.data.level); };
    worker.onerror = () => { worker = null; asked.clear(); };
  } catch { worker = null; }
}
/** 先備一關 */
export function prepare(s: Spec) {
  const key = keyOf(s); if (ready.has(key) || asked.has(key)) return;
  if (worker === undefined) open();
  if (worker) { asked.add(key); worker.postMessage({ key, spec: s }); }
}
/** 拿來玩 */
export function take(s: Spec): Level { const key = keyOf(s), l = ready.get(key) ?? generate(s); keep(key, l); return l; }
export const isReady = (s: Spec) => ready.has(keyOf(s));
