/**
 * 端到端冒烟脚本：用真实 40 机演出计划跑完整应急收队，
 * 打印可行性、容量、失联机决策、间距违规与短时复核，并写出一份 JSON 记录。
 * 运行：node --import tsx tests/e2e-smoke.ts
 */
import { writeFileSync } from "node:fs";
import { makePlan } from "../src/features/timeline/model/plan";
import { initialFormations } from "../src/features/formations/model/formations";
import { defaultScenario } from "../src/features/emergency/model/scenario";
import { planEmergency } from "../src/features/emergency/model/emergencyPlan";
import { buildReport } from "../src/features/emergency/lib/report";

const plan = makePlan(initialFormations, 40, 5, 5, 5);
const scenario = defaultScenario(plan, plan.count);
const result = planEmergency(plan, scenario);

console.log("演出总时长", plan.total.toFixed(1), "s；失效时刻", result.failureTime, "s");
console.log("失联机", result.lostDrones.map((d) => "#" + (d + 1)).join("、"));
console.log("可行:", result.feasible);
for (const note of result.feasibilityNotes) console.log("  -", note);
console.log("落点占用", result.zoneLoad.map((l) => `${l.zone}:${l.used}/${l.capacity}`).join("  "));
console.log("间距违规", result.violations.length, "组");
console.log(
  "短时复核:",
  result.shortGrace.violations.length,
  "组间距,",
  result.shortGrace.crowdIncidents.length,
  "起人群穿越",
);
const red = result.assignments.filter((a) => a.status === "no-recovery");
console.log("红色无收队路径:", red.map((a) => "#" + (a.drone + 1)).join("、") || "无");
for (const item of result.assignments.filter((a) => a.lost)) {
  console.log(
    `  #${item.drone + 1} -> ${item.zone ?? "无"} 名义+${item.track.landingTime.toFixed(1)}s 最差+${item.worstTrack.landingTime.toFixed(1)}s 短时+${item.shortTrack.landingTime.toFixed(1)}s`,
  );
}

writeFileSync("tests/e2e-record.json", JSON.stringify(result, null, 2));
writeFileSync("tests/e2e-report.txt", buildReport(result));
console.log("\n已写出 tests/e2e-record.json 与 tests/e2e-report.txt");

// 硬性断言
if (result.assignments.length !== 40) throw new Error("应覆盖全部 40 架飞机");
if (result.lostDrones.length < 2) throw new Error("默认场景应包含多架失联机");
for (const item of result.assignments) {
  if (item.track.points[0].t !== 0) throw new Error("轨迹必须保留失效时刻锚点");
}
console.log("端到端断言通过");
