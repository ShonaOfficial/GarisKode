import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  clearUserBarcodes,
  clearUserNotifications,
  createEmailUser,
  createUserNotification,
  deleteUserBarcode,
  findUserByEmail,
  findUserById,
  isCloudflareD1Configured,
  listUserNotifications,
  listUserSavedBarcodes,
  markAllUserNotificationsRead,
  markUserNotificationRead,
  saveUserBarcode,
  toPublicUser,
  updateUserName,
  upsertGoogleUser,
} from './server/cloudflareStore.ts';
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
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string | null): boolean {
  if (!storedHash) return false;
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

function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    (process.env['GOOGLE_CLIENT_ID'] || '').trim() &&
      (process.env['GOOGLE_CLIENT_SECRET'] || '').trim()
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

// ---------------------------------------------------------------------------
// AUTH & ACCOUNT ENDPOINTS (Cloudflare D1 / Local Server Store)
// ---------------------------------------------------------------------------

app.get('/api/auth/me', async (req, res) => {
  try {
    const user = await resolveAuthenticatedUser(req);
    res.json({
      authenticated: Boolean(user),
      user: user ? toPublicUser(user) : null,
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
      storageMode: isCloudflareD1Configured() ? 'cloudflare-d1' : 'local-server',
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Gagal membuat akun baru.' });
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
      storageMode: isCloudflareD1Configured() ? 'cloudflare-d1' : 'local-server',
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Gagal memproses login.' });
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
    res.status(500).json({ error: 'Gagal memperbarui profil.' });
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
  const clientId = (process.env['GOOGLE_CLIENT_ID'] || '').trim();
  const clientSecret = (process.env['GOOGLE_CLIENT_SECRET'] || '').trim();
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
    const clientId = (process.env['GOOGLE_CLIENT_ID'] || '').trim();
    const clientSecret = (process.env['GOOGLE_CLIENT_SECRET'] || '').trim();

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
// VITE MIDDLEWARE (DEV) & STATIC DIST SERVING (PROD) ON PORT 3000
// ---------------------------------------------------------------------------

async function startServer() {
  const port = Number(process.env['PORT'] || 3000);
  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve('dist');
    app.use(express.static(distPath));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`GarisKode server listening on http://0.0.0.0:${port}`);
  });
}

startServer();
