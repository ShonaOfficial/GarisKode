export type BarcodeFormat =
  | 'CODE128'
  | 'EAN13'
  | 'EAN8'
  | 'UPC'
  | 'CODE39'
  | 'ITF14'
  | 'MSI'
  | 'pharmacode'
  | 'codabar'
  | 'QRCODE';

export type TextAlign = 'left' | 'center' | 'right';
export type TextPosition = 'bottom' | 'top';
export type BarcodeFontFamily = 'JetBrains Mono' | 'DM Sans' | 'Plus Jakarta Sans' | 'monospace';
export type PngScale = 1 | 2 | 4;
export type AppView =
  | 'studio'
  | 'qris'
  | 'scanner'
  | 'batch'
  | 'history'
  | 'api'
  | 'guide'
  | 'user-panel'
  | 'admin';
export type AdminSectionTab =
  | 'plans'
  | 'vouchers'
  | 'api'
  | 'users'
  | 'adsense'
  | 'search'
  | 'seo';
export type UiTheme = 'dark-neon' | 'glass' | 'neumorph';
export type QrErrorCorrection = 'L' | 'M' | 'Q' | 'H';
export type QrModuleStyle = 'square' | 'rounded' | 'dots';
export type QrEyeStyle = 'square' | 'rounded' | 'circle' | 'leaf' | 'frame-dot';
export type QrVersionOption = 'auto' | number;
export type QrMaskPatternOption = 'auto' | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type QrMode = 'static' | 'dynamic';
export type GradientType = 'linear-h' | 'linear-v' | 'linear-diag' | 'radial';
export type QrLogoPreset =
  | 'none'
  | 'custom'
  | 'whatsapp'
  | 'instagram'
  | 'wifi'
  | 'location'
  | 'store'
  | 'link'
  | 'pay';
export type FrameMode = 'none' | 'scan-bottom' | 'scan-top' | 'badge-card' | 'product-label';

export interface BarcodeConfig {
  value: string;
  format: BarcodeFormat;
  lineColor: string;
  background: string;
  transparentBg: boolean;
  textColor: string;
  syncTextColor: boolean;
  // Gradient styling
  useGradient: boolean;
  gradientColor2: string;
  gradientType: GradientType;
  // 1D Barcode dimensions & typography
  width: number;
  height: number;
  margin: number;
  displayValue: boolean;
  text: string;
  fontSize: number;
  textMargin: number;
  textAlign: TextAlign;
  textPosition: TextPosition;
  fontFamily: BarcodeFontFamily;
  fontBold: boolean;
  // QR Code options
  qrSize: number;
  qrErrorCorrection: QrErrorCorrection;
  qrModuleStyle: QrModuleStyle;
  qrEyeStyle: QrEyeStyle;
  qrEyeColor: string;
  syncQrEyeColor: boolean;
  qrVersion: QrVersionOption;
  qrMaskPattern: QrMaskPatternOption;
  // Static vs Dynamic QR
  qrMode: QrMode;
  dynamicSlug: string;
  dynamicBaseUrl: string;
  // QR Center Logo / Icon
  qrLogoPreset: QrLogoPreset;
  qrLogoDataUrl: string | null;
  qrLogoSize: number; // percentage of QR width (16..28)
  qrLogoShape: 'rounded' | 'circle';
  // CTA Scan Frame & Product Label Designer
  frameMode: FrameMode;
  frameText: string;
  frameColor: string;
  syncFrameColor: boolean;
  productName: string;
  productPrice: string;
  productMeta: string;
}

export type DynamicQrContentType = 'url' | 'pdf' | 'bio';
export type DynamicBioTemplate = 'bio' | 'menu' | 'vcard' | 'store';
export type DynamicUnavailableReason = 'paused' | 'expired' | 'limit_reached' | null;

export interface DynamicBioItem {
  id: string;
  label: string;
  url?: string;
  price?: string;
  description?: string;
  category?: string;
}

export interface DynamicBioPageData {
  template: DynamicBioTemplate;
  displayName: string;
  subtitle: string;
  bio: string;
  accentColor: string;
  phone: string;
  whatsapp: string;
  email: string;
  address: string;
  website: string;
  items: DynamicBioItem[];
}

export interface UploadedPdfFile {
  id: string;
  filename: string;
  sizeBytes: number;
  url: string;
  createdAt: string;
}

export interface DynamicQrCreatorStats {
  scanCount: number;
  viewCount: number;
  lastScannedAt: string | null;
  lastViewedAt: string | null;
}

export interface DynamicQrLink {
  id: string;
  slug: string;
  title: string;
  contentType: DynamicQrContentType;
  targetUrl: string;
  pdfFileId: string | null;
  pdfFileName: string | null;
  pdfFileSize: number | null;
  bioPage: DynamicBioPageData | null;
  hasPassword: boolean;
  expiresAt: string | null;
  maxScans: number | null;
  note: string;
  active: boolean;
  scanCount: number;
  viewCount: number;
  createdAt: string;
  updatedAt: string;
  lastScannedAt: string | null;
  lastViewedAt: string | null;
}

export interface PublicDynamicQrResolution {
  slug: string;
  title: string;
  contentType: DynamicQrContentType;
  targetUrl: string;
  pdfFileId: string | null;
  pdfFileName: string | null;
  pdfFileSize: number | null;
  bioPage: DynamicBioPageData | null;
  note: string;
  active: boolean;
  locked: boolean;
  unavailableReason: DynamicUnavailableReason;
  expiresAt: string | null;
  maxScans: number | null;
  isOwner: boolean;
  stats?: DynamicQrCreatorStats;
}

export interface DynamicAnalyticsBreakdownItem {
  name: string;
  count: number;
  percent: number;
}

export interface DynamicAnalyticsDailyPoint {
  date: string;
  scans: number;
  views: number;
}

export interface DynamicQrAnalyticsReport {
  linkId: string;
  slug: string;
  title: string;
  days: number;
  totalScans: number;
  totalViews: number;
  periodScans: number;
  periodViews: number;
  daily: DynamicAnalyticsDailyPoint[];
  devices: DynamicAnalyticsBreakdownItem[];
  os: DynamicAnalyticsBreakdownItem[];
  browsers: DynamicAnalyticsBreakdownItem[];
  recentEvents: Array<{
    eventType: 'scan' | 'view';
    deviceType: 'mobile' | 'tablet' | 'desktop';
    os: string;
    browser: string;
    createdAt: string;
  }>;
}

export interface SavedBarcodeItem {
  id: string;
  label: string;
  createdAt: string;
  config: BarcodeConfig;
}

export interface SymbologyInfo {
  id: BarcodeFormat;
  name: string;
  shortDesc: string;
  allowedChars: string;
  lengthRule: string;
  sampleValue: string;
  industry: string;
  generateRandom: () => string;
}

export interface ColorPalettePreset {
  id: string;
  name: string;
  lineColor: string;
  background: string;
  transparentBg: boolean;
  textColor: string;
  syncTextColor: boolean;
}

export interface GradientPreset {
  id: string;
  name: string;
  color1: string;
  color2: string;
  type: GradientType;
}

export interface ContrastAnalysis {
  ratio: number;
  barLuminance: number;
  bgLuminance: number;
  isInverted: boolean;
  level: 'optimal' | 'caution' | 'poor';
  label: string;
  hint: string;
}

export type StorageMode = 'cloudflare-d1' | 'local-server';
export type UserRole = 'admin' | 'user';
export type RobotsMetaPolicy =
  | 'index, follow'
  | 'noindex, follow'
  | 'index, nofollow'
  | 'noindex, nofollow';

import type {
  ConfigurableMenuKey,
  DurationUnit,
  FeatureAccessMap,
  FeatureLoginMap,
  MenuLoginMap,
  PlanTier,
  PremiumPackage,
} from '../../server/planHelpers';

export type {
  ConfigurableMenuKey,
  DurationUnit,
  FeatureAccessMap,
  FeatureKey,
  FeatureLoginMap,
  MenuLoginMap,
  PlanTier,
  PremiumPackage,
} from '../../server/planHelpers';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  provider: 'email' | 'google';
  role: UserRole;
  planTier: PlanTier;
  effectivePlan: PlanTier;
  premiumExpiresAt: string | null;
  isPremiumActive: boolean;
  isPremiumLifetime: boolean;
  isPremiumExpired: boolean;
  hasPassword?: boolean;
  createdAt: string;
}

export interface AdminUserSummary {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  provider: 'email' | 'google';
  role: UserRole;
  planTier: PlanTier;
  effectivePlan: PlanTier;
  premiumExpiresAt: string | null;
  isPremiumActive: boolean;
  isPremiumLifetime: boolean;
  isPremiumExpired: boolean;
  isEnvPinnedAdmin: boolean;
  createdAt: string;
}

export interface SiteSettings {
  siteTitle: string;
  siteDescription: string;
  canonicalUrl: string;
  robotsMeta: RobotsMetaPolicy;
  gscVerificationToken: string;
  bingVerificationToken: string;
  metaDomainVerification: string;
  adsenseClientId: string;
  adsenseAutoAdsEnabled: boolean;
  adsenseSlotEnabled: boolean;
  adsenseBannerSlot: string;
  adsTxtContent: string;
  gaMeasurementId: string;
  gtmContainerId: string;
  robotsTxtContent: string;
  announcementEnabled: boolean;
  announcementText: string;
  featureAccess: FeatureAccessMap;
  featureLoginRequired: FeatureLoginMap;
  menuLoginRequired: MenuLoginMap;
  premiumPackages: PremiumPackage[];
  paymentContactNote: string;
  paymentContactUrl: string;
  apiEnabled: boolean;
  apiPublicEnabled: boolean;
  apiAllowKeyCreation: boolean;
  apiMaxKeysPerUser: number;
  apiMaxKeysPerPremium: number;
  apiPublicLimitPerMin: number;
  apiUserLimitPerMin: number;
  apiPremiumLimitPerMin: number;
  updatedAt: string;
  updatedBy: string | null;
}

export interface PublicSiteConfig {
  siteTitle: string;
  siteDescription: string;
  canonicalUrl: string;
  adsenseClientId: string;
  adsenseAutoAdsEnabled: boolean;
  adsenseSlotEnabled: boolean;
  adsenseBannerSlot: string;
  gaMeasurementId: string;
  announcementEnabled: boolean;
  announcementText: string;
  featureAccess: FeatureAccessMap;
  featureLoginRequired: FeatureLoginMap;
  menuLoginRequired: MenuLoginMap;
  premiumPackages: PremiumPackage[];
  paymentContactNote: string;
  paymentContactUrl: string;
  apiEnabled: boolean;
  apiPublicEnabled: boolean;
  apiAllowKeyCreation: boolean;
  apiMaxKeysPerUser: number;
  apiMaxKeysPerPremium: number;
  apiPublicLimitPerMin: number;
  apiUserLimitPerMin: number;
  apiPremiumLimitPerMin: number;
}

export interface AppNotification {
  id: string;
  title: string;
  message: string;
  tone: 'success' | 'error' | 'info';
  category: 'export' | 'scanner' | 'dynamic' | 'account' | 'system';
  read: boolean;
  createdAt: string;
}

export interface UserDailyScanSummary {
  days: number;
  startDate: string;
  endDate: string;
  selectedLinkId: string | null;
  activeLinksCount: number;
  totalScans: number;
  totalViews: number;
  periodScans: number;
  periodViews: number;
  todayScans: number;
  todayViews: number;
  averageDailyScans: number;
  trendPercent: number | null;
  peakDay: { date: string; scans: number; views: number } | null;
  daily: DynamicAnalyticsDailyPoint[];
  devices: DynamicAnalyticsBreakdownItem[];
}

export type VoucherStatus = 'active' | 'expired' | 'exhausted' | 'disabled';
export type VoucherRewardType = 'free_package' | 'discount_percent' | 'discount_fixed';

export interface VoucherRedemptionRecord {
  id: string;
  voucherId: string;
  userId: string;
  userEmail: string;
  userName: string;
  packageId: string;
  packageName: string;
  durationValue: number;
  durationUnit: 'days' | 'months' | 'years';
  rewardType: VoucherRewardType;
  discountValue: number;
  originalPriceIdr: number;
  discountAmountIdr: number;
  finalPriceIdr: number;
  redeemedAt: string;
}

export interface AdminVoucherItem {
  id: string;
  code: string;
  rewardType: VoucherRewardType;
  discountValue: number;
  rewardLabel: string;
  applicablePackageIds: string[];
  maxUses: number;
  usedCount: number;
  expiresAt: string | null;
  active: boolean;
  note: string;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  status: VoucherStatus;
  remainingUses: number;
  isPermanent?: boolean;
  isExpired: boolean;
  isExhausted: boolean;
  packageLabels: string[];
  redemptions?: VoucherRedemptionRecord[];
}

export interface VoucherPreviewResult {
  code: string;
  rewardType: VoucherRewardType;
  discountValue: number;
  rewardLabel: string;
  expiresAt: string | null;
  remainingUses: number;
  maxUses: number;
  note: string;
  applicablePackageIds: string[];
  eligiblePackages: Array<{
    id: string;
    name: string;
    durationValue: number;
    durationUnit: 'days' | 'months' | 'years';
    durationLabel: string;
    priceIdr: number;
    discountAmountIdr: number;
    finalPriceIdr: number;
  }>;
  autoSelectedPackageId: string | null;
}

export interface VoucherDiscountClaimReceipt {
  code: string;
  rewardType: VoucherRewardType;
  discountValue: number;
  rewardLabel: string;
  packageId: string;
  packageName: string;
  durationLabel: string;
  originalPriceIdr: number;
  discountAmountIdr: number;
  finalPriceIdr: number;
  userEmail: string;
  claimedAt: string;
}



