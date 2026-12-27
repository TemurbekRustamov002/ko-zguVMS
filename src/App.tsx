import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu, Plus } from 'lucide-react';
import { AppNavSidebar } from './components/AppNavSidebar';
import { AuthGateModal } from './components/AuthGateModal';
import { CameraConfigPage } from './components/CameraConfigPage';
import { CameraModal } from './components/CameraModal';
import { CamerasView } from './components/CamerasView';
import { EventsView } from './components/EventsView';
import { HomePortalView } from './components/HomePortalView';
import { InspectorPanel } from './components/InspectorPanel';
import { LiveView } from './components/LiveView';
import { NetworkConfigPage } from './components/NetworkConfigPage';
import { NetworkLoginModal } from './components/NetworkLoginModal';
import { NetworkModal } from './components/NetworkModal';
import { NetworksView } from './components/NetworksView';
import { PlaybackView } from './components/PlaybackView';
import { ReportExportModal } from './components/ReportExportModal';
import { SettingsSection, SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { ToastContainer } from './components/Toast';
import {
  DISCOVERABLE_NETWORK_TEMPLATES,
  INITIAL_CAMERAS,
  INITIAL_EVENTS,
  INITIAL_NETWORKS,
  INITIAL_SAVED_VIEWS,
} from './data/initialData';
import {
  AiStatusResponse,
  AppTab,
  AuthUser,
  CameraDevice,
  DiscoveredLanHost,
  GridLayout,
  NetworkGroup,
  PlaybackJumpTarget,
  RecordingMode,
  SavedViewPreset,
  SecurityEvent,
  StreamSourceType,
  SystemSettings,
  ToastMessage,
} from './types/vms';
import { api, setApiAuthToken, setOnUnauthorized } from './utils/api';
import { playAlertChime } from './utils/sound';
import {
  clearAllStoredState,
  DEFAULT_SETTINGS,
  exportFullBackupJson,
  loadInitialState,
  saveCameras,
  saveEvents,
  saveNetworks,
  saveSettings,
  saveViews,
  validateAndParseBackupJson,
} from './utils/storage';
import {
  downloadDataUrl,
  formatSecondOfDay,
  getCurrentSecondOfDay,
} from './utils/time';

export default function App() {
  const initial = useMemo(() => loadInitialState(), []);

  const [authReady, setAuthReady] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [envAdminConfigured, setEnvAdminConfigured] = useState(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [serverSynced, setServerSynced] = useState(false);

  const [settings, setSettings] = useState<SystemSettings>(initial.settings);
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('general');
  const [aiStatus, setAiStatus] = useState<AiStatusResponse | null>(null);
  const [tab, setTab] = useState<AppTab>(initial.settings.startPage);
  const [networks, setNetworks] = useState<NetworkGroup[]>(initial.networks);
  const [cameras, setCameras] = useState<CameraDevice[]>(initial.cameras);
  const [events, setEvents] = useState<SecurityEvent[]>(initial.events);
  const [savedViews, setSavedViews] = useState<SavedViewPreset[]>(initial.savedViews);

  const [layout, setLayout] = useState<GridLayout>(initial.settings.defaultLayout);
  const [networkFilter, setNetworkFilter] = useState<string | 'all'>('all');
  const [activeCameraIds, setActiveCameraIds] = useState<string[]>(() =>
    initial.cameras.map((c) => c.id)
  );
  const [selectedCameraId, setSelectedCameraId] = useState<string | null>(
    initial.cameras[0]?.id ?? null
  );
  const [activeViewId, setActiveViewId] = useState<string | null>(
    initial.savedViews[0]?.id ?? null
  );

  const [showSidebar, setShowSidebar] = useState(true);
  const [showInspector, setShowInspector] = useState(true);
  const [navCollapsed, setNavCollapsed] = useState(() => {
    try {
      return localStorage.getItem('kozgu_vms_nav_collapsed_v1') === '1';
    } catch {
      return false;
    }
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [liveRewindOffset, setLiveRewindOffset] = useState(0);
  const [playbackJumpTarget, setPlaybackJumpTarget] =
    useState<PlaybackJumpTarget | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCamera, setEditingCamera] = useState<CameraDevice | null>(null);
  const [configuringCameraId, setConfiguringCameraId] = useState<string | null>(null);
  const [configuringNetworkId, setConfiguringNetworkId] = useState<string | null>(null);
  const [networkModalOpen, setNetworkModalOpen] = useState(false);
  const [editingNetwork, setEditingNetwork] = useState<NetworkGroup | null>(null);
  const [loginNetwork, setLoginNetwork] = useState<NetworkGroup | null>(null);
  const [loginOpenCamerasAfter, setLoginOpenCamerasAfter] = useState(false);
  const [isScanningNetworks, setIsScanningNetworks] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Persist changes to localStorage + debounced sync to server DB when authenticated
  useEffect(() => saveCameras(cameras), [cameras]);
  useEffect(() => saveNetworks(networks), [networks]);
  useEffect(() => saveEvents(events), [events]);
  useEffect(() => saveViews(savedViews), [savedViews]);
  useEffect(() => saveSettings(settings), [settings]);

  // Check authentication status once on boot
  useEffect(() => {
    const openFallbackUser: AuthUser = {
      id: 'local-open',
      username: 'operator',
      displayName: 'Ochiq rejim',
      role: 'admin',
      createdAt: '',
    };
    setOnUnauthorized(() => {
      setCurrentUser(null);
      setServerSynced(false);
    });
    let cancelled = false;
    api
      .authStatus()
      .then((res) => {
        if (cancelled) return;
        const required = res.authRequired === true;
        setAuthRequired(required);
        setNeedsSetup(res.needsSetup);
        setEnvAdminConfigured(res.envAdminConfigured);
        if (!required) {
          setCurrentUser(res.user ?? openFallbackUser);
        } else if (res.sessionActive && res.user) {
          setCurrentUser(res.user);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAuthRequired(false);
          setNeedsSetup(false);
          setCurrentUser(openFallbackUser);
        }
      })
      .finally(() => {
        if (!cancelled) setAuthReady(true);
      });
    return () => {
      cancelled = true;
      setOnUnauthorized(null);
    };
  }, []);

  // Hydrate state from server DB right after sign-in
  useEffect(() => {
    if (!currentUser || serverSynced) return;
    let cancelled = false;
    api
      .getState()
      .then((res) => {
        if (cancelled) return;
        const st = res.state;
        if (st && Array.isArray(st.networks) && Array.isArray(st.cameras)) {
          setNetworks(st.networks);
          setCameras(st.cameras);
          if (Array.isArray(st.events)) setEvents(st.events);
          if (Array.isArray(st.savedViews)) setSavedViews(st.savedViews);
          if (st.settings) setSettings((prev) => ({ ...prev, ...st.settings }));
          setActiveCameraIds(st.cameras.map((c) => c.id));
          setSelectedCameraId(st.cameras[0]?.id ?? null);
        } else {
          // First time: seed server database with initial state
          api
            .saveState({ cameras, networks, events, savedViews, settings })
            .catch(() => undefined);
        }
        setServerSynced(true);
      })
      .catch(() => {
        if (!cancelled) setServerSynced(true);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser, serverSynced]);

  // Debounced server DB sync after hydration
  useEffect(() => {
    if (!currentUser || !serverSynced) return;
    const timer = window.setTimeout(() => {
      api
        .saveState({ cameras, networks, events, savedViews, settings })
        .catch(() => undefined);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [currentUser, serverSynced, cameras, networks, events, savedViews, settings]);

  // Load live AI status once ready
  useEffect(() => {
    if (!currentUser) return;
    let cancelled = false;
    api
      .getAiStatus()
      .then((res) => {
        if (!cancelled) setAiStatus(res);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [currentUser]);

  // Auto-sync go2rtc.yaml on disk when RTSP cameras change
  useEffect(() => {
    if (!currentUser || !serverSynced) return;
    if (!cameras.some((c) => c.sourceType === 'rtsp')) return;
    const timer = window.setTimeout(() => {
      api.syncStreamConfig(cameras).catch(() => undefined);
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [currentUser, serverSynced, cameras]);

  const openSettingsSection = useCallback((sec: SettingsSection) => {
    setSettingsSection(sec);
    setTab('settings');
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('kozgu_vms_nav_collapsed_v1', navCollapsed ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
  }, [navCollapsed]);

  const pushToast = useCallback(
    (text: string, kind: ToastMessage['kind'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, text, kind }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3600);
    },
    []
  );

  // Close modals or mobile nav drawer with Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (reportModalOpen) setReportModalOpen(false);
        else if (loginNetwork) setLoginNetwork(null);
        else if (networkModalOpen) {
          setNetworkModalOpen(false);
          setEditingNetwork(null);
        } else if (modalOpen) {
          setModalOpen(false);
          setEditingCamera(null);
        } else if (mobileNavOpen) {
          setMobileNavOpen(false);
        } else if (configuringCameraId) {
          setConfiguringCameraId(null);
        } else if (configuringNetworkId) {
          setConfiguringNetworkId(null);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    modalOpen,
    networkModalOpen,
    loginNetwork,
    reportModalOpen,
    mobileNavOpen,
    configuringCameraId,
    configuringNetworkId,
  ]);

  // Subtle live network monitoring ticker controlled by Settings
  useEffect(() => {
    if (!settings.autoPingEnabled) return;
    const intervalMs = Math.max(3, settings.pingIntervalSec) * 1000;
    const timer = window.setInterval(() => {
      const stamp = new Date().toISOString();
      setNetworks((prev) =>
        prev.map((net) => {
          const locked = net.isProtected && !net.isUnlocked;
          if (net.connectionStatus === 'disconnected') {
            return {
              ...net,
              lastChecked: stamp,
              latencyHistory: [...net.latencyHistory.slice(-11), 0],
            };
          }
          const base = net.connectionStatus === 'degraded' ? 56 : locked ? 24 : 13;
          const delta = Math.round((Math.random() - 0.48) * (net.connectionStatus === 'degraded' ? 18 : 5));
          const nextLatency = Math.max(4, net.latencyMs ? Math.round(net.latencyMs * 0.65 + base * 0.35 + delta) : base);
          const nextLoss =
            net.connectionStatus === 'degraded'
              ? Math.max(0.4, Math.min(4.8, +(net.packetLossPct + (Math.random() - 0.5) * 0.5).toFixed(1)))
              : Math.max(0, Math.min(0.8, +(net.packetLossPct + (Math.random() - 0.5) * 0.1).toFixed(1)));
          const activeBw = locked ? 0 : Math.max(2.4, +(net.bandwidthMbps + (Math.random() - 0.5) * 1.1).toFixed(1));
          return {
            ...net,
            latencyMs: nextLatency,
            packetLossPct: nextLoss,
            bandwidthMbps: Math.min(net.maxBandwidthMbps, activeBw),
            lastChecked: stamp,
            latencyHistory: [...net.latencyHistory.slice(-11), nextLatency],
          };
        })
      );
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [settings.autoPingEnabled, settings.pingIntervalSec]);

  const selectedCamera = useMemo(
    () => cameras.find((c) => c.id === selectedCameraId) ?? null,
    [cameras, selectedCameraId]
  );

  const networkMap = useMemo(
    () => new Map(networks.map((n) => [n.id, n.name])),
    [networks]
  );

  const handleToggleCameraInGrid = (cameraId: string) => {
    setActiveViewId(null);
    setActiveCameraIds((prev) =>
      prev.includes(cameraId)
        ? prev.filter((id) => id !== cameraId)
        : [...prev, cameraId]
    );
  };

  const handleOpenNetworkGroup = (netId: string) => {
    const targetNet = networks.find((n) => n.id === netId);
    if (targetNet && targetNet.isProtected && !targetNet.isUnlocked) {
      setLoginOpenCamerasAfter(true);
      setLoginNetwork(targetNet);
      return;
    }
    const ids = cameras.filter((c) => c.networkId === netId).map((c) => c.id);
    if (ids.length === 0) {
      pushToast(`«${targetNet?.name ?? 'Tarmoq'}»da hozircha kameralar biriktirilmagan.`);
      return;
    }
    setActiveCameraIds(ids);
    setNetworkFilter(netId);
    setSelectedCameraId(ids[0]);
    setLayout(ids.length <= 1 ? '1x1' : ids.length <= 4 ? '2x2' : '3x3');
    setActiveViewId(null);
    setTab('live');
    pushToast(
      `«${networkMap.get(netId) ?? 'Tarmoq'}» guruhidagi ${ids.length} kamera ochildi.`
    );
  };

  const handleRequestNetworkLogin = (
    network: NetworkGroup,
    openCamerasAfter = false
  ) => {
    setLoginOpenCamerasAfter(openCamerasAfter);
    setLoginNetwork(network);
  };

  const handleUnlockNetwork = (networkId: string, openCamerasAfter: boolean) => {
    const net = networks.find((n) => n.id === networkId);
    setNetworks((prev) =>
      prev.map((n) =>
        n.id === networkId
          ? {
              ...n,
              isUnlocked: true,
              connectionStatus: 'connected',
              bandwidthMbps: Math.max(n.bandwidthMbps, 6.4),
              lastChecked: new Date().toISOString(),
            }
          : n
      )
    );
    pushToast(`«${net?.name ?? 'Tarmoq'}» muvaffaqiyatli ochildi va ulandi.`, 'success');

    if (openCamerasAfter) {
      const ids = cameras.filter((c) => c.networkId === networkId).map((c) => c.id);
      if (ids.length > 0) {
        setActiveCameraIds(ids);
        setNetworkFilter(networkId);
        setSelectedCameraId(ids[0]);
        setLayout(ids.length <= 1 ? '1x1' : ids.length <= 4 ? '2x2' : '3x3');
        setTab('live');
      }
    }
  };

  const handleLockNetwork = (networkId: string) => {
    const net = networks.find((n) => n.id === networkId);
    setNetworks((prev) =>
      prev.map((n) =>
        n.id === networkId
          ? { ...n, isUnlocked: false, connectionStatus: 'locked', bandwidthMbps: 0 }
          : n
      )
    );
    pushToast(`«${net?.name ?? 'Tarmoq'}» sessiyasi qulflandi.`);
  };

  const handlePingNetwork = async (networkId: string) => {
    const target = networks.find((n) => n.id === networkId);
    if (!target) return;
    const stamp = new Date().toISOString();
    try {
      const probe = await api.probeTcp(target.gateway, target.port || 554);
      setNetworks((prev) =>
        prev.map((n) => {
          if (n.id !== networkId) return n;
          if (!probe.reachable) {
            return {
              ...n,
              connectionStatus: 'disconnected',
              latencyMs: 0,
              packetLossPct: 100,
              bandwidthMbps: 0,
              signalQuality: 0,
              lastChecked: stamp,
              latencyHistory: [...n.latencyHistory.slice(-11), 0],
            };
          }
          const lat = Math.max(1, probe.latencyMs);
          return {
            ...n,
            connectionStatus: lat > 120 ? 'degraded' : 'connected',
            latencyMs: lat,
            packetLossPct: 0,
            signalQuality: lat > 120 ? 75 : 98,
            lastChecked: stamp,
            latencyHistory: [...n.latencyHistory.slice(-11), lat],
          };
        })
      );
      pushToast(
        probe.reachable
          ? `«${target.name}» javob berdi (${target.gateway}:${target.port}, ${probe.latencyMs} ms).`
          : `«${target.name}» javob bermadi (${target.gateway}:${target.port}).`,
        probe.reachable ? 'success' : 'warning'
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : `«${target.name}» tekshiruvida xatolik.`,
        'warning'
      );
    }
  };

  const handlePingAll = async () => {
    const stamp = new Date().toISOString();
    let onlineCount = 0;
    const results = await Promise.all(
      networks.map(async (net) => {
        try {
          const probe = await api.probeTcp(net.gateway, net.port || 554);
          return { id: net.id, probe };
        } catch {
          return { id: net.id, probe: null };
        }
      })
    );
    const byId = new Map(results.map((r) => [r.id, r.probe]));
    setNetworks((prev) =>
      prev.map((n) => {
        const probe = byId.get(n.id);
        if (!probe || !probe.reachable) {
          return {
            ...n,
            connectionStatus: 'disconnected',
            latencyMs: 0,
            packetLossPct: 100,
            signalQuality: 0,
            lastChecked: stamp,
            latencyHistory: [...n.latencyHistory.slice(-11), 0],
          };
        }
        onlineCount += 1;
        const lat = Math.max(1, probe.latencyMs);
        return {
          ...n,
          connectionStatus: lat > 120 ? 'degraded' : 'connected',
          latencyMs: lat,
          packetLossPct: 0,
          signalQuality: lat > 120 ? 75 : 98,
          lastChecked: stamp,
          latencyHistory: [...n.latencyHistory.slice(-11), lat],
        };
      })
    );
    pushToast(
      `Haqiqiy TCP tekshiruv tugadi: ${onlineCount}/${networks.length} tarmoq javob berdi.`,
      onlineCount > 0 ? 'success' : 'warning'
    );
  };

  const handleScanNetworks = async () => {
    setIsScanningNetworks(true);
    await new Promise((r) => setTimeout(r, 950));

    const existingSubnets = new Set(networks.map((n) => n.subnet));
    const newlyFound = DISCOVERABLE_NETWORK_TEMPLATES.filter(
      (tpl) => !existingSubnets.has(tpl.subnet)
    );

    if (newlyFound.length > 0) {
      const additions: NetworkGroup[] = newlyFound.map((tpl, idx) => ({
        ...tpl,
        id: `net-disc-${Date.now()}-${idx}`,
        lastChecked: new Date().toISOString(),
      }));
      setNetworks((prev) => [...prev, ...additions]);
      pushToast(
        `Skanerlash tugadi: ${additions.length} ta yangi tarmoq topildi.`,
        'success'
      );
    } else if (networks.length === 0) {
      pushToast(
        'Real qurilmalarni topish uchun pastdagi LAN skaner panelidan foydalaning yoki tarmoq qo‘shing.',
        'info'
      );
    } else {
      handlePingAll();
    }
    setIsScanningNetworks(false);
  };

  const handleSaveNetwork = (network: NetworkGroup, isNew: boolean) => {
    setNetworks((prev) =>
      isNew
        ? [...prev, network]
        : prev.map((n) => (n.id === network.id ? network : n))
    );
    pushToast(
      isNew
        ? `«${network.name}» tarmog‘i qo‘shildi.`
        : `«${network.name}» sozlamalari saqlandi.`,
      'success'
    );
  };

  const handleDeleteNetwork = (networkId: string) => {
    const target = networks.find((n) => n.id === networkId);
    const hasCameras = cameras.some((c) => c.networkId === networkId);
    if (hasCameras) {
      pushToast(
        'Avval ushbu tarmoqdagi kameralarni boshqa tarmoqqa o‘tkazing yoki o‘chiring.',
        'warning'
      );
      return;
    }
    setNetworks((prev) => prev.filter((n) => n.id !== networkId));
    if (networkFilter === networkId) setNetworkFilter('all');
    if (configuringNetworkId === networkId) setConfiguringNetworkId(null);
    setSavedViews((prev) =>
      prev.map((v) =>
        v.networkFilter === networkId ? { ...v, networkFilter: 'all' } : v
      )
    );
    pushToast(`«${target?.name ?? 'Tarmoq'}» o‘chirildi.`);
  };

  const handleSaveFullCamera = (updated: CameraDevice) => {
    setCameras((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    pushToast(`«${updated.name}» sozlamalari saqlandi.`, 'success');
  };

  const handleSelectNavTab = (nextTab: AppTab) => {
    setConfiguringCameraId(null);
    setConfiguringNetworkId(null);
    setTab(nextTab);
  };

  const handleLoadSavedView = (view: SavedViewPreset) => {
    const existingIds = view.cameraIds.filter((id) =>
      cameras.some((c) => c.id === id)
    );
    setActiveCameraIds(existingIds.length > 0 ? existingIds : cameras.map((c) => c.id));
    setLayout(view.layout);
    setNetworkFilter('all');
    setActiveViewId(view.id);
    if (existingIds[0]) setSelectedCameraId(existingIds[0]);
  };

  const handleSaveCurrentView = (name: string) => {
    const view: SavedViewPreset = {
      id: `view-${Date.now()}`,
      name,
      layout,
      cameraIds: activeCameraIds,
      networkFilter,
    };
    setSavedViews((prev) => [...prev, view]);
    setActiveViewId(view.id);
    pushToast(`«${name}» ko‘rinishi saqlandi.`, 'success');
  };

  const handleDeleteSavedView = (viewId: string) => {
    setSavedViews((prev) => prev.filter((v) => v.id !== viewId));
    if (activeViewId === viewId) setActiveViewId(null);
  };

  const handleUpdatePtz = (
    cameraId: string,
    pan: number,
    tilt: number,
    zoom: number
  ) => {
    setCameras((prev) =>
      prev.map((cam) =>
        cam.id === cameraId ? { ...cam, ptzState: { pan, tilt, zoom } } : cam
      )
    );
  };

  const handleSavePreset = (cameraId: string, label: string) => {
    setCameras((prev) =>
      prev.map((cam) => {
        if (cam.id !== cameraId) return cam;
        return {
          ...cam,
          presets: [
            ...cam.presets,
            {
              id: `p-${Date.now()}`,
              label,
              ...cam.ptzState,
            },
          ],
        };
      })
    );
    pushToast(`PTZ nuqtasi «${label}» saqlandi.`, 'success');
  };

  const handleDeletePreset = (cameraId: string, presetId: string) => {
    setCameras((prev) =>
      prev.map((cam) =>
        cam.id === cameraId
          ? { ...cam, presets: cam.presets.filter((p) => p.id !== presetId) }
          : cam
      )
    );
  };

  const handleUpdateSettings = (
    cameraId: string,
    patch: Partial<CameraDevice['settings']>
  ) => {
    setCameras((prev) =>
      prev.map((cam) =>
        cam.id === cameraId
          ? { ...cam, settings: { ...cam.settings, ...patch } }
          : cam
      )
    );
  };

  const handleToggleNightMode = (cameraId: string) => {
    setCameras((prev) =>
      prev.map((cam) =>
        cam.id === cameraId
          ? {
              ...cam,
              settings: { ...cam.settings, nightMode: !cam.settings.nightMode },
            }
          : cam
      )
    );
  };

  const handleReconnect = (cameraId: string) => {
    setCameras((prev) =>
      prev.map((cam) =>
        cam.id === cameraId
          ? { ...cam, status: 'online', lastHeartbeat: new Date().toISOString() }
          : cam
      )
    );
    const cam = cameras.find((c) => c.id === cameraId);
    pushToast(`${cam?.name ?? 'Kamera'} qayta ulandi.`, 'success');
  };

  const handleToggleCameraStatus = (cameraId: string) => {
    setCameras((prev) =>
      prev.map((cam) =>
        cam.id === cameraId
          ? {
              ...cam,
              status: cam.status === 'online' ? 'offline' : 'online',
              lastHeartbeat: new Date().toISOString(),
            }
          : cam
      )
    );
  };

  const handleSnapshot = (dataUrl: string, camera: CameraDevice) => {
    if (!dataUrl) {
      pushToast('Ushbu oqimdan surat olib bo‘lmadi (CORS cheklovi).', 'warning');
      return;
    }
    const stamp = formatSecondOfDay(getCurrentSecondOfDay()).replace(/:/g, '-');
    downloadDataUrl(dataUrl, `${camera.code.toLowerCase()}-${stamp}.png`);
    pushToast(`«${camera.name}» kadri PNG sifatida yuklandi.`, 'success');
  };

  const handleBookmark = (
    camera: CameraDevice,
    dayOffset: number,
    secondOfDay: number,
    clipEndSecond?: number,
    customTitle?: string,
    customDescription?: string
  ) => {
    const newEv: SecurityEvent = {
      id: `bm-${Date.now()}`,
      cameraId: camera.id,
      timestampIso: new Date().toISOString(),
      dayOffset,
      secondOfDay: Math.floor(secondOfDay),
      category: 'bookmark',
      severity: 'info',
      title:
        customTitle ??
        (clipEndSecond !== undefined ? 'Arxiv kesimi saqlandi' : 'Belgilangan lahza'),
      description:
        customDescription ??
        (clipEndSecond !== undefined
          ? `${camera.name} · ${formatSecondOfDay(secondOfDay)}–${formatSecondOfDay(
              clipEndSecond
            )} oralig‘i eksport uchun belgilandi.`
          : `${camera.name} kamerasida muhim lahza belgilandi.`),
      acknowledged: true,
      isBookmark: true,
      clipEndSecond: clipEndSecond !== undefined ? Math.floor(clipEndSecond) : undefined,
    };
    setEvents((prev) => [newEv, ...prev]);
    pushToast(
      customTitle
        ? `«${customTitle}» jurnalga saqlandi.`
        : clipEndSecond !== undefined
        ? 'Kesim arxiv belgisi sifatida saqlandi.'
        : `«${camera.name}» (${formatSecondOfDay(secondOfDay)}) belgilandi.`,
      'success'
    );
  };

  const handleCreateManualAlert = (camera: CameraDevice, note: string) => {
    const newEv: SecurityEvent = {
      id: `al-${Date.now()}`,
      cameraId: camera.id,
      timestampIso: new Date().toISOString(),
      dayOffset: 0,
      secondOfDay: getCurrentSecondOfDay(),
      category: 'manual',
      severity: 'warning',
      title: 'Operator ogohlantirishi',
      description: note,
      acknowledged: false,
    };
    setEvents((prev) => [newEv, ...prev]);
    if (settings.soundAlertsEnabled) {
      playAlertChime();
    }
    pushToast('Ogohlantirish hodisalar jurnaliga yozildi.', 'warning');
  };

  const handleJumpToArchive = (camera: CameraDevice) => {
    setPlaybackJumpTarget({
      cameraId: camera.id,
      dayOffset: 0,
      secondOfDay: Math.max(0, getCurrentSecondOfDay() - Math.max(60, liveRewindOffset)),
      token: Date.now(),
    });
    setTab('playback');
  };

  const handleJumpToEvent = (ev: SecurityEvent) => {
    setPlaybackJumpTarget({
      cameraId: ev.cameraId,
      dayOffset: ev.dayOffset,
      secondOfDay: ev.secondOfDay,
      token: Date.now(),
    });
    setTab('playback');
  };

  const handleQuickAddWebcam = () => {
    const existing = cameras.find((c) => c.sourceType === 'webcam');
    if (existing) {
      if (!activeCameraIds.includes(existing.id)) {
        setActiveCameraIds((prev) => [existing.id, ...prev]);
      }
      setSelectedCameraId(existing.id);
      setTab('live');
      pushToast('Veb-kamera ekranga chiqarildi.');
      return;
    }

    let targetNetId = networks[0]?.id ?? '';
    if (!targetNetId) {
      const localNet: NetworkGroup = {
        id: `net-local-${Date.now()}`,
        name: 'Mahalliy qurilmalar',
        location: 'Operator kompyuteri',
        subnet: '127.0.0.0/8',
        description: 'Avtomatik yaratilgan mahalliy tarmoq',
        protocol: 'HTTP/MJPEG',
        gateway: '127.0.0.1',
        port: 80,
        dnsServer: '8.8.8.8',
        vlanId: 'LOCAL',
        connectionStatus: 'connected',
        latencyMs: 1,
        packetLossPct: 0,
        bandwidthMbps: 0,
        maxBandwidthMbps: 100,
        signalQuality: 100,
        autoReconnect: true,
        encryption: 'Ochiq (Parolsiz)',
        isProtected: false,
        authUsername: '',
        authPassHash: '',
        isUnlocked: true,
        lastChecked: new Date().toISOString(),
        latencyHistory: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      };
      setNetworks((prev) => [...prev, localNet]);
      targetNetId = localNet.id;
    }

    const cam: CameraDevice = {
      id: `cam-web-${Date.now()}`,
      code: `WEB-01`,
      name: 'Mahalliy veb-kamera',
      networkId: targetNetId,
      location: 'Operator ish joyi',
      sourceType: 'webcam',
      streamUrl: 'webcam://local',
      ipAddress: '127.0.0.1',
      resolution: '1280×720',
      fps: 30,
      bitrateKbps: 2500,
      status: 'online',
      recordingMode: 'off',
      audioEnabled: false,
      ptzSupported: true,
      motionDetection: false,
      retentionDays: 0,
      lastHeartbeat: new Date().toISOString(),
      ptzState: { pan: 0, tilt: 0, zoom: 1 },
      presets: [],
      settings: {
        brightness: 100,
        contrast: 105,
        nightMode: false,
        grayscale: false,
        flipX: false,
        flipY: false,
        showMotionZones: false,
        showOsd: true,
      },
      motionZones: [],
    };
    setCameras((prev) => [cam, ...prev]);
    setActiveCameraIds((prev) => [cam.id, ...prev]);
    setSelectedCameraId(cam.id);
    setTab('live');
    pushToast('Veb-kamera ulandi. Brauzer ruxsatini tasdiqlang.', 'success');
  };

  const handleSaveCamera = (
    data: {
      id?: string;
      code: string;
      name: string;
      networkId: string;
      location: string;
      sourceType: StreamSourceType;
      streamUrl: string;
      rtspUrl?: string;
      ipAddress: string;
      resolution: string;
      fps: number;
      recordingMode: RecordingMode;
      motionDetection: boolean;
      audioEnabled: boolean;
      ptzSupported: boolean;
    },
    newNetwork?: { name: string; subnet: string; location: string }
  ) => {
    let targetNetId = data.networkId;
    if (newNetwork) {
      const created: NetworkGroup = {
        id: `net-${Date.now()}`,
        name: newNetwork.name,
        subnet: newNetwork.subnet,
        location: newNetwork.location,
        description: 'Foydalanuvchi qo‘shgan tarmoq guruhi',
        protocol: 'RTSP',
        gateway: newNetwork.subnet.replace(/\.0\/\d+$/, '.1'),
        port: 554,
        dnsServer: '8.8.8.8',
        vlanId: 'VLAN-NEW',
        connectionStatus: 'connected',
        latencyMs: 14,
        packetLossPct: 0,
        bandwidthMbps: 3.2,
        maxBandwidthMbps: 100,
        signalQuality: 95,
        autoReconnect: true,
        encryption: 'Ochiq (Parolsiz)',
        isProtected: false,
        authUsername: '',
        authPassHash: '',
        isUnlocked: true,
        lastChecked: new Date().toISOString(),
        latencyHistory: [14, 15, 13, 14, 14, 15, 13, 14, 14, 15, 14, 14],
      };
      setNetworks((prev) => [...prev, created]);
      targetNetId = created.id;
    }

    if (data.id) {
      setCameras((prev) =>
        prev.map((cam) =>
          cam.id === data.id
            ? {
                ...cam,
                ...data,
                networkId: targetNetId,
              }
            : cam
        )
      );
      pushToast(`«${data.name}» yangilandi.`, 'success');
    } else {
      const createdCam: CameraDevice = {
        id: `cam-${Date.now()}`,
        code: data.code,
        name: data.name,
        networkId: targetNetId,
        location: data.location,
        sourceType: data.sourceType,
        streamUrl: data.streamUrl,
        rtspUrl: data.rtspUrl,
        ipAddress: data.ipAddress,
        resolution: data.resolution,
        fps: data.fps,
        bitrateKbps: 3200,
        status: 'online',
        recordingMode: data.recordingMode,
        audioEnabled: data.audioEnabled,
        ptzSupported: data.ptzSupported,
        motionDetection: data.motionDetection,
        retentionDays: settings.defaultRetentionDays,
        lastHeartbeat: new Date().toISOString(),
        ptzState: { pan: 0, tilt: 0, zoom: 1 },
        presets: [],
        settings: {
          brightness: 100,
          contrast: 105,
          nightMode: false,
          grayscale: false,
          flipX: false,
          flipY: false,
          showMotionZones: settings.defaultShowMotionZones,
          showOsd: settings.defaultShowOsd,
        },
        motionZones: [],
      };
      setCameras((prev) => [...prev, createdCam]);
      setActiveCameraIds((prev) => [createdCam.id, ...prev]);
      setSelectedCameraId(createdCam.id);
      pushToast(`«${createdCam.name}» muvaffaqiyatli qo‘shildi.`, 'success');
    }
  };

  const handleDeleteCamera = (cameraId: string) => {
    const target = cameras.find((c) => c.id === cameraId);
    setCameras((prev) => prev.filter((c) => c.id !== cameraId));
    setActiveCameraIds((prev) => prev.filter((id) => id !== cameraId));
    setSavedViews((prev) =>
      prev.map((v) => ({
        ...v,
        cameraIds: v.cameraIds.filter((id) => id !== cameraId),
      }))
    );
    if (playbackJumpTarget?.cameraId === cameraId) {
      setPlaybackJumpTarget(null);
    }
    if (selectedCameraId === cameraId) {
      const nextCam = cameras.find((c) => c.id !== cameraId);
      setSelectedCameraId(nextCam?.id ?? null);
    }
    if (configuringCameraId === cameraId) {
      setConfiguringCameraId(null);
    }
    pushToast(`«${target?.name ?? 'Kamera'}» o‘chirildi.`);
  };

  const handleUpdateSystemSettings = (patch: Partial<SystemSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleApplyDefaultsToAllCameras = () => {
    setCameras((prev) =>
      prev.map((cam) => ({
        ...cam,
        recordingMode: settings.defaultRecordingMode,
        retentionDays: settings.defaultRetentionDays,
        settings: {
          ...cam.settings,
          showOsd: settings.defaultShowOsd,
          showMotionZones: settings.defaultShowMotionZones,
        },
      }))
    );
    setLayout(settings.defaultLayout);
    pushToast('Standart sozlamalar barcha kameralarga qo‘llandi.', 'success');
  };

  const handleExportBackup = () => {
    const filename = exportFullBackupJson({
      cameras,
      networks,
      events,
      savedViews,
      settings,
    });
    pushToast(`«${filename}» zaxira nusxasi yuklab olindi.`, 'success');
  };

  const handleImportBackupFile = async (file: File) => {
    try {
      const text = await file.text();
      const result = validateAndParseBackupJson(text);
      if (!result.ok) {
        pushToast(result.error, 'warning');
        return;
      }
      setNetworks(result.data.networks);
      setCameras(result.data.cameras);
      setEvents(result.data.events);
      setSavedViews(result.data.savedViews);
      setSettings(result.data.settings);
      setActiveCameraIds(result.data.cameras.map((c) => c.id));
      setSelectedCameraId(result.data.cameras[0]?.id ?? null);
      setNetworkFilter('all');
      setLayout(result.data.settings.defaultLayout);
      setPlaybackJumpTarget(null);
      setActiveViewId(result.data.savedViews[0]?.id ?? null);
      pushToast('Zaxira fayldan barcha ma’lumotlar muvaffaqiyatli tiklandi.', 'success');
    } catch {
      pushToast('Zaxira faylini o‘qishda xatolik yuz berdi.', 'warning');
    }
  };

  const handleFactoryReset = () => {
    clearAllStoredState();
    setNetworks(INITIAL_NETWORKS);
    setCameras(INITIAL_CAMERAS);
    setEvents(INITIAL_EVENTS);
    setSavedViews(INITIAL_SAVED_VIEWS);
    setSettings({ ...DEFAULT_SETTINGS });
    setActiveCameraIds(INITIAL_CAMERAS.map((c) => c.id));
    setSelectedCameraId(INITIAL_CAMERAS[0]?.id ?? null);
    setActiveViewId(INITIAL_SAVED_VIEWS[0]?.id ?? null);
    setNetworkFilter('all');
    setLayout(DEFAULT_SETTINGS.defaultLayout);
    setLiveRewindOffset(0);
    setPlaybackJumpTarget(null);
    pushToast('Tizim boshlang‘ich holatga qaytarildi.', 'success');
  };

  const handleAuthenticated = (token: string, user: AuthUser) => {
    setApiAuthToken(token);
    setCurrentUser(user);
    setNeedsSetup(false);
    setServerSynced(false);
    pushToast(`Xush kelibsiz, ${user.displayName}!`, 'success');
  };

  const handleLogout = async () => {
    await api.logout();
    setCurrentUser(null);
    setServerSynced(false);
    setReportModalOpen(false);
    setModalOpen(false);
    setNetworkModalOpen(false);
    setLoginNetwork(null);
  };

  const handleAddDiscoveredCamera = (host: DiscoveredLanHost) => {
    const existing = cameras.find((c) => c.ipAddress === host.ip);
    if (existing) {
      pushToast(`${host.ip} allaqachon «${existing.name}» sifatida qo‘shilgan.`, 'info');
      return;
    }
    let targetNet = networks[0]?.id ?? '';
    if (!targetNet) {
      const parts = host.ip.split('.');
      const subnetBase = parts.length === 4 ? `${parts[0]}.${parts[1]}.${parts[2]}.0/24` : '192.168.1.0/24';
      const gw = parts.length === 4 ? `${parts[0]}.${parts[1]}.${parts[2]}.1` : '192.168.1.1';
      const createdNet: NetworkGroup = {
        id: `net-lan-${Date.now()}`,
        name: `Lokal tarmoq (${subnetBase})`,
        location: 'LAN skaneri',
        subnet: subnetBase,
        description: 'Skanerda topilgan kamera uchun avtomatik yaratildi',
        protocol: 'RTSP',
        gateway: gw,
        port: 554,
        dnsServer: '8.8.8.8',
        vlanId: 'LAN-01',
        connectionStatus: 'connected',
        latencyMs: Math.max(1, host.latencyMs),
        packetLossPct: 0,
        bandwidthMbps: 3,
        maxBandwidthMbps: 100,
        signalQuality: 95,
        autoReconnect: true,
        encryption: 'Ochiq (Parolsiz)',
        isProtected: false,
        authUsername: '',
        authPassHash: '',
        isUnlocked: true,
        discovered: true,
        lastChecked: new Date().toISOString(),
        latencyHistory: Array(12).fill(Math.max(1, host.latencyMs)),
      };
      setNetworks((prev) => [...prev, createdNet]);
      targetNet = createdNet.id;
    }
    const created: CameraDevice = {
      id: `cam-lan-${Date.now()}`,
      code: `LAN-${host.ip.split('.').pop()}`,
      name: `${host.vendorHint.split(' ')[0]} (${host.ip})`,
      networkId: targetNet,
      location: 'Skanerda topilgan LAN qurilma',
      sourceType: 'rtsp',
      streamUrl: host.suggestedRtspUrl,
      rtspUrl: host.suggestedRtspUrl,
      ipAddress: host.ip,
      resolution: '1920×1080',
      fps: 25,
      bitrateKbps: 3000,
      status: 'online',
      recordingMode: settings.defaultRecordingMode,
      audioEnabled: false,
      ptzSupported: true,
      motionDetection: true,
      retentionDays: settings.defaultRetentionDays,
      lastHeartbeat: new Date().toISOString(),
      ptzState: { pan: 0, tilt: 0, zoom: 1 },
      presets: [],
      settings: {
        brightness: 100,
        contrast: 105,
        nightMode: false,
        grayscale: false,
        flipX: false,
        flipY: false,
        showMotionZones: settings.defaultShowMotionZones,
        showOsd: settings.defaultShowOsd,
      },
      motionZones: [],
    };
    setCameras((prev) => [created, ...prev]);
    setActiveCameraIds((prev) => [created.id, ...prev]);
    setSelectedCameraId(created.id);
    setEditingCamera(created);
    setModalOpen(true);
    pushToast(
      `«${created.name}» RTSP sifatida qo‘shildi. Kamera login/parolini kiritib saqlang.`,
      'success'
    );
  };

  const unreadEventsCount = events.filter((e) => !e.acknowledged).length;

  const PAGE_TITLES: Record<AppTab, string> = {
    home: 'Bo‘limlar',
    live: 'Jonli ko‘rish',
    playback: 'Arxiv va AI qidiruv',
    events: 'Hodisalar jurnali',
    cameras: 'Kameralar boshqaruvi',
    networks: 'Tarmoqlar nazorati',
    settings: 'Sozlamalar',
  };

  if (!authReady) {
    return (
      <div className="h-screen w-screen bg-[#0A0D12] text-[#8C9BB0] flex items-center justify-center text-sm">
        Ko‘zgu VMS yuklanmoqda...
      </div>
    );
  }

  if (authRequired && !currentUser) {
    return (
      <AuthGateModal
        needsSetup={needsSetup}
        envAdminConfigured={envAdminConfigured}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const activeUser: AuthUser = currentUser ?? {
    id: 'local-open',
    username: 'operator',
    displayName: 'Ochiq rejim',
    role: 'admin',
    createdAt: '',
  };

  return (
    <div className="h-screen w-screen flex bg-[#0A0D12] text-[#E6ECF5] overflow-hidden">
      {/* Global Left Navigation Sidebar */}
      <AppNavSidebar
        activeTab={tab}
        collapsed={navCollapsed}
        mobileOpen={mobileNavOpen}
        unreadEventsCount={unreadEventsCount}
        cameraCount={cameras.length}
        networkCount={networks.length}
        operatorName={settings.operatorName}
        organizationName={settings.organizationName}
        currentUsername={authRequired ? activeUser.username : undefined}
        currentRole={authRequired ? activeUser.role : undefined}
        onSelectTab={handleSelectNavTab}
        onToggleCollapse={() => setNavCollapsed((v) => !v)}
        onCloseMobile={() => setMobileNavOpen(false)}
        onOpenExcelReport={() => setReportModalOpen(true)}
        onLogout={authRequired ? handleLogout : undefined}
      />

      {/* Right Workspace Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {/* Clean Minimal Top Bar */}
        <header className="shrink-0 h-[52px] px-4 sm:px-5 bg-[#0C1118] border-b border-[#1E2633] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-md text-[#94A3B8] hover:bg-[#161E2B] hover:text-white transition-colors shrink-0 cursor-pointer"
              aria-label="Menyuni ochish"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h2 className="text-sm sm:text-base font-semibold tracking-tight text-white truncate whitespace-nowrap">
              {configuringCameraId
                ? 'Kamera sozlamalari studiyasi'
                : configuringNetworkId
                ? 'Tarmoq sozlamalari studiyasi'
                : PAGE_TITLES[tab]}
            </h2>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingCamera(null);
                setModalOpen(true);
              }}
              className="h-8 px-3.5 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Kamera qo‘shish
            </button>
          </div>
        </header>

        {/* Main Content Workspace */}
        <main className="flex-1 flex min-h-0 overflow-hidden">
        {configuringCameraId && cameras.some((c) => c.id === configuringCameraId) ? (
          <CameraConfigPage
            key={configuringCameraId}
            camera={cameras.find((c) => c.id === configuringCameraId)!}
            networks={networks}
            onBack={() => setConfiguringCameraId(null)}
            onOpenInLive={(id) => {
              setConfiguringCameraId(null);
              if (!activeCameraIds.includes(id)) {
                setActiveCameraIds((prev) => [id, ...prev]);
              }
              setSelectedCameraId(id);
              setTab('live');
            }}
            onSave={handleSaveFullCamera}
            onNotify={pushToast}
          />
        ) : configuringNetworkId && networks.some((n) => n.id === configuringNetworkId) ? (
          <NetworkConfigPage
            key={configuringNetworkId}
            network={networks.find((n) => n.id === configuringNetworkId)!}
            cameras={cameras}
            canDelete={networks.length > 1}
            onBack={() => setConfiguringNetworkId(null)}
            onSave={(updated) => handleSaveNetwork(updated, false)}
            onDelete={(id) => {
              handleDeleteNetwork(id);
            }}
            onOpenNetworkCameras={(netId) => {
              setConfiguringNetworkId(null);
              handleOpenNetworkGroup(netId);
            }}
            onConfigureCamera={(camId) => {
              setConfiguringNetworkId(null);
              setConfiguringCameraId(camId);
            }}
            onNotify={pushToast}
          />
        ) : (
          <>
        {tab === 'home' && (
          <HomePortalView
            cameras={cameras}
            networks={networks}
            events={events}
            settings={settings}
            aiStatus={aiStatus}
            onNavigate={setTab}
            onOpenAiSettings={() => openSettingsSection('ai')}
            onOpenExcelReport={() => setReportModalOpen(true)}
            onAddCamera={() => {
              setEditingCamera(null);
              setModalOpen(true);
            }}
            onPingAllNetworks={handlePingAll}
          />
        )}

        {tab === 'live' && (
          <>
            {showSidebar && (
              <div className="hidden md:flex h-full">
                <Sidebar
                  networks={networks}
                  cameras={cameras}
                  activeCameraIds={activeCameraIds}
                  selectedCameraId={selectedCameraId}
                  savedViews={savedViews}
                  activeViewId={activeViewId}
                  onSelectCamera={(id) => {
                    setSelectedCameraId(id);
                    if (!activeCameraIds.includes(id)) {
                      setActiveCameraIds((prev) => [id, ...prev]);
                    }
                  }}
                  onToggleCameraInGrid={handleToggleCameraInGrid}
                  onOpenNetworkGroup={handleOpenNetworkGroup}
                  onLoadSavedView={handleLoadSavedView}
                  onSaveCurrentView={handleSaveCurrentView}
                  onDeleteSavedView={handleDeleteSavedView}
                  onQuickAddWebcam={handleQuickAddWebcam}
                  onRequestNetworkLogin={handleRequestNetworkLogin}
                  onOpenNetworksTab={() => setTab('networks')}
                />
              </div>
            )}

            <LiveView
              cameras={cameras}
              networks={networks}
              activeCameraIds={activeCameraIds}
              selectedCameraId={selectedCameraId}
              layout={layout}
              networkFilter={networkFilter}
              showSidebar={showSidebar}
              showInspector={showInspector}
              liveRewindOffset={liveRewindOffset}
              onChangeLayout={setLayout}
              onChangeNetworkFilter={setNetworkFilter}
              onToggleSidebar={() => setShowSidebar((v) => !v)}
              onToggleInspector={() => setShowInspector((v) => !v)}
              onSetLiveRewindOffset={setLiveRewindOffset}
              onSelectCamera={setSelectedCameraId}
              onSnapshot={handleSnapshot}
              onBookmark={handleBookmark}
              onJumpToArchive={handleJumpToArchive}
              onToggleNightMode={handleToggleNightMode}
              onReconnect={handleReconnect}
              onRequestNetworkLogin={handleRequestNetworkLogin}
              onOpenExcelReport={() => setReportModalOpen(true)}
            />

            {showInspector && (
              <div className="hidden xl:flex h-full">
                <InspectorPanel
                  camera={selectedCamera}
                  networkName={
                    selectedCamera
                      ? networkMap.get(selectedCamera.networkId) ?? 'Tarmoq'
                      : ''
                  }
                  events={events}
                  onUpdatePtz={handleUpdatePtz}
                  onSavePreset={handleSavePreset}
                  onDeletePreset={handleDeletePreset}
                  onUpdateSettings={handleUpdateSettings}
                  onJumpToEvent={handleJumpToEvent}
                  onJumpToArchive={handleJumpToArchive}
                  onOpenCameraConfig={(cam) => setConfiguringCameraId(cam.id)}
                  onCreateManualAlert={handleCreateManualAlert}
                  onQuickBookmark={(cam) =>
                    handleBookmark(
                      cam,
                      0,
                      Math.max(0, getCurrentSecondOfDay() - liveRewindOffset)
                    )
                  }
                />
              </div>
            )}
          </>
        )}

        {tab === 'playback' && (
          <PlaybackView
            cameras={cameras}
            networks={networks}
            events={events}
            initialJumpTarget={playbackJumpTarget}
            aiStatus={aiStatus}
            onAiStatusChange={setAiStatus}
            onOpenAiSettings={() => openSettingsSection('ai')}
            onSnapshot={handleSnapshot}
            onBookmark={handleBookmark}
            onGoToLive={() => setTab('live')}
          />
        )}

        {tab === 'events' && (
          <EventsView
            events={events}
            cameras={cameras}
            networks={networks}
            onJumpToEvent={handleJumpToEvent}
            onToggleAck={(id) =>
              setEvents((prev) =>
                prev.map((e) =>
                  e.id === id ? { ...e, acknowledged: !e.acknowledged } : e
                )
              )
            }
            onAcknowledgeAll={() => {
              setEvents((prev) => prev.map((e) => ({ ...e, acknowledged: true })));
              pushToast('Barcha hodisalar ko‘rilgan deb belgilandi.', 'success');
            }}
            onDeleteEvent={(id) => {
              setEvents((prev) => prev.filter((e) => e.id !== id));
              pushToast('Hodisa yozuvi o‘chirildi.');
            }}
            onOpenExcelReport={() => setReportModalOpen(true)}
          />
        )}

        {tab === 'cameras' && (
          <CamerasView
            cameras={cameras}
            networks={networks}
            onAddCamera={() => {
              setEditingCamera(null);
              setModalOpen(true);
            }}
            onEditCamera={(cam) => {
              setEditingCamera(cam);
              setModalOpen(true);
            }}
            onConfigureCamera={(cam) => setConfiguringCameraId(cam.id)}
            onDeleteCamera={handleDeleteCamera}
            onToggleCameraStatus={handleToggleCameraStatus}
            onOpenInLive={(id) => {
              if (!activeCameraIds.includes(id)) {
                setActiveCameraIds((prev) => [id, ...prev]);
              }
              setSelectedCameraId(id);
              setTab('live');
            }}
            onOpenExcelReport={() => setReportModalOpen(true)}
            confirmBeforeDelete={settings.confirmBeforeDelete}
          />
        )}

        {tab === 'networks' && (
          <NetworksView
            networks={networks}
            cameras={cameras}
            isScanning={isScanningNetworks}
            onScanNetworks={handleScanNetworks}
            onPingAll={handlePingAll}
            onPingNetwork={handlePingNetwork}
            onAddNetwork={() => {
              setEditingNetwork(null);
              setNetworkModalOpen(true);
            }}
            onEditNetwork={(net) => {
              setEditingNetwork(net);
              setNetworkModalOpen(true);
            }}
            onConfigureNetwork={(net) => setConfiguringNetworkId(net.id)}
            onRequestLogin={handleRequestNetworkLogin}
            onLockNetwork={handleLockNetwork}
            onOpenNetworkCameras={handleOpenNetworkGroup}
            onAddDiscoveredCamera={handleAddDiscoveredCamera}
            onNotify={pushToast}
          />
        )}

        {tab === 'settings' && (
          <SettingsView
            settings={settings}
            cameras={cameras}
            networks={networks}
            events={events}
            savedViews={savedViews}
            initialSection={settingsSection}
            aiStatus={aiStatus}
            onAiStatusChange={setAiStatus}
            onUpdateSettings={handleUpdateSystemSettings}
            onApplyDefaultsToAllCameras={handleApplyDefaultsToAllCameras}
            onPingAllNetworks={handlePingAll}
            onOpenExcelReport={() => setReportModalOpen(true)}
            onExportBackup={handleExportBackup}
            onImportBackupFile={handleImportBackupFile}
            onFactoryReset={handleFactoryReset}
            onBackHome={() => setTab('home')}
            currentUser={activeUser}
            onNotify={pushToast}
            onLogout={handleLogout}
          />
        )}
          </>
        )}
        </main>
      </div>

      <CameraModal
        open={modalOpen}
        editingCamera={editingCamera}
        networks={networks}
        defaultRecordingMode={settings.defaultRecordingMode}
        onClose={() => {
          setModalOpen(false);
          setEditingCamera(null);
        }}
        onSave={handleSaveCamera}
      />

      <NetworkModal
        open={networkModalOpen}
        editingNetwork={editingNetwork}
        canDelete={networks.length > 1}
        onClose={() => {
          setNetworkModalOpen(false);
          setEditingNetwork(null);
        }}
        onSave={handleSaveNetwork}
        onDelete={handleDeleteNetwork}
      />

      <NetworkLoginModal
        network={loginNetwork}
        openCamerasAfter={loginOpenCamerasAfter}
        onClose={() => setLoginNetwork(null)}
        onSuccess={handleUnlockNetwork}
      />

      <ReportExportModal
        open={reportModalOpen}
        cameras={cameras}
        networks={networks}
        events={events}
        settings={settings}
        onClose={() => setReportModalOpen(false)}
        onExported={(filename) =>
          pushToast(`«${filename}» Excel hisobot yuklab olindi.`, 'success')
        }
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
