import type { Complex, Pointing, Receiver, ResponseStatus } from "./document";
import { angularDistance } from "../features/scan";

export function c(re: number, im = 0): Complex {
  return { re, im };
}
export function add(a: Complex, b: Complex): Complex {
  return { re: a.re + b.re, im: a.im + b.im };
}
export function mul(a: Complex, b: Complex): Complex {
  return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re };
}
export function scale(a: Complex, factor: number): Complex {
  return { re: a.re * factor, im: a.im * factor };
}
export function conj(a: Complex): Complex {
  return { re: a.re, im: -a.im };
}
export function div(a: Complex, b: Complex): Complex {
  const denom = b.re * b.re + b.im * b.im;
  return {
    re: (a.re * b.re + a.im * b.im) / denom,
    im: (a.im * b.re - a.re * b.im) / denom,
  };
}
export function abs(a: Complex): number {
  return Math.hypot(a.re, a.im);
}
export function phase(a: Complex): number {
  return Math.atan2(a.im, a.re);
}
export function rotate(a: Complex, radians: number): Complex {
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  return {
    re: a.re * cosine - a.im * sine,
    im: a.re * sine + a.im * cosine,
  };
}

/**
 * 参考天线在 1420.0 MHz 附近对天体方向有一个响应抬升区，
 * 抬升后两路对目标/地面的响应矢量近似共线，形成真实的不可分离频段。
 */
export function referenceLeakageBump(frequency: number): number {
  const deviation = (frequency - 1420.0) / 0.06;
  return 1.0 * Math.exp(-deviation * deviation);
}

/**
 * 出厂校准表：两根天线分别对目标（天体）方向与地面方向的标称复响应。
 * 参考天线对目标方向只有 0.16 的泄漏，地面方向为全向强响应。
 */
export function nominalResponses(frequency: number) {
  const leakage = 0.16 + referenceLeakageBump(frequency);
  return {
    target: {
      main: c(1.0, 0.02),
      reference: c(leakage, 0.05),
    },
    ground: {
      main: c(0.92, -0.18),
      reference: c(1.08, 0.1),
    },
  };
}

/**
 * 按当前指向重查校准响应：离任一校准参考点越远，相位/幅度误差越大。
 * 误差（sigma）同时写入响应表，供对消正则化和不可分离判定使用。
 */
export function recheckResponses(
  receiver: Receiver,
  pointing: Pointing,
  time: number,
): ResponseStatus {
  const center = nominalResponses(receiver.center);
  const calibrationPoints: Pointing[] = [
    { ra: 192, dec: 24 },
    { ra: 85, dec: -12 },
  ];
  const separation = Math.min(
    ...calibrationPoints.map((point) => angularDistance(pointing, point)),
  );
  const drift = Math.min(1, separation / 22);
  const jitter = (seed: number) =>
    Math.sin(time * 0.37 + seed * 17.13) * 0.04 * drift;
  const perturb = (value: Complex, seed: number) => {
    const sigma = 0.03 + 0.14 * drift;
    return {
      re: value.re + jitter(seed),
      im: value.im + jitter(seed + 1.5),
      sigma,
    };
  };
  const supported = drift < 0.85;
  return {
    recheckedAt: time,
    frequency: receiver.center,
    pointing: { ...pointing },
    target: {
      main: perturb(center.target.main, 1),
      reference: perturb(center.target.reference, 2),
    },
    ground: {
      main: perturb(center.ground.main, 3),
      reference: perturb(center.ground.reference, 4),
    },
    supported,
    note: supported
      ? drift < 0.35
        ? "响应位于校准覆盖区，校准比直接可用"
        : "指向偏离校准点，已放宽对消权重并扩大误差棒"
      : "指向超出校准支持范围，对消结果仅作参考，请复查响应表",
  };
}
