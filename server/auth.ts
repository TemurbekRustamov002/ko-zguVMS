import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { readDb, type PublicUser, type UserRole } from './db.js';

// Signing secret kept exclusively in memory / env (never hardcoded or written to disk)
const SESSION_SECRET =
  process.env.KOZGU_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

export interface SessionPayload {
  uid: string;
  username: string;
  displayName: string;
  role: UserRole;
  exp: number;
}

export interface AuthedRequest extends Request {
  session?: SessionPayload;
}

export const AUTH_REQUIRED = process.env.KOZGU_REQUIRE_AUTH === 'true';

export const OPEN_USER: PublicUser = {
  id: 'local-open',
  username: 'operator',
  displayName: 'Ochiq rejim',
  role: 'admin',
  createdAt: '',
};

const OPEN_SESSION: SessionPayload = {
  uid: OPEN_USER.id,
  username: OPEN_USER.username,
  displayName: OPEN_USER.displayName,
  role: OPEN_USER.role,
  exp: Number.MAX_SAFE_INTEGER,
};

export function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.KOZGU_ADMIN_PASSWORD?.trim());
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hexHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function verifyEnvAdminPassword(input: string): boolean {
  const envPass = process.env.KOZGU_ADMIN_PASSWORD?.trim();
  if (!envPass) return false;
  const a = Buffer.from(input, 'utf8');
  const b = Buffer.from(envPass, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createSessionToken(user: PublicUser): string {
  const payload: SessionPayload = {
    uid: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now()) {
      return null;
    }
    if (typeof payload.uid !== 'string' || typeof payload.role !== 'string') {
      return null;
    }
    // Verify non-env users still exist in DB
    if (payload.uid !== 'env-admin') {
      const db = readDb();
      if (!db.users.some((u) => u.id === payload.uid)) {
        return null;
      }
    }
    return payload;
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!AUTH_REQUIRED) {
    req.session = OPEN_SESSION;
    next();
    return;
  }
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Avtorizatsiya talab qilinadi. Tizimga kiring.' });
    return;
  }
  const session = verifySessionToken(token);
  if (!session) {
    res.status(401).json({ error: 'Sessiya muddati tugagan. Qaytadan kiring.' });
    return;
  }
  req.session = session;
  next();
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.session || req.session.role !== 'admin') {
    res.status(403).json({ error: 'Bu amal faqat Administrator uchun ruxsat etilgan.' });
    return;
  }
  next();
}

export function createRateLimiter(maxHits: number, windowMs: number) {
  const buckets = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const recent = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= maxHits) {
      res.status(429).json({
        error: 'Juda ko‘p so‘rov yuborildi. Biroz kutib qaytadan urinib ko‘ring.',
      });
      return;
    }
    recent.push(now);
    buckets.set(key, recent);
    // Keep map bounded
    if (buckets.size > 500) {
      for (const [k, v] of buckets.entries()) {
        if (v.every((t) => now - t >= windowMs)) buckets.delete(k);
      }
    }
    next();
  };
}
