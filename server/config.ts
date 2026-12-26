import fs from 'node:fs';
import path from 'node:path';

export const PORT = Number(process.env.PORT) || 3000;
export const IS_PROD = process.env.NODE_ENV === 'production';

function resolveDefaultBackupDir(dataDir: string): string {
  const fromEnv = process.env.KOZGU_BACKUP_DIR?.trim();
  if (fromEnv) {
    return path.resolve(fromEnv);
  }
  if (process.platform === 'win32') {
    const winD = 'D:\\';
    try {
      if (fs.existsSync(winD)) {
        return path.join(winD, 'KozguVMS_Kritik');
      }
    } catch {
      // Fallback below if D: is inaccessible
    }
  }
  return path.join(dataDir, 'KozguVMS_Kritik');
}

export const DATA_DIR = path.resolve(
  process.env.KOZGU_DATA_DIR?.trim() || path.join(process.cwd(), 'data')
);

export const BACKUP_DIR = resolveDefaultBackupDir(DATA_DIR);
export const DB_FILE = path.join(DATA_DIR, 'kozgu-vms-db.json');

export const DEFAULT_STREAM_GATEWAY_URL =
  process.env.KOZGU_STREAM_GATEWAY_URL?.trim() || 'http://127.0.0.1:1984';

export function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

export function sanitizeFilename(name: string, fallback = 'fayl'): string {
  const cleaned = path
    .basename(name)
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/\.{2,}/g, '_')
    .slice(0, 120);
  return cleaned || fallback;
}

export function resolveSafeChildPath(baseDir: string, childPath: string): string | null {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, childPath);
  if (
    resolvedTarget === resolvedBase ||
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    return null;
  }
  return resolvedTarget;
}
