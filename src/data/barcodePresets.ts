import type {
  BarcodeConfig,
  ColorPalettePreset,
  GradientPreset,
  QrVersionOption,
  SymbologyInfo,
} from '../types/barcode';

function randomDigits(length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += Math.floor(Math.random() * 10).toString();
  }
  return out;
}

function calcEanCheckDigit(digits: string): string {
  let sum = 0;
  const len = digits.length;
  for (let i = 0; i < len; i++) {
    const num = Number(digits[len - 1 - i]);
    sum += i % 2 === 0 ? num * 3 : num;
  }
  return ((10 - (sum % 10)) % 10).toString();
}

export const SYMBOLOGIES: SymbologyInfo[] = [
  {
    id: 'CODE128',
    name: 'Code 128',
    shortDesc: 'Standar serbaguna kepadatan tinggi untuk huruf, angka, dan simbol.',
    allowedChars: 'ASCII penuh (A–Z, a–z, 0–9, simbol)',
    lengthRule: 'Fleksibel (1–48 karakter disarankan)',
    sampleValue: 'GK-2026-88412',
    industry: 'Logistik, gudang, label inventaris',
    generateRandom: () => {
      const prefixes = ['SKU', 'INV', 'PKG', 'BOX', 'ORD'];
      const p = prefixes[Math.floor(Math.random() * prefixes.length)];
      return `${p}-${randomDigits(4)}-${randomDigits(3)}`;
    },
  },
  {
    id: 'EAN13',
    name: 'EAN-13',
    shortDesc: 'Standar ritel global untuk identifikasi produk kemasan di kasir.',
    allowedChars: 'Hanya angka (0–9)',
    lengthRule: '12 digit (digit ke-13 dihitung otomatis) atau 13 digit valid',
    sampleValue: '8992761135015',
    industry: 'Ritel, supermarket, produk konsumen',
    generateRandom: () => {
      const base = `899${randomDigits(9)}`;
      return base + calcEanCheckDigit(base);
    },
  },
  {
    id: 'EAN8',
    name: 'EAN-8',
    shortDesc: 'Versi ringkas EAN untuk kemasan produk berukuran sangat kecil.',
    allowedChars: 'Hanya angka (0–9)',
    lengthRule: '7 digit (cek otomatis) atau 8 digit valid',
    sampleValue: '89941232',
    industry: 'Kosmetik mini, farmasi kecil, ritel',
    generateRandom: () => {
      const base = `899${randomDigits(4)}`;
      return base + calcEanCheckDigit(base);
    },
  },
  {
    id: 'UPC',
    name: 'UPC-A',
    shortDesc: 'Kode produk universal yang lazim digunakan pada distribusi Amerika Utara.',
    allowedChars: 'Hanya angka (0–9)',
    lengthRule: '11 digit (cek otomatis) atau 12 digit valid',
    sampleValue: '036000291452',
    industry: 'Ritel internasional, ekspor Amerika',
    generateRandom: () => {
      const base = `0${randomDigits(10)}`;
      return base + calcEanCheckDigit(base);
    },
  },
  {
    id: 'CODE39',
    name: 'Code 39',
    shortDesc: 'Format alfanumerik klasik dengan toleransi cetak yang tinggi.',
    allowedChars: 'A–Z (kapital), 0–9, spasi, - . $ / + %',
    lengthRule: 'Fleksibel (1–24 karakter disarankan)',
    sampleValue: 'PART-409A',
    industry: 'Manufaktur, otomotif, kartu identitas',
    generateRandom: () => {
      const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
      const c1 = letters[Math.floor(Math.random() * letters.length)];
      const c2 = letters[Math.floor(Math.random() * letters.length)];
      return `${c1}${c2}-${randomDigits(4)}`;
    },
  },
  {
    id: 'ITF14',
    name: 'ITF-14',
    shortDesc: 'Format angka interleaved khusus untuk kardus besar dan palet pengiriman.',
    allowedChars: 'Hanya angka (0–9)',
    lengthRule: '13 atau 14 digit',
    sampleValue: '10012345678902',
    industry: 'Pengiriman kargo, dus grosir, logistik',
    generateRandom: () => {
      const base = `1899${randomDigits(9)}`;
      return base + calcEanCheckDigit(base);
    },
  },
  {
    id: 'MSI',
    name: 'MSI Plessey',
    shortDesc: 'Simbologi numerik sederhana untuk penandaan rak dan stok internal.',
    allowedChars: 'Hanya angka (0–9)',
    lengthRule: 'Fleksibel (angka saja)',
    sampleValue: '202604189',
    industry: 'Label rak toko, inventaris internal',
    generateRandom: () => randomDigits(9),
  },
  {
    id: 'pharmacode',
    name: 'Pharmacode',
    shortDesc: 'Kode biner batang tebal-tipis untuk kontrol kualitas kemasan obat.',
    allowedChars: 'Bilangan bulat antara 3 hingga 131070',
    lengthRule: 'Nilai numerik 3 – 131070',
    sampleValue: '42815',
    industry: 'Farmasi, laboratorium, alat kesehatan',
    generateRandom: () => (Math.floor(Math.random() * 120000) + 1000).toString(),
  },
  {
    id: 'codabar',
    name: 'Codabar',
    shortDesc: 'Barcode numerik yang dapat dicetak ulang secara berurutan tanpa komputer.',
    allowedChars: '0–9 dan simbol - $ : / . + (opsional A–D di ujung)',
    lengthRule: 'Fleksibel',
    sampleValue: 'A40156B',
    industry: 'Perpustakaan, bank darah, jasa kurir',
    generateRandom: () => `A${randomDigits(6)}B`,
  },
  {
    id: 'QRCODE',
    name: 'QR Code (2D)',
    shortDesc: 'Kode matriks dua dimensi berkapasitas besar untuk tautan, Wi-Fi, pembayaran, dan teks.',
    allowedChars: 'Teks bebas, URL, Wi-Fi, kontak, UTF-8',
    lengthRule: 'Hingga 2.953 byte (disarankan < 300 karakter agar mudah dipindai)',
    sampleValue: 'https://gariskode.my.id/produk/GK-2026',
    industry: 'Tautan web, menu digital, tiket, kemasan modern',
    generateRandom: () => `https://gariskode.my.id/item/${randomDigits(6)}`,
  },
];

export const COLOR_PALETTES: ColorPalettePreset[] = [
  {
    id: 'classic-ink',
    name: 'Tinta Hitam Klasik',
    lineColor: '#111827',
    background: '#FFFFFF',
    transparentBg: false,
    textColor: '#111827',
    syncTextColor: true,
  },
  {
    id: 'cobalt-print',
    name: 'Biru Kobalt',
    lineColor: '#1D4ED8',
    background: '#FFFFFF',
    transparentBg: false,
    textColor: '#1E3A8A',
    syncTextColor: false,
  },
  {
    id: 'forest-label',
    name: 'Hijau Botani',
    lineColor: '#14532D',
    background: '#F7FBF8',
    transparentBg: false,
    textColor: '#14532D',
    syncTextColor: true,
  },
  {
    id: 'burgundy-craft',
    name: 'Marun Editorial',
    lineColor: '#7F1D1D',
    background: '#FFFDFB',
    transparentBg: false,
    textColor: '#7F1D1D',
    syncTextColor: true,
  },
  {
    id: 'kraft-packaging',
    name: 'Kertas Kraft',
    lineColor: '#292524',
    background: '#EAE0D0',
    transparentBg: false,
    textColor: '#292524',
    syncTextColor: true,
  },
  {
    id: 'midnight-navy',
    name: 'Biru Laut Pekat',
    lineColor: '#0F172A',
    background: '#F1F5F9',
    transparentBg: false,
    textColor: '#334155',
    syncTextColor: false,
  },
  {
    id: 'dark-invert',
    name: 'Negatif Gelap',
    lineColor: '#F8FAFC',
    background: '#0F172A',
    transparentBg: false,
    textColor: '#CBD5E1',
    syncTextColor: false,
  },
  {
    id: 'transparent-ink',
    name: 'Transparan Hitam',
    lineColor: '#000000',
    background: '#FFFFFF',
    transparentBg: true,
    textColor: '#000000',
    syncTextColor: true,
  },
];

export const GRADIENT_PRESETS: GradientPreset[] = [
  {
    id: 'indigo-violet',
    name: 'Indigo · Ungu',
    color1: '#312E81',
    color2: '#7C3AED',
    type: 'linear-diag',
  },
  {
    id: 'ocean-teal',
    name: 'Samudra · Teal',
    color1: '#1E3A8A',
    color2: '#0D9488',
    type: 'linear-diag',
  },
  {
    id: 'berry-crimson',
    name: 'Plum · Crimson',
    color1: '#581C87',
    color2: '#BE123C',
    type: 'linear-diag',
  },
  {
    id: 'forest-emerald',
    name: 'Pinus · Zamrud',
    color1: '#064E3B',
    color2: '#047857',
    type: 'linear-v',
  },
  {
    id: 'obsidian-cobalt',
    name: 'Arang · Kobalt',
    color1: '#0F172A',
    color2: '#1D4ED8',
    type: 'linear-h',
  },
  {
    id: 'espresso-amber',
    name: 'Espresso · Kayu',
    color1: '#451A03',
    color2: '#B45309',
    type: 'radial',
  },
];

export const QR_MATRIX_VERSIONS: {
  id: QrVersionOption;
  label: string;
  matrix: string;
  hint: string;
}[] = [
  { id: 'auto', label: 'Otomatis', matrix: 'Auto', hint: 'Menyesuaikan panjang data' },
  { id: 1, label: '21×21 (V1)', matrix: '21×21', hint: 'Maks. ~17 kar (L) / 7 kar (H)' },
  { id: 2, label: '25×25 (V2)', matrix: '25×25', hint: 'Maks. ~32 kar (L) / 14 kar (H)' },
  { id: 3, label: '29×29 (V3)', matrix: '29×29', hint: 'Maks. ~53 kar (L) / 24 kar (H)' },
  { id: 4, label: '33×33 (V4)', matrix: '33×33', hint: 'Maks. ~78 kar (L) / 34 kar (H)' },
  { id: 5, label: '37×37 (V5)', matrix: '37×37', hint: 'Maks. ~106 kar (L) / 44 kar (H)' },
  { id: 6, label: '41×41 (V6)', matrix: '41×41', hint: 'Maks. ~134 kar (L) / 58 kar (H)' },
  { id: 7, label: '45×45 (V7)', matrix: '45×45', hint: 'Maks. ~154 kar (L) / 64 kar (H)' },
  { id: 8, label: '49×49 (V8)', matrix: '49×49', hint: 'Maks. ~192 kar (L) / 84 kar (H)' },
  { id: 10, label: '57×57 (V10)', matrix: '57×57', hint: 'Maks. ~271 kar (L) / 119 kar (H)' },
];

export const FRAME_CTA_PRESETS = [
  'SCAN ME',
  'LIHAT MENU',
  'BAYAR DI SINI',
  'HUBUNGI KAMI',
  'IKUTI KAMI',
  'INFO PRODUK',
];

export const BAR_SWATCHES = [
  '#111827',
  '#000000',
  '#1D4ED8',
  '#0F766E',
  '#14532D',
  '#7F1D1D',
  '#4338CA',
  '#78350F',
];

export const BG_SWATCHES = [
  '#FFFFFF',
  '#F8FAFC',
  '#F5F5F4',
  '#EAE0D0',
  '#FEFCE8',
  '#ECFDF5',
  '#EFF6FF',
  '#0F172A',
];

export function getDefaultDynamicBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/?d=`;
  }
  return 'https://gariskode.my.id/?d=';
}

export const DEFAULT_BARCODE_CONFIG: BarcodeConfig = {
  value: 'GK-2026-88412',
  format: 'CODE128',
  lineColor: '#111827',
  background: '#FFFFFF',
  transparentBg: false,
  textColor: '#111827',
  syncTextColor: true,
  useGradient: false,
  gradientColor2: '#7C3AED',
  gradientType: 'linear-diag',
  width: 2,
  height: 92,
  margin: 18,
  displayValue: true,
  text: '',
  fontSize: 15,
  textMargin: 6,
  textAlign: 'center',
  textPosition: 'bottom',
  fontFamily: 'JetBrains Mono',
  fontBold: false,
  qrSize: 240,
  qrErrorCorrection: 'M',
  qrModuleStyle: 'square',
  qrEyeStyle: 'square',
  qrEyeColor: '#1D4ED8',
  syncQrEyeColor: true,
  qrVersion: 'auto',
  qrMaskPattern: 'auto',
  qrMode: 'static',
  dynamicSlug: 'menu-kopi',
  dynamicBaseUrl: getDefaultDynamicBaseUrl(),
  qrLogoPreset: 'none',
  qrLogoDataUrl: null,
  qrLogoSize: 22,
  qrLogoShape: 'rounded',
  frameMode: 'none',
  frameText: 'SCAN ME',
  frameColor: '#111827',
  syncFrameColor: true,
  productName: 'Kopi Arabika Gayo 250g',
  productPrice: 'Rp 85.000',
  productMeta: 'SKU GK-2026 · Siap Cetak',
};
