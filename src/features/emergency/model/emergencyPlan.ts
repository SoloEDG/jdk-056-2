import type {
  AssignmentReason,
  DroneAssignment,
  EmergencyResult,
  EmergencyScenario,
  Reachability,
  SampledTrack,
} from "../../../shared/emergency";
import type { ShowPlan } from "../../../shared/document";
import { evaluateReachability } from "../lib/reachability";
import { solveAssignment } from "../lib/assignment";
import { buildTrack } from "../lib/tracks";
import { checkSeparation } from "../lib/separation";
import { handoverAt } from "../lib/showTrajectory";
import { horizontal, padFor, segmentHitsCircle } from "../lib/geometry";
import { refineWithSimulation } from "../lib/refine";

const REPLAY_LOOKBACK = 3;

export function planEmergency(
  plan: ShowPlan,
  scenario: EmergencyScenario,
): EmergencyResult {
  const records = scenario.drones;
  const reachability = new Map<number, Reachability[]>();
  const handovers = new Map(
    records.map((record) => [
      record.drone,
      handoverAt(plan, scenario.failureTime, record),
    ]),
  );
  records.forEach((record) => {
    reachability.set(record.drone, evaluateReachability(scenario, record, handovers.get(record.drone)!));
  });

  const { choices: rawChoices } = solveAssignment(records, reachability, scenario.zones);
  const routeOf = (drone: number, zoneId: string) =>
    reachability.get(drone)!.find((option) => option.zone === zoneId)!.route;
  const choices = refineWithSimulation(
    plan,
    scenario,
    rawChoices,
    (drone) =>
      reachability
        .get(drone)!
        .filter((option) => option.reachableWorst)
        .map((option) => option.zone),
    routeOf,
  );
  const usedCount = new Map<string, number>(scenario.zones.map((zone) => [zone.id, 0]));
  choices.forEach((choice) => {
    if (choice.zone) usedCount.set(choice.zone, (usedCount.get(choice.zone) ?? 0) + 1);
  });
  const zoneLoad = scenario.zones.map((zone) => ({
    zone: zone.id,
    used: usedCount.get(zone.id) ?? 0,
    capacity: zone.capacity,
  }));
  const choiceMap = new Map(choices.map((choice) => [choice.drone, choice.zone]));

  // 同区多机分配区内停机位，避免全部落在圆心造成间距为 0
  const zoneCounters = new Map<string, number>();
  const padTargets = new Map<number, { x: number; y: number }>();
  const zoneUsedCount = new Map(zoneLoad.map((load) => [load.zone, load.used]));
  for (const record of records) {
    const zoneId = choiceMap.get(record.drone);
    if (!zoneId) continue;
    const zone = scenario.zones.find((item) => item.id === zoneId)!;
    const index = zoneCounters.get(zoneId) ?? 0;
    zoneCounters.set(zoneId, index + 1);
    padTargets.set(
      record.drone,
      padFor(zone.center, zone.radius, index, zoneUsedCount.get(zoneId)!),
    );
  }

  const assignments: DroneAssignment[] = records.map((record) => {
    const zoneId = choiceMap.get(record.drone) ?? null;
    const zone = scenario.zones.find((item) => item.id === zoneId) ?? null;
    const options = reachability.get(record.drone)!;
    const ranked = [...options].sort((a, b) => a.horizontal - b.horizontal);
    const fullZones = new Set(
      zoneLoad.filter((load) => load.used >= load.capacity).map((load) => load.zone),
    );
    const reasons: AssignmentReason[] = ranked.map((option, index) => {
      let note: string;
      if (option.zone === zoneId)
        note = option.crossesCrowd ? "选用该落点（绕航避开人群）" : "选用该落点";
      else if (!option.reachableWorst) note = "禁用：" + option.reasons.join("；");
      else if (fullZones.has(option.zone)) note = "未选用：该落点容量已占满";
      else note = "未选用：存在更近的可行落点";
      return {
        zone: option.zone,
        rank: index + 1,
        reachableWorst: option.reachableWorst,
        marginWorst: option.marginWorst,
        crossesCrowd: option.crossesCrowd,
        horizontal: option.horizontal,
        note,
      };
    });
    const target = padTargets.get(record.drone);
    const chosenOption = options.find((option) => option.zone === zoneId);
    const route = chosenOption?.route;
    const track = buildTrack(plan, scenario, record, zone, { mode: "nominal" }, target, route);
    const worstTrack = buildTrack(plan, scenario, record, zone, { mode: "worst" }, target, route);
    const shortTrack = buildTrack(plan, scenario, record, zone, { mode: "short" }, target, route);
    const chosen = chosenOption;
    const decision = zone
      ? `${record.lost ? "失联机" : "在演机"} #${record.drone + 1} 派往 ${zone.name}（就近第 ${
          reasons.find((r) => r.zone === zoneId)?.rank ?? "-"
        } 近，水平 ${chosen!.horizontal.toFixed(1)} m，最差电量落地余量 ${chosen!.marginWorst.toFixed(2)} Wh）`
      : `${record.lost ? "失联机" : "在演机"} #${record.drone + 1} 无可靠收队路径：${options
          .flatMap((option) => option.reasons)
          .join("；") || "全部落点容量不足"}`;
    return {
      drone: record.drone,
      lost: record.lost,
      zone: zoneId,
      status: zone ? "assigned" : "no-recovery",
      delay: handovers.get(record.drone)!.delay,
      decision,
      reachability: options,
      reasons,
      track,
      worstTrack,
      shortTrack,
    };
  });

  const nominalTracks: SampledTrack[] = assignments.map((item) => item.track);
  const violations = checkSeparation(
    nominalTracks,
    scenario.separation,
    scenario.sampleStep,
    scenario.failureTime,
  );

  // 短时继续飞替代情形复核
  const shortTracks = assignments.map((item) => item.shortTrack);
  const shortViolations = checkSeparation(
    shortTracks,
    scenario.separation,
    scenario.sampleStep,
    scenario.failureTime,
  );
  // 短时继续飞替代情形复核：提前接管后重新规划绕航，检查是否仍有直穿人群
  const crowdIncidents = assignments
    .filter((item) => item.lost && item.zone)
    .map((item) => {
      const droneRecord = scenario.drones.find((r) => r.drone === item.drone)!;
      const shortHandover = handoverAt(
        plan,
        scenario.failureTime,
        droneRecord,
        Math.min(item.delay, 2),
      );
      const zone = scenario.zones.find((z) => z.id === item.zone)!;
      const crowds = scenario.crowds
        .filter((crowd) =>
          segmentHitsCircle(
            horizontal(shortHandover.position),
            zone.center,
            crowd.center,
            crowd.radius,
          ),
        )
        .map((crowd) => crowd.id);
      return { drone: item.drone, zone: item.zone!, crowds };
    })
    .filter((incident) => incident.crowds.length > 0);

  const unrecovered = assignments.filter((item) => item.status === "no-recovery");
  const feasibilityNotes: string[] = [];
  const preExistingCount = violations.filter((v) => v.preExisting).length;
  const introducedCount = violations.length - preExistingCount;
  if (unrecovered.length === 0)
    feasibilityNotes.push(`全部 ${records.length} 架飞机在最差电量下均有可达且绕开人群的落点。`);
  else
    feasibilityNotes.push(
      `${unrecovered.length} 架无可靠收队路径：${unrecovered
        .map((item) => "#" + (item.drone + 1))
        .join("、")}`,
    );
  feasibilityNotes.push(
    introducedCount === 0
      ? `回收方案未引入新的间距冲突（连续间距 ≥ ${scenario.separation} m，步长 ${scenario.sampleStep} s，含仍在演出飞机）。`
      : `回收方案引入 ${introducedCount} 组间距低于 ${scenario.separation} m 的冲突。`,
  );
  if (preExistingCount > 0)
    feasibilityNotes.push(
      `另有 ${preExistingCount} 组间距冲突在失效时刻即已存在（编队固有，非本方案引入）。`,
    );
  feasibilityNotes.push(
    shortViolations.length === 0 && crowdIncidents.length === 0
      ? "短时继续飞（grace ≤ 2 s）替代情形复核通过。"
      : "短时继续飞替代情形存在风险，详见复核记录。",
  );
  zoneLoad.forEach((load) => {
    if (load.used > load.capacity)
      feasibilityNotes.push(`落点 ${load.zone} 超出容量（${load.used}/${load.capacity}）。`);
  });

  const horizon = Math.max(...nominalTracks.map((track) => track.landingTime));
  return {
    generatedAt: new Date().toISOString(),
    failureTime: scenario.failureTime,
    feasible: unrecovered.length === 0 && violations.length === 0,
    feasibilityNotes,
    scenario,
    lostDrones: records.filter((record) => record.lost).map((record) => record.drone),
    assignments,
    violations,
    shortGrace: { violations: shortViolations, crowdIncidents },
    zoneLoad,
    replay: {
      start: Math.max(0, scenario.failureTime - REPLAY_LOOKBACK),
      end: scenario.failureTime + horizon,
      step: scenario.sampleStep,
    },
  };
}
