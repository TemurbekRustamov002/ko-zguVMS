import type {
  AiKeyInfo,
  AiModelId,
  AiStatusResponse,
  AiThinkingLevel,
  AuthUser,
  BackupFileInfo,
  BulkProbeResultItem,
  BulkProbeTarget,
  CameraDevice,
  DeviceActionResponse,
  DeviceInfoResponse,
  DeviceNetworkConfig,
  DeviceNetworkReadResponse,
  DeviceTargetPayload,
  DiscoveredLanHost,
  LocalNetworkInterface,
  NetworkGroup,
  SavedViewPreset,
  SecurityEvent,
  SystemInfo,
  SystemSettings,
  UserRole,
} from '../types/vms';

// Keep Bearer session token strictly in memory (never in localStorage/sessionStorage)
let authToken: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setApiAuthToken(token: string | null): void {
  authToken = token;
}

export function getApiAuthToken(): string | null {
  return authToken;
}

export function setOnUnauthorized(cb: (() => void) | null): void {
  onUnauthorizedCallback = cb;
}

export async function apiFetch(
  input: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers ?? {});
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(input, { ...init, headers });
  if (res.status === 401 && authToken && !input.startsWith('/api/auth/')) {
    authToken = null;
    onUnauthorizedCallback?.();
  }
  return res;
}

async function parseJson<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Server xatosi (${res.status})`);
  }
  return data;
}

export const api = {
  async authStatus(): Promise<{
    authRequired?: boolean;
    needsSetup: boolean;
    envAdminConfigured: boolean;
    sessionActive: boolean;
    user: AuthUser | null;
  }> {
    const res = await apiFetch('/api/auth/status');
    return parseJson(res);
  },

  async setupFirstAdmin(payload: {
    username: string;
    displayName: string;
    password: string;
  }): Promise<{ token: string; user: AuthUser }> {
    const res = await apiFetch('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async login(payload: {
    username: string;
    password: string;
  }): Promise<{ token: string; user: AuthUser }> {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async logout(): Promise<void> {
    if (authToken) {
      await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    }
    authToken = null;
  },

  async listUsers(): Promise<{ users: AuthUser[] }> {
    const res = await apiFetch('/api/users');
    return parseJson(res);
  },

  async createUser(payload: {
    username: string;
    displayName: string;
    password: string;
    role: UserRole;
  }): Promise<{ user: AuthUser }> {
    const res = await apiFetch('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async deleteUser(id: string): Promise<void> {
    const res = await apiFetch(`/api/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    await parseJson(res);
  },

  async getSystemInfo(): Promise<SystemInfo> {
    const res = await apiFetch('/api/system/info');
    return parseJson(res);
  },

  async getState(): Promise<{
    state: {
      cameras?: CameraDevice[];
      networks?: NetworkGroup[];
      events?: SecurityEvent[];
      savedViews?: SavedViewPreset[];
      settings?: SystemSettings;
    } | null;
    updatedAt: string;
    streamGatewayUrl: string;
  }> {
    const res = await apiFetch('/api/state');
    return parseJson(res);
  },

  async saveState(payload: {
    cameras?: CameraDevice[];
    networks?: NetworkGroup[];
    events?: SecurityEvent[];
    savedViews?: SavedViewPreset[];
    settings?: SystemSettings;
  }): Promise<void> {
    const res = await apiFetch('/api/state', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    await parseJson(res);
  },

  async listBackups(): Promise<{ backupDir: string; files: BackupFileInfo[] }> {
    const res = await apiFetch('/api/backup/list');
    return parseJson(res);
  },

  async createCriticalBackup(): Promise<{
    ok: boolean;
    savedPath: string;
    fileName: string;
    sizeBytes: number;
    createdAt: string;
  }> {
    const res = await apiFetch('/api/backup/critical', { method: 'POST' });
    return parseJson(res);
  },

  async getNetworkInterfaces(): Promise<{
    interfaces: LocalNetworkInterface[];
    hasPrivateLan?: boolean;
  }> {
    const res = await apiFetch('/api/network/interfaces');
    return parseJson(res);
  },

  async probeTcp(host: string, port: number): Promise<{
    host: string;
    port: number;
    reachable: boolean;
    latencyMs: number;
    protocolHint: string;
    error?: string;
  }> {
    const res = await apiFetch('/api/network/probe', {
      method: 'POST',
      body: JSON.stringify({ host, port }),
    });
    return parseJson(res);
  },

  async scanSubnet(cidr: string, ports?: number[]): Promise<{
    ok: boolean;
    subnet: string;
    scannedHosts: number;
    found: DiscoveredLanHost[];
    durationMs: number;
  }> {
    const res = await apiFetch('/api/network/scan', {
      method: 'POST',
      body: JSON.stringify({ cidr, ports }),
    });
    return parseJson(res);
  },

  async checkGatewayStatus(customUrl?: string): Promise<{
    reachable: boolean;
    gatewayUrl: string;
    latencyMs: number;
    streamCount?: number;
    streams?: string[];
    error?: string;
  }> {
    const q = customUrl ? `?url=${encodeURIComponent(customUrl)}` : '';
    const res = await apiFetch(`/api/streams/gateway-status${q}`);
    return parseJson(res);
  },

  async saveGatewayUrl(gatewayUrl: string): Promise<{ streamGatewayUrl: string }> {
    const res = await apiFetch('/api/streams/gateway-url', {
      method: 'PUT',
      body: JSON.stringify({ gatewayUrl }),
    });
    return parseJson(res);
  },

  async downloadStreamConfig(format: 'go2rtc' | 'mediamtx'): Promise<void> {
    const res = await apiFetch(`/api/streams/config?format=${format}`);
    if (!res.ok) {
      throw new Error('Konfiguratsiya faylini yuklab bo‘lmadi.');
    }
    const text = await res.text();
    const filename = format === 'mediamtx' ? 'mediamtx.yml' : 'go2rtc.yaml';
    const blob = new Blob([text], { type: 'application/x-yaml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  },

  async registerStream(
    streamKey: string,
    rtspUrl: string
  ): Promise<{
    ok: boolean;
    gatewayOffline?: boolean;
    streamKey: string;
    error?: string;
  }> {
    const res = await apiFetch('/api/streams/register', {
      method: 'POST',
      body: JSON.stringify({ streamKey, rtspUrl }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      gatewayOffline?: boolean;
      streamKey?: string;
      error?: string;
    };
    return {
      ok: Boolean(res.ok && data.ok),
      gatewayOffline: Boolean(data.gatewayOffline),
      streamKey: data.streamKey || streamKey,
      error: data.error,
    };
  },

  async testNvr(
    host: string,
    port: number,
    protocol: 'hikvision' | 'dahua' | 'onvif' | 'rtsp'
  ): Promise<{
    ok: boolean;
    host: string;
    port: number;
    protocol: string;
    latencyMs: number;
    message: string;
  }> {
    const res = await apiFetch('/api/nvr/test', {
      method: 'POST',
      body: JSON.stringify({ host, port, protocol }),
    });
    return parseJson(res);
  },

  async syncStreamConfig(cameras: CameraDevice[]): Promise<{
    ok: boolean;
    path?: string;
    cameraCount?: number;
  }> {
    const res = await apiFetch('/api/streams/sync-config', {
      method: 'POST',
      body: JSON.stringify({ cameras }),
    });
    return parseJson(res);
  },

  async getAiStatus(): Promise<AiStatusResponse> {
    const res = await apiFetch('/api/ai/status');
    return parseJson(res);
  },

  async updateAiSettings(patch: {
    model?: AiModelId;
    thinkingLevel?: AiThinkingLevel;
    dailyLimit?: number;
    minuteLimit?: number;
    maxFramesPerSearch?: number;
    autoFailover?: boolean;
  }): Promise<AiStatusResponse> {
    const res = await apiFetch('/api/ai/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    return parseJson(res);
  },

  async addAiKey(payload: {
    label: string;
    apiKey: string;
  }): Promise<{ ok: true; key: AiKeyInfo; status: AiStatusResponse }> {
    const res = await apiFetch('/api/ai/keys', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return parseJson(res);
  },

  async patchAiKey(
    id: string,
    patch: {
      label?: string;
      enabled?: boolean;
      resetStatus?: boolean;
      move?: 'up' | 'down';
    }
  ): Promise<AiStatusResponse> {
    const res = await apiFetch(`/api/ai/keys/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    return parseJson(res);
  },

  async deleteAiKey(id: string): Promise<AiStatusResponse> {
    const res = await apiFetch(`/api/ai/keys/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    return parseJson(res);
  },

  async testAiConnection(keyId?: string): Promise<{
    ok: boolean;
    reply?: string;
    model?: AiModelId;
    keyLabel?: string;
    latencyMs?: number;
    error?: string;
    status: AiStatusResponse;
  }> {
    const res = await apiFetch('/api/ai/test', {
      method: 'POST',
      body: JSON.stringify(keyId ? { keyId } : {}),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      reply?: string;
      model?: AiModelId;
      keyLabel?: string;
      latencyMs?: number;
      error?: string;
      status?: AiStatusResponse;
    };
    if (!data.status) {
      throw new Error(data.error || `Server xatosi (${res.status})`);
    }
    return {
      ok: Boolean(res.ok && data.ok),
      reply: data.reply,
      model: data.model,
      keyLabel: data.keyLabel,
      latencyMs: data.latencyMs,
      error: data.error,
      status: data.status,
    };
  },

  async bulkProbe(targets: BulkProbeTarget[]): Promise<{
    ok: boolean;
    results: BulkProbeResultItem[];
    onlineCount: number;
    totalCount: number;
  }> {
    const res = await apiFetch('/api/network/bulk-probe', {
      method: 'POST',
      body: JSON.stringify({ targets }),
    });
    return parseJson(res);
  },

  async readDeviceInfo(target: DeviceTargetPayload): Promise<DeviceInfoResponse> {
    const res = await apiFetch('/api/device/info', {
      method: 'POST',
      body: JSON.stringify(target),
    });
    const data = (await res.json().catch(() => ({}))) as DeviceInfoResponse;
    if (typeof data.ok !== 'boolean') {
      throw new Error(data.error || `Server xatosi (${res.status})`);
    }
    return data;
  },

  async readDeviceNetwork(target: DeviceTargetPayload): Promise<DeviceNetworkReadResponse> {
    const res = await apiFetch('/api/device/network/read', {
      method: 'POST',
      body: JSON.stringify(target),
    });
    const data = (await res.json().catch(() => ({}))) as DeviceNetworkReadResponse;
    if (typeof data.ok !== 'boolean') {
      throw new Error(data.error || `Server xatosi (${res.status})`);
    }
    return data;
  },

  async applyDeviceNetwork(
    target: DeviceTargetPayload,
    config: DeviceNetworkConfig
  ): Promise<DeviceActionResponse> {
    const res = await apiFetch('/api/device/network/apply', {
      method: 'POST',
      body: JSON.stringify({ ...target, config }),
    });
    const data = (await res.json().catch(() => ({}))) as DeviceActionResponse;
    if (typeof data.ok !== 'boolean') {
      throw new Error(data.error || `Server xatosi (${res.status})`);
    }
    return data;
  },

  async syncDeviceTime(
    target: DeviceTargetPayload,
    options: { ntpServer?: string; timezone?: string }
  ): Promise<DeviceActionResponse> {
    const res = await apiFetch('/api/device/time/sync', {
      method: 'POST',
      body: JSON.stringify({ ...target, ...options }),
    });
    const data = (await res.json().catch(() => ({}))) as DeviceActionResponse;
    if (typeof data.ok !== 'boolean') {
      throw new Error(data.error || `Server xatosi (${res.status})`);
    }
    return data;
  },

  async rebootDevice(target: DeviceTargetPayload): Promise<DeviceActionResponse> {
    const res = await apiFetch('/api/device/reboot', {
      method: 'POST',
      body: JSON.stringify(target),
    });
    const data = (await res.json().catch(() => ({}))) as DeviceActionResponse;
    if (typeof data.ok !== 'boolean') {
      throw new Error(data.error || `Server xatosi (${res.status})`);
    }
    return data;
  },
};

export function streamKeyForCamera(code: string, id: string): string {
  const base = (code || id || 'cam').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  return (base || 'cam').slice(0, 64);
}

export interface KozguDesktopBridge {
  isDesktop: boolean;
  getDesktopInfo: () => Promise<{
    isDesktop: boolean;
    isPortable: boolean;
    dataDir: string;
    backupDir: string;
    serverPort: number;
  }>;
  openFolder: (target: 'data' | 'backup') => Promise<boolean>;
}

export function getDesktopBridge(): KozguDesktopBridge | null {
  const win = window as unknown as { kozguDesktop?: KozguDesktopBridge };
  return win.kozguDesktop?.isDesktop ? win.kozguDesktop : null;
}
