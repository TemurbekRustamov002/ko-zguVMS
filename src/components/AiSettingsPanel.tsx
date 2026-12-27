import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Plus,
  Power,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  AiKeyInfo,
  AiModelId,
  AiStatusResponse,
  AiThinkingLevel,
} from '../types/vms';
import { api } from '../utils/api';

interface AiSettingsPanelProps {
  initialStatus?: AiStatusResponse | null;
  onStatusChange?: (status: AiStatusResponse) => void;
  onNotify: (text: string, kind?: 'info' | 'success' | 'warning') => void;
}

const THINKING_OPTIONS: Array<{ value: AiThinkingLevel; label: string; hint: string }> = [
  { value: 'minimal', label: 'Minimal', hint: 'Eng tez javob (tavsiya etiladi)' },
  { value: 'low', label: 'Past', hint: 'Tezkor mantiqiy tekshiruv' },
  { value: 'medium', label: 'O‘rtacha', hint: 'Balanslangan aniqlik va tezlik' },
  { value: 'high', label: 'Yuqori', hint: 'Chuqur tahlil (sekinroq)' },
];

function formatClock(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('uz-UZ', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function keyStatusLabel(k: AiKeyInfo): { text: string; tone: string } {
  if (!k.enabled) return { text: 'O‘chirilgan', tone: 'text-[#64748B]' };
  switch (k.status) {
    case 'active':
      return { text: 'Faol', tone: 'text-[#4ADE80]' };
    case 'rate_limited':
      return { text: 'Limitda (429)', tone: 'text-[#FCD34D]' };
    case 'error':
      return { text: 'Xato', tone: 'text-[#FCA5A5]' };
    default:
      return { text: 'Tekshirilmagan', tone: 'text-[#94A3B8]' };
  }
}

export function AiSettingsPanel({
  initialStatus,
  onStatusChange,
  onNotify,
}: AiSettingsPanelProps) {
  const [status, setStatus] = useState<AiStatusResponse | null>(initialStatus ?? null);
  const [loading, setLoading] = useState(!initialStatus);
  const [savingSettings, setSavingSettings] = useState(false);
  const [testingGlobal, setTestingGlobal] = useState(false);
  const [testingKeyId, setTestingKeyId] = useState<string | null>(null);
  const [busyKeyId, setBusyKeyId] = useState<string | null>(null);
  const [diagnostic, setDiagnostic] = useState<{
    ok: boolean;
    text: string;
    detail?: string;
  } | null>(null);

  // Editable model & limits state
  const [model, setModel] = useState<AiModelId>(initialStatus?.model ?? 'gemini-3.5-flash-lite');
  const [thinkingLevel, setThinkingLevel] = useState<AiThinkingLevel>(
    initialStatus?.thinkingLevel ?? 'minimal'
  );
  const [dailyLimit, setDailyLimit] = useState(String(initialStatus?.limits.dailyLimit ?? 250));
  const [minuteLimit, setMinuteLimit] = useState(String(initialStatus?.limits.minuteLimit ?? 12));
  const [maxFrames, setMaxFrames] = useState(
    String(initialStatus?.limits.maxFramesPerSearch ?? 8)
  );
  const [autoFailover, setAutoFailover] = useState(initialStatus?.limits.autoFailover ?? true);

  // Add key form state (raw key is sent strictly to server, never saved in browser storage)
  const [newLabel, setNewLabel] = useState('');
  const [newApiKey, setNewApiKey] = useState('');
  const [showKeyText, setShowKeyText] = useState(false);
  const [addingKey, setAddingKey] = useState(false);
  const [testAfterAdd, setTestAfterAdd] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const applyStatus = useCallback(
    (next: AiStatusResponse) => {
      setStatus(next);
      setModel(next.model);
      setThinkingLevel(next.thinkingLevel);
      setDailyLimit(String(next.limits.dailyLimit));
      setMinuteLimit(String(next.limits.minuteLimit));
      setMaxFrames(String(next.limits.maxFramesPerSearch));
      setAutoFailover(next.limits.autoFailover);
      onStatusChange?.(next);
    },
    [onStatusChange]
  );

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const next = await api.getAiStatus();
      applyStatus(next);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'AI holatini yuklab bo‘lmadi.',
        'warning'
      );
    } finally {
      setLoading(false);
    }
  }, [applyStatus, onNotify]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    try {
      const updated = await api.updateAiSettings({
        model,
        thinkingLevel,
        dailyLimit: Number(dailyLimit) || 250,
        minuteLimit: Number(minuteLimit) || 12,
        maxFramesPerSearch: Number(maxFrames) || 8,
        autoFailover,
      });
      applyStatus(updated);
      onNotify('AI model va limit sozlamalari saqlandi.', 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Sozlamalarni saqlashda xatolik.',
        'warning'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleTest = async (keyId?: string) => {
    if (keyId) setTestingKeyId(keyId);
    else setTestingGlobal(true);
    setDiagnostic(null);
    try {
      const res = await api.testAiConnection(keyId);
      applyStatus(res.status);
      if (res.ok) {
        const msg = `AI tayyor (${res.latencyMs ?? 0} ms) · ${res.keyLabel ?? ''} · ${res.model ?? ''}`;
        setDiagnostic({
          ok: true,
          text: msg,
          detail: res.reply ? `Javob: ${res.reply}` : undefined,
        });
        onNotify(msg, 'success');
      } else {
        setDiagnostic({
          ok: false,
          text: res.error || 'AI ulanishida xatolik aniqlandi.',
        });
        onNotify(res.error || 'AI tekshiruvida xatolik.', 'warning');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'AI ulanishini tekshirib bo‘lmadi.';
      setDiagnostic({ ok: false, text: msg });
      onNotify(msg, 'warning');
    } finally {
      setTestingGlobal(false);
      setTestingKeyId(null);
    }
  };

  const handleAddKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newApiKey.trim();
    if (cleaned.length < 16) {
      onNotify('API kalitni to‘liq kiriting (kamida 16 ta belgi).', 'warning');
      return;
    }
    setAddingKey(true);
    try {
      const res = await api.addAiKey({
        label: newLabel.trim(),
        apiKey: cleaned,
      });
      setNewLabel('');
      setNewApiKey('');
      setShowKeyText(false);
      applyStatus(res.status);
      onNotify(`«${res.key.label}» kaliti qo‘shildi.`, 'success');

      if (testAfterAdd) {
        await handleTest(res.key.id);
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Kalit qo‘shishda xatolik.',
        'warning'
      );
    } finally {
      setAddingKey(false);
    }
  };

  const handlePatchKey = async (
    id: string,
    patch: { enabled?: boolean; resetStatus?: boolean; move?: 'up' | 'down' },
    successMsg?: string
  ) => {
    setBusyKeyId(id);
    try {
      const next = await api.patchAiKey(id, patch);
      applyStatus(next);
      if (successMsg) onNotify(successMsg, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Kalitni yangilab bo‘lmadi.', 'warning');
    } finally {
      setBusyKeyId(null);
    }
  };

  const handleDeleteKey = async (id: string) => {
    setBusyKeyId(id);
    try {
      const next = await api.deleteAiKey(id);
      applyStatus(next);
      setConfirmDeleteId(null);
      onNotify('API kaliti ro‘yxatdan o‘chirildi.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Kalitni o‘chirib bo‘lmadi.', 'warning');
    } finally {
      setBusyKeyId(null);
    }
  };

  const selectedModelMeta = status?.availableModels.find((m) => m.id === model);
  const dailyPct =
    status && status.limits.dailyLimit > 0
      ? Math.min(100, Math.round((status.usage.dailyUsed / status.limits.dailyLimit) * 100))
      : 0;
  const minutePct =
    status && status.limits.minuteLimit > 0
      ? Math.min(100, Math.round((status.usage.minuteUsed / status.limits.minuteLimit) * 100))
      : 0;

  const overallDot =
    status?.overallStatus === 'ready'
      ? 'bg-[#22C55E]'
      : status?.overallStatus === 'rate_limited'
      ? 'bg-[#F59E0B]'
      : 'bg-[#EF4444]';

  const overallTextTone =
    status?.overallStatus === 'ready'
      ? 'text-[#4ADE80]'
      : status?.overallStatus === 'rate_limited'
      ? 'text-[#FCD34D]'
      : 'text-[#FCA5A5]';

  const overallTitle =
    status?.overallStatus === 'ready'
      ? 'AI ulangan va tayyor'
      : status?.overallStatus === 'rate_limited'
      ? 'Limitga yetildi'
      : status?.overallStatus === 'no_key'
      ? 'API kalit ulanmagan'
      : 'AI ulanishida xato';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-4 border-b border-[#1A2332] flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">AI boshqaruvi</h2>
          <p className="text-xs text-[#7D8CA3] mt-1">
            Gemini API kalitlari, avtomatik zaxira almashish, model va kunlik/daqiqalik limitlar
            shu yerdan boshqariladi.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="h-8 px-3 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#222C3C] text-[#CBD5E1] hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Yangilash
          </button>
          <button
            type="button"
            onClick={() => handleTest()}
            disabled={testingGlobal || !status || status.keys.filter((k) => k.enabled).length === 0}
            className="h-8 px-3.5 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
          >
            {testingGlobal ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Zap className="w-3.5 h-3.5" />
            )}
            AI ulanishini tekshirish
          </button>
        </div>
      </div>

      {/* Live Status Banner */}
      {status && (
        <div className="py-3 px-4 rounded-md bg-[#0D131C] border border-[#1E2837] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${overallDot}`} />
            <div className="min-w-0">
              <div className={`text-sm font-medium ${overallTextTone}`}>{overallTitle}</div>
              <div className="text-xs text-[#8C9BB0] mt-0.5">{status.overallMessage}</div>
            </div>
          </div>
          <div className="text-xs font-mono tabular-nums text-[#7D8CA3] shrink-0">
            {status.model} · {status.keys.filter((k) => k.enabled).length} faol kalit
          </div>
        </div>
      )}

      {/* Diagnostic Reply Banner */}
      {diagnostic && (
        <div
          className={`flex items-start gap-2.5 px-4 py-3 rounded-md border text-xs ${
            diagnostic.ok
              ? 'bg-[#102016] border-[#1F5333] text-[#86EFAC]'
              : 'bg-[#2A1719] border-[#5C2328] text-[#FCA5A5]'
          }`}
        >
          {diagnostic.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0">
            <div className="font-medium">{diagnostic.text}</div>
            {diagnostic.detail && (
              <div className="opacity-80 font-mono mt-0.5">{diagnostic.detail}</div>
            )}
          </div>
        </div>
      )}

      {/* Unboxed KPI Usage Strip */}
      {status && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 pb-5 border-b border-[#18212F]">
          <div className="space-y-1.5">
            <div className="text-xs text-[#7D8CA3]">Kunlik limit</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-white">
              {status.usage.dailyUsed}
              <span className="text-xs font-normal text-[#64748B]">
                {' '}
                / {status.limits.dailyLimit}
              </span>
            </div>
            <div className="h-1 w-full bg-[#18212F] rounded-full overflow-hidden">
              <div
                style={{ width: `${dailyPct}%` }}
                className={`h-full transition-all ${
                  dailyPct >= 90 ? 'bg-[#EF4444]' : dailyPct >= 70 ? 'bg-[#F59E0B]' : 'bg-[#3B82F6]'
                }`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs text-[#7D8CA3]">Daqiqalik limit</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-white">
              {status.usage.minuteUsed}
              <span className="text-xs font-normal text-[#64748B]">
                {' '}
                / {status.limits.minuteLimit}
              </span>
            </div>
            <div className="h-1 w-full bg-[#18212F] rounded-full overflow-hidden">
              <div
                style={{ width: `${minutePct}%` }}
                className={`h-full transition-all ${
                  minutePct >= 90
                    ? 'bg-[#EF4444]'
                    : minutePct >= 70
                    ? 'bg-[#F59E0B]'
                    : 'bg-[#22C55E]'
                }`}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs text-[#7D8CA3]">O‘rtacha javob</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-white">
              {status.usage.avgLatencyMs > 0 ? `${status.usage.avgLatencyMs} ms` : '—'}
            </div>
            <div className="text-[11px] text-[#64748B]">Bugungi muvaffaqiyatli so‘rovlar</div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs text-[#7D8CA3]">Bugungi xatolar</div>
            <div
              className={`text-xl font-semibold font-mono tabular-nums ${
                status.usage.totalErrorsToday > 0 ? 'text-[#FCA5A5]' : 'text-white'
              }`}
            >
              {status.usage.totalErrorsToday}
            </div>
            <div className="text-[11px] text-[#64748B]">
              Qoldiq: {status.usage.remainingDaily} so‘rov
            </div>
          </div>
        </div>
      )}

      {/* Model & Limits Form */}
      <section className="space-y-4 pb-6 border-b border-[#18212F]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-white">Model va limit sozlamalari</h3>
            <p className="text-xs text-[#7D8CA3] mt-0.5">
              Tahlil tezligi, chuqurligi va har kunlik xavfsizlik chegaralarini belgilang
            </p>
          </div>
          <button
            type="button"
            onClick={handleSaveSettings}
            disabled={savingSettings}
            className="h-8 px-3.5 rounded-md bg-[#1B2A42] hover:bg-[#3B82F6] text-[#93C5FD] hover:text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
          >
            {savingSettings ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Sozlamalarni saqlash
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="ai-model-select"
              className="block text-xs font-medium text-[#94A3B8] mb-1.5"
            >
              Asosiy AI modeli
            </label>
            <select
              id="ai-model-select"
              value={model}
              onChange={(e) => setModel(e.target.value as AiModelId)}
              className="w-full h-9 px-3 text-sm rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
            >
              {(status?.availableModels ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} {m.tier === 'paid' ? '(Pullik API)' : ''}
                </option>
              ))}
            </select>
            {selectedModelMeta && (
              <p className="text-[11px] text-[#7D8CA3] mt-1">
                {selectedModelMeta.description}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="ai-thinking-select"
              className="block text-xs font-medium text-[#94A3B8] mb-1.5"
            >
              Tahlil chuqurligi (Thinking level)
            </label>
            <select
              id="ai-thinking-select"
              value={thinkingLevel}
              onChange={(e) => setThinkingLevel(e.target.value as AiThinkingLevel)}
              className="w-full h-9 px-3 text-sm rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
            >
              {THINKING_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label} — {t.hint}
                </option>
              ))}
            </select>
            {(model === 'gemini-4-hydrogen' || model === 'gemini-4-neon') &&
              thinkingLevel === 'minimal' && (
                <p className="text-[11px] text-[#FCD34D] mt-1">
                  Bu modelda «Minimal» avtomatik ravishda «Past (low)» rejimida ishlaydi.
                </p>
              )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="ai-daily-limit"
              className="block text-xs font-medium text-[#94A3B8] mb-1.5"
            >
              Kunlik limit (10–50 000)
            </label>
            <input
              id="ai-daily-limit"
              type="number"
              min={10}
              max={50000}
              value={dailyLimit}
              onChange={(e) => setDailyLimit(e.target.value)}
              className="w-full h-9 px-3 text-sm font-mono tabular-nums rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          <div>
            <label
              htmlFor="ai-minute-limit"
              className="block text-xs font-medium text-[#94A3B8] mb-1.5"
            >
              Daqiqalik limit (1–300)
            </label>
            <input
              id="ai-minute-limit"
              type="number"
              min={1}
              max={300}
              value={minuteLimit}
              onChange={(e) => setMinuteLimit(e.target.value)}
              className="w-full h-9 px-3 text-sm font-mono tabular-nums rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          <div>
            <label
              htmlFor="ai-max-frames"
              className="block text-xs font-medium text-[#94A3B8] mb-1.5"
            >
              1 qidiruvda maks. kadr (1–12)
            </label>
            <input
              id="ai-max-frames"
              type="number"
              min={1}
              max={12}
              value={maxFrames}
              onChange={(e) => setMaxFrames(e.target.value)}
              className="w-full h-9 px-3 text-sm font-mono tabular-nums rounded-md bg-[#141B26] border border-[#222C3C] text-white focus:outline-none focus:border-[#3B82F6]"
            />
          </div>
        </div>

        <div className="pt-2 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm font-medium text-[#E6ECF5]">
              Avtomatik zaxira kalitga o‘tish (Failover)
            </div>
            <div className="text-xs text-[#7D8CA3] mt-0.5">
              Agar asosiy kalit 429 limit yoki 401/500 xato bersa, keyingi faol kalitga avtomatik
              o‘tiladi.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoFailover}
            onClick={() => setAutoFailover((v) => !v)}
            className={`relative w-11 h-6 rounded-full transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] ${
              autoFailover ? 'bg-[#3B82F6]' : 'bg-[#222C3C]'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform duration-150 ${
                autoFailover ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>

      {/* API Keys Pool Section */}
      <section className="space-y-4 pb-6 border-b border-[#18212F]">
        <div>
          <h3 className="text-sm font-semibold text-white">Gemini API kalitlari</h3>
          <p className="text-xs text-[#7D8CA3] mt-0.5">
            Kalitlar faqat mahalliy server bazasida saqlanadi, brauzerda yashirilgan (masked) holda
            ko‘rsatiladi. GitHub ga yuklanmaydi.
          </p>
        </div>

        {/* Add Key Form */}
        <form
          onSubmit={handleAddKey}
          className="p-4 rounded-md bg-[#0D131C] border border-[#1E2837] space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr_auto] gap-2.5 items-end">
            <div>
              <label
                htmlFor="ai-key-label"
                className="block text-xs font-medium text-[#94A3B8] mb-1"
              >
                Kalit nomi
              </label>
              <input
                id="ai-key-label"
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Masalan: Asosiy kalit"
                maxLength={60}
                className="w-full h-9 px-3 text-xs rounded-md bg-[#141B26] border border-[#222C3C] text-white placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
              />
            </div>

            <div>
              <label
                htmlFor="ai-key-value"
                className="block text-xs font-medium text-[#94A3B8] mb-1"
              >
                Gemini API kaliti
              </label>
              <div className="relative">
                <input
                  id="ai-key-value"
                  type={showKeyText ? 'text' : 'password'}
                  value={newApiKey}
                  onChange={(e) => setNewApiKey(e.target.value)}
                  placeholder="AIza..."
                  autoComplete="off"
                  className="w-full h-9 pl-3 pr-9 text-xs font-mono rounded-md bg-[#141B26] border border-[#222C3C] text-white placeholder-[#64748B] focus:outline-none focus:border-[#3B82F6]"
                />
                <button
                  type="button"
                  onClick={() => setShowKeyText((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#64748B] hover:text-[#CBD5E1] cursor-pointer"
                  aria-label={showKeyText ? 'Yashirish' : 'Ko‘rsatish'}
                >
                  {showKeyText ? (
                    <EyeOff className="w-3.5 h-3.5" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={addingKey || newApiKey.trim().length < 16}
              className="h-9 px-4 rounded-md bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-50 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]"
            >
              {addingKey ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              Kalit ulash
            </button>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#94A3B8] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={testAfterAdd}
              onChange={(e) => setTestAfterAdd(e.target.checked)}
              className="rounded border-[#334155] bg-[#141B26] accent-[#3B82F6]"
            />
            Qo‘shilgandan so‘ng darhol ulanishini tekshirish
          </label>
        </form>

        {/* Keys List */}
        {!status || status.keys.length === 0 ? (
          <div className="py-8 px-4 rounded-md border border-dashed border-[#243044] text-center">
            <KeyRound className="w-5 h-5 text-[#64748B] mx-auto mb-2" />
            <div className="text-xs font-medium text-[#CBD5E1]">
              Hozircha birorta API kalit ulanmagan
            </div>
            <div className="text-[11px] text-[#64748B] mt-1">
              Yuqoridagi shakl orqali yangi Gemini API kalitingizni qo‘shing.
            </div>
          </div>
        ) : (
          <div className="divide-y divide-[#18212F] border-t border-b border-[#18212F]">
            {status.keys.map((k, idx) => {
              const st = keyStatusLabel(k);
              const isManual = k.source === 'manual';
              const isBusy = busyKeyId === k.id;
              const isTesting = testingKeyId === k.id;
              return (
                <div
                  key={k.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                      <span className="font-mono text-xs text-[#64748B]">#{idx + 1}</span>
                      <span className="font-medium text-white truncate">{k.label}</span>
                      <span className={`text-xs font-medium ${st.tone}`}>{st.text}</span>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-[#7D8CA3] truncate">
                      {k.maskedKey} · {k.source === 'env' ? 'Tizim (.env)' : 'Interfeys orqali'} ·
                      Bugun: {k.dailyCount} · Jami: {k.totalRequests}
                      {k.lastUsedAt ? ` · Oxirgi: ${formatClock(k.lastUsedAt)}` : ''}
                    </div>
                    {k.lastError && (
                      <div className="text-[11px] text-[#FCA5A5] truncate">{k.lastError}</div>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleTest(k.id)}
                      disabled={isTesting || isBusy}
                      className="h-8 px-2.5 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#222C3C] text-[#CBD5E1] hover:text-white text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      title="Shu kalitni alohida sinash"
                    >
                      {isTesting ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Zap className="w-3 h-3 text-[#60A5FA]" />
                      )}
                      Sinash
                    </button>

                    {(k.status === 'rate_limited' || k.status === 'error') && (
                      <button
                        type="button"
                        onClick={() =>
                          handlePatchKey(k.id, { resetStatus: true }, 'Kalit holati tozalandi.')
                        }
                        disabled={isBusy}
                        className="h-8 w-8 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#222C3C] text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                        title="Xato / cooldown holatini tozalash"
                        aria-label="Holatni tozalash"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {isManual && (
                      <>
                        <button
                          type="button"
                          onClick={() => handlePatchKey(k.id, { move: 'up' })}
                          disabled={isBusy || idx === 0 || (idx === 1 && status.keys[0]?.source === 'env')}
                          className="h-8 w-8 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#222C3C] text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer disabled:opacity-30"
                          title="Ustuvorlikni oshirish"
                          aria-label="Yuqoriga"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePatchKey(k.id, { move: 'down' })}
                          disabled={isBusy || idx === status.keys.length - 1}
                          className="h-8 w-8 rounded-md bg-[#141B26] hover:bg-[#1E293B] border border-[#222C3C] text-[#CBD5E1] inline-flex items-center justify-center cursor-pointer disabled:opacity-30"
                          title="Ustuvorlikni pasaytirish"
                          aria-label="Pastga"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handlePatchKey(
                              k.id,
                              { enabled: !k.enabled },
                              k.enabled ? 'Kalit vaqtincha o‘chirildi.' : 'Kalit yoqildi.'
                            )
                          }
                          disabled={isBusy}
                          className={`h-8 w-8 rounded-md border inline-flex items-center justify-center cursor-pointer disabled:opacity-40 ${
                            k.enabled
                              ? 'bg-[#102016] border-[#1F5333] text-[#4ADE80]'
                              : 'bg-[#141B26] border-[#222C3C] text-[#64748B]'
                          }`}
                          title={k.enabled ? 'O‘chirish' : 'Yoqish'}
                          aria-label={k.enabled ? 'O‘chirish' : 'Yoqish'}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </button>

                        {confirmDeleteId === k.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-8 px-2 rounded-md bg-[#141B26] text-[11px] text-[#CBD5E1] cursor-pointer"
                            >
                              Yo‘q
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteKey(k.id)}
                              disabled={isBusy}
                              className="h-8 px-2.5 rounded-md bg-[#DC2626] hover:bg-[#B91C1C] text-[11px] text-white font-medium cursor-pointer"
                            >
                              O‘chirish
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(k.id)}
                            disabled={isBusy}
                            className="h-8 w-8 rounded-md bg-[#141B26] hover:bg-[#381619] border border-[#222C3C] hover:border-[#61282F] text-[#94A3B8] hover:text-[#FCA5A5] inline-flex items-center justify-center cursor-pointer disabled:opacity-40"
                            title="Kalitni o‘chirish"
                            aria-label="O‘chirish"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Recent AI Request Logs */}
      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#60A5FA]" />
          <h3 className="text-sm font-semibold text-white">Oxirgi AI so‘rovlar jurnali</h3>
        </div>

        {!status || status.recentLogs.length === 0 ? (
          <p className="text-xs text-[#64748B]">
            Hozircha AI so‘rovlari qayd etilmagan. Yuqoridagi «AI ulanishini tekshirish» tugmasi
            yoki kadr qidiruvidan foydalaning.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#1E2837] text-[#7D8CA3]">
                  <th className="py-2 pr-3 font-medium">Vaqt</th>
                  <th className="py-2 pr-3 font-medium">Amal</th>
                  <th className="py-2 pr-3 font-medium">Model</th>
                  <th className="py-2 pr-3 font-medium">Kalit</th>
                  <th className="py-2 pr-3 font-medium text-right">Kadr</th>
                  <th className="py-2 pr-3 font-medium text-right">Tezlik</th>
                  <th className="py-2 font-medium">Holat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#161E2B]">
                {status.recentLogs.map((log) => (
                  <tr key={log.id} className="text-[#CBD5E1]">
                    <td className="py-2 pr-3 font-mono tabular-nums whitespace-nowrap text-[#94A3B8]">
                      {formatClock(log.at)}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap">
                      {log.action === 'health_test' ? 'Tekshiruv' : 'Kadr qidiruvi'}
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px] whitespace-nowrap text-[#94A3B8]">
                      {log.model}
                    </td>
                    <td className="py-2 pr-3 max-w-[160px] truncate">{log.keyLabel}</td>
                    <td className="py-2 pr-3 font-mono tabular-nums text-right">
                      {log.framesCount}
                    </td>
                    <td className="py-2 pr-3 font-mono tabular-nums text-right whitespace-nowrap">
                      {log.latencyMs} ms
                    </td>
                    <td className="py-2 max-w-[260px]">
                      {log.ok ? (
                        <span className="text-[#4ADE80]">Muvaffaqiyatli</span>
                      ) : (
                        <span className="text-[#FCA5A5] truncate block" title={log.error}>
                          {log.statusCode ? `${log.statusCode} · ` : ''}
                          {log.error || 'Xatolik'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
