import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  CopyPlus,
  Crown,
  ExternalLink,
  Globe,
  KeyRound,
  Lock,
  LogIn,
  Megaphone,
  Plus,
  RefreshCw,
  Save,
  Search,
  SearchCheck,
  ShieldCheck,
  Ticket,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  ALL_FREE_FEATURE_ACCESS,
  ALL_GUEST_FEATURE_LOGIN,
  ALL_PREMIUM_FEATURE_ACCESS,
  ALL_PUBLIC_MENU_LOGIN,
  ALL_REQUIRED_FEATURE_LOGIN,
  ALL_REQUIRED_MENU_LOGIN,
  buildPerksFromIncludedFeatures,
  cloneDefaultPremiumPackages,
  DEFAULT_FEATURE_ACCESS,
  DEFAULT_FEATURE_LOGIN_REQUIRED,
  DEFAULT_MENU_LOGIN_REQUIRED,
  DEFAULT_PAYMENT_CONTACT_NOTE,
  FEATURE_CATALOG,
  FEATURE_GROUPS,
  formatDurationLabel,
  formatPriceIdr,
  getPackageBadgeLabels,
  getPremiumFeatureKeys,
  MENU_ACCESS_CATALOG,
  type ConfigurableMenuKey,
  type DurationUnit,
  type FeatureAccessMode,
  type FeatureKey,
  type PlanTier,
  type PremiumPackage,
} from '../../server/planHelpers';
import type {
  AdminSectionTab,
  AdminUserSummary,
  PublicSiteConfig,
  RobotsMetaPolicy,
  SiteSettings,
  StorageMode,
  UserRole,
} from '../types/barcode';
import { parseApiJson } from '../utils/apiClient';
import { formatRemainingPlanLabel } from '../utils/featureAccess';
import { ThemedSelect } from './ThemedSelect';
import { AdminVoucherPanel } from './AdminVoucherPanel';

interface AdminViewProps {
  currentUserEmail: string;
  storageMode: StorageMode;
  activeTab?: AdminSectionTab;
  onChangeTab?: (tab: AdminSectionTab) => void;
  onPublicConfigUpdated: (config: PublicSiteConfig) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

interface AdminApiKeyRow {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  name: string;
  keyPrefix: string;
  requestCount: number;
  lastUsedAt: string | null;
  createdAt: string;
}

const EMPTY_SETTINGS: SiteSettings = {
  siteTitle: 'GarisKode — Generator Barcode',
  siteDescription:
    'Studio web generator barcode profesional dengan kustomisasi warna, pemeriksa kontras pemindaian, dan ekspor PNG resolusi tinggi serta vektor SVG.',
  canonicalUrl: 'https://gariskode.my.id',
  robotsMeta: 'index, follow',
  gscVerificationToken: '',
  bingVerificationToken: '',
  metaDomainVerification: '',
  adsenseClientId: '',
  adsenseAutoAdsEnabled: true,
  adsenseSlotEnabled: false,
  adsenseBannerSlot: '',
  adsTxtContent: '',
  gaMeasurementId: '',
  gtmContainerId: '',
  robotsTxtContent: '',
  announcementEnabled: false,
  announcementText: '',
  featureAccess: { ...DEFAULT_FEATURE_ACCESS },
  featureLoginRequired: { ...DEFAULT_FEATURE_LOGIN_REQUIRED },
  menuLoginRequired: { ...DEFAULT_MENU_LOGIN_REQUIRED },
  premiumPackages: cloneDefaultPremiumPackages(),
  paymentContactNote: DEFAULT_PAYMENT_CONTACT_NOTE,
  paymentContactUrl: '',
  apiEnabled: true,
  apiPublicEnabled: true,
  apiAllowKeyCreation: true,
  apiMaxKeysPerUser: 5,
  apiMaxKeysPerPremium: 15,
  apiPublicLimitPerMin: 60,
  apiUserLimitPerMin: 300,
  apiPremiumLimitPerMin: 1000,
  updatedAt: '',
  updatedBy: null,
};

const ROBOTS_OPTIONS: { value: RobotsMetaPolicy; label: string }[] = [
  { value: 'index, follow', label: 'index, follow (Izinkan Google mengindeks)' },
  { value: 'noindex, follow', label: 'noindex, follow (Sembunyikan dari hasil cari)' },
  { value: 'index, nofollow', label: 'index, nofollow' },
  { value: 'noindex, nofollow', label: 'noindex, nofollow' },
];

function extractAdSenseInput(raw: string): string {
  const match = raw.match(/ca-pub-\d{10,20}/i);
  if (match) return match[0].toLowerCase();
  const bare = raw.match(/pub-(\d{10,20})/i);
  if (bare) return `ca-pub-${bare[1]}`;
  return raw;
}

function extractMetaTokenInput(raw: string): string {
  if (raw.includes('<') && raw.includes('content=')) {
    const match = raw.match(/content\s*=\s*["']([^"']+)["']/i);
    if (match?.[1]) return match[1].trim();
  }
  return raw;
}

function extractGaInput(raw: string): string {
  const match = raw.match(/G-[A-Z0-9]{4,20}/i);
  return match ? match[0].toUpperCase() : raw;
}

function extractGtmInput(raw: string): string {
  const match = raw.match(/GTM-[A-Z0-9]{4,16}/i);
  return match ? match[0].toUpperCase() : raw;
}

export function AdminView({
  currentUserEmail,
  storageMode,
  activeTab: controlledTab,
  onChangeTab,
  onPublicConfigUpdated,
  onNotify,
}: AdminViewProps) {
  const [internalTab, setInternalTab] = useState<AdminSectionTab>('plans');
  const activeTab = controlledTab ?? internalTab;
  const handleSelectTab = (tab: AdminSectionTab) => {
    setInternalTab(tab);
    onChangeTab?.(tab);
  };
  const [settings, setSettings] = useState<SiteSettings>(EMPTY_SETTINGS);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);
  const [generatingResetForId, setGeneratingResetForId] = useState<string | null>(null);
  const [featureFilter, setFeatureFilter] = useState('');
  const [editingPlanUser, setEditingPlanUser] = useState<AdminUserSummary | null>(null);
  const [planTierDraft, setPlanTierDraft] = useState<PlanTier>('premium');
  const [planDurationValueDraft, setPlanDurationValueDraft] = useState<number>(1);
  const [planDurationUnitDraft, setPlanDurationUnitDraft] = useState<DurationUnit>('months');
  const [planLifetimeDraft, setPlanLifetimeDraft] = useState<boolean>(false);
  const [planExtendDraft, setPlanExtendDraft] = useState<boolean>(true);
  const [savingUserPlan, setSavingUserPlan] = useState(false);
  const [generatedReset, setGeneratedReset] = useState<{
    email: string;
    code: string;
    expiresAt: string;
  } | null>(null);
  const [copiedResetCode, setCopiedResetCode] = useState(false);
  const [copiedResetLink, setCopiedResetLink] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedHead, setCopiedHead] = useState(false);
  const [adminApiKeys, setAdminApiKeys] = useState<AdminApiKeyRow[]>([]);
  const [adminApiTotalRequests, setAdminApiTotalRequests] = useState(0);
  const [loadingAdminApiKeys, setLoadingAdminApiKeys] = useState(false);
  const [revokingAdminKeyId, setRevokingAdminKeyId] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoadingSettings(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/settings', { credentials: 'include' });
      const data = await parseApiJson<{ settings?: SiteSettings; error?: string }>(res);
      if (!res.ok || !data.settings) {
        throw new Error(data.error || 'Gagal memuat pengaturan admin.');
      }
      const mergedAccess = {
        ...DEFAULT_FEATURE_ACCESS,
        ...(data.settings.featureAccess || {}),
      };
      const mergedFeatureLogin = {
        ...DEFAULT_FEATURE_LOGIN_REQUIRED,
        ...(data.settings.featureLoginRequired || {}),
      };
      const mergedMenuLogin = {
        ...DEFAULT_MENU_LOGIN_REQUIRED,
        ...(data.settings.menuLoginRequired || {}),
      };
      const defaultKeys = getPremiumFeatureKeys(mergedAccess);
      setSettings({
        ...EMPTY_SETTINGS,
        ...data.settings,
        featureAccess: mergedAccess,
        featureLoginRequired: mergedFeatureLogin,
        menuLoginRequired: mergedMenuLogin,
        premiumPackages: Array.isArray(data.settings.premiumPackages)
          ? data.settings.premiumPackages.map((pkg) => ({
              ...pkg,
              autoSavingsBadge:
                typeof pkg.autoSavingsBadge === 'boolean' ? pkg.autoSavingsBadge : true,
              includedFeatures: Array.isArray(pkg.includedFeatures)
                ? pkg.includedFeatures
                : [...defaultKeys],
            }))
          : cloneDefaultPremiumPackages(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat pengaturan.');
    } finally {
      setLoadingSettings(false);
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const res = await fetch('/api/admin/users', { credentials: 'include' });
      const data = await parseApiJson<{ users?: AdminUserSummary[]; error?: string }>(res);
      if (!res.ok || !data.users) {
        throw new Error(data.error || 'Gagal memuat daftar pengguna.');
      }
      setUsers(data.users);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat daftar pengguna.', 'error');
    } finally {
      setLoadingUsers(false);
    }
  }, [onNotify]);

  const loadAdminApiKeys = useCallback(async () => {
    setLoadingAdminApiKeys(true);
    try {
      const res = await fetch('/api/admin/api-keys', { credentials: 'include' });
      const data = await parseApiJson<{
        totalActiveKeys?: number;
        totalRequests?: number;
        keys?: AdminApiKeyRow[];
        error?: string;
      }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memuat daftar API Key.');
      }
      setAdminApiKeys(Array.isArray(data.keys) ? data.keys : []);
      setAdminApiTotalRequests(Number(data.totalRequests) || 0);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memuat daftar API Key.', 'error');
    } finally {
      setLoadingAdminApiKeys(false);
    }
  }, [onNotify]);

  const handleAdminRevokeApiKey = async (keyItem: AdminApiKeyRow) => {
    setRevokingAdminKeyId(keyItem.id);
    try {
      const res = await fetch(`/api/admin/api-keys/${encodeURIComponent(keyItem.id)}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      const data = await parseApiJson<{ error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mencabut API Key.');
      }
      setAdminApiKeys((prev) => prev.filter((k) => k.id !== keyItem.id));
      onNotify(`API Key "${keyItem.name}" (${keyItem.userEmail}) berhasil dicabut.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mencabut API Key.', 'error');
    } finally {
      setRevokingAdminKeyId(null);
    }
  };

  useEffect(() => {
    void loadSettings();
    void loadUsers();
    void loadAdminApiKeys();
  }, [loadSettings, loadUsers, loadAdminApiKeys]);

  const handleSave = async () => {
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      });
      const data = await parseApiJson<{
        settings?: SiteSettings;
        publicConfig?: PublicSiteConfig;
        error?: string;
      }>(res);
      if (!res.ok || !data.settings) {
        throw new Error(data.error || 'Gagal menyimpan pengaturan.');
      }
      setSettings(data.settings);
      if (data.publicConfig) {
        onPublicConfigUpdated(data.publicConfig);
      }
      onNotify('Pengaturan website berhasil disimpan dan diterapkan langsung.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.';
      setErrorMsg(msg);
      onNotify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleUserRole = async (target: AdminUserSummary) => {
    const nextRole: UserRole = target.role === 'admin' ? 'user' : 'admin';
    setUpdatingRoleId(target.id);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(target.id)}/role`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await parseApiJson<{ error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengubah peran pengguna.');
      }
      await loadUsers();
      onNotify(
        `Peran ${target.email} diubah menjadi ${nextRole === 'admin' ? 'Admin' : 'Pengguna'}.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah peran.', 'error');
    } finally {
      setUpdatingRoleId(null);
    }
  };

  const handleGenerateResetCode = async (target: AdminUserSummary) => {
    setGeneratingResetForId(target.id);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(target.id)}/reset-code`, {
        method: 'POST',
        credentials: 'include',
      });
      const data = await parseApiJson<{
        code?: string;
        expiresAt?: string;
        email?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data.code) {
        throw new Error(data.error || 'Gagal membuat kode reset kata sandi.');
      }
      setGeneratedReset({
        email: data.email || target.email,
        code: data.code,
        expiresAt: data.expiresAt || '',
      });
      setCopiedResetCode(false);
      setCopiedResetLink(false);
      onNotify(`Kode reset 15 menit dibuat untuk ${target.email}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat kode reset.', 'error');
    } finally {
      setGeneratingResetForId(null);
    }
  };

  const openUserPlanEditor = (target: AdminUserSummary) => {
    setEditingPlanUser(target);
    if (target.isPremiumActive) {
      setPlanTierDraft('premium');
      setPlanLifetimeDraft(target.isPremiumLifetime);
      setPlanExtendDraft(!target.isPremiumLifetime);
    } else {
      setPlanTierDraft(target.planTier === 'premium' ? 'premium' : 'free');
      setPlanLifetimeDraft(false);
      setPlanExtendDraft(false);
    }
    setPlanDurationValueDraft(1);
    setPlanDurationUnitDraft('months');
  };

  const handleSaveUserPlan = async () => {
    if (!editingPlanUser) return;
    setSavingUserPlan(true);
    try {
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(editingPlanUser.id)}/subscription`,
        {
          method: 'PATCH',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            planTier: planTierDraft,
            durationValue: planDurationValueDraft,
            durationUnit: planDurationUnitDraft,
            lifetime: planLifetimeDraft,
            extendExisting: planExtendDraft,
          }),
        }
      );
      const data = await parseApiJson<{ user?: AdminUserSummary; error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memperbarui paket pengguna.');
      }
      await loadUsers();
      setEditingPlanUser(null);
      onNotify(
        planTierDraft === 'free'
          ? `Paket ${editingPlanUser.email} diubah ke Free.`
          : planLifetimeDraft
            ? `Paket ${editingPlanUser.email} diaktifkan ke Premium Selamanya.`
            : `Paket ${editingPlanUser.email} diatur ke Premium (${formatDurationLabel(
                planDurationValueDraft,
                planDurationUnitDraft
              )}).`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memperbarui paket pengguna.', 'error');
    } finally {
      setSavingUserPlan(false);
    }
  };

  const setFeatureMode = (key: FeatureKey, mode: FeatureAccessMode) => {
    setSettings((prev) => ({
      ...prev,
      featureAccess: {
        ...prev.featureAccess,
        [key]: mode,
      },
      featureLoginRequired:
        mode === 'premium'
          ? {
              ...prev.featureLoginRequired,
              [key]: true,
            }
          : prev.featureLoginRequired,
    }));
  };

  const setFeatureLoginRequired = (key: FeatureKey, required: boolean) => {
    setSettings((prev) => ({
      ...prev,
      featureLoginRequired: {
        ...prev.featureLoginRequired,
        [key]: required,
      },
    }));
  };

  const setMenuLoginRequired = (key: ConfigurableMenuKey, required: boolean) => {
    setSettings((prev) => ({
      ...prev,
      menuLoginRequired: {
        ...prev.menuLoginRequired,
        [key]: required,
      },
    }));
  };

  const handleAddPackage = () => {
    if (settings.premiumPackages.length >= 12) {
      onNotify('Maksimal 12 paket Premium dapat dibuat.', 'error');
      return;
    }
    const nextNum = settings.premiumPackages.length + 1;
    const activePremiumKeys = getPremiumFeatureKeys(settings.featureAccess);
    const newPkg: PremiumPackage = {
      id: `pkg_${Date.now()}_${nextNum}`,
      name: `Paket Premium ${nextNum}`,
      tagline: 'Akses penuh fitur Studio & ekspor profesional',
      priceIdr: 49000,
      durationValue: 1,
      durationUnit: 'months',
      badge: '',
      autoSavingsBadge: true,
      highlighted: false,
      active: true,
      includedFeatures: [...activePremiumKeys],
      perks: buildPerksFromIncludedFeatures(activePremiumKeys, settings.featureAccess),
    };
    setSettings((prev) => ({
      ...prev,
      premiumPackages: [...prev.premiumPackages, newPkg],
    }));
  };

  const updatePackage = (id: string, patch: Partial<PremiumPackage>) => {
    setSettings((prev) => ({
      ...prev,
      premiumPackages: prev.premiumPackages.map((pkg) =>
        pkg.id === id ? { ...pkg, ...patch } : pkg
      ),
    }));
  };

  const setPackageIncludedFeatures = (id: string, nextKeys: FeatureKey[]) => {
    setSettings((prev) => ({
      ...prev,
      premiumPackages: prev.premiumPackages.map((pkg) => {
        if (pkg.id !== id) return pkg;
        return {
          ...pkg,
          includedFeatures: nextKeys,
          perks: buildPerksFromIncludedFeatures(nextKeys, prev.featureAccess),
        };
      }),
    }));
  };

  const togglePackageFeature = (id: string, key: FeatureKey) => {
    setSettings((prev) => ({
      ...prev,
      premiumPackages: prev.premiumPackages.map((pkg) => {
        if (pkg.id !== id) return pkg;
        const current = Array.isArray(pkg.includedFeatures) ? pkg.includedFeatures : [];
        const exists = current.includes(key);
        const nextKeys = exists ? current.filter((k) => k !== key) : [...current, key];
        return {
          ...pkg,
          includedFeatures: nextKeys,
          perks: buildPerksFromIncludedFeatures(nextKeys, prev.featureAccess),
        };
      }),
    }));
  };

  const duplicatePackage = (pkg: PremiumPackage) => {
    if (settings.premiumPackages.length >= 12) {
      onNotify('Maksimal 12 paket Premium.', 'error');
      return;
    }
    const copy: PremiumPackage = {
      ...pkg,
      id: `pkg_${Date.now()}_copy`,
      name: `${pkg.name} (Salinan)`,
      highlighted: false,
      includedFeatures: [...(pkg.includedFeatures || [])],
      perks: [...pkg.perks],
    };
    setSettings((prev) => ({
      ...prev,
      premiumPackages: [...prev.premiumPackages, copy],
    }));
  };

  const removePackage = (id: string) => {
    setSettings((prev) => ({
      ...prev,
      premiumPackages: prev.premiumPackages.filter((p) => p.id !== id),
    }));
  };

  const premiumCatalogFeatures = useMemo(
    () => FEATURE_CATALOG.filter((def) => settings.featureAccess[def.key] === 'premium'),
    [settings.featureAccess]
  );

  const featureCounts = useMemo(() => {
    let free = 0;
    let premium = 0;
    let loginRequired = 0;
    for (const def of FEATURE_CATALOG) {
      const isPrem = settings.featureAccess[def.key] === 'premium';
      if (isPrem) {
        premium += 1;
        loginRequired += 1;
      } else {
        free += 1;
        if (settings.featureLoginRequired?.[def.key]) {
          loginRequired += 1;
        }
      }
    }
    const menuRequired = MENU_ACCESS_CATALOG.filter(
      (menu) => Boolean(settings.menuLoginRequired?.[menu.key])
    ).length;
    return { free, premium, loginRequired, menuRequired };
  }, [settings.featureAccess, settings.featureLoginRequired, settings.menuLoginRequired]);

  const headPreview = useMemo(() => {
    const lines: string[] = [
      `<title>${settings.siteTitle}</title>`,
      `<meta name="description" content="${settings.siteDescription}" />`,
      `<link rel="canonical" href="${settings.canonicalUrl}" />`,
      `<meta name="robots" content="${settings.robotsMeta}" />`,
    ];
    if (settings.gscVerificationToken.trim()) {
      lines.push(
        `<meta name="google-site-verification" content="${settings.gscVerificationToken.trim()}" />`
      );
    }
    if (settings.bingVerificationToken.trim()) {
      lines.push(`<meta name="msvalidate.01" content="${settings.bingVerificationToken.trim()}" />`);
    }
    if (settings.metaDomainVerification.trim()) {
      lines.push(
        `<meta name="facebook-domain-verification" content="${settings.metaDomainVerification.trim()}" />`
      );
    }
    if (settings.adsenseClientId.trim()) {
      lines.push(`<meta name="google-adsense-account" content="${settings.adsenseClientId.trim()}" />`);
      if (settings.adsenseAutoAdsEnabled) {
        lines.push(
          `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${settings.adsenseClientId.trim()}" crossorigin="anonymous"></script>`
        );
      }
    }
    if (settings.gaMeasurementId.trim()) {
      lines.push(
        `<script async src="https://www.googletagmanager.com/gtag/js?id=${settings.gaMeasurementId.trim()}"></script>`
      );
    }
    if (settings.gtmContainerId.trim()) {
      lines.push(`<!-- Google Tag Manager: ${settings.gtmContainerId.trim()} -->`);
    }
    return lines.join('\n');
  }, [settings]);

  const handleCopyHead = async () => {
    try {
      await navigator.clipboard.writeText(headPreview);
      setCopiedHead(true);
      setTimeout(() => setCopiedHead(false), 1800);
    } catch {
      onNotify('Gagal menyalin pratinjau tag.', 'error');
    }
  };

  const handleGenerateAdsTxt = () => {
    const id = extractAdSenseInput(settings.adsenseClientId).trim();
    if (!/^ca-pub-\d{10,20}$/.test(id)) {
      onNotify('Isi ID Publisher AdSense (ca-pub-...) terlebih dahulu.', 'error');
      return;
    }
    const pubOnly = id.replace(/^ca-/, '');
    setSettings((prev) => ({
      ...prev,
      adsenseClientId: id,
      adsTxtContent: `google.com, ${pubOnly}, DIRECT, f08c47fec0942fa0`,
    }));
    onNotify('Baris ads.txt berhasil dibuat dari ID Publisher AdSense.', 'success');
  };

  const formattedUpdatedAt = useMemo(() => {
    if (!settings.updatedAt || settings.updatedAt.startsWith('1970-')) return 'Belum disimpan';
    try {
      return new Intl.DateTimeFormat('id-ID', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(settings.updatedAt));
    } catch {
      return settings.updatedAt;
    }
  }, [settings.updatedAt]);

  return (
    <section className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-12 animate-fade-in">
      {/* Top Admin Header */}
      <div className="ui-panel rounded-3xl p-5 sm:p-6 mb-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl ui-btn-primary inline-flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-white" aria-hidden="true" />
            </span>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--text-primary)] tracking-tight">
              Panel Admin Website
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--text-muted)]">
            <span>Admin aktif: {currentUserEmail}</span>
            <span aria-hidden="true">·</span>
            <span>
              Penyimpanan: {storageMode === 'cloudflare-d1' ? 'Cloudflare D1' : 'Server Lokal'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">Terakhir diperbarui: {formattedUpdatedAt}</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadSettings()}
            disabled={loadingSettings || saving}
            className="btn h-10 min-h-0 px-4 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
          >
            <RefreshCw
              className={`w-4 h-4 ${loadingSettings ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Muat Ulang</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || loadingSettings}
            className="btn h-10 min-h-0 px-5 text-xs sm:text-sm rounded-xl ui-btn ui-btn-primary"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mb-5 px-4 py-3 rounded-2xl bg-red-500/12 border border-red-500/30 text-xs sm:text-sm text-red-400"
        >
          {errorMsg}
        </div>
      )}

      {/* Segmented Section Tabs */}
      <div className="ui-well p-1.5 rounded-2xl flex items-center gap-1.5 overflow-x-auto md:flex-wrap mb-6">
        {(
          [
            { id: 'plans', label: 'Paket & Fitur', Icon: Crown },
            { id: 'vouchers', label: 'Voucher Promo', Icon: Ticket },
            { id: 'api', label: 'Pengaturan API', Icon: Code2 },
            { id: 'users', label: 'Pengguna', Icon: Users },
            { id: 'adsense', label: 'AdSense & ads.txt', Icon: Megaphone },
            { id: 'search', label: 'Analytics & GSC', Icon: SearchCheck },
            { id: 'seo', label: 'SEO & Domain', Icon: Globe },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleSelectTab(id)}
              className={`shrink-0 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                active
                  ? 'ui-mode-active'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--accent-soft)]/50'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Main Content Area */}
      {loadingSettings ? (
        <div className="ui-panel rounded-3xl p-8 text-center text-sm text-[var(--text-muted)]">
          Memuat konfigurasi website...
        </div>
      ) : (
        <div className="ui-panel rounded-3xl p-5 sm:p-7 space-y-7">
          {activeTab === 'vouchers' && (
            <AdminVoucherPanel
              premiumPackages={settings.premiumPackages}
              onNotify={onNotify}
            />
          )}

          {activeTab === 'plans' && (
            <div className="space-y-8">
              {/* Menu Login Access Matrix */}
              <div className="space-y-3.5">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                      Kontrol Login Menu Navigasi
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5 tabular-nums">
                      Tentukan menu mana yang bebas dibuka langsung (Tanpa Login) atau mewajibkan akun login terlebih dahulu · {featureCounts.menuRequired} dari {MENU_ACCESS_CATALOG.length} menu Wajib Login.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          menuLoginRequired: { ...ALL_PUBLIC_MENU_LOGIN },
                        }))
                      }
                      className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary whitespace-nowrap shrink-0"
                    >
                      Semua Tanpa Login
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          menuLoginRequired: { ...ALL_REQUIRED_MENU_LOGIN },
                        }))
                      }
                      className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary whitespace-nowrap shrink-0"
                    >
                      Semua Wajib Login
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          menuLoginRequired: { ...DEFAULT_MENU_LOGIN_REQUIRED },
                        }))
                      }
                      className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary whitespace-nowrap shrink-0"
                    >
                      Reset Default
                    </button>
                  </div>
                </div>

                <div className="border ui-divider rounded-2xl divide-y ui-divider overflow-hidden">
                  {MENU_ACCESS_CATALOG.map((menu) => {
                    const requiresLogin = Boolean(settings.menuLoginRequired?.[menu.key]);
                    return (
                      <div
                        key={menu.key}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[var(--accent-soft)]/20 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                            {menu.label}
                          </div>
                          <p className="text-[11px] sm:text-xs text-[var(--text-muted)] mt-0.5">
                            {menu.description}
                          </p>
                        </div>

                        <div
                          role="group"
                          aria-label={`Syarat login ${menu.label}`}
                          className="ui-well inline-flex p-1 rounded-xl shrink-0 self-start sm:self-center"
                        >
                          <button
                            type="button"
                            onClick={() => setMenuLoginRequired(menu.key, false)}
                            className={`min-h-[32px] px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                              !requiresLogin
                                ? 'ui-seg-active'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            Tanpa Login
                          </button>
                          <button
                            type="button"
                            onClick={() => setMenuLoginRequired(menu.key, true)}
                            className={`min-h-[32px] px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                              requiresLogin
                                ? 'ui-mode-active'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <LogIn className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>Wajib Login</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Feature Access Matrix */}
              <div className="pt-7 border-t ui-divider space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                      Pengaturan Fitur: Free / Premium &amp; Syarat Login
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5 tabular-nums">
                      Atur paket fitur (Free / Premium) sekaligus apakah fitur Free boleh dipakai tamu (Tanpa Login) atau harus masuk akun · {featureCounts.free} Free · {featureCounts.premium} Premium · {featureCounts.loginRequired} Wajib Login.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          featureAccess: { ...ALL_FREE_FEATURE_ACCESS },
                        }))
                      }
                      className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary whitespace-nowrap shrink-0"
                    >
                      Semua Free
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          featureAccess: { ...ALL_PREMIUM_FEATURE_ACCESS },
                          featureLoginRequired: { ...ALL_REQUIRED_FEATURE_LOGIN },
                        }))
                      }
                      className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary whitespace-nowrap shrink-0"
                    >
                      Semua Premium
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          featureAccess: { ...DEFAULT_FEATURE_ACCESS },
                          featureLoginRequired: { ...DEFAULT_FEATURE_LOGIN_REQUIRED },
                        }))
                      }
                      className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary whitespace-nowrap shrink-0"
                    >
                      Preset Standar Pro
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          featureLoginRequired: { ...ALL_GUEST_FEATURE_LOGIN },
                        }))
                      }
                      className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary whitespace-nowrap shrink-0"
                    >
                      Semua Tanpa Login
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          featureLoginRequired: { ...ALL_REQUIRED_FEATURE_LOGIN },
                        }))
                      }
                      className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary whitespace-nowrap shrink-0"
                    >
                      Semua Wajib Login
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSave()}
                      className="btn btn-xs h-9 min-h-0 px-3.5 text-xs rounded-xl ui-btn ui-btn-primary whitespace-nowrap shrink-0"
                    >
                      <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
                    </button>
                  </div>
                </div>

                {/* Search Filter */}
                <div className="relative max-w-md">
                  <Search
                    className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={featureFilter}
                    onChange={(e) => setFeatureFilter(e.target.value)}
                    placeholder="Cari fitur (mis. Thermal, PNG, SVG, PDF, QRIS, Analitik, API)..."
                    className="w-full pl-10 pr-3.5 py-2 text-xs sm:text-sm rounded-xl ui-input"
                  />
                </div>

                {/* Grouped Feature List */}
                <div className="space-y-6 pt-1">
                  {FEATURE_GROUPS.map((group) => {
                    const q = featureFilter.trim().toLowerCase();
                    const groupItems = FEATURE_CATALOG.filter(
                      (item) =>
                        item.group === group.id &&
                        (!q ||
                          item.label.toLowerCase().includes(q) ||
                          item.description.toLowerCase().includes(q))
                    );
                    if (groupItems.length === 0) return null;
                    const groupPremiumCount = groupItems.filter(
                      (item) => (settings.featureAccess[item.key] ?? item.defaultAccess) === 'premium'
                    ).length;
                    const groupFreeCount = groupItems.length - groupPremiumCount;

                    return (
                      <div key={group.id} className="space-y-2.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <h3 className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                            {group.label}
                          </h3>
                          <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                            {groupFreeCount} Free · {groupPremiumCount} Premium — {group.description}
                          </span>
                        </div>

                        <div className="border ui-divider rounded-2xl divide-y ui-divider overflow-hidden">
                          {groupItems.map((def) => {
                            const mode = settings.featureAccess[def.key] ?? def.defaultAccess;
                            const isPremiumFeature = mode === 'premium';
                            const loginRequired = isPremiumFeature
                              ? true
                              : Boolean(settings.featureLoginRequired?.[def.key]);

                            return (
                              <div
                                key={def.key}
                                className="px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3 hover:bg-[var(--accent-soft)]/20 transition-colors"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                                    {def.label}
                                  </div>
                                  <p className="text-[11px] sm:text-xs text-[var(--text-muted)] mt-0.5">
                                    {def.description}
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0 self-start xl:self-center">
                                  {/* Login Required Switch */}
                                  <div
                                    role="group"
                                    aria-label={`Syarat login ${def.label}`}
                                    className="ui-well inline-flex p-1 rounded-xl shrink-0"
                                  >
                                    <button
                                      type="button"
                                      disabled={isPremiumFeature}
                                      onClick={() => setFeatureLoginRequired(def.key, false)}
                                      title={
                                        isPremiumFeature
                                          ? 'Fitur Premium otomatis mewajibkan login akun'
                                          : 'Dapat digunakan tanpa login'
                                      }
                                      className={`min-h-[32px] px-2.5 py-1 text-xs font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                                        isPremiumFeature
                                          ? 'opacity-45 cursor-not-allowed text-[var(--text-muted)]'
                                          : !loginRequired
                                            ? 'ui-seg-active cursor-pointer'
                                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer'
                                      }`}
                                    >
                                      Tanpa Login
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isPremiumFeature}
                                      onClick={() => setFeatureLoginRequired(def.key, true)}
                                      title={
                                        isPremiumFeature
                                          ? 'Fitur Premium otomatis mewajibkan login akun'
                                          : 'Pengguna harus login terlebih dahulu'
                                      }
                                      className={`min-h-[32px] px-2.5 py-1 text-xs font-semibold rounded-lg transition-all inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                                        isPremiumFeature
                                          ? 'ui-seg-active opacity-80 cursor-not-allowed'
                                          : loginRequired
                                            ? 'ui-seg-active cursor-pointer'
                                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer'
                                      }`}
                                    >
                                      {isPremiumFeature ? (
                                        <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                      ) : (
                                        <LogIn className="w-3 h-3 shrink-0" aria-hidden="true" />
                                      )}
                                      <span>Wajib Login</span>
                                    </button>
                                  </div>

                                  {/* Free vs Premium Switch */}
                                  <div
                                    role="group"
                                    aria-label={`Status akses ${def.label}`}
                                    className="ui-well inline-flex p-1 rounded-xl shrink-0"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => setFeatureMode(def.key, 'free')}
                                      className={`min-h-[32px] px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                                        !isPremiumFeature
                                          ? 'ui-seg-active'
                                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      Free
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setFeatureMode(def.key, 'premium')}
                                      className={`min-h-[32px] px-3 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                                        isPremiumFeature
                                          ? 'ui-mode-active'
                                          : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                      }`}
                                    >
                                      <Crown className="w-3 h-3 shrink-0" aria-hidden="true" />
                                      <span>Premium</span>
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Premium Packages Manager */}
              <div className="pt-7 border-t ui-divider space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                      Daftar Paket Premium ({settings.premiumPackages.length})
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
                      Buat paket langganan sesuai kebutuhan Anda (hitungan hari, bulan, atau tahun), atur harga, dan tampilkan ke pengguna.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddPackage}
                    className="btn btn-sm h-9 min-h-0 px-3.5 text-xs rounded-xl ui-btn ui-btn-primary shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Tambah Paket</span>
                  </button>
                </div>

                {settings.premiumPackages.length === 0 ? (
                  <div className="p-6 rounded-2xl ui-well text-center text-xs text-[var(--text-muted)] space-y-2">
                    <p>Belum ada paket Premium dikonfigurasi.</p>
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          premiumPackages: cloneDefaultPremiumPackages(),
                        }))
                      }
                      className="btn btn-xs h-8 min-h-0 px-3 text-xs rounded-lg ui-btn ui-btn-secondary"
                    >
                      Muat Paket Bawaan
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {settings.premiumPackages.map((pkg) => {
                      const { customBadge, savingsPercent, savingsLabel } = getPackageBadgeLabels(
                        pkg,
                        settings.premiumPackages
                      );
                      const includedSet = new Set<FeatureKey>(
                        Array.isArray(pkg.includedFeatures) ? pkg.includedFeatures : []
                      );
                      const activePremiumKeys = premiumCatalogFeatures.map((f) => f.key);
                      const selectedPremiumCount = activePremiumKeys.filter((k) =>
                        includedSet.has(k)
                      ).length;

                      return (
                        <div key={pkg.id} className="ui-well rounded-2xl p-4 sm:p-5 space-y-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                                  {pkg.name || 'Paket Tanpa Nama'}
                                </span>
                                {customBadge && (
                                  <span className="text-[11px] font-semibold text-[var(--accent-readable)]">
                                    · {customBadge}
                                  </span>
                                )}
                                {savingsLabel && (
                                  <span className="text-[11px] font-bold text-emerald-400 tabular-nums">
                                    · {savingsLabel}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)] tabular-nums mt-0.5">
                                {formatPriceIdr(pkg.priceIdr)} ·{' '}
                                {formatDurationLabel(pkg.durationValue, pkg.durationUnit)}
                                {!pkg.active ? ' · Disembunyikan' : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => duplicatePackage(pkg)}
                                title="Duplikat paket"
                                aria-label={`Duplikat ${pkg.name}`}
                                className="w-8 h-8 rounded-lg ui-btn ui-btn-ghost flex items-center justify-center"
                              >
                                <CopyPlus className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removePackage(pkg.id)}
                                title="Hapus paket"
                                aria-label={`Hapus ${pkg.name}`}
                                className="w-8 h-8 rounded-lg ui-btn ui-btn-ghost text-red-400 flex items-center justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                                Nama Paket
                              </label>
                              <input
                                type="text"
                                maxLength={60}
                                value={pkg.name}
                                onChange={(e) => updatePackage(pkg.id, { name: e.target.value })}
                                placeholder="Contoh: Paket Bulanan Pro"
                                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl ui-input"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                                Label Sorotan Kustom (Opsional)
                              </label>
                              <input
                                type="text"
                                maxLength={32}
                                value={pkg.badge}
                                onChange={(e) => updatePackage(pkg.id, { badge: e.target.value })}
                                placeholder="Contoh: Paling Populer"
                                className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl ui-input"
                              />
                            </div>
                          </div>

                          {/* Automatic Savings % Toggle & Live Preview */}
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border ui-divider bg-[var(--input-bg)]/50">
                            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={pkg.autoSavingsBadge}
                                onChange={(e) =>
                                  updatePackage(pkg.id, { autoSavingsBadge: e.target.checked })
                                }
                                className="checkbox checkbox-xs checkbox-primary"
                              />
                              <span>Hitung Label Hemat (%) Otomatis</span>
                            </label>
                            <span className="text-[11px] tabular-nums">
                              {!pkg.autoSavingsBadge ? (
                                <span className="text-[var(--text-muted)]">Nonaktif</span>
                              ) : !pkg.active || pkg.priceIdr <= 0 ? (
                                <span className="text-[var(--text-muted)]">
                                  Butuh paket aktif &amp; harga &gt; 0
                                </span>
                              ) : savingsPercent > 0 ? (
                                <span className="font-bold text-emerald-400">
                                  Otomatis: {savingsLabel}
                                </span>
                              ) : (
                                <span className="text-[var(--text-muted)]">
                                  Paket acuan (durasi terpendek / harga dasar)
                                </span>
                              )}
                            </span>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                              Deskripsi Singkat
                            </label>
                            <input
                              type="text"
                              maxLength={140}
                              value={pkg.tagline}
                              onChange={(e) => updatePackage(pkg.id, { tagline: e.target.value })}
                              placeholder="Cocok untuk UMKM, kasir, dan toko online"
                              className="w-full px-3 py-2 text-xs rounded-xl ui-input"
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                                Harga (Rp)
                              </label>
                              <input
                                type="number"
                                min={0}
                                step={1000}
                                value={pkg.priceIdr}
                                onChange={(e) =>
                                  updatePackage(pkg.id, {
                                    priceIdr: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                                className="w-full px-3 py-2 text-xs sm:text-sm font-mono tabular-nums rounded-xl ui-input"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                                Durasi
                              </label>
                              <input
                                type="number"
                                min={1}
                                max={3650}
                                value={pkg.durationValue}
                                onChange={(e) =>
                                  updatePackage(pkg.id, {
                                    durationValue: Math.max(1, parseInt(e.target.value, 10) || 1),
                                  })
                                }
                                className="w-full px-3 py-2 text-xs sm:text-sm font-mono tabular-nums rounded-xl ui-input"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1">
                                Satuan
                              </label>
                              <ThemedSelect
                                ariaLabel={`Satuan durasi ${pkg.name}`}
                                value={pkg.durationUnit}
                                onChange={(val) =>
                                  updatePackage(pkg.id, { durationUnit: val as DurationUnit })
                                }
                                options={[
                                  { value: 'days', label: 'Hari' },
                                  { value: 'months', label: 'Bulan' },
                                  { value: 'years', label: 'Tahun' },
                                ]}
                                triggerClassName="min-h-[38px] px-2.5 py-1.5 rounded-xl"
                                valueClassName="text-xs font-semibold"
                              />
                            </div>
                          </div>

                          {/* Click-to-Select Premium Features for Package Perks */}
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
                                Keunggulan Paket — Pilih Fitur Premium ({selectedPremiumCount}/
                                {premiumCatalogFeatures.length})
                              </span>
                              {premiumCatalogFeatures.length > 0 && (
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setPackageIncludedFeatures(pkg.id, [...activePremiumKeys])
                                    }
                                    className="text-[11px] font-semibold text-[var(--accent-readable)] hover:underline cursor-pointer"
                                  >
                                    Pilih Semua
                                  </button>
                                  <span className="text-[var(--text-muted)] text-[11px]" aria-hidden="true">
                                    ·
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setPackageIncludedFeatures(pkg.id, [])}
                                    className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                                  >
                                    Kosongkan
                                  </button>
                                </div>
                              )}
                            </div>

                            {premiumCatalogFeatures.length === 0 ? (
                              <div className="p-3 rounded-xl border ui-divider text-[11px] text-[var(--text-muted)]">
                                Belum ada fitur yang berstatus Premium pada daftar pengaturan di atas. Ubah minimal 1 fitur ke <strong>Premium</strong> untuk memilih keunggulan paket ini.
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                {premiumCatalogFeatures.map((def) => {
                                  const selected = includedSet.has(def.key);
                                  return (
                                    <button
                                      key={`${pkg.id}-${def.key}`}
                                      type="button"
                                      onClick={() => togglePackageFeature(pkg.id, def.key)}
                                      aria-pressed={selected}
                                      className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-left text-[11px] font-medium transition-all cursor-pointer ${
                                        selected
                                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                                          : 'border-[var(--divider)] bg-[var(--input-bg)]/50 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--accent)]/40'
                                      }`}
                                    >
                                      <span
                                        className={`w-4 h-4 rounded-md inline-flex items-center justify-center shrink-0 border transition-colors ${
                                          selected
                                            ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                                            : 'border-[var(--divider)] bg-transparent'
                                        }`}
                                      >
                                        {selected && <Check className="w-3 h-3" aria-hidden="true" />}
                                      </span>
                                      <span className="truncate">{def.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-5 pt-2 border-t ui-divider">
                            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={pkg.active}
                                onChange={(e) => updatePackage(pkg.id, { active: e.target.checked })}
                                className="checkbox checkbox-xs checkbox-primary"
                              />
                              <span>Tampilkan Paket Ini</span>
                            </label>
                            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-primary)] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={pkg.highlighted}
                                onChange={(e) =>
                                  updatePackage(pkg.id, { highlighted: e.target.checked })
                                }
                                className="checkbox checkbox-xs checkbox-primary"
                              />
                              <span>Tandai Paket Unggulan</span>
                            </label>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Payment & Activation Contact */}
              <div className="pt-7 border-t ui-divider space-y-4">
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                    Instruksi Aktivasi &amp; Kontak Pembayaran
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
                    Ditampilkan pada jendela daftar paket Premium agar pengguna tahu cara melakukan pembayaran atau menghubungi Admin.
                  </p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="payment-note-input"
                      className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                    >
                      Catatan / Instruksi Pembayaran
                    </label>
                    <textarea
                      id="payment-note-input"
                      rows={3}
                      maxLength={360}
                      value={settings.paymentContactNote}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          paymentContactNote: e.target.value,
                        }))
                      }
                      placeholder={DEFAULT_PAYMENT_CONTACT_NOTE}
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl ui-input resize-y"
                    />
                  </div>
                  <div className="space-y-2">
                    <label
                      htmlFor="payment-url-input"
                      className="block text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Link Kontak / Order WhatsApp / Checkout (Opsional)
                    </label>
                    <input
                      id="payment-url-input"
                      type="url"
                      value={settings.paymentContactUrl}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          paymentContactUrl: e.target.value,
                        }))
                      }
                      placeholder="https://wa.me/6281234567890 atau mailto:admin@gariskode.my.id"
                      className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-mono rounded-xl ui-input"
                    />
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Harus diawali <code className="font-mono">https://</code>,{' '}
                      <code className="font-mono">http://</code>, atau{' '}
                      <code className="font-mono">mailto:</code>. Jika diisi, tombol langsung terpasang di modal Paket Premium.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'adsense' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Google AdSense &amp; ads.txt
                </h2>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
                  Tempel kode Publisher ID (<code className="font-mono">ca-pub-...</code>) atau seluruh cuplikan skrip AdSense Anda; sistem otomatis mengekstrak ID dan menyuntikkannya ke <code className="font-mono">&lt;head&gt;</code> serta berkas <code className="font-mono">/ads.txt</code>.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-2 border-t ui-divider">
                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="adsense-client-id"
                      className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                    >
                      Google AdSense Publisher ID
                    </label>
                    <input
                      id="adsense-client-id"
                      type="text"
                      value={settings.adsenseClientId}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          adsenseClientId: extractAdSenseInput(e.target.value),
                        }))
                      }
                      placeholder="ca-pub-1234567890123456 (atau tempel tag <script> AdSense)"
                      className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl ui-input"
                    />
                    <p className="text-[11px] text-[var(--text-muted)] mt-1.5">
                      Otomatis mengekstrak <code className="font-mono">ca-pub-...</code> dan memasang meta <code className="font-mono">google-adsense-account</code>.
                    </p>
                  </div>

                  <label className="flex items-start gap-3 p-3.5 rounded-2xl ui-well cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.adsenseAutoAdsEnabled}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          adsenseAutoAdsEnabled: e.target.checked,
                        }))
                      }
                      className="mt-0.5 checkbox checkbox-sm checkbox-primary"
                    />
                    <div>
                      <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                        Aktifkan Skrip Google AdSense Auto Ads
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        Memuat <code className="font-mono">adsbygoogle.js</code> secara otomatis di semua halaman agar verifikasi AdSense dan Auto Ads langsung berjalan.
                      </p>
                    </div>
                  </label>

                  <div className="space-y-3 pt-2 border-t ui-divider">
                    <label className="flex items-start gap-3 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.adsenseSlotEnabled}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            adsenseSlotEnabled: e.target.checked,
                          }))
                        }
                        className="mt-0.5 checkbox checkbox-sm checkbox-primary"
                      />
                      <div>
                        <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                          Tampilkan Slot Banner AdSense di Bawah Studio
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                          Opsional jika ingin menempatkan unit iklan display tertentu di bagian bawah halaman.
                        </p>
                      </div>
                    </label>

                    <div>
                      <label
                        htmlFor="adsense-slot-id"
                        className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                      >
                        ID Slot Unit Iklan (data-ad-slot)
                      </label>
                      <input
                        id="adsense-slot-id"
                        type="text"
                        value={settings.adsenseBannerSlot}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            adsenseBannerSlot: e.target.value.replace(/[^\d]/g, ''),
                          }))
                        }
                        placeholder="Contoh: 1234567890"
                        className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl ui-input"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="ads-txt-editor"
                      className="text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Isi Berkas /ads.txt
                    </label>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleGenerateAdsTxt}
                        className="text-xs font-semibold text-[var(--accent-readable)] hover:underline cursor-pointer"
                      >
                        Buat dari Publisher ID
                      </button>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                      <a
                        href="/ads.txt"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        <span>Buka /ads.txt</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                  <textarea
                    id="ads-txt-editor"
                    rows={7}
                    value={settings.adsTxtContent}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, adsTxtContent: e.target.value }))
                    }
                    placeholder="google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0"
                    className="w-full px-3.5 py-3 text-xs sm:text-sm font-mono rounded-2xl ui-input resize-y"
                  />
                  <p className="text-[11px] text-[var(--text-muted)]">
                    Jika dikosongkan dan Publisher ID AdSense terisi, server tetap otomatis menyajikan baris <code className="font-mono">ads.txt</code> standar Google di <code className="font-mono">/ads.txt</code>.
                  </p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'search' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  Google Search Console, Analytics &amp; Verifikasi Webmaster
                </h2>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
                  Semua tag verifikasi di bawah disuntikkan langsung oleh server ke HTML awal (<code className="font-mono">&lt;head&gt;</code>) agar langsung terbaca oleh bot Google Search Console dan Bing.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2 border-t ui-divider">
                <div>
                  <label
                    htmlFor="gsc-token"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    Google Search Console (google-site-verification)
                  </label>
                  <input
                    id="gsc-token"
                    type="text"
                    value={settings.gscVerificationToken}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        gscVerificationToken: extractMetaTokenInput(e.target.value),
                      }))
                    }
                    placeholder='Tempel token atau tag <meta name="google-site-verification" content="..." />'
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl ui-input"
                  />
                  <p className="text-[11px] text-[var(--text-muted)] mt-1.5">
                    Pilih metode verifikasi <strong>Tag HTML</strong> di Google Search Console lalu tempel kodenya di sini.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="ga4-id"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    Google Analytics 4 (Measurement ID)
                  </label>
                  <input
                    id="ga4-id"
                    type="text"
                    value={settings.gaMeasurementId}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        gaMeasurementId: extractGaInput(e.target.value),
                      }))
                    }
                    placeholder="G-XXXXXXXXXX"
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl ui-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="gtm-id"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    Google Tag Manager (Container ID)
                  </label>
                  <input
                    id="gtm-id"
                    type="text"
                    value={settings.gtmContainerId}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        gtmContainerId: extractGtmInput(e.target.value),
                      }))
                    }
                    placeholder="GTM-XXXXXXX"
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl ui-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="bing-token"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    Bing Webmaster Tools (msvalidate.01)
                  </label>
                  <input
                    id="bing-token"
                    type="text"
                    value={settings.bingVerificationToken}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        bingVerificationToken: extractMetaTokenInput(e.target.value),
                      }))
                    }
                    placeholder='Tempel token atau tag <meta name="msvalidate.01" ... />'
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl ui-input"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label
                    htmlFor="meta-domain-token"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    Meta / Facebook Domain Verification
                  </label>
                  <input
                    id="meta-domain-token"
                    type="text"
                    value={settings.metaDomainVerification}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        metaDomainVerification: extractMetaTokenInput(e.target.value),
                      }))
                    }
                    placeholder='Tempel token atau tag <meta name="facebook-domain-verification" ... />'
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl ui-input"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'seo' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  SEO, Identitas Domain &amp; Banner Pengumuman
                </h2>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-1">
                  Atur judul, deskripsi pencarian Google, URL kanonis, berkas <code className="font-mono">/robots.txt</code>, <code className="font-mono">/sitemap.xml</code>, serta pengumuman situs.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2 border-t ui-divider">
                <div>
                  <label
                    htmlFor="site-title-input"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    Judul Website (&lt;title&gt; &amp; OpenGraph)
                  </label>
                  <input
                    id="site-title-input"
                    type="text"
                    maxLength={120}
                    value={settings.siteTitle}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, siteTitle: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl ui-input"
                  />
                </div>

                <div>
                  <label
                    htmlFor="canonical-url-input"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    Domain Utama / Canonical URL
                  </label>
                  <input
                    id="canonical-url-input"
                    type="url"
                    value={settings.canonicalUrl}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, canonicalUrl: e.target.value }))
                    }
                    placeholder="https://gariskode.my.id"
                    className="w-full px-3.5 py-2.5 text-sm font-mono rounded-xl ui-input"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label
                    htmlFor="site-desc-input"
                    className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                  >
                    Deskripsi Meta SEO
                  </label>
                  <textarea
                    id="site-desc-input"
                    rows={3}
                    maxLength={320}
                    value={settings.siteDescription}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, siteDescription: e.target.value }))
                    }
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl ui-input resize-y"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                    Kebijakan Indexing (Meta Robots)
                  </label>
                  <ThemedSelect
                    value={settings.robotsMeta}
                    options={ROBOTS_OPTIONS}
                    onChange={(val) =>
                      setSettings((prev) => ({
                        ...prev,
                        robotsMeta: val as RobotsMetaPolicy,
                      }))
                    }
                    ariaLabel="Pilih kebijakan robots meta"
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="robots-txt-input"
                      className="text-xs font-semibold text-[var(--text-secondary)]"
                    >
                      Custom /robots.txt (Opsional)
                    </label>
                    <div className="flex items-center gap-2 text-xs">
                      <a
                        href="/robots.txt"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[var(--accent-readable)] hover:underline"
                      >
                        <span>/robots.txt</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                      <a
                        href="/sitemap.xml"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[var(--accent-readable)] hover:underline"
                      >
                        <span>/sitemap.xml</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                  <textarea
                    id="robots-txt-input"
                    rows={3}
                    value={settings.robotsTxtContent}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, robotsTxtContent: e.target.value }))
                    }
                    placeholder="Kosongkan untuk memakai robots.txt otomatis beserta link sitemap.xml"
                    className="w-full px-3.5 py-2.5 text-xs font-mono rounded-xl ui-input resize-y"
                  />
                </div>

                <div className="lg:col-span-2 pt-3 border-t ui-divider space-y-3">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.announcementEnabled}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          announcementEnabled: e.target.checked,
                        }))
                      }
                      className="checkbox checkbox-sm checkbox-primary"
                    />
                    <span className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                      Tampilkan Banner Pengumuman di Atas Halaman
                    </span>
                  </label>
                  <input
                    type="text"
                    maxLength={220}
                    value={settings.announcementText}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, announcementText: e.target.value }))
                    }
                    placeholder="Contoh: Gratis ekspor SVG & PDF A4 tanpa batas untuk semua pengguna!"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl ui-input"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'api' && (
            <div className="space-y-7">
              <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                    <Code2 className="w-5 h-5 text-[var(--accent-readable)]" aria-hidden="true" />
                    <span>Kontrol Layanan &amp; Kuota API GarisKode</span>
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
                    Aktifkan atau nonaktifkan endpoint API QR/Barcode serta atur batas jumlah API Key dan kuota permintaan per menit.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        apiEnabled: true,
                        apiPublicEnabled: true,
                        apiAllowKeyCreation: true,
                        apiMaxKeysPerUser: 5,
                        apiMaxKeysPerPremium: 15,
                        apiPublicLimitPerMin: 60,
                        apiUserLimitPerMin: 300,
                        apiPremiumLimitPerMin: 1000,
                      }))
                    }
                    className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary"
                  >
                    Preset Standar
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        apiEnabled: true,
                        apiPublicEnabled: false,
                        apiAllowKeyCreation: true,
                        apiMaxKeysPerUser: 2,
                        apiMaxKeysPerPremium: 10,
                        apiPublicLimitPerMin: 20,
                        apiUserLimitPerMin: 120,
                        apiPremiumLimitPerMin: 600,
                      }))
                    }
                    className="btn btn-xs h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary"
                  >
                    Preset Ketat (Wajib Key)
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSave()}
                    className="btn btn-xs h-9 min-h-0 px-3.5 text-xs rounded-xl ui-btn ui-btn-primary"
                  >
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
                  </button>
                </div>
              </div>

              {/* Overview Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="ui-well rounded-2xl p-4 space-y-1">
                  <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Status Layanan API
                  </div>
                  <div
                    className={`font-display text-lg font-bold ${
                      settings.apiEnabled ? 'text-emerald-500' : 'text-red-500'
                    }`}
                  >
                    {settings.apiEnabled ? 'Aktif' : 'Dinonaktifkan'}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    {settings.apiEnabled
                      ? settings.apiPublicEnabled
                        ? 'Publik & API Key dapat mengakses'
                        : 'Hanya pengguna dengan API Key'
                      : 'Semua permintaan /api/qr & /api/barcode diblokir'}
                  </div>
                </div>

                <div className="ui-well rounded-2xl p-4 space-y-1">
                  <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Total API Key Aktif
                  </div>
                  <div className="font-display text-lg font-bold text-[var(--text-primary)] tabular-nums">
                    {adminApiKeys.length.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Batas per akun: {settings.apiMaxKeysPerUser} Free · {settings.apiMaxKeysPerPremium} Pro
                  </div>
                </div>

                <div className="ui-well rounded-2xl p-4 space-y-1">
                  <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Total Permintaan (Key Aktif)
                  </div>
                  <div className="font-display text-lg font-bold text-[var(--accent-readable)] tabular-nums">
                    {adminApiTotalRequests.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[11px] text-[var(--text-muted)]">
                    Kuota: {settings.apiPublicLimitPerMin} / {settings.apiUserLimitPerMin} /{' '}
                    {settings.apiPremiumLimitPerMin} req/mnt
                  </div>
                </div>
              </div>

              {/* Access Switches */}
              <div className="space-y-3">
                <h3 className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                  Saklar Akses API
                </h3>
                <div className="border ui-divider rounded-2xl divide-y ui-divider overflow-hidden">
                  <label className="px-4 py-3.5 flex items-center justify-between gap-4 cursor-pointer hover:bg-[var(--accent-soft)]/15 transition-colors">
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                        Aktifkan Layanan API GarisKode (Saklar Utama)
                      </div>
                      <p className="text-[11px] sm:text-xs text-[var(--text-muted)] mt-0.5">
                        Jika dimatikan, seluruh endpoint <code className="font-mono">/api/qr</code>,{' '}
                        <code className="font-mono">/api/barcode</code>, dan pembuatan kunci baru akan mengembalikan status nonaktif (503).
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.apiEnabled}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, apiEnabled: e.target.checked }))
                      }
                      className="toggle toggle-primary shrink-0"
                    />
                  </label>

                  <label className="px-4 py-3.5 flex items-center justify-between gap-4 cursor-pointer hover:bg-[var(--accent-soft)]/15 transition-colors">
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                        Aktifkan Mode API Publik (Tanpa API Key)
                      </div>
                      <p className="text-[11px] sm:text-xs text-[var(--text-muted)] mt-0.5">
                        Izinkan pengunjung langsung memanggil API di Excel, Google Sheets, atau HTML tanpa daftar akun. Matikan jika ingin mewajibkan API Key.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      disabled={!settings.apiEnabled}
                      checked={settings.apiPublicEnabled}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, apiPublicEnabled: e.target.checked }))
                      }
                      className="toggle toggle-primary shrink-0"
                    />
                  </label>

                  <label className="px-4 py-3.5 flex items-center justify-between gap-4 cursor-pointer hover:bg-[var(--accent-soft)]/15 transition-colors">
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">
                        Izinkan Pengguna Membuat API Key Baru
                      </div>
                      <p className="text-[11px] sm:text-xs text-[var(--text-muted)] mt-0.5">
                        Jika dimatikan, kunci lama yang sudah dibuat tetap berfungsi, namun tombol pembuatan API Key baru ditutup.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      disabled={!settings.apiEnabled}
                      checked={settings.apiAllowKeyCreation}
                      onChange={(e) =>
                        setSettings((prev) => ({
                          ...prev,
                          apiAllowKeyCreation: e.target.checked,
                        }))
                      }
                      className="toggle toggle-primary shrink-0"
                    />
                  </label>
                </div>
              </div>

              {/* Numeric Quotas & Key Limits */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
                <div className="ui-well rounded-2xl p-4 sm:p-5 space-y-4">
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                      Batas Jumlah API Key per Pengguna
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Atur berapa banyak kunci aktif yang boleh dimiliki setiap akun. Isi <code className="font-mono">0</code> untuk Free jika API Key khusus Premium.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="admin-api-max-user"
                        className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
                      >
                        Maks. API Key Akun Free (0–50)
                      </label>
                      <input
                        id="admin-api-max-user"
                        type="number"
                        min={0}
                        max={50}
                        value={settings.apiMaxKeysPerUser}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            apiMaxKeysPerUser: Math.max(
                              0,
                              Math.min(50, Number.parseInt(e.target.value, 10) || 0)
                            ),
                          }))
                        }
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl ui-input"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-api-max-pro"
                        className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
                      >
                        Maks. API Key Akun Premium (1–100)
                      </label>
                      <input
                        id="admin-api-max-pro"
                        type="number"
                        min={1}
                        max={100}
                        value={settings.apiMaxKeysPerPremium}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            apiMaxKeysPerPremium: Math.max(
                              1,
                              Math.min(100, Number.parseInt(e.target.value, 10) || 1)
                            ),
                          }))
                        }
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl ui-input"
                      />
                    </div>
                  </div>
                </div>

                <div className="ui-well rounded-2xl p-4 sm:p-5 space-y-4">
                  <div>
                    <h3 className="text-xs sm:text-sm font-bold text-[var(--text-primary)]">
                      Batas Jumlah Request API per Menit
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Kuota request per menit per IP (Publik) atau per API Key (Pengguna &amp; Premium).
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label
                        htmlFor="admin-api-rate-public"
                        className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
                      >
                        Publik / mnt
                      </label>
                      <input
                        id="admin-api-rate-public"
                        type="number"
                        min={1}
                        max={10000}
                        value={settings.apiPublicLimitPerMin}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            apiPublicLimitPerMin: Math.max(
                              1,
                              Math.min(10000, Number.parseInt(e.target.value, 10) || 1)
                            ),
                          }))
                        }
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl ui-input"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-api-rate-user"
                        className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
                      >
                        User Free / mnt
                      </label>
                      <input
                        id="admin-api-rate-user"
                        type="number"
                        min={1}
                        max={20000}
                        value={settings.apiUserLimitPerMin}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            apiUserLimitPerMin: Math.max(
                              1,
                              Math.min(20000, Number.parseInt(e.target.value, 10) || 1)
                            ),
                          }))
                        }
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl ui-input"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="admin-api-rate-pro"
                        className="block text-[11px] font-semibold text-[var(--text-secondary)] mb-1"
                      >
                        Premium / mnt
                      </label>
                      <input
                        id="admin-api-rate-pro"
                        type="number"
                        min={1}
                        max={100000}
                        value={settings.apiPremiumLimitPerMin}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            apiPremiumLimitPerMin: Math.max(
                              1,
                              Math.min(100000, Number.parseInt(e.target.value, 10) || 1)
                            ),
                          }))
                        }
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums rounded-xl ui-input"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Active User API Keys Table */}
              <div className="pt-6 border-t ui-divider space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                      Daftar API Key Pengguna Aktif ({adminApiKeys.length})
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Pantau pemakaian kunci API pengguna dan cabut kunci jika terjadi penyalahgunaan.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadAdminApiKeys()}
                    disabled={loadingAdminApiKeys}
                    className="btn btn-sm h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary shrink-0"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingAdminApiKeys ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Segarkan</span>
                  </button>
                </div>

                {adminApiKeys.length === 0 ? (
                  <div className="p-6 rounded-2xl ui-well text-center text-xs text-[var(--text-muted)]">
                    Belum ada API Key pengguna yang aktif saat ini.
                  </div>
                ) : (
                  <div className="overflow-x-auto border ui-divider rounded-2xl">
                    <table className="w-full text-left border-collapse text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b ui-divider text-[11px] font-semibold text-[var(--text-muted)]">
                          <th className="py-3 px-4">Nama Kunci &amp; Prefix</th>
                          <th className="py-3 px-4">Pemilik</th>
                          <th className="py-3 px-4">Total Hit</th>
                          <th className="py-3 px-4 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {adminApiKeys.map((item) => (
                          <tr
                            key={item.id}
                            className="border-b last:border-b-0 ui-divider hover:bg-[var(--accent-soft)]/25 transition-colors"
                          >
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-semibold text-[var(--text-primary)]">
                                {item.name}
                              </div>
                              <code className="font-mono text-[11px] text-[var(--accent-readable)]">
                                {item.keyPrefix}
                              </code>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <div className="font-medium text-[var(--text-primary)]">
                                {item.userName}
                              </div>
                              <div className="font-mono text-[11px] text-[var(--text-muted)]">
                                {item.userEmail}
                              </div>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                              {item.requestCount.toLocaleString('id-ID')}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                disabled={revokingAdminKeyId === item.id}
                                onClick={() => void handleAdminRevokeApiKey(item)}
                                className="btn btn-xs h-8 min-h-0 px-3 text-xs rounded-lg ui-btn ui-btn-secondary text-red-500"
                              >
                                <Trash2 className="w-3 h-3" aria-hidden="true" />
                                <span>
                                  {revokingAdminKeyId === item.id ? 'Mencabut...' : 'Cabut'}
                                </span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'users' && (
            <div className="space-y-8">
              {/* Live Head Preview */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                      <Code2 className="w-4 h-4 text-[var(--accent-readable)]" aria-hidden="true" />
                      <span>Pratinjau Tag &lt;head&gt; Aktif</span>
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Tag di bawah ini disuntikkan langsung oleh server ketika pengunjung maupun crawler membuka situs.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyHead}
                    className="btn btn-sm h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary shrink-0"
                  >
                    {copiedHead ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Salin Tag</span>
                      </>
                    )}
                  </button>
                </div>

                <pre className="p-4 rounded-2xl ui-well text-xs font-mono text-[var(--text-secondary)] overflow-x-auto leading-relaxed">
                  {headPreview}
                </pre>
              </div>

              {/* Users & Roles Table */}
              <div className="pt-6 border-t ui-divider space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                      Daftar Pengguna &amp; Hak Admin
                    </h2>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      Total {users.length} akun terdaftar · Untuk mengunci email Admin permanen, Anda juga dapat menambah <code className="font-mono">ADMIN_EMAIL</code> di Settings &gt; Secrets.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadUsers()}
                    disabled={loadingUsers}
                    className="btn btn-sm h-9 min-h-0 px-3 text-xs rounded-xl ui-btn ui-btn-secondary shrink-0"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingUsers ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>Segarkan</span>
                  </button>
                </div>

                {generatedReset && (
                  <div className="p-4 rounded-2xl ui-well border border-[var(--accent-readable)]/35 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                          <KeyRound
                            className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0"
                            aria-hidden="true"
                          />
                          <span>Kode Reset Sekali Pakai (Berlaku 15 Menit)</span>
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] mt-0.5 truncate">
                          Untuk akun: <strong className="text-[var(--text-primary)]">{generatedReset.email}</strong>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setGeneratedReset(null)}
                        aria-label="Tutup panel kode reset"
                        className="w-7 h-7 rounded-lg ui-btn ui-btn-ghost flex items-center justify-center shrink-0"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <code className="px-3 py-1.5 rounded-xl bg-black/25 font-mono text-sm font-bold tracking-widest text-[var(--accent-readable)]">
                        {generatedReset.code}
                      </code>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(generatedReset.code);
                            setCopiedResetCode(true);
                            setTimeout(() => setCopiedResetCode(false), 1800);
                          } catch {
                            onNotify('Gagal menyalin kode reset.', 'error');
                          }
                        }}
                        className="btn btn-xs h-8 min-h-0 px-3 text-xs rounded-lg ui-btn ui-btn-secondary"
                      >
                        {copiedResetCode ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                            <span>Kode Tersalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            <span>Salin Kode</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const link = `${window.location.origin}/?resetEmail=${encodeURIComponent(
                              generatedReset.email
                            )}&resetCode=${encodeURIComponent(generatedReset.code)}`;
                            await navigator.clipboard.writeText(link);
                            setCopiedResetLink(true);
                            setTimeout(() => setCopiedResetLink(false), 1800);
                          } catch {
                            onNotify('Gagal menyalin tautan reset.', 'error');
                          }
                        }}
                        className="btn btn-xs h-8 min-h-0 px-3 text-xs rounded-lg ui-btn ui-btn-primary"
                      >
                        {copiedResetLink ? (
                          <>
                            <Check className="w-3 h-3" aria-hidden="true" />
                            <span>Tautan Tersalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            <span>Salin Tautan Reset</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {users.length === 0 ? (
                  <div className="p-6 rounded-2xl ui-well text-center text-xs text-[var(--text-muted)]">
                    Belum ada pengguna terdaftar selain sesi ini.
                  </div>
                ) : (
                  <div className="overflow-x-auto border ui-divider rounded-2xl">
                    <table className="w-full text-left border-collapse text-xs sm:text-sm">
                      <thead>
                        <tr className="border-b ui-divider text-[11px] font-semibold text-[var(--text-muted)]">
                          <th className="py-3 px-4">Pengguna</th>
                          <th className="py-3 px-4">Peran</th>
                          <th className="py-3 px-4">Paket &amp; Masa Aktif</th>
                          <th className="py-3 px-4 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {users.map((u) => {
                          const isAdmin = u.role === 'admin';
                          const planLabel = formatRemainingPlanLabel(u);
                          return (
                            <tr
                              key={u.id}
                              className="border-b last:border-b-0 ui-divider hover:bg-[var(--accent-soft)]/25 transition-colors"
                            >
                              <td className="py-3 px-4 whitespace-nowrap">
                                <div className="font-semibold text-[var(--text-primary)]">
                                  {u.name}
                                </div>
                                <div className="font-mono text-[11px] text-[var(--text-muted)]">
                                  {u.email} · {u.provider === 'google' ? 'Google' : 'Email'}
                                </div>
                              </td>
                              <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                                <span
                                  className={
                                    isAdmin
                                      ? 'text-[var(--accent-readable)]'
                                      : 'text-[var(--text-muted)]'
                                  }
                                >
                                  {isAdmin ? 'Admin' : 'Pengguna'}
                                  {u.isEnvPinnedAdmin ? ' · Secrets' : ''}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-xs whitespace-nowrap tabular-nums">
                                <span
                                  className={
                                    isAdmin || u.isPremiumActive
                                      ? 'font-semibold text-[var(--accent-readable)]'
                                      : u.isPremiumExpired
                                        ? 'font-semibold text-amber-400'
                                        : 'text-[var(--text-muted)]'
                                  }
                                >
                                  {isAdmin ? 'Admin · Akses Penuh' : planLabel}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-2">
                                  {!isAdmin && (
                                    <button
                                      type="button"
                                      onClick={() => openUserPlanEditor(u)}
                                      className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-primary"
                                    >
                                      <Crown className="w-3 h-3" aria-hidden="true" />
                                      <span>Atur Paket</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={generatingResetForId === u.id}
                                    onClick={() => void handleGenerateResetCode(u)}
                                    className="btn btn-xs h-8 min-h-0 px-2.5 text-xs rounded-lg ui-btn ui-btn-secondary"
                                  >
                                    <KeyRound className="w-3 h-3" aria-hidden="true" />
                                    <span>
                                      {generatingResetForId === u.id ? 'Membuat...' : 'Kode Reset'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={updatingRoleId === u.id || u.isEnvPinnedAdmin}
                                    onClick={() => void handleToggleUserRole(u)}
                                    className="btn btn-xs h-8 min-h-0 px-3 text-xs rounded-lg ui-btn ui-btn-secondary"
                                  >
                                    {u.isEnvPinnedAdmin
                                      ? 'Terkunci'
                                      : updatingRoleId === u.id
                                        ? 'Memproses...'
                                        : isAdmin
                                          ? 'Jadikan Pengguna'
                                          : 'Jadikan Admin'}
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* User Subscription Plan & Duration Modal */}
      {editingPlanUser && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Atur paket ${editingPlanUser.email}`}
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingUserPlan) {
              setEditingPlanUser(null);
            }
          }}
        >
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto ui-dropdown rounded-3xl shadow-2xl">
            <div className="px-5 py-4 border-b ui-divider flex items-center justify-between gap-3 sticky top-0 ui-dropdown z-10">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-[var(--text-primary)] truncate">
                  Atur Paket &amp; Masa Aktif Pengguna
                </h3>
                <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                  {editingPlanUser.name} · {editingPlanUser.email}
                </p>
              </div>
              <button
                type="button"
                disabled={savingUserPlan}
                onClick={() => setEditingPlanUser(null)}
                aria-label="Tutup dialog atur paket"
                className="w-8 h-8 rounded-xl ui-btn ui-btn-ghost flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              <div className="ui-well rounded-2xl p-3.5 flex items-center justify-between gap-3 text-xs">
                <span className="text-[var(--text-muted)]">Status saat ini:</span>
                <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                  {formatRemainingPlanLabel(editingPlanUser)}
                </span>
              </div>

              {/* Tier Selection: Free vs Premium */}
              <div>
                <span className="block text-xs font-semibold text-[var(--text-secondary)] mb-2">
                  Pilih Jenis Paket
                </span>
                <div className="ui-well grid grid-cols-2 gap-1.5 p-1 rounded-2xl">
                  <button
                    type="button"
                    onClick={() => setPlanTierDraft('free')}
                    className={`min-h-[40px] px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all cursor-pointer ${
                      planTierDraft === 'free'
                        ? 'ui-seg-active'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    Free (Standar)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlanTierDraft('premium')}
                    className={`min-h-[40px] px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                      planTierDraft === 'premium'
                        ? 'ui-mode-active'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Crown className="w-4 h-4" aria-hidden="true" />
                    <span>Premium</span>
                  </button>
                </div>
              </div>

              {planTierDraft === 'premium' && (
                <div className="space-y-4 animate-fade-in">
                  {/* Quick Apply Configured Package */}
                  {settings.premiumPackages.length > 0 && (
                    <div>
                      <span className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                        Ambil Durasi dari Daftar Paket
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {settings.premiumPackages.map((pkg) => (
                          <button
                            key={pkg.id}
                            type="button"
                            onClick={() => {
                              setPlanLifetimeDraft(false);
                              setPlanDurationValueDraft(pkg.durationValue);
                              setPlanDurationUnitDraft(pkg.durationUnit);
                            }}
                            className="px-3 py-1.5 rounded-xl border ui-divider bg-[var(--input-bg)] hover:border-[var(--accent)] text-xs font-medium text-[var(--text-primary)] cursor-pointer tabular-nums"
                          >
                            {pkg.name} ({formatDurationLabel(pkg.durationValue, pkg.durationUnit)})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Custom Duration Inputs: Days / Months / Years */}
                  <div className="space-y-3 pt-1">
                    <label className="flex items-center gap-2.5 text-xs font-semibold text-[var(--text-primary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={planLifetimeDraft}
                        onChange={(e) => setPlanLifetimeDraft(e.target.checked)}
                        className="checkbox checkbox-sm checkbox-primary"
                      />
                      <span>Aktifkan Premium Selamanya (Tanpa Batas Waktu)</span>
                    </label>

                    {!planLifetimeDraft && (
                      <>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label
                              htmlFor="user-plan-duration-val"
                              className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5"
                            >
                              Jumlah Durasi
                            </label>
                            <input
                              id="user-plan-duration-val"
                              type="number"
                              min={1}
                              max={3650}
                              value={planDurationValueDraft}
                              onChange={(e) =>
                                setPlanDurationValueDraft(
                                  Math.max(1, parseInt(e.target.value, 10) || 1)
                                )
                              }
                              className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums rounded-xl ui-input"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-[var(--text-secondary)] mb-1.5">
                              Satuan Waktu
                            </label>
                            <ThemedSelect
                              ariaLabel="Pilih satuan durasi premium"
                              value={planDurationUnitDraft}
                              onChange={(val) => setPlanDurationUnitDraft(val as DurationUnit)}
                              options={[
                                { value: 'days', label: 'Hari' },
                                { value: 'months', label: 'Bulan' },
                                { value: 'years', label: 'Tahun' },
                              ]}
                              triggerClassName="min-h-[42px] px-3 py-2 rounded-xl"
                              valueClassName="text-sm font-semibold"
                            />
                          </div>
                        </div>

                        {/* Quick Duration Chips */}
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { value: 7, unit: 'days', label: '7 Hari' },
                              { value: 14, unit: 'days', label: '14 Hari' },
                              { value: 30, unit: 'days', label: '30 Hari' },
                              { value: 1, unit: 'months', label: '1 Bulan' },
                              { value: 3, unit: 'months', label: '3 Bulan' },
                              { value: 6, unit: 'months', label: '6 Bulan' },
                              { value: 1, unit: 'years', label: '1 Tahun' },
                              { value: 2, unit: 'years', label: '2 Tahun' },
                            ] as { value: number; unit: DurationUnit; label: string }[]
                          ).map((preset) => {
                            const selected =
                              planDurationValueDraft === preset.value &&
                              planDurationUnitDraft === preset.unit;
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() => {
                                  setPlanDurationValueDraft(preset.value);
                                  setPlanDurationUnitDraft(preset.unit);
                                }}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer tabular-nums transition-colors ${
                                  selected
                                    ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                                    : 'border-[var(--divider)] bg-[var(--input-bg)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>

                        {editingPlanUser.isPremiumActive && !editingPlanUser.isPremiumLifetime && (
                          <label className="flex items-start gap-2.5 p-3 rounded-xl ui-well cursor-pointer">
                            <input
                              type="checkbox"
                              checked={planExtendDraft}
                              onChange={(e) => setPlanExtendDraft(e.target.checked)}
                              className="mt-0.5 checkbox checkbox-sm checkbox-primary"
                            />
                            <div className="text-xs">
                              <div className="font-semibold text-[var(--text-primary)]">
                                Tambahkan ke sisa masa aktif saat ini
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
                                Jika dicentang, durasi baru dijumlahkan ke tanggal kedaluwarsa yang masih berjalan.
                              </div>
                            </div>
                          </label>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="pt-2 border-t ui-divider flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={savingUserPlan}
                  onClick={() => setEditingPlanUser(null)}
                  className="btn h-10 min-h-0 px-4 text-xs sm:text-sm rounded-xl ui-btn ui-btn-secondary"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={savingUserPlan}
                  onClick={() => void handleSaveUserPlan()}
                  className="btn h-10 min-h-0 px-5 text-xs sm:text-sm rounded-xl ui-btn ui-btn-primary"
                >
                  <Save className="w-4 h-4" aria-hidden="true" />
                  <span>{savingUserPlan ? 'Menyimpan...' : 'Terapkan Paket'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
