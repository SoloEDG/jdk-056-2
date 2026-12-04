import { useEffect, useRef } from "react";
import type { EmergencyResult, SampledTrack } from "../../../shared/emergency";
import type { ShowPlan, Vec3 } from "../../../shared/document";
import { trackAt } from "../lib/separation";
import { positionsAt } from "../../preview/model/positions";

type Props = {
  plan: ShowPlan;
  result: EmergencyResult;
  /** 绝对演出回放时刻 */
  replayTime: number;
  witness: "nominal" | "worst" | "short";
  top: boolean;
  showTracks: boolean;
};

const W = 900;
const H = 600;

function project(point: Vec3, top: boolean) {
  return top
    ? { x: 450 + point.x * 5, y: 300 + point.y * 6 }
    : { x: 450 + point.x * 5 + point.y * 2.1, y: 555 - point.z * 5 + point.y * 1.4 };
}

function projectXY(x: number, y: number, top: boolean) {
  return project({ x, y, z: 0 }, top);
}

function trackFor(result: EmergencyResult, drone: number, witness: Props["witness"]): SampledTrack {
  const item = result.assignments.find((a) => a.drone === drone)!;
  return witness === "worst" ? item.worstTrack : witness === "short" ? item.shortTrack : item.track;
}

export function EmergencyCanvas({ plan, result, replayTime, witness, top, showTracks }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#0c1326";
    ctx.fillRect(0, 0, W, H);
    for (let star = 0; star < 100; star++) {
      ctx.fillStyle = "rgba(199,214,255,.25)";
      ctx.fillRect((star * 127.7) % W, (star * 79.3) % 450, 1, 1);
    }

    // 禁入人群区
    result.scenario.crowds.forEach((crowd) => {
      const c = projectXY(crowd.center.x, crowd.center.y, top);
      ctx.fillStyle = "rgba(229,84,98,.14)";
      ctx.strokeStyle = "rgba(229,84,98,.75)";
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(c.x, c.y, crowd.radius * 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#f0909c";
      ctx.font = "11px sans-serif";
      ctx.fillText(crowd.name, c.x - 24, c.y);
    });

    // 降落区
    result.zoneLoad.forEach((load) => {
      const zone = result.scenario.zones.find((z) => z.id === load.zone)!;
      const c = projectXY(zone.center.x, zone.center.y, top);
      const full = load.used >= load.capacity;
      ctx.fillStyle = full ? "rgba(240,180,90,.16)" : "rgba(120,220,170,.14)";
      ctx.strokeStyle = full ? "rgba(240,180,90,.8)" : "rgba(120,220,170,.75)";
      ctx.beginPath();
      ctx.arc(c.x, c.y, zone.radius * 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = full ? "#f0c48a" : "#97d6b4";
      ctx.font = "11px sans-serif";
      ctx.fillText(`${zone.name} ${load.used}/${load.capacity}`, c.x - 30, c.y + 4);
    });

    const relative = replayTime - result.failureTime;
    const preFailure = replayTime < result.failureTime;

    // 见证轨迹
    if (showTracks) {
      result.assignments.forEach((item) => {
        const track = trackFor(result, item.drone, witness);
        ctx.strokeStyle =
          item.status === "no-recovery"
            ? "rgba(255,84,98,.85)"
            : item.lost
              ? "rgba(240,180,90,.5)"
              : "rgba(140,170,255,.28)";
        ctx.lineWidth = item.lost ? 1.6 : 1;
        ctx.beginPath();
        track.points.forEach((point, i) => {
          const p = project(point.p, top);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
        ctx.lineWidth = 1;
      });
    }

    // 失效时刻锚点（实际演出位置）
    if (Math.abs(relative) < 0.6) {
      positionsAt(plan, result.failureTime).forEach((p, drone) => {
        const point = project(p, top);
        ctx.strokeStyle = "rgba(255,255,255,.55)";
        ctx.beginPath();
        ctx.arc(point.x, point.y, 6, 0, Math.PI * 2);
        ctx.stroke();
        const lost = result.lostDrones.includes(drone);
        if (lost) {
          ctx.fillStyle = "#f0b45a";
          ctx.font = "10px sans-serif";
          ctx.fillText("✕", point.x + 7, point.y - 6);
        }
      });
    }

    // 当前飞机位置
    result.assignments.forEach((item) => {
      let p: Vec3;
      if (preFailure) {
        p = positionsAt(plan, replayTime)[item.drone];
      } else {
        const track = trackFor(result, item.drone, witness);
        p = trackAt(track, Math.max(0, relative)) ?? positionsAt(plan, result.failureTime)[item.drone];
      }
      const point = project(p, top);
      const noRecovery = item.status === "no-recovery";
      const color = noRecovery ? "#ff5462" : item.lost ? "#f0b45a" : "#b4b9ff";
      const halo = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, 11);
      halo.addColorStop(0, color + "cc");
      halo.addColorStop(1, color + "00");
      ctx.fillStyle = halo;
      ctx.fillRect(point.x - 11, point.y - 11, 22, 22);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(point.x, point.y, noRecovery ? 3.6 : 2.8, 0, Math.PI * 2);
      ctx.fill();
    });

    // 角标
    ctx.fillStyle = "rgba(224,233,251,.85)";
    ctx.font = "12px monospace";
    ctx.fillText(
      `${preFailure ? "失效前（实际位置）" : "应急收队"}  t=${replayTime.toFixed(1)}s  见证:${
        witness === "worst" ? "最差电量" : witness === "short" ? "短时续飞" : "名义"
      }`,
      14,
      22,
    );
    if (!result.feasible) {
      ctx.fillStyle = "#ff5462";
      ctx.fillText("⚠ 存在无可靠收队路径飞机（红色）", 14, 42);
    }
  }, [plan, result, replayTime, witness, top, showTracks]);
  return <canvas ref={ref} aria-label="应急收队见证轨迹回放" />;
}
