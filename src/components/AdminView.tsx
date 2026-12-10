import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  ExternalLink,
  Globe,
  KeyRound,
  Megaphone,
  RefreshCw,
  Save,
  SearchCheck,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminUserSummary,
  PublicSiteConfig,
  RobotsMetaPolicy,
  SiteSettings,
  StorageMode,
  UserRole,
} from '../types/barcode';
import { parseApiJson } from '../utils/apiClient';
import { ThemedSelect } from './ThemedSelect';

interface AdminViewProps {
  currentUserEmail: string;
  storageMode: StorageMode;
  onPublicConfigUpdated: (config: PublicSiteConfig) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

type AdminSectionTab = 'adsense' | 'search' | 'seo' | 'users';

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
  onPublicConfigUpdated,
  onNotify,
}: AdminViewProps) {
  const [activeTab, setActiveTab] = useState<AdminSectionTab>('adsense');
  const [settings, setSettings] = useState<SiteSettings>(EMPTY_SETTINGS);
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updatingRoleId, setUpdatingRoleId] = useState<string | null>(null);
  const [generatingResetForId, setGeneratingResetForId] = useState<string | null>(null);
  const [generatedReset, setGeneratedReset] = useState<{
    email: string;
    code: string;
    expiresAt: string;
  } | null>(null);
  const [copiedResetCode, setCopiedResetCode] = useState(false);
  const [copiedResetLink, setCopiedResetLink] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedHead, setCopiedHead] = useState(false);

  const loadSettings = useCallback(async () => {
    setLoadingSettings(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/settings', { credentials: 'include' });
      const data = await parseApiJson<{ settings?: SiteSettings; error?: string }>(res);
      if (!res.ok || !data.settings) {
        throw new Error(data.error || 'Gagal memuat pengaturan admin.');
      }
      setSettings(data.settings);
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

  useEffect(() => {
    void loadSettings();
    void loadUsers();
  }, [loadSettings, loadUsers]);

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
      <div className="ui-well p-1.5 rounded-2xl flex flex-wrap gap-1 mb-6">
        {(
          [
            { id: 'adsense', label: 'AdSense & ads.txt', Icon: Megaphone },
            { id: 'search', label: 'Search Console & Analytics', Icon: SearchCheck },
            { id: 'seo', label: 'SEO, Domain & Pengumuman', Icon: Globe },
            { id: 'users', label: 'Pratinjau Tag & Pengguna', Icon: Users },
          ] as const
        ).map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`flex-1 min-w-[160px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-[13px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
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
                          <th className="py-3 px-4">Nama</th>
                          <th className="py-3 px-4">Email</th>
                          <th className="py-3 px-4">Metode</th>
                          <th className="py-3 px-4">Peran</th>
                          <th className="py-3 px-4 text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        {users.map((u) => {
                          const isAdmin = u.role === 'admin';
                          return (
                            <tr
                              key={u.id}
                              className="border-b last:border-b-0 ui-divider hover:bg-[var(--accent-soft)]/25 transition-colors"
                            >
                              <td className="py-3 px-4 font-semibold text-[var(--text-primary)] whitespace-nowrap">
                                {u.name}
                              </td>
                              <td className="py-3 px-4 font-mono text-xs text-[var(--text-secondary)] whitespace-nowrap">
                                {u.email}
                              </td>
                              <td className="py-3 px-4 text-xs text-[var(--text-muted)] whitespace-nowrap">
                                {u.provider === 'google' ? 'Google' : 'Email'}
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
                              <td className="py-3 px-4 text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-2">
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
    </section>
  );
}
