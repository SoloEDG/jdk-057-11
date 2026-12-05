import type { Filter, Observation } from "../../../shared/document";
import { filterSpectrum, cancelWithReference } from "../../filtering";
import { frequencyAt } from "../../../shared/frequency";
import { abs } from "../../../shared/complex";

export function drawWaterfall(
  canvas: HTMLCanvasElement,
  observations: Observation[],
  filter: Filter,
) {
  canvas.width = 960;
  canvas.height = 300;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#0c1528";
  context.fillRect(0, 0, 960, 300);
  const visible = observations.slice(-5);
  const rows = visible.flatMap((observation) => observation.rows).slice(-80);
  // 每个观测只计算一次对消，事件分析、候选与瀑布图共用同一过滤版本。
  const cache = new Map<Observation, ReturnType<typeof cancelWithReference>>();
  rows.forEach((row, y) => {
    const observation = visible.find((item) => item.rows.includes(row))!;
    const rowIndex = observation.rows.indexOf(row);
    let bins: number[];
    if (filter.reference) {
      const result =
        cache.get(observation) ?? cancelWithReference(observation, filter);
      cache.set(observation, result);
      bins = result.cleanedRows[rowIndex].map((sample, index) => {
        const value = abs(sample) / row.receiver.gain;
        return filter.notch &&
          Math.abs(frequencyAt(row.receiver, index) - 1420.62) < 0.045
          ? 0
          : value;
      });
    } else {
      bins = filterSpectrum(row, filter);
    }
    bins.forEach((value, x) => {
      const strength = Math.min(1, value / 4);
      context.fillStyle = `rgb(${Math.round(13 + strength * 225)},${Math.round(28 + strength * 166)},${Math.round(51 + strength * 28)})`;
      context.fillRect(
        x * 7.5,
        (y * 300) / Math.max(1, rows.length),
        7.6,
        300 / Math.max(1, rows.length) + 0.2,
      );
    });
  });

  // 最新观测的不可分离频段用琥珀色竖带叠印。
  const latest = observations[observations.length - 1];
  if (filter.reference && latest) {
    const result = cancelWithReference(latest, filter);
    context.fillStyle = "rgba(228,193,115,0.28)";
    result.unresolved.forEach((flag, index) => {
      if (!flag) return;
      context.fillRect(index * 7.5, 0, 7.6, 300);
    });
  }
}
