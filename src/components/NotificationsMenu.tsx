import { useEffect, useRef, useState } from 'react';
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  Download,
  Info,
  Link2,
  ScanLine,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { AppNotification } from '../types/barcode';

interface NotificationsMenuProps {
  notifications: AppNotification[];
  unreadCount: number;
  isAuthLoading?: boolean;
  onMarkAsRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
}

function formatRelativeTime(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 45) return 'Baru saja';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} mnt lalu`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} jam lalu`;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(iso));
}

function NotificationIcon({
  category,
  tone,
}: {
  category: AppNotification['category'];
  tone: AppNotification['tone'];
}) {
  if (tone === 'error') {
    return <XCircle className="w-4 h-4 text-red-400 shrink-0" aria-hidden="true" />;
  }
  if (category === 'export') {
    return <Download className="w-4 h-4 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />;
  }
  if (category === 'scanner') {
    return <ScanLine className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />;
  }
  if (category === 'dynamic') {
    return <Link2 className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />;
  }
  if (category === 'account') {
    return <UserCheck className="w-4 h-4 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />;
  }
  if (tone === 'success') {
    return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />;
  }
  return <Info className="w-4 h-4 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />;
}

export function NotificationsMenu({
  notifications,
  unreadCount,
  isAuthLoading = false,
  onMarkAsRead,
  onMarkAllRead,
  onClearAll,
}: NotificationsMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifikasi${unreadCount > 0 ? ` (${unreadCount} belum dibaca)` : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl ui-btn ui-btn-secondary flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
          open ? '!border-[var(--accent)] bg-[var(--accent-soft)]' : ''
        }`}
      >
        <Bell className="w-4 h-4 text-[var(--text-primary)]" aria-hidden="true" />
        {!isAuthLoading && unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold leading-none flex items-center justify-center tabular-nums shadow-sm">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Pusat Notifikasi"
          className="fixed sm:absolute right-3 sm:right-0 top-[60px] sm:top-auto sm:mt-2 w-[calc(100vw-1.5rem)] sm:w-[360px] ui-dropdown rounded-2xl overflow-hidden z-50 animate-fade-in"
        >
          <div className="px-4 py-3 border-b ui-divider flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-display text-sm font-bold text-[var(--text-primary)]">
                Notifikasi
              </span>
              {unreadCount > 0 && (
                <span className="text-[11px] font-semibold text-[var(--accent-readable)] tabular-nums">
                  {unreadCount} baru
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  title="Tandai semua sudah dibaca"
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-[var(--accent-readable)] hover:bg-[var(--accent-soft)] transition-colors cursor-pointer"
                >
                  <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Baca semua</span>
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={onClearAll}
                  title="Hapus semua notifikasi"
                  aria-label="Hapus semua notifikasi"
                  className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-[340px] overflow-y-auto ui-dropdown-scroll divide-y ui-divider">
            {isAuthLoading ? (
              <div className="p-4 space-y-3" aria-busy="true" aria-label="Memuat notifikasi">
                {[0, 1].map((idx) => (
                  <div key={idx} className="flex items-start gap-3 animate-pulse">
                    <div className="w-8 h-8 rounded-xl bg-[var(--well-bg)] shrink-0" />
                    <div className="flex-1 space-y-1.5 pt-0.5">
                      <div className="h-3 w-32 rounded bg-[var(--well-bg)]" />
                      <div className="h-2.5 w-full rounded bg-[var(--well-bg)]" />
                    </div>
                  </div>
                ))}
              </div>
            ) : notifications.length === 0 ? (
              <div className="px-5 py-9 text-center">
                <Bell
                  className="w-7 h-7 text-[var(--text-muted)] mx-auto mb-2 opacity-60"
                  aria-hidden="true"
                />
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Belum ada notifikasi
                </p>
                <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                  Aktivitas ekspor, pemindaian, QR dinamis, dan akun akan tercatat di sini.
                </p>
              </div>
            ) : (
              notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onMarkAsRead(item.id)}
                  className={`w-full px-4 py-3 text-left flex items-start gap-3 transition-colors cursor-pointer ${
                    !item.read
                      ? 'bg-[var(--accent-soft)]/45 hover:bg-[var(--accent-soft)]/70'
                      : 'hover:bg-[var(--accent-soft)]/30'
                  }`}
                >
                  <div className="w-8 h-8 rounded-xl ui-well flex items-center justify-center shrink-0 mt-0.5">
                    <NotificationIcon category={item.category} tone={item.tone} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {item.title}
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)] whitespace-nowrap shrink-0 tabular-nums">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] leading-relaxed">
                      {item.message}
                    </p>
                  </div>
                  {!item.read && (
                    <span
                      aria-label="Belum dibaca"
                      className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0 mt-2"
                    />
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
