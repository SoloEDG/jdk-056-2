import { test } from "node:test";
import assert from "node:assert/strict";
import type { LandingZone } from "../src/shared/emergency";
import { planEmergency } from "../src/features/emergency/model/emergencyPlan";
import { checkSeparation, trackAt } from "../src/features/emergency/lib/separation";
import { buildTrack } from "../src/features/emergency/lib/tracks";
import { makeScenario, record, staticPlan } from "./helpers";

const zones: LandingZone[] = [
  { id: "L1", name: "落点A", center: { x: 0, y: 42 }, radius: 4, capacity: 4 },
  { id: "L2", name: "落点B", center: { x: 0, y: -42 }, radius: 4, capacity: 4 },
];

test("完整编排：全部可回收、含在演机、三种见证轨迹齐全且失效前锚点保留", () => {
  const positions = [
    { x: 0, y: 0, z: 20 },
    { x: 4, y: 0, z: 20 },
    { x: 0, y: 30, z: 20 },
  ];
  const plan = staticPlan(positions);
  const records = [
    record(0, true, 10, 12, 4),
    record(1, true, 10, 12, 4),
    record(2, false, 14, 16, 0),
  ];
  const scenario = makeScenario(records, zones, [], 5);
  const result = planEmergency(plan, scenario);
  assert.equal(result.feasible, true);
  assert.deepEqual(result.lostDrones, [0, 1]);
  assert.ok(result.assignments.every((a) => a.status === "assigned"));
  assert.ok(result.assignments.every((a) => a.track.points[0].t === 0));
  assert.deepEqual(result.assignments[0].track.points[0].p, positions[0]);
  // 三种见证轨迹
  for (const item of result.assignments) {
    assert.ok(item.track.points.length > 2);
    assert.ok(item.worstTrack.points.length > 2);
    assert.ok(item.shortTrack.points.length > 2);
  }
  // 失联机短时续飞落地更早（grace 被压缩）
  const lost = result.assignments[0];
  assert.ok(lost.shortTrack.landingTime < lost.track.landingTime);
  // 在演机无 grace，三种轨迹落地时刻相同
  const active = result.assignments[2];
  assert.equal(active.shortTrack.landingTime, active.track.landingTime);
  // 最差电量轨迹逐点余电单调不增且不超过能量下界
  for (let i = 1; i < lost.worstTrack.points.length; i++) {
    assert.ok(
      lost.worstTrack.points[i].energyWorst <=
        lost.worstTrack.points[i - 1].energyWorst + 1e-9,
    );
    assert.ok(lost.worstTrack.points[i].energyWorst <= records[0].energyLow + 1e-9);
  }
  // 同区多机使用不同停机位，落地不重合
  const ends = result.assignments.map((a) => a.track.points.at(-1)!.p);
  for (let i = 0; i < ends.length; i++)
    for (let j = i + 1; j < ends.length; j++) {
      const d = Math.hypot(
        ends[i].x - ends[j].x,
        ends[i].y - ends[j].y,
        ends[i].z - ends[j].z,
      );
      assert.ok(d > 0, `停机位不应重合，实际间距 ${d}`);
    }
});

test("无可靠收队路径：所有落点都不可达时明确标红", () => {
  const positions = [{ x: 0, y: 0, z: 40 }];
  const plan = staticPlan(positions);
  const records = [record(0, true, 0.2, 0.3, 4)];
  const scenario = makeScenario(records, zones);
  const result = planEmergency(plan, scenario);
  assert.equal(result.feasible, false);
  assert.equal(result.assignments[0].status, "no-recovery");
  assert.equal(result.assignments[0].zone, null);
  assert.ok(result.feasibilityNotes.join("；").includes("无可靠收队路径"));
});

test("连续间距检查：两架同点起飞被派同一容量区时触发违规（停机位也无法拉开）", () => {
  const plan = staticPlan([
    { x: 0, y: 0, z: 10 },
    { x: 0, y: 0, z: 10 },
  ]);
  const sameZone: LandingZone[] = [{ ...zones[0], capacity: 2 }];
  const records = [
    record(0, true, 12, 14, 0),
    record(1, false, 12, 14, 0),
  ];
  const result = planEmergency(plan, makeScenario(records, sameZone, [], 5));
  // 起飞即同点，必然在 t=0 触发间距违规
  assert.ok(result.violations.length >= 1);
  assert.ok(result.violations[0].distance < result.scenario.separation);
  assert.equal(result.feasible, false);

  // 起点分离 30m 时，即便同区也能靠停机位保持间距，方案可行
  const farPlan = staticPlan([
    { x: 0, y: 0, z: 10 },
    { x: 30, y: 0, z: 10 },
  ]);
  const farResult = planEmergency(farPlan, makeScenario(records, zones, [], 5));
  assert.equal(
    farResult.violations.filter((v) => !v.preExisting).length,
    0,
  );
  assert.equal(farResult.feasible, true);
});

test("trackAt 分段线性插值与端点钳制", () => {
  const plan = staticPlan([{ x: 0, y: 0, z: 12 }]);
  const r = record(0, true, 12, 14, 4);
  const scenario = makeScenario([r], zones);
  const track = buildTrack(plan, scenario, r, zones[0], { mode: "nominal" });
  const mid = trackAt(track, track.landingTime / 2);
  assert.ok(mid);
  const end = trackAt(track, track.landingTime + 50);
  assert.equal(end!.z, 0);
  assert.equal(trackAt(track, -1), null);
});

test("间距检查空窗与时间换算回绝对时刻", () => {
  const plan = staticPlan([
    { x: 0, y: 0, z: 10 },
    { x: 40, y: 0, z: 10 },
  ]);
  const records = [
    record(0, true, 12, 14, 0),
    record(1, false, 12, 14, 0),
  ];
  const result = planEmergency(plan, makeScenario(records, zones, [], 5));
  // 两架起点相距 40m，回收不引入新冲突，回放窗口包含失效前缓冲
  assert.ok(result.replay.start < result.failureTime);
  assert.ok(result.replay.end > result.failureTime);
  assert.equal(result.violations.filter((v) => !v.preExisting).length, 0);
});
