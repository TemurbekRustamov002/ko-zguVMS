import net from 'node:net';
import os from 'node:os';

export interface LocalNetworkInterface {
  name: string;
  address: string;
  netmask: string;
  cidr: string | null;
  mac: string;
  internal: boolean;
  isPrivate: boolean;
  suggestedSubnet: string | null;
}

export interface TcpProbeResult {
  host: string;
  port: number;
  reachable: boolean;
  latencyMs: number;
  protocolHint: string;
  error?: string;
}

export interface DiscoveredHost {
  ip: string;
  openPorts: number[];
  latencyMs: number;
  vendorHint: string;
  suggestedRtspUrl: string;
}

const CAMERA_PORT_HINTS: Record<number, string> = {
  554: 'RTSP oqim',
  80: 'HTTP / ONVIF',
  443: 'HTTPS / Web',
  8000: 'Hikvision SDK / ISAPI',
  37777: 'Dahua TCP',
  8080: 'HTTP / MJPEG',
  8899: 'ONVIF servis',
};

export function isValidIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) >= 0 && Number(p) <= 255);
}

/** Restrict active LAN scanning/probing strictly to RFC1918 private subnets */
export function isPrivateRfc1918Ipv4(ip: string): boolean {
  if (!isValidIpv4(ip)) return false;
  const [a, b] = ip.split('.').map(Number);
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function ipToInt(ip: string): number {
  const [a, b, c, d] = ip.split('.').map(Number);
  return ((a << 24) >>> 0) + ((b << 16) >>> 0) + ((c << 8) >>> 0) + (d >>> 0);
}

function intToIp(num: number): string {
  return [
    (num >>> 24) & 255,
    (num >>> 16) & 255,
    (num >>> 8) & 255,
    num & 255,
  ].join('.');
}

function computeSuggestedSubnet(ip: string): string | null {
  if (!isPrivateRfc1918Ipv4(ip)) return null;
  const parts = ip.split('.');
  return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
}

export function getLocalInterfaces(): LocalNetworkInterface[] {
  const map = os.networkInterfaces();
  const list: LocalNetworkInterface[] = [];

  for (const [name, entries] of Object.entries(map)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family !== 'IPv4') continue;
      const isPrivate = isPrivateRfc1918Ipv4(entry.address);
      list.push({
        name,
        address: entry.address,
        netmask: entry.netmask,
        cidr: entry.cidr ?? null,
        mac: entry.mac,
        internal: entry.internal,
        isPrivate,
        suggestedSubnet: computeSuggestedSubnet(entry.address),
      });
    }
  }

  return list.sort((a, b) => {
    if (a.internal !== b.internal) return a.internal ? 1 : -1;
    if (a.isPrivate !== b.isPrivate) return a.isPrivate ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function probeTcpPort(
  host: string,
  port: number,
  timeoutMs = 900
): Promise<TcpProbeResult> {
  return new Promise((resolve) => {
    const start = Date.now();
    const socket = new net.Socket();
    let settled = false;

    const finish = (reachable: boolean, error?: string) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({
        host,
        port,
        reachable,
        latencyMs: Date.now() - start,
        protocolHint: CAMERA_PORT_HINTS[port] ?? `TCP:${port}`,
        ...(error ? { error } : {}),
      });
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false, 'Vaqt tugadi (timeout)'));
    socket.once('error', (err) => finish(false, err.message));
    socket.connect(port, host);
  });
}

export function parsePrivateCidrHosts(cidr: string): {
  ok: true;
  hosts: string[];
  subnet: string;
} | {
  ok: false;
  error: string;
} {
  const trimmed = cidr.trim();
  const [ipPart, maskPart] = trimmed.split('/');
  if (!ipPart || !isPrivateRfc1918Ipv4(ipPart)) {
    return {
      ok: false,
      error:
        'Xavfsizlik uchun faqat lokal tarmoq diapazonlari ruxsat etilgan (10.x.x.x, 172.16–31.x.x, 192.168.x.x).',
    };
  }
  const prefix = maskPart ? Number(maskPart) : 24;
  if (!Number.isInteger(prefix) || prefix < 24 || prefix > 30) {
    return {
      ok: false,
      error: 'Bir martalik skanerlash uchun /24 dan /30 gacha niqob kiriting (masalan: 10.143.33.0/24).',
    };
  }

  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const networkInt = (ipToInt(ipPart) & mask) >>> 0;
  const hostCount = (1 << (32 - prefix)) - 2;
  const hosts: string[] = [];
  for (let i = 1; i <= Math.min(254, hostCount); i++) {
    hosts.push(intToIp((networkInt + i) >>> 0));
  }

  return { ok: true, hosts, subnet: `${intToIp(networkInt)}/${prefix}` };
}

function guessVendor(openPorts: number[]): string {
  if (openPorts.includes(8000)) return 'Hikvision / HiWatch (ehtimol)';
  if (openPorts.includes(37777)) return 'Dahua / IMOU (ehtimol)';
  if (openPorts.includes(554) && openPorts.includes(8899)) return 'ONVIF IP kamera';
  if (openPorts.includes(554)) return 'RTSP IP kamera / NVR';
  if (openPorts.includes(80) || openPorts.includes(443)) return 'Web-interfeysli qurilma';
  return 'Tarmoq qurilmasi';
}

export async function scanPrivateSubnet(
  cidr: string,
  ports: number[] = [554, 8000, 37777, 80, 443],
  concurrency = 28
): Promise<{
  ok: true;
  subnet: string;
  scannedHosts: number;
  found: DiscoveredHost[];
  durationMs: number;
} | {
  ok: false;
  error: string;
}> {
  const parsed = parsePrivateCidrHosts(cidr);
  if (!parsed.ok) return parsed;

  const safePorts = ports
    .map((p) => Number(p))
    .filter((p) => Number.isInteger(p) && p >= 1 && p <= 65535)
    .slice(0, 6);
  if (safePorts.length === 0) {
    return { ok: false, error: 'Tekshirish uchun kamida bitta port kiriting.' };
  }

  const startedAt = Date.now();
  const found: DiscoveredHost[] = [];
  const queue = [...parsed.hosts];

  const worker = async () => {
    while (queue.length > 0) {
      const ip = queue.shift();
      if (!ip) break;
      const results = await Promise.all(safePorts.map((p) => probeTcpPort(ip, p, 380)));
      const open = results.filter((r) => r.reachable);
      if (open.length > 0) {
        const minLat = Math.min(...open.map((o) => o.latencyMs));
        const openPorts = open.map((o) => o.port);
        found.push({
          ip,
          openPorts,
          latencyMs: minLat,
          vendorHint: guessVendor(openPorts),
          suggestedRtspUrl: openPorts.includes(8000)
            ? `rtsp://USER:PASS@${ip}:554/Streaming/Channels/101`
            : openPorts.includes(37777)
            ? `rtsp://USER:PASS@${ip}:554/cam/realmonitor?channel=1&subtype=0`
            : `rtsp://USER:PASS@${ip}:554/stream1`,
        });
      }
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, parsed.hosts.length) }, () =>
    worker()
  );
  await Promise.all(workers);

  found.sort((a, b) => ipToInt(a.ip) - ipToInt(b.ip));

  return {
    ok: true,
    subnet: parsed.subnet,
    scannedHosts: parsed.hosts.length,
    found,
    durationMs: Date.now() - startedAt,
  };
}
