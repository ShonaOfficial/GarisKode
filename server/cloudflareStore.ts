import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import {
  resolveEffectiveUserPlan,
  sanitizeFeatureAccessMap,
  sanitizeFeatureLoginMap,
  sanitizeMenuLoginMap,
  sanitizePremiumPackages,
  type DurationUnit,
  type PlanTier,
} from './planHelpers.ts';
import {
  DEFAULT_SITE_SETTINGS,
  type SiteSettingsRecord,
} from './siteSettingsHelpers.ts';
import {
  evaluateDynamicLinkAvailability,
  type DynamicContentType,
  type DynamicLinkEventRecord,
} from './dynamicQrHelpers.ts';
import { getSessionSigningSecret } from './oauthHelpers.ts';
import {
  normalizeVoucherRewardType,
  parseStoredPackageIdsJson,
  type StoredVoucherRecord,
  type VoucherRedemptionRecord,
  type VoucherRewardType,
} from './voucherHelpers.ts';

export type UserRole = 'admin' | 'user';

export interface StoredUserRecord {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  provider: 'email' | 'google';
  googleSub: string | null;
  passwordHash: string | null;
  role: UserRole;
  planTier: PlanTier;
  premiumExpiresAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicUserProfile {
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
  hasPassword: boolean;
  createdAt: string;
}

export interface StoredPasswordResetRecord {
  id: string;
  userId: string;
  email: string;
  tokenHash: string;
  attempts: number;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

export interface StoredNotificationRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  tone: 'success' | 'error' | 'info';
  category: 'export' | 'scanner' | 'dynamic' | 'account' | 'system';
  read: boolean;
  createdAt: string;
}

export interface StoredBarcodeRecord {
  id: string;
  userId: string;
  label: string;
  configJson: string;
  createdAt: string;
}

export interface StoredDynamicLinkRecord {
  id: string;
  userId: string;
  slug: string;
  title: string;
  contentType: DynamicContentType;
  targetUrl: string;
  pdfFileId: string | null;
  pdfFileName: string | null;
  pdfFileSize: number | null;
  bioJson: string | null;
  passwordHash: string | null;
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

export interface StoredPdfFileRecord {
  id: string;
  userId: string | null;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface StoredApiKeyRecord {
  id: string;
  userId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  encryptedSecret?: string | null;
  requestCount: number;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

interface LocalStoreSchema {
  users: StoredUserRecord[];
  notifications: StoredNotificationRecord[];
  savedBarcodes: StoredBarcodeRecord[];
  dynamicLinks: StoredDynamicLinkRecord[];
  dynamicLinkEvents?: DynamicLinkEventRecord[];
  pdfFiles?: StoredPdfFileRecord[];
  apiKeys?: StoredApiKeyRecord[];
  passwordResets?: StoredPasswordResetRecord[];
  siteSettings?: SiteSettingsRecord | null;
  vouchers?: StoredVoucherRecord[];
  voucherRedemptions?: VoucherRedemptionRecord[];
}

const DATA_DIR = path.resolve('.data');
const LOCAL_STORE_PATH = path.join(DATA_DIR, 'gariskode_store.json');
const LOCAL_PDF_DIR = path.resolve(DATA_DIR, 'pdfs');
const PDF_ID_REGEX = /^pdf_[a-zA-Z0-9_-]{8,48}$/;
const PDF_D1_CHUNK_BYTES = 180 * 1024; // 180 KB raw -> ~240 KB base64 per row (well under D1 1 MB limit)

interface D1Config {
  accountId: string;
  apiToken: string;
  databaseId: string;
}

export class D1ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'D1ConfigError';
  }
}

const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const ACCOUNT_ID_REGEX = /^[0-9a-f]{32}$/i;

function stripWrappingQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function getD1Config(): D1Config | null {
  const rawAccount = stripWrappingQuotes(process.env['CLOUDFLARE_ACCOUNT_ID'] || '');
  const apiToken = stripWrappingQuotes(process.env['CLOUDFLARE_API_TOKEN'] || '');
  const rawDatabase = stripWrappingQuotes(process.env['CLOUDFLARE_D1_DATABASE_ID'] || '');
  if (!rawAccount || !apiToken || !rawDatabase) return null;

  // If user pasted a Cloudflare dashboard URL into Account ID, extract the 32-hex account ID
  const accountHexMatch = rawAccount.match(/\b([0-9a-f]{32})\b/i);
  const accountId = accountHexMatch ? accountHexMatch[1] : rawAccount;

  return { accountId, apiToken, databaseId: rawDatabase };
}

export function isCloudflareD1Configured(): boolean {
  return getD1Config() !== null;
}

export function getAdminEmailsFromEnv(): string[] {
  const raw = stripWrappingQuotes(process.env['ADMIN_EMAIL'] || '');
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function isEnvPinnedAdmin(email: string): boolean {
  const clean = email.trim().toLowerCase();
  return getAdminEmailsFromEnv().includes(clean);
}

export function resolveEffectiveRole(user: Pick<StoredUserRecord, 'email' | 'role'>): UserRole {
  if (isEnvPinnedAdmin(user.email)) return 'admin';
  return user.role === 'admin' ? 'admin' : 'user';
}

export function toPublicUser(user: StoredUserRecord): PublicUserProfile {
  const effectiveRole = resolveEffectiveRole(user);
  const plan = resolveEffectiveUserPlan({
    role: effectiveRole,
    planTier: user.planTier,
    premiumExpiresAt: user.premiumExpiresAt,
  });
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    provider: user.provider,
    role: effectiveRole,
    planTier: plan.planTier,
    effectivePlan: plan.effectivePlan,
    premiumExpiresAt: plan.premiumExpiresAt,
    isPremiumActive: plan.isPremiumActive,
    isPremiumLifetime: plan.isPremiumLifetime,
    isPremiumExpired: plan.isPremiumExpired,
    hasPassword: Boolean(user.passwordHash),
    createdAt: user.createdAt,
  };
}

let d1SchemaPromise: Promise<void> | null = null;
let cachedResolvedDbKey: string | null = null;
let cachedResolvedDbUuid: string | null = null;

async function resolveD1DatabaseUuid(cfg: D1Config): Promise<string> {
  // 1. If raw value already contains a valid UUID (or dashboard URL containing UUID), extract it
  const uuidMatch = cfg.databaseId.match(UUID_REGEX);
  if (uuidMatch) {
    return uuidMatch[0];
  }

  // 2. Detect accidentally swapped or duplicated CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_D1_DATABASE_ID
  if (UUID_REGEX.test(cfg.accountId) && ACCOUNT_ID_REGEX.test(cfg.databaseId)) {
    throw new D1ConfigError(
      'Nilai CLOUDFLARE_ACCOUNT_ID dan CLOUDFLARE_D1_DATABASE_ID tertukar di Settings > Secrets. Account ID berupa 32 karakter hex (tanpa tanda hubung), sedangkan Database ID berupa UUID (dengan tanda hubung "-").'
    );
  }
  if (
    ACCOUNT_ID_REGEX.test(cfg.databaseId) &&
    cfg.databaseId.toLowerCase() === cfg.accountId.toLowerCase()
  ) {
    throw new D1ConfigError(
      'CLOUDFLARE_D1_DATABASE_ID saat ini terisi Account ID (32 karakter hex). Ganti dengan D1 Database ID berupa UUID (format xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx).'
    );
  }

  // 3. Check cached resolution for database name -> UUID lookup
  const cacheKey = `${cfg.accountId}:${cfg.databaseId}`;
  if (cachedResolvedDbKey === cacheKey && cachedResolvedDbUuid) {
    return cachedResolvedDbUuid;
  }

  // 4. If user entered the D1 database name (e.g. "gariskode-db") instead of its UUID, resolve via D1 List API
  const listUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    cfg.accountId
  )}/d1/database?name=${encodeURIComponent(cfg.databaseId)}`;

  const listResp = await fetch(listUrl, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${cfg.apiToken}`,
      'Content-Type': 'application/json',
    },
  });

  const listData = (await listResp.json().catch(() => ({}))) as {
    success?: boolean;
    errors?: Array<{ message?: string }>;
    result?: Array<{ uuid?: string; name?: string }>;
  };

  if (!listResp.ok || listData.success === false) {
    const apiErr = listData.errors?.[0]?.message || `HTTP ${listResp.status}`;
    throw new D1ConfigError(
      `CLOUDFLARE_D1_DATABASE_ID ("${cfg.databaseId}") bukan UUID yang valid, dan gagal mencari database via Cloudflare API (${apiErr}). Pastikan CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN (izin D1 Read & Edit), dan CLOUDFLARE_D1_DATABASE_ID (UUID dengan "-") sudah benar.`
    );
  }

  const exactMatch =
    listData.result?.find(
      (db) => db.name?.toLowerCase() === cfg.databaseId.toLowerCase() && db.uuid
    ) ?? (listData.result?.length === 1 ? listData.result[0] : undefined);

  if (exactMatch?.uuid && UUID_REGEX.test(exactMatch.uuid)) {
    cachedResolvedDbKey = cacheKey;
    cachedResolvedDbUuid = exactMatch.uuid;
    return exactMatch.uuid;
  }

  throw new D1ConfigError(
    `CLOUDFLARE_D1_DATABASE_ID ("${cfg.databaseId}") bukan UUID yang valid dan database dengan nama tersebut tidak ditemukan. Salin UUID Database ID (format xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx) dari Cloudflare Dashboard → Workers & Pages → D1 SQL Database.`
  );
}

async function executeD1Query<T = Record<string, unknown>>(
  sql: string,
  params: (string | number | null)[] = []
): Promise<T[]> {
  const cfg = getD1Config();
  if (!cfg) {
    throw new D1ConfigError('Cloudflare D1 is not configured.');
  }

  const databaseUuid = await resolveD1DatabaseUuid(cfg);
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    cfg.accountId
  )}/d1/database/${encodeURIComponent(databaseUuid)}/query`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sql, params }),
  });

  const payload = (await response.json()) as {
    success?: boolean;
    errors?: Array<{ message?: string }>;
    result?: Array<{
      success?: boolean;
      results?: T[];
      error?: string;
    }>;
  };

  if (!response.ok || !payload.success) {
    const firstError =
      payload.errors?.[0]?.message || `Cloudflare D1 HTTP ${response.status}`;
    if (firstError.toLowerCase().includes('invalid uuid')) {
      throw new D1ConfigError(
        'CLOUDFLARE_D1_DATABASE_ID tidak valid (harus berupa UUID dengan tanda hubung "-", bukan nama database atau Account ID).'
      );
    }
    throw new Error(firstError);
  }

  const firstStatement = payload.result?.[0];
  if (firstStatement && firstStatement.success === false) {
    throw new Error(firstStatement.error || 'Cloudflare D1 statement failed');
  }
  return firstStatement?.results ?? [];
}

async function ensureD1Schema(): Promise<void> {
  if (!isCloudflareD1Configured()) return;
  if (!d1SchemaPromise) {
    d1SchemaPromise = (async () => {
      await executeD1Query(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          avatar_url TEXT,
          provider TEXT NOT NULL DEFAULT 'email',
          google_sub TEXT UNIQUE,
          password_hash TEXT,
          role TEXT NOT NULL DEFAULT 'user',
          plan_tier TEXT NOT NULL DEFAULT 'free',
          premium_expires_at TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      // Safe migrations for existing D1 tables created before role/plan columns existed
      for (const alterSql of [
        `ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'`,
        `ALTER TABLE users ADD COLUMN plan_tier TEXT NOT NULL DEFAULT 'free'`,
        `ALTER TABLE users ADD COLUMN premium_expires_at TEXT`,
      ]) {
        try {
          await executeD1Query(alterSql);
        } catch (err) {
          const msg = err instanceof Error ? err.message.toLowerCase() : '';
          if (!msg.includes('duplicate column')) {
            throw err;
          }
        }
      }
      await executeD1Query(`
        CREATE TABLE IF NOT EXISTS site_settings (
          id TEXT PRIMARY KEY,
          settings_json TEXT NOT NULL,
          updated_by TEXT,
          updated_at TEXT NOT NULL
        )
      `);
      await executeD1Query(`
        CREATE TABLE IF NOT EXISTS notifications (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          tone TEXT NOT NULL DEFAULT 'info',
          category TEXT NOT NULL DEFAULT 'system',
          is_read INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        )
      `);
      await executeD1Query(`
        CREATE TABLE IF NOT EXISTS saved_barcodes (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          label TEXT NOT NULL,
          config_json TEXT NOT NULL,
          created_at TEXT NOT NULL
        )
      `);
      await executeD1Query(`
        CREATE TABLE IF NOT EXISTS dynamic_links (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          slug TEXT NOT NULL,
          title TEXT NOT NULL,
          content_type TEXT NOT NULL DEFAULT 'url',
          target_url TEXT NOT NULL,
          pdf_file_id TEXT,
          pdf_file_name TEXT,
          pdf_file_size INTEGER,
          bio_json TEXT,
          password_hash TEXT,
          expires_at TEXT,
          max_scans INTEGER,
          note TEXT NOT NULL DEFAULT '',
          active INTEGER NOT NULL DEFAULT 1,
          scan_count INTEGER NOT NULL DEFAULT 0,
          view_count INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          last_scanned_at TEXT,
          last_viewed_at TEXT,
          UNIQUE(user_id, slug)
        )
      `);
      for (const alterSql of [
        `ALTER TABLE dynamic_links ADD COLUMN content_type TEXT NOT NULL DEFAULT 'url'`,
        `ALTER TABLE dynamic_links ADD COLUMN pdf_file_id TEXT`,
        `ALTER TABLE dynamic_links ADD COLUMN pdf_file_name TEXT`,
        `ALTER TABLE dynamic_links ADD COLUMN pdf_file_size INTEGER`,
        `ALTER TABLE dynamic_links ADD COLUMN bio_json TEXT`,
        `ALTER TABLE dynamic_links ADD COLUMN password_hash TEXT`,
        `ALTER TABLE dynamic_links ADD COLUMN expires_at TEXT`,
        `ALTER TABLE dynamic_links ADD COLUMN max_scans INTEGER`,
        `ALTER TABLE dynamic_links ADD COLUMN view_count INTEGER NOT NULL DEFAULT 0`,
        `ALTER TABLE dynamic_links ADD COLUMN last_viewed_at TEXT`,
      ]) {
        try {
          await executeD1Query(alterSql);
        } catch (err) {
          const msg = err instanceof Error ? err.message.toLowerCase() : '';
          if (!msg.includes('duplicate column')) {
            throw err;
          }
        }
      }
      await executeD1Query(
        'CREATE INDEX IF NOT EXISTS idx_dynamic_links_slug ON dynamic_links(slug)'
      );
      await executeD1Query(`
        CREATE TABLE IF NOT EXISTS dynamic_link_events (
          id TEXT PRIMARY KEY,
          link_id TEXT NOT NULL,
          event_type TEXT NOT NULL,
          device_type TEXT NOT NULL DEFAULT 'desktop',
          os TEXT NOT NULL DEFAULT 'Lainnya',
          browser TEXT NOT NULL DEFAULT 'Lainnya',
          created_at TEXT NOT NULL
        )
      `);
      await executeD1Query(
        'CREATE INDEX IF NOT EXISTS idx_dynamic_events_link_created ON dynamic_link_events(link_id, created_at DESC)'
      );
      await executeD1Query(`
        CREATE TABLE IF NOT EXISTS pdf_files (
          id TEXT PRIMARY KEY,
          user_id TEXT,
          filename TEXT NOT NULL,
          mime_type TEXT NOT NULL DEFAULT 'application/pdf',
          size_bytes INTEGER NOT NULL,
          chunk_count INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL
        )
      `);
      await executeD1Query(`
        CREATE TABLE IF NOT EXISTS pdf_file_chunks (
          file_id TEXT NOT NULL,
          chunk_index INTEGER NOT NULL,
          data_base64 TEXT NOT NULL,
          PRIMARY KEY (file_id, chunk_index)
        )
      `);
      await executeD1Query(`
        CREATE TABLE IF NOT EXISTS password_resets (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          email TEXT NOT NULL,
          token_hash TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          expires_at TEXT NOT NULL,
          used_at TEXT,
          created_at TEXT NOT NULL
        )
      `);
      await executeD1Query(`
        CREATE TABLE IF NOT EXISTS api_keys (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          name TEXT NOT NULL,
          key_prefix TEXT NOT NULL,
          key_hash TEXT NOT NULL UNIQUE,
          encrypted_secret TEXT,
          request_count INTEGER NOT NULL DEFAULT 0,
          last_used_at TEXT,
          revoked_at TEXT,
          created_at TEXT NOT NULL
        )
      `);
      await executeD1Query('ALTER TABLE api_keys ADD COLUMN encrypted_secret TEXT').catch(
        () => undefined
      );
      await executeD1Query(
        'CREATE INDEX IF NOT EXISTS idx_api_keys_user_created ON api_keys(user_id, created_at DESC)'
      );
      await executeD1Query(
        'CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash)'
      );
      await executeD1Query(`
        CREATE TABLE IF NOT EXISTS vouchers (
          id TEXT PRIMARY KEY,
          code TEXT NOT NULL UNIQUE,
          reward_type TEXT NOT NULL DEFAULT 'free_package',
          discount_value INTEGER NOT NULL DEFAULT 0,
          applicable_package_ids TEXT NOT NULL DEFAULT '[]',
          max_uses INTEGER NOT NULL DEFAULT 1,
          used_count INTEGER NOT NULL DEFAULT 0,
          expires_at TEXT NOT NULL,
          active INTEGER NOT NULL DEFAULT 1,
          note TEXT NOT NULL DEFAULT '',
          created_by TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      await executeD1Query(
        "ALTER TABLE vouchers ADD COLUMN reward_type TEXT NOT NULL DEFAULT 'free_package'"
      ).catch(() => undefined);
      await executeD1Query(
        'ALTER TABLE vouchers ADD COLUMN discount_value INTEGER NOT NULL DEFAULT 0'
      ).catch(() => undefined);
      await executeD1Query(
        'CREATE INDEX IF NOT EXISTS idx_vouchers_code ON vouchers(code)'
      );
      await executeD1Query(`
        CREATE TABLE IF NOT EXISTS voucher_redemptions (
          id TEXT PRIMARY KEY,
          voucher_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          user_email TEXT NOT NULL,
          user_name TEXT NOT NULL,
          package_id TEXT NOT NULL,
          package_name TEXT NOT NULL,
          duration_value INTEGER NOT NULL,
          duration_unit TEXT NOT NULL,
          reward_type TEXT NOT NULL DEFAULT 'free_package',
          discount_value INTEGER NOT NULL DEFAULT 0,
          original_price_idr INTEGER NOT NULL DEFAULT 0,
          discount_amount_idr INTEGER NOT NULL DEFAULT 0,
          final_price_idr INTEGER NOT NULL DEFAULT 0,
          redeemed_at TEXT NOT NULL,
          UNIQUE(voucher_id, user_id)
        )
      `);
      await executeD1Query(
        "ALTER TABLE voucher_redemptions ADD COLUMN reward_type TEXT NOT NULL DEFAULT 'free_package'"
      ).catch(() => undefined);
      await executeD1Query(
        'ALTER TABLE voucher_redemptions ADD COLUMN discount_value INTEGER NOT NULL DEFAULT 0'
      ).catch(() => undefined);
      await executeD1Query(
        'ALTER TABLE voucher_redemptions ADD COLUMN original_price_idr INTEGER NOT NULL DEFAULT 0'
      ).catch(() => undefined);
      await executeD1Query(
        'ALTER TABLE voucher_redemptions ADD COLUMN discount_amount_idr INTEGER NOT NULL DEFAULT 0'
      ).catch(() => undefined);
      await executeD1Query(
        'ALTER TABLE voucher_redemptions ADD COLUMN final_price_idr INTEGER NOT NULL DEFAULT 0'
      ).catch(() => undefined);
      await executeD1Query(
        'CREATE INDEX IF NOT EXISTS idx_voucher_redemptions_voucher ON voucher_redemptions(voucher_id, redeemed_at DESC)'
      );
    })().catch((err) => {
      d1SchemaPromise = null;
      throw err;
    });
  }
  await d1SchemaPromise;
}

function readLocalStore(): LocalStoreSchema {
  try {
    if (!fs.existsSync(LOCAL_STORE_PATH)) {
      return {
        users: [],
        notifications: [],
        savedBarcodes: [],
        dynamicLinks: [],
        dynamicLinkEvents: [],
        pdfFiles: [],
        apiKeys: [],
        passwordResets: [],
        siteSettings: null,
        vouchers: [],
        voucherRedemptions: [],
      };
    }
    const raw = fs.readFileSync(LOCAL_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalStoreSchema>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      savedBarcodes: Array.isArray(parsed.savedBarcodes) ? parsed.savedBarcodes : [],
      dynamicLinks: Array.isArray(parsed.dynamicLinks) ? parsed.dynamicLinks : [],
      dynamicLinkEvents: Array.isArray(parsed.dynamicLinkEvents) ? parsed.dynamicLinkEvents : [],
      pdfFiles: Array.isArray(parsed.pdfFiles) ? parsed.pdfFiles : [],
      apiKeys: Array.isArray(parsed.apiKeys) ? parsed.apiKeys : [],
      passwordResets: Array.isArray(parsed.passwordResets) ? parsed.passwordResets : [],
      siteSettings: parsed.siteSettings ?? null,
      vouchers: Array.isArray(parsed.vouchers) ? parsed.vouchers : [],
      voucherRedemptions: Array.isArray(parsed.voucherRedemptions) ? parsed.voucherRedemptions : [],
    };
  } catch {
    return {
      users: [],
      notifications: [],
      savedBarcodes: [],
      dynamicLinks: [],
      dynamicLinkEvents: [],
      pdfFiles: [],
      apiKeys: [],
      passwordResets: [],
      siteSettings: null,
      vouchers: [],
      voucherRedemptions: [],
    };
  }
}

function writeLocalStore(data: LocalStoreSchema): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
  const tmpPath = `${LOCAL_STORE_PATH}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpPath, LOCAL_STORE_PATH);
}

interface D1UserRow {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  provider: string;
  google_sub: string | null;
  password_hash: string | null;
  role?: string | null;
  plan_tier?: string | null;
  premium_expires_at?: string | null;
  created_at: string;
  updated_at: string;
}

function mapD1User(row: D1UserRow): StoredUserRecord {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    avatarUrl: row.avatar_url ?? null,
    provider: row.provider === 'google' ? 'google' : 'email',
    googleSub: row.google_sub ?? null,
    passwordHash: row.password_hash ?? null,
    role: row.role === 'admin' ? 'admin' : 'user',
    planTier: row.plan_tier === 'premium' ? 'premium' : 'free',
    premiumExpiresAt: row.premium_expires_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findUserByEmail(email: string): Promise<StoredUserRecord | null> {
  const cleanEmail = email.trim().toLowerCase();
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1UserRow>(
      'SELECT id, email, name, avatar_url, provider, google_sub, password_hash, role, plan_tier, premium_expires_at, created_at, updated_at FROM users WHERE email = ? LIMIT 1',
      [cleanEmail]
    );
    return rows[0] ? mapD1User(rows[0]) : null;
  }
  const store = readLocalStore();
  return store.users.find((u) => u.email.toLowerCase() === cleanEmail) ?? null;
}

export async function findUserById(id: string): Promise<StoredUserRecord | null> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1UserRow>(
      'SELECT id, email, name, avatar_url, provider, google_sub, password_hash, role, plan_tier, premium_expires_at, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
      [id]
    );
    return rows[0] ? mapD1User(rows[0]) : null;
  }
  const store = readLocalStore();
  return store.users.find((u) => u.id === id) ?? null;
}

export async function findUserByGoogleSub(googleSub: string): Promise<StoredUserRecord | null> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1UserRow>(
      'SELECT id, email, name, avatar_url, provider, google_sub, password_hash, role, plan_tier, premium_expires_at, created_at, updated_at FROM users WHERE google_sub = ? LIMIT 1',
      [googleSub]
    );
    return rows[0] ? mapD1User(rows[0]) : null;
  }
  const store = readLocalStore();
  return store.users.find((u) => u.googleSub === googleSub) ?? null;
}

export async function countAdminUsers(): Promise<number> {
  const envAdmins = getAdminEmailsFromEnv();
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<{ email: string; role: string }>(
      'SELECT email, role FROM users'
    );
    return rows.filter(
      (r) => r.role === 'admin' || envAdmins.includes(r.email.trim().toLowerCase())
    ).length;
  }
  const store = readLocalStore();
  return store.users.filter(
    (u) => u.role === 'admin' || envAdmins.includes(u.email.trim().toLowerCase())
  ).length;
}

export async function canUserClaimFirstAdmin(): Promise<boolean> {
  if (getAdminEmailsFromEnv().length > 0) return false;
  const admins = await countAdminUsers();
  return admins === 0;
}

export async function createEmailUser(input: {
  name: string;
  email: string;
  passwordHash: string;
}): Promise<StoredUserRecord> {
  const now = new Date().toISOString();
  const cleanEmail = input.email.trim().toLowerCase();
  const autoAdmin = isEnvPinnedAdmin(cleanEmail);
  const record: StoredUserRecord = {
    id: `usr_${crypto.randomUUID()}`,
    email: cleanEmail,
    name: input.name.trim(),
    avatarUrl: null,
    provider: 'email',
    googleSub: null,
    passwordHash: input.passwordHash,
    role: autoAdmin ? 'admin' : 'user',
    planTier: 'free',
    premiumExpiresAt: null,
    createdAt: now,
    updatedAt: now,
  };

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      `INSERT INTO users (id, email, name, avatar_url, provider, google_sub, password_hash, role, plan_tier, premium_expires_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        record.email,
        record.name,
        record.avatarUrl,
        record.provider,
        record.googleSub,
        record.passwordHash,
        record.role,
        record.planTier,
        record.premiumExpiresAt,
        record.createdAt,
        record.updatedAt,
      ]
    );
    return record;
  }

  const store = readLocalStore();
  store.users.push(record);
  writeLocalStore(store);
  return record;
}

export async function upsertGoogleUser(input: {
  googleSub: string;
  email: string;
  name: string;
  avatarUrl: string | null;
}): Promise<{ user: StoredUserRecord; isNew: boolean }> {
  const cleanEmail = input.email.trim().toLowerCase();
  const now = new Date().toISOString();
  const envAdmin = isEnvPinnedAdmin(cleanEmail);

  const existingBySub = await findUserByGoogleSub(input.googleSub);
  const existingByEmail = existingBySub ?? (await findUserByEmail(cleanEmail));

  if (existingByEmail) {
    const nextRole: UserRole =
      envAdmin || existingByEmail.role === 'admin' ? 'admin' : 'user';
    const updated: StoredUserRecord = {
      ...existingByEmail,
      name: input.name.trim() || existingByEmail.name,
      avatarUrl: input.avatarUrl ?? existingByEmail.avatarUrl,
      googleSub: input.googleSub,
      provider: existingByEmail.provider === 'email' && existingByEmail.passwordHash ? 'email' : 'google',
      role: nextRole,
      updatedAt: now,
    };

    if (isCloudflareD1Configured()) {
      await ensureD1Schema();
      await executeD1Query(
        `UPDATE users SET name = ?, avatar_url = ?, google_sub = ?, role = ?, updated_at = ? WHERE id = ?`,
        [
          updated.name,
          updated.avatarUrl,
          updated.googleSub,
          updated.role,
          updated.updatedAt,
          updated.id,
        ]
      );
      return { user: updated, isNew: false };
    }

    const store = readLocalStore();
    store.users = store.users.map((u) => (u.id === updated.id ? updated : u));
    writeLocalStore(store);
    return { user: updated, isNew: false };
  }

  const created: StoredUserRecord = {
    id: `usr_${crypto.randomUUID()}`,
    email: cleanEmail,
    name: input.name.trim() || cleanEmail.split('@')[0],
    avatarUrl: input.avatarUrl,
    provider: 'google',
    googleSub: input.googleSub,
    passwordHash: null,
    role: envAdmin ? 'admin' : 'user',
    planTier: 'free',
    premiumExpiresAt: null,
    createdAt: now,
    updatedAt: now,
  };

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      `INSERT INTO users (id, email, name, avatar_url, provider, google_sub, password_hash, role, plan_tier, premium_expires_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        created.id,
        created.email,
        created.name,
        created.avatarUrl,
        created.provider,
        created.googleSub,
        created.passwordHash,
        created.role,
        created.planTier,
        created.premiumExpiresAt,
        created.createdAt,
        created.updatedAt,
      ]
    );
    return { user: created, isNew: true };
  }

  const store = readLocalStore();
  store.users.push(created);
  writeLocalStore(store);
  return { user: created, isNew: true };
}

export async function updateUserName(
  userId: string,
  name: string
): Promise<StoredUserRecord | null> {
  const cleanName = name.trim();
  const now = new Date().toISOString();

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      'UPDATE users SET name = ?, updated_at = ? WHERE id = ?',
      [cleanName, now, userId]
    );
    return findUserById(userId);
  }

  const store = readLocalStore();
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx < 0) return null;
  store.users[idx] = { ...store.users[idx], name: cleanName, updatedAt: now };
  writeLocalStore(store);
  return store.users[idx];
}

export async function updateUserRole(
  userId: string,
  role: UserRole
): Promise<StoredUserRecord | null> {
  const now = new Date().toISOString();
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query('UPDATE users SET role = ?, updated_at = ? WHERE id = ?', [
      role,
      now,
      userId,
    ]);
    return findUserById(userId);
  }

  const store = readLocalStore();
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx < 0) return null;
  store.users[idx] = { ...store.users[idx], role, updatedAt: now };
  writeLocalStore(store);
  return store.users[idx];
}

export async function updateUserSubscription(
  userId: string,
  planTier: PlanTier,
  premiumExpiresAt: string | null
): Promise<StoredUserRecord | null> {
  const now = new Date().toISOString();
  const nextExpiry = planTier === 'premium' ? premiumExpiresAt : null;

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      'UPDATE users SET plan_tier = ?, premium_expires_at = ?, updated_at = ? WHERE id = ?',
      [planTier, nextExpiry, now, userId]
    );
    return findUserById(userId);
  }

  const store = readLocalStore();
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx < 0) return null;
  store.users[idx] = {
    ...store.users[idx],
    planTier,
    premiumExpiresAt: nextExpiry,
    updatedAt: now,
  };
  writeLocalStore(store);
  return store.users[idx];
}

export async function listAllUsers(): Promise<
  Array<PublicUserProfile & { isEnvPinnedAdmin: boolean }>
> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1UserRow>(
      'SELECT id, email, name, avatar_url, provider, google_sub, password_hash, role, plan_tier, premium_expires_at, created_at, updated_at FROM users ORDER BY created_at ASC LIMIT 200'
    );
    return rows.map((row) => {
      const mapped = mapD1User(row);
      return {
        ...toPublicUser(mapped),
        isEnvPinnedAdmin: isEnvPinnedAdmin(mapped.email),
      };
    });
  }
  const store = readLocalStore();
  return store.users.map((u) => ({
    ...toPublicUser(u),
    isEnvPinnedAdmin: isEnvPinnedAdmin(u.email),
  }));
}

export async function updateUserPasswordHash(
  userId: string,
  passwordHash: string
): Promise<StoredUserRecord | null> {
  const now = new Date().toISOString();
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?',
      [passwordHash, now, userId]
    );
    return findUserById(userId);
  }

  const store = readLocalStore();
  const idx = store.users.findIndex((u) => u.id === userId);
  if (idx < 0) return null;
  store.users[idx] = { ...store.users[idx], passwordHash, updatedAt: now };
  writeLocalStore(store);
  return store.users[idx];
}

export async function createPasswordResetRecord(input: {
  userId: string;
  email: string;
  tokenHash: string;
  expiresAt: string;
}): Promise<void> {
  const cleanEmail = input.email.trim().toLowerCase();
  const now = new Date().toISOString();
  const id = `rst_${crypto.randomUUID()}`;

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    // Invalidate prior unused reset requests for this user
    await executeD1Query(
      'UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL',
      [now, input.userId]
    );
    await executeD1Query(
      `INSERT INTO password_resets (id, user_id, email, token_hash, attempts, expires_at, used_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, input.userId, cleanEmail, input.tokenHash, 0, input.expiresAt, null, now]
    );
    return;
  }

  const store = readLocalStore();
  const list = store.passwordResets ?? [];
  store.passwordResets = [
    {
      id,
      userId: input.userId,
      email: cleanEmail,
      tokenHash: input.tokenHash,
      attempts: 0,
      expiresAt: input.expiresAt,
      usedAt: null,
      createdAt: now,
    },
    ...list.map((r) => (r.userId === input.userId && !r.usedAt ? { ...r, usedAt: now } : r)),
  ].slice(0, 200);
  writeLocalStore(store);
}

export async function verifyAndConsumePasswordReset(input: {
  email: string;
  tokenHash: string;
  newPasswordHash: string;
}): Promise<{ ok: boolean; reason?: string; user?: StoredUserRecord }> {
  const cleanEmail = input.email.trim().toLowerCase();
  const nowIso = new Date().toISOString();

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<{
      id: string;
      user_id: string;
      token_hash: string;
      attempts: number;
      expires_at: string;
      used_at: string | null;
    }>(
      `SELECT id, user_id, token_hash, attempts, expires_at, used_at
       FROM password_resets
       WHERE email = ? AND used_at IS NULL
       ORDER BY created_at DESC LIMIT 1`,
      [cleanEmail]
    );

    const active = rows[0];
    if (!active) {
      return { ok: false, reason: 'Kode reset tidak ditemukan atau sudah digunakan.' };
    }
    if (active.expires_at <= nowIso) {
      await executeD1Query('UPDATE password_resets SET used_at = ? WHERE id = ?', [
        nowIso,
        active.id,
      ]);
      return { ok: false, reason: 'Kode reset sudah kedaluwarsa. Minta kode baru.' };
    }
    if (active.attempts >= 5) {
      await executeD1Query('UPDATE password_resets SET used_at = ? WHERE id = ?', [
        nowIso,
        active.id,
      ]);
      return { ok: false, reason: 'Terlalu banyak percobaan salah. Minta kode reset baru.' };
    }

    const expectedBuf = Buffer.from(active.token_hash, 'utf8');
    const actualBuf = Buffer.from(input.tokenHash, 'utf8');
    const matched =
      expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!matched) {
      const nextAttempts = active.attempts + 1;
      await executeD1Query(
        'UPDATE password_resets SET attempts = ?, used_at = CASE WHEN ? >= 5 THEN ? ELSE NULL END WHERE id = ?',
        [nextAttempts, nextAttempts, nowIso, active.id]
      );
      return { ok: false, reason: 'Kode reset tidak cocok.' };
    }

    await executeD1Query('UPDATE password_resets SET used_at = ? WHERE id = ?', [
      nowIso,
      active.id,
    ]);
    const updatedUser = await updateUserPasswordHash(active.user_id, input.newPasswordHash);
    if (!updatedUser) {
      return { ok: false, reason: 'Akun pengguna tidak ditemukan.' };
    }
    return { ok: true, user: updatedUser };
  }

  const store = readLocalStore();
  const list = store.passwordResets ?? [];
  const idx = list.findIndex((r) => r.email.toLowerCase() === cleanEmail && !r.usedAt);
  if (idx < 0) {
    return { ok: false, reason: 'Kode reset tidak ditemukan atau sudah digunakan.' };
  }
  const active = list[idx];
  if (active.expiresAt <= nowIso) {
    list[idx] = { ...active, usedAt: nowIso };
    store.passwordResets = list;
    writeLocalStore(store);
    return { ok: false, reason: 'Kode reset sudah kedaluwarsa. Minta kode baru.' };
  }
  if (active.attempts >= 5) {
    list[idx] = { ...active, usedAt: nowIso };
    store.passwordResets = list;
    writeLocalStore(store);
    return { ok: false, reason: 'Terlalu banyak percobaan salah. Minta kode reset baru.' };
  }

  const expectedBuf = Buffer.from(active.tokenHash, 'utf8');
  const actualBuf = Buffer.from(input.tokenHash, 'utf8');
  const matched =
    expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

  if (!matched) {
    const nextAttempts = active.attempts + 1;
    list[idx] = {
      ...active,
      attempts: nextAttempts,
      usedAt: nextAttempts >= 5 ? nowIso : null,
    };
    store.passwordResets = list;
    writeLocalStore(store);
    return { ok: false, reason: 'Kode reset tidak cocok.' };
  }

  list[idx] = { ...active, usedAt: nowIso };
  store.passwordResets = list;
  writeLocalStore(store);
  const updatedUser = await updateUserPasswordHash(active.userId, input.newPasswordHash);
  if (!updatedUser) {
    return { ok: false, reason: 'Akun pengguna tidak ditemukan.' };
  }
  return { ok: true, user: updatedUser };
}

let cachedSiteSettings: SiteSettingsRecord | null = null;
let cachedSiteSettingsAt = 0;
const SITE_SETTINGS_CACHE_TTL_MS = 30_000;

export async function getSiteSettings(): Promise<SiteSettingsRecord> {
  if (
    cachedSiteSettings &&
    Date.now() - cachedSiteSettingsAt < SITE_SETTINGS_CACHE_TTL_MS
  ) {
    return cachedSiteSettings;
  }

  let loaded: SiteSettingsRecord = { ...DEFAULT_SITE_SETTINGS };

  if (isCloudflareD1Configured()) {
    try {
      await ensureD1Schema();
      const rows = await executeD1Query<{
        settings_json: string;
        updated_by: string | null;
        updated_at: string;
      }>(
        'SELECT settings_json, updated_by, updated_at FROM site_settings WHERE id = ? LIMIT 1',
        ['default']
      );
      if (rows[0]?.settings_json) {
        const parsed = JSON.parse(rows[0].settings_json) as Partial<SiteSettingsRecord>;
        const featureAccess = sanitizeFeatureAccessMap(parsed.featureAccess);
        loaded = {
          ...DEFAULT_SITE_SETTINGS,
          ...parsed,
          featureAccess,
          featureLoginRequired: sanitizeFeatureLoginMap(parsed.featureLoginRequired),
          menuLoginRequired: sanitizeMenuLoginMap(parsed.menuLoginRequired),
          premiumPackages: sanitizePremiumPackages(parsed.premiumPackages, featureAccess),
          updatedBy: rows[0].updated_by ?? parsed.updatedBy ?? null,
          updatedAt: rows[0].updated_at ?? parsed.updatedAt ?? DEFAULT_SITE_SETTINGS.updatedAt,
        };
      }
    } catch {
      // Fall back cleanly to defaults if D1 settings haven't been initialized yet
      return DEFAULT_SITE_SETTINGS;
    }
  } else {
    const store = readLocalStore();
    if (store.siteSettings) {
      const featureAccess = sanitizeFeatureAccessMap(store.siteSettings.featureAccess);
      loaded = {
        ...DEFAULT_SITE_SETTINGS,
        ...store.siteSettings,
        featureAccess,
        featureLoginRequired: sanitizeFeatureLoginMap(store.siteSettings.featureLoginRequired),
        menuLoginRequired: sanitizeMenuLoginMap(store.siteSettings.menuLoginRequired),
        premiumPackages: sanitizePremiumPackages(store.siteSettings.premiumPackages, featureAccess),
      };
    }
  }

  cachedSiteSettings = loaded;
  cachedSiteSettingsAt = Date.now();
  return loaded;
}

export async function saveSiteSettings(
  next: SiteSettingsRecord
): Promise<SiteSettingsRecord> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      `INSERT OR REPLACE INTO site_settings (id, settings_json, updated_by, updated_at)
       VALUES (?, ?, ?, ?)`,
      ['default', JSON.stringify(next), next.updatedBy, next.updatedAt]
    );
  } else {
    const store = readLocalStore();
    store.siteSettings = next;
    writeLocalStore(store);
  }

  cachedSiteSettings = next;
  cachedSiteSettingsAt = Date.now();
  return next;
}

interface D1NotificationRow {
  id: string;
  user_id: string;
  title: string;
  message: string;
  tone: string;
  category: string;
  is_read: number;
  created_at: string;
}

function mapD1Notification(row: D1NotificationRow): StoredNotificationRecord {
  const tone = row.tone === 'success' || row.tone === 'error' ? row.tone : 'info';
  const category =
    row.category === 'export' ||
    row.category === 'scanner' ||
    row.category === 'dynamic' ||
    row.category === 'account'
      ? row.category
      : 'system';
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    message: row.message,
    tone,
    category,
    read: Boolean(row.is_read),
    createdAt: row.created_at,
  };
}

export async function listUserNotifications(
  userId: string,
  limit = 40
): Promise<StoredNotificationRecord[]> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1NotificationRow>(
      `SELECT id, user_id, title, message, tone, category, is_read, created_at
       FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
      [userId, limit]
    );
    return rows.map(mapD1Notification);
  }

  const store = readLocalStore();
  return store.notifications
    .filter((n) => n.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

export async function createUserNotification(
  userId: string,
  input: {
    title: string;
    message: string;
    tone: 'success' | 'error' | 'info';
    category: 'export' | 'scanner' | 'dynamic' | 'account' | 'system';
  }
): Promise<StoredNotificationRecord> {
  const record: StoredNotificationRecord = {
    id: `ntf_${crypto.randomUUID()}`,
    userId,
    title: input.title.trim().slice(0, 80),
    message: input.message.trim().slice(0, 260),
    tone: input.tone,
    category: input.category,
    read: false,
    createdAt: new Date().toISOString(),
  };

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      `INSERT INTO notifications (id, user_id, title, message, tone, category, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        record.userId,
        record.title,
        record.message,
        record.tone,
        record.category,
        0,
        record.createdAt,
      ]
    );
    return record;
  }

  const store = readLocalStore();
  store.notifications.unshift(record);
  // Cap per-user history to 80 entries
  const userNotifs = store.notifications.filter((n) => n.userId === userId);
  if (userNotifs.length > 80) {
    const keepIds = new Set(userNotifs.slice(0, 80).map((n) => n.id));
    store.notifications = store.notifications.filter(
      (n) => n.userId !== userId || keepIds.has(n.id)
    );
  }
  writeLocalStore(store);
  return record;
}

export async function markUserNotificationRead(
  userId: string,
  notificationId: string
): Promise<void> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?',
      [notificationId, userId]
    );
    return;
  }

  const store = readLocalStore();
  store.notifications = store.notifications.map((n) =>
    n.id === notificationId && n.userId === userId ? { ...n, read: true } : n
  );
  writeLocalStore(store);
}

export async function markAllUserNotificationsRead(userId: string): Promise<void> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0',
      [userId]
    );
    return;
  }

  const store = readLocalStore();
  store.notifications = store.notifications.map((n) =>
    n.userId === userId ? { ...n, read: true } : n
  );
  writeLocalStore(store);
}

export async function clearUserNotifications(userId: string): Promise<void> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query('DELETE FROM notifications WHERE user_id = ?', [userId]);
    return;
  }

  const store = readLocalStore();
  store.notifications = store.notifications.filter((n) => n.userId !== userId);
  writeLocalStore(store);
}

export async function listUserSavedBarcodes(userId: string): Promise<StoredBarcodeRecord[]> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<{
      id: string;
      user_id: string;
      label: string;
      config_json: string;
      created_at: string;
    }>(
      `SELECT id, user_id, label, config_json, created_at
       FROM saved_barcodes WHERE user_id = ? ORDER BY created_at DESC LIMIT 60`,
      [userId]
    );
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      label: r.label,
      configJson: r.config_json,
      createdAt: r.created_at,
    }));
  }

  const store = readLocalStore();
  return store.savedBarcodes
    .filter((b) => b.userId === userId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 60);
}

export async function saveUserBarcode(
  userId: string,
  item: { id: string; label: string; configJson: string; createdAt: string }
): Promise<StoredBarcodeRecord> {
  const record: StoredBarcodeRecord = {
    id: item.id,
    userId,
    label: item.label.slice(0, 80),
    configJson: item.configJson,
    createdAt: item.createdAt,
  };

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      `INSERT OR REPLACE INTO saved_barcodes (id, user_id, label, config_json, created_at)
       VALUES (?, ?, ?, ?, ?)`,
      [record.id, record.userId, record.label, record.configJson, record.createdAt]
    );
    return record;
  }

  const store = readLocalStore();
  store.savedBarcodes = [
    record,
    ...store.savedBarcodes.filter((b) => !(b.id === record.id && b.userId === userId)),
  ].slice(0, 200);
  writeLocalStore(store);
  return record;
}

export async function deleteUserBarcode(userId: string, id: string): Promise<void> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query('DELETE FROM saved_barcodes WHERE id = ? AND user_id = ?', [
      id,
      userId,
    ]);
    return;
  }

  const store = readLocalStore();
  store.savedBarcodes = store.savedBarcodes.filter(
    (b) => !(b.userId === userId && b.id === id)
  );
  writeLocalStore(store);
}

export async function clearUserBarcodes(userId: string): Promise<void> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query('DELETE FROM saved_barcodes WHERE user_id = ?', [userId]);
    return;
  }

  const store = readLocalStore();
  store.savedBarcodes = store.savedBarcodes.filter((b) => b.userId !== userId);
  writeLocalStore(store);
}

// ---------------------------------------------------------------------------
// PDF FILE STORAGE (Static & Dynamic QR PDF Hosting)
// ---------------------------------------------------------------------------

export function isValidPdfFileId(id: string): boolean {
  return PDF_ID_REGEX.test(id);
}

export function sanitizePdfFilename(raw: string): string {
  const base = raw
    .replace(/[\r\n\t\u0000-\u001F\u007F]/g, '')
    .replace(/[\\/"<>|:*?]/g, '_')
    .trim();
  const clean = base.slice(0, 116) || 'dokumen';
  return clean.toLowerCase().endsWith('.pdf') ? clean : `${clean}.pdf`;
}

export async function savePdfFile(input: {
  userId: string | null;
  filename: string;
  bytes: Buffer;
}): Promise<StoredPdfFileRecord> {
  const id = `pdf_${crypto.randomBytes(12).toString('hex')}`;
  const filename = sanitizePdfFilename(input.filename);
  const now = new Date().toISOString();
  const sizeBytes = input.bytes.length;

  const record: StoredPdfFileRecord = {
    id,
    userId: input.userId,
    filename,
    mimeType: 'application/pdf',
    sizeBytes,
    createdAt: now,
  };

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const totalChunks = Math.max(1, Math.ceil(sizeBytes / PDF_D1_CHUNK_BYTES));
    await executeD1Query(
      `INSERT INTO pdf_files (id, user_id, filename, mime_type, size_bytes, chunk_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [record.id, record.userId, record.filename, record.mimeType, record.sizeBytes, totalChunks, record.createdAt]
    );
    for (let i = 0; i < totalChunks; i++) {
      const slice = input.bytes.subarray(i * PDF_D1_CHUNK_BYTES, (i + 1) * PDF_D1_CHUNK_BYTES);
      await executeD1Query(
        `INSERT INTO pdf_file_chunks (file_id, chunk_index, data_base64)
         VALUES (?, ?, ?)`,
        [record.id, i, slice.toString('base64')]
      );
    }
    return record;
  }

  if (!fs.existsSync(LOCAL_PDF_DIR)) {
    fs.mkdirSync(LOCAL_PDF_DIR, { recursive: true, mode: 0o700 });
  }
  const resolvedPath = path.resolve(LOCAL_PDF_DIR, `${id}.pdf`);
  if (!resolvedPath.startsWith(LOCAL_PDF_DIR + path.sep)) {
    throw new Error('Path berkas PDF tidak valid.');
  }
  fs.writeFileSync(resolvedPath, input.bytes, { mode: 0o600 });

  const store = readLocalStore();
  const list = store.pdfFiles ?? [];
  list.unshift(record);
  store.pdfFiles = list.slice(0, 500);
  writeLocalStore(store);
  return record;
}

export async function getPdfFileById(
  id: string
): Promise<{ record: StoredPdfFileRecord; bytes: Buffer } | null> {
  if (!isValidPdfFileId(id)) return null;

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const metaRows = await executeD1Query<{
      id: string;
      user_id: string | null;
      filename: string;
      mime_type: string;
      size_bytes: number;
      created_at: string;
    }>(
      'SELECT id, user_id, filename, mime_type, size_bytes, created_at FROM pdf_files WHERE id = ? LIMIT 1',
      [id]
    );
    const meta = metaRows[0];
    if (!meta) return null;

    const chunkRows = await executeD1Query<{ chunk_index: number; data_base64: string }>(
      'SELECT chunk_index, data_base64 FROM pdf_file_chunks WHERE file_id = ? ORDER BY chunk_index ASC',
      [id]
    );
    if (chunkRows.length === 0) return null;

    const buffers = chunkRows.map((row) => Buffer.from(row.data_base64, 'base64'));
    return {
      record: {
        id: meta.id,
        userId: meta.user_id,
        filename: meta.filename,
        mimeType: meta.mime_type || 'application/pdf',
        sizeBytes: Number(meta.size_bytes) || 0,
        createdAt: meta.created_at,
      },
      bytes: Buffer.concat(buffers),
    };
  }

  const store = readLocalStore();
  const meta = (store.pdfFiles ?? []).find((item) => item.id === id);
  if (!meta) return null;

  const resolvedPath = path.resolve(LOCAL_PDF_DIR, `${id}.pdf`);
  if (!resolvedPath.startsWith(LOCAL_PDF_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    return null;
  }
  const bytes = fs.readFileSync(resolvedPath);
  return { record: meta, bytes };
}

// ---------------------------------------------------------------------------
// DYNAMIC QR LINKS (Creator-Owned + Scan & View Tracking)
// ---------------------------------------------------------------------------

interface D1DynamicLinkRow {
  id: string;
  user_id: string;
  slug: string;
  title: string;
  content_type: string | null;
  target_url: string;
  pdf_file_id: string | null;
  pdf_file_name: string | null;
  pdf_file_size: number | null;
  bio_json: string | null;
  password_hash: string | null;
  expires_at: string | null;
  max_scans: number | null;
  note: string | null;
  active: number;
  scan_count: number | null;
  view_count: number | null;
  created_at: string;
  updated_at: string;
  last_scanned_at: string | null;
  last_viewed_at: string | null;
}

interface D1DynamicEventRow {
  id: string;
  link_id: string;
  event_type: string;
  device_type: string;
  os: string;
  browser: string;
  created_at: string;
}

const DYNAMIC_LINK_COLUMNS = `id, user_id, slug, title, content_type, target_url, pdf_file_id, pdf_file_name, pdf_file_size,
  bio_json, password_hash, expires_at, max_scans, note, active, scan_count, view_count, created_at, updated_at, last_scanned_at, last_viewed_at`;

function normalizeContentType(raw: string | null | undefined): DynamicContentType {
  if (raw === 'pdf' || raw === 'bio') return raw;
  return 'url';
}

function normalizeDynamicRecord(
  row: Partial<StoredDynamicLinkRecord> & { id: string; userId: string; slug: string }
): StoredDynamicLinkRecord {
  return {
    id: row.id,
    userId: row.userId,
    slug: row.slug,
    title: row.title || `Tautan ${row.slug}`,
    contentType: normalizeContentType(row.contentType),
    targetUrl: row.targetUrl || '',
    pdfFileId: row.pdfFileId ?? null,
    pdfFileName: row.pdfFileName ?? null,
    pdfFileSize: typeof row.pdfFileSize === 'number' ? row.pdfFileSize : null,
    bioJson: typeof row.bioJson === 'string' ? row.bioJson : null,
    passwordHash: typeof row.passwordHash === 'string' ? row.passwordHash : null,
    expiresAt: typeof row.expiresAt === 'string' ? row.expiresAt : null,
    maxScans: typeof row.maxScans === 'number' && row.maxScans > 0 ? row.maxScans : null,
    note: row.note ?? '',
    active: row.active !== false,
    scanCount: Number(row.scanCount) || 0,
    viewCount: Number(row.viewCount) || 0,
    createdAt: row.createdAt || new Date().toISOString(),
    updatedAt: row.updatedAt || new Date().toISOString(),
    lastScannedAt: row.lastScannedAt ?? null,
    lastViewedAt: row.lastViewedAt ?? null,
  };
}

function mapD1DynamicLink(row: D1DynamicLinkRow): StoredDynamicLinkRecord {
  return {
    id: row.id,
    userId: row.user_id,
    slug: row.slug,
    title: row.title,
    contentType: normalizeContentType(row.content_type),
    targetUrl: row.target_url,
    pdfFileId: row.pdf_file_id ?? null,
    pdfFileName: row.pdf_file_name ?? null,
    pdfFileSize: row.pdf_file_size != null ? Number(row.pdf_file_size) : null,
    bioJson: row.bio_json ?? null,
    passwordHash: row.password_hash ?? null,
    expiresAt: row.expires_at ?? null,
    maxScans: row.max_scans != null && Number(row.max_scans) > 0 ? Number(row.max_scans) : null,
    note: row.note ?? '',
    active: Boolean(row.active),
    scanCount: Number(row.scan_count) || 0,
    viewCount: Number(row.view_count) || 0,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastScannedAt: row.last_scanned_at ?? null,
    lastViewedAt: row.last_viewed_at ?? null,
  };
}

export async function listUserDynamicLinks(userId: string): Promise<StoredDynamicLinkRecord[]> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1DynamicLinkRow>(
      `SELECT ${DYNAMIC_LINK_COLUMNS}
       FROM dynamic_links
       WHERE user_id = ?
       ORDER BY updated_at DESC
       LIMIT 100`,
      [userId]
    );
    return rows.map(mapD1DynamicLink);
  }

  const store = readLocalStore();
  return store.dynamicLinks
    .filter((item) => item.userId === userId)
    .map((item) => normalizeDynamicRecord(item))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 100);
}

export async function findDynamicLinkBySlug(slug: string): Promise<StoredDynamicLinkRecord | null> {
  const clean = slug.trim().toLowerCase();
  if (!clean) return null;

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1DynamicLinkRow>(
      `SELECT ${DYNAMIC_LINK_COLUMNS}
       FROM dynamic_links
       WHERE LOWER(slug) = ?
       LIMIT 1`,
      [clean]
    );
    return rows[0] ? mapD1DynamicLink(rows[0]) : null;
  }

  const store = readLocalStore();
  const match = store.dynamicLinks.find((item) => item.slug.toLowerCase() === clean);
  return match ? normalizeDynamicRecord(match) : null;
}

export async function findDynamicLinkById(id: string): Promise<StoredDynamicLinkRecord | null> {
  const clean = id.trim();
  if (!clean) return null;

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1DynamicLinkRow>(
      `SELECT ${DYNAMIC_LINK_COLUMNS}
       FROM dynamic_links
       WHERE id = ?
       LIMIT 1`,
      [clean]
    );
    return rows[0] ? mapD1DynamicLink(rows[0]) : null;
  }

  const store = readLocalStore();
  const match = store.dynamicLinks.find((item) => item.id === clean);
  return match ? normalizeDynamicRecord(match) : null;
}

export async function upsertUserDynamicLink(
  userId: string,
  input: {
    slug: string;
    title: string;
    contentType: DynamicContentType;
    targetUrl: string;
    pdfFileId: string | null;
    pdfFileName: string | null;
    pdfFileSize: number | null;
    bioJson: string | null;
    passwordHash?: string | null;
    expiresAt: string | null;
    maxScans: number | null;
    note: string;
    active?: boolean;
  }
): Promise<{ ok: true; record: StoredDynamicLinkRecord } | { ok: false; reason: string; status: number }> {
  const cleanSlug = input.slug.trim().toLowerCase();
  const now = new Date().toISOString();

  const existing = await findDynamicLinkBySlug(cleanSlug);
  if (existing && existing.userId !== userId) {
    return {
      ok: false,
      status: 409,
      reason: 'Slug ini sudah dipakai oleh pembuat lain. Gunakan nama slug yang berbeda.',
    };
  }

  if (existing) {
    const nextPasswordHash =
      input.passwordHash === undefined ? existing.passwordHash : input.passwordHash;
    const updated: StoredDynamicLinkRecord = {
      ...existing,
      title: input.title,
      contentType: input.contentType,
      targetUrl: input.targetUrl,
      pdfFileId: input.pdfFileId,
      pdfFileName: input.pdfFileName,
      pdfFileSize: input.pdfFileSize,
      bioJson: input.bioJson,
      passwordHash: nextPasswordHash,
      expiresAt: input.expiresAt,
      maxScans: input.maxScans,
      note: input.note,
      active: input.active ?? existing.active,
      updatedAt: now,
    };

    if (isCloudflareD1Configured()) {
      await ensureD1Schema();
      await executeD1Query(
        `UPDATE dynamic_links
         SET title = ?, content_type = ?, target_url = ?, pdf_file_id = ?, pdf_file_name = ?, pdf_file_size = ?,
             bio_json = ?, password_hash = ?, expires_at = ?, max_scans = ?, note = ?, active = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`,
        [
          updated.title,
          updated.contentType,
          updated.targetUrl,
          updated.pdfFileId,
          updated.pdfFileName,
          updated.pdfFileSize,
          updated.bioJson,
          updated.passwordHash,
          updated.expiresAt,
          updated.maxScans,
          updated.note,
          updated.active ? 1 : 0,
          updated.updatedAt,
          updated.id,
          userId,
        ]
      );
      return { ok: true, record: updated };
    }

    const store = readLocalStore();
    store.dynamicLinks = store.dynamicLinks.map((item) =>
      item.id === updated.id && item.userId === userId ? updated : item
    );
    writeLocalStore(store);
    return { ok: true, record: updated };
  }

  const created: StoredDynamicLinkRecord = {
    id: `dyn_${crypto.randomUUID()}`,
    userId,
    slug: cleanSlug,
    title: input.title,
    contentType: input.contentType,
    targetUrl: input.targetUrl,
    pdfFileId: input.pdfFileId,
    pdfFileName: input.pdfFileName,
    pdfFileSize: input.pdfFileSize,
    bioJson: input.bioJson,
    passwordHash: input.passwordHash ?? null,
    expiresAt: input.expiresAt,
    maxScans: input.maxScans,
    note: input.note,
    active: input.active ?? true,
    scanCount: 0,
    viewCount: 0,
    createdAt: now,
    updatedAt: now,
    lastScannedAt: null,
    lastViewedAt: null,
  };

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      `INSERT INTO dynamic_links
        (id, user_id, slug, title, content_type, target_url, pdf_file_id, pdf_file_name, pdf_file_size,
         bio_json, password_hash, expires_at, max_scans, note, active, scan_count, view_count, created_at, updated_at, last_scanned_at, last_viewed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, NULL, NULL)`,
      [
        created.id,
        created.userId,
        created.slug,
        created.title,
        created.contentType,
        created.targetUrl,
        created.pdfFileId,
        created.pdfFileName,
        created.pdfFileSize,
        created.bioJson,
        created.passwordHash,
        created.expiresAt,
        created.maxScans,
        created.note,
        created.active ? 1 : 0,
        created.createdAt,
        created.updatedAt,
      ]
    );
    return { ok: true, record: created };
  }

  const store = readLocalStore();
  store.dynamicLinks.unshift(created);
  writeLocalStore(store);
  return { ok: true, record: created };
}

export async function toggleUserDynamicLinkActive(
  userId: string,
  slug: string
): Promise<StoredDynamicLinkRecord | null> {
  const clean = slug.trim().toLowerCase();
  const existing = await findDynamicLinkBySlug(clean);
  if (!existing || existing.userId !== userId) return null;

  const nextActive = !existing.active;
  const now = new Date().toISOString();
  const updated: StoredDynamicLinkRecord = {
    ...existing,
    active: nextActive,
    updatedAt: now,
  };

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      'UPDATE dynamic_links SET active = ?, updated_at = ? WHERE id = ? AND user_id = ?',
      [nextActive ? 1 : 0, now, existing.id, userId]
    );
    return updated;
  }

  const store = readLocalStore();
  store.dynamicLinks = store.dynamicLinks.map((item) =>
    item.id === existing.id && item.userId === userId ? updated : item
  );
  writeLocalStore(store);
  return updated;
}

export async function deleteUserDynamicLink(userId: string, id: string): Promise<boolean> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<{ id: string }>(
      'SELECT id FROM dynamic_links WHERE id = ? AND user_id = ? LIMIT 1',
      [id, userId]
    );
    if (!rows[0]) return false;
    await executeD1Query('DELETE FROM dynamic_link_events WHERE link_id = ?', [id]);
    await executeD1Query('DELETE FROM dynamic_links WHERE id = ? AND user_id = ?', [id, userId]);
    return true;
  }

  const store = readLocalStore();
  const before = store.dynamicLinks.length;
  store.dynamicLinks = store.dynamicLinks.filter(
    (item) => !(item.id === id && item.userId === userId)
  );
  if (store.dynamicLinks.length === before) return false;
  if (Array.isArray(store.dynamicLinkEvents)) {
    store.dynamicLinkEvents = store.dynamicLinkEvents.filter((ev) => ev.linkId !== id);
  }
  writeLocalStore(store);
  return true;
}

export async function trackDynamicLinkEvent(
  slug: string,
  event: 'scan' | 'view',
  meta?: { deviceType: 'mobile' | 'tablet' | 'desktop'; os: string; browser: string }
): Promise<StoredDynamicLinkRecord | null> {
  const clean = slug.trim().toLowerCase();
  const existing = await findDynamicLinkBySlug(clean);
  if (!existing) return null;

  const availability = evaluateDynamicLinkAvailability(existing);
  if (!availability.available) {
    // Allow 'view' right after the final scan reached maxScans? No, only block if paused or expired, or if scan exceeds maxScans
    if (availability.unavailableReason === 'paused' || availability.unavailableReason === 'expired') {
      return null;
    }
    if (event === 'scan' && availability.unavailableReason === 'limit_reached') {
      return null;
    }
  }

  const now = new Date().toISOString();
  const eventRecord: DynamicLinkEventRecord = {
    id: `ev_${crypto.randomUUID()}`,
    linkId: existing.id,
    eventType: event,
    deviceType: meta?.deviceType ?? 'desktop',
    os: meta?.os ?? 'Lainnya',
    browser: meta?.browser ?? 'Lainnya',
    createdAt: now,
  };

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      `INSERT INTO dynamic_link_events (id, link_id, event_type, device_type, os, browser, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        eventRecord.id,
        eventRecord.linkId,
        eventRecord.eventType,
        eventRecord.deviceType,
        eventRecord.os,
        eventRecord.browser,
        eventRecord.createdAt,
      ]
    );
    if (event === 'scan') {
      await executeD1Query(
        'UPDATE dynamic_links SET scan_count = COALESCE(scan_count, 0) + 1, last_scanned_at = ? WHERE id = ?',
        [now, existing.id]
      );
      return {
        ...existing,
        scanCount: existing.scanCount + 1,
        lastScannedAt: now,
      };
    }
    await executeD1Query(
      'UPDATE dynamic_links SET view_count = COALESCE(view_count, 0) + 1, last_viewed_at = ? WHERE id = ?',
      [now, existing.id]
    );
    return {
      ...existing,
      viewCount: existing.viewCount + 1,
      lastViewedAt: now,
    };
  }

  const store = readLocalStore();
  let updatedRecord: StoredDynamicLinkRecord | null = null;
  store.dynamicLinks = store.dynamicLinks.map((raw) => {
    const item = normalizeDynamicRecord(raw);
    if (item.id !== existing.id) return item;
    updatedRecord =
      event === 'scan'
        ? { ...item, scanCount: item.scanCount + 1, lastScannedAt: now }
        : { ...item, viewCount: item.viewCount + 1, lastViewedAt: now };
    return updatedRecord;
  });
  if (updatedRecord) {
    const events = Array.isArray(store.dynamicLinkEvents) ? store.dynamicLinkEvents : [];
    events.unshift(eventRecord);
    store.dynamicLinkEvents = events.slice(0, 5000);
    writeLocalStore(store);
  }
  return updatedRecord;
}

export async function listDynamicLinkEvents(
  linkId: string,
  days = 30
): Promise<DynamicLinkEventRecord[]> {
  const cutoffIso = new Date(Date.now() - Math.max(1, days) * 86_400_000).toISOString();
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1DynamicEventRow>(
      `SELECT id, link_id, event_type, device_type, os, browser, created_at
       FROM dynamic_link_events
       WHERE link_id = ? AND created_at >= ?
       ORDER BY created_at DESC
       LIMIT 3000`,
      [linkId, cutoffIso]
    );
    return rows.map((row) => ({
      id: row.id,
      linkId: row.link_id,
      eventType: row.event_type === 'view' ? 'view' : 'scan',
      deviceType:
        row.device_type === 'mobile' || row.device_type === 'tablet'
          ? row.device_type
          : 'desktop',
      os: row.os || 'Lainnya',
      browser: row.browser || 'Lainnya',
      createdAt: row.created_at,
    }));
  }

  const store = readLocalStore();
  const events = Array.isArray(store.dynamicLinkEvents) ? store.dynamicLinkEvents : [];
  return events
    .filter((ev) => ev.linkId === linkId && ev.createdAt >= cutoffIso)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 3000);
}

export async function listUserDynamicLinkEvents(
  userId: string,
  days = 30,
  linkId?: string | null,
  range?: { startIso: string; endIso: string }
): Promise<DynamicLinkEventRecord[]> {
  const startIso =
    range?.startIso ?? new Date(Date.now() - Math.max(1, days) * 86_400_000).toISOString();
  const endIso = range?.endIso ?? new Date().toISOString();

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const sql = linkId
      ? `SELECT e.id, e.link_id, e.event_type, e.device_type, e.os, e.browser, e.created_at
         FROM dynamic_link_events e
         INNER JOIN dynamic_links l ON l.id = e.link_id
         WHERE l.user_id = ? AND e.link_id = ? AND e.created_at >= ? AND e.created_at <= ?
         ORDER BY e.created_at DESC
         LIMIT 5000`
      : `SELECT e.id, e.link_id, e.event_type, e.device_type, e.os, e.browser, e.created_at
         FROM dynamic_link_events e
         INNER JOIN dynamic_links l ON l.id = e.link_id
         WHERE l.user_id = ? AND e.created_at >= ? AND e.created_at <= ?
         ORDER BY e.created_at DESC
         LIMIT 5000`;
    const params = linkId ? [userId, linkId, startIso, endIso] : [userId, startIso, endIso];
    const rows = await executeD1Query<D1DynamicEventRow>(sql, params);
    return rows.map((row) => ({
      id: row.id,
      linkId: row.link_id,
      eventType: row.event_type === 'view' ? 'view' : 'scan',
      deviceType:
        row.device_type === 'mobile' || row.device_type === 'tablet'
          ? row.device_type
          : 'desktop',
      os: row.os || 'Lainnya',
      browser: row.browser || 'Lainnya',
      createdAt: row.created_at,
    }));
  }

  const store = readLocalStore();
  const ownedIds = new Set(
    store.dynamicLinks.filter((l) => l.userId === userId).map((l) => l.id)
  );
  if (linkId && !ownedIds.has(linkId)) return [];
  const events = Array.isArray(store.dynamicLinkEvents) ? store.dynamicLinkEvents : [];
  return events
    .filter((ev) => {
      if (linkId ? ev.linkId !== linkId : !ownedIds.has(ev.linkId)) return false;
      return ev.createdAt >= startIso && ev.createdAt <= endIso;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 5000);
}

// ---------------------------------------------------------------------------
// DEVELOPER API KEYS STORAGE (SHA-256 HASHED)
// ---------------------------------------------------------------------------

let cachedD1SealSecret: string | null = null;

export async function getApiKeySealSecret(): Promise<string> {
  const fromEnv = (process.env['SESSION_SECRET'] || '').trim();
  if (fromEnv.length >= 16) return fromEnv;
  if (isCloudflareD1Configured()) {
    if (cachedD1SealSecret) return cachedD1SealSecret;
    await ensureD1Schema();
    const rows = await executeD1Query<{ settings_json: string }>(
      'SELECT settings_json FROM site_settings WHERE id = ? LIMIT 1',
      ['__session_secret']
    );
    if (rows[0]?.settings_json) {
      cachedD1SealSecret = rows[0].settings_json;
      return cachedD1SealSecret;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    await executeD1Query(
      `INSERT OR IGNORE INTO site_settings (id, settings_json, updated_by, updated_at)
       VALUES (?, ?, ?, ?)`,
      ['__session_secret', generated, 'system', new Date().toISOString()]
    );
    const verifyRows = await executeD1Query<{ settings_json: string }>(
      'SELECT settings_json FROM site_settings WHERE id = ? LIMIT 1',
      ['__session_secret']
    );
    cachedD1SealSecret = verifyRows[0]?.settings_json || generated;
    return cachedD1SealSecret;
  }
  return getSessionSigningSecret();
}

interface D1ApiKeyRow {
  id: string;
  user_id: string;
  name: string;
  key_prefix: string;
  key_hash: string;
  encrypted_secret?: string | null;
  request_count: number | null;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

function mapD1ApiKey(row: D1ApiKeyRow): StoredApiKeyRecord {
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    keyPrefix: row.key_prefix,
    keyHash: row.key_hash,
    encryptedSecret: row.encrypted_secret ?? null,
    requestCount: Number(row.request_count) || 0,
    lastUsedAt: row.last_used_at ?? null,
    revokedAt: row.revoked_at ?? null,
    createdAt: row.created_at,
  };
}

export async function listUserApiKeys(userId: string): Promise<StoredApiKeyRecord[]> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1ApiKeyRow>(
      `SELECT id, user_id, name, key_prefix, key_hash, encrypted_secret, request_count, last_used_at, revoked_at, created_at
       FROM api_keys
       WHERE user_id = ? AND revoked_at IS NULL
       ORDER BY created_at DESC
       LIMIT 100`,
      [userId]
    );
    return rows.map(mapD1ApiKey);
  }

  const store = readLocalStore();
  return (store.apiKeys ?? [])
    .filter((k) => k.userId === userId && !k.revokedAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 100);
}

export async function findUserApiKeyById(
  userId: string,
  keyId: string
): Promise<StoredApiKeyRecord | null> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1ApiKeyRow>(
      `SELECT id, user_id, name, key_prefix, key_hash, encrypted_secret, request_count, last_used_at, revoked_at, created_at
       FROM api_keys
       WHERE id = ? AND user_id = ? AND revoked_at IS NULL
       LIMIT 1`,
      [keyId, userId]
    );
    return rows[0] ? mapD1ApiKey(rows[0]) : null;
  }

  const store = readLocalStore();
  const match = (store.apiKeys ?? []).find(
    (k) => k.id === keyId && k.userId === userId && !k.revokedAt
  );
  return match ?? null;
}

export async function createUserApiKey(input: {
  id?: string;
  userId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  encryptedSecret?: string | null;
}): Promise<StoredApiKeyRecord> {
  const record: StoredApiKeyRecord = {
    id: input.id || `apk_${crypto.randomUUID()}`,
    userId: input.userId,
    name: input.name.trim().slice(0, 60) || 'Kunci API GarisKode',
    keyPrefix: input.keyPrefix,
    keyHash: input.keyHash,
    encryptedSecret: input.encryptedSecret ?? null,
    requestCount: 0,
    lastUsedAt: null,
    revokedAt: null,
    createdAt: new Date().toISOString(),
  };

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      `INSERT INTO api_keys (id, user_id, name, key_prefix, key_hash, encrypted_secret, request_count, last_used_at, revoked_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?)`,
      [
        record.id,
        record.userId,
        record.name,
        record.keyPrefix,
        record.keyHash,
        record.encryptedSecret ?? null,
        record.createdAt,
      ]
    );
    return record;
  }

  const store = readLocalStore();
  store.apiKeys = [record, ...(store.apiKeys ?? [])];
  writeLocalStore(store);
  return record;
}

export async function revokeUserApiKey(userId: string, keyId: string): Promise<boolean> {
  const now = new Date().toISOString();
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<{ id: string }>(
      'SELECT id FROM api_keys WHERE id = ? AND user_id = ? AND revoked_at IS NULL LIMIT 1',
      [keyId, userId]
    );
    if (!rows[0]) return false;
    await executeD1Query(
      'UPDATE api_keys SET revoked_at = ? WHERE id = ? AND user_id = ?',
      [now, keyId, userId]
    );
    return true;
  }

  const store = readLocalStore();
  let found = false;
  store.apiKeys = (store.apiKeys ?? []).map((item) => {
    if (item.id === keyId && item.userId === userId && !item.revokedAt) {
      found = true;
      return { ...item, revokedAt: now };
    }
    return item;
  });
  if (found) {
    writeLocalStore(store);
  }
  return found;
}

export async function verifyAndTrackApiKeyByHash(
  keyHash: string
): Promise<{ record: StoredApiKeyRecord; owner: StoredUserRecord | null } | null> {
  const now = new Date().toISOString();
  let matched: StoredApiKeyRecord | null = null;

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1ApiKeyRow>(
      `SELECT id, user_id, name, key_prefix, key_hash, request_count, last_used_at, revoked_at, created_at
       FROM api_keys
       WHERE key_hash = ? AND revoked_at IS NULL
       LIMIT 1`,
      [keyHash]
    );
    if (!rows[0]) return null;
    matched = mapD1ApiKey(rows[0]);
    await executeD1Query(
      'UPDATE api_keys SET request_count = COALESCE(request_count, 0) + 1, last_used_at = ? WHERE id = ?',
      [now, matched.id]
    );
    matched = {
      ...matched,
      requestCount: matched.requestCount + 1,
      lastUsedAt: now,
    };
  } else {
    const store = readLocalStore();
    const list = store.apiKeys ?? [];
    const idx = list.findIndex((k) => k.keyHash === keyHash && !k.revokedAt);
    if (idx < 0) return null;
    const updated: StoredApiKeyRecord = {
      ...list[idx],
      requestCount: (list[idx].requestCount || 0) + 1,
      lastUsedAt: now,
    };
    list[idx] = updated;
    store.apiKeys = list;
    writeLocalStore(store);
    matched = updated;
  }

  const owner = await findUserById(matched.userId);
  return { record: matched, owner };
}

export interface AdminApiKeySummary {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  name: string;
  keyPrefix: string;
  requestCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

export async function listAllActiveApiKeysForAdmin(): Promise<{
  totalActiveKeys: number;
  totalRequests: number;
  keys: AdminApiKeySummary[];
}> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<{
      id: string;
      user_id: string;
      user_email: string | null;
      user_name: string | null;
      name: string;
      key_prefix: string;
      request_count: number | null;
      last_used_at: string | null;
      created_at: string;
    }>(
      `SELECT k.id, k.user_id, u.email AS user_email, u.name AS user_name,
              k.name, k.key_prefix, k.request_count, k.last_used_at, k.created_at
       FROM api_keys k
       LEFT JOIN users u ON u.id = k.user_id
       WHERE k.revoked_at IS NULL
       ORDER BY k.created_at DESC
       LIMIT 200`
    );
    const keys: AdminApiKeySummary[] = rows.map((row) => ({
      id: row.id,
      userId: row.user_id,
      userEmail: row.user_email || '-',
      userName: row.user_name || 'Pengguna',
      name: row.name,
      keyPrefix: row.key_prefix,
      requestCount: Number(row.request_count) || 0,
      lastUsedAt: row.last_used_at ?? null,
      createdAt: row.created_at,
    }));
    const totalRequests = keys.reduce((sum, item) => sum + item.requestCount, 0);
    return { totalActiveKeys: keys.length, totalRequests, keys };
  }

  const store = readLocalStore();
  const userMap = new Map(store.users.map((u) => [u.id, u]));
  const active = (store.apiKeys ?? [])
    .filter((k) => !k.revokedAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 200);
  const keys: AdminApiKeySummary[] = active.map((k) => {
    const owner = userMap.get(k.userId);
    return {
      id: k.id,
      userId: k.userId,
      userEmail: owner?.email || '-',
      userName: owner?.name || 'Pengguna',
      name: k.name,
      keyPrefix: k.keyPrefix,
      requestCount: Number(k.requestCount) || 0,
      lastUsedAt: k.lastUsedAt ?? null,
      createdAt: k.createdAt,
    };
  });
  const totalRequests = keys.reduce((sum, item) => sum + item.requestCount, 0);
  return { totalActiveKeys: keys.length, totalRequests, keys };
}

export async function adminRevokeApiKeyById(keyId: string): Promise<boolean> {
  const now = new Date().toISOString();
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<{ id: string }>(
      'SELECT id FROM api_keys WHERE id = ? AND revoked_at IS NULL LIMIT 1',
      [keyId]
    );
    if (!rows[0]) return false;
    await executeD1Query('UPDATE api_keys SET revoked_at = ? WHERE id = ?', [now, keyId]);
    return true;
  }

  const store = readLocalStore();
  let found = false;
  store.apiKeys = (store.apiKeys ?? []).map((item) => {
    if (item.id === keyId && !item.revokedAt) {
      found = true;
      return { ...item, revokedAt: now };
    }
    return item;
  });
  if (found) {
    writeLocalStore(store);
  }
  return found;
}

// ---------------------------------------------------------------------------
// VOUCHERS & ATOMIC REDEMPTION STORAGE (D1 + LOCAL STORE)
// ---------------------------------------------------------------------------

interface D1VoucherRow {
  id: string;
  code: string;
  reward_type?: string | null;
  discount_value?: number | null;
  applicable_package_ids: string;
  max_uses: number;
  used_count: number;
  expires_at: string | null;
  active: number;
  note: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

interface D1VoucherRedemptionRow {
  id: string;
  voucher_id: string;
  user_id: string;
  user_email: string;
  user_name: string;
  package_id: string;
  package_name: string;
  duration_value: number;
  duration_unit: string;
  reward_type?: string | null;
  discount_value?: number | null;
  original_price_idr?: number | null;
  discount_amount_idr?: number | null;
  final_price_idr?: number | null;
  redeemed_at: string;
}

function mapD1Voucher(row: D1VoucherRow): StoredVoucherRecord {
  const cleanExp = typeof row.expires_at === 'string' ? row.expires_at.trim() : '';
  return {
    id: row.id,
    code: row.code,
    rewardType: normalizeVoucherRewardType(row.reward_type),
    discountValue: Math.max(0, Math.floor(Number(row.discount_value) || 0)),
    applicablePackageIds: parseStoredPackageIdsJson(row.applicable_package_ids),
    maxUses: Math.max(1, Number(row.max_uses) || 1),
    usedCount: Math.max(0, Number(row.used_count) || 0),
    expiresAt: cleanExp || null,
    active: Boolean(row.active),
    note: row.note ?? '',
    createdBy: row.created_by ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapD1VoucherRedemption(row: D1VoucherRedemptionRow): VoucherRedemptionRecord {
  const unit: DurationUnit =
    row.duration_unit === 'days' ||
    row.duration_unit === 'months' ||
    row.duration_unit === 'years'
      ? row.duration_unit
      : 'months';
  return {
    id: row.id,
    voucherId: row.voucher_id,
    userId: row.user_id,
    userEmail: row.user_email,
    userName: row.user_name,
    packageId: row.package_id,
    packageName: row.package_name,
    durationValue: Math.max(1, Number(row.duration_value) || 1),
    durationUnit: unit,
    rewardType: normalizeVoucherRewardType(row.reward_type),
    discountValue: Math.max(0, Math.floor(Number(row.discount_value) || 0)),
    originalPriceIdr: Math.max(0, Math.floor(Number(row.original_price_idr) || 0)),
    discountAmountIdr: Math.max(0, Math.floor(Number(row.discount_amount_idr) || 0)),
    finalPriceIdr: Math.max(0, Math.floor(Number(row.final_price_idr) || 0)),
    redeemedAt: row.redeemed_at,
  };
}

export async function listAllVouchers(): Promise<{
  vouchers: StoredVoucherRecord[];
  redemptionsByVoucherId: Map<string, VoucherRedemptionRecord[]>;
}> {
  const redemptionsByVoucherId = new Map<string, VoucherRedemptionRecord[]>();

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const vRows = await executeD1Query<D1VoucherRow>(
      `SELECT id, code, reward_type, discount_value, applicable_package_ids, max_uses, used_count, expires_at, active, note, created_by, created_at, updated_at
       FROM vouchers
       ORDER BY created_at DESC
       LIMIT 500`
    );
    const rRows = await executeD1Query<D1VoucherRedemptionRow>(
      `SELECT id, voucher_id, user_id, user_email, user_name, package_id, package_name, duration_value, duration_unit, reward_type, discount_value, original_price_idr, discount_amount_idr, final_price_idr, redeemed_at
       FROM voucher_redemptions
       ORDER BY redeemed_at DESC
       LIMIT 2000`
    );
    for (const r of rRows.map(mapD1VoucherRedemption)) {
      const list = redemptionsByVoucherId.get(r.voucherId) ?? [];
      list.push(r);
      redemptionsByVoucherId.set(r.voucherId, list);
    }
    return { vouchers: vRows.map(mapD1Voucher), redemptionsByVoucherId };
  }

  const store = readLocalStore();
  const vouchers = [...(store.vouchers ?? [])]
    .map((v) => ({
      ...v,
      rewardType: normalizeVoucherRewardType(v.rewardType),
      discountValue: Math.max(0, Math.floor(Number(v.discountValue) || 0)),
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const redemptions = [...(store.voucherRedemptions ?? [])]
    .map((r) => ({
      ...r,
      rewardType: normalizeVoucherRewardType(r.rewardType),
      discountValue: Math.max(0, Math.floor(Number(r.discountValue) || 0)),
      originalPriceIdr: Math.max(0, Math.floor(Number(r.originalPriceIdr) || 0)),
      discountAmountIdr: Math.max(0, Math.floor(Number(r.discountAmountIdr) || 0)),
      finalPriceIdr: Math.max(0, Math.floor(Number(r.finalPriceIdr) || 0)),
    }))
    .sort((a, b) => b.redeemedAt.localeCompare(a.redeemedAt));
  for (const r of redemptions) {
    const list = redemptionsByVoucherId.get(r.voucherId) ?? [];
    list.push(r);
    redemptionsByVoucherId.set(r.voucherId, list);
  }
  return { vouchers, redemptionsByVoucherId };
}

export async function findVoucherByCode(code: string): Promise<StoredVoucherRecord | null> {
  const normalized = code.trim().toUpperCase();
  if (!normalized) return null;

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1VoucherRow>(
      `SELECT id, code, reward_type, discount_value, applicable_package_ids, max_uses, used_count, expires_at, active, note, created_by, created_at, updated_at
       FROM vouchers
       WHERE UPPER(code) = ?
       LIMIT 1`,
      [normalized]
    );
    return rows[0] ? mapD1Voucher(rows[0]) : null;
  }

  const store = readLocalStore();
  const match = (store.vouchers ?? []).find((v) => v.code.toUpperCase() === normalized) ?? null;
  return match
    ? {
        ...match,
        rewardType: normalizeVoucherRewardType(match.rewardType),
        discountValue: Math.max(0, Math.floor(Number(match.discountValue) || 0)),
      }
    : null;
}

export async function findVoucherById(id: string): Promise<StoredVoucherRecord | null> {
  const clean = id.trim();
  if (!clean) return null;

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1VoucherRow>(
      `SELECT id, code, reward_type, discount_value, applicable_package_ids, max_uses, used_count, expires_at, active, note, created_by, created_at, updated_at
       FROM vouchers
       WHERE id = ?
       LIMIT 1`,
      [clean]
    );
    return rows[0] ? mapD1Voucher(rows[0]) : null;
  }

  const store = readLocalStore();
  const match = (store.vouchers ?? []).find((v) => v.id === clean) ?? null;
  return match
    ? {
        ...match,
        rewardType: normalizeVoucherRewardType(match.rewardType),
        discountValue: Math.max(0, Math.floor(Number(match.discountValue) || 0)),
      }
    : null;
}

export async function hasUserRedeemedVoucher(
  voucherId: string,
  userId: string
): Promise<boolean> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<{ id: string }>(
      'SELECT id FROM voucher_redemptions WHERE voucher_id = ? AND user_id = ? LIMIT 1',
      [voucherId, userId]
    );
    return Boolean(rows[0]);
  }

  const store = readLocalStore();
  return (store.voucherRedemptions ?? []).some(
    (r) => r.voucherId === voucherId && r.userId === userId
  );
}

export async function createVoucherRecords(
  items: Array<{
    code: string;
    rewardType: VoucherRewardType;
    discountValue: number;
    applicablePackageIds: string[];
    maxUses: number;
    expiresAt: string | null;
    note: string;
    createdBy: string | null;
  }>
): Promise<StoredVoucherRecord[]> {
  const now = new Date().toISOString();
  const records: StoredVoucherRecord[] = items.map((item) => ({
    id: `vch_${crypto.randomUUID()}`,
    code: item.code.trim().toUpperCase(),
    rewardType: normalizeVoucherRewardType(item.rewardType),
    discountValue: Math.max(0, Math.floor(Number(item.discountValue) || 0)),
    applicablePackageIds: [...item.applicablePackageIds],
    maxUses: item.maxUses,
    usedCount: 0,
    expiresAt: item.expiresAt ?? null,
    active: true,
    note: item.note,
    createdBy: item.createdBy,
    createdAt: now,
    updatedAt: now,
  }));

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    for (const rec of records) {
      await executeD1Query(
        `INSERT INTO vouchers (id, code, reward_type, discount_value, applicable_package_ids, max_uses, used_count, expires_at, active, note, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, 1, ?, ?, ?, ?)`,
        [
          rec.id,
          rec.code,
          rec.rewardType,
          rec.discountValue,
          JSON.stringify(rec.applicablePackageIds),
          rec.maxUses,
          rec.expiresAt ?? '',
          rec.note,
          rec.createdBy,
          rec.createdAt,
          rec.updatedAt,
        ]
      );
    }
    return records;
  }

  const store = readLocalStore();
  const existingCodes = new Set((store.vouchers ?? []).map((v) => v.code.toUpperCase()));
  for (const rec of records) {
    if (existingCodes.has(rec.code)) {
      throw new Error(`Kode voucher "${rec.code}" sudah digunakan.`);
    }
    existingCodes.add(rec.code);
  }
  store.vouchers = [...records, ...(store.vouchers ?? [])];
  writeLocalStore(store);
  return records;
}

export async function updateVoucherRecord(
  id: string,
  patch: {
    rewardType?: VoucherRewardType;
    discountValue?: number;
    applicablePackageIds?: string[];
    maxUses?: number;
    expiresAt?: string | null;
    active?: boolean;
    note?: string;
  }
): Promise<StoredVoucherRecord | null> {
  const existing = await findVoucherById(id);
  if (!existing) return null;

  const updated: StoredVoucherRecord = {
    ...existing,
    rewardType: patch.rewardType ?? existing.rewardType,
    discountValue: patch.discountValue !== undefined ? patch.discountValue : existing.discountValue,
    applicablePackageIds: patch.applicablePackageIds ?? existing.applicablePackageIds,
    maxUses: patch.maxUses ?? existing.maxUses,
    expiresAt: patch.expiresAt !== undefined ? patch.expiresAt : existing.expiresAt,
    active: patch.active ?? existing.active,
    note: patch.note !== undefined ? patch.note : existing.note,
    updatedAt: new Date().toISOString(),
  };

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      `UPDATE vouchers
       SET reward_type = ?, discount_value = ?, applicable_package_ids = ?, max_uses = ?, expires_at = ?, active = ?, note = ?, updated_at = ?
       WHERE id = ?`,
      [
        updated.rewardType,
        updated.discountValue,
        JSON.stringify(updated.applicablePackageIds),
        updated.maxUses,
        updated.expiresAt ?? '',
        updated.active ? 1 : 0,
        updated.note,
        updated.updatedAt,
        updated.id,
      ]
    );
    return updated;
  }

  const store = readLocalStore();
  store.vouchers = (store.vouchers ?? []).map((v) => (v.id === updated.id ? updated : v));
  writeLocalStore(store);
  return updated;
}

export async function deleteVoucherRecord(id: string): Promise<boolean> {
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<{ id: string }>(
      'SELECT id FROM vouchers WHERE id = ? LIMIT 1',
      [id]
    );
    if (!rows[0]) return false;
    await executeD1Query('DELETE FROM voucher_redemptions WHERE voucher_id = ?', [id]);
    await executeD1Query('DELETE FROM vouchers WHERE id = ?', [id]);
    return true;
  }

  const store = readLocalStore();
  const before = (store.vouchers ?? []).length;
  store.vouchers = (store.vouchers ?? []).filter((v) => v.id !== id);
  if (store.vouchers.length === before) return false;
  store.voucherRedemptions = (store.voucherRedemptions ?? []).filter(
    (r) => r.voucherId !== id
  );
  writeLocalStore(store);
  return true;
}

export async function claimVoucherRedemptionAtomic(input: {
  voucherId: string;
  userId: string;
  userEmail: string;
  userName: string;
  packageId: string;
  packageName: string;
  durationValue: number;
  durationUnit: DurationUnit;
  rewardType: VoucherRewardType;
  discountValue: number;
  originalPriceIdr: number;
  discountAmountIdr: number;
  finalPriceIdr: number;
}): Promise<
  | { ok: true; redemption: VoucherRedemptionRecord }
  | { ok: false; statusCode: number; error: string }
> {
  const now = new Date().toISOString();
  const redemption: VoucherRedemptionRecord = {
    id: `vrd_${crypto.randomUUID()}`,
    voucherId: input.voucherId,
    userId: input.userId,
    userEmail: input.userEmail,
    userName: input.userName,
    packageId: input.packageId,
    packageName: input.packageName,
    durationValue: input.durationValue,
    durationUnit: input.durationUnit,
    rewardType: input.rewardType,
    discountValue: input.discountValue,
    originalPriceIdr: input.originalPriceIdr,
    discountAmountIdr: input.discountAmountIdr,
    finalPriceIdr: input.finalPriceIdr,
    redeemedAt: now,
  };

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    try {
      await executeD1Query(
        `INSERT INTO voucher_redemptions
          (id, voucher_id, user_id, user_email, user_name, package_id, package_name, duration_value, duration_unit, reward_type, discount_value, original_price_idr, discount_amount_idr, final_price_idr, redeemed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          redemption.id,
          redemption.voucherId,
          redemption.userId,
          redemption.userEmail,
          redemption.userName,
          redemption.packageId,
          redemption.packageName,
          redemption.durationValue,
          redemption.durationUnit,
          redemption.rewardType,
          redemption.discountValue,
          redemption.originalPriceIdr,
          redemption.discountAmountIdr,
          redemption.finalPriceIdr,
          redemption.redeemedAt,
        ]
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('unique') || msg.includes('constraint')) {
        return {
          ok: false,
          statusCode: 409,
          error: 'Akun Anda sudah pernah menukarkan voucher ini.',
        };
      }
      throw err;
    }

    const updatedRows = await executeD1Query<{ id: string }>(
      `UPDATE vouchers
       SET used_count = used_count + 1, updated_at = ?
       WHERE id = ? AND active = 1 AND used_count < max_uses AND (expires_at IS NULL OR expires_at = '' OR expires_at > ?)
       RETURNING id`,
      [now, input.voucherId, now]
    );

    if (!updatedRows[0]) {
      await executeD1Query('DELETE FROM voucher_redemptions WHERE id = ?', [redemption.id]).catch(
        () => undefined
      );
      return {
        ok: false,
        statusCode: 400,
        error: 'Voucher tidak lagi aktif, kuota sudah habis, atau masa berlaku telah hangus.',
      };
    }

    return { ok: true, redemption };
  }

  const store = readLocalStore();
  const vouchers = store.vouchers ?? [];
  const redemptions = store.voucherRedemptions ?? [];

  if (redemptions.some((r) => r.voucherId === input.voucherId && r.userId === input.userId)) {
    return {
      ok: false,
      statusCode: 409,
      error: 'Akun Anda sudah pernah menukarkan voucher ini.',
    };
  }

  const idx = vouchers.findIndex((v) => v.id === input.voucherId);
  if (idx < 0) {
    return { ok: false, statusCode: 404, error: 'Voucher tidak ditemukan.' };
  }
  const target = vouchers[idx];
  if (target.expiresAt) {
    const expMs = Date.parse(target.expiresAt);
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Voucher ini sudah hangus (melewati masa berlaku).',
      };
    }
  }
  if (!target.active) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Voucher ini sedang dinonaktifkan oleh Admin.',
    };
  }
  if (target.usedCount >= target.maxUses) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Kuota pengguna untuk voucher ini sudah habis.',
    };
  }

  vouchers[idx] = {
    ...target,
    usedCount: target.usedCount + 1,
    updatedAt: now,
  };
  store.vouchers = vouchers;
  store.voucherRedemptions = [redemption, ...redemptions];
  writeLocalStore(store);
  return { ok: true, redemption };
}

