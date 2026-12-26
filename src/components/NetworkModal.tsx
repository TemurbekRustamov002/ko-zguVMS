import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Trash2, X } from 'lucide-react';
import {
  NetworkEncryption,
  NetworkGroup,
  NetworkProtocol,
} from '../types/vms';
import { hashNetworkSecret } from '../utils/auth';

interface NetworkModalProps {
  open: boolean;
  editingNetwork: NetworkGroup | null;
  canDelete: boolean;
  onClose: () => void;
  onSave: (network: NetworkGroup, isNew: boolean) => void;
  onDelete?: (networkId: string) => void;
}

const PROTOCOLS: NetworkProtocol[] = [
  'LAN / NVR',
  'RTSP',
  'ONVIF',
  'HTTP/MJPEG',
  'VPN / WireGuard',
];

const ENCRYPTIONS: NetworkEncryption[] = [
  'WPA3 / TLS',
  'HTTPS / AES-256',
  'Digest Auth',
  'Ochiq (Parolsiz)',
];

export function NetworkModal({
  open,
  editingNetwork,
  canDelete,
  onClose,
  onSave,
  onDelete,
}: NetworkModalProps) {
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [subnet, setSubnet] = useState('10.50.0.0/24');
  const [gateway, setGateway] = useState('10.50.0.1');
  const [port, setPort] = useState(554);
  const [dnsServer, setDnsServer] = useState('8.8.8.8');
  const [vlanId, setVlanId] = useState('VLAN-50');
  const [protocol, setProtocol] = useState<NetworkProtocol>('RTSP');
  const [maxBandwidthMbps, setMaxBandwidthMbps] = useState(100);
  const [autoReconnect, setAutoReconnect] = useState(true);
  const [description, setDescription] = useState('');

  const [isProtected, setIsProtected] = useState(false);
  const [encryption, setEncryption] = useState<NetworkEncryption>('Ochiq (Parolsiz)');
  const [authUsername, setAuthUsername] = useState('admin');
  const [newPassword, setNewPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setNewPassword('');
    setShowPass(false);
    setConfirmDelete(false);

    if (editingNetwork) {
      setName(editingNetwork.name);
      setLocation(editingNetwork.location);
      setSubnet(editingNetwork.subnet);
      setGateway(editingNetwork.gateway);
      setPort(editingNetwork.port);
      setDnsServer(editingNetwork.dnsServer);
      setVlanId(editingNetwork.vlanId);
      setProtocol(editingNetwork.protocol);
      setMaxBandwidthMbps(editingNetwork.maxBandwidthMbps);
      setAutoReconnect(editingNetwork.autoReconnect);
      setDescription(editingNetwork.description);
      setIsProtected(editingNetwork.isProtected);
      setEncryption(editingNetwork.encryption);
      setAuthUsername(editingNetwork.authUsername || 'admin');
    } else {
      setName('');
      setLocation('');
      setSubnet('192.168.50.0/24');
      setGateway('192.168.50.1');
      setPort(554);
      setDnsServer('1.1.1.1');
      setVlanId('VLAN-50');
      setProtocol('RTSP');
      setMaxBandwidthMbps(100);
      setAutoReconnect(true);
      setDescription('');
      setIsProtected(false);
      setEncryption('Ochiq (Parolsiz)');
      setAuthUsername('admin');
    }
  }, [open, editingNetwork]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim() || !subnet.trim()) {
      setError('Tarmoq nomi va IP segment (subnet) kiritilishi shart.');
      return;
    }

    if (isProtected && !editingNetwork?.authPassHash && !newPassword.trim()) {
      setError('Parol bilan himoyalash yoqilgan — yangi parolni kiriting.');
      return;
    }

    const nextHash = isProtected
      ? newPassword.trim()
        ? hashNetworkSecret(newPassword.trim())
        : editingNetwork?.authPassHash ?? ''
      : '';

    const nextEncryption: NetworkEncryption = isProtected
      ? encryption === 'Ochiq (Parolsiz)'
        ? 'WPA3 / TLS'
        : encryption
      : 'Ochiq (Parolsiz)';

    const baseStatus = editingNetwork?.connectionStatus ?? 'connected';
    const nextStatus =
      isProtected && !editingNetwork?.isUnlocked
        ? 'locked'
        : baseStatus === 'locked' && !isProtected
        ? 'connected'
        : baseStatus;

    const payload: NetworkGroup = {
      id: editingNetwork?.id ?? `net-${Date.now()}`,
      name: name.trim(),
      location: location.trim() || 'Obyekt hududi',
      subnet: subnet.trim(),
      description: description.trim() || `${protocol} tarmoq ulanishi`,
      protocol,
      gateway: gateway.trim() || '10.0.0.1',
      port: Number(port) || 554,
      dnsServer: dnsServer.trim() || '8.8.8.8',
      vlanId: vlanId.trim() || 'VLAN-01',
      connectionStatus: nextStatus,
      latencyMs: editingNetwork?.latencyMs ?? 18,
      packetLossPct: editingNetwork?.packetLossPct ?? 0,
      bandwidthMbps: editingNetwork?.bandwidthMbps ?? 0,
      maxBandwidthMbps: Math.max(10, Number(maxBandwidthMbps) || 100),
      signalQuality: editingNetwork?.signalQuality ?? 94,
      autoReconnect,
      encryption: nextEncryption,
      isProtected,
      authUsername: isProtected ? authUsername.trim() || 'admin' : '',
      authPassHash: nextHash,
      isUnlocked: isProtected
        ? editingNetwork
          ? editingNetwork.isUnlocked
          : false
        : true,
      discovered: editingNetwork?.discovered ?? false,
      demoHint:
        isProtected && newPassword.trim()
          ? undefined
          : editingNetwork?.demoHint,
      lastChecked: new Date().toISOString(),
      latencyHistory:
        editingNetwork?.latencyHistory ?? [18, 17, 19, 18, 16, 18, 17, 19, 18, 17, 18, 18],
    };

    onSave(payload, !editingNetwork);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#101620] border border-[#243044] rounded-lg shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="px-5 py-4 border-b border-[#1D2635] flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">
            {editingNetwork ? 'Tarmoq sozlamalari' : 'Yangi tarmoq qo‘shish'}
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
          {error && (
            <div className="px-3 py-2 rounded-md bg-[#2A1719] border border-[#5C2328] text-[#FCA5A5]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">Tarmoq nomi *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Masalan: Buxoro filiali LAN"
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">Joylashuv</label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Masalan: Asosiy bino, 2-qavat"
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">IP segment (CIDR) *</label>
              <input
                type="text"
                required
                value={subnet}
                onChange={(e) => setSubnet(e.target.value)}
                placeholder="10.10.1.0/24"
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] font-mono text-white focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">Shlyuz (Gateway)</label>
              <input
                type="text"
                value={gateway}
                onChange={(e) => setGateway(e.target.value)}
                placeholder="10.10.1.1"
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] font-mono text-white focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">Port</label>
              <input
                type="number"
                min={1}
                max={65535}
                value={port}
                onChange={(e) => setPort(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] font-mono text-white focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[#94A3B8] mb-1 font-medium">Ulanish protokoli</label>
              <select
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as NetworkProtocol)}
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
              >
                {PROTOCOLS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">DNS</label>
              <input
                type="text"
                value={dnsServer}
                onChange={(e) => setDnsServer(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] font-mono text-white focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">VLAN</label>
              <input
                type="text"
                value={vlanId}
                onChange={(e) => setVlanId(e.target.value)}
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] font-mono text-white focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-[#94A3B8] mb-1 font-medium">
                Maksimal kanal tezligi (Mbit/s)
              </label>
              <input
                type="number"
                min={10}
                max={10000}
                value={maxBandwidthMbps}
                onChange={(e) => setMaxBandwidthMbps(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] font-mono text-white focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
            <label className="inline-flex items-center gap-2 py-2.5 text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={autoReconnect}
                onChange={(e) => setAutoReconnect(e.target.checked)}
                className="accent-[#3B82F6]"
              />
              Uzilganda avtomatik qayta ulanish
            </label>
          </div>

          {/* Password / Access Security Section */}
          <div className="pt-4 border-t border-[#1D2635] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[#E6ECF5] font-semibold">
                <Lock className="w-4 h-4 text-[#60A5FA]" />
                Xavfsizlik va parol bilan himoyalash
              </div>
              <label className="inline-flex items-center gap-2 text-[#CBD5E1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isProtected}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsProtected(checked);
                    if (checked && encryption === 'Ochiq (Parolsiz)') {
                      setEncryption('WPA3 / TLS');
                    }
                  }}
                  className="accent-[#3B82F6]"
                />
                Parol talab qilish
              </label>
            </div>

            {isProtected && (
              <div className="space-y-3 pl-0.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[#94A3B8] mb-1 font-medium">
                      Shifrlash turi
                    </label>
                    <select
                      value={encryption}
                      onChange={(e) => setEncryption(e.target.value as NetworkEncryption)}
                      className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
                    >
                      {ENCRYPTIONS.filter((x) => x !== 'Ochiq (Parolsiz)').map((enc) => (
                        <option key={enc} value={enc}>
                          {enc}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#94A3B8] mb-1 font-medium">
                      Login (foydalanuvchi nomi)
                    </label>
                    <input
                      type="text"
                      value={authUsername}
                      onChange={(e) => setAuthUsername(e.target.value)}
                      placeholder="admin"
                      className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[#94A3B8] mb-1 font-medium">
                    {editingNetwork?.authPassHash
                      ? 'Yangi parol (o‘zgartirmaslik uchun bo‘sh qoldiring)'
                      : 'Tarmoq paroli *'}
                  </label>
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder={
                        editingNetwork?.authPassHash ? '••••••••' : 'Parol o‘rnating'
                      }
                      className="w-full pl-3 pr-10 py-2 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#CBD5E1]"
                      aria-label={showPass ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
                    >
                      {showPass ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-[#94A3B8] mb-1 font-medium">Izoh</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tarmoq haqida qisqacha izoh..."
              className="w-full px-3 py-2 rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          <div className="pt-3 border-t border-[#1D2635] flex items-center justify-between gap-2">
            <div>
              {editingNetwork && canDelete && onDelete && (
                confirmDelete ? (
                  <div className="inline-flex items-center gap-2">
                    <span className="text-[#FCA5A5]">O‘chirilsinmi?</span>
                    <button
                      type="button"
                      onClick={() => {
                        onDelete(editingNetwork.id);
                        onClose();
                      }}
                      className="px-2.5 py-1 rounded bg-[#DC2626] hover:bg-[#B91C1C] text-white font-medium"
                    >
                      Ha
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-2 py-1 text-[#94A3B8] hover:text-white"
                    >
                      Yo‘q
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 text-[#F87171] hover:text-[#FCA5A5]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Tarmoqni o‘chirish
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2">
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
                {editingNetwork ? 'Saqlash' : 'Tarmoqni qo‘shish'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
