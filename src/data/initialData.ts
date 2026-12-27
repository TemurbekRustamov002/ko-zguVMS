import type { ArchiveSegment, CameraDevice, NetworkGroup, SavedViewPreset, SecurityEvent } from '../types/vms';
import entrance from '../assets/images/cam_main_entrance_1798011909134.jpg';
import lobby from '../assets/images/cam_office_lobby_1798011909287.jpg';
import parking from '../assets/images/cam_parking_lot_1798011907344.jpg';
import gate from '../assets/images/cam_perimeter_gate_1798011909779.jpg';
import serverRoom from '../assets/images/cam_server_room_1798011909236.jpg';
import warehouse from '../assets/images/cam_warehouse_floor_1798011908574.jpg';

export const SCENE_ASSETS = [
  { id: 'entrance', label: 'Asosiy kirish', url: entrance },
  { id: 'lobby', label: 'Ma’muriyat foyesi', url: lobby },
  { id: 'parking', label: 'Avtoturargoh', url: parking },
  { id: 'gate', label: 'Tashqi darvoza', url: gate },
  { id: 'server', label: 'Server xonasi', url: serverRoom },
  { id: 'warehouse', label: 'Omborxona', url: warehouse },
];
const imageSettings = { brightness: 100, contrast: 100, nightMode: false, grayscale: false, flipX: false, flipY: false, showMotionZones: true, showOsd: true };
const ptz = { pan: 0, tilt: 0, zoom: 1 };
const presets = [{ id: 'p1', label: 'Umumiy ko‘rinish', pan: 0, tilt: 0, zoom: 1 }, { id: 'p2', label: 'Yaqin ko‘rinish', pan: 0.2, tilt: 0.1, zoom: 2 }];
const zones = [{ id: 'z1', label: 'Kuzatuv hududi', x: 0.12, y: 0.15, w: 0.72, h: 0.68 }];
const now = new Date().toISOString();

export const INITIAL_NETWORKS: NetworkGroup[] = [{
  id: 'net-main', name: 'Asosiy LAN tarmog‘i', location: 'Markaziy monitoring xonasi', subnet: '192.168.1.0/24', description: 'Mahalliy videokuzatuv qurilmalari tarmog‘i', protocol: 'LAN / NVR', gateway: '192.168.1.1', port: 80, dnsServer: '192.168.1.1', vlanId: '1', connectionStatus: 'connected', latencyMs: 4, packetLossPct: 0, bandwidthMbps: 850, maxBandwidthMbps: 1000, signalQuality: 98, autoReconnect: true, encryption: 'HTTPS / AES-256', isProtected: true, authUsername: 'admin', authPassHash: '', isUnlocked: true, lastChecked: now, latencyHistory: [4,5,4,4,6,4,5,4,4,5,4,4]
}];
export const DISCOVERABLE_NETWORK_TEMPLATES: Omit<NetworkGroup, 'id' | 'lastChecked'>[] = [{
  name: 'Zaxira LAN tarmog‘i', location: 'Texnik xona', subnet: '192.168.2.0/24', description: 'Zaxira kuzatuv qurilmalari uchun tarmoq', protocol: 'LAN / NVR', gateway: '192.168.2.1', port: 80, dnsServer: '192.168.2.1', vlanId: '2', connectionStatus: 'disconnected', latencyMs: 0, packetLossPct: 0, bandwidthMbps: 0, maxBandwidthMbps: 1000, signalQuality: 0, autoReconnect: true, encryption: 'WPA3 / TLS', isProtected: true, authUsername: 'admin', authPassHash: '', isUnlocked: false, latencyHistory: Array(12).fill(0), discovered: true, demoHint: 'Namuna tarmoq'
}];
function makeCamera(id: string, code: string, name: string, location: string, ipAddress: string, streamUrl: string): CameraDevice {
  return { id, code, name, networkId: 'net-main', location, sourceType: 'simulated', streamUrl, ipAddress, resolution: '1920×1080', fps: 25, bitrateKbps: 2048, status: 'online', recordingMode: 'continuous', audioEnabled: false, ptzSupported: true, motionDetection: true, retentionDays: 30, lastHeartbeat: now, ptzState: { ...ptz }, presets: presets.map(p => ({ ...p })), settings: { ...imageSettings }, motionZones: zones.map(z => ({ ...z })) };
}
export const INITIAL_CAMERAS: CameraDevice[] = [
  makeCamera('cam-001','CAM-001','Asosiy kirish','Bosh kirish eshigi','192.168.1.101',entrance),
  makeCamera('cam-002','CAM-002','Avtoturargoh','Tashqi hudud','192.168.1.102',parking),
  makeCamera('cam-003','CAM-003','Ma’muriyat foyesi','Ma’muriy bino','192.168.1.103',lobby),
  makeCamera('cam-004','CAM-004','Tashqi darvoza','Perimetr','192.168.1.104',gate),
  makeCamera('cam-005','CAM-005','Server xonasi','Texnik xona','192.168.1.105',serverRoom),
  makeCamera('cam-006','CAM-006','Omborxona','Ombor hududi','192.168.1.106',warehouse),
];
export const INITIAL_EVENTS: SecurityEvent[] = [
  { id:'evt-001', cameraId:'cam-001', timestampIso:now, dayOffset:0, secondOfDay:29700, category:'motion', severity:'info', title:'Harakat aniqlandi', description:'Kirish hududida harakat qayd etildi.', acknowledged:false },
  { id:'evt-002', cameraId:'cam-002', timestampIso:now, dayOffset:0, secondOfDay:34920, category:'vehicle', severity:'warning', title:'Transport vositasi', description:'Avtoturargoh hududida transport harakati qayd etildi.', acknowledged:false },
  { id:'evt-003', cameraId:'cam-004', timestampIso:now, dayOffset:0, secondOfDay:39900, category:'intrusion', severity:'critical', title:'Perimetr faolligi', description:'Nazorat hududida faollik qayd etildi.', acknowledged:false },
];
export const INITIAL_SAVED_VIEWS: SavedViewPreset[] = [
  { id:'view-main', name:'Umumiy kuzatuv', layout:'2x2', cameraIds:['cam-001','cam-002','cam-003','cam-004'], networkFilter:'all' },
  { id:'view-all', name:'Barcha kameralar', layout:'3x3', cameraIds:INITIAL_CAMERAS.map(c => c.id), networkFilter:'all' },
];
export function generateArchiveSegments(camera: CameraDevice, dayOffset: number, events: SecurityEvent[]): ArchiveSegment[] {
  if (camera.recordingMode === 'off') return [];
  const relevant = events.filter(e => e.cameraId === camera.id && e.dayOffset === dayOffset).sort((a,b) => a.secondOfDay-b.secondOfDay);
  if (camera.recordingMode === 'continuous') {
    const segments: ArchiveSegment[] = [{ startSec:0, endSec:86400, kind:'continuous' }];
    for (const event of relevant) if (['motion','vehicle','intrusion'].includes(event.category)) segments.push({ startSec:Math.max(0,event.secondOfDay-30), endSec:Math.min(86400,event.clipEndSecond ?? event.secondOfDay+90), kind:'alert' });
    return segments;
  }
  return relevant.map(event => ({ startSec:Math.max(0,event.secondOfDay-30), endSec:Math.min(86400,event.clipEndSecond ?? event.secondOfDay+90), kind:event.severity === 'critical' ? 'alert' : 'motion' }));
}
