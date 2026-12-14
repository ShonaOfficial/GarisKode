import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  Crown,
  History,
  LayoutDashboard,
  LayoutGrid,
  Layers,
  Lock,
  LogOut,
  Menu,
  Moon,
  QrCode,
  ScanBarcode,
  ScanLine,
  Settings,
  ShieldCheck,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type {
  AppNotification,
  AppView,
  AuthUser,
  ConfigurableMenuKey,
  MenuLoginMap,
  UiTheme,
} from '../types/barcode';
import { NotificationsMenu } from './NotificationsMenu';
import { PWAInstallButton } from './PWAInstallButton';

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
  isAuthLoading: boolean;
  canClaimAdmin: boolean;
  menuLoginRequired?: MenuLoginMap;
  onOpenAccountModal: () => void;
  onOpenPricingModal: () => void;
  onLogout: () => Promise<void>;
}

const PRIMARY_NAV: { id: AppView; label: string; desc: string; Icon: typeof LayoutGrid }[] = [
  { id: 'studio', label: 'Studio', desc: 'Generator Barcode 1D & QR Code', Icon: LayoutGrid },
  { id: 'qris', label: 'QRIS', desc: 'Percantik desain QRIS toko', Icon: QrCode },
  { id: 'scanner', label: 'Pindai', desc: 'Kamera langsung & unggah foto', Icon: ScanLine },
  { id: 'batch', label: 'Batch', desc: 'Buat massal & kartu nama vCard', Icon: Layers },
  { id: 'api', label: 'API', desc: 'Excel, Google Sheets, HTML & JS', Icon: Code2 },
];

const SECONDARY_NAV: { id: AppView; label: string; desc: string; Icon: typeof History }[] = [
  { id: 'history', label: 'Riwayat', desc: 'Desain tersimpan di akun Anda', Icon: History },
  { id: 'guide', label: 'Panduan', desc: 'Referensi format & standar cetak', Icon: BookOpen },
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

type OpenDropdown = 'none' | 'mobile-nav' | 'desktop-more' | 'theme' | 'panel';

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
  isAuthLoading,
  canClaimAdmin,
  menuLoginRequired,
  onOpenAccountModal,
  onOpenPricingModal,
  onLogout,
}: TopBarProps) {
  const isMenuLocked = (view: AppView): boolean => {
    if (isAuthLoading || user) return false;
    if (!menuLoginRequired) return false;
    return Boolean(menuLoginRequired[view as ConfigurableMenuKey]);
  };
  const [openDropdown, setOpenDropdown] = useState<OpenDropdown>('none');
  const headerRef = useRef<HTMLElement | null>(null);

  const activeThemeMeta =
    THEME_MENU_ITEMS.find((item) => item.id === uiTheme) ?? THEME_MENU_ITEMS[0];
  const ActiveThemeIcon = activeThemeMeta.Icon;

  const isSecondaryActive = activeView === 'history' || activeView === 'guide';
  const isPanelActive = activeView === 'user-panel' || activeView === 'admin';

  useEffect(() => {
    if (openDropdown === 'none') return;

    const handlePointerDown = (event: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setOpenDropdown('none');
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenDropdown('none');
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openDropdown]);

  const navigateAndClose = (view: AppView) => {
    onChangeView(view);
    setOpenDropdown('none');
  };

  const toggleMenu = (target: OpenDropdown) => {
    setOpenDropdown((prev) => (prev === target ? 'none' : target));
  };

  const userInitials = user
    ? user.name
        .split(' ')
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || '')
        .join('')
    : '';

  const activeMobileLabel =
    [...PRIMARY_NAV, ...SECONDARY_NAV].find((item) => item.id === activeView)?.label ||
    (activeView === 'user-panel'
      ? 'Panel User'
      : activeView === 'admin'
        ? 'Panel Admin'
        : 'Menu');

  return (
    <header ref={headerRef} className="sticky top-0 z-40 w-full ui-header">
      <div className="w-full max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4 min-w-0">
        {/* Zone 1: Brand mark + single-line wordmark */}
        <button
          type="button"
          onClick={() => navigateAndClose('studio')}
          className="inline-flex items-center gap-2 sm:gap-2.5 min-w-0 min-h-[40px] sm:min-h-[44px] font-display text-base sm:text-lg font-bold tracking-tight hover:opacity-90 transition-opacity whitespace-nowrap shrink focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)] rounded-lg cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl ui-well border border-[var(--accent)]/35 inline-flex items-center justify-center shrink-0"
          >
            <ScanBarcode className="w-4 h-4 sm:w-[18px] sm:h-[18px] text-[var(--accent-readable)]" />
          </span>
          <span className="ui-brand-gradient truncate">GarisKode</span>
        </button>

        {/* Zone 2 (Desktop): Clean Single-Row Nav + "Lainnya" Dropdown */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-1 p-1 rounded-2xl ui-well"
        >
          {PRIMARY_NAV.map((item) => {
            const isActive = activeView === item.id;
            const locked = isMenuLocked(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateAndClose(item.id)}
                title={locked ? `${item.label} (Perlu login akun)` : item.desc}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs lg:text-[13px] font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                  isActive
                    ? 'ui-mode-active'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--accent-soft)]/50'
                }`}
              >
                <span>{item.label}</span>
                {locked && (
                  <Lock
                    className={`w-3 h-3 shrink-0 ${
                      isActive ? 'text-white/85' : 'text-[var(--accent-readable)]'
                    }`}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}

          {/* Desktop "Lainnya" Dropdown (Riwayat, Panduan, Paket Pro) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => toggleMenu('desktop-more')}
              aria-haspopup="menu"
              aria-expanded={openDropdown === 'desktop-more'}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs lg:text-[13px] font-semibold transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                isSecondaryActive || openDropdown === 'desktop-more'
                  ? 'ui-mode-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--accent-soft)]/50'
              }`}
            >
              <span>Menu Lainnya</span>
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-200 ${
                  openDropdown === 'desktop-more' ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {openDropdown === 'desktop-more' && (
              <div
                role="menu"
                aria-label="Menu lainnya"
                className="absolute left-0 mt-2.5 w-64 ui-dropdown rounded-2xl p-1.5 z-50 animate-fade-in"
              >
                <div className="px-3 py-1.5 text-[11px] font-semibold text-[var(--text-muted)]">
                  Alat &amp; Referensi
                </div>
                {SECONDARY_NAV.map(({ id, label, desc, Icon }) => {
                  const active = activeView === id;
                  const locked = isMenuLocked(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      role="menuitem"
                      onClick={() => navigateAndClose(id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          active
                            ? 'ui-btn-primary text-white'
                            : 'ui-well text-[var(--accent-readable)]'
                        }`}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--text-primary)]">
                          <span className="inline-flex items-center gap-1.5">
                            <span>{label}</span>
                            {locked && (
                              <Lock className="w-3 h-3 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                            )}
                          </span>
                          {id === 'history' && historyCount > 0 && (
                            <span className="font-mono text-[11px] text-[var(--accent-readable)] tabular-nums">
                              {historyCount}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">{desc}</div>
                      </div>
                    </button>
                  );
                })}

                <div className="my-1.5 border-t ui-divider" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenDropdown('none');
                    onOpenPricingModal();
                  }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  <span className="w-8 h-8 rounded-lg ui-well text-[var(--accent-readable)] flex items-center justify-center shrink-0">
                    <Crown className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="flex-1 min-w-0">
                    {isAuthLoading ? (
                      <div
                        className="h-3.5 w-28 rounded bg-[var(--well-bg)] animate-pulse mb-1"
                        aria-hidden="true"
                      />
                    ) : (
                      <div className="text-xs font-semibold text-[var(--text-primary)]">
                        {user?.isPremiumActive || user?.role === 'admin'
                          ? 'Paket Premium Aktif'
                          : 'Paket Free & Pro'}
                      </div>
                    )}
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      Bandingkan fitur &amp; kuota API
                    </div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </nav>

        {/* Zone 3: Mobile Navigation Dropdown + Theme (Desktop) + Notifications + Panel User/Admin Dropdown */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Mobile Main Menu Dropdown Trigger (compact icon on <sm to prevent horizontal overflow) */}
          <div className="md:hidden shrink-0">
            <button
              type="button"
              onClick={() => toggleMenu('mobile-nav')}
              aria-haspopup="menu"
              aria-expanded={openDropdown === 'mobile-nav'}
              aria-label={`Buka menu navigasi (${activeMobileLabel})`}
              title={activeMobileLabel}
              className={`btn btn-sm h-9 w-9 sm:h-10 sm:w-auto min-h-0 p-0 sm:px-3 text-xs rounded-xl ui-btn whitespace-nowrap ${
                openDropdown === 'mobile-nav'
                  ? 'ui-btn-primary'
                  : 'ui-btn-secondary'
              }`}
            >
              {openDropdown === 'mobile-nav' ? (
                <X className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <Menu className="w-4 h-4 shrink-0 text-[var(--accent-readable)]" aria-hidden="true" />
              )}
              <span className="hidden sm:inline max-w-[96px] truncate font-semibold">
                {activeMobileLabel}
              </span>
              <ChevronDown
                className={`hidden sm:inline w-3.5 h-3.5 transition-transform duration-200 shrink-0 ${
                  openDropdown === 'mobile-nav' ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>
          </div>

          {/* Desktop Theme Switcher Dropdown */}
          <div className="relative hidden md:block shrink-0">
            <button
              type="button"
              onClick={() => toggleMenu('theme')}
              aria-haspopup="menu"
              aria-expanded={openDropdown === 'theme'}
              aria-label={`Ganti tema (${activeThemeMeta.label})`}
              className="btn btn-sm h-10 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
            >
              <ActiveThemeIcon
                className="w-4 h-4 text-[var(--accent-readable)] shrink-0"
                aria-hidden="true"
              />
              <span className="hidden lg:inline">{activeThemeMeta.shortLabel}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform duration-200 shrink-0 ${
                  openDropdown === 'theme' ? 'rotate-180' : ''
                }`}
                aria-hidden="true"
              />
            </button>

            {openDropdown === 'theme' && (
              <div
                role="menu"
                aria-label="Pilih tema antarmuka"
                className="absolute right-0 mt-2.5 w-64 ui-dropdown rounded-2xl p-1.5 z-50 animate-fade-in"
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
                        setOpenDropdown('none');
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
                        <div className="text-[11px] text-[var(--text-muted)] truncate">{desc}</div>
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

          <div className="hidden md:flex shrink-0">
            <PWAInstallButton />
          </div>

          <NotificationsMenu
            notifications={notifications}
            unreadCount={unreadNotifications}
            isAuthLoading={isAuthLoading}
            onMarkAsRead={onMarkNotificationRead}
            onMarkAllRead={onMarkAllNotificationsRead}
            onClearAll={onClearNotifications}
          />

          {/* Panel User & Panel Admin Dropdown (Desktop & Mobile) */}
          <div className="relative shrink-0">
            {isAuthLoading ? (
              <div
                role="status"
                aria-busy="true"
                aria-label="Memeriksa sesi akun"
                className="h-9 w-9 sm:w-auto sm:h-10 rounded-xl ui-btn ui-btn-secondary flex items-center justify-center gap-1.5 p-0 sm:px-2.5 pointer-events-none select-none"
              >
                <span
                  aria-hidden="true"
                  className="w-6 h-6 rounded-lg bg-[var(--well-bg)] animate-pulse shrink-0"
                />
                <span
                  aria-hidden="true"
                  className="hidden sm:inline-block h-3.5 w-16 rounded-md bg-[var(--well-bg)] animate-pulse"
                />
                <span
                  aria-hidden="true"
                  className="hidden sm:inline-block w-3.5 h-3.5 rounded bg-[var(--well-bg)] animate-pulse shrink-0"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => toggleMenu('panel')}
                aria-haspopup="menu"
                aria-expanded={openDropdown === 'panel'}
                aria-label={user ? `Menu Panel ${user.name}` : 'Panel User & Masuk'}
                className={`relative h-9 w-9 sm:w-auto sm:h-10 rounded-xl ui-btn flex items-center justify-center gap-1.5 p-0 sm:px-2.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${
                  isPanelActive || openDropdown === 'panel'
                    ? 'ui-btn-secondary border-[var(--accent)]/55'
                    : 'ui-btn-secondary'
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
                    <span className="hidden sm:inline text-xs font-semibold text-[var(--text-primary)] max-w-[92px] truncate">
                      {user.role === 'admin' ? 'Panel Admin' : user.name.split(' ')[0]}
                    </span>
                    <ChevronDown
                      className={`hidden sm:inline w-3.5 h-3.5 text-[var(--text-muted)] transition-transform duration-200 shrink-0 ${
                        openDropdown === 'panel' ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </>
                ) : (
                  <>
                    <User className="w-4 h-4 text-[var(--text-primary)] shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline text-xs font-semibold text-[var(--text-primary)]">
                      Panel User
                    </span>
                    <ChevronDown
                      className={`hidden sm:inline w-3.5 h-3.5 text-[var(--text-muted)] transition-transform duration-200 shrink-0 ${
                        openDropdown === 'panel' ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </>
                )}
              </button>
            )}

            {openDropdown === 'panel' && !isAuthLoading && (
              <div
                role="menu"
                aria-label="Panel User dan Admin"
                className="fixed sm:absolute right-3 sm:right-0 top-[60px] sm:top-auto sm:mt-2.5 w-[calc(100vw-1.5rem)] sm:w-72 ui-dropdown rounded-2xl p-2 z-50 animate-fade-in"
              >
                {user ? (
                  <>
                    <div className="px-3 py-2.5 mb-1 rounded-xl ui-well">
                      <div className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {user.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {user.email}
                      </div>
                      <div className="mt-1 text-[11px] font-semibold text-[var(--accent-readable)]">
                        {user.role === 'admin'
                          ? 'Administrator · Akses Penuh'
                          : user.isPremiumActive
                            ? 'Anggota Premium'
                            : 'Akun Gratis'}
                      </div>
                    </div>

                    <div className="px-2.5 py-1 text-[11px] font-semibold text-[var(--text-muted)]">
                      Panel Kontrol
                    </div>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => navigateAndClose('user-panel')}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                        activeView === 'user-panel'
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="w-8 h-8 rounded-lg ui-well text-[var(--accent-readable)] flex items-center justify-center shrink-0">
                        <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)]">
                          Panel User
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          Ringkasan riwayat, QR dinamis &amp; API Key
                        </div>
                      </div>
                    </button>

                    {user.role === 'admin' && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => navigateAndClose('admin')}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                          activeView === 'admin'
                            ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <span className="w-8 h-8 rounded-lg ui-btn-primary text-white flex items-center justify-center shrink-0">
                          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--text-primary)]">
                            Panel Admin
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate">
                            Pengguna, paket Pro, SEO &amp; pengaturan situs
                          </div>
                        </div>
                      </button>
                    )}

                    {user.role !== 'admin' && canClaimAdmin && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setOpenDropdown('none');
                          onOpenAccountModal();
                        }}
                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                      >
                        <span className="w-8 h-8 rounded-lg ui-btn-primary text-white flex items-center justify-center shrink-0">
                          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[var(--text-primary)]">
                            Klaim Panel Admin
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)] truncate">
                            Aktifkan akses administrator situs
                          </div>
                        </div>
                      </button>
                    )}

                    <div className="my-1.5 border-t ui-divider" />

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenDropdown('none');
                        onOpenAccountModal();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <Settings className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
                      <span>Pengaturan Profil &amp; Sandi</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenDropdown('none');
                        onOpenPricingModal();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <Crown className="w-4 h-4 text-[var(--accent-readable)]" aria-hidden="true" />
                      <span>Paket Free &amp; Premium</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenDropdown('none');
                        void onLogout();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" aria-hidden="true" />
                      <span>Keluar dari Akun</span>
                    </button>
                  </>
                ) : (
                  <div className="space-y-1.5">
                    <div className="px-3 py-2 space-y-1">
                      <div className="text-xs font-bold text-[var(--text-primary)]">
                        Panel User &amp; Admin
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                        Masuk akun untuk mengakses Panel User, QR Dinamis, API Key pribadi, atau
                        Panel Admin.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenDropdown('none');
                        onOpenAccountModal();
                      }}
                      className="w-full h-10 px-3 rounded-xl ui-btn ui-btn-primary text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <User className="w-4 h-4" aria-hidden="true" />
                      <span>Masuk / Daftar Akun</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => navigateAndClose('user-panel')}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <LayoutDashboard className="w-4 h-4 text-[var(--accent-readable)]" aria-hidden="true" />
                      <span>Lihat Panel User</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOpenDropdown('none');
                        onOpenPricingModal();
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                    >
                      <Crown className="w-4 h-4 text-[var(--accent-readable)]" aria-hidden="true" />
                      <span>Paket Free &amp; Premium</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Full-Width Dropdown Menu Panel (clean, high-contrast, never overlaps bottom content!) */}
      {openDropdown === 'mobile-nav' && (
        <div
          role="menu"
          aria-label="Menu navigasi mobile"
          className="md:hidden absolute inset-x-3 top-[calc(100%+6px)] ui-dropdown rounded-2xl p-3 z-50 max-h-[calc(100vh-5.5rem)] overflow-y-auto animate-fade-in space-y-3"
        >
          {/* Section 1: Main Workspace Features */}
          <div className="space-y-1">
            <div className="px-2 text-[11px] font-semibold text-[var(--text-muted)]">
              Fitur Utama
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {PRIMARY_NAV.map(({ id, label, desc, Icon }, index) => {
                const isActive = activeView === id;
                const locked = isMenuLocked(id);
                const spanFull = PRIMARY_NAV.length % 2 === 1 && index === PRIMARY_NAV.length - 1;
                return (
                  <button
                    key={id}
                    type="button"
                    role="menuitem"
                    onClick={() => navigateAndClose(id)}
                    className={`flex items-center gap-2.5 px-3 py-2.5 min-h-[48px] rounded-xl text-left transition-colors cursor-pointer ${
                      spanFull ? 'col-span-2 ' : ''
                    }${
                      isActive
                        ? 'ui-mode-active'
                        : 'ui-well text-[var(--text-primary)] hover:bg-[var(--accent-soft)]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-white' : 'text-[var(--accent-readable)]'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-tight truncate inline-flex items-center gap-1">
                        <span>{label}</span>
                        {locked && (
                          <Lock
                            className={`w-3 h-3 shrink-0 ${
                              isActive ? 'text-white/85' : 'text-[var(--accent-readable)]'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <div
                        className={`text-[10px] leading-tight truncate mt-0.5 ${
                          isActive ? 'text-white/75' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Section 2: Tools & Reference */}
          <div className="space-y-1 pt-2 border-t ui-divider">
            <div className="px-2 text-[11px] font-semibold text-[var(--text-muted)]">
              Alat &amp; Referensi
            </div>
            <div className="space-y-1">
              {SECONDARY_NAV.map(({ id, label, desc, Icon }) => {
                const isActive = activeView === id;
                const locked = isMenuLocked(id);
                return (
                  <button
                    key={id}
                    type="button"
                    role="menuitem"
                    onClick={() => navigateAndClose(id)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 min-h-[44px] rounded-xl text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon
                        className="w-4 h-4 text-[var(--accent-readable)] shrink-0"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1.5">
                          <span>{label}</span>
                          {locked && (
                            <Lock className="w-3 h-3 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                          )}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">{desc}</div>
                      </div>
                    </div>
                    {id === 'history' && historyCount > 0 && (
                      <span className="font-mono text-xs font-bold text-[var(--accent-readable)] tabular-nums shrink-0">
                        {historyCount}
                      </span>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpenDropdown('none');
                  onOpenPricingModal();
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-xl text-left text-[var(--text-secondary)] hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              >
                <Crown className="w-4 h-4 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  {isAuthLoading ? (
                    <div
                      className="h-3.5 w-28 rounded bg-[var(--well-bg)] animate-pulse mb-1"
                      aria-hidden="true"
                    />
                  ) : (
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {user?.isPremiumActive || user?.role === 'admin'
                        ? 'Paket Premium Aktif'
                        : 'Paket Free & Pro'}
                    </div>
                  )}
                  <div className="text-[11px] text-[var(--text-muted)] truncate">
                    Fitur Premium &amp; batas kuota API
                  </div>
                </div>
              </button>

              <PWAInstallButton
                variant="menu-item"
                onActionComplete={() => setOpenDropdown('none')}
              />
            </div>
          </div>

          {/* Section 3: Panel User & Panel Admin */}
          <div className="space-y-1 pt-2 border-t ui-divider">
            <div className="px-2 text-[11px] font-semibold text-[var(--text-muted)]">
              Panel Kontrol
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => navigateAndClose('user-panel')}
                className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-xl text-left transition-colors cursor-pointer ${
                  activeView === 'user-panel'
                    ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                    : 'ui-well text-[var(--text-primary)] hover:bg-[var(--accent-soft)]'
                }`}
              >
                <LayoutDashboard
                  className="w-4 h-4 text-[var(--accent-readable)] shrink-0"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[var(--text-primary)]">Panel User</div>
                  {isAuthLoading ? (
                    <div
                      className="h-3 w-44 rounded bg-[var(--panel-bg)] animate-pulse mt-1"
                      aria-hidden="true"
                    />
                  ) : (
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {user
                        ? `${user.name} · Profil, QR Dinamis & API Key`
                        : 'Masuk untuk kelola riwayat & API Key'}
                    </div>
                  )}
                </div>
              </button>

              {!isAuthLoading && user?.role === 'admin' && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => navigateAndClose('admin')}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-xl text-left transition-colors cursor-pointer ${
                    activeView === 'admin'
                      ? 'ui-mode-active'
                      : 'ui-well text-[var(--text-primary)] hover:bg-[var(--accent-soft)]'
                  }`}
                >
                  <ShieldCheck
                    className={`w-4 h-4 shrink-0 ${
                      activeView === 'admin' ? 'text-white' : 'text-[var(--accent-readable)]'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold">Panel Admin</div>
                    <div
                      className={`text-[11px] truncate ${
                        activeView === 'admin' ? 'text-white/75' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      Kelola pengguna, paket Pro &amp; SEO situs
                    </div>
                  </div>
                </button>
              )}
            </div>
          </div>

          {/* Section 4: Compact Theme Switcher inside Mobile Dropdown */}
          <div className="space-y-1.5 pt-2 border-t ui-divider">
            <div className="px-2 text-[11px] font-semibold text-[var(--text-muted)]">
              Tema Tampilan
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {THEME_MENU_ITEMS.map(({ id, shortLabel, Icon }) => {
                const isSelected = uiTheme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    onClick={() => onChangeTheme(id)}
                    className={`flex items-center justify-center gap-1.5 py-2 min-h-[40px] rounded-xl text-[11px] font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? 'ui-mode-active'
                        : 'ui-well text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
