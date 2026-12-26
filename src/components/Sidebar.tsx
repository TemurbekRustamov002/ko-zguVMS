import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FolderOpen,
  LayoutGrid,
  Lock,
  Plus,
  Search,
  Settings,
  Trash2,
  Webcam,
  Eye,
  EyeOff,
} from 'lucide-react';
import { CameraDevice, NetworkGroup, SavedViewPreset } from '../types/vms';

interface SidebarProps {
  networks: NetworkGroup[];
  cameras: CameraDevice[];
  activeCameraIds: string[];
  selectedCameraId: string | null;
  savedViews: SavedViewPreset[];
  activeViewId: string | null;
  onSelectCamera: (cameraId: string) => void;
  onToggleCameraInGrid: (cameraId: string) => void;
  onOpenNetworkGroup: (networkId: string) => void;
  onLoadSavedView: (view: SavedViewPreset) => void;
  onSaveCurrentView: (name: string) => void;
  onDeleteSavedView: (viewId: string) => void;
  onQuickAddWebcam: () => void;
  onRequestNetworkLogin: (network: NetworkGroup, openCamerasAfter?: boolean) => void;
  onOpenNetworksTab: () => void;
}

export function Sidebar({
  networks,
  cameras,
  activeCameraIds,
  selectedCameraId,
  savedViews,
  activeViewId,
  onSelectCamera,
  onToggleCameraInGrid,
  onOpenNetworkGroup,
  onLoadSavedView,
  onSaveCurrentView,
  onDeleteSavedView,
  onQuickAddWebcam,
  onRequestNetworkLogin,
  onOpenNetworksTab,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [savingView, setSavingView] = useState(false);
  const [newViewName, setNewViewName] = useState('');

  const filteredByNetwork = useMemo(() => {
    const q = query.trim().toLowerCase();
    return networks.map((net) => {
      const list = cameras.filter((cam) => {
        if (cam.networkId !== net.id) return false;
        if (!q) return true;
        return (
          cam.name.toLowerCase().includes(q) ||
          cam.code.toLowerCase().includes(q) ||
          cam.ipAddress.toLowerCase().includes(q) ||
          net.name.toLowerCase().includes(q)
        );
      });
      const onlineCount = cameras.filter(
        (c) => c.networkId === net.id && c.status === 'online'
      ).length;
      const totalCount = cameras.filter((c) => c.networkId === net.id).length;
      return { network: net, cameras: list, onlineCount, totalCount };
    });
  }, [networks, cameras, query]);

  const handleSaveViewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newViewName.trim();
    if (!trimmed) return;
    onSaveCurrentView(trimmed);
    setNewViewName('');
    setSavingView(false);
  };

  return (
    <aside className="w-[244px] shrink-0 bg-[#0E131B] border-r border-[#1F2735] flex flex-col h-full overflow-hidden">
      {/* Search Input */}
      <div className="p-3 border-b border-[#1A2230]">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Kamera yoki IP qidirish..."
            className="w-full pl-8 pr-2.5 py-2 text-xs rounded-md bg-[#141B26] border border-[#222C3C] text-[#E6ECF5] placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6] transition-colors"
          />
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto px-2 py-3 space-y-5">
        {/* Networks & Cameras Tree */}
        <div>
          <div className="px-2 mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#94A3B8]">Tarmoqlar va kameralar</h2>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-mono tabular-nums text-[#64748B]">
                {cameras.filter((c) => c.status === 'online').length}/{cameras.length}
              </span>
              <button
                type="button"
                onClick={onOpenNetworksTab}
                className="text-[#64748B] hover:text-[#60A5FA] transition-colors"
                title="Tarmoq sozlamalari"
                aria-label="Tarmoq sozlamalari"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="space-y-1">
            {filteredByNetwork.map(({ network, cameras: list, onlineCount, totalCount }) => {
              if (query && list.length === 0) return null;
              const isCollapsed = Boolean(collapsed[network.id]);
              const isLocked = network.isProtected && !network.isUnlocked;
              const dotColor = isLocked
                ? 'bg-[#3B82F6]'
                : network.connectionStatus === 'disconnected'
                ? 'bg-[#EF4444]'
                : network.connectionStatus === 'degraded'
                ? 'bg-[#F59E0B]'
                : 'bg-[#22C55E]';

              return (
                <div key={network.id}>
                  <div className="group flex items-center justify-between px-1.5 py-1.5 rounded-md hover:bg-[#161E2B] transition-colors">
                    <button
                      type="button"
                      onClick={() =>
                        setCollapsed((prev) => ({ ...prev, [network.id]: !prev[network.id] }))
                      }
                      className="flex items-center gap-1.5 min-w-0 flex-1 text-left"
                    >
                      {isCollapsed ? (
                        <ChevronRight className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                      )}
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
                      <span className="text-xs font-medium text-[#CBD5E1] truncate">
                        {network.name}
                      </span>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isLocked ? (
                        <button
                          type="button"
                          onClick={() => onRequestNetworkLogin(network, true)}
                          className="p-1 rounded text-[#60A5FA] hover:bg-[#1D3557] transition-colors"
                          title="Parollangan tarmoq — kirish uchun bosing"
                          aria-label="Tarmoqqa kirish"
                        >
                          <Lock className="w-3 h-3" />
                        </button>
                      ) : (
                        <>
                          <span className="text-[10px] font-mono tabular-nums text-[#64748B]">
                            {network.connectionStatus === 'disconnected'
                              ? 'uzil.'
                              : totalCount > 0
                              ? `${onlineCount}/${totalCount}`
                              : `${network.latencyMs}ms`}
                          </span>
                          {totalCount > 0 && (
                            <button
                              type="button"
                              onClick={() => onOpenNetworkGroup(network.id)}
                              className="p-1 text-[#64748B] hover:text-[#3B82F6] opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                              title="Shu tarmoqdagi barcha kameralarni ochish"
                              aria-label="Tarmoqni ochish"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>

                  {!isCollapsed && (
                    <div className="pl-3 mt-0.5 space-y-0.5">
                      {list.map((cam) => {
                        const isVisible = activeCameraIds.includes(cam.id);
                        const isSelected = selectedCameraId === cam.id;
                        return (
                          <div
                            key={cam.id}
                            className={`group/cam flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md text-xs transition-colors ${
                              isSelected
                                ? 'bg-[#1D2B42] text-white'
                                : 'text-[#94A3B8] hover:bg-[#141C27] hover:text-[#E2E8F0]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onSelectCamera(cam.id)}
                              className="flex items-center gap-2 min-w-0 flex-1 text-left"
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  cam.status === 'online' ? 'bg-[#22C55E]' : 'bg-[#EF4444]'
                                }`}
                                title={cam.status === 'online' ? 'Faol' : 'Signal yo‘q'}
                              />
                              <span className="truncate">{cam.name}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onToggleCameraInGrid(cam.id)}
                              className={`p-1 rounded shrink-0 transition-colors ${
                                isVisible
                                  ? 'text-[#60A5FA] hover:text-white'
                                  : 'text-[#475569] hover:text-[#CBD5E1] opacity-60 group-hover/cam:opacity-100'
                              }`}
                              title={isVisible ? 'Oynadan olib tashlash' : 'Oynaga chiqarish'}
                              aria-label={isVisible ? 'Yashirish' : 'Ko‘rsatish'}
                            >
                              {isVisible ? (
                                <Eye className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        );
                      })}
                      {list.length === 0 && (
                        <p className="px-2 py-1 text-[11px] text-[#475569]">Kamera mavjud emas</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Saved Layouts / Presets */}
        <div className="pt-3 border-t border-[#1A2230]">
          <div className="px-2 mb-2 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#94A3B8]">Saqlangan ko‘rinishlar</h2>
            <button
              type="button"
              onClick={() => setSavingView((v) => !v)}
              className="text-[11px] text-[#60A5FA] hover:text-[#93C5FD] inline-flex items-center gap-0.5 whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              Saqlash
            </button>
          </div>

          {savingView && (
            <form onSubmit={handleSaveViewSubmit} className="px-2 mb-2 flex gap-1.5">
              <input
                type="text"
                value={newViewName}
                onChange={(e) => setNewViewName(e.target.value)}
                placeholder="Ko‘rinish nomi..."
                autoFocus
                className="flex-1 min-w-0 px-2 py-1.5 text-xs rounded bg-[#141B26] border border-[#2B374B] text-white placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
              />
              <button
                type="submit"
                className="px-2.5 py-1.5 text-xs font-medium rounded bg-[#3B82F6] hover:bg-[#2563EB] text-white whitespace-nowrap"
              >
                OK
              </button>
            </form>
          )}

          <div className="space-y-0.5">
            {savedViews.map((view) => {
              const active = activeViewId === view.id;
              return (
                <div
                  key={view.id}
                  className={`group flex items-center justify-between gap-2 px-2 py-1.5 rounded-md text-xs transition-colors ${
                    active
                      ? 'bg-[#1A2435] text-white'
                      : 'text-[#94A3B8] hover:bg-[#141C27] hover:text-[#E2E8F0]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onLoadSavedView(view)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left"
                  >
                    <LayoutGrid className="w-3.5 h-3.5 shrink-0 text-[#64748B]" />
                    <span className="truncate">{view.name}</span>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <span className="text-[11px] font-mono text-[#64748B]">{view.layout}</span>
                    {savedViews.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onDeleteSavedView(view.id)}
                        className="p-0.5 text-[#475569] hover:text-[#EF4444] opacity-0 group-hover:opacity-100 transition-opacity"
                        title="Ko‘rinishni o‘chirish"
                        aria-label="O‘chirish"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Quick Action: Live Webcam */}
      <div className="p-3 border-t border-[#1A2230]">
        <button
          type="button"
          onClick={onQuickAddWebcam}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-md bg-[#161E2B] hover:bg-[#1F2A3C] text-[#CBD5E1] border border-[#243044] transition-colors whitespace-nowrap"
        >
          <Webcam className="w-3.5 h-3.5 text-[#60A5FA]" />
          Qurilma veb-kamerasini ulash
        </button>
      </div>
    </aside>
  );
}
