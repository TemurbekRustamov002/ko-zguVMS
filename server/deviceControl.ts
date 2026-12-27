import crypto from 'node:crypto';
import { isPrivateRfc1918Ipv4, isValidIpv4, probeTcpPort } from './networkTools.js';

export type DeviceVendor = 'auto' | 'hikvision' | 'dahua' | 'onvif' | 'generic';

export interface DeviceTarget {
  host: string;
  httpPort?: number;
  onvifPort?: number;
  vendor?: DeviceVendor;
  username?: string;
  password?: string;
}

export interface DeviceInfoResult {
  ok: boolean;
  vendor: DeviceVendor;
  latencyMs: number;
  manufacturer?: string;
  model?: string;
  serial?: string;
  firmware?: string;
  mac?: string;
  message: string;
  error?: string;
}

export interface DeviceNetworkConfig {
  dhcp: boolean;
  ipAddress: string;
  subnetMask: string;
  gateway: string;
  primaryDns: string;
  secondaryDns: string;
}

export interface DeviceNetworkReadResult {
  ok: boolean;
  vendor: DeviceVendor;
  latencyMs: number;
  network?: DeviceNetworkConfig;
  message: string;
  error?: string;
}

export interface DeviceActionResult {
  ok: boolean;
  vendor: DeviceVendor;
  latencyMs: number;
  message: string;
  error?: string;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function md5(input: string): string {
  return crypto.createHash('md5').update(input).digest('hex');
}

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function parseXmlTag(xml: string, tagName: string): string | undefined {
  const re = new RegExp(`<(?:[a-zA-Z0-9_-]+:)?${tagName}(?:\\s[^>]*)?>([^<]+)</(?:[a-zA-Z0-9_-]+:)?${tagName}>`, 'i');
  const m = re.exec(xml);
  return m?.[1]?.trim();
}

function parseXmlNestedIp(xml: string, parentTag: string): string | undefined {
  const re = new RegExp(
    `<(?:[a-zA-Z0-9_-]+:)?${parentTag}(?:\\s[^>]*)?>[\\s\\S]*?<(?:[a-zA-Z0-9_-]+:)?ipAddress>([^<]+)</(?:[a-zA-Z0-9_-]+:)?ipAddress>[\\s\\S]*?</(?:[a-zA-Z0-9_-]+:)?${parentTag}>`,
    'i'
  );
  const m = re.exec(xml);
  return m?.[1]?.trim();
}

function parseDigestParams(header: string): Record<string, string> {
  const out: Record<string, string> = {};
  const body = header.replace(/^Digest\s+/i, '');
  const re = /([a-zA-Z0-9_-]+)=(?:"([^"]*)"|([^,\s]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body)) !== null) {
    out[m[1].toLowerCase()] = m[2] ?? m[3] ?? '';
  }
  return out;
}

function buildDigestAuthHeader(
  challenge: string,
  method: string,
  uri: string,
  username: string,
  password: string
): string {
  const p = parseDigestParams(challenge);
  const realm = p.realm ?? '';
  const nonce = p.nonce ?? '';
  const qopRaw = p.qop ?? '';
  const qop = qopRaw
    .split(',')
    .map((s) => s.trim())
    .find((s) => s === 'auth');
  const alg = (p.algorithm ?? 'MD5').toUpperCase();
  const hashFn = alg.startsWith('SHA-256') ? sha256 : md5;

  const ha1 = hashFn(`${username}:${realm}:${password}`);
  const ha2 = hashFn(`${method.toUpperCase()}:${uri}`);
  const nc = '00000001';
  const cnonce = crypto.randomBytes(8).toString('hex');

  const response = qop
    ? hashFn(`${ha1}:${nonce}:${nc}:${cnonce}:${qop}:${ha2}`)
    : hashFn(`${ha1}:${nonce}:${ha2}`);

  const parts = [
    `username="${username}"`,
    `realm="${realm}"`,
    `nonce="${nonce}"`,
    `uri="${uri}"`,
    `response="${response}"`,
  ];
  if (p.algorithm) parts.push(`algorithm=${p.algorithm}`);
  if (p.opaque) parts.push(`opaque="${p.opaque}"`);
  if (qop) {
    parts.push(`qop=${qop}`, `nc=${nc}`, `cnonce="${cnonce}"`);
  }
  return `Digest ${parts.join(', ')}`;
}

function sanitizePort(port: number | undefined, fallback: number): number {
  const n = Number(port);
  if (Number.isInteger(n) && n >= 1 && n <= 65535) return n;
  return fallback;
}

function validateTarget(target: DeviceTarget): {
  ok: true;
  host: string;
  httpPort: number;
  onvifPort: number;
  username: string;
  password: string;
  vendor: DeviceVendor;
} | { ok: false; error: string } {
  const host = (target.host ?? '').trim();
  if (!isPrivateRfc1918Ipv4(host)) {
    return {
      ok: false,
      error:
        'Faqat lokal tarmoq IP manzillari ruxsat etilgan (10.x.x.x, 172.16–31.x.x, 192.168.x.x).',
    };
  }
  const vendor: DeviceVendor =
    target.vendor === 'hikvision' ||
    target.vendor === 'dahua' ||
    target.vendor === 'onvif' ||
    target.vendor === 'generic'
      ? target.vendor
      : 'auto';

  return {
    ok: true,
    host,
    httpPort: sanitizePort(target.httpPort, 80),
    onvifPort: sanitizePort(target.onvifPort, 80),
    username: (target.username ?? '').trim().slice(0, 80),
    password: (target.password ?? '').slice(0, 128),
    vendor,
  };
}

async function fetchWithDeviceAuth(
  urlStr: string,
  options: {
    method?: string;
    body?: string;
    headers?: Record<string, string>;
    username: string;
    password: string;
    timeoutMs?: number;
  }
): Promise<{ status: number; text: string; ok: boolean; latencyMs: number }> {
  const parsed = new URL(urlStr);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Faqat HTTP/HTTPS protokoli qo‘llab-quvvatlanadi.');
  }
  if (!isPrivateRfc1918Ipv4(parsed.hostname)) {
    throw new Error('Faqat lokal RFC1918 IP manzillariga murojaat qilish mumkin.');
  }

  const method = (options.method ?? 'GET').toUpperCase();
  const uri = `${parsed.pathname}${parsed.search}`;
  const timeoutMs = options.timeoutMs ?? 4500;
  const started = Date.now();

  const doRequest = async (authHeader?: string) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const headers: Record<string, string> = { ...(options.headers ?? {}) };
      if (authHeader) headers.Authorization = authHeader;
      const res = await fetch(urlStr, {
        method,
        body: options.body,
        headers,
        signal: ctrl.signal,
      });
      const text = await res.text().catch(() => '');
      return { res, text };
    } finally {
      clearTimeout(timer);
    }
  };

  const first = await doRequest();
  if (first.res.status !== 401 || (!options.username && !options.password)) {
    return {
      status: first.res.status,
      text: first.text,
      ok: first.res.ok,
      latencyMs: Date.now() - started,
    };
  }

  const challenge = first.res.headers.get('www-authenticate') ?? '';
  let authHeader = '';
  if (/^digest/i.test(challenge)) {
    authHeader = buildDigestAuthHeader(challenge, method, uri, options.username, options.password);
  } else {
    const encoded = Buffer.from(`${options.username}:${options.password}`, 'utf8').toString('base64');
    authHeader = `Basic ${encoded}`;
  }

  const second = await doRequest(authHeader);
  return {
    status: second.res.status,
    text: second.text,
    ok: second.res.ok,
    latencyMs: Date.now() - started,
  };
}

function buildOnvifSoapEnvelope(
  bodyXml: string,
  username?: string,
  password?: string
): string {
  let securityXml = '';
  if (username) {
    const created = new Date().toISOString();
    const nonceBytes = crypto.randomBytes(16);
    const nonceB64 = nonceBytes.toString('base64');
    const digest = crypto
      .createHash('sha1')
      .update(Buffer.concat([nonceBytes, Buffer.from(created, 'utf8'), Buffer.from(password ?? '', 'utf8')]))
      .digest('base64');
    securityXml = `<s:Header>
      <Security s:mustUnderstand="1" xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd">
        <UsernameToken>
          <Username>${escapeXml(username)}</Username>
          <Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest">${digest}</Password>
          <Nonce EncodingType="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary">${nonceB64}</Nonce>
          <Created xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">${created}</Created>
        </UsernameToken>
      </Security>
    </s:Header>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:tds="http://www.onvif.org/ver10/device/wsdl" xmlns:tt="http://www.onvif.org/ver10/schema">
  ${securityXml}
  <s:Body>${bodyXml}</s:Body>
</s:Envelope>`;
}

function subnetMaskToPrefix(mask: string): number {
  const parts = mask.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return 24;
  let bits = 0;
  for (const octet of parts) {
    bits += octet.toString(2).split('1').length - 1;
  }
  return Math.max(8, Math.min(30, bits));
}

function prefixToSubnetMask(prefix: number): string {
  const p = Math.max(0, Math.min(32, Math.round(prefix)));
  const mask = p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0;
  return [(mask >>> 24) & 255, (mask >>> 16) & 255, (mask >>> 8) & 255, mask & 255].join('.');
}

function parseDahuaKv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    out[key] = val;
  }
  return out;
}

export async function readDeviceInfo(target: DeviceTarget): Promise<DeviceInfoResult> {
  const v = validateTarget(target);
  if (!v.ok) {
    return { ok: false, vendor: 'auto', latencyMs: 0, message: v.error, error: v.error };
  }

  const order: DeviceVendor[] =
    v.vendor === 'auto' ? ['hikvision', 'dahua', 'onvif'] : [v.vendor];

  let lastError = 'Qurilma javob bermadi yoki login/parol noto‘g‘ri.';

  for (const proto of order) {
    try {
      if (proto === 'hikvision') {
        const res = await fetchWithDeviceAuth(
          `http://${v.host}:${v.httpPort}/ISAPI/System/deviceInfo`,
          { username: v.username, password: v.password }
        );
        if (res.status === 401) {
          return {
            ok: false,
            vendor: 'hikvision',
            latencyMs: res.latencyMs,
            message: 'Hikvision kameraga kirish rad etildi (401). Login yoki parolni tekshiring.',
            error: '401 Unauthorized',
          };
        }
        if (res.ok && res.text.includes('DeviceInfo')) {
          return {
            ok: true,
            vendor: 'hikvision',
            latencyMs: res.latencyMs,
            manufacturer: 'Hikvision',
            model: parseXmlTag(res.text, 'model'),
            serial: parseXmlTag(res.text, 'serialNumber'),
            firmware: parseXmlTag(res.text, 'firmwareVersion'),
            mac: parseXmlTag(res.text, 'macAddress'),
            message: `Hikvision ISAPI ma’lumoti o‘qildi (${res.latencyMs} ms).`,
          };
        }
      } else if (proto === 'dahua') {
        const res = await fetchWithDeviceAuth(
          `http://${v.host}:${v.httpPort}/cgi-bin/magicBox.cgi?action=getSystemInfo`,
          { username: v.username, password: v.password }
        );
        if (res.status === 401) {
          return {
            ok: false,
            vendor: 'dahua',
            latencyMs: res.latencyMs,
            message: 'Dahua kameraga kirish rad etildi (401). Login yoki parolni tekshiring.',
            error: '401 Unauthorized',
          };
        }
        if (res.ok && res.text.includes('=')) {
          const kv = parseDahuaKv(res.text);
          return {
            ok: true,
            vendor: 'dahua',
            latencyMs: res.latencyMs,
            manufacturer: 'Dahua',
            model: kv.deviceType || kv.hardwareVersion,
            serial: kv.serialNumber,
            firmware: kv.updateSerial || kv.processor,
            message: `Dahua CGI ma’lumoti o‘qildi (${res.latencyMs} ms).`,
          };
        }
      } else if (proto === 'onvif') {
        const body = `<tds:GetDeviceInformation/>`;
        const res = await fetchWithDeviceAuth(
          `http://${v.host}:${v.onvifPort}/onvif/device_service`,
          {
            method: 'POST',
            body: buildOnvifSoapEnvelope(body, v.username, v.password),
            headers: { 'Content-Type': 'application/soap+xml; charset=utf-8' },
            username: v.username,
            password: v.password,
          }
        );
        if (res.ok && res.text.includes('GetDeviceInformationResponse')) {
          return {
            ok: true,
            vendor: 'onvif',
            latencyMs: res.latencyMs,
            manufacturer: parseXmlTag(res.text, 'Manufacturer'),
            model: parseXmlTag(res.text, 'Model'),
            serial: parseXmlTag(res.text, 'SerialNumber'),
            firmware: parseXmlTag(res.text, 'FirmwareVersion'),
            message: `ONVIF qurilma ma’lumoti o‘qildi (${res.latencyMs} ms).`,
          };
        }
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : lastError;
    }
  }

  return {
    ok: false,
    vendor: v.vendor,
    latencyMs: 0,
    message:
      'Kameradan ma’lumot olib bo‘lmadi. Kompyuter kamera tarmog‘ida ekanini, HTTP/ONVIF portini va login/parolni tekshiring.',
    error: lastError,
  };
}

export async function readDeviceNetwork(target: DeviceTarget): Promise<DeviceNetworkReadResult> {
  const v = validateTarget(target);
  if (!v.ok) {
    return { ok: false, vendor: 'auto', latencyMs: 0, message: v.error, error: v.error };
  }

  const order: DeviceVendor[] =
    v.vendor === 'auto' ? ['hikvision', 'dahua', 'onvif'] : [v.vendor];

  let lastError = 'Tarmoq parametrlarini o‘qib bo‘lmadi.';

  for (const proto of order) {
    try {
      if (proto === 'hikvision') {
        const res = await fetchWithDeviceAuth(
          `http://${v.host}:${v.httpPort}/ISAPI/System/Network/interfaces/1`,
          { username: v.username, password: v.password }
        );
        if (res.status === 401) {
          return {
            ok: false,
            vendor: 'hikvision',
            latencyMs: res.latencyMs,
            message: 'Hikvision avtorizatsiya xatosi (401). Login/parolni tekshiring.',
            error: '401 Unauthorized',
          };
        }
        if (res.ok && res.text.includes('NetworkInterface')) {
          const addressing = (parseXmlTag(res.text, 'addressingType') ?? '').toLowerCase();
          const ip = parseXmlTag(res.text, 'ipAddress') ?? v.host;
          const subnetMask = parseXmlTag(res.text, 'subnetMask') ?? '255.255.255.0';
          const gateway = parseXmlNestedIp(res.text, 'DefaultGateway') ?? parseXmlNestedIp(res.text, 'Gateway') ?? '';
          const primaryDns = parseXmlNestedIp(res.text, 'PrimaryDNS') ?? '';
          const secondaryDns = parseXmlNestedIp(res.text, 'SecondaryDNS') ?? '';
          return {
            ok: true,
            vendor: 'hikvision',
            latencyMs: res.latencyMs,
            network: {
              dhcp: addressing === 'dynamic',
              ipAddress: ip,
              subnetMask,
              gateway,
              primaryDns,
              secondaryDns,
            },
            message: `Hikvision tarmoq sozlamalari o‘qildi (${res.latencyMs} ms).`,
          };
        }
      } else if (proto === 'dahua') {
        const res = await fetchWithDeviceAuth(
          `http://${v.host}:${v.httpPort}/cgi-bin/configManager.cgi?action=getConfig&name=Network`,
          { username: v.username, password: v.password }
        );
        if (res.status === 401) {
          return {
            ok: false,
            vendor: 'dahua',
            latencyMs: res.latencyMs,
            message: 'Dahua avtorizatsiya xatosi (401). Login/parolni tekshiring.',
            error: '401 Unauthorized',
          };
        }
        if (res.ok && res.text.includes('Network.')) {
          const kv = parseDahuaKv(res.text);
          const ip = kv['table.Network.eth0.IPAddress'] || kv['table.Network.Interface[0].Address'] || v.host;
          const subnetMask = kv['table.Network.eth0.SubnetMask'] || '255.255.255.0';
          const gateway = kv['table.Network.eth0.DefaultGateway'] || '';
          const primaryDns = kv['table.Network.eth0.DnsServers[0]'] || '';
          const secondaryDns = kv['table.Network.eth0.DnsServers[1]'] || '';
          const dhcp = (kv['table.Network.eth0.DhcpEnable'] ?? '').toLowerCase() === 'true';
          return {
            ok: true,
            vendor: 'dahua',
            latencyMs: res.latencyMs,
            network: { dhcp, ipAddress: ip, subnetMask, gateway, primaryDns, secondaryDns },
            message: `Dahua tarmoq sozlamalari o‘qildi (${res.latencyMs} ms).`,
          };
        }
      } else if (proto === 'onvif') {
        const res = await fetchWithDeviceAuth(
          `http://${v.host}:${v.onvifPort}/onvif/device_service`,
          {
            method: 'POST',
            body: buildOnvifSoapEnvelope(`<tds:GetNetworkInterfaces/>`, v.username, v.password),
            headers: { 'Content-Type': 'application/soap+xml; charset=utf-8' },
            username: v.username,
            password: v.password,
          }
        );
        if (res.ok && res.text.includes('NetworkInterfaces')) {
          const ip = parseXmlTag(res.text, 'Address') ?? v.host;
          const prefixLen = Number(parseXmlTag(res.text, 'PrefixLength') ?? '24');
          const dhcp = (parseXmlTag(res.text, 'DHCP') ?? '').toLowerCase() === 'true';
          return {
            ok: true,
            vendor: 'onvif',
            latencyMs: res.latencyMs,
            network: {
              dhcp,
              ipAddress: ip,
              subnetMask: prefixToSubnetMask(prefixLen),
              gateway: '',
              primaryDns: '',
              secondaryDns: '',
            },
            message: `ONVIF tarmoq ma’lumoti o‘qildi (${res.latencyMs} ms).`,
          };
        }
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : lastError;
    }
  }

  return {
    ok: false,
    vendor: v.vendor,
    latencyMs: 0,
    message: 'Kameraning tarmoq parametrlarini o‘qib bo‘lmadi.',
    error: lastError,
  };
}

export async function applyDeviceNetwork(
  target: DeviceTarget,
  cfg: DeviceNetworkConfig
): Promise<DeviceActionResult> {
  const v = validateTarget(target);
  if (!v.ok) {
    return { ok: false, vendor: 'auto', latencyMs: 0, message: v.error, error: v.error };
  }

  if (!cfg.dhcp) {
    if (!isPrivateRfc1918Ipv4(cfg.ipAddress)) {
      return {
        ok: false,
        vendor: v.vendor,
        latencyMs: 0,
        message: 'Yangi IP manzil faqat lokal diapazonda bo‘lishi kerak (10.x / 172.16–31.x / 192.168.x).',
        error: 'Invalid IP',
      };
    }
    if (!isValidIpv4(cfg.subnetMask)) {
      return {
        ok: false,
        vendor: v.vendor,
        latencyMs: 0,
        message: 'Subnet mask noto‘g‘ri (masalan: 255.255.255.0).',
        error: 'Invalid subnet mask',
      };
    }
    if (cfg.gateway && !isValidIpv4(cfg.gateway)) {
      return {
        ok: false,
        vendor: v.vendor,
        latencyMs: 0,
        message: 'Shlyuz (Gateway) IPv4 formatida bo‘lishi kerak.',
        error: 'Invalid gateway',
      };
    }
  }
  if (cfg.primaryDns && !isValidIpv4(cfg.primaryDns)) {
    return { ok: false, vendor: v.vendor, latencyMs: 0, message: 'Asosiy DNS noto‘g‘ri.', error: 'Invalid DNS' };
  }
  if (cfg.secondaryDns && !isValidIpv4(cfg.secondaryDns)) {
    return { ok: false, vendor: v.vendor, latencyMs: 0, message: 'Zaxira DNS noto‘g‘ri.', error: 'Invalid DNS' };
  }

  const vendor = v.vendor === 'auto' ? 'hikvision' : v.vendor;
  try {
    if (vendor === 'hikvision') {
      const addressingType = cfg.dhcp ? 'dynamic' : 'static';
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<NetworkInterface version="2.0" xmlns="http://www.isapi.org/ver20/XMLSchema">
  <id>1</id>
  <IPAddress>
    <ipVersion>v4</ipVersion>
    <addressingType>${addressingType}</addressingType>
    ${cfg.dhcp ? '' : `<ipAddress>${escapeXml(cfg.ipAddress)}</ipAddress>
    <subnetMask>${escapeXml(cfg.subnetMask)}</subnetMask>
    ${cfg.gateway ? `<DefaultGateway><ipAddress>${escapeXml(cfg.gateway)}</ipAddress></DefaultGateway>` : ''}`}
    ${cfg.primaryDns ? `<PrimaryDNS><ipAddress>${escapeXml(cfg.primaryDns)}</ipAddress></PrimaryDNS>` : ''}
    ${cfg.secondaryDns ? `<SecondaryDNS><ipAddress>${escapeXml(cfg.secondaryDns)}</ipAddress></SecondaryDNS>` : ''}
  </IPAddress>
</NetworkInterface>`;
      const res = await fetchWithDeviceAuth(
        `http://${v.host}:${v.httpPort}/ISAPI/System/Network/interfaces/1`,
        {
          method: 'PUT',
          body: xml,
          headers: { 'Content-Type': 'application/xml' },
          username: v.username,
          password: v.password,
        }
      );
      if (res.ok) {
        return {
          ok: true,
          vendor: 'hikvision',
          latencyMs: res.latencyMs,
          message: cfg.dhcp
            ? 'Hikvision kamerada DHCP yoqildi.'
            : `Hikvision IP manzili ${cfg.ipAddress} ga o‘zgartirildi.`,
        };
      }
      return {
        ok: false,
        vendor: 'hikvision',
        latencyMs: res.latencyMs,
        message: `Hikvision rad etdi (HTTP ${res.status}). Login/parol yoki firmware ruxsatini tekshiring.`,
        error: res.text.slice(0, 180),
      };
    }

    if (vendor === 'dahua') {
      const qs = new URLSearchParams();
      qs.set('action', 'setConfig');
      qs.set('Network.eth0.DhcpEnable', cfg.dhcp ? 'true' : 'false');
      if (!cfg.dhcp) {
        qs.set('Network.eth0.IPAddress', cfg.ipAddress);
        qs.set('Network.eth0.SubnetMask', cfg.subnetMask);
        if (cfg.gateway) qs.set('Network.eth0.DefaultGateway', cfg.gateway);
      }
      if (cfg.primaryDns) qs.set('Network.eth0.DnsServers[0]', cfg.primaryDns);
      if (cfg.secondaryDns) qs.set('Network.eth0.DnsServers[1]', cfg.secondaryDns);

      const res = await fetchWithDeviceAuth(
        `http://${v.host}:${v.httpPort}/cgi-bin/configManager.cgi?${qs.toString()}`,
        { username: v.username, password: v.password }
      );
      if (res.ok && res.text.trim().toUpperCase().includes('OK')) {
        return {
          ok: true,
          vendor: 'dahua',
          latencyMs: res.latencyMs,
          message: cfg.dhcp
            ? 'Dahua kamerada DHCP yoqildi.'
            : `Dahua IP manzili ${cfg.ipAddress} ga o‘zgartirildi.`,
        };
      }
      return {
        ok: false,
        vendor: 'dahua',
        latencyMs: res.latencyMs,
        message: `Dahua rad etdi (HTTP ${res.status}).`,
        error: res.text.slice(0, 180),
      };
    }

    // ONVIF fallback
    const prefixLen = subnetMaskToPrefix(cfg.subnetMask);
    const body = `<tds:SetNetworkInterfaces>
      <tds:InterfaceToken>eth0</tds:InterfaceToken>
      <tds:NetworkInterface>
        <tt:Enabled>true</tt:Enabled>
        <tt:IPv4>
          <tt:Enabled>true</tt:Enabled>
          ${cfg.dhcp ? '<tt:DHCP>true</tt:DHCP>' : `<tt:Manual>
            <tt:Address>${escapeXml(cfg.ipAddress)}</tt:Address>
            <tt:PrefixLength>${prefixLen}</tt:PrefixLength>
          </tt:Manual>
          <tt:DHCP>false</tt:DHCP>`}
        </tt:IPv4>
      </tds:NetworkInterface>
    </tds:SetNetworkInterfaces>`;
    const res = await fetchWithDeviceAuth(
      `http://${v.host}:${v.onvifPort}/onvif/device_service`,
      {
        method: 'POST',
        body: buildOnvifSoapEnvelope(body, v.username, v.password),
        headers: { 'Content-Type': 'application/soap+xml; charset=utf-8' },
        username: v.username,
        password: v.password,
      }
    );
    if (res.ok && !res.text.includes('Fault')) {
      return {
        ok: true,
        vendor: 'onvif',
        latencyMs: res.latencyMs,
        message: cfg.dhcp
          ? 'ONVIF kamerada DHCP yoqildi.'
          : `ONVIF orqali IP ${cfg.ipAddress} ga yuborildi.`,
      };
    }
    return {
      ok: false,
      vendor: 'onvif',
      latencyMs: res.latencyMs,
      message: `ONVIF so‘rovi rad etildi (HTTP ${res.status}).`,
      error: res.text.slice(0, 180),
    };
  } catch (err) {
    return {
      ok: false,
      vendor,
      latencyMs: 0,
      message: 'Kameraga tarmoq sozlamasini yuborib bo‘lmadi.',
      error: err instanceof Error ? err.message : undefined,
    };
  }
}

export async function syncDeviceTime(
  target: DeviceTarget,
  opts: { ntpServer?: string; timezone?: string }
): Promise<DeviceActionResult> {
  const v = validateTarget(target);
  if (!v.ok) {
    return { ok: false, vendor: 'auto', latencyMs: 0, message: v.error, error: v.error };
  }

  const vendor = v.vendor === 'auto' ? 'hikvision' : v.vendor;
  const now = new Date();
  const isoLocal = now.toISOString().slice(0, 19);
  const safeNtp = (opts.ntpServer ?? 'pool.ntp.org').trim().slice(0, 120);
  const safeTz = (opts.timezone ?? 'UTC+05:00').trim().slice(0, 40);

  try {
    if (vendor === 'hikvision') {
      const xml = opts.ntpServer
        ? `<?xml version="1.0" encoding="UTF-8"?>
<Time xmlns="http://www.isapi.org/ver20/XMLSchema" version="2.0">
  <timeMode>NTP</timeMode>
  <timeZone>CST-5:00:00</timeZone>
</Time>`
        : `<?xml version="1.0" encoding="UTF-8"?>
<Time xmlns="http://www.isapi.org/ver20/XMLSchema" version="2.0">
  <timeMode>manual</timeMode>
  <localTime>${isoLocal}</localTime>
  <timeZone>${escapeXml(safeTz)}</timeZone>
</Time>`;
      const res = await fetchWithDeviceAuth(
        `http://${v.host}:${v.httpPort}/ISAPI/System/time`,
        {
          method: 'PUT',
          body: xml,
          headers: { 'Content-Type': 'application/xml' },
          username: v.username,
          password: v.password,
        }
      );
      if (res.ok) {
        return {
          ok: true,
          vendor: 'hikvision',
          latencyMs: res.latencyMs,
          message: opts.ntpServer
            ? `Hikvision NTP (${safeNtp}) rejimiga o‘tkazildi.`
            : `Hikvision vaqti sinxronlandi (${isoLocal}).`,
        };
      }
      return {
        ok: false,
        vendor: 'hikvision',
        latencyMs: res.latencyMs,
        message: `Hikvision vaqtni yangilamadi (HTTP ${res.status}).`,
      };
    }

    if (vendor === 'dahua') {
      const formatted = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
        now.getDate()
      ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
        now.getMinutes()
      ).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
      const res = await fetchWithDeviceAuth(
        `http://${v.host}:${v.httpPort}/cgi-bin/global.cgi?action=setCurrentTime&time=${encodeURIComponent(
          formatted
        )}`,
        { username: v.username, password: v.password }
      );
      if (res.ok && res.text.toUpperCase().includes('OK')) {
        return {
          ok: true,
          vendor: 'dahua',
          latencyMs: res.latencyMs,
          message: `Dahua vaqti sinxronlandi (${formatted}).`,
        };
      }
      return {
        ok: false,
        vendor: 'dahua',
        latencyMs: res.latencyMs,
        message: `Dahua vaqtni yangilamadi (HTTP ${res.status}).`,
      };
    }

    // ONVIF SetSystemDateAndTime
    const body = `<tds:SetSystemDateAndTime>
      <tds:DateTimeType>${opts.ntpServer ? 'NTP' : 'Manual'}</tds:DateTimeType>
      <tds:DaylightSavings>false</tds:DaylightSavings>
      <tds:UTCDateTime>
        <tt:Time>
          <tt:Hour>${now.getUTCHours()}</tt:Hour>
          <tt:Minute>${now.getUTCMinutes()}</tt:Minute>
          <tt:Second>${now.getUTCSeconds()}</tt:Second>
        </tt:Time>
        <tt:Date>
          <tt:Year>${now.getUTCFullYear()}</tt:Year>
          <tt:Month>${now.getUTCMonth() + 1}</tt:Month>
          <tt:Day>${now.getUTCDate()}</tt:Day>
        </tt:Date>
      </tds:UTCDateTime>
    </tds:SetSystemDateAndTime>`;
    const res = await fetchWithDeviceAuth(
      `http://${v.host}:${v.onvifPort}/onvif/device_service`,
      {
        method: 'POST',
        body: buildOnvifSoapEnvelope(body, v.username, v.password),
        headers: { 'Content-Type': 'application/soap+xml; charset=utf-8' },
        username: v.username,
        password: v.password,
      }
    );
    if (res.ok && !res.text.includes('Fault')) {
      return {
        ok: true,
        vendor: 'onvif',
        latencyMs: res.latencyMs,
        message: 'ONVIF orqali kamera vaqti sinxronlandi.',
      };
    }
    return {
      ok: false,
      vendor: 'onvif',
      latencyMs: res.latencyMs,
      message: `ONVIF vaqt sinxronizatsiyasi rad etildi (HTTP ${res.status}).`,
    };
  } catch (err) {
    return {
      ok: false,
      vendor,
      latencyMs: 0,
      message: 'Vaqt sinxronizatsiyasida ulanish xatoligi.',
      error: err instanceof Error ? err.message : undefined,
    };
  }
}

export async function rebootDevice(target: DeviceTarget): Promise<DeviceActionResult> {
  const v = validateTarget(target);
  if (!v.ok) {
    return { ok: false, vendor: 'auto', latencyMs: 0, message: v.error, error: v.error };
  }

  const vendor = v.vendor === 'auto' ? 'hikvision' : v.vendor;
  try {
    if (vendor === 'hikvision') {
      const res = await fetchWithDeviceAuth(
        `http://${v.host}:${v.httpPort}/ISAPI/System/reboot`,
        { method: 'PUT', username: v.username, password: v.password }
      );
      if (res.ok) {
        return {
          ok: true,
          vendor: 'hikvision',
          latencyMs: res.latencyMs,
          message: 'Hikvision kameraga qayta yuklash buyrug‘i yuborildi (30–60 soniya kuting).',
        };
      }
      return {
        ok: false,
        vendor: 'hikvision',
        latencyMs: res.latencyMs,
        message: `Qayta yuklash rad etildi (HTTP ${res.status}).`,
      };
    }

    if (vendor === 'dahua') {
      const res = await fetchWithDeviceAuth(
        `http://${v.host}:${v.httpPort}/cgi-bin/magicBox.cgi?action=reboot`,
        { username: v.username, password: v.password }
      );
      if (res.ok && res.text.toUpperCase().includes('OK')) {
        return {
          ok: true,
          vendor: 'dahua',
          latencyMs: res.latencyMs,
          message: 'Dahua kameraga qayta yuklash buyrug‘i yuborildi.',
        };
      }
      return {
        ok: false,
        vendor: 'dahua',
        latencyMs: res.latencyMs,
        message: `Qayta yuklash rad etildi (HTTP ${res.status}).`,
      };
    }

    const res = await fetchWithDeviceAuth(
      `http://${v.host}:${v.onvifPort}/onvif/device_service`,
      {
        method: 'POST',
        body: buildOnvifSoapEnvelope(`<tds:SystemReboot/>`, v.username, v.password),
        headers: { 'Content-Type': 'application/soap+xml; charset=utf-8' },
        username: v.username,
        password: v.password,
      }
    );
    if (res.ok && !res.text.includes('Fault')) {
      return {
        ok: true,
        vendor: 'onvif',
        latencyMs: res.latencyMs,
        message: 'ONVIF kameraga qayta yuklash buyrug‘i yuborildi.',
      };
    }
    return {
      ok: false,
      vendor: 'onvif',
      latencyMs: res.latencyMs,
      message: `ONVIF reboot rad etildi (HTTP ${res.status}).`,
    };
  } catch (err) {
    return {
      ok: false,
      vendor,
      latencyMs: 0,
      message: 'Qayta yuklash buyrug‘ini yuborib bo‘lmadi.',
      error: err instanceof Error ? err.message : undefined,
    };
  }
}

export interface BulkProbeTarget {
  id: string;
  label: string;
  host: string;
  ports?: number[];
}

export interface BulkProbeResultItem {
  id: string;
  label: string;
  host: string;
  reachable: boolean;
  latencyMs: number;
  openPorts: number[];
  error?: string;
}

export async function runBulkProbe(
  targets: BulkProbeTarget[]
): Promise<BulkProbeResultItem[]> {
  const safeTargets = targets.slice(0, 64);
  return Promise.all(
    safeTargets.map(async (t) => {
      const host = (t.host ?? '').trim();
      if (!isPrivateRfc1918Ipv4(host)) {
        return {
          id: t.id,
          label: t.label,
          host,
          reachable: false,
          latencyMs: 0,
          openPorts: [],
          error: 'Faqat lokal IP tekshiriladi (10.x / 172.16–31.x / 192.168.x)',
        };
      }
      const ports = Array.isArray(t.ports) && t.ports.length > 0
        ? t.ports.map(Number).filter((p) => Number.isInteger(p) && p >= 1 && p <= 65535).slice(0, 5)
        : [554, 80, 8000, 37777];
      const checks = await Promise.all(ports.map((p) => probeTcpPort(host, p, 850)));
      const open = checks.filter((c) => c.reachable);
      if (open.length === 0) {
        return {
          id: t.id,
          label: t.label,
          host,
          reachable: false,
          latencyMs: 0,
          openPorts: [],
          error: checks[0]?.error || 'Javob yo‘q',
        };
      }
      return {
        id: t.id,
        label: t.label,
        host,
        reachable: true,
        latencyMs: Math.min(...open.map((o) => o.latencyMs)),
        openPorts: open.map((o) => o.port),
      };
    })
  );
}
