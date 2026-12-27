import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bookmark,
  FlipHorizontal2,
  FlipVertical2,
  History,
  Minus,
  Moon,
  Plus,
  RotateCcw,
  Settings,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { CameraDevice, PTZPreset, SecurityEvent } from '../types/vms';
import { formatDayLabel, formatSecondOfDay } from '../utils/time';

interface InspectorPanelProps {
  camera: CameraDevice | null;
  networkName: string;
  events: SecurityEvent[];
  onUpdatePtz: (cameraId: string, pan: number, tilt: number, zoom: number) => void;
  onSavePreset: (cameraId: string, label: string) => void;
  onDeletePreset: (cameraId: string, presetId: string) => void;
  onUpdateSettings: (
    cameraId: string,
    patch: Partial<CameraDevice['settings']>
  ) => void;
  onJumpToEvent: (ev: SecurityEvent) => void;
  onJumpToArchive: (camera: CameraDevice) => void;
  onOpenCameraConfig: (camera: CameraDevice) => void;
  onCreateManualAlert: (camera: CameraDevice, note: string) => void;
  onQuickBookmark: (camera: CameraDevice) => void;
}

export function InspectorPanel({
  camera,
  networkName,
  events,
  onUpdatePtz,
  onSavePreset,
  onDeletePreset,
  onUpdateSettings,
  onJumpToEvent,
  onJumpToArchive,
  onOpenCameraConfig,
  onCreateManualAlert,
  onQuickBookmark,
}: InspectorPanelProps) {
  const [presetLabel, setPresetLabel] = useState('');
  const [alertNote, setAlertNote] = useState('');
  const [showAlertInput, setShowAlertInput] = useState(false);

  if (!camera) {
    return (
      <aside className="w-[292px] shrink-0 bg-[#0E131B] border-l border-[#1F2735] p-5 flex items-center justify-center text-center">
        <p className="text-xs text-[#64748B] leading-relaxed">
          Boshqaruv va PTZ sozlamalarini ko‘rish uchun ekrandan kamerani tanlang.
        </p>
      </aside>
    );
  }

  const camEvents = events
    .filter((e) => e.cameraId === camera.id)
    .slice(0, 6);

  const nudge = (dp: number, dt: number) => {
    const nextZoom = Math.max(camera.ptzState.zoom, 1.35);
    const nextPan = Math.max(-1, Math.min(1, camera.ptzState.pan + dp));
    const nextTilt = Math.max(-1, Math.min(1, camera.ptzState.tilt + dt));
    onUpdatePtz(camera.id, nextPan, nextTilt, nextZoom);
  };

  const handlePresetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = presetLabel.trim();
    if (!trimmed) return;
    onSavePreset(camera.id, trimmed);
    setPresetLabel('');
  };

  const handleAlertSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = alertNote.trim() || 'Operator tomonidan nazorat belgisi qo‘yildi';
    onCreateManualAlert(camera, trimmed);
    setAlertNote('');
    setShowAlertInput(false);
  };

  return (
    <aside className="w-[292px] shrink-0 bg-[#0E131B] border-l border-[#1F2735] flex flex-col h-full overflow-y-auto">
      {/* Selected Camera Summary */}
      <div className="p-4 border-b border-[#1A2230]">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-white truncate">{camera.name}</h2>
            <p className="text-[11px] text-[#7D8CA3] mt-0.5 truncate">
              {camera.code} · {networkName}
            </p>
          </div>
          <span
            className={`text-[11px] font-medium shrink-0 ${
              camera.status === 'online' ? 'text-[#4ADE80]' : 'text-[#F87171]'
            }`}
          >
            {camera.status === 'online' ? 'Faol' : 'Signal yo‘q'}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
          <div className="text-[#64748B]">IP manzil</div>
          <div className="text-right font-mono tabular-nums text-[#CBD5E1]">
            {camera.ipAddress}
          </div>
          <div className="text-[#64748B]">O‘lcham</div>
          <div className="text-right font-mono tabular-nums text-[#CBD5E1]">
            {camera.resolution}
          </div>
          <div className="text-[#64748B]">Bitrate / FPS</div>
          <div className="text-right font-mono tabular-nums text-[#CBD5E1]">
            {(camera.bitrateKbps / 1000).toFixed(1)} Mbit/s · {camera.fps}
          </div>
          <div className="text-[#64748B]">Yozuv rejimi</div>
          <div className="text-right text-[#CBD5E1]">
            {camera.recordingMode === 'continuous'
              ? 'Uzluksiz'
              : camera.recordingMode === 'motion'
              ? 'Harakat bo‘yicha'
              : 'O‘chirilgan'}
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpenCameraConfig(camera)}
          className="mt-3 w-full h-8 rounded-md bg-[#162235] hover:bg-[#2563EB] border border-[#243857] text-xs font-medium text-[#93C5FD] hover:text-white inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5" />
          Kamera sozlamalari
        </button>
      </div>

      {/* Digital PTZ Control Pad */}
      <div className="p-4 border-b border-[#1A2230]">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-semibold text-[#CBD5E1]">PTZ va yaqinlashtirish</h3>
          <span className="text-[11px] font-mono tabular-nums text-[#60A5FA]">
            {camera.ptzState.zoom.toFixed(2)}×
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          {/* 4-Way Pad */}
          <div className="grid grid-cols-3 gap-1 w-[112px] shrink-0">
            <div />
            <button
              type="button"
              onClick={() => nudge(0, -0.22)}
              className="h-8 flex items-center justify-center rounded bg-[#161E2B] hover:bg-[#233044] text-[#CBD5E1] transition-colors"
              aria-label="Yuqoriga"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <div />
            <button
              type="button"
              onClick={() => nudge(-0.22, 0)}
              className="h-8 flex items-center justify-center rounded bg-[#161E2B] hover:bg-[#233044] text-[#CBD5E1] transition-colors"
              aria-label="Chapga"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onUpdatePtz(camera.id, 0, 0, 1)}
              className="h-8 flex items-center justify-center rounded bg-[#1C2738] hover:bg-[#3B82F6] text-[#E6ECF5] transition-colors"
              title="Markazga qaytarish"
              aria-label="Markazga qaytarish"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => nudge(0.22, 0)}
              className="h-8 flex items-center justify-center rounded bg-[#161E2B] hover:bg-[#233044] text-[#CBD5E1] transition-colors"
              aria-label="O‘ngga"
            >
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <div />
            <button
              type="button"
              onClick={() => nudge(0, 0.22)}
              className="h-8 flex items-center justify-center rounded bg-[#161E2B] hover:bg-[#233044] text-[#CBD5E1] transition-colors"
              aria-label="Pastga"
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <div />
          </div>

          {/* Zoom Controls */}
          <div className="flex-1 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() =>
                  onUpdatePtz(
                    camera.id,
                    camera.ptzState.pan,
                    camera.ptzState.tilt,
                    Math.max(1, +(camera.ptzState.zoom - 0.25).toFixed(2))
                  )
                }
                className="flex-1 h-8 flex items-center justify-center gap-1 rounded bg-[#161E2B] hover:bg-[#233044] text-xs text-[#CBD5E1] transition-colors"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdatePtz(
                    camera.id,
                    camera.ptzState.pan,
                    camera.ptzState.tilt,
                    Math.min(4, +(camera.ptzState.zoom + 0.25).toFixed(2))
                  )
                }
                className="flex-1 h-8 flex items-center justify-center gap-1 rounded bg-[#161E2B] hover:bg-[#233044] text-xs text-[#CBD5E1] transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="range"
              min={1}
              max={4}
              step={0.05}
              value={camera.ptzState.zoom}
              onChange={(e) =>
                onUpdatePtz(
                  camera.id,
                  camera.ptzState.pan,
                  camera.ptzState.tilt,
                  parseFloat(e.target.value)
                )
              }
              className="w-full vms-slider"
              aria-label="Yaqinlashtirish darajasi"
            />
            <p className="text-[11px] font-mono tabular-nums text-[#64748B]">
              X: {camera.ptzState.pan.toFixed(2)} · Y: {camera.ptzState.tilt.toFixed(2)}
            </p>
          </div>
        </div>

        {/* Presets */}
        <div className="mt-3.5 space-y-1.5">
          {camera.presets.map((preset: PTZPreset) => (
            <div
              key={preset.id}
              className="group flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#131923] hover:bg-[#1B2433] transition-colors"
            >
              <button
                type="button"
                onClick={() => onUpdatePtz(camera.id, preset.pan, preset.tilt, preset.zoom)}
                className="text-xs text-[#CBD5E1] hover:text-white truncate text-left flex-1"
              >
                {preset.label}
              </button>
              <span className="text-[10px] font-mono text-[#64748B] shrink-0">
                {preset.zoom.toFixed(1)}×
              </span>
              <button
                type="button"
                onClick={() => onDeletePreset(camera.id, preset.id)}
                className="text-[#475569] hover:text-[#EF4444] opacity-0 group-hover:opacity-100 transition-opacity"
                aria-label="Nuqtani o‘chirish"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}

          <form onSubmit={handlePresetSubmit} className="flex gap-1.5 pt-1">
            <input
              type="text"
              value={presetLabel}
              onChange={(e) => setPresetLabel(e.target.value)}
              placeholder="Joriy nuqtani saqlash..."
              className="flex-1 min-w-0 px-2 py-1.5 text-[11px] rounded bg-[#141B26] border border-[#222C3C] text-white placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
            />
            <button
              type="submit"
              className="px-2.5 py-1.5 text-[11px] font-medium rounded bg-[#1E293B] hover:bg-[#3B82F6] text-white transition-colors whitespace-nowrap"
            >
              Saqlash
            </button>
          </form>
        </div>
      </div>

      {/* Image Settings */}
      <div className="p-4 border-b border-[#1A2230] space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-[#CBD5E1]">Tasvir sozlamalari</h3>
          <button
            type="button"
            onClick={() =>
              onUpdateSettings(camera.id, {
                brightness: 100,
                contrast: 105,
                nightMode: false,
                grayscale: false,
                flipX: false,
                flipY: false,
              })
            }
            className="text-[11px] text-[#60A5FA] hover:text-[#93C5FD]"
          >
            Tiklash
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#7D8CA3]">Yorug‘lik</span>
            <span className="font-mono tabular-nums text-[#CBD5E1]">
              {camera.settings.brightness}%
            </span>
          </div>
          <input
            type="range"
            min={60}
            max={160}
            value={camera.settings.brightness}
            onChange={(e) =>
              onUpdateSettings(camera.id, { brightness: Number(e.target.value) })
            }
            className="w-full vms-slider"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px]">
            <span className="text-[#7D8CA3]">Kontrast</span>
            <span className="font-mono tabular-nums text-[#CBD5E1]">
              {camera.settings.contrast}%
            </span>
          </div>
          <input
            type="range"
            min={60}
            max={160}
            value={camera.settings.contrast}
            onChange={(e) =>
              onUpdateSettings(camera.id, { contrast: Number(e.target.value) })
            }
            className="w-full vms-slider"
          />
        </div>

        <div className="grid grid-cols-3 gap-1.5 pt-1">
          <button
            type="button"
            onClick={() =>
              onUpdateSettings(camera.id, { nightMode: !camera.settings.nightMode })
            }
            className={`py-1.5 px-2 rounded text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
              camera.settings.nightMode
                ? 'bg-[#16A34A] text-white'
                : 'bg-[#161E2B] text-[#94A3B8] hover:text-white'
            }`}
          >
            <Moon className="w-3 h-3" />
            IQ
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateSettings(camera.id, { flipX: !camera.settings.flipX })
            }
            className={`py-1.5 px-2 rounded text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
              camera.settings.flipX
                ? 'bg-[#3B82F6] text-white'
                : 'bg-[#161E2B] text-[#94A3B8] hover:text-white'
            }`}
            title="Gorizontal aylantirish"
          >
            <FlipHorizontal2 className="w-3 h-3" />
            Oyna
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateSettings(camera.id, { flipY: !camera.settings.flipY })
            }
            className={`py-1.5 px-2 rounded text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
              camera.settings.flipY
                ? 'bg-[#3B82F6] text-white'
                : 'bg-[#161E2B] text-[#94A3B8] hover:text-white'
            }`}
            title="Vertikal aylantirish"
          >
            <FlipVertical2 className="w-3 h-3" />
            Tik
          </button>
        </div>

        <div className="flex flex-wrap gap-3 pt-1 text-[11px]">
          <label className="inline-flex items-center gap-1.5 text-[#94A3B8] cursor-pointer">
            <input
              type="checkbox"
              checked={camera.settings.showMotionZones}
              onChange={(e) =>
                onUpdateSettings(camera.id, { showMotionZones: e.target.checked })
              }
              className="accent-[#3B82F6]"
            />
            Harakat zonalari
          </label>
          <label className="inline-flex items-center gap-1.5 text-[#94A3B8] cursor-pointer">
            <input
              type="checkbox"
              checked={camera.settings.showOsd}
              onChange={(e) =>
                onUpdateSettings(camera.id, { showOsd: e.target.checked })
              }
              className="accent-[#3B82F6]"
            />
            OSD yozuvlar
          </label>
        </div>
      </div>

      {/* Quick Control Actions */}
      <div className="p-4 border-b border-[#1A2230] space-y-2">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onJumpToArchive(camera)}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded bg-[#1E293B] hover:bg-[#3B82F6] text-white transition-colors whitespace-nowrap"
          >
            <History className="w-3.5 h-3.5" />
            Arxivga o‘tish
          </button>
          <button
            type="button"
            onClick={() => onQuickBookmark(camera)}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded bg-[#161E2B] hover:bg-[#233044] text-[#CBD5E1] transition-colors whitespace-nowrap"
          >
            <Bookmark className="w-3.5 h-3.5" />
            Belgilash
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowAlertInput((v) => !v)}
          className="w-full flex items-center justify-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded bg-[#2A1B1D] hover:bg-[#3C2225] text-[#FCA5A5] border border-[#4C2428] transition-colors whitespace-nowrap"
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          Nazorat ogohlantirishi yozish
        </button>

        {showAlertInput && (
          <form onSubmit={handleAlertSubmit} className="space-y-1.5 pt-1">
            <input
              type="text"
              value={alertNote}
              onChange={(e) => setAlertNote(e.target.value)}
              placeholder="Izoh kiriting..."
              autoFocus
              className="w-full px-2.5 py-1.5 text-xs rounded bg-[#141B26] border border-[#2C3748] text-white placeholder-[#64748B] focus:outline-none focus:border-[#EF4444]"
            />
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setShowAlertInput(false)}
                className="px-2.5 py-1 text-[11px] text-[#94A3B8] hover:text-white"
              >
                Bekor
              </button>
              <button
                type="submit"
                className="px-3 py-1 text-[11px] font-medium rounded bg-[#DC2626] hover:bg-[#B91C1C] text-white"
              >
                Qayd etish
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Recent Camera Events */}
      <div className="p-4 flex-1">
        <h3 className="text-xs font-semibold text-[#CBD5E1] mb-2.5">So‘nggi hodisalar</h3>
        {camEvents.length === 0 ? (
          <p className="text-xs text-[#64748B]">Bu kamerada hozircha hodisalar yo‘q.</p>
        ) : (
          <div className="divide-y divide-[#1A2230]">
            {camEvents.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => onJumpToEvent(ev)}
                className="w-full py-2 text-left hover:bg-[#141B26] -mx-1.5 px-1.5 rounded transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span
                    className={`font-medium truncate ${
                      ev.severity === 'critical'
                        ? 'text-[#FCA5A5]'
                        : ev.severity === 'warning'
                        ? 'text-[#FCD34D]'
                        : 'text-[#93C5FD]'
                    }`}
                  >
                    {ev.title}
                  </span>
                  <span className="font-mono tabular-nums text-[#64748B] shrink-0">
                    {formatSecondOfDay(ev.secondOfDay)}
                  </span>
                </div>
                <p className="text-[11px] text-[#7D8CA3] mt-0.5 line-clamp-1">
                  {formatDayLabel(ev.dayOffset)} · {ev.description}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
