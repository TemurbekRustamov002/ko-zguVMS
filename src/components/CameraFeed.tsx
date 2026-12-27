import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Lock,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Bookmark,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CameraDevice } from '../types/vms';
import { api, streamKeyForCamera } from '../utils/api';
import { formatFullDateTime, pad2 } from '../utils/time';

interface CameraFeedProps {
  camera: CameraDevice;
  networkName: string;
  isSelected: boolean;
  isFocused?: boolean;
  mode: 'live' | 'playback';
  /** In playback mode or instant rewind offset (seconds) */
  playbackDayOffset?: number;
  playbackSecond?: number;
  playbackPlaying?: boolean;
  playbackSpeed?: number;
  /** Live instant rewind offset in seconds (0 = live) */
  liveRewindOffset?: number;
  hasActiveMotion?: boolean;
  compact?: boolean;
  onSelect: () => void;
  onToggleFocus: () => void;
  onSnapshot: (dataUrl: string, camera: CameraDevice) => void;
  onBookmark: (camera: CameraDevice, dayOffset: number, secondOfDay: number) => void;
  onJumpToArchive?: (camera: CameraDevice) => void;
  onToggleNightMode?: (cameraId: string) => void;
  onReconnect?: (cameraId: string) => void;
  isNetworkLocked?: boolean;
  onUnlockNetwork?: () => void;
}

export function CameraFeed({
  camera,
  networkName,
  isSelected,
  isFocused = false,
  mode,
  playbackDayOffset = 0,
  playbackSecond = 0,
  playbackPlaying = true,
  playbackSpeed = 1,
  liveRewindOffset = 0,
  hasActiveMotion = false,
  compact = false,
  onSelect,
  onToggleFocus,
  onSnapshot,
  onBookmark,
  onJumpToArchive,
  onToggleNightMode,
  onReconnect,
  isNetworkLocked = false,
  onUnlockNetwork,
}: CameraFeedProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);

  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgError, setImgError] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(!camera.audioEnabled);
  const [webcamError, setWebcamError] = useState<string | null>(null);
  const [streamError, setStreamError] = useState(false);
  const [rtspState, setRtspState] = useState<{
    status: 'idle' | 'connecting' | 'ready' | 'error';
    transport: 'mp4' | 'mjpeg';
    streamKey: string;
    message?: string;
    retryNonce: number;
  }>({ status: 'idle', transport: 'mp4', streamKey: '', retryNonce: 0 });
  const [nowClock, setNowClock] = useState(() => new Date());

  // Reset streamError whenever source URL changes
  useEffect(() => {
    setStreamError(false);
  }, [camera.sourceType, camera.streamUrl, camera.rtspUrl]);

  // Register and connect real RTSP stream via local go2rtc proxy
  useEffect(() => {
    if (camera.sourceType !== 'rtsp' || camera.status === 'offline' || isNetworkLocked) return;
    const rawRtsp = (camera.rtspUrl || camera.streamUrl || '').trim();
    const key = streamKeyForCamera(camera.code, camera.id);
    if (!rawRtsp.toLowerCase().startsWith('rtsp://')) {
      setRtspState((prev) => ({
        ...prev,
        status: 'error',
        streamKey: key,
        message: 'RTSP manzili kiritilmagan (rtsp://login:parol@IP:554/...).',
      }));
      return;
    }

    let cancelled = false;
    setRtspState((prev) => ({ ...prev, status: 'connecting', streamKey: key, transport: 'mp4', message: undefined }));
    api
      .registerStream(key, rawRtsp)
      .then((res) => {
        if (cancelled) return;
        if (res.ok) {
          setRtspState((prev) => ({
            ...prev,
            status: 'ready',
            streamKey: res.streamKey || key,
            transport: 'mp4',
            message: undefined,
          }));
        } else {
          setRtspState((prev) => ({
            ...prev,
            status: 'error',
            streamKey: key,
            message: res.error || 'go2rtc shlyuziga ulanib bo‘lmadi.',
          }));
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setRtspState((prev) => ({
          ...prev,
          status: 'error',
          streamKey: key,
          message: err instanceof Error ? err.message : 'RTSP ulanishida xatolik.',
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [camera.sourceType, camera.status, camera.rtspUrl, camera.streamUrl, camera.code, camera.id, isNetworkLocked, rtspState.retryNonce]);

  // Tick live clock once per second
  useEffect(() => {
    if (mode !== 'live' || isPaused) return;
    const t = window.setInterval(() => setNowClock(new Date()), 1000);
    return () => window.clearInterval(t);
  }, [mode, isPaused]);

  // Load base image for simulated camera stream
  useEffect(() => {
    if (camera.sourceType !== 'simulated') return;
    setImgLoaded(false);
    setImgError(false);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      imageRef.current = img;
      setImgLoaded(true);
    };
    img.onerror = () => {
      setImgError(true);
    };
    img.src = camera.streamUrl;
  }, [camera.sourceType, camera.streamUrl]);

  // Connect real webcam when sourceType === 'webcam'
  useEffect(() => {
    if (camera.sourceType !== 'webcam' || camera.status === 'offline') return;
    let activeStream: MediaStream | null = null;
    let cancelled = false;
    setWebcamError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setWebcamError('Brauzer veb-kamerani qo‘llab-quvvatlamaydi.');
      return;
    }

    navigator.mediaDevices
      .getUserMedia({ video: true, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        activeStream = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWebcamError('Veb-kameraga ruxsat berilmadi yoki qurilma topilmadi.');
        }
      });

    return () => {
      cancelled = true;
      if (activeStream) {
        activeStream.getTracks().forEach((tr) => tr.stop());
      }
    };
  }, [camera.sourceType, camera.status]);

  // Sync external video playback rate/state
  useEffect(() => {
    if ((camera.sourceType !== 'video' && camera.sourceType !== 'rtsp') || !videoRef.current) return;
    const vid = videoRef.current;
    if (mode === 'playback') {
      if (playbackPlaying && !isPaused) {
        vid.playbackRate = Math.max(0.25, Math.min(4, Math.abs(playbackSpeed)));
        vid.play().catch(() => {});
      } else {
        vid.pause();
      }
    } else {
      if (isPaused) vid.pause();
      else vid.play().catch(() => {});
    }
  }, [camera.sourceType, mode, playbackPlaying, playbackSpeed, isPaused, rtspState.status, rtspState.transport]);

  // Subtle HTML5 Canvas CCTV live/playback renderer for simulated streams
  useEffect(() => {
    if (camera.sourceType !== 'simulated' || camera.status === 'offline' || isNetworkLocked) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let phase = 0;

    const renderFrame = (timeMs: number) => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Background dark slate before image finishes loading
      ctx.fillStyle = '#0D1219';
      ctx.fillRect(0, 0, w, h);

      const img = imageRef.current;
      if (img && imgLoaded) {
        ctx.save();

        // Digital PTZ transform
        const zoom = Math.max(1, Math.min(4, camera.ptzState.zoom || 1));
        const panX = camera.ptzState.pan * ((zoom - 1) / zoom) * (w * 0.5);
        const panY = camera.ptzState.tilt * ((zoom - 1) / zoom) * (h * 0.5);

        // Apply subtle surveillance micro-breathing only when active
        const activeTime =
          mode === 'playback' ? playbackSecond * 1000 : timeMs - liveRewindOffset * 1000;
        const microX = Math.sin(activeTime * 0.0005) * 1.2;
        const microY = Math.cos(activeTime * 0.0004) * 0.8;

        ctx.translate(w / 2, h / 2);
        if (camera.settings.flipX) ctx.scale(-1, 1);
        if (camera.settings.flipY) ctx.scale(1, -1);
        ctx.scale(zoom, zoom);
        ctx.translate(-w / 2 - panX + microX, -h / 2 - panY + microY);

        // Image cover math
        const imgRatio = img.width / img.height;
        const boxRatio = w / h;
        let dw = w;
        let dh = h;
        let dx = 0;
        let dy = 0;
        if (imgRatio > boxRatio) {
          dw = h * imgRatio;
          dx = -(dw - w) / 2;
        } else {
          dh = w / imgRatio;
          dy = -(dh - h) / 2;
        }

        // Brightness / contrast / grayscale / playback time-of-day subtle grade
        let dayLightMod = 1;
        if (mode === 'playback') {
          // Subtle dusk/night luminance variation based on hour of day
          const hr = playbackSecond / 3600;
          if (hr < 6 || hr > 20) dayLightMod = 0.72;
          else if (hr < 8 || hr > 18) dayLightMod = 0.88;
        }
        const bri = Math.round(camera.settings.brightness * dayLightMod);
        const con = camera.settings.contrast;
        const gray = camera.settings.grayscale || camera.settings.nightMode ? 100 : 0;
        ctx.filter = `brightness(${bri}%) contrast(${con}%) grayscale(${gray}%)`;
        ctx.drawImage(img, dx, dy, dw, dh);
        ctx.filter = 'none';
        ctx.restore();

        // IR night-vision subtle emerald tint & soft vignette
        if (camera.settings.nightMode) {
          ctx.fillStyle = 'rgba(20, 120, 68, 0.20)';
          ctx.fillRect(0, 0, w, h);
        }

        // Subtle sensor noise/scanline sweep in playback rewind or IR mode
        if (camera.settings.nightMode || (mode === 'playback' && playbackSpeed !== 1)) {
          phase = (activeTime * 0.08) % h;
          const grad = ctx.createLinearGradient(0, phase - 20, 0, phase + 20);
          grad.addColorStop(0, 'rgba(255,255,255,0)');
          grad.addColorStop(0.5, 'rgba(255,255,255,0.06)');
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, phase - 20, w, 40);
        }

        // Motion zone overlay (subtle dashed frame)
        if (camera.settings.showMotionZones && camera.motionZones.length > 0 && (isSelected || hasActiveMotion)) {
          ctx.save();
          for (const z of camera.motionZones) {
            const zx = z.x * w;
            const zy = z.y * h;
            const zw = z.w * w;
            const zh = z.h * h;
            ctx.strokeStyle = hasActiveMotion ? 'rgba(245, 158, 11, 0.9)' : 'rgba(59, 130, 246, 0.45)';
            ctx.lineWidth = hasActiveMotion ? 2 : 1.25;
            ctx.setLineDash([6, 4]);
            ctx.strokeRect(zx, zy, zw, zh);
            ctx.setLineDash([]);

            if (!compact) {
              ctx.fillStyle = hasActiveMotion ? 'rgba(245, 158, 11, 0.16)' : 'rgba(59, 130, 246, 0.08)';
              ctx.fillRect(zx, zy, zw, zh);
              ctx.font = '500 11px "JetBrains Mono", monospace';
              ctx.fillStyle = hasActiveMotion ? '#FCD34D' : '#93C5FD';
              ctx.fillText(z.label, zx + 6, zy + 15);
            }
          }
          ctx.restore();
        }

        // Subtle moving tracking target inside active motion camera feed
        if (camera.motionDetection && (hasActiveMotion || camera.id === 'cam-01' || camera.id === 'cam-04')) {
          const t = activeTime * 0.00025;
          const bx = (0.34 + (Math.sin(t) * 0.5 + 0.5) * 0.28) * w;
          const by = (0.48 + Math.cos(t * 0.8) * 0.04) * h;
          if (hasActiveMotion) {
            ctx.save();
            ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(bx - 16, by - 22, 32, 44);
            ctx.font = '500 10px "JetBrains Mono", monospace';
            ctx.fillStyle = '#F59E0B';
            ctx.fillText('HARAKAT', bx - 16, by - 27);
            ctx.restore();
          }
        }
      } else if (imgError) {
        ctx.fillStyle = '#141B26';
        ctx.fillRect(0, 0, w, h);
        ctx.font = '500 14px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = '#8FA0B8';
        ctx.textAlign = 'center';
        ctx.fillText('Tasvir yuklanmadi', w / 2, h / 2);
        ctx.textAlign = 'left';
      }

      // Soft lens edge vignette
      const vig = ctx.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.72);
      vig.addColorStop(0, 'rgba(0,0,0,0)');
      vig.addColorStop(1, 'rgba(0,0,0,0.34)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      if (!isPaused && (mode === 'live' || playbackPlaying)) {
        animId = window.requestAnimationFrame(renderFrame);
      }
    };

    animId = window.requestAnimationFrame(renderFrame);
    return () => window.cancelAnimationFrame(animId);
  }, [
    camera,
    imgLoaded,
    imgError,
    mode,
    playbackSecond,
    playbackPlaying,
    playbackSpeed,
    liveRewindOffset,
    isPaused,
    isSelected,
    hasActiveMotion,
    compact,
    isNetworkLocked,
  ]);

  const computeDisplayedDateTime = () => {
    if (mode === 'playback') {
      return formatFullDateTime(playbackDayOffset, playbackSecond);
    }
    const target = new Date(nowClock.getTime() - liveRewindOffset * 1000);
    return `${pad2(target.getDate())}.${pad2(target.getMonth() + 1)}.${target.getFullYear()} ${pad2(
      target.getHours()
    )}:${pad2(target.getMinutes())}:${pad2(target.getSeconds())}`;
  };

  const handleCaptureSnapshot = (e: React.MouseEvent) => {
    e.stopPropagation();
    const out = document.createElement('canvas');
    out.width = 1280;
    out.height = 720;
    const ctx = out.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#0A0D12';
    ctx.fillRect(0, 0, out.width, out.height);

    if (camera.sourceType === 'simulated' && canvasRef.current) {
      ctx.drawImage(canvasRef.current, 0, 0, out.width, out.height);
    } else if (videoRef.current && videoRef.current.readyState >= 2) {
      ctx.drawImage(videoRef.current, 0, 0, out.width, out.height);
    }

    // Bake minimal timestamp & camera name on exported PNG
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(16, 16, 420, 36);
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(`${camera.code} · ${camera.name}`, 28, 39);

    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(out.width - 246, out.height - 46, 230, 30);
    ctx.font = '500 14px "JetBrains Mono", monospace';
    ctx.fillText(computeDisplayedDateTime(), out.width - 234, out.height - 26);

    try {
      onSnapshot(out.toDataURL('image/png'), camera);
    } catch {
      onSnapshot('', camera);
    }
  };

  const handleQuickBookmark = (e: React.MouseEvent) => {
    e.stopPropagation();
    const d = new Date(nowClock.getTime() - liveRewindOffset * 1000);
    const sec =
      mode === 'playback'
        ? playbackSecond
        : d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
    onBookmark(camera, mode === 'playback' ? playbackDayOffset : 0, sec);
  };

  const cssMediaFilter = `brightness(${camera.settings.brightness}%) contrast(${
    camera.settings.contrast
  }%) grayscale(${camera.settings.grayscale || camera.settings.nightMode ? 100 : 0}%)`;

  const cssTransform = `scale(${camera.ptzState.zoom * (camera.settings.flipX ? -1 : 1)}, ${
    camera.ptzState.zoom * (camera.settings.flipY ? -1 : 1)
  }) translate(${-camera.ptzState.pan * 25}%, ${-camera.ptzState.tilt * 25}%)`;

  const isLiveNow = mode === 'live' && liveRewindOffset === 0 && !isPaused;

  return (
    <div
      onClick={onSelect}
      onDoubleClick={onToggleFocus}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      className={`group relative w-full h-full min-h-[140px] bg-[#0B0F16] overflow-hidden rounded-md select-none cursor-pointer outline-none transition-[border-color,box-shadow] duration-150 ${
        isSelected
          ? 'border border-[#3B82F6] ring-1 ring-[#3B82F6]/40'
          : 'border border-[#1E2633] hover:border-[#334155]'
      }`}
    >
      {/* Visual Stream Surface */}
      {isNetworkLocked ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0C1119] text-[#94A3B8] px-4 text-center">
          <div className="w-10 h-10 rounded-full bg-[#152030] border border-[#24344B] flex items-center justify-center mb-2.5">
            <Lock className="w-4 h-4 text-[#60A5FA]" />
          </div>
          <p className="text-sm font-medium text-[#E2E8F0]">Tarmoq parol bilan qulflangan</p>
          <p className="text-xs text-[#64748B] mt-1 max-w-[240px]">
            {networkName} kameralarini ko‘rish uchun login va parol kiriting.
          </p>
          {onUnlockNetwork && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onUnlockNetwork();
              }}
              className="mt-3.5 inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white transition-colors whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              Kirish (Login)
            </button>
          )}
        </div>
      ) : camera.status === 'offline' ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0C1017] text-[#7D8CA3] px-4 text-center">
          <VideoOff className="w-8 h-8 mb-2 text-[#EF4444]/80" />
          <p className="text-sm font-medium text-[#CBD5E1]">Signal yo‘q</p>
          <p className="text-xs font-mono text-[#64748B] mt-1 tabular-nums">
            {camera.ipAddress} · {networkName}
          </p>
          {onReconnect && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onReconnect(camera.id);
              }}
              className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#1B2432] hover:bg-[#253245] text-[#E6ECF5] border border-[#2C394E] transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Qayta ulanish
            </button>
          )}
        </div>
      ) : camera.sourceType === 'simulated' ? (
        <canvas
          ref={canvasRef}
          width={960}
          height={540}
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : camera.sourceType === 'webcam' ? (
        webcamError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0C1017] text-[#94A3B8] p-4 text-center">
            <VideoOff className="w-7 h-7 mb-2 text-[#F59E0B]" />
            <p className="text-xs leading-relaxed max-w-[260px]">{webcamError}</p>
          </div>
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="absolute inset-0 w-full h-full object-cover"
            style={{ filter: cssMediaFilter, transform: cssTransform }}
          />
        )
      ) : camera.sourceType === 'rtsp' ? (
        rtspState.status === 'connecting' || rtspState.status === 'idle' ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0C1017] text-[#94A3B8] p-4 text-center">
            <RefreshCw className="w-6 h-6 mb-2 text-[#60A5FA] animate-spin" />
            <p className="text-xs text-[#CBD5E1]">RTSP oqimiga ulanmoqda...</p>
            <p className="text-[11px] font-mono text-[#64748B] mt-1">{camera.ipAddress}</p>
          </div>
        ) : rtspState.status === 'error' || streamError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0C1017] text-[#94A3B8] p-4 text-center">
            <VideoOff className="w-7 h-7 mb-2 text-[#F59E0B]" />
            <p className="text-xs font-medium text-[#E2E8F0]">Real RTSP oqim ulanmadi</p>
            <p className="text-[11px] text-[#7D8CA3] mt-1 max-w-[290px] leading-relaxed">
              {rtspState.message || 'go2rtc shlyuzidan video oqim olib bo‘lmadi.'}
            </p>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setStreamError(false);
                setRtspState((prev) => ({
                  ...prev,
                  status: 'connecting',
                  transport: 'mp4',
                  retryNonce: prev.retryNonce + 1,
                }));
              }}
              className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#1B2432] hover:bg-[#253245] text-[#E6ECF5] border border-[#2C394E] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Qayta ulanish
            </button>
          </div>
        ) : rtspState.transport === 'mp4' ? (
          <video
            key={`mp4-${rtspState.streamKey}-${rtspState.retryNonce}`}
            ref={videoRef}
            src={`/api/streams/live/${encodeURIComponent(rtspState.streamKey)}?mode=mp4`}
            autoPlay
            playsInline
            muted={isMuted}
            onError={() =>
              setRtspState((prev) => ({ ...prev, transport: 'mjpeg' }))
            }
            className="absolute inset-0 w-full h-full object-cover"
            style={{ filter: cssMediaFilter, transform: cssTransform }}
          />
        ) : (
          <img
            key={`mjpeg-${rtspState.streamKey}-${rtspState.retryNonce}`}
            src={`/api/streams/live/${encodeURIComponent(rtspState.streamKey)}?mode=mjpeg`}
            alt={camera.name}
            onError={() => setStreamError(true)}
            className="absolute inset-0 w-full h-full object-cover"
            style={{ filter: cssMediaFilter, transform: cssTransform }}
          />
        )
      ) : camera.sourceType === 'video' ? (
        streamError ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0C1017] text-[#94A3B8] p-4 text-center">
            <VideoOff className="w-7 h-7 mb-2 text-[#EF4444]" />
            <p className="text-xs">Video oqimiga ulanib bo‘lmadi</p>
            <p className="text-[11px] font-mono text-[#64748B] mt-1 truncate max-w-full">
              {camera.streamUrl}
            </p>
          </div>
        ) : (
          <video
            ref={videoRef}
            src={camera.streamUrl}
            autoPlay
            loop
            playsInline
            muted={isMuted}
            onError={() => setStreamError(true)}
            className="absolute inset-0 w-full h-full object-cover"
            style={{ filter: cssMediaFilter, transform: cssTransform }}
          />
        )
      ) : (
        <img
          src={camera.streamUrl}
          alt={camera.name}
          referrerPolicy="no-referrer"
          onError={() => setStreamError(true)}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ filter: cssMediaFilter, transform: cssTransform }}
        />
      )}

      {/* Top OSD Bar (measured scrim for high contrast) */}
      {camera.settings.showOsd && (
        <div className="absolute top-0 inset-x-0 px-2.5 py-2 bg-gradient-to-b from-black/80 via-black/40 to-transparent flex items-start justify-between gap-2 pointer-events-none">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-medium text-white truncate">
              <span className="font-mono text-[11px] text-[#CBD5E1] shrink-0">{camera.code}</span>
              <span className="text-white/40" aria-hidden="true">
                ·
              </span>
              <span className="truncate">{camera.name}</span>
            </div>
            {!compact && (
              <div className="text-[11px] text-[#CBD5E1]/85 truncate mt-0.5">
                {networkName} · {camera.resolution} · {camera.fps} kadr/s
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono tabular-nums">
            {camera.status === 'online' && camera.recordingMode !== 'off' && (
              <span className="inline-flex items-center gap-1 text-[#FCA5A5]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#EF4444]" />
                REC
              </span>
            )}
            {isLiveNow && camera.status === 'online' && (
              <span className="text-[#86EFAC]">JONLI</span>
            )}
            {mode === 'live' && liveRewindOffset > 0 && (
              <span className="text-[#FCD34D]">-{liveRewindOffset}s</span>
            )}
            {mode === 'playback' && (
              <span className="text-[#93C5FD]">
                ARXIV {playbackSpeed !== 1 ? `${playbackSpeed}x` : ''}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Bottom OSD Timestamp & Hover Quick Controls */}
      <div className="absolute bottom-0 inset-x-0 px-2.5 py-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-end justify-between gap-2">
        <div className="min-w-0 text-[11px] font-mono tabular-nums text-[#E2E8F0]">
          {camera.settings.showOsd && (
            <span className="whitespace-nowrap">{computeDisplayedDateTime()}</span>
          )}
          {hasActiveMotion && (
            <span className="ml-2 text-[#FCD34D] font-sans font-medium">Harakat</span>
          )}
        </div>

        {/* Interactive Tile Actions */}
        <div
          className={`flex items-center gap-1 shrink-0 transition-opacity duration-150 ${
            isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsPaused((p) => !p);
            }}
            className="p-1.5 rounded bg-black/60 hover:bg-[#3B82F6] text-white transition-colors"
            title={isPaused ? 'Davom ettirish' : 'To‘xtatish'}
            aria-label={isPaused ? 'Davom ettirish' : 'To‘xtatish'}
          >
            {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>

          {mode === 'live' && onJumpToArchive && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onJumpToArchive(camera);
              }}
              className="p-1.5 rounded bg-black/60 hover:bg-[#3B82F6] text-white transition-colors"
              title="Arxivdan qayta ko‘rish"
              aria-label="Arxivdan qayta ko‘rish"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={handleCaptureSnapshot}
            className="p-1.5 rounded bg-black/60 hover:bg-[#3B82F6] text-white transition-colors"
            title="Suratga olish (PNG)"
            aria-label="Suratga olish"
          >
            <Camera className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleQuickBookmark}
            className="p-1.5 rounded bg-black/60 hover:bg-[#3B82F6] text-white transition-colors"
            title="Lahzani belgilash"
            aria-label="Lahzani belgilash"
          >
            <Bookmark className="w-3.5 h-3.5" />
          </button>

          {onToggleNightMode && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleNightMode(camera.id);
              }}
              className={`p-1.5 rounded text-white transition-colors ${
                camera.settings.nightMode
                  ? 'bg-[#16A34A]'
                  : 'bg-black/60 hover:bg-[#3B82F6]'
              }`}
              title="Tungi IQ rejim"
              aria-label="Tungi IQ rejim"
            >
              <Moon className="w-3.5 h-3.5" />
            </button>
          )}

          {camera.audioEnabled && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsMuted((m) => !m);
              }}
              className="p-1.5 rounded bg-black/60 hover:bg-[#3B82F6] text-white transition-colors"
              title={isMuted ? 'Ovozni yoqish' : 'Ovozni o‘chirish'}
              aria-label={isMuted ? 'Ovozni yoqish' : 'Ovozni o‘chirish'}
            >
              {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFocus();
            }}
            className="p-1.5 rounded bg-black/60 hover:bg-[#3B82F6] text-white transition-colors"
            title={isFocused ? 'Setkaga qaytish' : 'Bitta oynada kengaytirish'}
            aria-label={isFocused ? 'Setkaga qaytish' : 'Bitta oynada kengaytirish'}
          >
            {isFocused ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
