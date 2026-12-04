import type { Vec3 } from "./document";

/** 地面降落区 */
export type LandingZone = {
  id: string;
  name: string;
  center: { x: number; y: number };
  radius: number;
  capacity: number;
};

/** 禁入人群区（地面圆形区域，回收水平轨迹不得穿越） */
export type CrowdZone = {
  id: string;
  name: string;
  center: { x: number; y: number };
  radius: number;
};

/** 单架飞机的应急记录 */
export type DroneEnergy = {
  drone: number;
  /** 是否失联 */
  lost: boolean;
  /** 剩余能量下界 Wh（最差电量） */
  energyLow: number;
  /** 剩余能量上界 Wh */
  energyHigh: number;
  /** 可控下降速度 m/s（垂直分量上限） */
  landingSpeed: number;
  /** 失联后继续执行原指令的最长时间 s */
  grace: number;
};

export type EmergencyScenario = {
  /** 选定的失效时刻（演出秒） */
  failureTime: number;
  /** 连续间距要求 m */
  separation: number;
  /** 保守统一功耗 W（悬停/平飞） */
  powerDraw: number;
  /** 落地必须保留的能量 Wh */
  reserve: number;
  /** 回收平飞速度上限 m/s */
  cruiseCap: number;
  /** 见证轨迹采样步长 s */
  sampleStep: number;
  drones: DroneEnergy[];
  zones: LandingZone[];
  crowds: CrowdZone[];
};

export type Reachability = {
  drone: number;
  zone: string;
  /** 最差电量下是否可达 */
  reachableWorst: boolean;
  /** 最好电量下是否可达 */
  reachableBest: boolean;
  /** 水平距离 m */
  horizontal: number;
  /** 三维航程 m */
  distance3d: number;
  /** 接管延迟 s（失联机为 grace，其余为 0） */
  delay: number;
  /** 回收飞行耗时 s（含下降） */
  flightSeconds: number;
  /** 全过程需用能量 Wh */
  energyNeeded: number;
  /** 最差电量剩余 Wh */
  energyWorst: number;
  /** 最好电量剩余 Wh */
  energyBest: number;
  /** 最差电量落地余量 Wh（负即不足） */
  marginWorst: number;
  /** 最好电量落地余量 Wh */
  marginBest: number;
  /** 水平段是否直连穿越人群（false 不代表无遮挡，绕航后仍可飞） */
  crossesCrowd: boolean;
  crowdIds: string[];
  /** 绕航水平航点（含接管点与落点中心） */
  route: { x: number; y: number }[];
  /** 不可达/扣分原因（中文，用于报告与下载） */
  reasons: string[];
};

export type SampledPoint = {
  /** 相对失效时刻的秒数（负为失效前） */
  t: number;
  p: Vec3;
  phase: "show" | "grace" | "recovery" | "landed";
  /** 最差电量假设下该采样点剩余能量 Wh */
  energyWorst: number;
};

export type SampledTrack = {
  drone: number;
  points: SampledPoint[];
  landingTime: number;
};

export type AssignmentReason = {
  zone: string;
  /** 按水平距离的就近名次（1 为最近） */
  rank: number;
  reachableWorst: boolean;
  marginWorst: number;
  crossesCrowd: boolean;
  horizontal: number;
  /** 未选用原因（容量占满/不可达/穿人群等） */
  note: string;
};

export type DroneAssignment = {
  drone: number;
  lost: boolean;
  zone: string | null;
  status: "assigned" | "no-recovery";
  delay: number;
  decision: string;
  reachability: Reachability[];
  reasons: AssignmentReason[];
  /** 名义情形见证轨迹（按记录 grace） */
  track: SampledTrack;
  /** 最差电量见证轨迹（能量下界，逐点标注余电） */
  worstTrack: SampledTrack;
  /** 短时继续飞见证轨迹（grace 压缩到至多 2 s） */
  shortTrack: SampledTrack;
};

export type SeparationViolation = {
  first: number;
  second: number;
  /** 绝对演出时刻 s */
  time: number;
  distance: number;
  /** 违规是否在失效时刻即已存在（编队固有间距，非回收方案引入） */
  preExisting: boolean;
};

export type ZoneLoad = { zone: string; used: number; capacity: number };

export type EmergencyResult = {
  generatedAt: string;
  failureTime: number;
  feasible: boolean;
  feasibilityNotes: string[];
  scenario: EmergencyScenario;
  lostDrones: number[];
  assignments: DroneAssignment[];
  violations: SeparationViolation[];
  /** 短时继续飞替代情形下的间距/人群复核 */
  shortGrace: {
    violations: SeparationViolation[];
    crowdIncidents: { drone: number; zone: string; crowds: string[] }[];
  };
  zoneLoad: ZoneLoad[];
  replay: {
    start: number;
    end: number;
    step: number;
  };
};
