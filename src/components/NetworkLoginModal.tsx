import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Loader2, Lock, ShieldCheck, X, AlertCircle } from 'lucide-react';
import { NetworkGroup } from '../types/vms';
import { verifyNetworkSecret } from '../utils/auth';

interface NetworkLoginModalProps {
  network: NetworkGroup | null;
  onClose: () => void;
  onSuccess: (networkId: string, openCamerasAfter: boolean) => void;
  openCamerasAfter?: boolean;
}

export function NetworkLoginModal({
  network,
  onClose,
  onSuccess,
  openCamerasAfter = false,
}: NetworkLoginModalProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberSession, setRememberSession] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!network) return;
    setUsername(network.authUsername || 'admin');
    setPassword('');
    setShowPassword(false);
    setError('');
    setLoading(false);
  }, [network]);

  if (!network) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!username.trim() || !password) {
      setError('Login va parolni kiriting.');
      return;
    }

    setLoading(true);
    await new Promise((r) => setTimeout(r, 420));

    const userMatches =
      !network.authUsername ||
      username.trim().toLowerCase() === network.authUsername.toLowerCase();
    const passMatches = verifyNetworkSecret(password, network.authPassHash);

    setLoading(false);

    if (!userMatches || !passMatches) {
      setError('Login yoki parol noto‘g‘ri. Qayta urinib ko‘ring.');
      return;
    }

    onSuccess(network.id, openCamerasAfter);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-[#101620] border border-[#243044] rounded-lg shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="net-login-title"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#1D2635] flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-md bg-[#1A2638] border border-[#2B3D57] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4 text-[#60A5FA]" />
            </div>
            <div className="min-w-0">
              <h2 id="net-login-title" className="text-sm font-semibold text-white truncate">
                Himoyalangan tarmoqqa kirish
              </h2>
              <p className="text-xs text-[#94A3B8] truncate mt-0.5">{network.name}</p>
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

        {/* Network details summary */}
        <div className="px-5 py-3 bg-[#0C1119] border-b border-[#1A2230] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-[#8C9BB0]">
          <span>{network.subnet}</span>
          <span aria-hidden="true">·</span>
          <span>
            {network.protocol} :{network.port}
          </span>
          <span aria-hidden="true">·</span>
          <span className="inline-flex items-center gap-1 font-sans text-[#93C5FD]">
            <ShieldCheck className="w-3.5 h-3.5" />
            {network.encryption}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          {error && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-md bg-[#2A1719] border border-[#5C2328] text-[#FCA5A5]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label
              htmlFor="net-login-username"
              className="block text-[#94A3B8] mb-1.5 font-medium"
            >
              Login (foydalanuvchi nomi)
            </label>
            <input
              id="net-login-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Masalan: admin"
              className="w-full px-3 py-2.5 rounded-md bg-[#141B26] border border-[#243044] text-white placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          <div>
            <label
              htmlFor="net-login-password"
              className="block text-[#94A3B8] mb-1.5 font-medium"
            >
              Tarmoq paroli
            </label>
            <div className="relative">
              <input
                id="net-login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Parolni kiriting"
                className="w-full pl-3 pr-10 py-2.5 rounded-md bg-[#141B26] border border-[#243044] text-white placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#CBD5E1] transition-colors"
                aria-label={showPassword ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-[#94A3B8] cursor-pointer">
              <input
                type="checkbox"
                checked={rememberSession}
                onChange={(e) => setRememberSession(e.target.checked)}
                className="accent-[#3B82F6]"
              />
              Ushbu sessiyada ochiq saqlash
            </label>
          </div>

          {network.demoHint && (
            <div className="px-3 py-2 rounded-md bg-[#131A26] border border-[#1E2A3C] text-[11px] text-[#7D8CA3]">
              Sinov uchun kirish ma’lumotlari:{' '}
              <span className="font-mono text-[#CBD5E1]">{network.demoHint}</span>
            </div>
          )}

          <div className="pt-2 border-t border-[#1D2635] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-md text-[#94A3B8] hover:text-white transition-colors"
            >
              Bekor qilish
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-4 py-2 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-70 text-white font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Kirish va ulanish
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
