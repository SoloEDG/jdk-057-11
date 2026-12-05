import type {
  Complex,
  Filter,
  Observation,
  PulseRetention,
  ReferenceReport,
  ResponseStatus,
  UnresolvedBand,
} from "../../../shared/document";
import { filterVersion } from "../../../shared/document";
import { frequencyAt } from "../../../shared/frequency";
import {
  abs,
  add,
  conj,
  div,
  mul,
  nominalResponses,
  scale,
} from "../../../shared/complex";

/** 响应近似共线的判定门限：两个二维复响应矢量夹角正弦低于此值即不可分离。 */
export const conditionLimit = 0.18;
const adaptationRate = 0.15;
const regularization = 0.05;
const weightCap = 2;
const noiseVariance = 2 * 0.16 * 0.16;

type ResponsePair = { main: Complex; reference: Complex };

/**
 * 每个频格的响应对 = 该频率的标称响应（含参考天线泄漏抬升）
 * + 指向重查得到的标定误差增量（响应表样本减去标定中心频率处的标称值）。
 */
function binResponses(response: ResponseStatus, frequency: number) {
  const atCalibration = nominalResponses(response.frequency);
  const atBin = nominalResponses(frequency);
  const merge = (
    sample: { re: number; im: number; sigma: number },
    calibration: { re: number; im: number },
    nominal: { re: number; im: number },
  ) => ({
    re: nominal.re + (sample.re - calibration.re),
    im: nominal.im + (sample.im - calibration.im),
    sigma: sample.sigma,
  });
  return {
    target: {
      main: merge(response.target.main, atCalibration.target.main, atBin.target.main),
      reference: merge(
        response.target.reference,
        atCalibration.target.reference,
        atBin.target.reference,
      ),
    } satisfies ResponsePair,
    ground: {
      main: merge(response.ground.main, atCalibration.ground.main, atBin.ground.main),
      reference: merge(
        response.ground.reference,
        atCalibration.ground.reference,
        atBin.ground.reference,
      ),
    } satisfies ResponsePair,
  };
}

/** sin(theta) = |det(v_target, v_ground)| / (|v_target| |v_ground|)，即矩阵条件数的倒数度量。 */
function conditionSine(target: ResponsePair, ground: ResponsePair) {
  const determinant = add(
    mul(target.main, ground.reference),
    scale(mul(target.reference, ground.main), -1),
  );
  const targetNorm = Math.hypot(abs(target.main), abs(target.reference));
  const groundNorm = Math.hypot(abs(ground.main), abs(ground.reference));
  return abs(determinant) / Math.max(1e-9, targetNorm * groundNorm);
}

function capWeight(weight: Complex): Complex {
  const magnitude = abs(weight);
  return magnitude > weightCap ? scale(weight, weightCap / magnitude) : weight;
}

export type CancellationResult = {
  bins: number[];
  cleanedRows: Complex[][];
  weights: Complex[];
  condition: number[];
  unresolved: boolean[];
  report: ReferenceReport;
};

export function cancelWithReference(
  observation: Observation,
  filter: Filter,
): CancellationResult {
  const binTotal = observation.rows[0].bins.length;
  const rowTotal = observation.rows.length;
  const { receiver, responses } = observation;
  const weights: Complex[] = [];
  const condition: number[] = [];
  const unresolved: boolean[] = [];
  const cleanedRows: Complex[][] = observation.rows.map(() => []);

  for (let index = 0; index < binTotal; index += 1) {
    const frequency = frequencyAt(receiver, index);
    const pair = binResponses(responses, frequency);
    const sine = conditionSine(pair.target, pair.ground);
    condition.push(sine);
    const stuck = sine < conditionLimit;
    unresolved.push(stuck);

    const calibrationWeight = div(pair.ground.main, pair.ground.reference);
    if (stuck) {
      // 不可分离：不强行对消，原样保留主路读数，避免抹掉共同收到的真脉冲。
      weights.push(calibrationWeight);
      observation.rows.forEach((row, rowIndex) => cleanedRows[rowIndex].push(row.main[index]));
      continue;
    }

    const trust = Math.min(1, Math.max(0, (sine - conditionLimit) / 0.3));
    const calibrationShare = responses.supported ? 0.35 + 0.3 * (1 - trust) : 0.65 + 0.2 * (1 - trust);
    let dataWeight = calibrationWeight;
    for (const row of observation.rows) {
      const main = row.main[index];
      const reference = row.reference[index];
      const error = add(main, scale(mul(dataWeight, reference), -1));
      const step = scale(
        mul(error, conj(reference)),
        adaptationRate / (abs(reference) ** 2 + regularization + noiseVariance),
      );
      dataWeight = capWeight(add(dataWeight, step));
    }
    let weight = add(
      scale(calibrationWeight, calibrationShare),
      scale(dataWeight, 1 - calibrationShare),
    );
    if (!responses.supported) weight = scale(weight, 0.6);
    weight = capWeight(weight);
    weights.push(weight);
    observation.rows.forEach((row, rowIndex) =>
      cleanedRows[rowIndex].push(add(row.main[index], scale(mul(weight, row.reference[index]), -1))),
    );
  }

  // 显示用平均幅度谱，沿用原有平滑/陷波/增益归一化口径。
  const rowMagnitudes = cleanedRows.map((row) => row.map((sample) => abs(sample)));
  const displayRows = rowMagnitudes.map((values) => {
    const smoothed = values.map((_, index) => {
      const start = Math.max(0, index - filter.smooth);
      const end = Math.min(binTotal, index + filter.smooth + 1);
      return values.slice(start, end).reduce((sum, value) => sum + value, 0) / (end - start);
    });
    return smoothed.map((value, index) =>
      filter.notch && Math.abs(frequencyAt(receiver, index) - 1420.62) < 0.045 ? 0 : value / receiver.gain,
    );
  });
  const bins = Array.from({ length: binTotal }, (_, index) =>
    displayRows.reduce((sum, row) => sum + row[index], 0),
  ).map((value) => value / rowTotal);

  // 残留范围与对消证据。
  const rawMeans = Array.from({ length: binTotal }, (_, index) =>
    observation.rows.reduce((sum, row) => sum + abs(row.main[index]), 0) / rowTotal,
  );
  const cleanMeans = Array.from({ length: binTotal }, (_, index) =>
    rowMagnitudes.reduce((sum, row) => sum + row[index], 0) / rowTotal,
  );
  const rfiIndex = nearestBin(observation, 1420.62);
  const cancellationDb = 20 * Math.log10(rawMeans[rfiIndex] / Math.max(1e-6, cleanMeans[rfiIndex]));
  let peakCancellationDb = 0;
  for (let index = 0; index < binTotal; index += 1) {
    if (rawMeans[index] > 0.6 && !unresolved[index]) {
      peakCancellationDb = Math.max(
        peakCancellationDb,
        20 * Math.log10(rawMeans[index] / Math.max(1e-6, cleanMeans[index])),
      );
    }
  }
  const mean = bins.reduce((sum, value) => sum + value, 0) / binTotal;
  const rms = Math.sqrt(
    bins.reduce((sum, value) => sum + (value - mean) ** 2, 0) / binTotal,
  );

  const unresolvedBands: UnresolvedBand[] = groupBands(unresolved).map((group) => ({
    startFrequency: frequencyAt(receiver, group[0]),
    endFrequency: frequencyAt(receiver, group[group.length - 1]),
    condition: Math.min(...group.map((index) => condition[index])),
    reason: "目标/地面复响应矢量夹角过小，对消与真脉冲在该频段数学上不可分",
  }));

  const retention = pulseRetention(observation, cleanedRows, weights, binResponses);
  const report: ReferenceReport = {
    filterVersion,
    cancellationDb,
    peakCancellationDb,
    residual: {
      min: Math.min(...bins),
      max: Math.max(...bins),
      rms,
    },
    unresolvedBands,
    retention,
    weightMin: Math.min(...weights.map((weight) => abs(weight))),
    weightMax: Math.max(...weights.map((weight) => abs(weight))),
    response: responses,
  };
  return { bins, cleanedRows, weights, condition, unresolved, report };
}

function nearestBin(observation: Observation, frequency: number) {
  let best = 0;
  let distance = Infinity;
  observation.rows[0].bins.forEach((_, index) => {
    const gap = Math.abs(frequencyAt(observation.receiver, index) - frequency);
    if (gap < distance) {
      distance = gap;
      best = index;
    }
  });
  return best;
}

function groupBands(unresolved: boolean[]) {
  const bands: number[][] = [];
  unresolved.forEach((flag, index) => {
    if (!flag) return;
    const last = bands[bands.length - 1];
    if (last && last[last.length - 1] === index - 1) last.push(index);
    else bands.push([index]);
  });
  return bands;
}

function pulseRetention(
  observation: Observation,
  cleanedRows: Complex[][],
  weights: Complex[],
  responsesAt: (response: ResponseStatus, frequency: number) => {
    target: ResponsePair;
    ground: ResponsePair;
  },
): PulseRetention | null {
  const rowTotal = observation.rows.length;
  const binTotal = observation.rows[0].bins.length;
  let probe = -1;
  let strongest = 0;
  for (let index = 0; index < binTotal; index += 1) {
    const magnitudes = observation.rows.map((row) => abs(row.main[index]));
    const average = magnitudes.reduce((sum, value) => sum + value, 0) / rowTotal;
    const variation =
      magnitudes.reduce((sum, value) => sum + (value - average) ** 2, 0) / rowTotal;
    if (variation > strongest) {
      strongest = variation;
      probe = index;
    }
  }
  if (probe < 0) return null;
  const rawMagnitudes = observation.rows.map((row) => abs(row.main[probe]));
  const cleanMagnitudes = cleanedRows.map((row) => abs(row[probe]));
  const onRows = [...rawMagnitudes.keys()].sort((a, b) => rawMagnitudes[b] - rawMagnitudes[a]).slice(0, 4);
  const baselineOf = (magnitudes: number[]) => {
    const rest = magnitudes.filter((_, index) => !onRows.includes(index)).sort((a, b) => a - b);
    return rest[Math.floor(rest.length / 2)];
  };
  const before =
    onRows.reduce((sum, row) => sum + rawMagnitudes[row], 0) / onRows.length -
    baselineOf(rawMagnitudes);
  const after =
    onRows.reduce((sum, row) => sum + cleanMagnitudes[row], 0) / onRows.length -
    baselineOf(cleanMagnitudes);
  const pair = responsesAt(observation.responses, frequencyAt(observation.receiver, probe));
  const predictedVector = add(
    pair.target.main,
    scale(mul(weights[probe], pair.target.reference), -1),
  );
  return {
    frequency: frequencyAt(observation.receiver, probe),
    index: probe,
    before,
    after,
    ratio: before > 1e-6 ? after / before : 0,
    predicted: abs(predictedVector) / Math.max(1e-6, abs(pair.target.main)),
  };
}
