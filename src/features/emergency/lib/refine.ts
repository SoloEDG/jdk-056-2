import type {
  EmergencyScenario,
  SampledTrack,
} from "../../../shared/emergency";
import type { ShowPlan } from "../../../shared/document";
import type { AssignmentChoice } from "./assignment";
import { buildTrack } from "./tracks";
import { checkSeparation } from "./separation";
import { padFor } from "./geometry";

type SimInput = {
  plan: ShowPlan;
  scenario: EmergencyScenario;
  choices: AssignmentChoice[];
  reachableZones: (drone: number) => string[];
};

/** 按当前分配构造全部见证轨迹（含停机位与绕航） */
function simulate({ plan, scenario, choices, routeOf }: SimInput & {
  routeOf?: (drone: number, zone: string) => { x: number; y: number }[];
}): SampledTrack[] {
  const usedCount = new Map<string, number>();
  choices.forEach((choice) => {
    if (choice.zone) usedCount.set(choice.zone, (usedCount.get(choice.zone) ?? 0) + 1);
  });
  const counters = new Map<string, number>();
  return choices.map((choice) => {
    const record = scenario.drones.find((r) => r.drone === choice.drone)!;
    const zone = scenario.zones.find((z) => z.id === choice.zone) ?? null;
    let target: { x: number; y: number } | undefined;
    let route: { x: number; y: number }[] | undefined;
    if (zone) {
      const index = counters.get(zone.id) ?? 0;
      counters.set(zone.id, index + 1);
      target = padFor(zone.center, zone.radius, index, usedCount.get(zone.id)!);
      route = routeOf?.(choice.drone, zone.id);
    }
    return buildTrack(plan, scenario, record, zone, { mode: "nominal" }, target, route);
  });
}

/**
 * 基于真实轨迹仿真的分配反馈优化：
 * 在不减少可回收数量的前提下，逐轮把间距违规机对中的一方改派到其它可达区，
 * 直到无新增（非失效既存）违规或无可改派。
 */
export function refineWithSimulation(
  plan: ShowPlan,
  scenario: EmergencyScenario,
  choices: AssignmentChoice[],
  reachableZones: (drone: number) => string[],
  routeOf?: (drone: number, zone: string) => { x: number; y: number }[],
): AssignmentChoice[] {
  let current = choices.map((choice) => ({ ...choice }));
  const recoveredCount = current.filter((choice) => choice.zone).length;
  const zoneById = new Map(scenario.zones.map((zone) => [zone.id, zone]));
  const sim = (next: AssignmentChoice[]) =>
    simulate({ plan, scenario, choices: next, reachableZones, routeOf });

  for (let pass = 0; pass < 8; pass++) {
    const tracks = sim(current);
    const violations = checkSeparation(tracks, scenario.separation, scenario.sampleStep, scenario.failureTime);
    const introduced = violations.filter((v) => !v.preExisting);
    if (introduced.length === 0) break;

    const loadOf = (zoneId: string) =>
      current.filter((choice) => choice.zone === zoneId).length;
    let improved = false;
    for (const violation of introduced) {
      const pair = [violation.first, violation.second];
      for (const drone of pair) {
        const choice = current.find((c) => c.drone === drone)!;
        if (!choice.zone) continue;
        const alternatives = reachableZones(drone).filter(
          (id) => id !== choice.zone && loadOf(id) < zoneById.get(id)!.capacity,
        );
        if (alternatives.length === 0) continue;
        alternatives.sort((a, b) => loadOf(a) - loadOf(b));
        const trial = current.map((c) =>
          c.drone === drone ? { ...c, zone: alternatives[0] } : c,
        );
        const trialViolations = checkSeparation(
          sim(trial),
          scenario.separation,
          scenario.sampleStep,
          scenario.failureTime,
        ).filter((v) => !v.preExisting).length;
        if (trialViolations < introduced.length) {
          current = trial;
          improved = true;
          break;
        }
      }
      if (improved) break;
    }
    if (!improved) break;
  }

  if (current.filter((choice) => choice.zone).length < recoveredCount) return choices;
  // 硬性容量约束：任何改派都不得超出落点容量，否则整体回退
  const capacityOk = scenario.zones.every((zone) => {
    const used = current.filter((choice) => choice.zone === zone.id).length;
    return used <= zone.capacity;
  });
  if (!capacityOk) return choices;
  return current;
}
