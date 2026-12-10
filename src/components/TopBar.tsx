import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Layers,
  Moon,
  ScanBarcode,
  Sparkles,
} from 'lucide-react';
import type { AppView, UiTheme } from '../types/barcode';

interface TopBarProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  uiTheme: UiTheme;
  onChangeTheme: (next: UiTheme) => void;
  historyCount: number;
}

const NAV_ITEMS: { id: AppView; label: string }[] = [
  { id: 'studio', label: 'Studio' },
  { id: 'scanner', label: 'Pindai' },
  { id: 'batch', label: 'Batch' },
  { id: 'history', label: 'Riwayat' },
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

  return (
    <header className="relative md:sticky top-0 z-30 ui-header">
      <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Brand mark + single-line wordmark */}
        <button
          type="button"
          onClick={() => onChangeView('studio')}
          className="inline-flex items-center gap-2.5 min-h-[44px] font-display text-lg font-bold tracking-tight text-[var(--text-primary)] hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)] rounded-lg"
        >
          <span
            aria-hidden="true"
            className="w-8 h-8 rounded-xl ui-btn-primary inline-flex items-center justify-center shrink-0"
          >
            <ScanBarcode className="w-4 h-4 text-white" />
          </span>
          <span>GarisKode</span>
        </button>

        {/* Zone 2: Clean single-line navigation links on desktop */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-6 lg:gap-8"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            const labelText =
              item.id === 'history' && historyCount > 0
                ? `${item.label} (${historyCount})`
                : item.label;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeView(item.id)}
                className={`relative py-2 text-sm font-medium transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)] rounded-sm ${
                  isActive
                    ? 'text-[var(--text-primary)] font-semibold'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="tabular-nums">{labelText}</span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[14px] h-[2px] rounded-full bg-[var(--accent)]"
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Compact Theme Switcher Dropdown Menu */}
        <div ref={menuContainerRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className="btn btn-sm h-10 min-h-0 px-3 sm:px-3.5 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <ActiveThemeIcon
              className="w-4 h-4 text-[var(--accent)] shrink-0"
              aria-hidden="true"
            />
            <span className="sm:hidden">{activeThemeMeta.shortLabel}</span>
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
      </div>
    </header>
  );
}
