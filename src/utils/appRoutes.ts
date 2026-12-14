import type { AdminSectionTab, AppView } from '../types/barcode';

export interface ParsedAppRoute {
  view: AppView;
  adminTab: AdminSectionTab;
  recognized: boolean;
}

export const VIEW_CANONICAL_PATHS: Record<Exclude<AppView, 'admin'>, string> = {
  studio: '/studio',
  qris: '/qris',
  scanner: '/pindai',
  batch: '/batch',
  api: '/api-docs',
  history: '/riwayat',
  guide: '/panduan',
  'user-panel': '/akun',
};

export const ADMIN_TAB_CANONICAL_PATHS: Record<AdminSectionTab, string> = {
  plans: '/admin/paket',
  vouchers: '/admin/voucher',
  api: '/admin/api',
  users: '/admin/pengguna',
  adsense: '/admin/adsense',
  search: '/admin/analytics',
  seo: '/admin/seo',
};

const VIEW_ALIASES: Record<string, AppView> = {
  '/': 'studio',
  '/studio': 'studio',
  '/generator': 'studio',
  '/qris': 'qris',
  '/desain-qris': 'qris',
  '/qris-designer': 'qris',
  '/pindai': 'scanner',
  '/scanner': 'scanner',
  '/scan': 'scanner',
  '/batch': 'batch',
  '/massal': 'batch',
  '/vcard': 'batch',
  '/api-docs': 'api',
  '/api': 'api',
  '/dokumentasi-api': 'api',
  '/developer': 'api',
  '/rest-api': 'api',
  '/riwayat': 'history',
  '/history': 'history',
  '/panduan': 'guide',
  '/guide': 'guide',
  '/akun': 'user-panel',
  '/panel-user': 'user-panel',
  '/user-panel': 'user-panel',
  '/profil': 'user-panel',
};

const ADMIN_ALIASES: Record<string, AdminSectionTab> = {
  '/admin': 'plans',
  '/admin/paket': 'plans',
  '/admin/plans': 'plans',
  '/admin/fitur': 'plans',
  '/paket': 'plans',
  '/admin/voucher': 'vouchers',
  '/admin/vouchers': 'vouchers',
  '/voucher': 'vouchers',
  '/vouchers': 'vouchers',
  '/promo': 'vouchers',
  '/admin/api': 'api',
  '/admin/api-settings': 'api',
  '/admin/pengaturan-api': 'api',
  '/admin/pengguna': 'users',
  '/admin/users': 'users',
  '/pengguna': 'users',
  '/admin/adsense': 'adsense',
  '/adsense': 'adsense',
  '/admin/analytics': 'search',
  '/admin/search': 'search',
  '/admin/gsc': 'search',
  '/analytics': 'search',
  '/admin/seo': 'seo',
  '/admin/domain': 'seo',
  '/seo': 'seo',
};

const VIEW_TITLES: Record<Exclude<AppView, 'admin'>, string> = {
  studio: 'Studio Barcode & QR Code',
  qris: 'Desain QRIS Modern',
  scanner: 'Pemindai Kamera & Foto',
  batch: 'Generator Massal & vCard',
  api: 'Dokumentasi API & Kunci',
  history: 'Riwayat Barcode',
  guide: 'Panduan Simbologi',
  'user-panel': 'Panel Akun Pengguna',
};

const ADMIN_TAB_TITLES: Record<AdminSectionTab, string> = {
  plans: 'Admin · Paket & Fitur',
  vouchers: 'Admin · Voucher Promo',
  api: 'Admin · Pengaturan API',
  users: 'Admin · Pengguna',
  adsense: 'Admin · AdSense & ads.txt',
  search: 'Admin · Analytics & GSC',
  seo: 'Admin · SEO & Domain',
};

export function normalizeAppPathname(pathname: string): string {
  const clean = pathname.trim().toLowerCase().replace(/\/+$/, '');
  return clean || '/';
}

export function parseAppUrl(pathname: string): ParsedAppRoute {
  const normalized = normalizeAppPathname(pathname);

  const matchedAdminTab = ADMIN_ALIASES[normalized];
  if (matchedAdminTab) {
    return { view: 'admin', adminTab: matchedAdminTab, recognized: true };
  }

  if (normalized.startsWith('/admin/')) {
    return { view: 'admin', adminTab: 'plans', recognized: true };
  }

  const matchedView = VIEW_ALIASES[normalized];
  if (matchedView) {
    return { view: matchedView, adminTab: 'plans', recognized: true };
  }

  return { view: 'studio', adminTab: 'plans', recognized: false };
}

export function buildAppPath(view: AppView, adminTab: AdminSectionTab = 'plans'): string {
  if (view === 'admin') {
    return ADMIN_TAB_CANONICAL_PATHS[adminTab] ?? '/admin/paket';
  }
  return VIEW_CANONICAL_PATHS[view] ?? '/studio';
}

export function getRouteDocumentTitle(
  view: AppView,
  adminTab: AdminSectionTab,
  baseSiteTitle: string,
  pathname?: string
): string {
  const normalized = pathname ? normalizeAppPathname(pathname) : '';
  const cleanBase = baseSiteTitle.trim() || 'GarisKode — Generator Barcode';
  if (view === 'studio' && normalized === '/') {
    return cleanBase;
  }
  const brandShort = cleanBase.split(/[—|-]/)[0]?.trim() || 'GarisKode';
  const sectionTitle =
    view === 'admin'
      ? ADMIN_TAB_TITLES[adminTab] ?? 'Panel Admin'
      : VIEW_TITLES[view];
  return `${sectionTitle} · ${brandShort}`;
}
