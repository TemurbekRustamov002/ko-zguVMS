import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  FastForward,
  History,
  Pause,
  Play,
  Rewind,
  ScanSearch,
  Scissors,
  SkipBack,
  SkipForward,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { generateArchiveSegments } from '../data/initialData';
import {
  AiStatusResponse,
  CameraDevice,
  NetworkGroup,
  PlaybackJumpTarget,
  SecurityEvent,
} from '../types/vms';
import {
  formatDayLabel,
  formatFullDateTime,
  formatSecondOfDay,
  getCurrentSecondOfDay,
} from '../utils/time';
import { CameraFeed } from './CameraFeed';
import { FrameSearchPanel } from './FrameSearchPanel';

interface PlaybackViewProps {
  cameras: CameraDevice[];
  networks: NetworkGroup[];
  events: SecurityEvent[];
  initialJumpTarget: PlaybackJumpTarget | null;
  aiStatus?: AiStatusResponse | null;
  onAiStatusChange?: (status: AiStatusResponse) => void;
  onOpenAiSettings?: () => void;
  onSnapshot: (dataUrl: string, camera: CameraDevice) => void;
  onBookmark: (
    camera: CameraDevice,
    dayOffset: number,
    secondOfDay: number,
    clipEndSecond?: number,
    customTitle?: string,
    customDescription?: string
  ) => void;
  onGoToLive: () => void;
}

const SPEEDS = [-2, -1, 0.5, 1, 2, 4, 8];
const ZOOM_WINDOWS = [
  { label: '24 soat', seconds: 86400 },
  { label: '6 soat', seconds: 21600 },
  { label: '1 soat', seconds: 3600 },
  { label: '15 daq', seconds: 900 },
];

export function PlaybackView({
  cameras,
  networks,
  events,
  initialJumpTarget,
  aiStatus,
  onAiStatusChange,
  onOpenAiSettings,
  onSnapshot,
  onBookmark,
  onGoToLive,
}: PlaybackViewProps) {
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    cameras.slice(0, 4).map((c) => c.id)
  );
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [dayOffset, setDayOffset] = useState(0);
  const [currentSec, setCurrentSec] = useState(() =>
    Math.max(0, getCurrentSecondOfDay() - 1800)
  );
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [zoomIdx, setZoomIdx] = useState(0); // 0 = 24h
  const [clipStart, setClipStart] = useState<number | null>(null);
  const [clipEnd, setClipEnd] = useState<number | null>(null);
  const [archiveMode, setArchiveMode] = useState<'timeline' | 'ai-search'>('timeline');
  const [hoverSec, setHoverSec] = useState<number | null>(null);

  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const networkMap = useMemo(
    () => new Map(networks.map((n) => [n.id, n.name])),
    [networks]
  );

  // Handle jump requests from EventsView, Inspector, or LiveView
  useEffect(() => {
    if (!initialJumpTarget) return;
    setArchiveMode('timeline');
    setDayOffset(initialJumpTarget.dayOffset);
    setCurrentSec(Math.max(0, Math.min(86399, initialJumpTarget.secondOfDay)));
    setSelectedIds((prev) => {
      if (prev.includes(initialJumpTarget.cameraId)) return prev;
      return [initialJumpTarget.cameraId, ...prev.slice(0, 3)];
    });
    setFocusedId(initialJumpTarget.cameraId);
    setPlaying(true);
    setSpeed(1);
  }, [initialJumpTarget]);

  // Keep playback selection valid when cameras are deleted
  useEffect(() => {
    const camIdSet = new Set(cameras.map((c) => c.id));
    setSelectedIds((prev) => {
      const valid = prev.filter((id) => camIdSet.has(id));
      if (valid.length === prev.length && valid.length > 0) return prev;
      return valid.length > 0 ? valid : cameras.slice(0, 4).map((c) => c.id);
    });
    if (focusedId && !camIdSet.has(focusedId)) {
      setFocusedId(null);
    }
  }, [cameras, focusedId]);

  const maxSecForDay = dayOffset === 0 ? getCurrentSecondOfDay() : 86399;

  // Advance playback timer
  useEffect(() => {
    if (!playing) return;
    const t = window.setInterval(() => {
      setCurrentSec((prev) => {
        const next = prev + speed * 0.25;
        if (next <= 0) {
          setPlaying(false);
          return 0;
        }
        if (next >= maxSecForDay) {
          setPlaying(false);
          return maxSecForDay;
        }
        return next;
      });
    }, 250);
    return () => window.clearInterval(t);
  }, [playing, speed, maxSecForDay]);

  const windowSec = ZOOM_WINDOWS[zoomIdx].seconds;
  const viewStart = useMemo(() => {
    if (windowSec >= 86400) return 0;
    const half = windowSec / 2;
    let s = currentSec - half;
    if (s < 0) s = 0;
    if (s + windowSec > 86400) s = 86400 - windowSec;
    return s;
  }, [currentSec, windowSec]);
  const viewEnd = viewStart + windowSec;

  const activeCameras = useMemo(() => {
    if (focusedId) {
      const f = cameras.find((c) => c.id === focusedId);
      return f ? [f] : [];
    }
    return selectedIds
      .map((id) => cameras.find((c) => c.id === id))
      .filter((c): c is CameraDevice => Boolean(c));
  }, [cameras, selectedIds, focusedId]);

  const primaryCamera = activeCameras[0] ?? cameras[0] ?? null;

  const segmentsByCam = useMemo(() => {
    return activeCameras.slice(0, 4).map((cam) => ({
      camera: cam,
      segments: generateArchiveSegments(cam, dayOffset, events),
    }));
  }, [activeCameras, dayOffset, events]);

  const dayEvents = useMemo(
    () =>
      events
        .filter((e) => e.dayOffset === dayOffset)
        .sort((a, b) => a.secondOfDay - b.secondOfDay),
    [events, dayOffset]
  );

  const clientXToSecond = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return currentSec;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Math.min(maxSecForDay, viewStart + ratio * windowSec);
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setCurrentSec(clientXToSecond(e.clientX));
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const sec = clientXToSecond(e.clientX);
    setHoverSec(sec);
    if (draggingRef.current) {
      setCurrentSec(sec);
    }
  };

  const handleTrackPointerUp = () => {
    draggingRef.current = false;
  };

  const jumpToPrevEvent = () => {
    const prev = [...dayEvents]
      .reverse()
      .find((ev) => ev.secondOfDay < currentSec - 2);
    if (prev) setCurrentSec(prev.secondOfDay);
  };

  const jumpToNextEvent = () => {
    const next = dayEvents.find((ev) => ev.secondOfDay > currentSec + 2);
    if (next) setCurrentSec(Math.min(maxSecForDay, next.secondOfDay));
  };

  const handleToggleCamera = (id: string) => {
    setFocusedId(null);
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      return [...prev, id].slice(0, 4);
    });
  };

  const handleExportClip = () => {
    if (!primaryCamera) return;
    const start = clipStart !== null ? Math.min(clipStart, clipEnd ?? currentSec) : Math.max(0, currentSec - 30);
    const end = clipEnd !== null ? Math.max(clipStart ?? start, clipEnd) : Math.min(maxSecForDay, currentSec + 30);
    onBookmark(primaryCamera, dayOffset, start, end);
    setClipStart(null);
    setClipEnd(null);
  };

  // Compute hour ticks inside visible window
  const tickStep = windowSec <= 900 ? 120 : windowSec <= 3600 ? 300 : windowSec <= 21600 ? 1800 : 7200;
  const ticks: number[] = [];
  const firstTick = Math.ceil(viewStart / tickStep) * tickStep;
  for (let t = firstTick; t <= viewEnd; t += tickStep) {
    ticks.push(t);
  }

  const playheadPct = ((currentSec - viewStart) / windowSec) * 100;

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 bg-[#0A0D12] overflow-hidden">
      {/* Compact Archive Mode Switcher Bar */}
      <div className="shrink-0 h-11 px-4 border-b border-[#1A2230] bg-[#0D121A] flex items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#141B26] border border-[#222C3C]">
          <button
            type="button"
            onClick={() => setArchiveMode('timeline')}
            className={`px-3 py-1 text-xs font-medium rounded inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              archiveMode === 'timeline'
                ? 'bg-[#3B82F6] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Vaqt shkalasi
          </button>
          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setArchiveMode('ai-search');
            }}
            className={`px-3 py-1 text-xs font-medium rounded inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              archiveMode === 'ai-search'
                ? 'bg-[#3B82F6] text-white'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <ScanSearch className="w-3.5 h-3.5" />
            AI kadr qidiruvi
          </button>
        </div>

        <button
          type="button"
          onClick={onGoToLive}
          className="h-7 px-2.5 text-[11px] font-medium rounded bg-[#153121] hover:bg-[#1B422C] text-[#86EFAC] border border-[#1E5634] transition-colors whitespace-nowrap"
        >
          Jonliga qaytish
        </button>
      </div>

      {archiveMode === 'ai-search' ? (
        <FrameSearchPanel
          cameras={cameras}
          networks={networks}
          aiStatus={aiStatus}
          onAiStatusChange={onAiStatusChange}
          onOpenAiSettings={onOpenAiSettings}
          onJumpToArchive={(cameraId, jumpDay, jumpSec) => {
            setArchiveMode('timeline');
            setDayOffset(jumpDay);
            setCurrentSec(Math.max(0, Math.min(86399, jumpSec)));
            setSelectedIds((prev) =>
              prev.includes(cameraId) ? prev : [cameraId, ...prev.slice(0, 3)]
            );
            setFocusedId(cameraId);
            setPlaying(true);
            setSpeed(1);
          }}
          onSaveBookmark={(camera, bDay, bSec, title, description) =>
            onBookmark(camera, bDay, bSec, undefined, title, description)
          }
        />
      ) : (
        <>
      {/* Upper Workspace: Camera Picker Strip + Synced Playback Matrix */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Camera Selector for Synced Playback */}
        <aside className="hidden lg:flex w-[240px] shrink-0 bg-[#0E131B] border-r border-[#1F2735] flex-col overflow-hidden">
          <div className="p-3 border-b border-[#1A2230]">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#CBD5E1] mb-2">
              <Calendar className="w-3.5 h-3.5 text-[#60A5FA]" />
              Arxiv sanasi
            </div>
            <select
              value={dayOffset}
              onChange={(e) => {
                const nextDay = Number(e.target.value);
                setDayOffset(nextDay);
                if (nextDay === 0) {
                  setCurrentSec((s) => Math.min(s, getCurrentSecondOfDay()));
                }
              }}
              className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
            >
              {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                <option key={d} value={d}>
                  {formatDayLabel(d)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            <p className="px-2 py-1 text-[11px] font-medium text-[#64748B]">
              Sinxron ijro (4 tagacha)
            </p>
            {cameras.map((cam) => {
              const active = selectedIds.includes(cam.id);
              return (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => handleToggleCamera(cam.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-left text-xs transition-colors ${
                    active
                      ? 'bg-[#1D2B42] text-white'
                      : 'text-[#94A3B8] hover:bg-[#141C27] hover:text-[#E2E8F0]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{cam.name}</div>
                    <div className="text-[10px] font-mono text-[#64748B] truncate">
                      {cam.code} · {networkMap.get(cam.networkId) ?? ''}
                    </div>
                  </div>
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      active ? 'bg-[#3B82F6]' : 'bg-[#283241]'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </aside>

        {/* Playback Video Matrix */}
        <div className="flex-1 p-2 min-w-0 min-h-0">
          {activeCameras.length === 0 ? (
            <div className="w-full h-full flex flex-col items-center justify-center border border-dashed border-[#243044] rounded-md text-center px-6">
              <p className="text-sm font-medium text-[#CBD5E1]">
                Arxiv uchun tanlangan kameralar yo‘q
              </p>
              <p className="text-xs text-[#64748B] mt-1">
                Kameralar bo‘limidan kamida bitta kamera qo‘shing yoki AI qidiruvga video/rasm yuklang.
              </p>
            </div>
          ) : (
          <div
            className={`grid gap-2 w-full h-full ${
              activeCameras.length <= 1
                ? 'grid-cols-1 grid-rows-1'
                : 'grid-cols-1 sm:grid-cols-2 grid-rows-2'
            }`}
          >
            {activeCameras.map((cam) => {
              const motionNow = events.some(
                (ev) =>
                  ev.cameraId === cam.id &&
                  ev.dayOffset === dayOffset &&
                  Math.abs(ev.secondOfDay - currentSec) <= 45
              );
              return (
                <CameraFeed
                  key={cam.id}
                  camera={cam}
                  networkName={networkMap.get(cam.networkId) ?? 'Tarmoq'}
                  isSelected={primaryCamera?.id === cam.id}
                  isFocused={focusedId === cam.id}
                  mode="playback"
                  playbackDayOffset={dayOffset}
                  playbackSecond={currentSec}
                  playbackPlaying={playing}
                  playbackSpeed={speed}
                  hasActiveMotion={motionNow}
                  onSelect={() => setFocusedId((f) => (f === cam.id ? f : null))}
                  onToggleFocus={() =>
                    setFocusedId((prev) => (prev === cam.id ? null : cam.id))
                  }
                  onSnapshot={onSnapshot}
                  onBookmark={(c, d, s) => onBookmark(c, d, s)}
                />
              );
            })}
          </div>
          )}
        </div>
      </div>

      {/* Bottom Interactive 24-Hour DVR Timeline & Transport Controls */}
      <div className="shrink-0 bg-[#0E131B] border-t border-[#1F2735] px-4 py-3 space-y-2.5">
        {/* Transport Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Timestamp Display */}
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-mono tabular-nums text-sm font-semibold text-white whitespace-nowrap">
              {formatFullDateTime(dayOffset, currentSec)}
            </span>
            <span className="hidden sm:inline text-xs text-[#64748B] truncate">
              {formatDayLabel(dayOffset)} · {activeCameras.length} kamera sinxron
            </span>
          </div>

          {/* Center Transport Buttons */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={jumpToPrevEvent}
              className="p-1.5 rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1] transition-colors"
              title="Oldingi hodisa"
              aria-label="Oldingi hodisa"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCurrentSec((s) => Math.max(0, s - 10))}
              className="p-1.5 rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1] transition-colors"
              title="10 soniya ortga"
              aria-label="10 soniya ortga"
            >
              <Rewind className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCurrentSec((s) => Math.max(0, s - 1))}
              className="p-1.5 rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1] transition-colors"
              title="1 soniya ortga"
              aria-label="1 soniya ortga"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="mx-1 h-8 px-3.5 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white font-medium text-xs inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {playing ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  To‘xtatish
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  Ijro
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setCurrentSec((s) => Math.min(maxSecForDay, s + 1))}
              className="p-1.5 rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1] transition-colors"
              title="1 soniya oldinga"
              aria-label="1 soniya oldinga"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setCurrentSec((s) => Math.min(maxSecForDay, s + 10))}
              className="p-1.5 rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1] transition-colors"
              title="10 soniya oldinga"
              aria-label="10 soniya oldinga"
            >
              <FastForward className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={jumpToNextEvent}
              className="p-1.5 rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1] transition-colors"
              title="Keyingi hodisa"
              aria-label="Keyingi hodisa"
            >
              <SkipForward className="w-4 h-4" />
            </button>

            {/* Playback Speed */}
            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              aria-label="Ijro tezligi"
              className="ml-1.5 h-8 px-2 text-xs font-mono rounded bg-[#141B26] border border-[#222C3C] text-[#E6ECF5] focus:outline-none focus:border-[#3B82F6]"
            >
              {SPEEDS.map((sp) => (
                <option key={sp} value={sp}>
                  {sp > 0 ? `${sp}×` : `${sp}× (ortga)`}
                </option>
              ))}
            </select>
          </div>

          {/* Right Tools: Clip Marker, Zoom, Live */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setClipStart(currentSec)}
              className={`h-7 px-2 text-[11px] font-medium rounded inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                clipStart !== null
                  ? 'bg-[#1D3557] text-[#93C5FD]'
                  : 'bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1]'
              }`}
              title="Kesim boshini belgilash (A)"
            >
              <Scissors className="w-3 h-3" />A
              {clipStart !== null && (
                <span className="font-mono">{formatSecondOfDay(clipStart)}</span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setClipEnd(currentSec)}
              className={`h-7 px-2 text-[11px] font-medium rounded inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                clipEnd !== null
                  ? 'bg-[#1D3557] text-[#93C5FD]'
                  : 'bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1]'
              }`}
              title="Kesim oxirini belgilash (B)"
            >
              B
              {clipEnd !== null && (
                <span className="font-mono">{formatSecondOfDay(clipEnd)}</span>
              )}
            </button>
            <button
              type="button"
              onClick={handleExportClip}
              className="h-7 px-2.5 text-[11px] font-medium rounded bg-[#141B26] hover:bg-[#3B82F6] text-[#CBD5E1] hover:text-white inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              title="Tanlangan oraliqni arxiv belgisi sifatida saqlash"
            >
              <Download className="w-3 h-3" />
              Saqlash
            </button>

            <div className="flex items-center gap-0.5 pl-1 border-l border-[#1E2736]">
              <button
                type="button"
                onClick={() => setZoomIdx((z) => Math.max(0, z - 1))}
                disabled={zoomIdx === 0}
                className="p-1.5 rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1] disabled:opacity-40"
                title="Shkalani uzoqlashtirish"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono text-[#94A3B8] px-1 whitespace-nowrap">
                {ZOOM_WINDOWS[zoomIdx].label}
              </span>
              <button
                type="button"
                onClick={() =>
                  setZoomIdx((z) => Math.min(ZOOM_WINDOWS.length - 1, z + 1))
                }
                disabled={zoomIdx === ZOOM_WINDOWS.length - 1}
                className="p-1.5 rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1] disabled:opacity-40"
                title="Shkalani yaqinlashtirish"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Multi-Track Interactive Timeline Scrubber */}
        <div className="select-none">
          <div className="flex items-center gap-2">
            {/* Track Labels */}
            <div className="w-28 shrink-0 hidden sm:flex flex-col gap-1 pt-5">
              {segmentsByCam.map(({ camera }) => (
                <div
                  key={camera.id}
                  className="h-4 text-[10px] font-mono text-[#94A3B8] truncate leading-4"
                >
                  {camera.code}
                </div>
              ))}
            </div>

            {/* Scrub Area */}
            <div
              ref={trackRef}
              onPointerDown={handleTrackPointerDown}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={handleTrackPointerUp}
              onPointerLeave={() => {
                draggingRef.current = false;
                setHoverSec(null);
              }}
              className="relative flex-1 pt-5 pb-1 cursor-ew-resize"
            >
              {/* Tick labels */}
              <div className="absolute top-0 inset-x-0 h-4">
                {ticks.map((t) => {
                  const leftPct = ((t - viewStart) / windowSec) * 100;
                  return (
                    <span
                      key={t}
                      style={{ left: `${leftPct}%` }}
                      className="absolute -translate-x-1/2 text-[10px] font-mono tabular-nums text-[#64748B]"
                    >
                      {formatSecondOfDay(t).slice(0, 5)}
                    </span>
                  );
                })}
              </div>

              {/* Camera Tracks */}
              <div className="space-y-1 relative rounded overflow-hidden bg-[#0A0E14] border border-[#1B2330] p-0.5">
                {segmentsByCam.map(({ camera, segments }) => (
                  <div
                    key={camera.id}
                    className="relative h-4 w-full bg-[#11161F] rounded-[2px] overflow-hidden"
                  >
                    {segments.map((seg, i) => {
                      if (seg.endSec < viewStart || seg.startSec > viewEnd) return null;
                      const clampedStart = Math.max(viewStart, seg.startSec);
                      const clampedEnd = Math.min(viewEnd, seg.endSec);
                      const left = ((clampedStart - viewStart) / windowSec) * 100;
                      const width = Math.max(
                        0.2,
                        ((clampedEnd - clampedStart) / windowSec) * 100
                      );
                      const bg =
                        seg.kind === 'continuous'
                          ? '#2563EB'
                          : seg.kind === 'motion'
                          ? '#D97706'
                          : seg.kind === 'alert'
                          ? '#DC2626'
                          : 'transparent';
                      return (
                        <div
                          key={i}
                          style={{ left: `${left}%`, width: `${width}%`, backgroundColor: bg }}
                          className="absolute inset-y-0 opacity-85"
                        />
                      );
                    })}

                    {/* Bookmark Pins */}
                    {dayEvents
                      .filter(
                        (e) =>
                          e.cameraId === camera.id &&
                          e.isBookmark &&
                          e.secondOfDay >= viewStart &&
                          e.secondOfDay <= viewEnd
                      )
                      .map((b) => {
                        const left = ((b.secondOfDay - viewStart) / windowSec) * 100;
                        return (
                          <div
                            key={b.id}
                            style={{ left: `${left}%` }}
                            className="absolute top-0 bottom-0 w-1 -translate-x-1/2 bg-[#22C55E]"
                            title={b.title}
                          />
                        );
                      })}
                  </div>
                ))}

                {/* A-B Clip Range Highlight */}
                {clipStart !== null && clipEnd !== null && (
                  <div
                    style={{
                      left: `${((Math.min(clipStart, clipEnd) - viewStart) / windowSec) * 100}%`,
                      width: `${(Math.abs(clipEnd - clipStart) / windowSec) * 100}%`,
                    }}
                    className="absolute inset-y-0 bg-[#3B82F6]/20 border-x border-[#60A5FA] pointer-events-none"
                  />
                )}
              </div>

              {/* Hover Time Tooltip */}
              {hoverSec !== null && (
                <div
                  style={{
                    left: `${Math.max(
                      4,
                      Math.min(96, ((hoverSec - viewStart) / windowSec) * 100)
                    )}%`,
                  }}
                  className="pointer-events-none absolute -top-4 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#1E293B] text-[10px] font-mono tabular-nums text-white border border-[#334155]"
                >
                  {formatSecondOfDay(hoverSec)}
                </div>
              )}

              {/* Playhead Needle */}
              {playheadPct >= 0 && playheadPct <= 100 && (
                <div
                  style={{ left: `${playheadPct}%` }}
                  className="pointer-events-none absolute top-4 bottom-0 w-0.5 bg-[#60A5FA] shadow-[0_0_8px_rgba(96,165,250,0.8)]"
                >
                  <div className="w-2.5 h-2.5 -ml-[4px] -mt-1 rotate-45 bg-[#60A5FA]" />
                </div>
              )}
            </div>
          </div>

          {/* Minimal Legend */}
          <div className="flex flex-wrap items-center gap-4 mt-1.5 sm:pl-[120px] text-[11px] text-[#7D8CA3]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2 rounded-[2px] bg-[#2563EB]" />
              Uzluksiz yozuv
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2 rounded-[2px] bg-[#D97706]" />
              Harakat
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2 rounded-[2px] bg-[#DC2626]" />
              Kritik hodisa
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Bookmark className="w-3 h-3 text-[#22C55E]" />
              Belgilangan lahza
            </span>
          </div>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
