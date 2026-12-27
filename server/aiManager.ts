import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import {
  readDb,
  writeDb,
  type AiApiKeyRecord,
  type AiModelId,
  type AiRequestLog,
  type AiSettingsConfig,
  type AiThinkingLevel,
} from './db.js';

export const ALLOWED_AI_MODELS: Array<{
  id: AiModelId;
  label: string;
  description: string;
  tier: 'free-ready' | 'paid';
}> = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    description: 'Eng tezkor va tejamkor model — kadr va raqam qidiruvi uchun tavsiya etiladi',
    tier: 'free-ready',
  },
  {
    id: 'gemini-helium',
    label: 'Gemini 4 Flash (Helium)',
    description: 'Yuqori aniqlikdagi vizual tahlil va murakkab o‘zbekcha qidiruv so‘rovlari',
    tier: 'free-ready',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'Chuqur tahlil va ko‘p kadrli solishtirish uchun kuchaytirilgan model',
    tier: 'free-ready',
  },
  {
    id: 'gemini-4-neon',
    label: 'Gemini 4 Neon',
    description: 'Maksimal aniqlik (pullik API kaliti talab qilishi mumkin)',
    tier: 'paid',
  },
];

const MODEL_IDS = new Set<string>(ALLOWED_AI_MODELS.map((m) => m.id));
const THINKING_LEVELS = new Set<string>(['minimal', 'low', 'medium', 'high']);

export function getDefaultAiConfig(): AiSettingsConfig {
  return {
    model: 'gemini-3.5-flash-lite',
    thinkingLevel: 'minimal',
    dailyLimit: 250,
    minuteLimit: 12,
    maxFramesPerSearch: 8,
    autoFailover: true,
    keys: [],
    logs: [],
  };
}

function getEnvKey(): string {
  return (process.env.GEMINI_API_KEY ?? '').trim();
}

export function maskApiKey(raw: string): string {
  const s = raw.trim();
  if (!s) return '—';
  if (s.length <= 8) return `${s.slice(0, 2)}••••`;
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}

function todayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function currentMinuteKey(now = new Date()): string {
  return now.toISOString().slice(0, 16);
}

function ensureAiConfig(): AiSettingsConfig {
  const db = readDb();
  if (!db.aiConfig) {
    db.aiConfig = getDefaultAiConfig();
    writeDb(db);
  }
  const cfg = db.aiConfig;
  if (!Array.isArray(cfg.keys)) cfg.keys = [];
  if (!Array.isArray(cfg.logs)) cfg.logs = [];
  if (!MODEL_IDS.has(cfg.model)) cfg.model = 'gemini-3.5-flash-lite';
  if (!THINKING_LEVELS.has(cfg.thinkingLevel)) cfg.thinkingLevel = 'minimal';
  return cfg;
}

// Track transient runtime state for the env key without storing its secret in DB
interface RuntimeEnvState {
  status: AiApiKeyRecord['status'];
  cooldownUntil?: string;
  lastError?: string;
  lastUsedAt?: string;
  dailyCount: number;
  dailyDate: string;
  minuteCount: number;
  minuteStamp: string;
}

const envRuntime: RuntimeEnvState = {
  status: 'untested',
  dailyCount: 0,
  dailyDate: todayKey(),
  minuteCount: 0,
  minuteStamp: currentMinuteKey(),
};

function syncKeyWindowCounters(k: {
  dailyCount: number;
  dailyDate: string;
  minuteCount: number;
  minuteStamp: string;
  cooldownUntil?: string;
  status: AiApiKeyRecord['status'];
}): void {
  const tKey = todayKey();
  const mKey = currentMinuteKey();
  if (k.dailyDate !== tKey) {
    k.dailyDate = tKey;
    k.dailyCount = 0;
  }
  if (k.minuteStamp !== mKey) {
    k.minuteStamp = mKey;
    k.minuteCount = 0;
  }
  if (k.cooldownUntil && Date.parse(k.cooldownUntil) <= Date.now()) {
    k.cooldownUntil = undefined;
    if (k.status === 'rate_limited') {
      k.status = 'active';
    }
  }
}

function getEffectiveUsage(): {
  dailyUsed: number;
  minuteUsed: number;
  totalErrorsToday: number;
  avgLatencyMs: number;
} {
  const cfg = ensureAiConfig();
  const tKey = todayKey();
  const mKey = currentMinuteKey();
  syncKeyWindowCounters(envRuntime);

  let dailyUsed = envRuntime.dailyDate === tKey ? envRuntime.dailyCount : 0;
  let minuteUsed = envRuntime.minuteStamp === mKey ? envRuntime.minuteCount : 0;

  for (const k of cfg.keys) {
    syncKeyWindowCounters(k);
    if (k.dailyDate === tKey) dailyUsed += k.dailyCount;
    if (k.minuteStamp === mKey) minuteUsed += k.minuteCount;
  }

  const todayLogs = cfg.logs.filter((l) => l.at.startsWith(tKey));
  const totalErrorsToday = todayLogs.filter((l) => !l.ok).length;
  const okLogs = todayLogs.filter((l) => l.ok && l.latencyMs > 0);
  const avgLatencyMs =
    okLogs.length > 0
      ? Math.round(okLogs.reduce((sum, l) => sum + l.latencyMs, 0) / okLogs.length)
      : 0;

  return { dailyUsed, minuteUsed, totalErrorsToday, avgLatencyMs };
}

export interface PublicAiKeyInfo {
  id: string;
  label: string;
  maskedKey: string;
  source: 'env' | 'manual';
  enabled: boolean;
  priority: number;
  status: AiApiKeyRecord['status'];
  cooldownUntil?: string;
  lastError?: string;
  lastUsedAt?: string;
  dailyCount: number;
  minuteCount: number;
  totalRequests: number;
}

export interface PublicAiStatus {
  overallStatus: 'ready' | 'rate_limited' | 'error' | 'no_key';
  overallMessage: string;
  model: AiModelId;
  thinkingLevel: AiThinkingLevel;
  availableModels: typeof ALLOWED_AI_MODELS;
  limits: {
    dailyLimit: number;
    minuteLimit: number;
    maxFramesPerSearch: number;
    autoFailover: boolean;
  };
  usage: {
    dailyUsed: number;
    minuteUsed: number;
    totalErrorsToday: number;
    avgLatencyMs: number;
    remainingDaily: number;
    remainingMinute: number;
  };
  keys: PublicAiKeyInfo[];
  recentLogs: AiRequestLog[];
}

export function getPublicAiStatus(): PublicAiStatus {
  const cfg = ensureAiConfig();
  const usage = getEffectiveUsage();
  const envKey = getEnvKey();
  const publicKeys: PublicAiKeyInfo[] = [];

  if (envKey) {
    syncKeyWindowCounters(envRuntime);
    publicKeys.push({
      id: 'env-default',
      label: 'Tizim muhit kaliti (GEMINI_API_KEY)',
      maskedKey: maskApiKey(envKey),
      source: 'env',
      enabled: true,
      priority: 0,
      status: envRuntime.status,
      cooldownUntil: envRuntime.cooldownUntil,
      lastError: envRuntime.lastError,
      lastUsedAt: envRuntime.lastUsedAt,
      dailyCount: envRuntime.dailyCount,
      minuteCount: envRuntime.minuteCount,
      totalRequests: envRuntime.dailyCount,
    });
  }

  const sorted = [...cfg.keys].sort((a, b) => a.priority - b.priority);
  for (const k of sorted) {
    syncKeyWindowCounters(k);
    publicKeys.push({
      id: k.id,
      label: k.label,
      maskedKey: maskApiKey(k.apiKey),
      source: 'manual',
      enabled: k.enabled,
      priority: k.priority,
      status: k.status,
      cooldownUntil: k.cooldownUntil,
      lastError: k.lastError,
      lastUsedAt: k.lastUsedAt,
      dailyCount: k.dailyCount,
      minuteCount: k.minuteCount,
      totalRequests: k.totalRequests,
    });
  }

  const enabledKeys = publicKeys.filter((k) => k.enabled);
  const healthyKeys = enabledKeys.filter((k) => k.status !== 'rate_limited' && k.status !== 'error');

  let overallStatus: PublicAiStatus['overallStatus'] = 'ready';
  let overallMessage = 'AI xizmati ishlashga tayyor.';

  if (enabledKeys.length === 0) {
    overallStatus = 'no_key';
    overallMessage =
      'Faol Gemini API kaliti ulanmagan. Yangi kalit qo‘shing yoki .env da GEMINI_API_KEY belgilang.';
  } else if (usage.dailyUsed >= cfg.dailyLimit) {
    overallStatus = 'rate_limited';
    overallMessage = `Kunlik limit tugagan (${usage.dailyUsed}/${cfg.dailyLimit}). Limitni oshiring yoki ertaga qaytadan urinib ko‘ring.`;
  } else if (usage.minuteUsed >= cfg.minuteLimit) {
    overallStatus = 'rate_limited';
    overallMessage = `Daqiqalik limit tugagan (${usage.minuteUsed}/${cfg.minuteLimit}). Biroz kutib qayta urinib ko‘ring.`;
  } else if (healthyKeys.length === 0) {
    const anyRateLimited = enabledKeys.some((k) => k.status === 'rate_limited');
    overallStatus = anyRateLimited ? 'rate_limited' : 'error';
    overallMessage = anyRateLimited
      ? 'Barcha ulangan kalitlar vaqtinchalik 429 limitida. Yangi kalit qo‘shing yoki cooldown tugashini kuting.'
      : 'Ulangan kalitlarda xatolik aniqlandi. Kalitni tekshiring yoki yangi kalit qo‘shing.';
  }

  return {
    overallStatus,
    overallMessage,
    model: cfg.model,
    thinkingLevel: cfg.thinkingLevel,
    availableModels: ALLOWED_AI_MODELS,
    limits: {
      dailyLimit: cfg.dailyLimit,
      minuteLimit: cfg.minuteLimit,
      maxFramesPerSearch: cfg.maxFramesPerSearch,
      autoFailover: cfg.autoFailover,
    },
    usage: {
      ...usage,
      remainingDaily: Math.max(0, cfg.dailyLimit - usage.dailyUsed),
      remainingMinute: Math.max(0, cfg.minuteLimit - usage.minuteUsed),
    },
    keys: publicKeys,
    recentLogs: cfg.logs.slice(0, 20),
  };
}

export function updateAiSettings(patch: {
  model?: unknown;
  thinkingLevel?: unknown;
  dailyLimit?: unknown;
  minuteLimit?: unknown;
  maxFramesPerSearch?: unknown;
  autoFailover?: unknown;
}): PublicAiStatus {
  const db = readDb();
  const cfg = ensureAiConfig();

  if (typeof patch.model === 'string' && MODEL_IDS.has(patch.model)) {
    cfg.model = patch.model as AiModelId;
  }
  if (typeof patch.thinkingLevel === 'string' && THINKING_LEVELS.has(patch.thinkingLevel)) {
    cfg.thinkingLevel = patch.thinkingLevel as AiThinkingLevel;
  }
  if (patch.dailyLimit !== undefined) {
    const v = Math.round(Number(patch.dailyLimit));
    if (Number.isFinite(v)) cfg.dailyLimit = Math.max(10, Math.min(50000, v));
  }
  if (patch.minuteLimit !== undefined) {
    const v = Math.round(Number(patch.minuteLimit));
    if (Number.isFinite(v)) cfg.minuteLimit = Math.max(1, Math.min(300, v));
  }
  if (patch.maxFramesPerSearch !== undefined) {
    const v = Math.round(Number(patch.maxFramesPerSearch));
    if (Number.isFinite(v)) cfg.maxFramesPerSearch = Math.max(1, Math.min(12, v));
  }
  if (typeof patch.autoFailover === 'boolean') {
    cfg.autoFailover = patch.autoFailover;
  }

  db.aiConfig = cfg;
  writeDb(db);
  return getPublicAiStatus();
}

export function addAiApiKey(
  label: string,
  apiKey: string
): { ok: true; key: PublicAiKeyInfo; status: PublicAiStatus } | { ok: false; error: string } {
  const cleanKey = apiKey.trim();
  const cleanLabel = label.trim().slice(0, 60) || `Gemini kalit #${Date.now() % 1000}`;

  if (cleanKey.length < 16 || cleanKey.length > 256 || /\s/.test(cleanKey)) {
    return {
      ok: false,
      error: 'API kalit formati noto‘g‘ri (bo‘sh joylarsiz, kamida 16 ta belgi bo‘lsin).',
    };
  }

  const db = readDb();
  const cfg = ensureAiConfig();
  if (cfg.keys.some((k) => k.apiKey === cleanKey)) {
    return { ok: false, error: 'Ushbu API kalit allaqachon ro‘yxatga qo‘shilgan.' };
  }

  const maxPriority = cfg.keys.reduce((m, k) => Math.max(m, k.priority), 0);
  const record: AiApiKeyRecord = {
    id: `key-${crypto.randomBytes(4).toString('hex')}`,
    label: cleanLabel,
    apiKey: cleanKey,
    enabled: true,
    priority: maxPriority + 1,
    status: 'untested',
    dailyCount: 0,
    dailyDate: todayKey(),
    minuteCount: 0,
    minuteStamp: currentMinuteKey(),
    totalRequests: 0,
    createdAt: new Date().toISOString(),
  };
  cfg.keys.push(record);
  db.aiConfig = cfg;
  writeDb(db);

  return {
    ok: true,
    key: {
      id: record.id,
      label: record.label,
      maskedKey: maskApiKey(record.apiKey),
      source: 'manual',
      enabled: record.enabled,
      priority: record.priority,
      status: record.status,
      dailyCount: 0,
      minuteCount: 0,
      totalRequests: 0,
    },
    status: getPublicAiStatus(),
  };
}

export function patchAiApiKey(
  id: string,
  patch: {
    label?: unknown;
    enabled?: unknown;
    resetStatus?: unknown;
    move?: unknown;
  }
): { ok: true; status: PublicAiStatus } | { ok: false; error: string } {
  if (id === 'env-default') {
    if (patch.resetStatus === true) {
      envRuntime.status = 'untested';
      envRuntime.cooldownUntil = undefined;
      envRuntime.lastError = undefined;
    }
    return { ok: true, status: getPublicAiStatus() };
  }

  const db = readDb();
  const cfg = ensureAiConfig();
  const sorted = [...cfg.keys].sort((a, b) => a.priority - b.priority);
  const idx = sorted.findIndex((k) => k.id === id);
  if (idx === -1) {
    return { ok: false, error: 'Kalit topilmadi.' };
  }

  const target = sorted[idx];
  if (typeof patch.label === 'string' && patch.label.trim()) {
    target.label = patch.label.trim().slice(0, 60);
  }
  if (typeof patch.enabled === 'boolean') {
    target.enabled = patch.enabled;
  }
  if (patch.resetStatus === true) {
    target.status = 'untested';
    target.cooldownUntil = undefined;
    target.lastError = undefined;
  }
  if (patch.move === 'up' && idx > 0) {
    const prev = sorted[idx - 1];
    const tmp = prev.priority;
    prev.priority = target.priority;
    target.priority = tmp;
  } else if (patch.move === 'down' && idx < sorted.length - 1) {
    const next = sorted[idx + 1];
    const tmp = next.priority;
    next.priority = target.priority;
    target.priority = tmp;
  }

  cfg.keys = sorted;
  db.aiConfig = cfg;
  writeDb(db);
  return { ok: true, status: getPublicAiStatus() };
}

export function deleteAiApiKey(
  id: string
): { ok: true; status: PublicAiStatus } | { ok: false; error: string } {
  if (id === 'env-default') {
    return {
      ok: false,
      error: 'Muhit o‘zgaruvchisidagi (GEMINI_API_KEY) kalitni o‘chirib bo‘lmaydi.',
    };
  }
  const db = readDb();
  const cfg = ensureAiConfig();
  const before = cfg.keys.length;
  cfg.keys = cfg.keys.filter((k) => k.id !== id);
  if (cfg.keys.length === before) {
    return { ok: false, error: 'Kalit topilmadi.' };
  }
  db.aiConfig = cfg;
  writeDb(db);
  return { ok: true, status: getPublicAiStatus() };
}

interface CandidateKey {
  id: string;
  label: string;
  apiKey: string;
  source: 'env' | 'manual';
  record?: AiApiKeyRecord;
}

function getCandidateKeys(targetKeyId?: string): CandidateKey[] {
  const cfg = ensureAiConfig();
  const out: CandidateKey[] = [];

  const envKey = getEnvKey();
  if (envKey) {
    syncKeyWindowCounters(envRuntime);
    out.push({
      id: 'env-default',
      label: 'Tizim kaliti (GEMINI_API_KEY)',
      apiKey: envKey,
      source: 'env',
    });
  }

  const sorted = [...cfg.keys].sort((a, b) => a.priority - b.priority);
  for (const k of sorted) {
    syncKeyWindowCounters(k);
    if (!targetKeyId && !k.enabled) continue;
    out.push({
      id: k.id,
      label: k.label,
      apiKey: k.apiKey,
      source: 'manual',
      record: k,
    });
  }

  if (targetKeyId) {
    return out.filter((c) => c.id === targetKeyId);
  }

  // Prefer non-cooldown, non-error keys first; keep cooldown/error ones last as fallback only if none healthy
  const healthy = out.filter((c) => {
    const st = c.source === 'env' ? envRuntime.status : c.record!.status;
    return st !== 'rate_limited' && st !== 'error';
  });
  return healthy.length > 0 ? healthy : out;
}

function recordKeyOutcome(
  candidate: CandidateKey,
  ok: boolean,
  latencyMs: number,
  action: 'frame_search' | 'health_test',
  framesCount: number,
  model: AiModelId,
  httpStatus?: number,
  errorText?: string
): void {
  const db = readDb();
  const cfg = ensureAiConfig();
  const nowIso = new Date().toISOString();

  if (candidate.source === 'env') {
    syncKeyWindowCounters(envRuntime);
    envRuntime.dailyCount += 1;
    envRuntime.minuteCount += 1;
    envRuntime.lastUsedAt = nowIso;
    if (ok) {
      envRuntime.status = 'active';
      envRuntime.cooldownUntil = undefined;
      envRuntime.lastError = undefined;
    } else if (httpStatus === 429) {
      envRuntime.status = 'rate_limited';
      envRuntime.cooldownUntil = new Date(Date.now() + 5 * 60_000).toISOString();
      envRuntime.lastError = errorText;
    } else if (httpStatus === 400 || httpStatus === 401 || httpStatus === 403) {
      envRuntime.status = 'error';
      envRuntime.lastError = errorText;
    } else {
      envRuntime.lastError = errorText;
    }
  } else {
    const rec = cfg.keys.find((k) => k.id === candidate.id);
    if (rec) {
      syncKeyWindowCounters(rec);
      rec.dailyCount += 1;
      rec.minuteCount += 1;
      rec.totalRequests += 1;
      rec.lastUsedAt = nowIso;
      if (ok) {
        rec.status = 'active';
        rec.cooldownUntil = undefined;
        rec.lastError = undefined;
      } else if (httpStatus === 429) {
        rec.status = 'rate_limited';
        rec.cooldownUntil = new Date(Date.now() + 5 * 60_000).toISOString();
        rec.lastError = errorText;
      } else if (httpStatus === 400 || httpStatus === 401 || httpStatus === 403) {
        rec.status = 'error';
        rec.lastError = errorText;
      } else {
        rec.lastError = errorText;
      }
    }
  }

  cfg.logs = [
    {
      id: `ailog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      at: nowIso,
      action,
      model,
      keyLabel: candidate.label,
      framesCount,
      latencyMs,
      ok,
      statusCode: httpStatus,
      error: errorText?.slice(0, 220),
    },
    ...cfg.logs,
  ].slice(0, 60);

  db.aiConfig = cfg;
  writeDb(db);
}

function classifyGeminiError(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; message?: string };
  const rawMsg = typeof e?.message === 'string' ? e.message : '';
  const status = typeof e?.status === 'number' ? e.status : 500;

  if (status === 401 || status === 403 || rawMsg.includes('API_KEY_INVALID')) {
    return {
      status: status === 403 ? 403 : 401,
      message: 'API kaliti noto‘g‘ri yoki ruxsati cheklangan. AI boshqaruvidan kalitni tekshiring.',
    };
  }
  if (status === 429 || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'API limiti tugagan (429 RESOURCE_EXHAUSTED). Zaxira kalit qo‘shing yoki kuting.',
    };
  }
  if (status === 404 || rawMsg.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: 'Tanlangan AI modeli ushbu kalitda topilmadi. Boshqa modelni tanlab ko‘ring.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMsg ? rawMsg.slice(0, 220) : 'AI so‘rovida xatolik yuz berdi.',
  };
}

function safeThinkingForModel(model: AiModelId, desired: AiThinkingLevel): AiThinkingLevel {
  if (desired === 'minimal' && (model === 'gemini-4-hydrogen' || model === 'gemini-4-neon')) {
    return 'low';
  }
  return desired;
}

export async function runWithAiFailover<T>(options: {
  action: 'frame_search' | 'health_test';
  framesCount: number;
  targetKeyId?: string;
  enforceLimits?: boolean;
  execute: (
    client: GoogleGenAI,
    model: AiModelId,
    thinkingLevel: AiThinkingLevel
  ) => Promise<T>;
}): Promise<{
  ok: true;
  data: T;
  model: AiModelId;
  keyLabel: string;
  latencyMs: number;
  status: PublicAiStatus;
} | {
  ok: false;
  httpStatus: number;
  error: string;
  status: PublicAiStatus;
}> {
  const cfg = ensureAiConfig();
  const usage = getEffectiveUsage();

  if (options.enforceLimits !== false) {
    if (usage.dailyUsed >= cfg.dailyLimit) {
      return {
        ok: false,
        httpStatus: 429,
        error: `Kunlik AI limiti tugadi (${usage.dailyUsed}/${cfg.dailyLimit}). Sozlamalar → AI boshqaruvidan limitni oshiring.`,
        status: getPublicAiStatus(),
      };
    }
    if (usage.minuteUsed >= cfg.minuteLimit) {
      return {
        ok: false,
        httpStatus: 429,
        error: `Daqiqalik AI limiti tugadi (${usage.minuteUsed}/${cfg.minuteLimit}). Bir necha soniyadan so‘ng qayta urinib ko‘ring.`,
        status: getPublicAiStatus(),
      };
    }
  }

  const candidates = getCandidateKeys(options.targetKeyId);
  if (candidates.length === 0) {
    return {
      ok: false,
      httpStatus: 503,
      error:
        'Faol Gemini API kaliti topilmadi. Sozlamalar → AI boshqaruvi bo‘limidan yangi kalit qo‘shing.',
      status: getPublicAiStatus(),
    };
  }

  const maxTries = cfg.autoFailover && !options.targetKeyId ? candidates.length : 1;
  let lastErr = { status: 500, message: 'AI ulanishida xatolik.' };
  const thinking = safeThinkingForModel(cfg.model, cfg.thinkingLevel);

  for (let i = 0; i < maxTries; i++) {
    const candidate = candidates[i];
    const client = new GoogleGenAI({
      apiKey: candidate.apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    const started = Date.now();
    try {
      const data = await options.execute(client, cfg.model, thinking);
      const latencyMs = Date.now() - started;
      recordKeyOutcome(candidate, true, latencyMs, options.action, options.framesCount, cfg.model);
      return {
        ok: true,
        data,
        model: cfg.model,
        keyLabel: candidate.label,
        latencyMs,
        status: getPublicAiStatus(),
      };
    } catch (err) {
      const latencyMs = Date.now() - started;
      lastErr = classifyGeminiError(err);
      recordKeyOutcome(
        candidate,
        false,
        latencyMs,
        options.action,
        options.framesCount,
        cfg.model,
        lastErr.status,
        lastErr.message
      );
      // Only fail over on auth/quota/server errors
      if (i < maxTries - 1 && (lastErr.status === 429 || lastErr.status === 401 || lastErr.status === 403 || lastErr.status >= 500)) {
        continue;
      }
      break;
    }
  }

  return {
    ok: false,
    httpStatus: lastErr.status,
    error: lastErr.message,
    status: getPublicAiStatus(),
  };
}
