import type { QrLogoPreset } from '../types/barcode';

export interface BuiltinQrLogoMeta {
  id: Exclude<QrLogoPreset, 'none' | 'custom'>;
  label: string;
  bgColor: string;
  fgColor: string;
  /** SVG inner markup designed on a 24x24 viewBox */
  svgPaths: string;
}

export const BUILTIN_QR_LOGOS: BuiltinQrLogoMeta[] = [
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    bgColor: '#16A34A',
    fgColor: '#FFFFFF',
    svgPaths:
      '<path fill="currentColor" d="M12 2a10 10 0 0 0-8.65 15.02L2 22l5.14-1.34A10 10 0 1 0 12 2zm5.16 14.12c-.22.62-1.28 1.18-1.76 1.25-.45.07-1.02.1-1.65-.1-.38-.12-.88-.28-1.51-.55-2.66-1.15-4.4-3.83-4.53-4.01-.13-.18-1.08-1.44-1.08-2.74s.68-1.95.92-2.22c.24-.27.53-.34.71-.34h.51c.16 0 .38-.06.6.46.22.53.75 1.84.82 1.97.07.13.11.29.02.47-.09.18-.13.29-.27.45-.13.16-.28.35-.4.47-.13.13-.27.28-.12.55.16.27.69 1.14 1.48 1.84 1.02.91 1.88 1.19 2.15 1.32.27.13.42.11.58-.07.16-.18.67-.78.85-1.05.18-.27.36-.22.6-.13.24.09 1.55.73 1.82.86.27.13.44.2.51.31.07.11.07.65-.15 1.27z"/>',
  },
  {
    id: 'instagram',
    label: 'Instagram',
    bgColor: '#E11D48',
    fgColor: '#FFFFFF',
    svgPaths:
      '<rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2.1"/><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2.1"/><circle cx="17.5" cy="6.5" r="1.25" fill="currentColor"/>',
  },
  {
    id: 'wifi',
    label: 'Wi-Fi',
    bgColor: '#2563EB',
    fgColor: '#FFFFFF',
    svgPaths:
      '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M2.5 8.8a13.5 13.5 0 0 1 19 0M5.8 12.2a8.8 8.8 0 0 1 12.4 0M9.1 15.6a4.2 4.2 0 0 1 5.8 0"/><circle cx="12" cy="19.2" r="1.4" fill="currentColor"/>',
  },
  {
    id: 'location',
    label: 'Lokasi',
    bgColor: '#DC2626',
    fgColor: '#FFFFFF',
    svgPaths:
      '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 1 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.4" fill="currentColor"/>',
  },
  {
    id: 'store',
    label: 'Toko',
    bgColor: '#4F46E5',
    fgColor: '#FFFFFF',
    svgPaths:
      '<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M3 9l1.5-5h15L21 9M4 9v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V9M9 20v-6h6v6"/>',
  },
  {
    id: 'link',
    label: 'Tautan',
    bgColor: '#0F172A',
    fgColor: '#FFFFFF',
    svgPaths:
      '<path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 0 0-7.07-7.07L10.9 5M14 11a5 5 0 0 0-7.07 0L4.8 13.12a5 5 0 0 0 7.07 7.07L13.1 19"/>',
  },
  {
    id: 'pay',
    label: 'Bayar',
    bgColor: '#0D9488',
    fgColor: '#FFFFFF',
    svgPaths:
      '<rect x="2.5" y="5.5" width="19" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="2.1"/><line x1="2.5" y1="10" x2="21.5" y2="10" stroke="currentColor" stroke-width="2.1"/><circle cx="16.5" cy="14.5" r="1.4" fill="currentColor"/>',
  },
];

export function getBuiltinLogoSvgDataUrl(
  presetId: Exclude<QrLogoPreset, 'none' | 'custom'>
): string {
  const meta = BUILTIN_QR_LOGOS.find((item) => item.id === presetId) ?? BUILTIN_QR_LOGOS[0];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96"><rect width="96" height="96" rx="22" fill="${meta.bgColor}"/><g transform="translate(18, 18) scale(2.5)" color="${meta.fgColor}">${meta.svgPaths}</g></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Resizes an uploaded logo image file (PNG/JPG/WebP/SVG) to an optimized max 256x256
 * PNG data URL so SVG embedding, PNG export, and localStorage history stay crisp & fast.
 */
export function readAndOptimizeLogoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        reject(new Error('File gambar kosong.'));
        return;
      }

      const img = new Image();
      img.onload = () => {
        const maxSide = 256;
        const scale = Math.min(1, maxSide / Math.max(img.width || maxSide, img.height || maxSide));
        const w = Math.max(1, Math.round((img.width || maxSide) * scale));
        const h = Math.max(1, Math.round((img.height || maxSide) * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => reject(new Error('Format gambar tidak didukung. Gunakan PNG, JPG, SVG, atau WebP.'));
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}
