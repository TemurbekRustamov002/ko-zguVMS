const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

let mainWindow = null;
let serverProc = null;
let gatewayProc = null;
let logStream = null;
let serverPort = 3000;
let dataDir = '';
let backupDir = '';
let serverStderrTail = '';

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function writeLog(line) {
  try {
    if (logStream && !logStream.destroyed) {
      logStream.write(line);
    }
  } catch {
    // Ignore log write errors
  }
}

function resolvePaths() {
  // Portable USB mode: if launched from a portable executable, keep config/DB next to the .exe
  const portableDir = process.env.PORTABLE_EXECUTABLE_DIR;
  const appBase = portableDir || app.getPath('userData');
  dataDir = path.join(appBase, 'KozguVMS_Data');
  ensureDir(dataDir);

  // Critical backup folder: prefer D:\KozguVMS_Kritik on Windows when D:\ is writable
  if (process.platform === 'win32' && fs.existsSync('D:\\')) {
    try {
      const candidate = 'D:\\KozguVMS_Kritik';
      ensureDir(candidate);
      backupDir = candidate;
    } catch {
      backupDir = path.join(dataDir, 'KozguVMS_Kritik');
    }
  } else {
    backupDir = path.join(dataDir, 'KozguVMS_Kritik');
  }
  ensureDir(backupDir);
  ensureDir(path.join(backupDir, 'backups'));
  ensureDir(path.join(backupDir, 'reports'));
  ensureDir(path.join(backupDir, 'snapshots'));
}

function findFreePort(preferred = 3000) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => {
      const srv2 = net.createServer();
      srv2.listen(0, '127.0.0.1', () => {
        const addr = srv2.address();
        const port = typeof addr === 'object' && addr ? addr.port : 3001;
        srv2.close(() => resolve(port));
      });
    });
    srv.listen(preferred, '127.0.0.1', () => {
      srv.close(() => resolve(preferred));
    });
  });
}

function waitForServer(port, timeoutMs = 15000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      if (globalThis.__kozguServerError) {
        const e = globalThis.__kozguServerError;
        reject(e instanceof Error ? e : new Error(String(e)));
        return;
      }
      const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve();
        } else if (Date.now() - start > timeoutMs) {
          reject(new Error('Server health check timed out'));
        } else {
          setTimeout(check, 200);
        }
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error('Server failed to start in time'));
        } else {
          setTimeout(check, 200);
        }
      });
    };
    check();
  });
}

function loadOrCreateSessionSecret() {
  const envSecret = process.env.KOZGU_SESSION_SECRET;
  if (envSecret && envSecret.trim()) return envSecret.trim();
  return crypto.randomBytes(32).toString('hex');
}

function startOptionalGateway() {
  try {
    const resourceDir = process.resourcesPath || process.cwd();
    const exeDir = path.dirname(process.execPath);
    const portableDir = process.env.PORTABLE_EXECUTABLE_DIR || '';
    const candidates = [
      portableDir ? path.join(portableDir, 'go2rtc.exe') : '',
      path.join(exeDir, 'go2rtc.exe'),
      path.join(resourceDir, 'bin', 'go2rtc.exe'),
      path.join(dataDir, 'go2rtc.exe'),
      path.join(process.cwd(), 'go2rtc.exe'),
    ].filter(Boolean);
    const exePath = candidates.find((p) => fs.existsSync(p));
    if (!exePath) return;

    const cfgPath = path.join(dataDir, 'go2rtc.yaml');
    if (!fs.existsSync(cfgPath)) {
      const cfgCandidates = [
        portableDir ? path.join(portableDir, 'go2rtc.yaml') : '',
        path.join(exeDir, 'go2rtc.yaml'),
        path.join(resourceDir, 'go2rtc.yaml'),
      ].filter(Boolean);
      const defaultCfg = cfgCandidates.find((p) => fs.existsSync(p));
      if (defaultCfg) {
        fs.copyFileSync(defaultCfg, cfgPath);
      }
    }

    gatewayProc = spawn(exePath, ['-config', cfgPath], {
      cwd: dataDir,
      stdio: 'ignore',
      windowsHide: true,
    });
    gatewayProc.on('error', (err) => {
      writeLog(`[go2rtc] ishga tushirish xatosi: ${err.message}\n`);
      gatewayProc = null;
    });
    gatewayProc.on('exit', () => {
      gatewayProc = null;
    });
  } catch (err) {
    writeLog(`[go2rtc] xato: ${err instanceof Error ? err.message : String(err)}\n`);
    gatewayProc = null;
  }
}

function findServerPaths() {
  const appPath = app.isPackaged ? app.getAppPath() : path.resolve(__dirname, '..');
  const resourcesRoot = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '..');
  const entryCandidates = [
    path.join(appPath, 'dist-server', 'server.mjs'),
    path.join(resourcesRoot, 'dist-server', 'server.mjs'),
  ];
  const serverEntry = entryCandidates.find((p) => fs.existsSync(p));
  const distCandidates = [
    path.join(resourcesRoot, 'dist'),
    path.join(appPath, 'dist'),
  ];
  const distDir = distCandidates.find((p) => fs.existsSync(p)) || path.join(resourcesRoot, 'dist');
  return { serverEntry, distDir, entryCandidates };
}

function applyServerEnv(port, distDir, embedded) {
  process.env.NODE_ENV = 'production';
  process.env.PORT = String(port);
  process.env.KOZGU_BIND_HOST = '127.0.0.1';
  process.env.KOZGU_DATA_DIR = dataDir;
  process.env.KOZGU_BACKUP_DIR = backupDir;
  process.env.KOZGU_REQUIRE_AUTH = process.env.KOZGU_REQUIRE_AUTH || 'false';
  process.env.KOZGU_SESSION_SECRET = loadOrCreateSessionSecret();
  process.env.KOZGU_DIST_DIR = distDir;
  process.env.KOZGU_EMBEDDED = embedded ? '1' : '0';
}

function spawnFallbackServer(serverEntry, port, distDir) {
  // IMPORTANT: Always use a real writable directory (dataDir) as cwd — NEVER app.asar!
  // On Windows, spawning a child process with cwd pointing inside an .asar archive fails with ENOENT.
  const safeCwd = fs.existsSync(dataDir) ? dataDir : path.dirname(process.execPath);
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: '1',
    NODE_ENV: 'production',
    PORT: String(port),
    KOZGU_BIND_HOST: '127.0.0.1',
    KOZGU_DATA_DIR: dataDir,
    KOZGU_BACKUP_DIR: backupDir,
    KOZGU_REQUIRE_AUTH: process.env.KOZGU_REQUIRE_AUTH || 'false',
    KOZGU_SESSION_SECRET: loadOrCreateSessionSecret(),
    KOZGU_DIST_DIR: distDir,
    KOZGU_EMBEDDED: '0',
  };

  writeLog(`[server] fallback spawn cwd=${safeCwd}\n`);
  serverProc = spawn(process.execPath, [serverEntry], {
    cwd: safeCwd,
    env,
    stdio: 'pipe',
    windowsHide: true,
  });

  serverProc.on('error', (err) => {
    const msg = `[spawn error] ${err.message}\n`;
    writeLog(msg);
    serverStderrTail = (serverStderrTail + msg).slice(-1200);
    globalThis.__kozguServerError = err;
    serverProc = null;
  });

  serverProc.stdout.on('data', (chunk) => {
    writeLog(chunk);
  });
  serverProc.stderr.on('data', (chunk) => {
    const text = chunk.toString();
    writeLog(text);
    serverStderrTail = (serverStderrTail + text).slice(-1200);
    console.error('[server]', text);
  });
  serverProc.on('exit', (code) => {
    writeLog(`[exit] code=${code}\n`);
    serverProc = null;
  });
}

async function startBackendServer(port) {
  const { serverEntry, distDir, entryCandidates } = findServerPaths();
  if (!serverEntry) {
    throw new Error(
      `Server fayli topilmadi: ${entryCandidates[0]}. Avval "npm run build" bajaring.`
    );
  }

  const logPath = path.join(dataDir, 'server.log');
  logStream = fs.createWriteStream(logPath, { flags: 'a' });
  writeLog(`\n--- [${new Date().toISOString()}] Ko'zgu VMS start (port ${port}) ---\n`);
  writeLog(`[paths] serverEntry=${serverEntry} distDir=${distDir}\n`);

  serverStderrTail = '';
  delete globalThis.__kozguServerError;

  // Primary: Run Express server directly in-process inside Electron (no child spawn, no ENOENT)
  try {
    applyServerEnv(port, distDir, true);
    await import(pathToFileURL(serverEntry).href);
    writeLog('[server] embedded in-process start initialized\n');
    return;
  } catch (err) {
    const msg = err instanceof Error ? err.stack || err.message : String(err);
    writeLog(`[server] embedded import failed, trying fallback spawn:\n${msg}\n`);
    serverStderrTail = (serverStderrTail + msg).slice(-1200);
  }

  // Fallback: Spawn child Node/Electron process with safe real OS cwd (never app.asar)
  spawnFallbackServer(serverEntry, port, distDir);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: '#0A0D12',
    title: "Ko'zgu VMS",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://127.0.0.1:')) {
      return { action: 'allow' };
    }
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        shell.openExternal(url).catch(() => {});
      }
    } catch {
      // Ignore malformed URLs
    }
    return { action: 'deny' };
  });

  mainWindow.loadURL(`http://127.0.0.1:${serverPort}`);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

ipcMain.handle('kozgu:get-desktop-info', () => ({
  isDesktop: true,
  isPortable: Boolean(process.env.PORTABLE_EXECUTABLE_DIR),
  dataDir,
  backupDir,
  serverPort,
}));

ipcMain.handle('kozgu:open-folder', async (_event, target) => {
  const allowed = target === 'backup' ? backupDir : dataDir;
  if (allowed && fs.existsSync(allowed)) {
    await shell.openPath(allowed);
    return true;
  }
  return false;
});

app.whenReady().then(async () => {
  try {
    resolvePaths();
    serverPort = await findFreePort(3000);
    startOptionalGateway();
    await startBackendServer(serverPort);
    await waitForServer(serverPort);
    createWindow();
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    const details = serverStderrTail ? `\n\nServer tafsiloti:\n${serverStderrTail}` : '';
    writeLog(`[fatal] ${baseMsg}\n`);
    dialog.showErrorBox("Ko'zgu VMS — Ishga tushirish xatosi", `${baseMsg}${details}`);
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', () => {
  if (globalThis.__kozguHttpServer && typeof globalThis.__kozguHttpServer.close === 'function') {
    try {
      globalThis.__kozguHttpServer.close();
    } catch {
      // Ignore close error
    }
    globalThis.__kozguHttpServer = null;
  }
  if (serverProc) {
    try {
      serverProc.kill();
    } catch {
      // Ignore kill error
    }
    serverProc = null;
  }
  if (gatewayProc) {
    try {
      gatewayProc.kill();
    } catch {
      // Ignore kill error
    }
    gatewayProc = null;
  }
  if (logStream && !logStream.destroyed) {
    logStream.end();
  }
});
