import React, { useState } from 'react';
import { Eye, EyeOff, Loader2, Lock, ShieldCheck } from 'lucide-react';
import { AuthUser } from '../types/vms';
import { api } from '../utils/api';

interface AuthGateModalProps {
  needsSetup: boolean;
  envAdminConfigured: boolean;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

export function AuthGateModal({
  needsSetup,
  envAdminConfigured,
  onAuthenticated,
}: AuthGateModalProps) {
  const [username, setUsername] = useState(needsSetup ? 'admin' : '');
  const [displayName, setDisplayName] = useState('Bosh Administrator');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const u = username.trim();
    if (!u || !password) {
      setError('Login va parolni kiriting.');
      return;
    }

    if (needsSetup) {
      if (password.length < 6) {
        setError('Parol kamida 6 ta belgidan iborat bo‘lishi kerak.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Kiritilgan parollar bir-biriga mos emas.');
        return;
      }
    }

    setLoading(true);
    try {
      const res = needsSetup
        ? await api.setupFirstAdmin({
            username: u,
            displayName: displayName.trim() || 'Administrator',
            password,
          })
        : await api.login({ username: u, password });
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kirishda xatolik yuz berdi.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-screen w-screen bg-[#0A0D12] text-[#E6ECF5] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#101620] border border-[#1E2837] rounded-xl p-6 sm:p-8 space-y-6 shadow-2xl">
        <div className="space-y-2">
          <div className="w-10 h-10 rounded-lg bg-[#142033] border border-[#24344E] flex items-center justify-center text-[#60A5FA]">
            {needsSetup ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
          </div>
          <h1 className="text-xl font-semibold text-white tracking-tight">
            {needsSetup
              ? 'Ko‘zgu VMS — Birinchi ishga tushirish'
              : 'Ko‘zgu VMS — Tizimga kirish'}
          </h1>
          <p className="text-xs leading-relaxed text-[#8C9BB0]">
            {needsSetup
              ? 'Xavfsizlik uchun asosiy Administrator hisobini yarating. Parol server tomonida scrypt bilan shifrlab saqlanadi.'
              : envAdminConfigured
              ? 'Boshqaruv paneliga kirish uchun login va parolingizni kiriting (env admin: admin).'
              : 'Kameralar, tarmoqlar va AI kadr qidiruviga kirish uchun hisobingiz bilan kiring.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="auth-user"
              className="block text-xs font-medium text-[#94A3B8] mb-1.5"
            >
              Login
            </label>
            <input
              id="auth-user"
              type="text"
              autoComplete="username"
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Masalan: admin"
              className="w-full h-10 px-3 text-sm rounded-md bg-[#141B26] border border-[#222C3C] text-white placeholder-[#5B6B82] focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          {needsSetup && (
            <div>
              <label
                htmlFor="auth-name"
                className="block text-xs font-medium text-[#94A3B8] mb-1.5"
              >
                Ko‘rinadigan ism
              </label>
              <input
                id="auth-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Bosh Administrator"
                className="w-full h-10 px-3 text-sm rounded-md bg-[#141B26] border border-[#222C3C] text-white placeholder-[#5B6B82] focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-pass"
              className="block text-xs font-medium text-[#94A3B8] mb-1.5"
            >
              Parol
            </label>
            <div className="relative">
              <input
                id="auth-pass"
                type={showPass ? 'text' : 'password'}
                autoComplete={needsSetup ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={needsSetup ? 'Kamida 6 ta belgi' : 'Parolingiz'}
                className="w-full h-10 pl-3 pr-10 text-sm rounded-md bg-[#141B26] border border-[#222C3C] text-white placeholder-[#5B6B82] focus:outline-none focus:border-[#3B82F6]"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-white transition-colors cursor-pointer"
                aria-label={showPass ? 'Parolni yashirish' : 'Parolni ko‘rsatish'}
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {needsSetup && (
            <div>
              <label
                htmlFor="auth-confirm"
                className="block text-xs font-medium text-[#94A3B8] mb-1.5"
              >
                Parolni tasdiqlang
              </label>
              <input
                id="auth-confirm"
                type={showPass ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Parolni qayta kiriting"
                className="w-full h-10 px-3 text-sm rounded-md bg-[#141B26] border border-[#222C3C] text-white placeholder-[#5B6B82] focus:outline-none focus:border-[#3B82F6]"
              />
            </div>
          )}

          {error && (
            <div className="px-3 py-2 rounded-md bg-[#381619] border border-[#61282F] text-xs text-[#FCA5A5]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-10 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-60 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {needsSetup ? 'Admin hisobini yaratish va kirish' : 'Tizimga kirish'}
          </button>
        </form>

        <p className="text-[11px] text-[#5B6B82] text-center">
          Sessiya faqat operativ xotirada saqlanadi · Barcha himoyalangan API lar serverda
          tekshiriladi
        </p>
      </div>
    </div>
  );
}
