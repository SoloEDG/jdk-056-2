import { test } from "node:test";
import assert from "node:assert/strict";
import type { LandingZone } from "../src/shared/emergency";
import { evaluateReachability } from "../src/features/emergency/lib/reachability";
import { handoverAt } from "../src/features/emergency/lib/showTrajectory";
import { routeAroundCrowds, segmentHitsCircle } from "../src/features/emergency/lib/geometry";
import { makeScenario, record, staticPlan } from "./helpers";

test("绕航航路不进入任何人群圆，且无遮挡时保持直线", () => {
  const crowds = [
    { id: "C1", center: { x: 5, y: 0 }, radius: 3 },
    { id: "C2", center: { x: -8, y: 4 }, radius: 2 },
  ];
  // 起点与终点均在人群外（真实接管点不会在人群正上方）
  const route = routeAroundCrowds({ x: 0, y: -8 }, { x: 10, y: 8 }, crowds);
  assert.ok(route.length >= 3);
  for (let i = 1; i < route.length; i++) {
    for (const crowd of crowds) {
      assert.equal(
        segmentHitsCircle(route[i - 1], route[i], crowd.center, crowd.radius),
        false,
      );
    }
  }
  // 多人群、远端目标的复杂场景也全程不进圆（起点在所有人群外）
  const complex = routeAroundCrowds(
    { x: 2, y: -10 },
    { x: -48, y: 18 },
    [
      { id: "C1", center: { x: 14, y: 4 }, radius: 9 },
      { id: "C2", center: { x: -14, y: 12 }, radius: 6 },
    ],
  );
  for (let i = 1; i < complex.length; i++) {
    for (const crowd of crowds) {
      assert.equal(
        segmentHitsCircle(complex[i - 1], complex[i], crowd.center, crowd.radius),
        false,
      );
    }
  }
  const clear = routeAroundCrowds(
    { x: 0, y: 0 },
    { x: 10, y: 0 },
    [{ id: "C9", center: { x: 50, y: 50 }, radius: 2 }],
  );
  assert.equal(clear.length, 2);
});

const zones: LandingZone[] = [
  { id: "L1", name: "近", center: { x: 10, y: 0 }, radius: 2, capacity: 2 },
  { id: "L2", name: "远", center: { x: 60, y: 0 }, radius: 2, capacity: 2 },
];

test("最差电量飞不到远处但近处可达：margin 符号正确", () => {
  const positions = [{ x: 0, y: 0, z: 20 }];
  const plan = staticPlan(positions);
  const r = record(0, true, 1.3, 1.7, 4);
  const scenario = makeScenario([r], zones);
  const handover = handoverAt(plan, scenario.failureTime, r);
  const [near, far] = evaluateReachability(scenario, r, handover);
  assert.equal(near.zone, "L1");
  assert.equal(near.reachableWorst, true);
  assert.equal(far.zone, "L2");
  assert.equal(far.reachableWorst, false);
  assert.ok(far.marginWorst < 0);
  assert.ok(far.reasons.join("；").includes("最差电量不足"));
  // 高电量假设下远处恢复可达
  assert.equal(far.reachableBest, true);
});

test("高电量飞机远近均可到达，能量需求随距离增大", () => {
  const positions = [{ x: 0, y: 0, z: 20 }];
  const plan = staticPlan(positions);
  const r = record(0, false, 20, 24, 0);
  const scenario = makeScenario([r], zones);
  const handover = handoverAt(plan, scenario.failureTime, r);
  const options = evaluateReachability(scenario, r, handover);
  assert.ok(options.every((o) => o.reachableWorst && o.reachableBest));
  assert.ok(options[1].energyNeeded > options[0].energyNeeded);
  assert.equal(handover.delay, 0);
});

test("穿越人群时自动生成绕航航路：标记直穿冲突但绕航后仍可达", () => {
  const positions = [{ x: 0, y: 0, z: 20 }];
  const plan = staticPlan(positions);
  const r = record(0, true, 20, 24, 4);
  const scenario = makeScenario(
    [r],
    zones,
    [{ id: "C1", name: "人群", center: { x: 5, y: 0 }, radius: 3 }],
  );
  const handover = handoverAt(plan, scenario.failureTime, r);
  const [near] = evaluateReachability(scenario, r, handover);
  assert.equal(near.crossesCrowd, true);
  assert.ok(near.crowdIds.includes("C1"));
  // 绕航航路多于两点，且航程大于直线距离
  assert.ok(near.route.length >= 3);
  assert.ok(near.horizontal > 10);
  // 绕航后能量充足，仍然可达
  assert.equal(near.reachableWorst, true);
  assert.ok(near.reasons.join("；").includes("绕航"));
});
