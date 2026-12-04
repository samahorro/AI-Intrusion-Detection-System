export type ThreatSeverity =
  | "low"
  | "medium"
  | "high"
  | "critical";

export type SystemState =
  | "online"
  | "offline"
  | "scanning";

  export type MonitoringState =
  | "idle"
  | "loading"
  | "scanning"
  | "monitoring"
  | "error";

export interface SystemStatus {
  status: SystemState;
  devices: number;
  threats: number;
  blockedIPs: number;
  activeAlerts: number;
  devicesOnline: number;
  lastScan: string;
}

export interface Alert {
  id: number;
  severity: ThreatSeverity;
  ip: string;
  port: number;
  attackType: string;
  timestamp: string;
  confidence: number;

  // Optional fields used by live signature alerts.
  destinationIp?: string;
  portsScanned?: number;
  threatScore?: number;
  reason?: string;
  detectionMethod?: string;
}

export interface Device {
  id: number;
  ip: string;
  hostname: string;
  status: "online" | "offline";
}