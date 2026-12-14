import { useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import type { AppView, AuthUser, ConfigurableMenuKey, MenuLoginMap } from '../types/barcode';

interface SmoothBottomNavProps {
  activeView: AppView;
  onChangeView: (view: AppView) => void;
  user?: AuthUser | null;
  isAuthLoading?: boolean;
  menuLoginRequired?: MenuLoginMap;
}

type BottomTabId = 'studio' | 'history' | 'scanner' | 'guide' | 'user-panel';

interface BottomNavItem {
  id: BottomTabId;
  name: string;
  isCenter?: boolean;
}

const ITEMS: BottomNavItem[] = [
  { id: 'studio', name: 'Studio' },
  { id: 'history', name: 'Riwayat' },
  { id: 'scanner', name: 'Pindai', isCenter: true },
  { id: 'guide', name: 'Panduan' },
  { id: 'user-panel', name: 'Akun' },
];

function resolveHighlightedTab(activeView: AppView): BottomTabId {
  if (activeView === 'history') return 'history';
  if (activeView === 'scanner') return 'scanner';
  if (activeView === 'guide') return 'guide';
  if (activeView === 'user-panel' || activeView === 'admin') return 'user-panel';
  return 'studio';
}

function renderTabIcon(id: BottomTabId) {
  switch (id) {
    case 'studio':
      return (
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z"
          />
        </svg>
      );
    case 'history':
      return (
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      );
    case 'scanner':
      return (
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3.75 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 013.75 9.375v-4.5zM3.75 14.625c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 01-1.125-1.125v-4.5zM13.5 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0113.5 9.375v-4.5z"
          />
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M6.75 6.75h.75v.75h-.75v-.75zM6.75 16.5h.75v.75h-.75v-.75zM16.5 6.75h.75v.75h-.75v-.75zM13.5 13.5h.75v.75h-.75v-.75zM13.5 19.5h.75v.75h-.75v-.75zM19.5 13.5h.75v.75h-.75v-.75zM19.5 19.5h.75v.75h-.75v-.75zM16.5 16.5h.75v.75h-.75v-.75z"
          />
        </svg>
      );
    case 'guide':
      return (
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M12 6.042A8.967 8.967 0 006 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 016 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 016-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0018 18a8.967 8.967 0 00-6 2.292m0-14.25v14.25"
          />
        </svg>
      );
    case 'user-panel':
      return (
        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"
          />
        </svg>
      );
  }
}

export function SmoothBottomNav({
  activeView,
  onChangeView,
  user,
  isAuthLoading = false,
  menuLoginRequired,
}: SmoothBottomNavProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const isCollapsedRef = useRef(false);
  const lastScrollYRef = useRef(0);
  const tickingRef = useRef(false);

  const activeTabId = resolveHighlightedTab(activeView);

  useEffect(() => {
    lastScrollYRef.current = window.scrollY;
    const THRESHOLD = 15;

    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      const diff = currentScrollY - lastScrollYRef.current;

      if (Math.abs(diff) > THRESHOLD) {
        if (diff > 0 && currentScrollY > 60) {
          if (!isCollapsedRef.current) {
            isCollapsedRef.current = true;
            setIsCollapsed(true);
          }
        } else if (isCollapsedRef.current) {
          isCollapsedRef.current = false;
          setIsCollapsed(false);
        }
        lastScrollYRef.current = currentScrollY;
      }
      tickingRef.current = false;
    };

    const onScroll = () => {
      if (!tickingRef.current) {
        window.requestAnimationFrame(handleScroll);
        tickingRef.current = true;
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  // Re-expand cleanly when switching pages from the top header dropdown
  useEffect(() => {
    isCollapsedRef.current = false;
    setIsCollapsed(false);
    lastScrollYRef.current = window.scrollY;
  }, [activeView]);

  const handleItemClick = (id: BottomTabId) => {
    if (isCollapsedRef.current) {
      isCollapsedRef.current = false;
      setIsCollapsed(false);
      lastScrollYRef.current = window.scrollY;
      return;
    }
    onChangeView(id);
  };

  return (
    <nav
      aria-label="Navigasi bawah cepat"
      className={`md:hidden gk-smooth-nav${isCollapsed ? ' collapsed' : ''}`}
    >
      {ITEMS.map((item) => {
        const isActive = activeTabId === item.id;
        const locked =
          !isAuthLoading &&
          !user &&
          item.id !== 'user-panel' &&
          Boolean(menuLoginRequired?.[item.id as ConfigurableMenuKey]);
        return (
          <button
            key={item.id}
            type="button"
            data-name={item.name}
            aria-label={
              isCollapsed && isActive
                ? `Buka navigasi (${item.name})`
                : locked
                  ? `${item.name} (Perlu login)`
                  : item.name
            }
            aria-current={isActive ? 'page' : undefined}
            onClick={() => handleItemClick(item.id)}
            className={`gk-smooth-nav-item${isActive ? ' active' : ''}`}
          >
            <span className="gk-smooth-icon-box relative">
              {renderTabIcon(item.id)}
              {locked && (
                <Lock
                  className="w-3 h-3 text-[var(--accent-readable)] absolute -top-1 -right-1.5"
                  aria-hidden="true"
                />
              )}
            </span>
            <span className="gk-smooth-nav-text">{item.name}</span>
          </button>
        );
      })}
    </nav>
  );
}
