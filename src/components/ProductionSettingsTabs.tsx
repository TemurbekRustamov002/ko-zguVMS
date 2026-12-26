import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FolderOpen,
  HardDrive,
  Loader2,
  Plus,
  RefreshCw,
  Server,
  Shield,
  Trash2,
} from 'lucide-react';
import { AuthUser, BackupFileInfo, SystemInfo, UserRole } from '../types/vms';
import { api, getDesktopBridge } from '../utils/api';

interface UsersPanelProps {
  currentUser: AuthUser;
  onNotify: (text: string, kind?: 'info' | 'success' | 'warning') => void;
  onLogout: () => void;
}

export function UsersSettingsPanel({ currentUser, onNotify, onLogout }: UsersPanelProps) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('operator');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOpenMode = currentUser.id === 'local-open';
  const isAdmin = currentUser.role === 'admin';

  const loadUsers = async () => {
    if (isOpenMode || !isAdmin) return;
    setLoading(true);
    try {
      const res = await api.listUsers();
      setUsers(res.users);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Ro‘yxatni o‘qib bo‘lmadi.', 'warning');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpenMode, isAdmin]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      await api.createUser({
        username: username.trim(),
        displayName: displayName.trim() || username.trim(),
        password,
        role,
      });
      setUsername('');
      setDisplayName('');
      setPassword('');
      onNotify('Yangi foydalanuvchi muvaffaqiyatli yaratildi.', 'success');
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Yaratishda xatolik.');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (u: AuthUser) => {
    try {
      await api.deleteUser(u.id);
      onNotify(`«${u.username}» hisobi o‘chirildi.`, 'info');
      await loadUsers();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'O‘chirishda xatolik.', 'warning');
    }
  };

  if (isOpenMode) {
    return (
      <div className="space-y-5">
        <div className="pb-4 border-b border-[#1A2332]">
          <h2 className="text-base font-semibold text-white">Foydalanuvchilar va kirish rejimi</h2>
          <p className="text-xs text-[#7D8CA3] mt-1">
            Tizim hozir ochiq rejimda ishlamoqda — login va parol so‘ralmaydi
          </p>
        </div>

        <div className="p-4 rounded-md bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3 text-xs">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <div className="text-emerald-200 font-medium">
              Ochiq rejim faol (login va parolsiz)
            </div>
            <p className="text-[#CBD5E1] leading-relaxed">
              Dastur ochilishi bilan barcha bo‘limlar, kameralar, tarmoqlar, AI kadr qidiruvi va
              Excel hisobotlari darhol ishlaydi. Keyinchalik xavfsizlik parolini yoqmoqchi
              bo‘lsangiz, <span className="font-mono text-white">.env</span> faylida{' '}
              <span className="font-mono text-white">KOZGU_REQUIRE_AUTH=true</span> qiymatini
              belgilash kifoya.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-[#1A2332] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">Foydalanuvchilar va kirish rollari</h2>
          <p className="text-xs text-[#7D8CA3] mt-1">
            Server tomonida `scrypt` bilan shifrlangan hisoblar va Admin / Operator huquqlari
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="h-8 px-3 rounded-md bg-[#381619] hover:bg-[#4B1D22] border border-[#61282F] text-[#FCA5A5] text-xs font-medium cursor-pointer"
        >
          Sessiyadan chiqish
        </button>
      </div>

      <div className="p-4 rounded-md bg-[#0D131C] border border-[#1E2837] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <Shield className="w-4 h-4 text-[#60A5FA]" />
          <div>
            <div className="text-white font-medium">
              {currentUser.displayName} ({currentUser.username})
            </div>
            <div className="text-[#7D8CA3]">
              Joriy rol:{' '}
              <span className="text-[#86EFAC] font-medium">
                {currentUser.role === 'admin' ? 'Administrator' : 'Operator'}
              </span>
            </div>
          </div>
        </div>
        <span className="text-[#64748B] font-mono">Bearer sessiya faol</span>
      </div>

      {!isAdmin ? (
        <div className="text-xs text-[#8C9BB0]">
          Yangi foydalanuvchi qo‘shish yoki o‘chirish faqat Administrator hisobi orqali amalga
          oshiriladi.
        </div>
      ) : (
        <>
          <form onSubmit={handleCreate} className="space-y-3 pt-2 border-t border-[#18212F]">
            <div className="text-xs font-medium text-[#CBD5E1]">Yangi hisob qo‘shish</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Login (masalan: operator1)"
                className="h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
                required
              />
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ism-familiya"
                className="h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
              />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Parol (kamida 6 belgi)"
                className="h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
                required
              />
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
              >
                <option value="operator">Operator</option>
                <option value="admin">Administrator</option>
              </select>
            </div>
            {error && <div className="text-xs text-[#FCA5A5]">{error}</div>}
            <button
              type="submit"
              disabled={creating}
              className="h-8 px-4 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Foydalanuvchi qo‘shish
            </button>
          </form>

          <div className="pt-2 border-t border-[#18212F]">
            <div className="flex items-center justify-between mb-2">
              <div className="text-xs font-medium text-[#94A3B8]">
                Barcha hisoblar ({users.length} ta)
              </div>
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#60A5FA]" />}
            </div>
            <div className="divide-y divide-[#18212F] text-xs">
              {users.map((u) => (
                <div key={u.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-white font-medium">
                      {u.displayName}{' '}
                      <span className="font-mono text-[#7D8CA3] font-normal">@{u.username}</span>
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      {u.role === 'admin' ? 'Administrator' : 'Operator'}
                      {u.lastLoginAt
                        ? ` · Oxirgi kirish: ${new Date(u.lastLoginAt).toLocaleString('uz-UZ')}`
                        : ''}
                    </div>
                  </div>
                  {u.id !== currentUser.id && (
                    <button
                      type="button"
                      onClick={() => handleDelete(u)}
                      className="p-1.5 rounded bg-[#141B26] hover:bg-[#381619] text-[#7D8CA3] hover:text-[#FCA5A5] cursor-pointer"
                      title="O‘chirish"
                      aria-label="Foydalanuvchini o‘chirish"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

interface GatewayPanelProps {
  currentUser: AuthUser;
  onNotify: (text: string, kind?: 'info' | 'success' | 'warning') => void;
}

export function GatewayAndExePanel({ currentUser, onNotify }: GatewayPanelProps) {
  const [sysInfo, setSysInfo] = useState<SystemInfo | null>(null);
  const [backups, setBackups] = useState<BackupFileInfo[]>([]);
  const [gatewayUrl, setGatewayUrl] = useState('http://127.0.0.1:1984');
  const [gwStatus, setGwStatus] = useState<{
    reachable: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);
  const [checking, setChecking] = useState(false);
  const [savingBackup, setSavingBackup] = useState(false);
  const desktop = getDesktopBridge();

  const loadAll = async () => {
    try {
      const [info, bkp] = await Promise.all([api.getSystemInfo(), api.listBackups()]);
      setSysInfo(info);
      setGatewayUrl(info.streamGatewayUrl);
      setBackups(bkp.files);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Tizim ma’lumotlarini o‘qib bo‘lmadi.', 'warning');
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCheckGateway = async () => {
    setChecking(true);
    setGwStatus(null);
    try {
      if (currentUser.role === 'admin' && gatewayUrl.trim()) {
        await api.saveGatewayUrl(gatewayUrl.trim());
      }
      const res = await api.checkGatewayStatus(gatewayUrl.trim());
      setGwStatus({
        reachable: res.reachable && !res.error,
        latencyMs: res.latencyMs,
        message: res.error
          ? res.error
          : `Shlyuz faol (${res.latencyMs} ms) · ${res.streamCount ?? 0} ta oqim ro‘yxatda.`,
      });
    } catch (err) {
      setGwStatus({
        reachable: false,
        message: err instanceof Error ? err.message : 'Shlyuz tekshirilmadi.',
      });
    } finally {
      setChecking(false);
    }
  };

  const handleCriticalBackup = async () => {
    setSavingBackup(true);
    try {
      const res = await api.createCriticalBackup();
      onNotify(`Kritik zaxira saqlandi: ${res.fileName}`, 'success');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Zaxira saqlashda xatolik.', 'warning');
    } finally {
      setSavingBackup(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-[#1A2332]">
        <h2 className="text-base font-semibold text-white">RTSP / NVR shlyuzi va Windows .exe</h2>
        <p className="text-xs text-[#7D8CA3] mt-1">
          go2rtc / MediaMTX konfiguratsiyalari, server ma’lumotlar bazasi, D:\KozguVMS_Kritik zaxira
          va Windows dasturini yig‘ish
        </p>
      </div>

      {/* RTSP Gateway Section */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <Server className="w-4 h-4 text-[#60A5FA]" />
          RTSP → WebRTC/HLS shlyuzi (go2rtc / MediaMTX)
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={gatewayUrl}
            onChange={(e) => setGatewayUrl(e.target.value)}
            placeholder="http://127.0.0.1:1984"
            className="flex-1 min-w-[220px] h-9 px-3 text-xs font-mono rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
          />
          <button
            type="button"
            onClick={handleCheckGateway}
            disabled={checking}
            className="h-9 px-3.5 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#243044] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
            Tekshirish
          </button>
        </div>
        {gwStatus && (
          <div
            className={`text-xs flex items-start gap-1.5 ${
              gwStatus.reachable ? 'text-[#86EFAC]' : 'text-[#FCD34D]'
            }`}
          >
            {gwStatus.reachable ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            )}
            <span>{gwStatus.message}</span>
          </div>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() =>
              api
                .downloadStreamConfig('go2rtc')
                .then(() => onNotify('go2rtc.yaml yuklab olindi.', 'success'))
                .catch((e) => onNotify(e.message, 'warning'))
            }
            className="h-8 px-3 rounded-md bg-[#1B2A42] hover:bg-[#3B82F6] text-[#93C5FD] hover:text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            go2rtc.yaml yuklab olish
          </button>
          <button
            type="button"
            onClick={() =>
              api
                .downloadStreamConfig('mediamtx')
                .then(() => onNotify('mediamtx.yml yuklab olindi.', 'success'))
                .catch((e) => onNotify(e.message, 'warning'))
            }
            className="h-8 px-3 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#243044] text-[#CBD5E1] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            mediamtx.yml yuklab olish
          </button>
        </div>
      </div>

      {/* Server Storage & Critical Backup */}
      <div className="pt-4 border-t border-[#18212F] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <HardDrive className="w-4 h-4 text-[#60A5FA]" />
            Server bazasi va kritik zaxira papkasi
          </div>
          {currentUser.role === 'admin' && (
            <button
              type="button"
              disabled={savingBackup}
              onClick={handleCriticalBackup}
              className="h-8 px-3 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {savingBackup ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <HardDrive className="w-3.5 h-3.5" />}
              Kritik zaxira yaratish
            </button>
          )}
        </div>

        <div className="p-3.5 rounded-md bg-[#0D131C] border border-[#1E2837] space-y-1.5 text-xs">
          <div className="flex flex-wrap justify-between gap-2">
            <span className="text-[#7D8CA3]">Ma’lumotlar papkasi (flesh/USB):</span>
            <span className="font-mono text-[#E6ECF5] break-all">{sysInfo?.dataDir ?? '...'}</span>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <span className="text-[#7D8CA3]">Kritik zaxira papkasi:</span>
            <span className="font-mono text-[#86EFAC] break-all">
              {sysInfo?.backupDir ?? '...'}
            </span>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <span className="text-[#7D8CA3]">Server / AI holati:</span>
            <span className="font-mono text-[#CBD5E1]">
              {sysInfo ? `${sysInfo.platform} · Node ${sysInfo.nodeVersion}` : '...'} · AI:{' '}
              {sysInfo?.aiConfigured ? 'ulangan' : 'kalit yo‘q'}
            </span>
          </div>
          {desktop && (
            <div className="pt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => desktop.openFolder('data')}
                className="h-7 px-2.5 rounded bg-[#141B26] hover:bg-[#1E293B] border border-[#243044] text-xs text-[#CBD5E1] inline-flex items-center gap-1 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Ma’lumotlar papkasini ochish
              </button>
              <button
                type="button"
                onClick={() => desktop.openFolder('backup')}
                className="h-7 px-2.5 rounded bg-[#141B26] hover:bg-[#1E293B] border border-[#243044] text-xs text-[#CBD5E1] inline-flex items-center gap-1 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                D:\KozguVMS_Kritik ni ochish
              </button>
            </div>
          )}
        </div>

        {backups.length > 0 && (
          <div className="max-h-36 overflow-y-auto divide-y divide-[#18212F] border border-[#1E2837] rounded-md text-xs">
            {backups.map((b) => (
              <div
                key={`${b.folder}-${b.fileName}`}
                className="px-3 py-2 flex items-center justify-between gap-3 bg-[#0D131C]"
              >
                <span className="font-mono text-[#E6ECF5] truncate">
                  {b.folder}/{b.fileName}
                </span>
                <span className="font-mono tabular-nums text-[#64748B] whitespace-nowrap">
                  {(b.sizeBytes / 1024).toFixed(1)} KB
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Windows EXE Packaging Guide Summary */}
      <div className="pt-4 border-t border-[#18212F] space-y-2 text-xs text-[#94A3B8]">
        <div className="font-semibold text-white">Windows `.exe` va Portable USB yig‘ish</div>
        <p className="leading-relaxed">
          Loyihada <code className="font-mono text-[#93C5FD]">build-exe.bat</code>,{' '}
          <code className="font-mono text-[#93C5FD]">electron/main.cjs</code> va{' '}
          <code className="font-mono text-[#93C5FD]">electron-builder.yml</code> tayyorlangan.
          Windows kompyuterda Node.js o‘rnatib,{' '}
          <code className="font-mono text-[#E6ECF5]">build-exe.bat</code> ni ishga tushirsangiz{' '}
          <code className="font-mono text-[#86EFAC]">release\</code> papkasida o‘rnatiluvchi va
          fleshka uchun Portable <code className="font-mono text-[#86EFAC]">.exe</code> yaratiladi.
        </p>
      </div>
    </div>
  );
}
