import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Lock,
  Network,
  Radar,
  Save,
  Settings,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  BulkProbeResultItem,
  BulkProbeTarget,
  CameraDevice,
  NetworkEncryption,
  NetworkGroup,
  NetworkProtocol,
} from '../types/vms';
import { api } from '../utils/api';
import { hashNetworkSecret } from '../utils/auth';

type NetSection = 'params' | 'bulk';

interface NetworkConfigPageProps {
  network: NetworkGroup;
  cameras: CameraDevice[];
  canDelete: boolean;
  onBack: () => void;
  onSave: (updated: NetworkGroup) => void;
  onDelete: (networkId: string) => void;
  onOpenNetworkCameras: (networkId: string) => void;
  onConfigureCamera: (cameraId: string) => void;
  onNotify: (text: string, kind?: 'info' | 'success' | 'warning') => void;
}

const PROTOCOL_OPTIONS: NetworkProtocol[] = [
  'LAN / NVR',
  'RTSP',
  'ONVIF',
  'HTTP/MJPEG',
  'VPN / WireGuard',
];

const ENCRYPTION_OPTIONS: NetworkEncryption[] = [
  'Ochiq (Parolsiz)',
  'Digest Auth',
  'HTTPS / AES-256',
  'WPA3 / TLS',
];

export function NetworkConfigPage({
  network,
  cameras,
  canDelete,
  onBack,
  onSave,
  onDelete,
  onOpenNetworkCameras,
  onConfigureCamera,
  onNotify,
}: NetworkConfigPageProps) {
  const [section, setSection] = useState<NetSection>('params');
  const [draft, setDraft] = useState<NetworkGroup>(() => ({ ...network }));
  const [dirty, setDirty] = useState(false);

  // Password management (only hashed on save, never stored raw)
  const [newSecret, setNewSecret] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Bulk IP verification
  const [probing, setProbing] = useState(false);
  const [probeResults, setProbeResults] = useState<BulkProbeResultItem[]>([]);
  const [probeStats, setProbeStats] = useState<{ online: number; total: number } | null>(null);
  const [customPortsText, setCustomPortsText] = useState('554, 80, 8000, 37777, 443');

  const networkCameras = useMemo(
    () => cameras.filter((c) => c.networkId === network.id),
    [cameras, network.id]
  );

  const updateDraft = (patch: Partial<NetworkGroup>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  };

  const handleSave = () => {
    if (!draft.name.trim()) {
      onNotify('Tarmoq nomini kiriting.', 'warning');
      return;
    }
    if (!draft.subnet.trim()) {
      onNotify('Subnet / CIDR manzilini kiriting.', 'warning');
      return;
    }

    let nextPassHash = draft.authPassHash;
    let nextUnlocked = draft.isUnlocked;
    if (draft.isProtected) {
      if (newSecret.trim()) {
        nextPassHash = hashNetworkSecret(newSecret.trim());
        nextUnlocked = true;
      } else if (!draft.authPassHash) {
        onNotify('Himoyalangan tarmoq uchun parol kiriting.', 'warning');
        return;
      }
    } else {
      nextPassHash = '';
      nextUnlocked = true;
    }

    onSave({
      ...draft,
      name: draft.name.trim(),
      location: draft.location.trim(),
      subnet: draft.subnet.trim(),
      gateway: draft.gateway.trim(),
      dnsServer: draft.dnsServer.trim(),
      vlanId: draft.vlanId.trim(),
      description: draft.description.trim(),
      port: Math.max(1, Math.min(65535, Number(draft.port) || 554)),
      maxBandwidthMbps: Math.max(1, Number(draft.maxBandwidthMbps) || 100),
      authUsername: draft.authUsername.trim(),
      authPassHash: nextPassHash,
      isUnlocked: nextUnlocked,
    });
    setNewSecret('');
    setDirty(false);
  };

  const handleBulkProbe = async () => {
    const parsedPorts = customPortsText
      .split(/[\s,;]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 65535)
      .slice(0, 5);

    const ports = parsedPorts.length > 0 ? parsedPorts : [554, 80, 8000, 37777];

    const targets: BulkProbeTarget[] = [];
    if (draft.gateway.trim()) {
      targets.push({
        id: 'gateway',
        label: `${draft.name} (Shlyuz)`,
        host: draft.gateway.trim(),
        ports: [draft.port || 554, 80, 443].slice(0, 5),
      });
    }
    for (const cam of networkCameras) {
      targets.push({
        id: cam.id,
        label: `${cam.code} · ${cam.name}`,
        host: cam.ipAddress.trim(),
        ports,
      });
    }

    if (targets.length === 0) {
      onNotify('Tekshirish uchun shlyuz yoki kameralar topilmadi.', 'warning');
      return;
    }

    setProbing(true);
    try {
      const res = await api.bulkProbe(targets);
      setProbeResults(res.results);
      setProbeStats({ online: res.onlineCount, total: res.totalCount });
      onNotify(
        `Ommaviy IP tekshiruv tugadi: ${res.onlineCount}/${res.totalCount} qurilma javob berdi.`,
        res.onlineCount > 0 ? 'success' : 'warning'
      );
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Ommaviy tekshiruvda xatolik.',
        'warning'
      );
    } finally {
      setProbing(false);
    }
  };

  const navItems: Array<{ id: NetSection; label: string; desc: string; icon: React.ReactNode }> = [
    {
      id: 'params',
      label: 'Tarmoq parametrlari',
      desc: 'Shlyuz, DNS, VLAN, port va xavfsizlik',
      icon: <Network className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'bulk',
      label: 'Ommaviy IP tekshiruv',
      desc: `${networkCameras.length} kamera + shlyuz`,
      icon: <Radar className="w-4 h-4 shrink-0" />,
    },
  ];

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#0A0D12] overflow-hidden">
      {/* Studio Top Bar */}
      <div className="shrink-0 px-5 sm:px-6 py-3.5 border-b border-[#1E2837] bg-[#0C1118] flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-8 px-2.5 rounded-md bg-[#141B26] hover:bg-[#1E2837] border border-[#243044] text-xs text-[#CBD5E1] hover:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Orqaga
          </button>
          <div className="min-w-0">
            <div className="text-[11px] text-[#7D8CA3] truncate">
              Tarmoqlar / <span className="font-mono">{draft.vlanId || 'VLAN'}</span> · Sozlamalar studiyasi
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h1 className="text-base font-semibold text-white truncate">{draft.name}</h1>
              <span className="text-[11px] font-mono tabular-nums text-[#7D8CA3]">
                {draft.subnet}
              </span>
              {dirty && (
                <span className="text-[11px] font-medium text-[#FBBF24]">
                  · Saqlanmagan o‘zgarishlar
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {networkCameras.length > 0 && (
            <button
              type="button"
              onClick={() => onOpenNetworkCameras(network.id)}
              className="h-8 px-3 rounded-md bg-[#141B26] hover:bg-[#1F2B3E] border border-[#243044] text-xs font-medium text-[#CBD5E1] hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Kameralarni jonli ochish
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            className="h-8 px-4 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Saqlash
          </button>
        </div>
      </div>

      {/* Body Split */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        <aside className="lg:w-[252px] shrink-0 bg-[#0E131B] border-b lg:border-b-0 lg:border-r border-[#1E2837] p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-y-auto">
          {navItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`text-left px-3 py-2.5 rounded-md transition-colors flex items-start gap-2.5 shrink-0 lg:w-full cursor-pointer ${
                  active
                    ? 'bg-[#172336] text-white border border-[#2C4773]'
                    : 'text-[#94A3B8] hover:text-white hover:bg-[#141B26] border border-transparent'
                }`}
              >
                <span className={`mt-0.5 ${active ? 'text-[#60A5FA]' : 'text-[#64748B]'}`}>
                  {item.icon}
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-medium whitespace-nowrap">{item.label}</span>
                  <span className="hidden lg:block text-[11px] text-[#64748B] mt-0.5 truncate">
                    {item.desc}
                  </span>
                </span>
              </button>
            );
          })}

          <div className="hidden lg:block mt-auto pt-4 border-t border-[#1A2230] px-2 space-y-1.5 text-[11px] text-[#7D8CA3]">
            <div className="flex justify-between gap-2">
              <span>Shlyuz</span>
              <span className="font-mono tabular-nums text-[#CBD5E1]">{draft.gateway}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>DNS</span>
              <span className="font-mono tabular-nums text-[#CBD5E1]">{draft.dnsServer}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Kameralar</span>
              <span className="font-mono tabular-nums text-[#CBD5E1]">{networkCameras.length}</span>
            </div>
          </div>
        </aside>

        <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6">
          <div className="max-w-5xl space-y-6">
            {section === 'params' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-sm font-semibold text-white">Tarmoq parametrlari va xavfsizlik</h2>
                  <p className="text-xs text-[#7D8CA3] mt-0.5">
                    Shlyuz, DNS, VLAN, port, kanal limiti va kirish himoyasini sozlang
                  </p>
                </div>

                <div className="p-5 rounded-md bg-[#101620] border border-[#1E2837] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <label className="block space-y-1.5 lg:col-span-2">
                    <span className="text-xs text-[#94A3B8]">Tarmoq nomi</span>
                    <input
                      type="text"
                      value={draft.name}
                      onChange={(e) => updateDraft({ name: e.target.value })}
                      className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#94A3B8]">Joylashuv</span>
                    <input
                      type="text"
                      value={draft.location}
                      onChange={(e) => updateDraft({ location: e.target.value })}
                      className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#94A3B8]">Subnet (CIDR)</span>
                    <input
                      type="text"
                      value={draft.subnet}
                      onChange={(e) => updateDraft({ subnet: e.target.value })}
                      placeholder="192.168.1.0/24"
                      className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#94A3B8]">Shlyuz (Gateway)</span>
                    <input
                      type="text"
                      value={draft.gateway}
                      onChange={(e) => updateDraft({ gateway: e.target.value })}
                      placeholder="192.168.1.1"
                      className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#94A3B8]">DNS server</span>
                    <input
                      type="text"
                      value={draft.dnsServer}
                      onChange={(e) => updateDraft({ dnsServer: e.target.value })}
                      placeholder="8.8.8.8"
                      className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#94A3B8]">VLAN ID</span>
                    <input
                      type="text"
                      value={draft.vlanId}
                      onChange={(e) => updateDraft({ vlanId: e.target.value })}
                      placeholder="VLAN-10"
                      className="w-full h-9 px-3 text-xs font-mono rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#94A3B8]">Protokol</span>
                    <select
                      value={draft.protocol}
                      onChange={(e) =>
                        updateDraft({ protocol: e.target.value as NetworkProtocol })
                      }
                      className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    >
                      {PROTOCOL_OPTIONS.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#94A3B8]">Asosiy port</span>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={draft.port}
                      onChange={(e) => updateDraft({ port: Number(e.target.value) || 554 })}
                      className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </label>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#94A3B8]">Maks. kanal tezligi (Mbit/s)</span>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={draft.maxBandwidthMbps}
                      onChange={(e) =>
                        updateDraft({ maxBandwidthMbps: Number(e.target.value) || 100 })
                      }
                      className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </label>
                  <label className="block space-y-1.5 md:col-span-2">
                    <span className="text-xs text-[#94A3B8]">Izoh</span>
                    <input
                      type="text"
                      value={draft.description}
                      onChange={(e) => updateDraft({ description: e.target.value })}
                      className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </label>
                </div>

                {/* Security / Password protection */}
                <div className="p-5 rounded-md bg-[#101620] border border-[#1E2837] space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-xs font-semibold text-white inline-flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-[#60A5FA]" />
                      Kirish himoyasi va avtomatik qayta ulanish
                    </h3>
                    <div className="flex items-center gap-5 text-xs">
                      <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.autoReconnect}
                          onChange={(e) => updateDraft({ autoReconnect: e.target.checked })}
                          className="accent-[#3B82F6]"
                        />
                        Avtomatik qayta ulanish
                      </label>
                      <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={draft.isProtected}
                          onChange={(e) => updateDraft({ isProtected: e.target.checked })}
                          className="accent-[#3B82F6]"
                        />
                        Parol bilan himoyalash
                      </label>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <label className="block space-y-1.5">
                      <span className="text-xs text-[#94A3B8]">Shifrlash turi</span>
                      <select
                        value={draft.encryption}
                        onChange={(e) =>
                          updateDraft({ encryption: e.target.value as NetworkEncryption })
                        }
                        className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                      >
                        {ENCRYPTION_OPTIONS.map((enc) => (
                          <option key={enc} value={enc}>
                            {enc}
                          </option>
                        ))}
                      </select>
                    </label>

                    {draft.isProtected && (
                      <>
                        <label className="block space-y-1.5">
                          <span className="text-xs text-[#94A3B8]">Tarmoq logini</span>
                          <input
                            type="text"
                            value={draft.authUsername}
                            onChange={(e) => updateDraft({ authUsername: e.target.value })}
                            className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                          />
                        </label>
                        <label className="block space-y-1.5">
                          <span className="text-xs text-[#94A3B8]">
                            {draft.authPassHash ? 'Yangi parol (o‘zgartirish uchun)' : 'Parol'}
                          </span>
                          <input
                            type="password"
                            value={newSecret}
                            onChange={(e) => {
                              setNewSecret(e.target.value);
                              setDirty(true);
                            }}
                            placeholder="••••••••"
                            className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                          />
                        </label>
                      </>
                    )}
                  </div>
                </div>

                {/* Safe Delete */}
                {canDelete && (
                  <div className="p-4 rounded-md bg-[#1A1315] border border-[#422227] flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs">
                      <div className="font-semibold text-[#FCA5A5]">Tarmoqni o‘chirish</div>
                      <p className="text-[11px] text-[#C9A3A8] mt-0.5">
                        {networkCameras.length > 0
                          ? `Bu tarmoqqa ${networkCameras.length} ta kamera biriktirilgan. O‘chirishdan oldin ularni boshqa tarmoqqa o‘tkazing.`
                          : 'Tarmoq guruhi ro‘yxatdan butunlay olib tashlanadi.'}
                      </p>
                    </div>
                    {confirmDelete ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDelete(false);
                            onDelete(network.id);
                          }}
                          className="h-8 px-3 rounded bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-medium cursor-pointer"
                        >
                          Tasdiqlash
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="h-8 px-2.5 rounded bg-[#141B26] text-[#CBD5E1] text-xs cursor-pointer"
                        >
                          Bekor
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={networkCameras.length > 0}
                        onClick={() => setConfirmDelete(true)}
                        className="h-8 px-3 rounded bg-[#2A1B1D] hover:bg-[#3C2225] border border-[#5A2930] text-[#FCA5A5] text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        O‘chirish
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {section === 'bulk' && (
              <div className="space-y-6">
                <div>
                  <h2 className="text-sm font-semibold text-white">Ommaviy IP va port tekshiruv</h2>
                  <p className="text-xs text-[#7D8CA3] mt-0.5">
                    Shlyuz ({draft.gateway}) va ushbu tarmoqdagi barcha {networkCameras.length} ta kameraga parallel TCP tekshiruv yuborish
                  </p>
                </div>

                <div className="p-5 rounded-md bg-[#101620] border border-[#1E2837] flex flex-wrap items-end justify-between gap-4">
                  <label className="block space-y-1.5 flex-1 min-w-[220px]">
                    <span className="text-xs text-[#94A3B8]">Tekshiriladigan portlar (maks. 5 ta)</span>
                    <input
                      type="text"
                      value={customPortsText}
                      onChange={(e) => setCustomPortsText(e.target.value)}
                      className="w-full h-9 px-3 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#243044] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={handleBulkProbe}
                    disabled={probing}
                    className="h-9 px-4 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                  >
                    {probing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Activity className="w-4 h-4" />
                    )}
                    {probing ? 'Tekshirilmoqda...' : 'Barchasini tekshirish'}
                  </button>
                </div>

                {probeStats && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-5 px-1">
                    <div>
                      <div className="text-xs text-[#7D8CA3]">Jami tekshirilgan</div>
                      <div className="text-xl font-semibold font-mono tabular-nums text-white mt-0.5">
                        {probeStats.total}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#7D8CA3]">Javob bergan (Faol)</div>
                      <div className="text-xl font-semibold font-mono tabular-nums text-[#4ADE80] mt-0.5">
                        {probeStats.online}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-[#7D8CA3]">Javobsiz</div>
                      <div className="text-xl font-semibold font-mono tabular-nums text-[#F87171] mt-0.5">
                        {probeStats.total - probeStats.online}
                      </div>
                    </div>
                  </div>
                )}

                <div className="rounded-md bg-[#101620] border border-[#1E2837] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#1E2837] text-[11px] font-medium text-[#7D8CA3]">
                          <th className="py-2.5 px-4">Qurilma</th>
                          <th className="py-2.5 px-3">IP manzil</th>
                          <th className="py-2.5 px-3">Holat</th>
                          <th className="py-2.5 px-3">Kechikish</th>
                          <th className="py-2.5 px-3">Ochiq portlar</th>
                          <th className="py-2.5 px-4 text-right">Sozlash</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#171F2C] text-xs">
                        {probeResults.length > 0 ? (
                          probeResults.map((row) => (
                            <tr key={row.id} className="hover:bg-[#141B26]">
                              <td className="py-3 px-4 font-medium text-white">{row.label}</td>
                              <td className="py-3 px-3 font-mono tabular-nums text-[#CBD5E1]">
                                {row.host}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                {row.reachable ? (
                                  <span className="inline-flex items-center gap-1.5 text-[#4ADE80] font-medium">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Ulangan
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 text-[#F87171] font-medium">
                                    <XCircle className="w-3.5 h-3.5" />
                                    {row.error ? row.error : 'Javobsiz'}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-3 font-mono tabular-nums text-[#CBD5E1]">
                                {row.reachable ? `${row.latencyMs} ms` : '—'}
                              </td>
                              <td className="py-3 px-3 font-mono tabular-nums text-[#94A3B8]">
                                {row.openPorts.length > 0 ? row.openPorts.join(', ') : '—'}
                              </td>
                              <td className="py-3 px-4 text-right">
                                {row.id !== 'gateway' && (
                                  <button
                                    type="button"
                                    onClick={() => onConfigureCamera(row.id)}
                                    className="h-7 px-2.5 rounded bg-[#161E2B] hover:bg-[#3B82F6] text-[11px] text-[#CBD5E1] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Settings className="w-3 h-3" />
                                    Sozlash
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))
                        ) : (
                          networkCameras.map((cam) => (
                            <tr key={cam.id} className="hover:bg-[#141B26]">
                              <td className="py-3 px-4 font-medium text-white">
                                {cam.code} · {cam.name}
                              </td>
                              <td className="py-3 px-3 font-mono tabular-nums text-[#CBD5E1]">
                                {cam.ipAddress}
                              </td>
                              <td className="py-3 px-3 text-[#64748B]">Tekshirilmagan</td>
                              <td className="py-3 px-3 font-mono text-[#64748B]">—</td>
                              <td className="py-3 px-3 font-mono text-[#64748B]">—</td>
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => onConfigureCamera(cam.id)}
                                  className="h-7 px-2.5 rounded bg-[#161E2B] hover:bg-[#3B82F6] text-[11px] text-[#CBD5E1] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Settings className="w-3 h-3" />
                                  Sozlash
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
