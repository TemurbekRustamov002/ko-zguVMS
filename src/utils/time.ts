import { CameraDevice, NetworkGroup, SecurityEvent } from '../types/vms';

export function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, '0');
}

export function formatSecondOfDay(sec: number): string {
  const clamped = Math.max(0, Math.min(86399, Math.floor(sec)));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
}

export function formatDayLabel(dayOffset: number): string {
  if (dayOffset === 0) return 'Bugun';
  if (dayOffset === 1) return 'Kecha';
  const d = new Date();
  d.setDate(d.getDate() - dayOffset);
  const months = [
    'yan',
    'fev',
    'mar',
    'apr',
    'may',
    'iyun',
    'iyul',
    'avg',
    'sen',
    'okt',
    'noy',
    'dek',
  ];
  return `${d.getDate()} ${months[d.getMonth()]}`;
}

export function formatFullDateTime(dayOffset: number, secondOfDay: number): string {
  const d = new Date();
  d.setDate(d.getDate() - dayOffset);
  return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()} ${formatSecondOfDay(
    secondOfDay
  )}`;
}

export function getCurrentSecondOfDay(): number {
  const d = new Date();
  return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function exportEventsToCsv(
  events: SecurityEvent[],
  cameras: CameraDevice[],
  networks: NetworkGroup[]
): void {
  const camMap = new Map(cameras.map((c) => [c.id, c]));
  const netMap = new Map(networks.map((n) => [n.id, n]));

  const header = ['Sana va vaqt', 'Kamera', 'Kod', 'Tarmoq', 'Daraja', 'Tur', 'Sarlavha', 'Tavsif', 'Holat'];
  const rows = events.map((ev) => {
    const cam = camMap.get(ev.cameraId);
    const net = cam ? netMap.get(cam.networkId) : undefined;
    return [
      formatFullDateTime(ev.dayOffset, ev.secondOfDay),
      cam?.name ?? 'Noma’lum',
      cam?.code ?? '-',
      net?.name ?? '-',
      ev.severity === 'critical' ? 'Kritik' : ev.severity === 'warning' ? 'Ogohlantirish' : 'Ma’lumot',
      ev.category,
      ev.title,
      ev.description,
      ev.acknowledged ? 'Ko‘rilgan' : 'Yangi',
    ]
      .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
      .join(',');
  });

  const csv = `\uFEFF${[header.join(','), ...rows].join('\n')}`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  downloadDataUrl(url, `kozgu-hodisalar-${pad2(new Date().getDate())}-${pad2(new Date().getMonth() + 1)}.csv`);
  URL.revokeObjectURL(url);
}
