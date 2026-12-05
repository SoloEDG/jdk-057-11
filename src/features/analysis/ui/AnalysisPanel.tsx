import { useEffect, useRef, useState } from "react";
import type { Candidate, Observation, ReferenceReport, Verdict } from "../../../shared/document";
import { frequencyAt } from "../../../shared/frequency";
import { abs } from "../../../shared/complex";

export function AnalysisPanel({
  observation,
  bins,
  candidates,
  claim,
  remaining,
  report,
}: {
  observation?: Observation;
  bins: number[];
  candidates: Candidate[];
  claim: (candidate: Candidate, verdict: Verdict) => void;
  remaining: number;
  report: ReferenceReport | null;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [showRaw, setShowRaw] = useState(false);
  useEffect(() => {
    const context = canvas.current!.getContext("2d")!;
    context.clearRect(0, 0, 640, 130);
    if (!observation) return;
    const binTotal = bins.length;
    const xAt = (index: number) => (index / Math.max(1, binTotal - 1)) * 640;
    const yAt = (value: number) => 122 - (Math.min(5, value) / 5) * 112;

    if (showRaw) {
      // 原始双路读数回查：主路金色、参考路蓝色，均为未对消的复幅度均值。
      const rawMain = Array.from({ length: binTotal }, (_, index) =>
        observation.rows.reduce((sum, row) => sum + abs(row.main[index]), 0) /
        observation.rows.length,
      );
      const rawReference = Array.from({ length: binTotal }, (_, index) =>
        observation.rows.reduce((sum, row) => sum + abs(row.reference[index]), 0) /
        observation.rows.length,
      );
      context.lineWidth = 1.4;
      context.strokeStyle = "#efc76e";
      context.beginPath();
      rawMain.forEach((value, index) => {
        const x = xAt(index);
        const y = yAt(value);
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.stroke();
      context.strokeStyle = "#7fb2ff";
      context.beginPath();
      rawReference.forEach((value, index) => {
        const x = xAt(index);
        const y = yAt(value);
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.stroke();
      context.fillStyle = "#9baac0";
      context.font = "10px monospace";
      context.fillText("金色=主路原始  蓝色=参考路原始（未对消复幅度均值）", 8, 14);
      return;
    }

    // 不可分离频段阴影。
    if (report) {
      for (const band of report.unresolvedBands) {
        const first = bins.findIndex(
          (_, index) => Math.abs(frequencyAt(observation.receiver, index) - band.startFrequency) < 1e-9,
        );
        const last = bins.findIndex(
          (_, index) => Math.abs(frequencyAt(observation.receiver, index) - band.endFrequency) < 1e-9,
        );
        if (first < 0 || last < 0) continue;
        context.fillStyle = "rgba(228,193,115,0.22)";
        context.fillRect(xAt(first), 0, Math.max(2, xAt(last) - xAt(first)), 130);
      }
    }
    context.strokeStyle = "#efc76e";
    context.lineWidth = 2;
    context.beginPath();
    bins.forEach((value, index) => {
      const x = xAt(index);
      const y = yAt(value);
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.stroke();
    // 候选标记。
    candidates.forEach((candidate) => {
      context.fillStyle = candidate.unresolved ? "#e4c173" : "#ff8a75";
      context.beginPath();
      context.arc(xAt(candidate.index), yAt(candidate.strength), 3.4, 0, Math.PI * 2);
      context.fill();
    });
  }, [bins, candidates, observation, report, showRaw]);
  return (
    <section className="event-analysis">
      <h2>
        事件分析{" "}
        <span>{observation ? `${observation.start}–${observation.end} s` : "等待观测"}</span>
      </h2>
      <div className="actions">
        <button
          aria-pressed={!showRaw}
          onClick={() => setShowRaw(false)}
          disabled={!observation}
        >
          对消后频谱
        </button>
        <button
          aria-pressed={showRaw}
          onClick={() => setShowRaw(true)}
          disabled={!observation}
        >
          原始双路读数
        </button>
      </div>
      <canvas ref={canvas} width="640" height="130" aria-label="平均频谱" />
      {report && report.retention && (
        <dl data-testid="pulse-retention">
          <div>
            <dt>脉冲探针 {report.retention.frequency.toFixed(4)} MHz</dt>
            <dd>
              {report.retention.before.toFixed(2)} → {report.retention.after.toFixed(2)}
            </dd>
          </div>
          <div>
            <dt>实际保留率</dt>
            <dd className={report.retention.ratio >= 0.8 ? "success" : "warning"}>
              {(report.retention.ratio * 100).toFixed(0)}%
            </dd>
          </div>
          <div>
            <dt>响应模型预测保留率</dt>
            <dd>{(report.retention.predicted * 100).toFixed(0)}%</dd>
          </div>
        </dl>
      )}
      {report && report.unresolvedBands.length > 0 && (
        <p className="warning" data-testid="unresolved-note">
          不可分离频段（琥珀色）：
          {report.unresolvedBands
            .map(
              (band) =>
                `${band.startFrequency.toFixed(4)}–${band.endFrequency.toFixed(4)} MHz（sinθ=${band.condition.toFixed(2)}）`,
            )
            .join("；")}
          。该段未执行对消，原始地面残留保留，候选结论需人工复核。
        </p>
      )}
      <div className="candidate-list">
        {candidates.length ? (
          candidates.map((candidate) => (
            <div key={candidate.index}>
              <span className="mono">{candidate.frequency.toFixed(4)} MHz</span>
              <span>强度 {candidate.strength.toFixed(2)}</span>
              {candidate.unresolved && <span className="warning">不可分离段</span>}
              <button disabled={remaining < 8} onClick={() => claim(candidate, "celestial")}>
                判为天体
              </button>
              <button disabled={remaining < 8} onClick={() => claim(candidate, "terrestrial")}>
                判为地面
              </button>
            </div>
          ))
        ) : (
          <p>没有超过门槛的局部峰。调整指向，连续观测检查变化。</p>
        )}
      </div>
    </section>
  );
}
