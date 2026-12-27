import fs from 'node:fs';
import path from 'node:path';
import {
  BACKUP_DIR,
  DB_FILE,
  DATA_DIR,
  DEFAULT_STREAM_GATEWAY_URL,
  ensureDir,
  resolveSafeChildPath,
  sanitizeFilename,
} from './config.js';

export type UserRole = 'admin' | 'operator';

export interface StoredUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  passwordHash: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface PublicUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  createdAt: string;
  lastLoginAt?: string;
}

export interface AuditLogEntry {
  id: string;
  at: string;
  username: string;
  action: string;
  details?: string;
}

export interface StoredStatePayload {
  cameras?: unknown[];
  networks?: unknown[];
  events?: unknown[];
  savedViews?: unknown[];
  settings?: Record<string, unknown>;
}

export type AiModelId =
  | 'gemini-3.5-flash-lite'
  | 'gemini-helium'
  | 'gemini-4-hydrogen'
  | 'gemini-4-neon';

export type AiThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

export interface AiApiKeyRecord {
  id: string;
  label: string;
  apiKey: string; // Stored strictly server-side in gitignored DB, never returned raw to UI
  enabled: boolean;
  priority: number;
  status: 'active' | 'rate_limited' | 'error' | 'untested';
  cooldownUntil?: string;
  lastError?: string;
  lastUsedAt?: string;
  dailyCount: number;
  dailyDate: string;
  minuteCount: number;
  minuteStamp: string;
  totalRequests: number;
  createdAt: string;
}

export interface AiRequestLog {
  id: string;
  at: string;
  action: 'frame_search' | 'health_test';
  model: AiModelId;
  keyLabel: string;
  framesCount: number;
  latencyMs: number;
  ok: boolean;
  statusCode?: number;
  error?: string;
}

export interface AiSettingsConfig {
  model: AiModelId;
  thinkingLevel: AiThinkingLevel;
  dailyLimit: number;
  minuteLimit: number;
  maxFramesPerSearch: number;
  autoFailover: boolean;
  keys: AiApiKeyRecord[];
  logs: AiRequestLog[];
}

export interface DatabaseSchema {
  version: 1;
  updatedAt: string;
  lastBackupAt?: string;
  users: StoredUser[];
  auditLogs: AuditLogEntry[];
  streamGatewayUrl: string;
  state: StoredStatePayload | null;
  aiConfig?: AiSettingsConfig;
}

const DEFAULT_DB: DatabaseSchema = {
  version: 1,
  updatedAt: new Date().toISOString(),
  users: [],
  auditLogs: [],
  streamGatewayUrl: DEFAULT_STREAM_GATEWAY_URL,
  state: null,
};

let cache: DatabaseSchema | null = null;

function atomicWriteFile(filePath: string, data: string): void {
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, data, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

export function toPublicUser(u: StoredUser): PublicUser {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    createdAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
  };
}

export function readDb(): DatabaseSchema {
  if (cache) return cache;
  try {
    ensureDir(DATA_DIR);
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      cache = {
        version: 1,
        updatedAt: parsed.updatedAt ?? new Date().toISOString(),
        lastBackupAt: parsed.lastBackupAt,
        users: Array.isArray(parsed.users) ? parsed.users : [],
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        streamGatewayUrl:
          typeof parsed.streamGatewayUrl === 'string' && parsed.streamGatewayUrl.trim()
            ? parsed.streamGatewayUrl.trim()
            : DEFAULT_STREAM_GATEWAY_URL,
        state: parsed.state ?? null,
        aiConfig: parsed.aiConfig,
      };
      return cache;
    }
  } catch (err) {
    console.error('Failed to read database, initializing fresh store:', err);
  }
  cache = { ...DEFAULT_DB, updatedAt: new Date().toISOString() };
  return cache;
}

export function writeDb(next: DatabaseSchema): void {
  next.updatedAt = new Date().toISOString();
  cache = next;
  atomicWriteFile(DB_FILE, JSON.stringify(next, null, 2));
}

export function appendAudit(username: string, action: string, details?: string): void {
  const db = readDb();
  const entry: AuditLogEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    username: username.slice(0, 80),
    action: action.slice(0, 120),
    details: details?.slice(0, 240),
  };
  db.auditLogs = [entry, ...db.auditLogs].slice(0, 300);
  writeDb(db);
}

export function saveCriticalBackup(
  filename: string,
  content: string | Buffer,
  subdir = 'backups'
): { savedPath: string; fileName: string; sizeBytes: number; createdAt: string } {
  const safeSub = sanitizeFilename(subdir, 'backups');
  const safeName = sanitizeFilename(filename, `kozgu-backup-${Date.now()}.json`);
  const targetDir = resolveSafeChildPath(BACKUP_DIR, safeSub);
  if (!targetDir) {
    throw new Error('Noto‘g‘ri zaxira katalogi.');
  }
  ensureDir(targetDir);
  const fullPath = resolveSafeChildPath(targetDir, safeName);
  if (!fullPath) {
    throw new Error('Noto‘g‘ri fayl nomi.');
  }
  fs.writeFileSync(fullPath, content);
  const stats = fs.statSync(fullPath);

  const db = readDb();
  db.lastBackupAt = new Date().toISOString();
  writeDb(db);

  return {
    savedPath: fullPath,
    fileName: safeName,
    sizeBytes: stats.size,
    createdAt: db.lastBackupAt,
  };
}

export function listCriticalBackups(): Array<{
  fileName: string;
  folder: string;
  sizeBytes: number;
  modifiedAt: string;
}> {
  const out: Array<{
    fileName: string;
    folder: string;
    sizeBytes: number;
    modifiedAt: string;
  }> = [];
  if (!fs.existsSync(BACKUP_DIR)) return out;

  for (const sub of ['backups', 'reports', 'snapshots']) {
    const dir = resolveSafeChildPath(BACKUP_DIR, sub);
    if (!dir || !fs.existsSync(dir)) continue;
    try {
      const files = fs.readdirSync(dir);
      for (const f of files) {
        const full = resolveSafeChildPath(dir, f);
        if (!full) continue;
        const st = fs.statSync(full);
        if (st.isFile()) {
          out.push({
            fileName: f,
            folder: sub,
            sizeBytes: st.size,
            modifiedAt: st.mtime.toISOString(),
          });
        }
      }
    } catch {
      // Ignore unreadable directory entries
    }
  }

  return out
    .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
    .slice(0, 50);
}
