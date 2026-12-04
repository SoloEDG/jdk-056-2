import type {
  DroneEnergy,
  EmergencyScenario,
  Reachability,
} from "../../../shared/emergency";
import type { Handover } from "./showTrajectory";
import { horizontal, polylineLength, routeAroundCrowds, segmentHitsCircle } from "./geometry";

export function evaluateReachability(
  scenario: EmergencyScenario,
  record: DroneEnergy,
  handover: Handover,
): Reachability[] {
  const startXY = horizontal(handover.position);
  // 安全边距 = 固定余量 + 一个采样步长内平飞可能偏移的距离（覆盖离散化误差）
  const margin = 1.5 + scenario.cruiseCap * scenario.sampleStep;
  return scenario.zones.map((zone) => {
    const straight = Math.hypot(zone.center.x - startXY.x, zone.center.y - startXY.y);
    // 绕开全部人群区的水平航路与航程
    const route = routeAroundCrowds(
      startXY,
      zone.center,
      scenario.crowds.map((crowd) => ({ id: crowd.id, center: crowd.center, radius: crowd.radius })),
      margin,
    );
    const horizontalDistance = polylineLength(route);
    const altitude = Math.max(0, handover.position.z);
    const distance3d = Math.hypot(horizontalDistance, altitude);
    const horizontalSeconds = horizontalDistance / scenario.cruiseCap;
    const descentSeconds = altitude / record.landingSpeed;
    const flightSeconds = horizontalSeconds + descentSeconds;
    const energyNeeded = (scenario.powerDraw * (handover.delay + flightSeconds)) / 3600;
    const marginWorst = record.energyLow - scenario.reserve - energyNeeded;
    const marginBest = record.energyHigh - scenario.reserve - energyNeeded;
    // 直连是否穿人群（按原始半径，用于报告说明原始冲突）
    const crowdIds = scenario.crowds
      .filter((crowd) => segmentHitsCircle(startXY, zone.center, crowd.center, crowd.radius))
      .map((crowd) => crowd.id);
    const crossesCrowd = crowdIds.length > 0;
    // 是否需要绕航：按含采样误差的安全边距判定
    const needsDetour = scenario.crowds.some((crowd) =>
      segmentHitsCircle(startXY, zone.center, crowd.center, crowd.radius + margin),
    );
    // 接管点本身已在某个人群上方：任何航路都需先穿出禁入区，标记为不可规划
    const startInside = scenario.crowds.filter((crowd) =>
      segmentHitsCircle(startXY, startXY, crowd.center, crowd.radius),
    );
    const startBlocked = startInside.length > 0;
    const reachableWorst = marginWorst >= 0 && !startBlocked;
    const reachableBest = marginBest >= 0 && !startBlocked;
    const reasons: string[] = [];
    if (startBlocked)
      reasons.push(`接管点位于禁入人群区（${startInside.map((c) => c.id).join("、")}）上方，需人工干预`);
    if (crossesCrowd)
      reasons.push(`直连穿越禁入人群区（${crowdIds.join("、")}），已生成绕航航路（航程 ${horizontalDistance.toFixed(1)} m，直线 ${straight.toFixed(1)} m）`);
    else if (needsDetour)
      reasons.push(`贴近禁入人群区，已按 ${margin.toFixed(1)} m 安全边距绕航（航程 ${horizontalDistance.toFixed(1)} m）`);
    if (marginWorst < 0)
      reasons.push(
        `最差电量不足：需 ${energyNeeded.toFixed(2)} Wh，剩余 ${record.energyLow.toFixed(2)} Wh，落地预留 ${scenario.reserve} Wh`,
      );
    else if (marginBest < 0)
      reasons.push(
        `最好电量仍不足：需 ${energyNeeded.toFixed(2)} Wh，剩余 ${record.energyHigh.toFixed(2)} Wh`,
      );
    return {
      drone: record.drone,
      zone: zone.id,
      reachableWorst,
      reachableBest,
      horizontal: horizontalDistance,
      distance3d,
      delay: handover.delay,
      flightSeconds,
      energyNeeded,
      energyWorst: record.energyLow,
      energyBest: record.energyHigh,
      marginWorst,
      marginBest,
      crossesCrowd,
      crowdIds,
      route,
      reasons,
    };
  });
}
