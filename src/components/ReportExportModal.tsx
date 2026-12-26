import React, { useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Loader2, X } from 'lucide-react';
import { CameraDevice, NetworkGroup, SecurityEvent, SystemSettings } from '../types/vms';
import {
  buildCameraReportRows,
  CameraReportRow,
  downloadCameraMonitoringExcel,
} from '../utils/excelReport';

interface ReportExportModalProps {
  open: boolean;
  cameras: CameraDevice[];
  networks: NetworkGroup[];
  events: SecurityEvent[];
  settings: SystemSettings;
  onClose: () => void;
  onExported: (filename: string) => void;
}

const STATUS_CLASS: Record<CameraReportRow['statusKey'], string> = {
  online: 'bg-[#12321F] text-[#86EFAC]',
  degraded: 'bg-[#33270D] text-[#FCD34D]',
  locked: 'bg-[#142544] text-[#93C5FD]',
  offline: 'bg-[#381619] text-[#FCA5A5]',
};

export function ReportExportModal({
  open,
  cameras,
  networks,
  events,
  settings,
  onClose,
  onExported,
}: ReportExportModalProps) {
  const [operatorName, setOperatorName] = useState(
    settings.operatorName || 'Navbatchi operator'
  );
  const [networkFilter, setNetworkFilter] = useState('all');
  const [includeNetworksSheet, setIncludeNetworksSheet] = useState(
    settings.excelIncludeNetworksSheet
  );
  const [customNotes, setCustomNotes] = useState<Record<string, string>>({});
  const [exporting, setExporting] = useState(false);

  const safeNetworkFilter =
    networkFilter === 'all' || networks.some((n) => n.id === networkFilter)
      ? networkFilter
      : 'all';

  const filteredCameras = useMemo(() => {
    if (safeNetworkFilter === 'all') return cameras;
    return cameras.filter((c) => c.networkId === safeNetworkFilter);
  }, [cameras, safeNetworkFilter]);

  const rows = useMemo(() => {
    const base = buildCameraReportRows(filteredCameras, networks, events);
    return base.map((r) => ({
      ...r,
      note: customNotes[r.cameraId] !== undefined ? customNotes[r.cameraId] : r.note,
    }));
  }, [filteredCameras, networks, events, customNotes]);

  useEffect(() => {
    if (!open) return;
    setCustomNotes({});
    setNetworkFilter('all');
    setOperatorName(settings.operatorName || 'Navbatchi operator');
    setIncludeNetworksSheet(settings.excelIncludeNetworksSheet);
  }, [open, settings.operatorName, settings.excelIncludeNetworksSheet]);

  if (!open) return null;

  const scopeLabel =
    safeNetworkFilter === 'all'
      ? 'Barcha tarmoqlar'
      : networks.find((n) => n.id === safeNetworkFilter)?.name ?? 'Tanlangan tarmoq';

  const handleDownload = async () => {
    setExporting(true);
    try {
      const filename = await downloadCameraMonitoringExcel({
        rows,
        networks:
          safeNetworkFilter === 'all'
            ? networks
            : networks.filter((n) => n.id === safeNetworkFilter),
        cameras: filteredCameras,
        operatorName,
        organizationName: settings.organizationName,
        reportScopeLabel: scopeLabel,
        includeNetworksSheet,
      });
      onExported(filename);
      onClose();
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-[#101620] border border-[#243044] rounded-lg shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="excel-report-title"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#1D2635] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-[#12321F] border border-[#1E5634] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4 text-[#4ADE80]" />
            </div>
            <div className="min-w-0">
              <h2 id="excel-report-title" className="text-sm font-semibold text-white truncate">
                Excel nazorat hisobotini yuklab olish (.xlsx)
              </h2>
              <p className="text-xs text-[#7D8CA3] truncate">
                Yuklab olishdan oldin har bir kamera izohini ko‘rib chiqishingiz yoki tahrirlashingiz mumkin
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#7D8CA3] hover:text-white transition-colors shrink-0"
            aria-label="Yopish"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Controls */}
        <div className="px-5 py-3 bg-[#0C1119] border-b border-[#1A2230] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-[#94A3B8] mb-1 font-medium">
              Mas’ul operator
            </label>
            <input
              type="text"
              value={operatorName}
              onChange={(e) => setOperatorName(e.target.value)}
              placeholder="Ism-familiya"
              className="w-full h-8 px-3 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
            />
          </div>
          <div>
            <label className="block text-[#94A3B8] mb-1 font-medium">
              Hisobot qamrovi (tarmoq)
            </label>
            <select
              value={safeNetworkFilter}
              onChange={(e) => setNetworkFilter(e.target.value)}
              className="w-full h-8 px-3 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
            >
              <option value="all">Barcha tarmoqlar ({cameras.length} kamera)</option>
              {networks.map((n) => {
                const count = cameras.filter((c) => c.networkId === n.id).length;
                return (
                  <option key={n.id} value={n.id}>
                    {n.name} ({count})
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* Editable Preview Table */}
        <div className="flex-1 overflow-auto px-5 py-3">
          {rows.length === 0 ? (
            <div className="py-12 text-center text-xs text-[#64748B]">
              Tanlangan tarmoqda kameralar topilmadi.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E2633] text-[11px] font-medium text-[#7D8CA3]">
                  <th className="py-2 pr-3 w-48">Kamera nomi</th>
                  <th className="py-2 px-2 w-32">IP manzil</th>
                  <th className="py-2 px-2 w-36">Joriy holat</th>
                  <th className="py-2 pl-2">Holat yuzasidan qisqacha izoh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#171F2C]">
                {rows.map((r) => (
                  <tr key={r.cameraId}>
                    <td className="py-2.5 pr-3 align-top">
                      <div className="font-medium text-white">{r.name}</div>
                      <div className="text-[11px] text-[#64748B] truncate">
                        {r.code} · {r.networkName}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 font-mono tabular-nums text-[#CBD5E1] align-top whitespace-nowrap">
                      {r.ipAddress}
                    </td>
                    <td className="py-2.5 px-2 align-top whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                          STATUS_CLASS[r.statusKey]
                        }`}
                      >
                        {r.statusLabel}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 align-top">
                      <textarea
                        rows={2}
                        value={r.note}
                        onChange={(e) =>
                          setCustomNotes((prev) => ({
                            ...prev,
                            [r.cameraId]: e.target.value,
                          }))
                        }
                        className="w-full px-2.5 py-1.5 text-xs rounded bg-[#141B26] border border-[#222C3C] text-[#E6ECF5] focus:outline-none focus:border-[#3B82F6] resize-y"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#1D2635] flex flex-wrap items-center justify-between gap-3 text-xs">
          <label className="inline-flex items-center gap-2 text-[#94A3B8] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeNetworksSheet}
              onChange={(e) => setIncludeNetworksSheet(e.target.checked)}
              className="rounded border-[#334155] bg-[#141B26] accent-[#16A34A]"
            />
            <span>«Tarmoqlar xulosasi» varag‘ini ham qo‘shish</span>
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md text-[#94A3B8] hover:text-white transition-colors"
            >
              Bekor qilish
            </button>
            <button
              type="button"
              disabled={exporting || rows.length === 0}
              onClick={handleDownload}
              className="px-4 py-2 rounded-md bg-[#16A34A] hover:bg-[#15803D] disabled:opacity-60 text-white font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {exporting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
              {exporting ? 'Tayyorlanmoqda...' : 'Excelga yuklab olish (.xlsx)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
