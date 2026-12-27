import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  Database,
  Download,
  FileSpreadsheet,
  RotateCcw,
  Server,
  Shield,
  Sliders,
  Sparkles,
  Upload,
  User,
  Volume2,
} from 'lucide-react';
import {
  AiStatusResponse,
  AuthUser,
  CameraDevice,
  GridLayout,
  NetworkGroup,
  RecordingMode,
  SavedViewPreset,
  SecurityEvent,
  SystemSettings,
} from '../types/vms';
import { DEFAULT_SETTINGS } from '../utils/storage';
import { playAlertChime } from '../utils/sound';
import { AiSettingsPanel } from './AiSettingsPanel';
import { GatewayAndExePanel, UsersSettingsPanel } from './ProductionSettingsTabs';

export type SettingsSection =
  | 'general'
  | 'cameras'
  | 'network'
  | 'ai'
  | 'reports'
  | 'users'
  | 'gateway'
  | 'data';

interface SettingsViewProps {
  settings: SystemSettings;
  cameras: CameraDevice[];
  networks: NetworkGroup[];
  events: SecurityEvent[];
  savedViews: SavedViewPreset[];
  initialSection?: SettingsSection;
  aiStatus?: AiStatusResponse | null;
  onAiStatusChange?: (status: AiStatusResponse) => void;
  onUpdateSettings: (patch: Partial<SystemSettings>) => void;
  onApplyDefaultsToAllCameras: () => void;
  onPingAllNetworks: () => void;
  onOpenExcelReport: () => void;
  onExportBackup: () => void;
  onImportBackupFile: (file: File) => void;
  onFactoryReset: () => void;
  onBackHome: () => void;
  currentUser: AuthUser;
  onNotify: (text: string, kind?: 'info' | 'success' | 'warning') => void;
  onLogout: () => void;
}

const SECTION_TABS: Array<{
  id: SettingsSection;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'general',
    label: 'Umumiy va operator',
    description: 'Ism, tashkilot va boshlang‘ich sahifa',
    icon: User,
  },
  {
    id: 'cameras',
    label: 'Kameralar va ko‘rinish',
    description: 'Standart oyna, yozuv va OSD parametrlari',
    icon: Camera,
  },
  {
    id: 'network',
    label: 'Tarmoq va monitoring',
    description: 'Avtomatik ping va tekshiruv oralig‘i',
    icon: Activity,
  },
  {
    id: 'ai',
    label: 'AI boshqaruvi',
    description: 'API kalitlar, model va limitlar',
    icon: Sparkles,
  },
  {
    id: 'reports',
    label: 'Hisobot va xavfsizlik',
    description: 'Excel eksport, tasdiqlash va ovoz',
    icon: FileSpreadsheet,
  },
  {
    id: 'users',
    label: 'Foydalanuvchilar',
    description: 'Admin / Operator kirish va rollar',
    icon: Shield,
  },
  {
    id: 'gateway',
    label: 'RTSP / NVR va .exe',
    description: 'go2rtc, D:\\KozguVMS_Kritik va Windows',
    icon: Server,
  },
  {
    id: 'data',
    label: 'Ma’lumotlar va zaxira',
    description: 'JSON eksport, tiklash va tozalash',
    icon: Database,
  },
];

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="py-3.5 flex items-center justify-between gap-4 border-b border-[#18212F] last:border-b-0">
      <div className="min-w-0">
        <div className="text-sm font-medium text-[#E6ECF5]">{label}</div>
        <div className="text-xs text-[#7D8CA3] mt-0.5">{hint}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
          checked ? 'bg-[#3B82F6]' : 'bg-[#222C3C]'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform duration-150 ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

export function SettingsView({
  settings,
  cameras,
  networks,
  events,
  savedViews,
  initialSection,
  aiStatus,
  onAiStatusChange,
  onUpdateSettings,
  onApplyDefaultsToAllCameras,
  onPingAllNetworks,
  onOpenExcelReport,
  onExportBackup,
  onImportBackupFile,
  onFactoryReset,
  onBackHome,
  currentUser,
  onNotify,
  onLogout,
}: SettingsViewProps) {
  const [section, setSection] = useState<SettingsSection>(initialSection ?? 'general');
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialSection) {
      setSection(initialSection);
      setConfirmReset(false);
    }
  }, [initialSection]);

  const handleResetDefaultsOnly = () => {
    onUpdateSettings({ ...DEFAULT_SETTINGS });
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#0A0D12] overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-6 py-4 border-b border-[#1A2230] flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-[#7D8CA3] mb-1">
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1 hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Bosh sahifa
            </button>
            <span aria-hidden="true">/</span>
            <span className="text-[#CBD5E1]">Sozlamalar</span>
          </div>
          <h1 className="text-lg font-semibold text-white">Tizim sozlamalari</h1>
          <p className="text-xs text-[#7D8CA3] mt-0.5">
            Operator, kameralar, monitoring, Excel hisobot va zaxira nusxa boshqaruvi
          </p>
        </div>

        <div className="flex items-center gap-3 text-xs text-[#7D8CA3] shrink-0">
          <span className="inline-flex items-center gap-1.5 text-[#4ADE80]">
            <Check className="w-3.5 h-3.5" />
            Avtomatik saqlanmoqda
          </span>
          <button
            type="button"
            onClick={handleResetDefaultsOnly}
            className="h-8 px-3 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#222C3C] text-[#CBD5E1] hover:text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Standart qiymatlar
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6 items-start">
          {/* Sub-navigation */}
          <nav
            className="flex lg:flex-col gap-1 overflow-x-auto pb-1 lg:pb-0 lg:sticky lg:top-0"
            aria-label="Sozlamalar bo‘limlari"
          >
            {SECTION_TABS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id);
                    setConfirmReset(false);
                  }}
                  className={`text-left px-3.5 py-2.5 rounded-md border transition-colors shrink-0 lg:w-full cursor-pointer ${
                    active
                      ? 'bg-[#131C2B] border-[#3B82F6]/50 text-white'
                      : 'bg-transparent border-transparent text-[#8C9BB0] hover:bg-[#101620] hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5 text-sm font-medium whitespace-nowrap">
                    <Icon className={`w-4 h-4 ${active ? 'text-[#60A5FA]' : 'text-[#64748B]'}`} />
                    {item.label}
                  </div>
                  <div className="hidden lg:block text-[11px] text-[#64748B] mt-0.5 pl-6">
                    {item.description}
                  </div>
                </button>
              );
            })}
          </nav>

          {/* Active Section Panel */}
          <div className="bg-[#101620] border border-[#1E2837] rounded-lg p-5 sm:p-6 space-y-6">
            {section === 'general' && (
              <>
                <div className="pb-4 border-b border-[#1A2332]">
                  <h2 className="text-base font-semibold text-white">Umumiy va operator</h2>
                  <p className="text-xs text-[#7D8CA3] mt-1">
                    Bu ma’lumotlar bosh sahifa va Excel nazorat hisobotlarida avtomatik ishlatiladi.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="set-operator"
                      className="block text-xs font-medium text-[#94A3B8] mb-1.5"
                    >
                      Mas’ul operator ismi
                    </label>
                    <input
                      id="set-operator"
                      type="text"
                      value={settings.operatorName}
                      onChange={(e) => onUpdateSettings({ operatorName: e.target.value })}
                      placeholder="Ism-familiya"
                      className="w-full h-9 px-3 text-sm rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="set-org"
                      className="block text-xs font-medium text-[#94A3B8] mb-1.5"
                    >
                      Obyekt yoki tashkilot nomi
                    </label>
                    <input
                      id="set-org"
                      type="text"
                      value={settings.organizationName}
                      onChange={(e) => onUpdateSettings({ organizationName: e.target.value })}
                      placeholder="Masalan: Markaziy monitoring xonasi"
                      className="w-full h-9 px-3 text-sm rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#18212F]">
                  <div>
                    <label
                      htmlFor="set-start-page"
                      className="block text-xs font-medium text-[#94A3B8] mb-1.5"
                    >
                      Dastur ochilgandagi boshlang‘ich sahifa
                    </label>
                    <select
                      id="set-start-page"
                      value={settings.startPage}
                      onChange={(e) =>
                        onUpdateSettings({
                          startPage: e.target.value as 'home' | 'live',
                        })
                      }
                      className="w-full h-9 px-3 text-sm rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
                    >
                      <option value="home">Bosh sahifa (bo‘limlar menyusi)</option>
                      <option value="live">To‘g‘ridan-to‘g‘ri Jonli ko‘rish</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="set-date-fmt"
                      className="block text-xs font-medium text-[#94A3B8] mb-1.5"
                    >
                      Sana ko‘rinish formati
                    </label>
                    <select
                      id="set-date-fmt"
                      value={settings.dateFormat}
                      onChange={(e) =>
                        onUpdateSettings({
                          dateFormat: e.target.value as 'uz-long' | 'iso',
                        })
                      }
                      className="w-full h-9 px-3 text-sm rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
                    >
                      <option value="uz-long">O‘zbekcha (26-dekabr, 2026)</option>
                      <option value="iso">Raqamli (2026-12-26)</option>
                    </select>
                  </div>
                </div>
              </>
            )}

            {section === 'cameras' && (
              <>
                <div className="pb-4 border-b border-[#1A2332] flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-white">Kameralar va ko‘rinish</h2>
                    <p className="text-xs text-[#7D8CA3] mt-1">
                      Yangi qo‘shilgan kameralar va jonli ko‘rish matritsasi uchun standart qiymatlar.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onApplyDefaultsToAllCameras}
                    className="h-8 px-3 rounded-md bg-[#1B2A42] hover:bg-[#3B82F6] text-[#93C5FD] hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    Barcha kameralarga qo‘llash
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="set-layout"
                      className="block text-xs font-medium text-[#94A3B8] mb-1.5"
                    >
                      Standart ekran rejimi
                    </label>
                    <select
                      id="set-layout"
                      value={settings.defaultLayout}
                      onChange={(e) =>
                        onUpdateSettings({ defaultLayout: e.target.value as GridLayout })
                      }
                      className="w-full h-9 px-3 text-sm rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
                    >
                      <option value="1x1">1×1 (Yakka ekran)</option>
                      <option value="2x2">2×2 (4 ta kamera)</option>
                      <option value="3x3">3×3 (9 ta kamera)</option>
                      <option value="1+5">1+5 (Asosiy + yon)</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="set-rec"
                      className="block text-xs font-medium text-[#94A3B8] mb-1.5"
                    >
                      Standart yozuv rejimi
                    </label>
                    <select
                      id="set-rec"
                      value={settings.defaultRecordingMode}
                      onChange={(e) =>
                        onUpdateSettings({
                          defaultRecordingMode: e.target.value as RecordingMode,
                        })
                      }
                      className="w-full h-9 px-3 text-sm rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
                    >
                      <option value="continuous">Uzluksiz yozuv</option>
                      <option value="motion">Harakat bo‘yicha</option>
                      <option value="off">O‘chirilgan</option>
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="set-ret"
                      className="block text-xs font-medium text-[#94A3B8] mb-1.5"
                    >
                      Arxiv saqlash muddati (kun)
                    </label>
                    <input
                      id="set-ret"
                      type="number"
                      min={1}
                      max={365}
                      value={settings.defaultRetentionDays}
                      onChange={(e) =>
                        onUpdateSettings({
                          defaultRetentionDays: Math.max(
                            1,
                            Math.min(365, Number(e.target.value) || 30)
                          ),
                        })
                      }
                      className="w-full h-9 px-3 text-sm font-mono tabular-nums rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-[#18212F]">
                  <ToggleRow
                    label="OSD ma’lumotlarini ko‘rsatish"
                    hint="Kamera tasvirida nomi, kodi va vaqt yorlig‘ini aks ettirish"
                    checked={settings.defaultShowOsd}
                    onChange={(next) => onUpdateSettings({ defaultShowOsd: next })}
                  />
                  <ToggleRow
                    label="Harakat zonalarini ko‘rsatish"
                    hint="Kameralardagi belgilangan nazorat sohalarini tasvir ustida chiqarish"
                    checked={settings.defaultShowMotionZones}
                    onChange={(next) => onUpdateSettings({ defaultShowMotionZones: next })}
                  />
                </div>
              </>
            )}

            {section === 'network' && (
              <>
                <div className="pb-4 border-b border-[#1A2332] flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-white">Tarmoq va monitoring</h2>
                    <p className="text-xs text-[#7D8CA3] mt-1">
                      Fonda tarmoq holatini avtomatik yangilash oralig‘ini boshqaring.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onPingAllNetworks}
                    className="h-8 px-3 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#222C3C] text-[#E6ECF5] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Activity className="w-3.5 h-3.5 text-[#60A5FA]" />
                    Hozir hammasini tekshirish
                  </button>
                </div>

                <ToggleRow
                  label="Avtomatik ping monitoring"
                  hint="Yoqilganda tarmoq kechikishi va tarmoqli kengligi ko‘rsatkichlari muntazam yangilanadi"
                  checked={settings.autoPingEnabled}
                  onChange={(next) => onUpdateSettings({ autoPingEnabled: next })}
                />

                <div className="pt-2">
                  <label className="block text-xs font-medium text-[#94A3B8] mb-2">
                    Tekshirish oralig‘i
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {[3, 5, 10, 30].map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        disabled={!settings.autoPingEnabled}
                        onClick={() => onUpdateSettings({ pingIntervalSec: sec })}
                        className={`h-9 px-4 rounded-md text-xs font-mono tabular-nums border transition-colors cursor-pointer disabled:opacity-40 ${
                          settings.pingIntervalSec === sec
                            ? 'bg-[#3B82F6] border-[#3B82F6] text-white font-medium'
                            : 'bg-[#141B26] border-[#222C3C] text-[#CBD5E1] hover:border-[#3B82F6]/60'
                        }`}
                      >
                        {sec} soniya
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-[#18212F]">
                  <div className="text-xs font-medium text-[#94A3B8] mb-2">
                    Ro‘yxatdagi tarmoqlar ({networks.length} ta)
                  </div>
                  <div className="divide-y divide-[#18212F] text-xs">
                    {networks.map((net) => {
                      const camCount = cameras.filter((c) => c.networkId === net.id).length;
                      return (
                        <div
                          key={net.id}
                          className="py-2.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-[#E6ECF5] font-medium truncate">{net.name}</div>
                            <div className="text-[#64748B] font-mono truncate">
                              {net.subnet} · {camCount} kamera
                            </div>
                          </div>
                          <div className="font-mono tabular-nums text-[#94A3B8] whitespace-nowrap">
                            {net.connectionStatus === 'disconnected'
                              ? 'Uzilgan'
                              : net.isProtected && !net.isUnlocked
                              ? 'Qulflangan'
                              : `${net.latencyMs} ms`}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {section === 'reports' && (
              <>
                <div className="pb-4 border-b border-[#1A2332] flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-white">Hisobot va xavfsizlik</h2>
                    <p className="text-xs text-[#7D8CA3] mt-1">
                      Excel nazorat hisoboti tarkibi va operator ehtiyot choralari.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenExcelReport}
                    className="h-8 px-3 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Excel oynasini ochish
                  </button>
                </div>

                <div>
                  <ToggleRow
                    label="«Tarmoqlar xulosasi» varag‘ini qo‘shish"
                    hint="Excel (.xlsx) fayliga kameralar ro‘yxatidan tashqari alohida tarmoqlar jadvalini kiritadi"
                    checked={settings.excelIncludeNetworksSheet}
                    onChange={(next) =>
                      onUpdateSettings({ excelIncludeNetworksSheet: next })
                    }
                  />
                  <ToggleRow
                    label="O‘chirishdan oldin tasdiqlash so‘rash"
                    hint="Kamera o‘chirilayotganda tasodifiy xatolik oldini olish uchun ikkinchi bosishni talab qiladi"
                    checked={settings.confirmBeforeDelete}
                    onChange={(next) => onUpdateSettings({ confirmBeforeDelete: next })}
                  />
                  <div className="py-3.5 flex items-center justify-between gap-4 border-b border-[#18212F]">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#E6ECF5]">
                        Ogohlantirish ovozi
                      </div>
                      <div className="text-xs text-[#7D8CA3] mt-0.5">
                        Yangi qo‘lda qo‘shilgan ogohlantirishda qisqa ovozli signal chiqarish
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      <button
                        type="button"
                        onClick={playAlertChime}
                        className="h-8 px-2.5 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#222C3C] text-[#CBD5E1] text-xs inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        Sinash
                      </button>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={settings.soundAlertsEnabled}
                        onClick={() =>
                          onUpdateSettings({
                            soundAlertsEnabled: !settings.soundAlertsEnabled,
                          })
                        }
                        className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer ${
                          settings.soundAlertsEnabled ? 'bg-[#3B82F6]' : 'bg-[#222C3C]'
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform duration-150 ${
                            settings.soundAlertsEnabled ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}

            {section === 'data' && (
              <>
                <div className="pb-4 border-b border-[#1A2332]">
                  <h2 className="text-base font-semibold text-white">Ma’lumotlar va zaxira</h2>
                  <p className="text-xs text-[#7D8CA3] mt-1">
                    Barcha sozlamalar brauzer xotirasida saqlanadi. Kerak bo‘lsa JSON zaxira nusxa
                    olishingiz yoki qayta tiklashingiz mumkin.
                  </p>
                </div>

                {/* Real Counts */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-[#18212F]">
                  <div>
                    <div className="text-xs text-[#7D8CA3]">Kameralar</div>
                    <div className="text-xl font-semibold font-mono tabular-nums text-white mt-0.5">
                      {cameras.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#7D8CA3]">Tarmoqlar</div>
                    <div className="text-xl font-semibold font-mono tabular-nums text-white mt-0.5">
                      {networks.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#7D8CA3]">Hodisalar</div>
                    <div className="text-xl font-semibold font-mono tabular-nums text-white mt-0.5">
                      {events.length}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-[#7D8CA3]">Saqlangan ko‘rinishlar</div>
                    <div className="text-xl font-semibold font-mono tabular-nums text-white mt-0.5">
                      {savedViews.length}
                    </div>
                  </div>
                </div>

                {/* Backup & Restore Actions */}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onExportBackup}
                    className="h-9 px-4 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    JSON zaxira nusxa yuklab olish
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) onImportBackupFile(file);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="h-9 px-4 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#243044] text-[#E6ECF5] text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    Zaxira fayldan tiklash
                  </button>
                </div>

                {/* Danger Reset Zone */}
                <div className="pt-5 border-t border-[#18212F]">
                  <div className="p-4 rounded-md bg-[#1A1315] border border-[#422328] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-[#FCA5A5] shrink-0 mt-0.5" />
                      <div>
                        <div className="text-sm font-medium text-[#FCA5A5]">
                          Tizimni boshlang‘ich holatga qaytarish
                        </div>
                        <div className="text-xs text-[#C7A0A6] mt-0.5">
                          Barcha o‘zgarishlar o‘chiriladi va namunaviy kameralar, tarmoqlar hamda
                          standart sozlamalar qayta tiklanadi.
                        </div>
                      </div>
                    </div>

                    {!confirmReset ? (
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className="h-8 px-3.5 rounded-md bg-[#381619] hover:bg-[#4A1C21] border border-[#61282F] text-[#FCA5A5] text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Qayta tiklash
                      </button>
                    ) : (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmReset(false)}
                          className="h-8 px-3 rounded-md bg-[#141B26] text-[#CBD5E1] text-xs cursor-pointer"
                        >
                          Bekor
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmReset(false);
                            onFactoryReset();
                          }}
                          className="h-8 px-3.5 rounded-md bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                        >
                          Ha, hammasini tiklash
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {section === 'ai' && (
              <AiSettingsPanel
                initialStatus={aiStatus}
                onStatusChange={onAiStatusChange}
                onNotify={onNotify}
              />
            )}

            {section === 'users' && (
              <UsersSettingsPanel
                currentUser={currentUser}
                onNotify={onNotify}
                onLogout={onLogout}
              />
            )}

            {section === 'gateway' && (
              <GatewayAndExePanel currentUser={currentUser} onNotify={onNotify} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
