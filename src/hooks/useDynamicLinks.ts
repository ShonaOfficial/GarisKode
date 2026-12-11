import { useCallback, useEffect, useState } from 'react';
import type {
  AuthUser,
  DynamicBioPageData,
  DynamicQrAnalyticsReport,
  DynamicQrContentType,
  DynamicQrCreatorStats,
  DynamicQrLink,
  FeatureKey,
  PublicDynamicQrResolution,
} from '../types/barcode';
import { parseApiJson } from '../utils/apiClient';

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

export interface UpsertDynamicLinkPayload {
  slug: string;
  title: string;
  contentType: DynamicQrContentType;
  targetUrl: string;
  pdfFileId?: string | null;
  pdfFileName?: string | null;
  pdfFileSize?: number | null;
  bioPage?: DynamicBioPageData | null;
  password?: string;
  clearPassword?: boolean;
  expiresAt?: string | null;
  maxScans?: number | null;
  note?: string;
  active?: boolean;
}

export function useDynamicLinks(
  user: AuthUser | null,
  onRequirePremium?: (key: FeatureKey) => void
) {
  const [links, setLinks] = useState<DynamicQrLink[]>([]);
  const [loading, setLoading] = useState(false);

  const refreshLinks = useCallback(async () => {
    if (!user) {
      setLinks([]);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/dynamic-links', { credentials: 'include' });
      if (!res.ok) {
        setLinks([]);
        return;
      }
      const data = await parseApiJson<{ items?: DynamicQrLink[] }>(res);
      setLinks(Array.isArray(data.items) ? data.items : []);
    } catch {
      // Keep existing state on transient network failure
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setLinks([]);
      return;
    }
    void refreshLinks();
  }, [user, refreshLinks]);

  const getBySlug = useCallback(
    (slug: string): DynamicQrLink | undefined => {
      const clean = sanitizeSlug(slug);
      return links.find((item) => item.slug.toLowerCase() === clean);
    },
    [links]
  );

  const upsertLink = useCallback(
    async (payload: UpsertDynamicLinkPayload): Promise<DynamicQrLink> => {
      const res = await fetch('/api/dynamic-links', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseApiJson<{
        item?: DynamicQrLink;
        error?: string;
        code?: string;
      }>(res);

      if (res.status === 403 && data.code === 'PREMIUM_REQUIRED') {
        onRequirePremium?.('studio_qr_dynamic');
        throw new Error(data.error || 'Fitur QR Dinamis khusus pengguna Premium.');
      }
      if (!res.ok || !data.item) {
        throw new Error(data.error || 'Gagal menyimpan QR Dinamis.');
      }

      const saved = data.item;
      setLinks((prev) => {
        const idx = prev.findIndex((item) => item.id === saved.id || item.slug === saved.slug);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = saved;
          return next;
        }
        return [saved, ...prev];
      });
      return saved;
    },
    [onRequirePremium]
  );

  const toggleActive = useCallback(async (slug: string): Promise<DynamicQrLink> => {
    const clean = sanitizeSlug(slug);
    const res = await fetch(`/api/dynamic-links/${encodeURIComponent(clean)}/toggle`, {
      method: 'PATCH',
      credentials: 'include',
    });
    const data = await parseApiJson<{ item?: DynamicQrLink; error?: string }>(res);
    if (!res.ok || !data.item) {
      throw new Error(data.error || 'Gagal mengubah status QR Dinamis.');
    }
    const updated = data.item;
    setLinks((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    return updated;
  }, []);

  const removeLink = useCallback(async (id: string): Promise<void> => {
    const res = await fetch(`/api/dynamic-links/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    const data = await parseApiJson<{ ok?: boolean; error?: string }>(res);
    if (!res.ok) {
      throw new Error(data.error || 'Gagal menghapus QR Dinamis.');
    }
    setLinks((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const resolvePublicLink = useCallback(
    async (slug: string): Promise<PublicDynamicQrResolution | null> => {
      const clean = sanitizeSlug(slug);
      if (!clean) return null;
      try {
        const res = await fetch(`/api/dynamic-links/public/${encodeURIComponent(clean)}`, {
          credentials: 'include',
        });
        if (!res.ok) return null;
        const data = await parseApiJson<{ link?: PublicDynamicQrResolution }>(res);
        return data.link ?? null;
      } catch {
        return null;
      }
    },
    []
  );

  const unlockPublicLink = useCallback(
    async (slug: string, password: string): Promise<PublicDynamicQrResolution> => {
      const clean = sanitizeSlug(slug);
      const res = await fetch(`/api/dynamic-links/public/${encodeURIComponent(clean)}/unlock`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = await parseApiJson<{ link?: PublicDynamicQrResolution; error?: string }>(res);
      if (!res.ok || !data.link) {
        throw new Error(data.error || 'PIN / kata sandi salah.');
      }
      return data.link;
    },
    []
  );

  const trackPublicEvent = useCallback(
    async (
      slug: string,
      event: 'scan' | 'view'
    ): Promise<DynamicQrCreatorStats | null> => {
      const clean = sanitizeSlug(slug);
      if (!clean) return null;
      try {
        const res = await fetch(`/api/dynamic-links/public/${encodeURIComponent(clean)}/track`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ event }),
        });
        if (!res.ok) return null;
        const data = await parseApiJson<{
          ok?: boolean;
          stats?: DynamicQrCreatorStats;
        }>(res);

        if (data.stats) {
          const freshStats = data.stats;
          setLinks((prev) =>
            prev.map((item) =>
              item.slug.toLowerCase() === clean
                ? {
                    ...item,
                    scanCount: freshStats.scanCount,
                    viewCount: freshStats.viewCount,
                    lastScannedAt: freshStats.lastScannedAt,
                    lastViewedAt: freshStats.lastViewedAt,
                  }
                : item
            )
          );
          return freshStats;
        }
        return null;
      } catch {
        return null;
      }
    },
    []
  );

  const fetchLinkAnalytics = useCallback(
    async (linkId: string, days: 7 | 30 = 30): Promise<DynamicQrAnalyticsReport> => {
      const res = await fetch(
        `/api/dynamic-links/${encodeURIComponent(linkId)}/analytics?days=${days}`,
        { credentials: 'include' }
      );
      const data = await parseApiJson<{ report?: DynamicQrAnalyticsReport; error?: string }>(res);
      if (!res.ok || !data.report) {
        throw new Error(data.error || 'Gagal memuat laporan analitik QR Dinamis.');
      }
      return data.report;
    },
    []
  );

  return {
    links,
    loading,
    refreshLinks,
    getBySlug,
    upsertLink,
    toggleActive,
    removeLink,
    resolvePublicLink,
    unlockPublicLink,
    trackPublicEvent,
    fetchLinkAnalytics,
  };
}
