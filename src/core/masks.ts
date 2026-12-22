import type { MaskFn } from './topo.ts';

const circle = (x: number, y: number, cx: number, cy: number, r: number) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

export const MASKS: Record<string, MaskFn> = {
  circle: (x, y) => circle(x, y, 0, 0, 1.02),
  heart: (x, y) => { const a = x * 1.18, b = y * 1.2 + 0.12; return (a * a + b * b - 1) ** 3 - a * a * b * b * b <= 0.02; },
  diamond: (x, y) => Math.abs(x) + Math.abs(y) <= 1.08,
  donut: (x, y) => circle(x, y, 0, 0, 1.03) && !circle(x, y, 0, 0, 0.36),
  hourglass: (x, y) => Math.abs(x) <= 0.3 + Math.abs(y) * 0.75,
  cross: (x, y) => Math.abs(x) < 0.42 || Math.abs(y) < 0.42,
  cat: (x, y) =>
    circle(x, y * 1.12, 0, -0.24, 0.98) ||
    (y > 0.2 && Math.abs(Math.abs(x) - 0.7) < (1.25 - y) * 0.42),
  moon: (x, y) => circle(x, y, 0, 0, 1.03) && !circle(x, y, 0.52, 0.28, 0.66),
  star: (x, y) => {
    y -= 0.08;
    const k = Math.PI / 5, R = 1.22, q = 0.66;
    const a = Math.abs(Math.atan2(x, y)) % (2 * k), m = a > k ? 2 * k - a : a;
    return Math.hypot(x, y) <= (R * q * Math.sin(k)) / (R * Math.sin(m) + q * Math.sin(k - m));
  },
  tree: (x, y) => (y < -0.68 ? Math.abs(x) < 0.24 : Math.abs(x) <= 0.12 + ((1 - ((y + 0.68) % 0.56) / 0.56) * 0.5 + (0.32 - (y + 0.68) * 0.19)) * 1.05),
  arrow: (x, y) => (y > -0.05 ? Math.abs(x) <= 1.06 - y : Math.abs(x) < 0.4),
  smile: (x, y) =>
    circle(x, y, 0, 0, 1.03) &&
    !(Math.abs(Math.abs(x) - 0.36) < 0.13 && y > 0.12 && y < 0.48) &&
    !(y < -0.22 && y > -0.52 && Math.abs(x) < 0.5),
};
