import {
  cloneDefaultPremiumPackages,
  DEFAULT_FEATURE_ACCESS,
  DEFAULT_FEATURE_LOGIN_REQUIRED,
  DEFAULT_MENU_LOGIN_REQUIRED,
  DEFAULT_PAYMENT_CONTACT_NOTE,
  sanitizeFeatureAccessMap,
  sanitizeFeatureLoginMap,
  sanitizeMenuLoginMap,
  sanitizePaymentContactUrl,
  sanitizePremiumPackages,
  type FeatureAccessMap,
  type FeatureLoginMap,
  type MenuLoginMap,
  type PremiumPackage,
} from './planHelpers.ts';

export type RobotsMetaPolicy =
  | 'index, follow'
  | 'noindex, follow'
  | 'index, nofollow'
  | 'noindex, nofollow';

export interface SiteSettingsRecord {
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

export const DEFAULT_SITE_SETTINGS: SiteSettingsRecord = {
  siteTitle: 'GarisKode — Generator Barcode',
  siteDescription:
    'Studio web generator barcode profesional dengan kustomisasi warna, pemeriksa kontras pemindaian, dan ekspor PNG resolusi tinggi serta vektor SVG.',
  canonicalUrl: 'https://gariskode.my.id',
  robotsMeta: 'index, follow',
  gscVerificationToken: '',
  bingVerificationToken: '',
  metaDomainVerification: '',
  adsenseClientId: '',
  adsenseAutoAdsEnabled: true,
  adsenseSlotEnabled: false,
  adsenseBannerSlot: '',
  adsTxtContent: '',
  gaMeasurementId: '',
  gtmContainerId: '',
  robotsTxtContent: '',
  announcementEnabled: false,
  announcementText: '',
  featureAccess: { ...DEFAULT_FEATURE_ACCESS },
  featureLoginRequired: { ...DEFAULT_FEATURE_LOGIN_REQUIRED },
  menuLoginRequired: { ...DEFAULT_MENU_LOGIN_REQUIRED },
  premiumPackages: cloneDefaultPremiumPackages(),
  paymentContactNote: DEFAULT_PAYMENT_CONTACT_NOTE,
  paymentContactUrl: '',
  apiEnabled: true,
  apiPublicEnabled: true,
  apiAllowKeyCreation: true,
  apiMaxKeysPerUser: 5,
  apiMaxKeysPerPremium: 15,
  apiPublicLimitPerMin: 60,
  apiUserLimitPerMin: 300,
  apiPremiumLimitPerMin: 1000,
  updatedAt: new Date(0).toISOString(),
  updatedBy: null,
};

const ADSENSE_CLIENT_REGEX = /^ca-pub-\d{10,20}$/;
const ADSENSE_SLOT_REGEX = /^\d{6,15}$/;
const GSC_TOKEN_REGEX = /^[A-Za-z0-9_.-]{10,120}$/;
const BING_TOKEN_REGEX = /^[A-Za-z0-9]{10,80}$/;
const META_DOMAIN_REGEX = /^[A-Za-z0-9_-]{10,80}$/;
const GA4_ID_REGEX = /^G-[A-Z0-9]{4,20}$/;
const GTM_ID_REGEX = /^GTM-[A-Z0-9]{4,16}$/;

const ROBOTS_POLICIES: RobotsMetaPolicy[] = [
  'index, follow',
  'noindex, follow',
  'index, nofollow',
  'noindex, nofollow',
];

export function extractAdSenseClientId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/ca-pub-\d{10,20}/i);
  if (match) return match[0].toLowerCase();
  const barePub = trimmed.match(/pub-(\d{10,20})/i);
  if (barePub) return `ca-pub-${barePub[1]}`;
  return trimmed.toLowerCase();
}

export function extractMetaContentToken(raw: string, expectedMetaName?: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.includes('<') && trimmed.includes('>')) {
    const contentAttr = trimmed.match(/content\s*=\s*["']([^"']+)["']/i);
    if (contentAttr?.[1]) {
      return contentAttr[1].trim();
    }
    if (expectedMetaName) {
      const nameAttr = trimmed.match(new RegExp(`${expectedMetaName}[^>]+content=["']([^"']+)["']`, 'i'));
      if (nameAttr?.[1]) return nameAttr[1].trim();
    }
  }
  return trimmed;
}

export function extractGaMeasurementId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/G-[A-Z0-9]{4,20}/i);
  return match ? match[0].toUpperCase() : trimmed.toUpperCase();
}

export function extractGtmContainerId(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = trimmed.match(/GTM-[A-Z0-9]{4,16}/i);
  return match ? match[0].toUpperCase() : trimmed.toUpperCase();
}

export function normalizePlainTextBlock(raw: string, maxLength: number): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function validateAndNormalizeSiteSettings(
  input: Record<string, unknown>,
  updatedBy: string | null
): SiteSettingsRecord {
  const str = (key: string): string =>
    typeof input[key] === 'string' ? (input[key] as string) : '';

  const siteTitle =
    normalizePlainTextBlock(str('siteTitle'), 120) || DEFAULT_SITE_SETTINGS.siteTitle;
  const siteDescription =
    normalizePlainTextBlock(str('siteDescription'), 320) || DEFAULT_SITE_SETTINGS.siteDescription;

  let canonicalUrl = str('canonicalUrl').trim();
  if (canonicalUrl) {
    let parsed: URL;
    try {
      parsed = new URL(canonicalUrl);
    } catch {
      throw new Error('URL Kanonis tidak valid. Gunakan format https://gariskode.my.id');
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('URL Kanonis harus menggunakan protokol https:// atau http://');
    }
    canonicalUrl = `${parsed.protocol}//${parsed.host}`;
  } else {
    canonicalUrl = DEFAULT_SITE_SETTINGS.canonicalUrl;
  }

  const rawRobots = str('robotsMeta').trim() as RobotsMetaPolicy;
  const robotsMeta: RobotsMetaPolicy = ROBOTS_POLICIES.includes(rawRobots)
    ? rawRobots
    : 'index, follow';

  const gscVerificationToken = extractMetaContentToken(
    str('gscVerificationToken'),
    'google-site-verification'
  );
  if (gscVerificationToken && !GSC_TOKEN_REGEX.test(gscVerificationToken)) {
    throw new Error(
      'Kode verifikasi Google Search Console tidak valid. Tempel token atau tag <meta name="google-site-verification" ...> yang benar.'
    );
  }

  const bingVerificationToken = extractMetaContentToken(str('bingVerificationToken'), 'msvalidate.01');
  if (bingVerificationToken && !BING_TOKEN_REGEX.test(bingVerificationToken)) {
    throw new Error('Kode verifikasi Bing Webmaster tidak valid.');
  }

  const metaDomainVerification = extractMetaContentToken(
    str('metaDomainVerification'),
    'facebook-domain-verification'
  );
  if (metaDomainVerification && !META_DOMAIN_REGEX.test(metaDomainVerification)) {
    throw new Error('Kode verifikasi domain Meta tidak valid.');
  }

  const adsenseClientId = extractAdSenseClientId(str('adsenseClientId'));
  if (adsenseClientId && !ADSENSE_CLIENT_REGEX.test(adsenseClientId)) {
    throw new Error(
      'ID Publisher Google AdSense harus berformat ca-pub-xxxxxxxxxxxxxxxx (10–20 digit).'
    );
  }

  const adsenseBannerSlot = str('adsenseBannerSlot').trim();
  if (adsenseBannerSlot && !ADSENSE_SLOT_REGEX.test(adsenseBannerSlot)) {
    throw new Error('ID Slot Unit Iklan AdSense harus berupa 6–15 digit angka.');
  }

  const gaMeasurementId = extractGaMeasurementId(str('gaMeasurementId'));
  if (gaMeasurementId && !GA4_ID_REGEX.test(gaMeasurementId)) {
    throw new Error('ID Google Analytics 4 harus berformat G-XXXXXXXXXX.');
  }

  const gtmContainerId = extractGtmContainerId(str('gtmContainerId'));
  if (gtmContainerId && !GTM_ID_REGEX.test(gtmContainerId)) {
    throw new Error('ID Google Tag Manager harus berformat GTM-XXXXXXX.');
  }

  const adsTxtContent = normalizePlainTextBlock(str('adsTxtContent'), 10000);
  const robotsTxtContent = normalizePlainTextBlock(str('robotsTxtContent'), 5000);
  const announcementText = normalizePlainTextBlock(str('announcementText'), 220);

  const featureAccess = sanitizeFeatureAccessMap(input['featureAccess']);
  const featureLoginRequired = sanitizeFeatureLoginMap(input['featureLoginRequired']);
  const menuLoginRequired = sanitizeMenuLoginMap(input['menuLoginRequired']);
  const premiumPackages = sanitizePremiumPackages(input['premiumPackages'], featureAccess);
  const paymentContactNote =
    normalizePlainTextBlock(str('paymentContactNote'), 320) || DEFAULT_PAYMENT_CONTACT_NOTE;
  const paymentContactUrl = sanitizePaymentContactUrl(str('paymentContactUrl'));

  const clampSettingInt = (
    raw: unknown,
    fallback: number,
    min: number,
    max: number
  ): number => {
    const num =
      typeof raw === 'number'
        ? raw
        : typeof raw === 'string' && raw.trim() !== ''
          ? Number.parseInt(raw, 10)
          : Number.NaN;
    if (!Number.isFinite(num)) return fallback;
    return Math.max(min, Math.min(max, Math.round(num)));
  };

  const boolWithDefault = (raw: unknown, fallback: boolean): boolean =>
    typeof raw === 'boolean' ? raw : fallback;

  const apiEnabled = boolWithDefault(input['apiEnabled'], DEFAULT_SITE_SETTINGS.apiEnabled);
  const apiPublicEnabled = boolWithDefault(
    input['apiPublicEnabled'],
    DEFAULT_SITE_SETTINGS.apiPublicEnabled
  );
  const apiAllowKeyCreation = boolWithDefault(
    input['apiAllowKeyCreation'],
    DEFAULT_SITE_SETTINGS.apiAllowKeyCreation
  );
  const apiMaxKeysPerUser = clampSettingInt(
    input['apiMaxKeysPerUser'],
    DEFAULT_SITE_SETTINGS.apiMaxKeysPerUser,
    0,
    50
  );
  const apiMaxKeysPerPremium = clampSettingInt(
    input['apiMaxKeysPerPremium'],
    DEFAULT_SITE_SETTINGS.apiMaxKeysPerPremium,
    1,
    100
  );
  const apiPublicLimitPerMin = clampSettingInt(
    input['apiPublicLimitPerMin'],
    DEFAULT_SITE_SETTINGS.apiPublicLimitPerMin,
    1,
    10000
  );
  const apiUserLimitPerMin = clampSettingInt(
    input['apiUserLimitPerMin'],
    DEFAULT_SITE_SETTINGS.apiUserLimitPerMin,
    1,
    20000
  );
  const apiPremiumLimitPerMin = clampSettingInt(
    input['apiPremiumLimitPerMin'],
    DEFAULT_SITE_SETTINGS.apiPremiumLimitPerMin,
    1,
    100000
  );

  return {
    siteTitle,
    siteDescription,
    canonicalUrl,
    robotsMeta,
    gscVerificationToken,
    bingVerificationToken,
    metaDomainVerification,
    adsenseClientId,
    adsenseAutoAdsEnabled: Boolean(input['adsenseAutoAdsEnabled']),
    adsenseSlotEnabled: Boolean(input['adsenseSlotEnabled']),
    adsenseBannerSlot,
    adsTxtContent,
    gaMeasurementId,
    gtmContainerId,
    robotsTxtContent,
    announcementEnabled: Boolean(input['announcementEnabled']) && Boolean(announcementText),
    announcementText,
    featureAccess,
    featureLoginRequired,
    menuLoginRequired,
    premiumPackages,
    paymentContactNote,
    paymentContactUrl,
    apiEnabled,
    apiPublicEnabled,
    apiAllowKeyCreation,
    apiMaxKeysPerUser,
    apiMaxKeysPerPremium,
    apiPublicLimitPerMin,
    apiUserLimitPerMin,
    apiPremiumLimitPerMin,
    updatedAt: new Date().toISOString(),
    updatedBy,
  };
}

export function toPublicSiteConfig(settings: SiteSettingsRecord): PublicSiteConfig {
  const featureAccess = sanitizeFeatureAccessMap(settings.featureAccess);
  const featureLoginRequired = sanitizeFeatureLoginMap(settings.featureLoginRequired);
  const menuLoginRequired = sanitizeMenuLoginMap(settings.menuLoginRequired);
  const premiumPackages = sanitizePremiumPackages(settings.premiumPackages, featureAccess).filter(
    (p) => p.active
  );
  return {
    siteTitle: settings.siteTitle,
    siteDescription: settings.siteDescription,
    canonicalUrl: settings.canonicalUrl,
    adsenseClientId: settings.adsenseClientId,
    adsenseAutoAdsEnabled: settings.adsenseAutoAdsEnabled,
    adsenseSlotEnabled: settings.adsenseSlotEnabled,
    adsenseBannerSlot: settings.adsenseBannerSlot,
    gaMeasurementId: settings.gaMeasurementId,
    announcementEnabled: settings.announcementEnabled,
    announcementText: settings.announcementText,
    featureAccess,
    featureLoginRequired,
    menuLoginRequired,
    premiumPackages,
    paymentContactNote: settings.paymentContactNote || DEFAULT_PAYMENT_CONTACT_NOTE,
    paymentContactUrl: settings.paymentContactUrl || '',
    apiEnabled:
      typeof settings.apiEnabled === 'boolean'
        ? settings.apiEnabled
        : DEFAULT_SITE_SETTINGS.apiEnabled,
    apiPublicEnabled:
      typeof settings.apiPublicEnabled === 'boolean'
        ? settings.apiPublicEnabled
        : DEFAULT_SITE_SETTINGS.apiPublicEnabled,
    apiAllowKeyCreation:
      typeof settings.apiAllowKeyCreation === 'boolean'
        ? settings.apiAllowKeyCreation
        : DEFAULT_SITE_SETTINGS.apiAllowKeyCreation,
    apiMaxKeysPerUser:
      typeof settings.apiMaxKeysPerUser === 'number'
        ? settings.apiMaxKeysPerUser
        : DEFAULT_SITE_SETTINGS.apiMaxKeysPerUser,
    apiMaxKeysPerPremium:
      typeof settings.apiMaxKeysPerPremium === 'number'
        ? settings.apiMaxKeysPerPremium
        : DEFAULT_SITE_SETTINGS.apiMaxKeysPerPremium,
    apiPublicLimitPerMin:
      typeof settings.apiPublicLimitPerMin === 'number'
        ? settings.apiPublicLimitPerMin
        : DEFAULT_SITE_SETTINGS.apiPublicLimitPerMin,
    apiUserLimitPerMin:
      typeof settings.apiUserLimitPerMin === 'number'
        ? settings.apiUserLimitPerMin
        : DEFAULT_SITE_SETTINGS.apiUserLimitPerMin,
    apiPremiumLimitPerMin:
      typeof settings.apiPremiumLimitPerMin === 'number'
        ? settings.apiPremiumLimitPerMin
        : DEFAULT_SITE_SETTINGS.apiPremiumLimitPerMin,
  };
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function buildInjectedHeadTags(settings: SiteSettingsRecord): string {
  const tags: string[] = [];

  if (settings.canonicalUrl) {
    tags.push(`<link rel="canonical" href="${escapeHtmlAttr(settings.canonicalUrl)}" />`);
  }
  if (settings.robotsMeta) {
    tags.push(`<meta name="robots" content="${escapeHtmlAttr(settings.robotsMeta)}" />`);
  }
  if (settings.gscVerificationToken) {
    tags.push(
      `<meta name="google-site-verification" content="${escapeHtmlAttr(
        settings.gscVerificationToken
      )}" />`
    );
  }
  if (settings.bingVerificationToken) {
    tags.push(
      `<meta name="msvalidate.01" content="${escapeHtmlAttr(settings.bingVerificationToken)}" />`
    );
  }
  if (settings.metaDomainVerification) {
    tags.push(
      `<meta name="facebook-domain-verification" content="${escapeHtmlAttr(
        settings.metaDomainVerification
      )}" />`
    );
  }
  if (settings.adsenseClientId) {
    tags.push(
      `<meta name="google-adsense-account" content="${escapeHtmlAttr(settings.adsenseClientId)}" />`
    );
    if (settings.adsenseAutoAdsEnabled) {
      tags.push(
        `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(
          settings.adsenseClientId
        )}" crossorigin="anonymous"></script>`
      );
    }
  }
  if (settings.gaMeasurementId) {
    const safeGa = encodeURIComponent(settings.gaMeasurementId);
    tags.push(
      `<script async src="https://www.googletagmanager.com/gtag/js?id=${safeGa}"></script>`
    );
    tags.push(
      `<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${JSON.stringify(
        settings.gaMeasurementId
      )});</script>`
    );
  }
  if (settings.gtmContainerId) {
    tags.push(
      `<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+encodeURIComponent(i)+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer',${JSON.stringify(
        settings.gtmContainerId
      )});</script>`
    );
  }

  return tags.join('\n    ');
}

export function applySiteSettingsToHtml(html: string, settings: SiteSettingsRecord): string {
  let output = html;

  if (settings.siteTitle) {
    const escapedTitle = escapeHtmlText(settings.siteTitle);
    const escapedAttr = escapeHtmlAttr(settings.siteTitle);
    output = output.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapedTitle}</title>`);
    output = output.replace(
      /<meta\s+property=["']og:title["']\s+content=["'][^"']*["']\s*\/?>/i,
      `<meta property="og:title" content="${escapedAttr}" />`
    );
  }

  if (settings.siteDescription) {
    const escapedDesc = escapeHtmlAttr(settings.siteDescription);
    output = output.replace(
      /<meta\s+name=["']description["'][\s\S]*?content=["'][^"']*["'][\s\S]*?\/?>/i,
      `<meta name="description" content="${escapedDesc}" />`
    );
    output = output.replace(
      /<meta\s+property=["']og:description["'][\s\S]*?content=["'][^"']*["'][\s\S]*?\/?>/i,
      `<meta property="og:description" content="${escapedDesc}" />`
    );
  }

  const injectedHead = buildInjectedHeadTags(settings);
  if (injectedHead) {
    output = output.replace('</head>', `    ${injectedHead}\n  </head>`);
  }

  return output;
}

export function buildAdsTxtOutput(settings: SiteSettingsRecord): string {
  const custom = settings.adsTxtContent.trim();
  if (custom) return `${custom}\n`;
  if (settings.adsenseClientId) {
    const pubNumeric = settings.adsenseClientId.replace(/^ca-/, '');
    return `google.com, ${pubNumeric}, DIRECT, f08c47fec0942fa0\n`;
  }
  return '';
}

export function buildRobotsTxtOutput(settings: SiteSettingsRecord, fallbackOrigin: string): string {
  const custom = settings.robotsTxtContent.trim();
  if (custom) return `${custom}\n`;
  const origin = (settings.canonicalUrl || fallbackOrigin).replace(/\/$/, '');
  if (settings.robotsMeta.startsWith('noindex')) {
    return `User-agent: *\nDisallow: /\n`;
  }
  return `User-agent: *\nAllow: /\nAllow: /api/qr\nAllow: /api/barcode\nDisallow: /api/\nDisallow: /auth/\n\nSitemap: ${origin}/sitemap.xml\n`;
}

export function buildSitemapXmlOutput(settings: SiteSettingsRecord, fallbackOrigin: string): string {
  const origin = (settings.canonicalUrl || fallbackOrigin).replace(/\/$/, '');
  const lastmod = (settings.updatedAt || new Date().toISOString()).slice(0, 10);
  const publicRoutes = [
    { path: '/', priority: '1.0' },
    { path: '/studio', priority: '0.9' },
    { path: '/qris', priority: '0.9' },
    { path: '/pindai', priority: '0.8' },
    { path: '/batch', priority: '0.8' },
    { path: '/api-docs', priority: '0.8' },
    { path: '/panduan', priority: '0.7' },
  ];
  const urlEntries = publicRoutes
    .map(
      (route) => `  <url>
    <loc>${escapeHtmlText(origin + route.path)}</loc>
    <lastmod>${escapeHtmlText(lastmod)}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>${route.priority}</priority>
  </url>`
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlEntries}
</urlset>
`;
}
