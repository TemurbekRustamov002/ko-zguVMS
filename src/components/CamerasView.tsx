import React, { useMemo, useState } from 'react';
import {
  Edit2,
  ExternalLink,
  FileSpreadsheet,
  Plus,
  Power,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import { CameraDevice, NetworkGroup } from '../types/vms';

interface CamerasViewProps {
  cameras: CameraDevice[];
  networks: NetworkGroup[];
  onAddCamera: () => void;
  onEditCamera: (camera: CameraDevice) => void;
  onConfigureCamera: (camera: CameraDevice) => void;
  onDeleteCamera: (cameraId: string) => void;
  onToggleCameraStatus: (cameraId: string) => void;
  onOpenInLive: (cameraId: string) => void;
  onOpenExcelReport: () => void;
  confirmBeforeDelete?: boolean;
}

const SOURCE_LABELS: Record<CameraDevice['sourceType'], string> = {
  rtsp: 'RTSP / NVR',
  simulated: 'Ichki simulyatsiya',
  webcam: 'Veb-kamera',
  video: 'Video URL',
  mjpeg: 'MJPEG / Surat URL',
};

export function CamerasView({
  cameras,
  networks,
  onAddCamera,
  onEditCamera,
  onConfigureCamera,
  onDeleteCamera,
  onToggleCameraStatus,
  onOpenInLive,
  onOpenExcelReport,
  confirmBeforeDelete = true,
}: CamerasViewProps) {
  const [query, setQuery] = useState('');
  const [networkFilter, setNetworkFilter] = useState('all');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const netMap = useMemo(() => new Map(networks.map((n) => [n.id, n])), [networks]);
  const safeNetworkFilter =
    networkFilter === 'all' || netMap.has(networkFilter) ? networkFilter : 'all';

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cameras.filter((cam) => {
      if (safeNetworkFilter !== 'all' && cam.networkId !== safeNetworkFilter) return false;
      if (!q) return true;
      return (
        cam.name.toLowerCase().includes(q) ||
        cam.code.toLowerCase().includes(q) ||
        cam.ipAddress.toLowerCase().includes(q) ||
        cam.location.toLowerCase().includes(q)
      );
    });
  }, [cameras, query, safeNetworkFilter]);

  const onlineCount = cameras.filter((c) => c.status === 'online').length;
  const recordingCount = cameras.filter(
    (c) => c.status === 'online' && c.recordingMode !== 'off'
  ).length;
  const offlineCount = cameras.length - onlineCount;
  const totalBitrateMbps =
    cameras
      .filter((c) => c.status === 'online')
      .reduce((acc, c) => acc + c.bitrateKbps, 0) / 1000;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#0A0D12] overflow-hidden">
      {/* Header & Summary Metrics Strip */}
      <div className="shrink-0 px-6 py-4 border-b border-[#1A2230] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold text-white">Tarmoqlar va kameralar boshqaruvi</h1>
            <p className="text-xs text-[#7D8CA3] mt-0.5">
              Turli tarmoqlardan kelgan kameralarni qo‘shish, manzil va yozuv rejimini sozlash
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenExcelReport}
              className="h-9 px-3.5 text-xs font-medium rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Excel hisobot
            </button>
            <button
              type="button"
              onClick={onAddCamera}
              className="h-9 px-4 text-xs font-medium rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Yangi kamera qo‘shish
            </button>
          </div>
        </div>

        {/* Clean Unboxed KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-2 border-t border-[#161E2B]">
          <div>
            <div className="text-xs text-[#7D8CA3]">Tarmoqlar</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-white mt-0.5">
              {networks.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#7D8CA3]">Faol kameralar</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-[#4ADE80] mt-0.5">
              {onlineCount} / {cameras.length}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#7D8CA3]">Yozib olinayotgan / Signal yo‘q</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-white mt-0.5">
              {recordingCount}{' '}
              <span className="text-[#64748B] font-normal">/</span>{' '}
              <span className={offlineCount > 0 ? 'text-[#F87171]' : 'text-[#94A3B8]'}>
                {offlineCount}
              </span>
            </div>
          </div>
          <div>
            <div className="text-xs text-[#7D8CA3]">Umumiy oqim tezligi</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-white mt-0.5">
              {totalBitrateMbps.toFixed(1)}{' '}
              <span className="text-xs font-sans font-normal text-[#7D8CA3]">Mbit/s</span>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="shrink-0 px-6 py-3 border-b border-[#161E2B] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-0.5 rounded-md bg-[#111722] border border-[#1E2736]">
          <button
            type="button"
            onClick={() => setNetworkFilter('all')}
            className={`px-3 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
              safeNetworkFilter === 'all'
                ? 'bg-[#3B82F6] text-white font-medium'
                : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Barchasi ({cameras.length})
          </button>
          {networks.map((net) => {
            const count = cameras.filter((c) => c.networkId === net.id).length;
            return (
              <button
                key={net.id}
                type="button"
                onClick={() => setNetworkFilter(net.id)}
                className={`px-3 py-1.5 text-xs rounded transition-colors whitespace-nowrap ${
                  safeNetworkFilter === net.id
                    ? 'bg-[#3B82F6] text-white font-medium'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {net.name} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nomi, kod yoki IP..."
            className="h-8 pl-8 pr-3 text-xs rounded-md bg-[#141B26] border border-[#222C3C] text-white placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6] w-56"
          />
        </div>
      </div>

      {/* Cameras Table */}
      <div className="flex-1 overflow-auto px-6 py-4">
        {filtered.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center border border-dashed border-[#243044] rounded-md text-center px-6 space-y-2">
            <p className="text-sm font-medium text-[#CBD5E1]">
              {cameras.length === 0 ? 'Hozircha kameralar qo‘shilmagan' : 'Kameralar topilmadi'}
            </p>
            <p className="text-xs text-[#64748B] max-w-md">
              {cameras.length === 0
                ? 'Birinchi real RTSP/ONVIF, veb-kamera yoki HTTP oqimni qo‘shing — tarmoq guruhi avtomatik yaratiladi.'
                : 'Qidiruv matni yoki tarmoq filtrini o‘zgartirib ko‘ring.'}
            </p>
            {cameras.length === 0 && (
              <button
                type="button"
                onClick={onAddCamera}
                className="mt-2 h-8 px-3.5 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Yangi kamera qo‘shish
              </button>
            )}
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E2633] text-[11px] font-medium text-[#7D8CA3]">
                <th className="py-2.5 pr-3">Kod</th>
                <th className="py-2.5 px-3">Kamera nomi</th>
                <th className="py-2.5 px-3">Tarmoq</th>
                <th className="py-2.5 px-3">Manzil / IP</th>
                <th className="py-2.5 px-3">Manba turi</th>
                <th className="py-2.5 px-3">Sifat</th>
                <th className="py-2.5 px-3">Yozuv</th>
                <th className="py-2.5 px-3">Holat</th>
                <th className="py-2.5 pl-3 text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#171F2C] text-xs">
              {filtered.map((cam) => {
                const net = netMap.get(cam.networkId);
                return (
                  <tr key={cam.id} className="hover:bg-[#121822] transition-colors">
                    <td className="py-3 pr-3 font-mono text-[#94A3B8] whitespace-nowrap">
                      {cam.code}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-white">{cam.name}</div>
                      <div className="text-[11px] text-[#64748B] mt-0.5">{cam.location}</div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="text-[#CBD5E1]">{net?.name ?? '-'}</div>
                      <div className="text-[11px] font-mono text-[#64748B]">
                        {net?.subnet ?? ''}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-[#CBD5E1] whitespace-nowrap">
                      {cam.ipAddress}
                    </td>
                    <td className="py-3 px-3 text-[#94A3B8] whitespace-nowrap">
                      {SOURCE_LABELS[cam.sourceType]}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                      {cam.resolution} · {cam.fps} fps
                    </td>
                    <td className="py-3 px-3 text-[#CBD5E1] whitespace-nowrap">
                      {cam.recordingMode === 'continuous'
                        ? 'Uzluksiz'
                        : cam.recordingMode === 'motion'
                        ? 'Harakat'
                        : 'O‘chirilgan'}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`font-medium ${
                          cam.status === 'online' ? 'text-[#4ADE80]' : 'text-[#F87171]'
                        }`}
                      >
                        {cam.status === 'online' ? 'Faol' : 'Signal yo‘q'}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenInLive(cam.id)}
                          className="p-1.5 rounded bg-[#141B26] hover:bg-[#3B82F6] text-[#CBD5E1] hover:text-white transition-colors"
                          title="Jonli oynada ochish"
                          aria-label="Jonli oynada ochish"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleCameraStatus(cam.id)}
                          className="p-1.5 rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1] transition-colors"
                          title={cam.status === 'online' ? 'O‘chirish' : 'Ulash'}
                          aria-label="Holatni almashtirish"
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onConfigureCamera(cam)}
                          className="h-7 px-2 rounded bg-[#162235] hover:bg-[#3B82F6] text-[#93C5FD] hover:text-white text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                          title="To‘liq kamera va tarmoq sozlamalari"
                          aria-label="Sozlash"
                        >
                          <Settings className="w-3 h-3" />
                          Sozlash
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditCamera(cam)}
                          className="p-1.5 rounded bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1] transition-colors cursor-pointer"
                          title="Tez tahrirlash"
                          aria-label="Tez tahrirlash"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {pendingDeleteId === cam.id ? (
                          <div className="inline-flex items-center gap-1 ml-1">
                            <button
                              type="button"
                              onClick={() => {
                                setPendingDeleteId(null);
                                onDeleteCamera(cam.id);
                              }}
                              className="h-7 px-2 rounded bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[11px] font-medium whitespace-nowrap cursor-pointer"
                            >
                              Tasdiqlash
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteId(null)}
                              className="h-7 px-2 rounded bg-[#141B26] text-[#CBD5E1] text-[11px] whitespace-nowrap cursor-pointer"
                            >
                              Bekor
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              if (confirmBeforeDelete) {
                                setPendingDeleteId(cam.id);
                              } else {
                                onDeleteCamera(cam.id);
                              }
                            }}
                            className="p-1.5 rounded bg-[#141B26] hover:bg-[#3C2225] text-[#7D8CA3] hover:text-[#FCA5A5] transition-colors cursor-pointer"
                            title="O‘chirish"
                            aria-label="O‘chirish"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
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
