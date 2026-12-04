import type { DroneEnergy, EmergencyScenario } from "../../../shared/emergency";
import type { ShowPlan } from "../../../shared/document";
import { positionsAt } from "../../preview/model/positions";
import { evaluateReachability } from "../lib/reachability";
import { handoverAt } from "../lib/showTrajectory";

export const DEFAULT_ZONES = [
  { id: "L1", name: "北区落点", center: { x: -38, y: -30 }, radius: 7, capacity: 14 },
  { id: "L2", name: "东区落点", center: { x: 40, y: -24 }, radius: 7, capacity: 12 },
  { id: "L3", name: "南区落点", center: { x: 6, y: 34 }, radius: 6, capacity: 10 },
  { id: "L4", name: "西区备用", center: { x: -48, y: 18 }, radius: 5, capacity: 6 },
];

export const DEFAULT_CROWDS = [
  { id: "C1", name: "主观众区", center: { x: 22, y: 10 }, radius: 6 },
  { id: "C2", name: "舞台人群", center: { x: -22, y: 16 }, radius: 5 },
];

/**
 * 基于失效时刻实际位置生成每架飞机的能量记录：
 * 多数飞机电量充裕；指定几架低电量并标记为失联，
 * 其中至少一架在默认场景下处于任何落点都飞不到的边缘，用于演示红色标记。
 */
export function defaultDroneRecords(
  plan: ShowPlan,
  failureTime: number,
  count: number,
): DroneEnergy[] {
  const positions = positionsAt(plan, failureTime).slice(0, count);
  // 距所有落点最远的若干架，作为低电量失联机
  const farthest = positions
    .map((p, drone) => ({
      drone,
      nearest: Math.min(
        ...DEFAULT_ZONES.map((zone) => Math.hypot(p.x - zone.center.x, p.y - zone.center.y)),
      ),
    }))
    .sort((a, b) => b.nearest - a.nearest);
  const lost = new Set(farthest.slice(0, 4).map((item) => item.drone));
  const baseScenario: EmergencyScenario = {
    failureTime,
    separation: 2.4,
    powerDraw: 160,
    reserve: 0.5,
    cruiseCap: 5,
    sampleStep: 0.5,
    drones: [],
    zones: DEFAULT_ZONES.map((zone) => ({ ...zone })),
    crowds: DEFAULT_CROWDS.map((crowd) => ({ ...crowd })),
  };
  return positions.map((_, drone) => {
    const isLost = lost.has(drone);
    const provisional: DroneEnergy = {
      drone,
      lost: isLost,
      energyLow: 20,
      energyHigh: 24,
      landingSpeed: 2.2 + (drone % 4) * 0.25,
      grace: isLost ? 4 + (drone % 3) * 2 : 0,
    };
    if (!isLost) {
      return { ...provisional, energyLow: 12 + (drone % 5) * 1.4, energyHigh: 16 + (drone % 4) * 1.2 };
    }
    // 用真实可达性模型求最近落点的实际能量需求，再按远近差异化配平：
    // 最远一架 0.9 倍（临界不可达，标红演示），其余 1.15 倍（边缘可达）
    const handover = handoverAt(plan, failureTime, provisional);
    const needs = evaluateReachability(baseScenario, provisional, handover)
      .map((option) => option.energyNeeded + baseScenario.reserve)
      .sort((a, b) => a - b);
    const rank = farthest.findIndex((item) => item.drone === drone);
    const factor = rank === 0 ? 0.9 : 1.15;
    const energyLow = Math.round(needs[0] * factor * 100) / 100;
    return {
      ...provisional,
      energyLow,
      energyHigh: Math.round(energyLow * 1.35 * 100) / 100,
    };
  });
}

export function defaultScenario(plan: ShowPlan, count: number): EmergencyScenario {
  const failureTime = Math.round(plan.total * 0.42 * 10) / 10;
  return {
    failureTime,
    separation: 2.4,
    powerDraw: 160,
    reserve: 0.5,
    cruiseCap: 5,
    sampleStep: 0.5,
    drones: defaultDroneRecords(plan, failureTime, count),
    zones: DEFAULT_ZONES.map((zone) => ({ ...zone })),
    crowds: DEFAULT_CROWDS.map((crowd) => ({ ...crowd })),
  };
}
