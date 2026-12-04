import type { EmergencyResult } from "../../../shared/emergency";

export function buildReport(result: EmergencyResult): string {
  const lines: string[] = [];
  const scenario = result.scenario;
  lines.push("无人机失联应急收队决策记录");
  lines.push("=".repeat(34));
  lines.push(`生成时间：${result.generatedAt}`);
  lines.push(`失效时刻：${result.failureTime.toFixed(1)} s（回放窗口 ${result.replay.start.toFixed(1)} – ${result.replay.end.toFixed(1)} s）`);
  lines.push(
    `失联机：${result.lostDrones.map((d) => "#" + (d + 1)).join("、") || "无"}；在演机同步参与收队与间距检查`,
  );
  lines.push(
    `参数：间距 ${scenario.separation} m｜功耗 ${scenario.powerDraw} W｜落地预留 ${scenario.reserve} Wh｜平飞上限 ${scenario.cruiseCap} m/s｜采样步长 ${scenario.sampleStep} s`,
  );
  lines.push("");
  lines.push(`可行性结论：${result.feasible ? "可完成整组避让与降落" : "存在红色风险，无可靠整组收队路径"}`);
  result.feasibilityNotes.forEach((note) => lines.push(`  - ${note}`));
  lines.push("");
  lines.push("落点容量");
  lines.push("-".repeat(34));
  result.zoneLoad.forEach((load) => {
    lines.push(
      `  ${load.zone}：${load.used}/${load.capacity}${load.used > load.capacity ? "（超容）" : ""}`,
    );
  });
  lines.push("");
  lines.push("逐机决策与落点选择依据");
  lines.push("-".repeat(34));
  result.assignments.forEach((item) => {
    lines.push("");
    lines.push(`#${item.drone + 1} ${item.lost ? "[失联]" : "[在演]"} ${item.decision}`);
    const record = scenario.drones.find((r) => r.drone === item.drone)!;
    lines.push(
      `  剩余能量 ${record.energyLow.toFixed(2)}–${record.energyHigh.toFixed(2)} Wh｜可控下降 ${record.landingSpeed.toFixed(2)} m/s｜失联续飞最长 ${record.grace} s`,
    );
    if (item.status === "no-recovery") lines.push("  *** 标红：无可靠收队路径 ***");
    item.reasons.forEach((reason) => {
      lines.push(
        `  第${reason.rank}近 ${reason.zone}：${reason.horizontal.toFixed(1)} m｜最差余量 ${reason.marginWorst.toFixed(2)} Wh${
          reason.crossesCrowd ? "｜穿人群" : ""
        }｜${reason.note}`,
      );
    });
    lines.push(
      `  见证轨迹：名义落地 +${item.track.landingTime.toFixed(1)} s｜最差电量 +${item.worstTrack.landingTime.toFixed(1)} s｜短时续飞 +${item.shortTrack.landingTime.toFixed(1)} s`,
    );
  });
  lines.push("");
  lines.push("连续间距检查（含仍在演出飞机）");
  lines.push("-".repeat(34));
  if (result.violations.length === 0) lines.push("  未见低于间距要求的机对。");
  result.violations.forEach((v) => {
    lines.push(
      `  #${v.first + 1} / #${v.second + 1}：t=${v.time.toFixed(2)} s，间距 ${v.distance.toFixed(2)} m`,
    );
  });
  lines.push("");
  lines.push("短时继续飞替代情形复核（grace 压缩至 ≤ 2 s）");
  lines.push("-".repeat(34));
  if (result.shortGrace.violations.length === 0) lines.push("  间距复核通过。");
  result.shortGrace.violations.forEach((v) => {
    lines.push(
      `  间距 #${v.first + 1} / #${v.second + 1}：t=${v.time.toFixed(2)} s，${v.distance.toFixed(2)} m`,
    );
  });
  if (result.shortGrace.crowdIncidents.length === 0) lines.push("  无人群穿越。");
  result.shortGrace.crowdIncidents.forEach((incident) => {
    lines.push(
      `  #${incident.drone + 1} → ${incident.zone} 提前接管后穿越人群：${incident.crowds.join("、")}`,
    );
  });
  return lines.join("\n");
}

export function downloadRecord(result: EmergencyResult) {
  const payload = {
    type: "emergency-recovery-record",
    version: 1,
    units: "meters-seconds-watts",
    ...result,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json",
  });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = `emergency-recovery-t${result.failureTime.toFixed(1)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

export function downloadReport(result: EmergencyResult) {
  const blob = new Blob([buildReport(result)], { type: "text/plain;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = href;
  link.download = `emergency-recovery-t${result.failureTime.toFixed(1)}.txt`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}
