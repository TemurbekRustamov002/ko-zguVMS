import { isPrivateRfc1918Ipv4, probeTcpPort } from './networkTools.js';

export interface CameraStreamSpec {
  id: string;
  code: string;
  name: string;
  ipAddress: string;
  sourceType?: string;
  streamUrl?: string;
  rtspUrl?: string;
}

function safeStreamKey(code: string, id: string): string {
  const base = (code || id || 'cam').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  return base || 'cam';
}

function resolveRtspSource(cam: CameraStreamSpec): string {
  if (cam.rtspUrl && cam.rtspUrl.trim().startsWith('rtsp://')) {
    return cam.rtspUrl.trim();
  }
  if (cam.streamUrl && cam.streamUrl.trim().startsWith('rtsp://')) {
    return cam.streamUrl.trim();
  }
  if (isPrivateRfc1918Ipv4(cam.ipAddress)) {
    return `rtsp://admin:PAROL@${cam.ipAddress}:554/Streaming/Channels/101`;
  }
  return `rtsp://admin:PAROL@10.143.33.100:554/Streaming/Channels/101`;
}

export function generateGo2RtcYaml(cameras: CameraStreamSpec[]): string {
  const lines = [
    '# Ko‘zgu VMS — go2rtc konfiguratsiyasi (RTSP -> WebRTC / HLS / MSE)',
    '# Ishga tushirish: go2rtc.exe -config go2rtc.yaml',
    '',
    'api:',
    '  listen: "127.0.0.1:1984"',
    '  origin: "*"',
    '',
    'rtsp:',
    '  listen: "127.0.0.1:8554"',
    '',
    'webrtc:',
    '  listen: ":8555"',
    '',
    'streams:',
  ];

  if (cameras.length === 0) {
    lines.push('  # cam_01: rtsp://admin:PAROL@10.143.33.50:554/Streaming/Channels/101');
  } else {
    for (const cam of cameras) {
      const key = safeStreamKey(cam.code, cam.id);
      const src = resolveRtspSource(cam);
      lines.push(`  # ${cam.name} (${cam.ipAddress})`);
      lines.push(`  ${key}: "${src}"`);
    }
  }

  return `${lines.join('\n')}\n`;
}

export function generateMediaMtxYaml(cameras: CameraStreamSpec[]): string {
  const lines = [
    '# Ko‘zgu VMS — MediaMTX konfiguratsiyasi (RTSP -> WebRTC / HLS)',
    '# Ishga tushirish: mediamtx.exe mediamtx.yml',
    '',
    'api: yes',
    'apiAddress: 127.0.0.1:9997',
    'hls: yes',
    'hlsAddress: 127.0.0.1:8888',
    'webrtc: yes',
    'webrtcAddress: 127.0.0.1:8889',
    '',
    'paths:',
  ];

  if (cameras.length === 0) {
    lines.push('  cam_01:');
    lines.push('    source: rtsp://admin:PAROL@10.143.33.50:554/Streaming/Channels/101');
  } else {
    for (const cam of cameras) {
      const key = safeStreamKey(cam.code, cam.id);
      const src = resolveRtspSource(cam);
      lines.push(`  # ${cam.name} (${cam.ipAddress})`);
      lines.push(`  ${key}:`);
      lines.push(`    source: "${src}"`);
      lines.push('    sourceOnDemand: yes');
    }
  }

  return `${lines.join('\n')}\n`;
}

export function isAllowedGatewayUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
    return isPrivateRfc1918Ipv4(host);
  } catch {
    return false;
  }
}

export async function checkGatewayStatus(gatewayUrl: string): Promise<{
  reachable: boolean;
  gatewayUrl: string;
  latencyMs: number;
  streamCount?: number;
  streams?: string[];
  error?: string;
}> {
  if (!isAllowedGatewayUrl(gatewayUrl)) {
    return {
      reachable: false,
      gatewayUrl,
      latencyMs: 0,
      error: 'Shlyuz manzili faqat localhost yoki lokal tarmoq (RFC1918) bo‘lishi kerak.',
    };
  }

  const base = gatewayUrl.replace(/\/+$/, '');
  const started = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 2200);

  try {
    const res = await fetch(`${base}/api/streams`, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) {
      return {
        reachable: true,
        gatewayUrl: base,
        latencyMs,
        error: `Shlyuz HTTP ${res.status} javobini qaytardi.`,
      };
    }
    const data = (await res.json()) as Record<string, unknown>;
    const streams = Object.keys(data);
    return {
      reachable: true,
      gatewayUrl: base,
      latencyMs,
      streamCount: streams.length,
      streams: streams.slice(0, 50),
    };
  } catch {
    return {
      reachable: false,
      gatewayUrl: base,
      latencyMs: Date.now() - started,
      error:
        'go2rtc yoki MediaMTX shlyuzi ishlamayapti. Windows kompyuteringizda start-with-gateway.bat ni ishga tushiring.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function testNvrEndpoint(
  host: string,
  port: number,
  protocol: 'hikvision' | 'dahua' | 'onvif' | 'rtsp'
): Promise<{
  ok: boolean;
  host: string;
  port: number;
  protocol: string;
  latencyMs: number;
  message: string;
}> {
  if (!isPrivateRfc1918Ipv4(host)) {
    return {
      ok: false,
      host,
      port,
      protocol,
      latencyMs: 0,
      message: 'Faqat lokal tarmoq IP manzili (10.x, 172.16–31.x, 192.168.x) tekshiriladi.',
    };
  }
  const safePort = Number(port);
  if (!Number.isInteger(safePort) || safePort < 1 || safePort > 65535) {
    return {
      ok: false,
      host,
      port,
      protocol,
      latencyMs: 0,
      message: 'Port 1 dan 65535 gacha bo‘lishi kerak.',
    };
  }

  const probe = await probeTcpPort(host, safePort, 1500);
  if (!probe.reachable) {
    return {
      ok: false,
      host,
      port: safePort,
      protocol,
      latencyMs: probe.latencyMs,
      message: `${host}:${safePort} manziliga ulanib bo‘lmadi (${probe.error ?? 'javob yo‘q'}). Tarmoq marshrutini va firewall qoidalarini tekshiring.`,
    };
  }

  const labels: Record<string, string> = {
    hikvision: 'Hikvision ISAPI / SDK',
    dahua: 'Dahua CGI / NVR',
    onvif: 'ONVIF servisi',
    rtsp: 'RTSP oqim porti',
  };

  return {
    ok: true,
    host,
    port: safePort,
    protocol,
    latencyMs: probe.latencyMs,
    message: `${labels[protocol] ?? 'NVR'} porti ochiq (${probe.latencyMs} ms). Endi go2rtc.yaml orqali jonli oqimni ulashingiz mumkin.`,
  };
}
