import { connect } from 'cloudflare:sockets';
import {
  calculatePremiumExpirationIso,
  clampDurationValue,
  formatDurationLabel,
  formatPriceIdr,
  resolveEffectiveUserPlan,
  sanitizeDurationUnit,
  sanitizeFeatureAccessMap,
  sanitizeFeatureLoginMap,
  sanitizeMenuLoginMap,
  sanitizePremiumPackages,
  type PlanTier,
} from './server/planHelpers.ts';
import {
  DEFAULT_SITE_SETTINGS,
  applySiteSettingsToHtml,
  buildAdsTxtOutput,
  buildRobotsTxtOutput,
  buildSitemapXmlOutput,
  toPublicSiteConfig,
  validateAndNormalizeSiteSettings,
  type SiteSettingsRecord,
} from './server/siteSettingsHelpers.ts';
import {
  CodeApiValidationError,
  checkCodeApiRateLimit,
  parseBarcodeQueryParams,
  parseQrFormData,
  parseQrJsonBody,
  parseQrQueryParams,
  renderBarcodeApi,
  renderQrCodeApi,
} from './server/codeApiRenderer.ts';
import {
  buildDynamicAnalyticsReport,
  buildUserDailyScanSummary,
  evaluateDynamicLinkAvailability,
  hashDynamicPin,
  parseStoredBioJson,
  parseUserAgentSummary,
  resolveSummaryDateWindow,
  sanitizeBioPageData,
  sanitizeExpiresAt,
  sanitizeMaxScans,
  verifyDynamicPin,
  type DynamicContentType,
  type DynamicLinkEventRecord,
} from './server/dynamicQrHelpers.ts';
import {
  buildVoucherPreview,
  calculateVoucherPriceBreakdown,
  evaluateVoucherForRedemption,
  formatVoucherRewardLabel,
  generateVoucherCode,
  normalizeVoucherCode,
  normalizeVoucherRewardType,
  parseStoredPackageIdsJson,
  sanitizeVoucherBatchCount,
  sanitizeVoucherDiscount,
  sanitizeVoucherExpiresAt,
  sanitizeVoucherMaxUses,
  sanitizeVoucherNote,
  sanitizeVoucherPackageIds,
  toVoucherSummary,
  validateVoucherCode,
  type StoredVoucherRecord,
  type VoucherRedemptionRecord,
  type VoucherRewardType,
} from './server/voucherHelpers.ts';
import { sealApiKeySecret, unsealApiKeySecret } from './server/apiKeyCrypto.ts';

interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  all<T = Record<string, unknown>>(): Promise<{ success?: boolean; results?: T[]; error?: string }>;
  run(): Promise<{ success?: boolean; error?: string }>;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
}

interface AssetsFetcherLike {
  fetch(input: Request | string): Promise<Response>;
}

export interface WorkerEnv {
  ASSETS?: AssetsFetcherLike;
  DB?: D1DatabaseLike;
  CLOUDFLARE_ACCOUNT_ID?: string;
  CLOUDFLARE_API_TOKEN?: string;
  CLOUDFLARE_D1_DATABASE_ID?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
  ADMIN_EMAIL?: string;
  APP_URL?: string;
  SMTP_HOST?: string;
  SMTP_PORT?: string;
  SMTP_USER?: string;
  SMTP_PASS?: string;
  EMAIL_FROM?: string;
}

type UserRole = 'admin' | 'user';

interface StoredUser {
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

interface PublicUser {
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

const SESSION_COOKIE_NAME = 'oauth_session';
const TX_COOKIE_NAME = 'oauth_tx';
const GOOGLE_RESET_COOKIE_NAME = 'oauth_greset';
const SESSION_TTL_SEC = 7 * 24 * 60 * 60;
const TX_TTL_SEC = 10 * 60;
const GOOGLE_RESET_TTL_SEC = 15 * 60;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_REGEX = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const ACCOUNT_ID_REGEX = /^[0-9a-f]{32}$/i;

const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

let schemaReadyForKey: string | null = null;
let cachedResolvedDbKey: string | null = null;
let cachedResolvedDbUuid: string | null = null;
let cachedSigningSecret: string | null = null;

function cleanSecret(raw: string | undefined): string {
  const trimmed = (raw || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (str.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function randomHex(byteCount = 16): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

function randomBase64Url(byteCount = 32): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(value));
  return toBase64Url(new Uint8Array(digest));
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

const RESET_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateResetCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += RESET_CODE_ALPHABET[bytes[i] & 31];
  }
  return out;
}

function normalizeResetCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function escapeHtmlBasic(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toBase64Utf8(value: string): string {
  const bytes = textEncoder.encode(value);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function wrapBase6476(b64: string): string {
  return b64.replace(/.{1,76}/g, '$&\r\n').replace(/\r\n$/, '');
}

function extractEmailAddress(raw: string): string {
  const clean = raw.replace(/[\r\n]/g, '').trim();
  const angleMatch = clean.match(/<([^>\s]+@[^>\s]+)>/);
  return angleMatch ? angleMatch[1] : clean;
}

function getWorkerSmtpConfig(env: WorkerEnv): {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromHeader: string;
  fromAddress: string;
} | null {
  const host = cleanSecret(env.SMTP_HOST).replace(/[\r\n]/g, '');
  const user = cleanSecret(env.SMTP_USER).replace(/[\r\n]/g, '');
  const pass = cleanSecret(env.SMTP_PASS).replace(/[\r\n]/g, '');
  if (!host || !user || !pass) return null;

  const parsedPort = Number.parseInt(cleanSecret(env.SMTP_PORT) || '465', 10);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 465;
  const rawFrom = cleanSecret(env.EMAIL_FROM).replace(/[\r\n]/g, '');
  const fromHeader = rawFrom || `GarisKode <${user}>`;
  const fromAddress = extractEmailAddress(fromHeader) || user;
  return { host, port, user, pass, fromHeader, fromAddress };
}

async function sendSmtpViaCloudflareSocket(
  cfg: {
    host: string;
    port: number;
    user: string;
    pass: string;
    fromHeader: string;
    fromAddress: string;
  },
  message: { to: string; subject: string; text: string; html: string }
): Promise<void> {
  const useImplicitTls = cfg.port === 465;
  let socket = connect(
    { hostname: cfg.host, port: cfg.port },
    { secureTransport: useImplicitTls ? 'on' : 'starttls', allowHalfOpen: false }
  );

  let reader = socket.readable.getReader();
  let writer = socket.writable.getWriter();
  let rxBuffer = '';

  const readLine = async (): Promise<string> => {
    while (true) {
      const nlIndex = rxBuffer.indexOf('\n');
      if (nlIndex >= 0) {
        const line = rxBuffer.slice(0, nlIndex + 1).replace(/\r?\n$/, '');
        rxBuffer = rxBuffer.slice(nlIndex + 1);
        return line;
      }
      const { value, done } = await reader.read();
      if (done) {
        throw new Error('Koneksi SMTP terputus sebelum selesai.');
      }
      rxBuffer += textDecoder.decode(value, { stream: true });
    }
  };

  const readReply = async (): Promise<{ code: number; text: string }> => {
    const lines: string[] = [];
    while (true) {
      const line = await readLine();
      lines.push(line);
      if (/^\d{3}(?: |$)/.test(line)) {
        const code = Number.parseInt(line.slice(0, 3), 10);
        return { code, text: lines.join('\n') };
      }
    }
  };

  const writeRaw = async (payload: string): Promise<void> => {
    await writer.write(textEncoder.encode(payload));
  };

  const sendCommand = async (cmd: string, expectedCodes: number[]): Promise<{ code: number; text: string }> => {
    await writeRaw(`${cmd}\r\n`);
    const reply = await readReply();
    if (!expectedCodes.includes(reply.code)) {
      throw new Error(`SMTP error (${reply.code}): ${reply.text.slice(0, 180)}`);
    }
    return reply;
  };

  try {
    const greeting = await readReply();
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting invalid (${greeting.code}): ${greeting.text.slice(0, 180)}`);
    }

    const ehloHost = cfg.fromAddress.split('@')[1] || 'gariskode.my.id';
    let ehloReply = await sendCommand(`EHLO ${ehloHost}`, [250]);

    if (!useImplicitTls) {
      await sendCommand('STARTTLS', [220]);
      reader.releaseLock();
      writer.releaseLock();
      socket = socket.startTls();
      reader = socket.readable.getReader();
      writer = socket.writable.getWriter();
      rxBuffer = '';
      ehloReply = await sendCommand(`EHLO ${ehloHost}`, [250]);
    }

    const supportsPlainOnly =
      /\bAUTH\b[^\n]*\bPLAIN\b/i.test(ehloReply.text) &&
      !/\bAUTH\b[^\n]*\bLOGIN\b/i.test(ehloReply.text);

    if (supportsPlainOnly) {
      const plainToken = toBase64Utf8(`\u0000${cfg.user}\u0000${cfg.pass}`);
      await sendCommand(`AUTH PLAIN ${plainToken}`, [235]);
    } else {
      await sendCommand('AUTH LOGIN', [334]);
      await sendCommand(toBase64Utf8(cfg.user), [334]);
      await sendCommand(toBase64Utf8(cfg.pass), [235]);
    }

    const cleanTo = extractEmailAddress(message.to);
    await sendCommand(`MAIL FROM:<${cfg.fromAddress}>`, [250]);
    await sendCommand(`RCPT TO:<${cleanTo}>`, [250, 251]);
    await sendCommand('DATA', [354]);

    const boundary = `gk_${randomHex(12)}`;
    const cleanSubject = message.subject.replace(/[\r\n]/g, ' ').trim();
    const encodedSubject = `=?UTF-8?B?${toBase64Utf8(cleanSubject)}?=`;
    const dateHeader = new Date().toUTCString();
    const msgId = `<${crypto.randomUUID()}@${ehloHost}>`;

    const mimeLines = [
      `Date: ${dateHeader}`,
      `From: ${cfg.fromHeader}`,
      `To: <${cleanTo}>`,
      `Subject: ${encodedSubject}`,
      `Message-ID: ${msgId}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase6476(toBase64Utf8(message.text)),
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      wrapBase6476(toBase64Utf8(message.html)),
      '',
      `--${boundary}--`,
      '.',
      '',
    ];

    await writeRaw(mimeLines.join('\r\n'));
    const dataReply = await readReply();
    if (dataReply.code !== 250) {
      throw new Error(`SMTP DATA rejected (${dataReply.code}): ${dataReply.text.slice(0, 180)}`);
    }

    try {
      await writeRaw('QUIT\r\n');
    } catch {
      // Ignore socket close during QUIT
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore
    }
    try {
      writer.releaseLock();
    } catch {
      // Ignore
    }
    try {
      await socket.close();
    } catch {
      // Ignore
    }
  }
}

async function sendWorkerPasswordResetEmail(
  env: WorkerEnv,
  input: { to: string; name: string; code: string; origin: string }
): Promise<void> {
  const smtp = getWorkerSmtpConfig(env);
  if (!smtp) {
    throw new Error('Konfigurasi SMTP belum lengkap.');
  }
  const resetUrl = `${input.origin}/?resetEmail=${encodeURIComponent(
    input.to
  )}&resetCode=${encodeURIComponent(input.code)}`;
  const safeName = escapeHtmlBasic(input.name || 'Pengguna');
  const safeCode = escapeHtmlBasic(input.code);
  const safeUrl = escapeHtmlBasic(resetUrl);

  const html = `
    <div style="font-family: system-ui, -apple-system, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #0f172a; background: #ffffff;">
      <h2 style="margin: 0 0 12px; font-size: 20px; color: #5b21b6;">Reset Kata Sandi GarisKode</h2>
      <p style="margin: 0 0 14px; font-size: 14px; line-height: 1.6;">Halo <strong>${safeName}</strong>,</p>
      <p style="margin: 0 0 16px; font-size: 14px; line-height: 1.6;">Gunakan kode verifikasi berikut untuk mengatur ulang kata sandi akun Anda. Kode hanya berlaku selama <strong>15 menit</strong> dan hanya bisa dipakai satu kali:</p>
      <div style="padding: 14px 18px; background: #f5f3ff; border: 1px solid #ddd6fe; border-radius: 12px; font-family: ui-monospace, monospace; font-size: 22px; font-weight: 700; letter-spacing: 3px; text-align: center; color: #4c1d95; margin-bottom: 18px;">
        ${safeCode}
      </div>
      <p style="margin: 0 0 18px; text-align: center;">
        <a href="${safeUrl}" style="display: inline-block; padding: 11px 20px; background: #7c3aed; color: #ffffff; text-decoration: none; border-radius: 10px; font-weight: 600; font-size: 14px;">Buka Formulir Reset Kata Sandi</a>
      </p>
      <p style="margin: 0; font-size: 12px; color: #64748b; line-height: 1.5;">Jika Anda tidak meminta reset kata sandi, abaikan email ini. Kata sandi akun Anda tidak berubah.</p>
    </div>
  `.trim();

  const text = [
    `Halo ${input.name || 'Pengguna'},`,
    '',
    `Kode reset kata sandi GarisKode Anda (berlaku 15 menit): ${input.code}`,
    `Atau buka tautan ini: ${resetUrl}`,
    '',
    'Jika Anda tidak meminta reset kata sandi, abaikan pesan ini.',
  ].join('\n');

  await sendSmtpViaCloudflareSocket(smtp, {
    to: input.to,
    subject: 'Kode Reset Kata Sandi — GarisKode',
    text,
    html,
  });
}

async function hashPassword(password: string): Promise<string> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: saltBytes, iterations: 100_000, hash: 'SHA-256' },
    key,
    256
  );
  return `pbkdf2$100000$${bytesToHex(saltBytes)}$${bytesToHex(new Uint8Array(bits))}`;
}

async function verifyPassword(password: string, storedHash: string | null): Promise<boolean> {
  if (!storedHash || !storedHash.startsWith('pbkdf2$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 4) return false;
  const iterations = Number(parts[1]);
  const saltHex = parts[2];
  const expectedHex = parts[3];
  if (!Number.isFinite(iterations) || iterations < 10_000 || !saltHex || !expectedHex) {
    return false;
  }
  try {
    const saltBytes = hexToBytes(saltHex);
    const key = await crypto.subtle.importKey(
      'raw',
      textEncoder.encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: saltBytes as unknown as BufferSource, iterations, hash: 'SHA-256' },
      key,
      256
    );
    const actualHex = bytesToHex(new Uint8Array(bits));
    return timingSafeEqualStr(actualHex, expectedHex.toLowerCase());
  } catch {
    return false;
  }
}

class D1WorkerConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'D1WorkerConfigError';
  }
}

function getRestD1Config(env: WorkerEnv): { accountId: string; apiToken: string; databaseId: string } | null {
  const rawAccount = cleanSecret(env.CLOUDFLARE_ACCOUNT_ID);
  const apiToken = cleanSecret(env.CLOUDFLARE_API_TOKEN);
  const rawDatabase = cleanSecret(env.CLOUDFLARE_D1_DATABASE_ID);
  if (!rawAccount || !apiToken || !rawDatabase) return null;
  const accountHexMatch = rawAccount.match(/\b([0-9a-f]{32})\b/i);
  const accountId = accountHexMatch ? accountHexMatch[1] : rawAccount;
  return { accountId, apiToken, databaseId: rawDatabase };
}

function isD1Ready(env: WorkerEnv): boolean {
  return Boolean(env.DB || getRestD1Config(env));
}

async function resolveD1Uuid(cfg: { accountId: string; apiToken: string; databaseId: string }): Promise<string> {
  const uuidMatch = cfg.databaseId.match(UUID_REGEX);
  if (uuidMatch) return uuidMatch[0];

  if (UUID_REGEX.test(cfg.accountId) && ACCOUNT_ID_REGEX.test(cfg.databaseId)) {
    throw new D1WorkerConfigError(
      'Nilai CLOUDFLARE_ACCOUNT_ID dan CLOUDFLARE_D1_DATABASE_ID tertukar di Worker Variables/Secrets.'
    );
  }
  if (ACCOUNT_ID_REGEX.test(cfg.databaseId) && cfg.databaseId.toLowerCase() === cfg.accountId.toLowerCase()) {
    throw new D1WorkerConfigError(
      'CLOUDFLARE_D1_DATABASE_ID berisi Account ID. Ganti dengan UUID Database ID D1.'
    );
  }

  const cacheKey = `${cfg.accountId}:${cfg.databaseId}`;
  if (cachedResolvedDbKey === cacheKey && cachedResolvedDbUuid) {
    return cachedResolvedDbUuid;
  }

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
    throw new D1WorkerConfigError(
      `CLOUDFLARE_D1_DATABASE_ID ("${cfg.databaseId}") tidak valid dan gagal dicari via Cloudflare API (${apiErr}).`
    );
  }

  const exactMatch =
    listData.result?.find((db) => db.name?.toLowerCase() === cfg.databaseId.toLowerCase() && db.uuid) ??
    (listData.result?.length === 1 ? listData.result[0] : undefined);

  if (exactMatch?.uuid && UUID_REGEX.test(exactMatch.uuid)) {
    cachedResolvedDbKey = cacheKey;
    cachedResolvedDbUuid = exactMatch.uuid;
    return exactMatch.uuid;
  }

  throw new D1WorkerConfigError(
    `CLOUDFLARE_D1_DATABASE_ID ("${cfg.databaseId}") bukan UUID yang valid dan database tidak ditemukan.`
  );
}

async function runD1<T = Record<string, unknown>>(
  env: WorkerEnv,
  sql: string,
  params: (string | number | null)[] = []
): Promise<T[]> {
  if (env.DB) {
    const stmt = env.DB.prepare(sql);
    const bound = params.length > 0 ? stmt.bind(...params) : stmt;
    const res = await bound.all<T>();
    if (res.success === false) {
      throw new Error(res.error || 'D1 binding query failed');
    }
    return res.results ?? [];
  }

  const cfg = getRestD1Config(env);
  if (!cfg) {
    throw new D1WorkerConfigError(
      'Database D1 belum terhubung di Cloudflare Worker. Tambahkan D1 Binding bernama "DB" atau isi Secrets CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, dan CLOUDFLARE_D1_DATABASE_ID di pengaturan Worker.'
    );
  }

  const uuid = await resolveD1Uuid(cfg);
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    cfg.accountId
  )}/d1/database/${encodeURIComponent(uuid)}/query`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cfg.apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ sql, params }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    success?: boolean;
    errors?: Array<{ message?: string }>;
    result?: Array<{ success?: boolean; results?: T[]; error?: string }>;
  };

  if (!response.ok || !payload.success) {
    const firstError = payload.errors?.[0]?.message || `Cloudflare D1 HTTP ${response.status}`;
    if (firstError.toLowerCase().includes('invalid uuid')) {
      throw new D1WorkerConfigError(
        'CLOUDFLARE_D1_DATABASE_ID tidak valid (harus berupa UUID dengan tanda hubung "-").'
      );
    }
    throw new Error(firstError);
  }

  const firstStatement = payload.result?.[0];
  if (firstStatement && firstStatement.success === false) {
    throw new Error(firstStatement.error || 'D1 statement failed');
  }
  return firstStatement?.results ?? [];
}

async function ensureSchema(env: WorkerEnv): Promise<void> {
  if (!isD1Ready(env)) return;
  const key = env.DB ? 'binding' : cleanSecret(env.CLOUDFLARE_D1_DATABASE_ID);
  if (schemaReadyForKey === key) return;

  await runD1(
    env,
    `CREATE TABLE IF NOT EXISTS users (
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
    )`
  );
  for (const alterSql of [
    `ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'`,
    `ALTER TABLE users ADD COLUMN plan_tier TEXT NOT NULL DEFAULT 'free'`,
    `ALTER TABLE users ADD COLUMN premium_expires_at TEXT`,
  ]) {
    try {
      await runD1(env, alterSql);
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (!msg.includes('duplicate column')) throw err;
    }
  }
  await runD1(
    env,
    `CREATE TABLE IF NOT EXISTS site_settings (
      id TEXT PRIMARY KEY,
      settings_json TEXT NOT NULL,
      updated_by TEXT,
      updated_at TEXT NOT NULL
    )`
  );
  await runD1(
    env,
    `CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      tone TEXT NOT NULL DEFAULT 'info',
      category TEXT NOT NULL DEFAULT 'system',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )`
  );
  await runD1(
    env,
    `CREATE TABLE IF NOT EXISTS saved_barcodes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      label TEXT NOT NULL,
      config_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`
  );
  await runD1(
    env,
    `CREATE TABLE IF NOT EXISTS dynamic_links (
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
    )`
  );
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
      await runD1(env, alterSql);
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (!msg.includes('duplicate column')) throw err;
    }
  }
  await runD1(
    env,
    'CREATE INDEX IF NOT EXISTS idx_dynamic_links_slug ON dynamic_links(slug)'
  );
  await runD1(
    env,
    `CREATE TABLE IF NOT EXISTS dynamic_link_events (
      id TEXT PRIMARY KEY,
      link_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      device_type TEXT NOT NULL DEFAULT 'desktop',
      os TEXT NOT NULL DEFAULT 'Lainnya',
      browser TEXT NOT NULL DEFAULT 'Lainnya',
      created_at TEXT NOT NULL
    )`
  );
  await runD1(
    env,
    'CREATE INDEX IF NOT EXISTS idx_dynamic_events_link_created ON dynamic_link_events(link_id, created_at DESC)'
  );
  await runD1(
    env,
    `CREATE TABLE IF NOT EXISTS pdf_files (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      filename TEXT NOT NULL,
      mime_type TEXT NOT NULL DEFAULT 'application/pdf',
      size_bytes INTEGER NOT NULL,
      chunk_count INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    )`
  );
  await runD1(
    env,
    `CREATE TABLE IF NOT EXISTS pdf_file_chunks (
      file_id TEXT NOT NULL,
      chunk_index INTEGER NOT NULL,
      data_base64 TEXT NOT NULL,
      PRIMARY KEY (file_id, chunk_index)
    )`
  );
  await runD1(
    env,
    `CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      email TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    )`
  );
  await runD1(
    env,
    'CREATE INDEX IF NOT EXISTS idx_password_resets_email_created ON password_resets(email, created_at DESC)'
  );
  await runD1(
    env,
    `CREATE TABLE IF NOT EXISTS api_keys (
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
    )`
  );
  await runD1(env, 'ALTER TABLE api_keys ADD COLUMN encrypted_secret TEXT').catch(
    () => undefined
  );
  await runD1(
    env,
    'CREATE INDEX IF NOT EXISTS idx_api_keys_user_created ON api_keys(user_id, created_at DESC)'
  );
  await runD1(
    env,
    'CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash)'
  );
  await runD1(
    env,
    `CREATE TABLE IF NOT EXISTS vouchers (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      reward_type TEXT NOT NULL DEFAULT 'free_package',
      discount_value INTEGER NOT NULL DEFAULT 0,
      applicable_package_ids TEXT NOT NULL DEFAULT '[]',
      max_uses INTEGER NOT NULL DEFAULT 1,
      used_count INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      note TEXT NOT NULL DEFAULT '',
      created_by TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  );
  await runD1(
    env,
    "ALTER TABLE vouchers ADD COLUMN reward_type TEXT NOT NULL DEFAULT 'free_package'"
  ).catch(() => undefined);
  await runD1(
    env,
    'ALTER TABLE vouchers ADD COLUMN discount_value INTEGER NOT NULL DEFAULT 0'
  ).catch(() => undefined);
  await runD1(
    env,
    'CREATE INDEX IF NOT EXISTS idx_vouchers_code ON vouchers(code)'
  );
  await runD1(
    env,
    `CREATE TABLE IF NOT EXISTS voucher_redemptions (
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
    )`
  );
  await runD1(
    env,
    "ALTER TABLE voucher_redemptions ADD COLUMN reward_type TEXT NOT NULL DEFAULT 'free_package'"
  ).catch(() => undefined);
  await runD1(
    env,
    'ALTER TABLE voucher_redemptions ADD COLUMN discount_value INTEGER NOT NULL DEFAULT 0'
  ).catch(() => undefined);
  await runD1(
    env,
    'ALTER TABLE voucher_redemptions ADD COLUMN original_price_idr INTEGER NOT NULL DEFAULT 0'
  ).catch(() => undefined);
  await runD1(
    env,
    'ALTER TABLE voucher_redemptions ADD COLUMN discount_amount_idr INTEGER NOT NULL DEFAULT 0'
  ).catch(() => undefined);
  await runD1(
    env,
    'ALTER TABLE voucher_redemptions ADD COLUMN final_price_idr INTEGER NOT NULL DEFAULT 0'
  ).catch(() => undefined);
  await runD1(
    env,
    'CREATE INDEX IF NOT EXISTS idx_voucher_redemptions_voucher ON voucher_redemptions(voucher_id, redeemed_at DESC)'
  );
  schemaReadyForKey = key;
}

interface WorkerD1VoucherRow {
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

interface WorkerD1VoucherRedemptionRow {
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

function mapWorkerVoucher(row: WorkerD1VoucherRow): StoredVoucherRecord {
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

function mapWorkerVoucherRedemption(row: WorkerD1VoucherRedemptionRow): VoucherRedemptionRecord {
  const unit =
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

const workerVoucherAttempts = new Map<string, { count: number; resetAt: number }>();

function checkWorkerVoucherRateLimit(key: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const maxAttempts = 15;
  const existing = workerVoucherAttempts.get(key);
  if (!existing || existing.resetAt <= now) {
    workerVoucherAttempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxAttempts) return false;
  existing.count += 1;
  return true;
}

const WORKER_MAX_PDF_BYTES = 5 * 1024 * 1024;
const WORKER_PDF_CHUNK_BYTES = 180 * 1024;
const WORKER_PDF_ID_REGEX = /^pdf_[a-zA-Z0-9_-]{8,48}$/;

function workerIsPdfMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  );
}

function workerSanitizePdfFilename(raw: string): string {
  const base = raw
    .replace(/[\r\n\t\u0000-\u001F\u007F]/g, '')
    .replace(/[\\/"<>|:*?]/g, '_')
    .trim();
  const clean = base.slice(0, 116) || 'dokumen';
  return clean.toLowerCase().endsWith('.pdf') ? clean : `${clean}.pdf`;
}

function workerBytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, Math.min(i + step, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function workerBase64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function workerSanitizeSlug(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
}

function workerValidateTargetUrl(raw: unknown, contentType: DynamicContentType): string | null {
  if (contentType === 'bio') {
    return typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, 120) : 'bio://page';
  }
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  if (contentType === 'pdf' && /^\/api\/pdf-files\/pdf_[a-zA-Z0-9_-]{8,48}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

interface WorkerD1DynamicRow {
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

const WORKER_DYNAMIC_COLUMNS = `id, user_id, slug, title, content_type, target_url, pdf_file_id, pdf_file_name, pdf_file_size,
  bio_json, password_hash, expires_at, max_scans, note, active, scan_count, view_count, created_at, updated_at, last_scanned_at, last_viewed_at`;

function workerNormalizeContentType(raw: string | null | undefined): DynamicContentType {
  if (raw === 'pdf' || raw === 'bio') return raw;
  return 'url';
}

function mapWorkerDynamicOwnerDto(row: WorkerD1DynamicRow) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    contentType: workerNormalizeContentType(row.content_type),
    targetUrl: row.target_url,
    pdfFileId: row.pdf_file_id ?? null,
    pdfFileName: row.pdf_file_name ?? null,
    pdfFileSize: row.pdf_file_size != null ? Number(row.pdf_file_size) : null,
    bioPage: parseStoredBioJson(row.bio_json),
    hasPassword: Boolean(row.password_hash),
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

function mapWorkerDynamicPublicDto(row: WorkerD1DynamicRow, isOwner: boolean, unlocked = false) {
  const maxScans =
    row.max_scans != null && Number(row.max_scans) > 0 ? Number(row.max_scans) : null;
  const availability = evaluateDynamicLinkAvailability({
    active: Boolean(row.active),
    expiresAt: row.expires_at ?? null,
    maxScans,
    scanCount: Number(row.scan_count) || 0,
  });
  const isLocked = Boolean(row.password_hash) && !unlocked;
  const hideDestination = !availability.available || isLocked;

  const base = {
    slug: row.slug,
    title: row.title,
    contentType: workerNormalizeContentType(row.content_type),
    targetUrl: hideDestination ? '' : row.target_url,
    pdfFileId: hideDestination ? null : (row.pdf_file_id ?? null),
    pdfFileName: hideDestination ? null : (row.pdf_file_name ?? null),
    pdfFileSize: hideDestination
      ? null
      : row.pdf_file_size != null
        ? Number(row.pdf_file_size)
        : null,
    bioPage: hideDestination ? null : parseStoredBioJson(row.bio_json),
    note: hideDestination ? '' : (row.note ?? ''),
    active: Boolean(row.active),
    locked: isLocked,
    unavailableReason: availability.unavailableReason,
    expiresAt: row.expires_at ?? null,
    maxScans,
    isOwner,
  };
  if (isOwner) {
    return {
      ...base,
      stats: {
        scanCount: Number(row.scan_count) || 0,
        viewCount: Number(row.view_count) || 0,
        lastScannedAt: row.last_scanned_at ?? null,
        lastViewedAt: row.last_viewed_at ?? null,
      },
    };
  }
  return base;
}

interface WorkerD1ApiKeyRow {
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

function mapWorkerApiKeyDto(row: WorkerD1ApiKeyRow) {
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.key_prefix,
    canReveal: Boolean(row.encrypted_secret),
    requestCount: Number(row.request_count) || 0,
    lastUsedAt: row.last_used_at ?? null,
    createdAt: row.created_at,
  };
}

function buildPublicCodeApiHeaders(extra?: Record<string, string>): Headers {
  const headers = new Headers(extra);
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'X-API-Key, Authorization, Content-Type');
  headers.set(
    'Access-Control-Expose-Headers',
    'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-GarisKode-Tier'
  );
  headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  return headers;
}

function extractWorkerCodeApiKey(request: Request, url: URL): string {
  const queryKey =
    (url.searchParams.get('key') || '').trim() ||
    (url.searchParams.get('api_key') || '').trim();
  if (queryKey) return queryKey;

  const headerKey = (request.headers.get('x-api-key') || '').trim();
  if (headerKey) return headerKey;

  const authHeader = (request.headers.get('authorization') || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.startsWith('gk_')) {
      return token;
    }
  }
  return '';
}

async function handleWorkerCodeRender(
  kind: 'qr' | 'barcode',
  request: Request,
  url: URL,
  env: WorkerEnv,
  forcedFormat?: 'png' | 'svg'
): Promise<Response> {
  const headers = buildPublicCodeApiHeaders();
  try {
    const settings = await loadSiteSettings(env);
    if (!settings.apiEnabled) {
      headers.set('Content-Type', 'application/json; charset=utf-8');
      return new Response(
        JSON.stringify({
          error: 'Layanan API GarisKode sedang dinonaktifkan sementara oleh Administrator.',
        }),
        { status: 503, headers }
      );
    }

    const rawKey = extractWorkerCodeApiKey(request, url);
    let tier: 'public' | 'user' | 'premium' = 'public';
    let limitPerMin = settings.apiPublicLimitPerMin;
    let maxQrSize = 1000;
    let maxBarcodeHeight = 240;
    const clientIp =
      request.headers.get('cf-connecting-ip') ||
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      'unknown';
    let bucketKey = `ip:${clientIp}`;
    let usedKey = false;

    if (rawKey) {
      if (!rawKey.startsWith('gk_') || rawKey.length < 24 || rawKey.length > 120) {
        headers.set('Content-Type', 'application/json; charset=utf-8');
        return new Response(
          JSON.stringify({ error: 'API Key tidak valid atau format tidak dikenali.' }),
          { status: 401, headers }
        );
      }
      await ensureSchema(env);
      const keyHash = await sha256Hex(rawKey);
      const rows = await runD1<WorkerD1ApiKeyRow>(
        env,
        `SELECT id, user_id, name, key_prefix, key_hash, request_count, last_used_at, revoked_at, created_at
         FROM api_keys
         WHERE key_hash = ? AND revoked_at IS NULL
         LIMIT 1`,
        [keyHash]
      );
      const matched = rows[0];
      if (!matched) {
        headers.set('Content-Type', 'application/json; charset=utf-8');
        return new Response(
          JSON.stringify({ error: 'API Key tidak valid atau telah dicabut.' }),
          { status: 401, headers }
        );
      }

      const now = new Date().toISOString();
      await runD1(
        env,
        'UPDATE api_keys SET request_count = COALESCE(request_count, 0) + 1, last_used_at = ? WHERE id = ?',
        [now, matched.id]
      );
      usedKey = true;
      bucketKey = `key:${matched.id}`;

      const owner = await findUserById(env, matched.user_id);
      const ownerPublic = owner ? toPublicUser(env, owner) : null;
      if (ownerPublic && (ownerPublic.isPremiumActive || ownerPublic.role === 'admin')) {
        tier = 'premium';
        limitPerMin = settings.apiPremiumLimitPerMin;
        maxQrSize = 2048;
        maxBarcodeHeight = 400;
      } else {
        tier = 'user';
        limitPerMin = settings.apiUserLimitPerMin;
        maxQrSize = 1500;
        maxBarcodeHeight = 320;
      }
    } else if (!settings.apiPublicEnabled) {
      headers.set('Content-Type', 'application/json; charset=utf-8');
      return new Response(
        JSON.stringify({
          error:
            'Mode API publik sedang dinonaktifkan oleh Administrator. Gunakan API Key pribadi (parameter key atau header X-API-Key).',
        }),
        { status: 401, headers }
      );
    }

    const decision = checkCodeApiRateLimit(bucketKey, limitPerMin);
    headers.set('X-GarisKode-Tier', tier);
    headers.set('X-RateLimit-Limit', String(decision.limit));
    headers.set('X-RateLimit-Remaining', String(decision.remaining));
    headers.set('X-RateLimit-Reset', String(decision.resetEpochSec));

    if (!decision.allowed) {
      headers.set('Content-Type', 'application/json; charset=utf-8');
      return new Response(
        JSON.stringify({
          error: usedKey
            ? `Batas permintaan API (${decision.limit}/menit) tercapai. Tunggu sebentar lalu coba lagi.`
            : `Batas permintaan API publik (${decision.limit}/menit) tercapai. Buat API Key gratis di GarisKode untuk kuota lebih besar.`,
        }),
        { status: 429, headers }
      );
    }

    const effectiveParams = new URLSearchParams(url.searchParams);
    if (forcedFormat && !effectiveParams.has('format')) {
      effectiveParams.set('format', forcedFormat);
    }

    let rendered;
    if (kind === 'qr') {
      if (request.method === 'POST') {
        const reqContentType = (request.headers.get('content-type') || '').toLowerCase();
        if (reqContentType.includes('multipart/form-data')) {
          const declaredLen = Number.parseInt(request.headers.get('content-length') || '', 10);
          if (Number.isFinite(declaredLen) && declaredLen > 524_288) {
            throw new CodeApiValidationError('Ukuran unggahan form maksimal 512 KB.', 413);
          }
          const rawBuf = await request.arrayBuffer();
          if (rawBuf.byteLength > 524_288) {
            throw new CodeApiValidationError('Ukuran unggahan form maksimal 512 KB.', 413);
          }
          let formData: FormData;
          try {
            formData = await new Response(rawBuf, {
              headers: { 'content-type': request.headers.get('content-type') || '' },
            }).formData();
          } catch {
            throw new CodeApiValidationError('Format multipart/form-data tidak dapat dibaca.');
          }
          rendered = await renderQrCodeApi(
            await parseQrFormData(formData, maxQrSize, forcedFormat)
          );
        } else {
          const rawBody = await request.text();
          if (rawBody.length > 524_288) {
            throw new CodeApiValidationError('Ukuran body JSON maksimal 512 KB.', 413);
          }
          let parsedBody: Record<string, unknown> = {};
          if (rawBody.trim()) {
            try {
              const val = JSON.parse(rawBody);
              if (val && typeof val === 'object' && !Array.isArray(val)) {
                parsedBody = val as Record<string, unknown>;
              }
            } catch {
              throw new CodeApiValidationError('Format JSON permintaan tidak valid.');
            }
          }
          rendered = await renderQrCodeApi(parseQrJsonBody(parsedBody, maxQrSize, forcedFormat));
        }
      } else {
        rendered = await renderQrCodeApi(parseQrQueryParams(effectiveParams, maxQrSize));
      }
    } else {
      rendered = await renderBarcodeApi(parseBarcodeQueryParams(effectiveParams, maxBarcodeHeight));
    }

    headers.set('Content-Type', rendered.contentType);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set(
      'Content-Disposition',
      `inline; filename="gariskode-${kind}.${rendered.extension}"`
    );
    headers.set(
      'Cache-Control',
      usedKey ? 'private, max-age=300' : 'public, max-age=86400'
    );
    if (rendered.extension === 'svg') {
      const svgText = rendered.body as string;
      const svgLen = new TextEncoder().encode(svgText).byteLength;
      headers.set(
        'Content-Security-Policy',
        "default-src 'none'; img-src data:; style-src 'unsafe-inline'"
      );
      headers.set('Content-Length', String(svgLen));
      if (request.method === 'HEAD') {
        return new Response(null, { status: 200, headers });
      }
      return new Response(svgText, { status: 200, headers });
    }
    const pngCopy = new Uint8Array((rendered.body as Uint8Array).byteLength);
    pngCopy.set(rendered.body as Uint8Array);
    headers.set('Content-Length', String(pngCopy.byteLength));
    if (request.method === 'HEAD') {
      return new Response(null, { status: 200, headers });
    }
    return new Response(pngCopy, { status: 200, headers });
  } catch (err) {
    headers.set('Content-Type', 'application/json; charset=utf-8');
    if (err instanceof CodeApiValidationError) {
      return new Response(JSON.stringify({ error: err.message }), {
        status: err.status,
        headers,
      });
    }
    return new Response(
      JSON.stringify({
        error:
          kind === 'qr'
            ? 'Gagal menghasilkan gambar QR Code.'
            : 'Gagal menghasilkan gambar Barcode 1D.',
      }),
      { status: 500, headers }
    );
  }
}

async function getSigningSecret(env: WorkerEnv): Promise<string> {
  const fromEnv = cleanSecret(env.SESSION_SECRET);
  if (fromEnv.length >= 16) return fromEnv;
  if (cachedSigningSecret) return cachedSigningSecret;

  await ensureSchema(env);
  const rows = await runD1<{ settings_json: string }>(
    env,
    'SELECT settings_json FROM site_settings WHERE id = ? LIMIT 1',
    ['__session_secret']
  );
  if (rows[0]?.settings_json) {
    cachedSigningSecret = rows[0].settings_json;
    return cachedSigningSecret;
  }

  const generated = randomHex(32);
  await runD1(
    env,
    `INSERT OR IGNORE INTO site_settings (id, settings_json, updated_by, updated_at)
     VALUES (?, ?, ?, ?)`,
    ['__session_secret', generated, 'system', new Date().toISOString()]
  );
  const verifyRows = await runD1<{ settings_json: string }>(
    env,
    'SELECT settings_json FROM site_settings WHERE id = ? LIMIT 1',
    ['__session_secret']
  );
  cachedSigningSecret = verifyRows[0]?.settings_json || generated;
  return cachedSigningSecret;
}

async function signPayload(secret: string, payloadObj: unknown): Promise<string> {
  const payloadB64 = toBase64Url(textEncoder.encode(JSON.stringify(payloadObj)));
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, textEncoder.encode(payloadB64));
  return `${payloadB64}.${toBase64Url(new Uint8Array(sig))}`;
}

async function verifySignedPayload<T>(secret: string, token: string | undefined): Promise<T | null> {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      textEncoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify']
    );
    const sigBytes = fromBase64Url(sigB64);
    const ok = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes as unknown as BufferSource,
      textEncoder.encode(payloadB64)
    );
    if (!ok) return null;
    const parsed = JSON.parse(textDecoder.decode(fromBase64Url(payloadB64))) as T & { exp?: number };
    if (typeof parsed.exp === 'number' && parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.get('cookie') || '';
  const map: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) {
      try {
        map[key] = decodeURIComponent(val);
      } catch {
        map[key] = val;
      }
    }
  }
  return map;
}

function buildCookieHeader(
  name: string,
  value: string,
  options: { maxAge?: number; path?: string } = {}
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${options.path || '/'}`,
    'HttpOnly',
    'Secure',
    'SameSite=None',
  ];
  if (typeof options.maxAge === 'number') {
    parts.push(`Max-Age=${options.maxAge}`);
  }
  return parts.join('; ');
}

function getAdminEmails(env: WorkerEnv): string[] {
  const raw = cleanSecret(env.ADMIN_EMAIL);
  if (!raw) return [];
  return raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function isEnvAdmin(env: WorkerEnv, email: string): boolean {
  return getAdminEmails(env).includes(email.trim().toLowerCase());
}

function effectiveRole(env: WorkerEnv, user: Pick<StoredUser, 'email' | 'role'>): UserRole {
  if (isEnvAdmin(env, user.email)) return 'admin';
  return user.role === 'admin' ? 'admin' : 'user';
}

function toPublicUser(env: WorkerEnv, user: StoredUser): PublicUser {
  const role = effectiveRole(env, user);
  const plan = resolveEffectiveUserPlan({
    role,
    planTier: user.planTier,
    premiumExpiresAt: user.premiumExpiresAt,
  });
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    provider: user.provider,
    role,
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

function mapUser(row: D1UserRow): StoredUser {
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

async function findUserByEmail(env: WorkerEnv, email: string): Promise<StoredUser | null> {
  await ensureSchema(env);
  const rows = await runD1<D1UserRow>(
    env,
    'SELECT id, email, name, avatar_url, provider, google_sub, password_hash, role, plan_tier, premium_expires_at, created_at, updated_at FROM users WHERE email = ? LIMIT 1',
    [email.trim().toLowerCase()]
  );
  return rows[0] ? mapUser(rows[0]) : null;
}

async function findUserById(env: WorkerEnv, id: string): Promise<StoredUser | null> {
  await ensureSchema(env);
  const rows = await runD1<D1UserRow>(
    env,
    'SELECT id, email, name, avatar_url, provider, google_sub, password_hash, role, plan_tier, premium_expires_at, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
    [id]
  );
  return rows[0] ? mapUser(rows[0]) : null;
}

async function findUserByGoogleSub(env: WorkerEnv, sub: string): Promise<StoredUser | null> {
  await ensureSchema(env);
  const rows = await runD1<D1UserRow>(
    env,
    'SELECT id, email, name, avatar_url, provider, google_sub, password_hash, role, plan_tier, premium_expires_at, created_at, updated_at FROM users WHERE google_sub = ? LIMIT 1',
    [sub]
  );
  return rows[0] ? mapUser(rows[0]) : null;
}

async function countAdmins(env: WorkerEnv): Promise<number> {
  await ensureSchema(env);
  const envAdmins = getAdminEmails(env);
  const rows = await runD1<{ email: string; role: string }>(env, 'SELECT email, role FROM users');
  return rows.filter((r) => r.role === 'admin' || envAdmins.includes(r.email.trim().toLowerCase()))
    .length;
}

async function canClaimFirstAdmin(env: WorkerEnv): Promise<boolean> {
  if (getAdminEmails(env).length > 0) return false;
  return (await countAdmins(env)) === 0;
}

async function createNotification(
  env: WorkerEnv,
  userId: string,
  input: {
    title: string;
    message: string;
    tone: 'success' | 'error' | 'info';
    category: 'export' | 'scanner' | 'dynamic' | 'account' | 'system';
  }
) {
  await ensureSchema(env);
  const item = {
    id: `ntf_${crypto.randomUUID()}`,
    title: input.title.trim().slice(0, 80),
    message: input.message.trim().slice(0, 260),
    tone: input.tone,
    category: input.category,
    read: false,
    createdAt: new Date().toISOString(),
  };
  await runD1(
    env,
    `INSERT INTO notifications (id, user_id, title, message, tone, category, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [item.id, userId, item.title, item.message, item.tone, item.category, 0, item.createdAt]
  );
  return item;
}

async function createWorkerPasswordReset(
  env: WorkerEnv,
  input: { userId: string; email: string; tokenHash: string; expiresAt: string }
): Promise<void> {
  await ensureSchema(env);
  const now = new Date().toISOString();
  const cleanEmail = input.email.trim().toLowerCase();
  const id = `rst_${crypto.randomUUID()}`;
  await runD1(
    env,
    'UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL',
    [now, input.userId]
  );
  await runD1(
    env,
    `INSERT INTO password_resets (id, user_id, email, token_hash, attempts, expires_at, used_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, input.userId, cleanEmail, input.tokenHash, 0, input.expiresAt, null, now]
  );
}

async function verifyAndConsumeWorkerPasswordReset(
  env: WorkerEnv,
  input: { email: string; tokenHash: string; newPasswordHash: string }
): Promise<{ ok: boolean; reason?: string; user?: StoredUser }> {
  await ensureSchema(env);
  const cleanEmail = input.email.trim().toLowerCase();
  const nowIso = new Date().toISOString();
  const rows = await runD1<{
    id: string;
    user_id: string;
    token_hash: string;
    attempts: number;
    expires_at: string;
    used_at: string | null;
  }>(
    env,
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
    await runD1(env, 'UPDATE password_resets SET used_at = ? WHERE id = ?', [nowIso, active.id]);
    return { ok: false, reason: 'Kode reset sudah kedaluwarsa. Minta kode baru.' };
  }
  if (active.attempts >= 5) {
    await runD1(env, 'UPDATE password_resets SET used_at = ? WHERE id = ?', [nowIso, active.id]);
    return { ok: false, reason: 'Terlalu banyak percobaan salah. Minta kode reset baru.' };
  }
  if (!timingSafeEqualStr(active.token_hash, input.tokenHash)) {
    const nextAttempts = active.attempts + 1;
    await runD1(
      env,
      'UPDATE password_resets SET attempts = ?, used_at = CASE WHEN ? >= 5 THEN ? ELSE NULL END WHERE id = ?',
      [nextAttempts, nextAttempts, nowIso, active.id]
    );
    return { ok: false, reason: 'Kode reset tidak cocok.' };
  }

  await runD1(env, 'UPDATE password_resets SET used_at = ? WHERE id = ?', [nowIso, active.id]);
  await runD1(env, 'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [
    input.newPasswordHash,
    nowIso,
    active.user_id,
  ]);
  const updatedUser = await findUserById(env, active.user_id);
  if (!updatedUser) {
    return { ok: false, reason: 'Akun pengguna tidak ditemukan.' };
  }
  return { ok: true, user: updatedUser };
}

async function loadSiteSettings(env: WorkerEnv): Promise<SiteSettingsRecord> {
  if (!isD1Ready(env)) return { ...DEFAULT_SITE_SETTINGS };
  try {
    await ensureSchema(env);
    const rows = await runD1<{ settings_json: string; updated_by: string | null; updated_at: string }>(
      env,
      'SELECT settings_json, updated_by, updated_at FROM site_settings WHERE id = ? LIMIT 1',
      ['default']
    );
    if (!rows[0]?.settings_json) return { ...DEFAULT_SITE_SETTINGS };
    const parsed = JSON.parse(rows[0].settings_json) as Partial<SiteSettingsRecord>;
    const featureAccess = sanitizeFeatureAccessMap(parsed.featureAccess);
    return {
      ...DEFAULT_SITE_SETTINGS,
      ...parsed,
      featureAccess,
      featureLoginRequired: sanitizeFeatureLoginMap(parsed.featureLoginRequired),
      menuLoginRequired: sanitizeMenuLoginMap(parsed.menuLoginRequired),
      premiumPackages: sanitizePremiumPackages(parsed.premiumPackages, featureAccess),
      updatedBy: rows[0].updated_by ?? parsed.updatedBy ?? null,
      updatedAt: rows[0].updated_at ?? parsed.updatedAt ?? DEFAULT_SITE_SETTINGS.updatedAt,
    };
  } catch {
    return { ...DEFAULT_SITE_SETTINGS };
  }
}

function jsonResponse(data: unknown, status = 200, extraHeaders?: Headers): Response {
  const headers = new Headers(extraHeaders);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), { status, headers });
}

function isAllowedOrigin(req: Request, env: WorkerEnv): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  const reqOrigin = new URL(req.url).origin;
  if (origin === reqOrigin) return true;
  const appUrl = cleanSecret(env.APP_URL);
  if (appUrl && appUrl !== 'MY_APP_URL') {
    try {
      return origin === new URL(appUrl).origin;
    } catch {
      return false;
    }
  }
  return false;
}

async function readJsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await req.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function resolveSessionUser(req: Request, env: WorkerEnv): Promise<StoredUser | null> {
  if (!isD1Ready(env)) return null;
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;
  const secret = await getSigningSecret(env);
  const payload = await verifySignedPayload<{ uid?: string; exp?: number }>(secret, rawToken);
  if (!payload?.uid) return null;
  return findUserById(env, payload.uid);
}

function renderOAuthPopupHtml(success: boolean, errorMessage?: string): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Autentikasi gagal' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'Autentikasi berhasil. Jendela ini akan tertutup otomatis.'
    : 'Autentikasi gagal. Anda dapat menutup jendela ini dan mencoba lagi.';

  return `<!doctype html>
<html lang="id">
  <head><meta charset="utf-8" /><title>Autentikasi Google — GarisKode</title></head>
  <body style="font-family: system-ui, sans-serif; padding: 24px; background: #0a0e1a; color: #f8fafc;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const method = request.method.toUpperCase();

    // Webmaster public endpoints
    if (method === 'GET' && pathname === '/ads.txt') {
      const settings = await loadSiteSettings(env);
      return new Response(buildAdsTxtOutput(settings), {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    if (method === 'GET' && pathname === '/robots.txt') {
      const settings = await loadSiteSettings(env);
      return new Response(buildRobotsTxtOutput(settings, url.origin), {
        status: 200,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }

    if (method === 'GET' && pathname === '/sitemap.xml') {
      const settings = await loadSiteSettings(env);
      return new Response(buildSitemapXmlOutput(settings, url.origin), {
        status: 200,
        headers: { 'Content-Type': 'application/xml; charset=utf-8' },
      });
    }

    // Public site configuration
    if (method === 'GET' && pathname === '/api/site-config') {
      const settings = await loadSiteSettings(env);
      return jsonResponse({ config: toPublicSiteConfig(settings) });
    }

    // Public & API-keyed QR Code and 1D Barcode generator endpoints (with .png / .svg aliases)
    if (
      pathname === '/api/qr' ||
      pathname === '/api/qr.png' ||
      pathname === '/api/qr.svg' ||
      pathname === '/api/barcode' ||
      pathname === '/api/barcode.png' ||
      pathname === '/api/barcode.svg'
    ) {
      if (method === 'OPTIONS') {
        const headers = buildPublicCodeApiHeaders({ 'Access-Control-Max-Age': '86400' });
        return new Response(null, { status: 204, headers });
      }
      if (
        method === 'GET' ||
        method === 'HEAD' ||
        (method === 'POST' && pathname.startsWith('/api/qr'))
      ) {
        const kind: 'qr' | 'barcode' = pathname.startsWith('/api/qr') ? 'qr' : 'barcode';
        const forcedFormat: 'png' | 'svg' | undefined = pathname.endsWith('.png')
          ? 'png'
          : pathname.endsWith('.svg')
            ? 'svg'
            : undefined;
        return handleWorkerCodeRender(kind, request, url, env, forcedFormat);
      }
    }

    // Auth & API routing
    if (pathname.startsWith('/api/') || pathname === '/auth/callback' || pathname === '/auth/callback/') {
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && pathname.startsWith('/api/')) {
        if (!isAllowedOrigin(request, env)) {
          return jsonResponse({ error: 'Origin permintaan tidak diizinkan.' }, 403);
        }
      }

      const googleConfigured = Boolean(
        cleanSecret(env.GOOGLE_CLIENT_ID) && cleanSecret(env.GOOGLE_CLIENT_SECRET)
      );
      const emailResetConfigured = Boolean(getWorkerSmtpConfig(env));

      try {
        if (method === 'GET' && pathname === '/api/auth/me') {
          const user = await resolveSessionUser(request, env);
          let claimable = false;
          let canResetViaGoogle = false;
          if (isD1Ready(env)) {
            try {
              claimable = await canClaimFirstAdmin(env);
            } catch {
              claimable = false;
            }
            if (user) {
              const cookies = parseCookies(request);
              const gToken = cookies[GOOGLE_RESET_COOKIE_NAME];
              if (gToken) {
                const secret = await getSigningSecret(env);
                const gPayload = await verifySignedPayload<{
                  uid?: string;
                  purpose?: string;
                  exp?: number;
                }>(secret, gToken);
                canResetViaGoogle = Boolean(
                  gPayload && gPayload.uid === user.id && gPayload.purpose === 'google-pw-reset'
                );
              }
            }
          }
          return jsonResponse({
            authenticated: Boolean(user),
            user: user ? toPublicUser(env, user) : null,
            canClaimAdmin: claimable,
            canResetViaGoogle,
            storageMode: isD1Ready(env) ? 'cloudflare-d1' : 'local-server',
            googleOAuthConfigured: googleConfigured,
            emailResetConfigured,
          });
        }

        if (method === 'POST' && pathname === '/api/auth/register') {
          const body = await readJsonBody(request);
          const name = typeof body.name === 'string' ? body.name.trim() : '';
          const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
          const password = typeof body.password === 'string' ? body.password : '';

          if (name.length < 2 || name.length > 60) {
            return jsonResponse({ error: 'Nama lengkap harus 2 sampai 60 karakter.' }, 400);
          }
          if (!EMAIL_REGEX.test(email) || email.length > 120) {
            return jsonResponse({ error: 'Format alamat email tidak valid.' }, 400);
          }
          if (password.length < 8 || password.length > 128) {
            return jsonResponse({ error: 'Kata sandi minimal 8 karakter.' }, 400);
          }

          const existing = await findUserByEmail(env, email);
          if (existing) {
            return jsonResponse(
              {
                error:
                  existing.provider === 'google' && !existing.passwordHash
                    ? 'Email ini sudah terdaftar via Google. Silakan masuk dengan Google.'
                    : 'Email sudah terdaftar. Silakan masuk ke akun Anda.',
              },
              409
            );
          }

          const now = new Date().toISOString();
          const newUser: StoredUser = {
            id: `usr_${crypto.randomUUID()}`,
            email,
            name,
            avatarUrl: null,
            provider: 'email',
            googleSub: null,
            passwordHash: await hashPassword(password),
            role: isEnvAdmin(env, email) ? 'admin' : 'user',
            planTier: 'free',
            premiumExpiresAt: null,
            createdAt: now,
            updatedAt: now,
          };

          await ensureSchema(env);
          await runD1(
            env,
            `INSERT INTO users (id, email, name, avatar_url, provider, google_sub, password_hash, role, plan_tier, premium_expires_at, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              newUser.id,
              newUser.email,
              newUser.name,
              newUser.avatarUrl,
              newUser.provider,
              newUser.googleSub,
              newUser.passwordHash,
              newUser.role,
              newUser.planTier,
              newUser.premiumExpiresAt,
              newUser.createdAt,
              newUser.updatedAt,
            ]
          );

          await createNotification(env, newUser.id, {
            title: 'Akun GarisKode Dibuat',
            message: `Selamat datang, ${newUser.name}! Akun Anda telah aktif di Cloudflare D1.`,
            tone: 'success',
            category: 'account',
          });

          const secret = await getSigningSecret(env);
          const sessionToken = await signPayload(secret, {
            uid: newUser.id,
            exp: Date.now() + SESSION_TTL_SEC * 1000,
          });
          const headers = new Headers();
          headers.append(
            'Set-Cookie',
            buildCookieHeader(SESSION_COOKIE_NAME, sessionToken, { maxAge: SESSION_TTL_SEC })
          );

          return jsonResponse(
            {
              user: toPublicUser(env, newUser),
              canClaimAdmin: await canClaimFirstAdmin(env),
              storageMode: 'cloudflare-d1',
            },
            201,
            headers
          );
        }

        if (method === 'POST' && pathname === '/api/auth/login') {
          const body = await readJsonBody(request);
          const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
          const password = typeof body.password === 'string' ? body.password : '';

          if (!EMAIL_REGEX.test(email) || !password) {
            return jsonResponse({ error: 'Masukkan email dan kata sandi yang valid.' }, 400);
          }

          const user = await findUserByEmail(env, email);
          if (!user) {
            return jsonResponse({ error: 'Email atau kata sandi salah.' }, 401);
          }
          if (!user.passwordHash) {
            return jsonResponse(
              { error: 'Akun ini terdaftar menggunakan Google. Silakan klik Masuk dengan Google.' },
              400
            );
          }
          const valid = await verifyPassword(password, user.passwordHash);
          if (!valid) {
            return jsonResponse({ error: 'Email atau kata sandi salah.' }, 401);
          }

          await createNotification(env, user.id, {
            title: 'Berhasil Masuk',
            message: `Anda masuk kembali sebagai ${user.email}.`,
            tone: 'info',
            category: 'account',
          });

          const secret = await getSigningSecret(env);
          const sessionToken = await signPayload(secret, {
            uid: user.id,
            exp: Date.now() + SESSION_TTL_SEC * 1000,
          });
          const headers = new Headers();
          headers.append(
            'Set-Cookie',
            buildCookieHeader(SESSION_COOKIE_NAME, sessionToken, { maxAge: SESSION_TTL_SEC })
          );

          return jsonResponse(
            {
              user: toPublicUser(env, user),
              canClaimAdmin: await canClaimFirstAdmin(env),
              storageMode: 'cloudflare-d1',
            },
            200,
            headers
          );
        }

        if (method === 'PATCH' && pathname === '/api/auth/profile') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
          const body = await readJsonBody(request);
          const name = typeof body.name === 'string' ? body.name.trim() : '';
          if (name.length < 2 || name.length > 60) {
            return jsonResponse({ error: 'Nama lengkap harus 2 sampai 60 karakter.' }, 400);
          }
          const now = new Date().toISOString();
          await runD1(env, 'UPDATE users SET name = ?, updated_at = ? WHERE id = ?', [
            name,
            now,
            user.id,
          ]);
          const updated = await findUserById(env, user.id);
          if (!updated) return jsonResponse({ error: 'Akun tidak ditemukan.' }, 404);
          return jsonResponse({ user: toPublicUser(env, updated) });
        }

        if (method === 'POST' && pathname === '/api/auth/logout') {
          const headers = new Headers();
          headers.append('Set-Cookie', buildCookieHeader(SESSION_COOKIE_NAME, '', { maxAge: 0 }));
          headers.append(
            'Set-Cookie',
            buildCookieHeader(GOOGLE_RESET_COOKIE_NAME, '', { maxAge: 0 })
          );
          return jsonResponse({ ok: true }, 200, headers);
        }

        if (method === 'POST' && pathname === '/api/auth/forgot-password') {
          const body = await readJsonBody(request);
          const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
          if (!EMAIL_REGEX.test(email) || email.length > 120) {
            return jsonResponse({ error: 'Masukkan alamat email yang valid.' }, 400);
          }

          if (!emailResetConfigured) {
            return jsonResponse({
              ok: true,
              emailConfigured: false,
              message:
                'Pengiriman email reset otomatis belum aktif di server. Gunakan Masuk dengan Google (jika email sama) atau minta Kode Reset 15 menit dari Admin website.',
            });
          }

          const user = await findUserByEmail(env, email);
          if (user) {
            const code = generateResetCode();
            const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
            await createWorkerPasswordReset(env, {
              userId: user.id,
              email: user.email,
              tokenHash: await sha256Hex(code),
              expiresAt,
            });
            try {
              const appOriginRaw = cleanSecret(env.APP_URL);
              let publicOrigin = url.origin;
              if (appOriginRaw && appOriginRaw !== 'MY_APP_URL') {
                try {
                  publicOrigin = new URL(appOriginRaw).origin;
                } catch {
                  publicOrigin = url.origin;
                }
              }
              await sendWorkerPasswordResetEmail(env, {
                to: user.email,
                name: user.name,
                code,
                origin: publicOrigin,
              });
            } catch (mailErr) {
              console.error('Worker send reset email failed:', mailErr);
              return jsonResponse(
                {
                  error:
                    'Gagal mengirim email reset kata sandi via SMTP. Periksa konfigurasi SMTP_HOST, SMTP_PORT, SMTP_USER, dan SMTP_PASS.',
                },
                502
              );
            }
          }

          return jsonResponse({
            ok: true,
            emailConfigured: true,
            message:
              'Jika email terdaftar, kode reset kata sandi (berlaku 15 menit) telah dikirim ke kotak masuk Anda.',
          });
        }

        if (method === 'POST' && pathname === '/api/auth/reset-password') {
          const body = await readJsonBody(request);
          const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
          const code = normalizeResetCode(body.code);
          const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

          if (!EMAIL_REGEX.test(email) || email.length > 120) {
            return jsonResponse({ error: 'Format alamat email tidak valid.' }, 400);
          }
          if (code.length < 6 || code.length > 16) {
            return jsonResponse({ error: 'Masukkan kode reset yang valid.' }, 400);
          }
          if (newPassword.length < 8 || newPassword.length > 128) {
            return jsonResponse({ error: 'Kata sandi baru minimal 8 karakter.' }, 400);
          }

          const result = await verifyAndConsumeWorkerPasswordReset(env, {
            email,
            tokenHash: await sha256Hex(code),
            newPasswordHash: await hashPassword(newPassword),
          });
          if (!result.ok || !result.user) {
            return jsonResponse({ error: result.reason || 'Kode reset tidak valid.' }, 400);
          }

          await createNotification(env, result.user.id, {
            title: 'Kata Sandi Direset',
            message: 'Kata sandi akun GarisKode Anda berhasil diperbarui melalui kode reset.',
            tone: 'success',
            category: 'account',
          });

          return jsonResponse({
            ok: true,
            message: 'Kata sandi berhasil diperbarui. Silakan masuk menggunakan kata sandi baru Anda.',
          });
        }

        if (method === 'POST' && pathname === '/api/auth/change-password') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
          const body = await readJsonBody(request);
          const currentPassword =
            typeof body.currentPassword === 'string' ? body.currentPassword : '';
          const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

          if (newPassword.length < 8 || newPassword.length > 128) {
            return jsonResponse({ error: 'Kata sandi baru minimal 8 karakter.' }, 400);
          }
          if (user.passwordHash) {
            const valid = await verifyPassword(currentPassword, user.passwordHash);
            if (!currentPassword || !valid) {
              return jsonResponse({ error: 'Kata sandi saat ini salah.' }, 401);
            }
          }

          const now = new Date().toISOString();
          await runD1(env, 'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [
            await hashPassword(newPassword),
            now,
            user.id,
          ]);
          const updated = await findUserById(env, user.id);
          if (!updated) return jsonResponse({ error: 'Akun tidak ditemukan.' }, 404);

          await createNotification(env, updated.id, {
            title: 'Kata Sandi Diperbarui',
            message: 'Kata sandi akun Anda berhasil diubah.',
            tone: 'success',
            category: 'account',
          });

          return jsonResponse({ ok: true, user: toPublicUser(env, updated) });
        }

        if (method === 'POST' && pathname === '/api/auth/reset-via-google') {
          const user = await resolveSessionUser(request, env);
          if (!user) {
            return jsonResponse(
              { error: 'Silakan masuk dengan akun Google Anda terlebih dahulu.' },
              401
            );
          }

          const cookies = parseCookies(request);
          const gToken = cookies[GOOGLE_RESET_COOKIE_NAME];
          const secret = await getSigningSecret(env);
          const gPayload = await verifySignedPayload<{
            uid?: string;
            purpose?: string;
            exp?: number;
          }>(secret, gToken);

          if (
            !gPayload ||
            gPayload.uid !== user.id ||
            gPayload.purpose !== 'google-pw-reset'
          ) {
            return jsonResponse(
              {
                error:
                  'Sesi verifikasi Gmail kedaluwarsa atau tidak valid. Silakan klik Masuk dengan Google lagi untuk mengatur ulang kata sandi.',
              },
              403
            );
          }

          const body = await readJsonBody(request);
          const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
          if (newPassword.length < 8 || newPassword.length > 128) {
            return jsonResponse({ error: 'Kata sandi baru minimal 8 karakter.' }, 400);
          }

          const now = new Date().toISOString();
          await runD1(env, 'UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [
            await hashPassword(newPassword),
            now,
            user.id,
          ]);
          const updated = await findUserById(env, user.id);
          if (!updated) return jsonResponse({ error: 'Akun tidak ditemukan.' }, 404);

          await createNotification(env, updated.id, {
            title: 'Kata Sandi Direset via Gmail',
            message: 'Kata sandi baru berhasil disimpan setelah verifikasi login Google.',
            tone: 'success',
            category: 'account',
          });

          const headers = new Headers();
          headers.append(
            'Set-Cookie',
            buildCookieHeader(GOOGLE_RESET_COOKIE_NAME, '', { maxAge: 0 })
          );
          return jsonResponse({ ok: true, user: toPublicUser(env, updated) }, 200, headers);
        }

        if (method === 'GET' && pathname === '/api/auth/google/url') {
          const clientId = cleanSecret(env.GOOGLE_CLIENT_ID);
          const clientSecret = cleanSecret(env.GOOGLE_CLIENT_SECRET);
          if (!clientId || !clientSecret) {
            return jsonResponse(
              {
                code: 'GOOGLE_OAUTH_NOT_CONFIGURED',
                error:
                  'GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET belum diisi di Cloudflare Worker Secrets.',
              },
              400
            );
          }

          const state = randomHex(24);
          const codeVerifier = randomBase64Url(32);
          const codeChallenge = await sha256Base64Url(codeVerifier);
          const secret = await getSigningSecret(env);
          const txToken = await signPayload(secret, {
            state,
            cv: codeVerifier,
            exp: Date.now() + TX_TTL_SEC * 1000,
          });

          const redirectUri = `${url.origin}/auth/callback`;
          const params = new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            scope: 'openid email profile',
            state,
            code_challenge: codeChallenge,
            code_challenge_method: 'S256',
            prompt: 'select_account',
          });

          const headers = new Headers();
          headers.append(
            'Set-Cookie',
            buildCookieHeader(TX_COOKIE_NAME, txToken, {
              maxAge: TX_TTL_SEC,
              path: '/auth/callback',
            })
          );
          return jsonResponse(
            { url: `${GOOGLE_AUTHORIZE_URL}?${params.toString()}` },
            200,
            headers
          );
        }

        if (method === 'GET' && (pathname === '/auth/callback' || pathname === '/auth/callback/')) {
          const errorParam = url.searchParams.get('error');
          const code = url.searchParams.get('code');
          const state = url.searchParams.get('state');
          const cookies = parseCookies(request);
          const txToken = cookies[TX_COOKIE_NAME];

          const clearTxHeader = buildCookieHeader(TX_COOKIE_NAME, '', {
            maxAge: 0,
            path: '/auth/callback',
          });

          const secret = await getSigningSecret(env);
          const tx = await verifySignedPayload<{ state?: string; cv?: string; exp?: number }>(
            secret,
            txToken
          );

          if (errorParam || !code || !state || !tx?.state || !tx.cv || !timingSafeEqualStr(state, tx.state)) {
            const headers = new Headers({ 'Content-Type': 'text/html; charset=utf-8' });
            headers.append('Set-Cookie', clearTxHeader);
            return new Response(
              renderOAuthPopupHtml(false, errorParam || 'State OAuth tidak valid atau kedaluwarsa.'),
              { status: 400, headers }
            );
          }

          const clientId = cleanSecret(env.GOOGLE_CLIENT_ID);
          const clientSecret = cleanSecret(env.GOOGLE_CLIENT_SECRET);
          const redirectUri = `${url.origin}/auth/callback`;

          const tokenResp = await fetch(GOOGLE_TOKEN_URL, {
            method: 'POST',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({
              grant_type: 'authorization_code',
              client_id: clientId,
              client_secret: clientSecret,
              code,
              code_verifier: tx.cv,
              redirect_uri: redirectUri,
            }),
          });

          const tokenData = (await tokenResp.json()) as {
            access_token?: string;
            error?: string;
            error_description?: string;
          };
          if (!tokenResp.ok || !tokenData.access_token) {
            throw new Error(tokenData.error_description || tokenData.error || 'Gagal menukar token Google');
          }

          const userInfoResp = await fetch(GOOGLE_USERINFO_URL, {
            headers: { Authorization: `Bearer ${tokenData.access_token}` },
          });
          const profile = (await userInfoResp.json()) as {
            sub?: string;
            email?: string;
            email_verified?: boolean;
            name?: string;
            picture?: string;
          };
          if (!userInfoResp.ok || !profile.sub || !profile.email) {
            throw new Error('Gagal membaca profil akun Google.');
          }
          if (profile.email_verified === false) {
            throw new Error('Alamat email akun Google Anda belum terverifikasi.');
          }

          const cleanEmail = profile.email.trim().toLowerCase();
          const now = new Date().toISOString();
          const existing =
            (await findUserByGoogleSub(env, profile.sub)) ?? (await findUserByEmail(env, cleanEmail));

          let user: StoredUser;
          let isNew = false;

          if (existing) {
            const nextRole: UserRole =
              isEnvAdmin(env, cleanEmail) || existing.role === 'admin' ? 'admin' : 'user';
            user = {
              ...existing,
              name: (profile.name || '').trim() || existing.name,
              avatarUrl: profile.picture ?? existing.avatarUrl,
              googleSub: profile.sub,
              role: nextRole,
              updatedAt: now,
            };
            await runD1(
              env,
              'UPDATE users SET name = ?, avatar_url = ?, google_sub = ?, role = ?, updated_at = ? WHERE id = ?',
              [user.name, user.avatarUrl, user.googleSub, user.role, user.updatedAt, user.id]
            );
          } else {
            isNew = true;
            user = {
              id: `usr_${crypto.randomUUID()}`,
              email: cleanEmail,
              name: (profile.name || '').trim() || cleanEmail.split('@')[0],
              avatarUrl: profile.picture ?? null,
              provider: 'google',
              googleSub: profile.sub,
              passwordHash: null,
              role: isEnvAdmin(env, cleanEmail) ? 'admin' : 'user',
              planTier: 'free',
              premiumExpiresAt: null,
              createdAt: now,
              updatedAt: now,
            };
            await runD1(
              env,
              `INSERT INTO users (id, email, name, avatar_url, provider, google_sub, password_hash, role, plan_tier, premium_expires_at, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                user.id,
                user.email,
                user.name,
                user.avatarUrl,
                user.provider,
                user.googleSub,
                user.passwordHash,
                user.role,
                user.planTier,
                user.premiumExpiresAt,
                user.createdAt,
                user.updatedAt,
              ]
            );
          }

          await createNotification(env, user.id, {
            title: isNew ? 'Akun Google Terhubung' : 'Masuk via Google',
            message: isNew
              ? `Selamat datang, ${user.name}! Akun Google Anda telah terdaftar.`
              : `Anda masuk dengan akun Google (${user.email}).`,
            tone: 'success',
            category: 'account',
          });

          const sessionToken = await signPayload(secret, {
            uid: user.id,
            exp: Date.now() + SESSION_TTL_SEC * 1000,
          });
          const googleResetToken = await signPayload(secret, {
            uid: user.id,
            purpose: 'google-pw-reset',
            exp: Date.now() + GOOGLE_RESET_TTL_SEC * 1000,
          });
          const headers = new Headers({ 'Content-Type': 'text/html; charset=utf-8' });
          headers.append('Set-Cookie', clearTxHeader);
          headers.append(
            'Set-Cookie',
            buildCookieHeader(SESSION_COOKIE_NAME, sessionToken, { maxAge: SESSION_TTL_SEC })
          );
          headers.append(
            'Set-Cookie',
            buildCookieHeader(GOOGLE_RESET_COOKIE_NAME, googleResetToken, {
              maxAge: GOOGLE_RESET_TTL_SEC,
            })
          );
          return new Response(renderOAuthPopupHtml(true), { status: 200, headers });
        }

        // Notifications
        if (method === 'GET' && pathname === '/api/notifications') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Autentikasi diperlukan.' }, 401);
          const rows = await runD1<{
            id: string;
            title: string;
            message: string;
            tone: string;
            category: string;
            is_read: number;
            created_at: string;
          }>(
            env,
            'SELECT id, title, message, tone, category, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40',
            [user.id]
          );
          return jsonResponse({
            items: rows.map((r) => ({
              id: r.id,
              title: r.title,
              message: r.message,
              tone: r.tone === 'success' || r.tone === 'error' ? r.tone : 'info',
              category: r.category || 'system',
              read: Boolean(r.is_read),
              createdAt: r.created_at,
            })),
          });
        }

        if (method === 'POST' && pathname === '/api/notifications') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Autentikasi diperlukan.' }, 401);
          const body = await readJsonBody(request);
          const title = typeof body.title === 'string' ? body.title.trim() : '';
          const message = typeof body.message === 'string' ? body.message.trim() : '';
          if (!title || !message) {
            return jsonResponse({ error: 'Judul dan pesan notifikasi wajib diisi.' }, 400);
          }
          const tone =
            body.tone === 'success' || body.tone === 'error' || body.tone === 'info'
              ? body.tone
              : 'info';
          const category =
            body.category === 'export' ||
            body.category === 'scanner' ||
            body.category === 'dynamic' ||
            body.category === 'account' ||
            body.category === 'system'
              ? body.category
              : 'system';
          const item = await createNotification(env, user.id, { title, message, tone, category });
          return jsonResponse({ item }, 201);
        }

        if (method === 'PATCH' && pathname === '/api/notifications/read-all') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Autentikasi diperlukan.' }, 401);
          await runD1(
            env,
            'UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0',
            [user.id]
          );
          return jsonResponse({ ok: true });
        }

        if (method === 'PATCH' && pathname.startsWith('/api/notifications/') && pathname.endsWith('/read')) {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Autentikasi diperlukan.' }, 401);
          const id = decodeURIComponent(
            pathname.slice('/api/notifications/'.length, -'/read'.length)
          );
          if (!id) return jsonResponse({ error: 'ID notifikasi tidak valid.' }, 400);
          await runD1(env, 'UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [
            id,
            user.id,
          ]);
          return jsonResponse({ ok: true });
        }

        if (method === 'DELETE' && pathname === '/api/notifications') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Autentikasi diperlukan.' }, 401);
          await runD1(env, 'DELETE FROM notifications WHERE user_id = ?', [user.id]);
          return jsonResponse({ ok: true });
        }

        // User barcode history
        if (method === 'GET' && pathname === '/api/user-data/history') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Autentikasi diperlukan.' }, 401);
          const rows = await runD1<{
            id: string;
            label: string;
            config_json: string;
            created_at: string;
          }>(
            env,
            'SELECT id, label, config_json, created_at FROM saved_barcodes WHERE user_id = ? ORDER BY created_at DESC LIMIT 60',
            [user.id]
          );
          const items = rows
            .map((r) => {
              try {
                return {
                  id: r.id,
                  label: r.label,
                  createdAt: r.created_at,
                  config: JSON.parse(r.config_json) as Record<string, unknown>,
                };
              } catch {
                return null;
              }
            })
            .filter(Boolean);
          return jsonResponse({ items });
        }

        if (method === 'POST' && pathname === '/api/user-data/history') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Autentikasi diperlukan.' }, 401);
          const settings = await loadSiteSettings(env);
          const publicUser = toPublicUser(env, user);
          if (settings.featureAccess.cloud_history === 'premium' && !publicUser.isPremiumActive) {
            return jsonResponse(
              {
                error: 'Fitur Sinkronisasi Riwayat Cloud khusus pengguna Premium.',
                code: 'PREMIUM_REQUIRED',
                featureKey: 'cloud_history',
              },
              403
            );
          }
          const body = await readJsonBody(request);
          const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : `saved-${Date.now()}`;
          const label =
            typeof body.label === 'string' && body.label.trim()
              ? body.label.trim().slice(0, 80)
              : 'Desain Tanpa Nama';
          const createdAt =
            typeof body.createdAt === 'string' && body.createdAt.trim()
              ? body.createdAt.trim()
              : new Date().toISOString();
          if (!body.config || typeof body.config !== 'object') {
            return jsonResponse({ error: 'Konfigurasi barcode tidak valid.' }, 400);
          }
          const configJson = JSON.stringify(body.config);
          if (configJson.length > 260_000) {
            return jsonResponse({ error: 'Ukuran desain terlalu besar.' }, 413);
          }
          await runD1(
            env,
            `INSERT OR REPLACE INTO saved_barcodes (id, user_id, label, config_json, created_at)
             VALUES (?, ?, ?, ?, ?)`,
            [id, user.id, label, configJson, createdAt]
          );
          return jsonResponse({ ok: true }, 201);
        }

        if (method === 'DELETE' && pathname === '/api/user-data/history') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Autentikasi diperlukan.' }, 401);
          await runD1(env, 'DELETE FROM saved_barcodes WHERE user_id = ?', [user.id]);
          return jsonResponse({ ok: true });
        }

        if (method === 'DELETE' && pathname.startsWith('/api/user-data/history/')) {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Autentikasi diperlukan.' }, 401);
          const id = decodeURIComponent(pathname.slice('/api/user-data/history/'.length));
          if (!id) return jsonResponse({ error: 'ID item tidak valid.' }, 400);
          await runD1(env, 'DELETE FROM saved_barcodes WHERE id = ? AND user_id = ?', [id, user.id]);
          return jsonResponse({ ok: true });
        }

        // PDF Upload & Serving (Static & Dynamic QR PDF Support)
        if (method === 'POST' && pathname === '/api/pdf-files') {
          await ensureSchema(env);
          const contentType = (request.headers.get('content-type') || '').toLowerCase();
          if (!contentType.includes('application/pdf')) {
            return jsonResponse(
              { error: 'Berkas PDF kosong atau format Content-Type tidak sesuai.' },
              400
            );
          }
          const rawBuf = await request.arrayBuffer();
          const bytes = new Uint8Array(rawBuf);
          if (bytes.length === 0) {
            return jsonResponse({ error: 'Berkas PDF kosong.' }, 400);
          }
          if (bytes.length > WORKER_MAX_PDF_BYTES) {
            return jsonResponse({ error: 'Ukuran berkas PDF melebihi batas maksimal 5 MB.' }, 413);
          }
          if (!workerIsPdfMagic(bytes)) {
            return jsonResponse(
              { error: 'Berkas tidak valid. Pastikan file benar-benar dokumen PDF (.pdf).' },
              400
            );
          }

          const sessionUser = await resolveSessionUser(request, env);
          const settings = await loadSiteSettings(env);
          if (settings.featureAccess.qr_pdf_upload === 'premium') {
            if (!sessionUser) {
              return jsonResponse(
                {
                  error: 'Silakan masuk akun Premium terlebih dahulu untuk mengunggah dokumen PDF.',
                  code: 'PREMIUM_REQUIRED',
                  featureKey: 'qr_pdf_upload',
                },
                401
              );
            }
            const publicUser = toPublicUser(env, sessionUser);
            if (!publicUser.isPremiumActive && publicUser.role !== 'admin') {
              return jsonResponse(
                {
                  error: 'Fitur Unggah & Hosting Dokumen PDF QR khusus pengguna Premium.',
                  code: 'PREMIUM_REQUIRED',
                  featureKey: 'qr_pdf_upload',
                },
                403
              );
            }
          } else if (settings.featureLoginRequired.qr_pdf_upload && !sessionUser) {
            return jsonResponse(
              {
                error: 'Silakan masuk akun terlebih dahulu untuk mengunggah dokumen PDF.',
                code: 'LOGIN_REQUIRED',
                featureKey: 'qr_pdf_upload',
              },
              401
            );
          }

          const rawNameHeader = request.headers.get('x-file-name') || 'dokumen.pdf';
          let decodedName = 'dokumen.pdf';
          try {
            decodedName = decodeURIComponent(rawNameHeader);
          } catch {
            decodedName = rawNameHeader;
          }
          const filename = workerSanitizePdfFilename(decodedName);
          const id = `pdf_${randomHex(12)}`;
          const now = new Date().toISOString();
          const chunkCount = Math.max(1, Math.ceil(bytes.length / WORKER_PDF_CHUNK_BYTES));

          await runD1(
            env,
            `INSERT INTO pdf_files (id, user_id, filename, mime_type, size_bytes, chunk_count, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [id, sessionUser?.id ?? null, filename, 'application/pdf', bytes.length, chunkCount, now]
          );

          for (let i = 0; i < chunkCount; i++) {
            const slice = bytes.subarray(
              i * WORKER_PDF_CHUNK_BYTES,
              Math.min((i + 1) * WORKER_PDF_CHUNK_BYTES, bytes.length)
            );
            await runD1(
              env,
              `INSERT INTO pdf_file_chunks (file_id, chunk_index, data_base64)
               VALUES (?, ?, ?)`,
              [id, i, workerBytesToBase64(slice)]
            );
          }

          return jsonResponse(
            {
              file: {
                id,
                filename,
                sizeBytes: bytes.length,
                url: `/api/pdf-files/${id}`,
                createdAt: now,
              },
            },
            201
          );
        }

        if (method === 'GET' && pathname.startsWith('/api/pdf-files/')) {
          const id = decodeURIComponent(pathname.slice('/api/pdf-files/'.length));
          if (!WORKER_PDF_ID_REGEX.test(id)) {
            return jsonResponse({ error: 'ID berkas PDF tidak valid.' }, 400);
          }
          await ensureSchema(env);
          const metaRows = await runD1<{
            id: string;
            filename: string;
            size_bytes: number;
          }>(env, 'SELECT id, filename, size_bytes FROM pdf_files WHERE id = ? LIMIT 1', [id]);
          const meta = metaRows[0];
          if (!meta) {
            return jsonResponse({ error: 'Berkas PDF tidak ditemukan.' }, 404);
          }
          const chunkRows = await runD1<{ chunk_index: number; data_base64: string }>(
            env,
            'SELECT chunk_index, data_base64 FROM pdf_file_chunks WHERE file_id = ? ORDER BY chunk_index ASC',
            [id]
          );
          if (chunkRows.length === 0) {
            return jsonResponse({ error: 'Berkas PDF tidak ditemukan.' }, 404);
          }

          const parts = chunkRows.map((row) => workerBase64ToBytes(row.data_base64));
          const totalLen = parts.reduce((acc, p) => acc + p.length, 0);
          const merged = new Uint8Array(totalLen);
          let offset = 0;
          for (const part of parts) {
            merged.set(part, offset);
            offset += part.length;
          }

          const download = url.searchParams.get('download') === '1';
          const asciiSafeName = meta.filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_');

          return new Response(merged, {
            status: 200,
            headers: {
              'Content-Type': 'application/pdf',
              'X-Content-Type-Options': 'nosniff',
              'Cache-Control': 'public, max-age=31536000, immutable',
              'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${asciiSafeName}"`,
            },
          });
        }

        // Dynamic QR Links & Creator-Only Scan/View Analytics
        if (method === 'GET' && pathname === '/api/dynamic-links') {
          const user = await resolveSessionUser(request, env);
          if (!user) {
            return jsonResponse(
              { error: 'Masuk akun untuk melihat daftar dan statistik QR Dinamis Anda.' },
              401
            );
          }
          await ensureSchema(env);
          const rows = await runD1<WorkerD1DynamicRow>(
            env,
            `SELECT ${WORKER_DYNAMIC_COLUMNS}
             FROM dynamic_links WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100`,
            [user.id]
          );
          return jsonResponse({ items: rows.map(mapWorkerDynamicOwnerDto) });
        }

        if (method === 'POST' && pathname === '/api/dynamic-links') {
          const user = await resolveSessionUser(request, env);
          if (!user) {
            return jsonResponse(
              { error: 'Silakan masuk akun terlebih dahulu untuk menyimpan QR Dinamis.' },
              401
            );
          }
          const settings = await loadSiteSettings(env);
          const publicUser = toPublicUser(env, user);
          if (settings.featureAccess.studio_qr_dynamic === 'premium' && !publicUser.isPremiumActive) {
            return jsonResponse(
              {
                error: 'Fitur QR Code Dinamis khusus pengguna Premium.',
                code: 'PREMIUM_REQUIRED',
                featureKey: 'studio_qr_dynamic',
              },
              403
            );
          }

          await ensureSchema(env);
          const body = await readJsonBody(request);
          const slug = workerSanitizeSlug(body.slug);
          if (!slug || slug.length < 2) {
            return jsonResponse(
              { error: 'Slug QR Dinamis minimal 2 karakter (huruf, angka, atau tanda hubung).' },
              400
            );
          }

          const contentType: DynamicContentType =
            body.contentType === 'pdf' ? 'pdf' : body.contentType === 'bio' ? 'bio' : 'url';

          if (
            contentType === 'pdf' &&
            settings.featureAccess.qr_pdf_upload === 'premium' &&
            !publicUser.isPremiumActive &&
            publicUser.role !== 'admin'
          ) {
            return jsonResponse(
              {
                error: 'Fitur QR Dokumen PDF khusus pengguna Premium.',
                code: 'PREMIUM_REQUIRED',
                featureKey: 'qr_pdf_upload',
              },
              403
            );
          }
          if (
            contentType === 'bio' &&
            settings.featureAccess.dynamic_qr_bio === 'premium' &&
            !publicUser.isPremiumActive &&
            publicUser.role !== 'admin'
          ) {
            return jsonResponse(
              {
                error: 'Fitur Halaman Mini Bio & Menu Digital QR Dinamis khusus pengguna Premium.',
                code: 'PREMIUM_REQUIRED',
                featureKey: 'dynamic_qr_bio',
              },
              403
            );
          }

          let pdfFileId: string | null = null;
          let pdfFileName: string | null = null;
          let pdfFileSize: number | null = null;
          let bioJson: string | null = null;

          if (contentType === 'pdf') {
            if (typeof body.pdfFileId === 'string' && body.pdfFileId.trim()) {
              const cleanId = body.pdfFileId.trim();
              if (!WORKER_PDF_ID_REGEX.test(cleanId)) {
                return jsonResponse({ error: 'ID berkas PDF tidak valid.' }, 400);
              }
              const pdfRows = await runD1<{ id: string; filename: string; size_bytes: number }>(
                env,
                'SELECT id, filename, size_bytes FROM pdf_files WHERE id = ? LIMIT 1',
                [cleanId]
              );
              if (!pdfRows[0]) {
                return jsonResponse(
                  { error: 'Berkas PDF yang dipilih tidak ditemukan di server.' },
                  404
                );
              }
              pdfFileId = pdfRows[0].id;
              pdfFileName = pdfRows[0].filename;
              pdfFileSize = Number(pdfRows[0].size_bytes) || 0;
            } else {
              pdfFileName =
                typeof body.pdfFileName === 'string' && body.pdfFileName.trim()
                  ? body.pdfFileName.trim().slice(0, 120)
                  : null;
              pdfFileSize =
                typeof body.pdfFileSize === 'number' &&
                Number.isFinite(body.pdfFileSize) &&
                body.pdfFileSize > 0
                  ? Math.round(body.pdfFileSize)
                  : null;
            }
          } else if (contentType === 'bio') {
            const sanitizedBio = sanitizeBioPageData(body.bioPage);
            if (!sanitizedBio) {
              return jsonResponse(
                { error: 'Isi minimal nama halaman atau satu tautan/menu untuk Halaman Bio Dinamis.' },
                400
              );
            }
            bioJson = JSON.stringify(sanitizedBio);
          }

          const rawTarget =
            contentType === 'bio'
              ? `bio://${slug}`
              : contentType === 'pdf' && pdfFileId
                ? `/api/pdf-files/${pdfFileId}`
                : body.targetUrl;
          const validTargetUrl = workerValidateTargetUrl(rawTarget, contentType);
          if (!validTargetUrl) {
            return jsonResponse(
              {
                error:
                  contentType === 'pdf'
                    ? 'Unggah file PDF atau masukkan URL PDF yang valid (https:// atau http://).'
                    : 'Masukkan URL tujuan yang valid (diawali https:// atau http://).',
              },
              400
            );
          }

          const expiresAt = sanitizeExpiresAt(body.expiresAt);
          const maxScans = sanitizeMaxScans(body.maxScans);
          const wantsPin = typeof body.password === 'string' && body.password.trim().length > 0;
          if (
            (wantsPin || expiresAt !== null || maxScans !== null) &&
            settings.featureAccess.dynamic_qr_security === 'premium' &&
            !publicUser.isPremiumActive &&
            publicUser.role !== 'admin'
          ) {
            return jsonResponse(
              {
                error:
                  'Fitur PIN, Jadwal Kedaluwarsa & Batas Pindai QR Dinamis khusus pengguna Premium.',
                code: 'PREMIUM_REQUIRED',
                featureKey: 'dynamic_qr_security',
              },
              403
            );
          }

          let passwordHash: string | null | undefined = undefined;
          if (body.clearPassword === true) {
            passwordHash = null;
          } else if (wantsPin && typeof body.password === 'string') {
            const trimmedPin = body.password.trim();
            if (trimmedPin.length < 4 || trimmedPin.length > 32) {
              return jsonResponse(
                { error: 'PIN / kata sandi QR harus 4 hingga 32 karakter.' },
                400
              );
            }
            passwordHash = await hashDynamicPin(trimmedPin);
          }

          const title =
            typeof body.title === 'string' && body.title.trim()
              ? body.title.trim().slice(0, 100)
              : contentType === 'pdf' && pdfFileName
                ? pdfFileName
                : `Tautan ${slug}`;
          const note = typeof body.note === 'string' ? body.note.trim().slice(0, 260) : '';
          const now = new Date().toISOString();

          const existingRows = await runD1<WorkerD1DynamicRow>(
            env,
            `SELECT ${WORKER_DYNAMIC_COLUMNS}
             FROM dynamic_links WHERE LOWER(slug) = ? LIMIT 1`,
            [slug]
          );
          const existing = existingRows[0];
          if (existing && existing.user_id !== user.id) {
            return jsonResponse(
              { error: 'Slug ini sudah dipakai oleh pembuat lain. Gunakan nama slug yang berbeda.' },
              409
            );
          }

          if (existing) {
            const nextActive = typeof body.active === 'boolean' ? body.active : Boolean(existing.active);
            const nextPasswordHash =
              passwordHash === undefined ? existing.password_hash : passwordHash;
            await runD1(
              env,
              `UPDATE dynamic_links
               SET title = ?, content_type = ?, target_url = ?, pdf_file_id = ?, pdf_file_name = ?, pdf_file_size = ?,
                   bio_json = ?, password_hash = ?, expires_at = ?, max_scans = ?, note = ?, active = ?, updated_at = ?
               WHERE id = ? AND user_id = ?`,
              [
                title,
                contentType,
                validTargetUrl,
                pdfFileId,
                pdfFileName,
                pdfFileSize,
                bioJson,
                nextPasswordHash,
                expiresAt,
                maxScans,
                note,
                nextActive ? 1 : 0,
                now,
                existing.id,
                user.id,
              ]
            );
            return jsonResponse({
              item: mapWorkerDynamicOwnerDto({
                ...existing,
                title,
                content_type: contentType,
                target_url: validTargetUrl,
                pdf_file_id: pdfFileId,
                pdf_file_name: pdfFileName,
                pdf_file_size: pdfFileSize,
                bio_json: bioJson,
                password_hash: nextPasswordHash,
                expires_at: expiresAt,
                max_scans: maxScans,
                note,
                active: nextActive ? 1 : 0,
                updated_at: now,
              }),
            });
          }

          const newId = `dyn_${crypto.randomUUID()}`;
          const nextActive = typeof body.active === 'boolean' ? body.active : true;
          const nextPasswordHash = passwordHash ?? null;
          await runD1(
            env,
            `INSERT INTO dynamic_links
              (id, user_id, slug, title, content_type, target_url, pdf_file_id, pdf_file_name, pdf_file_size,
               bio_json, password_hash, expires_at, max_scans, note, active, scan_count, view_count, created_at, updated_at, last_scanned_at, last_viewed_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, NULL, NULL)`,
            [
              newId,
              user.id,
              slug,
              title,
              contentType,
              validTargetUrl,
              pdfFileId,
              pdfFileName,
              pdfFileSize,
              bioJson,
              nextPasswordHash,
              expiresAt,
              maxScans,
              note,
              nextActive ? 1 : 0,
              now,
              now,
            ]
          );

          return jsonResponse({
            item: {
              id: newId,
              slug,
              title,
              contentType,
              targetUrl: validTargetUrl,
              pdfFileId,
              pdfFileName,
              pdfFileSize,
              bioPage: parseStoredBioJson(bioJson),
              hasPassword: Boolean(nextPasswordHash),
              expiresAt,
              maxScans,
              note,
              active: nextActive,
              scanCount: 0,
              viewCount: 0,
              createdAt: now,
              updatedAt: now,
              lastScannedAt: null,
              lastViewedAt: null,
            },
          });
        }

        if (method === 'GET' && pathname === '/api/dynamic-links/analytics/summary') {
          const user = await resolveSessionUser(request, env);
          if (!user) {
            return jsonResponse(
              { error: 'Masuk akun untuk melihat statistik pemindaian harian.' },
              401
            );
          }

          const windowRes = resolveSummaryDateWindow({
            daysRaw: url.searchParams.get('days'),
            startDateRaw: url.searchParams.get('startDate'),
            endDateRaw: url.searchParams.get('endDate'),
          });
          if (!windowRes.ok) {
            return jsonResponse({ error: windowRes.error }, 400);
          }

          const linkIdParam = url.searchParams.get('linkId')?.trim() || null;
          await ensureSchema(env);
          const allLinks = await runD1<WorkerD1DynamicRow>(
            env,
            `SELECT ${WORKER_DYNAMIC_COLUMNS}
             FROM dynamic_links
             WHERE user_id = ?
             ORDER BY updated_at DESC
             LIMIT 100`,
            [user.id]
          );

          let selectedLinkId: string | null = null;
          let scopedLinks = allLinks;
          if (linkIdParam) {
            const matched = allLinks.find((l) => l.id === linkIdParam);
            if (!matched) {
              return jsonResponse({ error: 'QR Dinamis yang dipilih tidak ditemukan.' }, 404);
            }
            selectedLinkId = matched.id;
            scopedLinks = [matched];
          }

          const totalScans = scopedLinks.reduce((acc, r) => acc + (Number(r.scan_count) || 0), 0);
          const totalViews = scopedLinks.reduce((acc, r) => acc + (Number(r.view_count) || 0), 0);
          const activeLinksCount = scopedLinks.filter((r) => Boolean(r.active)).length;

          const sql = selectedLinkId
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
          const sqlParams = selectedLinkId
            ? [user.id, selectedLinkId, windowRes.window.queryStartIso, windowRes.window.queryEndIso]
            : [user.id, windowRes.window.queryStartIso, windowRes.window.queryEndIso];

          const evRows = await runD1<{
            id: string;
            link_id: string;
            event_type: string;
            device_type: string;
            os: string;
            browser: string;
            created_at: string;
          }>(env, sql, sqlParams);

          const events: DynamicLinkEventRecord[] = evRows.map((row) => ({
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

          const summary = buildUserDailyScanSummary({
            window: windowRes.window,
            selectedLinkId,
            activeLinksCount,
            totalScans,
            totalViews,
            events,
          });
          return jsonResponse({ summary });
        }

        if (
          method === 'GET' &&
          pathname.startsWith('/api/dynamic-links/') &&
          pathname.endsWith('/analytics')
        ) {
          const user = await resolveSessionUser(request, env);
          if (!user) {
            return jsonResponse({ error: 'Masuk akun untuk melihat analitik QR Dinamis.' }, 401);
          }
          const settings = await loadSiteSettings(env);
          const publicUser = toPublicUser(env, user);
          if (
            settings.featureAccess.dynamic_qr_analytics === 'premium' &&
            !publicUser.isPremiumActive &&
            publicUser.role !== 'admin'
          ) {
            return jsonResponse(
              {
                error: 'Fitur Analitik Grafik & Ekspor CSV QR Dinamis khusus pengguna Premium.',
                code: 'PREMIUM_REQUIRED',
                featureKey: 'dynamic_qr_analytics',
              },
              403
            );
          }
          const id = decodeURIComponent(
            pathname.slice('/api/dynamic-links/'.length, -'/analytics'.length)
          );
          await ensureSchema(env);
          const rows = await runD1<WorkerD1DynamicRow>(
            env,
            `SELECT ${WORKER_DYNAMIC_COLUMNS}
             FROM dynamic_links WHERE id = ? AND user_id = ? LIMIT 1`,
            [id, user.id]
          );
          const record = rows[0];
          if (!record) {
            return jsonResponse(
              { error: 'QR Dinamis tidak ditemukan atau bukan milik akun Anda.' },
              404
            );
          }
          const days = url.searchParams.get('days') === '7' ? 7 : 30;
          const cutoffIso = new Date(Date.now() - days * 86_400_000).toISOString();
          const evRows = await runD1<{
            id: string;
            link_id: string;
            event_type: string;
            device_type: string;
            os: string;
            browser: string;
            created_at: string;
          }>(
            env,
            `SELECT id, link_id, event_type, device_type, os, browser, created_at
             FROM dynamic_link_events
             WHERE link_id = ? AND created_at >= ?
             ORDER BY created_at DESC LIMIT 3000`,
            [record.id, cutoffIso]
          );
          const events: DynamicLinkEventRecord[] = evRows.map((row) => ({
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
          const report = buildDynamicAnalyticsReport({
            linkId: record.id,
            slug: record.slug,
            title: record.title,
            totalScans: Number(record.scan_count) || 0,
            totalViews: Number(record.view_count) || 0,
            days,
            events,
          });
          return jsonResponse({ report });
        }

        if (
          method === 'PATCH' &&
          pathname.startsWith('/api/dynamic-links/') &&
          pathname.endsWith('/toggle')
        ) {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Autentikasi diperlukan.' }, 401);
          const rawSlug = decodeURIComponent(
            pathname.slice('/api/dynamic-links/'.length, -'/toggle'.length)
          );
          const slug = workerSanitizeSlug(rawSlug);
          if (!slug) return jsonResponse({ error: 'Slug tidak valid.' }, 400);
          await ensureSchema(env);
          const rows = await runD1<WorkerD1DynamicRow>(
            env,
            `SELECT ${WORKER_DYNAMIC_COLUMNS}
             FROM dynamic_links WHERE LOWER(slug) = ? AND user_id = ? LIMIT 1`,
            [slug, user.id]
          );
          const existing = rows[0];
          if (!existing) {
            return jsonResponse(
              { error: 'QR Dinamis tidak ditemukan atau bukan milik akun Anda.' },
              404
            );
          }
          const nextActive = existing.active ? 0 : 1;
          const now = new Date().toISOString();
          await runD1(
            env,
            'UPDATE dynamic_links SET active = ?, updated_at = ? WHERE id = ? AND user_id = ?',
            [nextActive, now, existing.id, user.id]
          );
          return jsonResponse({
            item: mapWorkerDynamicOwnerDto({ ...existing, active: nextActive, updated_at: now }),
          });
        }

        if (
          method === 'POST' &&
          pathname.startsWith('/api/dynamic-links/public/') &&
          pathname.endsWith('/unlock')
        ) {
          const rawSlug = decodeURIComponent(
            pathname.slice('/api/dynamic-links/public/'.length, -'/unlock'.length)
          );
          const slug = workerSanitizeSlug(rawSlug);
          if (!slug) return jsonResponse({ error: 'Slug tidak valid.' }, 400);
          const body = await readJsonBody(request);
          const pin = typeof body.password === 'string' ? body.password.trim() : '';
          if (!pin || pin.length > 64) {
            return jsonResponse({ error: 'Masukkan PIN / kata sandi terlebih dahulu.' }, 400);
          }
          await ensureSchema(env);
          const rows = await runD1<WorkerD1DynamicRow>(
            env,
            `SELECT ${WORKER_DYNAMIC_COLUMNS}
             FROM dynamic_links WHERE LOWER(slug) = ? LIMIT 1`,
            [slug]
          );
          const record = rows[0];
          if (!record) return jsonResponse({ error: 'QR Dinamis tidak ditemukan.' }, 404);
          const availability = evaluateDynamicLinkAvailability({
            active: Boolean(record.active),
            expiresAt: record.expires_at ?? null,
            maxScans: record.max_scans != null ? Number(record.max_scans) : null,
            scanCount: Number(record.scan_count) || 0,
          });
          if (!availability.available) {
            return jsonResponse(
              {
                error:
                  availability.unavailableReason === 'expired'
                    ? 'QR Dinamis ini sudah melewati masa berlaku.'
                    : availability.unavailableReason === 'limit_reached'
                      ? 'Batas maksimal pemindaian QR ini telah tercapai.'
                      : 'QR Dinamis ini sedang dijeda oleh pembuatnya.',
              },
              403
            );
          }
          if (record.password_hash) {
            const ok = await verifyDynamicPin(pin, record.password_hash);
            if (!ok) {
              return jsonResponse(
                { error: 'PIN / kata sandi salah. Silakan coba lagi.' },
                403
              );
            }
          }
          const sessionUser = await resolveSessionUser(request, env);
          const isOwner = Boolean(sessionUser && sessionUser.id === record.user_id);
          return jsonResponse({ link: mapWorkerDynamicPublicDto(record, isOwner, true) });
        }

        if (
          method === 'POST' &&
          pathname.startsWith('/api/dynamic-links/public/') &&
          pathname.endsWith('/track')
        ) {
          const rawSlug = decodeURIComponent(
            pathname.slice('/api/dynamic-links/public/'.length, -'/track'.length)
          );
          const slug = workerSanitizeSlug(rawSlug);
          if (!slug) return jsonResponse({ error: 'Slug tidak valid.' }, 400);
          const body = await readJsonBody(request);
          const event = body.event === 'view' ? 'view' : body.event === 'scan' ? 'scan' : null;
          if (!event) {
            return jsonResponse({ error: 'Tipe event pelacakan harus scan atau view.' }, 400);
          }
          await ensureSchema(env);
          const rows = await runD1<WorkerD1DynamicRow>(
            env,
            `SELECT ${WORKER_DYNAMIC_COLUMNS}
             FROM dynamic_links WHERE LOWER(slug) = ? LIMIT 1`,
            [slug]
          );
          const existing = rows[0];
          if (!existing) {
            return jsonResponse({ ok: false });
          }

          const availability = evaluateDynamicLinkAvailability({
            active: Boolean(existing.active),
            expiresAt: existing.expires_at ?? null,
            maxScans: existing.max_scans != null ? Number(existing.max_scans) : null,
            scanCount: Number(existing.scan_count) || 0,
          });
          if (!availability.available) {
            if (
              availability.unavailableReason === 'paused' ||
              availability.unavailableReason === 'expired' ||
              (event === 'scan' && availability.unavailableReason === 'limit_reached')
            ) {
              return jsonResponse({ ok: false });
            }
          }

          const now = new Date().toISOString();
          const uaMeta = parseUserAgentSummary(request.headers.get('user-agent'));
          await runD1(
            env,
            `INSERT INTO dynamic_link_events (id, link_id, event_type, device_type, os, browser, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [
              `ev_${crypto.randomUUID()}`,
              existing.id,
              event,
              uaMeta.deviceType,
              uaMeta.os,
              uaMeta.browser,
              now,
            ]
          );

          let nextScan = Number(existing.scan_count) || 0;
          let nextView = Number(existing.view_count) || 0;
          let nextLastScan = existing.last_scanned_at ?? null;
          let nextLastView = existing.last_viewed_at ?? null;

          if (event === 'scan') {
            nextScan += 1;
            nextLastScan = now;
            await runD1(
              env,
              'UPDATE dynamic_links SET scan_count = COALESCE(scan_count, 0) + 1, last_scanned_at = ? WHERE id = ?',
              [now, existing.id]
            );
          } else {
            nextView += 1;
            nextLastView = now;
            await runD1(
              env,
              'UPDATE dynamic_links SET view_count = COALESCE(view_count, 0) + 1, last_viewed_at = ? WHERE id = ?',
              [now, existing.id]
            );
          }

          const sessionUser = await resolveSessionUser(request, env);
          const isOwner = Boolean(sessionUser && sessionUser.id === existing.user_id);
          if (isOwner) {
            return jsonResponse({
              ok: true,
              stats: {
                scanCount: nextScan,
                viewCount: nextView,
                lastScannedAt: nextLastScan,
                lastViewedAt: nextLastView,
              },
            });
          }
          return jsonResponse({ ok: true });
        }

        if (method === 'GET' && pathname.startsWith('/api/dynamic-links/public/')) {
          const rawSlug = decodeURIComponent(pathname.slice('/api/dynamic-links/public/'.length));
          const slug = workerSanitizeSlug(rawSlug);
          if (!slug) return jsonResponse({ error: 'Slug tidak valid.' }, 400);
          await ensureSchema(env);
          const rows = await runD1<WorkerD1DynamicRow>(
            env,
            `SELECT ${WORKER_DYNAMIC_COLUMNS}
             FROM dynamic_links WHERE LOWER(slug) = ? LIMIT 1`,
            [slug]
          );
          const record = rows[0];
          if (!record) {
            return jsonResponse({ error: 'QR Dinamis tidak ditemukan.' }, 404);
          }
          const sessionUser = await resolveSessionUser(request, env);
          const isOwner = Boolean(sessionUser && sessionUser.id === record.user_id);
          return jsonResponse({ link: mapWorkerDynamicPublicDto(record, isOwner, false) });
        }

        if (method === 'DELETE' && pathname.startsWith('/api/dynamic-links/')) {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Autentikasi diperlukan.' }, 401);
          const id = decodeURIComponent(pathname.slice('/api/dynamic-links/'.length));
          if (!id) return jsonResponse({ error: 'ID QR Dinamis tidak valid.' }, 400);
          await ensureSchema(env);
          const rows = await runD1<{ id: string }>(
            env,
            'SELECT id FROM dynamic_links WHERE id = ? AND user_id = ? LIMIT 1',
            [id, user.id]
          );
          if (!rows[0]) {
            return jsonResponse(
              { error: 'QR Dinamis tidak ditemukan atau bukan milik akun Anda.' },
              404
            );
          }
          await runD1(env, 'DELETE FROM dynamic_link_events WHERE link_id = ?', [id]);
          await runD1(env, 'DELETE FROM dynamic_links WHERE id = ? AND user_id = ?', [id, user.id]);
          return jsonResponse({ ok: true });
        }

        // Admin Claim & Settings
        if (method === 'POST' && pathname === '/api/admin/claim') {
          const user = await resolveSessionUser(request, env);
          if (!user) {
            return jsonResponse(
              { error: 'Silakan masuk akun terlebih dahulu untuk mengklaim Admin.' },
              401
            );
          }
          if (effectiveRole(env, user) === 'admin') {
            return jsonResponse({ user: toPublicUser(env, user), canClaimAdmin: false });
          }
          if (!(await canClaimFirstAdmin(env))) {
            return jsonResponse(
              { error: 'Akses Admin utama sudah diklaim atau dikunci lewat ADMIN_EMAIL.' },
              403
            );
          }
          const now = new Date().toISOString();
          await runD1(env, 'UPDATE users SET role = ?, updated_at = ? WHERE id = ?', [
            'admin',
            now,
            user.id,
          ]);
          const promoted = await findUserById(env, user.id);
          if (!promoted) return jsonResponse({ error: 'Akun tidak ditemukan.' }, 404);
          await createNotification(env, promoted.id, {
            title: 'Akses Admin Aktif',
            message: 'Akun Anda kini menjadi Admin Utama GarisKode.',
            tone: 'success',
            category: 'account',
          });
          return jsonResponse({ user: toPublicUser(env, promoted), canClaimAdmin: false });
        }

        if (method === 'GET' && pathname === '/api/admin/settings') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
          if (effectiveRole(env, user) !== 'admin') {
            return jsonResponse({ error: 'Hanya Admin website yang dapat mengakses pengaturan ini.' }, 403);
          }
          const settings = await loadSiteSettings(env);
          return jsonResponse({ settings, storageMode: 'cloudflare-d1' });
        }

        if (method === 'PUT' && pathname === '/api/admin/settings') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
          if (effectiveRole(env, user) !== 'admin') {
            return jsonResponse({ error: 'Hanya Admin website yang dapat mengakses pengaturan ini.' }, 403);
          }
          const body = await readJsonBody(request);
          let normalized: SiteSettingsRecord;
          try {
            normalized = validateAndNormalizeSiteSettings(body, user.email);
          } catch (err) {
            return jsonResponse(
              { error: err instanceof Error ? err.message : 'Format pengaturan tidak valid.' },
              400
            );
          }
          await runD1(
            env,
            `INSERT OR REPLACE INTO site_settings (id, settings_json, updated_by, updated_at)
             VALUES (?, ?, ?, ?)`,
            ['default', JSON.stringify(normalized), normalized.updatedBy, normalized.updatedAt]
          );
          await createNotification(env, user.id, {
            title: 'Pengaturan Website Disimpan',
            message: 'Konfigurasi AdSense, Search Console & SEO diperbarui di Cloudflare D1.',
            tone: 'success',
            category: 'system',
          });
          return jsonResponse({
            settings: normalized,
            publicConfig: toPublicSiteConfig(normalized),
          });
        }

        if (method === 'GET' && pathname === '/api/admin/users') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
          if (effectiveRole(env, user) !== 'admin') {
            return jsonResponse({ error: 'Hanya Admin website yang dapat mengakses daftar ini.' }, 403);
          }
          const rows = await runD1<D1UserRow>(
            env,
            'SELECT id, email, name, avatar_url, provider, google_sub, password_hash, role, plan_tier, premium_expires_at, created_at, updated_at FROM users ORDER BY created_at ASC LIMIT 200'
          );
          return jsonResponse({
            users: rows.map((row) => {
              const mapped = mapUser(row);
              return {
                ...toPublicUser(env, mapped),
                isEnvPinnedAdmin: isEnvAdmin(env, mapped.email),
              };
            }),
          });
        }

        if (method === 'GET' && pathname === '/api/admin/api-keys') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
          if (effectiveRole(env, user) !== 'admin') {
            return jsonResponse({ error: 'Hanya Admin website yang dapat mengakses daftar API Key.' }, 403);
          }
          await ensureSchema(env);
          const rows = await runD1<{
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
            env,
            `SELECT k.id, k.user_id, u.email AS user_email, u.name AS user_name,
                    k.name, k.key_prefix, k.request_count, k.last_used_at, k.created_at
             FROM api_keys k
             LEFT JOIN users u ON u.id = k.user_id
             WHERE k.revoked_at IS NULL
             ORDER BY k.created_at DESC
             LIMIT 200`
          );
          const keys = rows.map((row) => ({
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
          return jsonResponse({
            totalActiveKeys: keys.length,
            totalRequests,
            keys,
          });
        }

        if (method === 'DELETE' && pathname.startsWith('/api/admin/api-keys/')) {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
          if (effectiveRole(env, user) !== 'admin') {
            return jsonResponse({ error: 'Hanya Admin website yang dapat mencabut API Key ini.' }, 403);
          }
          const keyId = decodeURIComponent(pathname.slice('/api/admin/api-keys/'.length));
          if (!keyId) {
            return jsonResponse({ error: 'ID API Key tidak valid.' }, 400);
          }
          await ensureSchema(env);
          const rows = await runD1<{ id: string }>(
            env,
            'SELECT id FROM api_keys WHERE id = ? AND revoked_at IS NULL LIMIT 1',
            [keyId]
          );
          if (!rows[0]) {
            return jsonResponse({ error: 'API Key tidak ditemukan atau sudah dicabut.' }, 404);
          }
          await runD1(
            env,
            'UPDATE api_keys SET revoked_at = ? WHERE id = ?',
            [new Date().toISOString(), keyId]
          );
          return jsonResponse({ ok: true });
        }

        if (method === 'PATCH' && pathname.startsWith('/api/admin/users/') && pathname.endsWith('/role')) {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
          if (effectiveRole(env, user) !== 'admin') {
            return jsonResponse({ error: 'Hanya Admin website yang dapat mengubah peran.' }, 403);
          }
          const targetId = decodeURIComponent(
            pathname.slice('/api/admin/users/'.length, -'/role'.length)
          );
          const body = await readJsonBody(request);
          const nextRole: UserRole | null =
            body.role === 'admin' || body.role === 'user' ? body.role : null;
          if (!targetId || !nextRole) {
            return jsonResponse({ error: 'Parameter pengguna atau peran tidak valid.' }, 400);
          }
          const target = await findUserById(env, targetId);
          if (!target) return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);
          if (nextRole === 'user' && isEnvAdmin(env, target.email)) {
            return jsonResponse({ error: 'Email ini dikunci sebagai Admin lewat ADMIN_EMAIL.' }, 400);
          }
          if (nextRole === 'user' && effectiveRole(env, target) === 'admin') {
            if ((await countAdmins(env)) <= 1) {
              return jsonResponse({ error: 'Minimal harus ada satu Admin aktif.' }, 400);
            }
          }
          await runD1(env, 'UPDATE users SET role = ?, updated_at = ? WHERE id = ?', [
            nextRole,
            new Date().toISOString(),
            target.id,
          ]);
          const updated = await findUserById(env, target.id);
          return jsonResponse({ user: updated ? toPublicUser(env, updated) : null });
        }

        if (
          method === 'PATCH' &&
          pathname.startsWith('/api/admin/users/') &&
          pathname.endsWith('/subscription')
        ) {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
          if (effectiveRole(env, user) !== 'admin') {
            return jsonResponse(
              { error: 'Hanya Admin website yang dapat mengatur paket pengguna.' },
              403
            );
          }
          const targetId = decodeURIComponent(
            pathname.slice('/api/admin/users/'.length, -'/subscription'.length)
          );
          if (!targetId) return jsonResponse({ error: 'ID pengguna tidak valid.' }, 400);
          const target = await findUserById(env, targetId);
          if (!target) return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);

          const body = await readJsonBody(request);
          if (body.planTier !== 'free' && body.planTier !== 'premium') {
            return jsonResponse({ error: 'Tipe paket harus free atau premium.' }, 400);
          }

          const now = new Date().toISOString();
          if (body.planTier === 'premium') {
            const lifetime = Boolean(body.lifetime);
            const unit = sanitizeDurationUnit(body.durationUnit);
            const value = clampDurationValue(body.durationValue, unit);
            const extendFrom =
              body.mode === 'extend' && target.planTier === 'premium' ? target.premiumExpiresAt : null;
            const expiresAt = calculatePremiumExpirationIso({
              durationValue: value,
              durationUnit: unit,
              lifetime,
              extendFrom,
            });
            await runD1(
              env,
              'UPDATE users SET plan_tier = ?, premium_expires_at = ?, updated_at = ? WHERE id = ?',
              ['premium', expiresAt, now, target.id]
            );
            const updated = await findUserById(env, target.id);
            if (!updated) return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);
            const durationText = lifetime
              ? 'Tanpa Batas (Selamanya)'
              : formatDurationLabel(value, unit);
            await createNotification(env, updated.id, {
              title: 'Paket Premium Diaktifkan',
              message: `Admin mengaktifkan paket Premium (${durationText}) untuk akun Anda.`,
              tone: 'success',
              category: 'account',
            });
            return jsonResponse({ user: toPublicUser(env, updated) });
          }

          await runD1(
            env,
            'UPDATE users SET plan_tier = ?, premium_expires_at = NULL, updated_at = ? WHERE id = ?',
            ['free', now, target.id]
          );
          const updated = await findUserById(env, target.id);
          if (!updated) return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);
          await createNotification(env, updated.id, {
            title: 'Status Paket Diperbarui',
            message: 'Paket akun Anda diatur ke paket Free oleh Admin.',
            tone: 'info',
            category: 'account',
          });
          return jsonResponse({ user: toPublicUser(env, updated) });
        }

        if (
          method === 'POST' &&
          pathname.startsWith('/api/admin/users/') &&
          pathname.endsWith('/reset-code')
        ) {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
          if (effectiveRole(env, user) !== 'admin') {
            return jsonResponse(
              { error: 'Hanya Admin website yang dapat membuat kode reset.' },
              403
            );
          }
          const targetId = decodeURIComponent(
            pathname.slice('/api/admin/users/'.length, -'/reset-code'.length)
          );
          if (!targetId) return jsonResponse({ error: 'ID pengguna tidak valid.' }, 400);
          const target = await findUserById(env, targetId);
          if (!target) return jsonResponse({ error: 'Pengguna tidak ditemukan.' }, 404);

          const code = generateResetCode();
          const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
          await createWorkerPasswordReset(env, {
            userId: target.id,
            email: target.email,
            tokenHash: await sha256Hex(code),
            expiresAt,
          });

          return jsonResponse({
            code,
            expiresAt,
            email: target.email,
          });
        }

        // Admin & User Vouchers
        if (method === 'GET' && pathname === '/api/admin/vouchers') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
          if (effectiveRole(env, user) !== 'admin') {
            return jsonResponse({ error: 'Hanya Admin website yang dapat mengelola voucher.' }, 403);
          }
          await ensureSchema(env);
          const [settings, vRows, rRows] = await Promise.all([
            loadSiteSettings(env),
            runD1<WorkerD1VoucherRow>(
              env,
              `SELECT id, code, reward_type, discount_value, applicable_package_ids, max_uses, used_count, expires_at, active, note, created_by, created_at, updated_at
               FROM vouchers
               ORDER BY created_at DESC
               LIMIT 500`
            ),
            runD1<WorkerD1VoucherRedemptionRow>(
              env,
              `SELECT id, voucher_id, user_id, user_email, user_name, package_id, package_name, duration_value, duration_unit, reward_type, discount_value, original_price_idr, discount_amount_idr, final_price_idr, redeemed_at
               FROM voucher_redemptions
               ORDER BY redeemed_at DESC
               LIMIT 2000`
            ),
          ]);
          const redemptionsByVoucherId = new Map<string, VoucherRedemptionRecord[]>();
          for (const r of rRows.map(mapWorkerVoucherRedemption)) {
            const list = redemptionsByVoucherId.get(r.voucherId) ?? [];
            list.push(r);
            redemptionsByVoucherId.set(r.voucherId, list);
          }
          const nowMs = Date.now();
          const items = vRows
            .map(mapWorkerVoucher)
            .map((v) =>
              toVoucherSummary(
                v,
                settings.premiumPackages,
                redemptionsByVoucherId.get(v.id) ?? [],
                nowMs
              )
            );
          const stats = {
            total: items.length,
            active: items.filter((v) => v.status === 'active').length,
            expired: items.filter((v) => v.status === 'expired').length,
            exhausted: items.filter((v) => v.status === 'exhausted').length,
            disabled: items.filter((v) => v.status === 'disabled').length,
            totalRedemptions: items.reduce((sum, v) => sum + v.usedCount, 0),
          };
          return jsonResponse({ vouchers: items, stats });
        }

        if (method === 'POST' && pathname === '/api/admin/vouchers') {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
          if (effectiveRole(env, user) !== 'admin') {
            return jsonResponse({ error: 'Hanya Admin website yang dapat membuat voucher.' }, 403);
          }
          const body = (await request.json().catch(() => ({}))) as {
            mode?: unknown;
            code?: unknown;
            prefix?: unknown;
            quantity?: unknown;
            rewardType?: unknown;
            discountValue?: unknown;
            applicablePackageIds?: unknown;
            maxUses?: unknown;
            expiresAt?: unknown;
            permanent?: unknown;
            note?: unknown;
          };
          await ensureSchema(env);
          const settings = await loadSiteSettings(env);
          const discountRes = sanitizeVoucherDiscount(body.rewardType, body.discountValue);
          if (!discountRes.ok) return jsonResponse({ error: discountRes.error }, 400);
          const pkgRes = sanitizeVoucherPackageIds(body.applicablePackageIds, settings.premiumPackages);
          if (!pkgRes.ok) return jsonResponse({ error: pkgRes.error }, 400);
          const usesRes = sanitizeVoucherMaxUses(body.maxUses);
          if (!usesRes.ok) return jsonResponse({ error: usesRes.error }, 400);
          const expInput = body.permanent === true || body.expiresAt === null ? null : body.expiresAt;
          const expRes = sanitizeVoucherExpiresAt(expInput, true);
          if (!expRes.ok) return jsonResponse({ error: expRes.error }, 400);
          const note = sanitizeVoucherNote(body.note);
          const mode = body.mode === 'manual' ? 'manual' : 'auto';
          const codesToCreate: string[] = [];

          if (mode === 'manual') {
            const codeCheck = validateVoucherCode(body.code);
            if (!codeCheck.ok) return jsonResponse({ error: codeCheck.error }, 400);
            const dup = await runD1<{ id: string }>(
              env,
              'SELECT id FROM vouchers WHERE UPPER(code) = ? LIMIT 1',
              [codeCheck.code]
            );
            if (dup[0]) {
              return jsonResponse(
                { error: `Kode voucher "${codeCheck.code}" sudah terdaftar.` },
                409
              );
            }
            codesToCreate.push(codeCheck.code);
          } else {
            const qty = sanitizeVoucherBatchCount(body.quantity);
            const existingRows = await runD1<{ code: string }>(env, 'SELECT code FROM vouchers');
            const usedSet = new Set(existingRows.map((r) => r.code.toUpperCase()));
            for (let i = 0; i < qty; i++) {
              let candidate = '';
              for (let attempt = 0; attempt < 25; attempt++) {
                const gen = generateVoucherCode(body.prefix);
                if (!usedSet.has(gen)) {
                  candidate = gen;
                  usedSet.add(gen);
                  break;
                }
              }
              if (!candidate) {
                return jsonResponse(
                  { error: 'Gagal menghasilkan kode voucher unik. Coba lagi.' },
                  500
                );
              }
              codesToCreate.push(candidate);
            }
          }

          const now = new Date().toISOString();
          const created: StoredVoucherRecord[] = [];
          for (const code of codesToCreate) {
            const rec: StoredVoucherRecord = {
              id: `vch_${crypto.randomUUID()}`,
              code,
              rewardType: discountRes.rewardType,
              discountValue: discountRes.discountValue,
              applicablePackageIds: [...pkgRes.packageIds],
              maxUses: usesRes.maxUses,
              usedCount: 0,
              expiresAt: expRes.expiresAt,
              active: true,
              note,
              createdBy: user.email,
              createdAt: now,
              updatedAt: now,
            };
            await runD1(
              env,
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
            created.push(rec);
          }

          const summaries = created.map((v) => toVoucherSummary(v, settings.premiumPackages, []));
          return jsonResponse({ vouchers: summaries, createdCount: summaries.length }, 201);
        }

        if (method === 'PATCH' && pathname.startsWith('/api/admin/vouchers/')) {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
          if (effectiveRole(env, user) !== 'admin') {
            return jsonResponse({ error: 'Hanya Admin website yang dapat mengubah voucher.' }, 403);
          }
          const id = decodeURIComponent(pathname.slice('/api/admin/vouchers/'.length));
          await ensureSchema(env);
          const rows = await runD1<WorkerD1VoucherRow>(
            env,
            `SELECT id, code, reward_type, discount_value, applicable_package_ids, max_uses, used_count, expires_at, active, note, created_by, created_at, updated_at
             FROM vouchers WHERE id = ? LIMIT 1`,
            [id]
          );
          if (!rows[0]) return jsonResponse({ error: 'Voucher tidak ditemukan.' }, 404);
          const existing = mapWorkerVoucher(rows[0]);

          const body = (await request.json().catch(() => ({}))) as {
            rewardType?: unknown;
            discountValue?: unknown;
            applicablePackageIds?: unknown;
            maxUses?: unknown;
            expiresAt?: unknown;
            permanent?: unknown;
            active?: unknown;
            note?: unknown;
          };
          const settings = await loadSiteSettings(env);
          let nextRewardType: VoucherRewardType = existing.rewardType;
          let nextDiscountValue = existing.discountValue;
          let nextPackageIds = existing.applicablePackageIds;
          let nextMaxUses = existing.maxUses;
          let nextExpiresAt: string | null = existing.expiresAt;
          let nextActive = existing.active;
          let nextNote = existing.note;

          if (body.rewardType !== undefined || body.discountValue !== undefined) {
            const nextRewardRaw =
              body.rewardType !== undefined ? body.rewardType : existing.rewardType;
            const nextDiscountRaw =
              body.discountValue !== undefined ? body.discountValue : existing.discountValue;
            const discountRes = sanitizeVoucherDiscount(nextRewardRaw, nextDiscountRaw);
            if (!discountRes.ok) return jsonResponse({ error: discountRes.error }, 400);
            nextRewardType = discountRes.rewardType;
            nextDiscountValue = discountRes.discountValue;
          }

          if (body.applicablePackageIds !== undefined) {
            const pkgRes = sanitizeVoucherPackageIds(
              body.applicablePackageIds,
              settings.premiumPackages
            );
            if (!pkgRes.ok) return jsonResponse({ error: pkgRes.error }, 400);
            nextPackageIds = pkgRes.packageIds;
          }
          if (body.maxUses !== undefined) {
            const usesRes = sanitizeVoucherMaxUses(body.maxUses);
            if (!usesRes.ok) return jsonResponse({ error: usesRes.error }, 400);
            if (usesRes.maxUses < existing.usedCount) {
              return jsonResponse(
                {
                  error: `Kuota maksimal tidak boleh lebih kecil dari jumlah pengguna yang sudah menukar (${existing.usedCount}).`,
                },
                400
              );
            }
            nextMaxUses = usesRes.maxUses;
          }
          if (body.permanent === true || body.expiresAt === null) {
            nextExpiresAt = null;
          } else if (body.expiresAt !== undefined) {
            const expRes = sanitizeVoucherExpiresAt(body.expiresAt, false);
            if (!expRes.ok) return jsonResponse({ error: expRes.error }, 400);
            nextExpiresAt = expRes.expiresAt;
          }
          if (typeof body.active === 'boolean') {
            nextActive = body.active;
          }
          if (body.note !== undefined) {
            nextNote = sanitizeVoucherNote(body.note);
          }

          const now = new Date().toISOString();
          await runD1(
            env,
            `UPDATE vouchers
             SET reward_type = ?, discount_value = ?, applicable_package_ids = ?, max_uses = ?, expires_at = ?, active = ?, note = ?, updated_at = ?
             WHERE id = ?`,
            [
              nextRewardType,
              nextDiscountValue,
              JSON.stringify(nextPackageIds),
              nextMaxUses,
              nextExpiresAt ?? '',
              nextActive ? 1 : 0,
              nextNote,
              now,
              existing.id,
            ]
          );
          const updated: StoredVoucherRecord = {
            ...existing,
            rewardType: nextRewardType,
            discountValue: nextDiscountValue,
            applicablePackageIds: nextPackageIds,
            maxUses: nextMaxUses,
            expiresAt: nextExpiresAt,
            active: nextActive,
            note: nextNote,
            updatedAt: now,
          };
          return jsonResponse({ voucher: toVoucherSummary(updated, settings.premiumPackages) });
        }

        if (method === 'DELETE' && pathname.startsWith('/api/admin/vouchers/')) {
          const user = await resolveSessionUser(request, env);
          if (!user) return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
          if (effectiveRole(env, user) !== 'admin') {
            return jsonResponse({ error: 'Hanya Admin website yang dapat menghapus voucher.' }, 403);
          }
          const id = decodeURIComponent(pathname.slice('/api/admin/vouchers/'.length));
          await ensureSchema(env);
          const rows = await runD1<{ id: string }>(
            env,
            'SELECT id FROM vouchers WHERE id = ? LIMIT 1',
            [id]
          );
          if (!rows[0]) return jsonResponse({ error: 'Voucher tidak ditemukan.' }, 404);
          await runD1(env, 'DELETE FROM voucher_redemptions WHERE voucher_id = ?', [id]);
          await runD1(env, 'DELETE FROM vouchers WHERE id = ?', [id]);
          return jsonResponse({ ok: true });
        }

        if (method === 'POST' && pathname === '/api/vouchers/preview') {
          const user = await resolveSessionUser(request, env);
          if (!user) {
            return jsonResponse(
              { error: 'Silakan masuk akun terlebih dahulu untuk memeriksa voucher.' },
              401
            );
          }
          if (!checkWorkerVoucherRateLimit(`voucher_${user.id}`)) {
            return jsonResponse(
              { error: 'Terlalu banyak percobaan voucher. Coba lagi dalam beberapa menit.' },
              429
            );
          }
          const body = (await request.json().catch(() => ({}))) as {
            code?: unknown;
            packageId?: unknown;
          };
          const code = normalizeVoucherCode(body.code);
          if (!code) return jsonResponse({ error: 'Masukkan kode voucher terlebih dahulu.' }, 400);

          await ensureSchema(env);
          const [settings, vRows] = await Promise.all([
            loadSiteSettings(env),
            runD1<WorkerD1VoucherRow>(
              env,
              `SELECT id, code, reward_type, discount_value, applicable_package_ids, max_uses, used_count, expires_at, active, note, created_by, created_at, updated_at
               FROM vouchers WHERE UPPER(code) = ? LIMIT 1`,
              [code]
            ),
          ]);
          const voucher = vRows[0] ? mapWorkerVoucher(vRows[0]) : null;
          let alreadyRedeemed = false;
          if (voucher) {
            const redRows = await runD1<{ id: string }>(
              env,
              'SELECT id FROM voucher_redemptions WHERE voucher_id = ? AND user_id = ? LIMIT 1',
              [voucher.id, user.id]
            );
            alreadyRedeemed = Boolean(redRows[0]);
          }

          const evalRes = evaluateVoucherForRedemption({
            voucher,
            allPackages: settings.premiumPackages,
            requestedPackageId: typeof body.packageId === 'string' ? body.packageId : null,
            alreadyRedeemedByUser: alreadyRedeemed,
            requirePackageWhenMultiple: false,
          });
          if (!evalRes.ok) {
            return jsonResponse({ error: evalRes.error }, evalRes.statusCode);
          }
          return jsonResponse({
            preview: buildVoucherPreview(
              evalRes.voucher,
              evalRes.eligiblePackages,
              evalRes.selectedPackage
            ),
          });
        }

        if (method === 'POST' && pathname === '/api/vouchers/redeem') {
          const user = await resolveSessionUser(request, env);
          if (!user) {
            return jsonResponse(
              { error: 'Silakan masuk akun terlebih dahulu untuk menukarkan voucher.' },
              401
            );
          }
          if (!checkWorkerVoucherRateLimit(`voucher_${user.id}`)) {
            return jsonResponse(
              { error: 'Terlalu banyak percobaan voucher. Coba lagi dalam beberapa menit.' },
              429
            );
          }
          const body = (await request.json().catch(() => ({}))) as {
            code?: unknown;
            packageId?: unknown;
          };
          const code = normalizeVoucherCode(body.code);
          if (!code) return jsonResponse({ error: 'Masukkan kode voucher terlebih dahulu.' }, 400);

          await ensureSchema(env);
          const [settings, vRows] = await Promise.all([
            loadSiteSettings(env),
            runD1<WorkerD1VoucherRow>(
              env,
              `SELECT id, code, reward_type, discount_value, applicable_package_ids, max_uses, used_count, expires_at, active, note, created_by, created_at, updated_at
               FROM vouchers WHERE UPPER(code) = ? LIMIT 1`,
              [code]
            ),
          ]);
          const voucher = vRows[0] ? mapWorkerVoucher(vRows[0]) : null;
          let alreadyRedeemed = false;
          if (voucher) {
            const redRows = await runD1<{ id: string }>(
              env,
              'SELECT id FROM voucher_redemptions WHERE voucher_id = ? AND user_id = ? LIMIT 1',
              [voucher.id, user.id]
            );
            alreadyRedeemed = Boolean(redRows[0]);
          }

          const evalRes = evaluateVoucherForRedemption({
            voucher,
            allPackages: settings.premiumPackages,
            requestedPackageId: typeof body.packageId === 'string' ? body.packageId : null,
            alreadyRedeemedByUser: alreadyRedeemed,
            requirePackageWhenMultiple: true,
          });
          if (!evalRes.ok || !evalRes.selectedPackage) {
            return jsonResponse(
              {
                error: evalRes.ok
                  ? 'Pilih paket tujuan terlebih dahulu untuk menukarkan voucher ini.'
                  : evalRes.error,
              },
              evalRes.ok ? 400 : evalRes.statusCode
            );
          }

          const selectedPkg = evalRes.selectedPackage;
          const rewardType = evalRes.voucher.rewardType;
          const discountValue = evalRes.voucher.discountValue;
          const pricing = calculateVoucherPriceBreakdown(
            selectedPkg.priceIdr,
            rewardType,
            discountValue
          );
          const now = new Date().toISOString();
          const redemptionId = `vrd_${crypto.randomUUID()}`;

          try {
            await runD1(
              env,
              `INSERT INTO voucher_redemptions
                (id, voucher_id, user_id, user_email, user_name, package_id, package_name, duration_value, duration_unit, reward_type, discount_value, original_price_idr, discount_amount_idr, final_price_idr, redeemed_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                redemptionId,
                evalRes.voucher.id,
                user.id,
                user.email,
                user.name,
                selectedPkg.id,
                selectedPkg.name,
                selectedPkg.durationValue,
                selectedPkg.durationUnit,
                rewardType,
                discountValue,
                pricing.originalPriceIdr,
                pricing.discountAmountIdr,
                pricing.finalPriceIdr,
                now,
              ]
            );
          } catch (err) {
            const msg = err instanceof Error ? err.message.toLowerCase() : '';
            if (msg.includes('unique') || msg.includes('constraint')) {
              return jsonResponse(
                { error: 'Akun Anda sudah pernah menukarkan voucher ini.' },
                409
              );
            }
            throw err;
          }

          const claimedRows = await runD1<{ id: string }>(
            env,
            `UPDATE vouchers
             SET used_count = used_count + 1, updated_at = ?
             WHERE id = ? AND active = 1 AND used_count < max_uses AND (expires_at IS NULL OR expires_at = '' OR expires_at > ?)
             RETURNING id`,
            [now, evalRes.voucher.id, now]
          );
          if (!claimedRows[0]) {
            await runD1(env, 'DELETE FROM voucher_redemptions WHERE id = ?', [redemptionId]).catch(
              () => undefined
            );
            return jsonResponse(
              {
                error:
                  'Voucher tidak lagi aktif, kuota sudah habis, atau masa berlaku telah hangus.',
              },
              400
            );
          }

          const durationLabel = formatDurationLabel(
            selectedPkg.durationValue,
            selectedPkg.durationUnit
          );

          if (rewardType === 'free_package') {
            const isAlreadyLifetime = user.planTier === 'premium' && user.premiumExpiresAt === null;
            const nextExpiresAt = isAlreadyLifetime
              ? null
              : calculatePremiumExpirationIso({
                  durationValue: selectedPkg.durationValue,
                  durationUnit: selectedPkg.durationUnit,
                  lifetime: false,
                  extendFrom: user.planTier === 'premium' ? user.premiumExpiresAt : null,
                });

            await runD1(
              env,
              'UPDATE users SET plan_tier = ?, premium_expires_at = ?, updated_at = ? WHERE id = ?',
              ['premium', nextExpiresAt, now, user.id]
            );
            const updatedUser = await findUserById(env, user.id);

            await createNotification(env, user.id, {
              title: 'Voucher Berhasil Ditukarkan',
              message: `Kode voucher ${evalRes.voucher.code} mengaktifkan ${selectedPkg.name} (${durationLabel}).`,
              tone: 'success',
              category: 'account',
            });

            return jsonResponse({
              ok: true,
              mode: 'free_package',
              message: `Voucher ${evalRes.voucher.code} berhasil ditukarkan! ${selectedPkg.name} (${durationLabel}) aktif.`,
              user: toPublicUser(env, updatedUser ?? user),
            });
          }

          const rewardLabel = formatVoucherRewardLabel(rewardType, discountValue);
          await createNotification(env, user.id, {
            title: 'Voucher Diskon Diklaim',
            message: `Kode ${evalRes.voucher.code} (${rewardLabel}) diklaim untuk ${selectedPkg.name}. Total bayar: ${formatPriceIdr(pricing.finalPriceIdr)}.`,
            tone: 'success',
            category: 'account',
          });

          return jsonResponse({
            ok: true,
            mode: 'discount',
            message: `Kode diskon ${evalRes.voucher.code} (${rewardLabel}) berhasil diklaim! Total bayar menjadi ${formatPriceIdr(pricing.finalPriceIdr)}.`,
            user: toPublicUser(env, user),
            discountClaim: {
              code: evalRes.voucher.code,
              rewardType,
              discountValue,
              rewardLabel,
              packageId: selectedPkg.id,
              packageName: selectedPkg.name,
              durationLabel,
              originalPriceIdr: pricing.originalPriceIdr,
              discountAmountIdr: pricing.discountAmountIdr,
              finalPriceIdr: pricing.finalPriceIdr,
              userEmail: user.email,
              claimedAt: now,
            },
          });
        }

        // User Developer API Keys management
        if (method === 'GET' && pathname === '/api/api-keys') {
          const user = await resolveSessionUser(request, env);
          if (!user) {
            return jsonResponse(
              { error: 'Masuk akun untuk melihat dan mengelola API Key Anda.' },
              401
            );
          }
          await ensureSchema(env);
          const [settings, rows] = await Promise.all([
            loadSiteSettings(env),
            runD1<WorkerD1ApiKeyRow>(
              env,
              `SELECT id, user_id, name, key_prefix, key_hash, encrypted_secret, request_count, last_used_at, revoked_at, created_at
               FROM api_keys
               WHERE user_id = ? AND revoked_at IS NULL
               ORDER BY created_at DESC
               LIMIT 100`,
              [user.id]
            ),
          ]);
          const publicUser = toPublicUser(env, user);
          const isPremium = publicUser.isPremiumActive || publicUser.role === 'admin';
          const maxActiveKeys = isPremium
            ? settings.apiMaxKeysPerPremium
            : settings.apiMaxKeysPerUser;
          return jsonResponse({
            keys: rows.map(mapWorkerApiKeyDto),
            limits: {
              apiEnabled: settings.apiEnabled,
              apiPublicEnabled: settings.apiPublicEnabled,
              apiAllowKeyCreation: settings.apiAllowKeyCreation,
              maxActiveKeys,
              publicPerMin: settings.apiPublicLimitPerMin,
              userPerMin: settings.apiUserLimitPerMin,
              premiumPerMin: settings.apiPremiumLimitPerMin,
              currentTierPerMin: isPremium
                ? settings.apiPremiumLimitPerMin
                : settings.apiUserLimitPerMin,
              currentTier: isPremium ? 'premium' : 'user',
            },
          });
        }

        if (method === 'POST' && pathname === '/api/api-keys') {
          const user = await resolveSessionUser(request, env);
          if (!user) {
            return jsonResponse(
              { error: 'Silakan masuk akun terlebih dahulu untuk membuat API Key.' },
              401
            );
          }
          const settings = await loadSiteSettings(env);
          if (!settings.apiEnabled) {
            return jsonResponse(
              { error: 'Layanan API sedang dinonaktifkan sementara oleh Administrator.' },
              503
            );
          }
          if (!settings.apiAllowKeyCreation) {
            return jsonResponse(
              { error: 'Pembuatan API Key baru sedang ditutup sementara oleh Administrator.' },
              403
            );
          }
          const publicUser = toPublicUser(env, user);
          const isPremium = publicUser.isPremiumActive || publicUser.role === 'admin';
          if (settings.featureAccess.api_personal_key === 'premium' && !isPremium) {
            return jsonResponse(
              {
                error: 'Fitur Pembuatan API Key Pribadi khusus pengguna Premium.',
                code: 'PREMIUM_REQUIRED',
                featureKey: 'api_personal_key',
              },
              403
            );
          }
          const maxAllowed = isPremium
            ? settings.apiMaxKeysPerPremium
            : settings.apiMaxKeysPerUser;

          if (maxAllowed <= 0) {
            return jsonResponse(
              {
                error:
                  'Batas pembuatan API Key untuk paket akun Anda saat ini diatur ke 0 oleh Administrator.',
              },
              403
            );
          }

          await ensureSchema(env);
          const existing = await runD1<{ id: string }>(
            env,
            'SELECT id FROM api_keys WHERE user_id = ? AND revoked_at IS NULL',
            [user.id]
          );
          if (existing.length >= maxAllowed) {
            return jsonResponse(
              {
                error: `Maksimal ${maxAllowed} API Key aktif untuk akun Anda. Cabut salah satu kunci lama terlebih dahulu.`,
              },
              400
            );
          }

          const body = await readJsonBody(request);
          const name =
            typeof body.name === 'string' && body.name.trim()
              ? body.name.trim().slice(0, 60)
              : `API Key #${existing.length + 1}`;

          const id = `apk_${crypto.randomUUID()}`;
          const rawSecret = `gk_live_${randomHex(24)}`;
          const keyPrefix = `${rawSecret.slice(0, 14)}••••••••`;
          const keyHash = await sha256Hex(rawSecret);
          const encryptedSecret = await sealApiKeySecret(
            rawSecret,
            await getSigningSecret(env),
            `${user.id}:${id}`
          );
          const now = new Date().toISOString();

          await runD1(
            env,
            `INSERT INTO api_keys (id, user_id, name, key_prefix, key_hash, encrypted_secret, request_count, last_used_at, revoked_at, created_at)
             VALUES (?, ?, ?, ?, ?, ?, 0, NULL, NULL, ?)`,
            [id, user.id, name, keyPrefix, keyHash, encryptedSecret, now]
          );

          await createNotification(env, user.id, {
            title: 'API Key Baru Dibuat',
            message: `API Key "${name}" berhasil dibuat dan siap digunakan di aplikasi Anda.`,
            tone: 'success',
            category: 'account',
          });

          return jsonResponse(
            {
              key: {
                id,
                name,
                keyPrefix,
                canReveal: true,
                requestCount: 0,
                lastUsedAt: null,
                createdAt: now,
              },
              secretKey: rawSecret,
            },
            201
          );
        }

        if (
          method === 'POST' &&
          pathname.startsWith('/api/api-keys/') &&
          pathname.endsWith('/reveal')
        ) {
          const user = await resolveSessionUser(request, env);
          if (!user) {
            return jsonResponse(
              { error: 'Silakan masuk akun terlebih dahulu untuk melihat API Key.' },
              401
            );
          }
          const keyId = decodeURIComponent(
            pathname.slice('/api/api-keys/'.length, -'/reveal'.length)
          ).trim();
          if (!keyId || keyId.length > 80) {
            return jsonResponse({ error: 'ID API Key tidak valid.' }, 400);
          }
          await ensureSchema(env);
          const rows = await runD1<WorkerD1ApiKeyRow>(
            env,
            `SELECT id, user_id, name, key_prefix, key_hash, encrypted_secret, request_count, last_used_at, revoked_at, created_at
             FROM api_keys
             WHERE id = ? AND user_id = ? AND revoked_at IS NULL
             LIMIT 1`,
            [keyId, user.id]
          );
          const record = rows[0];
          if (!record) {
            return jsonResponse({ error: 'API Key tidak ditemukan atau sudah dicabut.' }, 404);
          }
          if (!record.encrypted_secret) {
            return jsonResponse(
              {
                error:
                  'API Key lama ini dibuat sebelum fitur lihat ulang tersedia. Buat API Key baru agar dapat dilihat kapan saja.',
                code: 'LEGACY_UNREVEALABLE',
              },
              409
            );
          }
          const secretKey = await unsealApiKeySecret(
            record.encrypted_secret,
            await getSigningSecret(env),
            `${user.id}:${record.id}`
          );
          if (!secretKey) {
            return jsonResponse(
              {
                error:
                  'Kunci enkripsi sesi server telah diperbarui sejak API Key ini dibuat. Buat API Key baru agar dapat dilihat ulang.',
                code: 'KEY_UNDECRYPTABLE',
              },
              409
            );
          }
          return jsonResponse({ secretKey });
        }

        if (method === 'DELETE' && pathname.startsWith('/api/api-keys/')) {
          const user = await resolveSessionUser(request, env);
          if (!user) {
            return jsonResponse({ error: 'Autentikasi diperlukan.' }, 401);
          }
          const keyId = decodeURIComponent(pathname.slice('/api/api-keys/'.length));
          if (!keyId) {
            return jsonResponse({ error: 'ID API Key tidak valid.' }, 400);
          }
          await ensureSchema(env);
          const rows = await runD1<{ id: string }>(
            env,
            'SELECT id FROM api_keys WHERE id = ? AND user_id = ? AND revoked_at IS NULL LIMIT 1',
            [keyId, user.id]
          );
          if (!rows[0]) {
            return jsonResponse({ error: 'API Key tidak ditemukan atau sudah dicabut.' }, 404);
          }
          await runD1(
            env,
            'UPDATE api_keys SET revoked_at = ? WHERE id = ? AND user_id = ?',
            [new Date().toISOString(), keyId, user.id]
          );
          return jsonResponse({ ok: true });
        }

        return jsonResponse({ error: 'Endpoint API tidak ditemukan.' }, 404);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Terjadi kesalahan pada Worker.';
        return jsonResponse({ error: msg }, err instanceof D1WorkerConfigError ? 500 : 500);
      }
    }

    // Serve static assets + inject SSR SEO/AdSense/GSC tags into HTML responses
    if (!env.ASSETS) {
      return new Response('Static assets binding (ASSETS) not configured.', { status: 500 });
    }

    let assetResp = await env.ASSETS.fetch(request);
    if (
      method === 'GET' &&
      assetResp.status === 404 &&
      !pathname.startsWith('/api/') &&
      !pathname.startsWith('/auth/') &&
      !pathname.includes('.')
    ) {
      assetResp = await env.ASSETS.fetch(
        new Request(new URL('/index.html', request.url), {
          method: 'GET',
          headers: request.headers,
        })
      );
    }

    const contentType = assetResp.headers.get('content-type') || '';
    if (method === 'GET' && contentType.includes('text/html')) {
      const settings = await loadSiteSettings(env);
      const rawHtml = await assetResp.text();
      const injectedHtml = applySiteSettingsToHtml(rawHtml, settings);
      const headers = new Headers(assetResp.headers);
      headers.delete('content-length');
      return new Response(injectedHtml, {
        status: assetResp.status === 404 ? 200 : assetResp.status,
        headers,
      });
    }

    return assetResp;
  },
};
