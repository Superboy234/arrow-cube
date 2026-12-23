import { generate, type Spec } from './core/gen.ts';
const port = self as unknown as { onmessage: (e: MessageEvent<{ key: string; spec: Spec }>) => void; postMessage(m: unknown): void };
port.onmessage = ({ data: { key, spec } }) => { let level = null; try { level = generate(spec); } catch { /* 交給主執行緒當場再出 */ } port.postMessage({ key, level }); };
