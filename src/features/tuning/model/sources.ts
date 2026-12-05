import type { Pointing } from "../../../shared/document";
export type RadioSource = {
  pointing: Pointing;
  frequency: number;
  drift: number;
  period: number;
  terrestrial: boolean;
};
export const radioSources: RadioSource[] = [
  {
    pointing: { ra: 192, dec: 24 },
    frequency: 1420.34,
    drift: 0.00035,
    period: 8,
    terrestrial: false,
  },
  {
    pointing: { ra: 85, dec: -12 },
    frequency: 1419.68,
    drift: -0.0002,
    period: 5.5,
    terrestrial: false,
  },
  { pointing: { ra: 0, dec: 0 }, frequency: 1420.62, drift: 0, period: 0, terrestrial: true },
];
export function noise(time: number, index: number) {
  const hash = Math.sin(time * 127.31 + index * 311.17) * 43758.5453;
  return hash - Math.floor(hash);
}
/** 地面干扰的慢变包络：十几秒量级起伏，对消权重需要持续跟踪。 */
export function groundEnvelope(time: number) {
  return 1 + 0.32 * Math.sin((time / 17) * Math.PI * 2 + 0.7) + 0.12 * Math.sin((time / 6.3) * Math.PI * 2);
}
/** 两路独立复噪声（Box-Muller），seed 区分主路与参考路。 */
export function complexNoise(time: number, index: number, seed: number) {
  const first = noise(time + seed * 13.7, index + seed * 51);
  const second = noise(time + seed * 21.3 + 7.1, index + seed * 67 + 3);
  const radius = Math.sqrt(-2 * Math.log(Math.max(1e-6, first)));
  return {
    re: radius * Math.cos(2 * Math.PI * second) * 0.16,
    im: radius * Math.sin(2 * Math.PI * second) * 0.16,
  };
}
