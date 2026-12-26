import React, { useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Download,
  FileSpreadsheet,
  History,
  Search,
  Trash2,
  Bookmark,
  AlertTriangle,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { CameraDevice, EventSeverity, NetworkGroup, SecurityEvent } from '../types/vms';
import {
  exportEventsToCsv,
  formatDayLabel,
  formatSecondOfDay,
} from '../utils/time';

interface EventsViewProps {
  events: SecurityEvent[];
  cameras: CameraDevice[];
  networks: NetworkGroup[];
  onJumpToEvent: (ev: SecurityEvent) => void;
  onToggleAck: (eventId: string) => void;
  onAcknowledgeAll: () => void;
  onDeleteEvent: (eventId: string) => void;
  onOpenExcelReport: () => void;
}

export function EventsView({
  events,
  cameras,
  networks,
  onJumpToEvent,
  onToggleAck,
  onAcknowledgeAll,
  onDeleteEvent,
  onOpenExcelReport,
}: EventsViewProps) {
  const [query, setQuery] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | EventSeverity>('all');
  const [networkFilter, setNetworkFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unread' | 'bookmark'>('all');

  const camMap = useMemo(() => new Map(cameras.map((c) => [c.id, c])), [cameras]);
  const netMap = useMemo(() => new Map(networks.map((n) => [n.id, n])), [networks]);

  const safeNetworkFilter =
    networkFilter === 'all' || netMap.has(networkFilter) ? networkFilter : 'all';

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return [...events]
      .sort((a, b) => {
        if (a.dayOffset !== b.dayOffset) return a.dayOffset - b.dayOffset;
        return b.secondOfDay - a.secondOfDay;
      })
      .filter((ev) => {
        const cam = camMap.get(ev.cameraId);
        if (severityFilter !== 'all' && ev.severity !== severityFilter) return false;
        if (safeNetworkFilter !== 'all' && cam?.networkId !== safeNetworkFilter) return false;
        if (statusFilter === 'unread' && ev.acknowledged) return false;
        if (statusFilter === 'bookmark' && !ev.isBookmark) return false;
        if (!q) return true;
        return (
          ev.title.toLowerCase().includes(q) ||
          ev.description.toLowerCase().includes(q) ||
          (cam?.name.toLowerCase().includes(q) ?? false) ||
          (cam?.code.toLowerCase().includes(q) ?? false)
        );
      });
  }, [events, camMap, query, severityFilter, safeNetworkFilter, statusFilter]);

  const unreadCount = events.filter((e) => !e.acknowledged).length;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#0A0D12] overflow-hidden">
      {/* Toolbar */}
      <div className="shrink-0 px-6 py-4 border-b border-[#1A2230] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-white">Hodisalar va belgilar jurnali</h1>
          <p className="text-xs text-[#7D8CA3] mt-0.5 font-mono tabular-nums">
            Jami {events.length} yozuv · Ko‘rilmagan: {unreadCount}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Hodisa yoki kamera..."
              className="h-8 pl-8 pr-3 text-xs rounded-md bg-[#141B26] border border-[#222C3C] text-white placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6] w-52"
            />
          </div>

          <select
            value={safeNetworkFilter}
            onChange={(e) => setNetworkFilter(e.target.value)}
            aria-label="Tarmoq filtri"
            className="h-8 px-2.5 text-xs rounded-md bg-[#141B26] border border-[#222C3C] text-[#E2E8F0] focus:outline-none focus:border-[#3B82F6]"
          >
            <option value="all">Barcha tarmoqlar</option>
            {networks.map((n) => (
              <option key={n.id} value={n.id}>
                {n.name}
              </option>
            ))}
          </select>

          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value as 'all' | EventSeverity)}
            aria-label="Daraja filtri"
            className="h-8 px-2.5 text-xs rounded-md bg-[#141B26] border border-[#222C3C] text-[#E2E8F0] focus:outline-none focus:border-[#3B82F6]"
          >
            <option value="all">Barcha darajalar</option>
            <option value="critical">Kritik</option>
            <option value="warning">Ogohlantirish</option>
            <option value="info">Ma’lumot</option>
          </select>

          <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#141B26] border border-[#222C3C]">
            {(
              [
                ['all', 'Hammasi'],
                ['unread', 'Yangi'],
                ['bookmark', 'Belgilar'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                  statusFilter === val
                    ? 'bg-[#3B82F6] text-white font-medium'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={onAcknowledgeAll}
              className="h-8 px-3 text-xs font-medium rounded-md bg-[#141B26] hover:bg-[#1F2A3C] text-[#CBD5E1] border border-[#222C3C] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Barchasini tasdiqlash
            </button>
          )}

          <button
            type="button"
            onClick={onOpenExcelReport}
            className="h-8 px-3 text-xs font-medium rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel hisobot
          </button>

          <button
            type="button"
            onClick={() => exportEventsToCsv(filtered, cameras, networks)}
            className="h-8 px-3 text-xs font-medium rounded-md bg-[#1E293B] hover:bg-[#3B82F6] text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            CSV eksport
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto px-6 py-4">
        {filtered.length === 0 ? (
          <div className="h-64 flex flex-col items-center justify-center text-center border border-dashed border-[#243044] rounded-md">
            <p className="text-sm font-medium text-[#CBD5E1]">Hodisalar topilmadi</p>
            <p className="text-xs text-[#64748B] mt-1">
              Filtrlarni o‘zgartiring yoki qidiruv so‘zini tozalang.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E2633] text-[11px] font-medium text-[#7D8CA3]">
                  <th className="py-2.5 pr-4 w-28">Kadr</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Vaqt</th>
                  <th className="py-2.5 px-3">Kamera va tarmoq</th>
                  <th className="py-2.5 px-3">Hodisa</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Daraja</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Holat</th>
                  <th className="py-2.5 pl-3 text-right whitespace-nowrap">Amallar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171F2C] text-xs">
                {filtered.map((ev) => {
                  const cam = camMap.get(ev.cameraId);
                  const net = cam ? netMap.get(cam.networkId) : undefined;
                  return (
                    <tr
                      key={ev.id}
                      className={`hover:bg-[#121822] transition-colors ${
                        !ev.acknowledged ? 'bg-[#0F1520]' : ''
                      }`}
                    >
                      <td className="py-2.5 pr-4">
                        <button
                          type="button"
                          onClick={() => onJumpToEvent(ev)}
                          className="relative block w-24 aspect-video rounded overflow-hidden bg-[#141B26] border border-[#222C3C] group"
                        >
                          {cam && cam.sourceType === 'simulated' ? (
                            <img
                              src={cam.streamUrl}
                              alt={cam.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-150"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[10px] font-mono text-[#64748B]">
                              {cam?.code ?? 'CAM'}
                            </div>
                          )}
                        </button>
                      </td>

                      <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-[#CBD5E1]">
                        <div>{formatSecondOfDay(ev.secondOfDay)}</div>
                        <div className="text-[11px] font-sans text-[#64748B]">
                          {formatDayLabel(ev.dayOffset)}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 min-w-[160px]">
                        <div className="font-medium text-white">
                          {cam?.name ?? 'Noma’lum kamera'}
                        </div>
                        <div className="text-[11px] text-[#7D8CA3] mt-0.5">
                          {cam?.code ?? '-'} · {net?.name ?? '-'}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 max-w-md">
                        <div className="flex items-center gap-1.5 font-medium text-[#E6ECF5]">
                          {ev.isBookmark && (
                            <Bookmark className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                          )}
                          <span>{ev.title}</span>
                        </div>
                        <p className="text-[11px] text-[#7D8CA3] mt-0.5 line-clamp-1">
                          {ev.description}
                          {ev.clipEndSecond !== undefined && (
                            <span className="ml-1.5 font-mono text-[#60A5FA]">
                              ({formatSecondOfDay(ev.secondOfDay)}–{formatSecondOfDay(ev.clipEndSecond)})
                            </span>
                          )}
                        </p>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {ev.severity === 'critical' ? (
                          <span className="inline-flex items-center gap-1 text-[#FCA5A5] font-medium">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            Kritik
                          </span>
                        ) : ev.severity === 'warning' ? (
                          <span className="inline-flex items-center gap-1 text-[#FCD34D] font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Ogohlantirish
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#93C5FD]">
                            <Info className="w-3.5 h-3.5" />
                            Ma’lumot
                          </span>
                        )}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap text-[#94A3B8]">
                        {ev.acknowledged ? 'Ko‘rilgan' : 'Yangi'}
                      </td>

                      <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onJumpToEvent(ev)}
                            className="px-2.5 py-1.5 rounded bg-[#182231] hover:bg-[#3B82F6] text-white text-[11px] font-medium inline-flex items-center gap-1 transition-colors"
                          >
                            <History className="w-3 h-3" />
                            Ko‘rish
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleAck(ev.id)}
                            className={`p-1.5 rounded transition-colors ${
                              ev.acknowledged
                                ? 'bg-[#15261D] text-[#4ADE80]'
                                : 'bg-[#141B26] hover:bg-[#1F2A3C] text-[#94A3B8]'
                            }`}
                            title={
                              ev.acknowledged
                                ? 'Ko‘rilmagan deb belgilash'
                                : 'Ko‘rildi deb belgilash'
                            }
                            aria-label="Holatni o‘zgartirish"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteEvent(ev.id)}
                            className="p-1.5 rounded bg-[#141B26] hover:bg-[#3C2225] text-[#7D8CA3] hover:text-[#FCA5A5] transition-colors"
                            title="O‘chirish"
                            aria-label="O‘chirish"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
