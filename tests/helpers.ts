import { test } from "node:test";
import assert from "node:assert/strict";
import type { ShowPlan, Vec3, Formation, FlightPath } from "../src/shared/document";
import type { DroneEnergy, EmergencyScenario, LandingZone, CrowdZone } from "../src/shared/emergency";
import { segmentHitsCircle, dist2d } from "../src/features/emergency/lib/geometry";

test("线段与圆相交判定：穿过、相离、端点在内", () => {
  const c = { x: 0, y: 0 };
  assert.equal(segmentHitsCircle({ x: -10, y: 0 }, { x: 10, y: 0 }, c, 2), true);
  assert.equal(segmentHitsCircle({ x: -10, y: 5 }, { x: 10, y: 5 }, c, 2), false);
  assert.equal(segmentHitsCircle({ x: 1, y: 0 }, { x: 10, y: 0 }, c, 2), true);
  assert.equal(segmentHitsCircle({ x: 0, y: 0 }, { x: 0, y: 0 }, c, 1), true);
});

test("平面距离计算", () => {
  assert.equal(dist2d({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
});

/** 构造静止悬停的最小演出计划（飞机全程位于 fixed 位置） */
export function staticPlan(positions: Vec3[], duration = 20): ShowPlan {
  const formation: Formation = {
    id: "f",
    name: "静止",
    kind: "ring",
    center: { x: 0, y: 0, z: 0 },
    scale: 1,
    hold: duration,
    duration,
  };
  const paths: FlightPath[] = positions.map((p, drone) => ({ drone, points: [p, p, p, p] }));
  const leg = {
    from: "f",
    to: "f",
    start: 0,
    duration,
    end: duration,
    paths,
    peakSpeed: 0,
  };
  return { formations: [formation], legs: [leg], total: duration, count: positions.length };
}

export function makeScenario(
  drones: DroneEnergy[],
  zones: LandingZone[],
  crowds: CrowdZone[] = [],
  failureTime = 5,
): EmergencyScenario {
  return {
    failureTime,
    separation: 2.4,
    powerDraw: 160,
    reserve: 0.5,
    cruiseCap: 5,
    sampleStep: 0.5,
    drones,
    zones,
    crowds,
  };
}

export function record(
  drone: number,
  lost: boolean,
  energyLow: number,
  energyHigh: number,
  grace = 4,
  landingSpeed = 2.4,
): DroneEnergy {
  return { drone, lost, energyLow, energyHigh, landingSpeed, grace };
}
