import React from 'react';
import {
  Bell,
  Camera,
  FileSpreadsheet,
  History,
  LayoutGrid,
  LogOut,
  MonitorPlay,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  X,
} from 'lucide-react';
import { AppTab } from '../types/vms';

interface AppNavSidebarProps {
  activeTab: AppTab;
  collapsed: boolean;
  mobileOpen: boolean;
  unreadEventsCount: number;
  cameraCount: number;
  networkCount: number;
  operatorName: string;
  organizationName: string;
  currentUsername?: string;
  currentRole?: 'admin' | 'operator';
  onSelectTab: (tab: AppTab) => void;
  onToggleCollapse: () => void;
  onCloseMobile: () => void;
  onOpenExcelReport: () => void;
  onLogout?: () => void;
}

interface NavItem {
  id: AppTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  count?: number;
  highlightCount?: boolean;
}

export function AppNavSidebar({
  activeTab,
  collapsed,
  mobileOpen,
  unreadEventsCount,
  cameraCount,
  networkCount,
  operatorName,
  organizationName,
  currentUsername,
  currentRole,
  onSelectTab,
  onToggleCollapse,
  onCloseMobile,
  onOpenExcelReport,
  onLogout,
}: AppNavSidebarProps) {
  const primaryItems: NavItem[] = [
    { id: 'home', label: 'Bo‘limlar', icon: LayoutGrid },
    { id: 'live', label: 'Jonli ko‘rish', icon: MonitorPlay },
    { id: 'playback', label: 'Arxiv', icon: History },
    {
      id: 'events',
      label: 'Hodisalar',
      icon: Bell,
      count: unreadEventsCount > 0 ? unreadEventsCount : undefined,
      highlightCount: unreadEventsCount > 0,
    },
  ];

  const managementItems: NavItem[] = [
    { id: 'cameras', label: 'Kameralar', icon: Camera, count: cameraCount },
    { id: 'networks', label: 'Tarmoqlar', icon: Network, count: networkCount },
    { id: 'settings', label: 'Sozlamalar', icon: Settings },
  ];

  const handleSelect = (id: AppTab) => {
    onSelectTab(id);
    onCloseMobile();
  };

  const renderNavGroup = (title: string, items: NavItem[], isCompact: boolean) => (
    <div className="space-y-1">
      {!isCompact && (
        <div className="px-3 pb-1 text-[11px] font-medium text-[#5B6B82]">
          {title}
        </div>
      )}
      {items.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleSelect(item.id)}
            title={isCompact ? item.label : undefined}
            aria-current={active ? 'page' : undefined}
            className={`relative w-full h-9 rounded-md flex items-center transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
              isCompact ? 'justify-center px-0' : 'justify-between px-3'
            } ${
              active
                ? 'bg-[#142033] text-white'
                : 'text-[#94A3B8] hover:bg-[#121924] hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  active ? 'text-[#60A5FA]' : 'text-[#64748B]'
                }`}
              />
              {!isCompact && (
                <span className="text-sm font-medium whitespace-nowrap truncate">
                  {item.label}
                </span>
              )}
            </span>

            {!isCompact && item.count !== undefined && (
              <span
                className={`text-[11px] font-mono tabular-nums shrink-0 ${
                  item.highlightCount
                    ? 'text-[#FCD34D] font-semibold'
                    : 'text-[#64748B]'
                }`}
              >
                {item.count}
              </span>
            )}

            {isCompact && item.highlightCount && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] absolute top-1.5 right-1.5"
                aria-label={`${item.count} ta ko‘rilmagan`}
              />
            )}
          </button>
        );
      })}
    </div>
  );

  const renderSidebarContent = (isCompact: boolean, isMobile: boolean) => (
    <div className="flex flex-col h-full bg-[#0C1118] border-r border-[#1E2633] select-none">
      {/* Brand header */}
      <div
        className={`h-[52px] shrink-0 border-b border-[#1A2230] flex items-center ${
          isCompact ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        {!isCompact && (
          <button
            type="button"
            onClick={() => handleSelect('home')}
            className="text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ko‘zgu VMS
          </button>
        )}

        {isMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1.5 rounded-md text-[#8C9BB0] hover:bg-[#161E2B] hover:text-white transition-colors cursor-pointer"
            aria-label="Menyuni yopish"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={onToggleCollapse}
            className="p-1.5 rounded-md text-[#8C9BB0] hover:bg-[#161E2B] hover:text-white transition-colors cursor-pointer"
            title={isCompact ? 'Menyuni kengaytirish' : 'Menyuni yig‘ish'}
            aria-label={isCompact ? 'Menyuni kengaytirish' : 'Menyuni yig‘ish'}
          >
            {isCompact ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Main Nav Links */}
      <nav
        className={`flex-1 overflow-y-auto py-4 space-y-6 ${
          isCompact ? 'px-2' : 'px-3'
        }`}
        aria-label="Asosiy bo‘limlar"
      >
        {renderNavGroup('Asosiy', primaryItems, isCompact)}
        {renderNavGroup('Boshqaruv', managementItems, isCompact)}
      </nav>

      {/* Bottom Utility */}
      <div
        className={`shrink-0 border-t border-[#192230] py-3 space-y-3 ${
          isCompact ? 'px-2' : 'px-3'
        }`}
      >
        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onOpenExcelReport();
          }}
          title={isCompact ? 'Excel nazorat hisoboti' : undefined}
          className={`w-full h-9 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-medium flex items-center transition-colors cursor-pointer ${
            isCompact ? 'justify-center px-0' : 'justify-center gap-2 px-3'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4 shrink-0" />
          {!isCompact && <span className="whitespace-nowrap">Excel hisobot</span>}
        </button>

        {!isCompact && (
          <div className="px-1 flex items-center justify-between gap-2 text-[11px] leading-snug">
            <div className="min-w-0">
              <div className="text-[#CBD5E1] font-medium truncate">
                {operatorName || currentUsername || 'Navbatchi operator'}
              </div>
              <div className="text-[#5B6B82] truncate">
                {currentRole
                  ? `${currentRole === 'admin' ? 'Administrator' : 'Operator'} · ${
                      currentUsername ?? ''
                    }`
                  : organizationName || 'Videokuzatuv tizimi'}
              </div>
            </div>
            {onLogout && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onLogout();
                }}
                title="Tizimdan chiqish"
                aria-label="Tizimdan chiqish"
                className="p-1.5 rounded-md text-[#7D8CA3] hover:bg-[#381619] hover:text-[#FCA5A5] transition-colors shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
        {isCompact && onLogout && (
          <button
            type="button"
            onClick={() => {
              onCloseMobile();
              onLogout();
            }}
            title="Tizimdan chiqish"
            aria-label="Tizimdan chiqish"
            className="w-full h-8 rounded-md text-[#7D8CA3] hover:bg-[#381619] hover:text-[#FCA5A5] flex items-center justify-center transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent left sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 h-full transition-[width] duration-150 ${
          collapsed ? 'w-[64px]' : 'w-[228px]'
        }`}
      >
        {renderSidebarContent(collapsed, false)}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Navigatsiya menyusi"
        >
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[252px] max-w-[82vw] h-full shadow-2xl">
            {renderSidebarContent(false, true)}
          </aside>
        </div>
      )}
    </>
  );
}
