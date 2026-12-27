import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  AUTH_REQUIRED,
  OPEN_USER,
  createRateLimiter,
  createSessionToken,
  extractBearerToken,
  hashPassword,
  isEnvAdminConfigured,
  requireAdmin,
  requireAuth,
  verifyEnvAdminPassword,
  verifyPassword,
  verifySessionToken,
  type AuthedRequest,
} from './server/auth.js';
import {
  addAiApiKey,
  deleteAiApiKey,
  getPublicAiStatus,
  patchAiApiKey,
  runWithAiFailover,
  updateAiSettings,
} from './server/aiManager.js';
import { BACKUP_DIR, DATA_DIR, PORT, IS_PROD, ensureDir } from './server/config.js';
import {
  appendAudit,
  listCriticalBackups,
  readDb,
  saveCriticalBackup,
  toPublicUser,
  writeDb,
  type UserRole,
} from './server/db.js';
import {
  getLocalInterfaces,
  hasPrivateLanInterface,
  isPrivateRfc1918Ipv4,
  probeTcpPort,
  scanPrivateSubnet,
} from './server/networkTools.js';
import {
  applyDeviceNetwork,
  readDeviceInfo,
  readDeviceNetwork,
  rebootDevice,
  runBulkProbe,
  syncDeviceTime,
  type BulkProbeTarget,
  type DeviceNetworkConfig,
  type DeviceTarget,
} from './server/deviceControl.js';
import {
  checkGatewayStatus,
  generateGo2RtcYaml,
  generateMediaMtxYaml,
  isAllowedGatewayUrl,
  isAllowedRtspUrl,
  registerStreamWithGateway,
  safeStreamKey,
  testNvrEndpoint,
  type CameraStreamSpec,
} from './server/streams.js';

interface IncomingFrame {
  id: string;
  cameraName?: string;
  timestampLabel?: string;
  mimeType: string;
  dataBase64: string;
}

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

const loginLimiter = createRateLimiter(20, 60_000);
const aiLimiter = createRateLimiter(15, 60_000);
const scanLimiter = createRateLimiter(12, 60_000);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));

// Ensure data directories exist at startup
ensureDir(DATA_DIR);

// ================= PUBLIC HEALTH & AUTH STATUS =================
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'kozgu-vms', desktopReady: true });
});

app.get('/api/auth/status', (req, res) => {
  if (!AUTH_REQUIRED) {
    res.json({
      authRequired: false,
      needsSetup: false,
      envAdminConfigured: false,
      sessionActive: true,
      user: OPEN_USER,
    });
    return;
  }

  const db = readDb();
  const envAdmin = isEnvAdminConfigured();
  const needsSetup = !envAdmin && db.users.length === 0;
  const token = extractBearerToken(req);
  const session = token ? verifySessionToken(token) : null;

  res.json({
    authRequired: true,
    needsSetup,
    envAdminConfigured: envAdmin,
    sessionActive: Boolean(session),
    user: session
      ? {
          id: session.uid,
          username: session.username,
          displayName: session.displayName,
          role: session.role,
          createdAt: '',
        }
      : null,
  });
});

// One-time bootstrap route: creates the first Admin account and locks itself once claimed
app.post('/api/auth/setup', loginLimiter, (req, res) => {
  const db = readDb();
  if (isEnvAdminConfigured() || db.users.length > 0) {
    res.status(409).json({
      error: 'Administrator hisobi allaqachon yaratilgan. Kirish oynasidan foydalaning.',
    });
    return;
  }

  const body = req.body as {
    username?: unknown;
    displayName?: unknown;
    password?: unknown;
  };
  const username =
    typeof body?.username === 'string'
      ? body.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '')
      : '';
  const displayName =
    typeof body?.displayName === 'string' && body.displayName.trim()
      ? body.displayName.trim().slice(0, 80)
      : 'Administrator';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (username.length < 3 || username.length > 32) {
    res.status(400).json({ error: 'Login 3–32 ta lotin harfi yoki raqamdan iborat bo‘lsin.' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Parol kamida 6 ta belgidan iborat bo‘lishi kerak.' });
    return;
  }

  const user = {
    id: `usr-${Date.now()}`,
    username,
    displayName,
    role: 'admin' as UserRole,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
    lastLoginAt: new Date().toISOString(),
  };
  db.users = [user];
  writeDb(db);
  appendAudit(username, 'first_admin_setup', 'Birinchi administrator hisobi yaratildi');

  const publicUser = toPublicUser(user);
  const token = createSessionToken(publicUser);
  res.status(201).json({ token, user: publicUser });
});

app.post('/api/auth/login', loginLimiter, (req, res) => {
  const body = req.body as { username?: unknown; password?: unknown };
  const username =
    typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';

  if (!username || !password) {
    res.status(400).json({ error: 'Login va parolni kiriting.' });
    return;
  }

  // Env-configured admin passcode always takes precedence for "admin" login
  if (isEnvAdminConfigured() && username === 'admin' && verifyEnvAdminPassword(password)) {
    const publicUser = {
      id: 'env-admin',
      username: 'admin',
      displayName: 'Bosh Administrator',
      role: 'admin' as UserRole,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
    };
    const token = createSessionToken(publicUser);
    appendAudit('admin', 'login_env_admin', 'Tizimga kirdi (env)');
    res.json({ token, user: publicUser });
    return;
  }

  const db = readDb();
  const user = db.users.find((u) => u.username === username);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    appendAudit(username || 'unknown', 'login_failed', 'Noto‘g‘ri login yoki parol');
    res.status(401).json({ error: 'Login yoki parol noto‘g‘ri.' });
    return;
  }

  user.lastLoginAt = new Date().toISOString();
  writeDb(db);
  appendAudit(user.username, 'login_success', `Kirish muvaffaqiyatli (${user.role})`);

  const publicUser = toPublicUser(user);
  const token = createSessionToken(publicUser);
  res.json({ token, user: publicUser });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  appendAudit(req.session!.username, 'logout', 'Tizimdan chiqdi');
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const s = req.session!;
  res.json({
    user: {
      id: s.uid,
      username: s.username,
      displayName: s.displayName,
      role: s.role,
      createdAt: '',
    },
  });
});

// ================= USERS & RBAC (ADMIN ONLY) =================
app.get('/api/users', requireAuth, requireAdmin, (_req, res) => {
  const db = readDb();
  res.json({ users: db.users.map(toPublicUser) });
});

app.post('/api/users', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const body = req.body as {
    username?: unknown;
    displayName?: unknown;
    password?: unknown;
    role?: unknown;
  };
  const username =
    typeof body?.username === 'string'
      ? body.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '')
      : '';
  const displayName =
    typeof body?.displayName === 'string' && body.displayName.trim()
      ? body.displayName.trim().slice(0, 80)
      : username;
  const password = typeof body?.password === 'string' ? body.password : '';
  const role: UserRole = body?.role === 'admin' ? 'admin' : 'operator';

  if (username.length < 3 || username.length > 32) {
    res.status(400).json({ error: 'Login 3–32 ta lotin harfi/raqam bo‘lsin.' });
    return;
  }
  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Parol kamida 6 ta belgi bo‘lsin.' });
    return;
  }

  const db = readDb();
  if (db.users.some((u) => u.username === username)) {
    res.status(409).json({ error: 'Bu login allaqachon band.' });
    return;
  }

  const newUser = {
    id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    username,
    displayName,
    role,
    passwordHash: hashPassword(password),
    createdAt: new Date().toISOString(),
  };
  db.users.push(newUser);
  writeDb(db);
  appendAudit(req.session!.username, 'user_created', `${username} (${role})`);
  res.status(201).json({ user: toPublicUser(newUser) });
});

app.delete('/api/users/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const id = req.params.id;
  if (id === req.session!.uid) {
    res.status(400).json({ error: 'O‘zingizning faol hisobingizni o‘chira olmaysiz.' });
    return;
  }
  const db = readDb();
  const target = db.users.find((u) => u.id === id);
  if (!target) {
    res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });
    return;
  }
  if (target.role === 'admin' && db.users.filter((u) => u.role === 'admin').length <= 1) {
    res.status(400).json({ error: 'Kamida bitta Administrator hisobi qolishi shart.' });
    return;
  }
  db.users = db.users.filter((u) => u.id !== id);
  writeDb(db);
  appendAudit(req.session!.username, 'user_deleted', target.username);
  res.json({ ok: true });
});

// ================= SYSTEM INFO & AUDIT =================
app.get('/api/system/info', requireAuth, (_req, res) => {
  const db = readDb();
  res.json({
    platform: process.platform,
    nodeVersion: process.version,
    dataDir: DATA_DIR,
    backupDir: BACKUP_DIR,
    streamGatewayUrl: db.streamGatewayUrl,
    dbUserCount: db.users.length,
    lastBackupAt: db.lastBackupAt ?? null,
    aiConfigured: getPublicAiStatus().keys.some((k) => k.enabled),
    auditLogs: db.auditLogs.slice(0, 30),
  });
});

// ================= PERSISTENT SERVER STATE SYNC =================
app.get('/api/state', requireAuth, (_req, res) => {
  const db = readDb();
  res.json({
    state: db.state,
    updatedAt: db.updatedAt,
    streamGatewayUrl: db.streamGatewayUrl,
  });
});

app.put('/api/state', requireAuth, (req: AuthedRequest, res) => {
  const body = req.body as {
    cameras?: unknown;
    networks?: unknown;
    events?: unknown;
    savedViews?: unknown;
    settings?: unknown;
    streamGatewayUrl?: unknown;
  };
  const db = readDb();
  const nextState = {
    ...(db.state ?? {}),
    ...(Array.isArray(body?.cameras) ? { cameras: body.cameras } : {}),
    ...(Array.isArray(body?.networks) ? { networks: body.networks } : {}),
    ...(Array.isArray(body?.events) ? { events: body.events } : {}),
    ...(Array.isArray(body?.savedViews) ? { savedViews: body.savedViews } : {}),
    ...(body?.settings && typeof body.settings === 'object'
      ? { settings: body.settings as Record<string, unknown> }
      : {}),
  };
  db.state = nextState;

  if (typeof body?.streamGatewayUrl === 'string' && body.streamGatewayUrl.trim()) {
    const candidate = body.streamGatewayUrl.trim();
    if (isAllowedGatewayUrl(candidate)) {
      db.streamGatewayUrl = candidate;
    }
  }

  writeDb(db);
  res.json({ ok: true, updatedAt: db.updatedAt });
});

// ================= CRITICAL BACKUP (D:\KozguVMS_Kritik on Windows) =================
app.get('/api/backup/list', requireAuth, (_req, res) => {
  res.json({ backupDir: BACKUP_DIR, files: listCriticalBackups() });
});

app.post('/api/backup/critical', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  try {
    const db = readDb();
    const d = new Date();
    const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}-${String(d.getMinutes()).padStart(
      2,
      '0'
    )}`;
    const payload = JSON.stringify(
      {
        version: 1,
        app: 'kozgu-vms',
        createdBy: req.session!.username,
        createdAt: d.toISOString(),
        state: db.state,
        streamGatewayUrl: db.streamGatewayUrl,
      },
      null,
      2
    );
    const result = saveCriticalBackup(`kozgu-kritik-${stamp}.json`, payload, 'backups');
    appendAudit(req.session!.username, 'critical_backup_created', result.fileName);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Zaxira nusxa yaratishda xatolik.',
    });
  }
});

// ================= REAL LAN INTERFACES, PROBE & SCANNER =================
app.get('/api/network/interfaces', requireAuth, (_req, res) => {
  const interfaces = getLocalInterfaces();
  res.json({
    interfaces,
    hasPrivateLan: hasPrivateLanInterface(interfaces),
  });
});

app.post('/api/network/probe', requireAuth, scanLimiter, async (req, res) => {
  const body = req.body as { host?: unknown; port?: unknown };
  const host = typeof body?.host === 'string' ? body.host.trim() : '';
  const port = Number(body?.port) || 554;

  if (!isPrivateRfc1918Ipv4(host)) {
    res.status(400).json({
      error: 'Faqat lokal tarmoq IP manzillari ruxsat etilgan (10.x.x.x, 172.16–31.x.x, 192.168.x.x).',
    });
    return;
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    res.status(400).json({ error: 'Port 1 dan 65535 gacha bo‘lishi kerak.' });
    return;
  }

  const result = await probeTcpPort(host, port, 1500);
  res.json(result);
});

app.post('/api/network/scan', requireAuth, scanLimiter, async (req: AuthedRequest, res) => {
  const body = req.body as { cidr?: unknown; ports?: unknown };
  const cidr = typeof body?.cidr === 'string' ? body.cidr.trim() : '';
  const ports = Array.isArray(body?.ports)
    ? body.ports.map((p) => Number(p))
    : [554, 8000, 37777, 80, 443];

  const result = await scanPrivateSubnet(cidr, ports, 24);
  if (!result.ok) {
    res.status(400).json({ error: result.error });
    return;
  }
  appendAudit(
    req.session!.username,
    'subnet_scan',
    `${result.subnet} — ${result.found.length} qurilma topildi`
  );
  res.json(result);
});

// ================= RTSP / ONVIF GATEWAY & NVR =================
app.get('/api/streams/gateway-status', requireAuth, async (req, res) => {
  const db = readDb();
  const customUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  const targetUrl = customUrl || db.streamGatewayUrl;
  const result = await checkGatewayStatus(targetUrl);
  res.json(result);
});

app.put('/api/streams/gateway-url', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const body = req.body as { gatewayUrl?: unknown };
  const candidate = typeof body?.gatewayUrl === 'string' ? body.gatewayUrl.trim() : '';
  if (!isAllowedGatewayUrl(candidate)) {
    res.status(400).json({
      error: 'Shlyuz manzili faqat http(s)://localhost yoki lokal tarmoq IP bo‘lishi mumkin.',
    });
    return;
  }
  const db = readDb();
  db.streamGatewayUrl = candidate;
  writeDb(db);
  appendAudit(req.session!.username, 'gateway_url_updated', candidate);
  res.json({ ok: true, streamGatewayUrl: candidate });
});

app.get('/api/streams/config', requireAuth, (req, res) => {
  const format = req.query.format === 'mediamtx' ? 'mediamtx' : 'go2rtc';
  const db = readDb();
  const cameras = Array.isArray(db.state?.cameras)
    ? (db.state!.cameras as CameraStreamSpec[])
    : [];

  if (format === 'mediamtx') {
    const yaml = generateMediaMtxYaml(cameras);
    res.setHeader('Content-Type', 'application/x-yaml; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="mediamtx.yml"');
    res.send(yaml);
    return;
  }
  const yaml = generateGo2RtcYaml(cameras);
  res.setHeader('Content-Type', 'application/x-yaml; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="go2rtc.yaml"');
  res.send(yaml);
});

app.post('/api/streams/register', requireAuth, async (req, res) => {
  const body = req.body as { streamKey?: unknown; rtspUrl?: unknown };
  const rawKey = typeof body?.streamKey === 'string' ? body.streamKey.trim() : '';
  const rawRtsp = typeof body?.rtspUrl === 'string' ? body.rtspUrl.trim() : '';
  if (!rawKey || !rawRtsp) {
    res.status(400).json({ ok: false, error: 'Kamera kodi va RTSP manzilini kiriting.' });
    return;
  }

  const db = readDb();
  const result = await registerStreamWithGateway(db.streamGatewayUrl, rawKey, rawRtsp);
  res.status(result.ok ? 200 : result.gatewayOffline ? 503 : 400).json(result);
});

// Proxies live stream from local go2rtc gateway (avoids CORS / mixed-content issues)
app.get('/api/streams/live/:streamKey', requireAuth, async (req, res) => {
  const key = safeStreamKey(String(req.params.streamKey ?? ''), 'cam');
  const mode =
    req.query.mode === 'mp4'
      ? 'mp4'
      : req.query.mode === 'snapshot'
      ? 'snapshot'
      : 'mjpeg';
  const db = readDb();
  const base = db.streamGatewayUrl.replace(/\/+$/, '');
  if (!isAllowedGatewayUrl(base)) {
    res.status(400).json({ error: 'Shlyuz manzili noto‘g‘ri.' });
    return;
  }

  // Optional auto-registration when rtsp query param is passed (private RFC1918 only)
  const rawRtsp = typeof req.query.rtsp === 'string' ? req.query.rtsp.trim() : '';
  if (rawRtsp) {
    const rtspCheck = isAllowedRtspUrl(rawRtsp);
    if (!rtspCheck.ok) {
      res.status(400).json({ error: rtspCheck.error });
      return;
    }
    const reg = await registerStreamWithGateway(base, key, rtspCheck.url);
    if (!reg.ok) {
      res.status(reg.gatewayOffline ? 503 : 400).json({ error: reg.error });
      return;
    }
  }

  const upstreamPath =
    mode === 'mp4'
      ? `/api/stream.mp4?src=${encodeURIComponent(key)}`
      : mode === 'snapshot'
      ? `/api/frame.jpeg?src=${encodeURIComponent(key)}`
      : `/api/stream.mjpeg?src=${encodeURIComponent(key)}`;

  const ctrl = new AbortController();
  const closeUpstream = () => ctrl.abort();
  req.on('close', closeUpstream);

  try {
    const upstream = await fetch(`${base}${upstreamPath}`, {
      signal: ctrl.signal,
    });
    if (!upstream.ok || !upstream.body) {
      res.status(502).json({
        error: `go2rtc oqimi ochilmadi (HTTP ${upstream.status}).`,
      });
      return;
    }
    const contentType =
      upstream.headers.get('content-type') ||
      (mode === 'mp4'
        ? 'video/mp4'
        : mode === 'snapshot'
        ? 'image/jpeg'
        : 'multipart/x-mixed-replace; boundary=frame');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store');
    const nodeStream = Readable.fromWeb(
      upstream.body as unknown as import('node:stream/web').ReadableStream
    );
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    nodeStream.pipe(res);
  } catch {
    if (!res.headersSent) {
      res.status(503).json({
        error:
          'go2rtc shlyuzi ishlamayapti. Kompyuterda start-with-gateway.bat ni ishga tushiring.',
      });
    }
  } finally {
    req.off('close', closeUpstream);
  }
});

app.post('/api/nvr/test', requireAuth, scanLimiter, async (req, res) => {
  const body = req.body as { host?: unknown; port?: unknown; protocol?: unknown };
  const host = typeof body?.host === 'string' ? body.host.trim() : '';
  const port = Number(body?.port) || 8000;
  const proto =
    body?.protocol === 'dahua' ||
    body?.protocol === 'onvif' ||
    body?.protocol === 'rtsp'
      ? body.protocol
      : 'hikvision';

  const result = await testNvrEndpoint(host, port, proto);
  res.status(result.ok ? 200 : 400).json(result);
});

// ================= BULK IP PROBE & REAL CAMERA DEVICE CONFIG =================
app.post('/api/network/bulk-probe', requireAuth, scanLimiter, async (req, res) => {
  const rawTargets = Array.isArray(req.body?.targets)
    ? (req.body.targets as BulkProbeTarget[])
    : [];
  if (rawTargets.length === 0) {
    res.status(400).json({ error: 'Tekshirish uchun kamida bitta IP manzil yuboring.' });
    return;
  }
  const results = await runBulkProbe(rawTargets);
  res.json({
    ok: true,
    results,
    onlineCount: results.filter((r) => r.reachable).length,
    totalCount: results.length,
  });
});

app.post('/api/device/info', requireAuth, scanLimiter, async (req, res) => {
  const target = (req.body ?? {}) as DeviceTarget;
  const result = await readDeviceInfo(target);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/device/network/read', requireAuth, scanLimiter, async (req, res) => {
  const target = (req.body ?? {}) as DeviceTarget;
  const result = await readDeviceNetwork(target);
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/device/network/apply', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const body = (req.body ?? {}) as DeviceTarget & { config?: DeviceNetworkConfig };
  if (!body.config) {
    res.status(400).json({ ok: false, message: 'Tarmoq konfiguratsiyasi berilmagan.' });
    return;
  }
  const result = await applyDeviceNetwork(body, body.config);
  if (result.ok) {
    appendAudit(
      req.session!.username,
      'device_network_updated',
      `${body.host} -> ${body.config.dhcp ? 'DHCP' : body.config.ipAddress}`
    );
  }
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/device/time/sync', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const body = (req.body ?? {}) as DeviceTarget & { ntpServer?: string; timezone?: string };
  const result = await syncDeviceTime(body, {
    ntpServer: body.ntpServer,
    timezone: body.timezone,
  });
  if (result.ok) {
    appendAudit(req.session!.username, 'device_time_synced', body.host);
  }
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/device/reboot', requireAuth, requireAdmin, async (req: AuthedRequest, res) => {
  const target = (req.body ?? {}) as DeviceTarget;
  const result = await rebootDevice(target);
  if (result.ok) {
    appendAudit(req.session!.username, 'device_reboot_sent', target.host);
  }
  res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/streams/sync-config', requireAuth, (req, res) => {
  try {
    const db = readDb();
    const cameras = Array.isArray(req.body?.cameras)
      ? (req.body.cameras as CameraStreamSpec[])
      : Array.isArray(db.state?.cameras)
      ? (db.state!.cameras as CameraStreamSpec[])
      : [];
    const yaml = generateGo2RtcYaml(cameras);
    ensureDir(DATA_DIR);
    const outPath = path.join(DATA_DIR, 'go2rtc.yaml');
    fs.writeFileSync(outPath, yaml, 'utf8');
    res.json({ ok: true, path: outPath, cameraCount: cameras.length });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'go2rtc.yaml yozishda xatolik.',
    });
  }
});

// ================= AI MANAGEMENT CENTER (STATUS, LIMITS, KEYS, TEST) =================
app.get('/api/ai/status', requireAuth, (_req, res) => {
  res.json(getPublicAiStatus());
});

app.put('/api/ai/settings', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const updated = updateAiSettings(body);
  appendAudit(
    req.session!.username,
    'ai_settings_updated',
    `Model: ${updated.model}, limit: ${updated.limits.dailyLimit}/kun`
  );
  res.json(updated);
});

app.post('/api/ai/keys', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const body = (req.body ?? {}) as { label?: unknown; apiKey?: unknown };
  const label = typeof body.label === 'string' ? body.label : '';
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey : '';
  const added = addAiApiKey(label, apiKey);
  if (!added.ok) {
    res.status(400).json({ error: added.error });
    return;
  }
  appendAudit(req.session!.username, 'ai_key_added', added.key.label);
  res.status(201).json(added);
});

app.patch('/api/ai/keys/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const id = String(req.params.id ?? '');
  const updated = patchAiApiKey(id, (req.body ?? {}) as Record<string, unknown>);
  if (!updated.ok) {
    res.status(404).json({ error: updated.error });
    return;
  }
  res.json(updated.status);
});

app.delete('/api/ai/keys/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const id = String(req.params.id ?? '');
  const removed = deleteAiApiKey(id);
  if (!removed.ok) {
    res.status(400).json({ error: removed.error });
    return;
  }
  appendAudit(req.session!.username, 'ai_key_deleted', id);
  res.json(removed.status);
});

app.post('/api/ai/test', requireAuth, aiLimiter, async (req, res) => {
  const body = (req.body ?? {}) as { keyId?: unknown };
  const keyId = typeof body.keyId === 'string' && body.keyId.trim() ? body.keyId.trim() : undefined;

  const outcome = await runWithAiFailover({
    action: 'health_test',
    framesCount: 0,
    targetKeyId: keyId,
    enforceLimits: false,
    execute: async (client, model, thinkingLevel) => {
      const interaction = await client.interactions.create({
        model,
        input: 'Faqat "TAYYOR" so‘zini qaytaring.',
        generation_config: { thinking_level: thinkingLevel },
        store: false,
      });
      return interaction.output_text?.trim() || 'TAYYOR';
    },
  });

  if (!outcome.ok) {
    res.status(outcome.httpStatus).json({
      ok: false,
      error: outcome.error,
      status: outcome.status,
    });
    return;
  }
  res.json({
    ok: true,
    reply: outcome.data,
    model: outcome.model,
    keyLabel: outcome.keyLabel,
    latencyMs: outcome.latencyMs,
    status: outcome.status,
  });
});

// ================= PROTECTED AI FRAME SEARCH =================
app.post('/api/ai/frame-search', requireAuth, aiLimiter, async (req, res) => {
  try {
    const body = req.body as {
      query?: unknown;
      frames?: unknown;
    };

    const query = typeof body?.query === 'string' ? body.query.trim() : '';
    if (!query || query.length > 300) {
      res.status(400).json({
        error: 'Qidiruv so‘rovini kiriting (1–300 belgi).',
      });
      return;
    }

    if (!Array.isArray(body?.frames) || body.frames.length === 0) {
      res.status(400).json({
        error: 'Tahlil qilish uchun kamida bitta kadr yuboring.',
      });
      return;
    }

    const aiState = getPublicAiStatus();
    const maxFrames = Math.max(1, Math.min(12, aiState.limits.maxFramesPerSearch));
    const rawFrames = body.frames.slice(0, maxFrames) as IncomingFrame[];
    const validFrames: IncomingFrame[] = [];

    for (const f of rawFrames) {
      if (!f || typeof f.id !== 'string' || typeof f.dataBase64 !== 'string') {
        continue;
      }
      const mimeType = ALLOWED_MIME.has(f.mimeType) ? f.mimeType : 'image/jpeg';
      const cleaned = f.dataBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      if (cleaned.length < 100 || cleaned.length > 8_000_000) {
        continue;
      }
      validFrames.push({
        id: f.id,
        cameraName: typeof f.cameraName === 'string' ? f.cameraName.slice(0, 120) : 'Kamera',
        timestampLabel:
          typeof f.timestampLabel === 'string' ? f.timestampLabel.slice(0, 60) : '',
        mimeType,
        dataBase64: cleaned,
      });
    }

    if (validFrames.length === 0) {
      res.status(400).json({
        error: 'Yaroqli tasvir kadrlari topilmadi.',
      });
      return;
    }

    const inputBlocks: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
    > = [
      {
        type: 'text',
        text: `Foydalanuvchi arxiv kameralaridan quyidagi qidiruv so‘rovi bo‘yicha mos kadrni topmoqchi:
"${query}"

Quyida ${validFrames.length} ta kamera kadri berilgan. Har bir kadrni diqqat bilan tekshiring:
- Odamlar, ularning kiyim rangi (masalan, qizil kurtka, oq ko‘ylak, kostyum, sariq jilet)
- Transport vositalari (yengil avtomobil, yuk mashinasi, yuk ko‘targich, rangi va turi)
- Ko‘rinib turgan avtomobil davlat raqamlari (ALPR — agar aniq o‘qilsa detectedPlates ga yozing, o‘qilmasa bo‘sh qoldiring, o‘ylab topmang!)
- Joylashuv va harakat tafsilotlari

Har bir kadr ID bo‘yicha JSON natija qaytaring. Faqat haqiqatan ham so‘rovga mos keladigan kadrlarni matched=true qiling; mos kelmasa matched=false qilib qisqacha izoh bering.
Agar mos ob’ekt topilsa, box maydonida 0 dan 1000 gacha normallashtirilgan koordinatalarni bering ({x, y, w, h}, bunda x,y yuqori-chap burchak).`,
      },
    ];

    for (let i = 0; i < validFrames.length; i++) {
      const f = validFrames[i];
      inputBlocks.push({
        type: 'text',
        text: `KADR #${i + 1} | id="${f.id}" | kamera="${f.cameraName}" | vaqt="${f.timestampLabel}"`,
      });
      inputBlocks.push({
        type: 'image',
        mime_type: f.mimeType,
        data: f.dataBase64,
      });
    }

    const responseSchema = {
      type: 'object',
      properties: {
        results: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Kadrning aynan berilgan id qiymati' },
              matched: {
                type: 'boolean',
                description: 'Kadr qidiruv so‘roviga mos keladimi',
              },
              confidence: {
                type: 'integer',
                description: 'Moslik ishonchlilik darajasi (0 dan 100 gacha)',
              },
              summary: {
                type: 'string',
                description: 'Kadrda nima ko‘ringani haqida qisqa o‘zbekcha izoh',
              },
              detectedObjects: {
                type: 'array',
                items: { type: 'string' },
                description: 'Aniqlangan ob’ekt va ranglar (o‘zbek tilida, 2-6 ta)',
              },
              detectedPlates: {
                type: 'array',
                items: { type: 'string' },
                description: 'Faqat aniq ko‘ringan davlat raqamlari (bo‘lmasa bo‘sh)',
              },
              box: {
                type: 'object',
                properties: {
                  x: { type: 'number' },
                  y: { type: 'number' },
                  w: { type: 'number' },
                  h: { type: 'number' },
                },
              },
            },
            required: [
              'id',
              'matched',
              'confidence',
              'summary',
              'detectedObjects',
              'detectedPlates',
            ],
          },
        },
      },
      required: ['results'],
    };

    const outcome = await runWithAiFailover({
      action: 'frame_search',
      framesCount: validFrames.length,
      execute: async (client, model, thinkingLevel) => {
        const interaction = await client.interactions.create({
          model,
          input: inputBlocks,
          system_instruction:
            'Siz professional videokuzatuv (CCTV/VMS) kadr tahlilchisisiz. Javoblarni qat’iy berilgan JSON sxemasida va aniq, ixcham o‘zbek tilida qaytaring. Ko‘rinmagan narsani yoki raqamni hech qachon o‘ylab topmang.',
          generation_config: {
            thinking_level: thinkingLevel,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: responseSchema,
          },
          store: false,
        });
        const rawText = interaction.output_text?.trim() ?? '';
        if (!rawText) {
          throw new Error('AI modeldan bo‘sh javob qaytdi. Qayta urinib ko‘ring.');
        }
        return JSON.parse(rawText) as { results?: unknown[] };
      },
    });

    if (!outcome.ok) {
      res.status(outcome.httpStatus).json({
        error: outcome.error,
        aiStatus: outcome.status,
      });
      return;
    }

    res.json({
      model: outcome.model,
      keyLabel: outcome.keyLabel,
      latencyMs: outcome.latencyMs,
      query,
      analyzedCount: validFrames.length,
      results: Array.isArray(outcome.data.results) ? outcome.data.results : [],
      aiStatus: outcome.status,
    });
  } catch (err: unknown) {
    const e = err as { message?: string };
    res.status(502).json({
      error: e?.message ? e.message.slice(0, 220) : 'AI tahlilida xatolik yuz berdi.',
    });
  }
});

// ================= STATIC / VITE SERVING =================
async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(
      process.env.KOZGU_DIST_DIR?.trim() || path.join(process.cwd(), 'dist')
    );
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const host = process.env.KOZGU_BIND_HOST || '0.0.0.0';
  const httpServer = app.listen(PORT, host, () => {
    console.log(`Ko'zgu VMS server running on http://${host}:${PORT}`);
  });
  (globalThis as Record<string, unknown>).__kozguHttpServer = httpServer;
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  (globalThis as Record<string, unknown>).__kozguServerError = err;
  if (process.env.KOZGU_EMBEDDED !== '1') {
    process.exit(1);
  }
});
