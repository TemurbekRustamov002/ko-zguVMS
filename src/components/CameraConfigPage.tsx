import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Clock,
  Crosshair,
  ExternalLink,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Image as ImageIcon,
  Loader2,
  Moon,
  Network,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Trash2,
  Video,
  Volume2,
  AlertTriangle,
  WifiOff,
  Plus,
} from 'lucide-react';
import {
  CameraDevice,
  DeviceVendor,
  MotionZone,
  NetworkGroup,
  RecordingMode,
  StreamSourceType,
} from '../types/vms';
import { api, streamKeyForCamera } from '../utils/api';

type ConfigSection = 'stream' | 'network' | 'image' | 'zones' | 'diagnostics';

interface CameraConfigPageProps {
  camera: CameraDevice;
  networks: NetworkGroup[];
  onBack: () => void;
  onOpenInLive: (cameraId: string) => void;
  onSave: (updated: CameraDevice) => void;
  onNotify: (text: string, kind?: 'info' | 'success' | 'warning') => void;
}

const VENDOR_LABELS: Record<DeviceVendor, string> = {
  auto: 'Avtomatik (ISAPI / CGI / ONVIF)',
  hikvision: 'Hikvision (ISAPI)',
  dahua: 'Dahua (CGI)',
  onvif: 'ONVIF (SOAP)',
  generic: 'Umumiy RTSP',
};

const SOURCE_LABELS: Record<StreamSourceType, string> = {
  rtsp: 'RTSP / NVR oqimi',
  simulated: 'Ichki simulyatsiya',
  webcam: 'Veb-kamera',
  video: 'Video URL (MP4/WebM)',
  mjpeg: 'MJPEG / Rasm URL',
};

const DEFAULT_PORTS = [554, 80, 443, 8000, 37777, 8899];

const TIMEZONE_OPTIONS = [
  'Asia/Tashkent',
  'UTC',
  'Asia/Almaty',
  'Asia/Bishkek',
  'Asia/Dushanbe',
  'Asia/Dubai',
  'Europe/Moscow',
  'Europe/Istanbul',
];

function isValidIpv4Client(value: string): boolean {
  const parts = value.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => {
    if (!/^\d{1,3}$/.test(p)) return false;
    const n = Number(p);
    return n >= 0 && n <= 255;
  });
}

function formatTimeStamp(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('uz-UZ', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function CameraConfigPage({
  camera,
  networks,
  onBack,
  onOpenInLive,
  onSave,
  onNotify,
}: CameraConfigPageProps) {
  const [section, setSection] = useState<ConfigSection>('stream');
  const [draft, setDraft] = useState<CameraDevice>(() => ({
    ...camera,
    vendor: camera.vendor ?? 'auto',
    codec: camera.codec ?? 'H.265',
    httpPort: camera.httpPort ?? 80,
    onvifPort: camera.onvifPort ?? 8899,
    sdkPort: camera.sdkPort ?? 8000,
    ntpServer: camera.ntpServer ?? 'pool.ntp.org',
    timezone: camera.timezone ?? 'Asia/Tashkent',
    osdText: camera.osdText ?? camera.name,
    deviceNetwork: camera.deviceNetwork ?? {
      dhcp: false,
      subnetMask: '255.255.255.0',
      gateway:
        networks.find((n) => n.id === camera.networkId)?.gateway ?? '192.168.1.1',
      primaryDns:
        networks.find((n) => n.id === camera.networkId)?.dnsServer ?? '8.8.8.8',
      secondaryDns: '1.1.1.1',
    },
    settings: { ...camera.settings },
    ptzState: { ...camera.ptzState },
    presets: camera.presets.map((p) => ({ ...p })),
    motionZones: camera.motionZones.map((z) => ({ ...z })),
  }));
  const [dirty, setDirty] = useState(false);

  // Transient device credentials — strictly in React memory, never saved to storage or DB
  const [hwUsername, setHwUsername] = useState('admin');
  const [hwPassword, setHwPassword] = useState('');
  const [showHwPassword, setShowHwPassword] = useState(false);

  // Real hardware actions state
  const [readingNet, setReadingNet] = useState(false);
  const [applyingNet, setApplyingNet] = useState(false);
  const [confirmApplyNet, setConfirmApplyNet] = useState(false);
  const [syncingTime, setSyncingTime] = useState(false);
  const [readingInfo, setReadingInfo] = useState(false);
  const [rebooting, setRebooting] = useState(false);
  const [confirmReboot, setConfirmReboot] = useState(false);
  const [hwMessage, setHwMessage] = useState<{
    ok: boolean;
    text: string;
    latencyMs?: number;
  } | null>(null);

  // Diagnostics state
  const [probingPorts, setProbingPorts] = useState(false);
  const [portResults, setPortResults] = useState<
    Array<{ port: number; reachable: boolean; latencyMs: number; hint: string; error?: string }>
  >([]);
  const [testingRtsp, setTestingRtsp] = useState(false);
  const [rtspTestResult, setRtspTestResult] = useState<{
    ok: boolean;
    message: string;
    snapshotUrl?: string;
  } | null>(null);

  // Zone drawing state
  const previewBoxRef = useRef<HTMLDivElement | null>(null);
  const [drawStart, setDrawStart] = useState<{ x: number; y: number } | null>(null);
  const [drawCurrent, setDrawCurrent] = useState<{ x: number; y: number } | null>(null);
  const [newZoneLabel, setNewZoneLabel] = useState('');
  const [snapshotNonce, setSnapshotNonce] = useState(() => Date.now());
  const [previewFailed, setPreviewFailed] = useState(false);

  // PTZ preset state
  const [presetLabel, setPresetLabel] = useState('');

  const netMap = useMemo(() => new Map(networks.map((n) => [n.id, n])), [networks]);
  const activeNet = netMap.get(draft.networkId);
  const streamKey = streamKeyForCamera(draft.code, draft.id);

  const previewUrl = useMemo(() => {
    if (draft.sourceType === 'rtsp') {
      return `/api/streams/live/${encodeURIComponent(streamKey)}?mode=snapshot&_t=${snapshotNonce}`;
    }
    if (draft.sourceType === 'simulated' || draft.sourceType === 'mjpeg') {
      return draft.streamUrl;
    }
    return '';
  }, [draft.sourceType, draft.streamUrl, streamKey, snapshotNonce]);

  const updateDraft = (patch: Partial<CameraDevice>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  };

  const updateImageSettings = (patch: Partial<CameraDevice['settings']>) => {
    setDraft((prev) => ({ ...prev, settings: { ...prev.settings, ...patch } }));
    setDirty(true);
  };

  const updateDeviceNetwork = (patch: Partial<NonNullable<CameraDevice['deviceNetwork']>>) => {
    setDraft((prev) => ({
      ...prev,
      deviceNetwork: {
        dhcp: prev.deviceNetwork?.dhcp ?? false,
        subnetMask: prev.deviceNetwork?.subnetMask ?? '255.255.255.0',
        gateway: prev.deviceNetwork?.gateway ?? '192.168.1.1',
        primaryDns: prev.deviceNetwork?.primaryDns ?? '8.8.8.8',
        secondaryDns: prev.deviceNetwork?.secondaryDns ?? '1.1.1.1',
        ...patch,
      },
    }));
    setDirty(true);
  };

  const deviceTargetPayload = () => ({
    host: draft.ipAddress.trim(),
    httpPort: Number(draft.httpPort) || 80,
    onvifPort: Number(draft.onvifPort) || 8899,
    vendor: draft.vendor ?? 'auto',
    username: hwUsername.trim(),
    password: hwPassword,
  });

  const handleSaveAll = () => {
    if (!draft.name.trim()) {
      onNotify('Kamera nomini kiriting.', 'warning');
      return;
    }
    if (!draft.code.trim()) {
      onNotify('Kamera kodini kiriting.', 'warning');
      return;
    }
    onSave({
      ...draft,
      name: draft.name.trim(),
      code: draft.code.trim().toUpperCase(),
      location: draft.location.trim(),
      ipAddress: draft.ipAddress.trim(),
      streamUrl: draft.sourceType === 'rtsp' ? (draft.rtspUrl || draft.streamUrl).trim() : draft.streamUrl.trim(),
      rtspUrl: draft.rtspUrl?.trim() || undefined,
      subRtspUrl: draft.subRtspUrl?.trim() || undefined,
      osdText: draft.osdText?.trim() || undefined,
      ntpServer: draft.ntpServer?.trim() || undefined,
    });
    setDirty(false);
  };

  const applyRtspTemplate = (brand: 'hikvision' | 'dahua') => {
    const ip = draft.ipAddress.trim() || '192.168.1.64';
    const user = hwUsername.trim() || 'admin';
    const passPlaceholder = '<PAROL>';
    if (brand === 'hikvision') {
      updateDraft({
        vendor: 'hikvision',
        httpPort: 80,
        sdkPort: 8000,
        onvifPort: 80,
        sourceType: 'rtsp',
        rtspUrl: `rtsp://${user}:${passPlaceholder}@${ip}:554/Streaming/Channels/101`,
        subRtspUrl: `rtsp://${user}:${passPlaceholder}@${ip}:554/Streaming/Channels/102`,
      });
    } else {
      updateDraft({
        vendor: 'dahua',
        httpPort: 80,
        sdkPort: 37777,
        onvifPort: 80,
        sourceType: 'rtsp',
        rtspUrl: `rtsp://${user}:${passPlaceholder}@${ip}:554/cam/realmonitor?channel=1&subtype=0`,
        subRtspUrl: `rtsp://${user}:${passPlaceholder}@${ip}:554/cam/realmonitor?channel=1&subtype=1`,
      });
    }
    onNotify(
      `${brand === 'hikvision' ? 'Hikvision' : 'Dahua'} RTSP andozasi qo‘llandi. <PAROL> qismini almashtiring.`,
      'info'
    );
  };

  const handleReadNetworkFromDevice = async () => {
    setReadingNet(true);
    setHwMessage(null);
    try {
      const res = await api.readDeviceNetwork(deviceTargetPayload());
      if (res.ok && res.network) {
        updateDraft({
          ipAddress: res.network.ipAddress || draft.ipAddress,
          vendor: res.vendor !== 'auto' ? res.vendor : draft.vendor,
          deviceNetwork: {
            dhcp: res.network.dhcp,
            subnetMask: res.network.subnetMask || '255.255.255.0',
            gateway: res.network.gateway || draft.deviceNetwork?.gateway || '192.168.1.1',
            primaryDns: res.network.primaryDns || '8.8.8.8',
            secondaryDns: res.network.secondaryDns || '1.1.1.1',
          },
        });
        setHwMessage({ ok: true, text: res.message, latencyMs: res.latencyMs });
        onNotify(res.message, 'success');
      } else {
        setHwMessage({ ok: false, text: res.message || res.error || 'Tarmoq sozlamalarini o‘qib bo‘lmadi.' });
        onNotify(res.message || 'Qurilmadan o‘qib bo‘lmadi.', 'warning');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Xatolik yuz berdi.';
      setHwMessage({ ok: false, text: msg });
      onNotify(msg, 'warning');
    } finally {
      setReadingNet(false);
    }
  };

  const handleApplyNetworkToDevice = async () => {
    const netCfg = draft.deviceNetwork;
    if (!netCfg) return;
    if (!netCfg.dhcp && !isValidIpv4Client(draft.ipAddress)) {
      onNotify('To‘g‘ri IPv4 manzil kiriting (masalan: 192.168.1.64).', 'warning');
      return;
    }
    setApplyingNet(true);
    setConfirmApplyNet(false);
    setHwMessage(null);
    try {
      const res = await api.applyDeviceNetwork(deviceTargetPayload(), {
        dhcp: netCfg.dhcp,
        ipAddress: draft.ipAddress.trim(),
        subnetMask: netCfg.subnetMask.trim(),
        gateway: netCfg.gateway.trim(),
        primaryDns: netCfg.primaryDns.trim(),
        secondaryDns: netCfg.secondaryDns.trim(),
      });
      setHwMessage({ ok: res.ok, text: res.message, latencyMs: res.latencyMs });
      if (res.ok) {
        onNotify(res.message, 'success');
        setDirty(true);
      } else {
        onNotify(res.message || 'Kameraga yozib bo‘lmadi.', 'warning');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Kameraga yozishda xatolik.';
      setHwMessage({ ok: false, text: msg });
      onNotify(msg, 'warning');
    } finally {
      setApplyingNet(false);
    }
  };

  const handleSyncTime = async () => {
    setSyncingTime(true);
    setHwMessage(null);
    try {
      const res = await api.syncDeviceTime(deviceTargetPayload(), {
        ntpServer: draft.ntpServer,
        timezone: draft.timezone,
      });
      setHwMessage({ ok: res.ok, text: res.message, latencyMs: res.latencyMs });
      onNotify(res.message, res.ok ? 'success' : 'warning');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Vaqtni sinxronlab bo‘lmadi.';
      setHwMessage({ ok: false, text: msg });
      onNotify(msg, 'warning');
    } finally {
      setSyncingTime(false);
    }
  };

  const handleReadDeviceInfo = async () => {
    setReadingInfo(true);
    setHwMessage(null);
    try {
      const res = await api.readDeviceInfo(deviceTargetPayload());
      setHwMessage({ ok: res.ok, text: res.message, latencyMs: res.latencyMs });
      if (res.ok) {
        updateDraft({
          vendor: res.vendor !== 'auto' ? res.vendor : draft.vendor,
          deviceInfo: {
            manufacturer: res.manufacturer,
            model: res.model,
            serial: res.serial,
            firmware: res.firmware,
            mac: res.mac,
            lastSyncedAt: new Date().toISOString(),
          },
        });
        onNotify('Qurilma ma’lumotlari yangilandi.', 'success');
      } else {
        onNotify(res.message || 'Ma’lumot o‘qib bo‘lmadi.', 'warning');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Qurilma ma’lumotini o‘qib bo‘lmadi.';
      setHwMessage({ ok: false, text: msg });
      onNotify(msg, 'warning');
    } finally {
      setReadingInfo(false);
    }
  };

  const handleReboot = async () => {
    setRebooting(true);
    setConfirmReboot(false);
    setHwMessage(null);
    try {
      const res = await api.rebootDevice(deviceTargetPayload());
      setHwMessage({ ok: res.ok, text: res.message, latencyMs: res.latencyMs });
      onNotify(res.message, res.ok ? 'success' : 'warning');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Qayta yuklash yuborilmadi.';
      setHwMessage({ ok: false, text: msg });
      onNotify(msg, 'warning');
    } finally {
      setRebooting(false);
    }
  };

  const handleProbePorts = async () => {
    const host = draft.ipAddress.trim();
    if (!host) {
      onNotify('Tekshirish uchun IP manzil kiriting.', 'warning');
      return;
    }
    setProbingPorts(true);
    setPortResults([]);
    try {
      const portsToTest = Array.from(
        new Set([
          ...DEFAULT_PORTS,
          Number(draft.httpPort) || 80,
          Number(draft.onvifPort) || 8899,
          Number(draft.sdkPort) || 8000,
        ])
      ).sort((a, b) => a - b);

      const checks = await Promise.all(
        portsToTest.map(async (port) => {
          try {
            const res = await api.probeTcp(host, port);
            return {
              port,
              reachable: res.reachable,
              latencyMs: res.latencyMs,
              hint: res.protocolHint,
              error: res.error,
            };
          } catch (err) {
            return {
              port,
              reachable: false,
              latencyMs: 0,
              hint: '',
              error: err instanceof Error ? err.message : 'Xatolik',
            };
          }
        })
      );
      setPortResults(checks);
      const openCount = checks.filter((c) => c.reachable).length;
      onNotify(
        `Port tekshiruvi tugadi: ${openCount}/${checks.length} port ochiq.`,
        openCount > 0 ? 'success' : 'warning'
      );
    } finally {
      setProbingPorts(false);
    }
  };

  const handleTestRtspSnapshot = async () => {
    const rawRtsp = (draft.rtspUrl || draft.streamUrl || '').trim();
    if (!rawRtsp.toLowerCase().startsWith('rtsp://')) {
      setRtspTestResult({
        ok: false,
        message: 'Sinash uchun avval rtsp:// manzilini kiriting.',
      });
      return;
    }
    setTestingRtsp(true);
    setRtspTestResult(null);
    try {
      const reg = await api.registerStream(streamKey, rawRtsp);
      if (!reg.ok) {
        setRtspTestResult({
          ok: false,
          message:
            reg.error ||
            (reg.gatewayOffline
              ? 'go2rtc oqim shlyuzi ishlamayapti. Kompyuterda go2rtc xizmatini yoqing.'
              : 'Oqimni shlyuzda ro‘yxatdan o‘tkazib bo‘lmadi.'),
        });
        return;
      }
      const snap = `/api/streams/live/${encodeURIComponent(reg.streamKey)}?mode=snapshot&_t=${Date.now()}`;
      setPreviewFailed(false);
      setSnapshotNonce(Date.now());
      setRtspTestResult({
        ok: true,
        message: `Oqim shlyuzda faollashtirildi (${reg.streamKey}). Kadr yuklanishi pastda tekshirilmoqda.`,
        snapshotUrl: snap,
      });
      onNotify('RTSP oqim sinovi yuborildi.', 'success');
    } catch (err) {
      setRtspTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Sinov xatoligi.',
      });
    } finally {
      setTestingRtsp(false);
    }
  };

  // Pointer drawing handlers for interactive motion zones
  const getNormCoords = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = previewBoxRef.current;
    if (!el) return { x: 0, y: 0 };
    const rect = el.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleZonePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getNormCoords(e);
    setDrawStart(pt);
    setDrawCurrent(pt);
  };

  const handleZonePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawStart) return;
    setDrawCurrent(getNormCoords(e));
  };

  const handleZonePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawStart || !drawCurrent) return;
    e.currentTarget.releasePointerCapture(e.pointerId);
    const x = Math.min(drawStart.x, drawCurrent.x);
    const y = Math.min(drawStart.y, drawCurrent.y);
    const w = Math.abs(drawCurrent.x - drawStart.x);
    const h = Math.abs(drawCurrent.y - drawStart.y);
    setDrawStart(null);
    setDrawCurrent(null);

    if (w < 0.04 || h < 0.04) return;
    const label = newZoneLabel.trim() || `Zona ${draft.motionZones.length + 1}`;
    const zone: MotionZone = {
      id: `mz-${Date.now()}`,
      label,
      x: +x.toFixed(3),
      y: +y.toFixed(3),
      w: +w.toFixed(3),
      h: +h.toFixed(3),
    };
    updateDraft({
      motionDetection: true,
      motionZones: [...draft.motionZones, zone],
      settings: { ...draft.settings, showMotionZones: true },
    });
    setNewZoneLabel('');
    onNotify(`«${label}» harakat zonasi qo‘shildi.`, 'success');
  };

  const pendingRect =
    drawStart && drawCurrent
      ? {
          left: `${Math.min(drawStart.x, drawCurrent.x) * 100}%`,
          top: `${Math.min(drawStart.y, drawCurrent.y) * 100}%`,
          width: `${Math.abs(drawCurrent.x - drawStart.x) * 100}%`,
          height: `${Math.abs(drawCurrent.y - drawStart.y) * 100}%`,
        }
      : null;

  const filterCss = [
    `brightness(${draft.settings.brightness}%)`,
    `contrast(${draft.settings.contrast}%)`,
    draft.settings.grayscale ? 'grayscale(100%)' : '',
    draft.settings.nightMode ? 'sepia(100%) hue-rotate(68deg) saturate(180%)' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const transformCss = `scale(${draft.settings.flipX ? -1 : 1}, ${draft.settings.flipY ? -1 : 1})`;

  const nudgePtz = (dp: number, dt: number) => {
    const nextZoom = Math.max(draft.ptzState.zoom, 1.25);
    const nextPan = Math.max(-1, Math.min(1, +(draft.ptzState.pan + dp).toFixed(2)));
    const nextTilt = Math.max(-1, Math.min(1, +(draft.ptzState.tilt + dt).toFixed(2)));
    updateDraft({ ptzState: { pan: nextPan, tilt: nextTilt, zoom: nextZoom } });
  };

  const handleAddPreset = (e: React.FormEvent) => {
    e.preventDefault();
    const label = presetLabel.trim() || `Nuqta ${draft.presets.length + 1}`;
    updateDraft({
      presets: [
        ...draft.presets,
        { id: `p-${Date.now()}`, label, ...draft.ptzState },
      ],
    });
    setPresetLabel('');
  };

  const navItems: Array<{ id: ConfigSection; label: string; desc: string; icon: React.ReactNode }> = [
    {
      id: 'stream',
      label: 'Asosiy va oqim',
      desc: 'RTSP Main/Sub, kodek, ovoz',
      icon: <Video className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'network',
      label: 'Qurilma tarmog‘i',
      desc: 'IP, shlyuz, DNS, DHCP',
      icon: <Network className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'image',
      label: 'Tasvir, OSD va vaqt',
      desc: 'IQ, aks, OSD, NTP sinxronlash',
      icon: <ImageIcon className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'zones',
      label: 'Harakat zonalari va PTZ',
      desc: 'Interaktiv chizish, nuqtalar',
      icon: <Crosshair className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'diagnostics',
      label: 'Diagnostika va xizmat',
      desc: 'Portlar, info, qayta yuklash',
      icon: <Activity className="w-4 h-4 shrink-0" />,
    },
  ];

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#0A0D12] overflow-hidden">
      {/* Studio Top Bar */}
      <div className="shrink-0 px-5 sm:px-6 py-3.5 border-b border-[#1E2837] bg-[#0C1118] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-8 px-2.5 rounded-md bg-[#141B26] hover:bg-[#1E2837] border border-[#243044] text-xs text-[#CBD5E1] hover:text-white inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Orqaga
          </button>
          <div className="min-w-0">
            <div className="text-[11px] text-[#7D8CA3] truncate">
              Kameralar / <span className="font-mono">{draft.code}</span> · Sozlamalar studiyasi
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h1 className="text-base font-semibold text-white truncate">{draft.name}</h1>
              <span className="text-[11px] font-mono tabular-nums text-[#7D8CA3]">
                {draft.ipAddress}
              </span>
              <span
                className={`text-[11px] font-medium ${
                  draft.status === 'online' ? 'text-[#4ADE80]' : 'text-[#F87171]'
                }`}
              >
                · {draft.status === 'online' ? 'Faol' : 'Signal yo‘q'}
              </span>
              {dirty && (
                <span className="text-[11px] font-medium text-[#FBBF24]">
                  · Saqlanmagan o‘zgarishlar
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenInLive(camera.id)}
            className="h-8 px-3 rounded-md bg-[#141B26] hover:bg-[#1F2B3E] border border-[#243044] text-xs font-medium text-[#CBD5E1] hover:text-white inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Jonli oynada ochish
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            className="h-8 px-4 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Saqlash
          </button>
        </div>
      </div>

      {/* Main Split: Left Sub-Nav + Wide Right Editor */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Sub-Nav */}
        <aside className="lg:w-[252px] shrink-0 bg-[#0E131B] border-b lg:border-b-0 lg:border-r border-[#1E2837] overflow-x-auto lg:overflow-y-auto p-3 flex lg:flex-col gap-1">
          {navItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`text-left px-3 py-2.5 rounded-md transition-colors flex items-start gap-2.5 shrink-0 lg:w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer ${
                  active
                    ? 'bg-[#172336] text-white border border-[#2C4773]'
                    : 'text-[#94A3B8] hover:text-white hover:bg-[#141B26] border border-transparent'
                }`}
              >
                <span className={`mt-0.5 ${active ? 'text-[#60A5FA]' : 'text-[#64748B]'}`}>
                  {item.icon}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-medium whitespace-nowrap">{item.label}</span>
                  <span className="hidden lg:block text-[11px] text-[#64748B] mt-0.5 truncate">
                    {item.desc}
                  </span>
                </span>
              </button>
            );
          })}

          <div className="hidden lg:block mt-auto pt-4 border-t border-[#1A2230] px-2 space-y-1.5 text-[11px] text-[#7D8CA3]">
            <div className="flex justify-between gap-2">
              <span>Tarmoq</span>
              <span className="text-[#CBD5E1] truncate">{activeNet?.name ?? '—'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Protokol</span>
              <span className="text-[#CBD5E1] font-mono">{draft.sourceType.toUpperCase()}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>O‘lcham</span>
              <span className="text-[#CBD5E1] font-mono tabular-nums">{draft.resolution}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Zonalar / PTZ</span>
              <span className="text-[#CBD5E1] font-mono tabular-nums">
                {draft.motionZones.length} · {draft.presets.length}
              </span>
            </div>
          </div>
        </aside>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6">
          <div className="max-w-5xl space-y-6">
            {/* Shared Hardware Feedback Banner */}
            {hwMessage && (
              <div
                className={`p-3.5 rounded-md border text-xs flex items-start gap-2.5 ${
                  hwMessage.ok
                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                    : 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                }`}
              >
                {hwMessage.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                )}
                <div className="flex-1 min-w-0">
                  <p>{hwMessage.text}</p>
                  {hwMessage.latencyMs !== undefined && hwMessage.latencyMs > 0 && (
                    <p className="font-mono tabular-nums text-[11px] opacity-80 mt-0.5">
                      Javob vaqti: {hwMessage.latencyMs} ms
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setHwMessage(null)}
                  className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
                >
                  Yopish
                </button>
              </div>
            )}

            {/* ==================== SECTION 1: STREAM & GENERAL ==================== */}
            {section === 'stream' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-sm font-semibold text-white">Asosiy ma’lumotlar va video oqim</h2>
                  <p className="text-xs text-[#7D8CA3] mt-0.5">
                    Kamera nomi, manbasi, RTSP asosiy/yordamchi oqimlari, kodek va yozuv sozlamalari
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-5 rounded-md bg-[#101620] border border-[#1E2837]">
                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#94A3B8]">Kamera nomi</span>
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(e) => updateDraft({ name: e.target.value })}
                      className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#94A3B8]">Qisqa kod</span>
                    <input
                      type="text"
                      value={draft.code}
                      onChange={(e) => updateDraft({ code: e.target.value })}
                      className="w-full h-9 px-3 text-xs font-mono rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#94A3B8]">Tarmoq guruhi</span>
                    <select
                      value={draft.networkId}
                      onChange={(e) => updateDraft({ networkId: e.target.value })}
                      className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    >
                      {networks.map((net) => (
                        <option key={net.id} value={net.id}>
                          {net.name} ({net.subnet})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1.5 md:col-span-2">
                    <span className="text-xs text-[#94A3B8]">Joylashuv (Obyekt / Zona)</span>
                    <input
                      type="text"
                      value={draft.location}
                      onChange={(e) => updateDraft({ location: e.target.value })}
                      className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#94A3B8]">Ishlab chiqaruvchi / Protokol</span>
                    <select
                      value={draft.vendor ?? 'auto'}
                      onChange={(e) => updateDraft({ vendor: e.target.value as DeviceVendor })}
                      className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    >
                      {(Object.keys(VENDOR_LABELS) as DeviceVendor[]).map((v) => (
                        <option key={v} value={v}>
                          {VENDOR_LABELS[v]}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Stream URLs */}
                <div className="p-5 rounded-md bg-[#101620] border border-[#1E2837] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-white">Manba va RTSP oqimlari</h3>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => applyRtspTemplate('hikvision')}
                        className="h-7 px-2.5 rounded bg-[#161E2B] hover:bg-[#1F2B3E] border border-[#263348] text-[11px] text-[#CBD5E1] cursor-pointer"
                      >
                        Hikvision andoza
                      </button>
                      <button
                        type="button"
                        onClick={() => applyRtspTemplate('dahua')}
                        className="h-7 px-2.5 rounded bg-[#161E2B] hover:bg-[#1F2B3E] border border-[#263348] text-[11px] text-[#CBD5E1] cursor-pointer"
                      >
                        Dahua andoza
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">Manba turi</span>
                      <select
                        value={draft.sourceType}
                        onChange={(e) =>
                          updateDraft({ sourceType: e.target.value as StreamSourceType })
                        }
                        className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      >
                        {(Object.keys(SOURCE_LABELS) as StreamSourceType[]).map((s) => (
                          <option key={s} value={s}>
                            {SOURCE_LABELS[s]}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="block space-y-1.5 md:col-span-2">
                      <span className="text-xs text-[#94A3B8]">
                        {draft.sourceType === 'rtsp'
                          ? 'RTSP Main Stream (asosiy oqim)'
                          : 'Oqim URL manzili'}
                      </span>
                      <input
                        type="text"
                        value={draft.sourceType === 'rtsp' ? draft.rtspUrl ?? draft.streamUrl : draft.streamUrl}
                        onChange={(e) =>
                          draft.sourceType === 'rtsp'
                            ? updateDraft({ rtspUrl: e.target.value, streamUrl: e.target.value })
                            : updateDraft({ streamUrl: e.target.value })
                        }
                        placeholder="rtsp://admin:parol@192.168.1.64:554/Streaming/Channels/101"
                        className="w-full h-9 px-3 text-xs font-mono rounded-md bg-[#141B26] border border-[#243044] text-white placeholder-[#516075] focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                  </div>

                  {draft.sourceType === 'rtsp' && (
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">
                        RTSP Sub Stream (yordamchi — ko‘p kamerali setka uchun tejamkor oqim)
                      </span>
                      <input
                        type="text"
                        value={draft.subRtspUrl ?? ''}
                        onChange={(e) => updateDraft({ subRtspUrl: e.target.value })}
                        placeholder="rtsp://admin:parol@192.168.1.64:554/Streaming/Channels/102"
                        className="w-full h-9 px-3 text-xs font-mono rounded-md bg-[#141B26] border border-[#243044] text-white placeholder-[#516075] focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                  )}
                </div>

                {/* Video Encoding, Audio & Recording */}
                <div className="p-5 rounded-md bg-[#101620] border border-[#1E2837] space-y-4">
                  <h3 className="text-xs font-semibold text-white">Video sifati, yozuv va ovoz</h3>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">Kodek</span>
                      <select
                        value={draft.codec ?? 'H.265'}
                        onChange={(e) =>
                          updateDraft({ codec: e.target.value as 'H.264' | 'H.265' })
                        }
                        className="w-full h-9 px-3 text-xs font-mono rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      >
                        <option value="H.265">H.265 (HEVC)</option>
                        <option value="H.264">H.264 (AVC)</option>
                      </select>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">O‘lcham</span>
                      <select
                        value={draft.resolution}
                        onChange={(e) => updateDraft({ resolution: e.target.value })}
                        className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      >
                        <option value="3840×2160">3840×2160 (4K)</option>
                        <option value="2560×1440">2560×1440 (2K)</option>
                        <option value="1920×1080">1920×1080 (Full HD)</option>
                        <option value="1280×720">1280×720 (HD)</option>
                        <option value="640×480">640×480 (SD)</option>
                      </select>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">Kadr tezligi (FPS)</span>
                      <input
                        type="number"
                        min={1}
                        max={60}
                        value={draft.fps}
                        onChange={(e) =>
                          updateDraft({ fps: Math.max(1, Math.min(60, Number(e.target.value) || 25)) })
                        }
                        className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">Bitrate (Kbit/s)</span>
                      <input
                        type="number"
                        min={256}
                        max={24000}
                        step={256}
                        value={draft.bitrateKbps}
                        onChange={(e) =>
                          updateDraft({
                            bitrateKbps: Math.max(256, Math.min(24000, Number(e.target.value) || 3000)),
                          })
                        }
                        className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">Yozuv rejimi</span>
                      <select
                        value={draft.recordingMode}
                        onChange={(e) =>
                          updateDraft({ recordingMode: e.target.value as RecordingMode })
                        }
                        className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      >
                        <option value="continuous">Uzluksiz (24/7)</option>
                        <option value="motion">Faqat harakat bo‘yicha</option>
                        <option value="off">O‘chirilgan</option>
                      </select>
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">Arxiv saqlash muddati (kun)</span>
                      <input
                        type="number"
                        min={0}
                        max={365}
                        value={draft.retentionDays}
                        onChange={(e) =>
                          updateDraft({
                            retentionDays: Math.max(0, Math.min(365, Number(e.target.value) || 0)),
                          })
                        }
                        className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-6 pt-2 border-t border-[#1A2230] text-xs">
                    <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.audioEnabled}
                        onChange={(e) => updateDraft({ audioEnabled: e.target.checked })}
                        className="accent-[#3B82F6]"
                      />
                      <Volume2 className="w-3.5 h-3.5 text-[#7D8CA3]" />
                      Ovoz (audio) oqimi faol
                    </label>
                    <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.motionDetection}
                        onChange={(e) => updateDraft({ motionDetection: e.target.checked })}
                        className="accent-[#3B82F6]"
                      />
                      Harakatni aniqlash
                    </label>
                    <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.ptzSupported}
                        onChange={(e) => updateDraft({ ptzSupported: e.target.checked })}
                        className="accent-[#3B82F6]"
                      />
                      PTZ boshqaruvini qo‘llab-quvvatlash
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== SECTION 2: DEVICE NETWORK ==================== */}
            {section === 'network' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Kamera IP, shlyuz, DNS va DHCP boshqaruvi
                  </h2>
                  <p className="text-xs text-[#7D8CA3] mt-0.5">
                    Real Hikvision (ISAPI), Dahua (CGI) yoki ONVIF kameralardan tarmoq sozlamalarini o‘qing va yangi IP yozing
                  </p>
                </div>

                {/* Transient Auth Card */}
                <div className="p-5 rounded-md bg-[#0E1520] border border-[#223047] space-y-4">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-[#60A5FA] shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-xs font-semibold text-white">
                        Qurilma kirish ma’lumotlari (vaqtinchalik)
                      </h3>
                      <p className="text-[11px] text-[#8FA1BA] mt-0.5">
                        Parol faqat joriy oynada saqlanadi, diskka yoki ma’lumotlar bazasiga yozilmaydi.
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#94A3B8]">Login</span>
                      <input
                        type="text"
                        value={hwUsername}
                        onChange={(e) => setHwUsername(e.target.value)}
                        autoComplete="off"
                        className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#94A3B8]">Parol</span>
                      <div className="relative">
                        <input
                          type={showHwPassword ? 'text' : 'password'}
                          value={hwPassword}
                          onChange={(e) => setHwPassword(e.target.value)}
                          autoComplete="new-password"
                          placeholder="••••••••"
                          className="w-full h-9 pl-3 pr-9 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowHwPassword((v) => !v)}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-white cursor-pointer"
                          aria-label={showHwPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
                        >
                          {showHwPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#94A3B8]">HTTP port</span>
                      <input
                        type="number"
                        value={draft.httpPort ?? 80}
                        onChange={(e) => updateDraft({ httpPort: Number(e.target.value) || 80 })}
                        className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#94A3B8]">ONVIF port</span>
                      <input
                        type="number"
                        value={draft.onvifPort ?? 8899}
                        onChange={(e) => updateDraft({ onvifPort: Number(e.target.value) || 8899 })}
                        className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] text-[#94A3B8]">SDK port</span>
                      <input
                        type="number"
                        value={draft.sdkPort ?? 8000}
                        onChange={(e) => updateDraft({ sdkPort: Number(e.target.value) || 8000 })}
                        className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                  </div>
                </div>

                {/* IP Configuration Form */}
                <div className="p-5 rounded-md bg-[#101620] border border-[#1E2837] space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-xs text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.deviceNetwork?.dhcp ?? false}
                        onChange={(e) => updateDeviceNetwork({ dhcp: e.target.checked })}
                        className="accent-[#3B82F6]"
                      />
                      Avtomatik IP olish (DHCP)
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleReadNetworkFromDevice}
                        disabled={readingNet}
                        className="h-8 px-3 rounded-md bg-[#161E2B] hover:bg-[#1F2B3E] border border-[#263348] text-xs font-medium text-[#E2E8F0] inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                      >
                        {readingNet ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#60A5FA]" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5 text-[#60A5FA]" />
                        )}
                        Qurilmadan o‘qish
                      </button>

                      {confirmApplyNet ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleApplyNetworkToDevice}
                            disabled={applyingNet}
                            className="h-8 px-3 rounded-md bg-[#D97706] hover:bg-[#B45309] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {applyingNet && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            Ha, kameraga yozish
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmApplyNet(false)}
                            className="h-8 px-2.5 rounded-md bg-[#141B26] text-[#CBD5E1] text-xs cursor-pointer"
                          >
                            Bekor
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmApplyNet(true)}
                          disabled={applyingNet}
                          className="h-8 px-3.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Network className="w-3.5 h-3.5" />
                          Kameraga yozish
                        </button>
                      )}
                    </div>
                  </div>

                  {confirmApplyNet && (
                    <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded px-3 py-2">
                      Diqqat: real kameraning IP yoki DHCP holati o‘zgarsa, joriy ulanish vaqtincha uzilishi mumkin.
                      Davom etishdan oldin shlyuz va maskani tekshiring.
                    </p>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">IPv4 manzil</span>
                      <input
                        type="text"
                        value={draft.ipAddress}
                        onChange={(e) => updateDraft({ ipAddress: e.target.value })}
                        disabled={draft.deviceNetwork?.dhcp}
                        placeholder="192.168.1.64"
                        className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white disabled:opacity-50 focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">Tarmoq maskasi (Subnet Mask)</span>
                      <input
                        type="text"
                        value={draft.deviceNetwork?.subnetMask ?? '255.255.255.0'}
                        onChange={(e) => updateDeviceNetwork({ subnetMask: e.target.value })}
                        disabled={draft.deviceNetwork?.dhcp}
                        placeholder="255.255.255.0"
                        className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white disabled:opacity-50 focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">Asosiy shlyuz (Gateway)</span>
                      <input
                        type="text"
                        value={draft.deviceNetwork?.gateway ?? ''}
                        onChange={(e) => updateDeviceNetwork({ gateway: e.target.value })}
                        disabled={draft.deviceNetwork?.dhcp}
                        placeholder="192.168.1.1"
                        className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white disabled:opacity-50 focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">Asosiy DNS</span>
                      <input
                        type="text"
                        value={draft.deviceNetwork?.primaryDns ?? '8.8.8.8'}
                        onChange={(e) => updateDeviceNetwork({ primaryDns: e.target.value })}
                        placeholder="8.8.8.8"
                        className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">Zaxira DNS</span>
                      <input
                        type="text"
                        value={draft.deviceNetwork?.secondaryDns ?? '1.1.1.1'}
                        onChange={(e) => updateDeviceNetwork({ secondaryDns: e.target.value })}
                        placeholder="1.1.1.1"
                        className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== SECTION 3: IMAGE, OSD & NTP ==================== */}
            {section === 'image' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-sm font-semibold text-white">Tasvir, OSD yozuvlari va NTP vaqt</h2>
                  <p className="text-xs text-[#7D8CA3] mt-0.5">
                    Yorug‘lik, kontrast, tungi IQ rejim, kadr ustidagi yozuv va kamera soatini sinxronlash
                  </p>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                  {/* Live Image Preview */}
                  <div className="xl:col-span-7 p-4 rounded-md bg-[#101620] border border-[#1E2837] space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[#CBD5E1]">Jonli ko‘rinish</span>
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewFailed(false);
                          setSnapshotNonce(Date.now());
                        }}
                        className="h-7 px-2 rounded bg-[#161E2B] hover:bg-[#1F2B3E] text-[11px] text-[#CBD5E1] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Kadrni yangilash
                      </button>
                    </div>
                    <div className="relative aspect-video w-full rounded overflow-hidden bg-[#070A0F] border border-[#1C2636] flex items-center justify-center">
                      {previewUrl && !previewFailed ? (
                        <img
                          src={previewUrl}
                          alt={draft.name}
                          onError={() => setPreviewFailed(true)}
                          className="w-full h-full object-cover"
                          style={{ filter: filterCss, transform: transformCss }}
                        />
                      ) : (
                        <div className="text-center text-xs text-[#64748B] px-6 space-y-1.5">
                          <WifiOff className="w-6 h-6 mx-auto opacity-60" />
                          <p>Oldindan ko‘rish kadri mavjud emas.</p>
                          <p className="text-[11px]">
                            RTSP kameralar uchun local go2rtc shlyuz ishga tushgan bo‘lishi kerak.
                          </p>
                        </div>
                      )}

                      {draft.settings.showOsd && (
                        <>
                          <div className="absolute top-2.5 left-3 text-[11px] font-mono text-white/95 bg-black/50 px-2 py-0.5 rounded">
                            {draft.osdText || draft.name}
                          </div>
                          <div className="absolute top-2.5 right-3 text-[11px] font-mono tabular-nums text-white/90 bg-black/50 px-2 py-0.5 rounded">
                            {new Date().toLocaleTimeString('uz-UZ')}
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Image Sliders & Toggles */}
                  <div className="xl:col-span-5 p-5 rounded-md bg-[#101620] border border-[#1E2837] space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                        <Sliders className="w-3.5 h-3.5 text-[#60A5FA]" />
                        Tasvir sozlamalari
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          updateImageSettings({
                            brightness: 100,
                            contrast: 105,
                            nightMode: false,
                            grayscale: false,
                            flipX: false,
                            flipY: false,
                          })
                        }
                        className="text-[11px] text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
                      >
                        Tiklash
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-[#94A3B8]">Yorug‘lik</span>
                        <span className="font-mono tabular-nums text-white">
                          {draft.settings.brightness}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={60}
                        max={160}
                        value={draft.settings.brightness}
                        onChange={(e) =>
                          updateImageSettings({ brightness: Number(e.target.value) })
                        }
                        className="w-full vms-slider"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-[#94A3B8]">Kontrast</span>
                        <span className="font-mono tabular-nums text-white">
                          {draft.settings.contrast}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={60}
                        max={160}
                        value={draft.settings.contrast}
                        onChange={(e) =>
                          updateImageSettings({ contrast: Number(e.target.value) })
                        }
                        className="w-full vms-slider"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateImageSettings({ nightMode: !draft.settings.nightMode })
                        }
                        className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                          draft.settings.nightMode
                            ? 'bg-emerald-600 text-white'
                            : 'bg-[#161E2B] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        <Moon className="w-3.5 h-3.5" />
                        Tungi IQ rejim
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateImageSettings({ grayscale: !draft.settings.grayscale })
                        }
                        className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                          draft.settings.grayscale
                            ? 'bg-[#3B82F6] text-white'
                            : 'bg-[#161E2B] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        Oq-qora (Mono)
                      </button>
                      <button
                        type="button"
                        onClick={() => updateImageSettings({ flipX: !draft.settings.flipX })}
                        className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                          draft.settings.flipX
                            ? 'bg-[#3B82F6] text-white'
                            : 'bg-[#161E2B] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        <FlipHorizontal2 className="w-3.5 h-3.5" />
                        Gorizontal aks
                      </button>
                      <button
                        type="button"
                        onClick={() => updateImageSettings({ flipY: !draft.settings.flipY })}
                        className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                          draft.settings.flipY
                            ? 'bg-[#3B82F6] text-white'
                            : 'bg-[#161E2B] text-[#94A3B8] hover:text-white'
                        }`}
                      >
                        <FlipVertical2 className="w-3.5 h-3.5" />
                        Vertikal aks
                      </button>
                    </div>

                    <div className="pt-3 border-t border-[#1A2230] space-y-2.5">
                      <label className="inline-flex items-center gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.settings.showOsd}
                          onChange={(e) => updateImageSettings({ showOsd: e.target.checked })}
                          className="accent-[#3B82F6]"
                        />
                        Kadr ustida OSD yozuvini ko‘rsatish
                      </label>
                      <input
                        type="text"
                        value={draft.osdText ?? ''}
                        onChange={(e) => updateDraft({ osdText: e.target.value })}
                        placeholder="Masalan: Asosiy kirish eshigi"
                        className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      />
                    </div>
                  </div>
                </div>

                {/* NTP Time Sync */}
                <div className="p-5 rounded-md bg-[#101620] border border-[#1E2837] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#60A5FA]" />
                        Vaqt va NTP sinxronizatsiyasi
                      </h3>
                      <p className="text-[11px] text-[#7D8CA3] mt-0.5">
                        «Vaqtni sinxronlash» tugmasi «Qurilma tarmog‘i» bo‘limidagi vaqtinchalik login/paroldan foydalanadi.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleSyncTime}
                      disabled={syncingTime}
                      className="h-8 px-3.5 rounded-md bg-[#161E2B] hover:bg-[#3B82F6] border border-[#263348] text-xs font-medium text-white inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                    >
                      {syncingTime ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" />
                      )}
                      Vaqtni sinxronlash
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">NTP server manzili</span>
                      <input
                        type="text"
                        value={draft.ntpServer ?? 'pool.ntp.org'}
                        onChange={(e) => updateDraft({ ntpServer: e.target.value })}
                        className="w-full h-9 px-3 text-xs font-mono rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      />
                    </label>
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">Vaqt mintaqasi</span>
                      <select
                        value={draft.timezone ?? 'Asia/Tashkent'}
                        onChange={(e) => updateDraft({ timezone: e.target.value })}
                        className="w-full h-9 px-3 text-xs font-mono rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      >
                        {TIMEZONE_OPTIONS.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== SECTION 4: MOTION ZONES & PTZ ==================== */}
            {section === 'zones' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-sm font-semibold text-white">Interaktiv harakat zonalari va PTZ</h2>
                  <p className="text-xs text-[#7D8CA3] mt-0.5">
                    Tasvir ustida sichqoncha bilan to‘rtburchak chizib harakat zonasini belgilang va PTZ nuqtalarini boshqaring
                  </p>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
                  {/* Interactive Canvas */}
                  <div className="xl:col-span-7 p-4 rounded-md bg-[#101620] border border-[#1E2837] space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={newZoneLabel}
                        onChange={(e) => setNewZoneLabel(e.target.value)}
                        placeholder="Yangi zona nomi (ixtiyoriy)..."
                        className="flex-1 min-w-[180px] h-8 px-2.5 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
                      />
                      <label className="inline-flex items-center gap-1.5 text-xs text-[#94A3B8] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.settings.showMotionZones}
                          onChange={(e) =>
                            updateImageSettings({ showMotionZones: e.target.checked })
                          }
                          className="accent-[#3B82F6]"
                        />
                        Kadrda ko‘rsatish
                      </label>
                    </div>

                    <div
                      ref={previewBoxRef}
                      onPointerDown={handleZonePointerDown}
                      onPointerMove={handleZonePointerMove}
                      onPointerUp={handleZonePointerUp}
                      className="relative aspect-video w-full rounded overflow-hidden bg-[#070A0F] border border-[#243044] cursor-crosshair select-none touch-none"
                    >
                      {previewUrl && !previewFailed ? (
                        <img
                          src={previewUrl}
                          alt={draft.name}
                          onError={() => setPreviewFailed(true)}
                          draggable={false}
                          className="w-full h-full object-cover pointer-events-none"
                        />
                      ) : (
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-xs text-[#64748B] pointer-events-none">
                          <Crosshair className="w-6 h-6 mb-1.5 opacity-50" />
                          <span>Zona chizish uchun bosing va torting</span>
                        </div>
                      )}

                      {/* Existing zones */}
                      {draft.motionZones.map((z) => (
                        <div
                          key={z.id}
                          style={{
                            left: `${z.x * 100}%`,
                            top: `${z.y * 100}%`,
                            width: `${z.w * 100}%`,
                            height: `${z.h * 100}%`,
                          }}
                          className="absolute border-2 border-[#3B82F6] bg-[#3B82F6]/20 pointer-events-none"
                        >
                          <span className="inline-block bg-[#2563EB] text-white text-[10px] font-medium px-1.5 py-0.5 truncate max-w-full">
                            {z.label}
                          </span>
                        </div>
                      ))}

                      {/* Currently drawing rect */}
                      {pendingRect && (
                        <div
                          style={pendingRect}
                          className="absolute border-2 border-dashed border-[#4ADE80] bg-[#4ADE80]/15 pointer-events-none"
                        />
                      )}
                    </div>
                  </div>

                  {/* Zones List + PTZ Presets */}
                  <div className="xl:col-span-5 space-y-5">
                    <div className="p-4 rounded-md bg-[#101620] border border-[#1E2837] space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-white">
                          Harakat zonalari ({draft.motionZones.length})
                        </h3>
                        {draft.motionZones.length > 0 && (
                          <button
                            type="button"
                            onClick={() => updateDraft({ motionZones: [] })}
                            className="text-[11px] text-[#F87171] hover:text-[#FCA5A5] cursor-pointer"
                          >
                            Hammasini tozalash
                          </button>
                        )}
                      </div>
                      {draft.motionZones.length === 0 ? (
                        <p className="text-xs text-[#64748B]">
                          Hozircha zonalar chizilmagan. Chapdagi kadr ustida to‘rtburchak chizing.
                        </p>
                      ) : (
                        <div className="space-y-1.5 max-h-48 overflow-y-auto">
                          {draft.motionZones.map((z) => (
                            <div
                              key={z.id}
                              className="flex items-center gap-2 p-2 rounded bg-[#141B26] border border-[#1E2837]"
                            >
                              <input
                                type="text"
                                value={z.label}
                                onChange={(e) =>
                                  updateDraft({
                                    motionZones: draft.motionZones.map((item) =>
                                      item.id === z.id ? { ...item, label: e.target.value } : item
                                    ),
                                  })
                                }
                                className="flex-1 min-w-0 bg-transparent text-xs text-white focus:outline-none"
                              />
                              <span className="text-[10px] font-mono tabular-nums text-[#64748B] shrink-0">
                                {Math.round(z.w * 100)}×{Math.round(z.h * 100)}%
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraft({
                                    motionZones: draft.motionZones.filter((item) => item.id !== z.id),
                                  })
                                }
                                className="p-1 text-[#64748B] hover:text-[#FCA5A5] cursor-pointer"
                                aria-label="Zonani o‘chirish"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* PTZ Pad & Presets */}
                    <div className="p-4 rounded-md bg-[#101620] border border-[#1E2837] space-y-3">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-white">PTZ va tezkor nuqtalar</h3>
                        <span className="text-[11px] font-mono tabular-nums text-[#60A5FA]">
                          {draft.ptzState.zoom.toFixed(2)}× · X:{draft.ptzState.pan.toFixed(2)} · Y:{draft.ptzState.tilt.toFixed(2)}
                        </span>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="grid grid-cols-3 gap-1 w-[108px] shrink-0">
                          <div />
                          <button
                            type="button"
                            onClick={() => nudgePtz(0, -0.2)}
                            className="h-8 rounded bg-[#161E2B] hover:bg-[#233044] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
                            aria-label="Yuqoriga"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <div />
                          <button
                            type="button"
                            onClick={() => nudgePtz(-0.2, 0)}
                            className="h-8 rounded bg-[#161E2B] hover:bg-[#233044] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
                            aria-label="Chapga"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => updateDraft({ ptzState: { pan: 0, tilt: 0, zoom: 1 } })}
                            className="h-8 rounded bg-[#1C2738] hover:bg-[#3B82F6] text-white flex items-center justify-center cursor-pointer"
                            aria-label="Markazga"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => nudgePtz(0.2, 0)}
                            className="h-8 rounded bg-[#161E2B] hover:bg-[#233044] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
                            aria-label="O‘ngga"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                          <div />
                          <button
                            type="button"
                            onClick={() => nudgePtz(0, 0.2)}
                            className="h-8 rounded bg-[#161E2B] hover:bg-[#233044] text-[#CBD5E1] flex items-center justify-center cursor-pointer"
                            aria-label="Pastga"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <div />
                        </div>

                        <div className="flex-1 space-y-2">
                          <span className="text-[11px] text-[#94A3B8]">Yaqinlashtirish</span>
                          <input
                            type="range"
                            min={1}
                            max={4}
                            step={0.1}
                            value={draft.ptzState.zoom}
                            onChange={(e) =>
                              updateDraft({
                                ptzState: { ...draft.ptzState, zoom: parseFloat(e.target.value) },
                              })
                            }
                            className="w-full vms-slider"
                          />
                        </div>
                      </div>

                      <form onSubmit={handleAddPreset} className="flex gap-1.5 pt-1">
                        <input
                          type="text"
                          value={presetLabel}
                          onChange={(e) => setPresetLabel(e.target.value)}
                          placeholder="Nuqta nomi (masalan: Darvoza)..."
                          className="flex-1 min-w-0 h-8 px-2.5 text-xs rounded bg-[#141B26] border border-[#243044] text-white placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
                        />
                        <button
                          type="submit"
                          className="h-8 px-3 rounded bg-[#1E293B] hover:bg-[#3B82F6] text-xs font-medium text-white inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Qo‘shish
                        </button>
                      </form>

                      {draft.presets.length > 0 && (
                        <div className="space-y-1 max-h-36 overflow-y-auto">
                          {draft.presets.map((p) => (
                            <div
                              key={p.id}
                              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#141B26] text-xs"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraft({
                                    ptzState: { pan: p.pan, tilt: p.tilt, zoom: p.zoom },
                                  })
                                }
                                className="text-[#CBD5E1] hover:text-white truncate text-left flex-1 cursor-pointer"
                              >
                                {p.label}
                              </button>
                              <span className="font-mono text-[10px] text-[#64748B]">
                                {p.zoom.toFixed(1)}×
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateDraft({
                                    presets: draft.presets.filter((item) => item.id !== p.id),
                                  })
                                }
                                className="text-[#64748B] hover:text-[#FCA5A5] cursor-pointer"
                                aria-label="Nuqtani o‘chirish"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ==================== SECTION 5: DIAGNOSTICS & MAINTENANCE ==================== */}
            {section === 'diagnostics' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-sm font-semibold text-white">Diagnostika, qurilma info va qayta yuklash</h2>
                  <p className="text-xs text-[#7D8CA3] mt-0.5">
                    Portlar ochiqligini, RTSP oqim sinovini va real qurilma ma’lumotlarini tekshiring
                  </p>
                </div>

                {/* TCP Ports Check */}
                <div className="p-5 rounded-md bg-[#101620] border border-[#1E2837] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-semibold text-white">
                        TCP portlarni tekshirish ({draft.ipAddress})
                      </h3>
                      <p className="text-[11px] text-[#7D8CA3] mt-0.5">
                        554 (RTSP), 80 (HTTP), 443 (HTTPS), 8000 (Hikvision), 37777 (Dahua), 8899 (ONVIF)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleProbePorts}
                      disabled={probingPorts}
                      className="h-8 px-3.5 rounded-md bg-[#161E2B] hover:bg-[#3B82F6] border border-[#263348] text-xs font-medium text-white inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                    >
                      {probingPorts ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Activity className="w-3.5 h-3.5" />
                      )}
                      Portlarni tekshirish
                    </button>
                  </div>

                  {portResults.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                      {portResults.map((pr) => (
                        <div
                          key={pr.port}
                          className={`p-3 rounded-md border text-xs ${
                            pr.reachable
                              ? 'bg-emerald-500/10 border-emerald-500/35'
                              : 'bg-[#141B26] border-[#1E2837]'
                          }`}
                        >
                          <div className="font-mono tabular-nums font-semibold text-white">
                            :{pr.port}
                          </div>
                          <div
                            className={`text-[11px] mt-0.5 ${
                              pr.reachable ? 'text-emerald-300' : 'text-[#64748B]'
                            }`}
                          >
                            {pr.reachable ? `Ochiq · ${pr.latencyMs} ms` : 'Yopiq / javob yo‘q'}
                          </div>
                          {pr.hint && (
                            <div className="text-[10px] text-[#7D8CA3] mt-0.5 truncate">
                              {pr.hint}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* RTSP & go2rtc Test */}
                <div className="p-5 rounded-md bg-[#101620] border border-[#1E2837] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-xs font-semibold text-white">
                        RTSP / go2rtc shlyuz sinovi
                      </h3>
                      <p className="text-[11px] text-[#7D8CA3] mt-0.5">
                        Oqim kaliti: <span className="font-mono text-[#CBD5E1]">{streamKey}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleTestRtspSnapshot}
                      disabled={testingRtsp}
                      className="h-8 px-3.5 rounded-md bg-[#161E2B] hover:bg-[#3B82F6] border border-[#263348] text-xs font-medium text-white inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                    >
                      {testingRtsp ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Video className="w-3.5 h-3.5" />
                      )}
                      Oqimni sinash
                    </button>
                  </div>
                  {rtspTestResult && (
                    <div
                      className={`text-xs p-3 rounded border ${
                        rtspTestResult.ok
                          ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
                          : 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                      }`}
                    >
                      <p>{rtspTestResult.message}</p>
                      {rtspTestResult.snapshotUrl && (
                        <img
                          src={rtspTestResult.snapshotUrl}
                          alt="RTSP test kadr"
                          className="mt-2.5 max-h-48 rounded border border-[#1E2837]"
                        />
                      )}
                    </div>
                  )}
                </div>

                {/* Device Info & Reboot */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  <div className="p-5 rounded-md bg-[#101620] border border-[#1E2837] space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-white">Qurilma ma’lumotlari</h3>
                      <button
                        type="button"
                        onClick={handleReadDeviceInfo}
                        disabled={readingInfo}
                        className="h-8 px-3 rounded-md bg-[#161E2B] hover:bg-[#1F2B3E] border border-[#263348] text-xs text-white inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                      >
                        {readingInfo ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        O‘qish
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-y-2 gap-x-3 text-xs">
                      <span className="text-[#7D8CA3]">Ishlab chiqaruvchi</span>
                      <span className="text-right text-white font-mono">
                        {draft.deviceInfo?.manufacturer || '—'}
                      </span>
                      <span className="text-[#7D8CA3]">Model</span>
                      <span className="text-right text-white font-mono">
                        {draft.deviceInfo?.model || '—'}
                      </span>
                      <span className="text-[#7D8CA3]">Seriya raqami</span>
                      <span className="text-right text-white font-mono truncate">
                        {draft.deviceInfo?.serial || '—'}
                      </span>
                      <span className="text-[#7D8CA3]">Firmware</span>
                      <span className="text-right text-white font-mono truncate">
                        {draft.deviceInfo?.firmware || '—'}
                      </span>
                      <span className="text-[#7D8CA3]">MAC manzil</span>
                      <span className="text-right text-white font-mono">
                        {draft.deviceInfo?.mac || '—'}
                      </span>
                      <span className="text-[#7D8CA3]">Oxirgi sinxronlash</span>
                      <span className="text-right text-[#CBD5E1] font-mono tabular-nums">
                        {formatTimeStamp(draft.deviceInfo?.lastSyncedAt)}
                      </span>
                    </div>
                  </div>

                  <div className="p-5 rounded-md bg-[#1A1315] border border-[#422227] space-y-4">
                    <div>
                      <h3 className="text-xs font-semibold text-[#FCA5A5]">
                        Kamerani qayta yuklash (Reboot)
                      </h3>
                      <p className="text-[11px] text-[#C9A3A8] mt-1 leading-relaxed">
                        Buyruq real kameraga HTTP ISAPI / CGI / ONVIF orqali yuboriladi. Video oqim 30–60 soniyaga uzilib qayta tiklanadi.
                      </p>
                    </div>

                    {confirmReboot ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleReboot}
                          disabled={rebooting}
                          className="h-9 px-4 rounded-md bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {rebooting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Power className="w-3.5 h-3.5" />
                          )}
                          Ha, qayta yuklash
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReboot(false)}
                          className="h-9 px-3 rounded-md bg-[#141B26] text-[#CBD5E1] text-xs cursor-pointer"
                        >
                          Bekor qilish
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmReboot(true)}
                        disabled={rebooting}
                        className="h-9 px-4 rounded-md bg-[#2A1B1D] hover:bg-[#3C2225] border border-[#5A2930] text-[#FCA5A5] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Power className="w-3.5 h-3.5" />
                        Qayta yuklash buyrug‘i
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
