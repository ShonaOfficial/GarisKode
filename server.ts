import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import nodemailer from 'nodemailer';
import { createServer as createViteServer } from 'vite';
import {
  D1ConfigError,
  canUserClaimFirstAdmin,
  clearUserBarcodes,
  clearUserNotifications,
  countAdminUsers,
  createEmailUser,
  createPasswordResetRecord,
  createUserNotification,
  deleteUserBarcode,
  findUserByEmail,
  findUserById,
  getSiteSettings,
  isCloudflareD1Configured,
  isEnvPinnedAdmin,
  listAllUsers,
  listUserNotifications,
  listUserSavedBarcodes,
  markAllUserNotificationsRead,
  markUserNotificationRead,
  resolveEffectiveRole,
  saveSiteSettings,
  saveUserBarcode,
  toPublicUser,
  updateUserName,
  updateUserPasswordHash,
  updateUserRole,
  updateUserSubscription,
  upsertGoogleUser,
  verifyAndConsumePasswordReset,
} from './server/cloudflareStore.ts';
import {
  calculatePremiumExpirationIso,
  clampDurationValue,
  formatDurationLabel,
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
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    // Inject AdSense, Search Console, Analytics & SEO tags into index.html for crawlers & browsers
    app.use(async (req, res, next) => {
      if (
        req.method !== 'GET' ||
        req.path.startsWith('/api') ||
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

  app.listen(port, '0.0.0.0', () => {
    console.log(`GarisKode server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
