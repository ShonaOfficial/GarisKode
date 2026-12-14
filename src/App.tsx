import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  LogIn,
  Megaphone,
  XCircle,
} from 'lucide-react';
import { getFeatureDefinition, MENU_ACCESS_CATALOG } from '../server/planHelpers';
import { AccountModal } from './components/AccountModal';
import { AdminView } from './components/AdminView';
import { ApiDocsView } from './components/ApiDocsView';
import { BatchView } from './components/BatchView';
import { DynamicRedirectModal } from './components/DynamicRedirectModal';
import { GuideView } from './components/GuideView';
import { HistoryView } from './components/HistoryView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PricingModal } from './components/PricingModal';
import { QrisDesignerView } from './components/QrisDesignerView';
import { ScannerView } from './components/ScannerView';
import { SmoothBottomNav } from './components/SmoothBottomNav';
import { StudioView } from './components/StudioView';
import { TopBar } from './components/TopBar';
import { UserPanelView } from './components/UserPanelView';
import { DEFAULT_BARCODE_CONFIG } from './data/barcodePresets';
import { useAuth } from './hooks/useAuth';
import { useBarcodeHistory } from './hooks/useBarcodeHistory';
import { useDynamicLinks } from './hooks/useDynamicLinks';
import { useNotifications } from './hooks/useNotifications';
import { useSiteConfig } from './hooks/useSiteConfig';
import type {
  AdminSectionTab,
  AppNotification,
  AppView,
  BarcodeConfig,
  BarcodeFormat,
  ConfigurableMenuKey,
  FeatureKey,
  PngScale,
  PublicDynamicQrResolution,
  UiTheme,
} from './types/barcode';
import {
  buildAppPath,
  getRouteDocumentTitle,
  normalizeAppPathname,
  parseAppUrl,
} from './utils/appRoutes';
import type { RenderResult } from './utils/barcodeEngine';
import { getFeatureAccessDecision, hasFeatureAccess } from './utils/featureAccess';
import type { QrisParsedData } from './utils/qrisParser';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

const THEME_STORAGE_KEY = 'gariskode_ui_theme_v2';

function loadSavedTheme(): UiTheme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark-neon' || saved === 'glass' || saved === 'neumorph') {
      return saved;
    }
  } catch {
    // Fallback cleanly
  }
  return 'neumorph';
}

function inferNotificationMeta(
  message: string,
  tone: 'success' | 'error'
): { title: string; category: AppNotification['category'] } {
  const lower = message.toLowerCase();
  if (lower.includes('unduh') || lower.includes('ekspor') || lower.includes('pdf') || lower.includes('zip') || lower.includes('salin')) {
    return {
      title: tone === 'error' ? 'Gagal Ekspor' : 'Ekspor Berhasil',
      category: 'export',
    };
  }
  if (lower.includes('pindai') || lower.includes('kloning') || lower.includes('kamera')) {
    return {
      title: tone === 'error' ? 'Pemindaian Gagal' : 'Pemindai Kode',
      category: 'scanner',
    };
  }
  if (lower.includes('dinamis') || lower.includes('slug')) {
    return {
      title: 'QR Dinamis',
      category: 'dynamic',
    };
  }
  if (lower.includes('akun') || lower.includes('masuk') || lower.includes('keluar') || lower.includes('profil')) {
    return {
      title: 'Akun Pengguna',
      category: 'account',
    };
  }
  return {
    title: tone === 'error' ? 'Peringatan' : 'Informasi Studio',
    category: 'system',
  };
}

export default function App() {
  const [activeView, setActiveView] = useState<AppView>(() =>
    typeof window !== 'undefined' ? parseAppUrl(window.location.pathname).view : 'studio'
  );
  const [adminTab, setAdminTab] = useState<AdminSectionTab>(() =>
    typeof window !== 'undefined' ? parseAppUrl(window.location.pathname).adminTab : 'plans'
  );
  const [uiTheme, setUiTheme] = useState<UiTheme>(() => loadSavedTheme());
  const [config, setConfig] = useState<BarcodeConfig>(DEFAULT_BARCODE_CONFIG);
  const [pngScale, setPngScale] = useState<PngScale>(2);
  const [autoTestScanner, setAutoTestScanner] = useState(false);
  const [activeQrisData, setActiveQrisData] = useState<QrisParsedData | null>(null);
  const [resolvedDynamicSlug, setResolvedDynamicSlug] = useState<string | null>(null);
  const [resolvedDynamicLink, setResolvedDynamicLink] =
    useState<PublicDynamicQrResolution | null>(null);
  const [resolvedDynamicLoading, setResolvedDynamicLoading] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [pricingModalOpen, setPricingModalOpen] = useState(false);
  const [lockedFeatureKey, setLockedFeatureKey] = useState<FeatureKey | null>(null);
  const [googleResetFlowActive, setGoogleResetFlowActive] = useState(false);
  const [initialResetEmail, setInitialResetEmail] = useState<string | null>(null);
  const [initialResetCode, setInitialResetCode] = useState<string | null>(null);
  const [, setRenderState] = useState<RenderResult>({
    valid: true,
    error: null,
    width: 0,
    height: 0,
  });
  const [toast, setToast] = useState<ToastState | null>(null);

  const auth = useAuth();
  const { siteConfig, setSiteConfig } = useSiteConfig();

  const getFeatureDecision = useCallback(
    (key: FeatureKey) =>
      getFeatureAccessDecision(
        auth.user,
        siteConfig.featureAccess,
        siteConfig.featureLoginRequired,
        key
      ),
    [auth.user, siteConfig.featureAccess, siteConfig.featureLoginRequired]
  );

  const hasFeature = useCallback(
    (key: FeatureKey) =>
      hasFeatureAccess(
        auth.user,
        siteConfig.featureAccess,
        key,
        siteConfig.featureLoginRequired
      ),
    [auth.user, siteConfig.featureAccess, siteConfig.featureLoginRequired]
  );

  const handleRequirePremium = useCallback(
    (key: FeatureKey) => {
      const decision = getFeatureAccessDecision(
        auth.user,
        siteConfig.featureAccess,
        siteConfig.featureLoginRequired,
        key
      );
      if (decision === 'login_required') {
        const def = getFeatureDefinition(key);
        setToast({
          id: Date.now(),
          message: `Masuk atau daftar akun gratis untuk menggunakan "${def.label}".`,
          tone: 'success',
        });
        setAccountModalOpen(true);
        return;
      }
      setLockedFeatureKey(key);
      setPricingModalOpen(true);
    },
    [auth.user, siteConfig.featureAccess, siteConfig.featureLoginRequired]
  );

  const handleOpenPricing = useCallback(() => {
    setLockedFeatureKey(null);
    setPricingModalOpen(true);
  }, []);

  const { items: historyItems, saveItem, removeItem, clearAll } = useBarcodeHistory(
    auth.user,
    handleRequirePremium
  );
  const {
    notifications,
    unreadCount,
    addNotification,
    markAsRead,
    markAllRead,
    clearAll: clearNotifications,
    refreshNotifications,
  } = useNotifications(auth.user);

  const navigateToView = useCallback(
    (
      view: AppView,
      options?: {
        adminTab?: AdminSectionTab;
        replace?: boolean;
      }
    ) => {
      const nextAdminTab = options?.adminTab ?? adminTab;
      setActiveView(view);
      if (options?.adminTab) {
        setAdminTab(options.adminTab);
      }
      if (typeof window !== 'undefined') {
        const nextPath = buildAppPath(view, nextAdminTab);
        const currentNormalized = normalizeAppPathname(window.location.pathname);
        if (currentNormalized !== nextPath || window.location.search) {
          const method = options?.replace ? 'replaceState' : 'pushState';
          window.history[method]({ view, adminTab: nextAdminTab }, '', nextPath);
        }
        if (!options?.replace) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    },
    [adminTab]
  );

  const handleChangeAdminTab = useCallback((nextTab: AdminSectionTab) => {
    setActiveView('admin');
    setAdminTab(nextTab);
    if (typeof window !== 'undefined') {
      const nextPath = buildAppPath('admin', nextTab);
      if (normalizeAppPathname(window.location.pathname) !== nextPath) {
        window.history.pushState({ view: 'admin', adminTab: nextTab }, '', nextPath);
      }
    }
  }, []);

  // Normalize unrecognized paths cleanly on first mount and support browser Back/Forward
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const initial = parseAppUrl(window.location.pathname);
    if (!initial.recognized && !window.location.search) {
      window.history.replaceState(
        { view: 'studio', adminTab: 'plans' },
        '',
        '/studio'
      );
    }

    const handlePopState = () => {
      const parsed = parseAppUrl(window.location.pathname);
      setActiveView(parsed.view);
      setAdminTab(parsed.adminTab);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Update document title dynamically when route or siteTitle changes
  useEffect(() => {
    document.title = getRouteDocumentTitle(
      activeView,
      adminTab,
      siteConfig.siteTitle,
      typeof window !== 'undefined' ? window.location.pathname : '/'
    );
  }, [activeView, adminTab, siteConfig.siteTitle]);

  // Guard Admin view if session signs out or role changes
  useEffect(() => {
    if (activeView === 'admin' && !auth.isAuthLoading && auth.user?.role !== 'admin') {
      navigateToView('studio', { replace: true });
    }
  }, [activeView, auth.isAuthLoading, auth.user, navigateToView]);

  // Initialize AdSense slot push safely when banner slot is enabled
  useEffect(() => {
    if (
      activeView === 'admin' ||
      !siteConfig.adsenseSlotEnabled ||
      !siteConfig.adsenseClientId ||
      !siteConfig.adsenseBannerSlot
    ) {
      return;
    }
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      w.adsbygoogle = w.adsbygoogle || [];
      w.adsbygoogle.push({});
    } catch {
      // Ignore ad-blocker or pre-init errors silently
    }
  }, [
    activeView,
    siteConfig.adsenseBannerSlot,
    siteConfig.adsenseClientId,
    siteConfig.adsenseSlotEnabled,
  ]);

  const {
    links: dynamicLinks,
    loading: loadingDynamicLinks,
    refreshLinks: refreshDynamicLinks,
    upsertLink: saveDynamicLink,
    toggleActive: toggleDynamicActive,
    removeLink: removeDynamicLink,
    resolvePublicLink,
    unlockPublicLink,
    trackPublicEvent,
    fetchLinkAnalytics,
  } = useDynamicLinks(auth.user, handleRequirePremium);

  const openDynamicResolution = useCallback(
    async (rawSlug: string) => {
      const clean = rawSlug.trim();
      if (!clean) return;
      setResolvedDynamicSlug(clean);
      setResolvedDynamicLink(null);
      setResolvedDynamicLoading(true);
      try {
        // Track scan first so creator sees the updated count immediately on resolution
        await trackPublicEvent(clean, 'scan');
        const resolved = await resolvePublicLink(clean);
        setResolvedDynamicLink(resolved);
      } finally {
        setResolvedDynamicLoading(false);
      }
    },
    [resolvePublicLink, trackPublicEvent]
  );

  const handleRecordDynamicView = useCallback(
    async (slug: string) => {
      const updatedStats = await trackPublicEvent(slug, 'view');
      if (updatedStats) {
        setResolvedDynamicLink((prev) =>
          prev && prev.isOwner ? { ...prev, stats: updatedStats } : prev
        );
      }
    },
    [trackPublicEvent]
  );

  // Detect live ?d=<slug> Dynamic QR redirect visits and ?resetCode=... password reset links on load
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const slug = params.get('d');
      if (slug && slug.trim()) {
        void openDynamicResolution(slug.trim());
      }
      const resetCode = params.get('resetCode');
      const resetEmail = params.get('resetEmail');
      if ((resetCode && resetCode.trim()) || (resetEmail && resetEmail.trim())) {
        setInitialResetCode(resetCode?.trim() || null);
        setInitialResetEmail(resetEmail?.trim() || null);
        setAccountModalOpen(true);
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch {
      // Ignore invalid URL search
    }
  }, [openDynamicResolution]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-ui-theme', uiTheme);
    root.setAttribute('data-theme', uiTheme === 'dark-neon' ? 'dark' : 'light');
    if (uiTheme === 'dark-neon') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, uiTheme);
    } catch {
      // Ignore storage error
    }
  }, [uiTheme]);

  const notify = useCallback(
    (message: string, tone: 'success' | 'error' = 'success') => {
      setToast({ id: Date.now(), message, tone });
      const meta = inferNotificationMeta(message, tone);
      void addNotification({
        title: meta.title,
        message,
        tone,
        category: meta.category,
      });
    },
    [addNotification]
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleLoadInStudio = useCallback(
    (savedConfig: BarcodeConfig) => {
      setConfig({ ...DEFAULT_BARCODE_CONFIG, ...savedConfig });
      navigateToView('studio');
      notify('Desain dimuat ke Studio.', 'success');
    },
    [navigateToView, notify]
  );

  const handleSelectSymbology = useCallback(
    (format: BarcodeFormat, sampleValue: string) => {
      setConfig((prev) => ({ ...prev, format, value: sampleValue }));
      navigateToView('studio');
      notify(`Beralih ke simbologi ${format}.`, 'success');
    },
    [navigateToView, notify]
  );

  const handleOpenBatchItemInStudio = useCallback(
    (value: string) => {
      setConfig((prev) => ({ ...prev, value }));
      navigateToView('studio');
    },
    [navigateToView]
  );

  const handleTestDynamicScan = useCallback(
    (slug: string) => {
      void openDynamicResolution(slug);
    },
    [openDynamicResolution]
  );

  const handleEditDynamicInStudio = useCallback(
    (slug: string) => {
      setConfig((prev) => ({
        ...prev,
        format: 'QRCODE',
        qrMode: 'dynamic',
        dynamicSlug: slug,
      }));
      setResolvedDynamicSlug(null);
      setResolvedDynamicLink(null);
      navigateToView('studio');
      notify(`Mengelola QR Dinamis /${slug} di Studio.`, 'success');
    },
    [navigateToView, notify]
  );

  const handleApplyClonedConfig = useCallback(
    (clonedConfig: BarcodeConfig) => {
      setConfig({ ...DEFAULT_BARCODE_CONFIG, ...clonedConfig });
      navigateToView('studio');
      notify('Hasil kloning 100% dimuat sama persis ke Studio.', 'success');
    },
    [navigateToView, notify]
  );

  const handleUseScannedInStudio = useCallback(
    (value: string, format: BarcodeFormat) => {
      setConfig((prev) => ({
        ...prev,
        format,
        qrMode: 'static',
        value,
      }));
      navigateToView('studio');
      notify('Hasil pindai dimuat ke Studio.', 'success');
    },
    [navigateToView, notify]
  );

  const handleOpenScannerTest = useCallback(() => {
    setAutoTestScanner(true);
    navigateToView('scanner');
  }, [navigateToView]);

  const handleOpenQrisDesigner = useCallback(
    (parsedQris: QrisParsedData) => {
      setActiveQrisData(parsedQris);
      navigateToView('qris');
      notify(
        `QRIS ${parsedQris.merchantName} siap didesain ulang dengan tampilan modern.`,
        'success'
      );
    },
    [navigateToView, notify]
  );

  const handleStartGoogleLogin = useCallback(() => {
    setGoogleResetFlowActive(false);
    void auth.startGoogleLogin({
      onSuccess: (loggedUser) => {
        setAccountModalOpen(false);
        void refreshNotifications();
        notify(
          loggedUser
            ? `Berhasil masuk dengan Google (${loggedUser.email}).`
            : 'Berhasil masuk dengan Google.',
          'success'
        );
      },
      onError: (message) => {
        notify(message, 'error');
      },
    });
  }, [auth, notify, refreshNotifications]);

  const handleStartGoogleReset = useCallback(() => {
    setGoogleResetFlowActive(true);
    void auth.startGoogleLogin({
      onSuccess: (loggedUser) => {
        setAccountModalOpen(true);
        void refreshNotifications();
        notify(
          loggedUser
            ? `Gmail (${loggedUser.email}) terverifikasi. Masukkan kata sandi baru Anda.`
            : 'Gmail terverifikasi. Masukkan kata sandi baru Anda.',
          'success'
        );
      },
      onError: (message) => {
        setGoogleResetFlowActive(false);
        notify(message, 'error');
      },
    });
  }, [auth, notify, refreshNotifications]);

  return (
    <div className="min-h-screen flex flex-col text-[var(--text-primary)] overflow-x-clip">
      <TopBar
        activeView={activeView}
        onChangeView={navigateToView}
        uiTheme={uiTheme}
        onChangeTheme={setUiTheme}
        historyCount={historyItems.length}
        notifications={notifications}
        unreadNotifications={unreadCount}
        onMarkNotificationRead={(id) => {
          void markAsRead(id);
        }}
        onMarkAllNotificationsRead={() => {
          void markAllRead();
        }}
        onClearNotifications={() => {
          void clearNotifications();
        }}
        user={auth.user}
        isAuthLoading={auth.isAuthLoading}
        canClaimAdmin={auth.canClaimAdmin}
        menuLoginRequired={siteConfig.menuLoginRequired}
        onOpenAccountModal={() => setAccountModalOpen(true)}
        onOpenPricingModal={handleOpenPricing}
        onLogout={auth.logout}
      />

      <OfflineIndicator />

      {siteConfig.announcementEnabled && siteConfig.announcementText && (
        <div className="border-b ui-divider bg-[var(--accent-soft)]/55">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-center gap-2 text-xs text-[var(--text-primary)]">
            <Megaphone className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
            <span className="font-medium text-center">{siteConfig.announcementText}</span>
          </div>
        </div>
      )}

      <main className="flex-1" key={activeView}>
        {(() => {
          const configurableMeta = MENU_ACCESS_CATALOG.find(
            (m) => m.key === (activeView as ConfigurableMenuKey)
          );
          const menuRequiresLogin = Boolean(
            configurableMeta && siteConfig.menuLoginRequired?.[configurableMeta.key]
          );

          if (menuRequiresLogin && auth.isAuthLoading) {
            return (
              <section
                aria-busy="true"
                aria-label="Memeriksa akses menu"
                className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5 animate-pulse"
              >
                <div className="ui-panel rounded-2xl p-6 space-y-3">
                  <div className="h-4 w-44 rounded bg-[var(--well-bg)]" />
                  <div className="h-7 w-72 max-w-full rounded bg-[var(--well-bg)]" />
                </div>
                <div className="ui-panel rounded-2xl h-64 bg-[var(--well-bg)]/50" />
              </section>
            );
          }

          if (menuRequiresLogin && !auth.isAuthLoading && !auth.user && configurableMeta) {
            return (
              <section className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
                <div className="ui-panel rounded-3xl p-6 sm:p-9 max-w-xl mx-auto text-center space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-readable)] inline-flex items-center justify-center mx-auto">
                    <Lock className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-[var(--accent-readable)]">
                      Akses Menu Terproteksi Login
                    </div>
                    <h1 className="font-display text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                      {configurableMeta.label} memerlukan login akun
                    </h1>
                    <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                      {configurableMeta.description} Masuk atau daftar akun gratis terlebih dahulu untuk membuka menu ini.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setAccountModalOpen(true)}
                      className="btn btn-sm h-10 min-h-0 px-5 text-xs sm:text-sm rounded-xl ui-btn ui-btn-primary"
                    >
                      <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Masuk / Daftar Akun</span>
                    </button>
                    {activeView !== 'studio' && !siteConfig.menuLoginRequired?.studio && (
                      <button
                        type="button"
                        onClick={() => navigateToView('studio')}
                        className="btn btn-sm h-10 min-h-0 px-4 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
                      >
                        Kembali ke Studio
                      </button>
                    )}
                  </div>
                </div>
              </section>
            );
          }

          return (
            <>
              {activeView === 'studio' && (
                <StudioView
                  config={config}
                  onChangeConfig={setConfig}
                  pngScale={pngScale}
                  onChangePngScale={setPngScale}
                  onRenderStateChange={setRenderState}
                  onSaveToHistory={saveItem}
                  dynamicLinks={dynamicLinks}
                  loadingDynamicLinks={loadingDynamicLinks}
                  onRefreshDynamicLinks={refreshDynamicLinks}
                  onSaveDynamicLink={saveDynamicLink}
                  onToggleDynamicActive={toggleDynamicActive}
                  onRemoveDynamicLink={removeDynamicLink}
                  onTestDynamicScan={handleTestDynamicScan}
                  onFetchDynamicAnalytics={fetchLinkAnalytics}
                  onOpenScannerTest={handleOpenScannerTest}
                  onOpenAccountModal={() => setAccountModalOpen(true)}
                  isSignedIn={Boolean(auth.user)}
                  isAuthLoading={auth.isAuthLoading}
                  hasFeature={hasFeature}
                  getFeatureDecision={getFeatureDecision}
                  onRequirePremium={handleRequirePremium}
                  onNotify={notify}
                />
              )}

              {activeView === 'qris' && (
                <QrisDesignerView
                  initialQris={activeQrisData}
                  onQrisLoaded={setActiveQrisData}
                  hasFeature={hasFeature}
                  getFeatureDecision={getFeatureDecision}
                  onRequirePremium={handleRequirePremium}
                  onNotify={notify}
                />
              )}

              {activeView === 'scanner' && (
                <ScannerView
                  studioConfig={config}
                  autoTestStudio={autoTestScanner}
                  onConsumeAutoTest={() => setAutoTestScanner(false)}
                  onApplyClonedConfig={handleApplyClonedConfig}
                  onUseScannedInStudio={handleUseScannedInStudio}
                  onOpenDynamicSlug={handleTestDynamicScan}
                  onOpenQrisDesigner={handleOpenQrisDesigner}
                  hasFeature={hasFeature}
                  onRequirePremium={handleRequirePremium}
                  onNotify={notify}
                />
              )}

              {activeView === 'batch' && (
                <BatchView
                  baseConfig={config}
                  pngScale={pngScale}
                  onEditStyleInStudio={() => navigateToView('studio')}
                  onOpenItemInStudio={handleOpenBatchItemInStudio}
                  onOpenConfigInStudio={handleLoadInStudio}
                  hasFeature={hasFeature}
                  getFeatureDecision={getFeatureDecision}
                  onRequirePremium={handleRequirePremium}
                  onNotify={notify}
                />
              )}

              {activeView === 'history' && (
                <HistoryView
                  items={historyItems}
                  pngScale={pngScale}
                  onLoadInStudio={handleLoadInStudio}
                  onRemoveItem={removeItem}
                  onClearAll={clearAll}
                  onGoToStudio={() => navigateToView('studio')}
                  isAuthLoading={auth.isAuthLoading}
                  hasFeature={hasFeature}
                  getFeatureDecision={getFeatureDecision}
                  onRequirePremium={handleRequirePremium}
                  onNotify={notify}
                />
              )}

              {activeView === 'api' && (
                <ApiDocsView
                  user={auth.user}
                  isAuthLoading={auth.isAuthLoading}
                  canonicalOrigin={siteConfig.canonicalUrl}
                  siteConfig={siteConfig}
                  hasFeature={hasFeature}
                  getFeatureDecision={getFeatureDecision}
                  onRequirePremium={handleRequirePremium}
                  onOpenAccountModal={() => setAccountModalOpen(true)}
                  onNotify={notify}
                />
              )}

              {activeView === 'guide' && (
                <GuideView
                  activeFormat={config.format}
                  onSelectSymbology={handleSelectSymbology}
                  isAuthLoading={auth.isAuthLoading}
                  hasFeature={hasFeature}
                  getFeatureDecision={getFeatureDecision}
                  onRequirePremium={handleRequirePremium}
                />
              )}
            </>
          );
        })()}

        {activeView === 'user-panel' && (
          <UserPanelView
            user={auth.user}
            isAuthLoading={auth.isAuthLoading}
            canClaimAdmin={auth.canClaimAdmin}
            historyItems={historyItems}
            dynamicLinks={dynamicLinks}
            onNavigate={navigateToView}
            onEditDynamicSlug={handleEditDynamicInStudio}
            onOpenAccountModal={() => setAccountModalOpen(true)}
            onOpenPricingModal={handleOpenPricing}
            paymentContactUrl={siteConfig.paymentContactUrl}
            onVoucherRedeemed={async (message) => {
              await auth.refreshSession();
              void refreshNotifications();
              notify(message, 'success');
            }}
            onLogout={auth.logout}
            onNotify={notify}
          />
        )}

        {activeView === 'admin' && auth.isAuthLoading && (
          <section
            aria-busy="true"
            aria-label="Memuat Panel Admin"
            className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-5 animate-pulse"
          >
            <div className="ui-panel rounded-2xl p-6 space-y-3">
              <div className="h-4 w-36 rounded bg-[var(--well-bg)]" />
              <div className="h-7 w-64 rounded bg-[var(--well-bg)]" />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="ui-panel rounded-2xl p-5 h-36 space-y-3">
                  <div className="h-3.5 w-28 rounded bg-[var(--well-bg)]" />
                  <div className="h-7 w-20 rounded bg-[var(--well-bg)]" />
                  <div className="h-3 w-full rounded bg-[var(--well-bg)]" />
                </div>
              ))}
            </div>
          </section>
        )}

        {activeView === 'admin' && !auth.isAuthLoading && auth.user?.role === 'admin' && (
          <AdminView
            currentUserEmail={auth.user.email}
            storageMode={auth.storageMode}
            activeTab={adminTab}
            onChangeTab={handleChangeAdminTab}
            onPublicConfigUpdated={setSiteConfig}
            onNotify={notify}
          />
        )}

        {activeView !== 'admin' &&
          siteConfig.adsenseSlotEnabled &&
          siteConfig.adsenseClientId &&
          siteConfig.adsenseBannerSlot && (
            <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 pt-4">
              <div className="ui-well rounded-2xl p-3 text-center overflow-hidden">
                <ins
                  className="adsbygoogle block"
                  style={{ display: 'block' }}
                  data-ad-client={siteConfig.adsenseClientId}
                  data-ad-slot={siteConfig.adsenseBannerSlot}
                  data-ad-format="auto"
                  data-full-width-responsive="true"
                />
              </div>
            </div>
          )}
      </main>

      <footer className="border-t ui-divider mt-10 pb-28 md:pb-0">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
          <div className="text-center sm:text-left">
            GarisKode · Generator Barcode 1D &amp; QR Code Statis/Dinamis
          </div>
          <nav
            aria-label="Tautan footer"
            className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5"
          >
            <button
              type="button"
              onClick={() => navigateToView('studio')}
              className="hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              Studio
            </button>
            <button
              type="button"
              onClick={() => navigateToView('qris')}
              className="hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              Desain QRIS
            </button>
            <button
              type="button"
              onClick={() => navigateToView('scanner')}
              className="hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              Pindai
            </button>
            <button
              type="button"
              onClick={() => navigateToView('api')}
              className="hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              API
            </button>
            <button
              type="button"
              onClick={() => navigateToView('guide')}
              className="hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              Panduan
            </button>
            <button
              type="button"
              onClick={() => navigateToView('user-panel')}
              className="hover:text-[var(--text-primary)] transition-colors cursor-pointer"
            >
              Panel User
            </button>
            {!auth.isAuthLoading && auth.user?.role === 'admin' && (
              <button
                type="button"
                onClick={() => navigateToView('admin')}
                className="font-semibold text-[var(--accent-readable)] hover:underline cursor-pointer"
              >
                Panel Admin
              </button>
            )}
          </nav>
        </div>
      </footer>

      {/* Smooth Floating Mobile Bottom Navigation Pill (collapses smoothly on scroll) */}
      <SmoothBottomNav
        activeView={activeView}
        onChangeView={navigateToView}
        user={auth.user}
        isAuthLoading={auth.isAuthLoading}
        menuLoginRequired={siteConfig.menuLoginRequired}
      />

      {/* Account Auth & Profile Modal */}
      <AccountModal
        open={accountModalOpen}
        onClose={() => {
          setAccountModalOpen(false);
          setGoogleResetFlowActive(false);
        }}
        user={auth.user}
        isAuthLoading={auth.isAuthLoading}
        canClaimAdmin={auth.canClaimAdmin}
        canResetViaGoogle={auth.canResetViaGoogle}
        googleResetFlowActive={googleResetFlowActive}
        onDismissGoogleReset={() => setGoogleResetFlowActive(false)}
        storageMode={auth.storageMode}
        googleOAuthConfigured={auth.googleOAuthConfigured}
        emailResetConfigured={auth.emailResetConfigured}
        googlePending={auth.googlePending}
        initialResetEmail={initialResetEmail}
        initialResetCode={initialResetCode}
        onClearInitialReset={() => {
          setInitialResetEmail(null);
          setInitialResetCode(null);
        }}
        onLoginEmail={auth.loginWithEmail}
        onRegisterEmail={auth.registerWithEmail}
        onStartGoogleLogin={handleStartGoogleLogin}
        onStartGoogleReset={handleStartGoogleReset}
        onClaimAdmin={auth.claimAdminAccess}
        onOpenAdminPanel={() => navigateToView('admin')}
        onOpenPricingModal={handleOpenPricing}
        onUpdateProfileName={auth.updateProfileName}
        onRequestPasswordReset={auth.requestPasswordReset}
        onConfirmPasswordReset={auth.confirmPasswordReset}
        onChangePassword={auth.changePassword}
        onResetPasswordViaGoogle={auth.resetPasswordViaGoogle}
        onLogout={auth.logout}
        onNotify={notify}
      />

      {/* Free vs Premium Packages Modal */}
      <PricingModal
        open={pricingModalOpen}
        onClose={() => {
          setPricingModalOpen(false);
          setLockedFeatureKey(null);
        }}
        user={auth.user}
        isAuthLoading={auth.isAuthLoading}
        featureAccess={siteConfig.featureAccess}
        featureLoginRequired={siteConfig.featureLoginRequired}
        premiumPackages={siteConfig.premiumPackages}
        paymentContactNote={siteConfig.paymentContactNote}
        paymentContactUrl={siteConfig.paymentContactUrl}
        lockedFeatureKey={lockedFeatureKey}
        onOpenAccountModal={() => setAccountModalOpen(true)}
        onVoucherRedeemed={async (message) => {
          await auth.refreshSession();
          void refreshNotifications();
          notify(message, 'success');
        }}
      />

      {/* Dynamic QR Redirect / Live Resolver Modal */}
      {resolvedDynamicSlug && (
        <DynamicRedirectModal
          slug={resolvedDynamicSlug}
          link={resolvedDynamicLink}
          loading={resolvedDynamicLoading}
          onClose={() => {
            setResolvedDynamicSlug(null);
            setResolvedDynamicLink(null);
            if (window.location.search.includes('d=')) {
              window.history.replaceState({}, '', window.location.pathname);
            }
          }}
          onEditInStudio={handleEditDynamicInStudio}
          onRecordView={handleRecordDynamicView}
          onUnlockLink={unlockPublicLink}
          onUnlockedState={setResolvedDynamicLink}
        />
      )}

      {/* Accessible Non-Blocking Feedback Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          style={{ backgroundColor: 'var(--toast-bg)', color: 'var(--toast-text)' }}
          className="fixed bottom-24 md:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 flex items-center gap-2.5 px-4 py-3 text-sm font-medium rounded-xl shadow-xl border border-white/10 sm:max-w-sm animate-fade-in"
        >
          {toast.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
          ) : (
            <XCircle className="w-4 h-4 text-red-400 shrink-0" aria-hidden="true" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
