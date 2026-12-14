export type PlanTier = 'free' | 'premium';
export type DurationUnit = 'days' | 'months' | 'years';
export type FeatureAccessMode = 'free' | 'premium';

export type FeatureKey =
  | 'studio_qr_static'
  | 'studio_barcode_1d'
  | 'studio_qr_dynamic'
  | 'studio_thermal_preview'
  | 'qr_pdf_upload'
  | 'dynamic_qr_bio'
  | 'dynamic_qr_security'
  | 'dynamic_qr_analytics'
  | 'studio_color_gradient'
  | 'studio_logo'
  | 'studio_frame'
  | 'studio_qr_style'
  | 'studio_layout_1d'
  | 'export_png'
  | 'export_png_hd'
  | 'export_svg'
  | 'export_pdf_a4'
  | 'export_direct_print'
  | 'export_zip'
  | 'qris_designer'
  | 'qris_export'
  | 'scanner_camera_upload'
  | 'scanner_clone'
  | 'batch_generator'
  | 'batch_vcard'
  | 'history_workspace'
  | 'cloud_history'
  | 'api_docs_playground'
  | 'api_personal_key'
  | 'guide_reference';

export type ConfigurableMenuKey =
  | 'studio'
  | 'qris'
  | 'scanner'
  | 'batch'
  | 'api'
  | 'history'
  | 'guide';

export type FeatureGroupId = 'studio' | 'export' | 'qris' | 'tools';

export interface FeatureDefinition {
  key: FeatureKey;
  label: string;
  description: string;
  group: FeatureGroupId;
  defaultAccess: FeatureAccessMode;
  defaultLoginRequired?: boolean;
}

export interface MenuAccessDefinition {
  key: ConfigurableMenuKey;
  label: string;
  description: string;
  primaryFeatureKey: FeatureKey | null;
  defaultLoginRequired: boolean;
}

export const FEATURE_GROUPS: { id: FeatureGroupId; label: string; description: string }[] = [
  {
    id: 'studio',
    label: 'Studio, Desain & QR Dinamis',
    description: 'Generator Barcode 1D, QR Statis/Dinamis, PDF, Halaman Bio, PIN & Analitik.',
  },
  {
    id: 'export',
    label: 'Unduh, Salin, Ekspor & Cetak',
    description: 'Kontrol penuh unduhan PNG 1×, PNG HD, vektor SVG, PDF stiker/thermal, cetak langsung & ZIP.',
  },
  {
    id: 'qris',
    label: 'Studio Desain QRIS Modern',
    description: 'Deteksi QRIS toko, desain poster QRIS modern, serta unduh/cetak kartu QRIS.',
  },
  {
    id: 'tools',
    label: 'Pemindai, Alat Massal, Cloud & API',
    description: 'Kamera & unggah foto, kloning 100%, batch CSV/vCard, riwayat cloud & API Key pribadi.',
  },
];

// Exhaustive registry keyed by FeatureKey so TypeScript enforces that any future FeatureKey
// must include complete Free/Premium metadata and defaultAccess.
const FEATURE_DEFINITION_MAP: Record<FeatureKey, Omit<FeatureDefinition, 'key'>> = {
  studio_qr_static: {
    label: 'Generator QR Code Statis & Templat',
    description: 'Buat QR Code URL, teks, Wi-Fi, WhatsApp, vCard, dan email di Studio.',
    group: 'studio',
    defaultAccess: 'free',
  },
  studio_barcode_1d: {
    label: 'Generator Barcode 1D (EAN, Code 128, UPC, dll.)',
    description: 'Buat seluruh simbologi barcode linear 1D untuk produk retail dan logistik.',
    group: 'studio',
    defaultAccess: 'free',
  },
  studio_qr_dynamic: {
    label: 'QR Code Dinamis (URL & Slug Pendek)',
    description: 'Slug pendek dengan tujuan URL yang bisa diubah kapan saja tanpa cetak ulang.',
    group: 'studio',
    defaultAccess: 'premium',
    defaultLoginRequired: true,
  },
  studio_thermal_preview: {
    label: 'Pratinjau Cetak Stiker Thermal (50×30mm & 40×25mm)',
    description: 'Pratinjau ukuran asli gulungan stiker thermal 50×30mm dan 40×25mm langsung di bawah Studio.',
    group: 'studio',
    defaultAccess: 'free',
    defaultLoginRequired: false,
  },
  qr_pdf_upload: {
    label: 'Unggah & Hosting Dokumen PDF QR (5 MB)',
    description: 'Unggah berkas PDF ke server untuk QR Statis maupun QR Dinamis tanpa mengubah pola QR.',
    group: 'studio',
    defaultAccess: 'premium',
    defaultLoginRequired: true,
  },
  dynamic_qr_bio: {
    label: 'Halaman Mini Bio, Menu Kafe & Katalog Toko',
    description: 'Pembuat micro-landing page instan (Bio, Menu, vCard, Toko) di dalam QR Dinamis.',
    group: 'studio',
    defaultAccess: 'premium',
    defaultLoginRequired: true,
  },
  dynamic_qr_security: {
    label: 'Keamanan QR Dinamis (PIN, Kadaluarsa & Batas Scan)',
    description: 'Lindungi QR Dinamis dengan kunci PIN/sandi, tanggal berakhir otomatis, dan kuota scan.',
    group: 'studio',
    defaultAccess: 'premium',
    defaultLoginRequired: true,
  },
  dynamic_qr_analytics: {
    label: 'Analitik Grafik QR Dinamis & Unduh Laporan CSV',
    description: 'Grafik tren 7–30 hari, rincian perangkat/OS/browser & ekspor laporan CSV.',
    group: 'studio',
    defaultAccess: 'premium',
    defaultLoginRequired: true,
  },
  studio_color_gradient: {
    label: 'Warna Kustom, Transparan & Gradasi',
    description: 'Pemilih warna penuh, latar belakang transparan, dan gradien warna.',
    group: 'studio',
    defaultAccess: 'free',
  },
  studio_logo: {
    label: 'Logo di Tengah QR Code',
    description: 'Sisipkan ikon bawaan atau unggah logo brand ke tengah QR Code.',
    group: 'studio',
    defaultAccess: 'premium',
  },
  studio_frame: {
    label: 'Bingkai CTA & Label Produk',
    description: 'Bingkai SCAN ME, kartu badge, dan label nama/harga produk.',
    group: 'studio',
    defaultAccess: 'premium',
  },
  studio_qr_style: {
    label: 'Gaya Modul, Mata QR & Matriks',
    description: 'Bentuk titik/bulat, gaya mata daun/lingkaran, versi matriks, dan mask.',
    group: 'studio',
    defaultAccess: 'free',
  },
  studio_layout_1d: {
    label: 'Tipografi & Tata Letak Barcode 1D',
    description: 'Font kustom, teks tebal, perataan, margin, dan ukuran batang.',
    group: 'studio',
    defaultAccess: 'free',
  },
  export_png: {
    label: 'Unduh & Salin Gambar PNG Standar (1×)',
    description: 'Unduh PNG resolusi standar 1× dan salin gambar PNG di Studio, Batch, Riwayat & Scanner.',
    group: 'export',
    defaultAccess: 'free',
  },
  export_png_hd: {
    label: 'Unduh PNG Resolusi Tinggi (2× & 4×)',
    description: 'Ekspor & salin gambar PNG skala 2× dan 4× super tajam untuk kebutuhan cetak.',
    group: 'export',
    defaultAccess: 'premium',
  },
  export_svg: {
    label: 'Unduh & Salin Vektor SVG',
    description: 'Unduh berkas SVG tunggal/lembar dan salin kode SVG tanpa pecah.',
    group: 'export',
    defaultAccess: 'free',
  },
  export_pdf_a4: {
    label: 'Unduh PDF Lembar Stiker A4, Thermal & Tom & Jerry',
    description: 'Susun & unduh dokumen PDF ukuran A4, gulungan Thermal (40×25, 40×30, 50×30–100×150 mm) & Tom & Jerry.',
    group: 'export',
    defaultAccess: 'premium',
  },
  export_direct_print: {
    label: 'Cetak Langsung ke Printer Thermal / Laser',
    description: 'Kirim lembar label & barcode langsung ke dialog printer perangkat.',
    group: 'export',
    defaultAccess: 'premium',
  },
  export_zip: {
    label: 'Unduh Paket Bundle ZIP (PNG + SVG + PDF)',
    description: 'Unduh seluruh format aset Studio & Batch sekaligus dalam satu arsip ZIP.',
    group: 'export',
    defaultAccess: 'premium',
  },
  qris_designer: {
    label: 'Studio Desain QRIS Modern (Scan & Tema Kartu)',
    description: 'Pindai QRIS asli untuk menjaga ID/NMID toko lalu ubah tampilan kartu jadi modern.',
    group: 'qris',
    defaultAccess: 'free',
  },
  qris_export: {
    label: 'Unduh & Cetak Kartu QRIS Modern (PNG HD, SVG & PDF)',
    description: 'Unduh desain kartu QRIS dalam PNG HD, SVG vektor, PDF A5/A6/Thermal/A4 & cetak langsung.',
    group: 'qris',
    defaultAccess: 'premium',
  },
  scanner_camera_upload: {
    label: 'Pemindai Kamera Langsung, Unggah Foto & Uji Pindai',
    description: 'Pindai via kamera HP/laptop, unggah screenshot, deteksi teks & uji keterbacaan Studio.',
    group: 'tools',
    defaultAccess: 'free',
  },
  scanner_clone: {
    label: 'Kloning Desain 100% dari Pindai/Foto',
    description: 'Ekstrak warna, modul, versi matriks, ECC dari gambar QR/barcode lalu muat ulang ke Studio.',
    group: 'tools',
    defaultAccess: 'free',
  },
  batch_generator: {
    label: 'Generator Massal, Impor CSV & Contoh CSV',
    description: 'Buat hingga 80 barcode/QR sekaligus dari daftar teks atau impor file CSV.',
    group: 'tools',
    defaultAccess: 'premium',
  },
  batch_vcard: {
    label: 'Generator Kartu Nama Massal (vCard) & Unduh .vcf',
    description: 'Buat banyak QR Code kontak karyawan secara massal beserta ekspor file kontak .vcf.',
    group: 'tools',
    defaultAccess: 'premium',
  },
  history_workspace: {
    label: 'Halaman Riwayat & Preset Tersimpan',
    description: 'Akses tab Riwayat untuk memuat ulang, mengekspor, dan mengelola preset desain.',
    group: 'tools',
    defaultAccess: 'free',
    defaultLoginRequired: false,
  },
  cloud_history: {
    label: 'Simpan Riwayat ke Akun Cloud (D1)',
    description: 'Sinkronkan preset desain ke akun agar bisa dibuka lintas perangkat.',
    group: 'tools',
    defaultAccess: 'free',
    defaultLoginRequired: true,
  },
  api_docs_playground: {
    label: 'Halaman Dokumentasi REST API & Playground',
    description: 'Akses halaman dokumentasi endpoint, snippet kode Excel/Sheets/JS, dan tester API.',
    group: 'tools',
    defaultAccess: 'free',
    defaultLoginRequired: false,
  },
  api_personal_key: {
    label: 'Buat & Kelola API Key Pribadi (Excel / Sheets / JS)',
    description: 'Buat kunci API pribadi (gk_live_...) untuk kuota lebih besar dan pelacakan hit.',
    group: 'tools',
    defaultAccess: 'free',
    defaultLoginRequired: true,
  },
  guide_reference: {
    label: 'Halaman Panduan & Referensi Simbologi',
    description: 'Buka dokumentasi standar EAN/UPC/Code128/QR Code dan tips cetak.',
    group: 'tools',
    defaultAccess: 'free',
    defaultLoginRequired: false,
  },
};

export const FEATURE_CATALOG: FeatureDefinition[] = (
  Object.keys(FEATURE_DEFINITION_MAP) as FeatureKey[]
).map((key) => ({
  key,
  ...FEATURE_DEFINITION_MAP[key],
}));

export const ALL_FEATURE_KEYS: FeatureKey[] = FEATURE_CATALOG.map((item) => item.key);

export type FeatureAccessMap = Record<FeatureKey, FeatureAccessMode>;
export type FeatureLoginMap = Record<FeatureKey, boolean>;
export type MenuLoginMap = Record<ConfigurableMenuKey, boolean>;

export const MENU_ACCESS_CATALOG: MenuAccessDefinition[] = [
  {
    key: 'studio',
    label: 'Menu Studio Generator',
    description: 'Halaman utama pembuatan barcode 1D, QR Code, pratinjau thermal & ekspor.',
    primaryFeatureKey: null,
    defaultLoginRequired: false,
  },
  {
    key: 'qris',
    label: 'Menu Desain QRIS',
    description: 'Studio pemindaian & desain kartu/poster QRIS toko modern.',
    primaryFeatureKey: 'qris_designer',
    defaultLoginRequired: false,
  },
  {
    key: 'scanner',
    label: 'Menu Pemindai',
    description: 'Pemindai kamera langsung, unggah foto & kloning desain 100%.',
    primaryFeatureKey: 'scanner_camera_upload',
    defaultLoginRequired: false,
  },
  {
    key: 'batch',
    label: 'Menu Buat Massal (Batch)',
    description: 'Generator barcode & QR Code massal dari daftar teks, CSV, serta vCard.',
    primaryFeatureKey: 'batch_generator',
    defaultLoginRequired: false,
  },
  {
    key: 'api',
    label: 'Menu REST API & Integrasi',
    description: 'Dokumentasi API publik/pribadi dan manajemen kunci API.',
    primaryFeatureKey: 'api_docs_playground',
    defaultLoginRequired: false,
  },
  {
    key: 'history',
    label: 'Menu Riwayat Tersimpan',
    description: 'Daftar preset barcode & QR tersimpan lokal maupun sinkronisasi Cloud.',
    primaryFeatureKey: 'history_workspace',
    defaultLoginRequired: false,
  },
  {
    key: 'guide',
    label: 'Menu Panduan Barcode',
    description: 'Referensi simbologi barcode 1D, standar QR Code & tips cetak.',
    primaryFeatureKey: 'guide_reference',
    defaultLoginRequired: false,
  },
];

export interface PremiumPackage {
  id: string;
  name: string;
  tagline: string;
  priceIdr: number;
  durationValue: number;
  durationUnit: DurationUnit;
  badge: string;
  autoSavingsBadge: boolean;
  highlighted: boolean;
  active: boolean;
  includedFeatures: FeatureKey[];
  perks: string[];
}

export const DEFAULT_FEATURE_ACCESS: FeatureAccessMap = FEATURE_CATALOG.reduce(
  (acc, item) => {
    acc[item.key] = item.defaultAccess;
    return acc;
  },
  {} as FeatureAccessMap
);

export const ALL_FREE_FEATURE_ACCESS: FeatureAccessMap = FEATURE_CATALOG.reduce(
  (acc, item) => {
    acc[item.key] = 'free';
    return acc;
  },
  {} as FeatureAccessMap
);

export const ALL_PREMIUM_FEATURE_ACCESS: FeatureAccessMap = FEATURE_CATALOG.reduce(
  (acc, item) => {
    acc[item.key] = 'premium';
    return acc;
  },
  {} as FeatureAccessMap
);

export const DEFAULT_FEATURE_LOGIN_REQUIRED: FeatureLoginMap = FEATURE_CATALOG.reduce(
  (acc, item) => {
    acc[item.key] = Boolean(item.defaultLoginRequired);
    return acc;
  },
  {} as FeatureLoginMap
);

export const ALL_GUEST_FEATURE_LOGIN: FeatureLoginMap = FEATURE_CATALOG.reduce(
  (acc, item) => {
    acc[item.key] = false;
    return acc;
  },
  {} as FeatureLoginMap
);

export const ALL_REQUIRED_FEATURE_LOGIN: FeatureLoginMap = FEATURE_CATALOG.reduce(
  (acc, item) => {
    acc[item.key] = true;
    return acc;
  },
  {} as FeatureLoginMap
);

export const DEFAULT_MENU_LOGIN_REQUIRED: MenuLoginMap = MENU_ACCESS_CATALOG.reduce(
  (acc, item) => {
    acc[item.key] = item.defaultLoginRequired;
    return acc;
  },
  {} as MenuLoginMap
);

export const ALL_PUBLIC_MENU_LOGIN: MenuLoginMap = MENU_ACCESS_CATALOG.reduce(
  (acc, item) => {
    acc[item.key] = false;
    return acc;
  },
  {} as MenuLoginMap
);

export const ALL_REQUIRED_MENU_LOGIN: MenuLoginMap = MENU_ACCESS_CATALOG.reduce(
  (acc, item) => {
    acc[item.key] = true;
    return acc;
  },
  {} as MenuLoginMap
);

export function evaluateFeatureAccess(input: {
  key: FeatureKey;
  featureAccess?: FeatureAccessMap;
  featureLoginRequired?: FeatureLoginMap;
  isLoggedIn: boolean;
  isAdmin: boolean;
  isPremiumActive: boolean;
}): 'allowed' | 'login_required' | 'premium_required' {
  const mode = input.featureAccess?.[input.key] ?? DEFAULT_FEATURE_ACCESS[input.key];
  const requiresLogin =
    input.featureLoginRequired?.[input.key] ?? DEFAULT_FEATURE_LOGIN_REQUIRED[input.key];

  if (mode === 'premium') {
    if (input.isAdmin || input.isPremiumActive) return 'allowed';
    return 'premium_required';
  }

  if (requiresLogin && !input.isLoggedIn) {
    return 'login_required';
  }

  return 'allowed';
}

const VALID_FEATURE_KEY_SET = new Set<FeatureKey>(ALL_FEATURE_KEYS);

export function isValidFeatureKey(key: string): key is FeatureKey {
  return VALID_FEATURE_KEY_SET.has(key as FeatureKey);
}

export const DEFAULT_PREMIUM_FEATURE_KEYS: FeatureKey[] = FEATURE_CATALOG.filter(
  (item) => item.defaultAccess === 'premium'
).map((item) => item.key);

export function getPremiumFeatureKeys(featureAccess: FeatureAccessMap): FeatureKey[] {
  return FEATURE_CATALOG.filter((item) => featureAccess[item.key] === 'premium').map(
    (item) => item.key
  );
}

export function buildPerksFromIncludedFeatures(
  includedFeatures: FeatureKey[],
  featureAccess?: FeatureAccessMap
): string[] {
  const selected = new Set<FeatureKey>(includedFeatures);
  return FEATURE_CATALOG.filter(
    (def) => selected.has(def.key) && (!featureAccess || featureAccess[def.key] === 'premium')
  ).map((def) => def.label);
}

export function getPackageDurationInDays(
  durationValue: number,
  durationUnit: DurationUnit
): number {
  const safeVal = Math.max(1, Math.floor(Number.isFinite(durationValue) ? durationValue : 1));
  if (durationUnit === 'years') return safeVal * 360;
  if (durationUnit === 'months') return safeVal * 30;
  return safeVal;
}

export function computePackageSavingsPercent(
  pkg: Pick<PremiumPackage, 'id' | 'priceIdr' | 'durationValue' | 'durationUnit' | 'active'>,
  allPackages: Pick<
    PremiumPackage,
    'id' | 'priceIdr' | 'durationValue' | 'durationUnit' | 'active'
  >[]
): number {
  if (!pkg.active || pkg.priceIdr <= 0) return 0;

  const pkgDays = getPackageDurationInDays(pkg.durationValue, pkg.durationUnit);
  const pkgDailyRate = pkg.priceIdr / pkgDays;

  const candidates = allPackages
    .filter((other) => {
      if (other.id === pkg.id || !other.active || other.priceIdr <= 0) return false;
      const otherDays = getPackageDurationInDays(other.durationValue, other.durationUnit);
      if (otherDays >= pkgDays) return false;
      const otherDailyRate = other.priceIdr / otherDays;
      return otherDailyRate > pkgDailyRate;
    })
    .sort((a, b) => {
      const daysA = getPackageDurationInDays(a.durationValue, a.durationUnit);
      const daysB = getPackageDurationInDays(b.durationValue, b.durationUnit);
      if (daysB !== daysA) return daysB - daysA;
      const rateA = a.priceIdr / daysA;
      const rateB = b.priceIdr / daysB;
      return rateB - rateA;
    });

  const baseline = candidates[0];
  if (!baseline) return 0;

  const baselineDays = getPackageDurationInDays(baseline.durationValue, baseline.durationUnit);
  const baselineDailyRate = baseline.priceIdr / baselineDays;
  if (baselineDailyRate <= 0) return 0;

  const pct = Math.round((1 - pkgDailyRate / baselineDailyRate) * 100);
  if (!Number.isFinite(pct) || pct < 1) return 0;
  return Math.min(pct, 99);
}

export function getPackageBadgeLabels(
  pkg: PremiumPackage,
  allPackages: PremiumPackage[]
): { customBadge: string; savingsPercent: number; savingsLabel: string } {
  const customBadge = pkg.badge.trim();
  const savingsPercent = pkg.autoSavingsBadge
    ? computePackageSavingsPercent(pkg, allPackages)
    : 0;
  const savingsLabel = savingsPercent > 0 ? `Hemat ${savingsPercent}%` : '';
  return { customBadge, savingsPercent, savingsLabel };
}

const WEEKLY_DEFAULT_FEATURES: FeatureKey[] = [
  'studio_logo',
  'export_png_hd',
  'export_pdf_a4',
  'export_direct_print',
  'export_zip',
  'qris_export',
  'batch_generator',
];

export const DEFAULT_PREMIUM_PACKAGES: PremiumPackage[] = [
  {
    id: 'pkg_harian_7d',
    name: 'Paket Mingguan',
    tagline: 'Untuk kebutuhan cetak cepat atau proyek singkat',
    priceIdr: 15000,
    durationValue: 7,
    durationUnit: 'days',
    badge: '',
    autoSavingsBadge: true,
    highlighted: false,
    active: true,
    includedFeatures: [...WEEKLY_DEFAULT_FEATURES],
    perks: buildPerksFromIncludedFeatures(WEEKLY_DEFAULT_FEATURES, DEFAULT_FEATURE_ACCESS),
  },
  {
    id: 'pkg_bulanan_1m',
    name: 'Paket Bulanan Pro',
    tagline: 'Pilihan ideal untuk toko online, UMKM & kasir',
    priceIdr: 49000,
    durationValue: 1,
    durationUnit: 'months',
    badge: 'Paling Populer',
    autoSavingsBadge: true,
    highlighted: true,
    active: true,
    includedFeatures: [...DEFAULT_PREMIUM_FEATURE_KEYS],
    perks: buildPerksFromIncludedFeatures(DEFAULT_PREMIUM_FEATURE_KEYS, DEFAULT_FEATURE_ACCESS),
  },
  {
    id: 'pkg_tahunan_1y',
    name: 'Paket Tahunan Bisnis',
    tagline: 'Hemat maksimal untuk tim, percetakan & operasional rutin',
    priceIdr: 399000,
    durationValue: 1,
    durationUnit: 'years',
    badge: '',
    autoSavingsBadge: true,
    highlighted: false,
    active: true,
    includedFeatures: [...DEFAULT_PREMIUM_FEATURE_KEYS],
    perks: buildPerksFromIncludedFeatures(DEFAULT_PREMIUM_FEATURE_KEYS, DEFAULT_FEATURE_ACCESS),
  },
];

export function cloneDefaultPremiumPackages(): PremiumPackage[] {
  return DEFAULT_PREMIUM_PACKAGES.map((p) => ({
    ...p,
    includedFeatures: [...p.includedFeatures],
    perks: [...p.perks],
  }));
}

export const DEFAULT_PAYMENT_CONTACT_NOTE =
  'Hubungi Admin GarisKode untuk mengaktifkan paket Premium pada email akun Anda sesuai durasi hari, bulan, atau tahun yang dipilih.';

export function sanitizeFeatureAccessMap(raw: unknown): FeatureAccessMap {
  const result: FeatureAccessMap = { ...DEFAULT_FEATURE_ACCESS };
  if (!raw || typeof raw !== 'object') return result;
  const record = raw as Record<string, unknown>;
  for (const def of FEATURE_CATALOG) {
    const val = record[def.key];
    if (val === 'free' || val === 'premium') {
      result[def.key] = val;
    }
  }
  return result;
}

export function sanitizeFeatureLoginMap(raw: unknown): FeatureLoginMap {
  const result: FeatureLoginMap = { ...DEFAULT_FEATURE_LOGIN_REQUIRED };
  if (!raw || typeof raw !== 'object') return result;
  const record = raw as Record<string, unknown>;
  for (const def of FEATURE_CATALOG) {
    const val = record[def.key];
    if (typeof val === 'boolean') {
      result[def.key] = val;
    }
  }
  return result;
}

export function sanitizeMenuLoginMap(raw: unknown): MenuLoginMap {
  const result: MenuLoginMap = { ...DEFAULT_MENU_LOGIN_REQUIRED };
  if (!raw || typeof raw !== 'object') return result;
  const record = raw as Record<string, unknown>;
  for (const def of MENU_ACCESS_CATALOG) {
    const val = record[def.key];
    if (typeof val === 'boolean') {
      result[def.key] = val;
    }
  }
  return result;
}

function cleanPlainLine(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function sanitizePaymentContactUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    ) {
      return trimmed.slice(0, 300);
    }
    throw new Error('URL aktivasi paket harus diawali https://, http://, atau mailto:.');
  } catch (err) {
    if (err instanceof Error && err.message.includes('URL aktivasi')) {
      throw err;
    }
    throw new Error('URL kontak aktivasi paket tidak valid.');
  }
}

export function clampDurationValue(value: unknown, unit: DurationUnit): number {
  const num = typeof value === 'number' ? value : Number(value);
  const intVal = Number.isFinite(num) ? Math.floor(num) : 1;
  const maxByUnit = unit === 'years' ? 25 : unit === 'months' ? 120 : 3650;
  return Math.min(Math.max(intVal, 1), maxByUnit);
}

export function sanitizeDurationUnit(raw: unknown): DurationUnit {
  if (raw === 'days' || raw === 'months' || raw === 'years') return raw;
  return 'months';
}

export function sanitizePremiumPackages(
  raw: unknown,
  featureAccess?: FeatureAccessMap
): PremiumPackage[] {
  if (!Array.isArray(raw)) {
    return cloneDefaultPremiumPackages();
  }

  const seenIds = new Set<string>();
  const cleaned: PremiumPackage[] = [];

  for (let i = 0; i < Math.min(raw.length, 12); i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;

    const name = cleanPlainLine(obj.name, 60);
    if (!name) continue;

    let id = cleanPlainLine(obj.id, 48).replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!id || seenIds.has(id)) {
      id = `pkg_${i + 1}_${Math.abs(name.length * 31 + i)}`;
    }
    seenIds.add(id);

    const durationUnit = sanitizeDurationUnit(obj.durationUnit);
    const durationValue = clampDurationValue(obj.durationValue, durationUnit);

    const rawPrice = typeof obj.priceIdr === 'number' ? obj.priceIdr : Number(obj.priceIdr);
    const priceIdr =
      Number.isFinite(rawPrice) && rawPrice >= 0 ? Math.min(Math.round(rawPrice), 100_000_000) : 0;

    const hasAutoSavingsFlag = typeof obj.autoSavingsBadge === 'boolean';
    const autoSavingsBadge = hasAutoSavingsFlag ? Boolean(obj.autoSavingsBadge) : true;
    let badge = cleanPlainLine(obj.badge, 32);
    if (!hasAutoSavingsFlag && /^Hemat\s+\d+%$/i.test(badge)) {
      badge = '';
    }

    let includedFeatures: FeatureKey[];
    if (Array.isArray(obj.includedFeatures)) {
      const seenKeys = new Set<FeatureKey>();
      includedFeatures = [];
      for (const k of obj.includedFeatures) {
        if (typeof k === 'string' && VALID_FEATURE_KEY_SET.has(k as FeatureKey)) {
          const fk = k as FeatureKey;
          if (!seenKeys.has(fk)) {
            seenKeys.add(fk);
            includedFeatures.push(fk);
          }
        }
      }
    } else {
      includedFeatures = featureAccess
        ? getPremiumFeatureKeys(featureAccess)
        : [...DEFAULT_PREMIUM_FEATURE_KEYS];
    }

    const derivedPerks = buildPerksFromIncludedFeatures(includedFeatures, featureAccess);

    cleaned.push({
      id,
      name,
      tagline: cleanPlainLine(obj.tagline, 140),
      priceIdr,
      durationValue,
      durationUnit,
      badge,
      autoSavingsBadge,
      highlighted: Boolean(obj.highlighted),
      active: obj.active !== false,
      includedFeatures,
      perks: derivedPerks,
    });
  }

  return cleaned;
}

export function resolveEffectiveUserPlan(input: {
  role?: 'admin' | 'user';
  planTier?: unknown;
  premiumExpiresAt?: unknown;
}): {
  planTier: PlanTier;
  effectivePlan: PlanTier;
  premiumExpiresAt: string | null;
  isPremiumActive: boolean;
  isPremiumLifetime: boolean;
  isPremiumExpired: boolean;
} {
  const planTier: PlanTier = input.planTier === 'premium' ? 'premium' : 'free';
  const rawExp =
    typeof input.premiumExpiresAt === 'string' && input.premiumExpiresAt.trim()
      ? input.premiumExpiresAt.trim()
      : null;

  if (input.role === 'admin') {
    return {
      planTier,
      effectivePlan: 'premium',
      premiumExpiresAt: rawExp,
      isPremiumActive: true,
      isPremiumLifetime: planTier === 'premium' && !rawExp,
      isPremiumExpired: false,
    };
  }

  if (planTier !== 'premium') {
    return {
      planTier: 'free',
      effectivePlan: 'free',
      premiumExpiresAt: null,
      isPremiumActive: false,
      isPremiumLifetime: false,
      isPremiumExpired: false,
    };
  }

  if (!rawExp) {
    return {
      planTier: 'premium',
      effectivePlan: 'premium',
      premiumExpiresAt: null,
      isPremiumActive: true,
      isPremiumLifetime: true,
      isPremiumExpired: false,
    };
  }

  const parsedMs = Date.parse(rawExp);
  if (Number.isFinite(parsedMs) && parsedMs > Date.now()) {
    return {
      planTier: 'premium',
      effectivePlan: 'premium',
      premiumExpiresAt: new Date(parsedMs).toISOString(),
      isPremiumActive: true,
      isPremiumLifetime: false,
      isPremiumExpired: false,
    };
  }

  return {
    planTier: 'premium',
    effectivePlan: 'free',
    premiumExpiresAt: Number.isFinite(parsedMs) ? new Date(parsedMs).toISOString() : rawExp,
    isPremiumActive: false,
    isPremiumLifetime: false,
    isPremiumExpired: true,
  };
}

export function calculatePremiumExpirationIso(input: {
  durationValue: number;
  durationUnit: DurationUnit;
  lifetime?: boolean;
  extendFrom?: string | null;
}): string | null {
  if (input.lifetime) return null;

  const value = clampDurationValue(input.durationValue, input.durationUnit);
  const nowMs = Date.now();
  const extendMs = input.extendFrom ? Date.parse(input.extendFrom) : NaN;
  const baseDate =
    Number.isFinite(extendMs) && extendMs > nowMs ? new Date(extendMs) : new Date(nowMs);

  if (input.durationUnit === 'days') {
    return new Date(baseDate.getTime() + value * 24 * 60 * 60 * 1000).toISOString();
  }
  if (input.durationUnit === 'months') {
    const next = new Date(baseDate.getTime());
    next.setUTCMonth(next.getUTCMonth() + value);
    return next.toISOString();
  }
  const next = new Date(baseDate.getTime());
  next.setUTCFullYear(next.getUTCFullYear() + value);
  return next.toISOString();
}

export function formatDurationLabel(value: number, unit: DurationUnit): string {
  const unitLabel = unit === 'days' ? 'Hari' : unit === 'months' ? 'Bulan' : 'Tahun';
  return `${value} ${unitLabel}`;
}

export function formatPriceIdr(priceIdr: number): string {
  if (!priceIdr || priceIdr <= 0) return 'Gratis / Custom';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(priceIdr);
}

export function getFeatureDefinition(key: FeatureKey): FeatureDefinition {
  return FEATURE_CATALOG.find((item) => item.key === key) ?? FEATURE_CATALOG[0];
}
