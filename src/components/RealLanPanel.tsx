import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  Network,
  Plus,
  Radar,
  RefreshCw,
  Server,
  AlertCircle,
} from 'lucide-react';
import { DiscoveredLanHost, LocalNetworkInterface } from '../types/vms';
import { api } from '../utils/api';

interface RealLanPanelProps {
  onAddDiscoveredCamera: (host: DiscoveredLanHost) => void;
  onNotify: (text: string, kind?: 'info' | 'success' | 'warning') => void;
}

export function RealLanPanel({ onAddDiscoveredCamera, onNotify }: RealLanPanelProps) {
  const [interfaces, setInterfaces] = useState<LocalNetworkInterface[]>([]);
  const [hasPrivateLan, setHasPrivateLan] = useState<boolean | null>(null);
  const [loadingIfaces, setLoadingIfaces] = useState(false);
  const [gwReachable, setGwReachable] = useState<boolean | null>(null);
  const [cidr, setCidr] = useState('10.143.33.0/24');
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<{
    subnet: string;
    scannedHosts: number;
    durationMs: number;
    found: DiscoveredLanHost[];
  } | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const [nvrHost, setNvrHost] = useState('10.143.33.10');
  const [nvrPort, setNvrPort] = useState(8000);
  const [nvrProto, setNvrProto] = useState<'hikvision' | 'dahua' | 'onvif' | 'rtsp'>('hikvision');
  const [testingNvr, setTestingNvr] = useState(false);
  const [nvrMsg, setNvrMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadInterfaces = async () => {
    setLoadingIfaces(true);
    try {
      const [res, gw] = await Promise.all([
        api.getNetworkInterfaces(),
        api.checkGatewayStatus().catch(() => null),
      ]);
      setInterfaces(res.interfaces);
      const priv =
        typeof res.hasPrivateLan === 'boolean'
          ? res.hasPrivateLan
          : res.interfaces.some((i) => !i.internal && i.isPrivate);
      setHasPrivateLan(priv);
      setGwReachable(Boolean(gw && gw.reachable && !gw.error));
      const firstPriv = res.interfaces.find((i) => i.isPrivate && i.suggestedSubnet);
      if (firstPriv?.suggestedSubnet) {
        setCidr(firstPriv.suggestedSubnet);
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Interfeyslarni o‘qib bo‘lmadi.',
        'warning'
      );
    } finally {
      setLoadingIfaces(false);
    }
  };

  useEffect(() => {
    loadInterfaces();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleScan = async (e: React.FormEvent) => {
    e.preventDefault();
    setScanError(null);
    setScanning(true);
    try {
      const res = await api.scanSubnet(cidr.trim());
      setScanResult({
        subnet: res.subnet,
        scannedHosts: res.scannedHosts,
        durationMs: res.durationMs,
        found: res.found,
      });
      onNotify(
        `${res.subnet} skanerlandi: ${res.found.length} ta qurilma topildi (${(
          res.durationMs / 1000
        ).toFixed(1)} s).`,
        res.found.length > 0 ? 'success' : 'info'
      );
    } catch (err) {
      setScanError(err instanceof Error ? err.message : 'Skanerlashda xatolik.');
    } finally {
      setScanning(false);
    }
  };

  const handleTestNvr = async (e: React.FormEvent) => {
    e.preventDefault();
    setNvrMsg(null);
    setTestingNvr(true);
    try {
      const res = await api.testNvr(nvrHost.trim(), nvrPort, nvrProto);
      setNvrMsg({ ok: res.ok, text: res.message });
    } catch (err) {
      setNvrMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'NVR tekshiruvida xatolik.',
      });
    } finally {
      setTestingNvr(false);
    }
  };

  return (
    <div className="px-6 py-5 border-b border-[#1A2230] bg-[#0C1118] space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">
            Haqiqiy LAN interfeyslar, skaner va NVR tekshiruvi
          </h2>
          <p className="text-xs text-[#7D8CA3] mt-0.5">
            Kompyuterning real IP kartalarini o‘qiydi va lokal tarmoqdagi (RFC1918) ochiq kamera/NVR
            portlarini tekshiradi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadInterfaces}
            disabled={loadingIfaces}
            className="h-8 px-3 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#222C3C] text-[#CBD5E1] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingIfaces ? 'animate-spin' : ''}`} />
            Interfeyslarni yangilash
          </button>
          <button
            type="button"
            onClick={() =>
              api
                .downloadStreamConfig('go2rtc')
                .then(() => onNotify('go2rtc.yaml yuklab olindi.', 'success'))
                .catch((e) => onNotify(e.message, 'warning'))
            }
            className="h-8 px-3 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#222C3C] text-[#93C5FD] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            go2rtc.yaml
          </button>
        </div>
      </div>

      {hasPrivateLan === false && (
        <div className="p-3.5 rounded-md bg-amber-500/10 border border-amber-500/35 flex items-start gap-2.5 text-xs">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-medium text-amber-200">
              Bulutli ko‘rinish aniqlandi — lokal tarmoqqa ulanib bo‘lmaydi
            </div>
            <p className="text-[#CBD5E1] leading-relaxed">
              Hozir server lokal kompyuteringizda emas, tashqi bulut muhitida ishlayapti, shuning
              uchun <span className="font-mono text-white">10.143.33.x</span> yoki{' '}
              <span className="font-mono text-white">10.144.33.x</span> kameralarini bu yerdan
              skanerlab bo‘lmaydi. Real kameralar bilan ishlash uchun loyihani o‘z Windows
              kompyuteringizga yuklab olib, <span className="font-mono text-white">start-with-gateway.bat</span>{' '}
              yoki <span className="font-mono text-white">build-exe.bat</span> orqali lokal ishga
              tushiring.
            </p>
          </div>
        </div>
      )}

      {gwReachable !== null && (
        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className={`inline-flex items-center gap-1.5 font-mono ${
              gwReachable ? 'text-[#86EFAC]' : 'text-[#FCD34D]'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                gwReachable ? 'bg-[#22C55E]' : 'bg-[#F59E0B]'
              }`}
            />
            {gwReachable
              ? 'go2rtc RTSP shlyuzi faol — real kameralar jonli ko‘rsatishga tayyor'
              : 'go2rtc RTSP shlyuzi ishlamayapti (jonli RTSP video uchun start-with-gateway.bat ni ishga tushiring)'}
          </span>
        </div>
      )}

      {/* Real OS Interfaces */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {interfaces.length === 0 ? (
          <div className="text-xs text-[#64748B]">
            {loadingIfaces ? 'Interfeyslar o‘qilmoqda...' : 'IPv4 interfeyslar topilmadi.'}
          </div>
        ) : (
          interfaces.slice(0, 6).map((ifc, idx) => (
            <button
              key={`${ifc.name}-${ifc.address}-${idx}`}
              type="button"
              onClick={() => {
                if (ifc.suggestedSubnet) setCidr(ifc.suggestedSubnet);
              }}
              className="text-left p-3 rounded-md bg-[#101620] hover:bg-[#141D2B] border border-[#1E2837] transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-white truncate flex items-center gap-1.5">
                  <Network className="w-3.5 h-3.5 text-[#60A5FA] shrink-0" />
                  {ifc.name}
                </span>
                <span className="text-[11px] font-mono text-[#7D8CA3]">
                  {ifc.internal ? 'Loopback' : ifc.isPrivate ? 'LAN' : 'Tashqi'}
                </span>
              </div>
              <div className="mt-1 text-xs font-mono tabular-nums text-[#E6ECF5]">
                {ifc.address} <span className="text-[#5B6B82]">/ {ifc.netmask}</span>
              </div>
              <div className="mt-0.5 text-[11px] font-mono text-[#5B6B82] truncate">
                MAC: {ifc.mac}
                {ifc.suggestedSubnet ? ` · Skaner: ${ifc.suggestedSubnet}` : ''}
              </div>
            </button>
          ))
        )}
      </div>

      {/* Scanner & NVR Probe side-by-side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
        {/* Real Subnet Scanner */}
        <form
          onSubmit={handleScan}
          className="p-4 rounded-md bg-[#101620] border border-[#1E2837] space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Radar className="w-4 h-4 text-[#60A5FA]" />
            Lokal tarmoqni TCP skanerlash (554, 8000, 37777, 80, 443)
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={cidr}
              onChange={(e) => setCidr(e.target.value)}
              placeholder="10.143.33.0/24 | 10.144.33.1-50 | 10.144.33.10"
              className="flex-1 min-w-[160px] h-9 px-3 text-xs font-mono rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
            />
            <button
              type="submit"
              disabled={scanning}
              className="h-9 px-4 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {scanning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Radar className="w-3.5 h-3.5" />}
              {scanning ? 'Skanerlanmoqda...' : 'Skanerlash'}
            </button>
          </div>
          {scanError && (
            <div className="text-xs text-[#FCA5A5] flex items-start gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{scanError}</span>
            </div>
          )}
          {scanResult && (
            <div className="space-y-2 pt-1">
              <div className="text-[11px] font-mono text-[#7D8CA3]">
                {scanResult.subnet} · {scanResult.scannedHosts} manzil ·{' '}
                {(scanResult.durationMs / 1000).toFixed(1)} s · {scanResult.found.length} topildi
              </div>
              {scanResult.found.length > 0 && (
                <div className="max-h-44 overflow-y-auto divide-y divide-[#1A2332] border border-[#1E2837] rounded-md">
                  {scanResult.found.map((host) => (
                    <div
                      key={host.ip}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs bg-[#0D131C]"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-white tabular-nums">
                          {host.ip}{' '}
                          <span className="text-[#4ADE80] text-[11px]">
                            ({host.latencyMs} ms)
                          </span>
                        </div>
                        <div className="text-[11px] text-[#7D8CA3] truncate">
                          {host.vendorHint} · portlar: {host.openPorts.join(', ')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onAddDiscoveredCamera(host)}
                        className="h-7 px-2.5 rounded bg-[#1B2A42] hover:bg-[#3B82F6] text-[#93C5FD] hover:text-white text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        Qo‘shish
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </form>

        {/* Real NVR / Camera Port Check */}
        <form
          onSubmit={handleTestNvr}
          className="p-4 rounded-md bg-[#101620] border border-[#1E2837] space-y-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Server className="w-4 h-4 text-[#60A5FA]" />
            NVR / IP kamera portini tezkor tekshirish
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_92px_132px] gap-2">
            <input
              type="text"
              value={nvrHost}
              onChange={(e) => setNvrHost(e.target.value)}
              placeholder="10.144.33.10"
              className="h-9 px-3 text-xs font-mono rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
            />
            <input
              type="number"
              min={1}
              max={65535}
              value={nvrPort}
              onChange={(e) => setNvrPort(Number(e.target.value) || 8000)}
              className="h-9 px-2.5 text-xs font-mono tabular-nums rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
            />
            <select
              value={nvrProto}
              onChange={(e) => {
                const next = e.target.value as typeof nvrProto;
                setNvrProto(next);
                setNvrPort(
                  next === 'hikvision'
                    ? 8000
                    : next === 'dahua'
                    ? 37777
                    : next === 'onvif'
                    ? 80
                    : 554
                );
              }}
              className="h-9 px-2.5 text-xs rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
            >
              <option value="hikvision">Hikvision</option>
              <option value="dahua">Dahua</option>
              <option value="onvif">ONVIF</option>
              <option value="rtsp">RTSP</option>
            </select>
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="submit"
              disabled={testingNvr}
              className="h-8 px-3.5 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#243044] text-[#E6ECF5] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {testingNvr ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Server className="w-3.5 h-3.5 text-[#60A5FA]" />}
              Ulanishni tekshirish
            </button>
          </div>
          {nvrMsg && (
            <div
              className={`text-xs flex items-start gap-1.5 ${
                nvrMsg.ok ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
              }`}
            >
              {nvrMsg.ok ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              )}
              <span>{nvrMsg.text}</span>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
