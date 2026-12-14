import {
  ArrowRight,
  BookOpen,
  Code2,
  Crown,
  Eye,
  History,
  KeyRound,
  LayoutGrid,
  Layers,
  Link2,
  LogOut,
  ScanLine,
  Settings,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useApiKeys } from '../hooks/useApiKeys';
import type { AppView, AuthUser, DynamicQrLink, SavedBarcodeItem } from '../types/barcode';
import { DailyScanChartCard } from './DailyScanChartCard';
import { VoucherRedeemBox } from './VoucherRedeemBox';

interface UserPanelViewProps {
  user: AuthUser | null;
  isAuthLoading: boolean;
  canClaimAdmin: boolean;
  historyItems: SavedBarcodeItem[];
  dynamicLinks: DynamicQrLink[];
  onNavigate: (view: AppView) => void;
  onEditDynamicSlug: (slug: string) => void;
  onOpenAccountModal: () => void;
  onOpenPricingModal: () => void;
  paymentContactUrl?: string;
  onVoucherRedeemed?: (message: string) => Promise<void> | void;
  onLogout: () => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

function formatExpiryDate(iso: string | null): string {
  if (!iso) return 'Selamanya';
  try {
    return new Date(iso).toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function UserPanelView({
  user,
  isAuthLoading,
  canClaimAdmin,
  historyItems,
  dynamicLinks,
  onNavigate,
  onEditDynamicSlug,
  onOpenAccountModal,
  onOpenPricingModal,
  paymentContactUrl,
  onVoucherRedeemed,
  onLogout,
  onNotify,
}: UserPanelViewProps) {
  const { keys: apiKeys, limits } = useApiKeys(user);

  const totalScans = dynamicLinks.reduce((sum, item) => sum + (item.scanCount || 0), 0);
  const totalViews = dynamicLinks.reduce((sum, item) => sum + (item.viewCount || 0), 0);
  const totalApiHits = apiKeys.reduce((sum, item) => sum + (item.requestCount || 0), 0);

  const userInitials = user
    ? user.name
        .split(' ')
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() || '')
        .join('')
    : 'U';

  const handleLogoutClick = async () => {
    await onLogout();
    onNotify('Anda telah keluar dari akun.', 'success');
  };

  if (isAuthLoading) {
    return (
      <section
        aria-busy="true"
        aria-label="Memuat Panel User"
        className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 animate-pulse"
      >
        <div className="ui-panel rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-14 h-14 rounded-2xl bg-[var(--well-bg)] shrink-0" />
            <div className="space-y-2 min-w-0">
              <div className="h-3 w-36 rounded bg-[var(--well-bg)]" />
              <div className="h-6 w-48 max-w-full rounded-lg bg-[var(--well-bg)]" />
              <div className="h-3.5 w-44 max-w-full rounded bg-[var(--well-bg)]" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="h-10 w-32 rounded-xl bg-[var(--well-bg)]" />
            <div className="h-10 w-28 rounded-xl bg-[var(--well-bg)]" />
            <div className="h-10 w-24 rounded-xl bg-[var(--well-bg)]" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="ui-panel rounded-2xl p-5 flex flex-col justify-between gap-4 min-h-[148px]"
            >
              <div className="space-y-2">
                <div className="h-3 w-28 rounded bg-[var(--well-bg)]" />
                <div className="h-7 w-16 rounded-lg bg-[var(--well-bg)]" />
                <div className="h-3 w-full rounded bg-[var(--well-bg)]" />
              </div>
              <div className="h-3.5 w-24 rounded bg-[var(--well-bg)]" />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-7 ui-panel rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-1.5">
                <div className="h-4 w-44 rounded bg-[var(--well-bg)]" />
                <div className="h-3 w-64 max-w-full rounded bg-[var(--well-bg)]" />
              </div>
              <div className="h-8 w-20 rounded-xl bg-[var(--well-bg)]" />
            </div>
            <div className="space-y-3 pt-2 border-t ui-divider">
              {[0, 1, 2].map((idx) => (
                <div key={idx} className="h-12 rounded-xl bg-[var(--well-bg)]" />
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 ui-panel rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="space-y-1.5">
              <div className="h-4 w-40 rounded bg-[var(--well-bg)]" />
              <div className="h-3 w-56 max-w-full rounded bg-[var(--well-bg)]" />
            </div>
            <div className="space-y-2.5 pt-2 border-t ui-divider">
              {[0, 1, 2, 3].map((idx) => (
                <div key={idx} className="h-12 rounded-xl bg-[var(--well-bg)]" />
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (!user) {
    return (
      <section className="max-w-[1040px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <div className="ui-panel rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-xl">
            <p className="text-xs font-semibold text-[var(--accent-readable)]">
              Panel Pengguna · GarisKode
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[var(--text-primary)] tracking-tight">
              Kelola Riwayat, QR Dinamis, dan API Key Anda
            </h1>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Masuk atau daftar akun gratis untuk menyinkronkan riwayat barcode lintas perangkat,
              melacak statistik pindai &amp; lihat pada QR Dinamis, serta membuat API Key pribadi
              dengan kuota lebih besar.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAccountModal}
              className="btn h-11 min-h-0 px-5 rounded-xl ui-btn ui-btn-primary text-sm font-semibold"
            >
              <User className="w-4 h-4" aria-hidden="true" />
              <span>Masuk / Daftar Akun</span>
            </button>
            <button
              type="button"
              onClick={onOpenPricingModal}
              className="btn h-11 min-h-0 px-5 rounded-xl ui-btn ui-btn-secondary text-sm font-semibold"
            >
              <Crown className="w-4 h-4 text-[var(--accent-readable)]" aria-hidden="true" />
              <span>Lihat Paket</span>
            </button>
          </div>
        </div>
      </section>
    );
  }

  const planLabel =
    user.role === 'admin'
      ? 'Admin · Akses Penuh'
      : user.isPremiumActive
        ? user.isPremiumLifetime
          ? 'Premium Selamanya'
          : `Premium · s/d ${formatExpiryDate(user.premiumExpiresAt)}`
        : 'Paket Gratis (Free)';

  return (
    <section className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* User Identity Header */}
      <div className="ui-panel rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          {user.avatarUrl ? (
            <img
              src={user.avatarUrl}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-2xl object-cover shrink-0 border border-[var(--divider)]"
            />
          ) : (
            <span className="w-14 h-14 rounded-2xl ui-btn-primary text-lg font-bold text-white inline-flex items-center justify-center shrink-0">
              {userInitials}
            </span>
          )}
          <div className="min-w-0 space-y-1">
            <div className="text-xs font-medium text-[var(--text-muted)]">
              Panel User · {planLabel}
            </div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[var(--text-primary)] truncate">
              {user.name}
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] truncate">
              {user.email}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenAccountModal}
            className="btn btn-sm h-10 min-h-0 px-4 rounded-xl ui-btn ui-btn-secondary text-xs font-semibold"
          >
            <Settings className="w-4 h-4 text-[var(--accent-readable)]" aria-hidden="true" />
            <span>Profil &amp; Sandi</span>
          </button>

          <button
            type="button"
            onClick={onOpenPricingModal}
            className="btn btn-sm h-10 min-h-0 px-4 rounded-xl ui-btn ui-btn-secondary text-xs font-semibold"
          >
            <Crown className="w-4 h-4 text-[var(--accent-readable)]" aria-hidden="true" />
            <span>{user.isPremiumActive ? 'Status Paket' : 'Upgrade Pro'}</span>
          </button>

          {user.role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="btn btn-sm h-10 min-h-0 px-4 rounded-xl ui-btn ui-btn-primary text-xs font-semibold"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Buka Panel Admin</span>
            </button>
          )}

          {user.role !== 'admin' && canClaimAdmin && (
            <button
              type="button"
              onClick={onOpenAccountModal}
              className="btn btn-sm h-10 min-h-0 px-4 rounded-xl ui-btn ui-btn-primary text-xs font-semibold"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Klaim Akses Admin</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleLogoutClick()}
            className="btn btn-sm h-10 min-h-0 px-3.5 rounded-xl ui-btn ui-btn-secondary text-xs font-semibold text-red-500"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Keluar</span>
          </button>
        </div>
      </div>

      {/* 4 Real Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="ui-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-[var(--text-muted)]">Riwayat Tersimpan</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {historyItems.length.toLocaleString('id-ID')}
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Desain barcode &amp; QR Code tersimpan di akun Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-readable)] hover:underline cursor-pointer w-fit"
          >
            <span>Lihat Riwayat</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="ui-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-[var(--text-muted)]">QR Dinamis Aktif</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {dynamicLinks.length.toLocaleString('id-ID')}
            </div>
            <p className="text-xs text-[var(--text-secondary)] tabular-nums">
              {totalScans.toLocaleString('id-ID')} pindai · {totalViews.toLocaleString('id-ID')} dilihat
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('studio')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-readable)] hover:underline cursor-pointer w-fit"
          >
            <span>Kelola di Studio</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="ui-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-[var(--text-muted)]">API Key Pribadi</div>
            <div className="font-mono text-2xl font-bold tabular-nums text-[var(--text-primary)]">
              {apiKeys.length}/{limits.maxActiveKeys}
            </div>
            <p className="text-xs text-[var(--text-secondary)] tabular-nums">
              {totalApiHits.toLocaleString('id-ID')} total permintaan · {limits.currentTierPerMin} req/mnt
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('api')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-readable)] hover:underline cursor-pointer w-fit"
          >
            <span>Kelola API Key</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="ui-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-[var(--text-muted)]">Status Keanggotaan</div>
            <div className="font-display text-xl font-bold text-[var(--text-primary)]">
              {user.role === 'admin'
                ? 'Admin'
                : user.isPremiumActive
                  ? 'Premium'
                  : 'Free'}
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              {user.role === 'admin'
                ? 'Akses penuh ke semua fitur & Panel Admin.'
                : user.isPremiumActive
                  ? `Berlaku hingga ${formatExpiryDate(user.premiumExpiresAt)}.`
                  : 'Upgrade kapan saja untuk kuota & fitur Pro.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenPricingModal}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-readable)] hover:underline cursor-pointer w-fit"
          >
            <span>Rincian Paket</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Voucher Redemption Box */}
      <VoucherRedeemBox
        user={user}
        paymentContactUrl={paymentContactUrl}
        surface="panel"
        onOpenAccountModal={onOpenAccountModal}
        onRedeemed={async (message) => {
          if (onVoucherRedeemed) {
            await onVoucherRedeemed(message);
          }
        }}
      />

      {/* Daily Scan Visualization Chart */}
      <DailyScanChartCard
        user={user}
        dynamicLinks={dynamicLinks}
        onNavigate={onNavigate}
      />

      {/* Main Split: Dynamic QR Links + Workspace Shortcuts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 ui-panel rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                Statistik QR Dinamis Saya
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Jumlah pindai dan lihat hanya dapat dilihat oleh akun pembuatnya.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="btn btn-xs h-8 min-h-0 px-3 rounded-xl ui-btn ui-btn-secondary text-xs"
            >
              Buat Baru
            </button>
          </div>

          {dynamicLinks.length === 0 ? (
            <div className="py-8 text-center border-t ui-divider space-y-2">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Belum ada QR Code Dinamis
              </p>
              <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
                Buat QR Code Dinamis (tautan atau PDF) di Studio agar Anda bisa mengubah tujuan
                kapan saja dan memantau statistik pindai.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[var(--divider)] border-t ui-divider">
              {dynamicLinks.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                      <Link2 className="w-3.5 h-3.5 text-[var(--accent-readable)] shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.title}</span>
                    </div>
                    <div className="text-xs text-[var(--text-muted)] font-mono truncate">
                      /?d={item.slug} ·{' '}
                      {item.contentType === 'pdf'
                        ? 'PDF'
                        : item.contentType === 'bio'
                          ? 'Bio'
                          : 'URL'}{' '}
                      · {item.active ? 'Aktif' : 'Nonaktif'}
                    </div>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)] font-mono tabular-nums">
                      <span className="inline-flex items-center gap-1" title="Total Pindai">
                        <ScanLine className="w-3.5 h-3.5 text-[var(--accent-readable)]" aria-hidden="true" />
                        {item.scanCount}
                      </span>
                      <span className="inline-flex items-center gap-1" title="Total Dilihat">
                        <Eye className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                        {item.viewCount}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onEditDynamicSlug(item.slug)}
                      className="text-xs font-semibold text-[var(--accent-readable)] hover:underline cursor-pointer"
                    >
                      Kelola
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 ui-panel rounded-2xl p-5 sm:p-6 space-y-4">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              Akses Cepat Ruang Kerja
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Lompat langsung ke alat yang paling sering Anda gunakan.
            </p>
          </div>

          <div className="divide-y divide-[var(--divider)] border-t ui-divider">
            {(
              [
                {
                  id: 'studio' as AppView,
                  title: 'Studio Barcode & QR Code',
                  desc: 'Desain kustom, warna, logo, bingkai & PDF',
                  Icon: LayoutGrid,
                },
                {
                  id: 'scanner' as AppView,
                  title: 'Pemindai Kamera & Foto',
                  desc: 'Pindai langsung atau kloning dari gambar',
                  Icon: ScanLine,
                },
                {
                  id: 'batch' as AppView,
                  title: 'Generator Massal (Batch)',
                  desc: 'Buat ratusan kode & kartu nama vCard sekaligus',
                  Icon: Layers,
                },
                {
                  id: 'api' as AppView,
                  title: 'API Developer & Kunci',
                  desc: 'Integrasi Excel, Google Sheets, HTML & JavaScript',
                  Icon: Code2,
                },
                {
                  id: 'history' as AppView,
                  title: 'Riwayat Tersimpan',
                  desc: 'Muat ulang atau ekspor ulang kode lama',
                  Icon: History,
                },
                {
                  id: 'guide' as AppView,
                  title: 'Panduan Simbologi',
                  desc: 'Referensi format Code128, EAN13, QR & standar cetak',
                  Icon: BookOpen,
                },
              ] as const
            ).map(({ id, title, desc, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className="w-full py-3 flex items-center justify-between gap-3 text-left group cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 rounded-xl ui-well flex items-center justify-center text-[var(--accent-readable)] shrink-0">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-readable)] transition-colors truncate">
                      {title}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] truncate">{desc}</div>
                  </div>
                </div>
                <ArrowRight
                  className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-readable)] group-hover:translate-x-0.5 transition-all shrink-0"
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
