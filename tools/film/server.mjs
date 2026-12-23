// 錄影用的開發伺服器：關掉熱更新，錄到一半改檔案也不會把頁面重新整理。
import { createServer } from 'vite';
export async function serve(port = 0) {
  const s = await createServer({ server: { host: '127.0.0.1', port: port || 5321, strictPort: !!port, hmr: false, watch: null }, logLevel: 'error', clearScreen: false });
  await s.listen(); return { url: `http://127.0.0.1:${s.httpServer.address().port}/`, close: () => s.close() };
}
if (process.argv[2] === 'run') console.log((await serve(+process.argv[3] || 0)).url);
