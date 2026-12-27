import React from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  Camera,
  FileSpreadsheet,
  History,
  MonitorPlay,
  Network,
  Plus,
  Settings,
  Sparkles,
} from 'lucide-react';
import {
  AiStatusResponse,
  AppTab,
  CameraDevice,
  NetworkGroup,
  SecurityEvent,
  SystemSettings,
} from '../types/vms';

interface HomePortalViewProps {
  cameras: CameraDevice[];
  networks: NetworkGroup[];
  events: SecurityEvent[];
  settings: SystemSettings;
  aiStatus?: AiStatusResponse | null;
  onNavigate: (tab: AppTab) => void;
  onOpenAiSettings?: () => void;
  onOpenExcelReport: () => void;
  onAddCamera: () => void;
  onPingAllNetworks: () => void;
}

interface SectionTile {
  id: Exclude<AppTab, 'home'>;
  indexLabel: string;
  title: string;
  description: string;
  meta: string;
  actionLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  imageUrl?: string;
  imageAlt?: string;
  accentText?: string;
}

export function HomePortalView({
  cameras,
  networks,
  events,
  settings,
  aiStatus,
  onNavigate,
  onOpenAiSettings,
  onOpenExcelReport,
  onAddCamera,
  onPingAllNetworks,
}: HomePortalViewProps) {
  const onlineCameras = cameras.filter((c) => c.status === 'online').length;
  const offlineCameras = cameras.length - onlineCameras;
  const connectedNetworks = networks.filter((n) => n.connectionStatus === 'connected').length;
  const lockedNetworks = networks.filter((n) => n.isProtected && !n.isUnlocked).length;
  const degradedNetworks = networks.filter((n) => n.connectionStatus === 'degraded').length;
  const unreadEvents = events.filter((e) => !e.acknowledged).length;
  const bookmarkCount = events.filter((e) => e.isBookmark).length;
  const recordingCount = cameras.filter(
    (c) => c.status === 'online' && c.recordingMode !== 'off'
  ).length;

  const sections: SectionTile[] = [
    {
      id: 'live',
      indexLabel: '01',
      title: 'Jonli ko‘rish',
      description:
        'Bir nechta tarmoq kameralarini yagona oynada kuzating, tezkor orqaga qaytaring va PTZ boshqaruvidan foydalaning.',
      meta: `${onlineCameras} faol · ${offlineCameras} signal yo‘q · ${settings.defaultLayout} oyna`,
      actionLabel: 'Bo‘limni ochish',
      icon: MonitorPlay,
      imageUrl: '/src/assets/images/cam_main_entrance_1798011909134.jpg',
      imageAlt: 'Asosiy kirish kamerasi jonli ko‘rinishi',
    },
    {
      id: 'playback',
      indexLabel: '02',
      title: 'Arxiv va AI qidiruv',
      description:
        'Sinxronlashtirilgan 24 soatlik vaqt shkalasi, kesim belgilash va tavsif bo‘yicha kadr qidiruvi.',
      meta: `${recordingCount} yozuv faol · ${bookmarkCount} belgi`,
      actionLabel: 'Arxivga o‘tish',
      icon: History,
      imageUrl: '/src/assets/images/cam_parking_lot_1798011907344.jpg',
      imageAlt: 'Avtoturargoh arxiv yozuvi',
    },
    {
      id: 'events',
      indexLabel: '03',
      title: 'Hodisalar jurnali',
      description:
        'Harakat, ogohlantirish va operator belgilarini ko‘rish, tasdiqlash hamda CSV formatda yuklash.',
      meta:
        unreadEvents > 0
          ? `${unreadEvents} ko‘rilmagan · jami ${events.length} yozuv`
          : `Barchasi ko‘rilgan · jami ${events.length} yozuv`,
      actionLabel: 'Jurnalni ochish',
      icon: Bell,
      accentText: unreadEvents > 0 ? 'text-[#FCD34D]' : undefined,
    },
    {
      id: 'cameras',
      indexLabel: '04',
      title: 'Kameralar boshqaruvi',
      description:
        'Kameralarni qo‘shish, tahrirlash, IP manzil va yozuv rejimlarini sozlash, holatni almashtirish.',
      meta: `${cameras.length} kamera · ${recordingCount} yozuvda`,
      actionLabel: 'Kameralarni boshqarish',
      icon: Camera,
    },
    {
      id: 'networks',
      indexLabel: '05',
      title: 'Tarmoqlar nazorati',
      description:
        'Tarmoqlarning ping kechikishi, ulanish sifati, login bilan himoyalangan zonalar va skanerlash.',
      meta: [
        `${connectedNetworks} ulangan`,
        degradedNetworks > 0 ? `${degradedNetworks} sekin` : null,
        lockedNetworks > 0 ? `${lockedNetworks} qulflangan` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      actionLabel: 'Tarmoqlarni ko‘rish',
      icon: Network,
    },
    {
      id: 'settings',
      indexLabel: '06',
      title: 'Sozlamalar',
      description:
        'Operator ma’lumotlari, standart oyna va OSD sozlamalari, Excel hisobot hamda zaxira nusxa.',
      meta: `Operator: ${settings.operatorName} · Avto-ping: ${
        settings.autoPingEnabled ? `${settings.pingIntervalSec} s` : 'o‘chirilgan'
      }`,
      actionLabel: 'Sozlamalarni ochish',
      icon: Settings,
    },
  ];

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[#0A0D12]">
      <div className="max-w-[1280px] mx-auto px-5 sm:px-8 py-8 sm:py-10 space-y-8">
        {/* Hero Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#1A2230]">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-medium text-[#7D8CA3]">
              {settings.organizationName || 'Videokuzatuv boshqaruv tizimi'}
            </p>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white [text-wrap:balance]">
              Boshqaruv bo‘limlari
            </h1>
            <p className="text-sm text-[#8C9BB0]">
              Kerakli bo‘limni tanlab alohida sahifaga o‘ting. Barcha ma’lumotlar o‘zaro
              sinxron holda ishlaydi.
            </p>
          </div>
          <div className="text-xs text-[#7D8CA3] shrink-0 md:text-right">
            <div>
              Mas’ul operator:{' '}
              <span className="text-[#E6ECF5] font-medium">
                {settings.operatorName || 'Navbatchi operator'}
              </span>
            </div>
            <div className="mt-0.5 font-mono tabular-nums text-[#64748B]">
              {settings.dateFormat === 'iso'
                ? new Date().toISOString().slice(0, 10)
                : new Date().toLocaleDateString('uz-UZ', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
            </div>
          </div>
        </div>

        {/* Unboxed Real Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 pb-6 border-b border-[#161E2B]">
          <div>
            <div className="text-xs text-[#7D8CA3]">Faol kameralar</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-white mt-1">
              {onlineCameras}
              <span className="text-sm font-normal text-[#64748B]"> / {cameras.length}</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-[#7D8CA3]">Ulangan tarmoqlar</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-[#4ADE80] mt-1">
              {connectedNetworks}
              <span className="text-sm font-normal text-[#64748B]"> / {networks.length}</span>
            </div>
          </div>
          <div>
            <div className="text-xs text-[#7D8CA3]">Ko‘rilmagan hodisalar</div>
            <div
              className={`text-2xl font-semibold font-mono tabular-nums mt-1 ${
                unreadEvents > 0 ? 'text-[#FCD34D]' : 'text-white'
              }`}
            >
              {unreadEvents}
            </div>
          </div>
          <div>
            <div className="text-xs text-[#7D8CA3]">AI holati</div>
            <button
              type="button"
              onClick={() => onOpenAiSettings?.()}
              className="mt-1 text-left group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] rounded"
            >
              <div
                className={`text-lg font-semibold leading-tight group-hover:underline underline-offset-2 ${
                  aiStatus?.overallStatus === 'ready'
                    ? 'text-[#4ADE80]'
                    : aiStatus?.overallStatus === 'rate_limited'
                    ? 'text-[#FCD34D]'
                    : 'text-[#FCA5A5]'
                }`}
              >
                {aiStatus
                  ? aiStatus.overallStatus === 'ready'
                    ? 'Tayyor'
                    : aiStatus.overallStatus === 'rate_limited'
                    ? 'Limitda'
                    : aiStatus.overallStatus === 'no_key'
                    ? 'Kalit yo‘q'
                    : 'Xatolik'
                  : 'Yuklanmoqda'}
              </div>
              {aiStatus && (
                <div className="text-[11px] font-mono tabular-nums text-[#64748B] mt-0.5">
                  {aiStatus.usage.dailyUsed}/{aiStatus.limits.dailyLimit} bugun ·{' '}
                  {aiStatus.keys.filter((k) => k.enabled).length} kalit
                </div>
              )}
            </button>
          </div>
        </div>

        {/* Section Launcher Grid */}
        <section aria-label="Tizim bo‘limlari">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
            {sections.map((sec) => {
              const Icon = sec.icon;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => onNavigate(sec.id)}
                  className="group text-left flex flex-col justify-between bg-[#101620] hover:bg-[#131B27] border border-[#1E2837] hover:border-[#3B82F6]/60 rounded-lg overflow-hidden transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] cursor-pointer"
                >
                  {sec.imageUrl ? (
                    <div className="relative h-32 w-full bg-[#0C1118] overflow-hidden shrink-0">
                      <img
                        src={sec.imageUrl}
                        alt={sec.imageAlt ?? sec.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-80 group-hover:opacity-95 group-hover:scale-[1.02] transition-transform duration-200"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#101620] via-[#101620]/40 to-transparent" />
                      <div className="absolute left-5 bottom-3 flex items-center gap-2 text-xs text-[#CBD5E1] font-mono tabular-nums">
                        <Icon className="w-4 h-4 text-[#60A5FA]" />
                        <span>{sec.indexLabel}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="px-5 pt-5 flex items-center justify-between">
                      <div className="w-9 h-9 rounded-md bg-[#161F2E] border border-[#243044] flex items-center justify-center text-[#60A5FA] group-hover:bg-[#1B273A] transition-colors">
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[#4E5D73]">
                        {sec.indexLabel}
                      </span>
                    </div>
                  )}

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <h2 className="text-base font-semibold text-white group-hover:text-[#93C5FD] transition-colors">
                        {sec.title}
                      </h2>
                      <p className="text-xs leading-relaxed text-[#8C9BB0] mt-1.5">
                        {sec.description}
                      </p>
                    </div>

                    <div className="space-y-3 pt-3 border-t border-[#1A2332]">
                      <div
                        className={`text-xs font-mono tabular-nums truncate ${
                          sec.accentText ?? 'text-[#7D8CA3]'
                        }`}
                      >
                        {sec.meta}
                      </div>
                      <div className="flex items-center justify-between text-xs font-medium text-[#E6ECF5] group-hover:text-white">
                        <span>{sec.actionLabel}</span>
                        <ArrowRight className="w-4 h-4 text-[#60A5FA] group-hover:translate-x-0.5 transition-transform duration-150" />
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Quick Actions Strip */}
        <section
          aria-label="Tezkor amallar"
          className="pt-6 border-t border-[#1A2230] flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div>
            <h2 className="text-sm font-semibold text-white">Tezkor amallar</h2>
            <p className="text-xs text-[#7D8CA3] mt-0.5">
              Eng ko‘p ishlatiladigan nazorat funksiyalariga darhol murojaat qiling
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onOpenExcelReport}
              className="h-9 px-4 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Excel hisobot yuklash
            </button>
            {onOpenAiSettings && (
              <button
                type="button"
                onClick={onOpenAiSettings}
                className="h-9 px-4 rounded-md bg-[#141B26] hover:bg-[#1E293B] text-[#E6ECF5] border border-[#243044] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#60A5FA]" />
                AI boshqaruvi
              </button>
            )}
            <button
              type="button"
              onClick={onPingAllNetworks}
              className="h-9 px-4 rounded-md bg-[#141B26] hover:bg-[#1E293B] text-[#E6ECF5] border border-[#243044] text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Activity className="w-4 h-4 text-[#60A5FA]" />
              Tarmoqlarni tekshirish
            </button>
            <button
              type="button"
              onClick={onAddCamera}
              className="h-9 px-4 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Yangi kamera qo‘shish
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
