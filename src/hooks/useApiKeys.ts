import { useCallback, useEffect, useState } from 'react';
import type { AuthUser } from '../types/barcode';
import { parseApiJson } from '../utils/apiClient';

export interface UserApiKeyItem {
  id: string;
  name: string;
  keyPrefix: string;
  canReveal?: boolean;
  requestCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

export interface ApiKeyLimits {
  apiEnabled: boolean;
  apiPublicEnabled: boolean;
  apiAllowKeyCreation: boolean;
  maxActiveKeys: number;
  publicPerMin: number;
  userPerMin: number;
  premiumPerMin: number;
  currentTierPerMin: number;
  currentTier: 'user' | 'premium';
}

const DEFAULT_LIMITS: ApiKeyLimits = {
  apiEnabled: true,
  apiPublicEnabled: true,
  apiAllowKeyCreation: true,
  maxActiveKeys: 5,
  publicPerMin: 60,
  userPerMin: 300,
  premiumPerMin: 1000,
  currentTierPerMin: 300,
  currentTier: 'user',
};

export function useApiKeys(user: AuthUser | null) {
  const [keys, setKeys] = useState<UserApiKeyItem[]>([]);
  const [limits, setLimits] = useState<ApiKeyLimits>(DEFAULT_LIMITS);
  const [loading, setLoading] = useState(false);

  const refreshKeys = useCallback(async () => {
    if (!user) {
      setKeys([]);
      setLimits(DEFAULT_LIMITS);
      return;
    }
    setLoading(true);
    try {
      const resp = await fetch('/api/api-keys', { credentials: 'include' });
      if (!resp.ok) {
        setKeys([]);
        return;
      }
      const data = await parseApiJson<{
        keys?: UserApiKeyItem[];
        limits?: ApiKeyLimits;
      }>(resp);
      setKeys(Array.isArray(data.keys) ? data.keys : []);
      if (data.limits) {
        setLimits(data.limits);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refreshKeys();
  }, [refreshKeys]);

  const createKey = useCallback(
    async (
      name: string
    ): Promise<{ ok: boolean; secretKey?: string; key?: UserApiKeyItem; error?: string }> => {
      if (!user) {
        return { ok: false, error: 'Silakan masuk akun terlebih dahulu untuk membuat API Key.' };
      }
      try {
        const resp = await fetch('/api/api-keys', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name }),
        });
        const data = await parseApiJson<{
          key?: UserApiKeyItem;
          secretKey?: string;
          error?: string;
        }>(resp);
        if (!resp.ok || !data.key || !data.secretKey) {
          return { ok: false, error: data.error || 'Gagal membuat API Key.' };
        }
        setKeys((prev) => [data.key!, ...prev]);
        return { ok: true, key: data.key, secretKey: data.secretKey };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal menghubungi server. Coba lagi.',
        };
      }
    },
    [user]
  );

  const revokeKey = useCallback(
    async (id: string): Promise<{ ok: boolean; error?: string }> => {
      if (!user) {
        return { ok: false, error: 'Autentikasi diperlukan.' };
      }
      try {
        const resp = await fetch(`/api/api-keys/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'include',
        });
        const data = await parseApiJson<{ error?: string }>(resp);
        if (!resp.ok) {
          return { ok: false, error: data.error || 'Gagal mencabut API Key.' };
        }
        setKeys((prev) => prev.filter((item) => item.id !== id));
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal menghubungi server. Coba lagi.',
        };
      }
    },
    [user]
  );

  const revealKey = useCallback(
    async (id: string): Promise<{ ok: boolean; secretKey?: string; error?: string }> => {
      if (!user) {
        return { ok: false, error: 'Silakan masuk akun terlebih dahulu untuk melihat API Key.' };
      }
      try {
        const resp = await fetch(`/api/api-keys/${encodeURIComponent(id)}/reveal`, {
          method: 'POST',
          credentials: 'include',
        });
        const data = await parseApiJson<{ secretKey?: string; error?: string }>(resp);
        if (!resp.ok || !data.secretKey) {
          return { ok: false, error: data.error || 'Gagal membuka API Key.' };
        }
        return { ok: true, secretKey: data.secretKey };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Gagal menghubungi server. Coba lagi.',
        };
      }
    },
    [user]
  );

  return {
    keys,
    limits,
    loading,
    refreshKeys,
    createKey,
    revokeKey,
    revealKey,
  };
}
