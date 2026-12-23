export interface Theme {
  id: string;
  dark: boolean;
  bg: [string, string];
  face: string;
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
}

export const THEMES: Theme[] = [
  { id: 'harbor', dark: true, bg: ['#17414d', '#0b252e'], face: '#1f5361', dot: '#4d8997', arrows: ['#ffd267', '#ffb08a', '#8fe6c2', '#f5f2e6', '#83c9ff'], vivid: ['#ffcf3f', '#6c96ff', '#f8f3ea', '#3fbf94', '#ee6f3a'], ink: '#eef7f5', soft: '#9cc3c8', accent: '#ffd267', onAccent: '#17323a', bad: '#e81c4b', glow: '#ffffff' },
  { id: 'morning', dark: false, bg: ['#dbe9ea', '#c3d8da'], face: '#f8fcfb', dot: '#a9c3c6', arrows: ['#1d3d52', '#d9733a', '#1f8b77', '#c99a1a', '#5670c9'], vivid: ['#102c3e', '#f59f25', '#7886f2', '#3f9280', '#93388f'], ink: '#17313f', soft: '#54727b', accent: '#1d3d52', onAccent: '#f8fcfb', bad: '#d9203c', glow: '#2aa8ff' },
  { id: 'persimmon', dark: true, bg: ['#e8713f', '#cf5226'], face: '#f58a58', dot: '#bd4a22', arrows: ['#fff4e0', '#43170f', '#ffdc7c', '#8b2412', '#ffe0cf'], vivid: ['#35101f', '#fff6ea', '#3a7d82', '#ffea3d', '#5b34cf'], ink: '#fff7ec', soft: '#ffdcc6', accent: '#fff4e0', onAccent: '#7a2412', bad: '#c4003c', glow: '#ffef3e' },
  { id: 'ink', dark: false, bg: ['#f3f4f4', '#e2e5e6'], face: '#ffffff', dot: '#bcc3c6', arrows: ['#15191b', '#2a3135', '#0c0f10', '#3a4246', '#1f2528'], vivid: ['#171b1d', '#efb735', '#2a5db0', '#3d9b84', '#cf4420'], ink: '#15191b', soft: '#626c71', accent: '#15191b', onAccent: '#ffffff', bad: '#b80f4a', glow: '#2f8bff' },
  { id: 'market', dark: true, bg: ['#2b2138', '#15101f'], face: '#382c4a', dot: '#6b5886', arrows: ['#ffe45e', '#ff8fb1', '#5ff0cf', '#ffa552', '#ece6ff'], vivid: ['#f8ec45', '#2f93f5', '#f79dbb', '#e9e6f8', '#1fa579'], ink: '#f6f1ff', soft: '#b5a6cc', accent: '#ffe45e', onAccent: '#241a33', bad: '#ff2f4f', glow: '#ffffff' },
];

/** Boss 戰專用：熔岩巢穴。不在外觀選單裡，打 Boss 時一律換上 */
export const LAIR: Theme = { id: 'lair', dark: true, bg: ['#2a0d12', '#0d0508'], face: '#33202b', dot: '#7a4650', arrows: ['#ffb43d', '#7fdcff', '#f6ede2', '#ff8f6b', '#c6a2ff'], vivid: ['#ffb43d', '#7fdcff', '#f6ede2', '#ff8f6b', '#c6a2ff'], ink: '#fff1ea', soft: '#d9a9a0', accent: '#ff9a3d', onAccent: '#2a0d12', bad: '#ff2a4a', glow: '#ffffff' };
