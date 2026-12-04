import type { Vec3 } from "../../../shared/document";

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) };
}

export function dist3(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function dist2d(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function horizontal(p: Vec3): { x: number; y: number } {
  return { x: p.x, y: p.y };
}

/** 线段与圆是否严格相交（距离 < r 才算，相切可接受），端点在圆内也算 */
function segmentInsideCircle(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  r: number,
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return Math.hypot(a.x - c.x, a.y - c.y) < r;
  let t = ((c.x - a.x) * dx + (c.y - a.y) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  const nearest = { x: a.x + t * dx, y: a.y + t * dy };
  return Math.hypot(nearest.x - c.x, nearest.y - c.y) < r;
}

/** 线段 ab 是否进入圆（圆心 c，半径 r）内部；端点在圆内也算穿越 */
export function segmentHitsCircle(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  r: number,
): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return Math.hypot(a.x - c.x, a.y - c.y) <= r;
  let t = ((c.x - a.x) * dx + (c.y - a.y) * dy) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  const nearest = { x: a.x + t * dx, y: a.y + t * dy };
  return Math.hypot(nearest.x - c.x, nearest.y - c.y) <= r;
}

/** 路径长度均匀采样（用于轨迹点生成） */
export function sampleSegment(a: Vec3, b: Vec3, tValues: number[]): Vec3[] {
  return tValues.map((t) => lerp3(a, b, t));
}

type XY = { x: number; y: number };
type Crowd = { center: XY; radius: number; id: string };

/** 点 p 到圆（圆心 c，半径 r）的两个切点；点在圆内时退化为径向边界点 */
function tangentPoints(p: XY, c: XY, r: number): [XY, XY] {
  const vx = p.x - c.x;
  const vy = p.y - c.y;
  const d = Math.hypot(vx, vy);
  if (d <= r) {
    const ux = d === 0 ? 1 : vx / d;
    const uy = d === 0 ? 0 : vy / d;
    const boundary = { x: c.x + ux * r, y: c.y + uy * r };
    return [boundary, boundary];
  }
  const ux = vx / d;
  const uy = vy / d;
  const a = (r * r) / d;
  const m = Math.sqrt(Math.max(0, r * r - a * a));
  const base = { x: c.x + ux * a, y: c.y + uy * a };
  return [
    { x: base.x + -uy * m, y: base.y + ux * m },
    { x: base.x + uy * m, y: base.y - ux * m },
  ];
}

/** 单段绕膨胀圆（半径 r+margin）：外切入/出切点 + 圆弧，返回不进原始圆的折线 */
function detourOneCircle(start: XY, goal: XY, crowd: Crowd, margin: number): XY[] {
  const c = crowd.center;
  const r = crowd.radius + margin;
  const from = tangentPoints(start, c, r);
  const to = tangentPoints(goal, c, r);

  const buildArc = (entry: XY, exit: XY, sideSign: number): XY[] => {
    const a0 = Math.atan2(entry.y - c.y, entry.x - c.x);
    const a1 = Math.atan2(exit.y - c.y, exit.x - c.x);
    let delta = a1 - a0;
    while (sideSign > 0 && delta <= 0) delta += Math.PI * 2;
    while (sideSign < 0 && delta >= 0) delta -= Math.PI * 2;
    // 弧段足够密，保证任意相邻弧点的弦不切入原始圆
    const steps = Math.max(4, Math.ceil(Math.abs(delta) / 0.2));
    const arc: XY[] = [];
    for (let i = 1; i < steps; i++) {
      const angle = a0 + (delta * i) / steps;
      arc.push({ x: c.x + Math.cos(angle) * r, y: c.y + Math.sin(angle) * r });
    }
    return [start, entry, ...arc, exit, goal];
  };

  const paths = [buildArc(from[0], to[0], 1), buildArc(from[1], to[1], -1)];
  return paths.sort((a, b) => polylineLength(a) - polylineLength(b))[0];
}

/**
 * 计算避开圆形禁入区的水平折线路径。
 * 检测始终按原始人群半径；绕行几何在 r+margin 的膨胀圆上，
 * 因而最终折线与人群保持 ≥ margin 的间距，覆盖离散采样误差。
 */
export function routeAroundCrowds(start: XY, goal: XY, crowds: Crowd[], margin = 1.5): XY[] {
  let waypoints: XY[] = [start, goal];
  // 每次绕行新增的航点数有界，限制总轮数防止边界几何振荡
  const maxWaypoints = crowds.length * 24 + 12;
  for (let guard = 0; guard < 60; guard++) {
    if (waypoints.length >= maxWaypoints) break;
    let hitIndex = -1;
    let hitCrowd: Crowd | null = null;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const crowd = crowds.find((c) =>
        segmentInsideCircle(waypoints[i], waypoints[i + 1], c.center, c.radius + margin),
      );
      if (crowd) {
        hitIndex = i;
        hitCrowd = crowd;
        break;
      }
    }
    if (!hitCrowd) break;
    const detour = detourOneCircle(
      waypoints[hitIndex],
      waypoints[hitIndex + 1],
      hitCrowd,
      margin,
    );
    waypoints = [
      ...waypoints.slice(0, hitIndex),
      ...detour,
      ...waypoints.slice(hitIndex + 2),
    ];
  }
  return waypoints.filter(
    (point, index) =>
      index === 0 ||
      Math.hypot(point.x - waypoints[index - 1].x, point.y - waypoints[index - 1].y) > 1e-6,
  );
}

export function polylineLength(points: XY[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += dist2d(points[i - 1], points[i]);
  return total;
}

/**
 * 降落区内停机位：同区多机均布，保证任意相邻停机位水平间距 ≥ spacing。
 * 单环放不下时自动扩为内外双环；所有停机位均在降落区半径内。
 */
export function padFor(
  center: { x: number; y: number },
  radius: number,
  index: number,
  used: number,
  spacing = 2.6,
): { x: number; y: number } {
  if (used <= 1) return { ...center };
  const singleRingMax = Math.max(1, Math.floor((2 * Math.PI * radius * 0.8) / spacing));
  if (used <= singleRingMax) {
    const ring = radius * 0.8;
    const angle = (index / used) * Math.PI * 2;
    return { x: center.x + Math.cos(angle) * ring, y: center.y + Math.sin(angle) * ring };
  }
  const outerCount = Math.min(used, singleRingMax);
  const innerCount = used - outerCount;
  if (index < innerCount) {
    const angle = (index / Math.max(1, innerCount)) * Math.PI * 2;
    const ring = radius * 0.4;
    return { x: center.x + Math.cos(angle) * ring, y: center.y + Math.sin(angle) * ring };
  }
  const outerIndex = index - innerCount;
  const angle = (outerIndex / outerCount) * Math.PI * 2 + Math.PI / outerCount;
  const ring = radius * 0.8;
  return { x: center.x + Math.cos(angle) * ring, y: center.y + Math.sin(angle) * ring };
}
