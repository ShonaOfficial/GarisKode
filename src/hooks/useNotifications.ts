import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppNotification, AuthUser } from '../types/barcode';
import { parseApiJson } from '../utils/apiClient';

const STORAGE_KEY = 'gariskode_notifications_v1';

const INITIAL_NOTIFICATIONS: AppNotification[] = [
  {
    id: 'ntf-welcome-1',
    title: 'Selamat Datang di GarisKode Studio',
    message: 'Buat barcode 1D & QR Code presisi dengan ekspor PNG, SVG, ZIP, dan cetak stiker PDF A4.',
    tone: 'info',
    category: 'system',
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
  },
  {
    id: 'ntf-tip-1',
    title: 'Uji Pindai & Kloning QR 100%',
    message: 'Gunakan tab Pindai untuk menguji keterbacaan desain atau mengkloning QR Code menjadi vektor.',
    tone: 'success',
    category: 'scanner',
    read: false,
    createdAt: new Date(Date.now() - 1000 * 60 * 3).toISOString(),
  },
];

function loadGuestNotifications(): AppNotification[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_NOTIFICATIONS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return INITIAL_NOTIFICATIONS;
    return parsed;
  } catch {
    return INITIAL_NOTIFICATIONS;
  }
}

export function useNotifications(user: AuthUser | null) {
  const [guestItems, setGuestItems] = useState<AppNotification[]>(() =>
    loadGuestNotifications()
  );
  const [accountItems, setAccountItems] = useState<AppNotification[]>([]);
  const lastDedupRef = useRef<{ msg: string; ts: number }>({ msg: '', ts: 0 });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(guestItems));
    } catch {
      // Ignore quota errors
    }
  }, [guestItems]);

  const fetchAccountNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await fetch('/api/notifications', { credentials: 'include' });
      if (!res.ok) return;
      const data = await parseApiJson<{ items?: AppNotification[] }>(res);
      if (Array.isArray(data.items)) {
        setAccountItems(data.items);
      }
    } catch {
      // Ignore transient fetch errors
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      void fetchAccountNotifications();
    } else {
      setAccountItems([]);
    }
  }, [user, fetchAccountNotifications]);

  const notifications = user ? accountItems : guestItems;

  const unreadCount = useMemo(
    () => notifications.filter((item) => !item.read).length,
    [notifications]
  );

  const addNotification = useCallback(
    async (input: {
      title: string;
      message: string;
      tone?: 'success' | 'error' | 'info';
      category?: AppNotification['category'];
    }) => {
      const nowMs = Date.now();
      const dedupKey = `${input.title}|${input.message}`;
      if (
        lastDedupRef.current.msg === dedupKey &&
        nowMs - lastDedupRef.current.ts < 900
      ) {
        return;
      }
      lastDedupRef.current = { msg: dedupKey, ts: nowMs };

      const tone = input.tone ?? 'info';
      const category = input.category ?? 'system';

      if (user) {
        const optimistic: AppNotification = {
          id: `tmp-${nowMs}`,
          title: input.title,
          message: input.message,
          tone,
          category,
          read: false,
          createdAt: new Date(nowMs).toISOString(),
        };
        setAccountItems((prev) => [optimistic, ...prev].slice(0, 40));

        try {
          const res = await fetch('/api/notifications', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: input.title,
              message: input.message,
              tone,
              category,
            }),
          });
          if (res.ok) {
            const data = await parseApiJson<{ item?: AppNotification }>(res);
            if (data.item) {
              setAccountItems((prev) =>
                prev.map((n) => (n.id === optimistic.id ? data.item! : n))
              );
            }
          }
        } catch {
          // Keep optimistic entry
        }
        return;
      }

      const localEntry: AppNotification = {
        id: `ntf-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
        title: input.title,
        message: input.message,
        tone,
        category,
        read: false,
        createdAt: new Date(nowMs).toISOString(),
      };
      setGuestItems((prev) => [localEntry, ...prev].slice(0, 40));
    },
    [user]
  );

  const markAsRead = useCallback(
    async (id: string) => {
      if (user) {
        setAccountItems((prev) =>
          prev.map((item) => (item.id === id ? { ...item, read: true } : item))
        );
        try {
          await fetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
            method: 'PATCH',
            credentials: 'include',
          });
        } catch {
          // Ignore transient error
        }
        return;
      }
      setGuestItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, read: true } : item))
      );
    },
    [user]
  );

  const markAllRead = useCallback(async () => {
    if (user) {
      setAccountItems((prev) => prev.map((item) => ({ ...item, read: true })));
      try {
        await fetch('/api/notifications/read-all', {
          method: 'PATCH',
          credentials: 'include',
        });
      } catch {
        // Ignore transient error
      }
      return;
    }
    setGuestItems((prev) => prev.map((item) => ({ ...item, read: true })));
  }, [user]);

  const clearAll = useCallback(async () => {
    if (user) {
      setAccountItems([]);
      try {
        await fetch('/api/notifications', {
          method: 'DELETE',
          credentials: 'include',
        });
      } catch {
        // Ignore transient error
      }
      return;
    }
    setGuestItems([]);
  }, [user]);

  return {
    notifications,
    unreadCount,
    addNotification,
    markAsRead,
    markAllRead,
    clearAll,
    refreshNotifications: fetchAccountNotifications,
  };
}
