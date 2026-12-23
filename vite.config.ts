import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** 樣式直接寫進 HTML：少等一趟網路，第一個畫面就能出來 */
const inlineCss = (): Plugin => ({
  name: 'inline-css', enforce: 'post',
  transformIndexHtml: { order: 'post', handler: (html, { bundle }) => html.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/g, (all, f: string) => {
    const a = bundle?.[f]; if (a?.type !== 'asset') return all;
    delete bundle![f];
    return `<style>${String(a.source).trim().replace(/url\((["']?)(?!data:|#)(?:\.\/)?/g, 'url($1./assets/')}</style>`;
  }) },
});

/**
 * 拿掉執行時用不到的文字。
 * three 內建材質的著色器有 150 KB，這裡全是自寫的 ShaderMaterial，只留輸出色彩空間那兩段；要用內建材質得先拿掉這段。
 * 自己的著色器寫在樣板字串裡，壓縮工具不會動，註解與縮排在這裡清。
 */
const slim = (): Plugin => ({
  name: 'slim', apply: 'build', enforce: 'pre',
  transform(code, id) {
    if (/\/src\/render\/\w+\.ts$/.test(id)) return { code: code.replace(/(?<!:)\/\/[^\n]*/g, '').replace(/\n[ \t]+/g, '\n'), map: null };
    if (!/three\.module\.js$/.test(id)) return;
    let n = 0; const out = code.replace(/^var (\w+(?:\$\d+)?) = "(?:[^"\\]|\\.)*";$/gm, (all, k: string) => (/^colorspace_/.test(k) ? all : (n++, `var ${k} = "";`)));
    if (n < 80) this.error(`three.js 的著色器只認出 ${n} 段，寫法可能改過`);
    return { code: out, map: null };
  },
});

/** 介面用到的字都要在字型裡；改了文案忘記跑 tools/font.py 就讓建置失敗 */
const fontCheck = (): Plugin => ({
  name: 'font-check', apply: 'build',
  generateBundle(_, bundle) {
    const have = readFileSync('src/font.css', 'utf8').match(/收錄：(.*?) \*\//)![1], text = Object.values(bundle).map(f => (f.type === 'chunk' ? f.code : '')).join('');
    const miss = [...new Set(text.match(/[\u3000-\u9fff\uff00-\uffef]/g))].filter(c => !have.includes(c));
    if (miss.length) this.error(`字型少了「${miss.join('')}」，先跑 python3 tools/font.py`);
  },
});

/** 離線版沒有檔案可以預先下載；留著那行，字型就會被分出去、併不進樣式 */
const noPreload = (): Plugin => ({ name: 'no-preload', transformIndexHtml: { order: 'pre', handler: html => html.replace(/<link rel="preload"[^>]*>\n?/g, '') } });

/** 離線單檔版不帶重編包（五十幾 MB）：整張清單換成空的，選單就不會出現 */
const noTapes = (): Plugin => ({ name: 'no-tapes', enforce: 'pre', load: id => (/\/src\/tracks\/rearrange\.ts$/.test(id) ? `export const ARRANGED = [], tapeUrl = () => '', scoreUrl = () => '';` : null) });
/** 重編包放在自己的資料夾，service worker 才認得出來；樂譜再小也不併進程式 */
const tapes = /(?:deliver|tracks)[\\/]rearrange[\\/]/;

// offline：音色與字型全部塞進程式，再由 tools/offline.mjs 併成一個 HTML
export default defineConfig(({ mode }) => mode === 'offline'
  ? { base: './', plugins: [noTapes(), slim(), fontCheck(), noPreload()], publicDir: false, build: { outDir: 'dist-offline', target: 'es2022', assetsInlineLimit: 1e8, chunkSizeWarningLimit: 1e5 } }
  : { base: './', plugins: [slim(), fontCheck(), inlineCss()], build: { target: 'es2022', chunkSizeWarningLimit: 900, assetsInlineLimit: f => (tapes.test(f) ? false : undefined), rollupOptions: { output: { assetFileNames: a => (a.originalFileNames.some(f => tapes.test(f)) ? 'assets/rearrange/[name]-[hash][extname]' : 'assets/[name]-[hash][extname]') } } } });
