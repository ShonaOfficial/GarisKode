import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface StoredUserRecord {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  provider: 'email' | 'google';
  googleSub: string | null;
  passwordHash: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicUserProfile {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  provider: 'email' | 'google';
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
  targetUrl: string;
  note: string;
  active: boolean;
  scanCount: number;
  createdAt: string;
  updatedAt: string;
  lastScannedAt: string | null;
}

interface LocalStoreSchema {
  users: StoredUserRecord[];
  notifications: StoredNotificationRecord[];
  savedBarcodes: StoredBarcodeRecord[];
  dynamicLinks: StoredDynamicLinkRecord[];
}

const DATA_DIR = path.resolve('.data');
const LOCAL_STORE_PATH = path.join(DATA_DIR, 'gariskode_store.json');

interface D1Config {
  accountId: string;
  apiToken: string;
  databaseId: string;
}

function getD1Config(): D1Config | null {
  const accountId = (process.env['CLOUDFLARE_ACCOUNT_ID'] || '').trim();
  const apiToken = (process.env['CLOUDFLARE_API_TOKEN'] || '').trim();
  const databaseId = (process.env['CLOUDFLARE_D1_DATABASE_ID'] || '').trim();
  if (!accountId || !apiToken || !databaseId) return null;
  return { accountId, apiToken, databaseId };
}

export function isCloudflareD1Configured(): boolean {
  return getD1Config() !== null;
}

export function toPublicUser(user: StoredUserRecord): PublicUserProfile {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl,
    provider: user.provider,
    createdAt: user.createdAt,
  };
}

let d1SchemaPromise: Promise<void> | null = null;

async function executeD1Query<T = Record<string, unknown>>(
  sql: string,
  params: (string | number | null)[] = []
): Promise<T[]> {
  const cfg = getD1Config();
  if (!cfg) {
    throw new Error('Cloudflare D1 is not configured.');
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    cfg.accountId
  )}/d1/database/${encodeURIComponent(cfg.databaseId)}/query`;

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
          created_at TEXT NOT NULL,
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
          target_url TEXT NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          active INTEGER NOT NULL DEFAULT 1,
          scan_count INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          last_scanned_at TEXT,
          UNIQUE(user_id, slug)
        )
      `);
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
      return { users: [], notifications: [], savedBarcodes: [], dynamicLinks: [] };
    }
    const raw = fs.readFileSync(LOCAL_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<LocalStoreSchema>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : [],
      savedBarcodes: Array.isArray(parsed.savedBarcodes) ? parsed.savedBarcodes : [],
      dynamicLinks: Array.isArray(parsed.dynamicLinks) ? parsed.dynamicLinks : [],
    };
  } catch {
    return { users: [], notifications: [], savedBarcodes: [], dynamicLinks: [] };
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
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function findUserByEmail(email: string): Promise<StoredUserRecord | null> {
  const cleanEmail = email.trim().toLowerCase();
  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    const rows = await executeD1Query<D1UserRow>(
      'SELECT id, email, name, avatar_url, provider, google_sub, password_hash, created_at, updated_at FROM users WHERE email = ? LIMIT 1',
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
      'SELECT id, email, name, avatar_url, provider, google_sub, password_hash, created_at, updated_at FROM users WHERE id = ? LIMIT 1',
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
      'SELECT id, email, name, avatar_url, provider, google_sub, password_hash, created_at, updated_at FROM users WHERE google_sub = ? LIMIT 1',
      [googleSub]
    );
    return rows[0] ? mapD1User(rows[0]) : null;
  }
  const store = readLocalStore();
  return store.users.find((u) => u.googleSub === googleSub) ?? null;
}

export async function createEmailUser(input: {
  name: string;
  email: string;
  passwordHash: string;
}): Promise<StoredUserRecord> {
  const now = new Date().toISOString();
  const record: StoredUserRecord = {
    id: `usr_${crypto.randomUUID()}`,
    email: input.email.trim().toLowerCase(),
    name: input.name.trim(),
    avatarUrl: null,
    provider: 'email',
    googleSub: null,
    passwordHash: input.passwordHash,
    createdAt: now,
    updatedAt: now,
  };

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      `INSERT INTO users (id, email, name, avatar_url, provider, google_sub, password_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        record.email,
        record.name,
        record.avatarUrl,
        record.provider,
        record.googleSub,
        record.passwordHash,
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

  const existingBySub = await findUserByGoogleSub(input.googleSub);
  const existingByEmail = existingBySub ?? (await findUserByEmail(cleanEmail));

  if (existingByEmail) {
    const updated: StoredUserRecord = {
      ...existingByEmail,
      name: input.name.trim() || existingByEmail.name,
      avatarUrl: input.avatarUrl ?? existingByEmail.avatarUrl,
      googleSub: input.googleSub,
      provider: existingByEmail.provider === 'email' && existingByEmail.passwordHash ? 'email' : 'google',
      updatedAt: now,
    };

    if (isCloudflareD1Configured()) {
      await ensureD1Schema();
      await executeD1Query(
        `UPDATE users SET name = ?, avatar_url = ?, google_sub = ?, updated_at = ? WHERE id = ?`,
        [updated.name, updated.avatarUrl, updated.googleSub, updated.updatedAt, updated.id]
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
    createdAt: now,
    updatedAt: now,
  };

  if (isCloudflareD1Configured()) {
    await ensureD1Schema();
    await executeD1Query(
      `INSERT INTO users (id, email, name, avatar_url, provider, google_sub, password_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        created.id,
        created.email,
        created.name,
        created.avatarUrl,
        created.provider,
        created.googleSub,
        created.passwordHash,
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
