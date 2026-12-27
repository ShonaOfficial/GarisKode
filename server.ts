import 'dotenv/config';
import crypto from 'node:crypto';
import { lookup as dnsLookup } from 'node:dns/promises';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import nodemailer from 'nodemailer';
import { createServer as createViteServer } from 'vite';
import {
  D1ConfigError,
  adminRevokeApiKeyById,
  canUserClaimFirstAdmin,
  claimVoucherRedemptionAtomic,
  clearUserBarcodes,
  clearUserNotifications,
  countAdminUsers,
  createEmailUser,
  createPasswordResetRecord,
  createUserApiKey,
  createUserNotification,
  createVoucherRecords,
  deleteUserBarcode,
  deleteUserDynamicLink,
  deleteVoucherRecord,
  findDynamicLinkById,
  findDynamicLinkBySlug,
  findUserApiKeyById,
  findUserByEmail,
  findUserById,
  findVoucherByCode,
  findVoucherById,
  getApiKeySealSecret,
  getPdfFileById,
  getSiteSettings,
  hasUserRedeemedVoucher,
  isCloudflareD1Configured,
  isEnvPinnedAdmin,
  isValidPdfFileId,
  listAllActiveApiKeysForAdmin,
  listAllUsers,
  listAllVouchers,
  listDynamicLinkEvents,
  listUserApiKeys,
  listUserDynamicLinkEvents,
  listUserDynamicLinks,
  listUserNotifications,
  listUserSavedBarcodes,
  markAllUserNotificationsRead,
  markUserNotificationRead,
  resolveEffectiveRole,
  revokeUserApiKey,
  savePdfFile,
  saveSiteSettings,
  saveUserBarcode,
  toPublicUser,
  toggleUserDynamicLinkActive,
  trackDynamicLinkEvent,
  updateUserName,
  updateUserPasswordHash,
  updateUserRole,
  updateUserSubscription,
  updateVoucherRecord,
  upsertGoogleUser,
  upsertUserDynamicLink,
  verifyAndConsumePasswordReset,
  verifyAndTrackApiKeyByHash,
  type StoredApiKeyRecord,
  type StoredDynamicLinkRecord,
} from './server/cloudflareStore.ts';
import { sealApiKeySecret, unsealApiKeySecret } from './server/apiKeyCrypto.ts';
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
} from './server/dynamicQrHelpers.ts';
import {
  buildVoucherPreview,
  calculateVoucherPriceBreakdown,
  evaluateVoucherForRedemption,
  formatVoucherRewardLabel,
  generateVoucherCode,
  normalizeVoucherCode,
  sanitizeVoucherBatchCount,
  sanitizeVoucherDiscount,
  sanitizeVoucherExpiresAt,
  sanitizeVoucherMaxUses,
  sanitizeVoucherNote,
  sanitizeVoucherPackageIds,
  toVoucherSummary,
  validateVoucherCode,
  type VoucherRewardType,
} from './server/voucherHelpers.ts';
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
import { QrLogoError, isBlockedIpAddress } from './server/qrLogoApiHelper.ts';
import {
  calculatePremiumExpirationIso,
  clampDurationValue,
  formatDurationLabel,
  formatPriceIdr,
  sanitizeDurationUnit,
  type PlanTier,
} from './server/planHelpers.ts';
import {
  applySiteSettingsToHtml,
  buildAdsTxtOutput,
  buildRobotsTxtOutput,
  buildSitemapXmlOutput,
  toPublicSiteConfig,
  validateAndNormalizeSiteSettings,
} from './server/siteSettingsHelpers.ts';
import {
  GOOGLE_RESET_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createGoogleResetToken,
  createOAuthState,
  createUserSession,
  deleteUserSession,
  getRedirectUri,
  getSessionUserId,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  verifyGoogleResetToken,
} from './server/oauthHelpers.ts';

const GOOGLE_AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const app = express();
// Trust Nginx reverse proxy (X-Forwarded-Proto: https) so Secure; SameSite=None cookies are emitted cleanly
app.set('trust proxy', 1);
app.use(express.json({ limit: '512kb' }));
app.use(cookieParser());

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

function hashPassword(password: string): string {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const derivedHex = crypto
    .pbkdf2Sync(password, Buffer.from(saltHex, 'hex'), 100_000, 32, 'sha256')
    .toString('hex');
  return `pbkdf2$100000$${saltHex}$${derivedHex}`;
}

function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash) return false;

  // Cross-runtime PBKDF2-SHA256 format: pbkdf2$iterations$saltHex$derivedHex
  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    const saltHex = parts[2];
    const expectedHex = parts[3];
    if (!Number.isFinite(iterations) || iterations < 10_000 || !saltHex || !expectedHex) {
      return false;
    }
    try {
      const actualBuf = crypto.pbkdf2Sync(
        password,
        Buffer.from(saltHex, 'hex'),
        iterations,
        32,
        'sha256'
      );
      const expectedBuf = Buffer.from(expectedHex, 'hex');
      return (
        actualBuf.length === expectedBuf.length &&
        crypto.timingSafeEqual(actualBuf, expectedBuf)
      );
    } catch {
      return false;
    }
  }

  // Legacy Node scrypt format: saltHex:derivedHex
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  try {
    const actualBuf = crypto.scryptSync(password, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    return (
      actualBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(actualBuf, expectedBuf)
    );
  } catch {
    return false;
  }
}

function cleanSecret(value: string | undefined): string {
  const trimmed = (value || '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    cleanSecret(process.env['GOOGLE_CLIENT_ID']) &&
      cleanSecret(process.env['GOOGLE_CLIENT_SECRET'])
  );
}

const RESET_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateResetCode(): string {
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += RESET_CODE_ALPHABET[crypto.randomInt(0, RESET_CODE_ALPHABET.length)];
  }
  return out;
}

function normalizeResetCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function escapeHtmlBasic(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSmtpConfig(): {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
} | null {
  const host = cleanSecret(process.env['SMTP_HOST']);
  const user = cleanSecret(process.env['SMTP_USER']);
  const pass = cleanSecret(process.env['SMTP_PASS']);
  if (!host || !user || !pass) return null;

  const parsedPort = Number.parseInt(cleanSecret(process.env['SMTP_PORT']) || '465', 10);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 465;
  const rawFrom = cleanSecret(process.env['EMAIL_FROM']).replace(/[\r\n]/g, '');
  const from = rawFrom || `GarisKode <${user}>`;
  return { host, port, user, pass, from };
}

function isEmailResetConfigured(): boolean {
  return Boolean(getSmtpConfig());
}

function resolvePublicOrigin(req: Request): string {
  const rawAppUrl = cleanSecret(process.env['APP_URL']);
  if (rawAppUrl && rawAppUrl !== 'MY_APP_URL') {
    try {
      return new URL(rawAppUrl).origin;
    } catch {
      // Fallback to request host
    }
  }
  const host = req.get('host');
  if (host) return `${req.protocol}://${host}`;
  return 'https://gariskode.my.id';
}

async function sendPasswordResetEmail(input: {
  to: string;
  name: string;
  code: string;
  origin: string;
}): Promise<void> {
  const smtp = getSmtpConfig();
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

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
    connectionTimeout: 12_000,
    greetingTimeout: 12_000,
    socketTimeout: 15_000,
  });

  await transporter.sendMail({
    from: smtp.from,
    to: input.to.replace(/[\r\n]/g, ''),
    subject: 'Kode Reset Kata Sandi — GarisKode',
    text,
    html,
  });
}

function requireAllowedOrigin(req: Request, res: Response, next: NextFunction): void {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Origin permintaan tidak diizinkan.' });
    return;
  }
  next();
}

async function resolveAuthenticatedUser(req: Request) {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const userId = getSessionUserId(sid);
  if (!userId) return null;
  const user = await findUserById(userId);
  return user ?? null;
}

async function requireAdminUser(req: Request, res: Response) {
  const user = await resolveAuthenticatedUser(req);
  if (!user) {
    res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    return null;
  }
  if (resolveEffectiveRole(user) !== 'admin') {
    res.status(403).json({ error: 'Akses ditolak. Hanya Admin website yang dapat membuka pengaturan ini.' });
    return null;
  }
  return user;
}

// ---------------------------------------------------------------------------
// AUTH & ACCOUNT ENDPOINTS (Cloudflare D1 / Local Server Store)
// ---------------------------------------------------------------------------

app.get('/api/auth/me', async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    let canClaimAdmin = false;
    try {
      canClaimAdmin = await canUserClaimFirstAdmin();
    } catch {
      canClaimAdmin = false;
    }
    const canResetViaGoogle = Boolean(
      user &&
        verifyGoogleResetToken(
          req.cookies?.[GOOGLE_RESET_COOKIE_NAME] as string | undefined,
          user.id
        )
    );
    res.json({
      authenticated: Boolean(user),
      user: user ? toPublicUser(user) : null,
      canClaimAdmin,
      canResetViaGoogle,
      storageMode: isCloudflareD1Configured() ? 'cloudflare-d1' : 'local-server',
      googleOAuthConfigured: isGoogleOAuthConfigured(),
      emailResetConfigured: isEmailResetConfigured(),
    });
  } catch (err) {
    console.error('Auth status error:', err);
    res.status(500).json({ error: 'Gagal memeriksa status sesi akun.' });
  }
});

app.post('/api/auth/register', requireAllowedOrigin, async (req, res) => {
  try {
    const body = (req.body || {}) as {
      name?: unknown;
      email?: unknown;
      password?: unknown;
    };
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (name.length < 2 || name.length > 60) {
      res.status(400).json({ error: 'Nama lengkap harus 2 sampai 60 karakter.' });
      return;
    }
    if (!EMAIL_REGEX.test(email) || email.length > 120) {
      res.status(400).json({ error: 'Format alamat email tidak valid.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'Kata sandi minimal 8 karakter.' });
      return;
    }

    const existing = await findUserByEmail(email);
    if (existing) {
      res.status(409).json({
        error:
          existing.provider === 'google' && !existing.passwordHash
            ? 'Email ini sudah terdaftar via Google. Silakan masuk dengan Google.'
            : 'Email sudah terdaftar. Silakan masuk ke akun Anda.',
      });
      return;
    }

    const passwordHash = hashPassword(password);
    const user = await createEmailUser({ name, email, passwordHash });

    await createUserNotification(user.id, {
      title: 'Akun GarisKode Dibuat',
      message: `Selamat datang, ${user.name}! Akun email Anda telah aktif${
        isCloudflareD1Configured() ? ' dan tersinkronisasi ke Cloudflare D1.' : '.'
      }`,
      tone: 'success',
      category: 'account',
    });

    const sessionToken = createUserSession(user.id);
    res.cookie(SESSION_COOKIE_NAME, sessionToken, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.status(201).json({
      user: toPublicUser(user),
      canClaimAdmin: await canUserClaimFirstAdmin(),
      storageMode: isCloudflareD1Configured() ? 'cloudflare-d1' : 'local-server',
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({
      error:
        err instanceof D1ConfigError
          ? err.message
          : 'Gagal membuat akun baru.',
    });
  }
});

app.post('/api/auth/login', requireAllowedOrigin, async (req, res) => {
  try {
    const body = (req.body || {}) as { email?: unknown; password?: unknown };
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!EMAIL_REGEX.test(email) || !password) {
      res.status(400).json({ error: 'Masukkan email dan kata sandi yang valid.' });
      return;
    }

    const user = await findUserByEmail(email);
    if (!user) {
      res.status(401).json({ error: 'Email atau kata sandi salah.' });
      return;
    }

    if (!user.passwordHash) {
      res.status(400).json({
        error: 'Akun ini terdaftar menggunakan Google. Silakan klik Masuk dengan Google.',
      });
      return;
    }

    if (!verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Email atau kata sandi salah.' });
      return;
    }

    await createUserNotification(user.id, {
      title: 'Berhasil Masuk',
      message: `Anda masuk kembali sebagai ${user.email}.`,
      tone: 'info',
      category: 'account',
    });

    const sessionToken = createUserSession(user.id);
    res.cookie(SESSION_COOKIE_NAME, sessionToken, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({
      user: toPublicUser(user),
      canClaimAdmin: await canUserClaimFirstAdmin(),
      storageMode: isCloudflareD1Configured() ? 'cloudflare-d1' : 'local-server',
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({
      error:
        err instanceof D1ConfigError
          ? err.message
          : 'Gagal memproses login.',
    });
  }
});

app.patch('/api/auth/profile', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
      return;
    }

    const body = (req.body || {}) as { name?: unknown };
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2 || name.length > 60) {
      res.status(400).json({ error: 'Nama lengkap harus 2 sampai 60 karakter.' });
      return;
    }

    const updated = await updateUserName(user.id, name);
    if (!updated) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }

    res.json({ user: toPublicUser(updated) });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal memperbarui profil.',
    });
  }
});

app.post('/api/auth/logout', requireAllowedOrigin, (req, res) => {
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteUserSession(sid);
  res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.clearCookie(GOOGLE_RESET_COOKIE_NAME, BASE_COOKIE_OPTIONS);
  res.json({ ok: true });
});

app.post('/api/auth/forgot-password', requireAllowedOrigin, async (req, res) => {
  try {
    const body = (req.body || {}) as { email?: unknown };
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!EMAIL_REGEX.test(email) || email.length > 120) {
      res.status(400).json({ error: 'Masukkan alamat email yang valid.' });
      return;
    }

    const emailConfigured = isEmailResetConfigured();
    if (!emailConfigured) {
      res.json({
        ok: true,
        emailConfigured: false,
        message:
          'Pengiriman email reset otomatis belum aktif di server. Gunakan Masuk dengan Google (jika email sama) atau minta Kode Reset 15 menit dari Admin website.',
      });
      return;
    }

    const user = await findUserByEmail(email);
    if (user) {
      const code = generateResetCode();
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      await createPasswordResetRecord({
        userId: user.id,
        email: user.email,
        tokenHash: sha256Hex(code),
        expiresAt,
      });
      try {
        await sendPasswordResetEmail({
          to: user.email,
          name: user.name,
          code,
          origin: resolvePublicOrigin(req),
        });
      } catch (mailErr) {
        console.error('Send password reset email failed:', mailErr);
        res.status(502).json({
          error:
            'Gagal mengirim email reset kata sandi via SMTP. Periksa konfigurasi SMTP_HOST, SMTP_PORT, SMTP_USER, dan SMTP_PASS.',
        });
        return;
      }
    }

    res.json({
      ok: true,
      emailConfigured: true,
      message:
        'Jika email terdaftar, kode reset kata sandi (berlaku 15 menit) telah dikirim ke kotak masuk Anda.',
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal memproses permintaan reset kata sandi.',
    });
  }
});

app.post('/api/auth/reset-password', requireAllowedOrigin, async (req, res) => {
  try {
    const body = (req.body || {}) as {
      email?: unknown;
      code?: unknown;
      newPassword?: unknown;
    };
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const code = normalizeResetCode(body.code);
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (!EMAIL_REGEX.test(email) || email.length > 120) {
      res.status(400).json({ error: 'Format alamat email tidak valid.' });
      return;
    }
    if (code.length < 6 || code.length > 16) {
      res.status(400).json({ error: 'Masukkan kode reset yang valid.' });
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
      return;
    }

    const result = await verifyAndConsumePasswordReset({
      email,
      tokenHash: sha256Hex(code),
      newPasswordHash: hashPassword(newPassword),
    });

    if (!result.ok || !result.user) {
      res.status(400).json({ error: result.reason || 'Kode reset tidak valid.' });
      return;
    }

    await createUserNotification(result.user.id, {
      title: 'Kata Sandi Direset',
      message: 'Kata sandi akun GarisKode Anda berhasil diperbarui melalui kode reset.',
      tone: 'success',
      category: 'account',
    });

    res.json({
      ok: true,
      message: 'Kata sandi berhasil diperbarui. Silakan masuk menggunakan kata sandi baru Anda.',
    });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal mereset kata sandi.',
    });
  }
});

app.post('/api/auth/change-password', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
      return;
    }

    const body = (req.body || {}) as {
      currentPassword?: unknown;
      newPassword?: unknown;
    };
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';

    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
      return;
    }

    if (user.passwordHash) {
      if (!currentPassword || !verifyPassword(currentPassword, user.passwordHash)) {
        res.status(401).json({ error: 'Kata sandi saat ini salah.' });
        return;
      }
    }

    const updated = await updateUserPasswordHash(user.id, hashPassword(newPassword));
    if (!updated) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }

    await createUserNotification(updated.id, {
      title: 'Kata Sandi Diperbarui',
      message: 'Kata sandi akun Anda berhasil diubah.',
      tone: 'success',
      category: 'account',
    });

    res.json({
      ok: true,
      user: toPublicUser(updated),
    });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal mengubah kata sandi.',
    });
  }
});

app.post('/api/auth/reset-via-google', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Silakan masuk dengan akun Google Anda terlebih dahulu.' });
      return;
    }

    const googleResetCookie = req.cookies?.[GOOGLE_RESET_COOKIE_NAME] as string | undefined;
    if (!verifyGoogleResetToken(googleResetCookie, user.id)) {
      res.status(403).json({
        error:
          'Sesi verifikasi Gmail kedaluwarsa atau tidak valid. Silakan klik Masuk dengan Google lagi untuk mengatur ulang kata sandi.',
      });
      return;
    }

    const body = (req.body || {}) as { newPassword?: unknown };
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'Kata sandi baru minimal 8 karakter.' });
      return;
    }

    const updated = await updateUserPasswordHash(user.id, hashPassword(newPassword));
    if (!updated) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }

    res.clearCookie(GOOGLE_RESET_COOKIE_NAME, BASE_COOKIE_OPTIONS);

    await createUserNotification(updated.id, {
      title: 'Kata Sandi Direset via Gmail',
      message: 'Kata sandi baru berhasil disimpan setelah verifikasi login Google.',
      tone: 'success',
      category: 'account',
    });

    res.json({
      ok: true,
      user: toPublicUser(updated),
    });
  } catch (err) {
    console.error('Google password reset error:', err);
    res.status(500).json({
      error:
        err instanceof D1ConfigError
          ? err.message
          : 'Gagal menyimpan kata sandi baru.',
    });
  }
});

// Google OAuth 2.0 Popup Flow
app.get('/api/auth/google/url', (_req, res) => {
  const clientId = cleanSecret(process.env['GOOGLE_CLIENT_ID']);
  const clientSecret = cleanSecret(process.env['GOOGLE_CLIENT_SECRET']);
  if (!clientId || !clientSecret) {
    res.status(400).json({
      code: 'GOOGLE_OAUTH_NOT_CONFIGURED',
      error:
        'GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET belum diisi di AI Studio Settings > Secrets.',
    });
    return;
  }

  const { state, nonce, codeChallenge } = createOAuthState();
  res.cookie(STATE_COOKIE_NAME, nonce, {
    ...STATE_COOKIE_BASE,
    maxAge: 10 * 60 * 1000,
  });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: getRedirectUri('/auth/callback'),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });

  res.json({ url: `${GOOGLE_AUTHORIZE_URL}?${params.toString()}` });
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

  res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

  const stateCheck = consumeOAuthState(state, stateNonce);
  if (error || !code || !stateCheck.valid || !stateCheck.codeVerifier) {
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, error || 'State OAuth tidak valid atau kedaluwarsa.'));
    return;
  }

  try {
    const clientId = cleanSecret(process.env['GOOGLE_CLIENT_ID']);
    const clientSecret = cleanSecret(process.env['GOOGLE_CLIENT_SECRET']);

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
        code_verifier: stateCheck.codeVerifier,
        redirect_uri: getRedirectUri('/auth/callback'),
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
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
      },
    });

    const googleProfile = (await userInfoResp.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!userInfoResp.ok || !googleProfile.sub || !googleProfile.email) {
      throw new Error('Gagal membaca profil akun Google');
    }
    if (googleProfile.email_verified === false) {
      throw new Error('Alamat email akun Google Anda belum terverifikasi.');
    }

    const { user, isNew } = await upsertGoogleUser({
      googleSub: googleProfile.sub,
      email: googleProfile.email,
      name: googleProfile.name || googleProfile.email.split('@')[0],
      avatarUrl: googleProfile.picture ?? null,
    });

    await createUserNotification(user.id, {
      title: isNew ? 'Akun Google Terhubung' : 'Masuk via Google',
      message: isNew
        ? `Selamat datang, ${user.name}! Akun Google Anda telah terdaftar.`
        : `Anda masuk dengan akun Google (${user.email}).`,
      tone: 'success',
      category: 'account',
    });

    const sessionToken = createUserSession(user.id);
    res.cookie(SESSION_COOKIE_NAME, sessionToken, {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.cookie(GOOGLE_RESET_COOKIE_NAME, createGoogleResetToken(user.id), {
      ...BASE_COOKIE_OPTIONS,
      maxAge: 15 * 60 * 1000,
    });

    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    console.error('Google OAuth callback error:', err);
    res
      .status(500)
      .type('html')
      .send(
        renderOAuthCallbackHtml(
          false,
          err instanceof Error ? err.message : 'Autentikasi Google gagal'
        )
      );
  }
});

// ---------------------------------------------------------------------------
// NOTIFICATIONS ENDPOINTS
// ---------------------------------------------------------------------------

app.get('/api/notifications', async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    const items = await listUserNotifications(user.id);
    res.json({ items });
  } catch (err) {
    console.error('List notifications error:', err);
    res.status(500).json({ error: 'Gagal memuat notifikasi.' });
  }
});

app.post('/api/notifications', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    const body = (req.body || {}) as {
      title?: unknown;
      message?: unknown;
      tone?: unknown;
      category?: unknown;
    };
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';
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

    if (!title || !message) {
      res.status(400).json({ error: 'Judul dan pesan notifikasi wajib diisi.' });
      return;
    }

    const item = await createUserNotification(user.id, {
      title,
      message,
      tone,
      category,
    });
    res.status(201).json({ item });
  } catch (err) {
    console.error('Create notification error:', err);
    res.status(500).json({ error: 'Gagal menyimpan notifikasi.' });
  }
});

app.patch('/api/notifications/read-all', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    await markAllUserNotificationsRead(user.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('Mark all notifications read error:', err);
    res.status(500).json({ error: 'Gagal memperbarui notifikasi.' });
  }
});

app.patch('/api/notifications/:id/read', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    const id = req.params['id'];
    if (!id) {
      res.status(400).json({ error: 'ID notifikasi tidak valid.' });
      return;
    }
    await markUserNotificationRead(user.id, id);
    res.json({ ok: true });
  } catch (err) {
    console.error('Mark notification read error:', err);
    res.status(500).json({ error: 'Gagal memperbarui notifikasi.' });
  }
});

app.delete('/api/notifications', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    await clearUserNotifications(user.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('Clear notifications error:', err);
    res.status(500).json({ error: 'Gagal menghapus notifikasi.' });
  }
});

// ---------------------------------------------------------------------------
// CLOUDFLARE USER HISTORY SYNC ENDPOINTS
// ---------------------------------------------------------------------------

app.get('/api/user-data/history', async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    const rows = await listUserSavedBarcodes(user.id);
    const items = rows
      .map((row) => {
        try {
          return {
            id: row.id,
            label: row.label,
            createdAt: row.createdAt,
            config: JSON.parse(row.configJson) as Record<string, unknown>,
          };
        } catch {
          return null;
        }
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    res.json({ items });
  } catch (err) {
    console.error('Load user history error:', err);
    res.status(500).json({ error: 'Gagal memuat riwayat akun.' });
  }
});

app.post('/api/user-data/history', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    const settings = await getSiteSettings();
    const publicUser = toPublicUser(user);
    if (settings.featureAccess.cloud_history === 'premium' && !publicUser.isPremiumActive) {
      res.status(403).json({
        error: 'Fitur Sinkronisasi Riwayat Cloud khusus pengguna Premium.',
        code: 'PREMIUM_REQUIRED',
        featureKey: 'cloud_history',
      });
      return;
    }
    const body = (req.body || {}) as {
      id?: unknown;
      label?: unknown;
      createdAt?: unknown;
      config?: unknown;
    };
    const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : `saved-${Date.now()}`;
    const label = typeof body.label === 'string' && body.label.trim() ? body.label.trim() : 'Desain Tanpa Nama';
    const createdAt =
      typeof body.createdAt === 'string' && body.createdAt.trim()
        ? body.createdAt.trim()
        : new Date().toISOString();
    if (!body.config || typeof body.config !== 'object') {
      res.status(400).json({ error: 'Konfigurasi barcode tidak valid.' });
      return;
    }

    const configJson = JSON.stringify(body.config);
    if (configJson.length > 260_000) {
      res.status(413).json({ error: 'Ukuran desain terlalu besar untuk disimpan.' });
      return;
    }

    await saveUserBarcode(user.id, { id, label, configJson, createdAt });
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error('Save user history error:', err);
    res.status(500).json({ error: 'Gagal menyimpan desain ke akun.' });
  }
});

app.delete('/api/user-data/history/:id', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    const id = req.params['id'];
    if (!id) {
      res.status(400).json({ error: 'ID item tidak valid.' });
      return;
    }
    await deleteUserBarcode(user.id, id);
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete user history item error:', err);
    res.status(500).json({ error: 'Gagal menghapus item riwayat.' });
  }
});

app.delete('/api/user-data/history', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    await clearUserBarcodes(user.id);
    res.json({ ok: true });
  } catch (err) {
    console.error('Clear user history error:', err);
    res.status(500).json({ error: 'Gagal mengosongkan riwayat.' });
  }
});

// ---------------------------------------------------------------------------
// PDF FILE UPLOAD & HOSTING (Static & Dynamic QR PDF Support)
// ---------------------------------------------------------------------------

const MAX_PDF_BYTES = 5 * 1024 * 1024; // 5 MB

function isPdfMagicHeader(buf: Buffer): boolean {
  return (
    buf.length >= 5 &&
    buf[0] === 0x25 && // %
    buf[1] === 0x50 && // P
    buf[2] === 0x44 && // D
    buf[3] === 0x46 && // F
    buf[4] === 0x2d // -
  );
}

function sanitizeDynamicSlugServer(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
}

function validateDynamicTargetUrl(raw: unknown, contentType: DynamicContentType): string | null {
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

function toOwnerDynamicLinkDto(item: StoredDynamicLinkRecord) {
  return {
    id: item.id,
    slug: item.slug,
    title: item.title,
    contentType: item.contentType,
    targetUrl: item.targetUrl,
    pdfFileId: item.pdfFileId,
    pdfFileName: item.pdfFileName,
    pdfFileSize: item.pdfFileSize,
    bioPage: parseStoredBioJson(item.bioJson),
    hasPassword: Boolean(item.passwordHash),
    expiresAt: item.expiresAt,
    maxScans: item.maxScans,
    note: item.note,
    active: item.active,
    scanCount: item.scanCount,
    viewCount: item.viewCount,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    lastScannedAt: item.lastScannedAt,
    lastViewedAt: item.lastViewedAt,
  };
}

function toPublicDynamicLinkDto(
  item: StoredDynamicLinkRecord,
  isOwner: boolean,
  unlocked = false
) {
  const availability = evaluateDynamicLinkAvailability(item);
  const isLocked = Boolean(item.passwordHash) && !unlocked;
  const hideDestination = !availability.available || isLocked;

  const base = {
    slug: item.slug,
    title: item.title,
    contentType: item.contentType,
    targetUrl: hideDestination ? '' : item.targetUrl,
    pdfFileId: hideDestination ? null : item.pdfFileId,
    pdfFileName: hideDestination ? null : item.pdfFileName,
    pdfFileSize: hideDestination ? null : item.pdfFileSize,
    bioPage: hideDestination ? null : parseStoredBioJson(item.bioJson),
    note: hideDestination ? '' : item.note,
    active: item.active,
    locked: isLocked,
    unavailableReason: availability.unavailableReason,
    expiresAt: item.expiresAt,
    maxScans: item.maxScans,
    isOwner,
  };
  if (isOwner) {
    return {
      ...base,
      stats: {
        scanCount: item.scanCount,
        viewCount: item.viewCount,
        lastScannedAt: item.lastScannedAt,
        lastViewedAt: item.lastViewedAt,
      },
    };
  }
  // Strictly omit scan/view statistics and creator identity for non-owners
  return base;
}

const pdfRawParser = express.raw({ type: 'application/pdf', limit: '5mb' });

app.post(
  '/api/pdf-files',
  requireAllowedOrigin,
  (req: Request, res: Response, next: NextFunction) => {
    pdfRawParser(req, res, (err?: unknown) => {
      if (err) {
        const status =
          typeof err === 'object' && err !== null && 'status' in err
            ? Number((err as { status?: unknown }).status)
            : 400;
        if (status === 413) {
          res.status(413).json({ error: 'Ukuran berkas PDF melebihi batas maksimal 5 MB.' });
          return;
        }
        res.status(400).json({ error: 'Gagal membaca berkas PDF yang diunggah.' });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    try {
      const bodyBuf = Buffer.isBuffer(req.body) ? req.body : null;
      if (!bodyBuf || bodyBuf.length === 0) {
        res.status(400).json({ error: 'Berkas PDF kosong atau format Content-Type tidak sesuai.' });
        return;
      }
      if (bodyBuf.length > MAX_PDF_BYTES) {
        res.status(413).json({ error: 'Ukuran berkas PDF melebihi batas maksimal 5 MB.' });
        return;
      }
      if (!isPdfMagicHeader(bodyBuf)) {
        res.status(400).json({ error: 'Berkas tidak valid. Pastikan file benar-benar dokumen PDF (.pdf).' });
        return;
      }

      const sessionUser = await resolveAuthenticatedUser(req);
      const settings = await getSiteSettings();
      if (settings.featureAccess.qr_pdf_upload === 'premium') {
        if (!sessionUser) {
          res.status(401).json({
            error: 'Silakan masuk akun Premium terlebih dahulu untuk mengunggah dokumen PDF.',
            code: 'PREMIUM_REQUIRED',
            featureKey: 'qr_pdf_upload',
          });
          return;
        }
        const publicUser = toPublicUser(sessionUser);
        if (!publicUser.isPremiumActive && publicUser.role !== 'admin') {
          res.status(403).json({
            error: 'Fitur Unggah & Hosting Dokumen PDF QR khusus pengguna Premium.',
            code: 'PREMIUM_REQUIRED',
            featureKey: 'qr_pdf_upload',
          });
          return;
        }
      } else if (settings.featureLoginRequired.qr_pdf_upload && !sessionUser) {
        res.status(401).json({
          error: 'Silakan masuk akun terlebih dahulu untuk mengunggah dokumen PDF.',
          code: 'LOGIN_REQUIRED',
          featureKey: 'qr_pdf_upload',
        });
        return;
      }

      const rawNameHeader = req.get('x-file-name') || 'dokumen.pdf';
      let decodedName = 'dokumen.pdf';
      try {
        decodedName = decodeURIComponent(rawNameHeader);
      } catch {
        decodedName = rawNameHeader;
      }

      const saved = await savePdfFile({
        userId: sessionUser?.id ?? null,
        filename: decodedName,
        bytes: bodyBuf,
      });

      res.status(201).json({
        file: {
          id: saved.id,
          filename: saved.filename,
          sizeBytes: saved.sizeBytes,
          url: `/api/pdf-files/${saved.id}`,
          createdAt: saved.createdAt,
        },
      });
    } catch (err) {
      console.error('Upload PDF error:', err);
      res.status(500).json({
        error: err instanceof D1ConfigError ? err.message : 'Gagal mengunggah berkas PDF.',
      });
    }
  }
);

app.get('/api/pdf-files/:id', async (req, res) => {
  try {
    const id = req.params['id'] || '';
    if (!isValidPdfFileId(id)) {
      res.status(400).json({ error: 'ID berkas PDF tidak valid.' });
      return;
    }

    const found = await getPdfFileById(id);
    if (!found) {
      res.status(404).json({ error: 'Berkas PDF tidak ditemukan.' });
      return;
    }

    const download = req.query['download'] === '1';
    const asciiSafeName = found.record.filename
      .replace(/[^\x20-\x7E]/g, '_')
      .replace(/["\\]/g, '_');

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader(
      'Content-Disposition',
      `${download ? 'attachment' : 'inline'}; filename="${asciiSafeName}"`
    );
    res.status(200).send(found.bytes);
  } catch (err) {
    console.error('Serve PDF error:', err);
    res.status(500).json({ error: 'Gagal memuat berkas PDF.' });
  }
});

// ---------------------------------------------------------------------------
// DYNAMIC QR LINKS & CREATOR-ONLY SCAN/VIEW ANALYTICS
// ---------------------------------------------------------------------------

app.get('/api/dynamic-links', async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Masuk akun untuk melihat daftar dan statistik QR Dinamis Anda.' });
      return;
    }
    const items = await listUserDynamicLinks(user.id);
    res.json({ items: items.map(toOwnerDynamicLinkDto) });
  } catch (err) {
    console.error('List dynamic links error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal memuat daftar QR Dinamis.',
    });
  }
});

app.post('/api/dynamic-links', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Silakan masuk akun terlebih dahulu untuk menyimpan QR Dinamis.' });
      return;
    }

    const settings = await getSiteSettings();
    const publicUser = toPublicUser(user);
    if (settings.featureAccess.studio_qr_dynamic === 'premium' && !publicUser.isPremiumActive) {
      res.status(403).json({
        error: 'Fitur QR Code Dinamis khusus pengguna Premium.',
        code: 'PREMIUM_REQUIRED',
        featureKey: 'studio_qr_dynamic',
      });
      return;
    }

    const body = (req.body || {}) as {
      slug?: unknown;
      title?: unknown;
      contentType?: unknown;
      targetUrl?: unknown;
      pdfFileId?: unknown;
      pdfFileName?: unknown;
      pdfFileSize?: unknown;
      bioPage?: unknown;
      password?: unknown;
      clearPassword?: unknown;
      expiresAt?: unknown;
      maxScans?: unknown;
      note?: unknown;
      active?: unknown;
    };

    const slug = sanitizeDynamicSlugServer(body.slug);
    if (!slug || slug.length < 2) {
      res.status(400).json({ error: 'Slug QR Dinamis minimal 2 karakter (huruf, angka, atau tanda hubung).' });
      return;
    }

    const contentType: DynamicContentType =
      body.contentType === 'pdf' ? 'pdf' : body.contentType === 'bio' ? 'bio' : 'url';

    if (
      contentType === 'pdf' &&
      settings.featureAccess.qr_pdf_upload === 'premium' &&
      !publicUser.isPremiumActive &&
      publicUser.role !== 'admin'
    ) {
      res.status(403).json({
        error: 'Fitur QR Dokumen PDF khusus pengguna Premium.',
        code: 'PREMIUM_REQUIRED',
        featureKey: 'qr_pdf_upload',
      });
      return;
    }
    if (
      contentType === 'bio' &&
      settings.featureAccess.dynamic_qr_bio === 'premium' &&
      !publicUser.isPremiumActive &&
      publicUser.role !== 'admin'
    ) {
      res.status(403).json({
        error: 'Fitur Halaman Mini Bio & Menu Digital QR Dinamis khusus pengguna Premium.',
        code: 'PREMIUM_REQUIRED',
        featureKey: 'dynamic_qr_bio',
      });
      return;
    }

    let pdfFileId: string | null = null;
    let pdfFileName: string | null = null;
    let pdfFileSize: number | null = null;
    let bioJson: string | null = null;

    if (contentType === 'pdf') {
      if (typeof body.pdfFileId === 'string' && body.pdfFileId.trim()) {
        const cleanId = body.pdfFileId.trim();
        if (!isValidPdfFileId(cleanId)) {
          res.status(400).json({ error: 'ID berkas PDF tidak valid.' });
          return;
        }
        const pdfFound = await getPdfFileById(cleanId);
        if (!pdfFound) {
          res.status(404).json({ error: 'Berkas PDF yang dipilih tidak ditemukan di server.' });
          return;
        }
        pdfFileId = pdfFound.record.id;
        pdfFileName = pdfFound.record.filename;
        pdfFileSize = pdfFound.record.sizeBytes;
      } else {
        pdfFileName =
          typeof body.pdfFileName === 'string' && body.pdfFileName.trim()
            ? body.pdfFileName.trim().slice(0, 120)
            : null;
        pdfFileSize =
          typeof body.pdfFileSize === 'number' && Number.isFinite(body.pdfFileSize) && body.pdfFileSize > 0
            ? Math.round(body.pdfFileSize)
            : null;
      }
    } else if (contentType === 'bio') {
      const sanitizedBio = sanitizeBioPageData(body.bioPage);
      if (!sanitizedBio) {
        res.status(400).json({
          error: 'Isi minimal nama halaman atau satu tautan/menu untuk Halaman Bio Dinamis.',
        });
        return;
      }
      bioJson = JSON.stringify(sanitizedBio);
    }

    const rawTarget =
      contentType === 'bio'
        ? `bio://${slug}`
        : contentType === 'pdf' && pdfFileId
          ? `/api/pdf-files/${pdfFileId}`
          : body.targetUrl;
    const validTargetUrl = validateDynamicTargetUrl(rawTarget, contentType);
    if (!validTargetUrl) {
      res.status(400).json({
        error:
          contentType === 'pdf'
            ? 'Unggah file PDF atau masukkan URL PDF yang valid (https:// atau http://).'
            : 'Masukkan URL tujuan yang valid (diawali https:// atau http://).',
      });
      return;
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
      res.status(403).json({
        error: 'Fitur PIN, Jadwal Kedaluwarsa & Batas Pindai QR Dinamis khusus pengguna Premium.',
        code: 'PREMIUM_REQUIRED',
        featureKey: 'dynamic_qr_security',
      });
      return;
    }

    let passwordHash: string | null | undefined = undefined;
    if (body.clearPassword === true) {
      passwordHash = null;
    } else if (wantsPin && typeof body.password === 'string') {
      const trimmedPin = body.password.trim();
      if (trimmedPin.length < 4 || trimmedPin.length > 32) {
        res.status(400).json({ error: 'PIN / kata sandi QR harus 4 hingga 32 karakter.' });
        return;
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
    const active = typeof body.active === 'boolean' ? body.active : undefined;

    const result = await upsertUserDynamicLink(user.id, {
      slug,
      title,
      contentType,
      targetUrl: validTargetUrl,
      pdfFileId,
      pdfFileName,
      pdfFileSize,
      bioJson,
      passwordHash,
      expiresAt,
      maxScans,
      note,
      active,
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.reason });
      return;
    }

    res.status(200).json({ item: toOwnerDynamicLinkDto(result.record) });
  } catch (err) {
    console.error('Upsert dynamic link error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal menyimpan QR Dinamis.',
    });
  }
});

app.get('/api/dynamic-links/analytics/summary', async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Masuk akun untuk melihat statistik pemindaian harian.' });
      return;
    }

    const windowRes = resolveSummaryDateWindow({
      daysRaw: req.query['days'],
      startDateRaw: req.query['startDate'],
      endDateRaw: req.query['endDate'],
    });
    if (!windowRes.ok) {
      res.status(400).json({ error: windowRes.error });
      return;
    }

    const linkIdParam =
      typeof req.query['linkId'] === 'string' && req.query['linkId'].trim()
        ? req.query['linkId'].trim()
        : null;

    const allLinks = await listUserDynamicLinks(user.id);
    let selectedLinkId: string | null = null;
    let scopedLinks = allLinks;

    if (linkIdParam) {
      const matched = allLinks.find((l) => l.id === linkIdParam);
      if (!matched) {
        res.status(404).json({ error: 'QR Dinamis yang dipilih tidak ditemukan.' });
        return;
      }
      selectedLinkId = matched.id;
      scopedLinks = [matched];
    }

    const totalScans = scopedLinks.reduce((acc, item) => acc + item.scanCount, 0);
    const totalViews = scopedLinks.reduce((acc, item) => acc + item.viewCount, 0);
    const activeLinksCount = scopedLinks.filter((item) => item.active).length;

    const events = await listUserDynamicLinkEvents(
      user.id,
      windowRes.window.days,
      selectedLinkId,
      {
        startIso: windowRes.window.queryStartIso,
        endIso: windowRes.window.queryEndIso,
      }
    );

    const summary = buildUserDailyScanSummary({
      window: windowRes.window,
      selectedLinkId,
      activeLinksCount,
      totalScans,
      totalViews,
      events,
    });

    res.json({ summary });
  } catch (err) {
    console.error('Daily scan analytics summary error:', err);
    res.status(500).json({ error: 'Gagal memuat statistik pemindaian harian.' });
  }
});

app.get('/api/dynamic-links/:id/analytics', async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Masuk akun untuk melihat analitik QR Dinamis.' });
      return;
    }
    const settings = await getSiteSettings();
    const publicUser = toPublicUser(user);
    if (
      settings.featureAccess.dynamic_qr_analytics === 'premium' &&
      !publicUser.isPremiumActive &&
      publicUser.role !== 'admin'
    ) {
      res.status(403).json({
        error: 'Fitur Analitik Grafik & Ekspor CSV QR Dinamis khusus pengguna Premium.',
        code: 'PREMIUM_REQUIRED',
        featureKey: 'dynamic_qr_analytics',
      });
      return;
    }
    const id = req.params['id'] || '';
    const record = await findDynamicLinkById(id);
    if (!record || record.userId !== user.id) {
      res.status(404).json({ error: 'QR Dinamis tidak ditemukan atau bukan milik akun Anda.' });
      return;
    }
    const days = req.query['days'] === '7' ? 7 : 30;
    const events = await listDynamicLinkEvents(record.id, days);
    const report = buildDynamicAnalyticsReport({
      linkId: record.id,
      slug: record.slug,
      title: record.title,
      totalScans: record.scanCount,
      totalViews: record.viewCount,
      days,
      events,
    });
    res.json({ report });
  } catch (err) {
    console.error('Dynamic link analytics error:', err);
    res.status(500).json({ error: 'Gagal memuat analitik QR Dinamis.' });
  }
});

app.patch('/api/dynamic-links/:slug/toggle', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    const slug = sanitizeDynamicSlugServer(req.params['slug']);
    if (!slug) {
      res.status(400).json({ error: 'Slug tidak valid.' });
      return;
    }
    const updated = await toggleUserDynamicLinkActive(user.id, slug);
    if (!updated) {
      res.status(404).json({ error: 'QR Dinamis tidak ditemukan atau bukan milik akun Anda.' });
      return;
    }
    res.json({ item: toOwnerDynamicLinkDto(updated) });
  } catch (err) {
    console.error('Toggle dynamic link error:', err);
    res.status(500).json({ error: 'Gagal mengubah status QR Dinamis.' });
  }
});

app.delete('/api/dynamic-links/:id', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    const id = req.params['id'] || '';
    if (!id) {
      res.status(400).json({ error: 'ID QR Dinamis tidak valid.' });
      return;
    }
    const deleted = await deleteUserDynamicLink(user.id, id);
    if (!deleted) {
      res.status(404).json({ error: 'QR Dinamis tidak ditemukan atau bukan milik akun Anda.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete dynamic link error:', err);
    res.status(500).json({ error: 'Gagal menghapus QR Dinamis.' });
  }
});

app.get('/api/dynamic-links/public/:slug', async (req, res) => {
  try {
    const slug = sanitizeDynamicSlugServer(req.params['slug']);
    if (!slug) {
      res.status(400).json({ error: 'Slug tidak valid.' });
      return;
    }
    const record = await findDynamicLinkBySlug(slug);
    if (!record) {
      res.status(404).json({ error: 'QR Dinamis tidak ditemukan.' });
      return;
    }
    const sessionUser = await resolveAuthenticatedUser(req);
    const isOwner = Boolean(sessionUser && sessionUser.id === record.userId);
    res.json({ link: toPublicDynamicLinkDto(record, isOwner, false) });
  } catch (err) {
    console.error('Public resolve dynamic link error:', err);
    res.status(500).json({ error: 'Gagal memuat tujuan QR Dinamis.' });
  }
});

app.post('/api/dynamic-links/public/:slug/unlock', requireAllowedOrigin, async (req, res) => {
  try {
    const slug = sanitizeDynamicSlugServer(req.params['slug']);
    if (!slug) {
      res.status(400).json({ error: 'Slug tidak valid.' });
      return;
    }
    const body = (req.body || {}) as { password?: unknown };
    const pin = typeof body.password === 'string' ? body.password.trim() : '';
    if (!pin || pin.length > 64) {
      res.status(400).json({ error: 'Masukkan PIN / kata sandi terlebih dahulu.' });
      return;
    }
    const record = await findDynamicLinkBySlug(slug);
    if (!record) {
      res.status(404).json({ error: 'QR Dinamis tidak ditemukan.' });
      return;
    }
    const availability = evaluateDynamicLinkAvailability(record);
    if (!availability.available) {
      res.status(403).json({
        error:
          availability.unavailableReason === 'expired'
            ? 'QR Dinamis ini sudah melewati masa berlaku.'
            : availability.unavailableReason === 'limit_reached'
              ? 'Batas maksimal pemindaian QR ini telah tercapai.'
              : 'QR Dinamis ini sedang dijeda oleh pembuatnya.',
      });
      return;
    }
    if (record.passwordHash) {
      const ok = await verifyDynamicPin(pin, record.passwordHash);
      if (!ok) {
        res.status(403).json({ error: 'PIN / kata sandi salah. Silakan coba lagi.' });
        return;
      }
    }
    const sessionUser = await resolveAuthenticatedUser(req);
    const isOwner = Boolean(sessionUser && sessionUser.id === record.userId);
    res.json({ link: toPublicDynamicLinkDto(record, isOwner, true) });
  } catch (err) {
    console.error('Unlock dynamic link error:', err);
    res.status(500).json({ error: 'Gagal membuka kunci QR Dinamis.' });
  }
});

app.post('/api/dynamic-links/public/:slug/track', requireAllowedOrigin, async (req, res) => {
  try {
    const slug = sanitizeDynamicSlugServer(req.params['slug']);
    if (!slug) {
      res.status(400).json({ error: 'Slug tidak valid.' });
      return;
    }
    const body = (req.body || {}) as { event?: unknown };
    const event = body.event === 'view' ? 'view' : body.event === 'scan' ? 'scan' : null;
    if (!event) {
      res.status(400).json({ error: 'Tipe event pelacakan harus scan atau view.' });
      return;
    }

    const uaMeta = parseUserAgentSummary(
      typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : ''
    );
    const updated = await trackDynamicLinkEvent(slug, event, uaMeta);
    if (!updated) {
      res.json({ ok: false });
      return;
    }

    const sessionUser = await resolveAuthenticatedUser(req);
    const isOwner = Boolean(sessionUser && sessionUser.id === updated.userId);
    if (isOwner) {
      res.json({
        ok: true,
        stats: {
          scanCount: updated.scanCount,
          viewCount: updated.viewCount,
          lastScannedAt: updated.lastScannedAt,
          lastViewedAt: updated.lastViewedAt,
        },
      });
      return;
    }
    // Never expose scan/view statistics to visitors who are not the creator
    res.json({ ok: true });
  } catch (err) {
    console.error('Track dynamic link event error:', err);
    res.status(500).json({ error: 'Gagal mencatat statistik QR Dinamis.' });
  }
});

// ---------------------------------------------------------------------------
// PUBLIC & API-KEYED QR CODE / 1D BARCODE RENDERING API + USER API KEYS
// ---------------------------------------------------------------------------

function toPublicApiKeyDto(record: StoredApiKeyRecord) {
  return {
    id: record.id,
    name: record.name,
    keyPrefix: record.keyPrefix,
    canReveal: Boolean(record.encryptedSecret),
    requestCount: record.requestCount,
    lastUsedAt: record.lastUsedAt,
    createdAt: record.createdAt,
  };
}

function applyPublicCodeApiCors(res: Response) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'X-API-Key, Authorization, Content-Type');
  res.setHeader(
    'Access-Control-Expose-Headers',
    'X-RateLimit-Limit, X-RateLimit-Remaining, X-RateLimit-Reset, X-GarisKode-Tier'
  );
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
}

async function assertNodeLogoHostSafe(hostname: string): Promise<void> {
  const cleanHost = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!cleanHost) {
    throw new QrLogoError('Hostname URL logo tidak valid.');
  }
  if (isBlockedIpAddress(cleanHost)) {
    throw new QrLogoError('URL logo tidak boleh mengarah ke alamat IP privat atau lokal.');
  }
  try {
    const records = await dnsLookup(cleanHost, { all: true, verbatim: true });
    if (!records.length) {
      throw new QrLogoError('Domain URL logo tidak dapat ditemukan.');
    }
    for (const rec of records) {
      if (isBlockedIpAddress(rec.address)) {
        throw new QrLogoError('URL logo mengarah ke alamat jaringan internal yang tidak diizinkan.');
      }
    }
  } catch (err) {
    if (err instanceof QrLogoError) throw err;
    throw new QrLogoError('Gagal memverifikasi domain URL logo.');
  }
}

function extractRawCodeApiKey(req: Request): string {
  const queryKey =
    (typeof req.query['key'] === 'string' && req.query['key'].trim()) ||
    (typeof req.query['api_key'] === 'string' && req.query['api_key'].trim()) ||
    '';
  if (queryKey) return queryKey;

  const headerKey = req.get('x-api-key')?.trim() || '';
  if (headerKey) return headerKey;

  const authHeader = req.get('authorization')?.trim() || '';
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.startsWith('gk_')) {
      return token;
    }
  }
  return '';
}

function buildSearchParamsFromExpressReq(
  req: Request,
  forcedFormat?: 'png' | 'svg'
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(req.query)) {
    if (typeof value === 'string') {
      params.set(key, value);
    } else if (Array.isArray(value) && typeof value[0] === 'string') {
      params.set(key, value[0]);
    }
  }
  if (forcedFormat && !params.has('format')) {
    params.set('format', forcedFormat);
  }
  return params;
}

async function resolveCodeApiTierAndRateLimit(req: Request, res: Response): Promise<{
  ok: boolean;
  tier: 'public' | 'user' | 'premium';
  maxQrSize: number;
  maxBarcodeHeight: number;
  usedKey: boolean;
}> {
  const settings = await getSiteSettings();
  if (!settings.apiEnabled) {
    res.status(503).json({
      error: 'Layanan API GarisKode sedang dinonaktifkan sementara oleh Administrator.',
    });
    return { ok: false, tier: 'public', maxQrSize: 1000, maxBarcodeHeight: 240, usedKey: false };
  }

  const rawKey = extractRawCodeApiKey(req);

  let tier: 'public' | 'user' | 'premium' = 'public';
  let limitPerMin = settings.apiPublicLimitPerMin;
  let maxQrSize = 1000;
  let maxBarcodeHeight = 240;
  let bucketKey = `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
  let usedKey = false;

  if (rawKey) {
    if (!rawKey.startsWith('gk_') || rawKey.length < 24 || rawKey.length > 120) {
      res.status(401).json({ error: 'API Key tidak valid atau format tidak dikenali.' });
      return { ok: false, tier, maxQrSize, maxBarcodeHeight, usedKey: false };
    }
    const verified = await verifyAndTrackApiKeyByHash(sha256Hex(rawKey));
    if (!verified) {
      res.status(401).json({ error: 'API Key tidak valid atau telah dicabut.' });
      return { ok: false, tier, maxQrSize, maxBarcodeHeight, usedKey: false };
    }
    usedKey = true;
    bucketKey = `key:${verified.record.id}`;
    const ownerPublic = verified.owner ? toPublicUser(verified.owner) : null;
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
    res.status(401).json({
      error:
        'Mode API publik sedang dinonaktifkan oleh Administrator. Gunakan API Key pribadi (parameter key atau header X-API-Key).',
    });
    return { ok: false, tier, maxQrSize, maxBarcodeHeight, usedKey: false };
  }

  const decision = checkCodeApiRateLimit(bucketKey, limitPerMin);
  res.setHeader('X-GarisKode-Tier', tier);
  res.setHeader('X-RateLimit-Limit', String(decision.limit));
  res.setHeader('X-RateLimit-Remaining', String(decision.remaining));
  res.setHeader('X-RateLimit-Reset', String(decision.resetEpochSec));

  if (!decision.allowed) {
    res.status(429).json({
      error: usedKey
        ? `Batas permintaan API (${decision.limit}/menit) tercapai. Tunggu sebentar lalu coba lagi.`
        : `Batas permintaan API publik (${decision.limit}/menit) tercapai. Buat API Key gratis di GarisKode untuk kuota lebih besar.`,
    });
    return { ok: false, tier, maxQrSize, maxBarcodeHeight, usedKey };
  }

  return { ok: true, tier, maxQrSize, maxBarcodeHeight, usedKey };
}

function sendRenderedCodeResponse(
  req: Request,
  res: Response,
  kind: 'qr' | 'barcode',
  rendered: Awaited<ReturnType<typeof renderQrCodeApi>>,
  usedKey: boolean
) {
  res.setHeader('Content-Type', rendered.contentType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `inline; filename="gariskode-${kind}.${rendered.extension}"`);
  res.setHeader('Cache-Control', usedKey ? 'private, max-age=300' : 'public, max-age=86400');
  if (rendered.extension === 'svg') {
    const svgBuf = Buffer.from(rendered.body as string, 'utf8');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'none'; img-src data:; style-src 'unsafe-inline'"
    );
    res.setHeader('Content-Length', String(svgBuf.length));
    if (req.method === 'HEAD') {
      res.status(200).end();
      return;
    }
    res.status(200).send(svgBuf);
    return;
  }
  const pngBuf = Buffer.from(rendered.body as Uint8Array);
  res.setHeader('Content-Length', String(pngBuf.length));
  if (req.method === 'HEAD') {
    res.status(200).end();
    return;
  }
  res.status(200).send(pngBuf);
}

const qrMultipartParser = express.raw({
  type: 'multipart/form-data',
  limit: '512kb',
});

const handleExpressQrRoute =
  (forcedFormat?: 'png' | 'svg') => async (req: Request, res: Response) => {
    applyPublicCodeApiCors(res);
    try {
      const access = await resolveCodeApiTierAndRateLimit(req, res);
      if (!access.ok) return;

      let options;
      if (req.method === 'POST') {
        const contentType = req.get('content-type') || '';
        if (contentType.toLowerCase().includes('multipart/form-data')) {
          if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
            throw new CodeApiValidationError('Body multipart/form-data kosong atau tidak valid.');
          }
          const copy = new Uint8Array(req.body.byteLength);
          copy.set(req.body);
          let formData: FormData;
          try {
            formData = await new Response(copy, {
              headers: { 'content-type': contentType },
            }).formData();
          } catch {
            throw new CodeApiValidationError('Format multipart/form-data tidak dapat dibaca.');
          }
          options = await parseQrFormData(formData, access.maxQrSize, forcedFormat);
        } else {
          options = parseQrJsonBody(
            (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)
              ? req.body
              : {}) as Record<string, unknown>,
            access.maxQrSize,
            forcedFormat
          );
        }
      } else {
        options = parseQrQueryParams(
          buildSearchParamsFromExpressReq(req, forcedFormat),
          access.maxQrSize
        );
      }
      const rendered = await renderQrCodeApi(options, {
        assertHostSafe: assertNodeLogoHostSafe,
      });
      sendRenderedCodeResponse(req, res, 'qr', rendered, access.usedKey);
    } catch (err) {
      if (err instanceof CodeApiValidationError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('Public QR API error:', err);
      res.status(500).json({ error: 'Gagal menghasilkan gambar QR Code.' });
    }
  };

const handleExpressBarcodeRoute =
  (forcedFormat?: 'png' | 'svg') => async (req: Request, res: Response) => {
    applyPublicCodeApiCors(res);
    try {
      const access = await resolveCodeApiTierAndRateLimit(req, res);
      if (!access.ok) return;

      const params = buildSearchParamsFromExpressReq(req, forcedFormat);
      const options = parseBarcodeQueryParams(params, access.maxBarcodeHeight);
      const rendered = await renderBarcodeApi(options);
      sendRenderedCodeResponse(req, res, 'barcode', rendered, access.usedKey);
    } catch (err) {
      if (err instanceof CodeApiValidationError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      console.error('Public 1D Barcode API error:', err);
      res.status(500).json({ error: 'Gagal menghasilkan gambar Barcode 1D.' });
    }
  };

for (const routePath of [
  '/api/qr',
  '/api/qr.png',
  '/api/qr.svg',
  '/api/barcode',
  '/api/barcode.png',
  '/api/barcode.svg',
]) {
  app.options(routePath, (_req, res) => {
    applyPublicCodeApiCors(res);
    res.setHeader('Access-Control-Max-Age', '86400');
    res.status(204).end();
  });
}

app.get('/api/qr', handleExpressQrRoute());
app.post('/api/qr', qrMultipartParser, handleExpressQrRoute());
app.head('/api/qr', handleExpressQrRoute());
app.get('/api/qr.png', handleExpressQrRoute('png'));
app.post('/api/qr.png', qrMultipartParser, handleExpressQrRoute('png'));
app.head('/api/qr.png', handleExpressQrRoute('png'));
app.get('/api/qr.svg', handleExpressQrRoute('svg'));
app.post('/api/qr.svg', qrMultipartParser, handleExpressQrRoute('svg'));
app.head('/api/qr.svg', handleExpressQrRoute('svg'));

app.get('/api/barcode', handleExpressBarcodeRoute());
app.head('/api/barcode', handleExpressBarcodeRoute());
app.get('/api/barcode.png', handleExpressBarcodeRoute('png'));
app.head('/api/barcode.png', handleExpressBarcodeRoute('png'));
app.get('/api/barcode.svg', handleExpressBarcodeRoute('svg'));
app.head('/api/barcode.svg', handleExpressBarcodeRoute('svg'));

app.get('/api/api-keys', async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Masuk akun untuk melihat dan mengelola API Key Anda.' });
      return;
    }
    const [settings, keys] = await Promise.all([getSiteSettings(), listUserApiKeys(user.id)]);
    const publicUser = toPublicUser(user);
    const isPremium = publicUser.isPremiumActive || publicUser.role === 'admin';
    const maxActiveKeys = isPremium
      ? settings.apiMaxKeysPerPremium
      : settings.apiMaxKeysPerUser;

    res.json({
      keys: keys.map(toPublicApiKeyDto),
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
  } catch (err) {
    console.error('List API keys error:', err);
    res.status(500).json({ error: 'Gagal memuat daftar API Key.' });
  }
});

app.post('/api/api-keys', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Silakan masuk akun terlebih dahulu untuk membuat API Key.' });
      return;
    }

    const settings = await getSiteSettings();
    if (!settings.apiEnabled) {
      res.status(503).json({
        error: 'Layanan API sedang dinonaktifkan sementara oleh Administrator.',
      });
      return;
    }
    if (!settings.apiAllowKeyCreation) {
      res.status(403).json({
        error: 'Pembuatan API Key baru sedang ditutup sementara oleh Administrator.',
      });
      return;
    }

    const publicUser = toPublicUser(user);
    const isPremium = publicUser.isPremiumActive || publicUser.role === 'admin';
    if (settings.featureAccess.api_personal_key === 'premium' && !isPremium) {
      res.status(403).json({
        error: 'Fitur Pembuatan API Key Pribadi khusus pengguna Premium.',
        code: 'PREMIUM_REQUIRED',
        featureKey: 'api_personal_key',
      });
      return;
    }
    const maxAllowed = isPremium
      ? settings.apiMaxKeysPerPremium
      : settings.apiMaxKeysPerUser;

    if (maxAllowed <= 0) {
      res.status(403).json({
        error: 'Batas pembuatan API Key untuk paket akun Anda saat ini diatur ke 0 oleh Administrator.',
      });
      return;
    }

    const existing = await listUserApiKeys(user.id);
    if (existing.length >= maxAllowed) {
      res.status(400).json({
        error: `Maksimal ${maxAllowed} API Key aktif untuk akun Anda. Cabut salah satu kunci lama terlebih dahulu.`,
      });
      return;
    }

    const body = (req.body || {}) as { name?: unknown };
    const name =
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim().slice(0, 60)
        : `API Key #${existing.length + 1}`;

    const keyId = `apk_${crypto.randomUUID()}`;
    const rawSecret = `gk_live_${crypto.randomBytes(24).toString('hex')}`;
    const keyPrefix = `${rawSecret.slice(0, 14)}••••••••`;
    const keyHash = sha256Hex(rawSecret);
    const encryptedSecret = await sealApiKeySecret(
      rawSecret,
      await getApiKeySealSecret(),
      `${user.id}:${keyId}`
    );

    const created = await createUserApiKey({
      id: keyId,
      userId: user.id,
      name,
      keyPrefix,
      keyHash,
      encryptedSecret,
    });

    await createUserNotification(user.id, {
      title: 'API Key Baru Dibuat',
      message: `API Key "${created.name}" berhasil dibuat dan siap digunakan di aplikasi Anda.`,
      tone: 'success',
      category: 'account',
    });

    res.status(201).json({
      key: toPublicApiKeyDto(created),
      secretKey: rawSecret,
    });
  } catch (err) {
    console.error('Create API key error:', err);
    res.status(500).json({ error: 'Gagal membuat API Key baru.' });
  }
});

app.post('/api/api-keys/:id/reveal', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Silakan masuk akun terlebih dahulu untuk melihat API Key.' });
      return;
    }
    const id = (req.params['id'] || '').trim();
    if (!id || id.length > 80) {
      res.status(400).json({ error: 'ID API Key tidak valid.' });
      return;
    }
    const record = await findUserApiKeyById(user.id, id);
    if (!record) {
      res.status(404).json({ error: 'API Key tidak ditemukan atau sudah dicabut.' });
      return;
    }
    if (!record.encryptedSecret) {
      res.status(409).json({
        error:
          'API Key lama ini dibuat sebelum fitur lihat ulang tersedia. Buat API Key baru agar dapat dilihat kapan saja.',
        code: 'LEGACY_UNREVEALABLE',
      });
      return;
    }
    const secretKey = await unsealApiKeySecret(
      record.encryptedSecret,
      await getApiKeySealSecret(),
      `${user.id}:${record.id}`
    );
    if (!secretKey) {
      res.status(409).json({
        error:
          'Kunci enkripsi sesi server telah diperbarui sejak API Key ini dibuat. Buat API Key baru agar dapat dilihat ulang.',
        code: 'KEY_UNDECRYPTABLE',
      });
      return;
    }
    res.json({ secretKey });
  } catch (err) {
    console.error('Reveal API key error:', err);
    res.status(500).json({ error: 'Gagal membuka API Key.' });
  }
});

app.delete('/api/api-keys/:id', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    const id = req.params['id'] || '';
    if (!id) {
      res.status(400).json({ error: 'ID API Key tidak valid.' });
      return;
    }
    const revoked = await revokeUserApiKey(user.id, id);
    if (!revoked) {
      res.status(404).json({ error: 'API Key tidak ditemukan atau sudah dicabut.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Revoke API key error:', err);
    res.status(500).json({ error: 'Gagal mencabut API Key.' });
  }
});

// ---------------------------------------------------------------------------
// ADMIN & SITE SETTINGS ENDPOINTS (AdSense, Search Console, Analytics, SEO)
// ---------------------------------------------------------------------------

app.get('/api/site-config', async (_req, res) => {
  try {
    const settings = await getSiteSettings();
    res.json({ config: toPublicSiteConfig(settings) });
  } catch (err) {
    console.error('Public site config error:', err);
    res.status(500).json({ error: 'Gagal memuat konfigurasi situs.' });
  }
});

app.post('/api/admin/claim', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Silakan masuk akun terlebih dahulu untuk mengklaim Admin.' });
      return;
    }

    if (resolveEffectiveRole(user) === 'admin') {
      res.json({ user: toPublicUser(user), canClaimAdmin: false });
      return;
    }

    const eligible = await canUserClaimFirstAdmin();
    if (!eligible) {
      res.status(403).json({
        error:
          'Akses Admin utama sudah diklaim atau dikunci lewat ADMIN_EMAIL di Secrets. Minta Admin saat ini untuk mengangkat akun Anda.',
      });
      return;
    }

    const promoted = await updateUserRole(user.id, 'admin');
    if (!promoted) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }

    await createUserNotification(promoted.id, {
      title: 'Akses Admin Aktif',
      message: 'Akun Anda kini menjadi Admin Utama GarisKode. Kelola AdSense, Search Console, & SEO melalui tab Admin.',
      tone: 'success',
      category: 'account',
    });

    res.json({
      user: toPublicUser(promoted),
      canClaimAdmin: false,
    });
  } catch (err) {
    console.error('Admin claim error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal mengklaim akses Admin.',
    });
  }
});

app.get('/api/admin/settings', async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const settings = await getSiteSettings();
    res.json({
      settings,
      storageMode: isCloudflareD1Configured() ? 'cloudflare-d1' : 'local-server',
    });
  } catch (err) {
    console.error('Load admin settings error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal memuat pengaturan admin.',
    });
  }
});

app.put('/api/admin/settings', requireAllowedOrigin, async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const body = (req.body || {}) as Record<string, unknown>;
    let normalized;
    try {
      normalized = validateAndNormalizeSiteSettings(body, admin.email);
    } catch (validationErr) {
      res.status(400).json({
        error:
          validationErr instanceof Error
            ? validationErr.message
            : 'Format pengaturan tidak valid.',
      });
      return;
    }

    const saved = await saveSiteSettings(normalized);
    await createUserNotification(admin.id, {
      title: 'Pengaturan Website Disimpan',
      message: `Konfigurasi AdSense, Search Console & SEO diperbarui${
        isCloudflareD1Configured() ? ' di Cloudflare D1.' : '.'
      }`,
      tone: 'success',
      category: 'system',
    });

    res.json({
      settings: saved,
      publicConfig: toPublicSiteConfig(saved),
    });
  } catch (err) {
    console.error('Save admin settings error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal menyimpan pengaturan website.',
    });
  }
});

app.get('/api/admin/users', async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const users = await listAllUsers();
    res.json({ users });
  } catch (err) {
    console.error('List admin users error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal memuat daftar pengguna.',
    });
  }
});

app.get('/api/admin/api-keys', async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const overview = await listAllActiveApiKeysForAdmin();
    res.json(overview);
  } catch (err) {
    console.error('List admin API keys error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal memuat daftar API Key pengguna.',
    });
  }
});

app.delete('/api/admin/api-keys/:id', requireAllowedOrigin, async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const keyId = req.params['id'] || '';
    if (!keyId) {
      res.status(400).json({ error: 'ID API Key tidak valid.' });
      return;
    }
    const revoked = await adminRevokeApiKeyById(keyId);
    if (!revoked) {
      res.status(404).json({ error: 'API Key tidak ditemukan atau sudah dicabut.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin revoke API key error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal mencabut API Key pengguna.',
    });
  }
});

app.patch('/api/admin/users/:id/role', requireAllowedOrigin, async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const targetId = req.params['id'];
    const body = (req.body || {}) as { role?: unknown };
    const nextRole = body.role === 'admin' || body.role === 'user' ? body.role : null;

    if (!targetId || !nextRole) {
      res.status(400).json({ error: 'Parameter pengguna atau peran tidak valid.' });
      return;
    }

    const target = await findUserById(targetId);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    if (nextRole === 'user' && isEnvPinnedAdmin(target.email)) {
      res.status(400).json({
        error: 'Email ini dikunci sebagai Admin melalui variabel ADMIN_EMAIL di Secrets.',
      });
      return;
    }

    if (nextRole === 'user' && resolveEffectiveRole(target) === 'admin') {
      const adminCount = await countAdminUsers();
      if (adminCount <= 1) {
        res.status(400).json({
          error: 'Tidak dapat menurunkan peran Admin terakhir. Harus ada minimal satu Admin.',
        });
        return;
      }
    }

    const updated = await updateUserRole(target.id, nextRole);
    res.json({
      user: updated ? toPublicUser(updated) : null,
    });
  } catch (err) {
    console.error('Update user role error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal mengubah peran pengguna.',
    });
  }
});

app.patch('/api/admin/users/:id/subscription', requireAllowedOrigin, async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const targetId = req.params['id'];
    if (!targetId) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }

    const target = await findUserById(targetId);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    const body = (req.body || {}) as {
      planTier?: unknown;
      durationValue?: unknown;
      durationUnit?: unknown;
      lifetime?: unknown;
      mode?: unknown;
    };

    const nextPlan: PlanTier = body.planTier === 'premium' ? 'premium' : 'free';
    if (body.planTier !== 'free' && body.planTier !== 'premium') {
      res.status(400).json({ error: 'Tipe paket harus free atau premium.' });
      return;
    }

    let nextExpiresAt: string | null = null;
    if (nextPlan === 'premium') {
      const lifetime = Boolean(body.lifetime);
      const unit = sanitizeDurationUnit(body.durationUnit);
      const value = clampDurationValue(body.durationValue, unit);
      const extendFrom =
        body.mode === 'extend' && target.planTier === 'premium' ? target.premiumExpiresAt : null;
      nextExpiresAt = calculatePremiumExpirationIso({
        durationValue: value,
        durationUnit: unit,
        lifetime,
        extendFrom,
      });

      const updated = await updateUserSubscription(target.id, 'premium', nextExpiresAt);
      if (!updated) {
        res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
        return;
      }

      const durationText = lifetime ? 'Tanpa Batas (Selamanya)' : formatDurationLabel(value, unit);
      await createUserNotification(updated.id, {
        title: 'Paket Premium Diaktifkan',
        message: `Admin mengaktifkan paket Premium (${durationText}) untuk akun Anda.`,
        tone: 'success',
        category: 'account',
      });

      res.json({ user: toPublicUser(updated) });
      return;
    }

    const updated = await updateUserSubscription(target.id, 'free', null);
    if (!updated) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    await createUserNotification(updated.id, {
      title: 'Status Paket Diperbarui',
      message: 'Paket akun Anda diatur ke paket Free oleh Admin.',
      tone: 'info',
      category: 'account',
    });

    res.json({ user: toPublicUser(updated) });
  } catch (err) {
    console.error('Update user subscription error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal memperbarui paket pengguna.',
    });
  }
});

app.post('/api/admin/users/:id/reset-code', requireAllowedOrigin, async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const targetId = req.params['id'];
    if (!targetId) {
      res.status(400).json({ error: 'ID pengguna tidak valid.' });
      return;
    }

    const target = await findUserById(targetId);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }

    const code = generateResetCode();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    await createPasswordResetRecord({
      userId: target.id,
      email: target.email,
      tokenHash: sha256Hex(code),
      expiresAt,
    });

    res.json({
      code,
      expiresAt,
      email: target.email,
    });
  } catch (err) {
    console.error('Admin reset code error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal membuat kode reset kata sandi.',
    });
  }
});

// ---------------------------------------------------------------------------
// VOUCHER PROMO MANAGEMENT (ADMIN) & USER REDEMPTION
// ---------------------------------------------------------------------------

const voucherAttemptMap = new Map<string, { count: number; resetAt: number }>();

function checkVoucherRedeemRateLimit(key: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const maxAttempts = 15;
  const existing = voucherAttemptMap.get(key);
  if (!existing || existing.resetAt <= now) {
    voucherAttemptMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= maxAttempts) {
    return false;
  }
  existing.count += 1;
  return true;
}

app.get('/api/admin/vouchers', async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const settings = await getSiteSettings();
    const { vouchers, redemptionsByVoucherId } = await listAllVouchers();
    const nowMs = Date.now();
    const items = vouchers.map((v) =>
      toVoucherSummary(v, settings.premiumPackages, redemptionsByVoucherId.get(v.id) ?? [], nowMs)
    );
    const stats = {
      total: items.length,
      active: items.filter((v) => v.status === 'active').length,
      expired: items.filter((v) => v.status === 'expired').length,
      exhausted: items.filter((v) => v.status === 'exhausted').length,
      disabled: items.filter((v) => v.status === 'disabled').length,
      totalRedemptions: items.reduce((sum, v) => sum + v.usedCount, 0),
    };
    res.json({ vouchers: items, stats });
  } catch (err) {
    console.error('Admin list vouchers error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal memuat daftar voucher.',
    });
  }
});

app.post('/api/admin/vouchers', requireAllowedOrigin, async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;

    const body = (req.body || {}) as {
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

    const settings = await getSiteSettings();
    const discountRes = sanitizeVoucherDiscount(body.rewardType, body.discountValue);
    if (!discountRes.ok) {
      res.status(400).json({ error: discountRes.error });
      return;
    }

    const pkgRes = sanitizeVoucherPackageIds(body.applicablePackageIds, settings.premiumPackages);
    if (!pkgRes.ok) {
      res.status(400).json({ error: pkgRes.error });
      return;
    }

    const usesRes = sanitizeVoucherMaxUses(body.maxUses);
    if (!usesRes.ok) {
      res.status(400).json({ error: usesRes.error });
      return;
    }

    const expInput = body.permanent === true || body.expiresAt === null ? null : body.expiresAt;
    const expRes = sanitizeVoucherExpiresAt(expInput, true);
    if (!expRes.ok) {
      res.status(400).json({ error: expRes.error });
      return;
    }

    const note = sanitizeVoucherNote(body.note);
    const mode = body.mode === 'manual' ? 'manual' : 'auto';
    const codesToCreate: string[] = [];

    if (mode === 'manual') {
      const codeCheck = validateVoucherCode(body.code);
      if (!codeCheck.ok) {
        res.status(400).json({ error: codeCheck.error });
        return;
      }
      const existing = await findVoucherByCode(codeCheck.code);
      if (existing) {
        res.status(409).json({ error: `Kode voucher "${codeCheck.code}" sudah terdaftar.` });
        return;
      }
      codesToCreate.push(codeCheck.code);
    } else {
      const qty = sanitizeVoucherBatchCount(body.quantity);
      const { vouchers: existingList } = await listAllVouchers();
      const usedSet = new Set(existingList.map((v) => v.code.toUpperCase()));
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
          res.status(500).json({ error: 'Gagal menghasilkan kode voucher unik. Coba lagi.' });
          return;
        }
        codesToCreate.push(candidate);
      }
    }

    const created = await createVoucherRecords(
      codesToCreate.map((code) => ({
        code,
        rewardType: discountRes.rewardType,
        discountValue: discountRes.discountValue,
        applicablePackageIds: pkgRes.packageIds,
        maxUses: usesRes.maxUses,
        expiresAt: expRes.expiresAt,
        note,
        createdBy: admin.email,
      }))
    );

    const summaries = created.map((v) => toVoucherSummary(v, settings.premiumPackages, []));
    res.status(201).json({ vouchers: summaries, createdCount: summaries.length });
  } catch (err) {
    console.error('Admin create vouchers error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Gagal membuat voucher.',
    });
  }
});

app.patch('/api/admin/vouchers/:id', requireAllowedOrigin, async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const id = req.params['id'] || '';
    const existing = await findVoucherById(id);
    if (!existing) {
      res.status(404).json({ error: 'Voucher tidak ditemukan.' });
      return;
    }

    const body = (req.body || {}) as {
      rewardType?: unknown;
      discountValue?: unknown;
      applicablePackageIds?: unknown;
      maxUses?: unknown;
      expiresAt?: unknown;
      permanent?: unknown;
      active?: unknown;
      note?: unknown;
    };

    const settings = await getSiteSettings();
    const patch: {
      rewardType?: VoucherRewardType;
      discountValue?: number;
      applicablePackageIds?: string[];
      maxUses?: number;
      expiresAt?: string | null;
      active?: boolean;
      note?: string;
    } = {};

    if (body.rewardType !== undefined || body.discountValue !== undefined) {
      const nextRewardTypeRaw = body.rewardType !== undefined ? body.rewardType : existing.rewardType;
      const nextDiscountRaw =
        body.discountValue !== undefined ? body.discountValue : existing.discountValue;
      const discountRes = sanitizeVoucherDiscount(nextRewardTypeRaw, nextDiscountRaw);
      if (!discountRes.ok) {
        res.status(400).json({ error: discountRes.error });
        return;
      }
      patch.rewardType = discountRes.rewardType;
      patch.discountValue = discountRes.discountValue;
    }

    if (body.applicablePackageIds !== undefined) {
      const pkgRes = sanitizeVoucherPackageIds(body.applicablePackageIds, settings.premiumPackages);
      if (!pkgRes.ok) {
        res.status(400).json({ error: pkgRes.error });
        return;
      }
      patch.applicablePackageIds = pkgRes.packageIds;
    }
    if (body.maxUses !== undefined) {
      const usesRes = sanitizeVoucherMaxUses(body.maxUses);
      if (!usesRes.ok) {
        res.status(400).json({ error: usesRes.error });
        return;
      }
      if (usesRes.maxUses < existing.usedCount) {
        res.status(400).json({
          error: `Kuota maksimal tidak boleh lebih kecil dari jumlah pengguna yang sudah menukar (${existing.usedCount}).`,
        });
        return;
      }
      patch.maxUses = usesRes.maxUses;
    }
    if (body.permanent === true || body.expiresAt === null) {
      patch.expiresAt = null;
    } else if (body.expiresAt !== undefined) {
      const expRes = sanitizeVoucherExpiresAt(body.expiresAt, false);
      if (!expRes.ok) {
        res.status(400).json({ error: expRes.error });
        return;
      }
      patch.expiresAt = expRes.expiresAt;
    }
    if (typeof body.active === 'boolean') {
      patch.active = body.active;
    }
    if (body.note !== undefined) {
      patch.note = sanitizeVoucherNote(body.note);
    }

    const updated = await updateVoucherRecord(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Voucher tidak ditemukan.' });
      return;
    }
    res.json({ voucher: toVoucherSummary(updated, settings.premiumPackages) });
  } catch (err) {
    console.error('Admin update voucher error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal memperbarui voucher.',
    });
  }
});

app.delete('/api/admin/vouchers/:id', requireAllowedOrigin, async (req, res) => {
  try {
    const admin = await requireAdminUser(req, res);
    if (!admin) return;
    const id = req.params['id'] || '';
    const ok = await deleteVoucherRecord(id);
    if (!ok) {
      res.status(404).json({ error: 'Voucher tidak ditemukan.' });
      return;
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin delete voucher error:', err);
    res.status(500).json({
      error: err instanceof D1ConfigError ? err.message : 'Gagal menghapus voucher.',
    });
  }
});

app.post('/api/vouchers/preview', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Silakan masuk akun terlebih dahulu untuk memeriksa voucher.' });
      return;
    }
    if (!checkVoucherRedeemRateLimit(`voucher_${user.id}`)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan voucher. Coba lagi dalam beberapa menit.' });
      return;
    }

    const body = (req.body || {}) as { code?: unknown; packageId?: unknown };
    const code = normalizeVoucherCode(body.code);
    if (!code) {
      res.status(400).json({ error: 'Masukkan kode voucher terlebih dahulu.' });
      return;
    }

    const [settings, voucher] = await Promise.all([
      getSiteSettings(),
      findVoucherByCode(code),
    ]);
    const alreadyRedeemed = voucher ? await hasUserRedeemedVoucher(voucher.id, user.id) : false;

    const evalRes = evaluateVoucherForRedemption({
      voucher,
      allPackages: settings.premiumPackages,
      requestedPackageId: typeof body.packageId === 'string' ? body.packageId : null,
      alreadyRedeemedByUser: alreadyRedeemed,
      requirePackageWhenMultiple: false,
    });
    if (!evalRes.ok) {
      res.status(evalRes.statusCode).json({ error: evalRes.error });
      return;
    }

    res.json({
      preview: buildVoucherPreview(
        evalRes.voucher,
        evalRes.eligiblePackages,
        evalRes.selectedPackage
      ),
    });
  } catch (err) {
    console.error('Preview voucher error:', err);
    res.status(500).json({ error: 'Gagal memeriksa kode voucher.' });
  }
});

app.post('/api/vouchers/redeem', requireAllowedOrigin, async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      res.status(401).json({ error: 'Silakan masuk akun terlebih dahulu untuk menukarkan voucher.' });
      return;
    }
    if (!checkVoucherRedeemRateLimit(`voucher_${user.id}`)) {
      res.status(429).json({ error: 'Terlalu banyak percobaan voucher. Coba lagi dalam beberapa menit.' });
      return;
    }

    const body = (req.body || {}) as { code?: unknown; packageId?: unknown };
    const code = normalizeVoucherCode(body.code);
    if (!code) {
      res.status(400).json({ error: 'Masukkan kode voucher terlebih dahulu.' });
      return;
    }

    const [settings, voucher] = await Promise.all([
      getSiteSettings(),
      findVoucherByCode(code),
    ]);
    const alreadyRedeemed = voucher ? await hasUserRedeemedVoucher(voucher.id, user.id) : false;

    const evalRes = evaluateVoucherForRedemption({
      voucher,
      allPackages: settings.premiumPackages,
      requestedPackageId: typeof body.packageId === 'string' ? body.packageId : null,
      alreadyRedeemedByUser: alreadyRedeemed,
      requirePackageWhenMultiple: true,
    });
    if (!evalRes.ok || !evalRes.selectedPackage) {
      res.status(evalRes.ok ? 400 : evalRes.statusCode).json({
        error: evalRes.ok
          ? 'Pilih paket tujuan terlebih dahulu untuk menukarkan voucher ini.'
          : evalRes.error,
      });
      return;
    }

    const selectedPkg = evalRes.selectedPackage;
    const rewardType = evalRes.voucher.rewardType;
    const discountValue = evalRes.voucher.discountValue;
    const pricing = calculateVoucherPriceBreakdown(
      selectedPkg.priceIdr,
      rewardType,
      discountValue
    );

    const claimed = await claimVoucherRedemptionAtomic({
      voucherId: evalRes.voucher.id,
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      packageId: selectedPkg.id,
      packageName: selectedPkg.name,
      durationValue: selectedPkg.durationValue,
      durationUnit: selectedPkg.durationUnit,
      rewardType,
      discountValue,
      originalPriceIdr: pricing.originalPriceIdr,
      discountAmountIdr: pricing.discountAmountIdr,
      finalPriceIdr: pricing.finalPriceIdr,
    });

    if (!claimed.ok) {
      res.status(claimed.statusCode).json({ error: claimed.error });
      return;
    }

    const durationLabel = formatDurationLabel(selectedPkg.durationValue, selectedPkg.durationUnit);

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

      const updatedUser = await updateUserSubscription(user.id, 'premium', nextExpiresAt);

      await createUserNotification(user.id, {
        title: 'Voucher Berhasil Ditukarkan',
        message: `Kode voucher ${evalRes.voucher.code} mengaktifkan ${selectedPkg.name} (${durationLabel}).`,
        tone: 'success',
        category: 'account',
      });

      res.json({
        ok: true,
        mode: 'free_package',
        message: `Voucher ${evalRes.voucher.code} berhasil ditukarkan! ${selectedPkg.name} (${durationLabel}) aktif.`,
        user: updatedUser ? toPublicUser(updatedUser) : toPublicUser(user),
      });
      return;
    }

    const rewardLabel = formatVoucherRewardLabel(rewardType, discountValue);
    await createUserNotification(user.id, {
      title: 'Voucher Diskon Diklaim',
      message: `Kode ${evalRes.voucher.code} (${rewardLabel}) diklaim untuk ${selectedPkg.name}. Total bayar: ${formatPriceIdr(pricing.finalPriceIdr)}.`,
      tone: 'success',
      category: 'account',
    });

    res.json({
      ok: true,
      mode: 'discount',
      message: `Kode diskon ${evalRes.voucher.code} (${rewardLabel}) berhasil diklaim! Total bayar menjadi ${formatPriceIdr(pricing.finalPriceIdr)}.`,
      user: toPublicUser(user),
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
        claimedAt: claimed.redemption.redeemedAt,
      },
    });
  } catch (err) {
    console.error('Redeem voucher error:', err);
    res.status(500).json({ error: 'Gagal menukarkan kode voucher.' });
  }
});

// ---------------------------------------------------------------------------
// WEBMASTER FILES (/ads.txt, /robots.txt, /sitemap.xml)
// ---------------------------------------------------------------------------

app.get('/ads.txt', async (_req, res) => {
  try {
    const settings = await getSiteSettings();
    const content = buildAdsTxtOutput(settings);
    res.type('text/plain; charset=utf-8').send(content);
  } catch {
    res.type('text/plain; charset=utf-8').send('');
  }
});

app.get('/robots.txt', async (req, res) => {
  try {
    const settings = await getSiteSettings();
    const fallbackOrigin = `${req.protocol}://${req.get('host') || 'gariskode.my.id'}`;
    res.type('text/plain; charset=utf-8').send(buildRobotsTxtOutput(settings, fallbackOrigin));
  } catch {
    res.type('text/plain; charset=utf-8').send('User-agent: *\nAllow: /\n');
  }
});

app.get('/sitemap.xml', async (req, res) => {
  try {
    const settings = await getSiteSettings();
    const fallbackOrigin = `${req.protocol}://${req.get('host') || 'gariskode.my.id'}`;
    res.type('application/xml; charset=utf-8').send(buildSitemapXmlOutput(settings, fallbackOrigin));
  } catch {
    res.status(500).type('text/plain').send('Failed to render sitemap');
  }
});

// ---------------------------------------------------------------------------
// VITE MIDDLEWARE (DEV) & STATIC DIST SERVING (PROD) ON PORT 3000
// ---------------------------------------------------------------------------

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  const httpServer = http.createServer(app);

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env['DISABLE_HMR'] === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    // Inject AdSense, Search Console, Analytics & SEO tags into index.html for crawlers & browsers
    app.use(async (req, res, next) => {
      if (
        req.method !== 'GET' ||
        req.path.startsWith('/api/') ||
        req.path.startsWith('/auth') ||
        req.path.startsWith('/@') ||
        req.path.startsWith('/src') ||
        req.path.startsWith('/node_modules') ||
        req.path.includes('.')
      ) {
        next();
        return;
      }

      const accept = req.headers.accept || '';
      if (!accept.includes('text/html') && accept !== '*/*') {
        next();
        return;
      }

      try {
        const indexPath = path.resolve('index.html');
        const template = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const settings = await getSiteSettings();
        const html = applySiteSettingsToHtml(transformed, settings);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath, { index: false }));
    app.get(/.*/, async (_req, res) => {
      try {
        const template = fs.readFileSync(path.join(distPath, 'index.html'), 'utf8');
        const settings = await getSiteSettings();
        const html = applySiteSettingsToHtml(template, settings);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(html);
      } catch {
        res.sendFile(path.join(distPath, 'index.html'));
      }
    });
  }

  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`GarisKode server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
