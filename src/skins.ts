/** 箭的外觀，單位都是格。形狀由參數決定，材質由 shader 的 uSkin 分支決定。 */
export interface Skin {
  id: string;
  /** 箭身半寬、高、截面方正度（1 為橢圓，越小越方） */
  w: number; h: number; box: number;
  /** 箭頭半寬、長、高、圓角兼倒角半徑、兩翼後掠量 */
  hw: number; hl: number; hh: number; r: number; barb: number;
  /** 倒角佔箭頭高度的比例；越小中脊越高 */
  bevel: number;
  /** 箭頭由兩個平面折成，而不是圓潤隆起 */
  facet?: boolean;
  /** 燕尾缺口深度，0 為圓尾 */
  notch: number;
  /** 解鎖所需星數 */
  need: number;
}

/** 順序對應 shader 裡的 uSkin */
export const SKINS: Skin[] = [
  { id: 'round', w: 0.128, h: 0.15, box: 0.86, hw: 0.36, hl: 0.6, hh: 0.215, r: 0.095, barb: 0.05, bevel: 0.74, notch: 0, need: 0 },
  { id: 'candy', w: 0.14, h: 0.175, box: 0.9, hw: 0.36, hl: 0.58, hh: 0.23, r: 0.12, barb: 0.02, bevel: 0.8, notch: 0, need: 0 },
  { id: 'paper', w: 0.165, h: 0.075, box: 1, hw: 0.4, hl: 0.62, hh: 0.15, r: 0.02, barb: 0.1, bevel: 0.2, facet: true, notch: 0.13, need: 8 },
  { id: 'metal', w: 0.13, h: 0.13, box: 0.5, hw: 0.37, hl: 0.62, hh: 0.21, r: 0.045, barb: 0.08, bevel: 0.45, facet: true, notch: 0, need: 30 },
  { id: 'glass', w: 0.14, h: 0.18, box: 0.8, hw: 0.36, hl: 0.6, hh: 0.235, r: 0.1, barb: 0.04, bevel: 0.75, notch: 0, need: 45 },
];
