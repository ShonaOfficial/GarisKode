export type PlanTier = 'free' | 'premium';
export type DurationUnit = 'days' | 'months' | 'years';
export type FeatureAccessMode = 'free' | 'premium';

export type FeatureKey =
  | 'studio_qr_dynamic'
  | 'studio_color_gradient'
  | 'studio_logo'
  | 'studio_frame'
  | 'studio_qr_style'
  | 'studio_layout_1d'
  | 'export_svg'
  | 'export_png_hd'
  | 'export_pdf_a4'
  | 'export_zip'
  | 'batch_generator'
  | 'batch_vcard'
  | 'scanner_clone'
  | 'cloud_history';

export type FeatureGroupId = 'studio' | 'export' | 'tools';

export interface FeatureDefinition {
  key: FeatureKey;
  label: string;
  description: string;
  group: FeatureGroupId;
  defaultAccess: FeatureAccessMode;
}

export const FEATURE_GROUPS: { id: FeatureGroupId; label: string; description: string }[] = [
  {
    id: 'studio',
    label: 'Studio & Kustomisasi Desain',
    description: 'Kontrol tampilan, logo, bingkai label produk, dan QR dinamis di Studio.',
  },
  {
    id: 'export',
    label: 'Ekspor & Kualitas Cetak',
    description: 'Format berkas ekspor vektor SVG, PNG resolusi tinggi, lembar PDF A4, dan ZIP.',
  },
  {
    id: 'tools',
    label: 'Alat Massal, Pemindai & Cloud',
    description: 'Generator massal CSV, kartu nama vCard, kloning desain, dan sinkronisasi akun.',
  },
];

export const FEATURE_CATALOG: FeatureDefinition[] = [
  {
    key: 'studio_qr_dynamic',
    label: 'QR Code Dinamis',
    description: 'Slug pendek, tujuan URL atau file PDF yang bisa diubah kapan saja, serta lacak statistik Scan & View khusus pembuat.',
    group: 'studio',
    defaultAccess: 'premium',
  },
  {
    key: 'studio_color_gradient',
    label: 'Warna Kustom, Transparan & Gradasi',
    description: 'Pemilih warna penuh, latar belakang transparan, dan gradien warna.',
    group: 'studio',
    defaultAccess: 'free',
  },
  {
    key: 'studio_logo',
    label: 'Logo di Tengah QR Code',
    description: 'Sisipkan ikon bawaan atau unggah logo brand ke tengah QR Code.',
    group: 'studio',
    defaultAccess: 'premium',
  },
  {
    key: 'studio_frame',
    label: 'Bingkai CTA & Label Produk',
    description: 'Bingkai SCAN ME, kartu badge, dan label nama/harga produk.',
    group: 'studio',
    defaultAccess: 'premium',
  },
  {
    key: 'studio_qr_style',
    label: 'Gaya Modul, Mata QR & Matriks',
    description: 'Bentuk titik/bulat, gaya mata daun/lingkaran, versi matriks, dan mask.',
    group: 'studio',
    defaultAccess: 'free',
  },
  {
    key: 'studio_layout_1d',
    label: 'Tipografi & Tata Letak Barcode 1D',
    description: 'Font kustom, teks tebal, perataan, margin, dan ukuran batang.',
    group: 'studio',
    defaultAccess: 'free',
  },
  {
    key: 'export_svg',
    label: 'Ekspor Vektor SVG',
    description: 'Unduh berkas SVG tajam tanpa pecah dan salin kode SVG.',
    group: 'export',
    defaultAccess: 'free',
  },
  {
    key: 'export_png_hd',
    label: 'PNG Resolusi Tinggi (2× & 4×)',
    description: 'Ekspor PNG skala 2× dan 4× untuk cetak tajam (skala 1× tetap tersedia).',
    group: 'export',
    defaultAccess: 'premium',
  },
  {
    key: 'export_pdf_a4',
    label: 'Cetak Lembar Stiker PDF A4',
    description: 'Susun banyak salinan stiker barcode/QR otomatis di kertas A4.',
    group: 'export',
    defaultAccess: 'premium',
  },
  {
    key: 'export_zip',
    label: 'Paket Bundle ZIP (PNG + SVG + PDF)',
    description: 'Unduh seluruh format aset Studio dalam satu arsip ZIP.',
    group: 'export',
    defaultAccess: 'premium',
  },
  {
    key: 'batch_generator',
    label: 'Generator Massal & Impor CSV',
    description: 'Buat hingga 80 barcode/QR sekaligus beserta ekspor ZIP & PDF.',
    group: 'tools',
    defaultAccess: 'premium',
  },
  {
    key: 'batch_vcard',
    label: 'Generator Kartu Nama Massal (vCard)',
    description: 'Buat banyak QR Code kontak karyawan/tim secara massal.',
    group: 'tools',
    defaultAccess: 'premium',
  },
  {
    key: 'scanner_clone',
    label: 'Kloning Desain 100% dari Pindai/Foto',
    description: 'Ekstrak warna, modul, versi matriks, dan ECC dari gambar QR/barcode.',
    group: 'tools',
    defaultAccess: 'free',
  },
  {
    key: 'cloud_history',
    label: 'Simpan Riwayat ke Akun Cloud (D1)',
    description: 'Sinkronkan preset desain ke akun agar bisa dibuka lintas perangkat.',
    group: 'tools',
    defaultAccess: 'free',
  },
];

export type FeatureAccessMap = Record<FeatureKey, FeatureAccessMode>;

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

const VALID_FEATURE_KEY_SET = new Set<FeatureKey>(FEATURE_CATALOG.map((item) => item.key));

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
  'export_zip',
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
