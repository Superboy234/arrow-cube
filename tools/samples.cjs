// 產生 src/samples/*.mp3：每種樂器一個檔，音符依序放在等長的格子裡（順序與音高寫在 src/audio.ts 的 BANKS）。
// 用法：node tools/samples.cjs <素材資料夾>，需要 ffmpeg。素材資料夾內放解開的 npm 套件：
//   minicut1/ = @minicut/music-samples-1、minicut2/ = @minicut/music-samples-2（VSCO 2 CE，CC0）
//   guitar/ = tonejs-instrument-guitar-nylon-mp3（tonejs-instruments，CC BY 3.0）
// 卡林巴、電鋼琴、鐵琴、貝斯沒有合適的公版錄音，由泛音模型算出。
const { execFileSync } = require('node:child_process'), { readdirSync, mkdirSync } = require('node:fs'), { join } = require('node:path');
const SR = 44100, src = process.argv[2], out = join(__dirname, '../src/samples');
if (!src) { console.error('缺素材資料夾'); process.exit(1); }
mkdirSync(out, { recursive: true });
const hz = m => 440 * 2 ** ((m - 69) / 12);
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const partial = (a, f, v, tau) => { const w = 2 * Math.PI * f / SR, k = Math.exp(-1 / (tau * SR)); let e = v; for (let i = 0; i < a.length && e > 1e-6; i++) { a[i] += Math.sin(w * i) * e; e *= k; } };
const thump = (a, v, ms, cut) => { let l = 0, l2 = 0; const n = ms * SR / 1000, k = 1 - Math.exp(-2 * Math.PI * cut / SR); for (let i = 0; i < n * 5; i++) { l += (rnd() * 2 - 1 - l) * k; l2 += (l - l2) * k; a[i] += l2 * v * Math.exp(-i / n) * Math.min(1, i / 60); } };
const MODEL = {
  kalimba(a, f, m) { const L = 0.62 * 2 ** ((72 - m) / 26); partial(a, f, 0.62, L); partial(a, f * 1.002, 0.1, L * 1.3); partial(a, f * 2, 0.05, L * 0.3); partial(a, f * 2.92, 0.05, 0.08); if (f * 5.4 < 9000) partial(a, f * 5.4, 0.045, 0.045); thump(a, 0.45, 5, 900); },
  rhodes(a, f, m) { const L = 1.7 * 2 ** ((60 - m) / 30); partial(a, f, 0.5, L); partial(a, f * 1.0007, 0.13, L); partial(a, f * 2.001, 0.13, L * 0.45); partial(a, f * 3.002, 0.045, L * 0.25); partial(a, f * 7.1, 0.022 * Math.min(1, 500 / f), 0.07); thump(a, 0.2, 5, 600); },
  vibes(a, f) { partial(a, f, 0.6, 1.25); partial(a, f * 3.99, 0.05, 0.22); if (f * 9.9 < 8000) partial(a, f * 9.9, 0.01, 0.05); thump(a, 0.25, 5, 700); for (let i = 0; i < a.length; i++) a[i] *= 1 - 0.13 * (1 - Math.cos(2 * Math.PI * 4.6 * i / SR)); },
  bass(a, f) { partial(a, f, 0.62, 0.85); partial(a, f * 2.002, 0.26, 0.5); partial(a, f * 3.005, 0.11, 0.26); partial(a, f * 4.01, 0.05, 0.14); thump(a, 0.4, 10, 350); },
};
const decode = (file, af) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-af', af, '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-'], { maxBuffer: 1 << 28 }); return new Float32Array(b.buffer, b.byteOffset, b.length / 4); };
const pick = (dir, re) => { const f = readdirSync(dir).find(x => re.test(x)); if (!f) throw Error(`找不到 ${re}`); return join(dir, f); };
const V = 'package/VSCO-2-CE/', cello = join(src, 'minicut2', V, 'Strings/Cello Section/susvib'), guitar = join(src, 'guitar/package');
const keys = i => { const re = new RegExp(`dyn2_rr1_0${String(i).padStart(2, '0')}\\.wav$`); try { return pick(join(src, 'minicut1', V, 'Keys/Upright Piano'), re); } catch { return pick(join(src, 'minicut2', V, 'Keys/Upright Piano'), re); } };
/** 樂器 → [每格秒數, 起音淡入秒數, 濾波, 來源清單] */
const JOBS = {
  piano: [3.2, 0.002, 'lowpass=f=5200:p=1', [45, 49, 53, 57, 61, 65, 69, 73, 77, 81, 85].map(m => keys((m - 21) / 2))],
  guitar: [2.4, 0.002, 'lowpass=f=6000:p=1', ['A2', 'Cs3', 'Fs3', 'B3', 'Ds4', 'Gs4', 'Cs5', 'E5', 'G5'].map(n => join(guitar, n + '.mp3'))],
  strings: [5.2, 0.25, 'lowpass=f=4500:p=1', ['D2', 'F2', 'A2', 'C3', 'E3', 'G3', 'B3'].map(n => pick(cello, new RegExp(`susvib_${n}_v1_1`)))],
  kalimba: [1.8, 0.003, '', [53, 57, 61, 65, 69, 73, 77, 81, 85, 89]],
  rhodes: [2.6, 0.005, '', [52, 57, 62, 67, 72, 77, 82]],
  vibes: [2.8, 0.004, '', [68, 73, 78, 83, 88]],
  bass: [2.2, 0.009, '', [33, 38, 43, 48]],
};
for (const [name, [len, atk, af, list]] of Object.entries(JOBS)) {
  const N = Math.round(len * SR), lead = Math.round(0.06 * SR), all = new Float32Array(N * list.length);
  list.forEach((from, j) => {
    const n = N - lead - 400; let a = new Float32Array(n);
    if (typeof from === 'number') MODEL[name](a, hz(from), from);
    else {
      const d = decode(from, af); let pk = 0; for (const v of d) pk = Math.max(pk, Math.abs(v));
      let on = 0; while (Math.abs(d[on]) < pk * 0.03) on++; on = Math.max(0, on - 60);
      a.set(d.subarray(on, on + n));
    }
    // 各音等響：以前半秒（弦樂用中段）的能量對齊
    const f = name === 'strings' ? SR : 0, z = f + (name === 'strings' ? SR * 2 : SR >> 1); let e = 0; for (let i = f; i < z; i++) e += a[i] * a[i];
    const g = 0.13 / Math.sqrt(e / (z - f)), up = atk * SR, dn = 0.35 * SR;
    for (let i = 0; i < n; i++) all[j * N + lead + i] = a[i] * g * Math.min(1, i / up) * Math.min(1, (n - i) / dn);
  });
  let pk = 0; for (const v of all) pk = Math.max(pk, Math.abs(v)); const k = Math.min(1, 0.9 / pk); for (let i = 0; i < all.length; i++) all[i] *= k;
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', name === 'piano' || name === 'guitar' ? '96k' : '64k', join(out, name + '.mp3')], { input: Buffer.from(all.buffer) });
  console.log(name, list.length, '音', (N * list.length / SR).toFixed(1) + 's', '增益', k.toFixed(2));
}
