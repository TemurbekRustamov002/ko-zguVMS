import {
  INITIAL_CAMERAS,
  INITIAL_EVENTS,
  INITIAL_NETWORKS,
  INITIAL_SAVED_VIEWS,
} from '../data/initialData';
import {
  CameraDevice,
  NetworkGroup,
  SavedViewPreset,
  SecurityEvent,
  SystemSettings,
} from '../types/vms';

const KEYS = {
  cameras: 'kozgu_vms_cameras_v1',
  networks: 'kozgu_vms_networks_v2',
  events: 'kozgu_vms_events_v1',
  views: 'kozgu_vms_views_v1',
  settings: 'kozgu_vms_settings_v1',
};

export const DEFAULT_SETTINGS: SystemSettings = {
  operatorName: 'Navbatchi operator',
  organizationName: 'Markaziy monitoring xonasi',
  startPage: 'home',
  defaultLayout: '2x2',
  defaultRetentionDays: 30,
  defaultRecordingMode: 'continuous',
  defaultShowOsd: true,
  defaultShowMotionZones: true,
  autoPingEnabled: true,
  pingIntervalSec: 5,
  confirmBeforeDelete: true,
  soundAlertsEnabled: false,
  excelIncludeNetworksSheet: true,
  excelAutoOpenScope: 'all',
  dateFormat: 'uz-long',
};

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota issues gracefully
  }
}

export function loadInitialState(): {
  cameras: CameraDevice[];
  networks: NetworkGroup[];
  events: SecurityEvent[];
  savedViews: SavedViewPreset[];
  settings: SystemSettings;
} {
  const rawNetworks = safeRead<NetworkGroup[]>(KEYS.networks, INITIAL_NETWORKS);
  const validNetworks = Array.isArray(rawNetworks) && rawNetworks.length > 0
    ? rawNetworks
    : INITIAL_NETWORKS;
  const networks = validNetworks.map((net) => {
    const seed = INITIAL_NETWORKS.find((n) => n.id === net.id);
    const merged = {
      ...(seed ?? {}),
      ...net,
      latencyHistory:
        Array.isArray(net.latencyHistory) && net.latencyHistory.length > 0
          ? net.latencyHistory
          : seed?.latencyHistory ?? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    } as NetworkGroup;
    if (
      (merged.id === 'net-datacenter' || merged.id === 'net-branch-fergana') &&
      merged.isProtected &&
      merged.demoHint
    ) {
      return {
        ...merged,
        connectionStatus: 'connected' as const,
        encryption: 'Ochiq (Parolsiz)' as const,
        isProtected: false,
        authUsername: '',
        authPassHash: '',
        isUnlocked: true,
        demoHint: undefined,
      };
    }
    return merged;
  });

  const rawCameras = safeRead<CameraDevice[]>(KEYS.cameras, INITIAL_CAMERAS);
  const cameras = Array.isArray(rawCameras) ? rawCameras : INITIAL_CAMERAS;

  const rawEvents = safeRead<SecurityEvent[]>(KEYS.events, INITIAL_EVENTS);
  const events = Array.isArray(rawEvents) ? rawEvents : INITIAL_EVENTS;

  const rawViews = safeRead<SavedViewPreset[]>(KEYS.views, INITIAL_SAVED_VIEWS);
  const savedViews = Array.isArray(rawViews) ? rawViews : INITIAL_SAVED_VIEWS;

  const rawSettings = safeRead<Partial<SystemSettings>>(KEYS.settings, DEFAULT_SETTINGS);
  const settings: SystemSettings = {
    ...DEFAULT_SETTINGS,
    ...(rawSettings && typeof rawSettings === 'object' ? rawSettings : {}),
  };

  return { cameras, networks, events, savedViews, settings };
}

export const saveCameras = (cameras: CameraDevice[]) => safeWrite(KEYS.cameras, cameras);
export const saveNetworks = (networks: NetworkGroup[]) => safeWrite(KEYS.networks, networks);
export const saveEvents = (events: SecurityEvent[]) => safeWrite(KEYS.events, events);
export const saveViews = (views: SavedViewPreset[]) => safeWrite(KEYS.views, views);
export const saveSettings = (settings: SystemSettings) => safeWrite(KEYS.settings, settings);

export interface VmsBackupPayload {
  version: 1;
  exportedAt: string;
  app: 'kozgu-vms';
  cameras: CameraDevice[];
  networks: NetworkGroup[];
  events: SecurityEvent[];
  savedViews: SavedViewPreset[];
  settings: SystemSettings;
}

export function exportFullBackupJson(payload: Omit<VmsBackupPayload, 'version' | 'exportedAt' | 'app'>): string {
  const full: VmsBackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    app: 'kozgu-vms',
    ...payload,
  };
  const d = new Date();
  const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}-${String(d.getMinutes()).padStart(
    2,
    '0'
  )}`;
  const filename = `kozgu-vms-zaxira-${stamp}.json`;
  const blob = new Blob([JSON.stringify(full, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}

export function validateAndParseBackupJson(rawText: string): {
  ok: true;
  data: Omit<VmsBackupPayload, 'version' | 'exportedAt' | 'app'>;
} | {
  ok: false;
  error: string;
} {
  try {
    const parsed = JSON.parse(rawText) as Partial<VmsBackupPayload>;
    if (!parsed || typeof parsed !== 'object') {
      return { ok: false, error: 'Fayl noto‘g‘ri JSON tuzilishida.' };
    }
    if (
      !Array.isArray(parsed.networks) ||
      parsed.networks.length === 0 ||
      !Array.isArray(parsed.cameras) ||
      !Array.isArray(parsed.events) ||
      !Array.isArray(parsed.savedViews)
    ) {
      return {
        ok: false,
        error: 'Zaxira faylida tarmoqlar, kameralar, hodisalar yoki ko‘rinishlar ro‘yxati topilmadi.',
      };
    }

    const netIds = new Set(parsed.networks.map((n) => n.id));
    const safeCameras = parsed.cameras.filter(
      (c) => c && typeof c.id === 'string' && typeof c.name === 'string' && netIds.has(c.networkId)
    );
    const camIds = new Set(safeCameras.map((c) => c.id));
    const safeViews = parsed.savedViews
      .filter((v) => v && typeof v.id === 'string' && typeof v.name === 'string')
      .map((v) => ({
        ...v,
        cameraIds: Array.isArray(v.cameraIds) ? v.cameraIds.filter((id) => camIds.has(id)) : [],
        networkFilter:
          v.networkFilter === 'all' || netIds.has(v.networkFilter) ? v.networkFilter : 'all',
      }));

    return {
      ok: true,
      data: {
        networks: parsed.networks,
        cameras: safeCameras,
        events: parsed.events.filter((e) => e && typeof e.id === 'string'),
        savedViews: safeViews,
        settings: {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}),
        },
      },
    };
  } catch {
    return { ok: false, error: 'Faylni o‘qib bo‘lmadi. Faqat haqiqiy .json zaxira faylini tanlang.' };
  }
}

export function clearAllStoredState(): void {
  try {
    Object.values(KEYS).forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage removal errors
  }
}
