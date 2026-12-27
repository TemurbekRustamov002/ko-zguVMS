export type AppTab =
  | 'home'
  | 'live'
  | 'playback'
  | 'events'
  | 'cameras'
  | 'networks'
  | 'settings';

export type GridLayout = '1x1' | '2x2' | '3x3' | '1+5';

export type StreamSourceType = 'simulated' | 'webcam' | 'video' | 'mjpeg' | 'rtsp';

export type CameraStatus = 'online' | 'offline' | 'connecting';

export type RecordingMode = 'continuous' | 'motion' | 'off';

export type EventSeverity = 'critical' | 'warning' | 'info';

export type EventCategory =
  | 'motion'
  | 'vehicle'
  | 'intrusion'
  | 'offline'
  | 'bookmark'
  | 'manual';

export type NetworkProtocol =
  | 'LAN / NVR'
  | 'RTSP'
  | 'ONVIF'
  | 'HTTP/MJPEG'
  | 'VPN / WireGuard';

export type NetworkConnectionStatus =
  | 'connected'
  | 'degraded'
  | 'disconnected'
  | 'locked';

export type NetworkEncryption =
  | 'WPA3 / TLS'
  | 'HTTPS / AES-256'
  | 'Digest Auth'
  | 'Ochiq (Parolsiz)';

export interface NetworkGroup {
  id: string;
  name: string;
  location: string;
  subnet: string;
  description: string;
  protocol: NetworkProtocol;
  gateway: string;
  port: number;
  dnsServer: string;
  vlanId: string;
  connectionStatus: NetworkConnectionStatus;
  latencyMs: number;
  packetLossPct: number;
  bandwidthMbps: number;
  maxBandwidthMbps: number;
  signalQuality: number; // 0..100
  autoReconnect: boolean;
  encryption: NetworkEncryption;
  isProtected: boolean;
  authUsername: string;
  authPassHash: string;
  isUnlocked: boolean;
  discovered?: boolean;
  demoHint?: string;
  lastChecked: string;
  latencyHistory: number[];
}

export interface PTZPreset {
  id: string;
  label: string;
  pan: number; // -1 to 1
  tilt: number; // -1 to 1
  zoom: number; // 1 to 4
}

export interface CameraImageSettings {
  brightness: number; // 60..160 (%)
  contrast: number; // 60..160 (%)
  nightMode: boolean; // IR green tint enhancement
  grayscale: boolean;
  flipX: boolean;
  flipY: boolean;
  showMotionZones: boolean;
  showOsd: boolean;
}

export interface MotionZone {
  id: string;
  label: string;
  x: number; // 0..1
  y: number; // 0..1
  w: number; // 0..1
  h: number; // 0..1
}

export type DeviceVendor = 'auto' | 'hikvision' | 'dahua' | 'onvif' | 'generic';

export interface CameraDeviceNetworkConfig {
  dhcp: boolean;
  subnetMask: string;
  gateway: string;
  primaryDns: string;
  secondaryDns: string;
}

export interface CameraDeviceInfo {
  manufacturer?: string;
  model?: string;
  serial?: string;
  firmware?: string;
  mac?: string;
  lastSyncedAt?: string;
}

export interface CameraDevice {
  id: string;
  code: string;
  name: string;
  networkId: string;
  location: string;
  sourceType: StreamSourceType;
  streamUrl: string;
  rtspUrl?: string;
  subRtspUrl?: string;
  vendor?: DeviceVendor;
  codec?: 'H.264' | 'H.265';
  httpPort?: number;
  onvifPort?: number;
  sdkPort?: number;
  deviceNetwork?: CameraDeviceNetworkConfig;
  ntpServer?: string;
  timezone?: string;
  osdText?: string;
  deviceInfo?: CameraDeviceInfo;
  defaultCrop?: {
    zoom: number;
    pan: number;
    tilt: number;
    forceNight?: boolean;
  };
  ipAddress: string;
  resolution: string;
  fps: number;
  bitrateKbps: number;
  status: CameraStatus;
  recordingMode: RecordingMode;
  audioEnabled: boolean;
  ptzSupported: boolean;
  motionDetection: boolean;
  retentionDays: number;
  lastHeartbeat: string;
  ptzState: {
    pan: number;
    tilt: number;
    zoom: number;
  };
  presets: PTZPreset[];
  settings: CameraImageSettings;
  motionZones: MotionZone[];
}

export interface SavedViewPreset {
  id: string;
  name: string;
  layout: GridLayout;
  cameraIds: string[];
  networkFilter: string | 'all';
}

export interface ArchiveSegment {
  startSec: number; // 0..86400
  endSec: number; // 0..86400
  kind: 'continuous' | 'motion' | 'alert' | 'gap';
}

export interface SecurityEvent {
  id: string;
  cameraId: string;
  timestampIso: string;
  dayOffset: number; // 0 = today, 1 = yesterday, etc.
  secondOfDay: number; // 0..86399
  category: EventCategory;
  severity: EventSeverity;
  title: string;
  description: string;
  acknowledged: boolean;
  isBookmark?: boolean;
  clipEndSecond?: number;
}

export interface ToastMessage {
  id: string;
  text: string;
  kind: 'info' | 'success' | 'warning';
}

export interface PlaybackJumpTarget {
  cameraId: string;
  dayOffset: number;
  secondOfDay: number;
  token: number;
}

export interface SystemSettings {
  operatorName: string;
  organizationName: string;
  startPage: 'home' | 'live';
  defaultLayout: GridLayout;
  defaultRetentionDays: number;
  defaultRecordingMode: RecordingMode;
  defaultShowOsd: boolean;
  defaultShowMotionZones: boolean;
  autoPingEnabled: boolean;
  pingIntervalSec: number;
  confirmBeforeDelete: boolean;
  soundAlertsEnabled: boolean;
  excelIncludeNetworksSheet: boolean;
  excelAutoOpenScope: 'all' | 'active';
  dateFormat: 'uz-long' | 'iso';
}

export type UserRole = 'admin' | 'operator';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
  lastLoginAt?: string;
}

export interface LocalNetworkInterface {
  name: string;
  address: string;
  netmask: string;
  cidr: string | null;
  mac: string;
  internal: boolean;
  isPrivate: boolean;
  suggestedSubnet: string | null;
}

export interface DiscoveredLanHost {
  ip: string;
  openPorts: number[];
  latencyMs: number;
  vendorHint: string;
  suggestedRtspUrl: string;
}

export interface AuditLogEntry {
  id: string;
  at: string;
  username: string;
  action: string;
  details?: string;
}

export interface SystemInfo {
  platform: string;
  nodeVersion: string;
  dataDir: string;
  backupDir: string;
  streamGatewayUrl: string;
  dbUserCount: number;
  lastBackupAt: string | null;
  aiConfigured: boolean;
  auditLogs: AuditLogEntry[];
}

export interface BackupFileInfo {
  fileName: string;
  folder: string;
  sizeBytes: number;
  modifiedAt: string;
}

export type AiModelId =
  | 'gemini-3.5-flash-lite'
  | 'gemini-helium'
  | 'gemini-4-hydrogen'
  | 'gemini-4-neon';

export type AiThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

export interface AiModelOption {
  id: AiModelId;
  label: string;
  description: string;
  tier: 'free-ready' | 'paid';
}

export interface AiKeyInfo {
  id: string;
  label: string;
  maskedKey: string;
  source: 'env' | 'manual';
  enabled: boolean;
  priority: number;
  status: 'active' | 'rate_limited' | 'error' | 'untested';
  cooldownUntil?: string;
  lastError?: string;
  lastUsedAt?: string;
  dailyCount: number;
  minuteCount: number;
  totalRequests: number;
}

export interface AiRequestLog {
  id: string;
  at: string;
  action: 'frame_search' | 'health_test';
  model: AiModelId;
  keyLabel: string;
  framesCount: number;
  latencyMs: number;
  ok: boolean;
  statusCode?: number;
  error?: string;
}

export interface AiStatusResponse {
  overallStatus: 'ready' | 'rate_limited' | 'error' | 'no_key';
  overallMessage: string;
  model: AiModelId;
  thinkingLevel: AiThinkingLevel;
  availableModels: AiModelOption[];
  limits: {
    dailyLimit: number;
    minuteLimit: number;
    maxFramesPerSearch: number;
    autoFailover: boolean;
  };
  usage: {
    dailyUsed: number;
    minuteUsed: number;
    totalErrorsToday: number;
    avgLatencyMs: number;
    remainingDaily: number;
    remainingMinute: number;
  };
  keys: AiKeyInfo[];
  recentLogs: AiRequestLog[];
}

export interface DeviceTargetPayload {
  host: string;
  httpPort?: number;
  onvifPort?: number;
  vendor?: DeviceVendor;
  username?: string;
  password?: string;
}

export interface DeviceNetworkConfig {
  dhcp: boolean;
  ipAddress: string;
  subnetMask: string;
  gateway: string;
  primaryDns: string;
  secondaryDns: string;
}

export interface DeviceInfoResponse {
  ok: boolean;
  vendor: DeviceVendor;
  latencyMs: number;
  manufacturer?: string;
  model?: string;
  serial?: string;
  firmware?: string;
  mac?: string;
  message: string;
  error?: string;
}

export interface DeviceNetworkReadResponse {
  ok: boolean;
  vendor: DeviceVendor;
  latencyMs: number;
  network?: DeviceNetworkConfig;
  message: string;
  error?: string;
}

export interface DeviceActionResponse {
  ok: boolean;
  vendor: DeviceVendor;
  latencyMs: number;
  message: string;
  error?: string;
}

export interface BulkProbeTarget {
  id: string;
  label: string;
  host: string;
  ports?: number[];
}

export interface BulkProbeResultItem {
  id: string;
  label: string;
  host: string;
  reachable: boolean;
  latencyMs: number;
  openPorts: number[];
  error?: string;
}
