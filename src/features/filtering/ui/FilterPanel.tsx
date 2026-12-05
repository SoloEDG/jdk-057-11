import type { Filter, ReferenceReport } from "../../../shared/document";
import { conditionLimit } from "../lib/cancellation";
export function FilterPanel({
  filter,
  update,
  report,
}: {
  filter: Filter;
  update: (filter: Filter) => void;
  report: ReferenceReport | null;
}) {
  return (
    <section>
      <h2>信号过滤</h2>
      <label>
        平滑半径 <output>{filter.smooth} 个频格</output>
        <input
          aria-label="平滑半径"
          type="range"
          min="0"
          max="3"
          step="1"
          value={filter.smooth}
          onChange={(event) => update({ ...filter, smooth: +event.target.value })}
        />
      </label>
      <label>
        候选门槛 <output>{filter.threshold.toFixed(1)}</output>
        <input
          aria-label="候选门槛"
          type="range"
          min="1"
          max="3"
          step=".1"
          value={filter.threshold}
          onChange={(event) => update({ ...filter, threshold: +event.target.value })}
        />
      </label>
      <label className="check">
        <input
          aria-label="剔除已知地面载波"
          type="checkbox"
          checked={filter.notch}
          onChange={(event) => update({ ...filter, notch: event.target.checked })}
        />
        剔除 1420.62 MHz 已知载波
      </label>
      <label className="check">
        <input
          aria-label="启用参考天线对消"
          type="checkbox"
          checked={filter.reference}
          onChange={(event) => update({ ...filter, reference: event.target.checked })}
        />
        接入参考天线对消（{report ? report.filterVersion : "dual-ref-cancel-v1"}）
      </label>
      {filter.reference && !report && (
        <p>先执行一次积分观测，才能计算复权重与对消报告。</p>
      )}
      {filter.reference && report && (
        <dl data-testid="reference-report">
          <div>
            <dt>地面载波对消量</dt>
            <dd>{report.cancellationDb.toFixed(1)} dB</dd>
          </div>
          <div>
            <dt>最大对消量</dt>
            <dd>{report.peakCancellationDb.toFixed(1)} dB</dd>
          </div>
          <div>
            <dt>残留幅度范围</dt>
            <dd>
              {report.residual.min.toFixed(2)} – {report.residual.max.toFixed(2)}
            </dd>
          </div>
          <div>
            <dt>残留 RMS</dt>
            <dd>{report.residual.rms.toFixed(3)}</dd>
          </div>
          <div>
            <dt>对消权重 |w|</dt>
            <dd>
              {report.weightMin.toFixed(2)} – {report.weightMax.toFixed(2)}
            </dd>
          </div>
          <div>
            <dt>不可分离频段</dt>
            <dd>{report.unresolvedBands.length ? `${report.unresolvedBands.length} 段` : "无"}</dd>
          </div>
          <div>
            <dt>判定门限 sinθ</dt>
            <dd>&lt; {conditionLimit.toFixed(2)}</dd>
          </div>
          <div>
            <dt>响应支持</dt>
            <dd className={report.response.supported ? "success" : "warning"}>
              {report.response.supported ? "已支持" : "超范围"}
            </dd>
          </div>
        </dl>
      )}
      {filter.reference && report && !report.response.supported && (
        <p className="warning">{report.response.note}</p>
      )}
    </section>
  );
}
