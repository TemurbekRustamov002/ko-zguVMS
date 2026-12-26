import { formatSecondOfDay } from './time';

export interface CandidateFrame {
  id: string;
  cameraId?: string;
  cameraName: string;
  dayOffset: number;
  secondOfDay: number;
  timestampLabel: string;
  mimeType: string;
  dataUrl: string;
  base64: string;
  source: 'camera' | 'upload';
}

function resizeCanvasToJpeg(
  source: HTMLImageElement | HTMLVideoElement,
  srcW: number,
  srcH: number,
  maxWidth = 768,
  quality = 0.8
): { dataUrl: string; base64: string } {
  const scale = srcW > maxWidth ? maxWidth / srcW : 1;
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas konteksti yaratilmadi');
  ctx.drawImage(source, 0, 0, w, h);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
  return { dataUrl, base64 };
}

export async function extractFrameFromImageUrl(
  url: string,
  meta: {
    id: string;
    cameraId: string;
    cameraName: string;
    dayOffset: number;
    secondOfDay: number;
  },
  maxWidth = 768
): Promise<CandidateFrame> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const { dataUrl, base64 } = resizeCanvasToJpeg(
          img,
          img.naturalWidth || img.width,
          img.naturalHeight || img.height,
          maxWidth
        );
        resolve({
          ...meta,
          timestampLabel: formatSecondOfDay(meta.secondOfDay),
          mimeType: 'image/jpeg',
          dataUrl,
          base64,
          source: 'camera',
        });
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error(`Kadr yuklanmadi: ${meta.cameraName}`));
    img.src = url;
  });
}

export async function readImageFileAsFrame(
  file: File,
  index: number
): Promise<CandidateFrame> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const { dataUrl, base64 } = resizeCanvasToJpeg(
          img,
          img.naturalWidth || img.width,
          img.naturalHeight || img.height,
          896,
          0.84
        );
        URL.revokeObjectURL(url);
        resolve({
          id: `up-img-${Date.now()}-${index}`,
          cameraName: file.name,
          dayOffset: 0,
          secondOfDay: 0,
          timestampLabel: file.name,
          mimeType: 'image/jpeg',
          dataUrl,
          base64,
          source: 'upload',
        });
      } catch (err) {
        URL.revokeObjectURL(url);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(`Rasm o‘qilmadi: ${file.name}`));
    };
    img.src = url;
  });
}

export async function extractKeyframesFromVideoFile(
  file: File,
  maxFrames = 8
): Promise<CandidateFrame[]> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = objectUrl;

    const cleanup = () => {
      video.src = '';
      URL.revokeObjectURL(objectUrl);
    };

    video.onerror = () => {
      cleanup();
      reject(new Error('Video faylini ochib bo‘lmadi. MP4 yoki WebM formatini tanlang.'));
    };

    video.onloadedmetadata = async () => {
      try {
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
        const count = Math.max(1, Math.min(maxFrames, Math.ceil(duration / 2)));
        const step = duration / count;
        const frames: CandidateFrame[] = [];

        for (let i = 0; i < count; i++) {
          const t = Math.min(Math.max(0.1, i * step + step * 0.3), Math.max(0.1, duration - 0.1));
          await new Promise<void>((res, rej) => {
            const onSeeked = () => {
              video.removeEventListener('seeked', onSeeked);
              video.removeEventListener('error', onErr);
              res();
            };
            const onErr = () => {
              video.removeEventListener('seeked', onSeeked);
              video.removeEventListener('error', onErr);
              rej(new Error('Video kadrini o‘qishda xatolik'));
            };
            video.addEventListener('seeked', onSeeked);
            video.addEventListener('error', onErr);
            video.currentTime = t;
          });

          const { dataUrl, base64 } = resizeCanvasToJpeg(
            video,
            video.videoWidth || 1280,
            video.videoHeight || 720,
            800,
            0.8
          );
          const mins = Math.floor(t / 60);
          const secs = Math.floor(t % 60);
          const label = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
          frames.push({
            id: `up-vid-${Date.now()}-${i}`,
            cameraName: file.name,
            dayOffset: 0,
            secondOfDay: Math.floor(t),
            timestampLabel: label,
            mimeType: 'image/jpeg',
            dataUrl,
            base64,
            source: 'upload',
          });
        }

        cleanup();
        resolve(frames);
      } catch (err) {
        cleanup();
        reject(err);
      }
    };
  });
}
