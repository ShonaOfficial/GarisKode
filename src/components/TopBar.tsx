import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Crown,
  Layers,
  Moon,
  ScanBarcode,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import type { AppNotification, AppView, AuthUser, UiTheme } from '../types/barcode';
import { NotificationsMenu } from './NotificationsMenu';

interface TopBarProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  uiTheme: UiTheme;
  onChangeTheme: (next: UiTheme) => void;
  historyCount: number;
  notifications: AppNotification[];
  unreadNotifications: number;
  onMarkNotificationRead: (id: string) => void;
  onMarkAllNotificationsRead: () => void;
  onClearNotifications: () => void;
  user: AuthUser | null;
  onOpenAccountModal: () => void;
  onOpenPricingModal: () => void;
}

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'studio', label: 'Studio' },
  { id: 'scanner', label: 'Pindai' },
  { id: 'batch', label: 'Batch' },
  { id: 'history', label: 'Riwayat' },
  { id: 'api', label: 'API' },
  { id: 'guide', label: 'Panduan' },
];

const THEME_MENU_ITEMS: {
  id: UiTheme;
  label: string;
  shortLabel: string;
  desc: string;
  Icon: typeof Layers;
}[] = [
  {
    id: 'neumorph',
    label: 'Neumorphism',
    shortLabel: 'Neumorph',
    desc: 'Minimalis cerah dengan bevel lembut',
    Icon: Layers,
  },
  {
    id: 'glass',
    label: 'Glassmorphism',
    shortLabel: 'Glass',
    desc: 'Latar blur dengan nuansa pastel',
    Icon: Sparkles,
  },
  {
    id: 'dark-neon',
    label: 'Dark Neon',
    shortLabel: 'Dark Neon',
    desc: 'Mode gelap dengan aksen ungu neon',
    Icon: Moon,
  },
];

export function TopBar({
  activeView,
  onChangeView,
  uiTheme,
  onChangeTheme,
  historyCount,
  notifications,
  unreadNotifications,
  onMarkNotificationRead,
  onMarkAllNotificationsRead,
  onClearNotifications,
  user,
  onOpenAccountModal,
  onOpenPricingModal,
}: TopBarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const activeThemeMeta =
    THEME_MENU_ITEMS.find((item) => item.id === uiTheme) ?? THEME_MENU_ITEMS[0];
  const ActiveThemeIcon = activeThemeMeta.Icon;

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const userInitials = user
    ? user.name
        .split(' ')
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || '')
        .join('')
    : '';

  return (
    <header className="relative md:sticky top-0 z-30 ui-header">
      <div className="w-full max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-5">
        {/* Zone 1: Brand mark + gradient wordmark */}
        <button
          type="button"
          onClick={() => onChangeView('studio')}
          className="inline-flex items-center gap-2 sm:gap-2.5 min-w-0 min-h-[40px] sm:min-h-[44px] font-display text-base sm:text-lg font-bold tracking-tight hover:opacity-90 transition-opacity whitespace-nowrap shrink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)] rounded-lg cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl ui-well border border-[var(--accent)]/40 inline-flex items-center justify-center shrink-0 shadow-[0_0_16px_-4px_var(--accent)]"
          >
            <ScanBarcode className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-[var(--accent-readable)]" />
          </span>
          <span className="ui-brand-gradient truncate">GarisKode</span>
        </button>

        {/* Zone 2: Floating Segmented Navigation Capsule on Desktop */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-1 p-1 rounded-2xl ui-well"
        >
          {(user?.role === 'admin'
            ? [...NAV_ITEMS, { id: 'admin' as AppView, label: 'Admin' }]
            : NAV_ITEMS
          ).map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeView(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs lg:text-[13px] font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                  isActive
                    ? 'ui-mode-active'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--accent-soft)]/50'
                }`}
              >
                {item.id === 'studio' && isActive && (
                  <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                {item.id === 'admin' && (
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{item.label}</span>
                {item.id === 'history' && historyCount > 0 && (
                  <span
                    className={`min-w-[18px] h-[18px] px-1.5 rounded-full text-[10px] font-bold leading-none inline-flex items-center justify-center tabular-nums ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-[var(--accent)] text-white'
                    }`}
                  >
                    {historyCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Theme Switcher + Pro + Notification Bell + User Account */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div ref={menuContainerRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label={`Ganti tema (${activeThemeMeta.label})`}
              className="btn btn-sm h-9 sm:h-10 min-h-0 px-2 sm:px-3.5 text-xs sm:text-[13px] rounded-xl ui-btn ui-btn-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              <ActiveThemeIcon
                className="w-4 h-4 text-[var(--accent-readable)] shrink-0"
                aria-hidden="true"
              />
              <span className="hidden sm:inline">{activeThemeMeta.label}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform duration-200 shrink-0 ${
                  menuOpen ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {menuOpen && (
              <div
                role="menu"
                aria-label="Pilih tema antarmuka"
                className="absolute right-0 mt-2 w-64 ui-dropdown rounded-2xl p-1.5 z-50 animate-fade-in"
              >
                <div className="px-3 py-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                  Gaya Tampilan
                </div>
                {THEME_MENU_ITEMS.map(({ id, label, desc, Icon }) => {
                  const isSelected = uiTheme === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isSelected}
                      onClick={() => {
                        onChangeTheme(id);
                        setMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'ui-btn-primary text-white'
                            : 'ui-well text-[var(--text-muted)]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)]">
                          {label}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {desc}
                        </div>
                      </div>
                      {isSelected && (
                        <Check
                          className="w-4 h-4 text-[var(--accent)] shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenPricingModal}
            title="Lihat Paket Free vs Premium"
            aria-label="Lihat Paket Free vs Premium"
            className={`btn btn-sm w-9 sm:w-auto h-9 sm:h-10 min-h-0 px-0 sm:px-3 text-xs rounded-xl ui-btn whitespace-nowrap shrink-0 ${
              user?.isPremiumActive || user?.role === 'admin'
                ? 'ui-btn-secondary border-[var(--accent)]/40 text-[var(--accent-readable)]'
                : 'ui-btn-secondary'
            }`}
          >
            <Crown className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">
              {user?.role === 'admin'
                ? 'Pro Aktif'
                : user?.isPremiumActive
                  ? 'Premium'
                  : 'Paket Pro'}
            </span>
          </button>

          <NotificationsMenu
            notifications={notifications}
            unreadCount={unreadNotifications}
            onMarkAsRead={onMarkNotificationRead}
            onMarkAllRead={onMarkAllNotificationsRead}
            onClearAll={onClearNotifications}
          />

          <button
            type="button"
            onClick={onOpenAccountModal}
            aria-label={user ? `Akun: ${user.name}` : 'Masuk atau buat akun'}
            title={user ? `${user.name} (${user.email})` : 'Masuk / Buat Akun'}
            className={`relative h-9 sm:h-10 rounded-xl ui-btn flex items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
              user
                ? 'w-9 sm:w-auto px-0 sm:px-2.5 sm:gap-2 ui-btn-secondary border-[var(--accent)]/40'
                : 'w-9 sm:w-10 ui-btn-secondary'
            }`}
          >
            {user ? (
              <>
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-lg ui-btn-primary text-[11px] font-bold text-white inline-flex items-center justify-center shrink-0">
                    {userInitials || 'U'}
                  </span>
                )}
                <span className="hidden lg:inline text-xs font-semibold text-[var(--text-primary)] max-w-[96px] truncate">
                  {user.name.split(' ')[0]}
                </span>
              </>
            ) : (
              <User className="w-4 h-4 text-[var(--text-primary)]" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
