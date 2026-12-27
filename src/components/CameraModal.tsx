import React, { useEffect, useState } from 'react';
import { CheckCircle2, Loader2, X, AlertCircle } from 'lucide-react';
import { SCENE_ASSETS } from '../data/initialData';
import {
  CameraDevice,
  NetworkGroup,
  RecordingMode,
  StreamSourceType,
} from '../types/vms';
import { api, streamKeyForCamera } from '../utils/api';

interface CameraModalProps {
  open: boolean;
  editingCamera: CameraDevice | null;
  networks: NetworkGroup[];
  defaultRecordingMode?: RecordingMode;
  onClose: () => void;
  onSave: (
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
  ) => void;
}

export function CameraModal({
  open,
  editingCamera,
  networks,
  defaultRecordingMode = 'continuous',
  onClose,
  onSave,
}: CameraModalProps) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [networkId, setNetworkId] = useState(networks[0]?.id ?? '');
  const [creatingNet, setCreatingNet] = useState(false);
  const [newNetName, setNewNetName] = useState('');
  const [newNetSubnet, setNewNetSubnet] = useState('10.50.0.0/24');
  const [location, setLocation] = useState('');
  const [sourceType, setSourceType] = useState<StreamSourceType>('simulated');
  const [streamUrl, setStreamUrl] = useState(SCENE_ASSETS[0].url);
  const [rtspUrl, setRtspUrl] = useState('');
  const [ipAddress, setIpAddress] = useState('10.143.33.50');
  const [resolution, setResolution] = useState('1920×1080');
  const [fps, setFps] = useState(25);
  const [recordingMode, setRecordingMode] = useState<RecordingMode>('continuous');
  const [motionDetection, setMotionDetection] = useState(true);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [ptzSupported, setPtzSupported] = useState(true);

  const [testState, setTestState] = useState<'idle' | 'testing' | 'ok' | 'err'>('idle');
  const [testMsg, setTestMsg] = useState('');

  useEffect(() => {
    if (!open) return;
    setTestState('idle');
    setTestMsg('');
    setCreatingNet(false);

    if (editingCamera) {
      setCreatingNet(false);
      setName(editingCamera.name);
      setCode(editingCamera.code);
      setNetworkId(editingCamera.networkId);
      setLocation(editingCamera.location);
      setSourceType(editingCamera.sourceType);
      setStreamUrl(editingCamera.streamUrl);
      setRtspUrl(editingCamera.rtspUrl ?? '');
      setIpAddress(editingCamera.ipAddress);
      setResolution(editingCamera.resolution);
      setFps(editingCamera.fps);
      setRecordingMode(editingCamera.recordingMode);
      setMotionDetection(editingCamera.motionDetection);
      setAudioEnabled(editingCamera.audioEnabled);
      setPtzSupported(editingCamera.ptzSupported);
    } else {
      const noNets = networks.length === 0;
      setCreatingNet(noNets);
      setNewNetName('');
      setNewNetSubnet('192.168.1.0/24');
      setName('');
      setCode(`CAM-${Math.floor(10 + Math.random() * 89)}`);
      setNetworkId(networks[0]?.id ?? '');
      setLocation('');
      setSourceType('rtsp');
      setStreamUrl('');
      setRtspUrl('');
      setIpAddress('192.168.1.64');
      setResolution('1920×1080');
      setFps(25);
      setRecordingMode(defaultRecordingMode);
      setMotionDetection(true);
      setAudioEnabled(false);
      setPtzSupported(true);
    }
  }, [open, editingCamera, networks, defaultRecordingMode]);

  if (!open) return null;

  const handleTestConnection = async () => {
    setTestState('testing');
    setTestMsg('');
    if (sourceType === 'simulated') {
      await new Promise((r) => setTimeout(r, 400));
      setTestState('ok');
      setTestMsg('Ichki oqim manbasi tayyor (25 kadr/s).');
      return;
    }
    if (sourceType === 'webcam') {
      if (!navigator.mediaDevices?.getUserMedia) {
        setTestState('err');
        setTestMsg('Brauzer veb-kamerani qo‘llab-quvvatlamaydi.');
        return;
      }
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: true });
        s.getTracks().forEach((t) => t.stop());
        setTestState('ok');
        setTestMsg('Veb-kamera topildi va ulanishga tayyor.');
      } catch {
        setTestState('err');
        setTestMsg('Veb-kameraga ruxsat berilmadi.');
      }
      return;
    }

    if (sourceType === 'rtsp') {
      const targetUrl = rtspUrl.trim() || streamUrl.trim();
      if (!targetUrl.toLowerCase().startsWith('rtsp://')) {
        setTestState('err');
        setTestMsg('RTSP manzilini rtsp://login:parol@IP:554/... ko‘rinishida kiriting.');
        return;
      }
      try {
        const parsed = new URL(targetUrl);
        const host = parsed.hostname;
        const port = parsed.port ? Number(parsed.port) : 554;
        const probe = await api.probeTcp(host, port);
        if (!probe.reachable) {
          setTestState('err');
          setTestMsg(
            `${host}:${port} javob bermayapti (${probe.error || 'timeout'}). Lokal tarmoq yoki marshrutni tekshiring.`
          );
          return;
        }
        const key = streamKeyForCamera(code.trim() || 'cam', editingCamera?.id || 'cam');
        const reg = await api.registerStream(key, targetUrl);
        if (reg.ok) {
          setTestState('ok');
          setTestMsg(`Kamera (${probe.latencyMs} ms) va go2rtc oqimi tayyor.`);
        } else if (reg.gatewayOffline) {
          setTestState('ok');
          setTestMsg(
            `${host}:${port} porti ochiq (${probe.latencyMs} ms). Jonli tasvir uchun go2rtc.exe ni ishga tushiring.`
          );
        } else {
          setTestState('err');
          setTestMsg(reg.error || 'go2rtc oqimni ro‘yxatga olmadi.');
        }
      } catch (err) {
        setTestState('err');
        setTestMsg(err instanceof Error ? err.message : 'RTSP tekshiruvida xatolik.');
      }
      return;
    }

    if (!streamUrl.trim().startsWith('http')) {
      setTestState('err');
      setTestMsg('To‘liq HTTP/HTTPS oqim manzilini kiriting.');
      return;
    }
    try {
      const parsed = new URL(streamUrl.trim());
      if (parsed.hostname.startsWith('10.') || parsed.hostname.startsWith('192.168.') || parsed.hostname.startsWith('172.')) {
        const port = parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80;
        const probe = await api.probeTcp(parsed.hostname, port);
        if (!probe.reachable) {
          setTestState('err');
          setTestMsg(`${parsed.hostname}:${port} ga ulanib bo‘lmadi (${probe.error || 'timeout'}).`);
          return;
        }
        setTestState('ok');
        setTestMsg(`Lokal kamera porti ochiq (${probe.latencyMs} ms). Saqlab ko‘rishingiz mumkin.`);
        return;
      }
    } catch {
      setTestState('err');
      setTestMsg('URL formati noto‘g‘ri.');
      return;
    }
    setTestState('ok');
    setTestMsg('Manzil formati tekshirildi. Saqlangandan so‘ng jonli oynada ochiladi.');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (creatingNet && !newNetName.trim()) return;

    const cleanRtsp = rtspUrl.trim() || (sourceType === 'rtsp' ? streamUrl.trim() : '');
    onSave(
      {
        id: editingCamera?.id,
        code: code.trim() || 'CAM',
        name: name.trim(),
        networkId,
        location: location.trim() || 'Obyekt hududi',
        sourceType,
        streamUrl:
          sourceType === 'webcam'
            ? 'webcam://local'
            : sourceType === 'rtsp'
            ? cleanRtsp
            : streamUrl.trim() || SCENE_ASSETS[0].url,
        rtspUrl: cleanRtsp || undefined,
        ipAddress: ipAddress.trim() || '10.143.33.1',
        resolution,
        fps,
        recordingMode,
        motionDetection,
        audioEnabled,
        ptzSupported,
      },
      creatingNet
        ? {
            name: newNetName.trim(),
            subnet: newNetSubnet.trim() || '10.143.33.0/24',
            location: location.trim() || 'Yangi filial',
          }
        : undefined
    );
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#101620] border border-[#243044] rounded-lg shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#1D2635] flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">
            {editingCamera ? 'Kamerani tahrirlash' : 'Yangi kamera ulash'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[#7D8CA3] hover:text-white transition-colors"
            aria-label="Yopish"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Source Type Switcher */}
          <div>
            <label className="block text-[#94A3B8] mb-1.5 font-medium">Oqim manbasi turi</label>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
              {(
                [
                  ['rtsp', 'RTSP / NVR'],
                  ['simulated', 'Ichki demo'],
                  ['webcam', 'Veb-kamera'],
                  ['video', 'Video URL'],
                  ['mjpeg', 'MJPEG / Rasm'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    setSourceType(val);
                    setTestState('idle');
                    if (val === 'simulated') setStreamUrl(SCENE_ASSETS[0].url);
                    else if (val === 'webcam') setStreamUrl('webcam://local');
                    else if (val === 'rtsp') {
                      if (!rtspUrl.trim()) {
                        setRtspUrl(`rtsp://admin:PAROL@${ipAddress.trim() || '10.143.33.50'}:554/Streaming/Channels/101`);
                      }
                    } else setStreamUrl('');
                  }}
                  className={`py-2 px-2 rounded-md border font-medium transition-colors whitespace-nowrap ${
                    sourceType === val
                      ? 'bg-[#1D3557] border-[#3B82F6] text-white'
                      : 'bg-[#141B26] border-[#222C3C] text-[#94A3B8] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[#94A3B8] mb-1 font-medium">Kamera nomi *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Masalan: Orqa darvoza"
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">Kod</label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] font-mono text-white focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
          </div>

          {/* Network selection or inline creation */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[#94A3B8] font-medium">Tarmoq guruhi</label>
              {networks.length > 0 && (
                <button
                  type="button"
                  onClick={() => setCreatingNet((v) => !v)}
                  className="text-[11px] text-[#60A5FA] hover:text-[#93C5FD]"
                >
                  {creatingNet ? 'Mavjud tarmoqni tanlash' : '+ Yangi tarmoq yaratish'}
                </button>
              )}
            </div>
            {creatingNet ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={newNetName}
                  onChange={(e) => setNewNetName(e.target.value)}
                  placeholder="Yangi tarmoq nomi (masalan: Samarqand filiali)"
                  className="px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
                />
                <input
                  type="text"
                  value={newNetSubnet}
                  onChange={(e) => setNewNetSubnet(e.target.value)}
                  placeholder="Subnet (masalan: 10.50.0.0/24)"
                  className="px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] font-mono text-white focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
            ) : (
              <select
                value={networkId}
                onChange={(e) => setNetworkId(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
              >
                {networks.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name} ({n.subnet})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Stream URL / Scene */}
          {sourceType === 'simulated' ? (
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">Sahna ko‘rinishi</label>
              <select
                value={streamUrl}
                onChange={(e) => setStreamUrl(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
              >
                {SCENE_ASSETS.map((s) => (
                  <option key={s.id} value={s.url}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
          ) : sourceType === 'rtsp' ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[#94A3B8] font-medium">
                  Haqiqiy RTSP oqim manzili (go2rtc orqali)
                </label>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setRtspUrl(
                        `rtsp://admin:PAROL@${ipAddress.trim() || '10.143.33.50'}:554/Streaming/Channels/101`
                      )
                    }
                    className="px-2 py-0.5 rounded bg-[#161E2B] hover:bg-[#1E293B] border border-[#263348] text-[11px] text-[#93C5FD] cursor-pointer"
                  >
                    Hikvision shablon
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setRtspUrl(
                        `rtsp://admin:PAROL@${ipAddress.trim() || '10.143.33.50'}:554/cam/realmonitor?channel=1&subtype=0`
                      )
                    }
                    className="px-2 py-0.5 rounded bg-[#161E2B] hover:bg-[#1E293B] border border-[#263348] text-[11px] text-[#93C5FD] cursor-pointer"
                  >
                    Dahua shablon
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={rtspUrl}
                onChange={(e) => setRtspUrl(e.target.value)}
                placeholder="rtsp://admin:parol@10.143.33.50:554/Streaming/Channels/101"
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] font-mono text-white focus:outline-none focus:border-[#3B82F6]"
              />
              <p className="text-[11px] text-[#7D8CA3] leading-relaxed">
                Brauzer RTSP ni to‘g‘ridan-to‘g‘ri ocholmaydi — shuning uchun Windows kompyuterda{' '}
                <span className="font-mono text-[#CBD5E1]">start-with-gateway.bat</span> (go2rtc)
                ishlab turishi kerak.
              </p>
            </div>
          ) : sourceType !== 'webcam' ? (
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">
                {sourceType === 'video'
                  ? 'Video oqim URL manzili (MP4 / WebM / HTTPS)'
                  : 'MJPEG yoki snapshot URL manzili (HTTP/HTTPS)'}
              </label>
              <input
                type="url"
                value={streamUrl}
                onChange={(e) => setStreamUrl(e.target.value)}
                placeholder="https://example.com/stream.mp4"
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] font-mono text-white focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
          ) : (
            <p className="text-[11px] text-[#94A3B8] px-3 py-2 rounded bg-[#141B26] border border-[#222C3C]">
              Saqlangandan so‘ng brauzer ushbu kompyuter yoki noutbuk veb-kamerasidan jonli tasvir olishga ruxsat so‘raydi.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">Joylashuv</label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Masalan: 2-bino, 3-qavat"
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">IP manzil</label>
              <input
                type="text"
                value={ipAddress}
                onChange={(e) => setIpAddress(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] font-mono text-white focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">O‘lcham</label>
              <select
                value={resolution}
                onChange={(e) => setResolution(e.target.value)}
                className="w-full px-2.5 py-2 rounded-md bg-[#141B26] border border-[#222C3C] font-mono text-white focus:outline-none focus:border-[#3B82F6]"
              >
                <option value="1280×720">1280×720</option>
                <option value="1920×1080">1920×1080</option>
                <option value="2560×1440">2560×1440</option>
                <option value="3840×2160">3840×2160</option>
              </select>
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">FPS</label>
              <select
                value={fps}
                onChange={(e) => setFps(Number(e.target.value))}
                className="w-full px-2.5 py-2 rounded-md bg-[#141B26] border border-[#222C3C] font-mono text-white focus:outline-none focus:border-[#3B82F6]"
              >
                <option value={15}>15</option>
                <option value={20}>20</option>
                <option value={25}>25</option>
                <option value={30}>30</option>
              </select>
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">Yozuv rejimi</label>
              <select
                value={recordingMode}
                onChange={(e) => setRecordingMode(e.target.value as RecordingMode)}
                className="w-full px-2.5 py-2 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
              >
                <option value="continuous">Uzluksiz</option>
                <option value="motion">Harakat bo‘yicha</option>
                <option value="off">O‘chirilgan</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={motionDetection}
                onChange={(e) => setMotionDetection(e.target.checked)}
                className="accent-[#3B82F6]"
              />
              Harakatni aniqlash
            </label>
            <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={ptzSupported}
                onChange={(e) => setPtzSupported(e.target.checked)}
                className="accent-[#3B82F6]"
              />
              PTZ boshqaruv
            </label>
            <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={audioEnabled}
                onChange={(e) => setAudioEnabled(e.target.checked)}
                className="accent-[#3B82F6]"
              />
              Ovoz kanali
            </label>
          </div>

          {/* Connection Test */}
          <div className="pt-2 border-t border-[#1D2635] flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleTestConnection}
              className="px-3 py-1.5 rounded bg-[#161E2B] hover:bg-[#233044] text-[#CBD5E1] border border-[#263348] inline-flex items-center gap-1.5 transition-colors"
            >
              {testState === 'testing' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Ulanishni tekshirish
            </button>
            {testState === 'ok' && (
              <span className="inline-flex items-center gap-1 text-[#4ADE80]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {testMsg}
              </span>
            )}
            {testState === 'err' && (
              <span className="inline-flex items-center gap-1 text-[#F87171]">
                <AlertCircle className="w-3.5 h-3.5" />
                {testMsg}
              </span>
            )}
          </div>

          <div className="pt-3 border-t border-[#1D2635] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md text-[#94A3B8] hover:text-white transition-colors"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white font-medium transition-colors"
            >
              {editingCamera ? 'Saqlash' : 'Kamerani qo‘shish'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
