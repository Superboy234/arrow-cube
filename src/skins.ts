/** 箭的外觀。w/h：箭身半寬與高；head/headH：箭頭半寬與高；pow：截面形狀（1 為尖脊）；barb：兩翼後掠量；need：解鎖所需星數 */
export interface Skin { id: string; w: number; h: number; head: number; headH: number; pow: number; barb: number; need: number }

/** 順序對應 shader 裡的 uSkin */
export const SKINS: Skin[] = [
  { id: 'round', w: 0.145, h: 0.17, head: 0.335, headH: 0.19, pow: 0.75, barb: 0.07, need: 0 },
  { id: 'candy', w: 0.155, h: 0.18, head: 0.34, headH: 0.2, pow: 0.7, barb: 0.05, need: 0 },
  { id: 'paper', w: 0.19, h: 0.085, head: 0.37, headH: 0.1, pow: 1.6, barb: 0.12, need: 8 },
  { id: 'neon', w: 0.1, h: 0.11, head: 0.28, headH: 0.12, pow: 0.7, barb: 0.12, need: 18 },
  { id: 'metal', w: 0.145, h: 0.15, head: 0.335, headH: 0.17, pow: 0.6, barb: 0.09, need: 30 },
  { id: 'glass', w: 0.155, h: 0.19, head: 0.335, headH: 0.21, pow: 0.62, barb: 0.05, need: 45 },
];
