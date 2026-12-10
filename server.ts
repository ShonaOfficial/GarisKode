import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  D1ConfigError,
  canUserClaimFirstAdmin,
  clearUserBarcodes,
  clearUserNotifications,
  countAdminUsers,
  createEmailUser,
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
  updateUserRole,
  upsertGoogleUser,
} from './server/cloudflareStore.ts';
import {
  applySiteSettingsToHtml,
  buildAdsTxtOutput,
  buildRobotsTxtOutput,
  buildSitemapXmlOutput,
  toPublicSiteConfig,
  validateAndNormalizeSiteSettings,
} from './server/siteSettingsHelpers.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  createUserSession,
  deleteUserSession,
  getRedirectUri,
  getSessionUserId,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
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
    res.json({
      authenticated: Boolean(user),
      user: user ? toPublicUser(user) : null,
      canClaimAdmin,
      storageMode: isCloudflareD1Configured() ? 'cloudflare-d1' : 'local-server',
      googleOAuthConfigured: isGoogleOAuthConfigured(),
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
  res.json({ ok: true });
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
      name?: string;
      picture?: string;
    };

    if (!userInfoResp.ok || !googleProfile.sub || !googleProfile.email) {
      throw new Error('Gagal membaca profil akun Google');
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
