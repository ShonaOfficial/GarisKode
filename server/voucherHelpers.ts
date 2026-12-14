import {
  formatDurationLabel,
  type DurationUnit,
  type PremiumPackage,
} from './planHelpers.ts';

export type VoucherStatus = 'active' | 'expired' | 'exhausted' | 'disabled';

export interface VoucherRedemptionRecord {
  id: string;
  voucherId: string;
  userId: string;
  userEmail: string;
  userName: string;
  packageId: string;
  packageName: string;
  durationValue: number;
  durationUnit: DurationUnit;
  redeemedAt: string;
}

export interface StoredVoucherRecord {
  id: string;
  code: string;
  /** Empty array = berlaku untuk semua paket aktif; otherwise restricted to specific package IDs. */
  applicablePackageIds: string[];
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  active: boolean;
  note: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicVoucherSummary extends StoredVoucherRecord {
  status: VoucherStatus;
  remainingUses: number;
  isExpired: boolean;
  isExhausted: boolean;
  packageLabels: string[];
  redemptions?: VoucherRedemptionRecord[];
}

export interface VoucherPreviewResult {
  code: string;
  expiresAt: string;
  remainingUses: number;
  maxUses: number;
  note: string;
  applicablePackageIds: string[];
  eligiblePackages: Array<{
    id: string;
    name: string;
    durationValue: number;
    durationUnit: DurationUnit;
    durationLabel: string;
    priceIdr: number;
  }>;
  autoSelectedPackageId: string | null;
}

const VOUCHER_CODE_RE = /^[A-Z0-9][A-Z0-9_-]{3,31}$/;
const VOUCHER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_VOUCHER_USES = 100_000;
const MAX_BATCH_GENERATE = 50;
const MAX_EXPIRY_YEARS = 10;

export function normalizeVoucherCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export function validateVoucherCode(
  raw: unknown
): { ok: true; code: string } | { ok: false; error: string } {
  const code = normalizeVoucherCode(raw);
  if (!code) {
    return { ok: false, error: 'Kode voucher wajib diisi.' };
  }
  if (code.length < 4 || code.length > 32) {
    return { ok: false, error: 'Kode voucher harus terdiri dari 4 hingga 32 karakter.' };
  }
  if (!VOUCHER_CODE_RE.test(code)) {
    return {
      ok: false,
      error: 'Kode voucher hanya boleh berisi huruf kapital (A-Z), angka (0-9), tanda hubung (-), atau garis bawah (_).',
    };
  }
  return { ok: true, code };
}

export function sanitizeVoucherPrefix(raw: unknown): string {
  if (typeof raw !== 'string') return 'GK';
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  return cleaned || 'GK';
}

export function generateVoucherCode(prefixRaw?: unknown): string {
  const prefix = sanitizeVoucherPrefix(prefixRaw);
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  let partA = '';
  let partB = '';
  for (let i = 0; i < 4; i++) {
    partA += VOUCHER_ALPHABET[bytes[i] % VOUCHER_ALPHABET.length];
  }
  for (let i = 4; i < 8; i++) {
    partB += VOUCHER_ALPHABET[bytes[i] % VOUCHER_ALPHABET.length];
  }
  return `${prefix}-${partA}-${partB}`;
}

export function sanitizeVoucherBatchCount(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(MAX_BATCH_GENERATE, Math.floor(n));
}

export function sanitizeVoucherMaxUses(
  raw: unknown
): { ok: true; maxUses: number } | { ok: false; error: string } {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 1) {
    return { ok: false, error: 'Kuota pengguna voucher minimal 1 user.' };
  }
  const intVal = Math.floor(n);
  if (intVal > MAX_VOUCHER_USES) {
    return { ok: false, error: `Kuota pengguna voucher maksimal ${MAX_VOUCHER_USES.toLocaleString('id-ID')} user.` };
  }
  return { ok: true, maxUses: intVal };
}

export function sanitizeVoucherExpiresAt(
  raw: unknown,
  requireFuture = true
): { ok: true; expiresAt: string } | { ok: false; error: string } {
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: 'Masa berlaku (tanggal & jam hangus) voucher wajib diisi.' };
  }
  const parsedMs = Date.parse(raw.trim());
  if (!Number.isFinite(parsedMs)) {
    return { ok: false, error: 'Format tanggal masa berlaku voucher tidak valid.' };
  }
  const now = Date.now();
  if (requireFuture && parsedMs <= now + 30_000) {
    return { ok: false, error: 'Tanggal hangus voucher harus lebih besar dari waktu saat ini.' };
  }
  const maxFutureMs = now + MAX_EXPIRY_YEARS * 366 * 86_400_000;
  if (parsedMs > maxFutureMs) {
    return { ok: false, error: `Masa berlaku voucher maksimal ${MAX_EXPIRY_YEARS} tahun ke depan.` };
  }
  return { ok: true, expiresAt: new Date(parsedMs).toISOString() };
}

export function sanitizeVoucherNote(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, 120);
}

export function sanitizeVoucherPackageIds(
  raw: unknown,
  allPackages: PremiumPackage[]
): { ok: true; packageIds: string[] } | { ok: false; error: string } {
  if (raw === null || raw === undefined || raw === 'all' || raw === '') {
    return { ok: true, packageIds: [] };
  }
  const validSet = new Set(allPackages.map((pkg) => pkg.id));
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'all') return { ok: true, packageIds: [] };
    if (!validSet.has(trimmed)) {
      return { ok: false, error: 'Paket tujuan voucher tidak ditemukan.' };
    }
    return { ok: true, packageIds: [trimmed] };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, error: 'Daftar paket voucher tidak valid.' };
  }
  const unique: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || trimmed === 'all') {
      return { ok: true, packageIds: [] };
    }
    if (!validSet.has(trimmed)) {
      return { ok: false, error: 'Salah satu paket yang dipilih tidak ditemukan.' };
    }
    if (!unique.includes(trimmed)) {
      unique.push(trimmed);
    }
  }
  return { ok: true, packageIds: unique };
}

export function parseStoredPackageIdsJson(raw: string | null | undefined): string[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  } catch {
    return [];
  }
}

export function computeVoucherStatus(
  voucher: Pick<StoredVoucherRecord, 'active' | 'expiresAt' | 'maxUses' | 'usedCount'>,
  nowMs = Date.now()
): VoucherStatus {
  const expMs = Date.parse(voucher.expiresAt);
  if (!Number.isFinite(expMs) || expMs <= nowMs) {
    return 'expired';
  }
  if (!voucher.active) {
    return 'disabled';
  }
  if (voucher.usedCount >= voucher.maxUses) {
    return 'exhausted';
  }
  return 'active';
}

export function resolveVoucherEligiblePackages(
  voucher: Pick<StoredVoucherRecord, 'applicablePackageIds'>,
  allPackages: PremiumPackage[]
): PremiumPackage[] {
  if (voucher.applicablePackageIds.length === 0) {
    const activeOnly = allPackages.filter((pkg) => pkg.active);
    return activeOnly.length > 0 ? activeOnly : allPackages;
  }
  const allowedSet = new Set(voucher.applicablePackageIds);
  return allPackages.filter((pkg) => allowedSet.has(pkg.id));
}

export function toVoucherSummary(
  voucher: StoredVoucherRecord,
  allPackages: PremiumPackage[],
  redemptions?: VoucherRedemptionRecord[],
  nowMs = Date.now()
): PublicVoucherSummary {
  const status = computeVoucherStatus(voucher, nowMs);
  const pkgById = new Map(allPackages.map((pkg) => [pkg.id, pkg]));
  const packageLabels =
    voucher.applicablePackageIds.length === 0
      ? ['Semua Paket Aktif']
      : voucher.applicablePackageIds.map((id) => {
          const found = pkgById.get(id);
          return found
            ? `${found.name} (${formatDurationLabel(found.durationValue, found.durationUnit)})`
            : `Paket (${id})`;
        });

  return {
    ...voucher,
    status,
    remainingUses: Math.max(0, voucher.maxUses - voucher.usedCount),
    isExpired: status === 'expired',
    isExhausted: voucher.usedCount >= voucher.maxUses,
    packageLabels,
    ...(redemptions ? { redemptions } : {}),
  };
}

export function evaluateVoucherForRedemption(params: {
  voucher: StoredVoucherRecord | null;
  allPackages: PremiumPackage[];
  requestedPackageId?: string | null;
  alreadyRedeemedByUser: boolean;
  requirePackageWhenMultiple: boolean;
  nowMs?: number;
}):
  | {
      ok: true;
      voucher: StoredVoucherRecord;
      eligiblePackages: PremiumPackage[];
      selectedPackage: PremiumPackage | null;
    }
  | { ok: false; statusCode: number; error: string } {
  const nowMs = params.nowMs ?? Date.now();
  const voucher = params.voucher;
  if (!voucher) {
    return { ok: false, statusCode: 404, error: 'Kode voucher tidak ditemukan.' };
  }

  const expMs = Date.parse(voucher.expiresAt);
  if (!Number.isFinite(expMs) || expMs <= nowMs) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Voucher ini sudah hangus (melewati masa berlaku).',
    };
  }

  if (!voucher.active) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Voucher ini sedang dinonaktifkan oleh Admin.',
    };
  }

  if (voucher.usedCount >= voucher.maxUses) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Kuota pengguna untuk voucher ini sudah habis.',
    };
  }

  if (params.alreadyRedeemedByUser) {
    return {
      ok: false,
      statusCode: 409,
      error: 'Akun Anda sudah pernah menukarkan voucher ini.',
    };
  }

  const eligiblePackages = resolveVoucherEligiblePackages(voucher, params.allPackages);
  if (eligiblePackages.length === 0) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Paket Premium yang terhubung dengan voucher ini tidak lagi tersedia.',
    };
  }

  const reqPkgId = typeof params.requestedPackageId === 'string' ? params.requestedPackageId.trim() : '';
  if (reqPkgId) {
    const matched = eligiblePackages.find((pkg) => pkg.id === reqPkgId);
    if (!matched) {
      const allowedNames = eligiblePackages.map((p) => p.name).join(', ');
      return {
        ok: false,
        statusCode: 400,
        error: `Voucher ini tidak berlaku untuk paket yang dipilih. Berlaku untuk: ${allowedNames}.`,
      };
    }
    return { ok: true, voucher, eligiblePackages, selectedPackage: matched };
  }

  if (eligiblePackages.length === 1) {
    return { ok: true, voucher, eligiblePackages, selectedPackage: eligiblePackages[0] };
  }

  if (params.requirePackageWhenMultiple) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Pilih paket tujuan terlebih dahulu untuk menukarkan voucher ini.',
    };
  }

  return { ok: true, voucher, eligiblePackages, selectedPackage: null };
}

export function buildVoucherPreview(
  voucher: StoredVoucherRecord,
  eligiblePackages: PremiumPackage[],
  selectedPackage: PremiumPackage | null
): VoucherPreviewResult {
  return {
    code: voucher.code,
    expiresAt: voucher.expiresAt,
    remainingUses: Math.max(0, voucher.maxUses - voucher.usedCount),
    maxUses: voucher.maxUses,
    note: voucher.note,
    applicablePackageIds: voucher.applicablePackageIds,
    eligiblePackages: eligiblePackages.map((pkg) => ({
      id: pkg.id,
      name: pkg.name,
      durationValue: pkg.durationValue,
      durationUnit: pkg.durationUnit,
      durationLabel: formatDurationLabel(pkg.durationValue, pkg.durationUnit),
      priceIdr: pkg.priceIdr,
    })),
    autoSelectedPackageId:
      selectedPackage?.id ?? (eligiblePackages.length === 1 ? eligiblePackages[0].id : null),
  };
}
