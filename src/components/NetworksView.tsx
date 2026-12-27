import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Info,
  Loader2,
  Lock,
  LockOpen,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Settings,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { CameraDevice, DiscoveredLanHost, NetworkGroup } from '../types/vms';
import { RealLanPanel } from './RealLanPanel';

interface BrowserNetworkInfo {
  type?: string;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
  addEventListener?: (event: string, listener: () => void) => void;
  removeEventListener?: (event: string, listener: () => void) => void;
}

function formatConnectionType(raw?: string): string {
  if (!raw) return 'Brauzer orqali ulanish';
  const map: Record<string, string> = {
    wifi: 'Wi-Fi',
    ethernet: 'Ethernet (kabel)',
    cellular: 'Mobil tarmoq',
    bluetooth: 'Bluetooth',
    wimax: 'WiMAX',
    none: 'Ulanish yo‘q',
    other: 'Boshqa tarmoq',
    unknown: 'Aniqlanmadi (brauzer cheklovi)',
  };
  return map[raw] ?? raw;
}

interface NetworksViewProps {
  networks: NetworkGroup[];
  cameras: CameraDevice[];
  isScanning: boolean;
  onScanNetworks: () => void;
  onPingAll: () => void;
  onPingNetwork: (networkId: string) => void;
  onAddNetwork: () => void;
  onEditNetwork: (network: NetworkGroup) => void;
  onConfigureNetwork: (network: NetworkGroup) => void;
  onRequestLogin: (network: NetworkGroup, openCamerasAfter?: boolean) => void;
  onLockNetwork: (networkId: string) => void;
  onOpenNetworkCameras: (networkId: string) => void;
  onAddDiscoveredCamera: (host: DiscoveredLanHost) => void;
  onNotify: (text: string, kind?: 'info' | 'success' | 'warning') => void;
}

function LatencySparkline({
  values,
  status,
}: {
  values: number[];
  status: NetworkGroup['connectionStatus'];
}) {
  const safe = values.length > 1 ? values : [0, 0];
  const max = Math.max(40, ...safe);
  const w = 96;
  const h = 24;
  const pts = safe
    .map((v, i) => {
      const x = (i / (safe.length - 1)) * w;
      const y = h - 3 - (Math.max(0, v) / max) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const stroke =
    status === 'disconnected'
      ? '#EF4444'
      : status === 'degraded'
      ? '#F59E0B'
      : status === 'locked'
      ? '#60A5FA'
      : '#22C55E';

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="shrink-0 overflow-visible"
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
        opacity={status === 'disconnected' ? 0.5 : 0.9}
      />
    </svg>
  );
}

export function NetworksView({
  networks,
  cameras,
  isScanning,
  onScanNetworks,
  onPingAll,
  onPingNetwork,
  onAddNetwork,
  onEditNetwork,
  onConfigureNetwork,
  onRequestLogin,
  onLockNetwork,
  onOpenNetworkCameras,
  onAddDiscoveredCamera,
  onNotify,
}: NetworksViewProps) {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'connected' | 'locked' | 'issues'
  >('all');
  const [showLocalGuide, setShowLocalGuide] = useState(false);

  // Real browser connectivity state (navigator.onLine + Network Information API + live RTT probe)
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [connInfo, setConnInfo] = useState<{
    type?: string;
    effectiveType?: string;
    downlink?: number;
    rtt?: number;
    saveData?: boolean;
    supported: boolean;
  }>({ supported: false });
  const [measuredPingMs, setMeasuredPingMs] = useState<number | null>(null);
  const [probing, setProbing] = useState(false);

  const readConnectionApi = useCallback(() => {
    const nav = navigator as Navigator & {
      connection?: BrowserNetworkInfo;
      mozConnection?: BrowserNetworkInfo;
      webkitConnection?: BrowserNetworkInfo;
    };
    const c = nav.connection ?? nav.mozConnection ?? nav.webkitConnection;
    setIsOnline(navigator.onLine);
    if (c) {
      setConnInfo({
        supported: true,
        type: c.type,
        effectiveType: c.effectiveType,
        downlink: c.downlink,
        rtt: c.rtt,
        saveData: c.saveData,
      });
    } else {
      setConnInfo({ supported: false });
    }
  }, []);

  const runLiveProbe = useCallback(async () => {
    setProbing(true);
    readConnectionApi();
    try {
      const start = performance.now();
      await fetch(`${window.location.origin}/?ping=${Date.now()}`, {
        method: 'HEAD',
        cache: 'no-store',
      });
      setMeasuredPingMs(Math.max(1, Math.round(performance.now() - start)));
    } catch {
      setMeasuredPingMs(null);
    } finally {
      setProbing(false);
    }
  }, [readConnectionApi]);

  useEffect(() => {
    readConnectionApi();
    runLiveProbe();

    const onOnline = () => {
      setIsOnline(true);
      runLiveProbe();
    };
    const onOffline = () => {
      setIsOnline(false);
      setMeasuredPingMs(null);
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const nav = navigator as Navigator & {
      connection?: BrowserNetworkInfo;
      mozConnection?: BrowserNetworkInfo;
      webkitConnection?: BrowserNetworkInfo;
    };
    const c = nav.connection ?? nav.mozConnection ?? nav.webkitConnection;
    c?.addEventListener?.('change', readConnectionApi);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      c?.removeEventListener?.('change', readConnectionApi);
    };
  }, [readConnectionApi, runLiveProbe]);

  const effectiveStatus = (net: NetworkGroup) =>
    net.isProtected && !net.isUnlocked ? 'locked' : net.connectionStatus;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return networks.filter((net) => {
      const st = effectiveStatus(net);
      if (statusFilter === 'connected' && st !== 'connected') return false;
      if (statusFilter === 'locked' && st !== 'locked') return false;
      if (statusFilter === 'issues' && st !== 'degraded' && st !== 'disconnected') {
        return false;
      }
      if (!q) return true;
      return (
        net.name.toLowerCase().includes(q) ||
        net.subnet.toLowerCase().includes(q) ||
        net.gateway.toLowerCase().includes(q) ||
        net.location.toLowerCase().includes(q) ||
        net.protocol.toLowerCase().includes(q)
      );
    });
  }, [networks, query, statusFilter]);

  const connectedCount = networks.filter((n) => effectiveStatus(n) === 'connected').length;
  const lockedCount = networks.filter((n) => effectiveStatus(n) === 'locked').length;
  const issueCount = networks.filter((n) => {
    const st = effectiveStatus(n);
    return st === 'degraded' || st === 'disconnected';
  }).length;
  const activeLatencies = networks
    .filter((n) => effectiveStatus(n) !== 'disconnected' && n.latencyMs > 0)
    .map((n) => n.latencyMs);
  const avgLatency =
    activeLatencies.length > 0
      ? Math.round(activeLatencies.reduce((a, b) => a + b, 0) / activeLatencies.length)
      : 0;
  const totalBandwidth = networks.reduce((sum, n) => sum + n.bandwidthMbps, 0);

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#0A0D12] overflow-y-auto">
      {/* Header & Summary Strip */}
      <div className="shrink-0 px-6 py-4 border-b border-[#1A2230] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-white">
              Tarmoqlar kuzatuvi va sozlamalari
            </h1>
            <p className="text-xs text-[#7D8CA3] mt-0.5">
              Tizim ko‘rib turgan barcha tarmoqlarning ulanish holati, tezligi va parolli kirish nazorati
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onScanNetworks}
              disabled={isScanning}
              className="h-9 px-3.5 text-xs font-medium rounded-md bg-[#161E2B] hover:bg-[#1F2B3E] text-[#E6ECF5] border border-[#263348] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-70"
            >
              {isScanning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#60A5FA]" />
              ) : (
                <Radar className="w-3.5 h-3.5 text-[#60A5FA]" />
              )}
              {isScanning ? 'Skanerlanmoqda...' : 'Tarmoqlarni skanerlash'}
            </button>

            <button
              type="button"
              onClick={onPingAll}
              className="h-9 px-3.5 text-xs font-medium rounded-md bg-[#161E2B] hover:bg-[#1F2B3E] text-[#CBD5E1] border border-[#263348] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Barchasini tekshirish
            </button>

            <button
              type="button"
              onClick={onAddNetwork}
              className="h-9 px-4 text-xs font-medium rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Tarmoq qo‘shish
            </button>
          </div>
        </div>

        {/* Clean Unboxed KPI Metrics Strip */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-6 pt-2 border-t border-[#161E2B]">
          <div>
            <div className="text-xs text-[#7D8CA3]">Ko‘rinayotgan tarmoqlar</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-white mt-0.5">
              {networks.length}{' '}
              <span className="text-xs font-sans font-normal text-[#4ADE80]">
                ({connectedCount} ulangan)
              </span>
            </div>
          </div>
          <div>
            <div className="text-xs text-[#7D8CA3]">Parol bilan qulflangan</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-[#60A5FA] mt-0.5">
              {lockedCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#7D8CA3]">Sekin / Uzilgan</div>
            <div
              className={`text-xl font-semibold font-mono tabular-nums mt-0.5 ${
                issueCount > 0 ? 'text-[#FBBF24]' : 'text-[#94A3B8]'
              }`}
            >
              {issueCount}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#7D8CA3]">O‘rtacha kechikish / Trafik</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-white mt-0.5">
              {avgLatency} ms{' '}
              <span className="text-xs font-sans font-normal text-[#7D8CA3]">
                · {totalBandwidth.toFixed(1)} Mbit/s
              </span>
            </div>
          </div>
        </div>

        {/* Real Browser Connection Strip */}
        <div className="mt-3 p-3.5 rounded-md bg-[#0E1520] border border-[#223047] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                {isOnline ? (
                  <Wifi className="w-4 h-4 text-[#4ADE80]" />
                ) : (
                  <WifiOff className="w-4 h-4 text-[#F87171]" />
                )}
                Qurilmangizning joriy ulanishi (real)
              </span>

              <span className={isOnline ? 'text-[#4ADE80] font-medium' : 'text-[#F87171] font-medium'}>
                {isOnline ? 'Internetga ulangan' : 'Oflayn'}
              </span>

              <span className="text-[#94A3B8]">
                Tur:{' '}
                <span className="text-[#E2E8F0]">
                  {formatConnectionType(connInfo.type)}
                </span>
              </span>

              {connInfo.effectiveType && (
                <span className="text-[#94A3B8] font-mono tabular-nums">
                  Sifat: <span className="text-[#E2E8F0]">{connInfo.effectiveType.toUpperCase()}</span>
                </span>
              )}

              {connInfo.downlink !== undefined && (
                <span className="text-[#94A3B8] font-mono tabular-nums">
                  Tezlik: <span className="text-[#E2E8F0]">~{connInfo.downlink} Mbit/s</span>
                </span>
              )}

              <span className="text-[#94A3B8] font-mono tabular-nums">
                Ping:{' '}
                <span className="text-[#E2E8F0]">
                  {measuredPingMs !== null
                    ? `${measuredPingMs} ms`
                    : connInfo.rtt !== undefined
                    ? `${connInfo.rtt} ms`
                    : '—'}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={runLiveProbe}
                disabled={probing}
                className="h-7 px-2.5 text-[11px] font-medium rounded bg-[#162030] hover:bg-[#213047] text-[#E2E8F0] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <RefreshCw className={`w-3 h-3 ${probing ? 'animate-spin' : ''}`} />
                Qayta o‘lchash
              </button>
              <button
                type="button"
                onClick={() => setShowLocalGuide((v) => !v)}
                className="h-7 px-2.5 text-[11px] font-medium rounded text-[#93C5FD] hover:bg-[#162030] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <Info className="w-3.5 h-3.5" />
                Nega Wi-Fi ro‘yxati ko‘rinmaydi?
                {showLocalGuide ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          </div>

          <p className="text-[11px] text-[#8FA1BA] leading-relaxed">
            Brauzer xavfsizlik cheklovi sababli veb-sayt kompyuteringizdagi alohida Wi-Fi nomlari (SSID),
            Ethernet adapterlari yoki mahalliy <span className="font-mono text-[#CBD5E1]">192.168.x.x</span>{' '}
            tarmoqlarni avtomatik o‘qiy olmaydi. O‘zingizning tarmoqlaringizni «Tarmoq qo‘shish» yoki
            pastdagi real LAN skaner paneli orqali ulang.
          </p>

          {showLocalGuide && (
            <div className="pt-2 border-t border-[#1C283B] text-[11px] text-[#9FB0C7] space-y-1.5 leading-relaxed">
              <p className="font-medium text-[#E2E8F0]">
                Haqiqiy lokal Wi-Fi, Ethernet va RTSP/ONVIF kameralarni avtomatik ko‘rish uchun:
              </p>
              <p>
                1. Veb-ilova bulut serverida ishlayotgani uchun u sizning uy/ofis routeringiz ichidagi
                qurilmalarni bevosita ko‘ra olmaydi.
              </p>
              <p>
                2. Real LAN/Wi-Fi tarmoqlarni o‘qish uchun shu loyihani o‘z kompyuteringizda mahalliy
                server (Node.js / Express + <span className="font-mono text-[#CBD5E1]">os.networkInterfaces()</span> /{' '}
                <span className="font-mono text-[#CBD5E1]">nmcli</span> / <span className="font-mono text-[#CBD5E1]">netsh</span>)
                yoki Electron / Tauri desktop ilovasi ko‘rinishida ishga tushirish kerak.
              </p>
              <p>
                3. Hozirgi brauzer oynasida esa tashqi HTTPS/MP4/MJPEG kamera manzillari va qurilma
                veb-kamerasi bevosita ishlaydi.
              </p>
            </div>
          )}
        </div>
      </div>

      <RealLanPanel
        onAddDiscoveredCamera={onAddDiscoveredCamera}
        onNotify={onNotify}
      />

      {/* Filter Toolbar */}
      <div className="shrink-0 px-6 py-3 border-b border-[#161E2B] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-0.5 rounded-md bg-[#111722] border border-[#1E2736]">
          {(
            [
              ['all', `Barchasi (${networks.length})`],
              ['connected', `Ulangan (${connectedCount})`],
              ['locked', `Qulflangan (${lockedCount})`],
              ['issues', `Muammoli (${issueCount})`],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`px-3 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
                statusFilter === val
                  ? 'bg-[#3B82F6] text-white font-medium'
                  : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tarmoq, subnet yoki protokol..."
            className="h-8 pl-8 pr-3 text-xs rounded-md bg-[#141B26] border border-[#222C3C] text-white placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6] w-60"
          />
        </div>
      </div>

      {/* Networks List / Table */}
      <div className="px-6 py-4 min-w-0">
        <p className="text-[11px] font-medium text-[#7D8CA3] mb-2">
          Tarmoqlar ro‘yxati
        </p>
        {filtered.length === 0 ? (
          <div className="h-56 flex flex-col items-center justify-center border border-dashed border-[#243044] rounded-md text-center px-6 space-y-2">
            <p className="text-sm font-medium text-[#CBD5E1]">
              {networks.length === 0 ? 'Hozircha tarmoqlar qo‘shilmagan' : 'Tarmoqlar topilmadi'}
            </p>
            <p className="text-xs text-[#64748B] max-w-md">
              {networks.length === 0
                ? '«Tarmoq qo‘shish» tugmasi orqali o‘z LAN/NVR tarmog‘ingizni kiriting yoki yuqoridagi skaner bilan qurilmalarni toping.'
                : 'Qidiruv filtrini o‘zgartiring yoki yangi tarmoq qo‘shing.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E2633] text-[11px] font-medium text-[#7D8CA3]">
                  <th className="py-2.5 pr-4">Tarmoq va manzil</th>
                  <th className="py-2.5 px-3">Protokol / VLAN</th>
                  <th className="py-2.5 px-3">Ulanish holati</th>
                  <th className="py-2.5 px-3">Kechikish (Ping)</th>
                  <th className="py-2.5 px-3">Kanal yuki</th>
                  <th className="py-2.5 px-3 text-center">Kameralar</th>
                  <th className="py-2.5 pl-3 text-right">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171F2C] text-xs">
                {filtered.map((net) => {
                  const st = effectiveStatus(net);
                  const netCams = cameras.filter((c) => c.networkId === net.id);
                  const onlineCams = netCams.filter((c) => c.status === 'online').length;
                  const utilPct = Math.min(
                    100,
                    Math.round((net.bandwidthMbps / Math.max(1, net.maxBandwidthMbps)) * 100)
                  );
                  const checkedTime = new Date(net.lastChecked).toLocaleTimeString('uz-UZ', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });

                  return (
                    <tr
                      key={net.id}
                      className="hover:bg-[#111722] transition-colors"
                    >
                      {/* Name, location, subnet */}
                      <td className="py-3.5 pr-4 min-w-[240px]">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white">{net.name}</span>
                          {net.discovered && (
                            <span className="text-[11px] text-[#7D8CA3]">· Aniqlangan</span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#7D8CA3] mt-0.5">
                          {net.location}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#94A3B8] mt-1">
                          {net.subnet} · Shlyuz: {net.gateway}
                        </div>
                      </td>

                      {/* Protocol & encryption */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="font-mono text-[#E2E8F0]">
                          {net.protocol} :{net.port}
                        </div>
                        <div className="text-[11px] text-[#7D8CA3] mt-0.5">
                          {net.vlanId} · {net.encryption}
                        </div>
                      </td>

                      {/* Explicit Connection Status */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {st === 'connected' && (
                          <span className="inline-flex items-center gap-1.5 text-[#4ADE80] font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Ulangan
                          </span>
                        )}
                        {st === 'degraded' && (
                          <span className="inline-flex items-center gap-1.5 text-[#FBBF24] font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Sekin / Yo‘qotish
                          </span>
                        )}
                        {st === 'disconnected' && (
                          <span className="inline-flex items-center gap-1.5 text-[#F87171] font-medium">
                            <WifiOff className="w-3.5 h-3.5" />
                            Uzilgan
                          </span>
                        )}
                        {st === 'locked' && (
                          <span className="inline-flex items-center gap-1.5 text-[#60A5FA] font-medium">
                            <Lock className="w-3.5 h-3.5" />
                            Qulflangan (parol)
                          </span>
                        )}
                        <div className="text-[11px] font-mono tabular-nums text-[#64748B] mt-0.5">
                          Tekshirildi: {checkedTime}
                        </div>
                      </td>

                      {/* Latency sparkline + loss */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <LatencySparkline values={net.latencyHistory} status={st} />
                          <div>
                            <div className="font-mono tabular-nums text-[#E2E8F0]">
                              {st === 'disconnected' ? '—' : `${net.latencyMs} ms`}
                            </div>
                            <div className="text-[11px] font-mono tabular-nums text-[#64748B]">
                              Yo‘qotish: {net.packetLossPct.toFixed(1)}%
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Bandwidth utilization */}
                      <td className="py-3.5 px-3 min-w-[140px]">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#CBD5E1]">
                          <span>{net.bandwidthMbps.toFixed(1)} Mbit/s</span>
                          <span className="text-[#64748B]">/ {net.maxBandwidthMbps}</span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#1B2330] overflow-hidden">
                          <div
                            style={{ width: `${utilPct}%` }}
                            className={`h-full rounded-full transition-all duration-300 ${
                              utilPct > 80
                                ? 'bg-[#EF4444]'
                                : st === 'degraded'
                                ? 'bg-[#F59E0B]'
                                : 'bg-[#3B82F6]'
                            }`}
                          />
                        </div>
                      </td>

                      {/* Cameras count */}
                      <td className="py-3.5 px-3 text-center font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                        {netCams.length > 0 ? `${onlineCams} / ${netCams.length}` : '0'}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {st === 'locked' ? (
                            <button
                              type="button"
                              onClick={() => onRequestLogin(net, false)}
                              className="px-3 py-1.5 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white text-[11px] font-medium inline-flex items-center gap-1.5 transition-colors"
                            >
                              <LockOpen className="w-3.5 h-3.5" />
                              Kirish (Login)
                            </button>
                          ) : (
                            <>
                              {netCams.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => onOpenNetworkCameras(net.id)}
                                  className="px-2.5 py-1.5 rounded-md bg-[#182231] hover:bg-[#3B82F6] text-white text-[11px] font-medium inline-flex items-center gap-1 transition-colors"
                                  title="Kameralarni jonli oynada ochish"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                  Ochish
                                </button>
                              )}
                              {net.isProtected && net.isUnlocked && (
                                <button
                                  type="button"
                                  onClick={() => onLockNetwork(net.id)}
                                  className="p-1.5 rounded-md bg-[#141B26] hover:bg-[#2A2315] text-[#60A5FA] hover:text-[#FCD34D] transition-colors"
                                  title="Sessiyani qulflash"
                                  aria-label="Tarmoqni qulflash"
                                >
                                  <Lock className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => onPingNetwork(net.id)}
                            className="p-1.5 rounded-md bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1] transition-colors"
                            title="Ulanishni tekshirish (Ping)"
                            aria-label="Ping tekshirish"
                          >
                            <Activity className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onConfigureNetwork(net)}
                            className="h-7 px-2 rounded-md bg-[#162235] hover:bg-[#3B82F6] text-[#93C5FD] hover:text-white text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                            title="Tarmoq sozlamalari va ommaviy IP tekshiruv"
                            aria-label="Sozlamalar"
                          >
                            <Settings className="w-3.5 h-3.5" />
                            Sozlash
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
