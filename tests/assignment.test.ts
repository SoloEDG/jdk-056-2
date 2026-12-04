import { test } from "node:test";
import assert from "node:assert/strict";
import type { LandingZone, Reachability } from "../src/shared/emergency";
import { solveAssignment } from "../src/features/emergency/lib/assignment";
import { makeScenario, record } from "./helpers";

function option(
  drone: number,
  zone: string,
  horizontal: number,
  reachableWorst: boolean,
  marginWorst = 2,
): Reachability {
  return {
    drone,
    zone,
    reachableWorst,
    reachableBest: reachableWorst,
    horizontal,
    distance3d: horizontal,
    delay: 0,
    flightSeconds: horizontal / 5,
    energyNeeded: 1,
    energyWorst: 3,
    energyBest: 4,
    marginWorst,
    marginBest: marginWorst + 1,
    crossesCrowd: false,
    crowdIds: [],
    route: [{ x: 0, y: 0 }, { x: horizontal, y: 0 }],
    reasons: [],
  };
}

const zones: LandingZone[] = [
  { id: "L1", name: "近", center: { x: 0, y: 0 }, radius: 2, capacity: 1 },
  { id: "L2", name: "远", center: { x: 50, y: 0 }, radius: 2, capacity: 2 },
];

test("最近落点容量为 1 时，第二架整体改派远处", () => {
  const records = [record(0, true, 3, 4), record(1, true, 3, 4)];
  const reachability = new Map<number, Reachability[]>([
    [0, [option(0, "L1", 10, true), option(0, "L2", 60, true)]],
    [1, [option(1, "L1", 12, true), option(1, "L2", 55, true)]],
  ]);
  const { choices, zoneLoad, recovered } = solveAssignment(records, reachability, zones);
  assert.equal(recovered, 2);
  const map = new Map(choices.map((c) => [c.drone, c.zone]));
  assert.equal(map.get(0), "L1");
  assert.equal(map.get(1), "L2");
  assert.deepEqual(
    zoneLoad.find((l) => l.zone === "L1"),
    { zone: "L1", used: 1, capacity: 1 },
  );
});

test("最差电量下远处不可达的飞机在容量占满时标为无落点", () => {
  const records = [record(0, true, 3, 4), record(1, true, 3, 4)];
  const reachability = new Map<number, Reachability[]>([
    [0, [option(0, "L1", 10, true)]],
    [1, [option(1, "L1", 12, true)]],
  ]);
  const { choices, recovered } = solveAssignment(records, reachability, [zones[0]]);
  assert.equal(recovered, 1);
  const map = new Map(choices.map((c) => [c.drone, c.zone]));
  assert.equal(map.get(0), "L1");
  assert.equal(map.get(1), null);
});

test("总容量不足时最大化可回收数量并给出超容信息", () => {
  const tinyZones: LandingZone[] = [{ ...zones[0], capacity: 1 }];
  const records = [record(0, true, 3, 4), record(1, true, 3, 4), record(2, false, 10, 12)];
  const reachability = new Map<number, Reachability[]>(
    records.map((r) => [r.drone, [option(r.drone, "L1", 10 + r.drone, true)]]),
  );
  const { recovered, zoneLoad } = solveAssignment(records, reachability, tinyZones);
  assert.equal(recovered, 1);
  assert.equal(zoneLoad[0].used, 1);
});

test("场景参数透传不变", () => {
  const scenario = makeScenario([record(0, true, 3, 4)], zones);
  assert.equal(scenario.zones.length, 2);
  assert.equal(scenario.separation, 2.4);
});
