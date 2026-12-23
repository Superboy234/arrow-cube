export interface Theme {
  id: string;
  dark: boolean;
  bg: [string, string];
  face: string;
  /** 面板與首頁磚的底色；沒寫就跟方塊一樣 */
  panel?: string;
  dot: string;
  arrows: [string, string, string, string, string];
  /** 顏色有意義的玩法（齊發）改用這組：兩兩分得開，也顧到紅綠色弱 */
  vivid: [string, string, string, string, string];
  ink: string;
  soft: string;
  accent: string;
  onAccent: string;
  bad: string;
  /** 按住時的高亮，必須跟該主題所有箭色都分得開 */
  glow: string;
  light: Light;
}
/** 場景的燈：影面往場景的顏色走而不是變灰，方塊才像真的在那個地方 */
export interface Light {
  /** 主光方向（相對鏡頭），一律從左上來，跟箭的影子一致 */
  key: [number, number, number];
  /** 受光面與背光面各乘上什麼顏色 */
  lit: [number, number, number];
  shade: [number, number, number];
  /** 天空與地面映上來的光：顏色、強度 */
  sky: [string, number];
  ground: [string, number];
  /** 稜線的細光：顏色、強度 */
  edge: [string, number];
  /** 連擊、清面與裂痕發的光；沒寫就照 accent 或 glow 算 */
  hot?: string;
}

export const THEMES: Theme[] = [
  { id: 'harbor', dark: true, bg: ['#17414d', '#0b252e'], face: '#1f5361', dot: '#4d8997', arrows: ['#ffd267', '#ffb08a', '#8fe6c2', '#f5f2e6', '#83c9ff'], vivid: ['#ffcf3f', '#6c96ff', '#f8f3ea', '#3fbf94', '#ee6f3a'], ink: '#eef7f5', soft: '#9cc3c8', accent: '#ffd267', onAccent: '#17323a', bad: '#e81c4b', glow: '#ffffff',
    light: { key: [-0.40, 0.82, 0.42], lit: [1.16, 1.22, 1.20], shade: [0.34, 0.44, 0.52], sky: ['#5fd0de', 0.55], ground: ['#0d3a45', 0.8], edge: ['#bfeff2', 0.62] } },
  { id: 'morning', dark: false, bg: ['#dbe9ea', '#c3d8da'], face: '#f8fcfb', dot: '#a9c3c6', arrows: ['#1d3d52', '#d9733a', '#1f8b77', '#c99a1a', '#5670c9'], vivid: ['#102c3e', '#f59f25', '#7886f2', '#3f9280', '#93388f'], ink: '#17313f', soft: '#54727b', accent: '#1d3d52', onAccent: '#f8fcfb', bad: '#d9203c', glow: '#2aa8ff',
    light: { key: [-0.42, 0.84, 0.36], lit: [1, 1, 0.985], shade: [0.46, 0.58, 0.67], sky: ['#ffffff', 0.06], ground: ['#a8d4dc', 0.16], edge: ['#ffffff', 0.85] } },
  { id: 'persimmon', dark: true, bg: ['#e8713f', '#cf5226'], face: '#f58a58', panel: '#8f2e15', dot: '#bd4a22', arrows: ['#fff4e0', '#43170f', '#ffdc7c', '#8b2412', '#ffe0cf'], vivid: ['#35101f', '#fff6ea', '#3a7d82', '#ffea3d', '#5b34cf'], ink: '#fff7ec', soft: '#ffdcc6', accent: '#fff4e0', onAccent: '#7a2412', bad: '#c4003c', glow: '#ffef3e',
    light: { key: [-0.42, 0.82, 0.40], lit: [1.10, 1.07, 1.02], shade: [0.56, 0.40, 0.40], sky: ['#ff9a5c', 0.28], ground: ['#ffb45e', 0.45], edge: ['#ffd9a8', 0.62] } },
  { id: 'ink', dark: false, bg: ['#f3f4f4', '#e2e5e6'], face: '#ffffff', dot: '#bcc3c6', arrows: ['#15191b', '#2a3135', '#0c0f10', '#3a4246', '#1f2528'], vivid: ['#171b1d', '#efb735', '#2a5db0', '#3d9b84', '#cf4420'], ink: '#15191b', soft: '#626c71', accent: '#15191b', onAccent: '#ffffff', bad: '#b80f4a', glow: '#2f8bff',
    light: { key: [-0.42, 0.84, 0.36], lit: [1, 1, 1], shade: [0.50, 0.55, 0.58], sky: ['#ffffff', 0.05], ground: ['#cfd6d8', 0.08], edge: ['#ffffff', 0.90], hot: '#e0b04a' } },
  { id: 'market', dark: true, bg: ['#2b2138', '#15101f'], face: '#382c4a', dot: '#6b5886', arrows: ['#ffe45e', '#ff8fb1', '#5ff0cf', '#ffa552', '#ece6ff'], vivid: ['#f8ec45', '#2f93f5', '#f79dbb', '#e9e6f8', '#1fa579'], ink: '#f6f1ff', soft: '#b5a6cc', accent: '#ffe45e', onAccent: '#241a33', bad: '#ff2f4f', glow: '#ffffff',
    light: { key: [-0.40, 0.82, 0.42], lit: [1.36, 1.28, 1.34], shade: [0.40, 0.36, 0.52], sky: ['#7a5fc0', 0.55], ground: ['#ff8a3c', 0.24], edge: ['#e3cfff', 0.55] } },
];

/** Boss 戰專用：熔岩巢穴。不在外觀選單裡，打 Boss 時一律換上 */
export const LAIR: Theme = { id: 'lair', dark: true, bg: ['#2a0d12', '#0d0508'], face: '#33202b', dot: '#7a4650', arrows: ['#ffb43d', '#7fdcff', '#f6ede2', '#ff8f6b', '#c6a2ff'], vivid: ['#ffb43d', '#7fdcff', '#f6ede2', '#ff8f6b', '#c6a2ff'], ink: '#fff1ea', soft: '#d9a9a0', accent: '#ff9a3d', onAccent: '#2a0d12', bad: '#ff2a4a', glow: '#ffffff',
  light: { key: [-0.40, 0.82, 0.42], lit: [1.24, 1.14, 1.14], shade: [0.44, 0.36, 0.40], sky: ['#7a3a44', 0.45], ground: ['#ff5a1e', 0.34], edge: ['#ffc9a8', 0.55] } };
