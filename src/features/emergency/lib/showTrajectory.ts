import type { ShowPlan, Vec3 } from "../../../shared/document";
import type { DroneEnergy } from "../../../shared/emergency";
import { positionsAt } from "../../preview/model/positions";
import { lerp3 } from "./geometry";

const EPS = 0.01;

export function showPosition(plan: ShowPlan, time: number, drone: number): Vec3 {
  const clamped = Math.max(0, Math.min(time, plan.total));
  return positionsAt(plan, clamped)[drone];
}

/** 有限差分求演出轨迹速度，与 positionsAt 完全一致 */
export function showVelocity(plan: ShowPlan, time: number, drone: number): Vec3 {
  const before = showPosition(plan, time - EPS, drone);
  const after = showPosition(plan, time + EPS, drone);
  return {
    x: (after.x - before.x) / (2 * EPS),
    y: (after.y - before.y) / (2 * EPS),
    z: (after.z - before.z) / (2 * EPS),
  };
}

export type Handover = {
  /** 接管发生的绝对演出时刻 */
  time: number;
  /** 接管延迟 s */
  delay: number;
  position: Vec3;
  velocity: Vec3;
};

/**
 * 失效后的接管点：
 * 失联机按 grace 继续执行原指令；仍在演出的飞机立刻接管（delay=0）。
 * 演出若在接管前结束，则停在演出结束位置（速度归零）。
 */
export function handoverAt(
  plan: ShowPlan,
  failureTime: number,
  record: DroneEnergy,
  graceOverride?: number,
): Handover {
  const delay = record.lost ? record.grace : 0;
  const effectiveDelay = graceOverride !== undefined && record.lost ? graceOverride : delay;
  const time = failureTime + effectiveDelay;
  const withinShow = time <= plan.total;
  return {
    time,
    delay: effectiveDelay,
    position: showPosition(plan, time, record.drone),
    velocity: withinShow ? showVelocity(plan, time, record.drone) : { x: 0, y: 0, z: 0 },
  };
}

/** 沿匀速直线采样相对时刻与位置 */
export function linearSamples(
  start: Vec3,
  end: Vec3,
  duration: number,
  t0: number,
  step: number,
): { t: number; p: Vec3 }[] {
  if (duration <= 0) return [{ t: t0, p: start }];
  const count = Math.max(1, Math.ceil(duration / step));
  return Array.from({ length: count + 1 }, (_, i) => {
    const t = Math.min(duration, i * step);
    return { t: t0 + t, p: lerp3(start, end, t / duration) };
  });
}
