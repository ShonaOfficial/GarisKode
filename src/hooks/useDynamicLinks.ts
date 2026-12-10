import { useCallback, useEffect, useState } from 'react';
import type { DynamicQrLink } from '../types/barcode';

const STORAGE_KEY = 'gariskode_dynamic_links_v1';

const INITIAL_DYNAMIC_LINKS: DynamicQrLink[] = [
  {
    id: 'dyn-seed-1',
    slug: 'menu-kopi',
    title: 'Menu Digital Kedai Kopi',
    targetUrl: 'https://gariskode.my.id/menu/kopi-nusantara',
    note: 'Tujuan tautan ini bisa diubah sewaktu-waktu tanpa mencetak ulang QR Code.',
    active: true,
    scanCount: 14,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 48).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
    lastScannedAt: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
  },
  {
    id: 'dyn-seed-2',
    slug: 'promo-toko',
    title: 'Katalog Promo Musiman',
    targetUrl: 'https://gariskode.my.id/promo/akhir-tahun',
    note: 'Arahkan ke halaman promo baru setiap bulan memakai QR stiker yang sama.',
    active: true,
    scanCount: 7,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 72).toISOString(),
    updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 6).toISOString(),
    lastScannedAt: null,
  },
];

export function sanitizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
}

export function generateRandomSlug(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let suffix = '';
  for (let i = 0; i < 5; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `gk-${suffix}`;
}

function loadDynamicLinks(): DynamicQrLink[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_DYNAMIC_LINKS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return INITIAL_DYNAMIC_LINKS;
    return parsed;
  } catch {
    return INITIAL_DYNAMIC_LINKS;
  }
}

export function useDynamicLinks() {
  const [links, setLinks] = useState<DynamicQrLink[]>(() => loadDynamicLinks());

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(links));
    } catch {
      // Ignore storage quota error
    }
  }, [links]);

  const getBySlug = useCallback(
    (slug: string): DynamicQrLink | undefined => {
      const clean = sanitizeSlug(slug);
      return links.find((item) => item.slug.toLowerCase() === clean);
    },
    [links]
  );

  const upsertLink = useCallback(
    (payload: {
      slug: string;
      title: string;
      targetUrl: string;
      note?: string;
      active?: boolean;
    }): DynamicQrLink => {
      const cleanSlug = sanitizeSlug(payload.slug) || generateRandomSlug();
      const now = new Date().toISOString();
      let savedRecord: DynamicQrLink = {
        id: `dyn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        slug: cleanSlug,
        title: payload.title.trim() || `Tautan ${cleanSlug}`,
        targetUrl: payload.targetUrl.trim() || 'https://gariskode.my.id',
        note: payload.note?.trim() || '',
        active: payload.active ?? true,
        scanCount: 0,
        createdAt: now,
        updatedAt: now,
        lastScannedAt: null,
      };

      setLinks((prev) => {
        const idx = prev.findIndex((item) => item.slug.toLowerCase() === cleanSlug);
        if (idx >= 0) {
          const existing = prev[idx];
          savedRecord = {
            ...existing,
            title: payload.title.trim() || existing.title,
            targetUrl: payload.targetUrl.trim() || existing.targetUrl,
            note: payload.note !== undefined ? payload.note.trim() : existing.note,
            active: payload.active ?? existing.active,
            updatedAt: now,
          };
          const next = [...prev];
          next[idx] = savedRecord;
          return next;
        }
        return [savedRecord, ...prev];
      });

      return savedRecord;
    },
    []
  );

  const toggleActive = useCallback((slug: string) => {
    const clean = sanitizeSlug(slug);
    setLinks((prev) =>
      prev.map((item) =>
        item.slug === clean
          ? { ...item, active: !item.active, updatedAt: new Date().toISOString() }
          : item
      )
    );
  }, []);

  const recordScanBySlug = useCallback((slug: string): DynamicQrLink | null => {
    const clean = sanitizeSlug(slug);
    let matched: DynamicQrLink | null = null;
    const now = new Date().toISOString();

    setLinks((prev) =>
      prev.map((item) => {
        if (item.slug.toLowerCase() === clean) {
          const updated: DynamicQrLink = {
            ...item,
            scanCount: item.scanCount + 1,
            lastScannedAt: now,
          };
          matched = updated;
          return updated;
        }
        return item;
      })
    );

    return matched;
  }, []);

  const removeLink = useCallback((id: string) => {
    setLinks((prev) => prev.filter((item) => item.id !== id));
  }, []);

  return {
    links,
    getBySlug,
    upsertLink,
    toggleActive,
    recordScanBySlug,
    removeLink,
  };
}
