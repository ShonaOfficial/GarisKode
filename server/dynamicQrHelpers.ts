export type DynamicContentType = 'url' | 'pdf' | 'bio';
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

export interface DynamicLinkEventRecord {
  id: string;
  linkId: string;
  eventType: 'scan' | 'view';
  deviceType: 'mobile' | 'tablet' | 'desktop';
  os: string;
  browser: string;
  createdAt: string;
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

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function sanitizeSafeHttpUrl(raw: unknown, maxLen = 500): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLen) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeBioPageData(raw: unknown): DynamicBioPageData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const rawTemplate = typeof obj.template === 'string' ? obj.template : 'bio';
  const template: DynamicBioTemplate =
    rawTemplate === 'menu' || rawTemplate === 'vcard' || rawTemplate === 'store'
      ? rawTemplate
      : 'bio';

  const displayName =
    typeof obj.displayName === 'string' ? obj.displayName.trim().slice(0, 80) : '';
  const subtitle =
    typeof obj.subtitle === 'string' ? obj.subtitle.trim().slice(0, 100) : '';
  const bio = typeof obj.bio === 'string' ? obj.bio.trim().slice(0, 320) : '';
  const accentColor =
    typeof obj.accentColor === 'string' && HEX_COLOR_RE.test(obj.accentColor.trim())
      ? obj.accentColor.trim().toUpperCase()
      : '#7C3AED';

  const phone =
    typeof obj.phone === 'string'
      ? obj.phone.replace(/[^0-9+\-\s()]/g, '').trim().slice(0, 24)
      : '';
  const whatsapp =
    typeof obj.whatsapp === 'string'
      ? obj.whatsapp.replace(/[^0-9]/g, '').slice(0, 20)
      : '';
  const email =
    typeof obj.email === 'string'
      ? obj.email.trim().slice(0, 120)
      : '';
  const address =
    typeof obj.address === 'string' ? obj.address.trim().slice(0, 180) : '';
  const website = sanitizeSafeHttpUrl(obj.website, 300);

  const rawItems = Array.isArray(obj.items) ? obj.items : [];
  const items: DynamicBioItem[] = [];
  for (let i = 0; i < Math.min(rawItems.length, 24); i++) {
    const entry = rawItems[i];
    if (!entry || typeof entry !== 'object') continue;
    const itemObj = entry as Record<string, unknown>;
    const label = typeof itemObj.label === 'string' ? itemObj.label.trim().slice(0, 80) : '';
    if (!label) continue;
    const id =
      typeof itemObj.id === 'string' && itemObj.id.trim()
        ? itemObj.id.trim().slice(0, 40)
        : `item_${i + 1}`;
    const url = sanitizeSafeHttpUrl(itemObj.url, 400) || undefined;
    const price =
      typeof itemObj.price === 'string' && itemObj.price.trim()
        ? itemObj.price.trim().slice(0, 32)
        : undefined;
    const description =
      typeof itemObj.description === 'string' && itemObj.description.trim()
        ? itemObj.description.trim().slice(0, 140)
        : undefined;
    const category =
      typeof itemObj.category === 'string' && itemObj.category.trim()
        ? itemObj.category.trim().slice(0, 40)
        : undefined;

    items.push({ id, label, url, price, description, category });
  }

  if (!displayName && items.length === 0 && !phone && !whatsapp && !email && !website) {
    return null;
  }

  return {
    template,
    displayName: displayName || 'Halaman GarisKode',
    subtitle,
    bio,
    accentColor,
    phone,
    whatsapp,
    email,
    address,
    website,
    items,
  };
}

export function parseStoredBioJson(raw: string | null | undefined): DynamicBioPageData | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return sanitizeBioPageData(parsed);
  } catch {
    return null;
  }
}

export function sanitizeExpiresAt(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

export function sanitizeMaxScans(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(1_000_000, Math.floor(n));
}

export function evaluateDynamicLinkAvailability(input: {
  active: boolean;
  expiresAt: string | null;
  maxScans: number | null;
  scanCount: number;
}): { available: boolean; unavailableReason: DynamicUnavailableReason } {
  if (!input.active) {
    return { available: false, unavailableReason: 'paused' };
  }
  if (input.expiresAt) {
    const expMs = Date.parse(input.expiresAt);
    if (Number.isFinite(expMs) && expMs <= Date.now()) {
      return { available: false, unavailableReason: 'expired' };
    }
  }
  if (input.maxScans != null && input.maxScans > 0 && input.scanCount >= input.maxScans) {
    return { available: false, unavailableReason: 'limit_reached' };
  }
  return { available: true, unavailableReason: null };
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function derivePbkdf2(pin: string, salt: Uint8Array): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(pin),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const saltCopy = new Uint8Array(salt.byteLength);
  saltCopy.set(salt);
  const bits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return new Uint8Array(bits);
}

/**
 * Cross-runtime (Node.js + Cloudflare Workers) salted PBKDF2-SHA256 PIN/password hasher.
 */
export async function hashDynamicPin(rawPin: string): Promise<string> {
  const pin = rawPin.trim();
  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const derived = await derivePbkdf2(pin, salt);
  return `pbkdf2_v1$${bytesToHex(salt)}$${bytesToHex(derived)}`;
}

/**
 * Constant-time verification for Dynamic QR PIN/password hashes.
 */
export async function verifyDynamicPin(
  rawPin: string,
  storedHash: string | null | undefined
): Promise<boolean> {
  if (!storedHash || typeof rawPin !== 'string') return false;
  const pin = rawPin.trim();
  if (!pin || pin.length > 64) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2_v1') return false;
  const salt = hexToBytes(parts[1]);
  const expected = hexToBytes(parts[2]);
  if (!salt || !expected) return false;

  const actual = await derivePbkdf2(pin, salt);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) {
    diff |= actual[i] ^ expected[i];
  }
  return diff === 0;
}

export function parseUserAgentSummary(uaRaw: string | null | undefined): {
  deviceType: 'mobile' | 'tablet' | 'desktop';
  os: string;
  browser: string;
} {
  const ua = (uaRaw || '').toLowerCase();

  let deviceType: 'mobile' | 'tablet' | 'desktop' = 'desktop';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobi))/i.test(ua)) {
    deviceType = 'tablet';
  } else if (/mobi|iphone|ipod|android|blackberry|opera mini|iemobile/i.test(ua)) {
    deviceType = 'mobile';
  }

  let os = 'Lainnya';
  if (/android/.test(ua)) os = 'Android';
  else if (/iphone|ipad|ipod|ios/.test(ua)) os = 'iOS';
  else if (/windows nt|win64|win32/.test(ua)) os = 'Windows';
  else if (/mac os x|macintosh/.test(ua)) os = 'macOS';
  else if (/linux|x11|cros/.test(ua)) os = 'Linux';

  let browser = 'Lainnya';
  if (/edg\/|edge\//.test(ua)) browser = 'Edge';
  else if (/opr\/|opera/.test(ua)) browser = 'Opera';
  else if (/firefox\/|fxios/.test(ua)) browser = 'Firefox';
  else if (/chrome\/|crios/.test(ua) && !/edg\//.test(ua)) browser = 'Chrome';
  else if (/safari\//.test(ua) && !/chrome\/|crios/.test(ua)) browser = 'Safari';

  return { deviceType, os, browser };
}

function buildBreakdown(counts: Map<string, number>, total: number): DynamicAnalyticsBreakdownItem[] {
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => ({
      name,
      count,
      percent: total > 0 ? Math.round((count / total) * 100) : 0,
    }));
}

export function buildDynamicAnalyticsReport(params: {
  linkId: string;
  slug: string;
  title: string;
  totalScans: number;
  totalViews: number;
  days: number;
  events: DynamicLinkEventRecord[];
}): DynamicQrAnalyticsReport {
  const days = params.days === 7 ? 7 : 30;
  const now = new Date();
  const dailyMap = new Map<string, { scans: number; views: number }>();

  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, { scans: 0, views: 0 });
  }

  const deviceCounts = new Map<string, number>();
  const osCounts = new Map<string, number>();
  const browserCounts = new Map<string, number>();
  let periodScans = 0;
  let periodViews = 0;

  const cutoffMs = now.getTime() - days * 86_400_000;
  const filtered = params.events.filter((ev) => {
    const ms = Date.parse(ev.createdAt);
    return Number.isFinite(ms) && ms >= cutoffMs;
  });

  for (const ev of filtered) {
    const dayKey = ev.createdAt.slice(0, 10);
    const bucket = dailyMap.get(dayKey);
    if (bucket) {
      if (ev.eventType === 'scan') bucket.scans += 1;
      else bucket.views += 1;
    }
    if (ev.eventType === 'scan') periodScans += 1;
    else periodViews += 1;

    const deviceLabel =
      ev.deviceType === 'mobile'
        ? 'HP (Mobile)'
        : ev.deviceType === 'tablet'
          ? 'Tablet'
          : 'Desktop';
    deviceCounts.set(deviceLabel, (deviceCounts.get(deviceLabel) || 0) + 1);
    osCounts.set(ev.os || 'Lainnya', (osCounts.get(ev.os || 'Lainnya') || 0) + 1);
    browserCounts.set(ev.browser || 'Lainnya', (browserCounts.get(ev.browser || 'Lainnya') || 0) + 1);
  }

  const totalEv = filtered.length;
  const daily: DynamicAnalyticsDailyPoint[] = Array.from(dailyMap.entries()).map(
    ([date, val]) => ({
      date,
      scans: val.scans,
      views: val.views,
    })
  );

  const recentEvents = [...filtered]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 20)
    .map((ev) => ({
      eventType: ev.eventType,
      deviceType: ev.deviceType,
      os: ev.os,
      browser: ev.browser,
      createdAt: ev.createdAt,
    }));

  return {
    linkId: params.linkId,
    slug: params.slug,
    title: params.title,
    days,
    totalScans: params.totalScans,
    totalViews: params.totalViews,
    periodScans,
    periodViews,
    daily,
    devices: buildBreakdown(deviceCounts, totalEv),
    os: buildBreakdown(osCounts, totalEv),
    browsers: buildBreakdown(browserCounts, totalEv),
    recentEvents,
  };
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

export interface SummaryDateWindow {
  days: number;
  startDate: string;
  endDate: string;
  startMs: number;
  endMs: number;
  prevStartMs: number;
  queryStartIso: string;
  queryEndIso: string;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function parseStrictUtcDate(raw: string): number | null {
  if (!ISO_DATE_RE.test(raw)) return null;
  const [y, m, d] = raw.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return dt.getTime();
}

export function resolveSummaryDateWindow(
  input: {
    daysRaw?: unknown;
    startDateRaw?: unknown;
    endDateRaw?: unknown;
  },
  now = new Date()
): { ok: true; window: SummaryDateWindow } | { ok: false; error: string } {
  const todayStartMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
    0,
    0,
    0,
    0
  );
  const startRaw = typeof input.startDateRaw === 'string' ? input.startDateRaw.trim() : '';
  const endRaw = typeof input.endDateRaw === 'string' ? input.endDateRaw.trim() : '';

  if (startRaw || endRaw) {
    if (!startRaw || !endRaw) {
      return { ok: false, error: 'Tanggal awal dan tanggal akhir harus diisi keduanya.' };
    }
    const startMs = parseStrictUtcDate(startRaw);
    const endDayStartMs = parseStrictUtcDate(endRaw);
    if (startMs === null || endDayStartMs === null) {
      return { ok: false, error: 'Format tanggal harus YYYY-MM-DD yang valid.' };
    }
    if (startMs > endDayStartMs) {
      return { ok: false, error: 'Tanggal awal tidak boleh lebih besar dari tanggal akhir.' };
    }
    const maxAllowedEndMs = todayStartMs + 86_400_000;
    if (endDayStartMs > maxAllowedEndMs) {
      return { ok: false, error: 'Tanggal akhir tidak boleh melebihi hari ini.' };
    }
    const days = Math.floor((endDayStartMs - startMs) / 86_400_000) + 1;
    if (days > 90) {
      return { ok: false, error: 'Rentang waktu kustom maksimal 90 hari.' };
    }
    const endMs = endDayStartMs + 86_400_000 - 1;
    const prevStartMs = startMs - days * 86_400_000;
    return {
      ok: true,
      window: {
        days,
        startDate: startRaw,
        endDate: endRaw,
        startMs,
        endMs,
        prevStartMs,
        queryStartIso: new Date(prevStartMs).toISOString(),
        queryEndIso: new Date(endMs).toISOString(),
      },
    };
  }

  const parsedDays = Number(input.daysRaw);
  const allowedPreset = [7, 14, 30, 90].includes(parsedDays) ? parsedDays : 14;
  const startMs = todayStartMs - (allowedPreset - 1) * 86_400_000;
  const endMs = todayStartMs + 86_400_000 - 1;
  const prevStartMs = startMs - allowedPreset * 86_400_000;
  return {
    ok: true,
    window: {
      days: allowedPreset,
      startDate: new Date(startMs).toISOString().slice(0, 10),
      endDate: new Date(todayStartMs).toISOString().slice(0, 10),
      startMs,
      endMs,
      prevStartMs,
      queryStartIso: new Date(prevStartMs).toISOString(),
      queryEndIso: new Date(endMs).toISOString(),
    },
  };
}

export function buildUserDailyScanSummary(params: {
  window: SummaryDateWindow;
  selectedLinkId: string | null;
  activeLinksCount: number;
  totalScans: number;
  totalViews: number;
  events: DynamicLinkEventRecord[];
  now?: Date;
}): UserDailyScanSummary {
  const { window } = params;
  const now = params.now ?? new Date();
  const todayKey = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  )
    .toISOString()
    .slice(0, 10);

  const dailyMap = new Map<string, { scans: number; views: number }>();
  for (let i = 0; i < window.days; i++) {
    const key = new Date(window.startMs + i * 86_400_000).toISOString().slice(0, 10);
    dailyMap.set(key, { scans: 0, views: 0 });
  }

  let periodScans = 0;
  let periodViews = 0;
  let prevPeriodScans = 0;
  let todayScans = 0;
  let todayViews = 0;
  const deviceCounts = new Map<string, number>();
  let totalPeriodEvents = 0;

  for (const ev of params.events) {
    const ms = Date.parse(ev.createdAt);
    if (!Number.isFinite(ms)) continue;

    if (ms >= window.prevStartMs && ms < window.startMs) {
      if (ev.eventType === 'scan') prevPeriodScans += 1;
      continue;
    }
    if (ms < window.startMs || ms > window.endMs) continue;

    totalPeriodEvents += 1;
    const dayKey = ev.createdAt.slice(0, 10);
    const bucket = dailyMap.get(dayKey);
    if (bucket) {
      if (ev.eventType === 'scan') bucket.scans += 1;
      else bucket.views += 1;
    }

    if (ev.eventType === 'scan') {
      periodScans += 1;
      if (dayKey === todayKey) todayScans += 1;
    } else {
      periodViews += 1;
      if (dayKey === todayKey) todayViews += 1;
    }

    const deviceLabel =
      ev.deviceType === 'mobile'
        ? 'HP (Mobile)'
        : ev.deviceType === 'tablet'
          ? 'Tablet'
          : 'Desktop';
    deviceCounts.set(deviceLabel, (deviceCounts.get(deviceLabel) || 0) + 1);
  }

  const daily: DynamicAnalyticsDailyPoint[] = Array.from(dailyMap.entries()).map(
    ([date, val]) => ({
      date,
      scans: val.scans,
      views: val.views,
    })
  );

  let peakDay: { date: string; scans: number; views: number } | null = null;
  for (const pt of daily) {
    if (pt.scans === 0 && pt.views === 0) continue;
    if (
      !peakDay ||
      pt.scans > peakDay.scans ||
      (pt.scans === peakDay.scans && pt.views > peakDay.views)
    ) {
      peakDay = { date: pt.date, scans: pt.scans, views: pt.views };
    }
  }

  let trendPercent: number | null = null;
  if (prevPeriodScans > 0) {
    trendPercent = Math.round(((periodScans - prevPeriodScans) / prevPeriodScans) * 100);
  } else if (periodScans > 0) {
    trendPercent = 100;
  }

  const averageDailyScans =
    window.days > 0 ? Math.round((periodScans / window.days) * 10) / 10 : 0;

  return {
    days: window.days,
    startDate: window.startDate,
    endDate: window.endDate,
    selectedLinkId: params.selectedLinkId,
    activeLinksCount: params.activeLinksCount,
    totalScans: params.totalScans,
    totalViews: params.totalViews,
    periodScans,
    periodViews,
    todayScans,
    todayViews,
    averageDailyScans,
    trendPercent,
    peakDay,
    daily,
    devices: buildBreakdown(deviceCounts, totalPeriodEvents),
  };
}

