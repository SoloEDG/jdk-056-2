import type { EmergencyResult } from "../../../shared/emergency";

export function DroneDetailPanel({ result, drone }: { result: EmergencyResult; drone: number }) {
  const item = result.assignments.find((a) => a.drone === drone)!;
  const record = result.scenario.drones.find((r) => r.drone === drone)!;
  return (
    <section className="drone-detail">
      <h2>
        #{drone + 1} {item.lost ? "失联飞机" : "在演飞机"}
        {item.status === "no-recovery" && <span className="warning">红色：无可靠收队路径</span>}
      </h2>
      <dl>
        <div>
          <dt>剩余能量范围</dt>
          <dd>
            {record.energyLow.toFixed(2)} – {record.energyHigh.toFixed(2)} Wh
          </dd>
        </div>
        <div>
          <dt>可控降落速度</dt>
          <dd>{record.landingSpeed.toFixed(2)} m/s</dd>
        </div>
        <div>
          <dt>失联后续飞最长时间</dt>
          <dd>{record.grace} s</dd>
        </div>
        <div>
          <dt>名义/最差/短时落地时刻</dt>
          <dd>
            +{item.track.landingTime.toFixed(1)} / +{item.worstTrack.landingTime.toFixed(1)} /+
            {item.shortTrack.landingTime.toFixed(1)} s
          </dd>
        </div>
      </dl>
      <p>{item.decision}</p>
      <h2 style={{ marginTop: 16 }}>落点选择依据</h2>
      <table className="reason-table">
        <thead>
          <tr>
            <th>名次</th>
            <th>落点</th>
            <th>距离 m</th>
            <th>最差余量 Wh</th>
            <th>说明</th>
          </tr>
        </thead>
        <tbody>
          {item.reasons.map((reason) => (
            <tr
              key={reason.zone}
              className={
                reason.zone === item.zone
                  ? "chosen"
                  : reason.crossesCrowd || !reason.reachableWorst
                    ? "blocked"
                    : ""
              }
            >
              <td>{reason.rank}</td>
              <td>{reason.zone}</td>
              <td>{reason.horizontal.toFixed(1)}</td>
              <td className={reason.marginWorst < 0 ? "warning" : ""}>
                {reason.marginWorst.toFixed(2)}
              </td>
              <td>{reason.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
