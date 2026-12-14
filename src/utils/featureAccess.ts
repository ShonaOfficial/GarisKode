import {
  DEFAULT_FEATURE_ACCESS,
  DEFAULT_FEATURE_LOGIN_REQUIRED,
  evaluateFeatureAccess,
  type FeatureAccessMap,
  type FeatureKey,
  type FeatureLoginMap,
} from '../../server/planHelpers';
import type { AdminUserSummary, AuthUser } from '../types/barcode';

export type PlanAwareUser = Pick<
  AuthUser | AdminUserSummary,
  'role' | 'planTier' | 'effectivePlan' | 'premiumExpiresAt' | 'isPremiumActive' | 'isPremiumLifetime' | 'isPremiumExpired'
>;

export type FeatureAccessDecision = 'allowed' | 'login_required' | 'premium_required';

export function getFeatureAccessDecision(
  user: PlanAwareUser | null | undefined,
  featureAccess: FeatureAccessMap | undefined,
  featureLoginRequired: FeatureLoginMap | undefined,
  key: FeatureKey
): FeatureAccessDecision {
  return evaluateFeatureAccess({
    key,
    featureAccess: featureAccess ?? DEFAULT_FEATURE_ACCESS,
    featureLoginRequired: featureLoginRequired ?? DEFAULT_FEATURE_LOGIN_REQUIRED,
    isLoggedIn: Boolean(user),
    isAdmin: user?.role === 'admin',
    isPremiumActive: Boolean(user?.isPremiumActive),
  });
}

export function hasFeatureAccess(
  user: PlanAwareUser | null | undefined,
  featureAccess: FeatureAccessMap | undefined,
  key: FeatureKey,
  featureLoginRequired?: FeatureLoginMap
): boolean {
  return getFeatureAccessDecision(user, featureAccess, featureLoginRequired, key) === 'allowed';
}

export function guardFeatureAccess(
  hasFeature: (key: FeatureKey) => boolean,
  onRequirePremium: (key: FeatureKey) => void,
  key: FeatureKey
): boolean {
  if (hasFeature(key)) return true;
  onRequirePremium(key);
  return false;
}

export function formatIndonesianShortDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(new Date(ms));
  } catch {
    return iso.slice(0, 10);
  }
}

export function formatRemainingPlanLabel(user: PlanAwareUser | null | undefined): string {
  if (!user) return 'Belum masuk (Free)';
  if (user.role === 'admin') return 'Admin · Akses Penuh';
  if (user.isPremiumActive) {
    if (user.isPremiumLifetime) return 'Premium · Selamanya';
    const expMs = user.premiumExpiresAt ? Date.parse(user.premiumExpiresAt) : NaN;
    if (Number.isFinite(expMs)) {
      const diffMs = Math.max(0, expMs - Date.now());
      const daysLeft = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
      const dateStr = formatIndonesianShortDate(user.premiumExpiresAt);
      if (daysLeft <= 1) {
        return dateStr ? `Premium · Hari terakhir (${dateStr})` : 'Premium · < 1 hari';
      }
      if (daysLeft >= 365) {
        const years = Math.floor(daysLeft / 365);
        const remDays = daysLeft % 365;
        return remDays > 0
          ? `Premium · ${years} thn ${remDays} hr (${dateStr})`
          : `Premium · ${years} thn (${dateStr})`;
      }
      return dateStr ? `Premium · ${daysLeft} hari lagi (${dateStr})` : `Premium · ${daysLeft} hari lagi`;
    }
    return 'Premium Aktif';
  }
  if (user.isPremiumExpired) {
    const expiredDate = formatIndonesianShortDate(user.premiumExpiresAt);
    return expiredDate ? `Kedaluwarsa · ${expiredDate}` : 'Premium Kedaluwarsa';
  }
  return 'Free';
}

export function getSafeExternalUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'mailto:'
    ) {
      return parsed.toString();
    }
  } catch {
    // Invalid URL
  }
  return null;
}
