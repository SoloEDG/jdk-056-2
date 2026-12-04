import type { SampledTrack, SeparationViolation } from "../../../shared/emergency";
import type { Vec3 } from "../../../shared/document";

/** 按相对时刻在分段线性见证轨迹上取位置（采样段之间线性插值） */
export function trackAt(track: SampledTrack, t: number): Vec3 | null {
  const points = track.points;
  if (points.length === 0 || t < points[0].t) return null;
  if (t >= points[points.length - 1].t) return points[points.length - 1].p;
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid].t <= t) lo = mid;
    else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  const span = b.t - a.t;
  const k = span === 0 ? 0 : (t - a.t) / span;
  return {
    x: a.p.x + (b.p.x - a.p.x) * k,
    y: a.p.y + (b.p.y - a.p.y) * k,
    z: a.p.z + (b.p.z - a.p.z) * k,
  };
}

/**
 * 整组连续间距检查：对全部参与回收的飞机（含仍在演出者）
 * 在 0..最后落地 时间窗内逐采样步检查 3D 间距。
 * 时间为相对失效时刻的秒数，输出时换算回绝对演出时刻。
 */
export function checkSeparation(
  tracks: SampledTrack[],
  separation: number,
  step: number,
  failureTime: number,
): SeparationViolation[] {
  const violations = new Map<string, SeparationViolation>();
  const horizon = Math.max(...tracks.map((track) => track.landingTime));
  const samples = Math.max(1, Math.ceil(horizon / step));
  for (let s = 0; s <= samples; s++) {
    const t = Math.min(horizon, s * step);
    const positions = tracks.map((track) => trackAt(track, t));
    for (let i = 0; i < tracks.length; i++) {
      if (!positions[i]) continue;
      for (let j = i + 1; j < tracks.length; j++) {
        if (!positions[j]) continue;
        const a = positions[i]!;
        const b = positions[j]!;
        const distance = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
        if (distance < separation) {
          const key = `${tracks[i].drone}-${tracks[j].drone}`;
          const existing = violations.get(key);
          if (!existing || distance < existing.distance) {
            violations.set(key, {
              first: tracks[i].drone,
              second: tracks[j].drone,
              time: failureTime + t,
              distance,
              preExisting: t <= step,
            });
          }
        }
      }
    }
  }
  return [...violations.values()].sort((a, b) => a.time - b.time);
}
