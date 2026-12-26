import ExcelJS from 'exceljs';
import { CameraDevice, NetworkGroup, SecurityEvent } from '../types/vms';
import { formatDayLabel, formatSecondOfDay, pad2 } from './time';

export type CameraReportStatusKey = 'online' | 'degraded' | 'locked' | 'offline';

export interface CameraReportRow {
  cameraId: string;
  code: string;
  name: string;
  networkName: string;
  location: string;
  ipAddress: string;
  statusKey: CameraReportStatusKey;
  statusLabel: string;
  qualityText: string;
  recordingText: string;
  unreadEvents: number;
  totalEvents: number;
  note: string;
}

export interface GenerateExcelReportOptions {
  rows: CameraReportRow[];
  networks: NetworkGroup[];
  cameras: CameraDevice[];
  operatorName?: string;
  organizationName?: string;
  reportScopeLabel?: string;
  includeNetworksSheet?: boolean;
}

function getEffectiveStatus(
  cam: CameraDevice,
  net: NetworkGroup | undefined
): { key: CameraReportStatusKey; label: string } {
  if (net && net.isProtected && !net.isUnlocked) {
    return { key: 'locked', label: 'Tarmoq qulflangan' };
  }
  if (cam.status === 'offline' || net?.connectionStatus === 'disconnected') {
    return { key: 'offline', label: 'Signal yo‘q' };
  }
  if (net?.connectionStatus === 'degraded') {
    return { key: 'degraded', label: 'Ulanish sekin' };
  }
  return { key: 'online', label: 'Faol (Ishlamoqda)' };
}

export function buildAutoCameraNote(
  cam: CameraDevice,
  net: NetworkGroup | undefined,
  events: SecurityEvent[]
): string {
  const camEvents = events
    .filter((e) => e.cameraId === cam.id)
    .sort((a, b) => {
      if (a.dayOffset !== b.dayOffset) return a.dayOffset - b.dayOffset;
      return b.secondOfDay - a.secondOfDay;
    });
  const latest = camEvents[0];
  const latestCritical = camEvents.find((e) => e.severity === 'critical' && !e.acknowledged);

  if (net && net.isProtected && !net.isUnlocked) {
    return `«${net.name}» tarmog‘i parol bilan himoyalangan. Holatni tekshirish uchun login kiriting.`;
  }
  if (cam.status === 'offline') {
    const timeNote = latest
      ? ` Oxirgi hodisa: ${formatDayLabel(latest.dayOffset)} ${formatSecondOfDay(latest.secondOfDay)} (${latest.title}).`
      : '';
    return `Kamera javob bermayapti (${cam.ipAddress}). Elektr ta’minoti yoki tarmoq kabelini tekshirish kerak.${timeNote}`;
  }
  if (net?.connectionStatus === 'disconnected') {
    return `«${net.name}» tarmog‘i uzilgan. Shlyuz (${net.gateway}) ulanishini tekshiring.`;
  }
  if (latestCritical) {
    return `Kritik hodisa: ${latestCritical.title} (${formatDayLabel(
      latestCritical.dayOffset
    )} ${formatSecondOfDay(latestCritical.secondOfDay)}). Tekshiruv talab etiladi.`;
  }
  if (net?.connectionStatus === 'degraded') {
    return `Barqaror emas: kechikish ${net.latencyMs} ms, yo‘qotish ${net.packetLossPct.toFixed(
      1
    )}%. Kanal tezligini tekshirish tavsiya etiladi.`;
  }
  if (cam.recordingMode === 'off') {
    return 'Tasvir faol, ammo arxivga yozish o‘chirilgan. Kerak bo‘lsa yozuv rejimini yoqing.';
  }
  if (latest && !latest.acknowledged) {
    return `Barqaror ishlamoqda. Yangi hodisa: ${latest.title} (${formatSecondOfDay(
      latest.secondOfDay
    )}).`;
  }
  return 'Barqaror ishlamoqda, uzilishlar va xatoliklar kuzatilmadi.';
}

export function buildCameraReportRows(
  cameras: CameraDevice[],
  networks: NetworkGroup[],
  events: SecurityEvent[]
): CameraReportRow[] {
  const netMap = new Map(networks.map((n) => [n.id, n]));

  return cameras.map((cam) => {
    const net = netMap.get(cam.networkId);
    const st = getEffectiveStatus(cam, net);
    const camEvents = events.filter((e) => e.cameraId === cam.id);
    const unreadEvents = camEvents.filter((e) => !e.acknowledged).length;

    const recordingText =
      cam.recordingMode === 'continuous'
        ? 'Uzluksiz'
        : cam.recordingMode === 'motion'
        ? 'Harakat'
        : 'O‘chirilgan';

    return {
      cameraId: cam.id,
      code: cam.code,
      name: cam.name,
      networkName: net?.name ?? 'Noma’lum tarmoq',
      location: cam.location,
      ipAddress: cam.ipAddress,
      statusKey: st.key,
      statusLabel: st.label,
      qualityText: `${cam.resolution} · ${cam.fps} kadr/s`,
      recordingText,
      unreadEvents,
      totalEvents: camEvents.length,
      note: buildAutoCameraNote(cam, net, events),
    };
  });
}

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
};

const STATUS_STYLE: Record<
  CameraReportStatusKey,
  { fill: string; font: string; rowTint?: string }
> = {
  online: { fill: 'FFDCFCE7', font: 'FF166534' },
  degraded: { fill: 'FFFEF3C7', font: 'FF92400E', rowTint: 'FFFFFBEB' },
  locked: { fill: 'FFDBEAFE', font: 'FF1E40AF', rowTint: 'FFEFF6FF' },
  offline: { fill: 'FFFEE2E2', font: 'FF991B1B', rowTint: 'FFFEF2F2' },
};

function formatNowStamp(): { label: string; filenameStamp: string } {
  const d = new Date();
  const label = `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()} ${pad2(
    d.getHours()
  )}:${pad2(d.getMinutes())}`;
  const filenameStamp = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(
    d.getDate()
  )}_${pad2(d.getHours())}-${pad2(d.getMinutes())}`;
  return { label, filenameStamp };
}

export async function downloadCameraMonitoringExcel({
  rows,
  networks,
  cameras,
  operatorName = 'Navbatchi operator',
  organizationName = '',
  reportScopeLabel = 'Barcha tarmoqlar',
  includeNetworksSheet = true,
}: GenerateExcelReportOptions): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Ko'zgu VMS";
  workbook.created = new Date();

  const { label: nowLabel, filenameStamp } = formatNowStamp();

  // ================= SHEET 1: KAMERALAR HOLATI =================
  const ws = workbook.addWorksheet('Kameralar holati', {
    views: [{ state: 'frozen', ySplit: 7, showGridLines: true }],
    pageSetup: {
      orientation: 'landscape',
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
  });

  ws.columns = [
    { key: 'idx', width: 6 },
    { key: 'code', width: 11 },
    { key: 'name', width: 28 },
    { key: 'network', width: 24 },
    { key: 'ip', width: 17 },
    { key: 'status', width: 20 },
    { key: 'quality', width: 24 },
    { key: 'events', width: 14 },
    { key: 'note', width: 48 },
  ];

  // Row 1: Main Banner Title
  ws.mergeCells('A1:I1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'KO‘ZGU VMS — KAMERALAR NAZORAT HISOBOTI';
  titleCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 38;

  // Row 2: Subtitle Metadata
  ws.mergeCells('A2:I2');
  const subCell = ws.getCell('A2');
  const orgPrefix = organizationName.trim() ? `${organizationName.trim()}   |   ` : '';
  subCell.value = `${orgPrefix}Hisobot vaqti: ${nowLabel}   |   Qamrov: ${reportScopeLabel}   |   Mas’ul: ${
    operatorName.trim() || 'Navbatchi operator'
  }`;
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FFE2E8F0' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 24;

  ws.getRow(3).height = 10;

  // Summary counts
  const totalCount = rows.length;
  const onlineCount = rows.filter((r) => r.statusKey === 'online').length;
  const offlineCount = rows.filter((r) => r.statusKey === 'offline').length;
  const degradedCount = rows.filter((r) => r.statusKey === 'degraded').length;
  const lockedCount = rows.filter((r) => r.statusKey === 'locked').length;
  const unreadSum = rows.reduce((s, r) => s + r.unreadEvents, 0);

  // Row 4–5: Colorful KPI Summary Cards
  const kpiCards = [
    {
      range: ['A', 'B'] as const,
      title: 'JAMI KAMERALAR',
      value: `${totalCount} ta`,
      bg: 'FFE2E8F0',
      labelColor: 'FF334155',
      valueColor: 'FF0F172A',
      border: 'FF94A3B8',
    },
    {
      range: ['C', 'C'] as const,
      title: 'FAOL (ISHLAMOQDA)',
      value: `${onlineCount} ta`,
      bg: 'FFDCFCE7',
      labelColor: 'FF166534',
      valueColor: 'FF14532D',
      border: 'FF86EFAC',
    },
    {
      range: ['D', 'E'] as const,
      title: 'SIGNAL YO‘Q / UZILGAN',
      value: `${offlineCount} ta`,
      bg: 'FFFEE2E2',
      labelColor: 'FF991B1B',
      valueColor: 'FF7F1D1D',
      border: 'FFFCA5A5',
    },
    {
      range: ['F', 'G'] as const,
      title: 'SEKIN / QULFLANGAN',
      value: `${degradedCount} / ${lockedCount} ta`,
      bg: 'FFFEF3C7',
      labelColor: 'FF92400E',
      valueColor: 'FF78350F',
      border: 'FFFCD34D',
    },
    {
      range: ['H', 'I'] as const,
      title: 'YANGI HODISALAR',
      value: `${unreadSum} ta`,
      bg: 'FFDBEAFE',
      labelColor: 'FF1E40AF',
      valueColor: 'FF1E3A8A',
      border: 'FF93C5FD',
    },
  ];

  ws.getRow(4).height = 19;
  ws.getRow(5).height = 28;

  for (const card of kpiCards) {
    const [c1, c2] = card.range;
    if (c1 !== c2) {
      ws.mergeCells(`${c1}4:${c2}4`);
      ws.mergeCells(`${c1}5:${c2}5`);
    }
    const lbl = ws.getCell(`${c1}4`);
    lbl.value = card.title;
    lbl.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: card.labelColor } };
    lbl.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: card.bg } };
    lbl.alignment = { vertical: 'bottom', horizontal: 'center' };
    lbl.border = {
      top: { style: 'medium', color: { argb: card.border } },
      left: { style: 'thin', color: { argb: card.border } },
      right: { style: 'thin', color: { argb: card.border } },
    };

    const val = ws.getCell(`${c1}5`);
    val.value = card.value;
    val.font = { name: 'Calibri', size: 14, bold: true, color: { argb: card.valueColor } };
    val.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: card.bg } };
    val.alignment = { vertical: 'middle', horizontal: 'center' };
    val.border = {
      bottom: { style: 'medium', color: { argb: card.border } },
      left: { style: 'thin', color: { argb: card.border } },
      right: { style: 'thin', color: { argb: card.border } },
    };
  }

  ws.getRow(6).height = 12;

  // Row 7: Table Header
  const headers = [
    '№',
    'Kod',
    'Kamera nomi',
    'Tarmoq / Joylashuv',
    'IP manzil',
    'Joriy holat',
    'Sifat / Yozuv',
    'Hodisalar',
    'Holat yuzasidan qisqacha izoh',
  ];
  const headerRow = ws.getRow(7);
  headerRow.height = 29;
  headers.forEach((text, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = text;
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: i === 2 || i === 3 || i === 8 ? 'left' : 'center',
      wrapText: true,
    };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF1E3A8A' } },
      bottom: { style: 'medium', color: { argb: 'FF1E3A8A' } },
      left: { style: 'thin', color: { argb: 'FF3B82F6' } },
      right: { style: 'thin', color: { argb: 'FF3B82F6' } },
    };
  });

  // Data Rows
  rows.forEach((r, idx) => {
    const rowNumber = 8 + idx;
    const row = ws.getRow(rowNumber);
    const stStyle = STATUS_STYLE[r.statusKey];
    const baseBg = stStyle.rowTint ?? (idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC');

    const values = [
      idx + 1,
      r.code,
      r.name,
      `${r.networkName}\n${r.location}`,
      r.ipAddress,
      r.statusLabel,
      `${r.qualityText}\nYozuv: ${r.recordingText}`,
      r.unreadEvents > 0 ? `${r.unreadEvents} yangi / ${r.totalEvents}` : `${r.totalEvents}`,
      r.note,
    ];

    values.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = val;
      cell.border = THIN_BORDER;

      if (colIdx === 5) {
        // Color-coded status cell
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: stStyle.fill } };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: stStyle.font } };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      } else {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseBg } };
        cell.font = {
          name: colIdx === 1 || colIdx === 4 ? 'Consolas' : 'Calibri',
          size: colIdx === 1 || colIdx === 4 ? 9.5 : 10,
          bold: colIdx === 2,
          color: {
            argb:
              colIdx === 7 && r.unreadEvents > 0
                ? 'FF1D4ED8'
                : colIdx === 0 || colIdx === 1
                ? 'FF475569'
                : 'FF0F172A',
          },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal:
            colIdx === 2 || colIdx === 3 || colIdx === 8 ? 'left' : 'center',
          wrapText: true,
        };
      }
    });

    // Dynamic height so multi-line locations and notes never clip
    const noteLines = Math.max(2, Math.ceil((r.note.length || 1) / 44));
    row.height = Math.max(34, noteLines * 15 + 8);
  });

  // Auto-filter on table header
  ws.autoFilter = {
    from: { row: 7, column: 1 },
    to: { row: Math.max(7, 7 + rows.length), column: 9 },
  };

  // Summary Footer Row
  const footerRowIdx = 8 + rows.length;
  const fRow = ws.getRow(footerRowIdx);
  fRow.height = 26;
  ws.mergeCells(`A${footerRowIdx}:D${footerRowIdx}`);
  const fLabel = fRow.getCell(1);
  fLabel.value = `JAMI: ${totalCount} ta kamera`;
  fLabel.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F172A' } };
  fLabel.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };

  ws.mergeCells(`E${footerRowIdx}:G${footerRowIdx}`);
  const fStat = fRow.getCell(5);
  fStat.value = `Faol: ${onlineCount}  |  Signal yo‘q: ${offlineCount}  |  Sekin/Qulf: ${degradedCount}/${lockedCount}`;
  fStat.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1E293B' } };
  fStat.alignment = { vertical: 'middle', horizontal: 'center' };

  const fEvents = fRow.getCell(8);
  fEvents.value = `${unreadSum} yangi`;
  fEvents.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1D4ED8' } };
  fEvents.alignment = { vertical: 'middle', horizontal: 'center' };

  const fPct = fRow.getCell(9);
  const availPct = totalCount > 0 ? Math.round((onlineCount / totalCount) * 100) : 0;
  fPct.value = `Tayyorlik darajasi: ${availPct}% (${onlineCount}/${totalCount})`;
  fPct.font = { name: 'Calibri', size: 10, bold: true, color: { argb: availPct >= 90 ? 'FF166534' : 'FF92400E' } };
  fPct.alignment = { vertical: 'middle', horizontal: 'left' };

  for (let c = 1; c <= 9; c++) {
    const cell = fRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF64748B' } },
      bottom: { style: 'medium', color: { argb: 'FF64748B' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  }

  // Signature Row
  const sigIdx = footerRowIdx + 2;
  ws.mergeCells(`A${sigIdx}:E${sigIdx}`);
  const s1 = ws.getCell(`A${sigIdx}`);
  s1.value = `Hisobotni shakllantirdi: ${operatorName.trim() || 'Navbatchi operator'}`;
  s1.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
  ws.mergeCells(`F${sigIdx}:I${sigIdx}`);
  const s2 = ws.getCell(`F${sigIdx}`);
  s2.value = `Imzo: ______________________    Sana: ${nowLabel}`;
  s2.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF475569' } };
  s2.alignment = { horizontal: 'right' };

  // ================= SHEET 2: TARMOQLAR XULOSASI =================
  if (includeNetworksSheet) {
  const wsNet = workbook.addWorksheet('Tarmoqlar xulosasi', {
    views: [{ state: 'frozen', ySplit: 4, showGridLines: true }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });

  wsNet.columns = [
    { width: 6 },
    { width: 28 },
    { width: 24 },
    { width: 18 },
    { width: 20 },
    { width: 16 },
    { width: 16 },
    { width: 18 },
    { width: 38 },
  ];

  wsNet.mergeCells('A1:I1');
  const nt = wsNet.getCell('A1');
  nt.value = 'KO‘ZGU VMS — TARMOQLAR HOLATI XULOSASI';
  nt.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
  nt.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  nt.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsNet.getRow(1).height = 36;

  wsNet.mergeCells('A2:I2');
  const ns = wsNet.getCell('A2');
  ns.value = `Holat vaqti: ${nowLabel}   |   Jami ko‘rinayotgan tarmoqlar: ${networks.length} ta`;
  ns.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FFE2E8F0' } };
  ns.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  ns.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  wsNet.getRow(2).height = 22;

  wsNet.getRow(3).height = 10;

  const netHeaders = [
    '№',
    'Tarmoq nomi',
    'Subnet / Shlyuz',
    'Protokol / Port',
    'Ulanish holati',
    'Ping / Yo‘qotish',
    'Kameralar',
    'Trafik (Mbit/s)',
    'Izoh',
  ];
  const nhRow = wsNet.getRow(4);
  nhRow.height = 28;
  netHeaders.forEach((txt, i) => {
    const c = nhRow.getCell(i + 1);
    c.value = txt;
    c.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    c.alignment = { vertical: 'middle', horizontal: i === 1 || i === 2 || i === 8 ? 'left' : 'center' };
    c.border = THIN_BORDER;
  });

  networks.forEach((net, idx) => {
    const r = wsNet.getRow(5 + idx);
    const locked = net.isProtected && !net.isUnlocked;
    const key: CameraReportStatusKey = locked
      ? 'locked'
      : net.connectionStatus === 'disconnected'
      ? 'offline'
      : net.connectionStatus === 'degraded'
      ? 'degraded'
      : 'online';
    const label =
      key === 'locked'
        ? 'Qulflangan (parol)'
        : key === 'offline'
        ? 'Uzilgan'
        : key === 'degraded'
        ? 'Sekin / Yo‘qotish'
        : 'Ulangan';
    const st = STATUS_STYLE[key];
    const netCams = cameras.filter((c) => c.networkId === net.id);
    const onlineCams = netCams.filter((c) => c.status === 'online').length;
    const baseBg = st.rowTint ?? (idx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC');

    const vals = [
      idx + 1,
      net.name,
      `${net.subnet}\nShlyuz: ${net.gateway}`,
      `${net.protocol} :${net.port}`,
      label,
      key === 'offline' ? '—' : `${net.latencyMs} ms / ${net.packetLossPct.toFixed(1)}%`,
      netCams.length > 0 ? `${onlineCams} / ${netCams.length}` : '0',
      `${net.bandwidthMbps.toFixed(1)} / ${net.maxBandwidthMbps}`,
      net.description || '—',
    ];

    vals.forEach((v, colIdx) => {
      const cell = r.getCell(colIdx + 1);
      cell.value = v;
      cell.border = THIN_BORDER;
      if (colIdx === 4) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: st.fill } };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: st.font } };
        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
      } else {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: baseBg } };
        cell.font = {
          name: colIdx === 2 || colIdx === 3 ? 'Consolas' : 'Calibri',
          size: colIdx === 2 || colIdx === 3 ? 9.5 : 10,
          bold: colIdx === 1,
          color: { argb: 'FF0F172A' },
        };
        cell.alignment = {
          vertical: 'middle',
          horizontal: colIdx === 1 || colIdx === 2 || colIdx === 8 ? 'left' : 'center',
          wrapText: true,
        };
      }
    });
    r.height = 32;
  });
  }

  // Trigger browser download
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const filename = `kozgu-kamera-hisobot-${filenameStamp}.xlsx`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  return filename;
}
