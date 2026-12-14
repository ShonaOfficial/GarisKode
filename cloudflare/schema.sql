-- Cloudflare D1 Schema for GarisKode
-- Jalankan dengan: wrangler d1 execute gariskode-db --file=./cloudflare/schema.sql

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
);

CREATE TABLE IF NOT EXISTS site_settings (
  id TEXT PRIMARY KEY,
  settings_json TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  email TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_password_resets_email_created
  ON password_resets(email, created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  tone TEXT NOT NULL DEFAULT 'info',
  category TEXT NOT NULL DEFAULT 'system',
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON notifications(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS saved_barcodes (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  label TEXT NOT NULL,
  config_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_saved_barcodes_user_created
  ON saved_barcodes(user_id, created_at DESC);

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
);

CREATE INDEX IF NOT EXISTS idx_dynamic_links_user_updated
  ON dynamic_links(user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_dynamic_links_slug
  ON dynamic_links(slug);

CREATE TABLE IF NOT EXISTS dynamic_link_events (
  id TEXT PRIMARY KEY,
  link_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  device_type TEXT NOT NULL DEFAULT 'desktop',
  os TEXT NOT NULL DEFAULT 'Lainnya',
  browser TEXT NOT NULL DEFAULT 'Lainnya',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_dynamic_events_link_created
  ON dynamic_link_events(link_id, created_at DESC);

CREATE TABLE IF NOT EXISTS pdf_files (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/pdf',
  size_bytes INTEGER NOT NULL,
  chunk_count INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS pdf_file_chunks (
  file_id TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  data_base64 TEXT NOT NULL,
  PRIMARY KEY (file_id, chunk_index)
);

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
);

CREATE INDEX IF NOT EXISTS idx_api_keys_user_created
  ON api_keys(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_api_keys_hash
  ON api_keys(key_hash);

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
);

CREATE INDEX IF NOT EXISTS idx_vouchers_code
  ON vouchers(code);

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
);

CREATE INDEX IF NOT EXISTS idx_voucher_redemptions_voucher
  ON voucher_redemptions(voucher_id, redeemed_at DESC);
