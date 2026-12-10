import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_BARCODE_CONFIG } from '../data/barcodePresets';
import type { AuthUser, BarcodeConfig, FeatureKey, SavedBarcodeItem } from '../types/barcode';
import { parseApiJson } from '../utils/apiClient';

const STORAGE_KEY = 'gariskode_saved_history_v1';

const INITIAL_EXAMPLES: SavedBarcodeItem[] = [
  {
    id: 'seed-qr-1',
    label: 'Menu Digital Kedai Kopi',
    createdAt: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    config: {
      ...DEFAULT_BARCODE_CONFIG,
      value: 'https://gariskode.my.id/menu/kopi-nusantara',
      format: 'QRCODE',
      lineColor: '#14532D',
      background: '#F7FBF8',
      transparentBg: false,
      textColor: '#14532D',
      syncTextColor: true,
      margin: 18,
      displayValue: true,
      text: 'Pindai Menu Digital',
      fontSize: 14,
      textMargin: 8,
      qrSize: 240,
      qrErrorCorrection: 'M',
      qrModuleStyle: 'rounded',
      qrEyeColor: '#14532D',
      syncQrEyeColor: true,
    },
  },
  {
    id: 'seed-1',
    label: 'Kemasan Kopi Arabika 250g',
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
    config: {
      ...DEFAULT_BARCODE_CONFIG,
      value: '8992761135015',
      format: 'EAN13',
      lineColor: '#292524',
      background: '#EAE0D0',
      transparentBg: false,
      textColor: '#292524',
      syncTextColor: true,
      width: 2,
      height: 88,
      margin: 16,
      displayValue: true,
      text: '',
      fontSize: 15,
      textMargin: 6,
      textAlign: 'center',
      textPosition: 'bottom',
      fontFamily: 'JetBrains Mono',
      fontBold: false,
    },
  },
  {
    id: 'seed-2',
    label: 'Resi Gudang Utama Jakarta',
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 26).toISOString(),
    config: {
      ...DEFAULT_BARCODE_CONFIG,
      value: 'INV-JKT-09421',
      format: 'CODE128',
      lineColor: '#1D4ED8',
      background: '#FFFFFF',
      transparentBg: false,
      textColor: '#1E3A8A',
      syncTextColor: false,
      width: 2,
      height: 92,
      margin: 18,
      displayValue: true,
      text: '',
      fontSize: 14,
      textMargin: 6,
      textAlign: 'center',
      textPosition: 'bottom',
      fontFamily: 'JetBrains Mono',
      fontBold: true,
    },
  },
];

function loadFromStorage(): SavedBarcodeItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_EXAMPLES;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return INITIAL_EXAMPLES;
    return parsed.map((item) => ({
      ...item,
      config: { ...DEFAULT_BARCODE_CONFIG, ...item.config },
    }));
  } catch {
    return INITIAL_EXAMPLES;
  }
}

export function useBarcodeHistory(
  user: AuthUser | null = null,
  onPremiumRequired?: (featureKey: FeatureKey) => void
) {
  const [guestItems, setGuestItems] = useState<SavedBarcodeItem[]>(() => loadFromStorage());
  const [accountItems, setAccountItems] = useState<SavedBarcodeItem[] | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(guestItems));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }, [guestItems]);

  useEffect(() => {
    if (!user) {
      setAccountItems(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/user-data/history', { credentials: 'include' });
        if (!res.ok) return;
        const data = await parseApiJson<{ items?: SavedBarcodeItem[] }>(res);
        if (!cancelled && Array.isArray(data.items)) {
          setAccountItems(
            data.items.map((item) => ({
              ...item,
              config: { ...DEFAULT_BARCODE_CONFIG, ...item.config },
            }))
          );
        }
      } catch {
        // Fallback silently to local items
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user]);

  const items = user && accountItems !== null ? accountItems : guestItems;

  const saveItem = useCallback(
    (config: BarcodeConfig, customLabel?: string) => {
      const label = customLabel?.trim() || `${config.format} — ${config.value}`;
      const newItem: SavedBarcodeItem = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        label,
        createdAt: new Date().toISOString(),
        config: { ...config },
      };

      if (user) {
        setAccountItems((prev) => [newItem, ...(prev ?? [])]);
        void fetch('/api/user-data/history', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newItem),
        })
          .then(async (res) => {
            if (res.status === 403) {
              const data = await parseApiJson<{ code?: string }>(res);
              if (data.code === 'PREMIUM_REQUIRED') {
                setAccountItems((prev) =>
                  (prev ?? []).filter((entry) => entry.id !== newItem.id)
                );
                onPremiumRequired?.('cloud_history');
              }
            }
          })
          .catch(() => {
            // Keep silent on transient offline write
          });
      } else {
        setGuestItems((prev) => [newItem, ...prev]);
      }
      return newItem;
    },
    [onPremiumRequired, user]
  );

  const removeItem = useCallback(
    (id: string) => {
      if (user) {
        setAccountItems((prev) => (prev ?? []).filter((item) => item.id !== id));
        void fetch(`/api/user-data/history/${encodeURIComponent(id)}`, {
          method: 'DELETE',
          credentials: 'include',
        });
      } else {
        setGuestItems((prev) => prev.filter((item) => item.id !== id));
      }
    },
    [user]
  );

  const clearAll = useCallback(() => {
    if (user) {
      setAccountItems([]);
      void fetch('/api/user-data/history', {
        method: 'DELETE',
        credentials: 'include',
      });
    } else {
      setGuestItems([]);
    }
  }, [user]);

  return { items, saveItem, removeItem, clearAll };
}
