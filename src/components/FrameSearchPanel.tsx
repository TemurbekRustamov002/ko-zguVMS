import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Bookmark,
  ChevronDown,
  ChevronUp,
  Download,
  History,
  ImagePlus,
  Loader2,
  ScanSearch,
  Settings,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { AiStatusResponse, CameraDevice, NetworkGroup } from '../types/vms';
import { api, apiFetch, streamKeyForCamera } from '../utils/api';
import {
  CandidateFrame,
  extractFrameFromImageUrl,
  extractKeyframesFromVideoFile,
  readImageFileAsFrame,
} from '../utils/frameExtractor';
import { downloadDataUrl, formatDayLabel, getCurrentSecondOfDay } from '../utils/time';

interface AiFrameResult {
  id: string;
  matched: boolean;
  confidence: number;
  summary: string;
  detectedObjects: string[];
  detectedPlates: string[];
  box?: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
}

interface FrameSearchPanelProps {
  cameras: CameraDevice[];
  networks: NetworkGroup[];
  aiStatus?: AiStatusResponse | null;
  onAiStatusChange?: (status: AiStatusResponse) => void;
  onOpenAiSettings?: () => void;
  onJumpToArchive: (cameraId: string, dayOffset: number, secondOfDay: number) => void;
  onSaveBookmark: (
    camera: CameraDevice,
    dayOffset: number,
    secondOfDay: number,
    title: string,
    description: string
  ) => void;
}

const EXAMPLE_QUERIES = [
  'Yuk mashinasi',
  'Sariq yuk ko‘targich',
  'Kostyum kiygan odam',
  'Kumush rangli yengil avtomobil',
  'Qizil kurtkali odam',
  '85 M256KL raqamli avtomobil',
];

export function FrameSearchPanel({
  cameras,
  networks,
  aiStatus,
  onAiStatusChange,
  onOpenAiSettings,
  onJumpToArchive,
  onSaveBookmark,
}: FrameSearchPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sourceMode, setSourceMode] = useState<'cameras' | 'upload'>('cameras');
  const [query, setQuery] = useState('');
  const [dayOffset, setDayOffset] = useState(0);
  const [selectedCamIds, setSelectedCamIds] = useState<string[]>(() =>
    cameras
      .filter((c) => c.sourceType === 'simulated' || c.sourceType === 'rtsp')
      .slice(0, 6)
      .map((c) => c.id)
  );
  const [uploadedFrames, setUploadedFrames] = useState<CandidateFrame[]>([]);
  const [extracting, setExtracting] = useState(false);

  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analyzedFrames, setAnalyzedFrames] = useState<CandidateFrame[]>([]);
  const [results, setResults] = useState<AiFrameResult[]>([]);
  const [usedModel, setUsedModel] = useState<string>('');
  const [usedKeyLabel, setUsedKeyLabel] = useState<string>('');
  const [usedLatencyMs, setUsedLatencyMs] = useState<number>(0);
  const [plateFilter, setPlateFilter] = useState('');
  const [showNonMatches, setShowNonMatches] = useState(false);

  const netMap = useMemo(() => new Map(networks.map((n) => [n.id, n.name])), [networks]);
  const camMap = useMemo(() => new Map(cameras.map((c) => [c.id, c])), [cameras]);
  const searchableCameras = useMemo(
    () => cameras.filter((c) => c.sourceType === 'simulated' || c.sourceType === 'rtsp'),
    [cameras]
  );
  const maxFramesAllowed = Math.max(1, Math.min(12, aiStatus?.limits.maxFramesPerSearch ?? 8));

  const toggleCam = (id: string) => {
    setSelectedCamIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    setExtracting(true);
    try {
      const next: CandidateFrame[] = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        if (f.type.startsWith('video/')) {
          const vidFrames = await extractKeyframesFromVideoFile(f, 8);
          next.push(...vidFrames);
        } else if (f.type.startsWith('image/')) {
          const imgFrame = await readImageFileAsFrame(f, i);
          next.push(imgFrame);
        }
      }
      if (next.length === 0) {
        setError('Qo‘llab-quvvatlanadigan video (MP4/WebM) yoki rasm (JPG/PNG) faylini tanlang.');
      } else {
        setUploadedFrames((prev) => [...prev, ...next].slice(0, 12));
        setSourceMode('upload');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Faylni o‘qishda xatolik yuz berdi.');
    } finally {
      setExtracting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRunSearch = async (e?: React.FormEvent, overrideQuery?: string) => {
    e?.preventDefault();
    const activeQuery = (overrideQuery ?? query).trim();
    if (!activeQuery) {
      setError('Qidiruv so‘rovini kiriting (masalan: «yuk mashinasi» yoki «85 M256KL»).');
      return;
    }

    setError(null);
    setSearching(true);
    setShowNonMatches(false);

    try {
      let candidates: CandidateFrame[] = [];

      if (sourceMode === 'upload') {
        if (uploadedFrames.length === 0) {
          setError('Avval arxiv video yoki rasm faylini yuklang.');
          setSearching(false);
          return;
        }
        candidates = uploadedFrames.slice(0, maxFramesAllowed);
      } else {
        const chosen = searchableCameras.filter((c) => selectedCamIds.includes(c.id));
        if (chosen.length === 0) {
          setError('Qidiruv uchun kamida bitta kamerani tanlang.');
          setSearching(false);
          return;
        }
        const baseSec =
          dayOffset === 0 ? Math.max(600, getCurrentSecondOfDay() - 1800) : 14 * 3600;
        const settled = await Promise.allSettled(
          chosen.slice(0, maxFramesAllowed).map(async (cam, idx) => {
            let srcUrl = cam.streamUrl;
            if (cam.sourceType === 'rtsp') {
              const key = streamKeyForCamera(cam.code, cam.id);
              const targetRtsp = cam.rtspUrl || cam.streamUrl;
              const reg = await api.registerStream(key, targetRtsp);
              if (!reg.ok) {
                throw new Error(reg.error || `${cam.name}: go2rtc oqimi tayyor emas`);
              }
              srcUrl = `/api/streams/live/${encodeURIComponent(key)}?mode=snapshot&ts=${Date.now()}`;
            }
            return extractFrameFromImageUrl(srcUrl, {
              id: `cam-frame-${cam.id}-${idx}`,
              cameraId: cam.id,
              cameraName: `${cam.code} · ${cam.name}`,
              dayOffset,
              secondOfDay: Math.max(0, baseSec - idx * 420),
            });
          })
        );
        candidates = settled
          .filter((r): r is PromiseFulfilledResult<CandidateFrame> => r.status === 'fulfilled')
          .map((r) => r.value);
        if (candidates.length === 0) {
          const firstFail = settled.find((r) => r.status === 'rejected') as
            | PromiseRejectedResult
            | undefined;
          const reason =
            firstFail?.reason instanceof Error
              ? firstFail.reason.message
              : 'Tanlangan kameralardan kadr olib bo‘lmadi.';
          throw new Error(reason);
        }
      }

      const res = await apiFetch('/api/ai/frame-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: activeQuery,
          frames: candidates.map((f) => ({
            id: f.id,
            cameraName: f.cameraName,
            timestampLabel: f.timestampLabel,
            mimeType: f.mimeType,
            dataBase64: f.base64,
          })),
        }),
      });

      const payload = (await res.json()) as {
        error?: string;
        model?: string;
        keyLabel?: string;
        latencyMs?: number;
        results?: AiFrameResult[];
        aiStatus?: AiStatusResponse;
      };

      if (payload.aiStatus) {
        onAiStatusChange?.(payload.aiStatus);
      }

      if (!res.ok) {
        throw new Error(payload.error || `Server xatosi (${res.status})`);
      }

      setAnalyzedFrames(candidates);
      setResults(Array.isArray(payload.results) ? payload.results : []);
      setUsedModel(payload.model || aiStatus?.model || 'gemini-3.5-flash-lite');
      setUsedKeyLabel(payload.keyLabel || '');
      setUsedLatencyMs(payload.latencyMs || 0);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Qidiruvda xatolik yuz berdi.');
    } finally {
      setSearching(false);
    }
  };

  const mergedResults = useMemo(() => {
    const frameMap = new Map(analyzedFrames.map((f) => [f.id, f]));
    const pf = plateFilter.trim().toLowerCase();

    return results
      .map((r) => ({ ...r, frame: frameMap.get(r.id) }))
      .filter((item): item is AiFrameResult & { frame: CandidateFrame } => Boolean(item.frame))
      .filter((item) => {
        if (!pf) return true;
        const inPlates = (item.detectedPlates ?? []).some((p) =>
          p.toLowerCase().includes(pf)
        );
        const inSummary = item.summary.toLowerCase().includes(pf);
        const inObj = (item.detectedObjects ?? []).some((o) =>
          o.toLowerCase().includes(pf)
        );
        return inPlates || inSummary || inObj;
      })
      .sort((a, b) => {
        if (a.matched !== b.matched) return a.matched ? -1 : 1;
        return b.confidence - a.confidence;
      });
  }, [analyzedFrames, results, plateFilter]);

  const matchedItems = mergedResults.filter((r) => r.matched);
  const nonMatchedItems = mergedResults.filter((r) => !r.matched);

  const renderBoxStyle = (box?: AiFrameResult['box']): React.CSSProperties | undefined => {
    if (!box) return undefined;
    const { x, y, w, h } = box;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(w) ||
      !Number.isFinite(h) ||
      w <= 5 ||
      h <= 5
    ) {
      return undefined;
    }
    const clampedX = Math.max(0, Math.min(95, x / 10));
    const clampedY = Math.max(0, Math.min(95, y / 10));
    const clampedW = Math.max(4, Math.min(100 - clampedX, w / 10));
    const clampedH = Math.max(4, Math.min(100 - clampedY, h / 10));
    return {
      left: `${clampedX}%`,
      top: `${clampedY}%`,
      width: `${clampedW}%`,
      height: `${clampedH}%`,
    };
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 py-5 bg-[#0A0D12]">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Search Header & Controls */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-white">
                AI kadr va raqam qidiruvi
              </h2>
              <p className="text-xs text-[#7D8CA3] mt-0.5">
                Kiyim rangi, transport turi, harakat yoki davlat raqami bo‘yicha arxiv va real RTSP kadrlaridan qidirish
              </p>
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#111722] border border-[#1E2736]">
              <button
                type="button"
                onClick={() => setSourceMode('cameras')}
                className={`px-3 py-1.5 text-xs rounded transition-colors whitespace-nowrap cursor-pointer ${
                  sourceMode === 'cameras'
                    ? 'bg-[#3B82F6] text-white font-medium'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                Kamera kadrlari
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('upload')}
                className={`px-3 py-1.5 text-xs rounded transition-colors whitespace-nowrap cursor-pointer ${
                  sourceMode === 'upload'
                    ? 'bg-[#3B82F6] text-white font-medium'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                Video / Rasm yuklash ({uploadedFrames.length})
              </button>
            </div>
          </div>

          {/* Live AI Status Bar */}
          {aiStatus && (
            <div className="px-3.5 py-2.5 rounded-md bg-[#0E131B] border border-[#1E2837] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    aiStatus.overallStatus === 'ready'
                      ? 'bg-[#22C55E]'
                      : aiStatus.overallStatus === 'rate_limited'
                      ? 'bg-[#F59E0B]'
                      : 'bg-[#EF4444]'
                  }`}
                />
                <span
                  className={`font-medium whitespace-nowrap ${
                    aiStatus.overallStatus === 'ready'
                      ? 'text-[#4ADE80]'
                      : aiStatus.overallStatus === 'rate_limited'
                      ? 'text-[#FCD34D]'
                      : 'text-[#FCA5A5]'
                  }`}
                >
                  {aiStatus.overallStatus === 'ready'
                    ? 'AI tayyor'
                    : aiStatus.overallStatus === 'rate_limited'
                    ? 'Limitda'
                    : aiStatus.overallStatus === 'no_key'
                    ? 'API kalit ulanmagan'
                    : 'AI xatolik'}
                </span>
                <span className="text-[#475569]">·</span>
                <span className="font-mono text-[#94A3B8] truncate">{aiStatus.model}</span>
                <span className="text-[#475569]">·</span>
                <span className="font-mono tabular-nums text-[#7D8CA3] whitespace-nowrap">
                  {aiStatus.usage.dailyUsed}/{aiStatus.limits.dailyLimit} bugun · maks. {maxFramesAllowed} kadr
                </span>
              </div>
              {onOpenAiSettings && (
                <button
                  type="button"
                  onClick={onOpenAiSettings}
                  className="inline-flex items-center gap-1.5 text-[#60A5FA] hover:text-[#93C5FD] font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  AI sozlamalari
                </button>
              )}
            </div>
          )}

          {/* Search Form */}
          <form onSubmit={handleRunSearch} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <ScanSearch className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Masalan: qizil kurtkali odam, 85 M256KL raqamli avtomobil, yuk mashinasi..."
                className="w-full h-11 pl-10 pr-4 text-sm rounded-md bg-[#111722] border border-[#243044] text-white placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
              />
            </div>

            <button
              type="submit"
              disabled={searching || extracting}
              className="h-11 px-6 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-65 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              {searching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Tahlil qilinmoqda...
                </>
              ) : (
                <>
                  <ScanSearch className="w-4 h-4" />
                  Qidirish
                </>
              )}
            </button>
          </form>

          {/* Example Query Buttons */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="text-[#64748B] mr-1">Namuna so‘rovlar:</span>
            {EXAMPLE_QUERIES.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setQuery(sample);
                  handleRunSearch(undefined, sample);
                }}
                disabled={searching}
                className="px-2.5 py-1 rounded bg-[#141B26] hover:bg-[#1E2B3E] text-[#CBD5E1] hover:text-white transition-colors whitespace-nowrap disabled:opacity-50"
              >
                {sample}
              </button>
            ))}
          </div>
        </div>

        {/* Source Picker Area */}
        {sourceMode === 'cameras' ? (
          <div className="p-4 rounded-md bg-[#0E131B] border border-[#1E2633] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="text-xs font-medium text-[#CBD5E1]">
                  Tekshiriladigan kameralar ({selectedCamIds.length}/{searchableCameras.length})
                </span>
                <select
                  value={dayOffset}
                  onChange={(e) => setDayOffset(Number(e.target.value))}
                  aria-label="Arxiv kuni"
                  className="h-7 px-2 text-xs rounded bg-[#141B26] border border-[#222C3C] text-[#E2E8F0] focus:outline-none focus:border-[#3B82F6]"
                >
                  {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                    <option key={d} value={d}>
                      {formatDayLabel(d)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSelectedCamIds(searchableCameras.map((c) => c.id))}
                  className="text-[#60A5FA] hover:text-[#93C5FD] cursor-pointer"
                >
                  Hammasini tanlash
                </button>
                <span className="text-[#334155]">·</span>
                <button
                  type="button"
                  onClick={() => setSelectedCamIds([])}
                  className="text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  Tozalash
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {searchableCameras.map((cam) => {
                const checked = selectedCamIds.includes(cam.id);
                const isRtsp = cam.sourceType === 'rtsp';
                return (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => toggleCam(cam.id)}
                    className={`flex items-center gap-2.5 p-1.5 rounded-md border text-left transition-colors cursor-pointer ${
                      checked
                        ? 'bg-[#172336] border-[#3B82F6]/70 text-white'
                        : 'bg-[#111722] border-[#1F2735] text-[#94A3B8] hover:border-[#334155]'
                    }`}
                  >
                    {isRtsp ? (
                      <div className="w-14 h-9 rounded bg-[#0A0F17] border border-[#243044] flex flex-col items-center justify-center shrink-0 text-[#60A5FA]">
                        <Video className="w-3.5 h-3.5" />
                        <span className="text-[8px] font-mono leading-none mt-0.5">RTSP</span>
                      </div>
                    ) : (
                      <img
                        src={cam.streamUrl}
                        alt={cam.name}
                        referrerPolicy="no-referrer"
                        className="w-14 h-9 rounded object-cover shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-medium truncate">{cam.name}</div>
                      <div className="text-[10px] text-[#64748B] truncate">
                        {cam.code} · {isRtsp ? 'Real oqim' : netMap.get(cam.networkId) ?? ''}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-md bg-[#0E131B] border border-[#1E2633] space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime,image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => handleFilesSelected(e.target.files)}
              className="hidden"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={extracting}
                  className="h-9 px-4 rounded-md bg-[#182231] hover:bg-[#233247] text-white text-xs font-medium inline-flex items-center gap-2 border border-[#2A3950] transition-colors"
                >
                  {extracting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-[#60A5FA]" />
                  )}
                  {extracting ? 'Kadrlar ajratilmoqda...' : 'Arxiv video yoki rasm yuklash'}
                </button>
                <span className="text-[11px] text-[#7D8CA3]">
                  MP4/WebM videodan avtomatik 8 tagacha asosiy kadr ajratiladi (maks. 12 kadr)
                </span>
              </div>
              {uploadedFrames.length > 0 && (
                <button
                  type="button"
                  onClick={() => setUploadedFrames([])}
                  className="text-xs text-[#F87171] hover:text-[#FCA5A5] inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Tozalash
                </button>
              )}
            </div>

            {uploadedFrames.length === 0 ? (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-8 border border-dashed border-[#273449] hover:border-[#3B82F6] rounded-md flex flex-col items-center justify-center text-center transition-colors"
              >
                <ImagePlus className="w-6 h-6 text-[#60A5FA] mb-2" />
                <span className="text-xs font-medium text-[#CBD5E1]">
                  O‘z arxiv videongiz yoki suratlaringizni bu yerdan tanlang
                </span>
                <span className="text-[11px] text-[#64748B] mt-1">
                  Haqiqiy avtomobil raqami (masalan: 85 M256KL) yoki kiyim rangi bo‘yicha tekshirish uchun
                </span>
              </button>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2">
                {uploadedFrames.map((f) => (
                  <div
                    key={f.id}
                    className="relative group rounded overflow-hidden border border-[#222C3C] bg-[#0B0F16]"
                  >
                    <img
                      src={f.dataUrl}
                      alt={f.timestampLabel}
                      className="w-full aspect-video object-cover"
                    />
                    <div className="px-1.5 py-1 text-[10px] font-mono tabular-nums text-[#CBD5E1] truncate bg-[#0E131B]">
                      {f.timestampLabel}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Error banner */}
        {error && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 rounded-md bg-[#2A1719] border border-[#5C2328] text-xs text-[#FCA5A5]">
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
            {onOpenAiSettings && (
              <button
                type="button"
                onClick={onOpenAiSettings}
                className="text-[#93C5FD] hover:text-white underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                AI sozlamalarini ochish
              </button>
            )}
          </div>
        )}

        {/* Results Section */}
        {results.length > 0 && (
          <div className="space-y-4 pt-2 border-t border-[#1A2230]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-[#94A3B8]">
                <span className="font-semibold text-white text-sm mr-2">
                  Topilgan kadrlar: {matchedItems.length} / {mergedResults.length}
                </span>
                <span className="font-mono text-[11px] text-[#64748B]">
                  {usedModel}
                  {usedLatencyMs > 0 ? ` · ${usedLatencyMs} ms` : ''}
                  {usedKeyLabel ? ` · ${usedKeyLabel}` : ''}
                </span>
              </div>

              <input
                type="text"
                value={plateFilter}
                onChange={(e) => setPlateFilter(e.target.value)}
                placeholder="Natijadan raqam/so‘z filtrlash..."
                className="h-8 px-3 text-xs rounded-md bg-[#111722] border border-[#222C3C] text-white placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6] w-60"
              />
            </div>

            {matchedItems.length === 0 ? (
              <div className="py-10 px-6 rounded-md border border-dashed border-[#263348] text-center">
                <p className="text-sm font-medium text-[#CBD5E1]">
                  «{query}» so‘rovi bo‘yicha mos kadr topilmadi
                </p>
                <p className="text-xs text-[#64748B] mt-1">
                  Boshqa tavsif yozib ko‘ring yoki kerakli video faylini «Video / Rasm yuklash» bo‘limidan yuklang.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {matchedItems.map((item) => {
                  const boxStyle = renderBoxStyle(item.box);
                  const cam = item.frame.cameraId
                    ? camMap.get(item.frame.cameraId)
                    : undefined;
                  return (
                    <div
                      key={item.id}
                      className="rounded-md bg-[#0E131B] border border-[#2A3A54] overflow-hidden flex flex-col"
                    >
                      <div className="relative aspect-video bg-[#080B10] overflow-hidden">
                        <img
                          src={item.frame.dataUrl}
                          alt={item.frame.cameraName}
                          className="w-full h-full object-cover"
                        />
                        {boxStyle && (
                          <div
                            style={boxStyle}
                            className="absolute border-2 border-[#F59E0B] bg-[#F59E0B]/10 pointer-events-none"
                          />
                        )}
                        <div className="absolute bottom-0 inset-x-0 px-2.5 py-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-center justify-between text-[11px] font-mono tabular-nums text-white">
                          <span className="truncate">{item.frame.timestampLabel}</span>
                          <span className="text-[#FCD34D] shrink-0">
                            {item.confidence}% moslik
                          </span>
                        </div>
                      </div>

                      <div className="p-3 flex-1 flex flex-col gap-2 text-xs">
                        <div>
                          <div className="font-semibold text-white truncate">
                            {item.frame.cameraName}
                          </div>
                          <p className="text-[#94A3B8] mt-1 leading-relaxed">
                            {item.summary}
                          </p>
                        </div>

                        {item.detectedPlates.length > 0 && (
                          <div className="text-[11px] font-mono text-[#FCD34D]">
                            Raqam: {item.detectedPlates.join(' · ')}
                          </div>
                        )}

                        {item.detectedObjects.length > 0 && (
                          <div className="text-[11px] text-[#7D8CA3] leading-snug">
                            {item.detectedObjects.join(' · ')}
                          </div>
                        )}

                        <div className="mt-auto pt-2 border-t border-[#1A2230] flex items-center justify-between gap-1.5">
                          {cam ? (
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToArchive(
                                  cam.id,
                                  item.frame.dayOffset,
                                  item.frame.secondOfDay
                                )
                              }
                              className="px-2.5 py-1.5 rounded bg-[#182231] hover:bg-[#3B82F6] text-white text-[11px] font-medium inline-flex items-center gap-1 transition-colors"
                            >
                              <History className="w-3 h-3" />
                              Arxivda ochish
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#64748B]">Yuklangan fayl</span>
                          )}

                          <div className="flex items-center gap-1">
                            {cam && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSaveBookmark(
                                    cam,
                                    item.frame.dayOffset,
                                    item.frame.secondOfDay,
                                    `AI topilma: ${query}`,
                                    item.summary
                                  )
                                }
                                className="p-1.5 rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1]"
                                title="Hodisalar jurnaliga belgilash"
                                aria-label="Belgilash"
                              >
                                <Bookmark className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                downloadDataUrl(
                                  item.frame.dataUrl,
                                  `ai-kadr-${item.frame.timestampLabel.replace(/[: ]/g, '-')}.jpg`
                                )
                              }
                              className="p-1.5 rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1]"
                              title="Kadrni yuklab olish"
                              aria-label="Yuklab olish"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Non-matching transparency toggle */}
            {nonMatchedItems.length > 0 && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setShowNonMatches((v) => !v)}
                  className="text-xs text-[#7D8CA3] hover:text-white inline-flex items-center gap-1.5"
                >
                  {showNonMatches ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                  Mos kelmagan kadrlar ({nonMatchedItems.length})
                </button>

                {showNonMatches && (
                  <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                    {nonMatchedItems.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-md bg-[#0D1219] border border-[#1B2330] overflow-hidden opacity-80"
                      >
                        <div className="relative aspect-video">
                          <img
                            src={item.frame.dataUrl}
                            alt={item.frame.cameraName}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-1 right-1.5 px-1.5 py-0.5 rounded bg-black/70 text-[10px] font-mono text-[#CBD5E1]">
                            {item.confidence}%
                          </span>
                        </div>
                        <div className="p-2 text-[11px]">
                          <div className="font-medium text-[#CBD5E1] truncate">
                            {item.frame.cameraName}
                          </div>
                          <p className="text-[#64748B] line-clamp-2 mt-0.5">
                            {item.summary}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
