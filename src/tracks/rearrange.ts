// 重編包的音檔與樂譜在哪。點到或輪到才下載，不進預先快取；離線單檔版整包不帶（vite.config.ts 的 noTapes 會換成空的）。
// 音檔只有 studio/deliver/rearrange 那一份，建置時才複製出去。
export const ARRANGED: readonly string[] = ['noon', 'soda', 'prism', 'edge', 'pixel', 'plane', 'skyline', 'drive', 'rain', 'shore', 'bazaar', 'wheat', 'orbit', 'boss', 'whitenight', 'overload', 'lantern', 'abyss', 'circuit', 'comet'];
export const tapeUrl = (id: string) => new URL(`../../studio/deliver/rearrange/${id}.mp3`, import.meta.url).href;
export const scoreUrl = (id: string) => new URL(`./rearrange/${id}.json`, import.meta.url).href;
