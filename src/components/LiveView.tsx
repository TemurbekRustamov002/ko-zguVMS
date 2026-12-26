import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Play,
  Pause,
  RotateCcw,
} from 'lucide-react';
import { CameraDevice, GridLayout, NetworkGroup } from '../types/vms';
import { CameraFeed } from './CameraFeed';

interface LiveViewProps {
  cameras: CameraDevice[];
  networks: NetworkGroup[];
  activeCameraIds: string[];
  selectedCameraId: string | null;
  layout: GridLayout;
  networkFilter: string | 'all';
  showSidebar: boolean;
  showInspector: boolean;
  liveRewindOffset: number;
  onChangeLayout: (layout: GridLayout) => void;
  onChangeNetworkFilter: (netId: string | 'all') => void;
  onToggleSidebar: () => void;
  onToggleInspector: () => void;
  onSetLiveRewindOffset: (offsetSec: number) => void;
  onSelectCamera: (cameraId: string) => void;
  onSnapshot: (dataUrl: string, camera: CameraDevice) => void;
  onBookmark: (camera: CameraDevice, dayOffset: number, secondOfDay: number) => void;
  onJumpToArchive: (camera: CameraDevice) => void;
  onToggleNightMode: (cameraId: string) => void;
  onReconnect: (cameraId: string) => void;
  onRequestNetworkLogin: (network: NetworkGroup, openCamerasAfter?: boolean) => void;
  onOpenExcelReport: () => void;
}

const LAYOUT_CAPACITY: Record<GridLayout, number> = {
  '1x1': 1,
  '2x2': 4,
  '3x3': 9,
  '1+5': 6,
};

export function LiveView({
  cameras,
  networks,
  activeCameraIds,
  selectedCameraId,
  layout,
  networkFilter,
  showSidebar,
  showInspector,
  liveRewindOffset,
  onChangeLayout,
  onChangeNetworkFilter,
  onToggleSidebar,
  onToggleInspector,
  onSetLiveRewindOffset,
  onSelectCamera,
  onSnapshot,
  onBookmark,
  onJumpToArchive,
  onToggleNightMode,
  onReconnect,
  onRequestNetworkLogin,
  onOpenExcelReport,
}: LiveViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [focusedCameraId, setFocusedCameraId] = useState<string | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [tourActive, setTourActive] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const networkMap = useMemo(
    () => new Map(networks.map((n) => [n.id, n.name])),
    [networks]
  );

  // Ordered visible cameras based on activeCameraIds & optional network filter
  const visiblePool = useMemo(() => {
    const ordered = activeCameraIds
      .map((id) => cameras.find((c) => c.id === id))
      .filter((c): c is CameraDevice => Boolean(c));
    if (networkFilter === 'all') return ordered;
    return ordered.filter((c) => c.networkId === networkFilter);
  }, [cameras, activeCameraIds, networkFilter]);

  const capacity = LAYOUT_CAPACITY[layout];
  const totalPages = Math.max(1, Math.ceil(visiblePool.length / capacity));

  useEffect(() => {
    if (pageIndex >= totalPages) setPageIndex(0);
  }, [pageIndex, totalPages]);

  useEffect(() => {
    if (focusedCameraId && !cameras.some((c) => c.id === focusedCameraId)) {
      setFocusedCameraId(null);
    }
  }, [focusedCameraId, cameras]);

  // Auto-tour cycle every 8s
  useEffect(() => {
    if (!tourActive || totalPages <= 1 || focusedCameraId) return;
    const t = window.setInterval(() => {
      setPageIndex((p) => (p + 1) % totalPages);
    }, 8000);
    return () => window.clearInterval(t);
  }, [tourActive, totalPages, focusedCameraId]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = () => {
    if (!containerRef.current) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      containerRef.current.requestFullscreen?.().catch(() => {});
    }
  };

  const displayedCameras = useMemo(() => {
    if (focusedCameraId) {
      const f = cameras.find((c) => c.id === focusedCameraId);
      return f ? [f] : [];
    }
    const start = pageIndex * capacity;
    return visiblePool.slice(start, start + capacity);
  }, [focusedCameraId, cameras, visiblePool, pageIndex, capacity]);

  const effectiveGridClass = useMemo(() => {
    if (focusedCameraId || layout === '1x1') {
      return 'grid-cols-1 grid-rows-1';
    }
    if (layout === '2x2') {
      return 'grid-cols-1 sm:grid-cols-2 grid-rows-2';
    }
    if (layout === '3x3') {
      return 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 grid-rows-3';
    }
    // 1+5 asymmetric layout
    return 'grid-cols-2 lg:grid-cols-3 grid-rows-3';
  }, [focusedCameraId, layout]);

  return (
    <div ref={containerRef} className="flex-1 flex flex-col min-w-0 h-full bg-[#0A0D12]">
      {/* Workspace Toolbar */}
      <div className="shrink-0 h-11 px-3 border-b border-[#1A2230] bg-[#0D121A] flex items-center justify-between gap-3 overflow-x-auto">
        {/* Left: panel toggles & network filter */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleSidebar}
            className={`p-1.5 rounded transition-colors ${
              showSidebar
                ? 'bg-[#1B2535] text-[#E6ECF5]'
                : 'text-[#7D8CA3] hover:bg-[#161E2B] hover:text-white'
            }`}
            title="Chap panelni ko‘rsatish/yashirish"
            aria-label="Chap panel"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <select
            value={networkFilter}
            onChange={(e) => {
              onChangeNetworkFilter(e.target.value);
              setPageIndex(0);
              setFocusedCameraId(null);
            }}
            aria-label="Tarmoq bo‘yicha filtrlash"
            className="h-7 px-2.5 text-xs rounded-md bg-[#141B26] border border-[#222C3C] text-[#E2E8F0] focus:outline-none focus:border-[#3B82F6]"
          >
            <option value="all">Barcha tarmoqlar ({cameras.length})</option>
            {networks.map((net) => {
              const count = cameras.filter((c) => c.networkId === net.id).length;
              return (
                <option key={net.id} value={net.id}>
                  {net.name} ({count})
                </option>
              );
            })}
          </select>

          {/* Instant Rewind Controls */}
          <div className="hidden md:flex items-center gap-1 pl-2 border-l border-[#1E2736]">
            <button
              type="button"
              onClick={() => onSetLiveRewindOffset(Math.min(300, liveRewindOffset + 30))}
              className="h-7 px-2 text-[11px] font-mono rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1] inline-flex items-center gap-1 whitespace-nowrap"
              title="30 soniya ortga"
            >
              <RotateCcw className="w-3 h-3" />
              -30s
            </button>
            <button
              type="button"
              onClick={() => onSetLiveRewindOffset(Math.min(300, liveRewindOffset + 15))}
              className="h-7 px-2 text-[11px] font-mono rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1] whitespace-nowrap"
              title="15 soniya ortga"
            >
              -15s
            </button>
            <button
              type="button"
              onClick={() => onSetLiveRewindOffset(0)}
              className={`h-7 px-2.5 text-[11px] font-medium rounded whitespace-nowrap transition-colors ${
                liveRewindOffset === 0
                  ? 'bg-[#153121] text-[#86EFAC] border border-[#1E5634]'
                  : 'bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1]'
              }`}
            >
              {liveRewindOffset === 0 ? 'Jonli' : `Jonliga qaytish (-${liveRewindOffset}s)`}
            </button>
          </div>
        </div>

        {/* Center/Right: Layout Switcher, Pagination, Tour, Fullscreen, Inspector */}
        <div className="flex items-center gap-2 shrink-0">
          {focusedCameraId && (
            <button
              type="button"
              onClick={() => setFocusedCameraId(null)}
              className="h-7 px-2.5 text-xs font-medium rounded bg-[#1E293B] hover:bg-[#3B82F6] text-white whitespace-nowrap"
            >
              Setkaga qaytish
            </button>
          )}

          <div
            className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#141B26] border border-[#222C3C]"
            role="group"
            aria-label="Ekran setkasi"
          >
            {(['1x1', '2x2', '3x3', '1+5'] as GridLayout[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setFocusedCameraId(null);
                  onChangeLayout(mode);
                  setPageIndex(0);
                }}
                className={`px-2 py-1 text-[11px] font-mono rounded transition-colors whitespace-nowrap ${
                  !focusedCameraId && layout === mode
                    ? 'bg-[#3B82F6] text-white font-medium'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {mode === '1x1'
                  ? '1×1'
                  : mode === '2x2'
                  ? '2×2'
                  : mode === '3x3'
                  ? '3×3'
                  : '1+5'}
              </button>
            ))}
          </div>

          {totalPages > 1 && !focusedCameraId && (
            <div className="flex items-center gap-1 pl-1">
              <button
                type="button"
                onClick={() => setPageIndex((p) => (p - 1 + totalPages) % totalPages)}
                className="p-1 rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1]"
                aria-label="Oldingi sahifa"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono tabular-nums text-[#94A3B8] px-1">
                {pageIndex + 1}/{totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPageIndex((p) => (p + 1) % totalPages)}
                className="p-1 rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1]"
                aria-label="Keyingi sahifa"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setTourActive((t) => !t)}
                className={`h-7 px-2 text-[11px] font-medium rounded inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                  tourActive
                    ? 'bg-[#3B82F6] text-white'
                    : 'bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1]'
                }`}
                title="Kameralarni har 8 soniyada avtomatik aylantirish"
              >
                {tourActive ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                Tur
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenExcelReport}
            className="p-1.5 rounded text-emerald-300/90 hover:bg-emerald-500/15 hover:text-emerald-200 transition-colors shrink-0"
            title="Excel nazorat hisoboti"
            aria-label="Excel nazorat hisoboti"
          >
            <FileSpreadsheet className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="p-1.5 rounded text-[#94A3B8] hover:bg-[#161E2B] hover:text-white transition-colors"
            title={isFullscreen ? 'To‘liq ekrandan chiqish' : 'To‘liq ekran'}
            aria-label="To‘liq ekran"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleInspector}
            className={`p-1.5 rounded transition-colors ${
              showInspector
                ? 'bg-[#1B2535] text-[#E6ECF5]'
                : 'text-[#7D8CA3] hover:bg-[#161E2B] hover:text-white'
            }`}
            title="Boshqaruv panelini ko‘rsatish/yashirish"
            aria-label="Boshqaruv paneli"
          >
            <PanelRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Video Matrix */}
      <div className="flex-1 p-2 overflow-hidden min-h-0">
        {displayedCameras.length === 0 ? (
          <div className="w-full h-full flex flex-col items-center justify-center border border-dashed border-[#243044] rounded-md text-center px-6">
            <p className="text-sm font-medium text-[#CBD5E1]">
              Tanlangan tarmoqda ochiq kameralar yo‘q
            </p>
            <p className="text-xs text-[#64748B] mt-1">
              Chap paneldan kameralarni yoqing yoki boshqa tarmoqni tanlang.
            </p>
          </div>
        ) : (
          <div className={`grid gap-2 w-full h-full ${effectiveGridClass}`}>
            {displayedCameras.map((cam, idx) => {
              const isPrimarySpan =
                !focusedCameraId && layout === '1+5' && idx === 0;
              const camNet = networks.find((n) => n.id === cam.networkId);
              const isLocked = Boolean(camNet?.isProtected && !camNet?.isUnlocked);
              return (
                <div
                  key={cam.id}
                  className={`min-w-0 min-h-0 ${
                    isPrimarySpan ? 'col-span-2 row-span-2' : ''
                  }`}
                >
                  <CameraFeed
                    camera={cam}
                    networkName={networkMap.get(cam.networkId) ?? 'Tarmoq'}
                    isSelected={selectedCameraId === cam.id}
                    isFocused={focusedCameraId === cam.id}
                    mode="live"
                    liveRewindOffset={liveRewindOffset}
                    compact={!focusedCameraId && layout === '3x3'}
                    isNetworkLocked={isLocked}
                    onUnlockNetwork={
                      camNet ? () => onRequestNetworkLogin(camNet, false) : undefined
                    }
                    onSelect={() => onSelectCamera(cam.id)}
                    onToggleFocus={() =>
                      setFocusedCameraId((prev) => (prev === cam.id ? null : cam.id))
                    }
                    onSnapshot={onSnapshot}
                    onBookmark={onBookmark}
                    onJumpToArchive={onJumpToArchive}
                    onToggleNightMode={onToggleNightMode}
                    onReconnect={onReconnect}
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
