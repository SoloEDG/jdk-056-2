import type { EmergencyResult } from "../../../shared/emergency";
import { downloadRecord, downloadReport } from "../lib/report";

export function AssignmentPanel({
  result,
  selectedDrone,
  select,
}: {
  result: EmergencyResult;
  selectedDrone: number;
  select: (drone: number) => void;
}) {
  return (
    <section>
      <h2>
        收队决策
        <span className={result.feasible ? "success" : "warning"}>
          {result.feasible ? "整组可完成" : "存在红色风险"}
        </span>
      </h2>
      <div className="actions">
        <button onClick={() => downloadRecord(result)}>下载 JSON 记录</button>
        <button onClick={() => downloadReport(result)}>下载文本报告</button>
      </div>
      <ol className="conflicts assignment-list">
        {result.assignments.map((item) => {
          const record = result.scenario.drones.find((r) => r.drone === item.drone)!;
          const red = item.status === "no-recovery";
          return (
            <li key={item.drone}>
              <button
                className={red ? "red-row" : selectedDrone === item.drone ? "selected-row" : ""}
                onClick={() => select(item.drone)}
              >
                <span>
                  {item.lost ? "✕ " : ""}#{item.drone + 1}
                </span>
                <span>
                  {record.energyLow.toFixed(1)}–{record.energyHigh.toFixed(1)} Wh
                </span>
                <span>{item.zone ? `→ ${item.zone}` : "无落点"}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <h2 style={{ marginTop: 18 }}>可行性结论</h2>
      <ul className="feasibility-notes">
        {result.feasibilityNotes.map((note, i) => (
          <li key={i} className={note.includes("无可靠") || note.includes("低于") ? "warning" : ""}>
            {note}
          </li>
        ))}
      </ul>
      {result.violations.length > 0 && (
        <>
          <h2 style={{ marginTop: 14 }}>间距违规</h2>
          <ol className="conflicts">
            {result.violations.slice(0, 8).map((v) => (
              <li key={`${v.first}-${v.second}`}>
                <button>
                  <span>
                    #{v.first + 1} / #{v.second + 1}
                  </span>
                  <span>
                    {v.distance.toFixed(2)} m · {v.time.toFixed(1)} s
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
