import type { DroneEnergy, LandingZone, Reachability, ZoneLoad } from "../../../shared/emergency";

type Edge = {
  from: number;
  to: number;
  cap: number;
  initialCap: number;
  cost: number;
  rev: number;
  used: number;
};

/** 小规模最小费用最大流（SPFA 求最短路），节点数 ≤ 飞机数 + 降落区数 + 2 */
class MinCostFlow {
  private graph: Edge[][];
  constructor(nodes: number) {
    this.graph = Array.from({ length: nodes }, () => []);
  }
  addEdge(from: number, to: number, cap: number, cost: number) {
    this.graph[from].push({
      from,
      to,
      cap,
      initialCap: cap,
      cost,
      rev: this.graph[to].length,
      used: 0,
    });
    this.graph[to].push({
      from: to,
      to: from,
      cap: 0,
      initialCap: 0,
      cost: -cost,
      rev: this.graph[from].length - 1,
      used: 0,
    });
  }
  residual(node: number): Edge[] {
    return this.graph[node];
  }
  maxFlow(source: number, sink: number): { flow: number; paths: number[][] } {
    let flow = 0;
    const paths: number[][] = [];
    for (;;) {
      const n = this.graph.length;
      const dist = new Array(n).fill(Infinity);
      const prevV = new Array(n).fill(-1);
      const prevE = new Array(n).fill(-1);
      const inQueue = new Array(n).fill(false);
      dist[source] = 0;
      const queue = [source];
      inQueue[source] = true;
      while (queue.length) {
        const v = queue.shift()!;
        inQueue[v] = false;
        this.graph[v].forEach((edge, index) => {
          if (edge.cap <= 0) return;
          const next = dist[v] + edge.cost;
          if (next < dist[edge.to] - 1e-9) {
            dist[edge.to] = next;
            prevV[edge.to] = v;
            prevE[edge.to] = index;
            if (!inQueue[edge.to]) {
              queue.push(edge.to);
              inQueue[edge.to] = true;
            }
          }
        });
      }
      if (prevV[sink] === -1) break;
      const path: number[] = [];
      for (let v = sink; v !== source; v = prevV[v]) path.push(v);
      path.push(source);
      path.reverse();
      paths.push(path);
      for (let v = sink; v !== source; v = prevV[v]) {
        const edge = this.graph[prevV[v]][prevE[v]];
        edge.cap -= 1;
        edge.used += 1;
        const reverse = this.graph[v][edge.rev];
        reverse.cap += 1;
        reverse.used -= 1;
      }
      flow += 1;
    }
    return { flow, paths };
  }
}

export type AssignmentChoice = { drone: number; zone: string | null };

/**
 * 容量受限的整组落点分配：
 * 仅把「最差电量可达且不穿人群」的 (飞机, 落点) 作为可行边，
 * 先求最大可回收数量，再在该数量下最小化总代价
 * （距离优先；选择越少的飞机代价系数越高，优先保住只有一条出路的飞机），
 * 保证“最近落点被占满”时能整体改派到远处。
 */
export function solveAssignment(
  records: DroneEnergy[],
  reachability: Map<number, Reachability[]>,
  zones: LandingZone[],
): { choices: AssignmentChoice[]; zoneLoad: ZoneLoad[]; recovered: number } {
  const n = records.length;
  const zoneIds = zones.map((zone) => zone.id);
  const source = 0;
  const droneBase = 1;
  const zoneBase = droneBase + n;
  const sink = zoneBase + zoneIds.length;
  const mcf = new MinCostFlow(sink + 1);
  const zoneIndex = new Map(zoneIds.map((id, index) => [id, index]));

  records.forEach((record, i) => {
    mcf.addEdge(source, droneBase + i, 1, 0);
    const options = reachability.get(record.drone)!;
    const reachableCount = options.filter((o) => o.reachableWorst).length;
    options.forEach((option) => {
      if (!option.reachableWorst) return;
      const zoneNode = zoneBase + zoneIndex.get(option.zone)!;
      // 可达选择越少，越早分配（代价越低）；同层内按水平距离就近
      const scarcity = 10000 * reachableCount;
      const cost = scarcity + option.horizontal;
      mcf.addEdge(droneBase + i, zoneNode, 1, Math.round(cost * 100) / 100);
    });
  });
  zones.forEach((zone, index) => {
    mcf.addEdge(zoneBase + index, sink, zone.capacity, 0);
  });

  const { flow } = mcf.maxFlow(source, sink);
  // 增广路径可能经过反向边（节点数 > 3），不能按固定索引解析；
  // 直接检查每条 source→drone→zone 正向边的残量：cap 减少 1 即该无人机被派往该落点
  const chosen = new Map<number, string>();
  records.forEach((record, i) => {
    const droneNode = droneBase + i;
    for (const edge of mcf.residual(droneNode)) {
      if (edge.to < zoneBase || edge.to > zoneBase + zoneIds.length - 1) continue;
      if (edge.used >= 1) chosen.set(record.drone, zoneIds[edge.to - zoneBase]);
    }
  });

  const used = new Map<string, number>(zoneIds.map((id) => [id, 0]));
  const choices: AssignmentChoice[] = records.map((record) => {
    const zone = chosen.get(record.drone) ?? null;
    if (zone) used.set(zone, (used.get(zone) ?? 0) + 1);
    return { drone: record.drone, zone };
  });
  const zoneLoad: ZoneLoad[] = zones.map((zone) => ({
    zone: zone.id,
    used: used.get(zone.id) ?? 0,
    capacity: zone.capacity,
  }));
  return { choices, zoneLoad, recovered: flow };
}
