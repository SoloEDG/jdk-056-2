import type {
  DroneEnergy,
  EmergencyScenario,
  LandingZone,
  SampledPoint,
  SampledTrack,
} from "../../../shared/emergency";
import type { ShowPlan, Vec3 } from "../../../shared/document";
import { linearSamples, handoverAt, showPosition } from "./showTrajectory";
import { lerp3 } from "./geometry";

const SHORT_GRACE_CAP = 2;

function segmentDuration(
  a: Vec3,
  b: Vec3,
  landingSpeed: number,
  cruiseCap: number,
): number {
  const horizontal = Math.hypot(b.x - a.x, b.y - a.y);
  const vertical = Math.abs(b.z - a.z);
  if (horizontal === 0) return vertical / landingSpeed;
  const byHorizontal = horizontal / cruiseCap;
  const byVertical = vertical > 0 ? vertical / landingSpeed : 0;
  return Math.max(byHorizontal, byVertical);
}

export type BuildTrackOptions = {
  mode: "nominal" | "worst" | "short";
  graceOverride?: number;
};

/**
 * 生成单架飞机的见证轨迹：
 * - nominal：按记录的 grace；
 * - worst：能量按最差电量逐点标注（grace 不变）；
 * - short：失联机 grace 压缩到 min(grace, 2s)，提前接管。
 * 回收段沿 routeXY 绕航折线平飞（保持高度），最后垂直下降。
 * 失效前只保留失效时刻的实际演出位置作为轨迹起点。
 */
export function buildTrack(
  plan: ShowPlan,
  scenario: EmergencyScenario,
  record: DroneEnergy,
  zone: LandingZone | null,
  options: BuildTrackOptions,
  targetXY?: { x: number; y: number },
  routeXY?: { x: number; y: number }[],
): SampledTrack {
  const graceOverride =
    options.mode === "short" && record.lost
      ? Math.min(record.grace, SHORT_GRACE_CAP)
      : options.graceOverride;
  const handover = handoverAt(plan, scenario.failureTime, record, graceOverride);
  const points: SampledPoint[] = [];
  const pushPoint = (t: number, p: Vec3, phase: SampledPoint["phase"]) => {
    points.push({
      t,
      p,
      phase,
      // 能耗按相对失效时刻的累计时间单调计算，避免段切换处回跳
      energyWorst: Math.max(0, record.energyLow - (scenario.powerDraw * Math.max(0, t)) / 3600),
    });
  };

  // 失效时刻实际位置（回放保留的失效前锚点）
  const failurePos = showPosition(plan, scenario.failureTime, record.drone);
  pushPoint(0, failurePos, record.lost ? "grace" : "show");

  let cursor = failurePos;
  let cursorTime = 0;

  // 失联 grace：沿原演出指令继续
  if (handover.delay > 0) {
    const steps = Math.max(1, Math.ceil(handover.delay / scenario.sampleStep));
    for (let i = 1; i <= steps; i++) {
      const dt = Math.min(handover.delay, i * scenario.sampleStep);
      const p = showPosition(plan, scenario.failureTime + dt, record.drone);
      pushPoint(dt, p, "grace");
    }
    cursor = handover.position;
    cursorTime = handover.delay;
  }

  let landingTime = cursorTime;
  if (zone) {
    const target = targetXY ?? zone.center;
    const cruiseZ = handover.position.z;
    // 绕航航点（缺省为接管点直连落点），末点替换为实际停机位
    const route = (routeXY && routeXY.length >= 2 ? routeXY.slice(0, -1) : [
      { x: handover.position.x, y: handover.position.y },
    ]);
    route.push(target);

    // 平飞段：逐航点保持高度
    for (let i = 1; i < route.length; i++) {
      const from: Vec3 = { x: route[i - 1].x, y: route[i - 1].y, z: cruiseZ };
      const to: Vec3 = { x: route[i].x, y: route[i].y, z: cruiseZ };
      const seconds = segmentDuration(from, to, record.landingSpeed, scenario.cruiseCap);
      for (const sample of linearSamples(cursor, to, seconds, cursorTime, scenario.sampleStep)) {
        if (sample.t === cursorTime) continue;
        pushPoint(sample.t, sample.p, "recovery");
      }
      cursorTime += seconds;
      cursor = to;
    }

    // 垂直下降段
    const hover: Vec3 = { x: target.x, y: target.y, z: cruiseZ };
    const end: Vec3 = { x: target.x, y: target.y, z: 0 };
    const descentSeconds = segmentDuration(hover, end, record.landingSpeed, scenario.cruiseCap);
    for (const sample of linearSamples(cursor, end, descentSeconds, cursorTime, scenario.sampleStep)) {
      if (sample.t === cursorTime) continue;
      pushPoint(sample.t, sample.p, "recovery");
    }
    cursorTime += descentSeconds;
    landingTime = cursorTime;
    pushPoint(cursorTime, end, "landed");
  } else {
    // 无可靠收队路径：停留在接管点并按最差电量耗尽时间标红
    landingTime = cursorTime + (record.energyLow * 3600) / scenario.powerDraw;
    const drainSteps = Math.max(1, Math.ceil(Math.min(landingTime - cursorTime, 30) / scenario.sampleStep));
    for (let i = 1; i <= drainSteps; i++) {
      const dt = ((landingTime - cursorTime) * i) / drainSteps;
      pushPoint(cursorTime + dt, lerp3(cursor, cursor, dt), "grace");
    }
  }
  return { drone: record.drone, points, landingTime };
}

export function shortGraceCap(): number {
  return SHORT_GRACE_CAP;
}
